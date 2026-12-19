import {AGES,FACTIONS,mapDefinition,MISSIONS,MODES} from './data.js';
import {SIMULATION_STEP} from './simulation-pacing.js';
import {REPLAYS_STORE,encodePayload,decodePayload,idbUpdateRecords,idbGetRecord,idbDeleteRecord,idbGetAllRecords,withStorageMutation} from './idb-store.js';

const REPLAY_KEY='crowns-replays';
const REPLAY_DELETIONS_KEY='crowns-replay-deletions';
const MAX_REPLAYS=5;
const MAX_COMMANDS=4000;
export const REPLAY_VERSION=1;
export const EPIC_TERRAIN_RULES_VERSION=4;
export const MEDIEVAL_EXPANSION_RULES_VERSION=5;
export const IMPERIAL_UPGRADES_RULES_VERSION=6;
export const CITADEL_OBJECTIVES_RULES_VERSION=7;
export const WIDE_CITADEL_RULES_VERSION=8;
export const GATE_ARCH_RULES_VERSION=9;
export const STARTING_SETTLEMENT_RULES_VERSION=10;
export const FORTIFICATIONS_RULES_VERSION=11;
export const WORLD_POLISH_RULES_VERSION=12;
export const SIMULATION_RULES_VERSION=WORLD_POLISH_RULES_VERSION;

// Recordings from the first campaign upgrade carried no rules version.
const CAMPAIGN_UPGRADE_LIVE_AT=Date.parse('2026-11-28T19:50:23.744Z');
// This terrain release still wrote version 3 in its replay options.
const EPIC_TERRAIN_UPGRADE_LIVE_AT=Date.parse('2026-11-28T22:49:14.370Z');

export function replaySimulationOptions(record){
  const options=record.options;
  const elapsed=(record.endTick??0)*SIMULATION_STEP||record.duration||0;
  const startedAt=record.recordedAt-elapsed*1000;
  let simulationRules=options.simulationRules;
  if(simulationRules===3&&startedAt>=EPIC_TERRAIN_UPGRADE_LIVE_AT)simulationRules=EPIC_TERRAIN_RULES_VERSION;
  simulationRules??=startedAt>=CAMPAIGN_UPGRADE_LIVE_AT?1:0;
  return {...options,replay:true,simulationRules};
}

const RECORDED_OPS=[
  'smartCommand','build','buildWallDraft','train','research','cancelQueue',
  'trade','stop','patrol','guard','setStance','townBell','returnToWork',
  'demolish','convertWallToGate','toggleGateLock','setGateLock','unload','seekShelter','garrisonUnits','donateResources','resign',
];

function cloneArg(sim,arg){
  if(Array.isArray(arg))return arg.map(item=>cloneArg(sim,item));
  if(!arg||typeof arg!=='object')return arg;
  // Remembered resources may outlive the live entity visible to Simulation.get.
  if(typeof arg.id==='number'&&arg.kind&&sim.get(arg.id)===arg)return {__eid:arg.id};
  return JSON.parse(JSON.stringify(arg));
}

function hydrateArg(sim,arg){
  if(Array.isArray(arg))return arg.map(item=>hydrateArg(sim,item));
  return arg&&typeof arg==='object'&&typeof arg.__eid==='number'?(sim.get(arg.__eid)||null):arg;
}

function replayTick(sim){
  return Math.round((sim.time||0)/SIMULATION_STEP);
}

export class MatchReplayRecorder {
  constructor(){
    this.active=false;
    this.options=null;
    this.commands=[];
    this.sim=null;
    this.unhooked=null;
    this.depth=0;
    this.incomplete=false;
  }

  attach(sim,options){
    this.detach();
    if(!sim||options?.multiplayer||options?.replay)return false;
    this.sim=sim;
    this.options=JSON.parse(JSON.stringify({...options,replay:false}));
    this.commands=[];
    this.incomplete=false;
    this.active=true;
    const originals=new Map();

    // Commands issued by AI during a simulation tick are regenerated during
    // playback. Nested calls are replayed by their outer command.
    const tick=sim.tick;
    originals.set('tick',tick);
    sim.tick=dt=>{
      this.depth++;
      try{
        return tick.call(sim,dt);
      }finally{
        this.depth--;
      }
    };
    for(const op of RECORDED_OPS){
      if(typeof sim[op]!=='function')continue;
      const fn=sim[op];
      originals.set(op,fn);
      sim[op]=(...args)=>{
        this.note(op,...args);
        this.depth++;
        try{
          return fn.apply(sim,args);
        }finally{
          this.depth--;
        }
      };
    }
    this.unhooked=()=>{
      for(const [op,orig] of originals)sim[op]=orig;
    };
    return true;
  }

