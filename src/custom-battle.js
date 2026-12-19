import {revealVisionCircle} from './vision-circle.js';
import {tacticalHeight,localReferenceHeight,elevationVisionBonus,biomeVisionModifier} from './terrain-elevation.js';
import {WORLD,FACTIONS,DIFFICULTIES,UNITS,BUILDINGS,seededRandom} from './data.js';
import {AI_PACES,recordBaseAlarm} from './allied-ai.js';
import {normalizePersonality} from './ai-personalities.js';
import {plantStartingForests,reservedStartingLand} from './starting-forests.js';
import {groupFieldForests} from './field-forests.js';
import {bridgeFootprint} from './bridge-layout.js';
import {landBank,waterChannels} from './map-water.js';
import {seedArchipelagoFish,seedWaterwayFish} from './ai-waterways.js';
import {seedDeerHerds,seedCountrysideLivestock} from './wildlife.js';
import {releaseHeldRelics,seedSacredRelics} from './medieval-mechanics.js';
import {CITADEL_OBJECTIVES_RULES_VERSION,MEDIEVAL_EXPANSION_RULES_VERSION,WORLD_POLISH_RULES_VERSION} from './replay.js';
import {applyMapGeography,finishStartingWoodlines} from './terrain-barriers.js';
import {spawnHeroGeneral} from './heroes.js';
import {clearStartingDeposits,clearStartingUnitPositions,ensureStartingSupplies,openStartingGateLanes,spaceStartingBuildings} from './battlefield-start.js';

export const AI_HEALTH_LEVELS=Object.freeze([100,90,80,70,60,50]);

export const POPULATION_LIMITS=Object.freeze([40,60,80,120,160]);

export const BATTLE_SIZES={spacious:{name:'Spacious',size:240,desc:'240 × 240 · Compact'},large:{name:'Large',size:320,desc:'320 × 320 · Standard'},huge:{name:'Huge',size:400,desc:'400 × 400 · Large'},vast:{name:'Vast',size:480,desc:'480 × 480 · Wide'},epic:{name:'Epic',size:560,desc:'560 × 560 · Huge'}};
export const PLAYER_COLORS=[0x48abc2,0xe07566,0xe6c064,0x73b67b,0xb98ed2,0x66cec0,0xe69b58,0xc3cdd5];
// Okabe and Ito's colour-blind safe set. Team colour is the only thing telling
// armies apart, and the default palette separates red from green by hue alone —
// exactly the axis deuteranopia and protanopia remove. These eight differ in
// lightness as well as hue, so they survive every common form of colour
// blindness. The neutral stays a light grey rather than black or white, which
// would vanish against dark terrain and against the pale UI respectively.
export const COLORBLIND_PLAYER_COLORS=[0x0072b2,0xd55e00,0xf0e442,0x009e73,0xcc79a7,0x56b4e9,0xe69f00,0xd9d9d9];
export const playerPalette=colorblind=>colorblind?COLORBLIND_PLAYER_COLORS:PLAYER_COLORS;
export const VICTORY_RULES={
  annihilation:{name:'Destroy all buildings',desc:'A kingdom is eliminated when its last building falls, including walls and foundations. Its remaining army surrenders. Your alliance wins when every opposing kingdom is eliminated.'},
  capital:{name:'Capital conquest',desc:'Destroy every town center belonging to each opposing kingdom. Losing the last town center eliminates that kingdom.'},
  conquest:{name:'Total conquest',desc:'Destroy all opposing buildings and units. Surviving villagers can rebuild. Your alliance must eliminate every opposing kingdom.'},
  regicide:{name:'Regicide (Crownfall)',desc:'Every kingdom starts with a Sovereign and a Castle. Defeating a rival’s Sovereign eliminates their entire kingdom immediately.'},
  relic:{name:'Sacred Relic victory',desc:'Capture and enshrine every Sacred Relic on the battlefield across your alliance’s Monasteries and hold them for 3 minutes, or eliminate every opposing kingdom.'},
  shrine:{name:'Ancient Shrines (Dominion)',desc:'Capture and hold all central Ancient Shrines across your alliance for 3 minutes, or eliminate every opposing kingdom.'},
};
export const CUSTOM_HOLD_VICTORY_SECONDS=180;
const LEGACY_RELIC_GOAL=5;

function relicGoalFor(sim,count){
  return sim.simulationRules<CITADEL_OBJECTIVES_RULES_VERSION?LEGACY_RELIC_GOAL:count;
}

function availableRelicCount(entities){
  return entities.reduce((total,e)=>{
    if(e.hp<=0)return total;
    if(e.kind==='relic'||e.kind==='unit'&&e.carryingRelic)return total+1;
    if(e.kind==='building'&&e.type==='monastery')return total+(e.relics||0);
    return total;
  },0);
}

