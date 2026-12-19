import {AGES,mapDefinition,MISSIONS} from './data.js';
import {CAMPAIGN_SCRIPTS} from './campaigns.js';

/**
 * Decoupled, overhaul-ready Campaign Atlas schema.
 * Updating or adding campaign missions in MISSIONS / CAMPAIGN_SCRIPTS requires
 * only adding or editing node coordinates and lore metadata here — zero UI rewrites.
 */
export const CAMPAIGN_ACTS=Object.freeze([
  {id:'all',label:'All Acts',roman:'I–V',subtitle:'Complete Frontier Chronicles'},
  {id:'act1',label:'Act I',roman:'I',subtitle:'The Foothold'},
  {id:'act2',label:'Act II',roman:'II',subtitle:'The Border Wars'},
  {id:'act3',label:'Act III',roman:'III',subtitle:'The Shattered Crown'},
  {id:'act4',label:'Act IV',roman:'IV',subtitle:'Legends of the Realm'},
  {id:'act5',label:'Act V',roman:'V',subtitle:'The Great Frontier War'},
]);

export const DIFFICULTY_MEDALS=Object.freeze({
  story:{tier:'bronze',label:'Explorer Seal'},
  normal:{tier:'silver',label:'Commander Seal'},
  hard:{tier:'gold',label:'Conqueror Seal'},
  brutal:{tier:'imperial',label:'Imperial Crown'},
});

const DIFFICULTY_RANK={story:1,normal:2,hard:3,brutal:4};

export const CAMPAIGN_NODES=Object.freeze([
  {
    id:'campaign1',act:'act1',x:138,y:462,region:'Alder Meadows',archetype:'Settlement & Skirmish',
    lore:'Rolling timberlands south of the old border stone where the first frontier steadings take root.',
    unlockAfter:null,
  },
  {
    id:'campaign2',act:'act1',x:166,y:378,region:'Old Stone Crossing',archetype:'Bridgehead Escort',
    lore:'A single arched bridge spanning the green gorge; whoever commands its banks feeds the war.',
    unlockAfter:'campaign1',
  },
  {
    id:'campaign3',act:'act1',x:344,y:448,region:'Iron Ridge',archetype:'Fortress Survival',
    lore:'High escarpments overlooking the eastern approaches where Raven warbands test every wall.',
    unlockAfter:'campaign2',
  },
  {
    id:'campaign4',act:'act1',x:384,y:364,region:'Valley of Shrines',archetype:'Sacred Dominion',
    lore:'Three moss-covered monoliths ringing a sunlit basin whose gold tides turn entire campaigns.',
    unlockAfter:'campaign3',
  },
  {
    id:'campaign5',act:'act2',x:586,y:368,region:'The Walled Capital',archetype:'Siege Warfare',
    lore:'Stone ramparts and iron portcullises guarding the rival warlord’s seat of power.',
    unlockAfter:'campaign4',
  },
  {
    id:'campaign6',act:'act2',x:804,y:466,region:'The Divided Coast',archetype:'Naval Invasion',
    lore:'A wide channel rich with fishing banks where galleys and transports decide the crossing.',
    unlockAfter:'campaign5',
  },
  {
    id:'campaign7',act:'act2',x:824,y:266,region:'The Cinder Reach',archetype:'Volcanic Pass',
    lore:'Dark basalt ridges and ash roads cutting straight toward the mountain stronghold.',
    unlockAfter:'campaign6',
  },
  {
    id:'campaign8',act:'act3',x:572,y:194,region:'The Deepwood',archetype:'Forest Ambush',
    lore:'Old canopy trails swallowing the border road; scouts earn every league in wood and blood.',
    unlockAfter:'campaign7',
  },
  {
    id:'campaign9',act:'act3',x:412,y:118,region:'Frostmarch',archetype:'Winter Siege Defense',
    lore:'Wind-scoured snowfields where besieged stone walls hold out until relief arrives.',
    unlockAfter:'campaign8',
  },
  {
    id:'campaign10',act:'act3',x:206,y:128,region:'The Shattered Crown',archetype:'Act III Finale',
    lore:'The summit ridge where the old realm fractured, and where one banner will claim the northern frontier.',
    unlockAfter:'campaign9',
  },
  {
    id:'campaign11',act:'act4',x:364,y:200,region:'Iron Ring Basin',archetype:'Surrounded Citadel & Relief',
    lore:'A walled stone citadel encircled by Lord Korr and General Syra until Western Relief breaks through the pass.',
    unlockAfter:'campaign10',
  },
  {
    id:'campaign12',act:'act4',x:436,y:278,region:'The Sundered Pass',archetype:'Mountain Chokepoints & Ally',
    lore:'Steep granite ranges carve three narrow passes held alongside your Northern Ally.',
    unlockAfter:'campaign11',
  },
  {
    id:'campaign13',act:'act4',x:756,y:186,region:'Oakhold Deepwood',archetype:'Hero Rescue & Expand',
    lore:'Cut off without a town, a royal guard fights through forest ambushes to liberate walled Oakhold.',
    unlockAfter:'campaign12',
  },
  {
    id:'campaign14',act:'act4',x:550,y:456,region:'Three Crowns Reach',archetype:'2v2 Coalition War',
    lore:'Two allied fortresses battle across twin rivers and cliff ridges against a rival coalition.',
    unlockAfter:'campaign13',
  },
  {
    id:'campaign15',act:'act5',x:160,y:218,region:'Ironfall Sanctuary',archetype:'2v4 Narrow Pass War',
    lore:'Two united fortresses hold a cliff-locked valley behind a narrow waterfall pass against four surrounding armies.',
    unlockAfter:null,
  },
  {
    id:'campaign16',act:'act5',x:232,y:294,region:'Waterfall Gorge',archetype:'2v2 Canyon River War',
    lore:'Two-tier waterfalls plunge into a contested gorge crossed by two bridges and a shallow northern ford.',
    unlockAfter:'campaign15',
  },
  {
    id:'campaign17',act:'act5',x:614,y:116,region:'Frostfall Cliff',archetype:'2v3 Frozen Siege War',
    lore:'Glacial cliffs and drifting river ice guard an alpine bastion faced by three rival winter bases.',
    unlockAfter:'campaign16',
  },
  {
    id:'campaign18',act:'act5',x:788,y:362,region:'Emerald Temple Lagoon',archetype:'2v2 Jungle Temple War',
    lore:'Mossy stepped stone temples rise above coral beaches, banyan groves, and contested delta bridges.',
    unlockAfter:'campaign17',
  },
  {
    id:'campaign19',act:'act5',x:630,y:286,region:'Deepwood Ravine',archetype:'3v3 Imperial Coalition War',
    lore:'Six Imperial kingdoms clash across the forested cliff canyons and passes of Deepwood ravine.',
    unlockAfter:'campaign18',
  },
  {
    id:'campaign20',act:'act5',x:830,y:100,region:'Limestone Vale',archetype:'Terraced Citadel Siege',
    lore:'A broad limestone river valley ringed by stratified cliffs, twin shallow fords, a sacred glade, and Warden Corvin’s ridge castle.',
    unlockAfter:'campaign19',
  },
]);

