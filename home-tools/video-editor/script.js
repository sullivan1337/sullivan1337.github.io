/**
 * StudioCut — Main NLE Application Controller
 * Multi-track timeline (T1, V1, A1, M1, M2), waveform editing, audio splitting/detaching,
 * media bin, generators, voiceover/webcam capture, inspector, undo/redo, and browser export.
 */
(function () {
  'use strict';

  const TRACK_ORDER = ['T1', 'V1', 'A1', 'M1', 'M2'];
  const TRACK_COLORS = {
    T1: '#c084fc',
    V1: '#60a5fa',
    A1: '#34d399',
    M1: '#fbbf24',
    M2: '#f472b6'
  };

  const project = {
    name: 'Home Video Project',
    aspect: '16:9',
    canvasBg: '#000000',
    assets: [],
    assetsMap: new Map(),
    tracks: createInitialTracks()
  };

  const ui = {
    currentTime: 0,
    isPlaying: false,
    loop: false,
    masterVolume: 1,
    pxPerSec: 65,
    snapEnabled: true,
    showGuides: false,
    binFilter: 'all',
    selectedClipId: null,
    selectedTrackId: null,
    inspectorTab: 'transform',
    pendingUploadTrack: 'A1',
    exportCancelToken: null,
    lastExportUrl: null
  };

  const history = {
    undoStack: [],
    redoStack: [],
    maxSize: 45
  };

  // Recorder state
  let voRecState = null;
  let vidRecState = null;

  function createInitialTracks() {
    return {
      T1: { id: 'T1', name: 'Text & Titles', muted: false, solo: false, locked: false, volume: 1, clips: [] },
      V1: { id: 'V1', name: 'Video', muted: false, solo: false, locked: false, volume: 1, clips: [] },
      A1: { id: 'A1', name: 'Primary Audio', muted: false, solo: false, locked: false, volume: 1, clips: [] },
      M1: { id: 'M1', name: 'Music 1', muted: false, solo: false, locked: false, volume: 0.8, clips: [] },
      M2: { id: 'M2', name: 'Music 2', muted: false, solo: false, locked: false, volume: 0.8, clips: [] }
    };
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  const MIN_ZOOM_PPS = 0.15;
  const MAX_ZOOM_PPS = 240;

  function ppsToSlider(pps) {
    const clamped = clamp(pps, MIN_ZOOM_PPS, MAX_ZOOM_PPS);
    return Math.round(1000 * (Math.log(clamped / MIN_ZOOM_PPS) / Math.log(MAX_ZOOM_PPS / MIN_ZOOM_PPS)));
  }

  function sliderToPps(sliderVal) {
    const norm = clamp(sliderVal, 0, 1000) / 1000;
    return MIN_ZOOM_PPS * Math.pow(MAX_ZOOM_PPS / MIN_ZOOM_PPS, norm);
  }

  function formatTimecode(sec) {
    const s = Math.max(0, isFinite(sec) ? sec : 0);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const whole = Math.floor(rem);
    const cs = Math.floor((rem - whole) * 100);
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  function showToast(msg, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const el = document.createElement('div');
    el.className = `toast toast-${type}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s';
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  // ---------------- HISTORY (UNDO / REDO) ----------------

  function cloneTracksState() {
    const snapTracks = {};
    for (const k of TRACK_ORDER) {
      const tr = project.tracks[k];
      snapTracks[k] = {
        ...tr,
        clips: tr.clips.map((c) => {
          const copy = { ...c };
          if (c.generator) copy.generator = { ...c.generator };
          delete copy._hitBounds;
          return copy;
        })
      };
    }
    return {
      name: project.name,
      aspect: project.aspect,
      canvasBg: project.canvasBg,
      tracks: snapTracks,
      selectedClipId: ui.selectedClipId,
      selectedTrackId: ui.selectedTrackId
    };
  }

  function pushHistory() {
    history.undoStack.push(cloneTracksState());
    if (history.undoStack.length > history.maxSize) {
      history.undoStack.shift();
    }
    history.redoStack = [];
    updateHistoryButtons();
  }

  function restoreSnapshot(snap) {
    pausePlayback();
    project.name = snap.name;
    project.aspect = snap.aspect;
    project.canvasBg = snap.canvasBg;
    project.tracks = snap.tracks;
    ui.selectedClipId = snap.selectedClipId;
    ui.selectedTrackId = snap.selectedTrackId;

    document.getElementById('projectNameInput').value = project.name;
    document.getElementById('aspectSelect').value = project.aspect;
    document.getElementById('canvasBgInput').value = project.canvasBg;

    updateCanvasResolution();
    syncTrackHeaderControls();
    renderAll();
  }

  function undo() {
    if (!history.undoStack.length) return;
    history.redoStack.push(cloneTracksState());
    const prev = history.undoStack.pop();
    restoreSnapshot(prev);
    updateHistoryButtons();
    showToast('Undid last edit', 'info');
  }

  function redo() {
    if (!history.redoStack.length) return;
    history.undoStack.push(cloneTracksState());
    const next = history.redoStack.pop();
    restoreSnapshot(next);
    updateHistoryButtons();
    showToast('Redid edit', 'info');
  }

  function updateHistoryButtons() {
    document.getElementById('undoBtn').disabled = history.undoStack.length === 0;
    document.getElementById('redoBtn').disabled = history.redoStack.length === 0;
  }

  // ---------------- PROJECT HELPERS ----------------

  function getTrackEnd(trackId) {
    const tr = project.tracks[trackId];
    if (!tr || !tr.clips.length) return 0;
    let maxEnd = 0;
    for (const c of tr.clips) {
      const end = (c.timelineStart || 0) + (c.duration || 0);
      if (end > maxEnd) maxEnd = end;
    }
    return maxEnd;
  }

  function getProjectDuration(mode = 'full-timeline') {
    const v1End = getTrackEnd('V1');
    const t1End = getTrackEnd('T1');
    const visualEnd = Math.max(v1End, t1End);
    if (mode === 'video-end' && visualEnd > 0.05) {
      return visualEnd;
    }
    let maxEnd = 0;
    for (const k of TRACK_ORDER) {
      const e = getTrackEnd(k);
      if (e > maxEnd) maxEnd = e;
    }
    return maxEnd;
  }

  function hasAnyClips() {
    return TRACK_ORDER.some((k) => project.tracks[k].clips.length > 0);
  }

  function findClipById(clipId) {
    if (!clipId) return null;
    for (const k of TRACK_ORDER) {
      const idx = project.tracks[k].clips.findIndex((c) => c.id === clipId);
      if (idx !== -1) {
        return { clip: project.tracks[k].clips[idx], trackId: k, index: idx };
      }
    }
    return null;
  }

  function selectClip(clipId, trackId = null) {
    if (!clipId) {
      ui.selectedClipId = null;
      ui.selectedTrackId = null;
    } else {
      const found = findClipById(clipId);
      if (found) {
        ui.selectedClipId = found.clip.id;
        ui.selectedTrackId = found.trackId;
      } else {
        ui.selectedClipId = null;
        ui.selectedTrackId = trackId;
      }
    }
    updateToolbarActionStates();
    renderTimelineClips();
    renderInspector();
    requestPreviewFrame();
  }

  // ---------------- MEDIA IMPORT & ASSET CREATION ----------------

  function classifyFile(file) {
    const t = (file.type || '').toLowerCase();
    const n = (file.name || '').toLowerCase();
    if (t.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(n)) return 'video';
    if (t.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(n)) return 'image';
    if (t.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(n)) return 'audio';
    return null;
  }

  function probeVideoMetadataAndThumb(objectUrl) {
    return new Promise((resolve, reject) => {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.muted = true;
      v.playsInline = true;
      v.src = objectUrl;

      const timeout = setTimeout(() => {
        resolve({ duration: v.duration || 5, width: v.videoWidth || 1280, height: v.videoHeight || 720, thumbDataUrl: null });
      }, 6000);

      v.onloadedmetadata = () => {
        const duration = isFinite(v.duration) && v.duration > 0 ? v.duration : 5;
        const width = v.videoWidth || 1280;
        const height = v.videoHeight || 720;
        const snapTime = Math.min(0.6, duration * 0.2);

        const captureThumb = () => {
          clearTimeout(timeout);
          let thumbDataUrl = null;
          try {
            const c = document.createElement('canvas');
            const th = 72;
            const tw = Math.max(48, Math.round((width / height) * th));
            c.width = tw;
            c.height = th;
            c.getContext('2d').drawImage(v, 0, 0, tw, th);
            thumbDataUrl = c.toDataURL('image/jpeg', 0.72);
          } catch (_) {}
          resolve({ duration, width, height, thumbDataUrl });
        };

        v.addEventListener('seeked', captureThumb, { once: true });
        try {
          v.currentTime = snapTime;
        } catch (_) {
          captureThumb();
        }
      };

      v.onerror = () => {
        clearTimeout(timeout);
        reject(new Error('Unsupported video format'));
      };
    });
  }

  function probeImageAsset(objectUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        let thumbDataUrl = objectUrl;
        try {
          const c = document.createElement('canvas');
          const th = 72;
          const tw = Math.max(48, Math.round((img.naturalWidth / img.naturalHeight) * th));
          c.width = tw;
          c.height = th;
          c.getContext('2d').drawImage(img, 0, 0, tw, th);
          thumbDataUrl = c.toDataURL('image/jpeg', 0.75);
        } catch (_) {}
        resolve({ imageEl: img, width: img.naturalWidth || 1280, height: img.naturalHeight || 720, thumbDataUrl });
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = objectUrl;
    });
  }

  async function importSingleFileAsAsset(file, forceAudioOnly = false) {
    let kind = classifyFile(file);
    if (!kind) {
      showToast(`Skipped unsupported file: ${file.name}`, 'error');
      return null;
    }
    if (forceAudioOnly && kind === 'video') {
      kind = 'audio';
    }

    const id = uid('asset');
    const objectUrl = URL.createObjectURL(file);

    if (kind === 'video') {
      const meta = await probeVideoMetadataAndThumb(objectUrl);
      const audioInfo = await window.VEAudio.decodeAudioFromBlob(file, { knownDuration: meta.duration });
      const asset = {
        id,
        name: file.name,
        kind: 'video',
        file,
        objectUrl,
        duration: meta.duration,
        width: meta.width,
        height: meta.height,
        thumbDataUrl: meta.thumbDataUrl,
        hasAudio: audioInfo.hasAudio,
        useNativeVideoAudio: Boolean(audioInfo.useNativeVideoAudio),
        audioBuffer: audioInfo.audioBuffer,
        peaks: audioInfo.peaks,
        videoA: null,
        videoB: null
      };
      window.VERender.ensureVideoPool(asset);
      registerAsset(asset);
      return asset;
    }

    if (kind === 'image') {
      const meta = await probeImageAsset(objectUrl);
      const asset = {
        id,
        name: file.name,
        kind: 'image',
        file,
        objectUrl,
        duration: 4,
        width: meta.width,
        height: meta.height,
        thumbDataUrl: meta.thumbDataUrl,
        imageEl: meta.imageEl,
        hasAudio: false,
        audioBuffer: null,
        peaks: null
      };
      registerAsset(asset);
      return asset;
    }

    if (kind === 'audio') {
      const audioInfo = await window.VEAudio.decodeAudioFromBlob(file);
      if (!audioInfo.hasAudio || !audioInfo.audioBuffer) {
        URL.revokeObjectURL(objectUrl);
        showToast(`Could not decode audio stream in ${file.name}`, 'error');
        return null;
      }
      const asset = {
        id,
        name: file.name,
        kind: 'audio',
        file,
        objectUrl,
        duration: audioInfo.duration,
        width: 0,
        height: 0,
        thumbDataUrl: null,
        hasAudio: true,
        audioBuffer: audioInfo.audioBuffer,
        peaks: audioInfo.peaks
      };
      registerAsset(asset);
      return asset;
    }

    return null;
  }

  function registerAsset(asset) {
    project.assets.push(asset);
    project.assetsMap.set(asset.id, asset);
  }

  // ---------------- ADDING CLIPS TO TRACKS ----------------

  function makeDefaultVisualClipProps(overrides = {}) {
    return {
      id: uid('clip'),
      timelineStart: 0,
      duration: 4,
      trimStart: 0,
      trimEnd: 4,
      speed: 1,
      volume: 1,
      fadeIn: 0,
      fadeOut: 0,
      pan: 0,
      eqPreset: 'flat',
      muted: false,
      audioDetached: false,
      fitMode: 'contain',
      blurBg: false,
      scale: 1,
      panX: 0,
      panY: 0,
      rotation: 0,
      flipH: false,
      flipV: false,
      kenBurns: 'none',
      opacity: 1,
      videoFadeIn: 0,
      videoFadeOut: 0,
      filterPreset: 'none',
      brightness: 100,
      contrast: 100,
      saturation: 100,
      hue: 0,
      sepia: 0,
      grayscale: 0,
      blur: 0,
      temp: 0,
      vignette: 0,
      transitionType: 'none',
      transitionDuration: 0.8,
      ...overrides
    };
  }

  function addAssetToTimeline(asset, targetTrack = null, atTime = null, recordHistory = true) {
    if (!asset) return null;
    if (recordHistory) pushHistory();

    if (asset.kind === 'video' || asset.kind === 'image') {
      const trackId = 'V1';
      const start = atTime != null ? Math.max(0, atTime) : getTrackEnd('V1');
      const dur = asset.kind === 'video' ? Math.max(0.2, asset.duration) : 4;

      const clip = makeDefaultVisualClipProps({
        kind: asset.kind,
        name: asset.name,
        assetId: asset.id,
        timelineStart: start,
        duration: dur,
        trimStart: 0,
        trimEnd: dur,
        kenBurns: asset.kind === 'image' ? 'zoom-in' : 'none'
      });

      project.tracks[trackId].clips.push(clip);
      project.tracks[trackId].clips.sort((a, b) => a.timelineStart - b.timelineStart);
      selectClip(clip.id, trackId);
      renderAll();
      return clip;
    }

    if (asset.kind === 'audio' || (asset.hasAudio && ['A1', 'M1', 'M2'].includes(targetTrack))) {
      const trackId = ['A1', 'M1', 'M2'].includes(targetTrack) ? targetTrack : 'A1';
      const start = atTime != null ? Math.max(0, atTime) : getTrackEnd(trackId);
      const dur = Math.max(0.2, asset.duration);

      const clip = {
        id: uid('aclip'),
        kind: 'audio',
        name: asset.name,
        assetId: asset.id,
        timelineStart: start,
        duration: dur,
        trimStart: 0,
        trimEnd: dur,
        speed: 1,
        volume: trackId === 'A1' ? 1 : 0.85,
        fadeIn: trackId === 'A1' ? 0 : 0.4,
        fadeOut: trackId === 'A1' ? 0 : 1.0,
        pan: 0,
        eqPreset: 'flat',
        muted: false
      };

      project.tracks[trackId].clips.push(clip);
      project.tracks[trackId].clips.sort((a, b) => a.timelineStart - b.timelineStart);
      selectClip(clip.id, trackId);
      renderAll();
      return clip;
    }

    return null;
  }

  async function handleFilesImport(fileList, preferredAudioTrack = null, placeAtTime = null) {
    const files = Array.from(fileList || []);
    if (!files.length) return;

    const wasEmptyTimeline = !hasAnyClips();
    pausePlayback();
    pushHistory();

    let importedCount = 0;
    const forceAudio = ['A1', 'M1', 'M2'].includes(preferredAudioTrack);

    for (const file of files) {
      try {
        const asset = await importSingleFileAsAsset(file, forceAudio);
        if (asset) {
          const target = forceAudio
            ? preferredAudioTrack
            : (asset.kind === 'audio' ? (project.tracks.A1.clips.length === 0 ? 'A1' : 'M1') : 'V1');
          addAssetToTimeline(asset, target, placeAtTime, false);
          importedCount++;
        }
      } catch (err) {
        console.warn('Import failed for', file.name, err);
        showToast(`Failed to load ${file.name}`, 'error');
      }
    }

    renderMediaBin();
    if (wasEmptyTimeline && importedCount > 0 && getProjectDuration('full-timeline') > 16) {
      zoomToFit();
    } else {
      renderAll();
    }
    requestPreviewFrame();
    renderInspector();
    if (importedCount > 0) {
      showToast(`Imported ${importedCount} file${importedCount > 1 ? 's' : ''}`, 'success');
    }
  }

  // ---------------- GENERATORS & TEXT OVERLAYS ----------------

  function addGeneratedVisualClip(genConfig, duration = 3.5, label = 'Title Slate') {
    pausePlayback();
    pushHistory();

    const start = getTrackEnd('V1');
    const clip = makeDefaultVisualClipProps({
      kind: 'generator',
      name: label,
      assetId: null,
      timelineStart: start,
      duration: Math.max(0.5, duration),
      trimStart: 0,
      trimEnd: Math.max(0.5, duration),
      generator: genConfig,
      transitionType: project.tracks.V1.clips.length > 0 ? 'dissolve' : 'none',
      transitionDuration: 0.7
    });

    project.tracks.V1.clips.push(clip);
    selectClip(clip.id, 'V1');
    renderAll();
    showToast(`Added ${label} to V1`, 'success');
    return clip;
  }

  function addTextPresetClip(presetKey) {
    pausePlayback();
    pushHistory();

    const presets = {
      hero: {
        name: 'Hero Title',
        text: 'YOUR TITLE HERE',
        fontFamily: 'Montserrat, sans-serif',
        fontSize: 82,
        fontWeight: '800',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 2,
        bgColor: '#000000',
        bgOpacity: 0,
        bgPadding: 20,
        bgRadius: 12,
        x: 50,
        y: 46,
        align: 'center',
        animation: 'pop',
        duration: 3.5
      },
      subtitle: {
        name: 'Subtitle',
        text: 'Add your subtitle description',
        fontFamily: 'Inter, sans-serif',
        fontSize: 42,
        fontWeight: '600',
        color: '#e2e8f0',
        strokeColor: '#000000',
        strokeWidth: 1,
        bgColor: '#0f172a',
        bgOpacity: 0.45,
        bgPadding: 18,
        bgRadius: 10,
        x: 50,
        y: 82,
        align: 'center',
        animation: 'fade',
        duration: 4.0
      },
      lowerthird: {
        name: 'Lower Third',
        text: 'Featured Speaker\nLocation • Scene Notes',
        fontFamily: 'Inter, sans-serif',
        fontSize: 38,
        fontWeight: '700',
        color: '#ffffff',
        strokeColor: '#000000',
        strokeWidth: 0,
        bgColor: '#0f172a',
        bgOpacity: 0.86,
        bgPadding: 24,
        bgRadius: 10,
        accentBar: true,
        accentColor: '#38bdf8',
        x: 24,
        y: 82,
        align: 'left',
        animation: 'slide-up',
        duration: 4.0
      },
      caption: {
        name: 'Caption Box',
        text: 'Auto-styled caption highlight!',
        fontFamily: 'Montserrat, sans-serif',
        fontSize: 46,
        fontWeight: '700',
        color: '#fde047',
        strokeColor: '#000000',
        strokeWidth: 2,
        bgColor: '#000000',
        bgOpacity: 0.75,
        bgPadding: 20,
        bgRadius: 16,
        x: 50,
        y: 84,
        align: 'center',
        animation: 'pop',
        duration: 3.0
      },
      watermark: {
        name: 'Watermark',
        text: '@StudioCut',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 28,
        fontWeight: '600',
        color: '#ffffff',
        opacity: 0.55,
        strokeColor: '#000000',
        strokeWidth: 0,
        bgColor: '#000000',
        bgOpacity: 0,
        bgPadding: 10,
        bgRadius: 6,
        x: 88,
        y: 91,
        align: 'right',
        animation: 'none',
        duration: Math.max(5, getProjectDuration('video-end') || 5)
      },
      chapter: {
        name: 'Chapter Tag',
        text: 'CHAPTER 01',
        fontFamily: 'Montserrat, sans-serif',
        fontSize: 44,
        fontWeight: '800',
        color: '#38bdf8',
        strokeColor: '#000000',
        strokeWidth: 0,
        bgColor: '#090d16',
        bgOpacity: 0.88,
        bgPadding: 22,
        bgRadius: 6,
        x: 50,
        y: 16,
        align: 'center',
        animation: 'typewriter',
        duration: 3.0
      }
    };

    const p = presets[presetKey] || presets.hero;
    const clip = {
      id: uid('tclip'),
      kind: 'text',
      timelineStart: Math.max(0, ui.currentTime),
      opacity: 1,
      rotation: 0,
      shadow: true,
      muted: false,
      ...p
    };

    project.tracks.T1.clips.push(clip);
    project.tracks.T1.clips.sort((a, b) => a.timelineStart - b.timelineStart);
    selectClip(clip.id, 'T1');
    renderAll();
    showToast(`Added ${p.name} at ${formatTimecode(clip.timelineStart)}`, 'success');
  }

  async function addSynthesizedAudioClip(presetName, targetTrack = 'M1') {
    pausePlayback();
    showToast('Synthesizing stereo track...', 'info');
    try {
      const synth = await window.VEAudio.generateSynthTrack(presetName);
      const id = uid('asset');
      const objectUrl = URL.createObjectURL(synth.blob);
      const asset = {
        id,
        name: synth.name,
        kind: 'audio',
        file: synth.blob,
        objectUrl,
        duration: synth.duration,
        width: 0,
        height: 0,
        thumbDataUrl: null,
        hasAudio: true,
        audioBuffer: synth.audioBuffer,
        peaks: synth.peaks
      };
      registerAsset(asset);
      renderMediaBin();

      const placeTime = (presetName === 'whoosh' || presetName === 'chime')
        ? ui.currentTime
        : getTrackEnd(targetTrack);

      const clip = addAssetToTimeline(asset, targetTrack, placeTime, true);
      showToast(`Added ${synth.name} to ${targetTrack}`, 'success');
      return clip;
    } catch (err) {
      console.error(err);
      showToast('Failed to synthesize audio clip', 'error');
      return null;
    }
  }

  // ---------------- NLE EDITING OPERATIONS (SPLIT, DETACH AUDIO, FREEZE, DUPLICATE, REPLACE) ----------------

  /**
   * Splits/detaches embedded audio from a V1 video clip onto Primary Audio track (A1)
   * with full independent waveform editing, volume, fades, and replacement support.
   */
  function detachAudioFromSelectedVideo() {
    const found = findClipById(ui.selectedClipId);
    if (!found || found.trackId !== 'V1' || found.clip.kind !== 'video') {
      showToast('Select a video clip on V1 to detach its audio', 'info');
      return;
    }
    const vClip = found.clip;
    if (vClip.audioDetached) {
      showToast('Audio is already detached from this video clip', 'info');
      return;
    }
    const asset = project.assetsMap.get(vClip.assetId);
    if (!asset || !asset.hasAudio || (!asset.audioBuffer && !asset.useNativeVideoAudio)) {
      showToast('This video clip does not contain an audio stream', 'error');
      return;
    }
    if (asset.useNativeVideoAudio && !asset.audioBuffer) {
      showToast('Connect Local FFmpeg (top bar) to extract audio waveforms from huge >170MB videos', 'info');
      return;
    }

    pausePlayback();
    pushHistory();

    vClip.audioDetached = true;

    const audioClip = {
      id: uid('aclip'),
      kind: 'audio',
      name: `${vClip.name} (Audio)`,
      assetId: vClip.assetId,
      timelineStart: vClip.timelineStart,
      duration: vClip.duration,
      trimStart: vClip.trimStart || 0,
      trimEnd: vClip.trimEnd != null ? vClip.trimEnd : (vClip.trimStart || 0) + vClip.duration * (vClip.speed || 1),
      speed: vClip.speed || 1,
      volume: vClip.volume != null ? vClip.volume : 1,
      fadeIn: vClip.fadeIn || 0,
      fadeOut: vClip.fadeOut || 0,
      pan: vClip.pan || 0,
      eqPreset: vClip.eqPreset || 'flat',
      muted: false
    };

    project.tracks.A1.clips.push(audioClip);
    project.tracks.A1.clips.sort((a, b) => a.timelineStart - b.timelineStart);
    selectClip(audioClip.id, 'A1');
    renderAll();
    showToast('Detached audio onto Primary Audio (A1)', 'success');
  }

  /**
   * Splits the selected clip (or active clip under the playhead) into two independent clips.
   * Works across Video (V1), Primary Audio (A1), Music 1 (M1), Music 2 (M2), and Text (T1)!
   */
  function splitClipAtPlayhead() {
    const t = ui.currentTime;
    const minSlice = 0.08;
    let target = findClipById(ui.selectedClipId);

    const canSplit = (entry) => {
      if (!entry) return false;
      if (project.tracks[entry.trackId].locked) return false;
      const c = entry.clip;
      return t > c.timelineStart + minSlice && t < c.timelineStart + c.duration - minSlice;
    };

    if (!canSplit(target)) {
      target = null;
      for (const k of ['V1', 'A1', 'M1', 'M2', 'T1']) {
        if (project.tracks[k].locked) continue;
        const idx = project.tracks[k].clips.findIndex(
          (c) => t > c.timelineStart + minSlice && t < c.timelineStart + c.duration - minSlice
        );
        if (idx !== -1) {
          target = { clip: project.tracks[k].clips[idx], trackId: k, index: idx };
          break;
        }
      }
    }

    if (!target) {
      showToast('Move playhead inside a clip to split it', 'info');
      return;
    }

    pausePlayback();
    pushHistory();

    const orig = target.clip;
    const leftDur = t - orig.timelineStart;
    const rightDur = orig.duration - leftDur;
    const speed = orig.speed || 1;
    const splitMediaPoint = (orig.trimStart || 0) + leftDur * speed;

    const rightClip = {
      ...orig,
      id: uid('clip'),
      timelineStart: t,
      duration: rightDur,
      fadeIn: 0
    };
    if (orig.generator) rightClip.generator = { ...orig.generator };

    if (orig.kind === 'video' || orig.kind === 'audio') {
      orig.trimEnd = splitMediaPoint;
      rightClip.trimStart = splitMediaPoint;
    }
    if (target.trackId === 'V1') {
      rightClip.transitionType = 'none';
      rightClip.videoFadeIn = 0;
      orig.videoFadeOut = 0;
    }

    orig.duration = leftDur;
    orig.fadeOut = 0;

    const arr = project.tracks[target.trackId].clips;
    arr.splice(target.index + 1, 0, rightClip);

    selectClip(rightClip.id, target.trackId);
    renderAll();
    showToast(`Split clip on ${target.trackId} at ${formatTimecode(t)}`, 'success');
  }

  async function replaceSelectedAudioClipFile(file) {
    const found = findClipById(ui.selectedClipId);
    if (!found || !['A1', 'M1', 'M2'].includes(found.trackId)) {
      showToast('Select an audio clip on A1, M1, or M2 first', 'info');
      return;
    }

    pausePlayback();
    const asset = await importSingleFileAsAsset(file, true);
    if (!asset) return;

    pushHistory();
    const clip = found.clip;
    clip.assetId = asset.id;
    clip.name = asset.name;
    clip.trimStart = 0;
    clip.trimEnd = asset.duration;
    clip.duration = asset.duration / (clip.speed || 1);

    renderMediaBin();
    renderAll();
    showToast(`Replaced audio with ${asset.name}`, 'success');
  }

  async function insertFreezeFrameAtPlayhead() {
    if (project.tracks.V1.locked) {
      showToast('V1 track is locked', 'error');
      return;
    }
    const vState = window.VERender.resolveActiveV1State(project, ui.currentTime);
    if (!vState.primary) {
      showToast('Position playhead over a V1 visual clip to freeze frame', 'info');
      return;
    }

    pausePlayback();
    const previewCanvas = document.getElementById('previewCanvas');
    // Render clean frame without UI guides
    const syncRes = window.VERender.syncMediaLive(project, ui.currentTime, false);
    window.VERender.renderCompositionFrame(previewCanvas, project, ui.currentTime, syncRes, { isPreview: false });

    const blob = await new Promise((r) => previewCanvas.toBlob(r, 'image/png'));
    requestPreviewFrame();
    if (!blob) return;

    const file = new File([blob], `Freeze_${formatTimecode(ui.currentTime).replace(':', '-')}.png`, { type: 'image/png' });
    const asset = await importSingleFileAsAsset(file, false);
    if (!asset) return;

    pushHistory();

    const freezeDur = 2.5;
    const t = ui.currentTime;
    const v1Clips = project.tracks.V1.clips;

    // Split underlying clip if playhead is strictly inside it
    const insideIdx = v1Clips.findIndex((c) => t > c.timelineStart + 0.08 && t < c.timelineStart + c.duration - 0.08);
    let insertTime = t;

    if (insideIdx !== -1) {
      const c = v1Clips[insideIdx];
      const leftDur = t - c.timelineStart;
      const rightDur = c.duration - leftDur;
      const splitPt = (c.trimStart || 0) + leftDur * (c.speed || 1);

      const rightHalf = {
        ...c,
        id: uid('clip'),
        timelineStart: t + freezeDur,
        duration: rightDur,
        trimStart: c.kind === 'video' ? splitPt : 0,
        transitionType: 'none'
      };
      if (c.generator) rightHalf.generator = { ...c.generator };
      c.duration = leftDur;
      if (c.kind === 'video') c.trimEnd = splitPt;

      // Shift subsequent clips right by freezeDur
      for (let i = insideIdx + 1; i < v1Clips.length; i++) {
        v1Clips[i].timelineStart += freezeDur;
      }
      v1Clips.splice(insideIdx + 1, 0, rightHalf);
    } else {
      for (const c of v1Clips) {
        if (c.timelineStart >= t - 0.01) c.timelineStart += freezeDur;
      }
    }

    const freezeClip = makeDefaultVisualClipProps({
      kind: 'image',
      name: asset.name,
      assetId: asset.id,
      timelineStart: insertTime,
      duration: freezeDur,
      trimStart: 0,
      trimEnd: freezeDur
    });

    v1Clips.push(freezeClip);
    v1Clips.sort((a, b) => a.timelineStart - b.timelineStart);

    renderMediaBin();
    selectClip(freezeClip.id, 'V1');
    renderAll();
    showToast('Inserted 2.5s Freeze Frame on V1', 'success');
  }

  function duplicateSelectedClip() {
    const found = findClipById(ui.selectedClipId);
    if (!found) return;
    if (project.tracks[found.trackId].locked) {
      showToast(`${found.trackId} is locked`, 'error');
      return;
    }

    pausePlayback();
    pushHistory();

    const orig = found.clip;
    const copy = {
      ...orig,
      id: uid('clip'),
      timelineStart: orig.timelineStart + orig.duration
    };
    if (orig.generator) copy.generator = { ...orig.generator };

    // On V1 shift following clips right so duplicate doesn't overlap
    const clips = project.tracks[found.trackId].clips;
    for (const c of clips) {
      if (c.id !== orig.id && c.timelineStart >= copy.timelineStart - 0.01) {
        c.timelineStart += copy.duration;
      }
    }

    clips.push(copy);
    clips.sort((a, b) => a.timelineStart - b.timelineStart);
    selectClip(copy.id, found.trackId);
    renderAll();
    showToast('Duplicated clip', 'success');
  }

  function deleteSelectedClip() {
    const found = findClipById(ui.selectedClipId);
    if (!found) return;
    if (project.tracks[found.trackId].locked) {
      showToast(`${found.trackId} is locked`, 'error');
      return;
    }

    pausePlayback();
    pushHistory();
    project.tracks[found.trackId].clips.splice(found.index, 1);
    selectClip(null);
    renderAll();
    showToast('Deleted clip', 'info');
  }

  function closeV1Gaps() {
    const clips = project.tracks.V1.clips;
    if (!clips.length) return;
    pausePlayback();
    pushHistory();

    clips.sort((a, b) => a.timelineStart - b.timelineStart);
    let cursor = 0;
    for (const c of clips) {
      c.timelineStart = cursor;
      cursor += c.duration;
    }
    renderAll();
    showToast('Closed all gaps on Video Track (V1)', 'success');
  }

  // ---------------- TRANSPORT & LIVE PREVIEW LOOP ----------------

  let rafId = null;
  let lastWallTime = 0;

  function updateCanvasResolution() {
    const dims = window.VERender.getAspectDimensions(project.aspect, 1080);
    const canvas = document.getElementById('previewCanvas');
    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }
    document.getElementById('monitorResBadge').textContent = `${dims.width} × ${dims.height}`;
  }

  function requestPreviewFrame() {
    const canvas = document.getElementById('previewCanvas');
    const syncRes = window.VERender.syncMediaLive(project, ui.currentTime, ui.isPlaying, () => {
      if (!ui.isPlaying) {
        const refreshed = window.VERender.syncMediaLive(project, ui.currentTime, false, null, ui.masterVolume);
        window.VERender.renderCompositionFrame(canvas, project, ui.currentTime, refreshed, {
          isPreview: true,
          showGuides: ui.showGuides,
          selectedClipId: ui.selectedClipId
        });
      }
    }, ui.masterVolume);

    window.VERender.renderCompositionFrame(canvas, project, ui.currentTime, syncRes, {
      isPreview: true,
      showGuides: ui.showGuides,
      selectedClipId: ui.selectedClipId
    });

    const activeClip = syncRes.state && syncRes.state.primary;
    document.getElementById('monitorClipBadge').textContent = activeClip ? activeClip.name : 'Idle';
    document.getElementById('emptyMonitorOverlay').style.display = hasAnyClips() ? 'none' : 'flex';
    updateTimeReadout();
    updatePlayheadDOM();
  }

  function startPlayback() {
    const total = getProjectDuration('full-timeline');
    if (total <= 0.05) {
      showToast('Add or generate clips first to play timeline', 'info');
      return;
    }

    if (ui.currentTime >= total - 0.04) {
      ui.currentTime = 0;
    }

    ui.isPlaying = true;
    document.getElementById('playPauseBtn').textContent = '⏸';
    window.VEAudio.startLivePlayback(project, ui.currentTime, ui.masterVolume);
    lastWallTime = performance.now();

    const tick = (now) => {
      if (!ui.isPlaying) return;
      const dt = (now - lastWallTime) / 1000;
      lastWallTime = now;

      const audioClock = window.VEAudio.getLiveClockTime();
      ui.currentTime = audioClock != null ? audioClock : ui.currentTime + dt;

      const endDur = getProjectDuration('full-timeline');
      if (ui.currentTime >= endDur) {
        if (ui.loop && endDur > 0.1) {
          ui.currentTime = 0;
          window.VEAudio.startLivePlayback(project, 0, ui.masterVolume);
        } else {
          ui.currentTime = endDur;
          pausePlayback();
          requestPreviewFrame();
          return;
        }
      }

      requestPreviewFrame();

      // Update VU meter
      const levels = window.VEAudio.getStereoLevels();
      window.VEAudio.drawVuMeter(document.getElementById('vuCanvas'), levels.left, levels.right);

      // Auto-scroll timeline to follow playhead
      autoScrollTimelineToPlayhead();

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  }

  function pausePlayback() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (ui.isPlaying) {
      ui.isPlaying = false;
      document.getElementById('playPauseBtn').textContent = '▶';
    }
    window.VEAudio.stopLivePlayback();
    window.VERender.pauseAllAssetVideos(project);
    window.VEAudio.drawVuMeter(document.getElementById('vuCanvas'), 0, 0);
  }

  function togglePlayback() {
    if (ui.isPlaying) pausePlayback();
    else startPlayback();
  }

  function seekTo(timeSec) {
    const maxT = Math.max(10, getProjectDuration('full-timeline') + 5);
    ui.currentTime = clamp(timeSec, 0, maxT);
    if (ui.isPlaying) {
      window.VEAudio.startLivePlayback(project, ui.currentTime, ui.masterVolume);
    }
    requestPreviewFrame();
  }

  function autoScrollTimelineToPlayhead() {
    const scroller = document.getElementById('timelineScroll');
    const px = ui.currentTime * ui.pxPerSec;
    const viewLeft = scroller.scrollLeft;
    const viewRight = viewLeft + scroller.clientWidth;
    if (px > viewRight - 40) {
      scroller.scrollLeft = px - 80;
    } else if (px < viewLeft) {
      scroller.scrollLeft = Math.max(0, px - 20);
    }
  }

  function updateTimeReadout() {
    document.getElementById('currentTimeDisplay').textContent = formatTimecode(ui.currentTime);
    document.getElementById('totalDurationDisplay').textContent = formatTimecode(getProjectDuration('full-timeline'));
  }

  function updatePlayheadDOM() {
    const playhead = document.getElementById('playheadEl');
    playhead.style.left = `${Math.round(ui.currentTime * ui.pxPerSec)}px`;
  }

  // ---------------- RENDER MEDIA BIN ----------------

  function renderMediaBin() {
    const list = document.getElementById('mediaBinList');
    const filtered = project.assets.filter((a) => ui.binFilter === 'all' || a.kind === ui.binFilter);

    if (!filtered.length) {
      list.innerHTML = `<div class="empty-hint">No ${ui.binFilter === 'all' ? 'media' : ui.binFilter} assets yet. Drop files above or use the <strong>Audio</strong> / <strong>Generate</strong> tabs.</div>`;
      return;
    }

    list.innerHTML = '';
    for (const asset of filtered) {
      const card = document.createElement('div');
      card.className = 'asset-card';
      card.draggable = true;
      card.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('application/x-studiocut-asset', asset.id);
        e.dataTransfer.effectAllowed = 'copy';
      });

      const durLabel = asset.kind === 'image' ? 'IMG' : `${asset.duration.toFixed(1)}s`;
      let thumbInner = '';
      if (asset.thumbDataUrl) {
        thumbInner = `<img src="${asset.thumbDataUrl}" alt="" />`;
      } else if (asset.kind === 'audio') {
        thumbInner = `<span style="font-size:18px;">🎵</span>`;
      } else {
        thumbInner = `<span style="font-size:18px;">🎞️</span>`;
      }

      let btnsHtml = '';
      if (asset.kind === 'video' || asset.kind === 'image') {
        btnsHtml += `<button type="button" class="btn btn-xs btn-primary" data-add-track="V1">+ V1</button>`;
        if (asset.kind === 'video' && asset.hasAudio) {
          btnsHtml += `<button type="button" class="btn btn-xs btn-track-a1" data-add-track="A1" title="Add audio stream only to A1">+ A1</button>`;
        }
      } else if (asset.kind === 'audio') {
        btnsHtml += `
          <button type="button" class="btn btn-xs btn-track-a1" data-add-track="A1">+ A1</button>
          <button type="button" class="btn btn-xs btn-track-m1" data-add-track="M1">+ M1</button>
          <button type="button" class="btn btn-xs btn-track-m2" data-add-track="M2">+ M2</button>
        `;
      }

      card.innerHTML = `
        <div class="asset-thumb">
          ${thumbInner}
          <span class="asset-badge">${durLabel}</span>
        </div>
        <div class="asset-info">
          <div class="asset-name" title="${escapeHtml(asset.name)}">${escapeHtml(asset.name)}</div>
          <div class="asset-actions">${btnsHtml}</div>
        </div>
      `;

      card.querySelectorAll('[data-add-track]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tr = btn.getAttribute('data-add-track');
          addAssetToTimeline(asset, tr, null, true);
          showToast(`Added ${asset.name} to ${tr}`, 'success');
        });
      });

      list.appendChild(card);
    }
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---------------- RENDER TIMELINE & VIEWPORT-VIRTUALIZED RULER / WAVEFORMS ----------------

  const activeWaveElements = [];

  function getTimelinePixelWidth() {
    const scroller = document.getElementById('timelineScroll');
    const minW = scroller ? Math.max(300, scroller.clientWidth) : 800;
    const contentDur = Math.max(12, getProjectDuration('full-timeline'));
    const padSec = Math.max(4, contentDur * 0.08);
    return Math.max(minW, Math.ceil((contentDur + padSec) * ui.pxPerSec));
  }

  function formatRulerLabel(sec) {
    const s = Math.round(sec * 10) / 10;
    if (s < 60 && Math.abs(s - Math.round(s)) > 0.01) {
      return `${s.toFixed(1)}s`;
    }
    const whole = Math.round(s);
    const hrs = Math.floor(whole / 3600);
    const mins = Math.floor((whole % 3600) / 60);
    const secs = whole % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }
    if (mins > 0) {
      return `${mins}:${String(secs).padStart(2, '0')}`;
    }
    return `${secs}s`;
  }

  function chooseRulerTickSpec(pps) {
    // Target ~75–140px between major labels across any zoom from 0.15 px/s to 240 px/s
    const candidates = [
      { major: 0.5, div: 5 },
      { major: 1, div: 5 },
      { major: 2, div: 4 },
      { major: 5, div: 5 },
      { major: 10, div: 5 },
      { major: 15, div: 3 },
      { major: 30, div: 6 },
      { major: 60, div: 6 },
      { major: 120, div: 4 },
      { major: 300, div: 5 },
      { major: 600, div: 4 },
      { major: 900, div: 3 },
      { major: 1800, div: 6 }
    ];
    for (const c of candidates) {
      if (c.major * pps >= 72) return c;
    }
    return candidates[candidates.length - 1];
  }

  function drawRuler() {
    const scroller = document.getElementById('timelineScroll');
    const wrap = document.getElementById('timelineCanvasWrap');
    const canvas = document.getElementById('rulerCanvas');
    const totalW = getTimelinePixelWidth();
    wrap.style.width = `${totalW}px`;

    const viewW = Math.max(200, (scroller && scroller.clientWidth) || 900);
    const scrollLeft = Math.max(0, (scroller && scroller.scrollLeft) || 0);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.style.width = `${viewW}px`;
    canvas.style.transform = `translateX(${scrollLeft}px)`;

    const targetBmpW = Math.round(viewW * dpr);
    const targetBmpH = Math.round(26 * dpr);
    if (canvas.width !== targetBmpW || canvas.height !== targetBmpH) {
      canvas.width = targetBmpW;
      canvas.height = targetBmpH;
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const spec = chooseRulerTickSpec(ui.pxPerSec);
    const majorSec = spec.major;
    const minorSec = majorSec / spec.div;

    const startSec = Math.max(0, Math.floor((scrollLeft / ui.pxPerSec) / majorSec) * majorSec);
    const endSec = (scrollLeft + viewW) / ui.pxPerSec + majorSec;

    ctx.fillStyle = '#94a3b8';
    ctx.font = `500 ${10 * dpr}px JetBrains Mono, monospace`;
    ctx.textBaseline = 'top';

    const startStep = Math.round(startSec / minorSec);
    const endStep = Math.ceil(endSec / minorSec);

    for (let step = startStep; step <= endStep; step++) {
      const s = step * minorSec;
      const vx = s * ui.pxPerSec - scrollLeft;
      if (vx < -60 || vx > viewW + 60) continue;

      const x = Math.round(vx * dpr);
      const isMajor = step % spec.div === 0;

      ctx.strokeStyle = isMajor ? '#475569' : '#1e293b';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 0.5, isMajor ? 11 * dpr : 18 * dpr);
      ctx.lineTo(x + 0.5, 26 * dpr);
      ctx.stroke();

      if (isMajor) {
        ctx.fillText(formatRulerLabel(s), x + 4 * dpr, 3 * dpr);
      }
    }
  }

  function updateVisibleClipWaveforms() {
    if (!activeWaveElements.length) return;
    const scroller = document.getElementById('timelineScroll');
    const viewW = Math.max(300, (scroller && scroller.clientWidth) || 900);
    const scrollLeft = Math.max(0, (scroller && scroller.scrollLeft) || 0);
    const pad = 160;
    const winStart = Math.max(0, scrollLeft - pad);
    const winEnd = scrollLeft + viewW + pad;

    for (const item of activeWaveElements) {
      const { waveCanvas, asset, clip, trackId, leftPx, widthPx } = item;
      if (widthPx <= 2200) {
        // Fits directly in a single crisp canvas without slicing
        if (!item._drawnFull) {
          waveCanvas.style.left = '0px';
          waveCanvas.style.width = `${Math.max(8, Math.round(widthPx))}px`;
          window.VEAudio.drawClipWaveform(waveCanvas, asset.peaks, asset.duration || clip.duration, clip, TRACK_COLORS[trackId], null, null);
          item._drawnFull = true;
        }
        continue;
      }

      // Viewport-slice very wide clips so canvas never stretches or hits GPU limits
      const clipRight = leftPx + widthPx;
      if (clipRight < winStart || leftPx > winEnd) continue;

      const visStartInClip = Math.max(0, winStart - leftPx);
      const visEndInClip = Math.min(widthPx, winEnd - leftPx);
      const sliceW = Math.max(12, Math.round(visEndInClip - visStartInClip));

      if (item._lastSliceLeft != null && Math.abs(item._lastSliceLeft - visStartInClip) < 40 && Math.abs((item._lastSliceW || 0) - sliceW) < 40) {
        continue;
      }
      item._lastSliceLeft = visStartInClip;
      item._lastSliceW = sliceW;

      waveCanvas.style.left = `${Math.round(visStartInClip)}px`;
      waveCanvas.style.width = `${sliceW}px`;

      window.VEAudio.drawClipWaveform(
        waveCanvas,
        asset.peaks,
        asset.duration || clip.duration,
        clip,
        TRACK_COLORS[trackId],
        null,
        { startFrac: visStartInClip / widthPx, endFrac: visEndInClip / widthPx }
      );
    }
  }

  function renderTimelineClips() {
    activeWaveElements.length = 0;
    drawRuler();

    for (const trackId of TRACK_ORDER) {
      const lane = document.getElementById(`lane-${trackId}`);
      const gridStep = Math.max(24, chooseRulerTickSpec(ui.pxPerSec).major * ui.pxPerSec);
      lane.style.backgroundSize = `${gridStep}px 100%`;
      lane.innerHTML = '';

      const tr = project.tracks[trackId];
      for (const clip of tr.clips) {
        const el = document.createElement('div');
        const leftPx = (clip.timelineStart || 0) * ui.pxPerSec;
        const widthPx = Math.max(6, (clip.duration || 0.1) * ui.pxPerSec);

        el.className = `tl-clip clip-type-${trackId}${ui.selectedClipId === clip.id ? ' selected' : ''}${clip.muted || tr.muted ? ' is-muted' : ''}`;
        el.style.left = `${leftPx}px`;
        el.style.width = `${widthPx}px`;
        el.dataset.clipId = clip.id;
        el.dataset.trackId = trackId;

        const asset = clip.assetId ? project.assetsMap.get(clip.assetId) : null;

        // Filmstrip thumb background for V1 video/image clips
        if (trackId === 'V1' && asset && asset.thumbDataUrl) {
          const fs = document.createElement('div');
          fs.className = 'tl-clip-filmstrip';
          fs.style.backgroundImage = `url("${asset.thumbDataUrl}")`;
          el.appendChild(fs);
        }

        // Transition indicator on V1
        if (trackId === 'V1' && clip.transitionType && clip.transitionType !== 'none') {
          const trW = Math.min(widthPx * 0.65, (clip.transitionDuration || 0.8) * ui.pxPerSec);
          const badge = document.createElement('div');
          badge.className = 'tl-trans-badge';
          badge.style.width = `${Math.max(12, trW)}px`;
          badge.textContent = '⇄';
          el.appendChild(badge);
        }

        // Waveform canvas for A1, M1, M2, and un-detached V1 video clips
        const showWave =
          (['A1', 'M1', 'M2'].includes(trackId) && asset && asset.peaks) ||
          (trackId === 'V1' && clip.kind === 'video' && !clip.audioDetached && asset && asset.peaks);

        let waveCanvas = null;
        if (showWave) {
          waveCanvas = document.createElement('canvas');
          waveCanvas.className = 'tl-clip-wave';
          el.appendChild(waveCanvas);
        }

        // Label
        const label = document.createElement('div');
        label.className = 'tl-clip-label';
        let icon = '';
        if (trackId === 'T1') icon = '🔤 ';
        else if (trackId === 'V1') icon = clip.kind === 'generator' ? '⚡ ' : clip.kind === 'image' ? '🖼️ ' : (clip.audioDetached ? '🔇 ' : '🎬 ');
        else if (trackId === 'A1') icon = '🎤 ';
        else if (trackId === 'M1') icon = '🎵 ';
        else if (trackId === 'M2') icon = '🎶 ';

        const displayTitle = trackId === 'T1' ? (clip.text || clip.name).replace(/\n/g, ' ') : clip.name;
        const speedTag = clip.speed && Math.abs(clip.speed - 1) > 0.01 ? ` (${clip.speed}x)` : '';
        label.textContent = `${icon}${displayTitle}${speedTag}`;
        el.appendChild(label);

        // Left & right trim handles
        const leftH = document.createElement('div');
        leftH.className = 'tl-trim-handle left';
        const rightH = document.createElement('div');
        rightH.className = 'tl-trim-handle right';
        el.appendChild(leftH);
        el.appendChild(rightH);

        attachClipPointerHandlers(el, leftH, rightH, clip, trackId);
        lane.appendChild(el);

        if (waveCanvas && asset) {
          activeWaveElements.push({ waveCanvas, asset, clip, trackId, leftPx, widthPx });
        }
      }
    }

    updateVisibleClipWaveforms();
    updatePlayheadDOM();
    updateToolbarActionStates();
  }

  function computeSnapTargets(excludeClipId) {
    const pts = [0, ui.currentTime];
    for (const k of TRACK_ORDER) {
      for (const c of project.tracks[k].clips) {
        if (c.id === excludeClipId) continue;
        pts.push(c.timelineStart);
        pts.push(c.timelineStart + c.duration);
      }
    }
    return pts;
  }

  function snapTime(candidateSec, snapTargets) {
    if (!ui.snapEnabled) return Math.max(0, candidateSec);
    const threshSec = 8 / ui.pxPerSec;
    let best = candidateSec;
    let bestDist = threshSec;
    for (const pt of snapTargets) {
      const d = Math.abs(candidateSec - pt);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    return Math.max(0, best);
  }

  function attachClipPointerHandlers(clipEl, leftHandle, rightHandle, clip, trackId) {
    clipEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();

      if (ui.selectedClipId !== clip.id) {
        selectClip(clip.id, trackId);
      }

      if (project.tracks[trackId].locked) return;

      const isLeftTrim = e.target === leftHandle;
      const isRightTrim = e.target === rightHandle;
      const startX = e.clientX;
      const origStart = clip.timelineStart;
      const origDur = clip.duration;
      const origTrimStart = clip.trimStart || 0;
      const origTrimEnd = clip.trimEnd != null ? clip.trimEnd : origTrimStart + origDur * (clip.speed || 1);
      const speed = clip.speed || 1;
      const asset = clip.assetId ? project.assetsMap.get(clip.assetId) : null;
      const isFixedMedia = (clip.kind === 'video' || clip.kind === 'audio') && asset && asset.duration > 0;

      const snapPts = computeSnapTargets(clip.id);
      let moved = false;
      let currentTrackId = trackId;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        if (!moved && Math.abs(dx) < 3 && !['A1', 'M1', 'M2'].includes(trackId)) return;
        if (!moved) {
          pushHistory();
          moved = true;
        }

        const dt = dx / ui.pxPerSec;

        if (isLeftTrim) {
          let newStart = snapTime(origStart + dt, snapPts);
          const maxStart = origStart + origDur - 0.1;
          if (isFixedMedia) {
            const minAllowedStart = origStart - origTrimStart / speed;
            newStart = clamp(newStart, Math.max(0, minAllowedStart), maxStart);
            const deltaTimeline = newStart - origStart;
            clip.timelineStart = newStart;
            clip.duration = origDur - deltaTimeline;
            clip.trimStart = origTrimStart + deltaTimeline * speed;
          } else {
            newStart = clamp(newStart, 0, maxStart);
            clip.timelineStart = newStart;
            clip.duration = origDur - (newStart - origStart);
          }
        } else if (isRightTrim) {
          let newEnd = snapTime(origStart + origDur + dt, snapPts);
          const minEnd = origStart + 0.1;
          if (isFixedMedia) {
            const maxDurFromTrim = (asset.duration - origTrimStart) / speed;
            const maxEnd = origStart + maxDurFromTrim;
            newEnd = clamp(newEnd, minEnd, maxEnd);
            clip.duration = newEnd - origStart;
            clip.trimEnd = origTrimStart + clip.duration * speed;
          } else {
            newEnd = clamp(newEnd, minEnd, origStart + 300);
            clip.duration = newEnd - origStart;
            clip.trimEnd = clip.duration;
          }
        } else {
          // Move clip horizontally (snap both start edge and end edge!)
          let candStart = Math.max(0, origStart + dt);
          const snappedStart = snapTime(candStart, snapPts);
          const snappedEnd = snapTime(candStart + origDur, snapPts) - origDur;
          if (Math.abs(snappedStart - candStart) <= Math.abs(snappedEnd - candStart)) {
            candStart = snappedStart;
          } else if (snappedEnd >= 0) {
            candStart = snappedEnd;
          }
          clip.timelineStart = Math.max(0, candStart);

          // Allow dragging audio clips vertically across A1 <-> M1 <-> M2!
          if (['A1', 'M1', 'M2'].includes(currentTrackId)) {
            for (const audioTr of ['A1', 'M1', 'M2']) {
              if (project.tracks[audioTr].locked) continue;
              const laneRect = document.getElementById(`lane-${audioTr}`).getBoundingClientRect();
              if (ev.clientY >= laneRect.top && ev.clientY <= laneRect.bottom && audioTr !== currentTrackId) {
                const oldArr = project.tracks[currentTrackId].clips;
                const idx = oldArr.findIndex((c) => c.id === clip.id);
                if (idx !== -1) oldArr.splice(idx, 1);
                project.tracks[audioTr].clips.push(clip);
                currentTrackId = audioTr;
                ui.selectedTrackId = audioTr;
                break;
              }
            }
          }
        }

        renderTimelineClips();
        requestPreviewFrame();
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (moved) {
          project.tracks[currentTrackId].clips.sort((a, b) => a.timelineStart - b.timelineStart);
          renderAll();
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function updateToolbarActionStates() {
    const found = findClipById(ui.selectedClipId);
    const hasClip = Boolean(found);
    const isV1VideoWithAudio = Boolean(
      found &&
      found.trackId === 'V1' &&
      found.clip.kind === 'video' &&
      !found.clip.audioDetached &&
      project.assetsMap.get(found.clip.assetId)?.hasAudio
    );

    const anySplittableAtPlayhead = TRACK_ORDER.some((k) =>
      !project.tracks[k].locked &&
      project.tracks[k].clips.some(
        (c) => ui.currentTime > c.timelineStart + 0.08 && ui.currentTime < c.timelineStart + c.duration - 0.08
      )
    );

    document.getElementById('splitClipBtn').disabled = !anySplittableAtPlayhead;
    document.getElementById('detachAudioBtn').disabled = !isV1VideoWithAudio;
    document.getElementById('freezeFrameBtn').disabled = !window.VERender.resolveActiveV1State(project, ui.currentTime).primary;
    document.getElementById('duplicateClipBtn').disabled = !hasClip;
    document.getElementById('deleteClipBtn').disabled = !hasClip;
  }

  function syncTrackHeaderControls() {
    for (const k of TRACK_ORDER) {
      const tr = project.tracks[k];
      const muteBtn = document.querySelector(`[data-track-mute="${k}"]`);
      const soloBtn = document.querySelector(`[data-track-solo="${k}"]`);
      const lockBtn = document.querySelector(`[data-track-lock="${k}"]`);
      const volSlider = document.querySelector(`[data-track-vol="${k}"]`);

      if (muteBtn) muteBtn.classList.toggle('muted', Boolean(tr.muted));
      if (soloBtn) soloBtn.classList.toggle('soloed', Boolean(tr.solo));
      if (lockBtn) {
        lockBtn.classList.toggle('locked', Boolean(tr.locked));
        lockBtn.textContent = tr.locked ? '🔒' : '🔓';
      }
      if (volSlider && tr.volume != null) {
        volSlider.value = tr.volume;
      }
    }
  }

  // ---------------- CONTEXTUAL INSPECTOR ----------------

  function renderInspector() {
    const badge = document.getElementById('inspectorBadge');
    const title = document.getElementById('inspectorTitle');
    const body = document.getElementById('inspectorBody');

    const found = findClipById(ui.selectedClipId);
    if (!found) {
      badge.textContent = 'Project';
      badge.style.color = '#93c5fd';
      title.textContent = project.name;

      const vDur = getProjectDuration('video-end').toFixed(2);
      const fullDur = getProjectDuration('full-timeline').toFixed(2);

      body.innerHTML = `
        <div class="insp-group">
          <div class="insp-group-title">Project Overview</div>
          <div class="pane-desc">Select any clip on the timeline to edit its waveform, trims, filters, transitions, volume, fades, or text styling.</div>
          <div class="field-row-2" style="margin-top:4px;">
            <div class="synth-card"><div><strong>${project.assets.length}</strong><span>Media Assets</span></div></div>
            <div class="synth-card"><div><strong>${fullDur}s</strong><span>Total Length</span></div></div>
          </div>
          <div class="field-row-2">
            <div class="synth-card"><div><strong>${project.tracks.V1.clips.length}</strong><span>V1 Visual Clips</span></div></div>
            <div class="synth-card"><div><strong>${vDur}s</strong><span>Video Length</span></div></div>
          </div>
          <div class="field-row-3">
            <div class="synth-card"><div><strong>${project.tracks.A1.clips.length}</strong><span>A1 Audio</span></div></div>
            <div class="synth-card"><div><strong>${project.tracks.M1.clips.length}</strong><span>M1 Music</span></div></div>
            <div class="synth-card"><div><strong>${project.tracks.M2.clips.length}</strong><span>M2 Music</span></div></div>
          </div>
        </div>

        <div class="insp-group">
          <div class="insp-group-title">Quick Actions</div>
          <button type="button" class="btn btn-secondary btn-sm btn-block" id="inspImportBtn">📁 Import Media Files</button>
          <button type="button" class="btn btn-track-m1 btn-sm btn-block" id="inspAddMusic1Btn">🎵 Upload Music Track 1 (M1)</button>
          <button type="button" class="btn btn-track-m2 btn-sm btn-block" id="inspAddMusic2Btn">🎶 Upload Music Track 2 (M2)</button>
          <button type="button" class="btn btn-export btn-sm btn-block" id="inspExportBtn">⬇ Render &amp; Export Video</button>
        </div>
      `;

      body.querySelector('#inspImportBtn').onclick = () => document.getElementById('mediaFileInput').click();
      body.querySelector('#inspAddMusic1Btn').onclick = () => triggerDirectTrackUpload('M1');
      body.querySelector('#inspAddMusic2Btn').onclick = () => triggerDirectTrackUpload('M2');
      body.querySelector('#inspExportBtn').onclick = () => openExportModal();
      return;
    }

    const { clip, trackId } = found;
    badge.textContent = trackId;
    badge.style.color = TRACK_COLORS[trackId];
    title.textContent = trackId === 'T1' ? (clip.text || 'Text').replace(/\n/g, ' ') : clip.name;

    if (['A1', 'M1', 'M2'].includes(trackId)) {
      renderAudioClipInspector(body, clip, trackId);
    } else if (trackId === 'T1') {
      renderTextClipInspector(body, clip);
    } else if (trackId === 'V1') {
      renderVisualClipInspector(body, clip);
    }
  }

  /**
   * Rich Audio Clip Inspector for A1 (Primary/Detached Audio), M1 (Music 1), and M2 (Music 2).
   * Features full source waveform canvas with draggable IN/OUT & slip-window trimming,
   * Replace Audio File, Volume (0-200%), Fade In/Out, Pan, Speed, EQ presets, and Fit-to-Video.
   */
  function renderAudioClipInspector(body, clip, trackId) {
    const asset = project.assetsMap.get(clip.assetId);
    const maxAssetDur = asset ? asset.duration : clip.duration;
    const volPct = Math.round((clip.volume != null ? clip.volume : 1) * 100);
    const dbText = clip.muted || volPct === 0 ? '-∞ dB' : `${(20 * Math.log10(volPct / 100)).toFixed(1)} dB`;

    body.innerHTML = `
      <div class="insp-group">
        <div class="insp-group-title">
          <span>Waveform Trim &amp; Envelope</span>
          <button type="button" class="btn btn-xs btn-secondary" id="audPreviewSrcBtn">▶ Audition</button>
        </div>
        <div class="wave-editor-box" id="inspWaveBox" title="Drag IN / OUT handles to trim, or drag active middle region to slip through song">
          <canvas id="inspectorWaveCanvas"></canvas>
        </div>
        <div class="wave-editor-hint">
          <span>In: <strong id="lblAudIn">${(clip.trimStart || 0).toFixed(2)}s</strong></span>
          <span>Dur: <strong id="lblAudDur">${clip.duration.toFixed(2)}s</strong></span>
          <span>Out: <strong id="lblAudOut">${(clip.trimEnd || maxAssetDur).toFixed(2)}s</strong></span>
        </div>
        <div class="field-row-3">
          <label class="field-label">Trim In (s)
            <input type="number" id="inpAudTrimIn" class="input-sm" min="0" max="${maxAssetDur.toFixed(2)}" step="0.05" value="${(clip.trimStart || 0).toFixed(2)}" />
          </label>
          <label class="field-label">Trim Out (s)
            <input type="number" id="inpAudTrimOut" class="input-sm" min="0.1" max="${maxAssetDur.toFixed(2)}" step="0.05" value="${(clip.trimEnd != null ? clip.trimEnd : maxAssetDur).toFixed(2)}" />
          </label>
          <label class="field-label">Start @ (s)
            <input type="number" id="inpAudStart" class="input-sm" min="0" step="0.05" value="${clip.timelineStart.toFixed(2)}" />
          </label>
        </div>
        <div class="field-row-2">
          <button type="button" class="btn btn-secondary btn-xs" id="btnReplaceAudioFile">🔄 Replace Audio File...</button>
          <button type="button" class="btn btn-secondary btn-xs" id="btnFitAudioToVideo">✂️ Trim to Video End</button>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-group-title">
          <span>Volume, Fades &amp; Pan</span>
          <button type="button" class="btn btn-xs ${clip.muted ? 'btn-danger' : 'btn-ghost'}" id="btnAudMute">${clip.muted ? '🔇 Muted' : '🔊 Active'}</button>
        </div>

        <div class="slider-row">
          <div class="slider-head"><span>Clip Volume</span><span class="slider-val" id="valAudVol">${volPct}% (${dbText})</span></div>
          <input type="range" id="rngAudVol" min="0" max="200" step="1" value="${volPct}" />
        </div>

        <div class="field-row-2">
          <div class="slider-row">
            <div class="slider-head"><span>Fade In</span><span class="slider-val" id="valAudFadeIn">${(clip.fadeIn || 0).toFixed(1)}s</span></div>
            <input type="range" id="rngAudFadeIn" min="0" max="${Math.min(12, clip.duration).toFixed(1)}" step="0.1" value="${clip.fadeIn || 0}" />
          </div>
          <div class="slider-row">
            <div class="slider-head"><span>Fade Out</span><span class="slider-val" id="valAudFadeOut">${(clip.fadeOut || 0).toFixed(1)}s</span></div>
            <input type="range" id="rngAudFadeOut" min="0" max="${Math.min(12, clip.duration).toFixed(1)}" step="0.1" value="${clip.fadeOut || 0}" />
          </div>
        </div>

        <div class="field-row-2">
          <div class="slider-row">
            <div class="slider-head"><span>Stereo Pan</span><span class="slider-val" id="valAudPan">${formatPan(clip.pan || 0)}</span></div>
            <input type="range" id="rngAudPan" min="-100" max="100" step="5" value="${Math.round((clip.pan || 0) * 100)}" />
          </div>
          <div class="slider-row">
            <div class="slider-head"><span>Speed</span><span class="slider-val" id="valAudSpeed">${(clip.speed || 1).toFixed(2)}x</span></div>
            <input type="range" id="rngAudSpeed" min="0.25" max="3" step="0.05" value="${clip.speed || 1}" />
          </div>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-group-title">EQ / Mix Profile &amp; Track</div>
        <div class="field-row-2">
          <label class="field-label">EQ Tone Filter
            <select id="selAudEq" class="input-sm">
              <option value="flat" ${clip.eqPreset === 'flat' ? 'selected' : ''}>Flat (Original)</option>
              <option value="voice" ${clip.eqPreset === 'voice' ? 'selected' : ''}>Voice Clarity Boost</option>
              <option value="duck" ${clip.eqPreset === 'duck' ? 'selected' : ''}>Music Bed Duck (-6dB Mid)</option>
              <option value="bass" ${clip.eqPreset === 'bass' ? 'selected' : ''}>Warm Bass Boost</option>
              <option value="lofi" ${clip.eqPreset === 'lofi' ? 'selected' : ''}>Vintage Radio Lo-Fi</option>
            </select>
          </label>
          <label class="field-label">Assigned Track
            <select id="selAudTrack" class="input-sm">
              <option value="A1" ${trackId === 'A1' ? 'selected' : ''}>A1 — Primary Audio</option>
              <option value="M1" ${trackId === 'M1' ? 'selected' : ''}>M1 — Music Track 1</option>
              <option value="M2" ${trackId === 'M2' ? 'selected' : ''}>M2 — Music Track 2</option>
            </select>
          </label>
        </div>
        <div class="field-row-2">
          <button type="button" class="btn btn-secondary btn-xs" id="btnAudSplit">✂️ Split at Playhead</button>
          <button type="button" class="btn btn-danger btn-xs" id="btnAudDelete">🗑️ Delete Audio Clip</button>
        </div>
      </div>
    `;

    const waveCanvas = body.querySelector('#inspectorWaveCanvas');
    const redrawWaves = () => {
      if (asset) {
        window.VEAudio.drawInspectorWaveform(waveCanvas, asset.peaks, asset.duration, clip, TRACK_COLORS[trackId]);
      }
      renderTimelineClips();
    };
    redrawWaves();

    // Interactive pointer drag on Inspector Waveform (IN handle, OUT handle, or slip window!)
    if (asset && asset.duration > 0) {
      setupInspectorWaveformDrag(waveCanvas, asset, clip, () => {
        body.querySelector('#inpAudTrimIn').value = clip.trimStart.toFixed(2);
        body.querySelector('#inpAudTrimOut').value = clip.trimEnd.toFixed(2);
        body.querySelector('#lblAudIn').textContent = `${clip.trimStart.toFixed(2)}s`;
        body.querySelector('#lblAudOut').textContent = `${clip.trimEnd.toFixed(2)}s`;
        body.querySelector('#lblAudDur').textContent = `${clip.duration.toFixed(2)}s`;
        redrawWaves();
      });
    }

    let previewing = false;
    const prevBtn = body.querySelector('#audPreviewSrcBtn');
    prevBtn.onclick = () => {
      if (previewing) {
        window.VEAudio.stopClipPreview();
        previewing = false;
        prevBtn.textContent = '▶ Audition';
      } else {
        pausePlayback();
        window.VEAudio.previewSingleAudioClip(asset, clip, ui.masterVolume);
        previewing = true;
        prevBtn.textContent = '■ Stop';
      }
    };

    const applyNumericTrim = () => {
      pushHistory();
      let tIn = clamp(parseFloat(body.querySelector('#inpAudTrimIn').value) || 0, 0, Math.max(0, maxAssetDur - 0.1));
      let tOut = clamp(parseFloat(body.querySelector('#inpAudTrimOut').value) || maxAssetDur, tIn + 0.1, maxAssetDur);
      let tlStart = Math.max(0, parseFloat(body.querySelector('#inpAudStart').value) || 0);
      clip.trimStart = tIn;
      clip.trimEnd = tOut;
      clip.timelineStart = tlStart;
      clip.duration = (tOut - tIn) / (clip.speed || 1);
      renderAll();
    };

    body.querySelector('#inpAudTrimIn').onchange = applyNumericTrim;
    body.querySelector('#inpAudTrimOut').onchange = applyNumericTrim;
    body.querySelector('#inpAudStart').onchange = applyNumericTrim;

    body.querySelector('#btnReplaceAudioFile').onclick = () => {
      document.getElementById('replaceAudioInput').click();
    };

    body.querySelector('#btnFitAudioToVideo').onclick = () => {
      const vEnd = getTrackEnd('V1');
      if (vEnd <= 0.05) {
        showToast('Add video clips to V1 first', 'info');
        return;
      }
      if (clip.timelineStart >= vEnd) {
        showToast('Audio clip starts after video ends', 'error');
        return;
      }
      pushHistory();
      const targetDur = vEnd - clip.timelineStart;
      const maxAvail = (maxAssetDur - (clip.trimStart || 0)) / (clip.speed || 1);
      clip.duration = Math.min(targetDur, maxAvail);
      clip.trimEnd = (clip.trimStart || 0) + clip.duration * (clip.speed || 1);
      clip.fadeOut = Math.min(1.8, clip.duration * 0.35);
      renderAll();
      showToast(`Trimmed audio to video end (${vEnd.toFixed(1)}s) with fade-out`, 'success');
    };

    body.querySelector('#btnAudMute').onclick = () => {
      pushHistory();
      clip.muted = !clip.muted;
      renderAll();
    };

    const bindLiveRange = (sel, onInput) => {
      const el = body.querySelector(sel);
      el.addEventListener('pointerdown', () => pushHistory());
      el.addEventListener('input', () => onInput(parseFloat(el.value)));
    };

    bindLiveRange('#rngAudVol', (v) => {
      clip.volume = v / 100;
      const db = v === 0 ? '-∞ dB' : `${(20 * Math.log10(v / 100)).toFixed(1)} dB`;
      body.querySelector('#valAudVol').textContent = `${Math.round(v)}% (${db})`;
      redrawWaves();
    });

    bindLiveRange('#rngAudFadeIn', (v) => {
      clip.fadeIn = v;
      body.querySelector('#valAudFadeIn').textContent = `${v.toFixed(1)}s`;
      redrawWaves();
    });

    bindLiveRange('#rngAudFadeOut', (v) => {
      clip.fadeOut = v;
      body.querySelector('#valAudFadeOut').textContent = `${v.toFixed(1)}s`;
      redrawWaves();
    });

    bindLiveRange('#rngAudPan', (v) => {
      clip.pan = v / 100;
      body.querySelector('#valAudPan').textContent = formatPan(clip.pan);
    });

    bindLiveRange('#rngAudSpeed', (v) => {
      clip.speed = v;
      const span = (clip.trimEnd != null ? clip.trimEnd : maxAssetDur) - (clip.trimStart || 0);
      clip.duration = Math.max(0.1, span / v);
      body.querySelector('#valAudSpeed').textContent = `${v.toFixed(2)}x`;
      body.querySelector('#lblAudDur').textContent = `${clip.duration.toFixed(2)}s`;
      redrawWaves();
    });

    body.querySelector('#selAudEq').onchange = (e) => {
      pushHistory();
      clip.eqPreset = e.target.value;
    };

    body.querySelector('#selAudTrack').onchange = (e) => {
      const newTrack = e.target.value;
      if (newTrack === trackId) return;
      pushHistory();
      const oldClips = project.tracks[trackId].clips;
      const idx = oldClips.findIndex((c) => c.id === clip.id);
      if (idx !== -1) oldClips.splice(idx, 1);
      project.tracks[newTrack].clips.push(clip);
      project.tracks[newTrack].clips.sort((a, b) => a.timelineStart - b.timelineStart);
      selectClip(clip.id, newTrack);
      renderAll();
      showToast(`Moved audio clip to ${newTrack}`, 'info');
    };

    body.querySelector('#btnAudSplit').onclick = splitClipAtPlayhead;
    body.querySelector('#btnAudDelete').onclick = deleteSelectedClip;
  }

  function setupInspectorWaveformDrag(canvas, asset, clip, onUpdate) {
    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const frac = clamp((e.clientX - rect.left) / rect.width, 0, 1);
      const dur = asset.duration;
      const inFrac = (clip.trimStart || 0) / dur;
      const outFrac = (clip.trimEnd != null ? clip.trimEnd : dur) / dur;

      const distIn = Math.abs(frac - inFrac) * rect.width;
      const distOut = Math.abs(frac - outFrac) * rect.width;

      let mode = 'slip';
      if (distIn <= 14 && distIn <= distOut) mode = 'in';
      else if (distOut <= 14) mode = 'out';
      else if (frac < inFrac) mode = 'in';
      else if (frac > outFrac) mode = 'out';

      pushHistory();
      const startX = e.clientX;
      const initIn = clip.trimStart || 0;
      const initOut = clip.trimEnd != null ? clip.trimEnd : dur;
      const span = initOut - initIn;

      const onMove = (ev) => {
        const curFrac = clamp((ev.clientX - rect.left) / rect.width, 0, 1);
        const curSec = curFrac * dur;
        const deltaSec = ((ev.clientX - startX) / rect.width) * dur;

        if (mode === 'in') {
          clip.trimStart = clamp(curSec, 0, clip.trimEnd - 0.1);
          clip.duration = (clip.trimEnd - clip.trimStart) / (clip.speed || 1);
        } else if (mode === 'out') {
          clip.trimEnd = clamp(curSec, (clip.trimStart || 0) + 0.1, dur);
          clip.duration = (clip.trimEnd - (clip.trimStart || 0)) / (clip.speed || 1);
        } else {
          // Slip window preserving exact clip duration!
          const newIn = clamp(initIn + deltaSec, 0, Math.max(0, dur - span));
          clip.trimStart = newIn;
          clip.trimEnd = newIn + span;
        }
        onUpdate();
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  function formatPan(pan) {
    const v = Math.round((pan || 0) * 100);
    if (Math.abs(v) < 2) return 'Center';
    return v < 0 ? `${Math.abs(v)}L` : `${v}R`;
  }

  /**
   * Visual Clip Inspector (V1 Videos, Photos, and Generated Slates) with 4 tabs:
   * Transform & Speed | Color & Filters | Transitions | Clip Audio
   */
  function renderVisualClipInspector(body, clip) {
    const asset = clip.assetId ? project.assetsMap.get(clip.assetId) : null;
    const activeTab = ui.inspectorTab;

    let html = `
      <div class="insp-tabs">
        <button type="button" class="insp-tab ${activeTab === 'transform' ? 'active' : ''}" data-itab="transform">Transform</button>
        <button type="button" class="insp-tab ${activeTab === 'color' ? 'active' : ''}" data-itab="color">Color</button>
        <button type="button" class="insp-tab ${activeTab === 'transition' ? 'active' : ''}" data-itab="transition">Transition</button>
        <button type="button" class="insp-tab ${activeTab === 'audio' ? 'active' : ''}" data-itab="audio">Audio</button>
      </div>
    `;

    if (activeTab === 'transform') {
      const maxDur = clip.kind === 'video' && asset ? asset.duration : 120;
      html += `
        <div class="insp-group">
          <div class="insp-group-title">Timing &amp; Speed</div>
          <div class="field-row-3">
            <label class="field-label">Start @ (s)
              <input type="number" id="vStartInp" class="input-sm" min="0" step="0.05" value="${clip.timelineStart.toFixed(2)}" />
            </label>
            ${clip.kind === 'video' ? `
              <label class="field-label">Trim In (s)
                <input type="number" id="vTrimInInp" class="input-sm" min="0" max="${maxDur.toFixed(2)}" step="0.05" value="${(clip.trimStart || 0).toFixed(2)}" />
              </label>
              <label class="field-label">Trim Out (s)
                <input type="number" id="vTrimOutInp" class="input-sm" min="0.1" max="${maxDur.toFixed(2)}" step="0.05" value="${(clip.trimEnd || maxDur).toFixed(2)}" />
              </label>
            ` : `
              <label class="field-label">Duration (s)
                <input type="number" id="vDurInp" class="input-sm" min="0.2" max="120" step="0.1" value="${clip.duration.toFixed(2)}" />
              </label>
              <div></div>
            `}
          </div>

          ${clip.kind === 'video' ? `
            <div class="slider-row">
              <div class="slider-head"><span>Playback Speed</span><span class="slider-val" id="valVSpeed">${(clip.speed || 1).toFixed(2)}x (${clip.duration.toFixed(2)}s)</span></div>
              <input type="range" id="rngVSpeed" min="0.25" max="4" step="0.05" value="${clip.speed || 1}" />
            </div>
          ` : ''}

          ${clip.kind === 'generator' && clip.generator && clip.generator.subtype === 'slate' ? `
            <label class="field-label">Slate Headline
              <input type="text" id="vGenTitle" class="input-sm" value="${escapeHtml(clip.generator.title || '')}" />
            </label>
            <label class="field-label">Slate Subtitle
              <input type="text" id="vGenSub" class="input-sm" value="${escapeHtml(clip.generator.subtitle || '')}" />
            </label>
          ` : ''}
        </div>

        <div class="insp-group">
          <div class="insp-group-title">
            <span>Framing, Zoom &amp; Motion</span>
            <button type="button" class="btn btn-xs btn-ghost" id="btnResetTransform">Reset</button>
          </div>
          ${clip.kind !== 'generator' ? `
            <div class="field-row-2">
              <label class="field-label">Fit Mode
                <select id="selVFit" class="input-sm">
                  <option value="contain" ${clip.fitMode === 'contain' ? 'selected' : ''}>Contain (Fit)</option>
                  <option value="cover" ${clip.fitMode === 'cover' ? 'selected' : ''}>Cover (Crop Fill)</option>
                  <option value="stretch" ${clip.fitMode === 'stretch' ? 'selected' : ''}>Stretch</option>
                </select>
              </label>
              <label class="field-label">Ken Burns Motion
                <select id="selVKenBurns" class="input-sm">
                  <option value="none" ${clip.kenBurns === 'none' ? 'selected' : ''}>None</option>
                  <option value="zoom-in" ${clip.kenBurns === 'zoom-in' ? 'selected' : ''}>Slow Zoom In</option>
                  <option value="zoom-out" ${clip.kenBurns === 'zoom-out' ? 'selected' : ''}>Slow Zoom Out</option>
                  <option value="pan-right" ${clip.kenBurns === 'pan-right' ? 'selected' : ''}>Pan Left → Right</option>
                  <option value="pan-left" ${clip.kenBurns === 'pan-left' ? 'selected' : ''}>Pan Right → Left</option>
                </select>
              </label>
            </div>
            <label style="display:flex;align-items:center;gap:6px;font-size:11.5px;color:#cbd5e1;cursor:pointer;">
              <input type="checkbox" id="chkVBlurBg" ${clip.blurBg ? 'checked' : ''} />
              <span>Blurred background fill behind letterboxed video</span>
            </label>
            <div class="slider-row">
              <div class="slider-head"><span>Zoom / Scale</span><span class="slider-val" id="valVScale">${Math.round((clip.scale || 1) * 100)}%</span></div>
              <input type="range" id="rngVScale" min="25" max="300" step="1" value="${Math.round((clip.scale || 1) * 100)}" />
            </div>
            <div class="field-row-2">
              <div class="slider-row">
                <div class="slider-head"><span>Pan X</span><span class="slider-val" id="valVPanX">${clip.panX || 0}%</span></div>
                <input type="range" id="rngVPanX" min="-80" max="80" step="1" value="${clip.panX || 0}" />
              </div>
              <div class="slider-row">
                <div class="slider-head"><span>Pan Y</span><span class="slider-val" id="valVPanY">${clip.panY || 0}%</span></div>
                <input type="range" id="rngVPanY" min="-80" max="80" step="1" value="${clip.panY || 0}" />
              </div>
            </div>
            <div class="slider-row">
              <div class="slider-head"><span>Rotation</span><span class="slider-val" id="valVRot">${clip.rotation || 0}°</span></div>
              <input type="range" id="rngVRot" min="-180" max="180" step="1" value="${clip.rotation || 0}" />
            </div>
            <div class="field-row-3">
              <button type="button" class="btn btn-xs btn-secondary" id="btnRot90">↻ Rotate 90°</button>
              <button type="button" class="btn btn-xs ${clip.flipH ? 'btn-primary' : 'btn-secondary'}" id="btnFlipH">⇄ Flip H</button>
              <button type="button" class="btn btn-xs ${clip.flipV ? 'btn-primary' : 'btn-secondary'}" id="btnFlipV">⇅ Flip V</button>
            </div>
          ` : ''}

          <div class="slider-row">
            <div class="slider-head"><span>Opacity</span><span class="slider-val" id="valVOpac">${Math.round((clip.opacity != null ? clip.opacity : 1) * 100)}%</span></div>
            <input type="range" id="rngVOpac" min="0" max="100" step="1" value="${Math.round((clip.opacity != null ? clip.opacity : 1) * 100)}" />
          </div>
          <div class="field-row-2">
            <div class="slider-row">
              <div class="slider-head"><span>Video Fade In</span><span class="slider-val" id="valVVFadeIn">${(clip.videoFadeIn || 0).toFixed(1)}s</span></div>
              <input type="range" id="rngVVFadeIn" min="0" max="4" step="0.1" value="${clip.videoFadeIn || 0}" />
            </div>
            <div class="slider-row">
              <div class="slider-head"><span>Video Fade Out</span><span class="slider-val" id="valVVFadeOut">${(clip.videoFadeOut || 0).toFixed(1)}s</span></div>
              <input type="range" id="rngVVFadeOut" min="0" max="4" step="0.1" value="${clip.videoFadeOut || 0}" />
            </div>
          </div>
        </div>
      `;
    } else if (activeTab === 'color') {
      const presets = [
        ['none', 'Normal'], ['cinema', 'Cinema'], ['vivid', 'Vivid'],
        ['noir', 'Noir B&W'], ['vintage', '70s Film'], ['sunset', 'Sunset'],
        ['cool', 'Cool Matte'], ['dreamy', 'Dreamy']
      ];
      html += `
        <div class="insp-group">
          <div class="insp-group-title">
            <span>Filter Presets</span>
            <button type="button" class="btn btn-xs btn-ghost" id="btnResetColor">Reset</button>
          </div>
          <div class="chip-grid">
            ${presets.map(([k, lbl]) => `<button type="button" class="chip-btn ${clip.filterPreset === k ? 'active' : ''}" data-fpreset="${k}">${lbl}</button>`).join('')}
          </div>
        </div>

        <div class="insp-group">
          <div class="insp-group-title">Color Grading</div>
          ${makeColorSliderHtml('Brightness', 'brightness', clip.brightness ?? 100, 30, 180, '%')}
          ${makeColorSliderHtml('Contrast', 'contrast', clip.contrast ?? 100, 30, 180, '%')}
          ${makeColorSliderHtml('Saturation', 'saturation', clip.saturation ?? 100, 0, 220, '%')}
          ${makeColorSliderHtml('Temperature', 'temp', clip.temp ?? 0, -60, 60, '')}
          ${makeColorSliderHtml('Hue Shift', 'hue', clip.hue ?? 0, -180, 180, '°')}
          ${makeColorSliderHtml('Vignette', 'vignette', clip.vignette ?? 0, 0, 90, '%')}
          ${makeColorSliderHtml('Sepia', 'sepia', clip.sepia ?? 0, 0, 100, '%')}
          ${makeColorSliderHtml('Soft Blur', 'blur', clip.blur ?? 0, 0, 14, 'px', 0.5)}
          <button type="button" class="btn btn-secondary btn-xs btn-block" id="btnApplyColorAll">Apply Color Grade to All V1 Clips</button>
        </div>
      `;
    } else if (activeTab === 'transition') {
      const transOptions = [
        ['none', 'Hard Cut'],
        ['dissolve', 'Cross Dissolve'],
        ['dip-black', 'Dip to Black'],
        ['dip-white', 'Dip to White'],
        ['wipe-right', 'Wipe Right'],
        ['wipe-left', 'Wipe Left'],
        ['slide-left', 'Slide Left'],
        ['slide-up', 'Slide Up'],
        ['zoom-cross', 'Zoom Cross']
      ];
      html += `
        <div class="insp-group">
          <div class="insp-group-title">Incoming Transition</div>
          <p class="pane-desc">Blends from the preceding V1 clip into the start of this clip.</p>
          <div class="chip-grid">
            ${transOptions.map(([k, lbl]) => `<button type="button" class="chip-btn ${(clip.transitionType || 'none') === k ? 'active' : ''}" data-tpreset="${k}">${lbl}</button>`).join('')}
          </div>
          <div class="slider-row" style="margin-top:6px;">
            <div class="slider-head"><span>Transition Duration</span><span class="slider-val" id="valTransDur">${(clip.transitionDuration || 0.8).toFixed(2)}s</span></div>
            <input type="range" id="rngTransDur" min="0.2" max="2.5" step="0.05" value="${clip.transitionDuration || 0.8}" />
          </div>
          <button type="button" class="btn btn-secondary btn-xs btn-block" id="btnApplyTransAll">Apply Transition to All V1 Cuts</button>
        </div>
      `;
    } else if (activeTab === 'audio') {
      if (clip.kind !== 'video' || !asset || !asset.hasAudio) {
        html += `
          <div class="insp-group">
            <div class="insp-group-title">Clip Audio</div>
            <p class="pane-desc">This visual clip has no embedded audio stream. Use the <strong>Audio</strong> tab or track <strong>+</strong> buttons to upload voiceover or overlay music on A1, M1, and M2.</p>
          </div>
        `;
      } else if (clip.audioDetached) {
        html += `
          <div class="insp-group">
            <div class="insp-group-title">Embedded Audio Detached</div>
            <p class="pane-desc">This clip's audio was split onto <strong>A1 — Primary Audio</strong> for independent waveform trimming, replacement, and mixing.</p>
            <button type="button" class="btn btn-secondary btn-sm btn-block" id="btnReattachAudio">🔗 Re-enable Embedded Audio</button>
          </div>
        `;
      } else {
        const volPct = Math.round((clip.volume != null ? clip.volume : 1) * 100);
        html += `
          <div class="insp-group">
            <div class="insp-group-title">Split / Detach Audio File</div>
            <p class="pane-desc">Extract this video's audio onto <strong>Primary Audio (A1)</strong> to edit its waveform independently, split segments, or replace it with a new uploaded audio file.</p>
            <button type="button" class="btn btn-track-a1 btn-sm btn-block" id="btnInspDetachAudio">🔊 Detach Audio to A1 Track</button>
          </div>

          <div class="insp-group">
            <div class="insp-group-title">
              <span>Embedded Audio Level</span>
              <button type="button" class="btn btn-xs ${clip.muted ? 'btn-danger' : 'btn-ghost'}" id="btnEmbMute">${clip.muted ? '🔇 Muted' : '🔊 Active'}</button>
            </div>
            <div class="slider-row">
              <div class="slider-head"><span>Volume</span><span class="slider-val" id="valEmbVol">${volPct}%</span></div>
              <input type="range" id="rngEmbVol" min="0" max="200" step="1" value="${volPct}" />
            </div>
            <div class="field-row-2">
              <div class="slider-row">
                <div class="slider-head"><span>Audio Fade In</span><span class="slider-val" id="valEmbFI">${(clip.fadeIn || 0).toFixed(1)}s</span></div>
                <input type="range" id="rngEmbFI" min="0" max="5" step="0.1" value="${clip.fadeIn || 0}" />
              </div>
              <div class="slider-row">
                <div class="slider-head"><span>Audio Fade Out</span><span class="slider-val" id="valEmbFO">${(clip.fadeOut || 0).toFixed(1)}s</span></div>
                <input type="range" id="rngEmbFO" min="0" max="5" step="0.1" value="${clip.fadeOut || 0}" />
              </div>
            </div>
          </div>
        `;
      }
    }

    body.innerHTML = html;

    // Tab switching
    body.querySelectorAll('[data-itab]').forEach((btn) => {
      btn.onclick = () => {
        ui.inspectorTab = btn.getAttribute('data-itab');
        renderInspector();
      };
    });

    wireVisualInspectorEvents(body, clip, asset);
  }

  function makeColorSliderHtml(label, prop, val, min, max, unit, step = 1) {
    return `
      <div class="slider-row">
        <div class="slider-head"><span>${label}</span><span class="slider-val" id="valC_${prop}">${val}${unit}</span></div>
        <input type="range" data-cprop="${prop}" data-cunit="${unit}" min="${min}" max="${max}" step="${step}" value="${val}" />
      </div>
    `;
  }

  function wireVisualInspectorEvents(body, clip, asset) {
    const bindSlider = (sel, cb) => {
      const el = body.querySelector(sel);
      if (!el) return;
      el.addEventListener('pointerdown', () => pushHistory());
      el.addEventListener('input', () => {
        cb(parseFloat(el.value));
        requestPreviewFrame();
      });
    };

    const startInp = body.querySelector('#vStartInp');
    if (startInp) {
      startInp.onchange = () => {
        pushHistory();
        clip.timelineStart = Math.max(0, parseFloat(startInp.value) || 0);
        project.tracks.V1.clips.sort((a, b) => a.timelineStart - b.timelineStart);
        renderAll();
      };
    }

    const durInp = body.querySelector('#vDurInp');
    if (durInp) {
      durInp.onchange = () => {
        pushHistory();
        clip.duration = clamp(parseFloat(durInp.value) || 3, 0.2, 120);
        clip.trimEnd = clip.duration;
        renderAll();
      };
    }

    const trimInInp = body.querySelector('#vTrimInInp');
    const trimOutInp = body.querySelector('#vTrimOutInp');
    if (trimInInp && trimOutInp && asset) {
      const onTrim = () => {
        pushHistory();
        const tIn = clamp(parseFloat(trimInInp.value) || 0, 0, Math.max(0, asset.duration - 0.1));
        const tOut = clamp(parseFloat(trimOutInp.value) || asset.duration, tIn + 0.1, asset.duration);
        clip.trimStart = tIn;
        clip.trimEnd = tOut;
        clip.duration = (tOut - tIn) / (clip.speed || 1);
        renderAll();
      };
      trimInInp.onchange = onTrim;
      trimOutInp.onchange = onTrim;
    }

    bindSlider('#rngVSpeed', (v) => {
      clip.speed = v;
      const span = (clip.trimEnd || (asset ? asset.duration : clip.duration)) - (clip.trimStart || 0);
      clip.duration = Math.max(0.1, span / v);
      body.querySelector('#valVSpeed').textContent = `${v.toFixed(2)}x (${clip.duration.toFixed(2)}s)`;
      renderTimelineClips();
    });

    const genTitle = body.querySelector('#vGenTitle');
    const genSub = body.querySelector('#vGenSub');
    if (genTitle && clip.generator) {
      genTitle.oninput = () => {
        clip.generator.title = genTitle.value;
        clip.name = genTitle.value || 'Title Slate';
        renderTimelineClips();
        requestPreviewFrame();
      };
    }
    if (genSub && clip.generator) {
      genSub.oninput = () => {
        clip.generator.subtitle = genSub.value;
        requestPreviewFrame();
      };
    }

    const selFit = body.querySelector('#selVFit');
    if (selFit) selFit.onchange = () => { pushHistory(); clip.fitMode = selFit.value; requestPreviewFrame(); };
    const selKB = body.querySelector('#selVKenBurns');
    if (selKB) selKB.onchange = () => { pushHistory(); clip.kenBurns = selKB.value; requestPreviewFrame(); };
    const chkBlur = body.querySelector('#chkVBlurBg');
    if (chkBlur) chkBlur.onchange = () => { pushHistory(); clip.blurBg = chkBlur.checked; requestPreviewFrame(); };

    bindSlider('#rngVScale', (v) => { clip.scale = v / 100; body.querySelector('#valVScale').textContent = `${Math.round(v)}%`; });
    bindSlider('#rngVPanX', (v) => { clip.panX = v; body.querySelector('#valVPanX').textContent = `${v}%`; });
    bindSlider('#rngVPanY', (v) => { clip.panY = v; body.querySelector('#valVPanY').textContent = `${v}%`; });
    bindSlider('#rngVRot', (v) => { clip.rotation = v; body.querySelector('#valVRot').textContent = `${v}°`; });
    bindSlider('#rngVOpac', (v) => { clip.opacity = v / 100; body.querySelector('#valVOpac').textContent = `${Math.round(v)}%`; });
    bindSlider('#rngVVFadeIn', (v) => { clip.videoFadeIn = v; body.querySelector('#valVVFadeIn').textContent = `${v.toFixed(1)}s`; });
    bindSlider('#rngVVFadeOut', (v) => { clip.videoFadeOut = v; body.querySelector('#valVVFadeOut').textContent = `${v.toFixed(1)}s`; });

    const btnRot90 = body.querySelector('#btnRot90');
    if (btnRot90) btnRot90.onclick = () => { pushHistory(); clip.rotation = ((clip.rotation || 0) + 90) % 360; renderInspector(); requestPreviewFrame(); };
    const btnFlipH = body.querySelector('#btnFlipH');
    if (btnFlipH) btnFlipH.onclick = () => { pushHistory(); clip.flipH = !clip.flipH; renderInspector(); requestPreviewFrame(); };
    const btnFlipV = body.querySelector('#btnFlipV');
    if (btnFlipV) btnFlipV.onclick = () => { pushHistory(); clip.flipV = !clip.flipV; renderInspector(); requestPreviewFrame(); };
    const btnResetTr = body.querySelector('#btnResetTransform');
    if (btnResetTr) {
      btnResetTr.onclick = () => {
        pushHistory();
        Object.assign(clip, { scale: 1, panX: 0, panY: 0, rotation: 0, flipH: false, flipV: false, opacity: 1, kenBurns: 'none', videoFadeIn: 0, videoFadeOut: 0 });
        renderInspector();
        requestPreviewFrame();
      };
    }

    // Color tab events
    body.querySelectorAll('[data-fpreset]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.getAttribute('data-fpreset');
        const preset = window.VERender.FILTER_PRESETS[key];
        if (!preset) return;
        pushHistory();
        clip.filterPreset = key;
        Object.assign(clip, preset);
        renderInspector();
        requestPreviewFrame();
      };
    });

    body.querySelectorAll('[data-cprop]').forEach((rng) => {
      rng.addEventListener('pointerdown', () => pushHistory());
      rng.addEventListener('input', () => {
        const prop = rng.getAttribute('data-cprop');
        const unit = rng.getAttribute('data-cunit');
        clip[prop] = parseFloat(rng.value);
        body.querySelector(`#valC_${prop}`).textContent = `${clip[prop]}${unit}`;
        requestPreviewFrame();
      });
    });

    const btnResetColor = body.querySelector('#btnResetColor');
    if (btnResetColor) {
      btnResetColor.onclick = () => {
        pushHistory();
        clip.filterPreset = 'none';
        Object.assign(clip, window.VERender.FILTER_PRESETS.none);
        renderInspector();
        requestPreviewFrame();
      };
    }

    const btnApplyColorAll = body.querySelector('#btnApplyColorAll');
    if (btnApplyColorAll) {
      btnApplyColorAll.onclick = () => {
        pushHistory();
        const props = ['filterPreset', 'brightness', 'contrast', 'saturation', 'hue', 'sepia', 'grayscale', 'blur', 'temp', 'vignette'];
        for (const c of project.tracks.V1.clips) {
          for (const p of props) c[p] = clip[p];
        }
        requestPreviewFrame();
        showToast('Applied color grade to all V1 clips', 'success');
      };
    }

    // Transition tab events
    body.querySelectorAll('[data-tpreset]').forEach((btn) => {
      btn.onclick = () => {
        pushHistory();
        clip.transitionType = btn.getAttribute('data-tpreset');
        renderAll();
      };
    });

    bindSlider('#rngTransDur', (v) => {
      clip.transitionDuration = v;
      body.querySelector('#valTransDur').textContent = `${v.toFixed(2)}s`;
      renderTimelineClips();
    });

    const btnApplyTransAll = body.querySelector('#btnApplyTransAll');
    if (btnApplyTransAll) {
      btnApplyTransAll.onclick = () => {
        pushHistory();
        project.tracks.V1.clips.forEach((c, idx) => {
          c.transitionType = idx === 0 && clip.transitionType !== 'dip-black' && clip.transitionType !== 'dip-white' ? 'none' : clip.transitionType;
          c.transitionDuration = clip.transitionDuration || 0.8;
        });
        renderTimelineClips();
        requestPreviewFrame();
        showToast('Applied transition across V1 cuts', 'success');
      };
    }

    // Embedded audio tab events
    const btnDetach = body.querySelector('#btnInspDetachAudio');
    if (btnDetach) btnDetach.onclick = detachAudioFromSelectedVideo;

    const btnReattach = body.querySelector('#btnReattachAudio');
    if (btnReattach) {
      btnReattach.onclick = () => {
        pushHistory();
        clip.audioDetached = false;
        renderAll();
        showToast('Re-enabled embedded clip audio', 'info');
      };
    }

    const btnEmbMute = body.querySelector('#btnEmbMute');
    if (btnEmbMute) {
      btnEmbMute.onclick = () => {
        pushHistory();
        clip.muted = !clip.muted;
        renderAll();
      };
    }

    bindSlider('#rngEmbVol', (v) => {
      clip.volume = v / 100;
      body.querySelector('#valEmbVol').textContent = `${Math.round(v)}%`;
      renderTimelineClips();
    });
    bindSlider('#rngEmbFI', (v) => { clip.fadeIn = v; body.querySelector('#valEmbFI').textContent = `${v.toFixed(1)}s`; renderTimelineClips(); });
    bindSlider('#rngEmbFO', (v) => { clip.fadeOut = v; body.querySelector('#valEmbFO').textContent = `${v.toFixed(1)}s`; renderTimelineClips(); });
  }

  /**
   * Text & Title Overlay Inspector (T1)
   */
  function renderTextClipInspector(body, clip) {
    body.innerHTML = `
      <div class="insp-group">
        <div class="insp-group-title">Text Content</div>
        <textarea id="txtContent" class="input-sm" rows="3">${escapeHtml(clip.text || '')}</textarea>
        <div class="field-row-2">
          <label class="field-label">Font
            <select id="txtFont" class="input-sm">
              <option value="Inter, sans-serif" ${clip.fontFamily.includes('Inter') ? 'selected' : ''}>Inter Sans</option>
              <option value="Montserrat, sans-serif" ${clip.fontFamily.includes('Montserrat') ? 'selected' : ''}>Montserrat Bold</option>
              <option value="Georgia, serif" ${clip.fontFamily.includes('Georgia') ? 'selected' : ''}>Georgia Serif</option>
              <option value="JetBrains Mono, monospace" ${clip.fontFamily.includes('JetBrains') ? 'selected' : ''}>JetBrains Mono</option>
              <option value="Impact, sans-serif" ${clip.fontFamily.includes('Impact') ? 'selected' : ''}>Impact Poster</option>
            </select>
          </label>
          <label class="field-label">Animation
            <select id="txtAnim" class="input-sm">
              <option value="none" ${clip.animation === 'none' ? 'selected' : ''}>None</option>
              <option value="fade" ${clip.animation === 'fade' ? 'selected' : ''}>Smooth Fade</option>
              <option value="slide-up" ${clip.animation === 'slide-up' ? 'selected' : ''}>Slide Up</option>
              <option value="pop" ${clip.animation === 'pop' ? 'selected' : ''}>Pop Scale</option>
              <option value="typewriter" ${clip.animation === 'typewriter' ? 'selected' : ''}>Typewriter</option>
            </select>
          </label>
        </div>
        <div class="field-row-2">
          <label class="field-label">Start @ (s)
            <input type="number" id="txtStart" class="input-sm" min="0" step="0.05" value="${clip.timelineStart.toFixed(2)}" />
          </label>
          <label class="field-label">Duration (s)
            <input type="number" id="txtDur" class="input-sm" min="0.2" step="0.1" value="${clip.duration.toFixed(2)}" />
          </label>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-group-title">Style &amp; Colors</div>
        <div class="slider-row">
          <div class="slider-head"><span>Font Size</span><span class="slider-val" id="valTxtSize">${clip.fontSize}px</span></div>
          <input type="range" id="rngTxtSize" min="18" max="160" step="1" value="${clip.fontSize}" />
        </div>
        <div class="field-row-3">
          <label class="field-label">Text Color
            <input type="color" id="colTxt" class="color-full" value="${clip.color || '#ffffff'}" />
          </label>
          <label class="field-label">Outline
            <input type="color" id="colTxtStroke" class="color-full" value="${clip.strokeColor || '#000000'}" />
          </label>
          <label class="field-label">Box BG
            <input type="color" id="colTxtBg" class="color-full" value="${clip.bgColor || '#000000'}" />
          </label>
        </div>
        <div class="field-row-2">
          <div class="slider-row">
            <div class="slider-head"><span>Outline Width</span><span class="slider-val" id="valTxtStroke">${clip.strokeWidth || 0}</span></div>
            <input type="range" id="rngTxtStroke" min="0" max="8" step="0.5" value="${clip.strokeWidth || 0}" />
          </div>
          <div class="slider-row">
            <div class="slider-head"><span>Box Opacity</span><span class="slider-val" id="valTxtBgOp">${Math.round((clip.bgOpacity || 0) * 100)}%</span></div>
            <input type="range" id="rngTxtBgOp" min="0" max="100" step="1" value="${Math.round((clip.bgOpacity || 0) * 100)}" />
          </div>
        </div>
      </div>

      <div class="insp-group">
        <div class="insp-group-title">Position (Or Drag on Monitor)</div>
        <div class="field-row-2">
          <div class="slider-row">
            <div class="slider-head"><span>Pos X</span><span class="slider-val" id="valTxtX">${Math.round(clip.x)}%</span></div>
            <input type="range" id="rngTxtX" min="5" max="95" step="1" value="${Math.round(clip.x)}" />
          </div>
          <div class="slider-row">
            <div class="slider-head"><span>Pos Y</span><span class="slider-val" id="valTxtY">${Math.round(clip.y)}%</span></div>
            <input type="range" id="rngTxtY" min="5" max="95" step="1" value="${Math.round(clip.y)}" />
          </div>
        </div>
        <button type="button" class="btn btn-danger btn-xs btn-block" id="btnTxtDel">🗑️ Delete Text Overlay</button>
      </div>
    `;

    const txtArea = body.querySelector('#txtContent');
    txtArea.addEventListener('focus', () => pushHistory());
    txtArea.addEventListener('input', () => {
      clip.text = txtArea.value;
      renderTimelineClips();
      requestPreviewFrame();
    });

    body.querySelector('#txtFont').onchange = (e) => { pushHistory(); clip.fontFamily = e.target.value; requestPreviewFrame(); };
    body.querySelector('#txtAnim').onchange = (e) => { pushHistory(); clip.animation = e.target.value; requestPreviewFrame(); };
    body.querySelector('#txtStart').onchange = (e) => { pushHistory(); clip.timelineStart = Math.max(0, parseFloat(e.target.value) || 0); renderAll(); };
    body.querySelector('#txtDur').onchange = (e) => { pushHistory(); clip.duration = Math.max(0.2, parseFloat(e.target.value) || 3); renderAll(); };

    body.querySelector('#colTxt').oninput = (e) => { clip.color = e.target.value; requestPreviewFrame(); };
    body.querySelector('#colTxtStroke').oninput = (e) => { clip.strokeColor = e.target.value; requestPreviewFrame(); };
    body.querySelector('#colTxtBg').oninput = (e) => { clip.bgColor = e.target.value; requestPreviewFrame(); };

    const bind = (sel, fn) => {
      const el = body.querySelector(sel);
      el.addEventListener('pointerdown', () => pushHistory());
      el.addEventListener('input', () => { fn(parseFloat(el.value)); requestPreviewFrame(); });
    };
    bind('#rngTxtSize', (v) => { clip.fontSize = v; body.querySelector('#valTxtSize').textContent = `${v}px`; });
    bind('#rngTxtStroke', (v) => { clip.strokeWidth = v; body.querySelector('#valTxtStroke').textContent = v; });
    bind('#rngTxtBgOp', (v) => { clip.bgOpacity = v / 100; body.querySelector('#valTxtBgOp').textContent = `${Math.round(v)}%`; });
    bind('#rngTxtX', (v) => { clip.x = v; body.querySelector('#valTxtX').textContent = `${Math.round(v)}%`; });
    bind('#rngTxtY', (v) => { clip.y = v; body.querySelector('#valTxtY').textContent = `${Math.round(v)}%`; });

    body.querySelector('#btnTxtDel').onclick = deleteSelectedClip;
  }

  function renderAll() {
    renderTimelineClips();
    renderInspector();
    requestPreviewFrame();
  }

  // ---------------- EXPORT MODAL & LOCAL FFMPEG MODAL ----------------

  let ffModalPollTimer = null;

  function syncFfmpegStatusUI(st) {
    const pill = document.getElementById('ffmpegStatusBtn');
    const pillTxt = document.getElementById('ffmpegStatusText');
    const expBanner = document.getElementById('exportEngineBanner');
    const expTitle = document.getElementById('exportEngineTitle');
    const expSub = document.getElementById('exportEngineSub');
    const modBanner = document.getElementById('ffModalBanner');
    const modTitle = document.getElementById('ffModalStatusTitle');
    const modSub = document.getElementById('ffModalStatusSub');

    const online = Boolean(st && st.connected && st.info);
    pill.classList.toggle('connected', online);
    expBanner.classList.toggle('is-online', online);
    modBanner.classList.toggle('is-online', online);

    if (online) {
      const hw = st.info.hwLabel || st.info.hwEncoder || 'Native CPU';
      const shortHw = hw.replace(' GPU', '').replace('Multi-Core ', '');
      pillTxt.textContent = `⚡ Local FFmpeg (${shortHw})`;
      expTitle.textContent = `⚡ Local FFmpeg Connected — ${hw}`;
      expSub.textContent = `FFmpeg v${st.info.ffmpegVersion} on ${st.info.osLabel || 'localhost'} • Auto formats will render natively at turbo speed.`;
      modTitle.textContent = `✅ Connected to Local FFmpeg (v${st.info.ffmpegVersion})`;
      modSub.textContent = `Active encoder: ${hw} [${st.info.hwEncoder}] • Path: ${st.info.ffmpegPath}`;
    } else if (st && st.bridgeRunning) {
      pillTxt.textContent = '⚠️ FFmpeg Missing';
      expTitle.textContent = '⚠️ Local Bridge Running, but FFmpeg Not Found — Using Browser Fallback';
      expSub.textContent = st.error || 'Install FFmpeg via winget (Windows) or brew (macOS), then click Check Now.';
      modTitle.textContent = '⚠️ Bridge Connected, FFmpeg Binary Not Found';
      modSub.textContent = st.error || 'Install FFmpeg using Step 1 below, then click Check Now.';
    } else {
      pillTxt.textContent = '🌐 Browser Engine';
      expTitle.textContent = '🌐 Browser-Only Render Engine Active';
      expSub.textContent = 'Local FFmpeg not detected on 127.0.0.1 — rendering 100% in browser (click Local FFmpeg Setup to accelerate).';
      modTitle.textContent = `Not detected on 127.0.0.1:${st ? st.port : 7749} (Browser Fallback Active)`;
      modSub.textContent = 'Run ffmpeg-bridge.py on Windows or macOS — this dialog will auto-connect as soon as it starts.';
    }
  }

  function refreshStandaloneCliPreview() {
    if (!window.VEFfmpeg) return;
    const osType = document.getElementById('ffCliOsSelect').value || 'win';
    const dims = window.VERender.getAspectDimensions(project.aspect, 1080);
    document.getElementById('ffStandaloneCliText').value =
      window.VEFfmpeg.generateStandaloneCliCommand(project, dims.width, dims.height, 30, osType);
  }

  function openFfmpegModal() {
    if (window.VEFfmpeg) {
      document.getElementById('ffPortInput').value = window.VEFfmpeg.getPort();
      const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
      document.getElementById('ffCliOsSelect').value = isMac ? 'mac' : 'win';
      refreshStandaloneCliPreview();
      window.VEFfmpeg.probeStatus();
    }
    document.getElementById('ffmpegModal').classList.add('open');
    if (ffModalPollTimer) clearInterval(ffModalPollTimer);
    ffModalPollTimer = setInterval(() => {
      if (!document.getElementById('ffmpegModal').classList.contains('open')) {
        clearInterval(ffModalPollTimer);
        ffModalPollTimer = null;
        return;
      }
      if (window.VEFfmpeg) window.VEFfmpeg.probeStatus();
    }, 2200);
  }

  function openExportModal() {
    if (!hasAnyClips()) {
      showToast('Add or generate clips before exporting', 'error');
      return;
    }
    pausePlayback();
    if (window.VEFfmpeg) {
      window.VEFfmpeg.probeStatus().then(() => updateExportSummary());
    }
    updateExportSummary();
    document.getElementById('exportModal').classList.add('open');
  }

  function updateExportSummary() {
    const fmt = document.getElementById('exportFormatSelect').value;
    const tier = parseInt(document.getElementById('exportResSelect').value, 10) || 1080;
    const fps = parseInt(document.getElementById('exportFpsSelect').value, 10) || 30;
    const rangeMode = document.getElementById('exportRangeSelect').value;
    const dur = getProjectDuration(rangeMode);
    const dims = window.VERender.getAspectDimensions(project.aspect, tier);
    const ffOnline = window.VEFfmpeg && window.VEFfmpeg.isConnected();
    const usesLocal = ffOnline && (fmt === 'auto-mp4' || fmt === 'auto-webm');
    const engineTag = usesLocal ? '⚡ Local FFmpeg' : '🌐 Browser';

    document.getElementById('exportVideoOptsRow').style.display = fmt === 'wav-audio' ? 'none' : 'grid';
    document.getElementById('exportSummaryBar').textContent =
      fmt === 'wav-audio'
        ? `Output: 48kHz 16-bit Stereo WAV • Duration: ${dur.toFixed(2)}s`
        : `${engineTag} • ${dims.width}×${dims.height} (${project.aspect}) • ${fps} fps • Duration: ${dur.toFixed(2)}s`;
  }

  async function startBrowserExport() {
    const fmt = document.getElementById('exportFormatSelect').value;
    const tier = parseInt(document.getElementById('exportResSelect').value, 10) || 1080;
    const fps = parseInt(document.getElementById('exportFpsSelect').value, 10) || 30;
    const bitrate = parseInt(document.getElementById('exportBitrateSelect').value, 10) || 8000000;
    const rangeMode = document.getElementById('exportRangeSelect').value;
    const duration = getProjectDuration(rangeMode);

    if (duration <= 0.1) {
      showToast('Nothing to render in selected range', 'error');
      return;
    }

    const dims = window.VERender.getAspectDimensions(project.aspect, tier);
    const startBtn = document.getElementById('startExportBtn');
    const cancelBtn = document.getElementById('cancelExportBtn');
    const progCard = document.getElementById('exportProgressCard');
    const stageLbl = document.getElementById('exportStageLabel');
    const pctLbl = document.getElementById('exportPercentLabel');
    const fillEl = document.getElementById('exportProgressFill');
    const detailLbl = document.getElementById('exportDetailLabel');

    startBtn.style.display = 'none';
    cancelBtn.style.display = 'inline-flex';
    progCard.style.display = 'flex';
    document.getElementById('exportPlaceholder').style.display = 'block';
    document.getElementById('exportReadyBox').style.display = 'none';

    const cancelToken = { cancelled: false };
    ui.exportCancelToken = cancelToken;

    try {
      const result = await window.VERender.exportProject(
        project,
        { format: fmt, width: dims.width, height: dims.height, fps, bitrate, duration },
        {
          onProgress: (stage, pct, detail) => {
            stageLbl.textContent = stage;
            const p = Math.max(0, Math.min(100, Math.round(pct)));
            pctLbl.textContent = `${p}%`;
            fillEl.style.width = `${p}%`;
            if (detail) detailLbl.textContent = detail;
          }
        },
        cancelToken
      );

      if (ui.lastExportUrl) {
        URL.revokeObjectURL(ui.lastExportUrl);
      }
      const url = URL.createObjectURL(result.blob);
      ui.lastExportUrl = url;

      const baseName = (document.getElementById('exportFilenameInput').value || 'studiocut-export').trim().replace(/[^a-zA-Z0-9._-]+/g, '_');
      const finalName = `${baseName}.${result.ext}`;

      const resVideo = document.getElementById('exportResultVideo');
      const resAudio = document.getElementById('exportResultAudio');
      if (result.isAudioOnly) {
        resVideo.style.display = 'none';
        resVideo.removeAttribute('src');
        resAudio.style.display = 'block';
        resAudio.src = url;
      } else {
        resAudio.style.display = 'none';
        resAudio.removeAttribute('src');
        resVideo.style.display = 'block';
        resVideo.src = url;
      }

      const mb = (result.blob.size / (1024 * 1024)).toFixed(2);
      const via = result.renderedVia ? ` • ${result.renderedVia}` : '';
      document.getElementById('exportReadyMeta').textContent = `${finalName} • ${mb} MB • ${duration.toFixed(2)}s${via}`;

      const dl = document.getElementById('downloadExportLink');
      dl.href = url;
      dl.download = finalName;

      document.getElementById('exportPlaceholder').style.display = 'none';
      document.getElementById('exportReadyBox').style.display = 'flex';
      showToast(`Exported ${finalName} (${mb} MB)`, 'success');
    } catch (err) {
      if (cancelToken.cancelled) {
        stageLbl.textContent = 'Render cancelled';
        detailLbl.textContent = 'Ready to start again';
        showToast('Render cancelled', 'info');
      } else {
        console.error('Export failed:', err);
        stageLbl.textContent = 'Export error';
        detailLbl.textContent = err && err.message ? err.message : 'Unknown encoder failure';
        showToast('Export failed: ' + (err.message || 'Check console'), 'error');
      }
    } finally {
      startBtn.style.display = 'inline-flex';
      cancelBtn.style.display = 'none';
      ui.exportCancelToken = null;
      requestPreviewFrame();
    }
  }

  // ---------------- DEMO SAMPLE PROJECT GENERATOR ----------------

  async function loadDemoProject() {
    pausePlayback();
    pushHistory();

    project.tracks = createInitialTracks();
    project.name = 'StudioCut Showcase';
    document.getElementById('projectNameInput').value = project.name;
    showToast('Generating multi-track demo project...', 'info');

    // V1: 3 Generated Visual Clips with Cross Dissolve & Wipe Right transitions
    const c1 = makeDefaultVisualClipProps({
      kind: 'generator',
      name: 'Film Countdown',
      timelineStart: 0,
      duration: 3.0,
      trimEnd: 3.0,
      generator: { subtype: 'countdown' }
    });
    const c2 = makeDefaultVisualClipProps({
      kind: 'generator',
      name: 'Intro Title Slate',
      timelineStart: 3.0,
      duration: 4.0,
      trimEnd: 4.0,
      transitionType: 'dissolve',
      transitionDuration: 0.7,
      generator: { subtype: 'slate', title: 'STUDIOCUT NLE', subtitle: 'In-Browser Video & Multi-Track Audio', theme: 'cinema', color1: '#1e3a8a', color2: '#38bdf8' }
    });
    const c3 = makeDefaultVisualClipProps({
      kind: 'generator',
      name: 'Neon Finale Slate',
      timelineStart: 7.0,
      duration: 4.0,
      trimEnd: 4.0,
      transitionType: 'wipe-right',
      transitionDuration: 0.8,
      videoFadeOut: 1.0,
      generator: { subtype: 'slate', title: 'READY TO EXPORT', subtitle: 'Trim • Split Audio • 2 Music Tracks • MP4', theme: 'neon', color1: '#311042', color2: '#f472b6' }
    });
    project.tracks.V1.clips.push(c1, c2, c3);

    // T1: Text overlays
    project.tracks.T1.clips.push({
      id: uid('tclip'),
      kind: 'text',
      name: 'Lower Third',
      text: '100% Client-Side Rendering\nWebCodecs MP4 + WebAudio Mixer',
      fontFamily: 'Inter, sans-serif',
      fontSize: 34,
      fontWeight: '700',
      color: '#ffffff',
      strokeColor: '#000000',
      strokeWidth: 0,
      bgColor: '#0f172a',
      bgOpacity: 0.86,
      bgPadding: 20,
      bgRadius: 10,
      accentBar: true,
      accentColor: '#38bdf8',
      x: 26,
      y: 84,
      align: 'left',
      opacity: 1,
      rotation: 0,
      shadow: true,
      animation: 'slide-up',
      timelineStart: 3.3,
      duration: 3.4,
      muted: false
    });

    // Synthesize real audio waveforms across A1 (SFX/Primary), M1 (Music 1), and M2 (Music 2)!
    const [chimeData, whooshData, music1Data, music2Data] = await Promise.all([
      window.VEAudio.generateSynthTrack('chime'),
      window.VEAudio.generateSynthTrack('whoosh'),
      window.VEAudio.generateSynthTrack('synthwave'),
      window.VEAudio.generateSynthTrack('ambient')
    ]);

    const regSynth = (s) => {
      const asset = {
        id: uid('asset'),
        name: s.name,
        kind: 'audio',
        file: s.blob,
        objectUrl: URL.createObjectURL(s.blob),
        duration: s.duration,
        width: 0,
        height: 0,
        thumbDataUrl: null,
        hasAudio: true,
        audioBuffer: s.audioBuffer,
        peaks: s.peaks
      };
      registerAsset(asset);
      return asset;
    };

    const aChime = regSynth(chimeData);
    const aWhoosh = regSynth(whooshData);
    const aMusic1 = regSynth(music1Data);
    const aMusic2 = regSynth(music2Data);

    // A1 Primary Audio SFX accents
    project.tracks.A1.clips.push(
      {
        id: uid('aclip'), kind: 'audio', name: aChime.name, assetId: aChime.id,
        timelineStart: 3.0, duration: aChime.duration, trimStart: 0, trimEnd: aChime.duration,
        speed: 1, volume: 0.9, fadeIn: 0, fadeOut: 0.4, pan: 0, eqPreset: 'flat', muted: false
      },
      {
        id: uid('aclip'), kind: 'audio', name: aWhoosh.name, assetId: aWhoosh.id,
        timelineStart: 6.5, duration: aWhoosh.duration, trimStart: 0, trimEnd: aWhoosh.duration,
        speed: 1, volume: 0.85, fadeIn: 0.1, fadeOut: 0.2, pan: 0, eqPreset: 'flat', muted: false
      }
    );

    // M1 Music Track 1 (Trimmed to 11s with fade-in & fade-out)
    project.tracks.M1.clips.push({
      id: uid('aclip'), kind: 'audio', name: aMusic1.name, assetId: aMusic1.id,
      timelineStart: 0, duration: 11.0, trimStart: 0, trimEnd: 11.0,
      speed: 1, volume: 0.85, fadeIn: 0.6, fadeOut: 1.8, pan: 0, eqPreset: 'flat', muted: false
    });

    // M2 Music Track 2 (Ambient overlay entering at 2.5s)
    project.tracks.M2.clips.push({
      id: uid('aclip'), kind: 'audio', name: aMusic2.name, assetId: aMusic2.id,
      timelineStart: 2.5, duration: 8.5, trimStart: 1.0, trimEnd: 9.5,
      speed: 1, volume: 0.65, fadeIn: 1.2, fadeOut: 2.0, pan: 0, eqPreset: 'duck', muted: false
    });

    ui.currentTime = 3.6;
    renderMediaBin();
    syncTrackHeaderControls();
    selectClip(project.tracks.M1.clips[0].id, 'M1');
    zoomToFit();
    showToast('Demo project loaded! Hit Space to play or Export Video.', 'success');
  }

  // ---------------- BROWSER VOICEOVER & WEBCAM / SCREEN RECORDING ----------------

  async function toggleVoiceoverRecording() {
    const btn = document.getElementById('toggleVoRecBtn');
    const status = document.getElementById('voStatusText');
    const meterFill = document.getElementById('voLevelFill');

    if (voRecState) {
      voRecState.recorder.stop();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Microphone capture is not available in this browser', 'error');
      return;
    }

    try {
      pausePlayback();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = window.VEAudio.getAudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);

      const chunks = [];
      const rec = new MediaRecorder(stream);
      const insertAt = ui.currentTime;
      const targetTrack = document.getElementById('voTargetTrack').value || 'A1';
      const startTs = performance.now();

      const levelTimer = setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
        meterFill.style.width = `${Math.min(100, peak * 220)}%`;
        const secs = ((performance.now() - startTs) / 1000).toFixed(1);
        status.textContent = `● Recording to ${targetTrack}... (${secs}s)`;
      }, 70);

      rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      rec.onstop = async () => {
        clearInterval(levelTimer);
        meterFill.style.width = '0%';
        src.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        voRecState = null;
        btn.textContent = '● Start Voiceover';
        status.textContent = 'Processing voiceover...';

        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const file = new File([blob], `Voiceover_${new Date().toLocaleTimeString().replace(/[: ]/g, '-')}.webm`, { type: blob.type });
        const asset = await importSingleFileAsAsset(file, true);
        if (asset) {
          addAssetToTimeline(asset, targetTrack, insertAt, true);
          renderMediaBin();
          showToast(`Added voiceover to ${targetTrack}`, 'success');
        }
        status.textContent = 'Ready to record microphone';
      };

      rec.start(200);
      voRecState = { recorder: rec };
      btn.textContent = '■ Stop & Add Voiceover';
    } catch (err) {
      showToast('Microphone permission denied or unavailable', 'error');
    }
  }

  async function startVideoCapture(kind) {
    if (vidRecState) return;
    const preview = document.getElementById('liveCapturePreview');
    const status = document.getElementById('vidRecStatusText');
    const stopBtn = document.getElementById('stopVidRecBtn');

    try {
      pausePlayback();
      const stream = kind === 'screen'
        ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })
        : await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: true });

      preview.srcObject = stream;
      const chunks = [];
      const rec = new MediaRecorder(stream);
      const startTs = performance.now();

      const timer = setInterval(() => {
        status.textContent = `● Recording ${kind} (${((performance.now() - startTs) / 1000).toFixed(1)}s)`;
      }, 200);

      rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      rec.onstop = async () => {
        clearInterval(timer);
        preview.srcObject = null;
        stream.getTracks().forEach((t) => t.stop());
        vidRecState = null;
        stopBtn.style.display = 'none';
        status.textContent = 'Importing captured video...';

        const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' });
        const file = new File([blob], `${kind === 'screen' ? 'Screen' : 'Webcam'}_${Date.now().toString().slice(-5)}.webm`, { type: blob.type });
        await handleFilesImport([file]);
        status.textContent = 'Select source to begin';
      };

      stream.getVideoTracks()[0].addEventListener('ended', () => {
        if (vidRecState) vidRecState.recorder.stop();
      });

      rec.start(250);
      vidRecState = { recorder: rec };
      stopBtn.style.display = 'block';
    } catch (err) {
      showToast(`${kind === 'screen' ? 'Screen' : 'Webcam'} capture cancelled or unavailable`, 'info');
    }
  }

  // ---------------- PROJECT SAVE / LOAD JSON & SNAPSHOT PNG ----------------

  function saveProjectJson() {
    const payload = {
      version: 2,
      savedAt: new Date().toISOString(),
      project: cloneTracksState(),
      assetsMeta: project.assets.map((a) => ({ id: a.id, name: a.name, kind: a.kind, duration: a.duration }))
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(project.name || 'project').replace(/[^a-zA-Z0-9_-]+/g, '_')}.studiocut.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Saved project layout JSON', 'success');
  }

  async function loadProjectJson(file) {
    try {
      const txt = await file.text();
      const data = JSON.parse(txt);
      if (!data || !data.project || !data.project.tracks) {
        throw new Error('Invalid StudioCut project file');
      }
      pushHistory();
      // Match existing Media Bin assets by id or filename
      for (const k of TRACK_ORDER) {
        const tr = data.project.tracks[k];
        if (!tr) continue;
        for (const c of tr.clips) {
          if (c.assetId && !project.assetsMap.has(c.assetId)) {
            const matchByName = project.assets.find((a) => a.name === c.name);
            if (matchByName) c.assetId = matchByName.id;
          }
        }
      }
      restoreSnapshot(data.project);
      showToast('Loaded project layout', 'success');
    } catch (err) {
      showToast('Could not parse project JSON', 'error');
    }
  }

  function exportCurrentFramePng() {
    const canvas = document.getElementById('previewCanvas');
    const syncRes = window.VERender.syncMediaLive(project, ui.currentTime, false);
    window.VERender.renderCompositionFrame(canvas, project, ui.currentTime, syncRes, { isPreview: false });

    canvas.toBlob((blob) => {
      requestPreviewFrame();
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `frame-${formatTimecode(ui.currentTime).replace(/[:.]/g, '-')}.png`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Downloaded PNG frame snapshot', 'success');
    }, 'image/png');
  }

  function zoomToFit() {
    const scroller = document.getElementById('timelineScroll');
    const contentDur = Math.max(6, getProjectDuration('full-timeline'));
    const durWithPad = contentDur * 1.06;
    const availW = Math.max(300, (scroller ? scroller.clientWidth : 900) - 32);
    ui.pxPerSec = clamp(availW / durWithPad, MIN_ZOOM_PPS, MAX_ZOOM_PPS);
    document.getElementById('zoomSlider').value = ppsToSlider(ui.pxPerSec);
    if (scroller) scroller.scrollLeft = 0;
    renderTimelineClips();
  }

  function triggerDirectTrackUpload(trackId) {
    ui.pendingUploadTrack = trackId;
    document.getElementById('directTrackAudioInput').click();
  }

  // ---------------- EVENT WIRING & INITIALIZATION ----------------

  function initEventListeners() {
    // Topbar
    document.getElementById('projectNameInput').addEventListener('change', (e) => {
      project.name = e.target.value.trim() || 'Untitled Project';
      renderInspector();
    });

    document.getElementById('undoBtn').onclick = undo;
    document.getElementById('redoBtn').onclick = redo;

    document.getElementById('aspectSelect').onchange = (e) => {
      pushHistory();
      project.aspect = e.target.value;
      updateCanvasResolution();
      requestPreviewFrame();
    };

    document.getElementById('canvasBgInput').oninput = (e) => {
      project.canvasBg = e.target.value;
      requestPreviewFrame();
    };

    document.getElementById('loadDemoProjectBtn').onclick = loadDemoProject;
    document.getElementById('emptyDemoBtn').onclick = loadDemoProject;
    document.getElementById('emptyBrowseBtn').onclick = () => document.getElementById('mediaFileInput').click();

    document.getElementById('saveProjectBtn').onclick = saveProjectJson;
    document.getElementById('loadProjectBtn').onclick = () => document.getElementById('loadProjectInput').click();
    document.getElementById('loadProjectInput').onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) await loadProjectJson(file);
    };

    document.getElementById('shortcutsBtn').onclick = () => document.getElementById('shortcutsModal').classList.add('open');

    document.getElementById('clearProjectBtn').onclick = () => {
      if (!hasAnyClips()) return;
      if (!confirm('Reset all timeline tracks? (Imported media stays in your Media Bin)')) return;
      pausePlayback();
      pushHistory();
      project.tracks = createInitialTracks();
      ui.currentTime = 0;
      selectClip(null);
      syncTrackHeaderControls();
      renderAll();
      showToast('Cleared timeline tracks', 'info');
    };

    document.getElementById('openExportBtn').onclick = openExportModal;
    document.getElementById('ffmpegStatusBtn').onclick = openFfmpegModal;
    document.getElementById('exportSetupFfmpegBtn').onclick = () => {
      openFfmpegModal();
    };
    document.getElementById('ffRecheckBtn').onclick = async () => {
      if (!window.VEFfmpeg) return;
      window.VEFfmpeg.setPort(document.getElementById('ffPortInput').value);
      const ok = await window.VEFfmpeg.probeStatus();
      updateExportSummary();
      showToast(ok ? 'Connected to Local FFmpeg!' : 'Local FFmpeg bridge not detected — using Browser Engine', ok ? 'success' : 'info');
    };
    document.getElementById('ffCliOsSelect').onchange = refreshStandaloneCliPreview;
    document.getElementById('ffCopyCliBtn').onclick = async () => {
      const txt = document.getElementById('ffStandaloneCliText').value;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(txt);
      }
      showToast('Copied FFmpeg CLI command to clipboard', 'success');
    };

    // Sidebar tabs
    document.querySelectorAll('.sidebar-tab').forEach((tab) => {
      tab.onclick = () => {
        const target = tab.getAttribute('data-tab');
        document.querySelectorAll('.sidebar-tab').forEach((t) => t.classList.toggle('active', t === tab));
        document.querySelectorAll('.sidebar-pane').forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
      };
    });

    // Media dropzone & file input
    const dropZone = document.getElementById('mediaDropZone');
    const mediaInput = document.getElementById('mediaFileInput');
    dropZone.onclick = () => mediaInput.click();
    mediaInput.onchange = async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length) await handleFilesImport(files);
    };

    const preventDrag = (e) => { e.preventDefault(); e.stopPropagation(); };
    ['dragenter', 'dragover'].forEach((ev) => {
      dropZone.addEventListener(ev, (e) => { preventDrag(e); dropZone.classList.add('dragover'); });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      dropZone.addEventListener(ev, (e) => { preventDrag(e); dropZone.classList.remove('dragover'); });
    });
    dropZone.addEventListener('drop', (e) => {
      if (e.dataTransfer && e.dataTransfer.files.length) {
        handleFilesImport(e.dataTransfer.files);
      }
    });

    // Also allow dropping files onto the center monitor
    const monitorStage = document.getElementById('monitorStage');
    monitorStage.addEventListener('dragover', preventDrag);
    monitorStage.addEventListener('drop', (e) => {
      preventDrag(e);
      if (e.dataTransfer && e.dataTransfer.files.length) {
        handleFilesImport(e.dataTransfer.files);
      }
    });

    // Media bin filters
    document.querySelectorAll('[data-bin-filter]').forEach((pill) => {
      pill.onclick = () => {
        ui.binFilter = pill.getAttribute('data-bin-filter');
        document.querySelectorAll('[data-bin-filter]').forEach((p) => p.classList.toggle('active', p === pill));
        renderMediaBin();
      };
    });

    // Audio & Music Sidebar Tab
    document.getElementById('sidebarDetachBtn').onclick = detachAudioFromSelectedVideo;

    document.querySelectorAll('[data-upload-track]').forEach((btn) => {
      btn.onclick = () => triggerDirectTrackUpload(btn.getAttribute('data-upload-track'));
    });

    document.getElementById('directTrackAudioInput').onchange = async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length) {
        await handleFilesImport(files, ui.pendingUploadTrack);
      }
    };

    document.getElementById('replaceAudioInput').onchange = async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (file) {
        await replaceSelectedAudioClipFile(file);
      }
    };

    document.querySelectorAll('[data-synth]').forEach((btn) => {
      btn.onclick = () => {
        addSynthesizedAudioClip(btn.getAttribute('data-synth'), btn.getAttribute('data-target'));
      };
    });

    // Text Presets
    document.querySelectorAll('[data-text-preset]').forEach((tile) => {
      tile.onclick = () => addTextPresetClip(tile.getAttribute('data-text-preset'));
    });

    // Visual Generators
    document.getElementById('addGenSlateBtn').onclick = () => {
      const title = document.getElementById('genSlateTitle').value || 'TITLE';
      const subtitle = document.getElementById('genSlateSub').value || '';
      const theme = document.getElementById('genSlateTheme').value;
      const dur = parseFloat(document.getElementById('genSlateDur').value) || 3.5;
      const color1 = document.getElementById('genSlateColor1').value;
      const color2 = document.getElementById('genSlateColor2').value;
      addGeneratedVisualClip({ subtype: 'slate', title, subtitle, theme, color1, color2 }, dur, title);
    };

    document.querySelectorAll('[data-quick-gen]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.getAttribute('data-quick-gen');
        if (key === 'countdown') addGeneratedVisualClip({ subtype: 'countdown' }, 3.0, '3-2-1 Countdown');
        else if (key === 'black') addGeneratedVisualClip({ subtype: 'matte', color1: '#000000', color2: '#000000' }, 2.0, 'Black Matte');
        else if (key === 'gradient') addGeneratedVisualClip({ subtype: 'matte', color1: '#1e1b4b', color2: '#0ea5e9' }, 4.0, 'Gradient Backdrop');
        else if (key === 'smpte') addGeneratedVisualClip({ subtype: 'smpte' }, 3.0, 'SMPTE Color Bars');
      };
    });

    // Recorders
    document.getElementById('toggleVoRecBtn').onclick = toggleVoiceoverRecording;
    document.getElementById('recWebcamBtn').onclick = () => startVideoCapture('webcam');
    document.getElementById('recScreenBtn').onclick = () => startVideoCapture('screen');
    document.getElementById('stopVidRecBtn').onclick = () => { if (vidRecState) vidRecState.recorder.stop(); };

    // Monitor tools & direct canvas text dragging
    document.getElementById('safeGuidesBtn').onclick = (e) => {
      ui.showGuides = !ui.showGuides;
      e.currentTarget.classList.toggle('active', ui.showGuides);
      requestPreviewFrame();
    };
    document.getElementById('snapshotBtn').onclick = exportCurrentFramePng;
    document.getElementById('fullscreenMonitorBtn').onclick = () => {
      const stage = document.getElementById('previewCanvas');
      if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
    };

    setupPreviewCanvasTextDrag();

    // Transport controls
    document.getElementById('playPauseBtn').onclick = togglePlayback;
    document.getElementById('skipStartBtn').onclick = () => seekTo(0);
    document.getElementById('skipEndBtn').onclick = () => seekTo(getProjectDuration('full-timeline'));
    document.getElementById('prevFrameBtn').onclick = () => { pausePlayback(); seekTo(ui.currentTime - 1 / 30); };
    document.getElementById('nextFrameBtn').onclick = () => { pausePlayback(); seekTo(ui.currentTime + 1 / 30); };
    document.getElementById('loopToggleBtn').onclick = (e) => {
      ui.loop = !ui.loop;
      e.currentTarget.classList.toggle('active', ui.loop);
    };

    const masterVolSlider = document.getElementById('masterVolumeSlider');
    masterVolSlider.oninput = () => {
      ui.masterVolume = parseFloat(masterVolSlider.value);
      window.VEAudio.setLiveMasterVolume(ui.masterVolume);
      document.getElementById('masterVolIcon').textContent = ui.masterVolume === 0 ? '🔇' : ui.masterVolume < 0.5 ? '🔉' : '🔊';
    };
    document.getElementById('masterVolIcon').onclick = () => {
      ui.masterVolume = ui.masterVolume > 0 ? 0 : 1;
      masterVolSlider.value = ui.masterVolume;
      masterVolSlider.dispatchEvent(new Event('input'));
    };

    // Timeline toolbar
    document.getElementById('splitClipBtn').onclick = splitClipAtPlayhead;
    document.getElementById('detachAudioBtn').onclick = detachAudioFromSelectedVideo;
    document.getElementById('freezeFrameBtn').onclick = insertFreezeFrameAtPlayhead;
    document.getElementById('duplicateClipBtn').onclick = duplicateSelectedClip;
    document.getElementById('deleteClipBtn').onclick = deleteSelectedClip;
    document.getElementById('rippleCloseBtn').onclick = closeV1Gaps;

    document.getElementById('snapToggleBtn').onclick = (e) => {
      ui.snapEnabled = !ui.snapEnabled;
      e.currentTarget.classList.toggle('active', ui.snapEnabled);
    };

    const zoomSlider = document.getElementById('zoomSlider');
    zoomSlider.value = ppsToSlider(ui.pxPerSec);
    const setZoom = (ppsVal) => {
      const scroller = document.getElementById('timelineScroll');
      const prevPps = ui.pxPerSec;
      ui.pxPerSec = clamp(ppsVal, MIN_ZOOM_PPS, MAX_ZOOM_PPS);
      zoomSlider.value = ppsToSlider(ui.pxPerSec);
      // Keep playhead / viewport anchored smoothly while zooming on long timelines
      if (scroller && prevPps > 0) {
        const anchorX = ui.currentTime * ui.pxPerSec;
        const viewW = scroller.clientWidth || 800;
        if (Math.abs(ui.currentTime * prevPps - scroller.scrollLeft) <= viewW) {
          const relOffset = ui.currentTime * prevPps - scroller.scrollLeft;
          scroller.scrollLeft = Math.max(0, anchorX - relOffset);
        }
      }
      renderTimelineClips();
    };
    zoomSlider.oninput = () => setZoom(sliderToPps(parseFloat(zoomSlider.value)));
    document.getElementById('zoomInBtn').onclick = () => setZoom(ui.pxPerSec * 1.3);
    document.getElementById('zoomOutBtn').onclick = () => setZoom(ui.pxPerSec / 1.3);
    document.getElementById('zoomFitBtn').onclick = zoomToFit;

    const tlScroll = document.getElementById('timelineScroll');
    tlScroll.addEventListener('scroll', () => {
      drawRuler();
      updateVisibleClipWaveforms();
    }, { passive: true });

    tlScroll.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.18 : 0.85;
        setZoom(ui.pxPerSec * factor);
      }
    }, { passive: false });

    // Track header controls (+, Mute, Solo, Lock, Track Volume)
    document.querySelectorAll('[data-quick-add]').forEach((btn) => {
      btn.onclick = () => {
        const tr = btn.getAttribute('data-quick-add');
        if (tr === 'T1') addTextPresetClip('hero');
        else if (tr === 'V1') document.getElementById('mediaFileInput').click();
        else triggerDirectTrackUpload(tr);
      };
    });

    document.querySelectorAll('[data-track-mute]').forEach((btn) => {
      btn.onclick = () => {
        const k = btn.getAttribute('data-track-mute');
        project.tracks[k].muted = !project.tracks[k].muted;
        if (ui.isPlaying) window.VEAudio.startLivePlayback(project, ui.currentTime, ui.masterVolume);
        syncTrackHeaderControls();
        renderTimelineClips();
        requestPreviewFrame();
      };
    });

    document.querySelectorAll('[data-track-solo]').forEach((btn) => {
      btn.onclick = () => {
        const k = btn.getAttribute('data-track-solo');
        project.tracks[k].solo = !project.tracks[k].solo;
        if (ui.isPlaying) window.VEAudio.startLivePlayback(project, ui.currentTime, ui.masterVolume);
        syncTrackHeaderControls();
      };
    });

    document.querySelectorAll('[data-track-lock]').forEach((btn) => {
      btn.onclick = () => {
        const k = btn.getAttribute('data-track-lock');
        project.tracks[k].locked = !project.tracks[k].locked;
        syncTrackHeaderControls();
        updateToolbarActionStates();
      };
    });

    document.querySelectorAll('[data-track-vol]').forEach((slider) => {
      slider.oninput = () => {
        const k = slider.getAttribute('data-track-vol');
        project.tracks[k].volume = parseFloat(slider.value);
        if (ui.isPlaying) window.VEAudio.startLivePlayback(project, ui.currentTime, ui.masterVolume);
      };
    });

    // Ruler & Playhead scrubbing + Lane background click / drop
    const scrubFromClientX = (clientX) => {
      const scroller = document.getElementById('timelineScroll');
      const scrollerRect = scroller.getBoundingClientRect();
      const x = Math.max(0, (clientX - scrollerRect.left) + scroller.scrollLeft);
      seekTo(x / ui.pxPerSec);
    };

    const startScrub = (e) => {
      if (e.button !== 0) return;
      const wasPlaying = ui.isPlaying;
      if (wasPlaying) pausePlayback();
      scrubFromClientX(e.clientX);

      const onMove = (ev) => scrubFromClientX(ev.clientX);
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

    document.getElementById('rulerRow').addEventListener('pointerdown', startScrub);
    document.getElementById('playheadCap').addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      startScrub(e);
    });

    for (const k of TRACK_ORDER) {
      const lane = document.getElementById(`lane-${k}`);
      lane.addEventListener('pointerdown', (e) => {
        if (e.target === lane) {
          selectClip(null);
          scrubFromClientX(e.clientX);
        }
      });

      lane.addEventListener('dragover', (e) => {
        e.preventDefault();
        lane.classList.add('drag-target');
      });
      lane.addEventListener('dragleave', () => lane.classList.remove('drag-target'));
      lane.addEventListener('drop', (e) => {
        e.preventDefault();
        lane.classList.remove('drag-target');
        const wrapRect = document.getElementById('timelineCanvasWrap').getBoundingClientRect();
        const dropTime = Math.max(0, (e.clientX - wrapRect.left) / ui.pxPerSec);

        const assetId = e.dataTransfer.getData('application/x-studiocut-asset');
        if (assetId && project.assetsMap.has(assetId)) {
          addAssetToTimeline(project.assetsMap.get(assetId), k, dropTime, true);
          return;
        }
        if (e.dataTransfer.files && e.dataTransfer.files.length) {
          handleFilesImport(e.dataTransfer.files, ['A1', 'M1', 'M2'].includes(k) ? k : null, dropTime);
        }
      });
    }

    // Modals
    document.querySelectorAll('[data-close-modal]').forEach((el) => {
      el.onclick = () => {
        const id = el.getAttribute('data-close-modal');
        if (id === 'exportModal' && ui.exportCancelToken) return;
        document.getElementById(id).classList.remove('open');
      };
    });

    ['exportFormatSelect', 'exportResSelect', 'exportFpsSelect', 'exportRangeSelect'].forEach((id) => {
      document.getElementById(id).onchange = updateExportSummary;
    });
    document.getElementById('startExportBtn').onclick = startBrowserExport;
    document.getElementById('cancelExportBtn').onclick = () => {
      if (ui.exportCancelToken) ui.exportCancelToken.cancelled = true;
    };

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayback();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateSelectedClip();
      } else if (e.key.toLowerCase() === 's' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        splitClipAtPlayhead();
      } else if (e.key.toLowerCase() === 'd' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        detachAudioFromSelectedVideo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (ui.selectedClipId) {
          e.preventDefault();
          deleteSelectedClip();
        }
      } else if (e.key === ',') {
        e.preventDefault();
        pausePlayback();
        seekTo(ui.currentTime - 1 / 30);
      } else if (e.key === '.') {
        e.preventDefault();
        pausePlayback();
        seekTo(ui.currentTime + 1 / 30);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekTo(ui.currentTime - (e.shiftKey ? 1 : 0.25));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekTo(ui.currentTime + (e.shiftKey ? 1 : 0.25));
      } else if (e.key === 'Home') {
        e.preventDefault();
        seekTo(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        seekTo(getProjectDuration('full-timeline'));
      } else if (e.key === '?') {
        document.getElementById('shortcutsModal').classList.toggle('open');
      }
    });

    window.addEventListener('resize', () => {
      drawRuler();
      updateVisibleClipWaveforms();
    });
  }

  /**
   * Allows clicking and dragging T1 text overlays directly on the preview monitor canvas!
   */
  function setupPreviewCanvasTextDrag() {
    const canvas = document.getElementById('previewCanvas');
    canvas.addEventListener('pointerdown', (e) => {
      if (project.tracks.T1.locked || project.tracks.T1.muted) return;
      const rect = canvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * canvas.width;
      const cy = ((e.clientY - rect.top) / rect.height) * canvas.height;

      // Hit test active T1 text overlays top-down
      const activeTexts = project.tracks.T1.clips
        .filter((c) => c._hitBounds && ui.currentTime >= c.timelineStart && ui.currentTime < c.timelineStart + c.duration)
        .reverse();

      const hit = activeTexts.find((c) => {
        const b = c._hitBounds;
        return cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
      });

      if (!hit) return;
      e.preventDefault();
      selectClip(hit.id, 'T1');
      pushHistory();

      const startX = e.clientX;
      const startY = e.clientY;
      const origPctX = hit.x;
      const origPctY = hit.y;

      const onMove = (ev) => {
        const dxPct = ((ev.clientX - startX) / rect.width) * 100;
        const dyPct = ((ev.clientY - startY) / rect.height) * 100;
        hit.x = clamp(origPctX + dxPct, 4, 96);
        hit.y = clamp(origPctY + dyPct, 4, 96);
        requestPreviewFrame();
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        renderInspector();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  // Boot editor
  if (window.VEFfmpeg) {
    window.VEFfmpeg.onStatusChange(syncFfmpegStatusUI);
    window.VEFfmpeg.probeStatus();
  }
  updateCanvasResolution();
  initEventListeners();
  syncTrackHeaderControls();
  renderMediaBin();
  renderAll();
  window.VEAudio.drawVuMeter(document.getElementById('vuCanvas'), 0, 0);
})();
