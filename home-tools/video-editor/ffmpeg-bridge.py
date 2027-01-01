#!/usr/bin/env python3
"""
StudioCut — Cross-Platform Local FFmpeg Acceleration Bridge (Windows & macOS & Linux)
Zero third-party dependencies (uses only Python 3 standard library).

Features:
- Auto-discovers local `ffmpeg` across PATH, WinGet/Scoop/Chocolatey (Windows), and Homebrew/MacPorts (macOS).
- Probes real GPU hardware H.264 encoders (Apple VideoToolbox on Mac; NVIDIA NVENC, Intel QSV, AMD AMF on Windows)
  using a 1-frame live test encode, falling back cleanly to multi-core `libx264`.
- Serves strictly on loopback `127.0.0.1:7749` with CORS + Chrome Private Network Access headers so StudioCut
  can connect seamlessly whether opened from GitHub Pages (HTTPS), localhost, or a local file.
"""

import argparse
import base64
import glob
import json
import math
import os
import platform
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

BRIDGE_VERSION = "1.0.0"
DEFAULT_PORT = 7749

SESSION_DIR = tempfile.mkdtemp(prefix="studiocut_ffmpeg_")
ASSETS_CACHE = {}  # assetId -> local file path
JOBS = {}          # jobId -> dict
JOBS_LOCK = threading.Lock()

FFMPEG_INFO = {
    "ffmpegPath": None,
    "ffmpegVersion": "unknown",
    "hwEncoder": "libx264",
    "hwLabel": "Multi-Core CPU (libx264)",
    "platform": sys.platform,
    "osLabel": f"{platform.system()} {platform.release()} ({platform.machine()})",
}


def discover_ffmpeg_binary():
    """Finds ffmpeg on PATH or common Windows / macOS package manager paths."""
    found = shutil.which("ffmpeg")
    if found:
        return found

    candidates = []
    if sys.platform == "darwin":
        candidates.extend([
            "/opt/homebrew/bin/ffmpeg",
            "/usr/local/bin/ffmpeg",
            "/opt/local/bin/ffmpeg",
            os.path.expanduser("~/bin/ffmpeg"),
        ])
    elif sys.platform == "win32":
        local_app = os.environ.get("LOCALAPPDATA", "")
        user_prof = os.environ.get("USERPROFILE", "")
        if local_app:
            candidates.append(os.path.join(local_app, "Microsoft", "WinGet", "Links", "ffmpeg.exe"))
            candidates.extend(glob.glob(os.path.join(local_app, "Microsoft", "WinGet", "Packages", "*FFmpeg*", "**", "bin", "ffmpeg.exe"), recursive=True))
        candidates.extend([
            r"C:\ffmpeg\bin\ffmpeg.exe",
            r"C:\Program Files\ffmpeg\bin\ffmpeg.exe",
            os.path.join(user_prof, "scoop", "shims", "ffmpeg.exe") if user_prof else "",
            r"C:\ProgramData\chocolatey\bin\ffmpeg.exe",
        ])
    else:
        candidates.extend(["/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg", "/snap/bin/ffmpeg"])

    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return None


def probe_ffmpeg_capabilities():
    ff = discover_ffmpeg_binary()
    if not ff:
        FFMPEG_INFO["ffmpegPath"] = None
        return False

    FFMPEG_INFO["ffmpegPath"] = ff

    # Parse version string
    try:
        proc = subprocess.run([ff, "-version"], capture_output=True, text=True, timeout=5)
        first_line = (proc.stdout or "").splitlines()[0] if proc.stdout else ""
        m = re.search(r"ffmpeg version\s+([^\s]+)", first_line)
        FFMPEG_INFO["ffmpegVersion"] = m.group(1) if m else "detected"
    except Exception:
        FFMPEG_INFO["ffmpegVersion"] = "detected"

    # Test real 1-frame hardware GPU encoding so we only pick an encoder that genuinely works on this machine
    hw_candidates = []
    if sys.platform == "darwin":
        hw_candidates = [
            ("h264_videotoolbox", "Apple VideoToolbox GPU"),
        ]
    else:
        hw_candidates = [
            ("h264_nvenc", "NVIDIA NVENC GPU"),
            ("h264_qsv", "Intel QuickSync GPU"),
            ("h264_amf", "AMD AMF GPU"),
        ]

    FFMPEG_INFO["hwEncoder"] = "libx264"
    FFMPEG_INFO["hwLabel"] = "Multi-Core CPU (libx264)"

    for enc_name, label in hw_candidates:
        try:
            test_cmd = [
                ff, "-hide_banner", "-loglevel", "error",
                "-f", "lavfi", "-i", "color=c=black:s=128x128:d=0.05:r=30",
                "-frames:v", "1", "-c:v", enc_name, "-f", "null", "-"
            ]
            res = subprocess.run(test_cmd, capture_output=True, timeout=4)
            if res.returncode == 0:
                FFMPEG_INFO["hwEncoder"] = enc_name
                FFMPEG_INFO["hwLabel"] = label
                break
        except Exception:
            continue

    return True


