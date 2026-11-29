importScripts("logger.js", "db.js", "rewriter.js", "zip.js");

const desiredRecordingTabs = new Map(); // tabId -> { rootOrigin: string }
const attachedTabs = new Map();         // tabId -> { rootOrigin: string }
const pendingRequests = new Map();      // `${tabId}:${requestId}` -> { url, mimeType, status, serverHeader, isError }
const inFlightFetches = new Set();
const activeCrawls = new Set();
const recent404Timestamps = new Map();  // canonicalUrl -> timestamp (deduplicates CDP + webRequest)

self.addEventListener("error", (e) => {
    logError("SW_CRASH", "Uncaught Service Worker error", e.error || e.message);
});

self.addEventListener("unhandledrejection", (e) => {
    logError("SW_REJECTION", "Unhandled Promise rejection", e.reason);
});

logInfo("SW_BOOT", "Background service worker started/woke up");

function record404Once(payload) {
    const now = Date.now();
    const prev = recent404Timestamps.get(payload.url) || 0;
    if (now - prev < 5000) return;
    recent404Timestamps.set(payload.url, now);
    logNginx404(payload);
}

function looksLikeNginx404Body(htmlText) {
    if (!htmlText) return false;
    return (
        /404\s+Not\s+Found/i.test(htmlText) &&
        /nginx/i.test(htmlText)
    );
}

function getHeaderValue(headersObjOrArray, targetName) {
    const lower = targetName.toLowerCase();
    if (!headersObjOrArray) return "";
    if (Array.isArray(headersObjOrArray)) {
        const found = headersObjOrArray.find((h) => h.name && h.name.toLowerCase() === lower);
        return found ? String(found.value || "") : "";
    }
    for (const [k, v] of Object.entries(headersObjOrArray)) {
        if (k.toLowerCase() === lower) return String(v || "");
    }
    return "";
}

function base64ToUint8(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
}

function isTextExtractableMime(mimeType) {
    return (
        mimeType.includes("html") ||
        mimeType.includes("css") ||
        mimeType.includes("javascript") ||
        mimeType.includes("ecmascript") ||
        mimeType.includes("json")
    );
}

async function saveSessionState() {
    const obj = {};
    for (const [tabId, info] of desiredRecordingTabs.entries()) {
        obj[String(tabId)] = info;
    }
    await chrome.storage.session.set({ desiredRecordingTabs: obj });
}

async function restoreSessionState() {
    const { desiredRecordingTabs: saved } = await chrome.storage.session.get("desiredRecordingTabs");
    if (!saved) return;
    for (const [tabIdStr, info] of Object.entries(saved)) {
        const tabId = Number(tabIdStr);
        if (!desiredRecordingTabs.has(tabId)) {
            desiredRecordingTabs.set(tabId, info);
            logInfo("SESSION", `Restored recording state for tab ${tabId}`, info.rootOrigin);
        }
        await ensureDebuggerAttached(tabId);
    }
}

async function ensureDebuggerAttached(tabId) {
    const session = desiredRecordingTabs.get(tabId);
    if (!session || attachedTabs.has(tabId)) return false;

    try {
        await chrome.debugger.attach({ tabId }, "1.3");
        await chrome.debugger.sendCommand({ tabId }, "Network.enable", {
            maxTotalBufferSize: 268435456,
            maxResourceBufferSize: 52428800
        });
        attachedTabs.set(tabId, session);
        logInfo("DEBUGGER", `Attached to tab ${tabId}`, session.rootOrigin, tabId);
        return true;
    } catch (err) {
        const msg = String(err?.message || err);
        if (msg.includes("Another debugger")) {
            attachedTabs.set(tabId, session);
            return true;
        }
        attachedTabs.delete(tabId);
        return false;
    }
}

restoreSessionState();

async function startCapture(tabId, tabUrl) {
    const parsed = new URL(tabUrl);
    const rootOrigin = parsed.origin;

    desiredRecordingTabs.set(tabId, { rootOrigin });
    await saveSessionState();
    logInfo("CAPTURE", `Start capture requested on tab ${tabId}`, tabUrl, tabId);
    await ensureDebuggerAttached(tabId);

    return { ok: true, rootOrigin };
}

