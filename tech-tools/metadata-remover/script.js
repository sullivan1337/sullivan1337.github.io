// File handling
let filesToProcess = [];
let processedFiles = [];
let bulkQuality = 100;
let nextResultId = 1;
let bulkRecalcTimer = null;
let bulkRecalcGeneration = 0;
let cachedCanvasEntry = null;
const perImageTimers = new Map();

// CRC32 lookup table for indexed PNG encoding
const pngCrcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  pngCrcTable[n] = c >>> 0;
}

// DOM elements
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const filesList = document.getElementById('filesList');
const filesResultsSection = document.getElementById('filesResultsSection');
const controlsSection = document.getElementById('controlsSection');
const resultsList = document.getElementById('resultsList');
const resultsSummary = document.getElementById('resultsSummary');
const processAllBtn = document.getElementById('processAllBtn');
const clearAllBtn = document.getElementById('clearAllBtn');
const bulkDownloadBtn = document.getElementById('bulkDownloadBtn');
const sanitizeNamesCheckbox = document.getElementById('sanitizeNames');
const autoProcessCheckbox = document.getElementById('autoProcess');
const progressText = document.getElementById('progressText');
const progressFill = document.getElementById('progressFill');
const bulkQualitySlider = document.getElementById('bulkQualitySlider');
const bulkQualityValue = document.getElementById('bulkQualityValue');
const resetBulkQualityBtn = document.getElementById('resetBulkQualityBtn');

// Supported file types
const imageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
const videoTypes = ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-msvideo'];

// Initialize
dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('dragover', handleDragOver);
dropZone.addEventListener('drop', handleDrop);
dropZone.addEventListener('dragleave', handleDragLeave);
fileInput.addEventListener('change', handleFileSelect);
processAllBtn.addEventListener('click', processAllFiles);
clearAllBtn.addEventListener('click', clearAll);
bulkDownloadBtn.addEventListener('click', downloadAllFiles);
bulkQualitySlider.addEventListener('input', handleBulkQualityInput);
resetBulkQualityBtn.addEventListener('click', resetBulkQuality);

// Initialize UI state
processAllBtn.disabled = true;
sanitizeNamesCheckbox.checked = true; // Enable by default
autoProcessCheckbox.checked = true; // Enable by default
updateBulkQualityDisplay(bulkQuality);

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getNormalizedImageMimeType(file) {
  const rawType = (file.type || '').toLowerCase();
  if (rawType === 'image/jpeg' || rawType === 'image/jpg') return 'image/jpeg';
  if (rawType === 'image/webp') return 'image/webp';
  if (rawType === 'image/png') return 'image/png';
  if (rawType === 'image/gif') return 'image/gif';

  const name = (file.name || '').toLowerCase();
  if (/\.(jpg|jpeg)$/.test(name)) return 'image/jpeg';
  if (/\.webp$/.test(name)) return 'image/webp';
  if (/\.gif$/.test(name)) return 'image/gif';
  return 'image/png';
}

function pngCrc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = pngCrcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type, data) {
  const len = data.length;
  const chunk = new Uint8Array(12 + len);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, len);
  for (let i = 0; i < 4; i++) {
    chunk[4 + i] = type.charCodeAt(i);
  }
  chunk.set(data, 8);
  view.setUint32(8 + len, pngCrc32(chunk.subarray(4, 8 + len)));
  return chunk;
}

async function zlibCompress(data) {
  const cs = new CompressionStream('deflate');
  const writer = cs.writable.getWriter();
  writer.write(data);
  writer.close();

  const chunks = [];
  const reader = cs.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }

  const totalLength = chunks.reduce((sum, c) => sum + c.length, 0);
  const output = new Uint8Array(totalLength);
  let offset = 0;
  for (const c of chunks) {
    output.set(c, offset);
    offset += c.length;
  }
  return output;
}

