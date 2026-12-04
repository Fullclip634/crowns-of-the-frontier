import {BUILDINGS,DIFFICULTIES,FACTIONS,WORLD} from './data.js';
import {barrierCollision,buildNaturalFortifiedBase} from './terrain-barriers.js';
import {deploySurvivalWave} from './skirmish-modes.js';
import {spawnHeroGeneral} from './heroes.js';
import {clearStartingUnitPositions,dryFootprint,nearbyPoint} from './battlefield-start.js';
import {placementCollision} from './placement-obstacles.js';
import {CITADEL_OBJECTIVES_RULES_VERSION,WIDE_CITADEL_RULES_VERSION} from './replay.js';

export const ENDLESS_RECORD_KEY='crowns-endless-best';
const BOSS_HERO_TYPES=['hero_raven','hero_iron','hero_sun','hero_jade','hero_alder'];

export function readEndlessRecord(storage){
  try{
    const raw=(storage??globalThis.localStorage)?.getItem?.(ENDLESS_RECORD_KEY);
    if(!raw)return null;
    const parsed=JSON.parse(raw);
    return parsed&&typeof parsed==='object'&&Number.isFinite(parsed.bestWave)?parsed:null;
  }catch{return null;}
}

export function recordEndlessResult(sim,storage){
  if(!sim||sim.options?.mode!=='endless')return null;
  const prev=readEndlessRecord(storage);
  const wave=Math.max(0,Math.floor(sim.wave||0));
  const kills=Math.max(0,Math.floor(sim.stats?.kills||0));
  const time=Math.max(0,Math.round(sim.time||0));
  const next={
    bestWave:Math.max(prev?.bestWave||0,wave),
    bestKills:Math.max(prev?.bestKills||0,kills),
    bestTime:Math.max(prev?.bestTime||0,time),
    lastWave:wave,
    faction:sim.players?.[0]?.faction||sim.options?.faction||'alder',
    difficulty:sim.options?.difficulty||'normal',
    updatedAt:Date.now(),
  };
  try{(storage??globalThis.localStorage)?.setItem?.(ENDLESS_RECORD_KEY,JSON.stringify(next));}catch{}
  return next;
}

/**
 * Initializes the fortified Castle Age Citadel for Endless Citadel Siege:
 * Castle + Town Center + military halls + stone walls & twin gatehouses +
 * Hero General + garrison + generous Castle Age economy.
 */
export function setupEndlessCitadel(sim){
  const p0=sim.players[0],p1=sim.players[1];
  const tc0=sim.owned(0,'building','towncenter')[0]||sim.spawnPositions[0];
  p0.age=2;
  p0.resources={food:850,wood:950,gold:550,stone:550};
  p1.age=1;
  p1.name='Siege Horde';

  // Remove rival base entities if any were spawned by standard start
  for(const e of sim.owned(1)){e.hp=0;}

  const legacy=sim.simulationRules<CITADEL_OBJECTIVES_RULES_VERSION;
  const wide=sim.simulationRules>=WIDE_CITADEL_RULES_VERSION;
  const radius=wide?37:27;
  const citadelBuildings=wide?[
    ['keep',19,-15],
    ['range',-19,-11],
    ['stable',21,12],
    ['blacksmith',-13,17],
    ['workshop',2,-21],
    ['market',-22,2],
  ]:[
    ['keep',11,-8],
    ['range',-12,-9],
    ['stable',13,9],
    ['blacksmith',-10,11],
    ['workshop',2,-14],
    ['market',-15,2],
  ];
  // Keep the original placement order for version-six recordings.
  if(legacy){
    for(const [type,dx,dz] of citadelBuildings){
      const x=tc0.x+dx,z=tc0.z+dz;
      if(type!=='keep'&&(Math.abs(x)>=sim.halfWorld-8||Math.abs(z)>=sim.halfWorld-8||sim.isWater(x,z)))continue;
      if(!sim.owned(0,'building',type).length)sim.addBuilding(type,0,x,z,true);
    }
  }

  // Enclose citadel in stone walls, watchtowers, and twin gatehouses
  buildNaturalFortifiedBase(sim,0,{x:tc0.x,z:tc0.z},{
    radius,
    gates:['north','east'],
    towers:true,
    complete:true,
    wallGaps:true,
    includeResources:false,
    keepClear:[{x:0,z:0,r:14}],
    seedOffset:109,
    backToBorder:false,
  });

  if(!legacy){
    for(const [type,dx,dz] of citadelBuildings){
      if(sim.owned(0,'building',type).length)continue;
      const preferred={x:tc0.x+dx,z:tc0.z+dz};
      const footprint=BUILDINGS[type].r;
      const fits=(point,aisle)=>Math.hypot(point.x-tc0.x,point.z-tc0.z)+footprint<=radius-(wide?5:3)&&
        dryFootprint(sim,point,footprint)&&
        !barrierCollision(sim,type,point.x,point.z,footprint+aisle)&&
        !placementCollision(sim,type,point.x,point.z,footprint+aisle);
      const findSite=aisle=>fits(preferred,aisle)?preferred:nearbyPoint(preferred,wide?56:40,1.5,point=>fits(point,aisle));
      const site=findSite(wide?2:0)||(wide?findSite(0):null);
      if(site)sim.addBuilding(type,0,site.x,site.z,true);
    }
  }

  // Deploy starting garrison + Hero General + extra workers
  for(let i=0;i<3;i++)sim.addUnit('villager',0,tc0.x-5+i*2.2,tc0.z+8);
  for(let i=0;i<4;i++)sim.addUnit('spearman',0,tc0.x+8+i*1.8,tc0.z+5);
  for(let i=0;i<4;i++)sim.addUnit('archer',0,tc0.x+6+i*1.8,tc0.z-3);
  for(let i=0;i<2;i++)sim.addUnit('knight',0,tc0.x+14+i*2.2,tc0.z-2);
  spawnHeroGeneral(sim,0);
  if(!legacy)clearStartingUnitPositions(sim);

  sim.wave=0;
  sim.nextWave=55;
  sim.revision++;
}

