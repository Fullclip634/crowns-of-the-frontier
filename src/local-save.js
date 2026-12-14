import {summarizeHoldings} from './save-preview.js';
import {AGES,FACTIONS,mapDefinition,MISSIONS,MODES} from './data.js';
import {SAVES_STORE,encodeJsonPayload,decodePayload,withStorageMutation,idbPutRecord,idbUpdateRecords,idbGetRecord,idbDeleteRecord,idbGetAllRecords} from './idb-store.js';

const RECOVERY_ID='previous-auto';
const AUTO_KEY='crowns-save';
const META_KEY='crowns-save-meta';
export const SAVE_SLOTS=Object.freeze([
  {id:'auto',key:AUTO_KEY,label:'Auto-Save'},
  {id:'slot1',key:'crowns-save-slot1',label:'Kingdom Slot I'},
  {id:'slot2',key:'crowns-save-slot2',label:'Kingdom Slot II'},
  {id:'slot3',key:'crowns-save-slot3',label:'Kingdom Slot III'},
]);

function slotSpec(slotId='auto'){
  return SAVE_SLOTS.find(s=>s.id===slotId)||SAVE_SLOTS[0];
}

function localStore(storage){
  try{return storage??globalThis.localStorage;}catch{return null;}
}

function readMetaMap(storage){
  try{
    const raw=(storage??globalThis.localStorage).getItem(META_KEY);
    const parsed=raw?JSON.parse(raw):null;
    return parsed&&typeof parsed==='object'?parsed:{};
  }catch{return {};}
}

function writeMetaMap(map,storage){
  try{storage.setItem(META_KEY,JSON.stringify(map));return true;}catch{return false;}
}

function summarizeSnapshot(data,slotId,customLabel=''){
  if(!data||data.options?.multiplayer)return null;
  const p=data.players?.[0]||{};
  const mode=data.options?.mode||'skirmish';
  const modeDef=MODES.find(m=>m.id===mode)||MISSIONS.find(m=>m.id===mode);
  const faction=p.faction||data.options?.faction||'alder';
  const map=data.options?.map||'highlands';
  const age=Math.max(0,Math.min(3,p.age||0));
  return {
    slotId,
    label:customLabel||slotSpec(slotId).label,
    mode,
    modeName:modeDef?.name||'Clash of crowns',
    chapter:modeDef?.chapter||null,
    faction,
    factionName:FACTIONS[faction]?.name||'The Alder Kingdom',
    map,
    mapName:mapDefinition(map)?.name||'Emerald highlands',
    age,
    ageName:AGES[age]||AGES[0],
    time:Number.isFinite(data.time)?data.time:0,
    holdings:summarizeHoldings(data),
    savedAt:Date.now(),
  };
}

// A room snapshot contains only one commander's visible state. Its provenance
// survives disconnect/leave; connection activity alone cannot make it local.
export function readLocalSave(storage){
  return readSaveSlot('auto',storage);
}

export function writeLocalSave(sim,{storage,networkActive=false}={}){
  return writeSaveSlot('auto',sim,{storage,networkActive});
}

export function readSaveSlot(slotId='auto',storage){
  if(slotId===RECOVERY_ID)return null;
  try{
    const spec=slotSpec(slotId);
    const data=JSON.parse((storage??globalThis.localStorage).getItem(spec.key));
    return data&&!data.options?.multiplayer?data:null;
  }catch{return null;}
}

export function writeSaveSlot(slotId='auto',sim,{label='',storage,networkActive=false,snapshot}={}){
  if(slotId===RECOVERY_ID)return 'unavailable';
  if(networkActive||sim?.options?.multiplayer||snapshot?.options?.multiplayer)return 'network';
  if(!sim)return 'unavailable';
  const spec=slotSpec(slotId);
  try{
    const serialized=snapshot??sim.serialize();
    const store=storage??globalThis.localStorage;
    store.setItem(spec.key,JSON.stringify(serialized));
    const meta=readMetaMap(store);
    meta[spec.id]=summarizeSnapshot(serialized,spec.id,label);
    writeMetaMap(meta,store);
    return 'saved';
  }catch{return 'storage';}
}

export function deleteSaveSlot(slotId,storage){
  if(slotId===RECOVERY_ID)return false;
  const spec=slotSpec(slotId);
  try{
    const store=storage??globalThis.localStorage;
    store.removeItem(spec.key);
    const meta=readMetaMap(store);
    delete meta[spec.id];
    writeMetaMap(meta,store);
    return true;
  }catch{return false;}
}