export const ATLAS_LANDMARKS=Object.freeze([
  {x:164,y:514,label:'ALDER HEARTLAND',kind:'region'},
  {x:476,y:328,label:'SHRINE BASIN',kind:'region'},
  {x:684,y:534,label:'DIVIDED SEA',kind:'sea'},
  {x:724,y:236,label:'CINDER PEAKS',kind:'region'},
  {x:726,y:140,label:'DEEPWOOD',kind:'region'},
  {x:412,y:76,label:'FROSTMARCH',kind:'region'},
  {x:208,y:82,label:'SHATTERED CROWN',kind:'region'},
  {x:148,y:252,label:'IRONFALL PASS',kind:'region'},
  {x:248,y:324,label:'WATERFALL GORGE',kind:'region'},
  {x:786,y:392,label:'TEMPLE LAGOON',kind:'region'},
  {x:826,y:132,label:'LIMESTONE VALE',kind:'region'},
]);

export function difficultyMedalFor(record){
  if(!record)return null;
  const diff=typeof record==='object'&&record.difficulty?record.difficulty:'normal';
  return validLevel(diff)?DIFFICULTY_MEDALS[diff]:DIFFICULTY_MEDALS.normal;
}

const validLevel=level=>typeof level==='string'&&Object.prototype.hasOwnProperty.call(DIFFICULTY_RANK,level);
const validTime=value=>Number.isFinite(value)&&value>=0;
function faster(a,b){
  if(!validTime(a))return validTime(b)?b:null;
  return validTime(b)?Math.min(a,b):a;
}

export function difficultyBest(record,level){
  const entry=validLevel(level)?record?.byDifficulty?.[level]:null;
  return validTime(entry?.seconds)?entry:null;
}

// Older saves combine the highest medal and fastest time from potentially
// different runs. Only assign a time to a tier when that tier is known.
function combineRecords(previous,current){
  const a=previous===true?{difficulty:'normal'}:previous||{};
  const b=current===true?{difficulty:'normal'}:current||{};
  const byDifficulty={};
  let difficulty=null,seconds=faster(a.seconds,b.seconds),optional=Boolean(a.optional||b.optional);
  for(const level of Object.keys(DIFFICULTY_RANK)){
    const x=difficultyBest(a,level),y=difficultyBest(b,level);
    if(x||y){
      const best={seconds:faster(x?.seconds,y?.seconds),optional:Boolean(x?.optional||y?.optional)};
      byDifficulty[level]=best;
      seconds=faster(seconds,best.seconds);
      optional=optional||best.optional;
    }
    if(x||y||a.difficulty===level||b.difficulty===level)difficulty=level;
  }
  return {won:true,optional,route:b.route||a.route||null,seconds,difficulty:difficulty||'normal',byDifficulty};
}