export function battlePreset(preset='2v2'){
  const n=preset==='1v1'?2:preset==='4v4'||preset==='ffa8'?8:preset==='3v3'?6:4,split=preset==='1v3'?1:n/2;
  return Array.from({length:8},(_,i)=>({enabled:i<n,name:i===0?'Your kingdom':`Kingdom ${i+1}`,faction:['alder','sun','raven','iron','jade'][i%5],team:preset.startsWith('ffa')?i+1:i<split?1:2,difficulty:'normal'}));
}
export function normalizeBattle(options){
  const raw=Array.isArray(options.slots)?options.slots:battlePreset(),source=raw.slice(0,8).map((slot,i)=>({...slot,slotNumber:slot.slotNumber||i+1}));
  const hostSpectator=options.multiplayer===true&&options.hostSpectator===true;
  const spectator=!options.multiplayer&&(options.spectator===true||Number(options.playerSlot)===0),requested=Number(options.playerSlot),chosen=spectator||hostSpectator?-1:requested>0?source.findIndex(slot=>slot.slotNumber===requested):source.findIndex(slot=>slot.enabled!==false);
  if(!spectator&&!hostSpectator&&(chosen<0||source[chosen].enabled===false))throw new Error('Choose an enabled kingdom to play.');
  if(chosen>0)source.unshift(...source.splice(chosen,1));
  const slots=source.filter(slot=>slot.enabled!==false).map((slot,i)=>({
    name:String(slot.name||(i===0?'Your kingdom':`Kingdom ${i+1}`)).trim().slice(0,24)||`Kingdom ${i+1}`,
    faction:FACTIONS[slot.faction]?slot.faction:'alder',team:Math.max(1,Math.min(8,Math.floor(Number(slot.team)||i+1))),difficulty:DIFFICULTIES[slot.difficulty]?slot.difficulty:'normal',enabled:true,slotNumber:slot.slotNumber,color:PLAYER_COLORS[slot.slotNumber-1]??PLAYER_COLORS[i],controller:spectator?'ai':!hostSpectator&&i===0||options.multiplayer&&slot.controller==='human'?'human':'ai',
    aiHealth:AI_HEALTH_LEVELS.includes(Number(slot.aiHealth))?Number(slot.aiHealth):100,
    aiPersonality:normalizePersonality(slot.aiPersonality),
  }));
  if(slots.length<2)throw new Error('Enable at least one opposing kingdom.');
  if(slots.every(slot=>slot.team===slots[0].team))throw new Error('Place at least one kingdom on a different team.');
  const mapSize=BATTLE_SIZES[options.mapSize]?options.mapSize:'vast';
  const rawAge=options.startAge===undefined?(options.map==='coast'?1:0):Number(options.startAge)||0;
  return {...options,mode:'custom',slots,playerSlot:spectator||hostSpectator?0:slots[0].slotNumber,spectator,hostSpectator,mapSize,worldSize:BATTLE_SIZES[mapSize].size,faction:slots[0].faction,difficulty:'normal',victory:VICTORY_RULES[options.victory]?options.victory:'annihilation',aiPace:Object.hasOwn(AI_PACES,options.aiPace)?options.aiPace:'balanced',startAge:Math.max(0,Math.min(3,Math.floor(rawAge))),resourceLevel:options.resourceLevel==='rich'?'rich':'standard',populationLimit:POPULATION_LIMITS.includes(Number(options.populationLimit))?Number(options.populationLimit):80,shareVision:options.shareVision!==false,revealRemnants:options.revealRemnants!==false,multiplayer:!!options.multiplayer};
}
export function battleSpawns(slots,worldSize){
  const ordered=slots.map((slot,i)=>({team:slot.team,slotNumber:slot.slotNumber||i+1,i})).sort((a,b)=>a.team-b.team||a.slotNumber-b.slotNumber),anchor=ordered.reduce((best,slot,index)=>slot.slotNumber<ordered[best].slotNumber?index:best,0),r=worldSize*.34,result=[];
  ordered.forEach((slot,index)=>{const angle=Math.PI*.75+(index-anchor)*Math.PI*2/slots.length;result[slot.i]={x:Math.cos(angle)*r,z:Math.sin(angle)*r};});return result;
}
// A settlement occupies a town center, four outbuildings, villagers and the
// starting army. Anything inside this half-extent must be dry, buildable land.
const SPAWN_HALF_EXTENT=26,SPAWN_PROBE_STEP=4,SPAWN_SEPARATION=40;