  note(op,...args){
    if(!this.active||this.depth||this.incomplete)return;
    if(this.commands.length>=MAX_COMMANDS){
      this.incomplete=true;
      return;
    }
    try{
      this.commands.push({tick:replayTick(this.sim),op,a:args.map(arg=>cloneArg(this.sim,arg))});
    }catch{
      this.incomplete=true;
    }
  }

  detach(){
    if(this.unhooked){this.unhooked();this.unhooked=null;}
    this.active=false;
    this.sim=null;
  }

  buildRecord(result=null){
    if(!this.active||this.incomplete)return null;
    const sim=this.sim;
    const mode=this.options.mode||'skirmish';
    const modeDef=MODES.find(m=>m.id===mode)||MISSIONS.find(m=>m.id===mode);
    const faction=sim.players?.[0]?.faction||this.options.faction||'alder';
    const map=this.options.map||'highlands';
    const age=Math.max(0,Math.min(3,sim.players?.[0]?.age||0));
    return {
      id:`rep-${Date.now()}-${Math.floor(Math.random()*9999)}`,
      recordedAt:Date.now(),
      version:REPLAY_VERSION,
      endTick:replayTick(sim),
      duration:Math.round(sim.time||0),
      won:result?Boolean(result.won):null,
      mode,
      modeName:modeDef?.name||'Clash of crowns',
      faction,
      factionName:FACTIONS[faction]?.name||'The Alder Kingdom',
      map,
      mapName:mapDefinition(map)?.name||'Emerald highlands',
      ageName:AGES[age]||AGES[0],
      options:this.options,
      commands:this.commands.slice(),
    };
  }
}

export function listReplays(storage){
  try{
    const raw=(storage??globalThis.localStorage).getItem(REPLAY_KEY);
    const parsed=raw?JSON.parse(raw):[];
    return Array.isArray(parsed)?parsed:[];
  }catch{return [];}
}

export function saveReplay(record,storage){
  if(!record||!record.options)return false;
  try{
    const store=storage??globalThis.localStorage;
    const list=[record,...listReplays(store).filter(r=>r.id!==record.id)].slice(0,MAX_REPLAYS);
    store.setItem(REPLAY_KEY,JSON.stringify(list));
    return true;
  }catch{return false;}
}

export function readReplay(id,storage){
  return listReplays(storage).find(r=>r.id===id)||null;
}

export function deleteReplay(id,storage){
  try{
    const store=storage??globalThis.localStorage;
    const next=listReplays(store).filter(r=>r.id!==id);
    store.setItem(REPLAY_KEY,JSON.stringify(next));
    return true;
  }catch{return false;}
}

function summarizeReplay(record){
  return {
    id:record.id,
    recordedAt:record.recordedAt||Date.now(),
    version:record.version,
    endTick:record.endTick,
    duration:record.duration||0,
    commandCount:record.commands?.length,
    won:record.won??null,
    mode:record.mode,
    modeName:record.modeName,
    faction:record.faction,
    factionName:record.factionName,
    map:record.map,
    mapName:record.mapName,
    ageName:record.ageName,
  };
}

function replayStorage(storage){
  try{return storage??globalThis.localStorage;}catch{return null;}
}

function pendingReplayDeletions(store){
  try{
    const ids=JSON.parse(store?.getItem(REPLAY_DELETIONS_KEY)??'[]');
    if(Array.isArray(ids))return new Set(ids);
  }catch{}
  return new Set();
}

function writeReplayDeletions(store,ids){
  try{
    if(ids.size)store.setItem(REPLAY_DELETIONS_KEY,JSON.stringify([...ids]));
    else store.removeItem(REPLAY_DELETIONS_KEY);
    return true;
  }catch{return false;}
}

