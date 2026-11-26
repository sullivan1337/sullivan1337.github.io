const DB_NAME = "OfflineSiteMirrorDB";
const DB_VERSION = 2;
const STORE_RESOURCES = "resources";
const STORE_LINKS = "discovered_links";

let dbInstancePromise = null;

function openMirrorDB() {
    if (dbInstancePromise) return dbInstancePromise;

    dbInstancePromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_RESOURCES)) {
                const resStore = db.createObjectStore(STORE_RESOURCES, { keyPath: "url" });
                resStore.createIndex("origin", "origin", { unique: false });
            }
            if (!db.objectStoreNames.contains(STORE_LINKS)) {
                const linkStore = db.createObjectStore(STORE_LINKS, { keyPath: "url" });
                linkStore.createIndex("origin", "origin", { unique: false });
            }
        };
        req.onsuccess = () => {
            const db = req.result;
            db.onclose = () => {
                dbInstancePromise = null;
            };
            resolve(db);
        };
        req.onerror = () => {
            dbInstancePromise = null;
            reject(req.error);
        };
    });

    return dbInstancePromise;
}

async function saveResource(record) {
    const db = await openMirrorDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_RESOURCES, "readwrite");
        tx.objectStore(STORE_RESOURCES).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function hasResource(url) {
    const db = await openMirrorDB();
    return new Promise((resolve) => {
        const tx = db.transaction(STORE_RESOURCES, "readonly");
        const req = tx.objectStore(STORE_RESOURCES).count(url);
        req.onsuccess = () => resolve(req.result > 0);
        req.onerror = () => resolve(false);
    });
}

async function getResourcesByOrigin(origin) {
    const db = await openMirrorDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_RESOURCES, "readonly");
        const index = tx.objectStore(STORE_RESOURCES).index("origin");
        const req = index.getAll(origin);
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
    });
}

async function saveDiscoveredLinks(links) {
    if (!links.length) return;
    const db = await openMirrorDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_LINKS, "readwrite");
        const store = tx.objectStore(STORE_LINKS);
        for (const item of links) {
            store.put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}

async function getLinksByOrigin(origin) {
    const db = await openMirrorDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_LINKS, "readonly");
        const index = tx.objectStore(STORE_LINKS).index("origin");
        const req = index.getAll(origin);
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
    });
}

async function deleteLinks(urls) {
    if (!urls.length) return;
    const db = await openMirrorDB();
    return new Promise((resolve) => {
        const tx = db.transaction(STORE_LINKS, "readwrite");
        const store = tx.objectStore(STORE_LINKS);
        for (const url of urls) store.delete(url);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
    });
}

async function clearOriginData(origin) {
    const db = await openMirrorDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_RESOURCES, STORE_LINKS], "readwrite");
        const resStore = tx.objectStore(STORE_RESOURCES);
        const linkStore = tx.objectStore(STORE_LINKS);

        resStore.index("origin").openCursor(IDBKeyRange.only(origin)).onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
                cursor.delete();
                cursor.continue();
            }
        };

        linkStore.index("origin").openCursor(IDBKeyRange.only(origin)).onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
                cursor.delete();
                cursor.continue();
            }
        };

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
}