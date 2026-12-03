// Fail-safe IndexedDB + native gzip binary storage for large single-player saves
// and match replays. Never blocks the main thread on writes, caps every open/tx
// operation with a bounded timeout, and falls back gracefully when IndexedDB is
// unavailable (Incognito / strict WebView / Node test environments).

export const IDB_NAME = 'crowns-of-the-frontier-storage';
export const IDB_VERSION = 1;
export const SAVES_STORE = 'saves';
export const REPLAYS_STORE = 'replays';

const OPEN_TIMEOUT_MS = 12000;
const TX_TIMEOUT_MS = 15000;

let sharedDbPromise = null;
let sharedUnavailable = false;
const storageMutations = new Map();

export function withStorageMutation(storeName, work) {
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request(`${IDB_NAME}:${storeName}`, work);
  const pending = storageMutations.get(storeName) ?? Promise.resolve();
  const next = pending.catch(() => {}).then(work);
  storageMutations.set(storeName, next);
  const clear = () => {
    if (storageMutations.get(storeName) === next) storageMutations.delete(storeName);
  };
  next.then(clear, clear);
  return next;
}

function isPermanentIdbError(error) {
  const name = error?.name || '';
  return name === 'SecurityError' || name === 'VersionError';
}

export function resetIdbCacheForTests() {
  sharedDbPromise = null;
  sharedUnavailable = false;
}

export function isIndexedDBSupported(idb = globalThis.indexedDB) {
  return Boolean(idb && typeof idb.open === 'function');
}

function canGzip() {
  return typeof CompressionStream === 'function'
    && typeof DecompressionStream === 'function'
    && typeof TextEncoder === 'function'
    && typeof TextDecoder === 'function';
}

async function pipeBytes(bytes, transform) {
  const writer = transform.writable.getWriter();
  const reader = transform.readable.getReader();
  const readTask = (async () => {
    const chunks = [];
    let total = 0;
    for (;;) {
      const {done, value: chunk} = await reader.read();
      if (done) break;
      chunks.push(chunk);
      total += chunk.byteLength;
    }
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return out;
  })();
  const writeTask = (async () => {
    await writer.write(bytes);
    await writer.close();
  })();
  // Always settle both sides so corrupt stream input can never leave an unhandled rejection.
  const [readResult, writeResult] = await Promise.allSettled([readTask, writeTask]);
  if (readResult.status === 'fulfilled' && writeResult.status === 'fulfilled') {
    return readResult.value;
  }
  throw (readResult.status === 'rejected' ? readResult.reason : writeResult.reason);
}

export async function encodePayload(value) {
  if (!canGzip()) return {compressed: false, payload: value};
  try {
    return await compressJson(JSON.stringify(value));
  } catch {
    return {compressed: false, payload: value};
  }
}

async function compressJson(json) {
  const payload = await pipeBytes(new TextEncoder().encode(json), new CompressionStream('gzip'));
  return {compressed: true, payload};
}

export async function encodeJsonPayload(json) {
  if (canGzip()) {
    try { return await compressJson(json); } catch {}
  }
  return {compressed: false, payload: JSON.parse(json)};
}

export async function decodePayload(record) {
  if (!record) return null;
  if (!record.compressed) return record.payload ?? null;
  if (typeof DecompressionStream !== 'function' || typeof TextDecoder !== 'function') return null;
  try {
    const raw = record.payload instanceof Uint8Array
      ? record.payload
      : record.payload instanceof ArrayBuffer
        ? new Uint8Array(record.payload)
        : ArrayBuffer.isView(record.payload)
          ? new Uint8Array(record.payload.buffer, record.payload.byteOffset, record.payload.byteLength)
          : null;
    if (!raw || !raw.byteLength) return null;
    const bytes = await pipeBytes(raw, new DecompressionStream('gzip'));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

function openDatabase(idb) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (ok, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) resolve(value);
      else reject(value);
    };
    const timer = setTimeout(() => finish(false, new Error('IndexedDB open timed out')), OPEN_TIMEOUT_MS);
    let req;
    try {
      req = idb.open(IDB_NAME, IDB_VERSION);
    } catch (error) {
      finish(false, error);
      return;
    }
    req.onupgradeneeded = () => {
      try {
        const db = req.result;
        if (!db.objectStoreNames.contains(SAVES_STORE)) {
          db.createObjectStore(SAVES_STORE, {keyPath: 'id'});
        }
        if (!db.objectStoreNames.contains(REPLAYS_STORE)) {
          db.createObjectStore(REPLAYS_STORE, {keyPath: 'id'});
        }
      } catch (error) {
        finish(false, error);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if (settled) {
        db.close();
        return;
      }
      db.onversionchange = () => {
        try { db.close(); } catch {}
        if (idb === globalThis.indexedDB) sharedDbPromise = null;
      };
      finish(true, db);
    };
    req.onerror = () => finish(false, req.error || new Error('IndexedDB open failed'));
    req.onblocked = () => finish(false, new Error('IndexedDB open blocked'));
  });
}