function quantizeRGBA(rgba, width, height, maxColors) {
  const totalPixels = width * height;
  const stride = Math.max(1, Math.floor(totalPixels / 250000));
  const hist = new Map();

  for (let i = 0; i < totalPixels; i += stride) {
    const p = i * 4;
    const a = rgba[p + 3];
    const r = a === 0 ? 0 : rgba[p];
    const g = a === 0 ? 0 : rgba[p + 1];
    const b = a === 0 ? 0 : rgba[p + 2];
    const key = ((r >> 3) << 14) | ((g >> 3) << 9) | ((b >> 3) << 4) | (a >> 4);
    let entry = hist.get(key);
    if (!entry) {
      entry = { rSum: 0, gSum: 0, bSum: 0, aSum: 0, count: 0 };
      hist.set(key, entry);
    }
    entry.rSum += r;
    entry.gSum += g;
    entry.bSum += b;
    entry.aSum += a;
    entry.count++;
  }

  const colors = [];
  for (const e of hist.values()) {
    colors.push({
      r: Math.round(e.rSum / e.count),
      g: Math.round(e.gSum / e.count),
      b: Math.round(e.bSum / e.count),
      a: Math.round(e.aSum / e.count),
      count: e.count
    });
  }

  if (colors.length === 0) {
    return {
      palette: [{ r: 0, g: 0, b: 0, a: 0 }],
      indices: new Uint8Array(totalPixels)
    };
  }

  function makeBox(items) {
    let rMin = 255, rMax = 0;
    let gMin = 255, gMax = 0;
    let bMin = 255, bMax = 0;
    let aMin = 255, aMax = 0;
    let total = 0;
    for (const c of items) {
      if (c.r < rMin) rMin = c.r;
      if (c.r > rMax) rMax = c.r;
      if (c.g < gMin) gMin = c.g;
      if (c.g > gMax) gMax = c.g;
      if (c.b < bMin) bMin = c.b;
      if (c.b > bMax) bMax = c.b;
      if (c.a < aMin) aMin = c.a;
      if (c.a > aMax) aMax = c.a;
      total += c.count;
    }
    const rRange = rMax - rMin;
    const gRange = gMax - gMin;
    const bRange = bMax - bMin;
    const aRange = aMax - aMin;
    const maxRange = Math.max(rRange, gRange, bRange, aRange);
    return { items, total, rRange, gRange, bRange, aRange, priority: maxRange * Math.sqrt(total) };
  }

  const boxes = [makeBox(colors)];
  while (boxes.length < maxColors) {
    let bestIdx = -1;
    let bestPri = 0;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].items.length > 1 && boxes[i].priority > bestPri) {
        bestPri = boxes[i].priority;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;

    const box = boxes[bestIdx];
    const ch =
      box.rRange >= box.gRange && box.rRange >= box.bRange && box.rRange >= box.aRange
        ? 'r'
        : box.gRange >= box.bRange && box.gRange >= box.aRange
        ? 'g'
        : box.bRange >= box.aRange
        ? 'b'
        : 'a';

    box.items.sort((x, y) => x[ch] - y[ch]);
    const half = box.total / 2;
    let acc = 0;
    let split = 1;
    for (let i = 0; i < box.items.length - 1; i++) {
      acc += box.items[i].count;
      if (acc >= half) {
        split = i + 1;
        break;
      }
    }
    boxes.splice(bestIdx, 1, makeBox(box.items.slice(0, split)), makeBox(box.items.slice(split)));
  }

  const palette = boxes.map((box) => {
    let r = 0, g = 0, b = 0, a = 0, count = 0;
    for (const item of box.items) {
      r += item.r * item.count;
      g += item.g * item.count;
      b += item.b * item.count;
      a += item.a * item.count;
      count += item.count;
    }
    return {
      r: Math.round(r / count),
      g: Math.round(g / count),
      b: Math.round(b / count),
      a: Math.round(a / count)
    };
  });

  // Sort transparent entries first so tRNS chunk can be truncated cleanly
  palette.sort((x, y) => (x.a - y.a) || ((x.r * 3 + x.g * 6 + x.b) - (y.r * 3 + y.g * 6 + y.b)));

  // Map every pixel using a lazy 19-bit quantized LUT
  const lut = new Int16Array(1 << 19).fill(-1);
  const indices = new Uint8Array(totalPixels);
  const plen = palette.length;

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const a = rgba[p + 3];
    const r = a === 0 ? 0 : rgba[p];
    const g = a === 0 ? 0 : rgba[p + 1];
    const b = a === 0 ? 0 : rgba[p + 2];
    const key = ((r >> 3) << 14) | ((g >> 3) << 9) | ((b >> 3) << 4) | (a >> 4);
    let idx = lut[key];
    if (idx === -1) {
      let best = 0;
      let bestDist = Infinity;
      for (let j = 0; j < plen; j++) {
        const pal = palette[j];
        const dr = r - pal.r;
        const dg = g - pal.g;
        const db = b - pal.b;
        const da = a - pal.a;
        const dist = dr * dr * 2 + dg * dg * 4 + db * db + da * da * 4;
        if (dist < bestDist) {
          bestDist = dist;
          best = j;
          if (dist === 0) break;
        }
      }
      lut[key] = best;
      idx = best;
    }
    indices[i] = idx;
  }

  return { palette, indices };
}

async function encodeIndexedPngBlob(canvas, quality) {
  const width = canvas.width;
  const height = canvas.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to get canvas context');

  const imageData = ctx.getImageData(0, 0, width, height);
  // Map quality 10..99 smoothly to 8..256 palette colors
  const maxColors = Math.max(8, Math.min(256, Math.round(8 * Math.pow(32, (quality - 10) / 89))));
  const { palette, indices } = quantizeRGBA(imageData.data, width, height, maxColors);

  // Fallback for older browsers without CompressionStream
  if (typeof CompressionStream === 'undefined') {
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = width;
    tempCanvas.height = height;
    const tempCtx = tempCanvas.getContext('2d');
    const outData = tempCtx.createImageData(width, height);
    const dst = outData.data;
    for (let i = 0; i < indices.length; i++) {
      const c = palette[indices[i]];
      const p = i * 4;
      dst[p] = c.r;
      dst[p + 1] = c.g;
      dst[p + 2] = c.b;
      dst[p + 3] = c.a;
    }
    tempCtx.putImageData(outData, 0, 0);
    const blob = await encodeCanvasBlob(tempCanvas, 'image/png');
    tempCanvas.width = 0;
    tempCanvas.height = 0;
    return blob;
  }

  const bitDepth = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : palette.length <= 16 ? 4 : 8;
  const pixelsPerByte = 8 / bitDepth;
  const rowBytes = Math.ceil(width / pixelsPerByte);
  const raw = new Uint8Array(height * (1 + rowBytes));

  for (let y = 0; y < height; y++) {
    const rowOff = y * (1 + rowBytes);
    raw[rowOff] = 0; // Filter type 0 (None)
    if (bitDepth === 8) {
      raw.set(indices.subarray(y * width, (y + 1) * width), rowOff + 1);
    } else {
      for (let x = 0; x < width; x++) {
        const byteIdx = rowOff + 1 + Math.floor(x / pixelsPerByte);
        const shift = 8 - bitDepth * ((x % pixelsPerByte) + 1);
        raw[byteIdx] |= indices[y * width + x] << shift;
      }
    }
  }

  const compressed = await zlibCompress(raw);

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, width);
  ihdrView.setUint32(4, height);
  ihdr[8] = bitDepth;
  ihdr[9] = 3; // Indexed-color PNG
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const plte = new Uint8Array(palette.length * 3);
  let lastAlphaIdx = -1;
  for (let i = 0; i < palette.length; i++) {
    plte[i * 3] = palette[i].r;
    plte[i * 3 + 1] = palette[i].g;
    plte[i * 3 + 2] = palette[i].b;
    if (palette[i].a < 255) lastAlphaIdx = i;
  }

  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = [signature, makePngChunk('IHDR', ihdr), makePngChunk('PLTE', plte)];
  if (lastAlphaIdx >= 0) {
    const trns = new Uint8Array(lastAlphaIdx + 1);
    for (let i = 0; i <= lastAlphaIdx; i++) {
      trns[i] = palette[i].a;
    }
    chunks.push(makePngChunk('tRNS', trns));
  }
  chunks.push(makePngChunk('IDAT', compressed), makePngChunk('IEND', new Uint8Array(0)));

  return new Blob(chunks, { type: 'image/png' });
}

