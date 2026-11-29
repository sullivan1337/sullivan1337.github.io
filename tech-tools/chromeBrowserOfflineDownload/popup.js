let currentTab = null;
let currentOrigin = null;
let isRecording = false;
let isCrawling = false;
let latestLogs = [];
let latest404Logs = [];

const originLabel = document.getElementById("originLabel");
const capturedCountEl = document.getElementById("capturedCount");
const unvisitedCountEl = document.getElementById("unvisitedCount");
const error404CountEl = document.getElementById("error404Count");
const imageCountEl = document.getElementById("imageCount");
const pdfCountEl = document.getElementById("pdfCount");
const toggleBtn = document.getElementById("toggleBtn");
const crawlBtn = document.getElementById("crawlBtn");
const exportBtn = document.getElementById("exportBtn");
const clearBtn = document.getElementById("clearBtn");
const statusText = document.getElementById("statusText");
const logBox = document.getElementById("logBox");
const saveLogBtn = document.getElementById("saveLogBtn");
const copyLogsBtn = document.getElementById("copyLogsBtn");
const clearLogsBtn = document.getElementById("clearLogsBtn");

function setStatus(msg) {
    statusText.textContent = msg;
}

function renderLogs(logs) {
    latestLogs = logs || [];
    const wasAtBottom = logBox.scrollHeight - logBox.scrollTop - logBox.clientHeight < 24;

    logBox.innerHTML = latestLogs
        .map((entry) => {
            const line = `[${entry.ts}] [${entry.level}] [${entry.source}] ${entry.message}${entry.details ? ` | ${entry.details}` : ""
                }`;
            const escaped = line
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;");
            return `<div class="log-${entry.level}">${escaped}</div>`;
        })
        .join("");

    if (wasAtBottom) {
        logBox.scrollTop = logBox.scrollHeight;
    }
}

async function refreshStatus() {
    if (!currentTab || !currentOrigin) return;
    const res = await chrome.runtime.sendMessage({
        type: "GET_STATUS",
        tabId: currentTab.id,
        origin: currentOrigin
    });

    if (!res || !res.ok) return;

    isRecording = res.isRecording;
    isCrawling = res.isCrawling;
    latest404Logs = res.logs404 || [];
    capturedCountEl.textContent = res.capturedCount;
    unvisitedCountEl.textContent = res.unvisitedCount;
    error404CountEl.textContent = res.error404Count || 0;
    imageCountEl.textContent = res.imageCount;
    pdfCountEl.textContent = res.pdfCount;
    renderLogs(res.logs);

    if (isRecording) {
        toggleBtn.textContent = "Stop Capturing Tab";
        toggleBtn.className = "danger";
        if (!isCrawling) {
            setStatus(
                res.debuggerActive
                    ? "Recording active (Debugger + WebRequest)"
                    : "Recording active (PDF-iframe fallback mode)"
            );
        }
    } else {
        toggleBtn.textContent = "Start Capturing Tab";
        toggleBtn.className = "primary";
    }

    if (isCrawling) {
        crawlBtn.textContent = "Stop Auto-Crawl";
        crawlBtn.className = "danger";
        crawlBtn.disabled = false;
    } else {
        crawlBtn.textContent = "Auto-Crawl All PDFs, PNGs & Links";
        crawlBtn.className = "";
        crawlBtn.disabled = !isRecording || res.unvisitedCount === 0;
    }

    exportBtn.disabled = res.capturedCount === 0;
}

toggleBtn.addEventListener("click", async () => {
    toggleBtn.disabled = true;
    if (!isRecording) {
        setStatus("Starting capture & reloading tab...");
        const res = await chrome.runtime.sendMessage({
            type: "START_CAPTURE",
            tabId: currentTab.id,
            url: currentTab.url
        });
        if (res.ok) {
            await chrome.tabs.reload(currentTab.id);
        } else {
            setStatus(`Error: ${res.error}`);
        }
    } else {
        await chrome.runtime.sendMessage({
            type: "STOP_CAPTURE",
            tabId: currentTab.id
        });
        setStatus("Capture stopped.");
    }
    toggleBtn.disabled = false;
    await refreshStatus();
});

crawlBtn.addEventListener("click", async () => {
    if (isCrawling) {
        await chrome.runtime.sendMessage({
            type: "STOP_CRAWL",
            tabId: currentTab.id
        });
        setStatus("Stopping crawl after current batch...");
        return;
    }

    setStatus("Downloading all queued PNGs, PDFs & pages...");
    chrome.runtime.sendMessage(
        {
            type: "CRAWL_ALL",
            tabId: currentTab.id,
            origin: currentOrigin
        },
        async (res) => {
            if (res && res.ok) {
                setStatus(`Finished! Downloaded ${res.fetched} resources.`);
            } else if (res) {
                setStatus(`Crawl error: ${res.error}`);
            }
            await refreshStatus();
        }
    );
    await refreshStatus();
});