// `context` only needs {halfWorld, options:{map}, isWater(x,z)} so the setup
// preview can validate spawns without constructing a whole simulation.
function spawnGroundClear(context,x,z,half=SPAWN_HALF_EXTENT){
  if(!Number.isFinite(x)||!Number.isFinite(z))return false;
  if(Math.abs(x)>context.halfWorld-half||Math.abs(z)>context.halfWorld-half)return false;
  for(let dx=-half;dx<=half;dx+=SPAWN_PROBE_STEP){
    for(let dz=-half;dz<=half;dz+=SPAWN_PROBE_STEP){
      if(context.isWater(x+dx,z+dz))return false;
      if(bridgeFootprint(context.options.map,x+dx,z+dz,3))return false;
    }
  }
  return true;
}
function nearestGroundSpawn(context,point,taken,team=null,idealSpacing=SPAWN_SEPARATION,requiredBank=null){
  const map=context.options?.map;
  const tiers=[
    [Math.max(SPAWN_SEPARATION,idealSpacing*.9),Math.max(SPAWN_SEPARATION,idealSpacing*.72)],
    [Math.max(SPAWN_SEPARATION,idealSpacing*.74),Math.max(SPAWN_SEPARATION,idealSpacing*.6)],
    [SPAWN_SEPARATION,SPAWN_SEPARATION],
  ];
  // Relax the required footprint and separation only if a map genuinely has no room.
  for(const [enemySep,allySep] of tiers){
    for(const half of [SPAWN_HALF_EXTENT,20,16]){
      for(let ring=0;ring<=34;ring++){
        const radius=ring*8,steps=Math.max(1,ring*8);
        for(let i=0;i<steps;i++){
          const angle=i*Math.PI*2/steps,x=point.x+Math.cos(angle)*radius,z=point.z+Math.sin(angle)*radius;
          if(requiredBank!==null&&landBank(map,x,z)!==requiredBank)continue;
          if(!spawnGroundClear(context,x,z,half))continue;
          if(taken.some(other=>Math.hypot(other.x-x,other.z-z)<(team!==null&&other.team!==undefined&&other.team!==team?enemySep:allySep)))continue;
          return {x,z};
        }
      }
    }
  }
  for(const half of [12,8]){
    for(let ring=0;ring<=34;ring++){
      const radius=ring*8,steps=Math.max(1,ring*8);
      for(let i=0;i<steps;i++){
        const angle=i*Math.PI*2/steps,x=point.x+Math.cos(angle)*radius,z=point.z+Math.sin(angle)*radius;
        if(requiredBank!==null&&landBank(map,x,z)!==requiredBank)continue;
        if(!spawnGroundClear(context,x,z,half))continue;
        if(taken.some(other=>Math.hypot(other.x-x,other.z-z)<SPAWN_SEPARATION))continue;
        return {x,z};
      }
    }
  }
  return null;
}
// Keep two-team custom matches united on opposite outer banks of river and sea
// maps instead of letting a circular ring strand one ally on the enemy shore.
function twoTeamWaterSpawns(context,slots,worldSize){
  const map=context.options?.map,channels=waterChannels(map);
  if(!channels.length)return null;
  const ordered=slots.map((slot,i)=>({team:slot.team,slotNumber:slot.slotNumber||i+1,i})).sort((a,b)=>a.team-b.team||a.slotNumber-b.slotNumber);
  const teams=[...new Set(ordered.map(slot=>slot.team))];
  if(teams.length!==2)return null;
  const sortedChannels=[...channels].sort((a,b)=>a.center-b.center);
  const westChannel=sortedChannels[0],eastChannel=sortedChannels[sortedChannels.length-1];
  const half=worldSize/2,zMargin=Math.max(SPAWN_HALF_EXTENT+4,Math.min(48,worldSize*.13)),zSpan=Math.max(0,half-zMargin);
  const result=new Array(slots.length),taken=[];
  for(let sideIndex=0;sideIndex<2;sideIndex++){
    const team=teams[sideIndex],members=ordered.filter(slot=>slot.team===team);
    const isWest=sideIndex===0,targetBank=isWest?0:sortedChannels.length,channel=isWest?westChannel:eastChannel;
    const count=members.length,staggerColumns=count>=5;
    const bankSpacing=count>1?Math.min(2*zSpan/(count-1),worldSize*.28):SPAWN_SEPARATION;
    for(let m=0;m<count;m++){
      const slot=members[m];
      const frac=count===1?0:(m/(count-1))*2-1;
      const z=count===1?(isWest?Math.min(zSpan,worldSize*.18):-Math.min(zSpan,worldSize*.18)):(isWest?-frac:frac)*zSpan;
      const riverCenter=channel.center+Math.sin(z*channel.frequency)*channel.bend;
      const inner=isWest?riverCenter-channel.width-SPAWN_HALF_EXTENT-2:riverCenter+channel.width+SPAWN_HALF_EXTENT+2;
      const outer=isWest?-half+SPAWN_HALF_EXTENT+2:half-SPAWN_HALF_EXTENT-2;
      const minX=Math.min(inner,outer),maxX=Math.max(inner,outer),depth=maxX-minX;
      let t=count<=2?.50:.34+(1-frac*frac)*.32;
      if(staggerColumns&&depth>=42)t=m%2===0?.24:.76;
      const candidateX=depth>0?(isWest?inner-depth*t:inner+depth*t):(inner+outer)*.5;
      const candidate={x:candidateX,z};
      const placed=spawnGroundClear(context,candidate.x,candidate.z)&&landBank(map,candidate.x,candidate.z)===targetBank&&!taken.some(other=>Math.hypot(other.x-candidate.x,other.z-candidate.z)<SPAWN_SEPARATION)
        ?candidate
        :nearestGroundSpawn(context,candidate,taken,team,Math.max(SPAWN_SEPARATION,bankSpacing),targetBank);
      if(!placed)return null;
      result[slot.i]=placed;
      taken.push({...placed,team});
    }
  }
  return result;
}
function pickCoastDockZ(sim,sign,preferredZ,placed){
  const limit=sim.halfWorld-14,clampZ=v=>Math.max(-limit,Math.min(limit,v));
  const dockClear=(z,minGap)=>{
    const x=Math.sin(z*.03)*2+sign*17.5;
    return !placed.some(other=>Math.hypot(other.x-x,other.z-z)<minGap);
  };
  const base=clampZ(preferredZ);
  for(const minGap of [12,BUILDINGS.dock.r*2+1.2]){
    if(dockClear(base,minGap))return base;
    for(let step=1;step<=Math.ceil(sim.worldSize/4);step++){
      for(const dir of [-1,1]){
        const z=base+dir*step*4;
        if(Math.abs(z)<=limit&&dockClear(z,minGap))return z;
      }
    }
  }
  return base;
}
// Starting positions must never sit in a river, lake or coastal channel. Two-team
// water matches start on opposite outer banks so teammates stay connected; multi-team
// and dry battles rotate the ring first to keep every kingdom equidistant, shrinking
// or moving individually only when no rotation fits.
export function landBattleSpawns(context,slots,worldSize){
  const banked=twoTeamWaterSpawns(context,slots,worldSize);
  if(banked)return banked;
  const base=battleSpawns(slots,worldSize),fits=points=>points.every(point=>spawnGroundClear(context,point.x,point.z));
  for(let step=0;step<24;step++){
    const angle=step*Math.PI/12,cos=Math.cos(angle),sin=Math.sin(angle);
    const rotated=base.map(point=>({x:point.x*cos-point.z*sin,z:point.x*sin+point.z*cos}));
    if(fits(rotated))return rotated;
  }
  for(const factor of [.9,.82,.74,.66,.58,.5]){
    const scaled=base.map(point=>({x:point.x*factor,z:point.z*factor}));
    if(fits(scaled))return scaled;
  }
  const idealSpacing=2*.34*worldSize*Math.sin(Math.PI/Math.max(2,slots.length)),taken=[];
  return base.map((point,index)=>{
    const team=slots[index]?.team??index+1;
    const found=nearestGroundSpawn(context,point,taken,team,idealSpacing)||point;
    taken.push({...found,team});return found;
  });
}
export function spawnContext(map,worldSize,isWater){
  return {halfWorld:worldSize/2,options:{map},isWater};
}
const emptyStats=()=>({gathered:0,kills:0,lost:0,built:0,trained:0});