def build_atempo_chain(speed):
    """FFmpeg atempo accepts [0.5, 2.0]; chain filters cleanly for 0.25x..4.0x."""
    s = max(0.25, min(4.0, float(speed or 1.0)))
    if abs(s - 1.0) < 0.005:
        return []
    parts = []
    while s < 0.5:
        parts.append("atempo=0.5")
        s /= 0.5
    while s > 2.0:
        parts.append("atempo=2.0")
        s /= 2.0
    if abs(s - 1.0) >= 0.005:
        parts.append(f"atempo={s:.4f}")
    return parts


def map_xfade_name(tr_type):
    mapping = {
        "dissolve": "fade",
        "dip-black": "fadeblack",
        "dip-white": "fadewhite",
        "wipe-right": "wiperight",
        "wipe-left": "wipeleft",
        "slide-left": "slideleft",
        "slide-up": "slideup",
        "zoom-cross": "zoomin",
    }
    return mapping.get(tr_type, "fade")


def hex_to_ffmpeg_color(hex_str):
    s = (hex_str or "#000000").strip()
    if re.match(r"^#[0-9a-fA-F]{6}$", s):
        return "0x" + s[1:]
    return "0x000000"


def build_ffmpeg_render_command(job_dir, spec, out_path):
    """
    Translates a complete StudioCut multi-track edit specification into a native FFmpeg command:
    - V1 clips (videos, images, pre-rendered generator clips, gaps, transforms, color grading, xfade transitions)
    - T1 transparent PNG text overlays with exact timestamps and fade-in/out
    - Multi-track audio mixing (V1 embedded + A1 detached/primary + M1 Music 1 + M2 Music 2)
    """
    ff = FFMPEG_INFO["ffmpegPath"]
    fmt = spec.get("format", "mp4")
    width = int(spec.get("width", 1920))
    height = int(spec.get("height", 1080))
    width += width % 2
    height += height % 2
    fps = int(spec.get("fps", 30))
    bitrate = int(spec.get("bitrate", 8_000_000))
    total_dur = max(0.2, float(spec.get("duration", 5.0)))
    bg_hex = hex_to_ffmpeg_color(spec.get("canvasBg", "#000000"))
    use_hw = bool(spec.get("useHwAccel", True))

    cmd = [ff, "-y", "-hide_banner"]
    inputs = []
    filter_chains = []

    def add_input(args_before_i, file_path_or_lavfi):
        idx = len(inputs)
        inputs.append((args_before_i, file_path_or_lavfi))
        return idx

    # 1. Audio-only WAV fast path
    audio_events = spec.get("audioEvents", [])
    if fmt == "wav":
        if not audio_events:
            idx = add_input(["-f", "lavfi"], f"anullsrc=r=48000:cl=stereo:d={total_dur:.4f}")
            for pre, src in inputs:
                cmd.extend(pre + ["-i", src])
            cmd.extend(["-t", f"{total_dur:.4f}", "-c:a", "pcm_s16le", out_path])
            return cmd, "pcm_s16le"

        a_labels = []
        for i, ev in enumerate(audio_events):
            asset_path = ASSETS_CACHE.get(ev.get("assetId"))
            if not asset_path or not os.path.isfile(asset_path):
                continue
            trim_start = max(0.0, float(ev.get("trimStart", 0.0)))
            ev_dur = max(0.02, float(ev.get("duration", 1.0)))
            speed = max(0.25, min(4.0, float(ev.get("speed", 1.0))))
            src_span = ev_dur * speed + 0.1
            in_idx = add_input(["-ss", f"{trim_start:.4f}", "-t", f"{src_span:.4f}"], asset_path)

            af = ["aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo"]
            af.extend(build_atempo_chain(speed))
            af.append(f"atrim=0:{ev_dur:.4f}")
            af.append("asetpts=PTS-STARTPTS")

            gain = max(0.0, float(ev.get("peakGain", 1.0)))
            if abs(gain - 1.0) > 0.005:
                af.append(f"volume={gain:.4f}")

            fi = max(0.0, float(ev.get("fadeIn", 0.0)))
            fo = max(0.0, float(ev.get("fadeOut", 0.0)))
            if fi > 0.01:
                af.append(f"afade=t=in:st=0:d={min(fi, ev_dur):.4f}")
            if fo > 0.01:
                af.append(f"afade=t=out:st={max(0.0, ev_dur - fo):.4f}:d={min(fo, ev_dur):.4f}")

            delay_ms = max(0, int(round(float(ev.get("timelineStart", 0.0)) * 1000)))
            if delay_ms > 0:
                af.append(f"adelay={delay_ms}|{delay_ms}")

            lbl = f"ae{i}"
            filter_chains.append(f"[{in_idx}:a]{','.join(af)}[{lbl}]")
            a_labels.append(f"[{lbl}]")

        for pre, src in inputs:
            cmd.extend(pre + ["-i", src])

        if len(a_labels) == 1:
            filter_chains.append(f"{a_labels[0]}apad=whole_dur={total_dur:.4f},atrim=0:{total_dur:.4f}[aout]")
        elif len(a_labels) > 1:
            filter_chains.append(
                f"{''.join(a_labels)}amix=inputs={len(a_labels)}:duration=longest:dropout_transition=0:normalize=0,"
                f"alimiter=limit=0.96,apad=whole_dur={total_dur:.4f},atrim=0:{total_dur:.4f}[aout]"
            )
        else:
            null_idx = len(inputs)
            cmd.extend(["-f", "lavfi", "-i", f"anullsrc=r=48000:cl=stereo:d={total_dur:.4f}"])
            filter_chains.append(f"[{null_idx}:a]atrim=0:{total_dur:.4f}[aout]")

        cmd.extend(["-filter_complex", ";".join(filter_chains), "-map", "[aout]", "-t", f"{total_dur:.4f}", "-c:a", "pcm_s16le", out_path])
        return cmd, "pcm_s16le"

    # 2. Build normalized gapless V1 visual segment list covering [0, total_dur]
    raw_clips = sorted(spec.get("v1Clips", []), key=lambda c: float(c.get("timelineStart", 0.0)))
    segments = []
    cursor = 0.0

    for c in raw_clips:
        st = max(0.0, float(c.get("timelineStart", 0.0)))
        dur = max(0.04, float(c.get("duration", 1.0)))
        if st >= total_dur - 0.01:
            break
        if st + dur > total_dur:
            dur = total_dur - st
        if st > cursor + 0.03:
            segments.append({"kind": "gap", "timelineStart": cursor, "duration": st - cursor, "transitionType": "none", "transitionDuration": 0.0})
            cursor = st
        elif st < cursor:
            # Trim overlap if two V1 clips were dragged slightly over one another
            overlap = cursor - st
            if dur <= overlap + 0.04:
                continue
            c = dict(c)
            c["trimStart"] = float(c.get("trimStart", 0.0)) + overlap * float(c.get("speed", 1.0))
            st = cursor
            dur -= overlap

        seg = dict(c)
        seg["timelineStart"] = st
        seg["duration"] = dur
        segments.append(seg)
        cursor = st + dur

    if cursor < total_dur - 0.03 or not segments:
        segments.append({"kind": "gap", "timelineStart": cursor, "duration": max(0.1, total_dur - cursor), "transitionType": "none", "transitionDuration": 0.0})

    # Determine extra tail padding needed on segment[i] if segment[i+1] has an xfade transition
    seg_v_labels = []
    seg_transitions = []

    for i, seg in enumerate(segments):
        next_seg = segments[i + 1] if i + 1 < len(segments) else None
        next_tr_type = (next_seg.get("transitionType") or "none") if next_seg else "none"
        next_tr_dur = 0.0
        if next_tr_type != "none" and next_seg:
            next_tr_dur = min(
                float(next_seg.get("duration", 1.0)) * 0.85,
                float(seg.get("duration", 1.0)) * 0.85,
                max(0.1, float(next_seg.get("transitionDuration", 0.8)))
            )

        tr_type = (seg.get("transitionType") or "none") if i > 0 else "none"
        tr_dur = 0.0
        if tr_type != "none" and i > 0:
            prev_seg = segments[i - 1]
            tr_dur = min(
                float(seg.get("duration", 1.0)) * 0.85,
                float(prev_seg.get("duration", 1.0)) * 0.85,
                max(0.1, float(seg.get("transitionDuration", 0.8)))
            )
        seg_transitions.append((tr_type, tr_dur, float(seg.get("timelineStart", 0.0))))

        base_dur = float(seg["duration"])
        needed_dur = base_dur + next_tr_dur
        asset_path = ASSETS_CACHE.get(seg.get("assetId"))

        if seg.get("kind") == "gap" or not asset_path or not os.path.isfile(asset_path):
            in_idx = add_input(["-f", "lavfi"], f"color=c={bg_hex}:s={width}x{height}:r={fps}:d={needed_dur:.4f}")
            lbl = f"sv{i}"
            filter_chains.append(f"[{in_idx}:v]format=yuv420p,setsar=1[{lbl}]")
            seg_v_labels.append(lbl)
            continue

        kind = seg.get("kind")
        speed = max(0.25, min(4.0, float(seg.get("speed", 1.0))))
        trim_start = max(0.0, float(seg.get("trimStart", 0.0)))

        if kind == "image":
            in_idx = add_input(["-loop", "1", "-t", f"{needed_dur:.4f}"], asset_path)
        else:
            src_read_dur = base_dur * speed + next_tr_dur * speed + 0.15
            in_idx = add_input(["-ss", f"{trim_start:.4f}", "-t", f"{src_read_dur:.4f}"], asset_path)

        vf = []
        if kind != "image" and abs(speed - 1.0) > 0.005:
            vf.append(f"setpts={(1.0 / speed):.5f}*PTS")

        if seg.get("flipH"):
            vf.append("hflip")
        if seg.get("flipV"):
            vf.append("vflip")

        rot = float(seg.get("rotation", 0.0))
        if abs(rot) > 0.5:
            vf.append(f"rotate={rot * math.pi / 180.0:.5f}:fillcolor={bg_hex}")

        # Color grading
        b = (float(seg.get("brightness", 100.0)) - 100.0) / 100.0
        c = float(seg.get("contrast", 100.0)) / 100.0
        s = float(seg.get("saturation", 100.0)) / 100.0
        if abs(b) > 0.005 or abs(c - 1.0) > 0.005 or abs(s - 1.0) > 0.005:
            vf.append(f"eq=brightness={b:.3f}:contrast={c:.3f}:saturation={s:.3f}")

        hue = float(seg.get("hue", 0.0))
        if abs(hue) > 0.5:
            vf.append(f"hue=h={hue:.2f}")

        if float(seg.get("grayscale", 0.0)) >= 50:
            vf.append("hue=s=0")
        elif float(seg.get("sepia", 0.0)) >= 20:
            vf.append("colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131")

        blur = float(seg.get("blur", 0.0))
        if blur > 0.2:
            vf.append(f"gblur=sigma={min(20.0, blur * 1.4):.2f}")

        fit_mode = seg.get("fitMode", "contain")
        blur_bg = bool(seg.get("blurBg", False))
        scale_mult = max(0.25, min(3.0, float(seg.get("scale", 1.0))))

        pre_lbl = f"pre{i}"
        lbl = f"sv{i}"

        # Framing & resolution normalization
        if fit_mode == "cover":
            tw = int(round(width * scale_mult))
            th = int(round(height * scale_mult))
            tw += tw % 2
            th += th % 2
            vf.append(f"scale={tw}:{th}:force_original_aspect_ratio=increase")
            vf.append(f"crop={width}:{height}")
        elif fit_mode == "stretch":
            vf.append(f"scale={width}:{height}")
        elif blur_bg:
            # Split into blurred backdrop + crisp foreground overlay
            base_chain = ",".join(vf) + "," if vf else ""
            tail_ops = [
                f"fps={fps}",
                f"tpad=stop_mode=clone:stop_duration={next_tr_dur + 0.2:.4f}",
                f"trim=0:{needed_dur:.4f}",
                "setpts=PTS-STARTPTS",
            ]
            vfi = float(seg.get("videoFadeIn", 0.0))
            vfo = float(seg.get("videoFadeOut", 0.0))
            if vfi > 0.02:
                tail_ops.append(f"fade=t=in:st=0:d={min(vfi, base_dur):.4f}")
            if vfo > 0.02:
                tail_ops.append(f"fade=t=out:st={max(0.0, base_dur - vfo):.4f}:d={min(vfo, base_dur):.4f}")
            tail_ops.extend(["format=yuv420p", "setsar=1"])

            filter_chains.append(
                f"[{in_idx}:v]{base_chain}split=2[bg{i}][fg{i}];"
                f"[bg{i}]scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},boxblur=18:2[bgb{i}];"
                f"[fg{i}]scale={width}:{height}:force_original_aspect_ratio=decrease[fgs{i}];"
                f"[bgb{i}][fgs{i}]overlay=(W-w)/2:(H-h)/2,{','.join(tail_ops)}[{lbl}]"
            )
            seg_v_labels.append(lbl)
            continue
        else:
            if abs(scale_mult - 1.0) > 0.01:
                tw = max(16, int(round(width * scale_mult)))
                th = max(16, int(round(height * scale_mult)))
                tw += tw % 2
                th += th % 2
                vf.append(f"scale={tw}:{th}:force_original_aspect_ratio=decrease")
                if tw > width or th > height:
                    vf.append(f"crop=min(iw\\,{width}):min(ih\\,{height})")
                vf.append(f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color={bg_hex}")
            else:
                vf.append(f"scale={width}:{height}:force_original_aspect_ratio=decrease")
                vf.append(f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color={bg_hex}")

        if float(seg.get("vignette", 0.0)) > 12:
            vf.append("vignette=PI/4")

        vf.append(f"fps={fps}")
        vf.append(f"tpad=stop_mode=clone:stop_duration={next_tr_dur + 0.2:.4f}")
        vf.append(f"trim=0:{needed_dur:.4f}")
        vf.append("setpts=PTS-STARTPTS")

        vfi = float(seg.get("videoFadeIn", 0.0))
        vfo = float(seg.get("videoFadeOut", 0.0))
        if vfi > 0.02:
            vf.append(f"fade=t=in:st=0:d={min(vfi, base_dur):.4f}")
        if vfo > 0.02:
            vf.append(f"fade=t=out:st={max(0.0, base_dur - vfo):.4f}:d={min(vfo, base_dur):.4f}")

        vf.extend(["format=yuv420p", "setsar=1"])
        filter_chains.append(f"[{in_idx}:v]{','.join(vf)}[{lbl}]")
        seg_v_labels.append(lbl)

    # 3. Combine V1 segments using xfade (when transitions exist) or concat (for hard cuts)
    any_xfade = any(t[0] != "none" and t[1] > 0.02 for t in seg_transitions[1:])
    current_v = seg_v_labels[0]

    if not any_xfade:
        if len(seg_v_labels) > 1:
            joined = "".join(f"[{l}]" for l in seg_v_labels)
            filter_chains.append(f"{joined}concat=n={len(seg_v_labels)}:v=1:a=0[vcat]")
            current_v = "vcat"
    else:
        for i in range(1, len(seg_v_labels)):
            tr_type, tr_dur, seg_start = seg_transitions[i]
            nxt_lbl = seg_v_labels[i]
            out_lbl = f"vxf{i}"
            if tr_type != "none" and tr_dur > 0.02:
                xf_name = map_xfade_name(tr_type)
                filter_chains.append(
                    f"[{current_v}][{nxt_lbl}]xfade=transition={xf_name}:duration={tr_dur:.4f}:offset={seg_start:.4f}[{out_lbl}]"
                )
            else:
                filter_chains.append(f"[{current_v}][{nxt_lbl}]concat=n=2:v=1:a=0[{out_lbl}]")
            current_v = out_lbl

    # 4. Overlay T1 Text & Title transparent PNGs
    text_overlays = spec.get("textOverlays", [])
    for idx_t, tov in enumerate(text_overlays):
        b64 = tov.get("pngBase64", "")
        if not b64:
            continue
        if "," in b64:
            b64 = b64.split(",", 1)[1]
        png_path = os.path.join(job_dir, f"text_{idx_t}.png")
        with open(png_path, "wb") as f:
            f.write(base64.b64decode(b64))

        t_start = max(0.0, float(tov.get("start", 0.0)))
        t_dur = max(0.1, float(tov.get("duration", 3.0)))
        t_end = t_start + t_dur
        in_idx = add_input(["-loop", "1", "-t", f"{t_end + 0.2:.4f}"], png_path)

        ov_lbl = f"txtin{idx_t}"
        fade_ops = ["format=rgba"]
        if tov.get("fade"):
            fi = min(0.4, t_dur * 0.3)
            fo = min(0.4, t_dur * 0.3)
            fade_ops.append(f"fade=t=in:st={t_start:.4f}:d={fi:.4f}:alpha=1")
            fade_ops.append(f"fade=t=out:st={max(t_start, t_end - fo):.4f}:d={fo:.4f}:alpha=1")
        filter_chains.append(f"[{in_idx}:v]{','.join(fade_ops)}[{ov_lbl}]")

        next_v = f"vtxt{idx_t}"
        filter_chains.append(
            f"[{current_v}][{ov_lbl}]overlay=0:0:enable='between(t,{t_start:.4f},{t_end:.4f})':format=auto[{next_v}]"
        )
        current_v = next_v

    filter_chains.append(f"[{current_v}]format=yuv420p[vout]")

    # 5. Build Multi-Track Audio Mix (V1 embedded + A1 + M1 + M2)
    a_labels = []
    for i, ev in enumerate(audio_events):
        asset_path = ASSETS_CACHE.get(ev.get("assetId"))
        if not asset_path or not os.path.isfile(asset_path):
            continue
        trim_start = max(0.0, float(ev.get("trimStart", 0.0)))
        ev_dur = max(0.02, float(ev.get("duration", 1.0)))
        speed = max(0.25, min(4.0, float(ev.get("speed", 1.0))))
        src_span = ev_dur * speed + 0.15
        in_idx = add_input(["-ss", f"{trim_start:.4f}", "-t", f"{src_span:.4f}"], asset_path)

        af = ["aresample=48000", "aformat=sample_fmts=fltp:channel_layouts=stereo"]
        af.extend(build_atempo_chain(speed))
        af.append(f"atrim=0:{ev_dur:.4f}")
        af.append("asetpts=PTS-STARTPTS")

        # EQ preset
        eq_preset = ev.get("eqPreset", "flat")
        if eq_preset == "voice":
            af.append("highpass=f=90,equalizer=f=2800:t=q:w=1.0:g=4.5")
        elif eq_preset == "bass":
            af.append("bass=g=6.5:f=120")
        elif eq_preset == "lofi":
            af.append("highpass=f=350,lowpass=f=2600")
        elif eq_preset == "duck":
            af.append("equalizer=f=1600:t=q:w=0.8:g=-6.5")

        gain = max(0.0, float(ev.get("peakGain", 1.0)))
        if abs(gain - 1.0) > 0.005:
            af.append(f"volume={gain:.4f}")

        fi = max(0.0, float(ev.get("fadeIn", 0.0)))
        fo = max(0.0, float(ev.get("fadeOut", 0.0)))
        if fi > 0.01:
            af.append(f"afade=t=in:st=0:d={min(fi, ev_dur):.4f}")
        if fo > 0.01:
            af.append(f"afade=t=out:st={max(0.0, ev_dur - fo):.4f}:d={min(fo, ev_dur):.4f}")

        pan = max(-1.0, min(1.0, float(ev.get("pan", 0.0))))
        if abs(pan) > 0.02:
            gl = min(1.0, 1.0 - pan)
            gr = min(1.0, 1.0 + pan)
            af.append(f"pan=stereo|c0={gl:.3f}*c0|c1={gr:.3f}*c1")

        delay_ms = max(0, int(round(float(ev.get("timelineStart", 0.0)) * 1000)))
        if delay_ms > 0:
            af.append(f"adelay={delay_ms}|{delay_ms}")

        lbl = f"ae{i}"
        filter_chains.append(f"[{in_idx}:a]{','.join(af)}[{lbl}]")
        a_labels.append(f"[{lbl}]")

    has_audio_out = len(a_labels) > 0
    if len(a_labels) == 1:
        filter_chains.append(f"{a_labels[0]}apad=whole_dur={total_dur:.4f},atrim=0:{total_dur:.4f}[aout]")
    elif len(a_labels) > 1:
        filter_chains.append(
            f"{''.join(a_labels)}amix=inputs={len(a_labels)}:duration=longest:dropout_transition=0:normalize=0,"
            f"alimiter=limit=0.96,apad=whole_dur={total_dur:.4f},atrim=0:{total_dur:.4f}[aout]"
        )

    # Assemble input arguments
    for pre, src in inputs:
        cmd.extend(pre + ["-i", src])

    # Pass -filter_complex directly for universal compatibility across FFmpeg 4.x..9.x+
    # (for massive >24KB filtergraphs, use FFmpeg 7+ `-/filter_complex` file syntax)
    fc_str = ";".join(filter_chains)
    if len(fc_str) < 24000:
        cmd.extend(["-filter_complex", fc_str, "-map", "[vout]"])
    else:
        fc_path = os.path.join(job_dir, "filtergraph.txt")
        with open(fc_path, "w", encoding="utf-8") as f:
            f.write(";\n".join(filter_chains))
        ver_m = re.match(r"^(\d+)", str(FFMPEG_INFO.get("ffmpegVersion", "7")))
        major_v = int(ver_m.group(1)) if ver_m else 7
        fc_flag = "-/filter_complex" if major_v >= 7 else "-filter_complex_script"
        cmd.extend([fc_flag, fc_path, "-map", "[vout]"])
    if has_audio_out:
        cmd.extend(["-map", "[aout]"])

    # Choose encoder & container flags
    encoder_used = "libx264"
    if fmt == "webm":
        encoder_used = "libvpx-vp9"
        cmd.extend([
            "-c:v", "libvpx-vp9", "-b:v", str(bitrate), "-deadline", "realtime", "-cpu-used", "6", "-row-mt", "1"
        ])
        if has_audio_out:
            cmd.extend(["-c:a", "libopus", "-b:a", "160k"])
    else:
        hw = FFMPEG_INFO["hwEncoder"] if use_hw else "libx264"
        encoder_used = hw
        if hw == "h264_videotoolbox":
            cmd.extend(["-c:v", "h264_videotoolbox", "-b:v", str(bitrate), "-allow_sw", "1"])
        elif hw == "h264_nvenc":
            cmd.extend(["-c:v", "h264_nvenc", "-preset", "p4", "-b:v", str(bitrate)])
        elif hw == "h264_qsv":
            cmd.extend(["-c:v", "h264_qsv", "-b:v", str(bitrate)])
        elif hw == "h264_amf":
            cmd.extend(["-c:v", "h264_amf", "-b:v", str(bitrate)])
        else:
            encoder_used = "libx264"
            cmd.extend(["-c:v", "libx264", "-preset", "veryfast", "-b:v", str(bitrate), "-maxrate", str(int(bitrate * 1.4)), "-bufsize", str(bitrate * 2)])

        if has_audio_out:
            cmd.extend(["-c:a", "aac", "-b:a", "192k"])
        cmd.extend(["-movflags", "+faststart"])

    cmd.extend(["-t", f"{total_dur:.4f}", "-progress", "pipe:1", "-nostats", out_path])
    return cmd, encoder_used


def run_render_job(job_id, spec):
    job_dir = os.path.join(SESSION_DIR, f"job_{job_id}")
    os.makedirs(job_dir, exist_ok=True)
    fmt = spec.get("format", "mp4")
    ext = "wav" if fmt == "wav" else ("webm" if fmt == "webm" else "mp4")
    out_path = os.path.join(job_dir, f"output.{ext}")
    total_dur = max(0.2, float(spec.get("duration", 5.0)))

    try:
        cmd, encoder_used = build_ffmpeg_render_command(job_dir, spec, out_path)
        with JOBS_LOCK:
            JOBS[job_id]["encoderUsed"] = encoder_used
            JOBS[job_id]["detail"] = f"Running native FFmpeg ({encoder_used})..."

        creation_flags = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" and hasattr(subprocess, "CREATE_NO_WINDOW") else 0
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=creation_flags,
        )

        with JOBS_LOCK:
            if JOBS[job_id]["status"] == "cancelled":
                proc.terminate()
                return
            JOBS[job_id]["proc"] = proc

        stderr_lines = []

        def drain_stderr():
            for line in proc.stderr:
                stderr_lines.append(line)
                if len(stderr_lines) > 80:
                    stderr_lines.pop(0)

        t_err = threading.Thread(target=drain_stderr, daemon=True)
        t_err.start()

        speed_str = "—"
        for raw_line in proc.stdout:
            line = raw_line.strip()
            if line.startswith("speed="):
                speed_str = line.split("=", 1)[1].strip()
            elif line.startswith("out_time_us=") or line.startswith("out_time_ms="):
                val_str = line.split("=", 1)[1].strip()
                if val_str.lstrip("-").isdigit():
                    cur_sec = max(0.0, int(val_str) / 1_000_000.0)
                    pct = min(98.0, (cur_sec / total_dur) * 100.0)
                    with JOBS_LOCK:
                        if JOBS[job_id]["status"] == "cancelled":
                            break
                        JOBS[job_id]["progress"] = round(pct, 1)
                        JOBS[job_id]["speed"] = speed_str
                        JOBS[job_id]["detail"] = f"{encoder_used} • {cur_sec:.1f}s / {total_dur:.1f}s • Speed: {speed_str}"

        proc.wait()
        t_err.join(timeout=1.5)

        with JOBS_LOCK:
            if JOBS[job_id]["status"] == "cancelled":
                return

        # Automatic software fallback if GPU hardware encoder rejected dimensions/parameters
        if proc.returncode != 0 and spec.get("useHwAccel", True) and FFMPEG_INFO["hwEncoder"] != "libx264" and fmt == "mp4":
            fallback_spec = dict(spec)
            fallback_spec["useHwAccel"] = False
            run_render_job(job_id, fallback_spec)
            return

        if proc.returncode != 0 or not os.path.isfile(out_path):
            tail = "".join(stderr_lines[-12:]).strip()
            with JOBS_LOCK:
                JOBS[job_id]["status"] = "error"
                JOBS[job_id]["error"] = tail or f"FFmpeg exited with code {proc.returncode}"
            return

        size_bytes = os.path.getsize(out_path)
        with JOBS_LOCK:
            JOBS[job_id]["status"] = "done"
            JOBS[job_id]["progress"] = 100.0
            JOBS[job_id]["outputPath"] = out_path
            JOBS[job_id]["ext"] = ext
            JOBS[job_id]["sizeBytes"] = size_bytes
            JOBS[job_id]["detail"] = f"Complete ({size_bytes / (1024 * 1024):.2f} MB via {encoder_used})"
    except Exception as exc:
        with JOBS_LOCK:
            if JOBS.get(job_id, {}).get("status") != "cancelled":
                JOBS[job_id]["status"] = "error"
                JOBS[job_id]["error"] = str(exc)


class BridgeHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        # Quiet clean single-line logging
        sys.stdout.write(f"[StudioCut Bridge] {self.command} {self.path.split('?')[0]}\n")

    def send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Asset-Id, X-File-Name")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Cache-Control", "no-store")

    def send_json(self, status_code, payload):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status_code)
        self.send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)

        if parsed.path == "/status":
            if not FFMPEG_INFO["ffmpegPath"]:
                probe_ffmpeg_capabilities()
            if not FFMPEG_INFO["ffmpegPath"]:
                return self.send_json(200, {
                    "ok": False,
                    "bridgeRunning": True,
                    "error": "FFmpeg binary not found on PATH. Install via `winget install Gyan.FFmpeg` (Windows) or `brew install ffmpeg` (macOS)."
                })
            return self.send_json(200, {
                "ok": True,
                "service": "studiocut-ffmpeg-bridge",
                "bridgeVersion": BRIDGE_VERSION,
                **FFMPEG_INFO
            })

        if parsed.path == "/has-asset":
            asset_id = (qs.get("assetId") or [""])[0]
            p = ASSETS_CACHE.get(asset_id)
            exists = bool(p and os.path.isfile(p))
            return self.send_json(200, {"ok": True, "exists": exists})

        if parsed.path == "/render-status":
            job_id = (qs.get("jobId") or [""])[0]
            with JOBS_LOCK:
                job = JOBS.get(job_id)
                if not job:
                    return self.send_json(404, {"ok": False, "error": "Unknown job"})
                resp = {
                    "ok": True,
                    "status": job["status"],
                    "progress": job["progress"],
                    "speed": job.get("speed", "—"),
                    "detail": job.get("detail", ""),
                    "encoderUsed": job.get("encoderUsed", ""),
                    "ext": job.get("ext", "mp4"),
                    "error": job.get("error", ""),
                }
            return self.send_json(200, resp)

        if parsed.path == "/render-output":
            job_id = (qs.get("jobId") or [""])[0]
            with JOBS_LOCK:
                job = JOBS.get(job_id)
            if not job or job.get("status") != "done" or not os.path.isfile(job.get("outputPath", "")):
                return self.send_json(404, {"ok": False, "error": "Output not ready"})

            out_path = job["outputPath"]
            ext = job.get("ext", "mp4")
            mime = "audio/wav" if ext == "wav" else ("video/webm" if ext == "webm" else "video/mp4")
            size = os.path.getsize(out_path)

            self.send_response(200)
            self.send_cors_headers()
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(size))
            self.end_headers()
            with open(out_path, "rb") as f:
                while True:
                    chunk = f.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            return

        self.send_json(404, {"ok": False, "error": "Not found"})

    def _stream_body_to_file(self, dst_path):
        length = int(self.headers.get("Content-Length", "0"))
        remaining = length
        written = 0
        with open(dst_path, "wb") as f:
            while remaining > 0:
                chunk = self.rfile.read(min(65536, remaining))
                if not chunk:
                    break
                f.write(chunk)
                written += len(chunk)
                remaining -= len(chunk)
        return written

    def do_POST(self):
        parsed = urlparse(self.path)
        qs = parse_qs(parsed.query)

        if parsed.path == "/upload":
            asset_id = re.sub(r"[^a-zA-Z0-9_-]", "_", (qs.get("assetId") or [uuid.uuid4().hex])[0])
            ext = re.sub(r"[^a-zA-Z0-9.]", "", (qs.get("ext") or [".bin"])[0])
            if not ext.startswith("."):
                ext = "." + ext
            dst_path = os.path.join(SESSION_DIR, f"asset_{asset_id}{ext}")
            written = self._stream_body_to_file(dst_path)
            ASSETS_CACHE[asset_id] = dst_path
            return self.send_json(200, {"ok": True, "assetId": asset_id, "bytes": written})

        if parsed.path == "/extract-audio":
            if not FFMPEG_INFO["ffmpegPath"] and not probe_ffmpeg_capabilities():
                return self.send_json(500, {"ok": False, "error": "FFmpeg binary not available"})
            tmp_in = os.path.join(SESSION_DIR, f"extract_{uuid.uuid4().hex}.media")
            tmp_wav = tmp_in + ".wav"
            try:
                self._stream_body_to_file(tmp_in)
                # Extract lightweight 22.05kHz stereo 16-bit WAV for fast browser waveform & mixing
                cmd = [
                    FFMPEG_INFO["ffmpegPath"], "-y", "-hide_banner", "-loglevel", "error",
                    "-i", tmp_in, "-vn", "-ac", "2", "-ar", "22050", "-c:a", "pcm_s16le", tmp_wav
                ]
                res = subprocess.run(cmd, capture_output=True, timeout=120)
                if res.returncode != 0 or not os.path.isfile(tmp_wav):
                    return self.send_json(422, {"ok": False, "error": "No decodable audio stream"})
                size = os.path.getsize(tmp_wav)
                self.send_response(200)
                self.send_cors_headers()
                self.send_header("Content-Type", "audio/wav")
                self.send_header("Content-Length", str(size))
                self.end_headers()
                with open(tmp_wav, "rb") as f:
                    while True:
                        chunk = f.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
            finally:
                for p in (tmp_in, tmp_wav):
                    if os.path.isfile(p):
                        try:
                            os.remove(p)
                        except OSError:
                            pass
            return

        if parsed.path == "/render-start":
            if not FFMPEG_INFO["ffmpegPath"] and not probe_ffmpeg_capabilities():
                return self.send_json(500, {"ok": False, "error": "FFmpeg not installed"})
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            spec = json.loads(raw.decode("utf-8"))

            job_id = uuid.uuid4().hex[:12]
            with JOBS_LOCK:
                JOBS[job_id] = {
                    "status": "running",
                    "progress": 0.0,
                    "speed": "—",
                    "detail": "Starting FFmpeg...",
                    "encoderUsed": FFMPEG_INFO["hwEncoder"],
                    "proc": None,
                }

            t = threading.Thread(target=run_render_job, args=(job_id, spec), daemon=True)
            t.start()
            return self.send_json(200, {"ok": True, "jobId": job_id, "hwEncoder": FFMPEG_INFO["hwEncoder"], "hwLabel": FFMPEG_INFO["hwLabel"]})

        if parsed.path == "/render-cancel":
            job_id = (qs.get("jobId") or [""])[0]
            with JOBS_LOCK:
                job = JOBS.get(job_id)
                if job:
                    job["status"] = "cancelled"
                    proc = job.get("proc")
                    if proc and proc.poll() is None:
                        try:
                            proc.terminate()
                        except Exception:
                            pass
            return self.send_json(200, {"ok": True})

        self.send_json(404, {"ok": False, "error": "Not found"})


