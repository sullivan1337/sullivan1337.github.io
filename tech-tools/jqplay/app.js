/**
 * jq Play Offline — Workbench UI Controller
 * Connects `window.JqWorkbench`, Biowasm Aioli (`jq/1.7` & `jq/1.6`),
 * scope-highlighted click/right-click filtering (docked right of line),
 * live Raw jq / Valid JSON output mode toggle, CSV export,
 * and opt-in Tiny Coder LLM (`Qwen2.5-Coder-0.5B-Instruct`) with Unload & Cache Delete.
 */
(function () {
  "use strict";

  const W = window.JqWorkbench;
  if (!W) return;

  // =========================================================================
  // DOM References
  // =========================================================================

  const versionSelectEl = document.getElementById("versionSelect");
  const versionNotesEl = document.getElementById("versionNotes");
  const sampleBtn = document.getElementById("sampleBtn");
  const recipesBtn = document.getElementById("recipesBtn");
  const recipesPopoverEl = document.getElementById("recipesPopover");
  const resetBtn = document.getElementById("resetBtn");
  const themeToggleBtn = document.getElementById("themeToggle");

  const aiPromptEl = document.getElementById("aiPrompt");
  const aiGenerateBtn = document.getElementById("aiGenerateBtn");
  const llmModelSelectEl = document.getElementById("llmModelSelect");
  const loadLlmBtn = document.getElementById("loadLlmBtn");
  const unloadLlmBtn = document.getElementById("unloadLlmBtn");
  const deleteLlmCacheBtn = document.getElementById("deleteLlmCacheBtn");
  const aiLogsBtn = document.getElementById("aiLogsBtn");
  const aiStatusEl = document.getElementById("aiStatus");
  const aiLogsPanelEl = document.getElementById("aiLogsPanel");
  const aiLogsListEl = document.getElementById("aiLogsList");
  const copyAiLogsBtn = document.getElementById("copyAiLogsBtn");
  const clearAiLogsBtn = document.getElementById("clearAiLogsBtn");
  const closeAiLogsBtn = document.getElementById("closeAiLogsBtn");

  const filterEl = document.getElementById("filter");
  const runMetaEl = document.getElementById("runMeta");
  const cliModeEl = document.getElementById("cliMode");
  const cliPreviewEl = document.getElementById("cliPreview");
  const copyCliBtn = document.getElementById("copyCliBtn");

  const optionsGridEl = document.getElementById("optionsGrid");
  const indentSelectEl = document.getElementById("indentSelect");

  const tabEditorBtn = document.getElementById("tabEditor");
  const tabTreeBtn = document.getElementById("tabTree");
  const clickPickerToggleEl = document.getElementById("clickPickerToggle");
  const uploadJsonInput = document.getElementById("fileInput");
  const formatInputBtn = document.getElementById("formatInputBtn");
  const cursorPathEl = document.getElementById("cursorPath");
  const editorStackEl = document.getElementById("editorStack");
  const inputBackdropEl = document.getElementById("inputBackdrop");
  const inputJsonEl = document.getElementById("input-json");
  const jsonTreeEl = document.getElementById("jsonTree");
  const inputDropZoneEl = document.getElementById("inputDropZone");

  const modeRawBtn = document.getElementById("modeRawBtn");
  const modeJsonBtn = document.getElementById("modeJsonBtn");
  const resultBadgeEl = document.getElementById("resultBadge");
  const errorBannerEl = document.getElementById("errorBanner");
  const outputJsonEl = document.getElementById("output-json");
  const copyOutputBtn = document.getElementById("copyOutputBtn");
  const downloadJsonBtn = document.getElementById("downloadJsonBtn");
  const downloadCsvBtn = document.getElementById("downloadCsvBtn");
  const copyCsvBtn = document.getElementById("copyCsvBtn");

  const contextMenuEl = document.getElementById("jqContextMenu");

  // =========================================================================
  // State
  // =========================================================================

  let currentVersion = "1.8";
  let outputDisplayMode = "raw"; // "raw" | "json"
  let loadedFileName = "";
  const cliInstances = new Map(); // wasmTarget -> Promise<Aioli>
  let activeRunId = 0;
  let lastRawStdout = "";
  let lastParsedValues = [];
  let lastHadRawFlag = false;
  let lastExitCode = 0;
  let debounceTimer = null;
  let activeLeftTab = "editor";
  let activeTreeScopeEl = null;

  // Optional Tiny LLM Worker state (0.5B Transformers.js + 1.5B WebLLM MLC)
  let llmWorker = null;
  let mlcEngine = null;
  let llmLoadSeq = 0;
  let llmReady = false;
  let llmLoading = false;
  let llmCachedOnDisk = false;
  let anyLlmCachedOnDisk = false;
  let loadedLlmModelId = "";
  let llmDevice = "";
  let llmLoadStartedAt = 0;
  let llmReqCounter = 0;
  const llmPending = new Map();
  const aiLogs = [];
  let aiHasWarning = false;

  const SAMPLE_JSON = {
    environment: "production",
    "request-id": "req_9f2a81c4",
    users: [
      { id: 101, name: "Ada Lovelace", role: "admin", age: 36, active: true, email: "ada@example.com", meta: { team: "core", region: "us-east" } },
      { id: 102, name: "Alan Turing", role: "engineer", age: 41, active: true, email: "alan@example.com", meta: { team: "crypto", region: "eu-west" } },
      { id: 103, name: "Grace Hopper", role: "admin", age: 45, active: true, email: "grace@example.com", meta: { team: "compilers", region: "us-east" } },
      { id: 104, name: "Linus Torvalds", role: "maintainer", age: 54, active: false, email: "linus@example.com", meta: { team: "kernel", region: "us-west" } },
      { id: 105, name: "Margaret Hamilton", role: "engineer", age: 33, active: true, email: "margaret@example.com", meta: { team: "apollo", region: "us-east" } }
    ]
  };

  // =========================================================================
  // Theme & Helpers
  // =========================================================================

  function initTheme() {
    const saved = localStorage.getItem("theme");
    if (saved === "light") {
      document.body.classList.remove("dark-mode");
      themeToggleBtn.textContent = "🌙";
    } else {
      document.body.classList.add("dark-mode");
      themeToggleBtn.textContent = "☀️";
    }
  }

  themeToggleBtn.addEventListener("click", () => {
    document.body.classList.toggle("dark-mode");
    const dark = document.body.classList.contains("dark-mode");
    themeToggleBtn.textContent = dark ? "☀️" : "🌙";
    localStorage.setItem("theme", dark ? "dark" : "light");
  });

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function flashButton(btn, label) {
    const orig = btn.textContent;
    btn.textContent = label;
    btn.classList.add("is-success");
    setTimeout(() => {
      btn.textContent = orig;
      btn.classList.remove("is-success");
    }, 1400);
  }

  async function copyText(text, btn, okLabel) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      if (btn) flashButton(btn, okLabel || "Copied!");
    } catch (_) {
      showError("Clipboard copy failed. Please select and copy manually.");
    }
  }

  function triggerDownload(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function showError(msg, suggestion) {
    if (!msg) {
      errorBannerEl.hidden = true;
      errorBannerEl.innerHTML = "";
      return;
    }
    errorBannerEl.hidden = false;
    errorBannerEl.innerHTML =
      '<span class="err-title">' + escapeHtml(msg) + "</span>" +
      (suggestion ? '<span class="err-hint">' + escapeHtml(suggestion) + "</span>" : "");
  }

  function setAiStatus(text, tone, clickableForLogs) {
    aiStatusEl.textContent = text || "";
    const showClick = Boolean(text && (clickableForLogs || aiLogs.length > 0));
    aiStatusEl.className = "ai-status" + (tone ? " is-" + tone : "") + (showClick ? " has-logs" : "");
    aiStatusEl.title = showClick ? "Click to open LLM & NL→jq troubleshooting logs" : "";
  }

  function updateLogsButton() {
    aiLogsBtn.textContent = `Logs (${aiLogs.length})`;
    aiLogsBtn.classList.toggle("has-warning", aiHasWarning && aiLogsPanelEl.hidden);
  }

  function pushAiLog(entry) {
    aiLogs.unshift(Object.assign({ time: new Date().toLocaleTimeString() }, entry));
    if (aiLogs.length > 40) aiLogs.pop();
    if (entry.outcome === "llm-fallback" || entry.outcome === "llm-failed" || entry.tone === "err" || entry.tone === "warn") {
      aiHasWarning = true;
    }
    updateLogsButton();
    if (!aiLogsPanelEl.hidden) renderAiLogs();
  }

  function outcomeBadgeMeta(outcome) {
    switch (outcome) {
      case "llm-ok": return { label: "LLM OK", cls: "is-ok" };
      case "llm-repaired": return { label: "LLM Repaired", cls: "is-ok" };
      case "llm-fallback": return { label: "Fallback", cls: "is-warn" };
      case "llm-failed": return { label: "LLM Failed", cls: "is-err" };
      case "instant-ok": return { label: "Instant", cls: "is-info" };
      case "instant-miss": return { label: "No Match", cls: "is-warn" };
      default: return { label: outcome || "Event", cls: "is-info" };
    }
  }

  function renderAiLogs() {
    aiLogsListEl.innerHTML = "";
    if (aiLogs.length === 0) {
      aiLogsListEl.innerHTML = '<div class="ai-log-empty">No AI generation or LLM worker events yet.</div>';
      return;
    }

    aiLogs.forEach((entry) => {
      const card = document.createElement("div");
      if (entry.kind === "event") {
        card.className = "ai-log-entry is-event";
        const badgeCls = entry.tone === "ok" ? "is-ok" : entry.tone === "err" ? "is-err" : entry.tone === "warn" ? "is-warn" : "is-info";
        card.innerHTML =
          `<div class="ai-log-head">` +
            `<span class="ai-log-badge ${badgeCls}">${escapeHtml(entry.tag || "Worker")}</span>` +
            `<span>${escapeHtml(entry.message)}</span>` +
          `</div>` +
          `<span class="ai-log-meta">${escapeHtml(entry.time)}${entry.elapsedMs ? " · " + entry.elapsedMs + " ms" : ""}</span>`;
        aiLogsListEl.appendChild(card);
        return;
      }

      card.className = "ai-log-entry";
      const badge = outcomeBadgeMeta(entry.outcome);
      const head = document.createElement("div");
      head.className = "ai-log-head";
      head.innerHTML =
        `<span class="ai-log-badge ${badge.cls}">${escapeHtml(badge.label)}</span>` +
        `<span class="ai-log-prompt">${escapeHtml(entry.prompt)}</span>` +
        `<span class="ai-log-meta">jq ${escapeHtml(entry.jqVersion)}${entry.modelLabel ? " · " + escapeHtml(entry.modelLabel) : ""}${entry.device ? " · " + escapeHtml(entry.device) : ""} · ${entry.totalMs} ms · ${escapeHtml(entry.time)}</span>`;
      card.appendChild(head);

      if (Array.isArray(entry.attempts)) {
        entry.attempts.forEach((att) => {
          const box = document.createElement("div");
          box.className = "ai-log-attempt";
          const statusCls = att.validationOk ? "is-ok" : "is-err";
          const statusText = att.validationOk ? "VALID" : "REJECTED";
          box.innerHTML =
            `<div class="ai-log-attempt-head">` +
              `<span>${escapeHtml(att.step)}${att.elapsedMs ? " (" + att.elapsedMs + " ms)" : ""}</span>` +
              `<span class="ai-log-badge ${statusCls}">${statusText}</span>` +
            `</div>` +
            (att.rawOutput !== undefined
              ? `<div class="ai-log-kv"><span class="ai-log-k">Raw LLM output</span><pre class="ai-log-v">${escapeHtml(att.rawOutput || "(empty string)")}</pre></div>`
              : "") +
            `<div class="ai-log-kv">` +
              `<span class="ai-log-k">Extracted filter</span>` +
              `<div class="ai-log-candidate-row">` +
                `<pre class="ai-log-v">${escapeHtml(att.extractedCandidate || "(empty)")}</pre>` +
                (att.extractedCandidate ? `<button type="button" class="btn btn-xs btn-secondary log-test-btn" data-query="${escapeHtml(att.extractedCandidate)}">Test in Query</button>` : "") +
              `</div>` +
            `</div>` +
            (att.validationError
              ? `<div class="ai-log-kv"><span class="ai-log-k">Validation error</span><pre class="ai-log-v is-err">${escapeHtml(att.validationError)}</pre></div>`
              : "") +
            (att.stdoutPreview !== undefined && att.validationOk
              ? `<div class="ai-log-kv"><span class="ai-log-k">Stdout preview</span><pre class="ai-log-v is-ok">${escapeHtml(att.stdoutPreview || "(empty)")}</pre></div>`
              : "") +
            (att.messages
              ? `<details class="ai-log-details"><summary>View prompt messages sent (${att.messages.length} turns${att.rawGeneratedType ? " · type: " + escapeHtml(att.rawGeneratedType) : ""})</summary><pre>${escapeHtml(JSON.stringify(att.messages, null, 2))}</pre></details>`
              : "");

          const testBtn = box.querySelector(".log-test-btn");
          if (testBtn) {
            testBtn.addEventListener("click", () => {
              filterEl.value = testBtn.getAttribute("data-query");
              runJq();
            });
          }
          card.appendChild(box);
        });
      }

      if (entry.fallbackExplanation) {
        const fb = document.createElement("div");
        fb.className = "ai-log-kv";
        fb.innerHTML =
          `<span class="ai-log-k">Fallback used</span>` +
          `<div class="ai-log-candidate-row">` +
            `<pre class="ai-log-v is-ok">${escapeHtml(entry.finalQuery || "")} — ${escapeHtml(entry.fallbackExplanation)}</pre>` +
            (entry.finalQuery ? `<button type="button" class="btn btn-xs btn-secondary log-fb-btn">Apply</button>` : "") +
          `</div>`;
        const fbBtn = fb.querySelector(".log-fb-btn");
        if (fbBtn) {
          fbBtn.addEventListener("click", () => {
            filterEl.value = entry.finalQuery;
            runJq();
          });
        }
        card.appendChild(fb);
      }

      aiLogsListEl.appendChild(card);
    });
  }

  function setAiLogsOpen(open) {
    aiLogsPanelEl.hidden = !open;
    aiLogsBtn.setAttribute("aria-expanded", String(open));
    if (open) {
      aiHasWarning = false;
      renderAiLogs();
    }
    updateLogsButton();
  }

  aiLogsBtn.addEventListener("click", () => setAiLogsOpen(aiLogsPanelEl.hidden));
  closeAiLogsBtn.addEventListener("click", () => setAiLogsOpen(false));
  aiStatusEl.addEventListener("click", () => {
    if (aiLogs.length > 0) setAiLogsOpen(aiLogsPanelEl.hidden);
  });
  copyAiLogsBtn.addEventListener("click", () => {
    copyText(JSON.stringify(aiLogs, null, 2), copyAiLogsBtn, "Copied!");
  });
  clearAiLogsBtn.addEventListener("click", () => {
    aiLogs.length = 0;
    aiHasWarning = false;
    updateLogsButton();
    renderAiLogs();
  });

  // =========================================================================
  // Version Selector & Compact Hover-Tooltip Options Bar
  // =========================================================================

  function renderVersionOptions() {
    versionSelectEl.innerHTML = W.JQ_VERSIONS.map(
      (v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.label)}</option>`
    ).join("");
    versionSelectEl.value = currentVersion;
    updateVersionUI();
  }

  function updateVersionUI() {
    const info = W.getVersionInfo(currentVersion);
    versionNotesEl.textContent = info.notes;
    versionNotesEl.title = info.notes;

    optionsGridEl.querySelectorAll(".opt-pill").forEach((pill) => {
      const minVer = pill.getAttribute("data-min-version") || "1.3";
      const supported = W.versionAtLeast(currentVersion, minVer);
      pill.classList.toggle("is-unsupported", !supported);
      const badge = pill.querySelector(".opt-ver-badge");
      if (badge) badge.classList.toggle("is-warn", !supported);
    });
  }

  function renderOptionsGrid() {
    optionsGridEl.innerHTML = "";
    W.JQ_OPTIONS_CATALOG.forEach((opt) => {
      const label = document.createElement("label");
      label.className = "opt-pill";
      label.setAttribute("data-min-version", opt.minVersion);
      const tip =
        `${opt.long} (${opt.short}) — jq ${opt.minVersion}+\n` +
        `${opt.desc}` +
        (opt.unixAnalog ? `\nAnalog: ${opt.unixAnalog}` : "");
      label.setAttribute("data-tooltip", tip);

      const verBadge =
        opt.minVersion !== "1.3"
          ? `<span class="opt-ver-badge">${escapeHtml(opt.minVersion)}+</span>`
          : "";

      label.innerHTML =
        `<input type="checkbox" id="${escapeHtml(opt.id)}" class="opt-check" />` +
        `<span class="opt-flag-code">${escapeHtml(opt.short)}</span>` +
        `<span class="opt-pill-label">${escapeHtml(opt.label)}</span>` +
        verBadge;

      label.querySelector("input").addEventListener("change", () => {
        updateCliPreview();
        runJq();
      });
      optionsGridEl.appendChild(label);
    });
  }

  function getActiveOptionIds() {
    const active = [];
    W.JQ_OPTIONS_CATALOG.forEach((opt) => {
      const el = document.getElementById(opt.id);
      if (el && el.checked) active.push(opt.id);
    });
    return active;
  }

  function updateCliPreview() {
    const query = filterEl.value || ".";
    const activeIds = getActiveOptionIds();
    const indent = indentSelectEl.value;
    cliPreviewEl.textContent = W.buildCliCommand(query, activeIds, indent, cliModeEl.value, loadedFileName);
  }

  // =========================================================================
  // URL Query Param Persistence
  // =========================================================================

  function hydrateFromUrl() {
    const params = new URL(document.location).searchParams;
    const v = params.get("v");
    if (v && W.JQ_VERSIONS.some((item) => item.id === v)) {
      currentVersion = v;
    }
    const q = params.get("query");
    if (q !== null) filterEl.value = q;
    const ind = params.get("indent");
    if (ind !== null && ["", "0", "2", "4"].includes(ind)) {
      indentSelectEl.value = ind;
    }
    const outMode = params.get("out");
    if (outMode === "json" || outMode === "raw") {
      setOutputDisplayMode(outMode, false);
    }
    W.JQ_OPTIONS_CATALOG.forEach((opt) => {
      const el = document.getElementById(opt.id);
      if (!el) return;
      if (params.get(opt.id) === "true" || (opt.legacyId && params.get(opt.legacyId) === "true")) {
        el.checked = true;
      }
    });
  }

  function syncToUrl() {
    const url = new URL(document.location);
    const params = url.searchParams;
    params.set("v", currentVersion);
    params.set("query", filterEl.value);
    if (outputDisplayMode === "json") params.set("out", "json");
    else params.delete("out");
    if (indentSelectEl.value && indentSelectEl.value !== "2") {
      params.set("indent", indentSelectEl.value);
    } else {
      params.delete("indent");
    }
    W.JQ_OPTIONS_CATALOG.forEach((opt) => {
      const el = document.getElementById(opt.id);
      if (el && el.checked) params.set(opt.id, "true");
      else params.delete(opt.id);
      if (opt.legacyId) params.delete(opt.legacyId);
    });
    url.search = params.toString();
    try {
      window.history.replaceState({}, "jq Play Offline", url);
    } catch (_) {
      // Ignore under restricted origins / file://
    }
  }

  // =========================================================================
  // Live Raw jq / Valid JSON Output Mode Toggle
  // =========================================================================

  function setOutputDisplayMode(mode, shouldRender) {
    outputDisplayMode = mode === "json" ? "json" : "raw";
    const isJson = outputDisplayMode === "json";
    modeRawBtn.classList.toggle("active", !isJson);
    modeRawBtn.setAttribute("aria-pressed", String(!isJson));
    modeJsonBtn.classList.toggle("active", isJson);
    modeJsonBtn.setAttribute("aria-pressed", String(isJson));
    copyOutputBtn.textContent = isJson ? "Copy JSON" : "Copy Raw";
    if (shouldRender) {
      syncToUrl();
      renderOutputText();
    }
  }

  modeRawBtn.addEventListener("click", () => setOutputDisplayMode("raw", true));
  modeJsonBtn.addEventListener("click", () => setOutputDisplayMode("json", true));

  // =========================================================================
  // WASM Runtime (Biowasm Aioli — jq/1.7 & jq/1.6 cached separately)
  // =========================================================================

  function getCliForVersion(ver) {
    const info = W.getVersionInfo(ver);
    const target = info.wasmTarget;
    if (!cliInstances.has(target)) {
      runMetaEl.textContent = `Loading ${target} WASM…`;
      const promise = new Aioli(target, { printInterleaved: false });
      cliInstances.set(target, promise);
      promise.catch(() => cliInstances.delete(target));
    }
    return cliInstances.get(target);
  }

  function buildWasmArgs(query, activeIds, indentVal, version, forceJsonMode) {
    const args = ["--monochrome-output"];
    let emulateNul0 = false;
    const rawModeFlags = new Set(["raw-output", "join-output", "raw-output0"]);

    activeIds.forEach((id) => {
      if (forceJsonMode && rawModeFlags.has(id)) return;
      const opt = W.JQ_OPTIONS_CATALOG.find((o) => o.id === id);
      if (id === "raw-output0") {
        // jq 1.8 -0 / --raw-output0 emulated on jq 1.7 WASM via -j + \u0000
        emulateNul0 = true;
        args.push("-j");
      } else if (opt && opt.cliFlag) {
        args.push(opt.cliFlag);
      }
    });

    if (forceJsonMode && !args.includes("-c")) {
      args.push("-c");
    }

    if (indentVal !== "" && indentVal !== "2" && !activeIds.includes("tab") && !forceJsonMode) {
      args.push("--indent", String(indentVal));
    }

    let preparedQuery = W.prepareQueryForRuntime(query, version);
    if (emulateNul0) {
      preparedQuery = `(${preparedQuery}) | tostring + "\\u0000"`;
    }

    args.push(preparedQuery);
    if (!activeIds.includes("null-input")) {
      args.push("input.json");
    }

    return args;
  }

  async function execJqWithVersion(data, query, activeIds, indentVal, version, forceJsonMode) {
    const cli = await getCliForVersion(version);
    if (!activeIds.includes("null-input")) {
      await cli.fs.writeFile("input.json", data);
    }
    const args = buildWasmArgs(query, activeIds, indentVal, version, forceJsonMode);
    const res = await cli.exec("jq", args);

    let stdout = typeof res === "string" ? res : (res && res.stdout) || "";
    let stderr = typeof res === "string" ? "" : (res && res.stderr) || "";

    // jq 1.8 preserves newlines with --indent 0 (jq 1.7 collapses to single line)
    if (
      version === "1.8" &&
      indentVal === "0" &&
      !activeIds.includes("tab") &&
      !activeIds.includes("compact-output") &&
      !forceJsonMode
    ) {
      stdout = stdout.replace(/^\s+/gm, "");
    }

    return { stdout, stderr };
  }

  async function resolveStructuredValues() {
    const activeIds = getActiveOptionIds();
    const needsJsonReEval =
      lastHadRawFlag ||
      (!lastParsedValues.length && lastRawStdout.trim().length > 0);

    if (!needsJsonReEval) {
      return lastParsedValues;
    }

    const query = filterEl.value.trim() || ".";
    const check = W.validateForJqVersion(query, activeIds, "", currentVersion);
    if (!check.valid) return lastParsedValues;

    try {
      const { stdout, stderr } = await execJqWithVersion(
        inputJsonEl.value,
        query,
        activeIds,
        "",
        currentVersion,
        true
      );
      if (!stderr || !stderr.trim()) {
        const parsed = W.parseJqJsonStream(stdout);
        if (parsed.ok) return parsed.values;
      }
    } catch (_) {
      // Fallback to raw line wrapping below
    }
    return lastParsedValues;
  }

  async function renderOutputText() {
    const activeIds = getActiveOptionIds();
    if (outputDisplayMode === "json") {
      if (!lastRawStdout.trim() && lastParsedValues.length === 0) {
        outputJsonEl.value = "";
        return;
      }
      const vals = await resolveStructuredValues();
      const isNul = activeIds.includes("raw-output0");
      const jsonStr = W.toValidJsonString(vals, lastRawStdout, isNul);
      // Respect compact/indent options in Valid JSON mode
      if (activeIds.includes("compact-output")) {
        try {
          outputJsonEl.value = JSON.stringify(JSON.parse(jsonStr));
          return;
        } catch (_) {}
      } else if (activeIds.includes("tab")) {
        try {
          outputJsonEl.value = JSON.stringify(JSON.parse(jsonStr), null, "\t");
          return;
        } catch (_) {}
      } else if (indentSelectEl.value === "4" || indentSelectEl.value === "0") {
        try {
          outputJsonEl.value = JSON.stringify(JSON.parse(jsonStr), null, Number(indentSelectEl.value));
          return;
        } catch (_) {}
      }
      outputJsonEl.value = jsonStr;
      return;
    }

    // Raw jq stdout mode
    outputJsonEl.value = activeIds.includes("raw-output0")
      ? lastRawStdout.replace(/\0/g, "\\0\n")
      : lastRawStdout;
  }

  async function runJq() {
    const runId = ++activeRunId;
    const data = inputJsonEl.value;
    const query = filterEl.value.trim() || ".";
    const activeIds = getActiveOptionIds();
    const indentVal = indentSelectEl.value;

    updateCliPreview();
    syncToUrl();

    if (!data.trim() && !activeIds.includes("null-input")) {
      lastRawStdout = "";
      lastParsedValues = [];
      lastHadRawFlag = false;
      outputJsonEl.value = "";
      resultBadgeEl.textContent = "Empty";
      showError("");
      runMetaEl.textContent = `jq ${currentVersion} ready`;
      runMetaEl.classList.remove("is-exit-fail");
      return;
    }

    const check = W.validateForJqVersion(query, activeIds, indentVal, currentVersion);
    if (!check.valid) {
      showError(check.error, check.suggestion);
      runMetaEl.textContent = `Blocked (jq ${currentVersion})`;
      runMetaEl.classList.add("is-exit-fail");
      resultBadgeEl.textContent = "Version mismatch";
      return;
    }

    const t0 = performance.now();
    try {
      const { stdout, stderr } = await execJqWithVersion(
        data,
        query,
        activeIds,
        indentVal,
        currentVersion,
        false
      );
      if (runId !== activeRunId) return;

      const ms = Math.round(performance.now() - t0);
      lastRawStdout = stdout;
      lastHadRawFlag =
        activeIds.includes("raw-output") ||
        activeIds.includes("join-output") ||
        activeIds.includes("raw-output0");

      const parsed = W.parseJqJsonStream(stdout);
      lastParsedValues = parsed.ok ? parsed.values : [];

      if (stderr && stderr.trim()) {
        showError(stderr.trim());
        lastExitCode = 5;
      } else {
        showError("");
        lastExitCode = 0;
        if (activeIds.includes("exit-status")) {
          if (!stdout.trim()) {
            lastExitCode = 4; // No output
          } else if (parsed.ok && parsed.values.length > 0) {
            const lastVal = parsed.values[parsed.values.length - 1];
            if (lastVal === false || lastVal === null) lastExitCode = 1;
          }
        }
      }

      await renderOutputText();

      if (activeIds.includes("raw-output0")) {
        const count = stdout ? stdout.split("\0").filter(Boolean).length : 0;
        resultBadgeEl.textContent = `NUL Stream · ${count} items`;
      } else if (outputDisplayMode === "json") {
        try {
          const v = JSON.parse(outputJsonEl.value || "null");
          resultBadgeEl.textContent = Array.isArray(v)
            ? `Valid JSON · ${v.length} items`
            : v && typeof v === "object"
              ? `Valid JSON · ${Object.keys(v).length} keys`
              : `Valid JSON · ${v === null ? "null" : typeof v}`;
        } catch (_) {
          resultBadgeEl.textContent = "Valid JSON";
        }
      } else if (parsed.ok && parsed.values.length === 1 && Array.isArray(parsed.values[0])) {
        resultBadgeEl.textContent = `Array · ${parsed.values[0].length} items`;
      } else if (parsed.ok && parsed.values.length > 1) {
        resultBadgeEl.textContent = `JSON Stream · ${parsed.values.length} rows`;
      } else if (parsed.ok && parsed.values.length === 1) {
        const v = parsed.values[0];
        const type = v === null ? "null" : typeof v;
        resultBadgeEl.textContent =
          type === "object" ? `Object · ${Object.keys(v).length} keys` : `Value · ${type}`;
      } else {
        const lines = stdout ? stdout.split(/\r?\n/).filter(Boolean).length : 0;
        resultBadgeEl.textContent = lastHadRawFlag ? `Raw Text · ${lines} lines` : `${lines} lines`;
      }

      const exitTag = activeIds.includes("exit-status") ? ` · exit ${lastExitCode}` : "";
      runMetaEl.textContent = `jq ${currentVersion} · ${ms} ms${exitTag}`;
      runMetaEl.classList.toggle("is-exit-fail", activeIds.includes("exit-status") && lastExitCode !== 0);
    } catch (err) {
      if (runId !== activeRunId) return;
      showError(
        "Could not run jq WASM runtime: " + (err && err.message ? err.message : String(err)),
        "Check network connectivity for first-time Biowasm CDN load."
      );
      runMetaEl.textContent = "Runtime error";
      runMetaEl.classList.add("is-exit-fail");
    }
  }

  let debounceTimerRef = null;
  function delayedRunJq() {
    clearTimeout(debounceTimerRef);
    debounceTimerRef = setTimeout(() => {
      if (activeLeftTab === "tree") renderJsonTree();
      updateCursorBreadcrumb();
      runJq();
    }, 260);
  }

  // Export buttons
  copyOutputBtn.addEventListener("click", async () => {
    if (outputDisplayMode === "json") {
      const vals = await resolveStructuredValues();
      const isNul = document.getElementById("raw-output0")?.checked;
      await copyText(W.toValidJsonString(vals, lastRawStdout, isNul), copyOutputBtn, "Copied JSON!");
    } else {
      await copyText(outputJsonEl.value, copyOutputBtn, "Copied Raw!");
    }
  });

  downloadJsonBtn.addEventListener("click", async () => {
    const vals = await resolveStructuredValues();
    const isNul = document.getElementById("raw-output0")?.checked;
    const validJson = W.toValidJsonString(vals, lastRawStdout, isNul);
    triggerDownload(validJson, "jq-result.json", "application/json;charset=utf-8");
    flashButton(downloadJsonBtn, "Saved!");
  });

  async function buildCsvExport() {
    const vals = await resolveStructuredValues();
    if (vals && vals.length > 0) return W.convertValuesToCsv(vals);
    if (lastRawStdout.trim()) {
      const isNul = document.getElementById("raw-output0")?.checked;
      return W.convertValuesToCsv(lastRawStdout.split(isNul ? "\0" : /\r?\n/).filter(Boolean));
    }
    return "";
  }

  downloadCsvBtn.addEventListener("click", async () => {
    const csv = await buildCsvExport();
    if (!csv) {
      showError("No output data to export as CSV.");
      return;
    }
    triggerDownload(csv, "jq-result.csv", "text/csv;charset=utf-8");
    flashButton(downloadCsvBtn, "Saved CSV!");
  });

  copyCsvBtn.addEventListener("click", async () => {
    const csv = await buildCsvExport();
    if (!csv) {
      showError("No output data to copy as CSV.");
      return;
    }
    await copyText(csv, copyCsvBtn, "Copied CSV!");
  });

  // =========================================================================
  // Left Editor: Scope Highlight Backdrop + Right-of-Line Picker
  // =========================================================================

  function clearScopeHighlight() {
    inputBackdropEl.innerHTML = "";
    if (activeTreeScopeEl) {
      activeTreeScopeEl.classList.remove("is-in-scope");
      activeTreeScopeEl = null;
    }
  }

  function renderEditorScopeHighlight(span) {
    const text = inputJsonEl.value;
    if (!span || !text) {
      clearScopeHighlight();
      return null;
    }
    const start = Math.max(0, Math.min(text.length, span.start));
    const end = Math.max(start, Math.min(text.length, span.end));
    const before = escapeHtml(text.slice(0, start));
    const mid = escapeHtml(text.slice(start, end)) || " ";
    const after = escapeHtml(text.slice(end)) + (text.endsWith("\n") ? "\n" : "");
    inputBackdropEl.innerHTML = before + '<mark id="scopeAnchor" class="scope-highlight">' + mid + "</mark>" + after;
    inputBackdropEl.scrollTop = inputJsonEl.scrollTop;
    inputBackdropEl.scrollLeft = inputJsonEl.scrollLeft;
    return document.getElementById("scopeAnchor");
  }

  inputJsonEl.addEventListener("scroll", () => {
    inputBackdropEl.scrollTop = inputJsonEl.scrollTop;
    inputBackdropEl.scrollLeft = inputJsonEl.scrollLeft;
  });

  function updateCursorBreadcrumb() {
    const ctx = W.parseJsonContextAtOffset(inputJsonEl.value, inputJsonEl.selectionStart || 0);
    if (ctx) {
      cursorPathEl.textContent = "Path: " + ctx.path + (ctx.isNdjsonLine ? " (NDJSON)" : "");
      cursorPathEl.classList.remove("is-muted");
    } else {
      cursorPathEl.textContent = "Path: —";
      cursorPathEl.classList.add("is-muted");
    }
  }

  function closeContextMenu() {
    contextMenuEl.hidden = true;
    contextMenuEl.innerHTML = "";
    clearScopeHighlight();
  }

  function positionMenuToRightOf(anchorRect, fallbackY) {
    const paneRect = inputDropZoneEl.getBoundingClientRect();
    const menuRect = contextMenuEl.getBoundingClientRect();

    // Dock to the right edge of the left editor pane so text below stays unobstructed!
    let left = paneRect.right + 8;
    if (left + menuRect.width > window.innerWidth - 10) {
      left = Math.max(8, window.innerWidth - menuRect.width - 10);
    }

    let top = (anchorRect ? anchorRect.top : fallbackY) - 6;
    const maxTop = Math.max(8, window.innerHeight - menuRect.height - 10);
    top = Math.min(Math.max(8, top), maxTop);

    contextMenuEl.style.left = left + "px";
    contextMenuEl.style.top = top + "px";
  }

  function openContextMenuForNode(ctx, anchorRect, fallbackY) {
    const groups = W.buildContextMenuActions(ctx, currentVersion);
    if (!groups || groups.length === 0) return;

    contextMenuEl.innerHTML = "";
    const hdr = document.createElement("div");
    hdr.className = "ctx-header";
    hdr.innerHTML =
      `<span class="ctx-path">${escapeHtml(ctx.path)}</span>` +
      `<span class="ctx-type">${escapeHtml(ctx.type)} · jq ${escapeHtml(currentVersion)}</span>`;
    contextMenuEl.appendChild(hdr);

    groups.forEach((group) => {
      const grpEl = document.createElement("div");
      grpEl.className = "ctx-group";
      const titleEl = document.createElement("div");
      titleEl.className = "ctx-group-title";
      titleEl.textContent = group.title;
      grpEl.appendChild(titleEl);

      group.items.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ctx-item";
        btn.innerHTML =
          `<span class="ctx-item-label">${escapeHtml(item.label)}</span>` +
          (item.query ? `<code class="ctx-item-code">${escapeHtml(item.query)}</code>` : "");
        // Keep textarea focus intact while clicking picker items
        btn.addEventListener("mousedown", (e) => e.preventDefault());
        btn.addEventListener("click", () => {
          if (item.action === "copy-path") {
            copyText(item.value);
          } else {
            filterEl.value = item.query;
            const rawOpt = document.getElementById("raw-output");
            if (rawOpt && typeof item.rawOutput === "boolean") {
              rawOpt.checked = item.rawOutput;
            }
            runJq();
          }
          closeContextMenu();
        });
        grpEl.appendChild(btn);
      });
      contextMenuEl.appendChild(grpEl);
    });

    contextMenuEl.hidden = false;
    positionMenuToRightOf(anchorRect, fallbackY);
  }

  function showEditorPickerAtCursor(fallbackY) {
    const caret = inputJsonEl.selectionStart || 0;
    const ctx = W.parseJsonContextAtOffset(inputJsonEl.value, caret);
    if (!ctx) return false;
    updateCursorBreadcrumb();
    const span = W.getScopeSpan(ctx);
    const anchorEl = renderEditorScopeHighlight(span);
    const anchorRect = anchorEl ? anchorEl.getBoundingClientRect() : null;
    openContextMenuForNode(ctx, anchorRect, fallbackY);
    return true;
  }

  // Right-click inside editor always opens picker to the right of the line
  inputJsonEl.addEventListener("contextmenu", (e) => {
    if (showEditorPickerAtCursor(e.clientY)) {
      e.preventDefault();
    }
  });

  // Left-click inside editor (when Click picker is ON and not drag-selecting text)
  inputJsonEl.addEventListener("mouseup", (e) => {
    if (e.button !== 0 || !clickPickerToggleEl.checked) return;
    if (Math.abs((inputJsonEl.selectionEnd || 0) - (inputJsonEl.selectionStart || 0)) > 0) {
      closeContextMenu();
      return;
    }
    showEditorPickerAtCursor(e.clientY);
  });

  inputJsonEl.addEventListener("keyup", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
      updateCursorBreadcrumb();
    } else if (e.key !== "Escape") {
      closeContextMenu();
    }
  });

  // Interactive collapsible JSON tree
  function renderJsonTree() {
    jsonTreeEl.innerHTML = "";
    activeTreeScopeEl = null;
    const text = inputJsonEl.value;
    if (!text.trim()) {
      jsonTreeEl.innerHTML = '<div class="tree-empty">Paste valid JSON in the Editor tab to explore &amp; click nodes.</div>';
      return;
    }

    let ast;
    try {
      ast = W.parseJsonWithSpans(text);
    } catch (err) {
      jsonTreeEl.innerHTML = `<div class="tree-empty is-err">Invalid JSON: ${escapeHtml(err.message)}</div>`;
      return;
    }

    function buildNodeEl(node, labelText, depth) {
      const wrap = document.createElement("div");
      wrap.className = "tree-node";
      wrap.style.paddingLeft = depth > 0 ? "14px" : "0";

      const row = document.createElement("div");
      row.className = "tree-row";
      row.title = "Click or right-click to highlight scope & pick a jq filter";

      const isContainer = node.type === "object" || node.type === "array";
      const toggle = document.createElement("span");
      toggle.className = "tree-toggle";
      toggle.textContent = isContainer ? "▾" : "";
      row.appendChild(toggle);

      const labelSpan = document.createElement("span");
      labelSpan.className = "tree-key";
      labelSpan.textContent = labelText;
      row.appendChild(labelSpan);

      const valSpan = document.createElement("span");
      if (node.type === "object") {
        valSpan.className = "tree-meta";
        valSpan.textContent = `{ ${node.children.length} keys }`;
      } else if (node.type === "array") {
        valSpan.className = "tree-meta";
        valSpan.textContent = `[ ${node.children.length} items ]`;
      } else {
        valSpan.className = `tree-val tree-val-${node.type}`;
        valSpan.textContent = JSON.stringify(node.value);
      }
      row.appendChild(valSpan);

      const ctxInfo = W.findNodeAtOffset(ast, node.start, false);

      function openForTreeNode(fallbackY) {
        clearScopeHighlight();
        wrap.classList.add("is-in-scope");
        activeTreeScopeEl = wrap;
        cursorPathEl.textContent = "Path: " + ctxInfo.path;
        cursorPathEl.classList.remove("is-muted");
        openContextMenuForNode(ctxInfo, row.getBoundingClientRect(), fallbackY);
      }

      row.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openForTreeNode(e.clientY);
      });

      let childrenWrap = null;
      if (isContainer) {
        childrenWrap = document.createElement("div");
        childrenWrap.className = "tree-children";
        node.children.forEach((child, idx) => {
          const childLabel = node.type === "object" ? `${child.key}: ` : `[${idx}] `;
          childrenWrap.appendChild(buildNodeEl(child, childLabel, depth + 1));
        });
        toggle.addEventListener("click", (e) => {
          e.stopPropagation();
          const collapsed = childrenWrap.hidden;
          childrenWrap.hidden = !collapsed;
          toggle.textContent = collapsed ? "▾" : "▸";
        });
      }

      row.addEventListener("click", (e) => {
        e.stopPropagation();
        if (clickPickerToggleEl.checked) {
          openForTreeNode(e.clientY);
        } else {
          cursorPathEl.textContent = "Path: " + ctxInfo.path;
        }
      });

      wrap.appendChild(row);
      if (childrenWrap) wrap.appendChild(childrenWrap);
      return wrap;
    }

    jsonTreeEl.appendChild(buildNodeEl(ast, "(root) ", 0));
  }

  tabEditorBtn.addEventListener("click", () => {
    activeLeftTab = "editor";
    tabEditorBtn.classList.add("active");
    tabTreeBtn.classList.remove("active");
    editorStackEl.hidden = false;
    jsonTreeEl.hidden = true;
    closeContextMenu();
  });

  tabTreeBtn.addEventListener("click", () => {
    activeLeftTab = "tree";
    tabTreeBtn.classList.add("active");
    tabEditorBtn.classList.remove("active");
    editorStackEl.hidden = true;
    jsonTreeEl.hidden = false;
    closeContextMenu();
    renderJsonTree();
  });

  // Upload & Drag-and-Drop JSON file
  function loadFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      loadedFileName = file.name;
      inputJsonEl.value = reader.result;
      closeContextMenu();
      if (activeLeftTab === "tree") renderJsonTree();
      updateCursorBreadcrumb();
      runJq();
    };
    reader.readAsText(file);
  }

  uploadJsonInput.addEventListener("change", () => loadFile(uploadJsonInput.files[0]));
  ["dragenter", "dragover"].forEach((evt) => {
    inputDropZoneEl.addEventListener(evt, (e) => {
      e.preventDefault();
      inputDropZoneEl.classList.add("is-dragover");
    });
  });
  ["dragleave", "drop"].forEach((evt) => {
    inputDropZoneEl.addEventListener(evt, (e) => {
      e.preventDefault();
      inputDropZoneEl.classList.remove("is-dragover");
    });
  });
  inputDropZoneEl.addEventListener("drop", (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadFile(f);
  });

  formatInputBtn.addEventListener("click", () => {
    try {
      const parsed = JSON.parse(inputJsonEl.value);
      inputJsonEl.value = JSON.stringify(parsed, null, 2);
      closeContextMenu();
      if (activeLeftTab === "tree") renderJsonTree();
      updateCursorBreadcrumb();
      flashButton(formatInputBtn, "Formatted!");
    } catch (err) {
      showError("Input is not valid single JSON: " + err.message);
    }
  });

  // =========================================================================
  // Recipes Popover (Unix Command Equivalents)
  // =========================================================================

  function renderRecipes() {
    recipesPopoverEl.innerHTML =
      `<div class="recipes-header"><strong>jq Recipes &amp; Unix Equivalents</strong><button type="button" class="btn btn-xs btn-ghost" id="closeRecipesBtn">✕</button></div>` +
      `<div class="recipes-list"></div>`;

    const listEl = recipesPopoverEl.querySelector(".recipes-list");
    W.UNIX_RECIPES.forEach((r) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "recipe-item";
      const supported = W.versionAtLeast(currentVersion, r.minVersion);
      btn.innerHTML =
        `<div class="recipe-top">` +
          `<span class="recipe-title">${escapeHtml(r.title)}</span>` +
          `<span class="opt-ver-badge ${supported ? "" : "is-warn"}">${escapeHtml(r.minVersion)}+</span>` +
        `</div>` +
        `<div class="recipe-unix">Unix: <code>${escapeHtml(r.unix)}</code></div>` +
        `<code class="recipe-query">${escapeHtml(r.query)}</code>`;
      btn.addEventListener("click", () => {
        filterEl.value = r.query;
        W.JQ_OPTIONS_CATALOG.forEach((opt) => {
          const el = document.getElementById(opt.id);
          if (el) el.checked = r.flags.includes(opt.id);
        });
        if (!supported) {
          currentVersion = r.minVersion;
          versionSelectEl.value = currentVersion;
          updateVersionUI();
        }
        recipesPopoverEl.hidden = true;
        runJq();
      });
      listEl.appendChild(btn);
    });

    recipesPopoverEl.querySelector("#closeRecipesBtn").addEventListener("click", () => {
      recipesPopoverEl.hidden = true;
    });
  }

  recipesBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const opening = recipesPopoverEl.hidden;
    if (opening) renderRecipes();
    recipesPopoverEl.hidden = !opening;
  });

  // =========================================================================
  // Tiny In-Browser LLM Lifecycle (Load / Cancel / Unload / Delete Cache)
  // =========================================================================

  const LLM_MODELS = [
    {
      id: "onnx-community/Qwen2.5-Coder-0.5B-Instruct",
      engine: "transformers",
      slug: "Qwen2.5-Coder-0.5B-Instruct",
      shortLabel: "0.5B",
      loadLabel: "Load Tiny LLM (0.5B)",
      cachedLabel: "Load Cached 0.5B",
      approxSize: "~350 MB"
    },
    {
      id: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC",
      engine: "webllm",
      slug: "Qwen2.5-Coder-1.5B-Instruct-q4f16_1-MLC",
      shortLabel: "1.5B",
      loadLabel: "Load Coder LLM (1.5B)",
      cachedLabel: "Load Cached 1.5B",
      approxSize: "~950 MB sharded WebGPU"
    }
  ];

  function getSelectedLlmModel() {
    const val = llmModelSelectEl ? llmModelSelectEl.value : LLM_MODELS[0].id;
    return LLM_MODELS.find((m) => m.id === val) || LLM_MODELS[0];
  }

  async function purgeLegacyOnnx15bCache() {
    if (!("caches" in window)) return 0;
    let removed = 0;
    try {
      const names = await caches.keys();
      for (const name of names) {
        if (!/transformers|onnx/i.test(name)) continue;
        const cache = await caches.open(name);
        const keys = await cache.keys();
        for (const req of keys) {
          if (req.url.includes("onnx-community/Qwen2.5-Coder-1.5B-Instruct")) {
            const ok = await cache.delete(req);
            if (ok) removed++;
          }
        }
      }
      if (removed > 0) {
        pushAiLog({
          kind: "event",
          tag: "Cache",
          tone: "info",
          message: `Purged ${removed} legacy ONNX 1.5B cache entry(ies) (replaced by sharded WebLLM 1.5B).`
        });
      }
    } catch (_) {}
    return removed;
  }

  async function checkLlmCache() {
    const sel = getSelectedLlmModel();
    let selCached = false;
    let anyCached = false;
    if ("caches" in window) {
      try {
        const names = await caches.keys();
        for (const name of names) {
          if (!/transformers|onnx|webllm|mlc/i.test(name)) continue;
          const cache = await caches.open(name);
          const keys = await cache.keys();
          for (const req of keys) {
            const url = req.url;
            if (url.includes("onnx-community/Qwen2.5-Coder-1.5B-Instruct")) {
              anyCached = true;
              continue;
            }
            if (url.includes("Qwen2.5-Coder")) {
              anyCached = true;
            }
            if (url.includes(sel.slug)) {
              selCached = true;
            }
          }
        }
      } catch (_) {}
    }
    llmCachedOnDisk = selCached;
    anyLlmCachedOnDisk = anyCached;
    updateLlmButtonsUI();
    return selCached;
  }

  function updateLlmButtonsUI() {
    const sel = getSelectedLlmModel();
    if (llmModelSelectEl) llmModelSelectEl.disabled = llmLoading;

    if (llmLoading) {
      loadLlmBtn.hidden = false;
      loadLlmBtn.disabled = true;
      loadLlmBtn.textContent = `Loading ${sel.shortLabel}…`;
      unloadLlmBtn.hidden = false;
      unloadLlmBtn.textContent = "Cancel";
      deleteLlmCacheBtn.hidden = false;
      aiGenerateBtn.textContent = "Generate jq";
      return;
    }

    if (llmReady) {
      loadLlmBtn.hidden = true;
      unloadLlmBtn.hidden = false;
      unloadLlmBtn.textContent = "Unload";
      deleteLlmCacheBtn.hidden = false;
      aiGenerateBtn.textContent = "Ask Local LLM";
      aiGenerateBtn.disabled = false;
      return;
    }

    loadLlmBtn.hidden = false;
    loadLlmBtn.disabled = false;
    loadLlmBtn.textContent = llmCachedOnDisk ? sel.cachedLabel : sel.loadLabel;
    const runtimeNote = sel.engine === "webllm" ? "WebLLM MLC" : "4-bit ONNX";
    loadLlmBtn.title = `Opt-in download: ${sel.id} (${runtimeNote}, ${sel.approxSize} cached locally in browser)`;
    loadLlmBtn.classList.remove("is-success");
    unloadLlmBtn.hidden = true;
    deleteLlmCacheBtn.hidden = !anyLlmCachedOnDisk;
    aiGenerateBtn.textContent = "Generate jq";
    aiGenerateBtn.disabled = false;
  }

  function unloadLlmWorker(silent) {
    llmLoadSeq++;
    if (mlcEngine) {
      try {
        mlcEngine.unload();
      } catch (_) {}
      mlcEngine = null;
    }
    if (llmWorker) {
      try {
        llmWorker.terminate();
      } catch (_) {}
      llmWorker = null;
    }
    llmPending.forEach((p) => p.reject(new Error("LLM worker unloaded")));
    llmPending.clear();
    llmReady = false;
    llmLoading = false;
    loadedLlmModelId = "";
    llmDevice = "";
    updateLlmButtonsUI();
    if (!silent) {
      pushAiLog({ kind: "event", tag: "Unload", tone: "info", message: "LLM engine terminated and unloaded from memory." });
      setAiStatus("LLM unloaded from memory (instant mode active; cached weights kept on disk).", "info");
    }
  }

  async function deleteLlmCache() {
    unloadLlmWorker(true);
    let deletedCount = 0;
    if ("caches" in window) {
      try {
        const names = await caches.keys();
        for (const name of names) {
          if (/transformers|onnx|webllm|mlc/i.test(name)) {
            const ok = await caches.delete(name);
            if (ok) deletedCount++;
          }
        }
      } catch (err) {
        pushAiLog({ kind: "event", tag: "Cache", tone: "err", message: "Cache delete failed: " + err.message });
        setAiStatus("Error deleting browser cache: " + err.message, "warn", true);
        return;
      }
    }
    if (window.indexedDB && typeof window.indexedDB.databases === "function") {
      try {
        const dbs = await window.indexedDB.databases();
        for (const db of dbs) {
          if (db && db.name && /webllm|mlc/i.test(db.name)) {
            window.indexedDB.deleteDatabase(db.name);
            deletedCount++;
          }
        }
      } catch (_) {}
    }
    llmCachedOnDisk = false;
    anyLlmCachedOnDisk = false;
    updateLlmButtonsUI();
    const msg = deletedCount > 0
      ? `Model unloaded & deleted ${deletedCount} browser cache store(s).`
      : "Model unloaded (no cached weights found).";
    pushAiLog({ kind: "event", tag: "Cache", tone: "ok", message: msg });
    setAiStatus(msg, "ok");
  }

  function createTransformersWorker() {
    const workerSrc = `
      import { pipeline } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3";

      let generator = null;

      function formatWorkerErr(err) {
        if (typeof err === "number") {
          return "ONNX Runtime WASM memory/session error (code " + err + ")";
        }
        return err && err.message ? err.message : String(err);
      }

      self.onmessage = async (e) => {
        const msg = e.data;
        if (msg.type === "load") {
          try {
            const modelId = msg.modelId || "${LLM_MODELS[0].id}";
            const device = (self.navigator && "gpu" in self.navigator) ? "webgpu" : "wasm";
            self.postMessage({ type: "progress", text: "Initializing " + device.toUpperCase() + " runtime..." });
            generator = await pipeline(
              "text-generation",
              modelId,
              {
                dtype: "q4",
                device,
                progress_callback: (info) => {
                  if (info && typeof info.progress === "number") {
                    self.postMessage({
                      type: "progress",
                      text: (info.file || "Downloading weights") + " " + Math.round(info.progress) + "%"
                    });
                  }
                }
              }
            );
            self.postMessage({ type: "ready", device, modelId });
          } catch (err) {
            self.postMessage({ type: "load-error", error: formatWorkerErr(err) });
          }
        } else if (msg.type === "generate") {
          const t0 = performance.now();
          try {
            if (!generator) throw new Error("LLM not loaded yet");
            const genOpts = msg.isRetry
              ? { max_new_tokens: 96, do_sample: true, temperature: 0.35, top_p: 0.9, return_full_text: false }
              : { max_new_tokens: 96, do_sample: false, return_full_text: false };
            const out = await generator(msg.messages, genOpts);
            const generated = out && out[0] && out[0].generated_text;
            const rawGeneratedType = Array.isArray(generated) ? "chat-array" : typeof generated;
            const text = Array.isArray(generated)
              ? (generated[generated.length - 1]?.content || "")
              : String(generated || "");
            self.postMessage({
              type: "result",
              id: msg.id,
              text,
              rawGeneratedType,
              elapsedMs: Math.round(performance.now() - t0)
            });
          } catch (err) {
            self.postMessage({
              type: "gen-error",
              id: msg.id,
              error: formatWorkerErr(err),
              elapsedMs: Math.round(performance.now() - t0)
            });
          }
        }
      };
    `;
    const blob = new Blob([workerSrc], { type: "text/javascript" });
    return new Worker(URL.createObjectURL(blob), { type: "module" });
  }

  async function loadWebLlmModel(sel, loadToken) {
    if (!("gpu" in navigator)) {
      throw new Error("1.5B WebLLM requires WebGPU (enabled in Chrome, Edge, or Safari 18+). Switch to 0.5B for WASM CPU fallback.");
    }
    const adapter = await navigator.gpu.requestAdapter();
    if (!adapter) {
      throw new Error("1.5B WebLLM requires WebGPU (no GPU adapter found). Switch to 0.5B for WASM CPU fallback.");
    }

    // Best-effort cleanup of any legacy 1.92 GB ONNX 1.5B cache entry
    purgeLegacyOnnx15bCache();

    setAiStatus("Loading WebLLM runtime…", "info");
    const webllm = await import("https://esm.run/@mlc-ai/web-llm");
    if (loadToken !== llmLoadSeq) return;

    const workerSrc = `
      import { WebWorkerMLCEngineHandler } from "https://esm.run/@mlc-ai/web-llm";
      const handler = new WebWorkerMLCEngineHandler();
      self.onmessage = (msg) => {
        handler.onmessage(msg);
      };
      self.postMessage({ __jqMlcWorkerReady: true });
    `;
    const blob = new Blob([workerSrc], { type: "text/javascript" });
    const worker = new Worker(URL.createObjectURL(blob), { type: "module" });
    llmWorker = worker;

    await new Promise((resolve, reject) => {
      const onMsg = (e) => {
        if (e.data && e.data.__jqMlcWorkerReady) {
          worker.removeEventListener("message", onMsg);
          worker.removeEventListener("error", onErr);
          resolve();
        }
      };
      const onErr = (err) => {
        worker.removeEventListener("message", onMsg);
        worker.removeEventListener("error", onErr);
        reject(new Error((err && err.message) || "Failed to initialize WebLLM worker"));
      };
      worker.addEventListener("message", onMsg);
      worker.addEventListener("error", onErr);
    });
    if (loadToken !== llmLoadSeq) {
      worker.terminate();
      return;
    }

    const engine = await webllm.CreateWebWorkerMLCEngine(worker, sel.id, {
      initProgressCallback: (report) => {
        if (loadToken === llmLoadSeq && llmLoading && report && report.text) {
          setAiStatus(report.text, "info");
        }
      }
    });

    if (loadToken !== llmLoadSeq) {
      try { engine.unload(); } catch (_) {}
      try { worker.terminate(); } catch (_) {}
      return;
    }

    mlcEngine = engine;
    llmReady = true;
    llmLoading = false;
    llmCachedOnDisk = true;
    anyLlmCachedOnDisk = true;
    loadedLlmModelId = sel.id;
    llmDevice = "WEBGPU";
    const loadMs = Math.round(performance.now() - llmLoadStartedAt);
    updateLlmButtonsUI();
    pushAiLog({ kind: "event", tag: "Ready", tone: "ok", elapsedMs: loadMs, message: `${sel.id} ready via WebLLM on WEBGPU` });
    setAiStatus(`Local ${sel.shortLabel} coder LLM ready (WEBGPU · WebLLM). Type a prompt and click Ask Local LLM.`, "ok");
  }

  async function requestLlm(messages, isRetry) {
    if (mlcEngine) {
      const t0 = performance.now();
      const reply = await mlcEngine.chat.completions.create({
        messages,
        max_tokens: 96,
        temperature: isRetry ? 0.35 : 0.0,
        top_p: isRetry ? 0.9 : 1.0
      });
      const text =
        (reply && reply.choices && reply.choices[0] && reply.choices[0].message && reply.choices[0].message.content) || "";
      return { text, rawGeneratedType: "webllm-chat", elapsedMs: Math.round(performance.now() - t0) };
    }
    return new Promise((resolve, reject) => {
      if (!llmWorker) return reject(new Error("LLM worker not active"));
      const id = ++llmReqCounter;
      llmPending.set(id, { resolve, reject });
      llmWorker.postMessage({ type: "generate", id, messages, isRetry: Boolean(isRetry) });
    });
  }

  if (llmModelSelectEl) {
    llmModelSelectEl.addEventListener("change", async () => {
      const sel = getSelectedLlmModel();
      if (llmReady && loadedLlmModelId && loadedLlmModelId !== sel.id) {
        unloadLlmWorker(true);
        await checkLlmCache();
        pushAiLog({ kind: "event", tag: "Model", tone: "info", message: `Switched model selector to ${sel.id}.` });
        setAiStatus(`Switched to Qwen ${sel.shortLabel} — click ${llmCachedOnDisk ? sel.cachedLabel : sel.loadLabel} to initialize.`, "info");
      } else {
        await checkLlmCache();
      }
    });
  }

  loadLlmBtn.addEventListener("click", () => {
    if (llmReady || llmLoading) return;
    const sel = getSelectedLlmModel();
    const loadToken = ++llmLoadSeq;
    llmLoading = true;
    llmLoadStartedAt = performance.now();
    updateLlmButtonsUI();
    pushAiLog({
      kind: "event",
      tag: "Load",
      tone: "info",
      message: `Loading ${sel.id} (${sel.engine === "webllm" ? "WebLLM sharded WebGPU" : "Transformers.js q4"})...`
    });
    setAiStatus(`Loading Qwen2.5-Coder-${sel.shortLabel}…`, "info");

    if (sel.engine === "webllm") {
      loadWebLlmModel(sel, loadToken).catch((err) => {
        if (loadToken !== llmLoadSeq) return;
        const msg = err && err.message ? err.message : String(err);
        unloadLlmWorker(true);
        pushAiLog({ kind: "event", tag: "Error", tone: "err", message: "LLM load failed: " + msg });
        setAiStatus("LLM load failed: " + msg + " — click for logs", "warn", true);
      });
      return;
    }

    try {
      llmWorker = createTransformersWorker();
      llmWorker.onmessage = (e) => {
        if (loadToken !== llmLoadSeq) return;
        const msg = e.data;
        if (msg.type === "progress") {
          setAiStatus(msg.text, "info");
        } else if (msg.type === "ready") {
          llmReady = true;
          llmLoading = false;
          llmCachedOnDisk = true;
          anyLlmCachedOnDisk = true;
          loadedLlmModelId = msg.modelId || sel.id;
          llmDevice = msg.device.toUpperCase();
          const loadMs = Math.round(performance.now() - llmLoadStartedAt);
          updateLlmButtonsUI();
          pushAiLog({ kind: "event", tag: "Ready", tone: "ok", elapsedMs: loadMs, message: `${loadedLlmModelId} ready on ${llmDevice}` });
          setAiStatus(`Local ${sel.shortLabel} coder LLM ready (${llmDevice}). Type a prompt and click Ask Local LLM.`, "ok");
        } else if (msg.type === "load-error") {
          unloadLlmWorker(true);
          pushAiLog({ kind: "event", tag: "Error", tone: "err", message: "LLM load failed: " + msg.error });
          setAiStatus("LLM load failed: " + msg.error + " — click for logs", "warn", true);
        } else if (msg.type === "result") {
          const p = llmPending.get(msg.id);
          if (p) {
            llmPending.delete(msg.id);
            p.resolve({ text: msg.text, rawGeneratedType: msg.rawGeneratedType, elapsedMs: msg.elapsedMs });
          }
        } else if (msg.type === "gen-error") {
          const p = llmPending.get(msg.id);
          if (p) {
            llmPending.delete(msg.id);
            p.reject(new Error(msg.error));
          }
        }
      };
      llmWorker.postMessage({ type: "load", modelId: sel.id });
    } catch (err) {
      unloadLlmWorker(true);
      pushAiLog({ kind: "event", tag: "Error", tone: "err", message: "Web Worker unavailable: " + err.message });
      setAiStatus("Web Worker unavailable: " + err.message + " — click for logs", "warn", true);
    }
  });

  unloadLlmBtn.addEventListener("click", () => unloadLlmWorker(false));
  deleteLlmCacheBtn.addEventListener("click", deleteLlmCache);

  async function validateAndTestCandidate(candidate) {
    if (!candidate) return { ok: false, error: "Empty or unextractable jq filter expression", stdoutPreview: "" };
    const guard = W.validateForJqVersion(candidate, [], "", currentVersion);
    if (!guard.valid) return { ok: false, error: guard.error, stdoutPreview: "" };
    if (inputJsonEl.value.trim()) {
      const res = await execJqWithVersion(inputJsonEl.value, candidate, [], "", currentVersion, false);
      if (res.stderr && res.stderr.trim()) {
        return { ok: false, error: res.stderr.trim(), stdoutPreview: "" };
      }
      const preview = (res.stdout || "").trim();
      return {
        ok: true,
        error: "",
        stdoutPreview: preview.length > 260 ? preview.slice(0, 257) + "..." : preview
      };
    }
    return { ok: true, error: "", stdoutPreview: "" };
  }

  async function handleAiGenerate() {
    const prompt = aiPromptEl.value.trim();
    if (!prompt) {
      setAiStatus('Type a request like: "extract the users names and ages into an array" or "count by role"', "warn");
      aiPromptEl.focus();
      return;
    }

    let parsedInput = null;
    try {
      parsedInput = JSON.parse(inputJsonEl.value);
    } catch (_) {
      parsedInput = null;
    }

    const runStart = performance.now();

    if (llmReady && (llmWorker || mlcEngine)) {
      const activeModel = LLM_MODELS.find((m) => m.id === loadedLlmModelId) || getSelectedLlmModel();
      const activeModelLabel = `Qwen ${activeModel.shortLabel}`;
      aiGenerateBtn.disabled = true;
      setAiStatus(`Generating for jq ${currentVersion} via local ${activeModel.shortLabel} LLM…`, "info");
      const sample = parsedInput ? W.buildCompactJsonSample(parsedInput) : "{}";
      const attempts = [];
      let outcome = "llm-failed";
      let finalQuery = "";
      let fallbackExplanation = "";

      try {
        // Attempt 1 (deterministic greedy, grounded in user's actual JSON paths)
        const msgs1 = W.buildLlmMessages(prompt, sample, currentVersion, null, parsedInput);
        const res1 = await requestLlm(msgs1, false);
        const cand1 = W.extractJqFromLlmOutput(res1.text);
        const check1 = await validateAndTestCandidate(cand1);
        attempts.push({
          step: "Attempt 1",
          elapsedMs: res1.elapsedMs,
          rawGeneratedType: res1.rawGeneratedType,
          messages: msgs1,
          rawOutput: res1.text,
          extractedCandidate: cand1,
          validationOk: check1.ok,
          validationError: check1.error,
          stdoutPreview: check1.stdoutPreview
        });

        let winningCandidate = check1.ok ? cand1 : "";
        let lastCheck = check1;

        // Attempt 2 (runtime error + path diagnostics with light sampling)
        if (!check1.ok) {
          setAiStatus("Attempt 1 failed validation — retrying with error diagnostics…", "info");
          const msgs2 = W.buildLlmMessages(
            prompt,
            sample,
            currentVersion,
            { candidate: cand1, error: check1.error },
            parsedInput
          );
          const res2 = await requestLlm(msgs2, true);
          const cand2 = W.extractJqFromLlmOutput(res2.text);
          const check2 = await validateAndTestCandidate(cand2);
          attempts.push({
            step: "Attempt 2 (Repair)",
            elapsedMs: res2.elapsedMs,
            rawGeneratedType: res2.rawGeneratedType,
            messages: msgs2,
            rawOutput: res2.text,
            extractedCandidate: cand2,
            validationOk: check2.ok,
            validationError: check2.error,
            stdoutPreview: check2.stdoutPreview
          });
          lastCheck = check2;
          if (check2.ok) {
            winningCandidate = cand2;
            outcome = "llm-repaired";
          }
        } else {
          outcome = "llm-ok";
        }

        if (winningCandidate) {
          finalQuery = winningCandidate;
          filterEl.value = winningCandidate;
          pushAiLog({
            kind: "trace",
            prompt,
            jqVersion: currentVersion,
            modelLabel: activeModelLabel,
            device: llmDevice,
            outcome,
            totalMs: Math.round(performance.now() - runStart),
            attempts,
            finalQuery
          });
          setAiStatus(
            `${outcome === "llm-repaired" ? "Local LLM (repaired)" : "Local LLM"} (jq ${currentVersion}): ${winningCandidate} · View log`,
            "ok",
            true
          );
          runJq();
        } else {
          const instant = W.translateNlToJqInstant(prompt, parsedInput, currentVersion);
          if (instant) {
            outcome = "llm-fallback";
            finalQuery = instant.query;
            fallbackExplanation = instant.explanation;
            filterEl.value = instant.query;
            const rawOpt = document.getElementById("raw-output");
            if (rawOpt && typeof instant.rawOutput === "boolean") rawOpt.checked = instant.rawOutput;
            pushAiLog({
              kind: "trace",
              prompt,
              jqVersion: currentVersion,
              modelLabel: activeModelLabel,
              device: llmDevice,
              outcome,
              totalMs: Math.round(performance.now() - runStart),
              attempts,
              finalQuery,
              fallbackExplanation
            });
            setAiStatus(
              `LLM output failed validation; used instant compiler: ${instant.explanation} — click for log`,
              "warn",
              true
            );
            runJq();
          } else {
            outcome = "llm-failed";
            pushAiLog({
              kind: "trace",
              prompt,
              jqVersion: currentVersion,
              modelLabel: activeModelLabel,
              device: llmDevice,
              outcome,
              totalMs: Math.round(performance.now() - runStart),
              attempts
            });
            showError("LLM produced invalid jq: " + lastCheck.error);
            setAiStatus("LLM could not produce valid jq — click for log", "warn", true);
          }
        }
      } catch (err) {
        pushAiLog({
          kind: "event",
          tag: "Error",
          tone: "err",
          elapsedMs: Math.round(performance.now() - runStart),
          message: "LLM error: " + err.message
        });
        setAiStatus("LLM error: " + err.message + " — click for log", "warn", true);
      } finally {
        aiGenerateBtn.disabled = false;
      }
      return;
    }

    const instant = W.translateNlToJqInstant(prompt, parsedInput, currentVersion);
    if (instant) {
      filterEl.value = instant.query;
      const rawOpt = document.getElementById("raw-output");
      if (rawOpt && typeof instant.rawOutput === "boolean") {
        rawOpt.checked = instant.rawOutput;
      }
      pushAiLog({
        kind: "trace",
        prompt,
        jqVersion: currentVersion,
        outcome: "instant-ok",
        totalMs: Math.round(performance.now() - runStart),
        attempts: [{
          step: "Instant Schema Compiler",
          extractedCandidate: instant.query,
          validationOk: true,
          validationError: ""
        }],
        finalQuery: instant.query
      });
      setAiStatus(`Instant (jq ${currentVersion}): ${instant.explanation} · View log`, "ok", true);
      runJq();
    } else {
      pushAiLog({
        kind: "trace",
        prompt,
        jqVersion: currentVersion,
        outcome: "instant-miss",
        totalMs: Math.round(performance.now() - runStart),
        attempts: [{
          step: "Instant Schema Compiler",
          extractedCandidate: "",
          validationOk: false,
          validationError: "No instant pattern matched this prompt."
        }]
      });
      setAiStatus('No instant template matched. Try "extract the users names and ages into an array", "count by role", or load the Tiny LLM · View log', "warn", true);
    }
  }

  aiGenerateBtn.addEventListener("click", handleAiGenerate);
  aiPromptEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAiGenerate();
    }
  });

  // =========================================================================
  // Global Event Wiring
  // =========================================================================

  versionSelectEl.addEventListener("change", () => {
    currentVersion = versionSelectEl.value;
    updateVersionUI();
    runJq();
  });

  filterEl.addEventListener("input", () => {
    updateCliPreview();
    delayedRunJq();
  });

  inputJsonEl.addEventListener("input", () => {
    loadedFileName = "";
    updateCliPreview();
    closeContextMenu();
    delayedRunJq();
  });

  indentSelectEl.addEventListener("change", () => {
    updateCliPreview();
    runJq();
  });
  cliModeEl.addEventListener("change", updateCliPreview);
  copyCliBtn.addEventListener("click", () => copyText(cliPreviewEl.textContent, copyCliBtn, "Copied CLI!"));

  sampleBtn.addEventListener("click", () => {
    inputJsonEl.value = JSON.stringify(SAMPLE_JSON, null, 2);
    filterEl.value = ".users | map(select(.active == true))";
    loadedFileName = "";
    closeContextMenu();
    if (activeLeftTab === "tree") renderJsonTree();
    updateCursorBreadcrumb();
    runJq();
  });

  resetBtn.addEventListener("click", () => {
    inputJsonEl.value = "";
    filterEl.value = ".";
    outputJsonEl.value = "";
    aiPromptEl.value = "";
    loadedFileName = "";
    W.JQ_OPTIONS_CATALOG.forEach((opt) => {
      const el = document.getElementById(opt.id);
      if (el) el.checked = false;
    });
    indentSelectEl.value = "2";
    setOutputDisplayMode("raw", false);
    closeContextMenu();
    showError("");
    setAiStatus("");
    if (activeLeftTab === "tree") renderJsonTree();
    updateCursorBreadcrumb();
    runJq();
  });

  document.addEventListener("click", (e) => {
    if (
      !contextMenuEl.hidden &&
      !contextMenuEl.contains(e.target) &&
      e.target !== inputJsonEl &&
      !jsonTreeEl.contains(e.target)
    ) {
      closeContextMenu();
    }
    if (!recipesPopoverEl.hidden && !recipesPopoverEl.contains(e.target) && e.target !== recipesBtn) {
      recipesPopoverEl.hidden = true;
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeContextMenu();
      recipesPopoverEl.hidden = true;
    }
  });

  // =========================================================================
  // Initialize
  // =========================================================================

  initTheme();
  renderOptionsGrid();
  hydrateFromUrl();
  renderVersionOptions();
  updateLlmButtonsUI();
  checkLlmCache();

  if (!inputJsonEl.value.trim()) {
    inputJsonEl.value = JSON.stringify(SAMPLE_JSON, null, 2);
    loadedFileName = "";
  }
  if (!filterEl.value.trim()) {
    filterEl.value = ".";
  }

  updateCliPreview();
  updateCursorBreadcrumb();
  runJq();
})();
