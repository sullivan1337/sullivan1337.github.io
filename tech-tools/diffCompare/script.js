/**
 * JSON / Text Diff Compare — Zero-Dependency Smart Diff Engine & UI
 *
 * Features:
 *   - Patience-anchored Myers LCS line diff (keeps shifted blocks anchored cleanly)
 *   - Smart intra-hunk similarity pairing (avoids mashing unrelated lines together)
 *   - Moved block & single-line detection (distinguishes relocations from edits)
 *   - Word + intra-token substring highlighting (zooms into long URLs/JWTs/UUIDs)
 *   - Zero horizontal scroll in both Unified (Git) and Split views (table-layout: fixed + wrap)
 *   - Optional CRLF normalization, whitespace/case ignore, and pasted line-number stripping
 */
(function (root) {
  "use strict";

  // =========================================================================
  // Core Diff Engine (pure functions — exported on window.DiffEngine)
  // =========================================================================

  function normalizeNewlines(str) {
    return String(str == null ? "" : str).replace(/\r\n?/g, "\n");
  }

  function stripLeadingLineNumber(line) {
    // Strips common pasted prefixes: "12: code", "12 | code", "12\tcode", "  12   code"
    return line.replace(/^\s*\d{1,6}(?:\s*[:|]\s?|\t|\s{2,})/, "");
  }

  function normalizeLineForCompare(line, opts) {
    const o = opts || {};
    let out = line;
    if (o.stripLineNums) {
      out = stripLeadingLineNumber(out);
    }
    if (o.ignoreSpace) {
      out = out.trim().replace(/[ \t]+/g, " ");
    }
    if (o.ignoreCase) {
      out = out.toLowerCase();
    }
    return out;
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isTrivialLine(trimmed) {
    return trimmed.length < 4 || /^[\s{}()[\],;:'"`]+$/.test(trimmed);
  }

  // Fast Patience LIS on matched unique line index pairs [{ oldIdx, newIdx }]
  function computePatienceAnchors(oldArr, oLo, oHi, newArr, nLo, nHi) {
    const oldCounts = new Map();
    const newCounts = new Map();

    for (let i = oLo; i < oHi; i++) {
      const k = oldArr[i];
      if (k === "") continue;
      oldCounts.set(k, (oldCounts.get(k) || 0) + 1);
    }
    for (let j = nLo; j < nHi; j++) {
      const k = newArr[j];
      if (k === "") continue;
      newCounts.set(k, (newCounts.get(k) || 0) + 1);
    }

    const newPos = new Map();
    for (let j = nLo; j < nHi; j++) {
      const k = newArr[j];
      if (newCounts.get(k) === 1 && oldCounts.get(k) === 1) {
        newPos.set(k, j);
      }
    }

    const pairs = [];
    for (let i = oLo; i < oHi; i++) {
      const k = oldArr[i];
      if (newPos.has(k)) {
        pairs.push({ oldIdx: i, newIdx: newPos.get(k) });
      }
    }
    if (pairs.length === 0) return [];

    // Longest Increasing Subsequence on newIdx
    const tails = []; // indices into `pairs`
    const prev = new Int32Array(pairs.length).fill(-1);

    for (let i = 0; i < pairs.length; i++) {
      const val = pairs[i].newIdx;
      let lo = 0;
      let hi = tails.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pairs[tails[mid]].newIdx < val) lo = mid + 1;
        else hi = mid;
      }
      if (lo > 0) prev[i] = tails[lo - 1];
      tails[lo] = i;
    }

    const lis = [];
    for (let k = tails[tails.length - 1]; k !== -1; k = prev[k]) {
      lis.push(pairs[k]);
    }
    lis.reverse();
    return lis;
  }

  // Myers shortest edit script for arrays a[0..n) and b[0..m)
  function myersDiff(a, b, maxD) {
    const n = a.length;
    const m = b.length;
    if (n === 0 && m === 0) return [];
    if (n === 0) return b.map((_, j) => ({ type: "insert", newIdx: j }));
    if (m === 0) return a.map((_, i) => ({ type: "delete", oldIdx: i }));

    const max = n + m;
    const limit = typeof maxD === "number" ? Math.min(max, maxD) : Math.min(max, 1800);
    const offset = limit;
    const v = new Int32Array(2 * limit + 1);
    const trace = [];

    for (let d = 0; d <= limit; d++) {
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x;
        if (k === -d || (k !== d && v[k - 1 + offset] < v[k + 1 + offset])) {
          x = v[k + 1 + offset]; // move down (insert)
        } else {
          x = v[k - 1 + offset] + 1; // move right (delete)
        }
        let y = x - k;
        while (x < n && y < m && a[x] === b[y]) {
          x++;
          y++;
        }
        v[k + offset] = x;
        if (x >= n && y >= m) {
          // Backtrack shortest edit path
          const ops = [];
          let bx = n;
          let by = m;
          for (let td = d; td >= 0; td--) {
            const tv = trace[td];
            const tk = bx - by;
            let prevK;
            if (tk === -td || (tk !== td && tv[tk - 1 + offset] < tv[tk + 1 + offset])) {
              prevK = tk + 1;
            } else {
              prevK = tk - 1;
            }
            const prevX = tv[prevK + offset];
            const prevY = prevX - prevK;

            while (bx > prevX && by > prevY) {
              bx--;
              by--;
              ops.push({ type: "equal", oldIdx: bx, newIdx: by });
            }
            if (td > 0) {
              if (bx === prevX) {
                by--;
                ops.push({ type: "insert", newIdx: by });
              } else {
                bx--;
                ops.push({ type: "delete", oldIdx: bx });
              }
            }
          }
          ops.reverse();
          return ops;
        }
      }
    }

    // Safe fallback for extremely large, completely unrelated slices
    const fallback = [];
    for (let i = 0; i < n; i++) fallback.push({ type: "delete", oldIdx: i });
    for (let j = 0; j < m; j++) fallback.push({ type: "insert", newIdx: j });
    return fallback;
  }

  // Recursive Patience-anchored Myers diff returning [{ type, oldIdx?, newIdx? }]
  function diffLinesPatience(oldArr, newArr) {
    const result = [];

    function recurse(oLo, oHi, nLo, nHi) {
      // Trim matching prefix
      while (oLo < oHi && nLo < nHi && oldArr[oLo] === newArr[nLo]) {
        result.push({ type: "equal", oldIdx: oLo, newIdx: nLo });
        oLo++;
        nLo++;
      }

      // Trim matching suffix (collected in reverse)
      const suffix = [];
      while (oLo < oHi && nLo < nHi && oldArr[oHi - 1] === newArr[nHi - 1]) {
        oHi--;
        nHi--;
        suffix.push({ type: "equal", oldIdx: oHi, newIdx: nHi });
      }

      if (oLo === oHi) {
        for (let j = nLo; j < nHi; j++) result.push({ type: "insert", newIdx: j });
      } else if (nLo === nHi) {
        for (let i = oLo; i < oHi; i++) result.push({ type: "delete", oldIdx: i });
      } else {
        const anchors = computePatienceAnchors(oldArr, oLo, oHi, newArr, nLo, nHi);
        if (anchors.length > 0) {
          let curO = oLo;
          let curN = nLo;
          for (let a = 0; a < anchors.length; a++) {
            const anchor = anchors[a];
            recurse(curO, anchor.oldIdx, curN, anchor.newIdx);
            result.push({ type: "equal", oldIdx: anchor.oldIdx, newIdx: anchor.newIdx });
            curO = anchor.oldIdx + 1;
            curN = anchor.newIdx + 1;
          }
          recurse(curO, oHi, curN, nHi);
        } else {
          const subOps = myersDiff(oldArr.slice(oLo, oHi), newArr.slice(nLo, nHi));
          for (let s = 0; s < subOps.length; s++) {
            const op = subOps[s];
            if (op.type === "equal") {
              result.push({ type: "equal", oldIdx: oLo + op.oldIdx, newIdx: nLo + op.newIdx });
            } else if (op.type === "delete") {
              result.push({ type: "delete", oldIdx: oLo + op.oldIdx });
            } else {
              result.push({ type: "insert", newIdx: nLo + op.newIdx });
            }
          }
        }
      }

      for (let k = suffix.length - 1; k >= 0; k--) {
        result.push(suffix[k]);
      }
    }

    recurse(0, oldArr.length, 0, newArr.length);
    return result;
  }

  // Bigram Dice coefficient similarity in [0, 1]
  function lineSimilarity(a, b) {
    if (a === b) return 1;
    const sa = a.trim();
    const sb = b.trim();
    if (sa === sb) return 0.99;
    if (!sa || !sb) return 0;

    // For very short strings, compare characters directly
    if (sa.length < 3 || sb.length < 3) {
      let matches = 0;
      const used = new Set();
      for (let i = 0; i < sa.length; i++) {
        const idx = sb.indexOf(sa[i]);
        if (idx !== -1 && !used.has(idx)) {
          used.add(idx);
          matches++;
        }
      }
      return (2 * matches) / (sa.length + sb.length);
    }

    const bigramsA = new Map();
    for (let i = 0; i < sa.length - 1; i++) {
      const bg = sa.slice(i, i + 2);
      bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
    }
    let intersection = 0;
    for (let j = 0; j < sb.length - 1; j++) {
      const bg = sb.slice(j, j + 2);
      const count = bigramsA.get(bg) || 0;
      if (count > 0) {
        intersection++;
        bigramsA.set(bg, count - 1);
      }
    }
    return (2 * intersection) / ((sa.length - 1) + (sb.length - 1));
  }

  // Refine a pair of long adjacent changed tokens by trimming common prefix/suffix
  function refineTokenPair(oldTok, newTok) {
    const minLen = Math.min(oldTok.length, newTok.length);
    let prefix = 0;
    while (prefix < minLen && oldTok[prefix] === newTok[prefix]) prefix++;
    let suffix = 0;
    while (
      suffix < minLen - prefix &&
      oldTok[oldTok.length - 1 - suffix] === newTok[newTok.length - 1 - suffix]
    ) {
      suffix++;
    }
    if (prefix >= 3 || suffix >= 3) {
      return {
        prefix: oldTok.slice(0, prefix),
        oldMid: oldTok.slice(prefix, oldTok.length - suffix),
        newMid: newTok.slice(prefix, newTok.length - suffix),
        suffix: suffix > 0 ? oldTok.slice(oldTok.length - suffix) : ""
      };
    }
    return null;
  }

  // Word + intra-token HTML highlighter (always escapes HTML!)
  function computeInlineDiff(oldText, newText) {
    if (oldText === newText) {
      const esc = escapeHtml(oldText);
      return { oldHtml: esc, newHtml: esc };
    }
    const tokenRe = /\s+|[A-Za-z0-9_]+|[^\sA-Za-z0-9_]/g;
    const oldTokens = oldText.match(tokenRe) || [];
    const newTokens = newText.match(tokenRe) || [];

    // Guard against huge minified lines blowing up token diff
    if (oldTokens.length + newTokens.length > 600) {
      const refined = refineTokenPair(oldText, newText);
      if (refined) {
        return {
          oldHtml:
            escapeHtml(refined.prefix) +
            (refined.oldMid ? '<mark class="tok-del">' + escapeHtml(refined.oldMid) + "</mark>" : "") +
            escapeHtml(refined.suffix),
          newHtml:
            escapeHtml(refined.prefix) +
            (refined.newMid ? '<mark class="tok-add">' + escapeHtml(refined.newMid) + "</mark>" : "") +
            escapeHtml(refined.suffix)
        };
      }
      return {
        oldHtml: '<mark class="tok-del">' + escapeHtml(oldText) + "</mark>",
        newHtml: '<mark class="tok-add">' + escapeHtml(newText) + "</mark>"
      };
    }

    const tokenOps = myersDiff(oldTokens, newTokens, 400);
    let oldHtml = "";
    let newHtml = "";

    for (let i = 0; i < tokenOps.length; i++) {
      // Collect adjacent delete+insert run
      if (tokenOps[i].type === "delete") {
        let delEnd = i;
        while (delEnd < tokenOps.length && tokenOps[delEnd].type === "delete") delEnd++;
        let insEnd = delEnd;
        while (insEnd < tokenOps.length && tokenOps[insEnd].type === "insert") insEnd++;

        const delStr = tokenOps.slice(i, delEnd).map((o) => oldTokens[o.oldIdx]).join("");
        const insStr = tokenOps.slice(delEnd, insEnd).map((o) => newTokens[o.newIdx]).join("");

        if (insEnd > delEnd && (delStr.length >= 16 || insStr.length >= 16)) {
          const refined = refineTokenPair(delStr, insStr);
          if (refined) {
            oldHtml +=
              escapeHtml(refined.prefix) +
              (refined.oldMid ? '<mark class="tok-del">' + escapeHtml(refined.oldMid) + "</mark>" : "") +
              escapeHtml(refined.suffix);
            newHtml +=
              escapeHtml(refined.prefix) +
              (refined.newMid ? '<mark class="tok-add">' + escapeHtml(refined.newMid) + "</mark>" : "") +
              escapeHtml(refined.suffix);
            i = insEnd - 1;
            continue;
          }
        }

        if (delStr) oldHtml += '<mark class="tok-del">' + escapeHtml(delStr) + "</mark>";
        if (insStr) newHtml += '<mark class="tok-add">' + escapeHtml(insStr) + "</mark>";
        i = insEnd - 1;
      } else if (tokenOps[i].type === "insert") {
        const insStr = newTokens[tokenOps[i].newIdx];
        newHtml += '<mark class="tok-add">' + escapeHtml(insStr) + "</mark>";
      } else {
        const eq = escapeHtml(oldTokens[tokenOps[i].oldIdx]);
        oldHtml += eq;
        newHtml += eq;
      }
    }

    return { oldHtml, newHtml };
  }

  // Smart monotonic DP alignment pairing similar removed & added lines inside a hunk
  function pairHunkLines(removedIdxs, addedIdxs, rawOld, rawNew, normOld, normNew) {
    const M = removedIdxs.length;
    const N = addedIdxs.length;
    const THRESHOLD = 0.4;

    if (M === 0) return addedIdxs.map((j) => ({ type: "insert", newIdx: j }));
    if (N === 0) return removedIdxs.map((i) => ({ type: "delete", oldIdx: i }));

    // Skip DP for huge blocks to stay instantaneous
    if (M * N > 2500) {
      return [
        ...removedIdxs.map((i) => ({ type: "delete", oldIdx: i })),
        ...addedIdxs.map((j) => ({ type: "insert", newIdx: j }))
      ];
    }

    const sim = Array.from({ length: M }, (_, r) =>
      Array.from({ length: N }, (_, c) => lineSimilarity(normOld[removedIdxs[r]], normNew[addedIdxs[c]]))
    );

    // DP maximizes total similarity bonus of valid paired lines (>= THRESHOLD)
    const dp = Array.from({ length: M + 1 }, () => new Float64Array(N + 1));
    const choice = Array.from({ length: M + 1 }, () => new Uint8Array(N + 1)); // 1=pair, 2=del, 3=ins

    for (let r = M - 1; r >= 0; r--) {
      for (let c = N - 1; c >= 0; c--) {
        let best = dp[r + 1][c];
        let ch = 2; // delete
        if (dp[r][c + 1] > best) {
          best = dp[r][c + 1];
          ch = 3; // insert
        }
        const s = sim[r][c];
        if (s >= THRESHOLD) {
          const score = dp[r + 1][c + 1] + s + 0.01;
          if (score > best) {
            best = score;
            ch = 1; // pair
          }
        }
        dp[r][c] = best;
        choice[r][c] = ch;
      }
    }

    const paired = [];
    let r = 0;
    let c = 0;
    while (r < M && c < N) {
      const ch = choice[r][c];
      if (ch === 1) {
        const oldIdx = removedIdxs[r];
        const newIdx = addedIdxs[c];
        if (normOld[oldIdx] === normNew[newIdx]) {
          paired.push({ type: "equal", oldIdx, newIdx });
        } else {
          paired.push({
            type: "modify",
            oldIdx,
            newIdx,
            inlineDiff: computeInlineDiff(rawOld[oldIdx], rawNew[newIdx])
          });
        }
        r++;
        c++;
      } else if (ch === 2) {
        paired.push({ type: "delete", oldIdx: removedIdxs[r] });
        r++;
      } else {
        paired.push({ type: "insert", newIdx: addedIdxs[c] });
        c++;
      }
    }
    while (r < M) paired.push({ type: "delete", oldIdx: removedIdxs[r++] });
    while (c < N) paired.push({ type: "insert", newIdx: addedIdxs[c++] });
    return paired;
  }

  // Detect relocated identical blocks (>=2 lines) and non-trivial single lines
  function detectMovedLines(ops, normOld, normNew) {
    const out = ops.map((op) => Object.assign({}, op));

    // Pass 1: contiguous multi-line runs of pure deletes matched against pure inserts
    const delIndices = [];
    const insIndices = [];
    for (let i = 0; i < out.length; i++) {
      if (out[i].type === "delete") delIndices.push(i);
      else if (out[i].type === "insert") insIndices.push(i);
    }

    // Build contiguous runs (contiguous in op-array AND line index)
    function buildRuns(posList, lineKey) {
      const runs = [];
      let start = 0;
      while (start < posList.length) {
        let end = start + 1;
        while (
          end < posList.length &&
          out[posList[end]][lineKey] === out[posList[end - 1]][lineKey] + 1 &&
          posList[end] === posList[end - 1] + 1
        ) {
          end++;
        }
        runs.push(posList.slice(start, end));
        start = end;
      }
      return runs;
    }

    const delRuns = buildRuns(delIndices, "oldIdx");
    const insRuns = buildRuns(insIndices, "newIdx");
    const usedOps = new Set();

    // Match longest contiguous sub-blocks first (length >= 2)
    for (const dRun of delRuns) {
      for (const iRun of insRuns) {
        let d = 0;
        while (d < dRun.length) {
          if (usedOps.has(dRun[d])) {
            d++;
            continue;
          }
          let bestLen = 0;
          let bestInsStart = -1;

          for (let j = 0; j < iRun.length; j++) {
            if (usedOps.has(iRun[j])) continue;
            let len = 0;
            while (
              d + len < dRun.length &&
              j + len < iRun.length &&
              !usedOps.has(dRun[d + len]) &&
              !usedOps.has(iRun[j + len]) &&
              normOld[out[dRun[d + len]].oldIdx] === normNew[out[iRun[j + len]].newIdx]
            ) {
              len++;
            }
            if (len >= 2 && len > bestLen) {
              // Ensure block has at least one non-trivial line
              let hasContent = false;
              for (let k = 0; k < len; k++) {
                if (!isTrivialLine(normOld[out[dRun[d + k]].oldIdx].trim())) {
                  hasContent = true;
                  break;
                }
              }
              if (hasContent) {
                bestLen = len;
                bestInsStart = j;
              }
            }
          }

          if (bestLen >= 2) {
            for (let k = 0; k < bestLen; k++) {
              const dOpPos = dRun[d + k];
              const iOpPos = iRun[bestInsStart + k];
              const dLine = out[dOpPos].oldIdx + 1;
              const iLine = out[iOpPos].newIdx + 1;
              out[dOpPos].type = "move-out";
              out[dOpPos].movedToNewLine = iLine;
              out[iOpPos].type = "move-in";
              out[iOpPos].movedFromOldLine = dLine;
              usedOps.add(dOpPos);
              usedOps.add(iOpPos);
            }
            d += bestLen;
          } else {
            d++;
          }
        }
      }
    }

    // Pass 2: remaining single non-trivial exact line matches
    const insMap = new Map();
    for (let i = 0; i < out.length; i++) {
      if (out[i].type === "insert" && !usedOps.has(i)) {
        const key = normNew[out[i].newIdx].trim();
        if (!isTrivialLine(key)) {
          if (!insMap.has(key)) insMap.set(key, []);
          insMap.get(key).push(i);
        }
      }
    }

    for (let i = 0; i < out.length; i++) {
      if (out[i].type === "delete" && !usedOps.has(i)) {
        const key = normOld[out[i].oldIdx].trim();
        if (!isTrivialLine(key) && insMap.has(key)) {
          const queue = insMap.get(key);
          if (queue.length > 0) {
            const matchPos = queue.shift();
            out[i].type = "move-out";
            out[i].movedToNewLine = out[matchPos].newIdx + 1;
            out[matchPos].type = "move-in";
            out[matchPos].movedFromOldLine = out[i].oldIdx + 1;
            usedOps.add(i);
            usedOps.add(matchPos);
          }
        }
      }
    }

    return out;
  }

  // Main entry point: compute structured diff + stats
  function computeDiff(text1, text2, opts) {
    const options = Object.assign(
      { ignoreSpace: false, ignoreCase: false, stripLineNums: false },
      opts || {}
    );

    const normText1 = normalizeNewlines(text1);
    const normText2 = normalizeNewlines(text2);
    const hadCrlfDiff =
      (String(text1 || "").includes("\r") !== String(text2 || "").includes("\r")) &&
      normText1 === normText2;

    if (normText1 === "" && normText2 === "") {
      return {
        empty: true,
        identical: true,
        exactMatch: true,
        hadCrlfDiff: false,
        rawOld: [],
        rawNew: [],
        ops: [],
        stats: { added: 0, removed: 0, modified: 0, moved: 0, shiftedUnchanged: 0 }
      };
    }

    const rawOld = normText1.split("\n");
    const rawNew = normText2.split("\n");
    const normOld = rawOld.map((l) => normalizeLineForCompare(l, options));
    const normNew = rawNew.map((l) => normalizeLineForCompare(l, options));

    // Step 1: Patience-anchored Myers diff
    const baseOps = diffLinesPatience(normOld, normNew);

    // Step 2: Pair adjacent delete/insert runs via monotonic similarity DP
    const pairedOps = [];
    for (let i = 0; i < baseOps.length; i++) {
      if (baseOps[i].type === "delete") {
        const rem = [];
        while (i < baseOps.length && baseOps[i].type === "delete") {
          rem.push(baseOps[i].oldIdx);
          i++;
        }
        const add = [];
        while (i < baseOps.length && baseOps[i].type === "insert") {
          add.push(baseOps[i].newIdx);
          i++;
        }
        i--; // compensate for loop increment
        const hunkOps = pairHunkLines(rem, add, rawOld, rawNew, normOld, normNew);
        for (let k = 0; k < hunkOps.length; k++) pairedOps.push(hunkOps[k]);
      } else {
        pairedOps.push(baseOps[i]);
      }
    }

    // Step 3: Detect moved blocks & non-trivial relocated lines
    const finalOps = detectMovedLines(pairedOps, normOld, normNew);

    // Step 4: Summarize
    const stats = { added: 0, removed: 0, modified: 0, moved: 0, shiftedUnchanged: 0 };
    for (let i = 0; i < finalOps.length; i++) {
      const op = finalOps[i];
      if (op.type === "insert") stats.added++;
      else if (op.type === "delete") stats.removed++;
      else if (op.type === "modify") stats.modified++;
      else if (op.type === "move-in") stats.moved++;
      else if (op.type === "equal" && op.oldIdx !== op.newIdx) stats.shiftedUnchanged++;
    }

    const identical =
      stats.added === 0 && stats.removed === 0 && stats.modified === 0 && stats.moved === 0;

    return {
      empty: false,
      identical,
      exactMatch: text1 === text2,
      hadCrlfDiff,
      rawOld,
      rawNew,
      ops: finalOps,
      stats
    };
  }

  // Recursively sort JSON object keys deterministically
  function sortObjectKeys(val) {
    if (Array.isArray(val)) return val.map(sortObjectKeys);
    if (val && typeof val === "object") {
      const sorted = {};
      Object.keys(val)
        .sort()
        .forEach((k) => {
          sorted[k] = sortObjectKeys(val[k]);
        });
      return sorted;
    }
    return val;
  }

  function formatJson(str, sortKeys) {
    const parsed = JSON.parse(str);
    const data = sortKeys ? sortObjectKeys(parsed) : parsed;
    return JSON.stringify(data, null, 2);
  }

  // Group ops into Git-style hunks with optional context lines and gap folding
  function buildHunks(ops, contextLines, hideMoved) {
    function isChangeOp(op) {
      if (op.type === "equal") return false;
      if (hideMoved && (op.type === "move-out" || op.type === "move-in")) return false;
      return true;
    }

    // Track last seen line numbers so hunk headers stay exact even on empty edge ranges
    const enriched = [];
    let lastOld = 0;
    let lastNew = 0;
    for (let i = 0; i < ops.length; i++) {
      const op = ops[i];
      if (typeof op.oldIdx === "number") lastOld = op.oldIdx + 1;
      if (typeof op.newIdx === "number") lastNew = op.newIdx + 1;
      enriched.push({ op, idx: i, oldLineAfter: lastOld, newLineAfter: lastNew });
    }

    if (contextLines === Infinity) {
      if (ops.length === 0) return [];
      const firstOld = ops.find((o) => typeof o.oldIdx === "number");
      const firstNew = ops.find((o) => typeof o.newIdx === "number");
      const oldStart = firstOld ? firstOld.oldIdx + 1 : 0;
      const newStart = firstNew ? firstNew.newIdx + 1 : 0;
      const oldLen = ops.filter((o) => typeof o.oldIdx === "number").length;
      const newLen = ops.filter((o) => typeof o.newIdx === "number").length;
      return [{ type: "hunk", startIdx: 0, endIdx: ops.length - 1, oldStart, oldLen, newStart, newLen, items: ops }];
    }

    const changeIndices = [];
    for (let i = 0; i < ops.length; i++) {
      if (isChangeOp(ops[i])) changeIndices.push(i);
    }
    if (changeIndices.length === 0) return [];

    // Merge overlapping context ranges
    const ranges = [];
    for (const ci of changeIndices) {
      const s = Math.max(0, ci - contextLines);
      const e = Math.min(ops.length - 1, ci + contextLines);
      if (ranges.length > 0 && s <= ranges[ranges.length - 1].end + 1) {
        ranges[ranges.length - 1].end = Math.max(ranges[ranges.length - 1].end, e);
      } else {
        ranges.push({ start: s, end: e });
      }
    }

    const segments = [];
    let cursor = 0;
    for (const r of ranges) {
      if (r.start > cursor) {
        segments.push({
          type: "gap",
          startIdx: cursor,
          endIdx: r.start - 1,
          items: ops.slice(cursor, r.start)
        });
      }
      const slice = ops.slice(r.start, r.end + 1);
      const firstOld = slice.find((o) => typeof o.oldIdx === "number");
      const firstNew = slice.find((o) => typeof o.newIdx === "number");
      const oldLen = slice.filter((o) => typeof o.oldIdx === "number").length;
      const newLen = slice.filter((o) => typeof o.newIdx === "number").length;
      const oldStart = firstOld ? firstOld.oldIdx + 1 : r.start > 0 ? enriched[r.start - 1].oldLineAfter : 0;
      const newStart = firstNew ? firstNew.newIdx + 1 : r.start > 0 ? enriched[r.start - 1].newLineAfter : 0;

      segments.push({
        type: "hunk",
        startIdx: r.start,
        endIdx: r.end,
        oldStart,
        oldLen,
        newStart,
        newLen,
        items: slice
      });
      cursor = r.end + 1;
    }

    if (cursor < ops.length) {
      segments.push({
        type: "gap",
        startIdx: cursor,
        endIdx: ops.length - 1,
        items: ops.slice(cursor)
      });
    }

    return segments;
  }

  // Generate standard unified patch text for Copy / Download
  function buildUnifiedPatch(diffResult, fileA, fileB, contextLines, hideMoved) {
    if (!diffResult || diffResult.empty) return "";
    const nameA = fileA || "original";
    const nameB = fileB || "modified";
    const lines = ["--- a/" + nameA, "+++ b/" + nameB];
    const segments = buildHunks(diffResult.ops, contextLines, hideMoved);

    for (const seg of segments) {
      if (seg.type !== "hunk") continue;
      lines.push(
        "@@ -" + seg.oldStart + "," + seg.oldLen + " +" + seg.newStart + "," + seg.newLen + " @@"
      );
      for (const op of seg.items) {
        if (op.type === "equal") {
          lines.push(" " + diffResult.rawOld[op.oldIdx]);
        } else if (op.type === "delete") {
          lines.push("-" + diffResult.rawOld[op.oldIdx]);
        } else if (op.type === "insert") {
          lines.push("+" + diffResult.rawNew[op.newIdx]);
        } else if (op.type === "modify") {
          lines.push("-" + diffResult.rawOld[op.oldIdx]);
          lines.push("+" + diffResult.rawNew[op.newIdx]);
        } else if (op.type === "move-out") {
          lines.push((hideMoved ? " " : "-") + diffResult.rawOld[op.oldIdx]);
        } else if (op.type === "move-in") {
          if (!hideMoved) lines.push("+" + diffResult.rawNew[op.newIdx]);
        }
      }
    }

    return lines.join("\n") + "\n";
  }

  const DiffEngine = {
    normalizeNewlines,
    stripLeadingLineNumber,
    normalizeLineForCompare,
    escapeHtml,
    lineSimilarity,
    computeInlineDiff,
    diffLinesPatience,
    computeDiff,
    formatJson,
    buildHunks,
    buildUnifiedPatch
  };

  root.DiffEngine = DiffEngine;

  // Stop here when loaded in Node for automated unit tests (no DOM)
  if (typeof document === "undefined") {
    return;
  }

  // =========================================================================
  // Browser UI Controller
  // =========================================================================

  const text1El = document.getElementById("text1");
  const text2El = document.getElementById("text2");
  const file1El = document.getElementById("file1");
  const file2El = document.getElementById("file2");
  const fileName1El = document.getElementById("fileName1");
  const fileName2El = document.getElementById("fileName2");
  const dropZone1El = document.getElementById("dropZone1");
  const dropZone2El = document.getElementById("dropZone2");
  const clear1Btn = document.getElementById("clear1Btn");
  const clear2Btn = document.getElementById("clear2Btn");
  const swapBtn = document.getElementById("swapBtn");
  const lineCount1El = document.getElementById("lineCount1");
  const lineCount2El = document.getElementById("lineCount2");

  const inputPanelEl = document.getElementById("inputPanel");
  const toggleInputsBtn = document.getElementById("toggleInputsBtn");
  const sampleBtn = document.getElementById("sampleBtn");
  const resetBtn = document.getElementById("resetBtn");
  const themeToggleBtn = document.getElementById("themeToggle");
  const formatJsonBtn = document.getElementById("formatJsonBtn");
  const sortJsonBtn = document.getElementById("sortJsonBtn");
  const inputStatusEl = document.getElementById("inputStatus");

  const unifiedViewBtn = document.getElementById("unifiedViewBtn");
  const splitViewBtn = document.getElementById("splitViewBtn");
  const contextLinesSelect = document.getElementById("contextLinesSelect");
  const wrapLinesEl = document.getElementById("wrapLines");
  const ignoreSpaceEl = document.getElementById("ignoreSpace");
  const ignoreCaseEl = document.getElementById("ignoreCase");
  const stripLineNumsEl = document.getElementById("stripLineNums");
  const hideMovedEl = document.getElementById("hideMoved");

  const prevChangeBtn = document.getElementById("prevChangeBtn");
  const nextChangeBtn = document.getElementById("nextChangeBtn");
  const changeCounterEl = document.getElementById("changeCounter");
  const copyBtn = document.getElementById("copyBtn");
  const downloadBtn = document.getElementById("downloadBtn");

  const summaryEl = document.getElementById("summary");
  const diffOutputEl = document.getElementById("diffOutput");
  const emptyDiffStateEl = document.getElementById("emptyDiffState");
  const unifiedDiffEl = document.getElementById("unified-diff");
  const splitDiffEl = document.getElementById("split-diff");

  // UI State
  let currentView = "unified"; // Default: Git-style unified diff (no massive horizontal scroll)
  let currentDiff = null;
  let loadedFileA = "";
  let loadedFileB = "";
  let expandedGaps = new Set();
  let hunkElements = [];
  let activeHunkIdx = -1;
  let debounceTimer = null;

  // Theme initialization
  const savedTheme = localStorage.getItem("theme");
  if (savedTheme === "light") {
    document.body.classList.remove("dark-mode");
    themeToggleBtn.textContent = "🌙";
  } else {
    document.body.classList.add("dark-mode");
    themeToggleBtn.textContent = "☀️";
  }

  themeToggleBtn.addEventListener("click", () => {
    document.body.classList.toggle("dark-mode");
    const isDark = document.body.classList.contains("dark-mode");
    themeToggleBtn.textContent = isDark ? "☀️" : "🌙";
    localStorage.setItem("theme", isDark ? "dark" : "light");
  });

  // Helper: status flash message
  function setStatus(msg, tone) {
    inputStatusEl.textContent = msg || "";
    inputStatusEl.className = "input-status" + (tone ? " is-" + tone : "");
  }

  function updatePaneStats() {
    const t1 = text1El.value;
    const t2 = text2El.value;
    const lines1 = t1 === "" ? 0 : normalizeNewlines(t1).split("\n").length;
    const lines2 = t2 === "" ? 0 : normalizeNewlines(t2).split("\n").length;
    lineCount1El.textContent = lines1 + (lines1 === 1 ? " line" : " lines");
    lineCount2El.textContent = lines2 + (lines2 === 1 ? " line" : " lines");
  }

  function setFileBadge(badgeEl, name) {
    if (name) {
      badgeEl.textContent = name;
      badgeEl.title = name;
      badgeEl.hidden = false;
    } else {
      badgeEl.textContent = "";
      badgeEl.hidden = true;
    }
  }

  function getContextLines() {
    const val = contextLinesSelect.value;
    return val === "all" ? Infinity : Number(val);
  }

  function getCompareOptions() {
    return {
      ignoreSpace: ignoreSpaceEl.checked,
      ignoreCase: ignoreCaseEl.checked,
      stripLineNums: stripLineNumsEl.checked
    };
  }

  // File loading & drag-and-drop
  function readFileIntoPane(file, textArea, badgeEl, side) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      textArea.value = reader.result;
      if (side === 1) loadedFileA = file.name;
      else loadedFileB = file.name;
      setFileBadge(badgeEl, file.name);
      expandedGaps.clear();
      setStatus("Loaded " + file.name, "ok");
      updatePaneStats();
      recomputeAndRender();
    };
    reader.readAsText(file);
  }

  file1El.addEventListener("change", () => readFileIntoPane(file1El.files[0], text1El, fileName1El, 1));
  file2El.addEventListener("change", () => readFileIntoPane(file2El.files[0], text2El, fileName2El, 2));

  function wireDropZone(zone, textArea, badgeEl, side) {
    ["dragenter", "dragover"].forEach((evt) => {
      zone.addEventListener(evt, (e) => {
        e.preventDefault();
        zone.classList.add("is-dragover");
      });
    });
    ["dragleave", "drop"].forEach((evt) => {
      zone.addEventListener(evt, (e) => {
        e.preventDefault();
        zone.classList.remove("is-dragover");
      });
    });
    zone.addEventListener("drop", (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        readFileIntoPane(files[0], textArea, badgeEl, side);
      }
    });
  }

  wireDropZone(dropZone1El, text1El, fileName1El, 1);
  wireDropZone(dropZone2El, text2El, fileName2El, 2);

  // Input listeners (debounced for large pastes)
  function scheduleDiff() {
    updatePaneStats();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      expandedGaps.clear();
      recomputeAndRender();
    }, 120);
  }

  text1El.addEventListener("input", () => {
    setStatus("");
    scheduleDiff();
  });
  text2El.addEventListener("input", () => {
    setStatus("");
    scheduleDiff();
  });

  clear1Btn.addEventListener("click", () => {
    text1El.value = "";
    file1El.value = "";
    loadedFileA = "";
    setFileBadge(fileName1El, "");
    expandedGaps.clear();
    updatePaneStats();
    recomputeAndRender();
  });

  clear2Btn.addEventListener("click", () => {
    text2El.value = "";
    file2El.value = "";
    loadedFileB = "";
    setFileBadge(fileName2El, "");
    expandedGaps.clear();
    updatePaneStats();
    recomputeAndRender();
  });

  swapBtn.addEventListener("click", () => {
    const tmpText = text1El.value;
    text1El.value = text2El.value;
    text2El.value = tmpText;
    const tmpName = loadedFileA;
    loadedFileA = loadedFileB;
    loadedFileB = tmpName;
    setFileBadge(fileName1El, loadedFileA);
    setFileBadge(fileName2El, loadedFileB);
    expandedGaps.clear();
    updatePaneStats();
    recomputeAndRender();
    setStatus("Swapped Original & Modified", "ok");
  });

  // Hide / Show inputs drawer
  toggleInputsBtn.addEventListener("click", () => {
    const nowHidden = !inputPanelEl.hidden;
    inputPanelEl.hidden = nowHidden;
    toggleInputsBtn.textContent = nowHidden ? "Edit Inputs" : "Hide Inputs";
    toggleInputsBtn.setAttribute("aria-expanded", String(!nowHidden));
  });

  // JSON format / key-sort helpers
  function applyJsonHelper(sortKeys) {
    let changed = 0;
    const errs = [];
    if (text1El.value.trim()) {
      try {
        text1El.value = formatJson(text1El.value, sortKeys);
        changed++;
      } catch (err) {
        errs.push("Original");
      }
    }
    if (text2El.value.trim()) {
      try {
        text2El.value = formatJson(text2El.value, sortKeys);
        changed++;
      } catch (err) {
        errs.push("Modified");
      }
    }
    if (errs.length > 0 && changed === 0) {
      setStatus("Invalid JSON in " + errs.join(" & "), "warn");
    } else if (errs.length > 0) {
      setStatus("Formatted valid pane; invalid JSON in " + errs.join(" & "), "warn");
    } else if (changed > 0) {
      setStatus(sortKeys ? "Formatted & sorted JSON keys" : "Pretty-printed JSON", "ok");
    } else {
      setStatus("Paste JSON first to format", "warn");
    }
    expandedGaps.clear();
    updatePaneStats();
    recomputeAndRender();
  }

  formatJsonBtn.addEventListener("click", () => applyJsonHelper(false));
  sortJsonBtn.addEventListener("click", () => applyJsonHelper(true));

  // Sample diff loader (showcases long wrapped line, shifted line #s, moved block & inline edit)
  sampleBtn.addEventListener("click", () => {
    text1El.value = JSON.stringify(
      {
        service: "webhook-dispatcher",
        version: "1.4.2",
        endpoint: "https://api.example.com/v1/webhooks/events/deliver?region=us-east-1&retryPolicy=exponential&timeout=5000",
        retries: {
          maxAttempts: 3,
          backoffMs: 500,
          jitter: true
        },
        auth: {
          scheme: "HMAC-SHA256",
          header: "X-Signature-256",
          rotateDays: 90
        },
        enabled: true
      },
      null,
      2
    );
    text2El.value = JSON.stringify(
      {
        schema: "2026-01",
        service: "webhook-dispatcher",
        version: "1.5.0",
        endpoint: "https://api.example.com/v2/webhooks/events/deliver?region=us-east-1&retryPolicy=exponential&timeout=8000",
        enabled: true,
        retries: {
          maxAttempts: 3,
          backoffMs: 500,
          jitter: true
        },
        auth: {
          scheme: "HMAC-SHA256",
          header: "X-Signature-256",
          rotateDays: 90
        },
        observability: {
          logLevel: "info",
          traceSampleRate: 0.25
        }
      },
      null,
      2
    );
    loadedFileA = "config.v1.json";
    loadedFileB = "config.v2.json";
    setFileBadge(fileName1El, loadedFileA);
    setFileBadge(fileName2El, loadedFileB);
    inputPanelEl.hidden = false;
    toggleInputsBtn.textContent = "Hide Inputs";
    expandedGaps.clear();
    setStatus("Loaded sample JSON diff", "ok");
    updatePaneStats();
    recomputeAndRender();
  });

  // Reset
  resetBtn.addEventListener("click", () => {
    text1El.value = "";
    text2El.value = "";
    file1El.value = "";
    file2El.value = "";
    loadedFileA = "";
    loadedFileB = "";
    setFileBadge(fileName1El, "");
    setFileBadge(fileName2El, "");
    expandedGaps.clear();
    setStatus("");
    updatePaneStats();
    recomputeAndRender();
  });

  // Toolbar toggles
  unifiedViewBtn.addEventListener("click", () => {
    currentView = "unified";
    unifiedViewBtn.classList.add("active");
    unifiedViewBtn.setAttribute("aria-pressed", "true");
    splitViewBtn.classList.remove("active");
    splitViewBtn.setAttribute("aria-pressed", "false");
    renderCurrentView();
  });

  splitViewBtn.addEventListener("click", () => {
    currentView = "split";
    splitViewBtn.classList.add("active");
    splitViewBtn.setAttribute("aria-pressed", "true");
    unifiedViewBtn.classList.remove("active");
    unifiedViewBtn.setAttribute("aria-pressed", "false");
    renderCurrentView();
  });

  contextLinesSelect.addEventListener("change", () => {
    expandedGaps.clear();
    renderCurrentView();
  });

  wrapLinesEl.addEventListener("change", () => {
    diffOutputEl.classList.toggle("wrap-enabled", wrapLinesEl.checked);
    diffOutputEl.classList.toggle("wrap-disabled", !wrapLinesEl.checked);
  });

  [ignoreSpaceEl, ignoreCaseEl, stripLineNumsEl].forEach((el) => {
    el.addEventListener("change", () => {
      expandedGaps.clear();
      recomputeAndRender();
    });
  });

  hideMovedEl.addEventListener("change", () => {
    expandedGaps.clear();
    renderCurrentView();
  });

  // =========================================================================
  // Rendering
  // =========================================================================

  function renderCodeContent(rawText, preRenderedHtml) {
    if (preRenderedHtml !== undefined && preRenderedHtml !== null) {
      return preRenderedHtml === "" ? '<span class="empty-line-spacer"></span>' : preRenderedHtml;
    }
    return rawText === "" ? '<span class="empty-line-spacer"></span>' : escapeHtml(rawText);
  }

  function renderSummary(diff) {
    if (!diff || diff.empty) {
      summaryEl.innerHTML = "";
      return;
    }

    const s = diff.stats;
    if (diff.identical) {
      let detail = "";
      if (diff.hadCrlfDiff) detail = " (only CRLF vs LF line endings differed)";
      else if (!diff.exactMatch) detail = " (under current ignore options)";
      summaryEl.innerHTML =
        '<span class="sum-pill identical">✓ Contents are identical' + escapeHtml(detail) + "</span>";
      return;
    }

    const pills = [];
    if (s.added > 0) pills.push('<span class="sum-pill added">+' + s.added + " added</span>");
    if (s.removed > 0) pills.push('<span class="sum-pill removed">−' + s.removed + " removed</span>");
    if (s.modified > 0) pills.push('<span class="sum-pill modified">~' + s.modified + " modified</span>");
    if (s.moved > 0) {
      pills.push(
        '<span class="sum-pill moved">⇄ ' + s.moved + " moved (same content)</span>"
      );
    }
    if (s.shiftedUnchanged > 0) {
      pills.push(
        '<span class="sum-pill shifted">' +
          s.shiftedUnchanged +
          " unchanged lines shifted #</span>"
      );
    }
    pills.push(
      '<span class="sum-hint">Blue line numbers indicate unchanged lines that shifted position</span>'
    );
    summaryEl.innerHTML = pills.join("");
  }

  function recomputeAndRender() {
    currentDiff = computeDiff(text1El.value, text2El.value, getCompareOptions());
    const maxLine = currentDiff ? Math.max(currentDiff.rawOld.length, currentDiff.rawNew.length, 1) : 1;
    const digits = Math.max(2, String(maxLine).length);
    document.documentElement.style.setProperty("--line-num-digits", String(digits));
    renderSummary(currentDiff);
    renderCurrentView();
  }

  function expandGap(gapKey) {
    expandedGaps.add(gapKey);
    renderCurrentView();
  }

  function renderUnifiedTable(diff, segments) {
    const hideMoved = hideMovedEl.checked;
    const wrap = document.createElement("div");
    wrap.className = "diff-scroll-wrap";

    const table = document.createElement("table");
    table.className = "diff-table unified-table";
    table.innerHTML =
      '<colgroup>' +
        '<col class="col-ln">' +
        '<col class="col-ln">' +
        '<col class="col-sign">' +
        '<col class="col-code">' +
      '</colgroup>';
    const tbody = document.createElement("tbody");

    function appendEqualRow(op) {
      const oldNum = op.oldIdx + 1;
      const newNum = op.newIdx + 1;
      const shifted = oldNum !== newNum;
      const tr = document.createElement("tr");
      tr.className = "row-equal";
      tr.innerHTML =
        '<td class="ln-cell">' + oldNum + "</td>" +
        '<td class="ln-cell' + (shifted ? " is-shifted" : "") + '">' + newNum + "</td>" +
        '<td class="sign-cell"> </td>' +
        '<td class="code-cell">' + renderCodeContent(diff.rawOld[op.oldIdx]) + "</td>";
      tbody.appendChild(tr);
    }

    function appendSingleRow(cls, oldNum, newNum, sign, htmlContent, badgeHtml) {
      const tr = document.createElement("tr");
      tr.className = cls;
      tr.innerHTML =
        '<td class="ln-cell">' + (oldNum !== null ? oldNum : "") + "</td>" +
        '<td class="ln-cell">' + (newNum !== null ? newNum : "") + "</td>" +
        '<td class="sign-cell">' + sign + "</td>" +
        '<td class="code-cell">' + htmlContent + (badgeHtml || "") + "</td>";
      tbody.appendChild(tr);
    }

    function renderOp(op) {
      if (op.type === "equal") {
        appendEqualRow(op);
      } else if (op.type === "delete") {
        appendSingleRow(
          "row-removed",
          op.oldIdx + 1,
          null,
          "−",
          renderCodeContent(diff.rawOld[op.oldIdx])
        );
      } else if (op.type === "insert") {
        appendSingleRow(
          "row-added",
          null,
          op.newIdx + 1,
          "+",
          renderCodeContent(diff.rawNew[op.newIdx])
        );
      } else if (op.type === "modify") {
        appendSingleRow(
          "row-removed",
          op.oldIdx + 1,
          null,
          "−",
          renderCodeContent(diff.rawOld[op.oldIdx], op.inlineDiff.oldHtml)
        );
        appendSingleRow(
          "row-added",
          null,
          op.newIdx + 1,
          "+",
          renderCodeContent(diff.rawNew[op.newIdx], op.inlineDiff.newHtml)
        );
      } else if (op.type === "move-out") {
        if (hideMoved) return;
        appendSingleRow(
          "row-moved",
          op.oldIdx + 1,
          null,
          "⇄",
          renderCodeContent(diff.rawOld[op.oldIdx]),
          '<span class="moved-badge">Moved → L' + op.movedToNewLine + "</span>"
        );
      } else if (op.type === "move-in") {
        if (hideMoved) return;
        appendSingleRow(
          "row-moved",
          null,
          op.newIdx + 1,
          "⇄",
          renderCodeContent(diff.rawNew[op.newIdx]),
          '<span class="moved-badge">Moved ← L' + op.movedFromOldLine + "</span>"
        );
      }
    }

    hunkElements = [];
    segments.forEach((seg) => {
      const gapKey = seg.startIdx + ":" + seg.endIdx;
      if (seg.type === "gap") {
        if (expandedGaps.has(gapKey)) {
          seg.items.forEach(renderOp);
        } else {
          const count = seg.items.length;
          const tr = document.createElement("tr");
          tr.className = "row-expand";
          const td = document.createElement("td");
          td.colSpan = 4;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "expand-btn";
          btn.textContent = "↕ Expand " + count + " unchanged " + (count === 1 ? "line" : "lines");
          btn.addEventListener("click", () => expandGap(gapKey));
          td.appendChild(btn);
          tr.appendChild(td);
          tbody.appendChild(tr);
        }
      } else {
        const hdr = document.createElement("tr");
        hdr.className = "row-hunk-header";
        hdr.innerHTML =
          '<td colspan="4">@@ −' +
          seg.oldStart + "," + seg.oldLen + " +" + seg.newStart + "," + seg.newLen +
          " @@</td>";
        tbody.appendChild(hdr);
        hunkElements.push(hdr);
        seg.items.forEach(renderOp);
      }
    });

    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function renderSplitTable(diff, segments) {
    const hideMoved = hideMovedEl.checked;
    const wrap = document.createElement("div");
    wrap.className = "diff-scroll-wrap";

    const table = document.createElement("table");
    table.className = "diff-table split-table";
    table.innerHTML =
      '<colgroup>' +
        '<col class="col-ln">' +
        '<col class="col-sign">' +
        '<col class="col-split-code">' +
        '<col class="col-ln">' +
        '<col class="col-sign">' +
        '<col class="col-split-code">' +
      '</colgroup>';
    const tbody = document.createElement("tbody");

    function appendSplitRow(opts) {
      const tr = document.createElement("tr");
      const oShifted = opts.oShift ? " is-shifted" : "";
      const nShifted = opts.nShift ? " is-shifted" : "";
      tr.innerHTML =
        '<td class="ln-cell ' + (opts.oLnCls || "") + oShifted + '">' + (opts.oNum !== null ? opts.oNum : "") + "</td>" +
        '<td class="sign-cell ' + (opts.oSignCls || "") + '">' + (opts.oSign || " ") + "</td>" +
        '<td class="code-cell ' + (opts.oCellCls || "") + '">' + opts.oHtml + "</td>" +
        '<td class="ln-cell split-divider ' + (opts.nLnCls || "") + nShifted + '">' + (opts.nNum !== null ? opts.nNum : "") + "</td>" +
        '<td class="sign-cell ' + (opts.nSignCls || "") + '">' + (opts.nSign || " ") + "</td>" +
        '<td class="code-cell ' + (opts.nCellCls || "") + '">' + opts.nHtml + "</td>";
      tbody.appendChild(tr);
    }

    function renderOp(op) {
      if (op.type === "equal") {
        const oldNum = op.oldIdx + 1;
        const newNum = op.newIdx + 1;
        const shifted = oldNum !== newNum;
        const content = renderCodeContent(diff.rawOld[op.oldIdx]);
        appendSplitRow({
          oNum: oldNum,
          nNum: newNum,
          nShift: shifted,
          oHtml: content,
          nHtml: content
        });
      } else if (op.type === "modify") {
        appendSplitRow({
          oNum: op.oldIdx + 1,
          nNum: op.newIdx + 1,
          oLnCls: "ln-removed",
          oSignCls: "sign-removed",
          oSign: "−",
          oCellCls: "cell-removed",
          oHtml: renderCodeContent(diff.rawOld[op.oldIdx], op.inlineDiff.oldHtml),
          nLnCls: "ln-added",
          nSignCls: "sign-added",
          nSign: "+",
          nCellCls: "cell-added",
          nHtml: renderCodeContent(diff.rawNew[op.newIdx], op.inlineDiff.newHtml)
        });
      } else if (op.type === "delete") {
        appendSplitRow({
          oNum: op.oldIdx + 1,
          nNum: null,
          oLnCls: "ln-removed",
          oSignCls: "sign-removed",
          oSign: "−",
          oCellCls: "cell-removed",
          oHtml: renderCodeContent(diff.rawOld[op.oldIdx]),
          nCellCls: "cell-empty",
          nHtml: ""
        });
      } else if (op.type === "insert") {
        appendSplitRow({
          oNum: null,
          nNum: op.newIdx + 1,
          oCellCls: "cell-empty",
          oHtml: "",
          nLnCls: "ln-added",
          nSignCls: "sign-added",
          nSign: "+",
          nCellCls: "cell-added",
          nHtml: renderCodeContent(diff.rawNew[op.newIdx])
        });
      } else if (op.type === "move-out") {
        if (hideMoved) return;
        appendSplitRow({
          oNum: op.oldIdx + 1,
          nNum: null,
          oLnCls: "ln-moved",
          oSignCls: "sign-moved",
          oSign: "⇄",
          oCellCls: "cell-moved",
          oHtml:
            renderCodeContent(diff.rawOld[op.oldIdx]) +
            '<span class="moved-badge">Moved → L' + op.movedToNewLine + "</span>",
          nCellCls: "cell-empty",
          nHtml: ""
        });
      } else if (op.type === "move-in") {
        if (hideMoved) return;
        appendSplitRow({
          oNum: null,
          nNum: op.newIdx + 1,
          oCellCls: "cell-empty",
          oHtml: "",
          nLnCls: "ln-moved",
          nSignCls: "sign-moved",
          nSign: "⇄",
          nCellCls: "cell-moved",
          nHtml:
            renderCodeContent(diff.rawNew[op.newIdx]) +
            '<span class="moved-badge">Moved ← L' + op.movedFromOldLine + "</span>"
        });
      }
    }

    hunkElements = [];
    segments.forEach((seg) => {
      const gapKey = seg.startIdx + ":" + seg.endIdx;
      if (seg.type === "gap") {
        if (expandedGaps.has(gapKey)) {
          seg.items.forEach(renderOp);
        } else {
          const count = seg.items.length;
          const tr = document.createElement("tr");
          tr.className = "row-expand";
          const td = document.createElement("td");
          td.colSpan = 6;
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "expand-btn";
          btn.textContent = "↕ Expand " + count + " unchanged " + (count === 1 ? "line" : "lines");
          btn.addEventListener("click", () => expandGap(gapKey));
          td.appendChild(btn);
          tr.appendChild(td);
          tbody.appendChild(tr);
        }
      } else {
        const hdr = document.createElement("tr");
        hdr.className = "row-hunk-header";
        hdr.innerHTML =
          '<td colspan="6">@@ −' +
          seg.oldStart + "," + seg.oldLen + " +" + seg.newStart + "," + seg.newLen +
          " @@</td>";
        tbody.appendChild(hdr);
        hunkElements.push(hdr);
        seg.items.forEach(renderOp);
      }
    });

    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  function updateHunkNavUI() {
    const count = hunkElements.length;
    if (count === 0) {
      activeHunkIdx = -1;
      changeCounterEl.textContent = "0 / 0";
      prevChangeBtn.disabled = true;
      nextChangeBtn.disabled = true;
    } else {
      if (activeHunkIdx < 0 || activeHunkIdx >= count) activeHunkIdx = 0;
      changeCounterEl.textContent = (activeHunkIdx + 1) + " / " + count;
      prevChangeBtn.disabled = false;
      nextChangeBtn.disabled = false;
    }
  }

  function jumpToHunk(idx) {
    if (hunkElements.length === 0) return;
    hunkElements.forEach((el) => el.classList.remove("is-active-hunk"));
    activeHunkIdx = (idx + hunkElements.length) % hunkElements.length;
    const target = hunkElements[activeHunkIdx];
    target.classList.add("is-active-hunk");
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    changeCounterEl.textContent = (activeHunkIdx + 1) + " / " + hunkElements.length;
  }

  prevChangeBtn.addEventListener("click", () => jumpToHunk(activeHunkIdx - 1));
  nextChangeBtn.addEventListener("click", () => jumpToHunk(activeHunkIdx + 1));

  function renderCurrentView() {
    unifiedDiffEl.innerHTML = "";
    splitDiffEl.innerHTML = "";
    hunkElements = [];

    if (!currentDiff || currentDiff.empty) {
      emptyDiffStateEl.hidden = false;
      unifiedDiffEl.hidden = true;
      splitDiffEl.hidden = true;
      updateHunkNavUI();
      return;
    }

    const ctx = getContextLines();
    const hideMoved = hideMovedEl.checked;
    let segments = buildHunks(currentDiff.ops, ctx, hideMoved);

    // If identical (or only moved lines while hidden), fall back to showing all lines cleanly
    if (segments.length === 0 && ctx !== Infinity) {
      if (currentDiff.identical) {
        segments = buildHunks(currentDiff.ops, Infinity, hideMoved);
      }
    }

    emptyDiffStateEl.hidden = true;
    if (currentView === "unified") {
      unifiedDiffEl.appendChild(renderUnifiedTable(currentDiff, segments));
      unifiedDiffEl.hidden = false;
      splitDiffEl.hidden = true;
    } else {
      splitDiffEl.appendChild(renderSplitTable(currentDiff, segments));
      splitDiffEl.hidden = false;
      unifiedDiffEl.hidden = true;
    }
    updateHunkNavUI();
  }

  // Copy Patch & Download .diff
  copyBtn.addEventListener("click", () => {
    if (!currentDiff || currentDiff.empty) {
      setStatus("Nothing to copy yet", "warn");
      return;
    }
    const patch = buildUnifiedPatch(
      currentDiff,
      loadedFileA,
      loadedFileB,
      getContextLines(),
      hideMovedEl.checked
    );

    const flashCopied = () => {
      const orig = copyBtn.textContent;
      copyBtn.textContent = "Copied!";
      copyBtn.classList.add("is-copied");
      setTimeout(() => {
        copyBtn.textContent = orig;
        copyBtn.classList.remove("is-copied");
      }, 1500);
    };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(patch).then(flashCopied).catch(() => {});
    } else {
      const ta = document.createElement("textarea");
      ta.value = patch;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
        flashCopied();
      } catch (err) {
        setStatus("Clipboard copy blocked by browser", "warn");
      }
      document.body.removeChild(ta);
    }
  });

  downloadBtn.addEventListener("click", () => {
    if (!currentDiff || currentDiff.empty) {
      setStatus("Nothing to download yet", "warn");
      return;
    }
    const patch = buildUnifiedPatch(
      currentDiff,
      loadedFileA,
      loadedFileB,
      getContextLines(),
      hideMovedEl.checked
    );
    const blob = new Blob([patch], { type: "text/x-diff;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "compare.diff";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  // Initial render
  updatePaneStats();
  recomputeAndRender();
})(typeof window !== "undefined" ? window : globalThis);
