const LOG_STORAGE_KEY = "mirror_debug_logs";
const LOG_404_STORAGE_KEY = "mirror_404_logs";
const MAX_LOG_ENTRIES = 150;
const MAX_404_ENTRIES = 2000;

let logWriteChain = Promise.resolve();

function formatTimestamp() {
    return new Date().toISOString();
}

function formatShortTime(isoStr) {
    return isoStr.split("T")[1].replace("Z", "");
}

function writeLog(level, source, message, details = null) {
    const iso = formatTimestamp();
    const entry = {
        ts: formatShortTime(iso),
        iso,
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

async function mirrorLogToTab(tabId, formattedLine, is404 = false) {
    if (!tabId) return;
    try {
        await chrome.scripting.executeScript({
            target: { tabId, frameIds: [0] },
            world: "MAIN",
            func: (line, alertStyle) => {
                if (alertStyle) {
                    console.error("%c[OfflineMirror 404]", "color:#ff7b72;font-weight:bold", line);
                } else {
                    console.debug("%c[OfflineMirror]", "color:#58a6ff;font-weight:bold", line);
                }
            },
            args: [formattedLine, is404]
        });
    } catch {
        // Ignore if tab is mid-navigation or on a PDF viewer frame
    }
}

function logInfo(source, msg, details = null, tabId = null) {
    const line = writeLog("INFO", source, msg, details);
    if (tabId) mirrorLogToTab(tabId, line, false);
}

function logWarn(source, msg, details = null, tabId = null) {
    const line = writeLog("WARN", source, msg, details);
    if (tabId) mirrorLogToTab(tabId, line, false);
}

function logError(source, msg, err = null, tabId = null) {
    const detailStr =
        err instanceof Error ? `${err.message} (${err.stack?.split("\n")[1]?.trim() || ""})` : err;
    const line = writeLog("ERROR", source, msg, detailStr);
    if (tabId) mirrorLogToTab(tabId, line, false);
}

function logNginx404({
    url,
    origin = "",
    status = 404,
    serverHeader = "",
    bodySnippet = "",
    via = "network",
    tabId = null
}) {
    const iso = formatTimestamp();
    const isNginx =
        /nginx/i.test(serverHeader) || /nginx/i.test(bodySnippet);
    const tag = isNginx ? "NGINX_404" : `HTTP_${status}`;
    const cleanSnippet = bodySnippet
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 140);

    const detailsParts = [`status=${status}`];
    if (serverHeader) detailsParts.push(`server=${serverHeader}`);
    else if (isNginx) detailsParts.push("server=nginx(body)");
    detailsParts.push(`via=${via}`);
    if (cleanSnippet) detailsParts.push(`body="${cleanSnippet}"`);

    const details = detailsParts.join(" | ");
    const line = writeLog("ERROR", tag, url, details);
    if (tabId) mirrorLogToTab(tabId, line, true);

    const record = {
        iso,
        ts: formatShortTime(iso),
        tag,
        status,
        isNginx,
        origin,
        url,
        serverHeader,
        via,
        snippet: cleanSnippet
    };

    logWriteChain = logWriteChain
        .then(async () => {
            const data = await chrome.storage.local.get(LOG_404_STORAGE_KEY);
            const list = Array.isArray(data[LOG_404_STORAGE_KEY]) ? data[LOG_404_STORAGE_KEY] : [];
            list.push(record);
            if (list.length > MAX_404_ENTRIES) {
                list.splice(0, list.length - MAX_404_ENTRIES);
            }
            await chrome.storage.local.set({ [LOG_404_STORAGE_KEY]: list });
        })
        .catch(() => { });
}

async function getDebugLogs() {
    await logWriteChain;
    const data = await chrome.storage.local.get(LOG_STORAGE_KEY);
    return Array.isArray(data[LOG_STORAGE_KEY]) ? data[LOG_STORAGE_KEY] : [];
}

async function get404Logs() {
    await logWriteChain;
    const data = await chrome.storage.local.get(LOG_404_STORAGE_KEY);
    return Array.isArray(data[LOG_404_STORAGE_KEY]) ? data[LOG_404_STORAGE_KEY] : [];
}

async function clearDebugLogs() {
    await logWriteChain;
    await chrome.storage.local.remove([LOG_STORAGE_KEY, LOG_404_STORAGE_KEY]);
}

function build404LogFileText(entries) {
    const header = [
        "# Offline Site Mirror - Persistent Nginx / 404 Error Log",
        `# Generated: ${new Date().toISOString()}`,
        `# Total 404 / Nginx Entries: ${entries.length}`,
        "# ---------------------------------------------------------------------------",
        ""
    ];

    const lines = entries.map(
        (e) =>
            `[${e.iso}] [${e.tag}] status=${e.status} server="${e.serverHeader || (e.isNginx ? "nginx" : "unknown")}" via=${e.via} url=${e.url}${e.snippet ? ` body="${e.snippet}"` : ""
            }`
    );

    return header.concat(lines).join("\n") + "\n";
}