function startingDeposits(sim,base,owner){
  const rng=seededRandom(sim.options.seed+1337),clusters=[[-16,18,'food',7],[15,-18,'gold',5],[-23,2,'stone',5]];
  for(const [dx,dz,type,count]of clusters){
    const spread=type==='food'?7:5,offsets=Array.from({length:count},()=>({x:(rng()-.5)*spread,z:(rng()-.5)*spread}));
    const initial=Math.atan2(dz,sim.options.map==='coast'?Math.sign(base.x)*Math.abs(dx):dx);
    for(let attempt=0;attempt<96;attempt++){
      const angle=initial+(attempt%24)*Math.PI/12,radius=[23,26,20,28][Math.floor(attempt/24)];
      const points=offsets.map(offset=>({x:base.x+Math.cos(angle)*radius+offset.x,z:base.z+Math.sin(angle)*radius+offset.z}));
      if(points.some(point=>Math.abs(point.x)>sim.halfWorld-5||Math.abs(point.z)>sim.halfWorld-5||sim.isWater(point.x,point.z)||sim.entities.some(e=>e.hp>0&&(
        e.kind==='building'&&Math.hypot(e.x-point.x,e.z-point.z)<e.r+3 ||
        type!=='food'&&e.kind==='unit'&&Math.hypot(e.x-point.x,e.z-point.z)<e.r+2 ||
        e.kind==='resource'&&Math.hypot(e.x-point.x,e.z-point.z)<e.r+2
      ))))continue;
      for(const point of points){const deposit=sim.addNaturalResource(type,point.x,point.z,type==='food'?500:2200);deposit.startDeposit=owner;}
      break;
    }
  }
}