export function listSaveSlots(storage){
  const store=localStore(storage);
  const meta=readMetaMap(store);
  return SAVE_SLOTS.map(spec=>{
    let info=meta[spec.id]||null;
    if(info?.storage==='deleted')return {slotId:spec.id,label:spec.label,exists:false};
    const hasLocal=hasLocalSave(store,spec);

    if(hasLocal&&(!info||info.storage==='idb')){
      // Backfill summary once for saves written before metadata indexing
      const snap=readSaveSlot(spec.id,store);
      if(snap){
        info=summarizeSnapshot(snap,spec.id,spec.label);
        meta[spec.id]=info;
        writeMetaMap(meta,store);
      }
    }
    // A legacy room snapshot or malformed JSON can occupy a key without being playable.
    if(!info||(!hasLocal&&info.storage!=='idb'))return {slotId:spec.id,label:spec.label,exists:false};
    return {slotId:spec.id,label:info?.label||spec.label,exists:true,...info};
  });
}

export function latestSaveSummary(storage){
  const slots=listSaveSlots(storage).filter(s=>s.exists);
  if(!slots.length)return null;
  slots.sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
  return slots[0];
}

function hasLocalSave(store,spec){
  try{return Boolean(store?.getItem(spec.key));}catch{return false;}
}

// Hash the compressed bytes off the main thread when Web Crypto is available.
// Legacy records without a digest are decoded once before promotion.
async function saveDigest(record){
  if(!record.compressed||!globalThis.crypto?.subtle)return null;
  try{
    const bytes=await globalThis.crypto.subtle.digest('SHA-256',record.payload);
    return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
  }catch{return null;}
}

async function verifiedPayload(record){
  if(record?.digest){
    const actual=await saveDigest(record);
    if(actual&&actual!==record.digest)return null;
  }
  return decodePayload(record);
}

async function canRotate(record){
  if(record.digest){
    const digest=await saveDigest(record);
    if(digest)return digest===record.digest;
  }
  const data=await decodePayload(record);
  return data?.version===1&&!data.options?.multiplayer&&Array.isArray(data.entities)&&Array.isArray(data.players);
}

export async function writeSaveSlotAsync(slotId='auto',sim,{label='',storage,idb,networkActive=false,snapshot}={}){
  if(slotId===RECOVERY_ID)return 'unavailable';
  if(networkActive||sim?.options?.multiplayer||snapshot?.options?.multiplayer)return 'network';
  if(!sim)return 'unavailable';
  const spec=slotSpec(slotId);
  let json,summary;
  try{
    const data=snapshot??sim.serialize();
    if(data?.options?.multiplayer)return 'network';
    summary=summarizeSnapshot(data,spec.id,label);
    if(!summary)return 'storage';
    json=JSON.stringify(data);
  }catch{return 'storage';}
  return withStorageMutation(SAVES_STORE,async()=>{
    const store=localStore(storage);
    const encoded=await encodeJsonPayload(json);
    const record={id:spec.id,meta:summary,...encoded};
    let saved=false;
    record.digest=await saveDigest(record);
    if(spec.id==='auto'&&!hasLocalSave(store,spec)&&readMetaMap(store).auto?.storage!=='deleted'){
      const previous=await idbGetRecord(SAVES_STORE,'auto',idb);
      if(previous?.payload&&previous.meta?.slotId==='auto'&&
        (previous.meta.time!==summary.time||previous.meta.mode!==summary.mode||previous.meta.map!==summary.map)&&await canRotate(previous)){
        const backup={...previous,id:RECOVERY_ID,meta:{...previous.meta,slotId:RECOVERY_ID,label:'Previous auto-save'}};
        saved=await idbUpdateRecords(SAVES_STORE,{puts:[backup,record]},idb);
      }
    }
    else if(spec.id==='auto'){
      // Discard stale backups when returning from local fallback or deletion.
      saved=await idbUpdateRecords(SAVES_STORE,{puts:[record],deletes:[RECOVERY_ID]},idb);
    }
    // A full database must not block a smaller, single-record overwrite.
    if(saved||await idbPutRecord(SAVES_STORE,record,idb)){
      try{store?.removeItem(spec.key);}catch{
        if(hasLocalSave(store,spec))return 'storage';
      }
      const meta=readMetaMap(store);
      const wasDeleted=meta[spec.id]?.storage==='deleted';
      meta[spec.id]={...summary,storage:'idb'};
      if(!writeMetaMap(meta,store)&&wasDeleted)return 'storage';
      return 'saved';
    }
    try{store.setItem(spec.key,json);}catch{return 'storage';}
    const meta=readMetaMap(store);
    const wasDeleted=meta[spec.id]?.storage==='deleted';
    meta[spec.id]={...summary,storage:'local'};
    if(!writeMetaMap(meta,store)&&wasDeleted)return 'storage';
    return 'saved';
  });
}