async function stopCapture(tabId) {
    activeCrawls.delete(tabId);
    desiredRecordingTabs.delete(tabId);
    attachedTabs.delete(tabId);
    await saveSessionState();
    logInfo("CAPTURE", `Stop capture requested on tab ${tabId}`, null, tabId);

    try {
        await chrome.debugger.detach({ tabId });
    } catch {
        // Already detached
    }
    return { ok: true };
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
    if (desiredRecordingTabs.has(tabId) || attachedTabs.has(tabId)) {
        logInfo("TAB", `Tab ${tabId} closed; cleaning up session`);
        activeCrawls.delete(tabId);
        desiredRecordingTabs.delete(tabId);
        attachedTabs.delete(tabId);
        await saveSessionState();
    }
});

chrome.debugger.onDetach.addListener(async (source, reason) => {
    const tabId = source.tabId;
    if (!tabId) return;

    attachedTabs.delete(tabId);
    logWarn("DEBUGGER", `Detached from tab ${tabId}`, `reason=${reason}`, tabId);

    if (reason === "canceled_by_user") {
        activeCrawls.delete(tabId);
        desiredRecordingTabs.delete(tabId);
        await saveSessionState();
        return;
    }

    try {
        await chrome.tabs.get(tabId);
        setTimeout(() => {
            ensureDebuggerAttached(tabId);
        }, 400);
    } catch {
        activeCrawls.delete(tabId);
        desiredRecordingTabs.delete(tabId);
        await saveSessionState();
    }
});

chrome.webNavigation.onCommitted.addListener(async (details) => {
    if (!desiredRecordingTabs.has(details.tabId)) return;
    if (details.frameId === 0) {
        logInfo("NAV", `Top-frame navigation on tab ${details.tabId}`, details.url, details.tabId);
    }
    if (!attachedTabs.has(details.tabId)) {
        await ensureDebuggerAttached(details.tabId);
    }
});

async function persistFetchedBytes(url, rootOrigin, mimeType, fullBytes, tabId, serverHeader = "") {
    if (mimeType.includes("html")) {
        const preview = new TextDecoder("utf-8", { fatal: false }).decode(fullBytes.subarray(0, 2048));
        if (looksLikeNginx404Body(preview)) {
            record404Once({
                url,
                origin: rootOrigin,
                status: 404,
                serverHeader,
                bodySnippet: preview,
                via: "soft-404-html",
                tabId
            });
            return;
        }
    }

    const localPath = urlToLocalPath(url, mimeType);

    await saveResource({
        url,
        origin: rootOrigin,
        mimeType,
        localPath,
        data: fullBytes,
        timestamp: Date.now()
    });

    logInfo(
        "SAVED_DIRECT",
        `Saved ${localPath} (${(fullBytes.byteLength / 1024).toFixed(1)} KB)`,
        `mime=${mimeType}`,
        tabId
    );

    if (isTextExtractableMime(mimeType)) {
        const textContent = new TextDecoder("utf-8", { fatal: false }).decode(fullBytes);
        const links = extractSameOriginLinks(textContent, mimeType, url, rootOrigin);
        await saveDiscoveredLinks(links);
    }
}