function initializeBattle(sim){
  sim.aiStates={};sim.spawnPositions=landBattleSpawns(sim,sim.options.slots,sim.worldSize);sim.revealedOwners=[];
  const kingdoms=sim.players.map((player,owner)=>({player,owner})).sort((a,b)=>sim.options.slots[a.owner].slotNumber-sim.options.slots[b.owner].slotNumber);
  sim.players.forEach((player,owner)=>{player.start=sim.spawnPositions[owner];});
  kingdoms.forEach(({player,owner})=>{
    player.start=sim.spawnPositions[owner];player.battleStats=emptyStats();player.age=sim.options.startAge;player.aiClock=-owner*.25;player.defeated=false;
    player.resources=sim.options.resourceLevel==='rich'?{food:1600,wood:1600,gold:900,stone:900}:{food:550,wood:650,gold:250,stone:300};
    const {x,z}=player.start;
    sim.addBuilding('towncenter',owner,x,z,true);sim.addBuilding('house',owner,x-10,z-8,true);sim.addBuilding('house',owner,x+10,z+8,true);sim.addBuilding('mill',owner,x-11,z+10,true);sim.addBuilding('barracks',owner,x+13,z-9,true);
    for(let i=0;i<8;i++)sim.addUnit('villager',owner,x-6+i%4*2.5,z+14+Math.floor(i/4)*2.5);
    sim.addUnit('scout',owner,x+12,z+9);
    if(player.age>=1)for(let i=0;i<6;i++)sim.addUnit(i%3?'spearman':'archer',owner,x+20+i%3*2,z+4+Math.floor(i/3)*2);
    if(player.age>=1)sim.addBuilding('range',owner,x+1,z-14,true);
    if(player.age>=2){sim.addBuilding('stable',owner,x-15,z-1,true);sim.addBuilding('blacksmith',owner,x+19,z+15,true);}
    if(sim.options.victory==='regicide'){
      sim.addUnit('king',owner,x,z-8);
      if(!sim.owned(owner,'building','keep').length)sim.addBuilding('keep',owner,x+12,z-13,true);
    }
  });
  if(sim.options.map==='coast'){
    const placedDocks=[];
    kingdoms.forEach(({player,owner})=>{
      const sign=Math.sign(player.start.x)||-1,z=pickCoastDockZ(sim,sign,player.start.z,placedDocks),mid=Math.sin(z*.03)*2,dockX=mid+sign*17.5;
      placedDocks.push({x:dockX,z});
      sim.addBuilding('dock',owner,dockX,z,true);sim.addUnit('fishingboat',owner,mid+sign*8,z+5);if(player.age>=1)sim.addUnit('galley',owner,mid+sign*8,z-6);sim.addUnit('transport',owner,mid+sign*8,z+14);
    });
  }
  if(sim.battlefieldLayout>=1)spaceStartingBuildings(sim);
  kingdoms.forEach(({player,owner})=>{
    // Each settlement receives the same seeded local deposits, independent of difficulty.
    startingDeposits(sim,player.start,owner);
  });
  const scattered=Math.round(250*sim.worldSize/WORLD)+(sim.options.map==='winter'?160:0);
  for(let i=0;i<scattered;i++){
    const x=(sim.rng()-.5)*(sim.worldSize-16),z=(sim.rng()-.5)*(sim.worldSize-16);
    if(sim.isWater(x,z)||reservedStartingLand(sim,x,z)||sim.startClearing(x,z)||sim.entities.some(e=>e.kind==='building'&&Math.hypot(e.x-x,e.z-z)<e.r+6))continue;
    const type=i%19===0?'gold':i%23===0?'stone':'wood';
    if(sim.simulationRules>=WORLD_POLISH_RULES_VERSION&&type!=='wood'&&sim.spawnPositions.some(p=>Math.hypot(p.x-x,p.z-z)<45))continue;
    sim.addNaturalResource(type,x,z,type==='wood'?300:2400);
  }
  plantStartingForests(sim);
  groupFieldForests(sim);
  applyMapGeography(sim);
  if(sim.options.map==='coast'){
    for(let i=0;i<Math.round(sim.worldSize/10);i++){const z=-sim.halfWorld+(sim.battlefieldLayout>=5?5:12)+i*10,x=Math.sin(z*.03)*2+(sim.rng()-.5)*12,fish=sim.addNaturalResource('food',x,z,2600);fish.water=true;fish.r=2.1;}
  }
  if(sim.options.map==='archipelago')seedArchipelagoFish(sim);
  if(['templelagoon','riverland','waterfallgorge','threecrowns','rivers'].includes(sim.options.map)&&sim.simulationRules>=MEDIEVAL_EXPANSION_RULES_VERSION)seedWaterwayFish(sim);
  if(sim.simulationRules>=MEDIEVAL_EXPANSION_RULES_VERSION)seedDeerHerds(sim,{seedOffset:31});
  seedCountrysideLivestock(sim,{seedOffset:41});
  const relics=seedSacredRelics(sim,{seedOffset:37});
  if(sim.options.victory==='relic')sim.customRelicGoal=relicGoalFor(sim,relics.length);
  if(sim.options.victory==='shrine'){
    const scale=sim.worldSize/WORLD;
    const spots=[[-24*scale,-20*scale],[0,0],[24*scale,20*scale]];
    for(const [sx,sz] of spots){
      let chosen=null;
      for(let r=0;r<=26&&!chosen;r+=3){
        const steps=r===0?1:12;
        for(let i=0;i<steps;i++){
          const a=i*Math.PI*2/steps,px=sx+Math.cos(a)*r,pz=sz+Math.sin(a)*r;
          if(Math.abs(px)>sim.halfWorld-10||Math.abs(pz)>sim.halfWorld-10)continue;
          if(sim.isWater(px,pz)||bridgeFootprint(sim.options.map,px,pz,5))continue;
          if(sim.barriers?.some(b=>Math.hypot(b.x-px,b.z-pz)<b.r+4))continue;
          if(sim.entities.some(e=>e.hp>0&&e.kind==='building'&&Math.hypot(e.x-px,e.z-pz)<e.r+6))continue;
          chosen={x:px,z:pz};break;
        }
      }
      if(chosen){
        for(const e of sim.entities)if(e.hp>0&&e.kind==='resource'&&!e.water&&Math.hypot(e.x-chosen.x,e.z-chosen.z)<6.5)e.hp=0;
        sim.addShrine(chosen.x,chosen.z);
      }
    }
    sim.revision++;
  }
  sim.customRelicHold={team:null,seconds:0};
  sim.customShrineHold={team:null,seconds:0};
  for(let owner=0;owner<sim.players.length;owner++){
    sim.assignEconomy(owner);
    if(sim.players[owner]?.age>=2)spawnHeroGeneral(sim,owner);
  }
  for(const unit of sim.entities.filter(e=>e.type==='fishingboat'))sim.assignWorker(unit);
  if(sim.battlefieldLayout>=1){
    openStartingGateLanes(sim);
    clearStartingDeposits(sim);
    finishStartingWoodlines(sim);
    ensureStartingSupplies(sim);
    clearStartingUnitPositions(sim);
  }
  sim.updateFog();
}