function clearCanvasCache(targetFile = null) {
  if (!cachedCanvasEntry) return;
  if (!targetFile || cachedCanvasEntry.file === targetFile) {
    cachedCanvasEntry.canvas.width = 0;
    cachedCanvasEntry.canvas.height = 0;
    cachedCanvasEntry = null;
  }
}

function decodeImageToCanvas(file, fillWhiteBackground = false) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Failed to get canvas context'));
          return;
        }
        if (fillWhiteBackground) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas);
      } catch (error) {
        reject(error);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image'));
    };

    img.src = objectUrl;
  });
}

async function getCanvasForImage(file, fillWhiteBackground, useCache) {
  if (
    useCache &&
    cachedCanvasEntry &&
    cachedCanvasEntry.file === file &&
    cachedCanvasEntry.fillWhite === fillWhiteBackground
  ) {
    return { canvas: cachedCanvasEntry.canvas, cached: true };
  }

  const canvas = await decodeImageToCanvas(file, fillWhiteBackground);
  if (useCache) {
    clearCanvasCache();
    cachedCanvasEntry = { file, fillWhite: fillWhiteBackground, canvas };
    return { canvas, cached: true };
  }

  return { canvas, cached: false };
}

function encodeCanvasBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function encodeImageAtQuality(file, options) {
  const {
    quality = 100,
    baseQuality = null,
    targetBaseName,
    originalMimeType,
    useCache = false
  } = options;

  const clampedQuality = Math.max(10, Math.min(100, Math.round(quality)));
  const isLossyOriginal = originalMimeType === 'image/jpeg' || originalMimeType === 'image/webp';
  const outputMimeType = originalMimeType || 'image/png';

  const { canvas, cached } = await getCanvasForImage(file, false, useCache);

  try {
    let bestBlob = null;
    let resolvedBaseQuality = baseQuality;

    if (isLossyOriginal) {
      if (clampedQuality >= 100) {
        // Adaptive quality at 100% prevents re-encoding from inflating file size
        let chosenQuality = 0.88;
        bestBlob = await encodeCanvasBlob(canvas, outputMimeType, chosenQuality);
        if (!bestBlob) {
          throw new Error('Failed to create blob');
        }

        if (bestBlob.size > file.size) {
          const fallbackQualities = [0.82, 0.76, 0.70, 0.64, 0.58];
          for (const candidateQuality of fallbackQualities) {
            const candidate = await encodeCanvasBlob(canvas, outputMimeType, candidateQuality);
            if (!candidate) continue;
            if (candidate.size < bestBlob.size) {
              bestBlob = candidate;
              chosenQuality = candidateQuality;
            }
            if (bestBlob.size <= file.size) {
              break;
            }
          }
        }
        resolvedBaseQuality = chosenQuality;
      } else {
        // Scale monotonically relative to the image's baseline quality
        const effectiveBase = resolvedBaseQuality ?? 0.88;
        const canvasQuality = Math.max(0.05, Math.min(0.98, effectiveBase * (clampedQuality / 100)));
        bestBlob = await encodeCanvasBlob(canvas, outputMimeType, canvasQuality);
        if (!bestBlob) {
          throw new Error('Failed to create blob');
        }
      }
    } else if (clampedQuality >= 100) {
      // Lossless re-encode keeping the original PNG/GIF format
      bestBlob = await encodeCanvasBlob(canvas, outputMimeType);
      if (!bestBlob) {
        throw new Error('Failed to create blob');
      }
    } else {
      // Compress PNG in-place via indexed-color palette quantization (stays image/png)
      bestBlob = await encodeIndexedPngBlob(canvas, clampedQuality);
      if (!bestBlob) {
        throw new Error('Failed to create blob');
      }
    }

    const finalMimeType = outputMimeType === 'image/gif' ? (bestBlob.type || outputMimeType) : outputMimeType;
    const processedFile = new File([bestBlob], targetBaseName, {
      type: finalMimeType,
      lastModified: Date.now()
    });

    return {
      processed: processedFile,
      newSize: bestBlob.size,
      outputMimeType: finalMimeType,
      baseQuality: resolvedBaseQuality,
      quality: clampedQuality
    };
  } finally {
    if (!cached) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

function updateBulkQualityDisplay(quality) {
  bulkQualitySlider.value = String(quality);
  bulkQualityValue.textContent = quality >= 100 ? '100% (Original)' : `${quality}%`;
  resetBulkQualityBtn.style.display = quality < 100 ? 'inline-block' : 'none';
}

function handleBulkQualityInput(e) {
  const quality = parseInt(e.target.value, 10);
  applyBulkQuality(quality);
}

function resetBulkQuality() {
  applyBulkQuality(100);
}

function applyBulkQuality(quality) {
  bulkQuality = Math.max(10, Math.min(100, quality));
  updateBulkQualityDisplay(bulkQuality);

  const imageResults = processedFiles.filter((r) => r.type === 'image');
  if (imageResults.length === 0) return;

  // Cancel any pending per-image timers so bulk change takes precedence
  for (const timer of perImageTimers.values()) {
    clearTimeout(timer);
  }
  perImageTimers.clear();

  // Immediately sync all per-image sliders and show recalculating state
  imageResults.forEach((result) => {
    result.quality = bulkQuality;
    syncResultSliderUI(result, true);
  });

  if (bulkRecalcTimer) {
    clearTimeout(bulkRecalcTimer);
  }

  const generation = ++bulkRecalcGeneration;
  bulkRecalcTimer = setTimeout(async () => {
    bulkRecalcTimer = null;
    for (const result of imageResults) {
      if (generation !== bulkRecalcGeneration) return;
      if (!processedFiles.includes(result)) continue;
      await reencodeResult(result, bulkQuality, false);
    }
  }, 140);
}

function handlePerImageQualityInput(resultId, rawValue) {
  const result = processedFiles.find((r) => r.id === resultId);
  if (!result || result.type !== 'image') return;

  const quality = Math.max(10, Math.min(100, parseInt(rawValue, 10)));
  result.quality = quality;
  syncResultSliderUI(result, true);

  if (perImageTimers.has(resultId)) {
    clearTimeout(perImageTimers.get(resultId));
  }

  const timer = setTimeout(async () => {
    perImageTimers.delete(resultId);
    await reencodeResult(result, quality, true);
  }, 90);

  perImageTimers.set(resultId, timer);
}

function resetItemQuality(resultId) {
  const result = processedFiles.find((r) => r.id === resultId);
  if (!result || result.type !== 'image') return;

  if (perImageTimers.has(resultId)) {
    clearTimeout(perImageTimers.get(resultId));
    perImageTimers.delete(resultId);
  }

  result.quality = 100;
  syncResultSliderUI(result, true);
  reencodeResult(result, 100, true);
}

async function reencodeResult(result, quality, useCache) {
  const token = ++result.encodeToken;

  try {
    const encoded = await encodeImageAtQuality(result.original, {
      quality,
      baseQuality: result.baseQuality,
      targetBaseName: result.targetBaseName,
      originalMimeType: result.originalMimeType,
      useCache
    });

    // Ignore stale encode if slider moved again or item was removed
    if (token !== result.encodeToken || !processedFiles.includes(result)) {
      return;
    }

    result.processed = encoded.processed;
    result.newSize = encoded.newSize;
    result.outputMimeType = encoded.outputMimeType;
    result.baseQuality = encoded.baseQuality;
    result.quality = encoded.quality;

    updateResultItemDOM(result);
    updateResultsSummary();
  } catch (error) {
    console.error(`Error re-encoding ${result.original.name}:`, error);
    updateResultItemDOM(result);
  }
}

function getSizeDeltaInfo(originalSize, newSize) {
  if (originalSize <= 0) {
    return { text: 'Size unchanged', className: 'size-delta-neutral' };
  }
  const ratio = newSize / originalSize;
  if (ratio < 1) {
    return {
      text: `${((1 - ratio) * 100).toFixed(1)}% smaller`,
      className: 'size-delta-smaller'
    };
  }
  if (ratio > 1) {
    return {
      text: `${((ratio - 1) * 100).toFixed(1)}% larger`,
      className: 'size-delta-larger'
    };
  }
  return { text: 'Size unchanged', className: 'size-delta-neutral' };
}

function buildSizeInfoHTML(result) {
  if (result.note) {
    return `<div class="result-note">${escapeHtml(result.note)}</div>`;
  }
  const delta = getSizeDeltaInfo(result.size, result.newSize);
  return `${formatFileSize(result.size)} → ${formatFileSize(result.newSize)} <span class="${delta.className}">(${delta.text})</span>`;
}

function syncResultSliderUI(result, isRecalculating = false) {
  const item = resultsList.querySelector(`.result-item[data-result-id="${result.id}"]`);
  if (!item) return;

  const slider = item.querySelector('.quality-slider');
  const valueEl = item.querySelector('.result-quality-value');
  const resetBtn = item.querySelector('.btn-reset-item-quality');
  const sizeEl = item.querySelector('.result-size');

  if (slider && slider.value !== String(result.quality)) {
    slider.value = String(result.quality);
  }
  if (valueEl) {
    valueEl.textContent = `${result.quality}%`;
  }
  if (resetBtn) {
    resetBtn.style.display = result.quality < 100 ? 'inline-block' : 'none';
  }
  if (sizeEl) {
    sizeEl.classList.toggle('recalculating', isRecalculating);
  }
}

function updateResultItemDOM(result) {
  const item = resultsList.querySelector(`.result-item[data-result-id="${result.id}"]`);
  if (!item) return;

  const nameEl = item.querySelector('.result-name');
  const sizeEl = item.querySelector('.result-size');
  const thumbEl = item.querySelector('.result-thumbnail');

  if (nameEl) {
    nameEl.textContent = result.processed.name;
  }
  if (sizeEl) {
    sizeEl.innerHTML = buildSizeInfoHTML(result);
    sizeEl.classList.remove('recalculating');
  }
  if (thumbEl && result.type === 'image') {
    const thumbnailUrl = URL.createObjectURL(result.processed);
    thumbEl.onload = () => URL.revokeObjectURL(thumbnailUrl);
    thumbEl.src = thumbnailUrl;
  }

  syncResultSliderUI(result, false);
}

function updateResultsSummary() {
  if (processedFiles.length === 0) {
    resultsSummary.style.display = 'none';
    resultsSummary.innerHTML = '';
    return;
  }

  const totalOriginal = processedFiles.reduce((sum, r) => sum + r.size, 0);
  const totalNew = processedFiles.reduce((sum, r) => sum + r.newSize, 0);
  const delta = getSizeDeltaInfo(totalOriginal, totalNew);
  const countLabel = processedFiles.length === 1 ? '1 file' : `${processedFiles.length} files`;

  resultsSummary.style.display = 'flex';
  resultsSummary.innerHTML = `
    <span><strong>Total (${countLabel}):</strong> ${formatFileSize(totalOriginal)} → ${formatFileSize(totalNew)}</span>
    <span class="${delta.className}">${delta.text}</span>
  `;
}

function handleDragOver(e) {
  e.preventDefault();
  e.stopPropagation();
  dropZone.classList.add('dragover');
}

function handleDragLeave(e) {
  e.preventDefault();
  e.stopPropagation();
  dropZone.classList.remove('dragover');
}

async function handleDrop(e) {
  e.preventDefault();
  e.stopPropagation();
  dropZone.classList.remove('dragover');

  const items = e.dataTransfer.items;

  // Handle folder drops and file drops using DataTransferItem API
  if (items && items.length > 0) {
    const filePromises = [];
    const directFiles = [];

    for (let item of items) {
      if (item.webkitGetAsEntry) {
        const entry = item.webkitGetAsEntry();
        if (entry) {
          if (entry.isDirectory) {
            filePromises.push(scanEntry(entry));
          } else if (entry.isFile) {
            const filePromise = new Promise((resolve) => {
              entry.file((file) => {
                if (isSupportedFile(file)) {
                  directFiles.push(file);
                }
                resolve();
              });
            });
            filePromises.push(filePromise);
          }
        }
      } else {
        // Fallback for browsers without webkitGetAsEntry
        const file = item.getAsFile();
        if (file && isSupportedFile(file)) {
          directFiles.push(file);
        }
      }
    }

    await Promise.all(filePromises);
    if (directFiles.length > 0) {
      filesToProcess.push(...directFiles);
      updateFilesList();
      updateUI();

      // Auto-process files if option is enabled
      if (autoProcessCheckbox.checked) {
        await autoProcessFiles(directFiles);
      }
    }
  } else {
    // Fallback: use files from dataTransfer
    const files = Array.from(e.dataTransfer.files);
    await addFiles(files);
  }
}

function scanEntry(entry) {
  return new Promise(async (resolve) => {
    if (entry.isFile) {
      entry.file(async (file) => {
        if (isSupportedFile(file)) {
          filesToProcess.push(file);
          updateFilesList();
          updateUI();
          // Auto-process this file immediately if option is enabled
          if (autoProcessCheckbox.checked) {
            await autoProcessFiles([file]);
          }
        }
        resolve();
      });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      reader.readEntries(async (entries) => {
        await Promise.all(entries.map(scanEntry));
        resolve();
      });
    } else {
      resolve();
    }
  });
}

function handleFileSelect(e) {
  const files = Array.from(e.target.files);
  fileInput.value = '';
  if (files.length > 0) {
    addFiles(files);
  }
}

function isSupportedFile(file) {
  const type = file.type.toLowerCase();
  return imageTypes.includes(type) || videoTypes.includes(type) ||
         /\.(jpg|jpeg|png|gif|webp|mp4|webm|mov|avi)$/i.test(file.name);
}

async function addFiles(newFiles) {
  const validFiles = newFiles.filter(isSupportedFile);
  if (validFiles.length === 0) {
    alert('No supported files found. Please select images (JPG, PNG, GIF, WebP) or videos (MP4, WebM, MOV).');
    return;
  }

  filesToProcess.push(...validFiles);
  updateFilesList();
  updateUI();

  // Auto-process files as they are added if option is enabled
  if (autoProcessCheckbox.checked) {
    await autoProcessFiles(validFiles);
  }
}

function updateFilesList() {
  filesList.innerHTML = '';
  filesToProcess.forEach((file, index) => {
    const fileItem = createFileItem(file, index);
    filesList.appendChild(fileItem);
  });
}

function createFileItem(file, index) {
  const item = document.createElement('div');
  item.className = 'file-item';

  const isImage = imageTypes.includes(file.type.toLowerCase()) || /\.(jpg|jpeg|png|gif|webp)$/i.test(file.name);
  const icon = isImage ? '🖼️' : '🎥';
  const size = formatFileSize(file.size);

  // Create thumbnail for images
  let thumbnailHTML = '';
  if (isImage) {
    const thumbnailUrl = URL.createObjectURL(file);
    thumbnailHTML = `<img src="${thumbnailUrl}" alt="Thumbnail" class="file-thumbnail" onload="URL.revokeObjectURL(this.src)" />`;
  } else {
    thumbnailHTML = `<span class="file-icon">${icon}</span>`;
  }

  item.innerHTML = `
    <div class="file-info" onclick="showFileMetadata(${index}, 'original')" style="cursor: pointer;">
      ${thumbnailHTML}
      <div class="file-details">
        <div class="file-name">${escapeHtml(file.name)}</div>
        <div class="file-meta">${size} • ${escapeHtml(file.type || 'Unknown type')}</div>
      </div>
    </div>
    <button class="btn-remove" onclick="event.stopPropagation(); removeFile(${index})" title="Remove">×</button>
  `;

  return item;
}

function removeFile(index) {
  const [removedFile] = filesToProcess.splice(index, 1);
  if (removedFile) {
    clearCanvasCache(removedFile);
    const matchedResults = processedFiles.filter((pf) => pf.original === removedFile);
    matchedResults.forEach((result) => {
      if (perImageTimers.has(result.id)) {
        clearTimeout(perImageTimers.get(result.id));
        perImageTimers.delete(result.id);
      }
      const el = resultsList.querySelector(`.result-item[data-result-id="${result.id}"]`);
      if (el) el.remove();
    });
    processedFiles = processedFiles.filter((pf) => pf.original !== removedFile);
  }

  updateFilesList();
  updateResultsSummary();
  updateUI();
}

function updateUI() {
  if (filesToProcess.length > 0) {
    filesResultsSection.style.display = 'grid';
  } else {
    filesResultsSection.style.display = 'none';
  }

  // Controls are always visible now, but disable process button if no files
  processAllBtn.disabled = filesToProcess.length === 0;

  // Show/hide bulk download button
  if (processedFiles.length > 0) {
    bulkDownloadBtn.style.display = 'inline-flex';
  } else {
    bulkDownloadBtn.style.display = 'none';
  }

  const processedCount = filesToProcess.filter((file) =>
    processedFiles.some((pf) => pf.original === file)
  ).length;
  updateProgress(processedCount, filesToProcess.length);
}

function clearAll() {
  if (confirm('Clear all files?')) {
    if (bulkRecalcTimer) {
      clearTimeout(bulkRecalcTimer);
      bulkRecalcTimer = null;
    }
    bulkRecalcGeneration++;
    for (const timer of perImageTimers.values()) {
      clearTimeout(timer);
    }
    perImageTimers.clear();
    clearCanvasCache();

    filesToProcess = [];
    processedFiles = [];
    updateFilesList();
    resultsList.innerHTML = '';
    updateResultsSummary();
    updateUI();
  }
}

async function autoProcessFiles(files) {
  // Ensure results section is visible
  if (files.length > 0) {
    filesResultsSection.style.display = 'grid';
  }

  const shouldSanitize = sanitizeNamesCheckbox.checked;

  // Get current counts for sequential naming
  const currentImageCount = processedFiles.filter((f) => f.type === 'image').length;
  const currentVideoCount = processedFiles.filter((f) => f.type === 'video').length;

  let imageCount = currentImageCount;
  let videoCount = currentVideoCount;

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (!filesToProcess.includes(file)) continue;

    try {
      // Determine file type for sequential naming
      const type = file.type.toLowerCase();
      const isImage = imageTypes.includes(type) || /\.(jpg|jpeg|png|gif|webp)$/i.test(file.name);
      const isVideo = videoTypes.includes(type) || /\.(mp4|webm|mov|avi)$/i.test(file.name);

      let fileType = 'image';
      let fileIndex = 0;

      if (isImage) {
        imageCount++;
        fileIndex = imageCount;
        fileType = 'image';
      } else if (isVideo) {
        videoCount++;
        fileIndex = videoCount;
        fileType = 'video';
      }

      const processed = await processFile(file, shouldSanitize, fileType, fileIndex, bulkQuality);
      if (!filesToProcess.includes(file)) continue;

      processed.id = nextResultId++;
      processed.encodeToken = 0;
      processedFiles.push(processed);
      addResultItem(processed);
      updateResultsSummary();
      updateUI();
    } catch (error) {
      console.error(`Error processing ${file.name}:`, error);
      addErrorItem(file, error.message);
    }
  }
}

async function processAllFiles() {
  if (filesToProcess.length === 0) return;

  // Process all unprocessed files
  const unprocessedFiles = filesToProcess.filter((file) => {
    return !processedFiles.some((pf) => pf.original === file);
  });

  if (unprocessedFiles.length === 0) {
    return;
  }

  await autoProcessFiles(unprocessedFiles);
}

function updateProgress(current, total) {
  const percent = total > 0 ? (current / total) * 100 : 0;
  progressFill.style.width = `${percent}%`;
  progressText.textContent = `${current} / ${total} files processed`;
}

function sanitizeFileName(fileName, fileType, index) {
  // Get file extension from original filename
  const lastDot = fileName.lastIndexOf('.');
  const extension = lastDot > 0 ? fileName.substring(lastDot) : '';

  // Determine base name based on file type
  const baseName = fileType === 'image' ? 'image' : 'video';

  // Return sequential name: image1.jpg, image2.png, video1.mp4, etc.
  return `${baseName}${index}${extension}`;
}

async function processFile(file, shouldSanitize = false, fileType = 'image', fileIndex = 1, quality = 100) {
  const type = file.type.toLowerCase();

  if (imageTypes.includes(type) || /\.(jpg|jpeg|png|gif|webp)$/i.test(file.name)) {
    return await processImage(file, shouldSanitize, fileType, fileIndex, quality);
  } else if (videoTypes.includes(type) || /\.(mp4|webm|mov|avi)$/i.test(file.name)) {
    return await processVideo(file, shouldSanitize, fileType, fileIndex);
  } else {
    throw new Error('Unsupported file type');
  }
}

async function processImage(file, shouldSanitize = false, fileType = 'image', fileIndex = 1, quality = 100) {
  const originalMimeType = getNormalizedImageMimeType(file);
  const targetBaseName = shouldSanitize
    ? sanitizeFileName(file.name, fileType, fileIndex)
    : file.name;

  const encoded = await encodeImageAtQuality(file, {
    quality,
    baseQuality: null,
    targetBaseName,
    originalMimeType,
    useCache: false
  });

  return {
    original: file,
    processed: encoded.processed,
    type: 'image',
    size: file.size,
    newSize: encoded.newSize,
    quality: encoded.quality,
    baseQuality: encoded.baseQuality,
    originalMimeType,
    outputMimeType: encoded.outputMimeType,
    targetBaseName
  };
}

async function processVideo(file, shouldSanitize = false, fileType = 'video', fileIndex = 1) {
  // Video metadata removal is complex and typically requires server-side processing
  // or specialized libraries. For client-side, we'll provide the file with a note.
  let fileName = file.name;
  if (shouldSanitize) {
    fileName = sanitizeFileName(file.name, fileType, fileIndex);
  }

  const processedFile = new File([file], fileName, {
    type: file.type,
    lastModified: Date.now()
  });

  return {
    original: file,
    processed: processedFile,
    type: 'video',
    size: file.size,
    newSize: file.size,
    note: 'Note: Full video metadata removal requires specialized tools. This file may still contain metadata. For complete removal, consider using tools like ExifTool or ffmpeg.'
  };
}

function addResultItem(result) {
  const item = document.createElement('div');
  const isImage = result.type === 'image';
  item.className = isImage ? 'result-item has-quality' : 'result-item';
  item.dataset.resultId = String(result.id);

  const icon = isImage ? '🖼️' : '🎥';
  const sizeBlockHTML = result.note
    ? `<div class="result-note">${escapeHtml(result.note)}</div>`
    : `<div class="result-size">${buildSizeInfoHTML(result)}</div>`;

  // Create thumbnail for processed images
  let thumbnailHTML = '';
  if (isImage) {
    const thumbnailUrl = URL.createObjectURL(result.processed);
    thumbnailHTML = `<img src="${thumbnailUrl}" alt="Thumbnail" class="result-thumbnail" onload="URL.revokeObjectURL(this.src)" />`;
  } else {
    thumbnailHTML = `<span class="file-icon result-icon">${icon}</span>`;
  }

  const qualityRowHTML = isImage
    ? `
      <div class="result-quality" onclick="event.stopPropagation()">
        <span class="result-quality-label">Quality</span>
        <input
          type="range"
          class="quality-slider"
          min="10"
          max="100"
          step="1"
          value="${result.quality}"
          aria-label="Image quality for ${escapeHtml(result.processed.name)}"
          oninput="handlePerImageQualityInput(${result.id}, this.value)"
        />
        <span class="result-quality-value">${result.quality}%</span>
        <button
          type="button"
          class="btn-reset-quality btn-reset-item-quality"
          style="display: ${result.quality < 100 ? 'inline-block' : 'none'};"
          onclick="resetItemQuality(${result.id})"
          title="Reset to 100%"
        >Reset</button>
      </div>
    `
    : '';

  item.innerHTML = `
    <div class="result-main">
      <div class="result-info" onclick="showProcessedMetadata(${result.id})" style="cursor: pointer;">
        ${thumbnailHTML}
        <div class="result-details">
          <div class="result-name">${escapeHtml(result.processed.name)}</div>
          ${sizeBlockHTML}
        </div>
      </div>
      <button class="btn-download" onclick="event.stopPropagation(); downloadFile(${result.id})" title="Download">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="7 10 12 15 17 10"/>
          <line x1="12" y1="15" x2="12" y2="3"/>
        </svg>
        Download
      </button>
    </div>
    ${qualityRowHTML}
  `;

  resultsList.appendChild(item);
}

function addErrorItem(file, error) {
  const item = document.createElement('div');
  item.className = 'result-item error';

  item.innerHTML = `
    <div class="result-info">
      <span class="result-icon">❌</span>
      <div class="result-details">
        <div class="result-name">${escapeHtml(file.name)}</div>
        <div class="result-error">Error: ${escapeHtml(error)}</div>
      </div>
    </div>
  `;

  resultsList.appendChild(item);
}

function downloadFile(resultId) {
  const result = processedFiles.find((r) => r.id === resultId);
  if (!result) return;

  const url = URL.createObjectURL(result.processed);
  const a = document.createElement('a');
  a.href = url;
  a.download = result.processed.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

async function downloadAllFiles() {
  if (processedFiles.length === 0) return;

  // Create a zip-like download by triggering multiple downloads
  // Note: Browsers may block multiple simultaneous downloads
  // We'll add a small delay between each download
  for (let i = 0; i < processedFiles.length; i++) {
    const result = processedFiles[i];
    const url = URL.createObjectURL(result.processed);
    const a = document.createElement('a');
    a.href = url;
    a.download = result.processed.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    // Small delay to prevent browser from blocking multiple downloads
    if (i < processedFiles.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    URL.revokeObjectURL(url);
  }
}

function formatFileSize(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

// Metadata display functions
async function showFileMetadata(index, type) {
  const file = filesToProcess[index];
  if (!file) return;

  const modal = document.getElementById('metadataModal');
  const modalTitle = document.getElementById('modalTitle');
  const modalContent = document.getElementById('metadataContent');

  modalTitle.textContent = `Metadata: ${file.name}`;
  modalContent.innerHTML = '<div class="loading">Loading metadata...</div>';
  modal.style.display = 'flex';

  const isImage = imageTypes.includes(file.type.toLowerCase()) || /\.(jpg|jpeg|png|gif|webp)$/i.test(file.name);

  if (isImage) {
    await readImageMetadata(file, modalContent);
  } else {
    modalContent.innerHTML = '<div class="metadata-info"><p>Video metadata reading is not supported in the browser. Video files may contain metadata that requires specialized tools to remove.</p></div>';
  }
}

async function showProcessedMetadata(resultId) {
  const result = processedFiles.find((r) => r.id === resultId);
  if (!result) return;

  const modal = document.getElementById('metadataModal');
  const modalTitle = document.getElementById('modalTitle');
  const modalContent = document.getElementById('metadataContent');

  modalTitle.textContent = `Metadata: ${result.processed.name}`;
  modalContent.innerHTML = '<div class="loading">Checking metadata...</div>';
  modal.style.display = 'flex';

  if (result.type === 'image') {
    await readImageMetadata(result.processed, modalContent, true);
  } else {
    modalContent.innerHTML = '<div class="metadata-info"><p>✓ Video file processed. Note: Full video metadata removal requires specialized tools.</p></div>';
  }
}

async function readImageMetadata(file, container, isProcessed = false) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = function(e) {
      const image = new Image();
      image.onload = function() {
        try {
          EXIF.getData(image, function() {
            const allMetaData = EXIF.getAllTags(this);

            // Add image dimensions from the actual image element (these always exist)
            if (!allMetaData.ImageWidth) {
              allMetaData.ImageWidth = image.width;
            }
            if (!allMetaData.ImageHeight) {
              allMetaData.ImageHeight = image.height;
            }

            if (isProcessed) {
              // Show remaining metadata for processed files
              if (Object.keys(allMetaData).length === 0) {
                container.innerHTML = `
                  <div class="metadata-info">
                    <h3>Processed File Metadata</h3>
                    <p>No EXIF metadata found in this processed image.</p>
                    ${formatMetadata(allMetaData)}
                  </div>
                `;
              } else {
                container.innerHTML = `
                  <div class="metadata-info">
                    <h3>Processed File Metadata</h3>
                    <p>Remaining metadata in processed image:</p>
                    ${formatMetadata(allMetaData)}
                  </div>
                `;
              }
            } else {
              // Show original metadata
              if (Object.keys(allMetaData).length === 0) {
                container.innerHTML = `
                  <div class="metadata-info">
                    <h3>Original File Metadata</h3>
                    <p>No EXIF metadata found in this image.</p>
                    ${formatMetadata(allMetaData)}
                  </div>
                `;
              } else {
                container.innerHTML = `
                  <div class="metadata-info">
                    <h3>Original File Metadata</h3>
                    <p>Metadata found in original image:</p>
                    ${formatMetadata(allMetaData)}
                  </div>
                `;
              }
            }
            resolve();
          });
        } catch (error) {
          container.innerHTML = `
            <div class="metadata-info error">
              <h3>Error Reading Metadata</h3>
              <p>Could not read metadata from this file: ${escapeHtml(error.message)}</p>
            </div>
          `;
          resolve();
        }
      };
      image.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function formatMetadata(metadata) {
  const sections = {
    'Camera Info': ['Make', 'Model', 'Software', 'DateTime', 'DateTimeOriginal'],
    'Image Properties': ['ImageWidth', 'ImageHeight', 'Orientation', 'ColorSpace', 'XResolution', 'YResolution', 'PixelXDimension', 'PixelYDimension'],
    'Location': ['GPSLatitude', 'GPSLongitude', 'GPSAltitude', 'GPSLatitudeRef', 'GPSLongitudeRef'],
    'Camera Settings': ['ExposureTime', 'FNumber', 'ISO', 'Flash', 'FocalLength', 'WhiteBalance'],
    'Other': []
  };

  let html = '<div class="metadata-sections">';

  // Check for GPS coordinates to create map link
  const hasGPS = metadata.GPSLatitude && metadata.GPSLongitude;
  let gpsLink = '';
  if (hasGPS) {
    const lat = metadata.GPSLatitude;
    const lon = metadata.GPSLongitude;
    const latRef = metadata.GPSLatitudeRef || 'N';
    const lonRef = metadata.GPSLongitudeRef || 'E';

    // Convert to decimal if needed (EXIF sometimes stores as degrees/minutes/seconds)
    let latDecimal = lat;
    let lonDecimal = lon;

    if (Array.isArray(lat) && lat.length === 3) {
      // Convert DMS to decimal
      latDecimal = lat[0] + lat[1] / 60 + lat[2] / 3600;
      if (latRef === 'S') latDecimal = -latDecimal;
    } else if (typeof lat === 'number') {
      if (latRef === 'S') latDecimal = -lat;
    }

    if (Array.isArray(lon) && lon.length === 3) {
      lonDecimal = lon[0] + lon[1] / 60 + lon[2] / 3600;
      if (lonRef === 'W') lonDecimal = -lonDecimal;
    } else if (typeof lon === 'number') {
      if (lonRef === 'W') lonDecimal = -lon;
    }

    const mapsUrl = `https://www.google.com/maps?q=${latDecimal},${lonDecimal}`;
    gpsLink = `<a href="${mapsUrl}" target="_blank" class="gps-link" title="Open in Google Maps">📍 View on Google Maps <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="display: inline-block; vertical-align: middle; margin-left: 4px;"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></a>`;
  }

  for (const [sectionName, keys] of Object.entries(sections)) {
    const sectionData = {};
    const otherKeys = [];

    for (const key in metadata) {
      if (keys.includes(key)) {
        sectionData[key] = metadata[key];
      } else if (!Object.values(sections).flat().includes(key)) {
        otherKeys.push(key);
      }
    }

    if (sectionName === 'Other') {
      otherKeys.forEach((key) => {
        sectionData[key] = metadata[key];
      });
    }

    if (Object.keys(sectionData).length > 0) {
      if (sectionName === 'Location' && gpsLink) {
        html += `<div class="metadata-section"><div class="section-header-with-link"><h4>${sectionName}</h4>${gpsLink}</div>`;
      } else {
        html += `<div class="metadata-section"><h4>${sectionName}</h4>`;
      }
      html += '<table class="metadata-table">';
      for (const [key, value] of Object.entries(sectionData)) {
        html += `<tr><td class="metadata-key">${escapeHtml(key)}</td><td class="metadata-value">${escapeHtml(formatMetadataValue(key, value, metadata))}</td></tr>`;
      }
      html += '</table></div>';
    }
  }

  html += '</div>';
  return html;
}

function formatMetadataValue(key, value, allMetadata = {}) {
  if (value === null || value === undefined) return 'N/A';

  // Handle GPS coordinates specially
  if (key === 'GPSLatitude' || key === 'GPSLongitude') {
    if (Array.isArray(value) && value.length === 3) {
      // Degrees, minutes, seconds format
      return `${value[0]}° ${value[1]}' ${value[2]}"`;
    }
  }

  if (Array.isArray(value)) {
    return value.map((v) => formatMetadataValue(key, v, allMetadata)).join(', ');
  }
  if (typeof value === 'object') {
    return JSON.stringify(value);
  }

  // Format resolution/DPI
  if (key === 'XResolution' || key === 'YResolution') {
    if (typeof value === 'number') {
      return `${value} DPI`;
    }
  }

  // Format dimensions
  if (key === 'ImageWidth' || key === 'ImageHeight' || key === 'PixelXDimension' || key === 'PixelYDimension') {
    return `${value} pixels`;
  }

  return String(value);
}

function closeMetadataModal() {
  const modal = document.getElementById('metadataModal');
  modal.style.display = 'none';
}

// Close modal when clicking outside
window.onclick = function(event) {
  const modal = document.getElementById('metadataModal');
  if (event.target === modal) {
    closeMetadataModal();
  }
};

// Make functions available globally for onclick/oninput handlers
window.removeFile = removeFile;
window.downloadFile = downloadFile;
window.showFileMetadata = showFileMetadata;
window.showProcessedMetadata = showProcessedMetadata;
window.closeMetadataModal = closeMetadataModal;
window.handlePerImageQualityInput = handlePerImageQualityInput;
window.resetItemQuality = resetItemQuality;