async function fetchAndStoreDirect(tabId, url, rootOrigin, fallbackMime = "application/octet-stream") {
    if (inFlightFetches.has(url)) return;
    if (await hasResource(url)) return;

    inFlightFetches.add(url);
    try {
        let pageFetchHandled = false;
        try {
            const initRes = await chrome.scripting.executeScript({
                target: { tabId, frameIds: [0] },
                world: "MAIN",
                func: async (targetUrl) => {
                    try {
                        const resp = await fetch(targetUrl, { credentials: "include" });
                        const mime = resp.headers.get("content-type") || "";
                        const server = resp.headers.get("server") || "";
                        if (!resp.ok) {
                            const errText = await resp.text().catch(() => "");
                            return {
                                ok: false,
                                status: resp.status,
                                server,
                                bodySnippet: errText.slice(0, 500)
                            };
                        }
                        const buf = await resp.arrayBuffer();
                        const token = Math.random().toString(36).slice(2);
                        window.__mirrorTmp = window.__mirrorTmp || {};
                        window.__mirrorTmp[token] = new Uint8Array(buf);
                        return { ok: true, token, mime, server, size: buf.byteLength };
                    } catch (e) {
                        return { ok: false, error: String(e) };
                    }
                },
                args: [url]
            });

            const meta = initRes?.[0]?.result;
            if (meta && !meta.ok && meta.status) {
                pageFetchHandled = true;
                if (meta.status === 404 || /nginx/i.test(meta.server || "") || /nginx/i.test(meta.bodySnippet || "")) {
                    record404Once({
                        url,
                        origin: rootOrigin,
                        status: meta.status,
                        serverHeader: meta.server || "",
                        bodySnippet: meta.bodySnippet || "",
                        via: "page-fetch",
                        tabId
                    });
                } else {
                    logWarn("FETCH_FAIL", `HTTP ${meta.status} for ${url}`, `server=${meta.server}`, tabId);
                }
                return;
            }

            if (meta && meta.ok && meta.size > 0) {
                const CHUNK_SIZE = 2 * 1024 * 1024;
                const fullBytes = new Uint8Array(meta.size);

                for (let offset = 0; offset < meta.size; offset += CHUNK_SIZE) {
                    const length = Math.min(CHUNK_SIZE, meta.size - offset);
                    const chunkRes = await chrome.scripting.executeScript({
                        target: { tabId, frameIds: [0] },
                        world: "MAIN",
                        func: (token, off, len) => {
                            const arr = window.__mirrorTmp?.[token];
                            if (!arr) return null;
                            const slice = arr.subarray(off, off + len);
                            let binary = "";
                            const step = 8192;
                            for (let i = 0; i < slice.length; i += step) {
                                binary += String.fromCharCode.apply(null, slice.subarray(i, i + step));
                            }
                            return btoa(binary);
                        },
                        args: [meta.token, offset, length]
                    });

                    const b64 = chunkRes?.[0]?.result;
                    if (!b64) throw new Error(`Missing chunk at offset ${offset} for ${url}`);
                    fullBytes.set(base64ToUint8(b64), offset);
                }

                await chrome.scripting
                    .executeScript({
                        target: { tabId, frameIds: [0] },
                        world: "MAIN",
                        func: (token) => {
                            if (window.__mirrorTmp) delete window.__mirrorTmp[token];
                        },
                        args: [meta.token]
                    })
                    .catch(() => { });

                const mimeType = (meta.mime || fallbackMime).split(";")[0].trim().toLowerCase();
                await persistFetchedBytes(url, rootOrigin, mimeType, fullBytes, tabId, meta.server || "");
                pageFetchHandled = true;
            }
        } catch {
            // Fall through to service worker fetch
        }

        if (!pageFetchHandled && !(await hasResource(url))) {
            const resp = await fetch(url, { credentials: "include" });
            const server = resp.headers.get("server") || "";
            if (!resp.ok) {
                const errText = await resp.text().catch(() => "");
                if (resp.status === 404 || /nginx/i.test(server) || /nginx/i.test(errText)) {
                    record404Once({
                        url,
                        origin: rootOrigin,
                        status: resp.status,
                        serverHeader: server,
                        bodySnippet: errText.slice(0, 500),
                        via: "sw-fetch",
                        tabId
                    });
                } else {
                    logWarn("FETCH_FAIL", `Direct fetch failed for ${url}`, `status=${resp.status}`, tabId);
                }
                return;
            }
            const buf = await resp.arrayBuffer();
            if (!buf.byteLength) return;

            const mimeType = (resp.headers.get("content-type") || fallbackMime)
                .split(";")[0]
                .trim()
                .toLowerCase();
            await persistFetchedBytes(url, rootOrigin, mimeType, new Uint8Array(buf), tabId, server);
        }
    } catch (err) {
        logError("FETCH_ERR", `Error storing ${url}`, err, tabId);
    } finally {
        inFlightFetches.delete(url);
    }
}