export async function readSaveSlotAsync(slotId='auto',{storage,idb}={}){
  if(slotId===RECOVERY_ID){
    const store=localStore(storage);
    if(readMetaMap(store).auto?.storage==='deleted'||hasLocalSave(store,slotSpec()))return null;
    const backup=await verifiedPayload(await idbGetRecord(SAVES_STORE,RECOVERY_ID,idb));
    return backup?.version===1&&!backup.options?.multiplayer&&Array.isArray(backup.entities)&&Array.isArray(backup.players)?backup:null;
  }
  const spec=slotSpec(slotId);
  const store=localStore(storage);
  if(readMetaMap(store)[spec.id]?.storage==='deleted')return null;
  // A successful IndexedDB save removes this key. A fallback may be newer
  // than an IndexedDB copy even after IndexedDB becomes available again.
  const local=readSaveSlot(spec.id,store);
  if(local)return local;
  const decoded=await verifiedPayload(await idbGetRecord(SAVES_STORE,spec.id,idb));
  if(readMetaMap(store)[spec.id]?.storage==='deleted')return null;
  return readSaveSlot(spec.id,store)??(decoded&&!decoded.options?.multiplayer?decoded:null);
}

export async function deleteSaveSlotAsync(slotId,{storage,idb}={}){
  if(slotId===RECOVERY_ID)return false;
  const spec=slotSpec(slotId);
  return withStorageMutation(SAVES_STORE,async()=>{
    const store=localStore(storage);
    const removedFromIdb=spec.id==='auto'
      ?await idbUpdateRecords(SAVES_STORE,{deletes:['auto',RECOVERY_ID]},idb)
      :await idbDeleteRecord(SAVES_STORE,spec.id,idb);
    if(removedFromIdb)return !store||deleteSaveSlot(spec.id,store);
    // Hide any inaccessible IndexedDB copy when the database is reopened.
    const meta=readMetaMap(store);
    meta[spec.id]={storage:'deleted'};
    if(!writeMetaMap(meta,store))return false;
    try{store.removeItem(spec.key);}catch{}
    return true;
  });
}

export async function listSaveSlotsAsync({storage,idb}={}){
  return withStorageMutation(SAVES_STORE,async()=>{
    const store=localStore(storage);
    const rows=await idbGetAllRecords(SAVES_STORE,idb);
    if(!Array.isArray(rows))return listSaveSlots(store);
    const byId=new Map(rows.map(row=>[row.id,row]));
    const localSlots=listSaveSlots(store);
    const meta=readMetaMap(store);
    let dirty=false;
    const slots=localSlots.map((slot,index)=>{
      const spec=SAVE_SLOTS[index];
      const cached=meta[spec.id];
      if(cached?.storage==='deleted'||(slot.exists&&slot.storage!=='idb'&&hasLocalSave(store,spec)))return slot;
      const row=byId.get(spec.id);
      if(row?.meta){
        const next={...row.meta,storage:'idb'};
        if(cached?.savedAt!==next.savedAt||cached?.storage!=='idb'){
          meta[spec.id]=next;
          dirty=true;
        }
        return {...next,exists:true};
      }
      if(cached?.storage==='idb'){
        delete meta[spec.id];
        dirty=true;
      }
      return {slotId:spec.id,label:spec.label,exists:false};
    });
    const backup=byId.get(RECOVERY_ID);
    if(backup?.meta&&meta.auto?.storage!=='deleted'&&!hasLocalSave(store,slotSpec())){
      slots.push({...backup.meta,slotId:RECOVERY_ID,readOnly:true,exists:true});
    }
    if(dirty)writeMetaMap(meta,store);
    return slots;
  });
}

export async function hydrateSaveMetaCache({storage,idb}={}){
  const before=latestSaveSummary(storage);
  await listSaveSlotsAsync({storage,idb});
  const after=latestSaveSummary(storage);
  return (before?.slotId??null)!==(after?.slotId??null)||(before?.savedAt??0)!==(after?.savedAt??0);
}