export function mergeCampaignVictory(previous,next){
  const difficulty=validLevel(next.difficulty)?next.difficulty:'normal';
  return combineRecords(previous,{...next,difficulty,byDifficulty:{[difficulty]:next}});
}

export function progressObject(value){
  return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
}

const hasVictory=value=>value===true||value?.won===true;

// Read again on victory so another tab's completed chapters survive a later save.
export function recordVictory(progress,mode,victory,storage){
  let saved;
  try{
    storage=storage||globalThis.localStorage;
    const raw=storage.getItem('crowns-progress');
    saved=progressObject(raw===null?{}:JSON.parse(raw));
    for(const [key,value] of Object.entries(saved)){
      if(!Object.prototype.hasOwnProperty.call(progress,key)||(!hasVictory(progress[key])&&hasVictory(value))){
        Object.defineProperty(progress,key,{value,writable:true,enumerable:true,configurable:true});
      }else if(value!==progress[key]&&hasVictory(value)&&hasVictory(progress[key])&&CAMPAIGN_NODES.some(node=>node.id===key)){
        progress[key]=combineRecords(progress[key],value);
      }
    }
  }catch{saved=null;}
  progress[mode]=victory?mergeCampaignVictory(progress[mode],victory):true;
  if(!saved)return false;
  try{
    storage.setItem('crowns-progress',JSON.stringify(progress));
    return true;
  }catch{return false;}
}

/**
 * Resolve complete display state for all campaign nodes from persisted progress.
 * Supports freeSelect so players & designers can inspect or launch any chapter immediately.
 */
export function campaignAtlasState(progress={},freeSelect=false){
  const missionById=new Map(MISSIONS.map(m=>[m.id,m]));
  const items=[];
  let foundCurrent=false;
  let completedCount=0;
  let optionalCount=0;

  for(const meta of CAMPAIGN_NODES){
    const mission=missionById.get(meta.id);
    if(!mission)continue;
    const script=CAMPAIGN_SCRIPTS[meta.id]||null;
    const rec=progress?.[meta.id]||null;
    const completed=Boolean(rec===true||rec?.won);
    const optional=Boolean(rec&&typeof rec==='object'&&rec.optional);
    if(completed)completedCount++;
    if(optional)optionalCount++;
    const prereqDone=!meta.unlockAfter||Boolean(progress?.[meta.unlockAfter]===true||progress?.[meta.unlockAfter]?.won);
    let status='locked';
    if(completed){
      status='completed';
    }else if(!foundCurrent&&(prereqDone||freeSelect)){
      status='current';
      foundCurrent=true;
    }else if(prereqDone||freeSelect){
      status='unlocked';
    }
    const mapId=mission.map||'highlands';
    items.push({
      ...meta,
      mission,
      chapter:mission.chapter,
      name:mission.name,
      desc:mission.desc,
      objective:mission.objective,
      ageIndex:mission.age||0,
      ageName:AGES[mission.age||0]||AGES[0],
      mapId,
      mapName:mapDefinition(mapId)?.name||'Frontier Highlands',
      speaker:script?.speaker||'Frontier Marshal',
      intro:script?.intro||mission.desc,
      stages:(script?.stages||[]).map(s=>({title:s.title,text:s.text})),
      optionalText:script?.optional?.text||'',
      status,
      completed,
      optional,
      seconds:rec&&typeof rec==='object'&&Number.isFinite(rec.seconds)?rec.seconds:null,
      medal:completed?difficultyMedalFor(rec):null,
      unlocked:status!=='locked',
    });
  }

  // Build ordered march route segments connecting consecutive chapters
  const routes=[];
  for(let i=1;i<items.length;i++){
    const from=items[i-1],to=items[i];
    const mx=(from.x+to.x)*.5,my=(from.y+to.y)*.5;
    const dx=to.x-from.x,dy=to.y-from.y;
    const cx=mx-dy*.14,cy=my+dx*.14;
    routes.push({
      fromId:from.id,
      toId:to.id,
      act:to.act,
      d:`M ${from.x} ${from.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${to.x} ${to.y}`,
      conquered:from.completed&&to.completed,
      active:from.completed&&to.status==='current',
    });
  }

  return {
    nodes:items,
    routes,
    completedCount,
    optionalCount,
    total:items.length,
  };
}

export function nextCampaignMissionId(progress={},freeSelect=false){
  const atlas=campaignAtlasState(progress,freeSelect);
  return atlas.nodes.find(n=>n.status==='current')?.id||atlas.nodes.at(-1)?.id||'campaign1';
}

export function nextChapterAfter(missionId){
  const idx=CAMPAIGN_NODES.findIndex(n=>n.id===missionId);
  if(idx<0||idx+1>=CAMPAIGN_NODES.length)return null;
  return CAMPAIGN_NODES[idx+1].id;
}