// Intercepts all completed responses including 404s and extracts the Server: nginx header
chrome.webRequest.onCompleted.addListener(
    (details) => {
        const session = desiredRecordingTabs.get(details.tabId);
        if (!session) return;
        if (!details.url || !details.url.startsWith("http")) return;

        const canonical = normalizeCanonicalUrl(details.url);
        if (!canonical) return;

        let parsed;
        try {
            parsed = new URL(canonical);
        } catch {
            return;
        }
        if (parsed.origin !== session.rootOrigin) return;

        const serverHeader = getHeaderValue(details.responseHeaders, "server");

        if (details.statusCode === 404 || (details.statusCode >= 400 && /nginx/i.test(serverHeader))) {
            record404Once({
                url: canonical,
                origin: session.rootOrigin,
                status: details.statusCode,
                serverHeader,
                via: "webRequest",
                tabId: details.tabId
            });
            return;
        }

        if (details.statusCode < 200 || details.statusCode >= 300) return;

        setTimeout(() => {
            fetchAndStoreDirect(details.tabId, canonical, session.rootOrigin);
        }, 300);
    },
    { urls: ["<all_urls>"] },
    ["responseHeaders"]
);

chrome.debugger.onEvent.addListener(async (source, method, params) => {
    const tabId = source.tabId;
    const session = desiredRecordingTabs.get(tabId);
    if (!session) return;

    const key = `${tabId}:${params.requestId}`;

    if (method === "Network.responseReceived") {
        const { url, mimeType, status, headers } = params.response;
        if (!url || !url.startsWith("http")) return;

        const canonical = normalizeCanonicalUrl(url);
        if (!canonical) return;

        const parsed = new URL(canonical);
        if (parsed.origin !== session.rootOrigin) return;

        const normalizedMime = (mimeType || "application/octet-stream")
            .split(";")[0]
            .trim()
            .toLowerCase();
        const serverHeader = getHeaderValue(headers, "server");

        if (status === 404 || (status >= 400 && /nginx/i.test(serverHeader))) {
            pendingRequests.set(key, {
                url: canonical,
                mimeType: normalizedMime,
                status,
                serverHeader,
                isError: true
            });
            return;
        }

        if (status >= 200 && status < 300) {
            if (normalizedMime.includes("pdf") || /\.pdf(\?|$)/i.test(canonical)) {
                logInfo("PDF_DETECTED", `PDF response intercepted; routing to direct fetch`, canonical, tabId);
                fetchAndStoreDirect(tabId, canonical, session.rootOrigin, "application/pdf");
                return;
            }

            pendingRequests.set(key, {
                url: canonical,
                mimeType: normalizedMime,
                status,
                serverHeader,
                isError: false
            });
        }
    } else if (method === "Network.loadingFinished") {
        const meta = pendingRequests.get(key);
        pendingRequests.delete(key);
        if (!meta) return;

        if (meta.isError) {
            let bodySnippet = "";
            try {
                const res = await chrome.debugger.sendCommand(
                    { tabId },
                    "Network.getResponseBody",
                    { requestId: params.requestId }
                );
                if (res?.body) {
                    bodySnippet = res.base64Encoded
                        ? new TextDecoder("utf-8", { fatal: false }).decode(base64ToUint8(res.body))
                        : res.body;
                }
            } catch {
                // Body unavailable; log from headers alone
            }

            record404Once({
                url: meta.url,
                origin: session.rootOrigin,
                status: meta.status,
                serverHeader: meta.serverHeader,
                bodySnippet,
                via: "debugger",
                tabId
            });
            return;
        }

        try {
            const res = await chrome.debugger.sendCommand(
                { tabId },
                "Network.getResponseBody",
                { requestId: params.requestId }
            );
            if (!res || res.body === undefined) {
                fetchAndStoreDirect(tabId, meta.url, session.rootOrigin, meta.mimeType);
                return;
            }

            const dataBytes = res.base64Encoded
                ? base64ToUint8(res.body)
                : new TextEncoder().encode(res.body);

            const textContent = isTextExtractableMime(meta.mimeType)
                ? res.base64Encoded
                    ? new TextDecoder("utf-8", { fatal: false }).decode(dataBytes)
                    : res.body
                : "";

            if (meta.mimeType.includes("html") && looksLikeNginx404Body(textContent)) {
                record404Once({
                    url: meta.url,
                    origin: session.rootOrigin,
                    status: 404,
                    serverHeader: meta.serverHeader,
                    bodySnippet: textContent,
                    via: "debugger-soft-404",
                    tabId
                });
                return;
            }

            const localPath = urlToLocalPath(meta.url, meta.mimeType);

            await saveResource({
                url: meta.url,
                origin: session.rootOrigin,
                mimeType: meta.mimeType,
                localPath,
                data: dataBytes,
                timestamp: Date.now()
            });

            if (textContent) {
                const links = extractSameOriginLinks(
                    textContent,
                    meta.mimeType,
                    meta.url,
                    session.rootOrigin
                );
                await saveDiscoveredLinks(links);
            }
        } catch (err) {
            logWarn("CDP_BODY_FALLBACK", `getResponseBody failed for ${meta.url}`, err?.message || err, tabId);
            fetchAndStoreDirect(tabId, meta.url, session.rootOrigin, meta.mimeType);
        }
    } else if (method === "Network.loadingFailed") {
        const meta = pendingRequests.get(key);
        pendingRequests.delete(key);
        if (meta?.isError) {
            record404Once({
                url: meta.url,
                origin: session.rootOrigin,
                status: meta.status,
                serverHeader: meta.serverHeader,
                via: "debugger",
                tabId
            });
        }
    }
});