exportBtn.addEventListener("click", async () => {
    exportBtn.disabled = true;
    setStatus("Rewriting links & building offline ZIP...");

    try {
        const [resources, all404s] = await Promise.all([
            getResourcesByOrigin(currentOrigin),
            get404Logs()
        ]);
        if (!resources.length) throw new Error("No captured resources found.");

        const pathMap = new Map();
        const usedPaths = new Set();

        for (const res of resources) {
            let candidate = res.localPath || urlToLocalPath(res.url, res.mimeType);
            if (usedPaths.has(candidate)) {
                const dotIdx = candidate.lastIndexOf(".");
                const stem = dotIdx !== -1 ? candidate.slice(0, dotIdx) : candidate;
                const ext = dotIdx !== -1 ? candidate.slice(dotIdx) : "";
                let counter = 2;
                while (usedPaths.has(`${stem}_${counter}${ext}`)) counter++;
                candidate = `${stem}_${counter}${ext}`;
            }
            usedPaths.add(candidate);
            pathMap.set(res.url, candidate);
        }

        const encoder = new TextEncoder();
        const decoder = new TextDecoder("utf-8", { fatal: false });
        const zipEntries = [];

        for (const res of resources) {
            const localPath = pathMap.get(res.url);
            const rawBytes = res.data instanceof Uint8Array ? res.data : new Uint8Array(res.data);
            let fileBytes;

            if (res.mimeType.includes("html") || res.mimeType.includes("css")) {
                const rawText = decoder.decode(rawBytes);
                const rewrittenText = rewriteDocumentLinks(
                    rawText,
                    res.mimeType,
                    res.url,
                    localPath,
                    pathMap
                );
                fileBytes = encoder.encode(rewrittenText);
            } else {
                fileBytes = rawBytes;
            }

            zipEntries.push({ path: localPath, data: fileBytes });
        }

        // Include persistent Nginx / 404 log file inside the exported archive
        const origin404s = all404s.filter((e) => !e.origin || e.origin === currentOrigin);
        if (origin404s.length) {
            zipEntries.push({
                path: "_nginx_404_errors.log",
                data: encoder.encode(build404LogFileText(origin404s))
            });
        }

        const zipBytes = buildZipArchive(zipEntries);
        const blob = new Blob([zipBytes], { type: "application/zip" });
        const blobUrl = URL.createObjectURL(blob);
        const hostname = new URL(currentOrigin).hostname.replace(/[^a-zA-Z0-9.-]/g, "_");

        await chrome.downloads.download({
            url: blobUrl,
            filename: `${hostname}-offline-site.zip`,
            saveAs: true
        });

        setStatus(`Exported ${zipEntries.length} files to ZIP!`);
    } catch (err) {
        setStatus(`Export error: ${err.message || err}`);
    } finally {
        exportBtn.disabled = false;
    }
});

clearBtn.addEventListener("click", async () => {
    await chrome.runtime.sendMessage({
        type: "CLEAR_DATA",
        origin: currentOrigin
    });
    setStatus("Cleared stored data for this origin.");
    await refreshStatus();
});

saveLogBtn.addEventListener("click", async () => {
    const all404s = await get404Logs();
    const logText = build404LogFileText(all404s);
    const blob = new Blob([logText], { type: "text/plain;charset=utf-8" });
    const blobUrl = URL.createObjectURL(blob);
    const hostname = new URL(currentOrigin).hostname.replace(/[^a-zA-Z0-9.-]/g, "_");

    await chrome.downloads.download({
        url: blobUrl,
        filename: `${hostname}-nginx-404.log`,
        saveAs: true
    });
    setStatus(`Saved ${all404s.length} 404/nginx log entries.`);
});

copyLogsBtn.addEventListener("click", async () => {
    const text = latestLogs
        .map(
            (e) =>
                `[${e.ts}] [${e.level}] [${e.source}] ${e.message}${e.details ? ` | ${e.details}` : ""}`
        )
        .join("\n");
    await navigator.clipboard.writeText(text);
    setStatus("Copied debug logs to clipboard.");
});

clearLogsBtn.addEventListener("click", async () => {
    await chrome.runtime.sendMessage({ type: "CLEAR_LOGS" });
    logBox.innerHTML = "";
    setStatus("Debug & 404 logs cleared.");
});

(async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !tab.url.startsWith("http")) {
        originLabel.textContent = "Open an http:// or https:// website first.";
        toggleBtn.disabled = true;
        crawlBtn.disabled = true;
        exportBtn.disabled = true;
        return;
    }
    currentTab = tab;
    currentOrigin = new URL(tab.url).origin;
    originLabel.textContent = currentOrigin;

    await refreshStatus();
    setInterval(refreshStatus, 1000);
})();