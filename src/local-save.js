import {AGES,FACTIONS,mapDefinition,MISSIONS,MODES} from './data.js';
import {SAVES_STORE,encodePayload,decodePayload,idbPutRecord,idbGetRecord,idbDeleteRecord,idbGetAllRecords} from './idb-store.js';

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

function readMetaMap(storage){
  try{
    const raw=(storage??globalThis.localStorage).getItem(META_KEY);
    const parsed=raw?JSON.parse(raw):null;
    return parsed&&typeof parsed==='object'?parsed:{};
  }catch{return {};}
}

function writeMetaMap(map,storage){
  try{(storage??globalThis.localStorage).setItem(META_KEY,JSON.stringify(map));}catch{}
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
    modeName:modeDef?.name||'Skirmish',
    chapter:modeDef?.chapter||null,
    faction,
    factionName:FACTIONS[faction]?.name||'The Alder Kingdom',
    map,
    mapName:mapDefinition(map)?.name||'Emerald Highlands',
    age,
    ageName:AGES[age]||AGES[0],
    time:Number.isFinite(data.time)?data.time:0,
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
  try{
    const spec=slotSpec(slotId);
    const data=JSON.parse((storage??globalThis.localStorage).getItem(spec.key));
    return data&&!data.options?.multiplayer?data:null;
  }catch{return null;}
}

export function writeSaveSlot(slotId='auto',sim,{label='',storage,networkActive=false,snapshot}={}){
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
  const store=storage??globalThis.localStorage;
  const meta=readMetaMap(store);
  return SAVE_SLOTS.map(spec=>{
    let info=meta[spec.id]||null;
    const hasLocal=Boolean((()=>{try{return store.getItem(spec.key);}catch{return null;}})());
    const exists=Boolean(hasLocal||info?.storage==='idb');
    if(hasLocal&&!info){
      // Backfill summary once for saves written before metadata indexing
      const snap=readSaveSlot(spec.id,store);
      if(snap){
        info=summarizeSnapshot(snap,spec.id,spec.label);
        meta[spec.id]=info;
        writeMetaMap(meta,store);
      }
    }
    if(!exists)return {slotId:spec.id,label:spec.label,exists:false};
    return {slotId:spec.id,label:info?.label||spec.label,exists:true,...info};
  });
}

export function latestSaveSummary(storage){
  const slots=listSaveSlots(storage).filter(s=>s.exists);
  if(!slots.length)return null;
  slots.sort((a,b)=>(b.savedAt||0)-(a.savedAt||0));
  return slots[0];
}

export async function writeSaveSlotAsync(slotId='auto',sim,{label='',storage,idb,networkActive=false,snapshot}={}){
  if(networkActive||sim?.options?.multiplayer||snapshot?.options?.multiplayer)return 'network';
  if(!sim)return 'unavailable';
  const spec=slotSpec(slotId);
  let serialized;
  try{serialized=snapshot??sim.serialize();}catch{return 'storage';}
  const summary=summarizeSnapshot(serialized,spec.id,label);
  const encoded=await encodePayload(serialized);
  const storedInIdb=await idbPutRecord(SAVES_STORE,{id:spec.id,meta:summary,...encoded},idb);
  if(storedInIdb){
    const store=storage??globalThis.localStorage;
    try{store?.removeItem?.(spec.key);}catch{}
    const meta=readMetaMap(store);
    meta[spec.id]={...summary,storage:'idb'};
    writeMetaMap(meta,store);
    return 'saved';
  }
  return writeSaveSlot(slotId,sim,{label,storage,networkActive,snapshot:serialized});
}

export async function readSaveSlotAsync(slotId='auto',{storage,idb}={}){
  const spec=slotSpec(slotId);
  const row=await idbGetRecord(SAVES_STORE,spec.id,idb);
  if(row){
    const decoded=await decodePayload(row);
    if(decoded&&!decoded.options?.multiplayer)return decoded;
  }
  return readSaveSlot(spec.id,storage);
}

export async function deleteSaveSlotAsync(slotId,{storage,idb}={}){
  const spec=slotSpec(slotId);
  await idbDeleteRecord(SAVES_STORE,spec.id,idb);
  return deleteSaveSlot(spec.id,storage);
}

export async function listSaveSlotsAsync({storage,idb}={}){
  const store=storage??globalThis.localStorage;
  const rows=await idbGetAllRecords(SAVES_STORE,idb);
  if(Array.isArray(rows)){
    const byId=new Map(rows.map(row=>[row.id,row]));
    const meta=readMetaMap(store);
    let dirty=false;
    for(const spec of SAVE_SLOTS){
      const row=byId.get(spec.id);
      if(row?.meta){
        const next={...row.meta,storage:'idb'};
        if(meta[spec.id]?.savedAt!==next.savedAt||meta[spec.id]?.storage!=='idb'){
          meta[spec.id]=next;
          dirty=true;
        }
      }else if(meta[spec.id]?.storage==='idb'){
        delete meta[spec.id];
        dirty=true;
      }
    }
    if(dirty)writeMetaMap(meta,store);
  }
  return listSaveSlots(store);
}

export async function hydrateSaveMetaCache({storage,idb}={}){
  const before=latestSaveSummary(storage);
  await listSaveSlotsAsync({storage,idb});
  const after=latestSaveSummary(storage);
  return (before?.slotId??null)!==(after?.slotId??null)||(before?.savedAt??0)!==(after?.savedAt??0);
}
