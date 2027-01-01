/**
 * StudioCut — Multi-Track WebAudio Engine, Waveform Renderer & Synth/WAV Exporter
 * Powers V1 embedded audio, A1 detached/replacement audio, and M1 + M2 music overlay tracks.
 */
(function () {
  'use strict';

  let sharedCtx = null;
  let liveSession = null;
  let previewClipSession = null;

  function getAudioContext() {
    if (!sharedCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      sharedCtx = new Ctx();
    }
    if (sharedCtx.state === 'suspended') {
      sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  }

  function computePeaks(audioBuffer, numBuckets = 1200) {
    if (!audioBuffer) return null;
    const channels = audioBuffer.numberOfChannels;
    const len = audioBuffer.length;
    if (!len) return new Float32Array(numBuckets);

    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = channels > 1 ? audioBuffer.getChannelData(1) : null;
    const blockSize = Math.max(1, Math.floor(len / numBuckets));
    const peaks = new Float32Array(numBuckets);
    let globalMax = 0.001;

    for (let i = 0; i < numBuckets; i++) {
      const start = i * blockSize;
      const end = Math.min(len, start + blockSize);
      const stride = Math.max(1, Math.floor((end - start) / 64));
      let maxAbs = 0;
      let sumSq = 0;
      let count = 0;
      for (let j = start; j < end; j += stride) {
        let s = Math.abs(ch0[j]);
        if (ch1) s = Math.max(s, Math.abs(ch1[j]));
        if (s > maxAbs) maxAbs = s;
        sumSq += s * s;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      const blended = maxAbs * 0.65 + rms * 0.35;
      peaks[i] = blended;
      if (blended > globalMax) globalMax = blended;
    }

    const norm = Math.max(0.15, globalMax);
    for (let i = 0; i < numBuckets; i++) {
      peaks[i] = Math.min(1, peaks[i] / norm);
    }
    return peaks;
  }

  async function decodeAudioFromBlob(blob, options = {}) {
    const maxInMemoryBytes = options.maxInMemoryBytes || 170 * 1024 * 1024;

    // 1. If Local FFmpeg Bridge is connected and file is large (>25MB) or requested, extract audio fast natively!
    if (window.VEFfmpeg && window.VEFfmpeg.isConnected() && (blob.size > 25 * 1024 * 1024 || options.preferBridge)) {
      try {
        const wavBlob = await window.VEFfmpeg.extractAudioWav(blob);
        if (wavBlob) {
          const ctx = getAudioContext();
          const buf = await wavBlob.arrayBuffer();
          const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
          const peaks = computePeaks(audioBuffer, 2000);
          return {
            hasAudio: true,
            audioBuffer,
            duration: audioBuffer.duration,
            sampleRate: audioBuffer.sampleRate,
            channels: audioBuffer.numberOfChannels,
            peaks,
            extractedViaBridge: true
          };
        }
      } catch (e) {
        console.warn('Bridge audio extract fallback to browser:', e);
      }
    }

    // 2. Protect browser RAM on massive multi-hundred-MB long videos when offline/no bridge
    if (blob.size > maxInMemoryBytes) {
      const synthPeaks = new Float32Array(600);
      for (let i = 0; i < synthPeaks.length; i++) {
        synthPeaks[i] = 0.35 + 0.25 * Math.abs(Math.sin(i * 0.17) * Math.cos(i * 0.07));
      }
      return {
        hasAudio: true,
        useNativeVideoAudio: true,
        audioBuffer: null,
        duration: options.knownDuration || 0,
        sampleRate: 48000,
        channels: 2,
        peaks: synthPeaks
      };
    }

    try {
      const ctx = getAudioContext();
      const buf = await blob.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
      const bucketCount = audioBuffer.duration > 180 ? 2400 : 1200;
      const peaks = computePeaks(audioBuffer, bucketCount);
      return {
        hasAudio: true,
        audioBuffer,
        duration: audioBuffer.duration,
        sampleRate: audioBuffer.sampleRate,
        channels: audioBuffer.numberOfChannels,
        peaks
      };
    } catch (err) {
      // Last-chance fallback: if browser failed codec decode (e.g. AC3/PCM in MOV/MKV) and bridge is online
      if (window.VEFfmpeg && window.VEFfmpeg.isConnected()) {
        try {
          const wavBlob = await window.VEFfmpeg.extractAudioWav(blob);
          if (wavBlob) {
            const ctx = getAudioContext();
            const buf = await wavBlob.arrayBuffer();
            const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
            return {
              hasAudio: true,
              audioBuffer,
              duration: audioBuffer.duration,
              sampleRate: audioBuffer.sampleRate,
              channels: audioBuffer.numberOfChannels,
              peaks: computePeaks(audioBuffer, 1600)
            };
          }
        } catch (_) {}
      }
      return {
        hasAudio: false,
        audioBuffer: null,
        duration: 0,
        sampleRate: 0,
        channels: 0,
        peaks: null
      };
    }
  }

  /**
   * Renders the trimmed portion of a waveform on a timeline clip block.
   * Supports viewport-virtualized sub-slices (`viewSlice = { startFrac, endFrac }`)
   * so multi-hour clips zoomed way in never exceed browser max canvas width or stretch!
   */
  function drawClipWaveform(canvas, peaks, assetDuration, clip, strokeColor, fillColor, viewSlice = null) {
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.max(8, Math.min(4096, canvas.clientWidth || parseInt(canvas.style.width, 10) || parseInt(canvas.getAttribute('width'), 10) || 120));
    const cssH = Math.max(14, canvas.clientHeight || parseInt(canvas.getAttribute('height'), 10) || 36);
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    if (!peaks || !peaks.length || !assetDuration || assetDuration <= 0) {
      return;
    }

    const sliceStart = viewSlice ? Math.max(0, Math.min(1, viewSlice.startFrac)) : 0;
    const sliceEnd = viewSlice ? Math.max(sliceStart + 0.0001, Math.min(1, viewSlice.endFrac)) : 1;
    const sliceSpan = sliceEnd - sliceStart;

    const trimStart = Math.max(0, clip.trimStart || 0);
    const trimEnd = Math.min(assetDuration, clip.trimEnd != null ? clip.trimEnd : assetDuration);
    const span = Math.max(0.01, trimEnd - trimStart);
    const startFrac = trimStart / assetDuration;
    const spanFrac = span / assetDuration;

    const vol = clip.muted ? 0 : (clip.volume != null ? clip.volume : 1);
    const volScale = Math.min(1.45, Math.max(0.05, vol));
    const clipDur = Math.max(0.02, clip.duration || span / (clip.speed || 1));
    const fadeIn = Math.max(0, clip.fadeIn || 0);
    const fadeOut = Math.max(0, clip.fadeOut || 0);

    const mid = h * 0.56;
    const maxAmp = h * 0.42;
    const barStep = Math.max(2 * dpr, 2.5 * dpr);
    const barWidth = Math.max(1 * dpr, barStep - 1 * dpr);

    ctx.fillStyle = strokeColor || '#34d399';

    for (let x = 0; x < w; x += barStep) {
      const localProgress = sliceStart + (x / w) * sliceSpan;
      const peakPos = (startFrac + localProgress * spanFrac) * (peaks.length - 1);
      const idx = Math.max(0, Math.min(peaks.length - 1, Math.round(peakPos)));

      // Envelope factor at this point in full clip coordinates
      const localT = localProgress * clipDur;
      let env = 1;
      if (fadeIn > 0 && localT < fadeIn) env = Math.min(env, localT / fadeIn);
      if (fadeOut > 0 && localT > clipDur - fadeOut) env = Math.min(env, Math.max(0, (clipDur - localT) / fadeOut));

      const amp = Math.max(1.2 * dpr, peaks[idx] * maxAmp * volScale * env);
      ctx.globalAlpha = 0.85;
      ctx.fillRect(x, mid - amp, barWidth, amp * 1.85);
    }

    // Draw envelope line mapped from full-clip coordinates [0..1] into slice coordinates [sliceStart..sliceEnd]
    ctx.globalAlpha = 0.95;
    const gainY = (g) => {
      const clamped = Math.max(0, Math.min(2, g));
      return h - 3 * dpr - (clamped / 2) * (h - 8 * dpr);
    };
    const fracToCanvasX = (clipFrac) => ((clipFrac - sliceStart) / sliceSpan) * w;

    const fadeInFrac = Math.min(1, fadeIn / clipDur);
    const fadeOutFrac = Math.min(1, fadeOut / clipDur);
    const topY = gainY(vol);
    const zeroY = h - 2 * dpr;

    const x0 = fracToCanvasX(0);
    const xFi = fracToCanvasX(fadeInFrac);
    const xFo = fracToCanvasX(Math.max(fadeInFrac, 1 - fadeOutFrac));
    const x1 = fracToCanvasX(1);

    if (fadeInFrac > 0.002 || fadeOutFrac > 0.002) {
      ctx.fillStyle = fillColor || 'rgba(255,255,255,0.12)';
      if (fadeInFrac > 0.002 && xFi > 0) {
        ctx.beginPath();
        ctx.moveTo(x0, 0);
        ctx.lineTo(xFi, 0);
        ctx.lineTo(x0, zeroY);
        ctx.closePath();
        ctx.fill();
      }
      if (fadeOutFrac > 0.002 && xFo < w) {
        ctx.beginPath();
        ctx.moveTo(x1, 0);
        ctx.lineTo(xFo, 0);
        ctx.lineTo(x1, zeroY);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = Math.max(1, 1.25 * dpr);
    ctx.beginPath();
    ctx.moveTo(x0, fadeInFrac > 0.001 ? zeroY : topY);
    if (fadeInFrac > 0.001) ctx.lineTo(xFi, topY);
    ctx.lineTo(xFo, topY);
    if (fadeOutFrac > 0.001) ctx.lineTo(x1, zeroY);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /**
   * Renders the full source file waveform inside the Inspector with draggable
   * IN and OUT trim handles, shaded trimmed-away zones, and envelope overlay.
   */
  function drawInspectorWaveform(canvas, peaks, assetDuration, clip, accentColor) {
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cssW = Math.max(180, canvas.clientWidth || 300);
    const cssH = Math.max(60, canvas.clientHeight || 86);
    const w = Math.round(cssW * dpr);
    const h = Math.round(cssH * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, w, h);

    if (!peaks || !peaks.length || !assetDuration || assetDuration <= 0) {
      ctx.fillStyle = '#64748b';
      ctx.font = `${11 * dpr}px Inter, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('No audio waveform available', w / 2, h / 2 + 4);
      return;
    }

    const trimStart = Math.max(0, clip.trimStart || 0);
    const trimEnd = Math.min(assetDuration, clip.trimEnd != null ? clip.trimEnd : assetDuration);
    const inX = (trimStart / assetDuration) * w;
    const outX = (trimEnd / assetDuration) * w;

    // Center baseline
    const mid = h / 2;
    ctx.strokeStyle = '#182238';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(w, mid);
    ctx.stroke();

    // Draw full waveform bars
    const step = Math.max(2 * dpr, 2.2 * dpr);
    const barW = Math.max(1 * dpr, step - 0.8 * dpr);
    const maxAmp = h * 0.43;
    const vol = clip.muted ? 0 : (clip.volume != null ? clip.volume : 1);
    const volScale = Math.min(1.4, Math.max(0.1, vol));

    for (let x = 0; x < w; x += step) {
      const idx = Math.min(peaks.length - 1, Math.floor((x / w) * peaks.length));
      const inActive = x >= inX && x <= outX;
      const amp = Math.max(1.2 * dpr, peaks[idx] * maxAmp * (inActive ? volScale : 0.75));
      ctx.fillStyle = inActive ? (accentColor || '#34d399') : '#293548';
      ctx.fillRect(x, mid - amp, barW, amp * 2);
    }

    // Dim trimmed-out areas
    ctx.fillStyle = 'rgba(2, 6, 23, 0.65)';
    if (inX > 0) ctx.fillRect(0, 0, inX, h);
    if (outX < w) ctx.fillRect(outX, 0, w - outX, h);

    // Active range border & fade curve
    const activeW = Math.max(2, outX - inX);
    const clipDur = Math.max(0.05, (trimEnd - trimStart) / (clip.speed || 1));
    const fadeInPx = Math.min(activeW, ((clip.fadeIn || 0) / clipDur) * activeW);
    const fadeOutPx = Math.min(activeW, ((clip.fadeOut || 0) / clipDur) * activeW);
    const gainTopY = h - 6 * dpr - (Math.min(2, vol) / 2) * (h - 16 * dpr);

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 1.6 * dpr;
    ctx.beginPath();
    ctx.moveTo(inX, fadeInPx > 1 ? h - 4 * dpr : gainTopY);
    if (fadeInPx > 1) ctx.lineTo(inX + fadeInPx, gainTopY);
    ctx.lineTo(Math.max(inX + fadeInPx, outX - fadeOutPx), gainTopY);
    if (fadeOutPx > 1) ctx.lineTo(outX, h - 4 * dpr);
    ctx.stroke();

    // Draw IN and OUT handles
    const drawHandle = (hx, label, alignLeft) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(hx - 1.2 * dpr, 0, 2.4 * dpr, h);
      const tabW = 22 * dpr;
      const tabH = 15 * dpr;
      const tx = alignLeft ? hx : hx - tabW;
      ctx.fillStyle = accentColor || '#10b981';
      ctx.fillRect(tx, 0, tabW, tabH);
      ctx.fillStyle = '#041019';
      ctx.font = `bold ${9 * dpr}px JetBrains Mono, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(label, tx + tabW / 2, 11 * dpr);
    };

    drawHandle(inX, 'IN', true);
    drawHandle(outX, 'OUT', false);
  }

  function buildEqFilter(ctx, preset) {
    if (!preset || preset === 'flat') return null;
    const f1 = ctx.createBiquadFilter();
    if (preset === 'voice') {
      // High-pass rumble + clarity presence boost
      f1.type = 'peaking';
      f1.frequency.value = 2800;
      f1.Q.value = 0.9;
      f1.gain.value = 4.5;
    } else if (preset === 'bass') {
      f1.type = 'lowshelf';
      f1.frequency.value = 130;
      f1.gain.value = 6.5;
    } else if (preset === 'lofi') {
      f1.type = 'bandpass';
      f1.frequency.value = 1100;
      f1.Q.value = 1.1;
    } else if (preset === 'duck') {
      // Carve midrange so voice sits clearly over music track
      f1.type = 'peaking';
      f1.frequency.value = 1600;
      f1.Q.value = 0.7;
      f1.gain.value = -6.5;
    } else {
      return null;
    }
    return f1;
  }

  /**
   * Collects all audible audio events across V1 (un-detached video audio), A1, M1, and M2.
   */
  function collectAudibleEvents(project, maxDuration) {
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
        if (!asset || !asset.audioBuffer) continue;

        const clipVol = clip.volume != null ? clip.volume : 1;
        if (clipVol <= 0.0001) continue;

        let tlStart = Math.max(0, clip.timelineStart || 0);
        let dur = Math.max(0.01, clip.duration || 0);
        if (maxDuration != null) {
          if (tlStart >= maxDuration) continue;
          if (tlStart + dur > maxDuration) {
            dur = maxDuration - tlStart;
          }
        }

        events.push({
          trackId,
          clipId: clip.id,
          audioBuffer: asset.audioBuffer,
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

  function gainAtLocalTime(ev, localT) {
    let g = 1;
    if (ev.fadeIn > 0 && localT < ev.fadeIn) {
      g = Math.min(g, Math.max(0, localT / ev.fadeIn));
    }
    if (ev.fadeOut > 0 && localT > ev.duration - ev.fadeOut) {
      g = Math.min(g, Math.max(0, (ev.duration - localT) / ev.fadeOut));
    }
    return g * ev.peakGain;
  }

  function scheduleEventsOnContext(ctx, destination, events, playFromSec, baseCtxTime) {
    const activeNodes = [];

    for (const ev of events) {
      const clipEnd = ev.timelineStart + ev.duration;
      if (clipEnd <= playFromSec + 0.002) continue;

      const whenOffset = Math.max(0, ev.timelineStart - playFromSec);
      const alreadyElapsed = Math.max(0, playFromSec - ev.timelineStart);
      const remainingDur = ev.duration - alreadyElapsed;
      if (remainingDur <= 0.004) continue;

      const bufferOffset = ev.trimStart + alreadyElapsed * ev.speed;
      if (bufferOffset >= ev.audioBuffer.duration - 0.004) continue;

      const maxPlayableDur = (ev.audioBuffer.duration - bufferOffset) / ev.speed;
      const playDur = Math.min(remainingDur, maxPlayableDur);
      if (playDur <= 0.004) continue;

      const src = ctx.createBufferSource();
      src.buffer = ev.audioBuffer;
      src.playbackRate.value = ev.speed;

      const gainNode = ctx.createGain();
      const t0 = baseCtxTime + whenOffset;

      // Exact piecewise linear envelope breakpoints
      const candidatePts = [alreadyElapsed, ev.fadeIn, ev.duration - ev.fadeOut, ev.duration];
      if (ev.fadeIn > 0 && ev.fadeOut > 0 && ev.fadeIn + ev.fadeOut > ev.duration) {
        candidatePts.push((ev.fadeIn * ev.duration) / (ev.fadeIn + ev.fadeOut));
      }

      const sortedPts = Array.from(new Set(
        candidatePts
          .map((p) => Math.max(alreadyElapsed, Math.min(alreadyElapsed + playDur, p)))
          .map((p) => Number(p.toFixed(4)))
      )).sort((a, b) => a - b);

      gainNode.gain.setValueAtTime(gainAtLocalTime(ev, alreadyElapsed), t0);
      for (const pt of sortedPts) {
        if (pt > alreadyElapsed + 0.0005) {
          gainNode.gain.linearRampToValueAtTime(
            gainAtLocalTime(ev, pt),
            t0 + (pt - alreadyElapsed)
          );
        }
      }

      let chainTail = src;
      const eq = buildEqFilter(ctx, ev.eqPreset);
      if (eq) {
        chainTail.connect(eq);
        chainTail = eq;
      }

      if (ctx.createStereoPanner && Math.abs(ev.pan) > 0.005) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = ev.pan;
        chainTail.connect(panner);
        chainTail = panner;
      }

      chainTail.connect(gainNode);
      gainNode.connect(destination);

      src.start(t0, bufferOffset);
      src.stop(t0 + playDur);
      activeNodes.push(src);
    }

    return activeNodes;
  }

  /**
   * Starts real-time synchronized audio playback from `fromTimeSec`.
   * Optionally routes mix into a MediaStreamAudioDestinationNode for stream recording.
   */
  function startLivePlayback(project, fromTimeSec, masterVolume = 1, options = {}) {
    stopLivePlayback();
    stopClipPreview();

    const ctx = getAudioContext();
    const mixBus = ctx.createGain();
    mixBus.gain.value = 1;

    const monitorGain = ctx.createGain();
    monitorGain.gain.value = options.muteSpeakers ? 0 : masterVolume;

    // Stereo analyser for VU meter
    const splitter = ctx.createChannelSplitter(2);
    const analyserL = ctx.createAnalyser();
    const analyserR = ctx.createAnalyser();
    analyserL.fftSize = 256;
    analyserR.fftSize = 256;

    mixBus.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);

    mixBus.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    let streamDest = null;
    if (options.captureStream) {
      streamDest = ctx.createMediaStreamDestination();
      mixBus.connect(streamDest);
    }

    const events = collectAudibleEvents(project, options.maxDuration);
    const baseCtxTime = ctx.currentTime + 0.02;
    const sources = scheduleEventsOnContext(ctx, mixBus, events, fromTimeSec, baseCtxTime);

    liveSession = {
      ctx,
      mixBus,
      monitorGain,
      analyserL,
      analyserR,
      bufL: new Float32Array(analyserL.fftSize),
      bufR: new Float32Array(analyserR.fftSize),
      sources,
      streamDest,
      startTimelineSec: fromTimeSec,
      baseCtxTime
    };

    return liveSession;
  }

  function stopLivePlayback() {
    if (!liveSession) return;
    for (const s of liveSession.sources) {
      try { s.stop(); } catch (_) {}
      try { s.disconnect(); } catch (_) {}
    }
    try { liveSession.mixBus.disconnect(); } catch (_) {}
    try { liveSession.monitorGain.disconnect(); } catch (_) {}
    liveSession = null;
  }

  function setLiveMasterVolume(vol) {
    if (liveSession && liveSession.monitorGain) {
      liveSession.monitorGain.gain.value = vol;
    }
  }

  function getLiveClockTime() {
    if (!liveSession) return null;
    const elapsed = Math.max(0, liveSession.ctx.currentTime - liveSession.baseCtxTime);
    return liveSession.startTimelineSec + elapsed;
  }

  function getStereoLevels() {
    if (!liveSession) return { left: 0, right: 0 };
    const { analyserL, analyserR, bufL, bufR } = liveSession;
    analyserL.getFloatTimeDomainData(bufL);
    analyserR.getFloatTimeDomainData(bufR);

    let peakL = 0;
    let peakR = 0;
    for (let i = 0; i < bufL.length; i++) {
      const a = Math.abs(bufL[i]);
      if (a > peakL) peakL = a;
      const b = Math.abs(bufR[i]);
      if (b > peakR) peakR = b;
    }
    return {
      left: Math.min(1.2, peakL),
      right: Math.min(1.2, peakR)
    };
  }

  function previewSingleAudioClip(asset, clip, masterVolume = 1) {
    stopClipPreview();
    if (!asset || !asset.audioBuffer) return;
    const ctx = getAudioContext();
    const src = ctx.createBufferSource();
    src.buffer = asset.audioBuffer;
    src.playbackRate.value = clip.speed || 1;

    const gain = ctx.createGain();
    gain.gain.value = (clip.volume != null ? clip.volume : 1) * masterVolume;
    src.connect(gain);
    gain.connect(ctx.destination);

    const trimStart = Math.max(0, clip.trimStart || 0);
    const trimEnd = Math.min(asset.audioBuffer.duration, clip.trimEnd != null ? clip.trimEnd : asset.audioBuffer.duration);
    const playDur = Math.max(0.05, (trimEnd - trimStart) / (clip.speed || 1));

    const now = ctx.currentTime + 0.01;
    src.start(now, trimStart);
    src.stop(now + playDur);
    previewClipSession = src;
    src.onended = () => {
      if (previewClipSession === src) previewClipSession = null;
    };
  }

  function stopClipPreview() {
    if (previewClipSession) {
      try { previewClipSession.stop(); } catch (_) {}
      previewClipSession = null;
    }
  }

  /**
   * Renders the full multi-track project audio mix faster-than-realtime
   * using OfflineAudioContext for WebCodecs MP4/WebM export and WAV export.
   */
  async function renderOfflineMix(project, totalDurationSec, sampleRate = 48000) {
    const safeDur = Math.max(0.1, totalDurationSec);
    const totalFrames = Math.max(1, Math.ceil(safeDur * sampleRate));
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const offline = new OfflineCtx(2, totalFrames, sampleRate);

    const masterBus = offline.createGain();
    masterBus.gain.value = 1;

    // Gentle mastering limiter/compressor to prevent digital clipping when 4 tracks sum together
    if (offline.createDynamicsCompressor) {
      const limiter = offline.createDynamicsCompressor();
      limiter.threshold.value = -1.5;
      limiter.knee.value = 3;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.08;
      masterBus.connect(limiter);
      limiter.connect(offline.destination);
    } else {
      masterBus.connect(offline.destination);
    }

    const events = collectAudibleEvents(project, safeDur);
    scheduleEventsOnContext(offline, masterBus, events, 0, 0);

    return await offline.startRendering();
  }

  /**
   * Encodes an AudioBuffer into a standard 16-bit Stereo PCM RIFF WAV Blob.
   */
  function encodeWavBlob(audioBuffer) {
    const numChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
    const sampleRate = audioBuffer.sampleRate;
    const numFrames = audioBuffer.length;
    const bytesPerSample = 2;
    const blockAlign = numChannels * bytesPerSample;
    const dataSize = numFrames * blockAlign;
    const buffer = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buffer);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, dataSize, true);

    const ch0 = audioBuffer.getChannelData(0);
    const ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

    let offset = 44;
    for (let i = 0; i < numFrames; i++) {
      for (let c = 0; c < numChannels; c++) {
        const s = Math.max(-1, Math.min(1, c === 0 ? ch0[i] : ch1[i]));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
        offset += 2;
      }
    }

    return new Blob([buffer], { type: 'audio/wav' });
  }

  /**
   * Procedural in-browser music & SFX generator.
   * Produces real stereo AudioBuffers + downloadable WAV Blobs with rich waveforms.
   */
  async function generateSynthTrack(preset) {
    const sampleRate = 44100;
    let duration = 12;
    let title = 'Synth Loop';

    if (preset === 'synthwave') { duration = 12; title = 'Chill Synthwave Loop.wav'; }
    else if (preset === 'ambient') { duration = 15; title = 'Cinematic Ambient Pad.wav'; }
    else if (preset === 'groove') { duration = 10; title = 'Upbeat Pluck Groove.wav'; }
    else if (preset === 'whoosh') { duration = 1.4; title = 'Transition Whoosh SFX.wav'; }
    else if (preset === 'chime') { duration = 2.2; title = 'Soft Cinema Chime.wav'; }

    const frames = Math.floor(duration * sampleRate);
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new OfflineCtx(2, frames, sampleRate);

    if (preset === 'synthwave') {
      const chords = [
        [220.0, 261.63, 329.63, 392.0], // Am7
        [174.61, 220.0, 261.63, 349.23], // Fmaj7
        [130.81, 196.0, 261.63, 329.63], // Cmaj
        [196.0, 246.94, 293.66, 392.0]  // G6
      ];
      const chordDur = duration / chords.length;

      chords.forEach((notes, idx) => {
        const tStart = idx * chordDur;
        notes.forEach((freq, nIdx) => {
          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          osc1.type = 'sawtooth';
          osc2.type = 'triangle';
          osc1.frequency.value = freq;
          osc2.frequency.value = freq * 1.004;

          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(650, tStart);
          filter.frequency.linearRampToValueAtTime(1450, tStart + chordDur * 0.5);
          filter.frequency.linearRampToValueAtTime(580, tStart + chordDur);

          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.001, tStart);
          gain.gain.linearRampToValueAtTime(0.09, tStart + 0.18);
          gain.gain.setValueAtTime(0.08, tStart + chordDur - 0.2);
          gain.gain.linearRampToValueAtTime(0.001, tStart + chordDur);

          const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
          if (pan) pan.pan.value = (nIdx % 2 === 0 ? -0.35 : 0.35);

          osc1.connect(filter);
          osc2.connect(filter);
          if (pan) {
            filter.connect(pan);
            pan.connect(gain);
          } else {
            filter.connect(gain);
          }
          gain.connect(ctx.destination);

          osc1.start(tStart);
          osc2.start(tStart);
          osc1.stop(tStart + chordDur);
          osc2.stop(tStart + chordDur);
        });

        // Subtle rhythmic bass pulse (8th notes)
        const steps = 6;
        const stepDur = chordDur / steps;
        for (let s = 0; s < steps; s++) {
          const st = tStart + s * stepDur;
          const bass = ctx.createOscillator();
          bass.type = 'sine';
          bass.frequency.value = notes[0] * 0.5;
          const bg = ctx.createGain();
          bg.gain.setValueAtTime(0.001, st);
          bg.gain.linearRampToValueAtTime(0.18, st + 0.03);
          bg.gain.exponentialRampToValueAtTime(0.01, st + stepDur * 0.92);
          bass.connect(bg);
          bg.connect(ctx.destination);
          bass.start(st);
          bass.stop(st + stepDur * 0.95);
        }
      });
    } else if (preset === 'ambient') {
      const freqs = [130.81, 196.0, 246.94, 293.66, 392.0];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = f;

        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(420 + idx * 90, 0);
        filt.frequency.linearRampToValueAtTime(1100 + idx * 120, duration * 0.55);
        filt.frequency.linearRampToValueAtTime(380, duration);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, 0);
        g.gain.linearRampToValueAtTime(0.11, 2.2);
        g.gain.setValueAtTime(0.1, duration - 2.4);
        g.gain.linearRampToValueAtTime(0.001, duration);

        const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (pan) pan.pan.value = -0.5 + (idx / (freqs.length - 1));

        osc.connect(filt);
        if (pan) { filt.connect(pan); pan.connect(g); } else { filt.connect(g); }
        g.connect(ctx.destination);
        osc.start(0);
        osc.stop(duration);
      });
    } else if (preset === 'groove') {
      const scale = [261.63, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63, 293.66];
      const step = 0.25;
      const totalSteps = Math.floor(duration / step);
      for (let i = 0; i < totalSteps; i++) {
        const t = i * step;
        const note = scale[i % scale.length] * (i % 16 >= 8 ? 1.122 : 1);
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(note, t);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.22, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.004, t + step * 0.92);

        const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (pan) {
          pan.pan.value = (i % 2 === 0 ? -0.3 : 0.3);
          osc.connect(pan);
          pan.connect(g);
        } else {
          osc.connect(g);
        }
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + step * 0.95);
      }
    } else if (preset === 'whoosh') {
      const noiseBuf = ctx.createBuffer(2, frames, sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = noiseBuf.getChannelData(c);
        for (let i = 0; i < frames; i++) d[i] = Math.random() * 2 - 1;
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 2.4;
      bp.frequency.setValueAtTime(160, 0);
      bp.frequency.exponentialRampToValueAtTime(3600, duration * 0.52);
      bp.frequency.exponentialRampToValueAtTime(180, duration);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, 0);
      g.gain.linearRampToValueAtTime(0.55, duration * 0.48);
      g.gain.exponentialRampToValueAtTime(0.002, duration);

      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.setValueAtTime(-0.85, 0);
        pan.pan.linearRampToValueAtTime(0.85, duration);
        src.connect(bp);
        bp.connect(pan);
        pan.connect(g);
      } else {
        src.connect(bp);
        bp.connect(g);
      }
      g.connect(ctx.destination);
      src.start(0);
    } else if (preset === 'chime') {
      [523.25, 783.99, 1046.5, 1567.98].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, idx * 0.03);
        g.gain.linearRampToValueAtTime(0.22 / (idx + 1), idx * 0.03 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, duration);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(idx * 0.03);
        osc.stop(duration);
      });
    }

    const rendered = await ctx.startRendering();
    const blob = encodeWavBlob(rendered);
    const peaks = computePeaks(rendered, 1200);

    return {
      name: title,
      blob,
      audioBuffer: rendered,
      duration: rendered.duration,
      sampleRate: rendered.sampleRate,
      channels: rendered.numberOfChannels,
      peaks
    };
  }

  /**
   * Draws the real-time stereo VU meter bar canvas.
   */
  function drawVuMeter(canvas, leftLevel, rightLevel) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#050811';
    ctx.fillRect(0, 0, w, h);

    const drawBar = (x, barW, level) => {
      const clamped = Math.max(0, Math.min(1, level));
      // Perceptual curve so -36dB..0dB fills nicely
      const norm = clamped > 0.0005 ? Math.max(0, Math.min(1, (20 * Math.log10(clamped) + 42) / 42)) : 0;
      const fillH = norm * (h - 6);

      ctx.fillStyle = '#111827';
      ctx.fillRect(x, 3, barW, h - 6);

      if (fillH > 0.5) {
        const grad = ctx.createLinearGradient(0, h - 3, 0, 3);
        grad.addColorStop(0, '#10b981');
        grad.addColorStop(0.68, '#22c55e');
        grad.addColorStop(0.85, '#f59e0b');
        grad.addColorStop(1, '#ef4444');
        ctx.fillStyle = grad;
        ctx.fillRect(x, h - 3 - fillH, barW, fillH);
      }

      // Segment ticks
      ctx.fillStyle = '#050811';
      for (let y = 6; y < h - 4; y += 6) {
        ctx.fillRect(x, y, barW, 1);
      }
    };

    const barW = Math.floor((w - 7) / 2);
    drawBar(2, barW, leftLevel);
    drawBar(4 + barW, barW, rightLevel);
  }

  window.VEAudio = {
    getAudioContext,
    computePeaks,
    decodeAudioFromBlob,
    drawClipWaveform,
    drawInspectorWaveform,
    collectAudibleEvents,
    startLivePlayback,
    stopLivePlayback,
    setLiveMasterVolume,
    getLiveClockTime,
    getStereoLevels,
    previewSingleAudioClip,
    stopClipPreview,
    renderOfflineMix,
    encodeWavBlob,
    generateSynthTrack,
    drawVuMeter
  };
})();
