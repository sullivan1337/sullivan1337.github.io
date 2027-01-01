/**
 * StudioCut — Local FFmpeg Bridge Client & Standalone CLI Command Generator
 * Auto-detects the local cross-platform Python FFmpeg bridge on 127.0.0.1:7749 (Windows / macOS / Linux),
 * accelerates audio extraction & multi-track GPU rendering when available, and falls back to browser-only seamlessly.
 */
(function () {
  'use strict';

  const STORAGE_PORT_KEY = 'studiocut_ffmpeg_port';
  let bridgePort = parseInt(safeGetStorage(STORAGE_PORT_KEY), 10) || 7749;

  const state = {
    connected: false,
    bridgeRunning: false,
    checking: false,
    info: null,
    error: null
  };

  const listeners = new Set();
  const generatorBlobCache = new Map();

  function safeGetStorage(k) {
    try { return window.localStorage && window.localStorage.getItem(k); } catch (_) { return null; }
  }

  function safeSetStorage(k, v) {
    try { if (window.localStorage) window.localStorage.setItem(k, String(v)); } catch (_) {}
  }

  function getBaseUrl() {
    return `http://127.0.0.1:${bridgePort}`;
  }

  function getPort() {
    return bridgePort;
  }

  function setPort(newPort) {
    const p = parseInt(newPort, 10);
    if (p >= 1024 && p <= 65535) {
      bridgePort = p;
      safeSetStorage(STORAGE_PORT_KEY, p);
    }
  }

  function isConnected() {
    return Boolean(state.connected && state.info && state.info.ok);
  }

  function getState() {
    return { ...state, port: bridgePort };
  }

  function onStatusChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function notify() {
    const snap = getState();
    listeners.forEach((fn) => {
      try { fn(snap); } catch (_) {}
    });
  }

  async function fetchWithTimeout(url, opts = {}, timeoutMs = 950) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, ctrl ? { ...opts, signal: ctrl.signal } : opts);
      return res;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Silently probes http://127.0.0.1:<port>/status.
   * Never throws; updates connection state and returns boolean connected status.
   */
  async function probeStatus() {
    if (typeof fetch === 'undefined') return false;
    state.checking = true;
    try {
      const res = await fetchWithTimeout(`${getBaseUrl()}/status`, { method: 'GET' }, 950);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.ok) {
        state.connected = true;
        state.bridgeRunning = true;
        state.info = data;
        state.error = null;
      } else {
        state.connected = false;
        state.bridgeRunning = Boolean(data && data.bridgeRunning);
        state.info = data || null;
        state.error = (data && data.error) || 'FFmpeg binary not found';
      }
    } catch (_) {
      state.connected = false;
      state.bridgeRunning = false;
      state.info = null;
      state.error = null;
    } finally {
      state.checking = false;
      notify();
    }
    return state.connected;
  }

  /**
   * Fast native audio extraction via Local FFmpeg for huge (>25MB) or exotic-codec videos.
   */
  async function extractAudioWav(fileOrBlob) {
    if (!isConnected()) return null;
    const res = await fetch(`${getBaseUrl()}/extract-audio`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: fileOrBlob
    });
    if (!res.ok) return null;
    return await res.blob();
  }

  function guessExtension(name, fallback = '.mp4') {
    const m = String(name || '').match(/\.[a-zA-Z0-9]{2,5}$/);
    return m ? m[0].toLowerCase() : fallback;
  }

  async function ensureAssetUploaded(assetId, blob, ext) {
    const checkRes = await fetchWithTimeout(`${getBaseUrl()}/has-asset?assetId=${encodeURIComponent(assetId)}`, {}, 2000);
    if (checkRes.ok) {
      const checkJson = await checkRes.json();
      if (checkJson && checkJson.exists) return;
    }

    const upRes = await fetch(`${getBaseUrl()}/upload?assetId=${encodeURIComponent(assetId)}&ext=${encodeURIComponent(ext)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: blob
    });
    if (!upRes.ok) {
      throw new Error(`Failed uploading media asset ${assetId} to local FFmpeg bridge`);
    }
  }

  /**
   * Pre-renders a short procedural `generator` V1 clip (e.g. Title Slate, Countdown, SMPTE)
   * into an image PNG (if static) or short WebM/MP4 video clip so FFmpeg composites it identically.
   */
  async function prepareGeneratorAssetForBridge(project, clip, width, height, fps) {
    const gen = clip.generator || { subtype: 'slate' };
    const isStatic = gen.subtype === 'smpte' || (gen.subtype === 'matte' && (!gen.color2 || gen.color2 === gen.color1));
    const cacheKey = `${clip.id}_${width}x${height}_${fps}_${JSON.stringify(gen)}_${clip.duration}`;

    if (generatorBlobCache.has(cacheKey)) {
      return generatorBlobCache.get(cacheKey);
    }

    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;

    if (isStatic) {
      window.VERender.renderSingleVisualClipToCanvas(c, project, clip, 0);
      const pngBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const genAssetId = `gen_img_${clip.id}`;
      const entry = { assetId: genAssetId, blob: pngBlob, ext: '.png', kind: 'image' };
      generatorBlobCache.set(cacheKey, entry);
      return entry;
    }

    // Animated generator clip (Title Slate / Countdown): encode fast WebM via WebCodecs or stream
    const genDur = Math.max(0.2, clip.duration || 3);
    if (typeof VideoEncoder !== 'undefined' && typeof window.WebMMuxer !== 'undefined') {
      const target = new window.WebMMuxer.ArrayBufferTarget();
      const muxer = new window.WebMMuxer.Muxer({
        target,
        video: { codec: 'V_VP8', width, height, frameRate: fps },
        firstTimestampBehavior: 'offset'
      });
      const enc = new VideoEncoder({
        output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
        error: () => {}
      });
      enc.configure({ codec: 'vp8', width, height, bitrate: 6_000_000, framerate: fps });
      const totalF = Math.max(1, Math.ceil(genDur * fps));
      const frameDurUs = Math.round(1_000_000 / fps);
      for (let f = 0; f < totalF; f++) {
        const localT = f / fps;
        window.VERender.renderSingleVisualClipToCanvas(c, project, clip, localT);
        const vf = new VideoFrame(c, { timestamp: Math.round(f * (1_000_000 / fps)), duration: frameDurUs });
        enc.encode(vf, { keyFrame: f % fps === 0 });
        vf.close();
      }
      await enc.flush();
      enc.close();
      muxer.finalize();
      const blob = new Blob([target.buffer], { type: 'video/webm' });
      const entry = { assetId: `gen_vid_${clip.id}_${width}`, blob, ext: '.webm', kind: 'video' };
      generatorBlobCache.set(cacheKey, entry);
      return entry;
    }

    // Fallback: static mid-point PNG if WebCodecs unavailable
    window.VERender.renderSingleVisualClipToCanvas(c, project, clip, Math.min(genDur * 0.5, 0.8));
    const pngBlob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const entry = { assetId: `gen_img_${clip.id}`, blob: pngBlob, ext: '.png', kind: 'image' };
    generatorBlobCache.set(cacheKey, entry);
    return entry;
  }

  /**
   * Executes full project rendering via the Local FFmpeg Bridge (Windows / macOS GPU & Multi-Core CPU).
   */
  async function renderProjectViaBridge(project, settings, callbacks, cancelToken) {
    const ok = await probeStatus();
    if (!ok) {
      throw new Error('Local FFmpeg bridge is not connected');
    }

    const {
      outContainer = 'mp4', // 'mp4' | 'webm' | 'wav'
      width = 1920,
      height = 1080,
      fps = 30,
      bitrate = 8_000_000,
      duration = 5,
      useHwAccel = true
    } = settings;

    const onProgress = callbacks.onProgress || (() => {});
    const safeDuration = Math.max(0.2, duration);

    // 1. Collect all required assets & upload any uncached files over localhost loopback
    const uploads = new Map(); // assetId -> { blob, ext }

    if (outContainer !== 'wav') {
      for (const clip of project.tracks.V1.clips) {
        if ((clip.timelineStart || 0) >= safeDuration) continue;
        if (clip.kind === 'video' || clip.kind === 'image') {
          const asset = project.assetsMap.get(clip.assetId);
          if (asset && asset.file) {
            uploads.set(asset.id, {
              blob: asset.file,
              ext: guessExtension(asset.name, asset.kind === 'image' ? '.png' : '.mp4')
            });
          }
        }
      }
    }

    // Collect audible events across V1 (including >170MB native-audio videos!), A1, M1, M2
    const audioEvents = collectBridgeAudioEvents(project, safeDuration);
    for (const ev of audioEvents) {
      const asset = project.assetsMap.get(ev.assetId);
      if (asset && asset.file && !uploads.has(asset.id)) {
        uploads.set(asset.id, {
          blob: asset.file,
          ext: guessExtension(asset.name, asset.kind === 'video' ? '.mp4' : '.wav')
        });
      }
    }

    const uploadEntries = Array.from(uploads.entries());
    for (let i = 0; i < uploadEntries.length; i++) {
      if (cancelToken && cancelToken.cancelled) throw new Error('Render cancelled');
      const [assetId, info] = uploadEntries[i];
      onProgress(
        `Syncing media to Local FFmpeg (${i + 1}/${uploadEntries.length})...`,
        Math.round(((i + 1) / Math.max(1, uploadEntries.length)) * 10),
        'Loopback 127.0.0.1 transfer (cached across renders)'
      );
      await ensureAssetUploaded(assetId, info.blob, info.ext);
    }

    // 2. Prepare V1 clip specs (including any procedural generator clips)
    const v1Clips = [];
    if (outContainer !== 'wav') {
      for (const clip of project.tracks.V1.clips) {
        if ((clip.timelineStart || 0) >= safeDuration) continue;
        if (cancelToken && cancelToken.cancelled) throw new Error('Render cancelled');

        let assetId = clip.assetId;
        let kind = clip.kind;

        if (clip.kind === 'generator') {
          onProgress('Preparing generated title slate...', 11, clip.name);
          const genEntry = await prepareGeneratorAssetForBridge(project, clip, width, height, fps);
          await ensureAssetUploaded(genEntry.assetId, genEntry.blob, genEntry.ext);
          assetId = genEntry.assetId;
          kind = genEntry.kind;
        }

        v1Clips.push({
          id: clip.id,
          kind,
          assetId,
          timelineStart: clip.timelineStart || 0,
          duration: clip.duration || 1,
          trimStart: clip.trimStart || 0,
          speed: clip.speed || 1,
          fitMode: clip.fitMode || 'contain',
          blurBg: Boolean(clip.blurBg),
          scale: clip.scale != null ? clip.scale : 1,
          rotation: clip.rotation || 0,
          flipH: Boolean(clip.flipH),
          flipV: Boolean(clip.flipV),
          brightness: clip.brightness != null ? clip.brightness : 100,
          contrast: clip.contrast != null ? clip.contrast : 100,
          saturation: clip.saturation != null ? clip.saturation : 100,
          hue: clip.hue || 0,
          sepia: clip.sepia || 0,
          grayscale: clip.grayscale || 0,
          blur: clip.blur || 0,
          vignette: clip.vignette || 0,
          videoFadeIn: clip.videoFadeIn || 0,
          videoFadeOut: clip.videoFadeOut || 0,
          transitionType: clip.transitionType || 'none',
          transitionDuration: clip.transitionDuration || 0.8
        });
      }
    }

    // 3. Render T1 text overlays to crisp transparent PNGs at target export resolution
    const textOverlays = [];
    if (outContainer !== 'wav' && !project.tracks.T1.muted) {
      for (const tClip of project.tracks.T1.clips) {
        if (tClip.muted || (tClip.timelineStart || 0) >= safeDuration) continue;
        const pngDataUrl = window.VERender.renderSingleTextClipPng(tClip, width, height);
        textOverlays.push({
          pngBase64: pngDataUrl,
          start: tClip.timelineStart || 0,
          duration: Math.min(tClip.duration || 3, safeDuration - (tClip.timelineStart || 0)),
          fade: (tClip.animation || 'fade') !== 'none'
        });
      }
    }

    // 4. Kick off native FFmpeg render job
    const hwLabel = (state.info && state.info.hwLabel) || 'Local FFmpeg';
    onProgress(`Starting Local FFmpeg (${hwLabel})...`, 14, `${width}×${height} @ ${fps}fps`);

    const startRes = await fetch(`${getBaseUrl()}/render-start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        format: outContainer,
        width,
        height,
        fps,
        bitrate,
        duration: safeDuration,
        canvasBg: project.canvasBg || '#000000',
        useHwAccel,
        v1Clips,
        textOverlays,
        audioEvents
      })
    });

    if (!startRes.ok) {
      throw new Error(`Local FFmpeg failed to start job (HTTP ${startRes.status})`);
    }
    const startData = await startRes.json();
    if (!startData.ok || !startData.jobId) {
      throw new Error(startData.error || 'Failed starting FFmpeg job');
    }

    const jobId = startData.jobId;

    // 5. Poll job progress until complete or cancelled
    while (true) {
      if (cancelToken && cancelToken.cancelled) {
        await fetch(`${getBaseUrl()}/render-cancel?jobId=${encodeURIComponent(jobId)}`, { method: 'POST' }).catch(() => {});
        throw new Error('Render cancelled');
      }

      await new Promise((r) => setTimeout(r, 220));
      const stRes = await fetch(`${getBaseUrl()}/render-status?jobId=${encodeURIComponent(jobId)}`);
      if (!stRes.ok) throw new Error('Lost connection to Local FFmpeg bridge');
      const st = await stRes.json();

      if (st.status === 'running') {
        const mappedPct = 14 + (Math.max(0, Math.min(100, st.progress || 0)) * 0.82);
        onProgress(
          `Local FFmpeg rendering (${Math.round(st.progress || 0)}%)...`,
          mappedPct,
          st.detail || `${st.encoderUsed || hwLabel} • Speed: ${st.speed || '—'}`
        );
      } else if (st.status === 'done') {
        onProgress('Downloading rendered output from local FFmpeg...', 98, st.detail || 'Finalizing');
        const outRes = await fetch(`${getBaseUrl()}/render-output?jobId=${encodeURIComponent(jobId)}`);
        if (!outRes.ok) throw new Error('Failed retrieving rendered file from FFmpeg bridge');
        const blob = await outRes.blob();
        const ext = st.ext || outContainer;
        const mime = ext === 'wav' ? 'audio/wav' : (ext === 'webm' ? 'video/webm' : 'video/mp4');
        onProgress('Local FFmpeg export complete!', 100, st.detail || `Rendered .${ext.toUpperCase()}`);
        return {
          blob,
          ext,
          mime,
          isAudioOnly: ext === 'wav',
          renderedVia: `Local FFmpeg (${st.encoderUsed || hwLabel})`
        };
      } else if (st.status === 'cancelled') {
        throw new Error('Render cancelled');
      } else {
        throw new Error(st.error || 'Local FFmpeg render error');
      }
    }
  }

  /**
   * Collects all audible events across V1, A1, M1, M2 including large >170MB videos
   * that skipped in-browser AudioBuffer decoding!
   */
  function collectBridgeAudioEvents(project, maxDuration) {
    const tracks = project.tracks;
    const assetsMap = project.assetsMap;
    const audioTrackKeys = ['V1', 'A1', 'M1', 'M2'];
    const anySolo = audioTrackKeys.some((k) => tracks[k] && tracks[k].solo);
    const events = [];

    for (const trackId of audioTrackKeys) {
      const tr = tracks[trackId];
      if (!tr || tr.muted) continue;
      if (anySolo && !tr.solo) continue;

      const trackVol = tr.volume != null ? tr.volume : 1;
      if (trackVol <= 0.0001) continue;

      for (const clip of tr.clips) {
        if (clip.muted) continue;
        if (trackId === 'V1' && (clip.audioDetached || clip.kind !== 'video')) continue;

        const asset = clip.assetId ? assetsMap.get(clip.assetId) : null;
        if (!asset || !asset.hasAudio || !asset.file) continue;

        const clipVol = clip.volume != null ? clip.volume : 1;
        if (clipVol <= 0.0001) continue;

        const tlStart = Math.max(0, clip.timelineStart || 0);
        let dur = Math.max(0.02, clip.duration || 0);
        if (maxDuration != null) {
          if (tlStart >= maxDuration) continue;
          if (tlStart + dur > maxDuration) dur = maxDuration - tlStart;
        }

        events.push({
          trackId,
          assetId: asset.id,
          timelineStart: tlStart,
          duration: dur,
          trimStart: Math.max(0, clip.trimStart || 0),
          speed: Math.max(0.25, Math.min(4, clip.speed || 1)),
          peakGain: clipVol * trackVol,
          fadeIn: Math.max(0, clip.fadeIn || 0),
          fadeOut: Math.max(0, clip.fadeOut || 0),
          pan: Math.max(-1, Math.min(1, clip.pan || 0)),
          eqPreset: clip.eqPreset || 'flat'
        });
      }
    }
    return events;
  }

  /**
   * Generates a standalone copy-pasteable local `ffmpeg` terminal command (Windows & macOS)
   * for power users who want to run ffmpeg directly in a folder with their source files.
   */
  function generateStandaloneCliCommand(project, width = 1920, height = 1080, fps = 30, osType = 'unix') {
    const vClips = project.tracks.V1.clips
      .filter((c) => c.kind === 'video' || c.kind === 'image')
      .slice()
      .sort((a, b) => a.timelineStart - b.timelineStart);

    const aClips = [
      ...project.tracks.A1.clips,
      ...project.tracks.M1.clips,
      ...project.tracks.M2.clips
    ];

    if (!vClips.length && !aClips.length) {
      return '# Import video or audio files onto the timeline to generate a standalone local ffmpeg CLI command.';
    }

    const q = '"';
    const inputs = [];
    const filters = [];
    const vLabels = [];
    const aLabels = [];

    vClips.forEach((clip, idx) => {
      const asset = project.assetsMap.get(clip.assetId);
      const fname = (asset ? asset.name : clip.name).replace(/"/g, '\\"');
      const inIdx = inputs.length;
      if (clip.kind === 'image') {
        inputs.push(`-loop 1 -t ${(clip.duration || 4).toFixed(3)} -i ${q}${fname}${q}`);
      } else {
        const ss = (clip.trimStart || 0) > 0.005 ? `-ss ${(clip.trimStart || 0).toFixed(3)} ` : '';
        const span = ((clip.duration || 1) * (clip.speed || 1)).toFixed(3);
        inputs.push(`${ss}-t ${span} -i ${q}${fname}${q}`);
      }

      const vf = [];
      if (clip.speed && Math.abs(clip.speed - 1) > 0.01 && clip.kind === 'video') {
        vf.push(`setpts=${(1 / clip.speed).toFixed(4)}*PTS`);
      }
      vf.push(`scale=${width}:${height}:force_original_aspect_ratio=decrease`);
      vf.push(`pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`);
      vf.push(`fps=${fps},format=yuv420p,setsar=1`);
      filters.push(`[${inIdx}:v]${vf.join(',')}[v${idx}]`);
      vLabels.push(`[v${idx}]`);

      if (clip.kind === 'video' && !clip.audioDetached && !clip.muted && !project.tracks.V1.muted && asset && asset.hasAudio) {
        const delayMs = Math.round((clip.timelineStart || 0) * 1000);
        const vol = ((clip.volume ?? 1) * (project.tracks.V1.volume ?? 1)).toFixed(3);
        const af = [`volume=${vol}`];
        if (delayMs > 0) af.push(`adelay=${delayMs}|${delayMs}`);
        filters.push(`[${inIdx}:a]${af.join(',')}[va${idx}]`);
        aLabels.push(`[va${idx}]`);
      }
    });

    aClips.forEach((clip, idx) => {
      if (clip.muted) return;
      const asset = project.assetsMap.get(clip.assetId);
      if (!asset) return;
      const fname = asset.name.replace(/"/g, '\\"');
      const inIdx = inputs.length;
      const ss = (clip.trimStart || 0) > 0.005 ? `-ss ${(clip.trimStart || 0).toFixed(3)} ` : '';
      const span = ((clip.duration || 1) * (clip.speed || 1)).toFixed(3);
      inputs.push(`${ss}-t ${span} -i ${q}${fname}${q}`);

      const af = [];
      const vol = (clip.volume ?? 1).toFixed(3);
      if (vol !== '1.000') af.push(`volume=${vol}`);
      if ((clip.fadeIn || 0) > 0.01) af.push(`afade=t=in:st=0:d=${clip.fadeIn.toFixed(2)}`);
      if ((clip.fadeOut || 0) > 0.01) af.push(`afade=t=out:st=${Math.max(0, clip.duration - clip.fadeOut).toFixed(2)}:d=${clip.fadeOut.toFixed(2)}`);
      const delayMs = Math.round((clip.timelineStart || 0) * 1000);
      if (delayMs > 0) af.push(`adelay=${delayMs}|${delayMs}`);
      if (!af.length) af.push('anull');

      filters.push(`[${inIdx}:a]${af.join(',')}[aa${idx}]`);
      aLabels.push(`[aa${idx}]`);
    });

    let mapArgs = '';
    if (vLabels.length > 1) {
      filters.push(`${vLabels.join('')}concat=n=${vLabels.length}:v=1:a=0[vout]`);
      mapArgs += `-map "[vout]" `;
    } else if (vLabels.length === 1) {
      mapArgs += `-map "${vLabels[0]}" `;
    }

    if (aLabels.length > 1) {
      filters.push(`${aLabels.join('')}amix=inputs=${aLabels.length}:duration=longest:normalize=0[aout]`);
      mapArgs += `-map "[aout]" `;
    } else if (aLabels.length === 1) {
      mapArgs += `-map "${aLabels[0]}" `;
    }

    const hwFlag = osType === 'mac' ? '-c:v h264_videotoolbox -b:v 10M' : '-c:v libx264 -preset veryfast -crf 20';
    const cont = osType === 'win' ? ' `\n  ' : ' \\\n  ';

    return [
      'ffmpeg -y',
      ...inputs,
      `-filter_complex "${filters.join('; ')}"`,
      `${mapArgs.trim()} ${hwFlag} -c:a aac -b:a 192k -movflags +faststart output.mp4`
    ].join(cont);
  }

  window.VEFfmpeg = {
    getPort,
    setPort,
    getBaseUrl,
    isConnected,
    getState,
    onStatusChange,
    probeStatus,
    extractAudioWav,
    renderProjectViaBridge,
    generateStandaloneCliCommand
  };
})();
