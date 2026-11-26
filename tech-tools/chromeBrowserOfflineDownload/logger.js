const LOG_STORAGE_KEY = "mirror_debug_logs";
const MAX_LOG_ENTRIES = 150;

let logWriteChain = Promise.resolve();

function formatTimestamp() {
    const d = new Date();
    return d.toISOString().split("T")[1].replace("Z", "");
}

function writeLog(level, source, message, details = null) {
    const entry = {
        ts: formatTimestamp(),
        level,
        source,
        message,
        details: details ? String(details).slice(0, 500) : ""
    };

    const formatted = `[${entry.ts}] [${level}] [${source}] ${message}${entry.details ? ` | ${entry.details}` : ""
        }`;

    if (level === "ERROR") console.error(formatted);
    else if (level === "WARN") console.warn(formatted);
    else console.log(formatted);

    // Serialize writes to chrome.storage.local so logs survive service worker restarts
    logWriteChain = logWriteChain
        .then(async () => {
            const data = await chrome.storage.local.get(LOG_STORAGE_KEY);
            const logs = Array.isArray(data[LOG_STORAGE_KEY]) ? data[LOG_STORAGE_KEY] : [];
            logs.push(entry);
            if (logs.length > MAX_LOG_ENTRIES) {
                logs.splice(0, logs.length - MAX_LOG_ENTRIES);
            }
            await chrome.storage.local.set({ [LOG_STORAGE_KEY]: logs });
        })
        .catch(() => { });

    return formatted;
}

async function mirrorLogToTab(tabId, formattedLine) {
    if (!tabId) return;
    try {
        await chrome.scripting.executeScript({
            target: { tabId, frameIds: [0] },
            world: "MAIN",
            func: (line) => console.debug("%c[OfflineMirror]", "color:#58a6ff;font-weight:bold", line),
            args: [formattedLine]
        });
    } catch {
        // Ignore if tab is mid-navigation or restricted
    }
}

function logInfo(source, msg, details = null, tabId = null) {
    const line = writeLog("INFO", source, msg, details);
    if (tabId) mirrorLogToTab(tabId, line);
}

function logWarn(source, msg, details = null, tabId = null) {
    const line = writeLog("WARN", source, msg, details);
    if (tabId) mirrorLogToTab(tabId, line);
}

function logError(source, msg, err = null, tabId = null) {
    const detailStr =
        err instanceof Error ? `${err.message} (${err.stack?.split("\n")[1]?.trim() || ""})` : err;
    const line = writeLog("ERROR", source, msg, detailStr);
    if (tabId) mirrorLogToTab(tabId, line);
}

async function getDebugLogs() {
    await logWriteChain;
    const data = await chrome.storage.local.get(LOG_STORAGE_KEY);
    return Array.isArray(data[LOG_STORAGE_KEY]) ? data[LOG_STORAGE_KEY] : [];
}

async function clearDebugLogs() {
    await logWriteChain;
    await chrome.storage.local.remove(LOG_STORAGE_KEY);
}