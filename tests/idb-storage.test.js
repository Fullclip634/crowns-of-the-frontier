import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {
  SAVES_STORE,
  REPLAYS_STORE,
  encodePayload,
  decodePayload,
  resetIdbCacheForTests,
} from '../src/idb-store.js';
import {
  latestSaveSummary,
  writeSaveSlotAsync,
  readSaveSlotAsync,
  deleteSaveSlotAsync,
  listSaveSlotsAsync,
  hydrateSaveMetaCache,
} from '../src/local-save.js';
import {
  MatchReplayRecorder,
  saveReplayAsync,
  listReplaysAsync,
  readReplayAsync,
  deleteReplayAsync,
} from '../src/replay.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    _map: map,
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

function createMockIndexedDB({failOpen = false, failTx = false} = {}) {
  const stores = new Map();
  const db = {
    objectStoreNames: {
      contains(name) { return stores.has(name); },
    },
    createObjectStore(name) {
      if (!stores.has(name)) stores.set(name, new Map());
    },
    close() {},
    transaction(storeName) {
      const tx = {oncomplete: null, onerror: null, onabort: null, error: null};
      const bucket = stores.get(storeName);
      if (!bucket) throw new Error('Missing object store: ' + storeName);
      const schedule = fn => queueMicrotask(() => {
        if (failTx) {
          tx.error = new Error('Simulated IDB transaction error');
          tx.onerror?.();
          return;
        }
        try {
          fn();
          tx.oncomplete?.();
        } catch (err) {
          tx.error = err;
          tx.onerror?.();
        }
      });
      tx.objectStore = () => ({
        put(record) {
          const req = {onsuccess: null, onerror: null, result: record.id};
          schedule(() => {
            bucket.set(record.id, record);
            req.onsuccess?.();
          });
          return req;
        },
        get(id) {
          const req = {onsuccess: null, onerror: null, result: undefined};
          schedule(() => {
            req.result = bucket.get(id);
            req.onsuccess?.();
          });
          return req;
        },
        delete(id) {
          const req = {onsuccess: null, onerror: null, result: undefined};
          schedule(() => {
            bucket.delete(id);
            req.onsuccess?.();
          });
          return req;
        },
        getAll() {
          const req = {onsuccess: null, onerror: null, result: []};
          schedule(() => {
            req.result = [...bucket.values()];
            req.onsuccess?.();
          });
          return req;
        },
      });
      return tx;
    },
  };
  return {
    _stores: stores,
    open() {
      if (failOpen === 'throw') throw new Error('SecurityError: IndexedDB disabled in Private mode');
      const req = {result: db, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null};
      queueMicrotask(() => {
        if (failOpen) {
          req.error = new Error('Open failed');
          req.onerror?.();
          return;
        }
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

test('encodePayload/decodePayload compresses large Simulation snapshots with gzip and guards corrupt bytes', async () => {
  const sim = new Simulation({mode: 'skirmish', map: 'highlands', seed: 404});
  sim.tick(0.1);
  const rawSnap = sim.serialize();
  const rawBytes = Buffer.byteLength(JSON.stringify(rawSnap), 'utf8');
  const encoded = await encodePayload(rawSnap);
  assert.equal(encoded.compressed, true, 'Node 24 / modern browsers compress snapshots with native gzip');
  assert.ok(encoded.payload instanceof Uint8Array);
  assert.ok(encoded.payload.byteLength < rawBytes * 0.35, `gzip should shrink snapshot dramatically (${encoded.payload.byteLength} vs ${rawBytes})`);

  const decoded = await decodePayload(encoded);
  const restored = Simulation.restore(decoded);
  assert.equal(restored.options.seed, 404);
  assert.equal(restored.entities.length, sim.entities.length);

  // Corrupted binary bytes must return null safely without throwing
  const bad = await decodePayload({compressed: true, payload: new Uint8Array([1, 2, 3, 4, 5])});
  assert.equal(bad, null, 'corrupted compressed record returns null safely');
});

test('IndexedDB save slots store compressed payloads off localStorage, hydrate metadata, and reject multiplayer', async () => {
  resetIdbCacheForTests();
  const idb = createMockIndexedDB();
  const storage = createMemoryStorage();
  const sim = new Simulation({mode: 'skirmish', faction: 'jade', map: 'highlands', seed: 909});
  sim.tick(0.5);

  const res = await writeSaveSlotAsync('slot1', sim, {storage, idb});
  assert.equal(res, 'saved');
  assert.equal(storage.getItem('crowns-save-slot1'), null, 'raw save payload must NOT bloat localStorage when IndexedDB succeeds');
  assert.ok(idb._stores.get(SAVES_STORE).has('slot1'), 'save stored inside IndexedDB saves store');

  // Synchronous latestSaveSummary immediately sees IndexedDB save via lightweight metadata index
  const latest = latestSaveSummary(storage);
  assert.equal(latest?.slotId, 'slot1');
  assert.equal(latest?.faction, 'jade');

  // Reading back decompresses and restores intact
  const loaded = await readSaveSlotAsync('slot1', {storage, idb});
  assert.ok(loaded && loaded.options.seed === 909);
  const restored = Simulation.restore(loaded);
  assert.equal(restored.players[0].faction, 'jade');

  // Clearing localStorage metadata and hydrating recovers slot summary from IndexedDB
  storage.clear();
  assert.equal(latestSaveSummary(storage), null);
  const changed = await hydrateSaveMetaCache({storage, idb});
  assert.equal(changed, true);
  assert.equal(latestSaveSummary(storage)?.slotId, 'slot1');

  // Deleting clears both IndexedDB and metadata
  await deleteSaveSlotAsync('slot1', {storage, idb});
  assert.equal(idb._stores.get(SAVES_STORE).has('slot1'), false);
  const slotsAfter = await listSaveSlotsAsync({storage, idb});
  assert.equal(slotsAfter.find(s => s.slotId === 'slot1')?.exists, false);

  // Multiplayer matches are still strictly rejected
  const mpRes = await writeSaveSlotAsync('auto', sim, {storage, idb, networkActive: true});
  assert.equal(mpRes, 'network');
});

test('IndexedDB replays store compressed records, prune oldest beyond MAX_REPLAYS, and support read/delete', async () => {
  resetIdbCacheForTests();
  const idb = createMockIndexedDB();
  const storage = createMemoryStorage();
  const sim = new Simulation({mode: 'skirmish', map: 'highlands', seed: 111});
  const rec = new MatchReplayRecorder();
  rec.attach(sim, sim.options);
  sim.tick(0.2);

  for (let i = 1; i <= 7; i++) {
    const record = {...rec.buildRecord({won: true}), id: `rep-${i}`, recordedAt: 1000 + i * 100};
    const ok = await saveReplayAsync(record, {storage, idb});
    assert.equal(ok, true);
  }
  assert.equal(storage.getItem('crowns-replays'), null, 'replays stay out of localStorage when IndexedDB succeeds');
  assert.equal(idb._stores.get(REPLAYS_STORE).size, 5, 'IndexedDB prunes oldest replays to MAX_REPLAYS=5');

  const list = await listReplaysAsync({storage, idb});
  assert.deepEqual(list.map(r => r.id), ['rep-7', 'rep-6', 'rep-5', 'rep-4', 'rep-3']);

  const full = await readReplayAsync('rep-7', {storage, idb});
  assert.ok(full && full.options.seed === 111 && Array.isArray(full.commands));

  await deleteReplayAsync('rep-7', {storage, idb});
  const after = await listReplaysAsync({storage, idb});
  assert.equal(after.some(r => r.id === 'rep-7'), false);
});

test('IndexedDB failures (disabled, SecurityError throw, or tx abort) fall back cleanly to localStorage without crashing', async () => {
  const sim = new Simulation({mode: 'skirmish', map: 'highlands', seed: 222});
  for (const mode of ['missing', 'throw', 'open-error', 'tx-error']) {
    resetIdbCacheForTests();
    const idb = mode === 'missing'
      ? null
      : mode === 'throw'
        ? createMockIndexedDB({failOpen: 'throw'})
        : mode === 'open-error'
          ? createMockIndexedDB({failOpen: true})
          : createMockIndexedDB({failTx: true});
    const storage = createMemoryStorage();
    const res = await writeSaveSlotAsync('auto', sim, {storage, idb});
    assert.equal(res, 'saved', `mode=${mode} falls back to localStorage cleanly`);
    const loaded = await readSaveSlotAsync('auto', {storage, idb});
    assert.equal(loaded?.options?.seed, 222, `mode=${mode} reads fallback save cleanly`);

    const replayOk = await saveReplayAsync({id: 'rep-fb', recordedAt: 5000, options: sim.options, commands: []}, {storage, idb});
    assert.equal(replayOk, true, `mode=${mode} falls back replay write to localStorage cleanly`);
    const replayRead = await readReplayAsync('rep-fb', {storage, idb});
    assert.equal(replayRead?.id, 'rep-fb', `mode=${mode} reads fallback replay cleanly`);
  }
});