def cleanup_temp(*_args):
    shutil.rmtree(SESSION_DIR, ignore_errors=True)
    sys.exit(0)


def main():
    parser = argparse.ArgumentParser(description="StudioCut Local FFmpeg Acceleration Bridge")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help="Localhost port (default: 7749)")
    args = parser.parse_args()

    signal.signal(signal.SIGINT, cleanup_temp)
    if hasattr(signal, "SIGTERM"):
        signal.signal(signal.SIGTERM, cleanup_temp)

    found = probe_ffmpeg_capabilities()
    print("=" * 64)
    print("  StudioCut — Local FFmpeg Acceleration Bridge")
    print("=" * 64)
    print(f"  Platform : {FFMPEG_INFO['osLabel']}")
    if found:
        print(f"  FFmpeg   : {FFMPEG_INFO['ffmpegPath']} (v{FFMPEG_INFO['ffmpegVersion']})")
        print(f"  Encoder  : {FFMPEG_INFO['hwLabel']} [{FFMPEG_INFO['hwEncoder']}]")
    else:
        print("  FFmpeg   : NOT FOUND YET!")
        if sys.platform == "win32":
            print("             Install via PowerShell:  winget install Gyan.FFmpeg")
        elif sys.platform == "darwin":
            print("             Install via Terminal  :  brew install ffmpeg")
        print("             (Bridge will auto-detect once installed)")
    print(f"  Listening: http://127.0.0.1:{args.port} (loopback only)")
    print("  Keep this window open while editing in StudioCut. Press Ctrl+C to stop.")
    print("=" * 64)

    server = ThreadingHTTPServer(("127.0.0.1", args.port), BridgeHandler)
    try:
        server.serve_forever()
    finally:
        shutil.rmtree(SESSION_DIR, ignore_errors=True)


if __name__ == "__main__":
    main()
