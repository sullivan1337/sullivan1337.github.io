function normalizeCanonicalUrl(rawUrl, baseUrl = null) {
    try {
        const u = baseUrl ? new URL(rawUrl, baseUrl) : new URL(rawUrl);
        if (u.protocol !== "http:" && u.protocol !== "https:") return null;
        u.hash = "";
        return u.href;
    } catch {
        return null;
    }
}

function urlToLocalPath(canonicalUrl, mimeType = "") {
    const u = new URL(canonicalUrl);
    let pathname = decodeURIComponent(u.pathname);

    if (pathname.endsWith("/")) {
        pathname += "index.html";
    }

    pathname = pathname.replace(/^\/+/, "");
    if (!pathname) pathname = "index.html";

    const segments = pathname.split("/").map((seg) =>
        seg.replace(/[<>:"|?*\\]/g, "_")
    );

    let filename = segments.pop();
    const extMatch = filename.match(/(\.[a-zA-Z0-9]{1,8})$/);
    let ext = extMatch ? extMatch[1] : "";
    let base = ext ? filename.slice(0, -ext.length) : filename;

    if (u.search) {
        const safeQuery = u.search
            .slice(1)
            .replace(/[^a-zA-Z0-9._-]/g, "_")
            .slice(0, 80);
        base += `__${safeQuery}`;
    }

    if (!ext) {
        if (mimeType.includes("html")) ext = ".html";
        else if (mimeType.includes("css")) ext = ".css";
        else if (mimeType.includes("javascript")) ext = ".js";
        else if (mimeType.includes("json")) ext = ".json";
        else if (mimeType.includes("pdf")) ext = ".pdf";
        else if (mimeType.includes("png")) ext = ".png";
        else if (mimeType.includes("jpeg") || mimeType.includes("jpg")) ext = ".jpg";
        else if (mimeType.includes("svg")) ext = ".svg";
        else if (mimeType.includes("gif")) ext = ".gif";
        else if (mimeType.includes("webp")) ext = ".webp";
        else ext = ".html";
    }

    segments.push(base + ext);
    return segments.join("/");
}

function computeRelativePath(fromLocalPath, toLocalPath) {
    const fromParts = fromLocalPath.split("/");
    const toParts = toLocalPath.split("/");
    fromParts.pop();

    let common = 0;
    while (
        common < fromParts.length &&
        common < toParts.length &&
        fromParts[common] === toParts[common]
    ) {
        common++;
    }

    const upCount = fromParts.length - common;
    const relParts = [];
    for (let i = 0; i < upCount; i++) relParts.push("..");
    relParts.push(...toParts.slice(common));

    return relParts.join("/") || "./";
}

function extractSameOriginLinks(content, mimeType, baseUrl, rootOrigin) {
    const discovered = new Map();

    const addCandidate = (rawRef, isAsset = false, customBase = baseUrl) => {
        if (!rawRef) return;
        const trimmed = rawRef.trim();
        if (
            !trimmed ||
            trimmed.startsWith("#") ||
            trimmed.startsWith("data:") ||
            trimmed.startsWith("javascript:") ||
            trimmed.startsWith("mailto:") ||
            trimmed.startsWith("tel:")
        ) {
            return;
        }
        const canonical = normalizeCanonicalUrl(trimmed, customBase);
        if (!canonical) return;
        const parsed = new URL(canonical);
        if (parsed.origin !== rootOrigin) return;

        if (!discovered.has(canonical)) {
            discovered.set(canonical, {
                url: canonical,
                origin: rootOrigin,
                isAsset
            });
        }
    };

    if (mimeType.includes("html")) {
        const attrRegex = /\b(href|src|data-src|data|action|poster)\s*=\s*(["'])(.*?)\2/gi;
        let match;
        while ((match = attrRegex.exec(content)) !== null) {
            const attr = match[1].toLowerCase();
            const val = match[3];
            const isAsset =
                attr === "poster" ||
                /\.(pdf|css|js|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot)(\?|$)/i.test(val);
            addCandidate(val, isAsset);
        }

        const srcsetRegex = /\bsrcset\s*=\s*(["'])(.*?)\1/gi;
        while ((match = srcsetRegex.exec(content)) !== null) {
            const entries = match[2].split(",");
            for (const entry of entries) {
                const urlPart = entry.trim().split(/\s+/)[0];
                addCandidate(urlPart, true);
            }
        }
    }

    if (mimeType.includes("html") || mimeType.includes("css")) {
        const cssUrlRegex = /url\(\s*(["']?)(.*?)\1\s*\)/gi;
        let match;
        while ((match = cssUrlRegex.exec(content)) !== null) {
            addCandidate(match[2], true);
        }
    }

    // Scan JS / JSON for PDFs, PNGs, and sub-pages (e.g., parts_data.js, eb2k2htmlscript.js)
    if (mimeType.includes("javascript") || mimeType.includes("ecmascript") || mimeType.includes("json")) {
        const refLiteralRegex = /(["'])([^"'\\\r\n]+\.(?:png|jpe?g|gif|webp|svg|pdf|html?)(?:\?[^"'\\\r\n]*)?)\1/gi;
        const isPartsDataScript = /parts_data/i.test(baseUrl);
        const partsDirBase = `${rootOrigin}/parts/`;
        const rootBase = `${rootOrigin}/`;

        let match;
        while ((match = refLiteralRegex.exec(content)) !== null) {
            const ref = match[2];
            const isAsset = !/\.html?(\?|$)/i.test(ref);
            addCandidate(ref, isAsset, baseUrl);
            addCandidate(ref, isAsset, rootBase);

            if (isPartsDataScript && !ref.includes("/")) {
                addCandidate(ref, true, partsDirBase);
            }
        }
    }

    return Array.from(discovered.values());
}

function rewriteDocumentLinks(content, mimeType, baseUrl, currentLocalPath, pathMap) {
    const rewriteRef = (rawRef) => {
        if (!rawRef) return rawRef;
        const trimmed = rawRef.trim();
        if (
            !trimmed ||
            trimmed.startsWith("#") ||
            trimmed.startsWith("data:") ||
            trimmed.startsWith("javascript:") ||
            trimmed.startsWith("mailto:")
        ) {
            return rawRef;
        }

        try {
            const resolved = new URL(trimmed, baseUrl);
            const hash = resolved.hash || "";
            resolved.hash = "";
            const targetLocalPath = pathMap.get(resolved.href);
            if (!targetLocalPath) return rawRef;

            return computeRelativePath(currentLocalPath, targetLocalPath) + hash;
        } catch {
            return rawRef;
        }
    };

    let output = content;

    if (mimeType.includes("html")) {
        output = output.replace(/<base\b[^>]*>/gi, "");

        output = output.replace(
            /\b(href|src|data-src|data|action|poster)\s*=\s*(["'])(.*?)\2/gi,
            (full, attr, quote, val) => `${attr}=${quote}${rewriteRef(val)}${quote}`
        );

        output = output.replace(
            /\bsrcset\s*=\s*(["'])(.*?)\1/gi,
            (full, quote, val) => {
                const rewrittenEntries = val.split(",").map((entry) => {
                    const parts = entry.trim().split(/\s+/);
                    if (!parts[0]) return entry;
                    parts[0] = rewriteRef(parts[0]);
                    return parts.join(" ");
                });
                return `srcset=${quote}${rewrittenEntries.join(", ")}${quote}`;
            }
        );
    }

    if (mimeType.includes("html") || mimeType.includes("css")) {
        output = output.replace(
            /url\(\s*(["']?)(.*?)\1\s*\)/gi,
            (full, quote, val) => `url(${quote}${rewriteRef(val)}${quote})`
        );
    }

    return output;
}