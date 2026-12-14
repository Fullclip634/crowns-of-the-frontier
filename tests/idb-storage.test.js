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
  saveReplay,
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

function createMockIndexedDB({failOpen = false, failTx = false, rejectPutId} = {}) {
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
      const requests = [];
      const pending = new Map(bucket);
      const schedule = fn => {
        requests.push(fn);
        if (requests.length !== 1) return;
        queueMicrotask(() => {
          try {
            if (failTx) throw new Error('Simulated IDB transaction error');
            for (const request of requests) request();
            bucket.clear();
            for (const [id, row] of pending) bucket.set(id, row);
            tx.oncomplete?.();
          } catch (err) {
            tx.error = err;
            tx.onerror?.();
          }
        });
      };
      tx.objectStore = () => ({
        put(record) {
          const req = {onsuccess: null, onerror: null, result: record.id};
          schedule(() => {
            if(rejectPutId?.()===record.id)throw new Error('Simulated failed write');
            pending.set(record.id, record);
            req.onsuccess?.();
          });
          return req;
        },
        get(id) {
          const req = {onsuccess: null, onerror: null, result: undefined};
          schedule(() => {
            req.result = pending.get(id);
            req.onsuccess?.();
          });
          return req;
        },
        delete(id) {
          const req = {onsuccess: null, onerror: null, result: undefined};
          schedule(() => {
            pending.delete(id);
            req.onsuccess?.();
          });
          return req;
        },
        getAll() {
          const req = {onsuccess: null, onerror: null, result: []};
          schedule(() => {
            req.result = [...pending.values()];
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

test('the first IndexedDB replay preserves recent legacy replays and only prunes beyond five', async () => {
  const storage = createMemoryStorage();
  const idb = createMockIndexedDB();
  for (let n = 1; n <= 5; n++) {
    assert.equal(saveReplay({id: `old-${n}`, recordedAt: n, options: {seed: n}, commands: [{tick: n}]}, storage), true);
  }
  assert.equal(await saveReplayAsync({id: 'new', recordedAt: 6, options: {seed: 6}, commands: []}, {storage, idb}), true);
  assert.equal(storage.getItem('crowns-replays'), null);
  const replays = await listReplaysAsync({storage, idb});
  assert.deepEqual(replays.map(replay => replay.id), ['new', 'old-5', 'old-4', 'old-3', 'old-2']);
  assert.equal(replays.find(replay => replay.id === 'old-3').commandCount, 1);
  assert.deepEqual((await readReplayAsync('old-3', {storage, idb})).commands, [{tick: 3}]);
  assert.equal(await readReplayAsync('old-1', {storage, idb}), null);
});

test('a failed replay migration keeps the legacy replay and retries on a later save', async () => {
  let rejectId = 'old';
  const idb = createMockIndexedDB({rejectPutId: () => rejectId});
  const storage = createMemoryStorage();
  saveReplay({id: 'old', recordedAt: 1, options: {seed: 1}}, storage);
  const options = {storage, idb};
  assert.equal(await saveReplayAsync({id: 'fallback', recordedAt: 2, options: {seed: 2}}, options), true);
  assert.equal(idb._stores.get(REPLAYS_STORE).size, 0);
  assert.ok(storage.getItem('crowns-replays'));
  assert.deepEqual((await listReplaysAsync(options)).map(replay => replay.id), ['fallback', 'old']);
  rejectId = null;
  await Promise.all([
    saveReplayAsync({id: 'retry', recordedAt: 3, options: {seed: 3}}, options),
    saveReplayAsync({id: 'later', recordedAt: 4, options: {seed: 4}}, options),
  ]);
  assert.equal(storage.getItem('crowns-replays'), null);
  assert.deepEqual((await listReplaysAsync(options)).map(replay => replay.id), ['later', 'retry', 'fallback', 'old']);
});

test('an IndexedDB outage keeps the newer fallback save and a deleted slot stays deleted after recovery', async () => {
  const storage = createMemoryStorage();
  const idb = createMockIndexedDB();
  const options = {storage, idb};
  const offline = {storage, idb: createMockIndexedDB({failOpen: true})};
  const sim = {options: {mode: 'skirmish'}};
  const snapshot = time => ({time, options: sim.options});
  assert.equal(await writeSaveSlotAsync('slot1', sim, {...options, snapshot: snapshot(10)}), 'saved');
  assert.equal(await writeSaveSlotAsync('slot1', sim, {...offline, snapshot: snapshot(20)}), 'saved');
  assert.equal((await listSaveSlotsAsync(options)).find(slot => slot.slotId === 'slot1').time, 20);
  assert.equal((await readSaveSlotAsync('slot1', options)).time, 20);

  assert.equal(await deleteSaveSlotAsync('slot1', offline), true);
  assert.equal(await readSaveSlotAsync('slot1', options), null);
  assert.equal((await listSaveSlotsAsync(options)).find(slot => slot.slotId === 'slot1').exists, false);
  assert.equal(await writeSaveSlotAsync('slot1', sim, {...options, snapshot: snapshot(30)}), 'saved');
  assert.equal((await readSaveSlotAsync('slot1', options)).time, 30);
});

test('replay deletions requested during an IndexedDB outage survive recovery and migration', async () => {
  const storage = createMemoryStorage();
  const idb = createMockIndexedDB();
  const options = {storage, idb};
  const replay = {id: 'to-delete', recordedAt: 1, options: {seed: 1}};
  await saveReplayAsync(replay, options);
  assert.equal(await deleteReplayAsync(replay.id, {...options, idb: null}), true);
  assert.equal(await readReplayAsync(replay.id, options), null);
  assert.deepEqual(await listReplaysAsync(options), []);
  assert.equal(await saveReplayAsync({id: 'new', recordedAt: 2, options: {seed: 2}}, options), true);
  assert.equal(idb._stores.get(REPLAYS_STORE).has(replay.id), false);
  assert.deepEqual((await listReplaysAsync(options)).map(record => record.id), ['new']);
});

test('overlapping writes capture each snapshot before waiting and retain the last save', async () => {
  const storage = createMemoryStorage();
  const idb = createMockIndexedDB();
  const snapshot = {time: 10, options: {mode: 'skirmish'}};
  const sim = {options: snapshot.options, serialize: () => snapshot};
  const firstSave = writeSaveSlotAsync('slot1', sim, {storage, idb});
  snapshot.time = 20;
  const secondSave = writeSaveSlotAsync('slot1', sim, {storage, idb});
  snapshot.time = 30;
  assert.deepEqual(await Promise.all([firstSave, secondSave]), ['saved', 'saved']);
  assert.equal((await readSaveSlotAsync('slot1', {storage, idb})).time, 20);
});

test('rotating an auto-save retains one playable earlier position, separate from the manual slots',async()=>{
  const storage=createMemoryStorage(),idb=createMockIndexedDB(),options={storage,idb};
  const sim=new Simulation({mode:'campaign1',seed:4301});
  for(let i=0;i<3;i++){
    sim.tick(.1);
    assert.equal(await writeSaveSlotAsync('auto',sim,options),'saved');
  }
  assert.equal(await writeSaveSlotAsync('auto',sim,options),'saved','duplicate saves do not replace the earlier position');
  const slots=await listSaveSlotsAsync(options);
  const backup=slots.find(row=>row.slotId==='previous-auto');
  assert.ok(backup.readOnly);
  assert.equal(backup.time,.2);
  assert.equal(await writeSaveSlotAsync(backup.slotId,sim,options),'unavailable');
  assert.equal(await deleteSaveSlotAsync(backup.slotId,options),false);
  assert.equal((await readSaveSlotAsync('auto',options)).time,sim.time);
  const primary=idb._stores.get(SAVES_STORE).get('auto');
  primary.compressed=true;
  primary.payload=new Uint8Array([1,2,3]);
  assert.equal(await readSaveSlotAsync('auto',options),null);
  const recovered=Simulation.restore(await readSaveSlotAsync(backup.slotId,options));
  assert.equal(recovered.time,.2);
  recovered.tick(.1);
  assert.equal(recovered.time,sim.time);
  recovered.tick(.1);
  assert.equal(await writeSaveSlotAsync('auto',recovered,options),'saved');
  assert.equal((await readSaveSlotAsync(backup.slotId,options)).time,.2,'bad primary cannot replace a healthy backup');
  assert.equal(await deleteSaveSlotAsync('auto',options),true);
  assert.equal(await readSaveSlotAsync(backup.slotId,options),null);
});

test('a failed rotation still permits the primary autosave to be written',async()=>{
  const options={storage:createMemoryStorage(),idb:createMockIndexedDB({rejectPutId:()=>'previous-auto'})};
  const sim=new Simulation({mode:'tutorial'});
  assert.equal(await writeSaveSlotAsync('auto',sim,options),'saved');
  sim.tick(.1);
  assert.equal(await writeSaveSlotAsync('auto',sim,options),'saved');
  assert.equal((await readSaveSlotAsync('auto',options)).time,.1);
});

test('manual saves reject a swapped but otherwise decodable compressed payload',async()=>{
  const options={storage:createMemoryStorage(),idb:createMockIndexedDB()};
  const sim=new Simulation({mode:'campaign4',seed:4304});
  await writeSaveSlotAsync('slot1',sim,options);
  sim.tick(.1);
  await writeSaveSlotAsync('slot2',sim,options);
  const rows=options.idb._stores.get(SAVES_STORE);
  assert.ok(rows.get('slot1').digest);
  rows.get('slot1').payload=rows.get('slot2').payload;
  assert.equal(await readSaveSlotAsync('slot1',options),null);
  assert.equal((await readSaveSlotAsync('slot2',options)).time,.1);
  delete rows.get('slot1').digest;
  assert.equal((await readSaveSlotAsync('slot1',options)).time,.1,'pre-digest saves still load');
});