async function scanLiveDomLinks(tabId, origin) {
    try {
        const [{ result }] = await chrome.scripting.executeScript({
            target: { tabId, allFrames: true },
            world: "MAIN",
            func: () => {
                const refs = [];
                document
                    .querySelectorAll("a[href], iframe[src], frame[src], embed[src], object[data], img[src]")
                    .forEach((el) => {
                        const val = el.getAttribute("href") || el.getAttribute("src") || el.getAttribute("data");
                        if (val) refs.push(val);
                    });
                return refs;
            }
        });

        if (!result?.length) return;
        const links = [];
        for (const raw of result) {
            const canonical = normalizeCanonicalUrl(raw, origin + "/");
            if (!canonical) continue;
            if (new URL(canonical).origin !== origin) continue;
            const isAsset = /\.(pdf|png|jpe?g|gif|svg|webp|css|js)(\?|$)/i.test(canonical);
            links.push({ url: canonical, origin, isAsset });
        }
        await saveDiscoveredLinks(links);
    } catch (err) {
        logWarn("DOM_SCAN", "Partial DOM scan error (expected on PDF frame)", err?.message || err, tabId);
    }
}

async function crawlDiscoveredLinks(tabId, origin, { drainAll = false, batchSize = 25 } = {}) {
    activeCrawls.add(tabId);
    let totalFetched = 0;
    logInfo("CRAWL", `Started auto-crawl for ${origin}`, null, tabId);

    try {
        await scanLiveDomLinks(tabId, origin);

        while (activeCrawls.has(tabId)) {
            const [resources, links] = await Promise.all([
                getResourcesByOrigin(origin),
                getLinksByOrigin(origin)
            ]);

            const capturedSet = new Set(resources.map((r) => r.url));
            const unvisited = links.filter((l) => !capturedSet.has(l.url));

            if (!unvisited.length) {
                logInfo("CRAWL", `Auto-crawl completed. Fetched ${totalFetched} items.`, null, tabId);
                return { fetched: totalFetched, remaining: 0 };
            }

            unvisited.sort((a, b) => Number(Boolean(b.isAsset)) - Number(Boolean(a.isAsset)));
            const queue = unvisited.slice(0, batchSize).map((l) => l.url);

            const concurrency = 3;
            for (let i = 0; i < queue.length; i += concurrency) {
                if (!activeCrawls.has(tabId)) break;
                const chunk = queue.slice(i, i + concurrency);
                await Promise.all(
                    chunk.map(async (targetUrl) => {
                        await fetchAndStoreDirect(tabId, targetUrl, origin);
                        if (await hasResource(targetUrl)) {
                            totalFetched++;
                        }
                    })
                );
                await new Promise((r) => setTimeout(r, 100));
            }

            const [postResources, postLinks] = await Promise.all([
                getResourcesByOrigin(origin),
                getLinksByOrigin(origin)
            ]);
            const postCaptured = new Set(postResources.map((r) => r.url));
            const attemptedSet = new Set(queue);

            const deadUrls = postLinks
                .filter((l) => !postCaptured.has(l.url) && attemptedSet.has(l.url))
                .map((l) => l.url);

            if (deadUrls.length) {
                await deleteLinks(deadUrls);
            }

            const remainingCount = postLinks.filter(
                (l) => !postCaptured.has(l.url) && !attemptedSet.has(l.url)
            ).length;

            if (!drainAll || remainingCount === 0) {
                logInfo("CRAWL", `Batch finished. Fetched=${totalFetched}, Remaining=${remainingCount}`, null, tabId);
                return { fetched: totalFetched, remaining: remainingCount };
            }
        }
    } catch (err) {
        logError("CRAWL_ERR", "Auto-crawl aborted with error", err, tabId);
        throw err;
    } finally {
        activeCrawls.delete(tabId);
    }

    return { fetched: totalFetched, remaining: 0 };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    (async () => {
        try {
            await restoreSessionState();

            if (msg.type === "GET_STATUS") {
                const isRecording = desiredRecordingTabs.has(msg.tabId);
                const debuggerActive = attachedTabs.has(msg.tabId);
                const isCrawling = activeCrawls.has(msg.tabId);
                const [resources, links, logs, logs404] = await Promise.all([
                    getResourcesByOrigin(msg.origin),
                    getLinksByOrigin(msg.origin),
                    getDebugLogs(),
                    get404Logs()
                ]);
                const capturedSet = new Set(resources.map((r) => r.url));
                const unvisitedCount = links.filter((l) => !capturedSet.has(l.url)).length;
                const pdfCount = resources.filter((r) => r.mimeType.includes("pdf")).length;
                const imageCount = resources.filter((r) => r.mimeType.startsWith("image/")).length;

                sendResponse({
                    ok: true,
                    isRecording,
                    debuggerActive,
                    isCrawling,
                    capturedCount: resources.length,
                    unvisitedCount,
                    pdfCount,
                    imageCount,
                    error404Count: logs404.length,
                    logs,
                    logs404
                });
            } else if (msg.type === "START_CAPTURE") {
                sendResponse(await startCapture(msg.tabId, msg.url));
            } else if (msg.type === "STOP_CAPTURE") {
                sendResponse(await stopCapture(msg.tabId));
            } else if (msg.type === "CRAWL_ALL") {
                const res = await crawlDiscoveredLinks(msg.tabId, msg.origin, {
                    drainAll: true,
                    batchSize: 25
                });
                sendResponse({ ok: true, ...res });
            } else if (msg.type === "STOP_CRAWL") {
                activeCrawls.delete(msg.tabId);
                sendResponse({ ok: true });
            } else if (msg.type === "CLEAR_DATA") {
                await clearOriginData(msg.origin);
                logInfo("DB", `Cleared IndexedDB data for ${msg.origin}`);
                sendResponse({ ok: true });
            } else if (msg.type === "CLEAR_LOGS") {
                await clearDebugLogs();
                sendResponse({ ok: true });
            }
        } catch (err) {
            logError("MSG_HANDLER", `Error handling ${msg.type}`, err);
            sendResponse({ ok: false, error: err.message || String(err) });
        }
    })();
    return true;
});