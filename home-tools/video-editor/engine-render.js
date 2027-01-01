/**
 * StudioCut — Canvas 2D Visual Compositor, Transitions, Generators & Browser Export Engine
 * Supports frame-accurate WebCodecs MP4 (H.264), WebCodecs WebM (VP9), Native MediaRecorder Stream, WAV, and PNG.
 */
(function () {
  'use strict';

  const layerCanvasA = document.createElement('canvas');
  const layerCanvasB = document.createElement('canvas');

  const FILTER_PRESETS = {
    none: { brightness: 100, contrast: 100, saturation: 100, hue: 0, sepia: 0, grayscale: 0, blur: 0, temp: 0, vignette: 0 },
    cinema: { brightness: 98, contrast: 116, saturation: 112, hue: -6, sepia: 8, grayscale: 0, blur: 0, temp: -12, vignette: 35 },
    vivid: { brightness: 104, contrast: 114, saturation: 142, hue: 0, sepia: 0, grayscale: 0, blur: 0, temp: 6, vignette: 10 },
    noir: { brightness: 96, contrast: 132, saturation: 0, hue: 0, sepia: 0, grayscale: 100, blur: 0, temp: 0, vignette: 48 },
    vintage: { brightness: 103, contrast: 94, saturation: 84, hue: 4, sepia: 36, grayscale: 0, blur: 0, temp: 22, vignette: 38 },
    sunset: { brightness: 102, contrast: 108, saturation: 124, hue: -8, sepia: 14, grayscale: 0, blur: 0, temp: 34, vignette: 20 },
    cool: { brightness: 100, contrast: 106, saturation: 90, hue: 8, sepia: 0, grayscale: 0, blur: 0, temp: -32, vignette: 18 },
    dreamy: { brightness: 108, contrast: 92, saturation: 115, hue: 4, sepia: 6, grayscale: 0, blur: 1.2, temp: 10, vignette: 26 }
  };

  function evenInt(n) {
    const r = Math.max(2, Math.round(n));
    return r % 2 === 0 ? r : r + 1;
  }

  function getAspectDimensions(aspect, baseTier = 1080) {
    const tier = Number(baseTier) || 1080;
    let w = 1920;
    let h = 1080;

    if (aspect === '9:16') {
      w = tier;
      h = tier * (16 / 9);
    } else if (aspect === '1:1') {
      w = tier;
      h = tier;
    } else if (aspect === '4:3') {
      h = tier;
      w = tier * (4 / 3);
    } else if (aspect === '21:9') {
      h = tier;
      w = tier * (21 / 9);
    } else {
      h = tier;
      w = tier * (16 / 9);
    }
    return { width: evenInt(w), height: evenInt(h) };
  }

  function ensureLayerSize(canvas, w, h) {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  /**
   * Ensures an uploaded video asset has dual hidden <video> decoders (slotA & slotB)
   * so cross-dissolves work seamlessly even between split segments of the same video file.
   */
  function ensureVideoPool(asset) {
    if (!asset || asset.kind !== 'video') return;
    if (!asset.videoA) {
      asset.videoA = createHiddenVideo(asset.objectUrl);
    }
    if (!asset.videoB) {
      asset.videoB = createHiddenVideo(asset.objectUrl);
    }
  }

  function createHiddenVideo(src) {
    const v = document.createElement('video');
    v.src = src;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    return v;
  }

  function pauseAllAssetVideos(project) {
    if (!project || !project.assets) return;
    for (const asset of project.assets) {
      if (asset.videoA && !asset.videoA.paused) asset.videoA.pause();
      if (asset.videoB && !asset.videoB.paused) asset.videoB.pause();
    }
  }

  /**
   * Coalesced non-blocking seek for live preview scrubbing.
   */
  function scrubSeekVideo(video, targetTime, onReady) {
    if (!video || !isFinite(targetTime)) return;
    const maxDur = isFinite(video.duration) && video.duration > 0 ? Math.max(0, video.duration - 0.01) : targetTime;
    const clamped = Math.max(0, Math.min(maxDur, targetTime));

    if (Math.abs(video.currentTime - clamped) < 0.012 && !video.seeking) {
      return;
    }

    video._desiredScrubTime = clamped;
    if (video._isScrubSeeking) return;

    video._isScrubSeeking = true;
    const finish = () => {
      video.removeEventListener('seeked', finish);
      video._isScrubSeeking = false;
      if (onReady) onReady();
      if (video._desiredScrubTime != null && Math.abs(video.currentTime - video._desiredScrubTime) > 0.02) {
        const nextT = video._desiredScrubTime;
        video._desiredScrubTime = null;
        scrubSeekVideo(video, nextT, onReady);
      }
    };
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = clamped;
    } catch (_) {
      video._isScrubSeeking = false;
    }
  }

  /**
   * Frame-accurate promise-based seek for offline WebCodecs rendering.
   */
  function exactSeekVideo(video, targetTime) {
    return new Promise((resolve) => {
      if (!video) return resolve();

      const doSeek = () => {
        const maxDur = isFinite(video.duration) && video.duration > 0 ? Math.max(0, video.duration - 0.005) : targetTime;
        const clamped = Math.max(0, Math.min(maxDur, targetTime));
        if (!video.paused) video.pause();

        if (Math.abs(video.currentTime - clamped) < 0.004 && video.readyState >= 2 && !video.seeking) {
          return resolve();
        }

        let done = false;
        const timer = setTimeout(() => {
          if (!done) {
            done = true;
            video.removeEventListener('seeked', onSeeked);
            resolve();
          }
        }, 1200);

        const onSeeked = () => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            resolve();
          }
        };

        video.addEventListener('seeked', onSeeked, { once: true });
        try {
          video.currentTime = clamped;
          if (!video.seeking && video.readyState >= 2) {
            onSeeked();
          }
        } catch (_) {
          clearTimeout(timer);
          resolve();
        }
      };

      if (video.readyState >= 1) {
        doSeek();
      } else {
        video.addEventListener('loadedmetadata', doSeek, { once: true });
        setTimeout(resolve, 1500);
      }
    });
  }

  /**
   * Finds the primary V1 clip at `t` plus any outgoing clip participating in an incoming transition.
   */
  function resolveActiveV1State(project, t) {
    const v1 = project.tracks.V1;
    if (!v1 || !v1.clips.length) return { primary: null, outgoing: null, transitionProgress: 1 };

    const sorted = v1.clips.slice().sort((a, b) => a.timelineStart - b.timelineStart);
    let primaryIdx = -1;
    for (let i = 0; i < sorted.length; i++) {
      const c = sorted[i];
      if (t >= c.timelineStart - 0.0005 && t < c.timelineStart + c.duration - 0.0001) {
        primaryIdx = i;
      }
    }

    if (primaryIdx === -1) {
      // Also check upcoming clip for pre-cueing
      const next = sorted.find((c) => c.timelineStart > t);
      return { primary: null, outgoing: null, nextClip: next || null, transitionProgress: 1 };
    }

    const primary = sorted[primaryIdx];
    const localT = Math.max(0, t - primary.timelineStart);
    const nextClip = sorted[primaryIdx + 1] || null;

    const trType = primary.transitionType || 'none';
    const trDur = Math.min(primary.duration * 0.85, Math.max(0.1, primary.transitionDuration || 0.8));

    let outgoing = null;
    let transitionProgress = 1;

    if (trType !== 'none' && localT < trDur && primaryIdx > 0) {
      const prev = sorted[primaryIdx - 1];
      // Outgoing participates if adjacent (within 0.25s gap)
      const prevEnd = prev.timelineStart + prev.duration;
      if (Math.abs(primary.timelineStart - prevEnd) < 0.35) {
        outgoing = prev;
        transitionProgress = Math.max(0, Math.min(1, localT / trDur));
      }
    } else if (trType === 'dip-black' || trType === 'dip-white') {
      if (localT < trDur) {
        transitionProgress = Math.max(0, Math.min(1, localT / trDur));
      }
    }

    return { primary, localT, outgoing, nextClip, transitionProgress, transitionType: trType };
  }

  function clipMediaTime(clip, localTimelineOffset, asset) {
    const speed = clip.speed || 1;
    const raw = (clip.trimStart || 0) + localTimelineOffset * speed;
    if (asset && asset.duration > 0) {
      return Math.max(0, Math.min(asset.duration - 0.005, raw));
    }
    return Math.max(0, raw);
  }

  /**
   * Synchronizes HTML5 <video> elements during live playback or timeline scrubbing.
   */
  function syncMediaLive(project, t, isPlaying, onAsyncFrameReady, masterVolume = 1) {
    const state = resolveActiveV1State(project, t);
    const usedVideos = new Set();

    const syncClipToSlot = (clip, localOffset, preferSlotB, shouldPlay) => {
      if (!clip || clip.kind !== 'video') return null;
      const asset = project.assetsMap.get(clip.assetId);
      if (!asset) return null;
      ensureVideoPool(asset);

      let video = preferSlotB ? asset.videoB : asset.videoA;
      if (usedVideos.has(video)) {
        video = video === asset.videoA ? asset.videoB : asset.videoA;
      }
      usedVideos.add(video);

      // Native element audio fallback for very large (>170MB) offline videos
      const useElemAudio = Boolean(
        shouldPlay &&
        asset.useNativeVideoAudio &&
        !clip.audioDetached &&
        !clip.muted &&
        !project.tracks.V1.muted
      );
      video.muted = !useElemAudio;
      if (useElemAudio) {
        const gain = (clip.volume != null ? clip.volume : 1) * (project.tracks.V1.volume != null ? project.tracks.V1.volume : 1) * masterVolume;
        video.volume = Math.max(0, Math.min(1, gain));
      }

      const targetMediaT = clipMediaTime(clip, localOffset, asset);
      const desiredRate = Math.max(0.25, Math.min(4, clip.speed || 1));
      if (Math.abs(video.playbackRate - desiredRate) > 0.01) {
        video.playbackRate = desiredRate;
      }

      if (shouldPlay) {
        const drift = Math.abs(video.currentTime - targetMediaT);
        if (drift > 0.15) {
          try { video.currentTime = targetMediaT; } catch (_) {}
        }
        if (video.paused) {
          video.play().catch(() => {});
        }
      } else {
        if (!video.paused) video.pause();
        scrubSeekVideo(video, targetMediaT, onAsyncFrameReady);
      }

      return video;
    };

    let primaryVideoEl = null;
    let outgoingVideoEl = null;

    if (state.primary && state.primary.kind === 'video') {
      primaryVideoEl = syncClipToSlot(state.primary, state.localT, false, isPlaying);
    }

    if (state.outgoing && state.outgoing.kind === 'video') {
      const outLocalT = state.outgoing.duration + state.localT;
      outgoingVideoEl = syncClipToSlot(state.outgoing, outLocalT, true, isPlaying);
    } else if (isPlaying && state.nextClip && state.nextClip.kind === 'video') {
      // Pre-cue upcoming clip 1.2s ahead so cut boundary has zero frame delay
      const timeUntilNext = state.nextClip.timelineStart - t;
      if (timeUntilNext >= 0 && timeUntilNext < 1.2) {
        syncClipToSlot(state.nextClip, 0, true, false);
      }
    }

    // Pause unused video elements
    for (const asset of project.assets) {
      if (asset.videoA && !usedVideos.has(asset.videoA)) {
        asset.videoA.muted = true;
        if (!asset.videoA.paused) asset.videoA.pause();
      }
      if (asset.videoB && !usedVideos.has(asset.videoB)) {
        asset.videoB.muted = true;
        if (!asset.videoB.paused) asset.videoB.pause();
      }
    }

    return { state, primaryVideoEl, outgoingVideoEl };
  }

  /**
   * Frame-accurate async media sync for WebCodecs export.
   */
  async function syncMediaExactForExport(project, t) {
    const state = resolveActiveV1State(project, t);
    let primaryVideoEl = null;
    let outgoingVideoEl = null;

    if (state.primary && state.primary.kind === 'video') {
      const asset = project.assetsMap.get(state.primary.assetId);
      if (asset) {
        ensureVideoPool(asset);
        primaryVideoEl = asset.videoA;
        await exactSeekVideo(primaryVideoEl, clipMediaTime(state.primary, state.localT, asset));
      }
    }

    if (state.outgoing && state.outgoing.kind === 'video') {
      const asset = project.assetsMap.get(state.outgoing.assetId);
      if (asset) {
        ensureVideoPool(asset);
        outgoingVideoEl = (primaryVideoEl === asset.videoA) ? asset.videoB : asset.videoA;
        const outLocalT = state.outgoing.duration + state.localT;
        await exactSeekVideo(outgoingVideoEl, clipMediaTime(state.outgoing, outLocalT, asset));
      }
    }

    return { state, primaryVideoEl, outgoingVideoEl };
  }

  /**
   * Draws procedural Generated Visual Clips (Title Slates, Film Countdown, Color Mattes, SMPTE Bars).
   */
  function drawGeneratorScene(ctx, w, h, clip, localT) {
    const dur = Math.max(0.1, clip.duration || 3);
    const progress = Math.max(0, Math.min(1, localT / dur));
    const gen = clip.generator || { subtype: 'slate' };
    const s = h / 1080;

    ctx.save();

    if (gen.subtype === 'countdown') {
      ctx.fillStyle = '#18181b';
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.34;
      const secPhase = localT % 1;
      const countNum = Math.max(1, Math.ceil(dur - localT));

      // Sweeping radar wedge
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius * 1.4, -Math.PI / 2, -Math.PI / 2 + secPhase * Math.PI * 2);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fill();
      ctx.restore();

      // Film grain crosshairs & rings
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.65)';
      ctx.lineWidth = Math.max(2, 3 * s);
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.82, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = Math.max(1, 2 * s);
      ctx.beginPath();
      ctx.moveTo(0, cy); ctx.lineTo(w, cy);
      ctx.moveTo(cx, 0); ctx.lineTo(cx, h);
      ctx.stroke();

      // Countdown digit
      ctx.fillStyle = '#f8fafc';
      ctx.font = `800 ${Math.round(290 * s)}px Montserrat, Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(countNum), cx, cy + 8 * s);
    } else if (gen.subtype === 'smpte') {
      const topColors = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
      const midColors = ['#0000c0', '#131313', '#c000c0', '#131313', '#00c0c0', '#131313', '#c0c0c0'];
      const bw = w / 7;
      for (let i = 0; i < 7; i++) {
        ctx.fillStyle = topColors[i];
        ctx.fillRect(i * bw, 0, bw + 1, h * 0.67);
        ctx.fillStyle = midColors[i];
        ctx.fillRect(i * bw, h * 0.67, bw + 1, h * 0.08);
      }
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, h * 0.75, w, h * 0.25);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(w * 0.18, h * 0.75, w * 0.18, h * 0.25);
    } else if (gen.subtype === 'matte') {
      if (gen.color2 && gen.color2 !== gen.color1) {
        const angle = progress * Math.PI * 0.35;
        const gx = Math.cos(angle) * w;
        const gy = Math.sin(angle) * h;
        const grad = ctx.createLinearGradient(0, 0, gx, gy || h);
        grad.addColorStop(0, gen.color1 || '#0f172a');
        grad.addColorStop(1, gen.color2 || '#2563eb');
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = gen.color1 || '#000000';
      }
      ctx.fillRect(0, 0, w, h);
    } else {
      // Custom Animated Title / Intro Slate
      const c1 = gen.color1 || '#1e3a8a';
      const c2 = gen.color2 || '#38bdf8';
      const theme = gen.theme || 'cinema';

      const bgGrad = ctx.createRadialGradient(
        w * (0.5 + Math.sin(progress * Math.PI) * 0.08),
        h * 0.42,
        w * 0.05,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.75
      );
      if (theme === 'sunset') {
        bgGrad.addColorStop(0, '#7c2d12');
        bgGrad.addColorStop(0.55, c1);
        bgGrad.addColorStop(1, '#090612');
      } else if (theme === 'minimal') {
        bgGrad.addColorStop(0, '#182235');
        bgGrad.addColorStop(1, '#060911');
      } else {
        bgGrad.addColorStop(0, c1);
        bgGrad.addColorStop(1, '#040711');
      }
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      if (theme === 'neon') {
        // Perspective cyber grid
        ctx.strokeStyle = c2;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = Math.max(1, 1.5 * s);
        const horizon = h * 0.58;
        for (let i = -8; i <= 8; i++) {
          ctx.beginPath();
          ctx.moveTo(w / 2 + i * 45 * s, horizon);
          ctx.lineTo(w / 2 + i * 240 * s, h);
          ctx.stroke();
        }
        const scroll = (localT * 60 * s) % (40 * s);
        for (let y = horizon; y < h; y += 38 * s) {
          ctx.beginPath();
          ctx.moveTo(0, y + scroll * 0.4);
          ctx.lineTo(w, y + scroll * 0.4);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else {
        // Subtle floating bokeh orbs
        ctx.fillStyle = c2;
        for (let i = 0; i < 9; i++) {
          const ox = ((i * 217 + localT * (22 + i * 4)) % (w + 160)) - 80;
          const oy = h * (0.18 + ((i * 37) % 64) / 100);
          const rad = (18 + (i % 4) * 16) * s;
          ctx.globalAlpha = 0.08 + (i % 3) * 0.04;
          ctx.beginPath();
          ctx.arc(ox, oy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // Smooth title entrance
      const enter = Math.min(1, localT / 0.55);
      const ease = 1 - Math.pow(1 - enter, 3);
      const liftY = (1 - ease) * 28 * s;

      ctx.globalAlpha = ease;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Headline
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = 22 * s;
      ctx.font = `800 ${Math.round(78 * s)}px Montserrat, Inter, sans-serif`;
      ctx.fillText(gen.title || 'UNTITLED SCENE', w / 2, h * 0.45 + liftY);

      // Accent rule
      ctx.shadowBlur = 0;
      const lineW = 160 * s * ease;
      ctx.fillStyle = c2;
      ctx.fillRect(w / 2 - lineW / 2, h * 0.53 + liftY, lineW, Math.max(2, 4 * s));

      // Subtitle
      if (gen.subtitle) {
        ctx.fillStyle = '#cbd5e1';
        ctx.font = `500 ${Math.round(32 * s)}px Inter, sans-serif`;
        ctx.fillText(gen.subtitle, w / 2, h * 0.60 + liftY);
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function buildCssFilter(clip) {
    const b = clip.brightness != null ? clip.brightness : 100;
    const c = clip.contrast != null ? clip.contrast : 100;
    const s = clip.saturation != null ? clip.saturation : 100;
    const h = clip.hue != null ? clip.hue : 0;
    const sep = clip.sepia != null ? clip.sepia : 0;
    const gray = clip.grayscale != null ? clip.grayscale : 0;
    const blur = clip.blur != null ? clip.blur : 0;

    if (b === 100 && c === 100 && s === 100 && h === 0 && sep === 0 && gray === 0 && blur === 0) {
      return 'none';
    }

    const parts = [];
    if (b !== 100) parts.push(`brightness(${b}%)`);
    if (c !== 100) parts.push(`contrast(${c}%)`);
    if (s !== 100) parts.push(`saturate(${s}%)`);
    if (h !== 0) parts.push(`hue-rotate(${h}deg)`);
    if (sep > 0) parts.push(`sepia(${sep}%)`);
    if (gray > 0) parts.push(`grayscale(${gray}%)`);
    if (blur > 0) parts.push(`blur(${blur}px)`);
    return parts.join(' ');
  }

  /**
   * Renders a single visual clip (video, image, or generator) onto `targetCtx` of size `w x h`.
   */
  function drawSingleVisualClip(targetCtx, w, h, project, clip, localT, videoSlotEl) {
    targetCtx.save();

    // Calculate clip opacity + visual fade-in / fade-out
    const dur = Math.max(0.05, clip.duration || 1);
    let alpha = clip.opacity != null ? clip.opacity : 1;
    const vFadeIn = clip.videoFadeIn || 0;
    const vFadeOut = clip.videoFadeOut || 0;
    if (vFadeIn > 0 && localT < vFadeIn) alpha *= Math.max(0, localT / vFadeIn);
    if (vFadeOut > 0 && localT > dur - vFadeOut) alpha *= Math.max(0, (dur - localT) / vFadeOut);

    targetCtx.globalAlpha = Math.max(0, Math.min(1, alpha));
    const cssFilter = buildCssFilter(clip);

    if (clip.kind === 'generator') {
      if (cssFilter !== 'none') targetCtx.filter = cssFilter;
      drawGeneratorScene(targetCtx, w, h, clip, localT);
      targetCtx.filter = 'none';
    } else {
      const asset = project.assetsMap.get(clip.assetId);
      const sourceEl = clip.kind === 'video' ? videoSlotEl : (asset ? asset.imageEl : null);
      const srcW = clip.kind === 'video'
        ? (sourceEl && sourceEl.videoWidth) || (asset && asset.width) || w
        : (sourceEl && sourceEl.naturalWidth) || (asset && asset.width) || w;
      const srcH = clip.kind === 'video'
        ? (sourceEl && sourceEl.videoHeight) || (asset && asset.height) || h
        : (sourceEl && sourceEl.naturalHeight) || (asset && asset.height) || h;

      if (sourceEl && srcW > 0 && srcH > 0) {
        const fitMode = clip.fitMode || 'contain';

        // Optional Blurred Background Fill for letterboxed clips
        if (clip.blurBg && fitMode === 'contain') {
          targetCtx.save();
          const bgScale = Math.max(w / srcW, h / srcH) * 1.12;
          const bw = srcW * bgScale;
          const bh = srcH * bgScale;
          targetCtx.filter = `blur(${Math.round(22 * (h / 1080))}px) brightness(58%)`;
          targetCtx.drawImage(sourceEl, (w - bw) / 2, (h - bh) / 2, bw, bh);
          targetCtx.restore();
        }

        // Compute base draw rect from fitMode
        let drawW = w;
        let drawH = h;
        if (fitMode === 'contain') {
          const ratio = Math.min(w / srcW, h / srcH);
          drawW = srcW * ratio;
          drawH = srcH * ratio;
        } else if (fitMode === 'cover') {
          const ratio = Math.max(w / srcW, h / srcH);
          drawW = srcW * ratio;
          drawH = srcH * ratio;
        }

        // Ken Burns motion interpolation
        const progress = Math.max(0, Math.min(1, localT / dur));
        let kbScale = 1;
        let kbPanX = 0;
        if (clip.kenBurns === 'zoom-in') kbScale = 1 + 0.16 * progress;
        else if (clip.kenBurns === 'zoom-out') kbScale = 1.16 - 0.16 * progress;
        else if (clip.kenBurns === 'pan-right') { kbScale = 1.14; kbPanX = (-0.06 + 0.12 * progress) * w; }
        else if (clip.kenBurns === 'pan-left') { kbScale = 1.14; kbPanX = (0.06 - 0.12 * progress) * w; }

        const userScale = (clip.scale != null ? clip.scale : 1) * kbScale;
        const panX = ((clip.panX || 0) / 100) * w + kbPanX;
        const panY = ((clip.panY || 0) / 100) * h;
        const rotRad = ((clip.rotation || 0) * Math.PI) / 180;
        const flipX = clip.flipH ? -1 : 1;
        const flipY = clip.flipV ? -1 : 1;

        targetCtx.save();
        targetCtx.translate(w / 2 + panX, h / 2 + panY);
        if (rotRad !== 0) targetCtx.rotate(rotRad);
        targetCtx.scale(userScale * flipX, userScale * flipY);
        if (cssFilter !== 'none') targetCtx.filter = cssFilter;

        targetCtx.drawImage(sourceEl, -drawW / 2, -drawH / 2, drawW, drawH);
        targetCtx.restore();
      }
    }

    // Color Temperature Tint (warm amber / cool blue)
    const temp = clip.temp || 0;
    if (Math.abs(temp) > 1) {
      targetCtx.save();
      targetCtx.globalCompositeOperation = 'soft-light';
      targetCtx.fillStyle = temp > 0
        ? `rgba(255, 160, 64, ${Math.min(0.45, Math.abs(temp) / 140)})`
        : `rgba(56, 165, 255, ${Math.min(0.45, Math.abs(temp) / 140)})`;
      targetCtx.fillRect(0, 0, w, h);
      targetCtx.restore();
    }

    // Vignette overlay
    const vig = clip.vignette || 0;
    if (vig > 1) {
      targetCtx.save();
      const rad = Math.max(w, h) * 0.68;
      const g = targetCtx.createRadialGradient(w / 2, h / 2, rad * 0.35, w / 2, h / 2, rad);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, `rgba(0,0,0,${Math.min(0.88, vig / 100)})`);
      targetCtx.fillStyle = g;
      targetCtx.fillRect(0, 0, w, h);
      targetCtx.restore();
    }

    targetCtx.restore();
  }

  /**
   * Blends outgoing layerA and incoming layerB according to `transitionType` and `p` (0..1).
   */
  function compositeTransition(ctx, w, h, layerA, layerB, hasOutgoing, type, p) {
    const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;

    if (type === 'dip-black' || type === 'dip-white') {
      const dipColor = type === 'dip-white' ? '#ffffff' : '#000000';
      if (p < 0.5 && hasOutgoing) {
        const sub = p * 2;
        ctx.drawImage(layerA, 0, 0);
        ctx.fillStyle = dipColor;
        ctx.globalAlpha = sub;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
      } else {
        const sub = hasOutgoing ? (p - 0.5) * 2 : p;
        ctx.fillStyle = dipColor;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = Math.max(0, Math.min(1, sub));
        ctx.drawImage(layerB, 0, 0);
        ctx.globalAlpha = 1;
      }
      return;
    }

    if (!hasOutgoing) {
      ctx.globalAlpha = ease;
      ctx.drawImage(layerB, 0, 0);
      ctx.globalAlpha = 1;
      return;
    }

    if (type === 'dissolve') {
      ctx.drawImage(layerA, 0, 0);
      ctx.globalAlpha = ease;
      ctx.drawImage(layerB, 0, 0);
      ctx.globalAlpha = 1;
    } else if (type === 'wipe-right') {
      ctx.drawImage(layerA, 0, 0);
      const splitX = w * ease;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, h);
      ctx.clip();
      ctx.drawImage(layerB, 0, 0);
      ctx.restore();
    } else if (type === 'wipe-left') {
      ctx.drawImage(layerA, 0, 0);
      const splitX = w * (1 - ease);
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, w - splitX, h);
      ctx.clip();
      ctx.drawImage(layerB, 0, 0);
      ctx.restore();
    } else if (type === 'slide-left') {
      const offset = w * ease;
      ctx.drawImage(layerA, -offset, 0);
      ctx.drawImage(layerB, w - offset, 0);
    } else if (type === 'slide-up') {
      const offset = h * ease;
      ctx.drawImage(layerA, 0, -offset);
      ctx.drawImage(layerB, 0, h - offset);
    } else if (type === 'zoom-cross') {
      ctx.save();
      const sA = 1 + ease * 0.45;
      ctx.translate(w / 2, h / 2);
      ctx.scale(sA, sA);
      ctx.drawImage(layerA, -w / 2, -h / 2);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = ease;
      const sB = 0.72 + ease * 0.28;
      ctx.translate(w / 2, h / 2);
      ctx.scale(sB, sB);
      ctx.drawImage(layerB, -w / 2, -h / 2);
      ctx.restore();
    } else {
      ctx.drawImage(layerB, 0, 0);
    }
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  /**
   * Renders all active T1 Text & Title overlays at timestamp `t`.
   */
  function drawTextOverlays(ctx, w, h, project, t, options = {}) {
    const t1 = project.tracks.T1;
    if (!t1 || t1.muted) return;

    const scaleFactor = h / 1080;

    for (const clip of t1.clips) {
      if (clip.muted) continue;
      if (t < clip.timelineStart || t >= clip.timelineStart + clip.duration) {
        clip._hitBounds = null;
        continue;
      }

      const localT = t - clip.timelineStart;
      const dur = Math.max(0.1, clip.duration);
      const anim = clip.animation || 'fade';
      const animInDur = Math.min(0.45, dur * 0.35);
      const animOutDur = Math.min(0.4, dur * 0.35);

      let alpha = clip.opacity != null ? clip.opacity : 1;
      let offsetY = 0;
      let animScale = 1;
      let charLimit = Infinity;

      if (anim === 'fade') {
        if (localT < animInDur) alpha *= localT / animInDur;
        if (localT > dur - animOutDur) alpha *= Math.max(0, (dur - localT) / animOutDur);
      } else if (anim === 'slide-up') {
        if (localT < animInDur) {
          const p = localT / animInDur;
          const ease = 1 - Math.pow(1 - p, 3);
          alpha *= ease;
          offsetY = (1 - ease) * 38 * scaleFactor;
        } else if (localT > dur - animOutDur) {
          alpha *= Math.max(0, (dur - localT) / animOutDur);
        }
      } else if (anim === 'pop') {
        if (localT < animInDur) {
          const p = localT / animInDur;
          animScale = 0.65 + 0.35 * Math.sin(p * Math.PI * 0.65) / Math.sin(Math.PI * 0.65);
          alpha *= Math.min(1, p * 1.6);
        } else if (localT > dur - animOutDur) {
          alpha *= Math.max(0, (dur - localT) / animOutDur);
        }
      } else if (anim === 'typewriter') {
        const fullLen = (clip.text || '').length;
        const typeDur = Math.min(1.4, dur * 0.65);
        charLimit = Math.max(1, Math.floor((localT / typeDur) * fullLen));
        if (localT > dur - animOutDur) alpha *= Math.max(0, (dur - localT) / animOutDur);
      }

      const rawText = (clip.text || 'Text').slice(0, charLimit);
      const lines = rawText.split('\n');
      const fontSize = Math.max(10, Math.round((clip.fontSize || 64) * scaleFactor));
      const fontWeight = clip.fontWeight || '700';
      const fontFamily = clip.fontFamily || 'Inter, sans-serif';
      const lineHeight = fontSize * 1.24;

      ctx.save();
      ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;

      let maxLineW = 20;
      for (const line of lines) {
        const mw = ctx.measureText(line).width;
        if (mw > maxLineW) maxLineW = mw;
      }

      const blockH = lines.length * lineHeight;
      const padX = (clip.bgPadding != null ? clip.bgPadding : 22) * scaleFactor;
      const padY = (clip.bgPadding != null ? clip.bgPadding * 0.55 : 12) * scaleFactor;

      const cx = ((clip.x != null ? clip.x : 50) / 100) * w;
      const cy = ((clip.y != null ? clip.y : 50) / 100) * h + offsetY;

      const boxW = maxLineW + padX * 2;
      const boxH = blockH + padY * 2;

      // Save normalized hit bounds for direct canvas dragging in preview
      if (options.isPreview) {
        clip._hitBounds = {
          x: cx - boxW / 2,
          y: cy - boxH / 2,
          w: boxW,
          h: boxH
        };
      }

      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(cx, cy);
      if (clip.rotation) ctx.rotate((clip.rotation * Math.PI) / 180);
      if (animScale !== 1) ctx.scale(animScale, animScale);

      // Background box / pill
      if ((clip.bgOpacity || 0) > 0.01) {
        ctx.save();
        ctx.globalAlpha *= clip.bgOpacity;
        ctx.fillStyle = clip.bgColor || '#000000';
        roundRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, (clip.bgRadius != null ? clip.bgRadius : 12) * scaleFactor);
        ctx.fill();
        if (clip.accentBar) {
          ctx.fillStyle = clip.accentColor || '#38bdf8';
          ctx.fillRect(-boxW / 2, -boxH / 2, Math.max(4, 7 * scaleFactor), boxH);
        }
        ctx.restore();
      }

      // Text rendering
      ctx.textAlign = clip.align || 'center';
      ctx.textBaseline = 'middle';
      const alignX = clip.align === 'left' ? -maxLineW / 2 : clip.align === 'right' ? maxLineW / 2 : 0;

      if (clip.shadow !== false) {
        ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
        ctx.shadowBlur = 10 * scaleFactor;
        ctx.shadowOffsetY = 3 * scaleFactor;
      }

      const startY = -((lines.length - 1) * lineHeight) / 2;
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineHeight;
        if ((clip.strokeWidth || 0) > 0) {
          ctx.lineWidth = clip.strokeWidth * scaleFactor * 2;
          ctx.lineJoin = 'round';
          ctx.strokeStyle = clip.strokeColor || '#000000';
          ctx.strokeText(line, alignX, ly);
        }
        ctx.fillStyle = clip.color || '#ffffff';
        ctx.fillText(line, alignX, ly);
      });

      // Selection bounding frame in preview monitor
      if (options.isPreview && options.selectedClipId === clip.id) {
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = '#60a5fa';
        ctx.lineWidth = Math.max(1.5, 2 * scaleFactor);
        ctx.setLineDash([6 * scaleFactor, 4 * scaleFactor]);
        ctx.strokeRect(-boxW / 2 - 4, -boxH / 2 - 4, boxW + 8, boxH + 8);
      }

      ctx.restore();
    }
  }

  function drawSafeGuides(ctx, w, h) {
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1;

    // Rule of thirds
    ctx.beginPath();
    ctx.moveTo(w / 3, 0); ctx.lineTo(w / 3, h);
    ctx.moveTo((2 * w) / 3, 0); ctx.lineTo((2 * w) / 3, h);
    ctx.moveTo(0, h / 3); ctx.lineTo(w, h / 3);
    ctx.moveTo(0, (2 * h) / 3); ctx.lineTo(w, (2 * h) / 3);
    ctx.stroke();

    // Title safe 10% inset
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.strokeRect(w * 0.08, h * 0.08, w * 0.84, h * 0.84);
    ctx.restore();
  }

  function renderSingleVisualClipToCanvas(canvas, project, clip, localT) {
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.fillStyle = project.canvasBg || '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawSingleVisualClip(ctx, canvas.width, canvas.height, project, clip, localT, null);
    ctx.restore();
  }

  function renderSingleTextClipPng(tClip, width, height) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d');
    const steadyClip = { ...tClip, timelineStart: 0, duration: 10, animation: 'none' };
    const fakeProj = {
      tracks: { T1: { muted: false, clips: [steadyClip] } }
    };
    drawTextOverlays(ctx, width, height, fakeProj, 5, { isPreview: false });
    return c.toDataURL('image/png');
  }

  /**
   * Master frame renderer used identically by both the Live Preview Monitor and the Browser Exporter.
   */
  function renderCompositionFrame(canvas, project, t, mediaSyncResult, options = {}) {
    const w = canvas.width;
    const h = canvas.height;
    const ctx = canvas.getContext('2d');

    ctx.save();
    ctx.fillStyle = project.canvasBg || '#000000';
    ctx.fillRect(0, 0, w, h);

    const { state, primaryVideoEl, outgoingVideoEl } = mediaSyncResult || {
      state: resolveActiveV1State(project, t),
      primaryVideoEl: null,
      outgoingVideoEl: null
    };

    if (state && state.primary) {
      const inTransition = state.transitionProgress < 0.999 && state.transitionType && state.transitionType !== 'none';

      if (inTransition) {
        ensureLayerSize(layerCanvasA, w, h);
        ensureLayerSize(layerCanvasB, w, h);
        const ctxA = layerCanvasA.getContext('2d');
        const ctxB = layerCanvasB.getContext('2d');

        ctxA.fillStyle = project.canvasBg || '#000000';
        ctxA.fillRect(0, 0, w, h);
        ctxB.fillStyle = project.canvasBg || '#000000';
        ctxB.fillRect(0, 0, w, h);

        if (state.outgoing) {
          const outLocalT = state.outgoing.duration + state.localT;
          drawSingleVisualClip(ctxA, w, h, project, state.outgoing, outLocalT, outgoingVideoEl);
        }

        drawSingleVisualClip(ctxB, w, h, project, state.primary, state.localT, primaryVideoEl);
        compositeTransition(ctx, w, h, layerCanvasA, layerCanvasB, Boolean(state.outgoing), state.transitionType, state.transitionProgress);
      } else {
        drawSingleVisualClip(ctx, w, h, project, state.primary, state.localT, primaryVideoEl);
      }
    }

    // Overlay T1 text & titles
    drawTextOverlays(ctx, w, h, project, t, options);

    if (options.isPreview && options.showGuides) {
      drawSafeGuides(ctx, w, h);
    }

    ctx.restore();
  }

  /**
   * Probes WebCodecs VideoEncoder for best supported H.264 profile at target resolution/fps.
   */
  async function findSupportedAvcConfig(width, height, fps, bitrate) {
    if (typeof VideoEncoder === 'undefined') return null;
    const candidates = [
      'avc1.640033', // High L5.1 (supports 4K)
      'avc1.640028', // High L4.0 (1080p)
      'avc1.4d002a', // Main L4.2
      'avc1.4d0028', // Main L4.0
      'avc1.420028', // Baseline L4.0
      'avc1.42001f'  // Baseline L3.1 (720p)
    ];

    for (const codec of candidates) {
      try {
        const cfg = {
          codec,
          width,
          height,
          bitrate,
          framerate: fps,
          avc: { format: 'avc' }
        };
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res && res.supported) return cfg;
      } catch (_) {}
    }
    return null;
  }

  async function findSupportedVpConfig(width, height, fps, bitrate) {
    if (typeof VideoEncoder === 'undefined') return null;
    const candidates = [
      { codec: 'vp09.00.10.08', muxCodec: 'V_VP9' },
      { codec: 'vp8', muxCodec: 'V_VP8' }
    ];
    for (const item of candidates) {
      try {
        const cfg = { codec: item.codec, width, height, bitrate, framerate: fps };
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res && res.supported) return { config: cfg, muxCodec: item.muxCodec };
      } catch (_) {}
    }
    return null;
  }

  async function findSupportedAudioConfig(container) {
    if (typeof AudioEncoder === 'undefined') return null;
    const candidates = container === 'mp4'
      ? [
          { codec: 'mp4a.40.2', muxCodec: 'aac', sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 },
          { codec: 'opus', muxCodec: 'opus', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }
        ]
      : [
          { codec: 'opus', muxCodec: 'A_OPUS', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }
        ];

    for (const c of candidates) {
      try {
        const cfg = {
          codec: c.codec,
          sampleRate: c.sampleRate,
          numberOfChannels: c.numberOfChannels,
          bitrate: c.bitrate
        };
        const res = await AudioEncoder.isConfigSupported(cfg);
        if (res && res.supported) return { config: cfg, muxCodec: c.muxCodec };
      } catch (_) {}
    }
    return null;
  }

  /**
   * Feeds a rendered stereo AudioBuffer into WebCodecs AudioEncoder in 4096-frame planar chunks.
   */
  async function encodeAudioBufferWithWebCodecs(audioBuffer, audioConfig, onChunk) {
    let encoderErr = null;
    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => onChunk(chunk, meta),
      error: (err) => { encoderErr = err; }
    });
    audioEncoder.configure(audioConfig);

    const sampleRate = audioBuffer.sampleRate;
    const totalFrames = audioBuffer.length;
    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

    const chunkFrames = 4096;
    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      if (encoderErr) throw encoderErr;
      const frames = Math.min(chunkFrames, totalFrames - offset);
      const planar = new Float32Array(frames * 2);
      planar.set(ch0.subarray(offset, offset + frames), 0);
      planar.set(ch1.subarray(offset, offset + frames), frames);

      const timestampUs = Math.round((offset / sampleRate) * 1_000_000);
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: 2,
        timestamp: timestampUs,
        data: planar
      });

      audioEncoder.encode(audioData);
      audioData.close();

      if (audioEncoder.encodeQueueSize > 24) {
        await new Promise((r) => setTimeout(r, 8));
      }
    }

    await audioEncoder.flush();
    audioEncoder.close();
    if (encoderErr) throw encoderErr;
  }

  /**
   * Main Export Pipeline with Automatic Local FFmpeg Acceleration + Seamless Browser Fallback:
   * - auto-mp4 / auto-webm: Uses Local FFmpeg (NVENC / VideoToolbox / QSV / AMF / libx264) if detected on Windows/Mac,
   *   and automatically falls back to in-browser WebCodecs / MediaRecorder if not detected!
   * - mp4-webcodecs / webm-webcodecs / stream-recorder: Forced 100% browser-only rendering.
   * - wav-audio: Uses Local FFmpeg if large native-audio files exist & bridge is online, else instant OfflineAudioContext WAV.
   */
  async function exportProject(project, settings, callbacks, cancelToken) {
    const {
      format = 'auto-mp4',
      width = 1920,
      height = 1080,
      fps = 30,
      bitrate = 8_000_000,
      duration = 5
    } = settings;

    const onProgress = callbacks.onProgress || (() => {});
    const safeDuration = Math.max(0.2, duration);

    // 0. Local FFmpeg Acceleration (Auto-detect & Auto-fallback to Browser if not running!)
    const wantsAutoLocal = (format === 'auto-mp4' || format === 'auto-webm');
    const hasUnbufferedLargeVideo = project.assets.some((a) => a.useNativeVideoAudio && !a.audioBuffer);

    if ((wantsAutoLocal || (format === 'wav-audio' && hasUnbufferedLargeVideo)) && window.VEFfmpeg) {
      const bridgeOnline = await window.VEFfmpeg.probeStatus();
      if (bridgeOnline) {
        try {
          const outContainer = format === 'auto-webm' ? 'webm' : (format === 'wav-audio' ? 'wav' : 'mp4');
          return await window.VEFfmpeg.renderProjectViaBridge(
            project,
            { outContainer, width, height, fps, bitrate, duration: safeDuration, useHwAccel: true },
            callbacks,
            cancelToken
          );
        } catch (bridgeErr) {
          if (cancelToken && cancelToken.cancelled) throw bridgeErr;
          console.warn('Local FFmpeg render failed; falling back to browser renderer:', bridgeErr);
          onProgress('Local FFmpeg unavailable — falling back to Browser Engine...', 6, bridgeErr.message || 'Automatic browser fallback');
        }
      }
    }

    const browserFormat = format === 'auto-mp4'
      ? 'mp4-webcodecs'
      : (format === 'auto-webm' ? 'webm-webcodecs' : format);

    // 1. WAV Audio-Only Export (Browser OfflineAudioContext)
    if (browserFormat === 'wav-audio') {
      onProgress('Mixing all audio & music tracks...', 25, 'Running 48kHz stereo offline mixdown');
      const mixed = await window.VEAudio.renderOfflineMix(project, safeDuration, 48000);
      if (cancelToken && cancelToken.cancelled) throw new Error('Render cancelled');
      onProgress('Encoding 16-bit Stereo WAV...', 80, `${mixed.duration.toFixed(2)}s master mix`);
      const wavBlob = window.VEAudio.encodeWavBlob(mixed);
      onProgress('Master WAV ready!', 100, 'Complete (Browser Engine)');
      return { blob: wavBlob, ext: 'wav', mime: 'audio/wav', isAudioOnly: true, renderedVia: 'Browser WebAudio' };
    }

    // 2. Try Frame-Accurate WebCodecs MP4 or WebM
    if (browserFormat === 'mp4-webcodecs' || browserFormat === 'webm-webcodecs') {
      const wantMp4 = browserFormat === 'mp4-webcodecs';
      const hasMp4Muxer = typeof window.Mp4Muxer !== 'undefined' && window.Mp4Muxer.Muxer;
      const hasWebmMuxer = typeof window.WebMMuxer !== 'undefined' && window.WebMMuxer.Muxer;

      let canUseWebCodecs = false;
      let videoCfg = null;
      let muxVideoCodec = 'avc';

      if (wantMp4 && hasMp4Muxer) {
        videoCfg = await findSupportedAvcConfig(width, height, fps, bitrate);
        if (videoCfg) {
          canUseWebCodecs = true;
          muxVideoCodec = 'avc';
        }
      } else if (!wantMp4 && hasWebmMuxer) {
        const vp = await findSupportedVpConfig(width, height, fps, bitrate);
        if (vp) {
          videoCfg = vp.config;
          muxVideoCodec = vp.muxCodec;
          canUseWebCodecs = true;
        }
      }

      if (canUseWebCodecs) {
        return await runWebCodecsExport({
          project,
          wantMp4,
          videoCfg,
          muxVideoCodec,
          width,
          height,
          fps,
          safeDuration,
          onProgress,
          cancelToken
        });
      }
      // Graceful fallback to Universal Native Stream Recorder if muxer CDN blocked or codec unsupported
      onProgress('Switching to Native Browser Stream Recorder...', 5, 'WebCodecs muxer unavailable in this environment');
    }

    // 3. Universal Native Browser MediaRecorder Stream Render
    return await runStreamRecorderExport({
      project,
      width,
      height,
      fps,
      bitrate,
      safeDuration,
      onProgress,
      cancelToken
    });
  }

  async function runWebCodecsExport(opts) {
    const {
      project,
      wantMp4,
      videoCfg,
      muxVideoCodec,
      width,
      height,
      fps,
      safeDuration,
      onProgress,
      cancelToken
    } = opts;

    pauseAllAssetVideos(project);

    const hasAudibleEvents = window.VEAudio.collectAudibleEvents(project, safeDuration).length > 0;
    const audioSupport = hasAudibleEvents ? await findSupportedAudioConfig(wantMp4 ? 'mp4' : 'webm') : null;

    const MuxLib = wantMp4 ? window.Mp4Muxer : window.WebMMuxer;
    const target = new MuxLib.ArrayBufferTarget();

    const muxerOpts = wantMp4
      ? {
          target,
          video: { codec: 'avc', width, height },
          fastStart: 'in-memory',
          firstTimestampBehavior: 'offset'
        }
      : {
          target,
          video: { codec: muxVideoCodec, width, height, frameRate: fps },
          firstTimestampBehavior: 'offset'
        };

    if (audioSupport) {
      muxerOpts.audio = {
        codec: audioSupport.muxCodec,
        sampleRate: audioSupport.config.sampleRate,
        numberOfChannels: audioSupport.config.numberOfChannels
      };
    }

    const muxer = new MuxLib.Muxer(muxerOpts);

    // Step A: Mix and encode all audio tracks first (takes <0.3s!)
    if (audioSupport) {
      onProgress('Mixing multi-track audio...', 4, 'Rendering A1, M1, M2 & V1 audio');
      const mixedBuffer = await window.VEAudio.renderOfflineMix(project, safeDuration, audioSupport.config.sampleRate);
      if (cancelToken && cancelToken.cancelled) throw new Error('Render cancelled');

      onProgress('Encoding stereo audio stream...', 9, `${audioSupport.config.codec.toUpperCase()} @ 48kHz`);
      await encodeAudioBufferWithWebCodecs(mixedBuffer, audioSupport.config, (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      });
    }

    // Step B: Frame-by-frame video composition & hardware H.264 / VP9 encoding
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = width;
    exportCanvas.height = height;

    let videoErr = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => { videoErr = err; }
    });
    videoEncoder.configure(videoCfg);

    const totalFrames = Math.max(1, Math.ceil(safeDuration * fps));
    const frameDurationUs = Math.round(1_000_000 / fps);
    const keyframeInterval = Math.max(1, Math.round(fps * 2));
    const tStartWall = performance.now();

    try {
      for (let f = 0; f < totalFrames; f++) {
        if (cancelToken && cancelToken.cancelled) {
          throw new Error('Render cancelled');
        }
        if (videoErr) throw videoErr;

        const t = Math.min(safeDuration - 0.0005, f / fps);
        const syncRes = await syncMediaExactForExport(project, t);
        renderCompositionFrame(exportCanvas, project, t, syncRes, { isPreview: false });

        const timestampUs = Math.round(f * (1_000_000 / fps));
        const vf = new VideoFrame(exportCanvas, {
          timestamp: timestampUs,
          duration: frameDurationUs
        });

        videoEncoder.encode(vf, { keyFrame: f % keyframeInterval === 0 });
        vf.close();

        // Backpressure control so memory stays low
        while (videoEncoder.encodeQueueSize > 12) {
          if (cancelToken && cancelToken.cancelled) throw new Error('Render cancelled');
          await new Promise((r) => setTimeout(r, 6));
        }

        if (f % 3 === 0 || f === totalFrames - 1) {
          const pct = 10 + ((f + 1) / totalFrames) * 86;
          const elapsedSec = (performance.now() - tStartWall) / 1000;
          const rateFps = elapsedSec > 0.15 ? ((f + 1) / elapsedSec).toFixed(1) : '—';
          onProgress(
            `Rendering frame ${f + 1} of ${totalFrames}...`,
            pct,
            `${width}×${height} @ ${fps}fps • Speed: ${rateFps} fps`
          );
          // Yield to UI event loop
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      onProgress('Finalizing container...', 98, 'Flushing hardware video encoder');
      await videoEncoder.flush();
      videoEncoder.close();
      if (videoErr) throw videoErr;

      muxer.finalize();
      const mime = wantMp4 ? 'video/mp4' : 'video/webm';
      const ext = wantMp4 ? 'mp4' : 'webm';
      const blob = new Blob([target.buffer], { type: mime });
      onProgress('Export complete!', 100, `Generated ${(blob.size / (1024 * 1024)).toFixed(2)} MB .${ext.toUpperCase()}`);

      return { blob, ext, mime, isAudioOnly: false };
    } catch (err) {
      try { if (videoEncoder.state !== 'closed') videoEncoder.close(); } catch (_) {}
      throw err;
    }
  }

  /**
   * Native zero-dependency realtime stream renderer via canvas.captureStream + WebAudio + MediaRecorder.
   */
  function runStreamRecorderExport(opts) {
    const {
      project,
      width,
      height,
      fps,
      bitrate,
      safeDuration,
      onProgress,
      cancelToken
    } = opts;

    return new Promise((resolve, reject) => {
      pauseAllAssetVideos(project);

      const mimeCandidates = [
        { mime: 'video/mp4;codecs=avc1,mp4a.40.2', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
        { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
        { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
        { mime: 'video/webm', ext: 'webm' }
      ];

      let chosen = { mime: 'video/webm', ext: 'webm' };
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported) {
        for (const c of mimeCandidates) {
          if (MediaRecorder.isTypeSupported(c.mime)) {
            chosen = c;
            break;
          }
        }
      }

      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = width;
      exportCanvas.height = height;

      const canvasStream = exportCanvas.captureStream(fps);
      const audioSession = window.VEAudio.startLivePlayback(project, 0, 1, {
        captureStream: true,
        muteSpeakers: true,
        maxDuration: safeDuration
      });

      const combinedTracks = [...canvasStream.getVideoTracks()];
      if (audioSession && audioSession.streamDest) {
        combinedTracks.push(...audioSession.streamDest.stream.getAudioTracks());
      }
      const combinedStream = new MediaStream(combinedTracks);

      const chunks = [];
      const recorder = new MediaRecorder(combinedStream, {
        mimeType: chosen.mime,
        videoBitsPerSecond: bitrate,
        audioBitsPerSecond: 160000
      });

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      let timerId = null;
      const cleanup = () => {
        if (timerId) clearInterval(timerId);
        window.VEAudio.stopLivePlayback();
        pauseAllAssetVideos(project);
        combinedTracks.forEach((tr) => {
          try { tr.stop(); } catch (_) {}
        });
      };

      recorder.onerror = (e) => {
        cleanup();
        reject(e.error || new Error('MediaRecorder stream failed'));
      };

      recorder.onstop = () => {
        cleanup();
        if (cancelToken && cancelToken.cancelled) {
          return reject(new Error('Render cancelled'));
        }
        const blob = new Blob(chunks, { type: chosen.mime.split(';')[0] });
        onProgress('Stream render complete!', 100, `Generated ${(blob.size / (1024 * 1024)).toFixed(2)} MB .${chosen.ext.toUpperCase()}`);
        resolve({
          blob,
          ext: chosen.ext,
          mime: chosen.mime.split(';')[0],
          isAudioOnly: false
        });
      };

      // Pre-render frame 0 before starting recorder
      const initialSync = syncMediaLive(project, 0, true);
      renderCompositionFrame(exportCanvas, project, 0, initialSync, { isPreview: false });

      recorder.start(250);
      const startWall = performance.now();

      timerId = setInterval(() => {
        if (cancelToken && cancelToken.cancelled) {
          try { recorder.stop(); } catch (_) {}
          return;
        }

        const audioClock = window.VEAudio.getLiveClockTime();
        const t = audioClock != null ? audioClock : (performance.now() - startWall) / 1000;

        if (t >= safeDuration) {
          try { recorder.stop(); } catch (_) {}
          return;
        }

        const syncRes = syncMediaLive(project, t, true);
        renderCompositionFrame(exportCanvas, project, t, syncRes, { isPreview: false });

        const pct = Math.min(99, (t / safeDuration) * 100);
        onProgress(
          `Recording stream (${t.toFixed(1)}s / ${safeDuration.toFixed(1)}s)...`,
          pct,
          `Realtime ${chosen.ext.toUpperCase()} capture • ${width}×${height}`
        );
      }, Math.max(12, Math.floor(1000 / fps)));
    });
  }

  window.VERender = {
    FILTER_PRESETS,
    getAspectDimensions,
    ensureVideoPool,
    pauseAllAssetVideos,
    resolveActiveV1State,
    syncMediaLive,
    renderSingleVisualClipToCanvas,
    renderSingleTextClipPng,
    renderCompositionFrame,
    exportProject
  };
})();