export function installCustomBattle(Simulation){
  const p=Simulation.prototype,initialize=p.initialize,tick=p.tick,tickAI=p.tickAI,checkVictory=p.checkVictory,updateFog=p.updateFog,serialize=p.serialize,restore=Simulation.restore,hurt=p.hurt,emit=p.emit;
  const finishTeamVictory=(sim,winningTeam,reason)=>{
    if(sim.ended)return;
    const playerTeam=sim.players[0]?.team;
    const won=winningTeam===playerTeam&&!sim.options.spectator;
    sim.ended={won,reason,winningTeam,...(sim.options.spectator?{spectator:true}:{})};
    sim.emit('end',sim.ended);
  };
  p.donateResources=function(from,to,type,amount){
    if((this.options.mode!=='custom'&&!this.mission?.actFour&&!this.mission?.actFive)||this.ended||!Number.isInteger(from)||!Number.isInteger(to)||from===to||!['food','wood','gold','stone'].includes(type)||!Number.isSafeInteger(amount)||amount<1||amount>1000000)return false;
    const sender=this.players[from],recipient=this.players[to];
    if(!sender||!recipient||sender.defeated||recipient.defeated||!this.allied(from,to)||!Number.isFinite(sender.resources[type])||sender.resources[type]<amount||!Number.isFinite(recipient.resources[type]))return false;
    sender.resources[type]-=amount;recipient.resources[type]+=amount;
    this.emit('donation',{from,to,resource:type,amount});return true;
  };
  p.initialize=function(){if(this.options.mode==='custom')initializeBattle(this);else initialize.call(this);};
  p.tick=function(dt){
    tick.call(this,dt);
    if(this.options.mode!=='custom'||this.ended)return;
    if(this.options.victory==='relic'){
      const byTeam=new Map();
      for(const b of this.candidatesFor('building')){
        if(b.hp<=0||b.type!=='monastery'||b.progress<1||!(b.relics>0))continue;
        const pl=this.players[b.owner];
        if(!pl||pl.defeated)continue;
        byTeam.set(pl.team,(byTeam.get(pl.team)||0)+b.relics);
      }
      let leader=null;
      const goal=this.customRelicGoal;
      for(const [team,count] of byTeam)if(goal>0&&count>=goal){leader=team;break;}
      this.customRelicHold??={team:null,seconds:0};
      if(leader!==null){
        if(this.customRelicHold.team!==leader){
          this.customRelicHold={team:leader,seconds:0};
          const friendly=!this.options.spectator&&leader===this.players[0]?.team;
          this.emit('notice',{message:friendly?'Your alliance holds every Sacred Relic. Defend your Monasteries for 3 minutes to win.':`Team ${leader} has enshrined every Sacred Relic. 3 minutes until Relic victory.`,tone:friendly?'':'warning'});
        }
        this.customRelicHold.seconds+=dt;
        if(this.customRelicHold.seconds>=CUSTOM_HOLD_VICTORY_SECONDS){
          const friendly=!this.options.spectator&&leader===this.players[0]?.team;
          finishTeamVictory(this,leader,friendly?'Your alliance secured Sacred Relic victory.':`Team ${leader} claimed Sacred Relic victory.`);
        }
      }else if(this.customRelicHold.team!==null||this.customRelicHold.seconds>0){
        this.customRelicHold={team:null,seconds:0};
      }
    }else if(this.options.victory==='shrine'){
      const shrines=this.candidatesFor('shrine').filter(s=>s.hp>0);
      this.customShrineHold??={team:null,seconds:0};
      let leader=null;
      if(shrines.length>0&&shrines.every(s=>s.owner>=0&&this.players[s.owner]&&!this.players[s.owner].defeated)){
        const teams=new Set(shrines.map(s=>this.players[s.owner].team));
        if(teams.size===1)leader=[...teams][0];
      }
      if(leader!==null){
        if(this.customShrineHold.team!==leader){
          this.customShrineHold={team:leader,seconds:0};
          const friendly=!this.options.spectator&&leader===this.players[0]?.team;
          this.emit('notice',{message:friendly?'Your alliance controls every Ancient Shrine. Hold them for 3 minutes to win.':`Team ${leader} controls every Ancient Shrine. 3 minutes until Dominion victory.`,tone:friendly?'':'warning'});
        }
        this.customShrineHold.seconds+=dt;
        if(this.customShrineHold.seconds>=CUSTOM_HOLD_VICTORY_SECONDS){
          const friendly=!this.options.spectator&&leader===this.players[0]?.team;
          finishTeamVictory(this,leader,friendly?'Your alliance held the Ancient Shrines and won.':`Team ${leader} held every Ancient Shrine.`);
        }
      }else if(this.customShrineHold.team!==null||this.customShrineHold.seconds>0){
        this.customShrineHold={team:null,seconds:0};
      }
    }
  };
  p.tickAI=function(){if(this.options.mode!=='custom')return tickAI.call(this);for(let owner=1;owner<this.players.length;owner++)if(!this.players[owner].defeated)tickAI.call(this,owner);};
  p.tickCustomAI=function(dt){
    const stagger=dt<=.5;
    let chosen=-1,mostOverdue=-Infinity;
    const due=[];
    for(let owner=0;owner<this.players.length;owner++){
      const player=this.players[owner];if(player.defeated||player.dormant||player.controller==='human')continue;
      player.aiClock=(player.aiClock||0)+dt;
      const interval=3*DIFFICULTIES[player.difficulty||this.options.difficulty||'normal'].ai;
      const overdue=player.aiClock-interval;
      if(overdue>=0){
        if(stagger){if(overdue>mostOverdue){mostOverdue=overdue;chosen=owner;}}
        else due.push({owner,interval});
      }
    }
    const runList=stagger?(chosen>=0?[{owner:chosen,interval:3*DIFFICULTIES[this.players[chosen].difficulty||this.options.difficulty||'normal'].ai}]:[]):due;
    for(const {owner,interval} of runList){
      const player=this.players[owner];
      player.aiClock-=interval;
      const tc=this.owned(owner,'building','towncenter')[0];
      if(!tc&&this.mission&&this.campaignDefeatPending(owner))continue;
      if(!tc){const worker=this.owned(owner,'unit','villager').find(e=>e.order?.type!=='build');if(worker&&!this.owned(owner,'building','towncenter').length)for(let i=0;i<16;i++){const angle=i*2.4,r=12+Math.floor(i/4)*6,x=player.start.x+Math.cos(angle)*r,z=player.start.z+Math.sin(angle)*r;if(this.buildValid('towncenter',x,z,owner)){this.build('towncenter',x,z,[worker.id],owner);break;}}this.assignEconomy(owner);continue;}
      tickAI.call(this,owner);
    }
  };
  p.updateFog=function(){updateFog.call(this);if(this.options.mode==='custom'&&this.options.spectator){this.visible.fill(1);this.explored.fill(1);}};
  p.eliminateKingdom=function(owner,reason){
    const player=this.players[owner];if(!player||player.defeated)return;player.defeated=true;
    for(const e of this.owned(owner).filter(e=>e.kind==='unit'||e.kind==='building')){
      e.hp=0;
      if(this.options.victory==='relic'&&this.simulationRules>=CITADEL_OBJECTIVES_RULES_VERSION)releaseHeldRelics(this,e);
      if(e.queue)e.queue=[];
      player.battleStats.lost++;
      this.emit('death',{entity:e});
    }
    this.revision++;this.emit('kingdom-defeated',{owner,name:player.name,reason});this.updateFog();
  };
  p.resign=function(owner=0){if(this.options.mode!=='custom'||this.ended)return false;this.eliminateKingdom(owner,'Resigned');this.checkVictory();return true;};
  p.checkVictory=function(){
    if(this.options.mode!=='custom')return checkVictory.call(this);
    const kingdoms=this.players.map(()=>({buildings:0,hasTownCenter:false,units:0,hasKing:false}));
    for(const e of this.candidatesFor('building'))if(e.hp>0&&e.owner>=0){const k=kingdoms[e.owner];k.buildings++;if(e.type==='towncenter')k.hasTownCenter=true;}
    for(const e of this.candidatesFor('unit'))if(e.hp>0&&e.owner>=0){const k=kingdoms[e.owner];k.units++;if(e.type==='king')k.hasKing=true;}
    for(let owner=0;owner<this.players.length;owner++){
      const player=this.players[owner];if(player.defeated)continue;
      const {buildings,hasTownCenter,units,hasKing}=kingdoms[owner];
      const eliminated=this.options.victory==='regicide'?!hasKing:this.options.victory==='capital'?!hasTownCenter:this.options.victory==='conquest'?!buildings&&!units:!buildings;
      if(eliminated)this.eliminateKingdom(owner,this.options.victory==='regicide'?'Sovereign defeated':'Kingdom eliminated');
      if(this.options.revealRemnants&&!player.defeated&&!hasTownCenter&&buildings<=5&&!this.revealedOwners.includes(owner)){
        this.revealedOwners.push(owner);this.emit('remnants-revealed',{owner,name:player.name});this.updateFog();
      }
    }
    const team=this.players[0].team,allies=this.players.filter(player=>player.team===team&&!player.defeated),enemies=this.players.filter(player=>player.team!==team&&!player.defeated);
    if(this.options.multiplayer||this.options.spectator){const teams=[...new Set(this.players.filter(player=>!player.defeated).map(player=>player.team))];if(teams.length<=1){const won=teams[0]===team&&!this.options.spectator,reason=teams.length?'The last surviving alliance controls the battlefield.':'Every kingdom has been eliminated.';this.ended={won,reason,winningTeam:teams[0]??null,...(this.options.spectator?{spectator:true}:{})};this.emit('end',this.ended);}return;}
    if(!allies.length)this.end(false,'Every kingdom in your alliance has been eliminated.');else if(!enemies.length)this.end(true,'Your alliance has eliminated every opposing kingdom.');
  };
  p.hurt=function(target,amount,attacker){const before=target.hp,alive=before>0;hurt.call(this,target,amount,attacker);recordBaseAlarm(this,target,attacker,Math.max(0,before-target.hp));if(this.options.mode==='custom'&&alive&&target.hp<=0){if(target.owner>=0)this.players[target.owner].battleStats.lost++;if(attacker?.owner>=0)this.players[attacker.owner].battleStats.kills++;}};
  p.emit=function(type,data={}){if(this.options.mode==='custom'){
    const owner=data.owner??data.entity?.owner,stats=this.players?.[owner]?.battleStats;
    if(stats){if(type==='gathered')stats.gathered+=data.amount;if(type==='trained'||type==='stat-trained')stats.trained++;if(type==='complete'||type==='stat-complete')stats.built++;}
  }return emit.call(this,type,data);};
  p.serialize=function(){return {...serialize.call(this),aiStates:this.aiStates||null,teamAlarms:this.teamAlarms||{},revealedOwners:this.revealedOwners||[],customRelicGoal:this.customRelicGoal??null,customRelicHold:this.customRelicHold||null,customShrineHold:this.customShrineHold||null};};
  Simulation.restore=function(data){
    const sim=restore.call(this,data);
    sim.aiStates=data.aiStates?JSON.parse(JSON.stringify(data.aiStates)):sim.options.mode==='custom'?{}:null;
    sim.teamAlarms=JSON.parse(JSON.stringify(data.teamAlarms||{}));
    sim.customRelicHold=data.customRelicHold?{...data.customRelicHold}:{team:null,seconds:0};
    sim.customShrineHold=data.customShrineHold?{...data.customShrineHold}:{team:null,seconds:0};
    if(sim.options.mode==='custom'){
      if(sim.options.victory==='relic')sim.customRelicGoal=data.customRelicGoal??relicGoalFor(sim,availableRelicCount(sim.entities));
      if(!data.options.aiPace)sim.options.aiPace='aggressive';
      sim.players.forEach(player=>{player.battleStats??=emptyStats();player.aiClock??=0;});
    }
    return sim;
  };
}