/**
 * Spawns endlessly escalating siege waves with enemy tech promotions, siege
 * engines, every-5th-wave Boss Warlord Heroes, and plunder bounties.
 */
export function spawnEndlessWave(sim){
  const wave=sim.wave+1;
  const difficulty=DIFFICULTIES[sim.options.difficulty]||DIFFICULTIES.normal;
  const s=sim.worldSize/WORLD;
  const isBossWave=wave%5===0;
  const sides=[
    {x:60*s,z:52*s},
    {x:-60*s,z:-52*s},
    {x:62*s,z:-48*s},
    {x:-56*s,z:54*s},
  ];
  const base=sides[(wave-1)%sides.length];

  // Escalate enemy age and AoE2 unit-line tiers smoothly across waves
  const horde=sim.players[1];
  const prevAge=horde.age;
  horde.age=wave>=7?3:wave>=3?2:1;
  if(horde.tech){
    if(wave>=4){horde.tech.pikeman=1;horde.tech.longswordsman=1;horde.tech.crossbowman=1;}
    if(wave>=6){horde.tech.cavalier=1;horde.tech.attack=Math.min(3,Math.floor(wave/4));horde.tech.armor=Math.min(3,Math.floor(wave/5));}
    if(wave>=9){horde.tech.halberdier=1;horde.tech.champion=1;horde.tech.arbalester=1;}
    if(wave>=11){horde.tech.paladin=1;horde.tech.ranged=Math.min(3,Math.floor(wave/4));}
  }

  const waveSize=Math.min(44,Math.round((7+wave*3.0+(isBossWave?4:0))*difficulty.wave));
  const types=Array.from({length:waveSize},(_,i)=>{
    if(wave>=10&&i%12===0)return 'trebuchet';
    if(wave>=6&&i%9===0)return 'catapult';
    if(wave>=4&&i%7===0)return 'ram';
    if(wave>=3&&i%4===0)return 'knight';
    if(wave>=2&&i%5===0)return 'swordsman';
    return i%3===0?'archer':'spearman';
  });

  const orderedOrigins=[base,...sides.filter(point=>point!==base)];
  let count=deploySurvivalWave(sim,types,orderedOrigins);
  if(!count){
    horde.age=prevAge;
    sim.nextWave=sim.time+6;
    return false;
  }

  // Every 5th wave unleashes a Boss Warlord Hero General leading the assault!
  let bossName=null;
  if(isBossWave){
    const bossTier=Math.floor(wave/5);
    const bossType=BOSS_HERO_TYPES[(bossTier-1)%BOSS_HERO_TYPES.length];
    const bossDeployed=deploySurvivalWave(sim,[bossType],orderedOrigins);
    if(bossDeployed>0){
      const boss=sim.owned(1,'unit',bossType).at(-1);
      if(boss){
        boss.heroLevel=Math.min(10,1+bossTier);
        boss.relicHpMult=1+bossTier*.35;
        boss.maxHp=sim.maxHP(boss);
        boss.hp=boss.maxHp;
        boss.displayName=`Warlord Boss · Wave ${wave}`;
        bossName=boss.displayName;
        count++;
      }
    }
  }

  sim.wave=wave;
  // Slightly tighter cadence on higher waves without overwhelming the frame budget
  sim.nextWave=sim.time+Math.max(68,92-Math.min(24,wave*1.5));

  // Wave survival plunder bounty (2x on Boss Waves!)
  if(wave>1){
    const mult=isBossWave?2:1;
    const goldBounty=(120+wave*24)*mult;
    const stoneBounty=(75+wave*16)*mult;
    const supplyBounty=(100+wave*18)*mult;
    sim.players[0].resources.food+=supplyBounty;
    sim.players[0].resources.wood+=supplyBounty;
    sim.players[0].resources.gold+=goldBounty;
    sim.players[0].resources.stone+=stoneBounty;
    sim.emit('endless-bounty',{owner:0,wave,food:supplyBounty,wood:supplyBounty,gold:goldBounty,stone:stoneBounty,boss:isBossWave});
  }

  sim.emit('wave',{wave,count,boss:isBossWave,bossName});
  return true;
}

export function endlessObjectiveSummary(sim,storage){
  const wave=sim?.wave||0;
  const nextBossWave=(Math.floor(wave/5)+1)*5;
  const enemiesRemaining=sim?sim.owned(1,'unit').filter(u=>u.hp>0).length:0;
  const nextWaveIn=Math.max(0,Math.ceil((sim?.nextWave||0)-(sim?.time||0)));
  const best=readEndlessRecord(storage);
  return {
    wave,
    nextBossWave,
    enemiesRemaining,
    nextWaveIn,
    bestWave:Math.max(best?.bestWave||0,wave),
    factionName:FACTIONS[sim?.players?.[0]?.faction]?.name||'Your Kingdom',
  };
}