export async function getStorageDb(idb = globalThis.indexedDB) {
  if (!isIndexedDBSupported(idb)) return null;
  const isDefault = idb === globalThis.indexedDB;
  if (isDefault && sharedUnavailable) return null;
  if (isDefault && sharedDbPromise) {
    try { return await sharedDbPromise; } catch { return null; }
  }
  const promise = openDatabase(idb).catch(error => {
    if (isDefault) {
      if (isPermanentIdbError(error)) {
        sharedUnavailable = true;
      }
      sharedDbPromise = null;
    }
    return null;
  });
  if (isDefault) sharedDbPromise = promise;
  return promise;
}

function runTx(db, storeName, mode, work) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let resultValue;
    const finish = (ok, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) resolve(value);
      else reject(value);
    };
    let tx;
    const timer = setTimeout(() => {
      try { tx?.abort(); } catch {
        // A transaction that already committed will deliver its completion event.
        // Keep waiting for that event so a committed write is never treated as a fallback.
        return;
      }
      finish(false, new Error('IndexedDB transaction timed out'));
    }, TX_TIMEOUT_MS);
    try {
      tx = db.transaction(storeName, mode);
    } catch (error) {
      finish(false, error);
      return;
    }
    let req;
    try {
      req = work(tx.objectStore(storeName));
    } catch (error) {
      try { tx.abort(); } catch {}
      finish(false, error);
      return;
    }
    if (req) {
      req.onsuccess = () => { resultValue = req.result; };
      req.onerror = () => finish(false, req.error || new Error('IndexedDB request failed'));
    }
    tx.oncomplete = () => finish(true, resultValue);
    tx.onerror = () => finish(false, tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => finish(false, tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function idbPutRecord(storeName, record, idb = globalThis.indexedDB) {
  const db = await getStorageDb(idb);
  if (!db) return false;
  try {
    await runTx(db, storeName, 'readwrite', store => store.put(record));
    return true;
  } catch {
    return false;
  }
}

export async function idbUpdateRecords(storeName, {puts = [], deletes = []}, idb = globalThis.indexedDB) {
  const db = await getStorageDb(idb);
  if (!db) return false;
  try {
    await runTx(db, storeName, 'readwrite', store => {
      for (const id of deletes) store.delete(id);
      for (const record of puts) store.put(record);
    });
    return true;
  } catch {
    return false;
  }
}

export async function idbGetRecord(storeName, id, idb = globalThis.indexedDB) {
  const db = await getStorageDb(idb);
  if (!db) return null;
  try {
    return (await runTx(db, storeName, 'readonly', store => store.get(id))) ?? null;
  } catch {
    return null;
  }
}

export async function idbDeleteRecord(storeName, id, idb = globalThis.indexedDB) {
  const db = await getStorageDb(idb);
  if (!db) return false;
  try {
    await runTx(db, storeName, 'readwrite', store => store.delete(id));
    return true;
  } catch {
    return false;
  }
}

export async function idbGetAllRecords(storeName, idb = globalThis.indexedDB) {
  const db = await getStorageDb(idb);
  if (!db) return null;
  try {
    const rows = await runTx(db, storeName, 'readonly', store => store.getAll());
    return Array.isArray(rows) ? rows : [];
  } catch {
    return null;
  }
}