export async function saveReplayAsync(record,{storage,idb}={}){
  if(!record?.id||!record.options)return false;
  const newest={...record,recordedAt:record.recordedAt||Date.now()};
  return withStorageMutation(REPLAYS_STORE,async()=>{
    const store=replayStorage(storage);
    const deleted=pendingReplayDeletions(store);
    const rows=await idbGetAllRecords(REPLAYS_STORE,idb);
    if(Array.isArray(rows)){
      const candidates=new Map([[newest.id,{record:newest,recordedAt:newest.recordedAt}]]);
      for(const local of listReplays(store)){
        if(local?.id&&local.options&&!deleted.has(local.id)&&!candidates.has(local.id)){
          candidates.set(local.id,{record:local,recordedAt:local.recordedAt||0});
        }
      }
      for(const row of rows){
        if(!deleted.has(row.id)&&!candidates.has(row.id))candidates.set(row.id,row);
      }
      const retained=[...candidates.entries()].sort((a,b)=>b[1].recordedAt-a[1].recordedAt).slice(0,MAX_REPLAYS);
      const keep=new Set(retained.map(([id])=>id));
      const puts=await Promise.all(retained.filter(([,item])=>item.record).map(async([id,item])=>({
        id,
        recordedAt:item.recordedAt,
        meta:summarizeReplay(item.record),
        ...await encodePayload(item.record),
      })));
      const deletes=rows.filter(row=>!keep.has(row.id)).map(row=>row.id);
      if(await idbUpdateRecords(REPLAYS_STORE,{puts,deletes},idb)){
        // Remove the legacy payload only after the migration and pruning commit.
        try{
          store?.removeItem(REPLAY_KEY);
          writeReplayDeletions(store,new Set());
        }catch{}
        return true;
      }
    }
    if(!saveReplay(newest,store))return false;
    return !deleted.delete(newest.id)||writeReplayDeletions(store,deleted);
  });
}

export async function listReplaysAsync({storage,idb}={}){
  const store=replayStorage(storage);
  const rows=await idbGetAllRecords(REPLAYS_STORE,idb);
  const deleted=pendingReplayDeletions(store);
  const byId=new Map();
  for(const rec of listReplays(store)){
    if(rec?.id&&!deleted.has(rec.id))byId.set(rec.id,summarizeReplay(rec));
  }
  for(const row of rows??[]){
    if(row?.meta?.id&&!deleted.has(row.id)&&!byId.has(row.id))byId.set(row.id,row.meta);
  }
  return [...byId.values()].sort((a,b)=>(b.recordedAt||0)-(a.recordedAt||0)).slice(0,MAX_REPLAYS);
}

export async function readReplayAsync(id,{storage,idb}={}){
  const store=replayStorage(storage);
  if(pendingReplayDeletions(store).has(id))return null;
  const local=readReplay(id,store);
  if(local?.options)return local;
  const decoded=await decodePayload(await idbGetRecord(REPLAYS_STORE,id,idb));
  return decoded?.options?decoded:null;
}

export async function deleteReplayAsync(id,{storage,idb}={}){
  return withStorageMutation(REPLAYS_STORE,async()=>{
    const store=replayStorage(storage);
    const deleted=pendingReplayDeletions(store);
    if(await idbDeleteRecord(REPLAYS_STORE,id,idb)){
      if(readReplay(id,store)&&!deleteReplay(id,store))return false;
      if(deleted.delete(id))writeReplayDeletions(store,deleted);
      return true;
    }
    deleted.add(id);
    if(!writeReplayDeletions(store,deleted))return false;
    if(readReplay(id,store))deleteReplay(id,store);
    return true;
  });
}

export class ReplayDriver {
  constructor(record,actions={}){
    this.record=record;
    this.actions=actions;
    this.cursor=0;
    this.finished=false;
    this.failed=false;
    this.lastTime=0;
  }

  get progress(){
    const total=this.record?.endTick==null?this.record?.duration:this.record.endTick*SIMULATION_STEP;
    return this.finished&&!this.failed?1:Math.min(1,this.lastTime/Math.max(SIMULATION_STEP,total||0));
  }

  step(sim){
    if(!sim||!this.record||this.finished)return 0;
    this.lastTime=sim.time||0;
    let applied=0;
    const cmds=this.record.commands||[];
    const tick=replayTick(sim);
    const versioned=this.record.version===REPLAY_VERSION;
    while(this.cursor<cmds.length&&(versioned?cmds[this.cursor].tick<=tick:cmds[this.cursor].t<=this.lastTime+.05)){
      const {op,a}=cmds[this.cursor++];
      try{
        const args=(a||[]).map(arg=>hydrateArg(sim,arg));
        if(RECORDED_OPS.includes(op)&&typeof sim[op]==='function'){
          sim[op](...args);
          applied++;
        }else if(versioned){
          if(!Object.hasOwn(this.actions,op)){
            this.failed=this.finished=true;
            return applied;
          }
          this.actions[op](...args);
          applied++;
        }
      }catch{
        if(versioned){
          this.failed=this.finished=true;
          return applied;
        }
      }
    }
    if(this.cursor>=cmds.length&&(versioned?tick>=this.record.endTick:this.lastTime>=(this.record.duration||0))){
      this.finished=true;
    }
    return applied;
  }
}