export function visibilityFor(sim,owner,explored,observer=false){
  const size=sim.gridSize,visible=new Uint8Array(size*size);
  if(observer){visible.fill(1);explored.fill(1);return visible;}
  const reveal=(e,r)=>{const c=sim.cell(e.x,e.z),rc=Math.ceil(r/2);revealVisionCircle(visible,explored,size,c.x,c.z,rc);};
  const shared=sim.options.mode==='custom'&&sim.options.shareVision;
  const tactical=typeof sim.tacticalEnabled==='function'&&sim.tacticalEnabled(),phase=tactical?sim.tacticalPhase():0,polish=sim.simulationRules>=WORLD_POLISH_RULES_VERSION,originHeight=tactical&&!polish?tacticalHeight(sim.options.map,sim.options.seed,0,0,phase):0,biomeBonus=tactical?biomeVisionModifier(sim.options.map):0;
  const unitSight=e=>{
    let r=typeof sim.unitVision==='function'?sim.unitVision(e):(Number.isFinite(e.vision)?e.vision:UNITS[e.type].vision);
    if(tactical){
      const flat=polish?sim.spawnPositions:null;
      const unitH=tacticalHeight(sim.options.map,sim.options.seed,e.x,e.z,phase,flat);
      const refH=polish?localReferenceHeight(sim.options.map,sim.options.seed,e.x,e.z,phase,flat):originHeight;
      r=Math.max(6,r+elevationVisionBonus(unitH,refH)+biomeBonus);
    }
    return r;
  };
  if(typeof sim.candidatesFor==='function'){
    for(const e of sim.candidatesFor('unit'))if(e.hp>0&&!e.embarked&&(e.owner===owner||shared&&sim.allied(owner,e.owner)))reveal(e,unitSight(e));
    for(const e of sim.candidatesFor('building'))if(e.hp>0&&!e.embarked&&e.progress>0&&(e.owner===owner||shared&&sim.allied(owner,e.owner)))reveal(e,BUILDINGS[e.type].vision||18);
    for(const e of sim.candidatesFor('shrine'))if(e.hp>0&&!e.embarked&&(e.owner===owner||shared&&sim.allied(owner,e.owner)))reveal(e,18);
  }else for(const e of sim.entities)if(e.hp>0&&!e.embarked&&(e.owner===owner||shared&&sim.allied(owner,e.owner))){if(e.kind==='unit')reveal(e,unitSight(e));else if(e.kind==='building'&&e.progress>0)reveal(e,BUILDINGS[e.type].vision||18);else if(e.kind==='shrine')reveal(e,18);}
  for(const side of sim.revealedOwners||[])for(const e of sim.owned(side,'building'))reveal(e,e.r+4);
  return visible;
}
