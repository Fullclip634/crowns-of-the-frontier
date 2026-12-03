import {seededRandom} from './data.js';
import {bridgeFootprint} from './bridge-layout.js';
import {isAridBiome,isVolcanicBiome} from './terrain-biomes.js';
import {MEDIEVAL_EXPANSION_RULES_VERSION,IMPERIAL_UPGRADES_RULES_VERSION} from './replay.js';
import {forEachNearbyUnit} from './spatial-buckets.js';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

export function wildlifeHuntMaxHp(kind){
  if(kind==='sheep')return 12;
  if(kind==='boar')return 40;
  return 24;
}

export function isLiveWildlife(entity){
  if(!entity||entity.hp<=0||entity.kind!=='resource'||!entity.wildlife)return false;
  // Backward compatibility for legacy saves that partially gathered a live animal before kill-first rules.
  if(entity.carcass===undefined&&Number.isFinite(entity.initialAmount)&&entity.amount<entity.initialAmount-1){
    entity.carcass=true;
    entity.huntHp=0;
    return false;
  }
  return !entity.carcass;
}

export function canGatherWildlife(sim,owner,target){
  if(!target||!target.wildlife)return true;
  if(sim&&sim.simulationRules<IMPERIAL_UPGRADES_RULES_VERSION)return true;
  // Claimed or slaughtered sheep belong to their owner; allied villagers must not steal a teammate's flock.
  if(target.wildlife==='sheep'&&target.herdOwner>=0&&target.herdOwner!==owner&&sim?.allied?.(owner,target.herdOwner)){
    return false;
  }
  // Hunted boar/deer carcasses belong to the hunter's kingdom so allied AI villagers do not poach them.
  if(target.carcass&&target.carcassOwner>=0&&target.carcassOwner!==owner&&sim?.allied?.(owner,target.carcassOwner)){
    return false;
  }
  return true;
}

/**
 * Villager must hunt/slaughter a living sheep, wild boar, or deer before any
 * food can be harvested from it. Returns true while the animal is still alive
 * (or on the killing blow tick), and false once it is a harvestable carcass.
 */
export function huntWildlife(sim,hunter,animal,dt){
  if(sim&&sim.simulationRules<IMPERIAL_UPGRADES_RULES_VERSION)return false;
  if(!isLiveWildlife(animal))return false;
  animal.huntMaxHp??=wildlifeHuntMaxHp(animal.wildlife);
  animal.huntHp??=animal.huntMaxHp;
  hunter.heading=Math.atan2(animal.x-hunter.x,animal.z-hunter.z);
  hunter.work=(hunter.work||0)+dt;
  if((hunter.cooldown||0)<=0){
    const damage=14;
    animal.huntHp=Math.max(0,animal.huntHp-damage);
    hunter.cooldown=.95;
    animal.wandering=false;
    if(animal.wildlife==='boar'&&animal.huntHp>0){
      animal.hunterId=hunter.id;
    }
    sim.emit('attack',{entity:hunter,target:animal});
    if(animal.huntHp<=0){
      animal.carcass=true;
      animal.wandering=false;
      animal.hunterId=null;
      animal.carcassOwner=hunter.owner;
      if(animal.wildlife==='sheep')animal.herdOwner=hunter.owner;
      animal.displayName=animal.wildlife==='sheep'?'Slaughtered sheep':animal.wildlife==='boar'?'Hunted boar':'Hunted deer';
      sim.emit('wildlife-killed',{entity:animal,hunter,owner:hunter.owner,x:animal.x,z:animal.z});
    }
  }
  return true;
}

function buildingBlocksWildlife(sim,buildings,nx,nz,pad,ignore=null){
  const buckets=sim.entityBuckets;
  if(buckets?.size){
    const cellSize=sim.entitySpatial?.cellSize||8;
    const reach=(sim.maxEntityRadius||6)+pad+1;
    const minX=Math.floor((nx-reach)/cellSize),maxX=Math.floor((nx+reach)/cellSize);
    const minZ=Math.floor((nz-reach)/cellSize),maxZ=Math.floor((nz+reach)/cellSize);
    for(let bx=minX;bx<=maxX;bx++){
      const col=buckets.get(bx);if(!col)continue;
      for(let bz=minZ;bz<=maxZ;bz++){
        const bucket=col.get(bz);
        const list=bucket?.combat||bucket;
        if(!list)continue;
        for(let i=0;i<list.length;i++){
          const b=list[i];
          if(b===ignore||b.hp<=0||b.kind!=='building')continue;
          const lim=b.r+pad;
          if((b.x-nx)**2+(b.z-nz)**2<lim*lim)return true;
        }
      }
    }
    return false;
  }
  for(let i=0;i<buildings.length;i++){
    const b=buildings[i];
    if(b===ignore||b.hp<=0||b.kind!=='building')continue;
    const lim=b.r+pad;
    if((b.x-nx)**2+(b.z-nz)**2<lim*lim)return true;
  }
  return false;
}

/**
 * Spawns roaming, huntable deer herds (1 royal stag + 2–3 does per herd) in sunlit
 * meadows and snowy valleys. Deer are authoritative 'food' resources harvested 35%
 * faster than berry bushes, giving classic Age of Empires hunting openings.
 */
export function seedDeerHerds(sim,options={}){
  const map=sim.options?.map;
  if(isVolcanicBiome(map)||map==='arid')return [];
  const rng=seededRandom((sim.options?.seed||2026)+7717+(options.seedOffset||0));
  const half=sim.halfWorld-10;
  const bases=(sim.players||[]).map(p=>p?.start).filter(Boolean);
  const spots=[];

  // Place one sheltered huntable herd near each starting base (outside immediate TC pad)
  for(const base of bases){
    for(let attempt=0;attempt<18;attempt++){
      const ang=rng()*Math.PI*2,dist=21+rng()*11;
      const hx=base.x+Math.cos(ang)*dist,hz=base.z+Math.sin(ang)*dist;
      if(Math.abs(hx)>half||Math.abs(hz)>half||sim.isWater(hx,hz)||bridgeFootprint(map,hx,hz,6))continue;
      if(sim.barriers?.some(b=>Math.hypot(b.x-hx,b.z-hz)<b.r+5))continue;
      if(sim.entities.some(e=>e.hp>0&&e.kind==='building'&&Math.hypot(e.x-hx,e.z-hz)<e.r+8))continue;
      spots.push({x:hx,z:hz,count:3});
      break;
    }
  }
  // Plus 2–4 wilderness herds grazing across contested valleys & snowfields
  const wildCount=options.wildHerds??Math.max(2,Math.min(5,Math.round(sim.worldSize/85)));
  for(let w=0;w<wildCount;w++){
    for(let attempt=0;attempt<20;attempt++){
      const hx=(rng()-.5)*(sim.worldSize-28),hz=(rng()-.5)*(sim.worldSize-28);
      if(sim.isWater(hx,hz)||bridgeFootprint(map,hx,hz,7))continue;
      if(sim.barriers?.some(b=>Math.hypot(b.x-hx,b.z-hz)<b.r+5))continue;
      if(bases.some(b=>Math.hypot(b.x-hx,b.z-hz)<24))continue;
      if(spots.some(s=>Math.hypot(s.x-hx,s.z-hz)<26))continue;
      if(sim.entities.some(e=>e.hp>0&&e.kind==='building'&&Math.hypot(e.x-hx,e.z-hz)<e.r+8))continue;
      spots.push({x:hx,z:hz,count:3+(w%2)});
      break;
    }
  }

  const placed=[];
  spots.forEach((spot,herdIdx)=>{
    for(let i=0;i<spot.count;i++){
      const ang=(i/spot.count)*Math.PI*2+rng()*.6,rad=1.6+rng()*2.6;
      const x=clamp(spot.x+Math.cos(ang)*rad,-half,half);
      const z=clamp(spot.z+Math.sin(ang)*rad,-half,half);
      if(sim.isWater(x,z)||sim.barriers?.some(b=>Math.hypot(b.x-x,b.z-z)<b.r+2.2))continue;
      if(sim.entities.some(e=>e.hp>0&&(e.kind==='building'&&Math.hypot(e.x-x,e.z-z)<e.r+2.5||e.kind==='resource'&&Math.hypot(e.x-x,e.z-z)<1.8)))continue;
      const deer=sim.addResource('food',x,z,280);
      deer.wildlife=i===0?'deer':'doe';
      deer.displayName=i===0?'Wild stag':'Wild deer';
      deer.r=1.2;
      deer.huntMaxHp=wildlifeHuntMaxHp(deer.wildlife);
      deer.huntHp=deer.huntMaxHp;
      deer.carcass=false;
      deer.herdId=herdIdx+1;
      deer.homeX=spot.x;
      deer.homeZ=spot.z;
      deer.angle=rng()*Math.PI*2;
      deer.grazeTimer=1.5+rng()*4.5;
      deer.wandering=false;
      deer.wanderX=x;
      deer.wanderZ=z;
      placed.push(deer);
    }
  });
  return placed;
}

/**
 * Seeds medieval flocks of herdable sheep near starting settlements and wild boars
 * in outer clearings (classic AoE2 Dark Age countryside economy). Uses its own
 * deterministic RNG and skips rocky canyon/volcanic/arid maps and legacy replays.
 */
export function seedCountrysideLivestock(sim,options={}){
  if(sim.simulationRules<MEDIEVAL_EXPANSION_RULES_VERSION)return [];
  const map=sim.options?.map;
  if(!map||map==='canyon'||isVolcanicBiome(map)||isAridBiome(map))return [];
  if(sim.mission||sim.options?.mode==='tutorial')return [];
  const rng=seededRandom((sim.options?.seed||2026)+9187+(options.seedOffset||0));
  const half=sim.halfWorld-10;
  const bases=(sim.players||[]).map((p,owner)=>p?.start?{...p.start,owner}:null).filter(Boolean);
  const placed=[];

  const spotClear=(x,z,minRes=1.7)=>{
    if(Math.abs(x)>half||Math.abs(z)>half||sim.isWater(x,z)||bridgeFootprint(map,x,z,5))return false;
    if(sim.barriers?.some(b=>Math.hypot(b.x-x,b.z-z)<b.r+3.5))return false;
    if(sim.entities.some(e=>e.hp>0&&(
      (e.kind==='building'||e.kind==='shrine'||e.kind==='relic')&&Math.hypot(e.x-x,e.z-z)<e.r+4.5||
      e.kind==='resource'&&Math.hypot(e.x-x,e.z-z)<minRes
    )))return false;
    return true;
  };

  for(const base of bases){
    // 1. Flock of 3 herdable sheep 14-21m from each starting Town Center
    for(let attempt=0;attempt<20;attempt++){
      const ang=rng()*Math.PI*2,dist=14+rng()*7;
      const fx=base.x+Math.cos(ang)*dist,fz=base.z+Math.sin(ang)*dist;
      if(!spotClear(fx,fz,2.6))continue;
      let flockPlaced=0;
      for(let s=0;s<3;s++){
        const sa=(s/3)*Math.PI*2+rng()*.5,sr=1.2+rng()*1.4;
        const sx=clamp(fx+Math.cos(sa)*sr,-half,half),sz=clamp(fz+Math.sin(sa)*sr,-half,half);
        if(!spotClear(sx,sz,1.5))continue;
        const sheep=sim.addResource('food',sx,sz,150);
        sheep.wildlife='sheep';
        sheep.displayName='Flock sheep';
        sheep.r=.95;
        sheep.huntMaxHp=wildlifeHuntMaxHp('sheep');
        sheep.huntHp=sheep.huntMaxHp;
        sheep.carcass=false;
        sheep.herdOwner=-1;
        sheep.homeX=fx;sheep.homeZ=fz;
        sheep.angle=rng()*Math.PI*2;
        sheep.grazeTimer=2+rng()*4;
        sheep.wandering=false;
        sheep.wanderX=sx;sheep.wanderZ=sz;
        placed.push(sheep);
        flockPlaced++;
      }
      if(flockPlaced>0)break;
    }

    // 2. One Wild Boar lurking 25-35m outside each settlement (high food, fights back briefly when hunted!)
    for(let attempt=0;attempt<22;attempt++){
      const ang=rng()*Math.PI*2,dist=25+rng()*10;
      const bx=base.x+Math.cos(ang)*dist,bz=base.z+Math.sin(ang)*dist;
      if(!spotClear(bx,bz,2.4))continue;
      const boar=sim.addResource('food',bx,bz,340);
      boar.wildlife='boar';
      boar.displayName='Wild boar';
      boar.r=1.15;
      boar.huntMaxHp=wildlifeHuntMaxHp('boar');
      boar.huntHp=boar.huntMaxHp;
      boar.carcass=false;
      boar.homeX=bx;boar.homeZ=bz;
      boar.angle=rng()*Math.PI*2;
      boar.grazeTimer=2+rng()*4;
      boar.wandering=false;
      boar.wanderX=bx;boar.wanderZ=bz;
      boar.boarCooldown=0;
      placed.push(boar);
      break;
    }
  }
  return placed;
}

/**
 * Gently animates grazing deer herds, herdable sheep flocks (claimed by scouts or
 * villagers and trotting home to the nearest Town Center), and feisty wild boars
 * that briefly gore solitary hunters. Deterministic via entity ids and simulation time.
 */
export function tickWildlife(sim,dt){
  const list=sim.entities;
  if(!list?.length)return;
  let cache=sim._wildlifeCache;
  if(!cache||cache.entities!==list||cache.length!==list.length){
    const animals=[];
    for(let i=0;i<list.length;i++){if(list[i].wildlife)animals.push(list[i]);}
    cache=sim._wildlifeCache={entities:list,length:list.length,animals};
  }
  const animals=cache.animals;
  if(!animals.length)return;
  const limit=sim.halfWorld-4;
  const buildings=typeof sim.candidatesFor==='function'?sim.candidatesFor('building'):list;
  for(let i=0;i<animals.length;i++){
    const e=animals[i];
    if(e.hp<=0||!e.wildlife)continue;

    if(sim.simulationRules<IMPERIAL_UPGRADES_RULES_VERSION){
      if(e.wildlife==='boar'&&e.amount<e.initialAmount){
        e.boarCooldown=Math.max(0,(e.boarCooldown||0)-dt);
        if(e.boarCooldown<=0){
          let hunter=null,bestD=4.8;
          forEachNearbyUnit(sim,e.x,e.z,4.8,candidate=>{
            if(candidate.hp<=0||candidate.embarked||candidate.kind!=='unit'||candidate.type!=='villager')return;
            const d=Math.hypot(candidate.x-e.x,candidate.z-e.z);
            if(d<bestD||(d===bestD&&hunter&&candidate.id<hunter.id)){bestD=d;hunter=candidate;}
          });
          if(hunter){
            e.angle=Math.atan2(hunter.x-e.x,hunter.z-e.z);
            e.boarCooldown=1.6;
            if(hunter.hp>10)sim.hurt(hunter,5,null);
          }
        }
        e.wandering=false;
        continue;
      }
      if(e.amount<e.initialAmount){e.wandering=false;continue;}
    }else{
    // Killed carcasses lie still on the ground ready for food harvesting.
    if(!isLiveWildlife(e)){
      e.wandering=false;
      e.hunterId=null;
      continue;
    }

    const huntMax=e.huntMaxHp??wildlifeHuntMaxHp(e.wildlife);
    const huntHp=e.huntHp??huntMax;

    // Living Wild Boar aggros, chases, and gores hunters until slain!
    if(e.wildlife==='boar'&&(huntHp<huntMax||e.hunterId!=null)){
      e.boarCooldown=Math.max(0,(e.boarCooldown||0)-dt);
      let hunter=e.hunterId!=null?sim.get?.(e.hunterId):null;
      if(!hunter||hunter.hp<=0||hunter.embarked||hunter.kind!=='unit'||Math.hypot(hunter.x-e.x,hunter.z-e.z)>14||Math.hypot(e.x-(e.homeX??e.x),e.z-(e.homeZ??e.z))>24){
        hunter=null;
        let bestD=4.8;
        forEachNearbyUnit(sim,e.x,e.z,4.8,candidate=>{
          if(candidate.hp<=0||candidate.embarked||candidate.kind!=='unit'||candidate.type!=='villager')return;
          const d=Math.hypot(candidate.x-e.x,candidate.z-e.z);
          if(d<bestD||(d===bestD&&hunter&&candidate.id<hunter.id)){bestD=d;hunter=candidate;}
        });
      }
      if(hunter){
        const dx=hunter.x-e.x,dz=hunter.z-e.z,dist=Math.hypot(dx,dz);
        e.angle=Math.atan2(dx,dz);
        if(dist>2.2){
          const step=Math.min(dist-1.8,dt*2.9);
          const nx=clamp(e.x+(dx/dist)*step,-limit,limit);
          const nz=clamp(e.z+(dz/dist)*step,-limit,limit);
          const blocked=sim.isWater(nx,nz)||bridgeFootprint(sim.options.map,nx,nz,2.2)||
            sim.barriers?.some(b=>Math.hypot(b.x-nx,b.z-nz)<b.r+1.8)||
            buildingBlocksWildlife(sim,buildings,nx,nz,1.8);
          if(!blocked){e.x=nx;e.z=nz;e.wandering=true;}else{e.wandering=false;}
        }else{
          e.wandering=false;
        }
        if(dist<=3.8&&e.boarCooldown<=0){
          e.boarCooldown=1.45;
          if(hunter.hp>10)sim.hurt(hunter,5,null);
        }
      }else{
        e.hunterId=null;
        e.wandering=false;
      }
      continue;
    }

    // Pause movement while being actively hunted/slaughtered so hunters finish cleanly.
    if(huntHp<huntMax){
      e.wandering=false;
      continue;
    }
    }

    // Herdable Sheep: claimed on sight by any nearby unit, trots home toward owner's Town Center!
    if(e.wildlife==='sheep'){
      let nearestUnit=null,nearestDist=9.2,allyGuard=false;
      forEachNearbyUnit(sim,e.x,e.z,9.2,unit=>{
        if(unit.hp<=0||unit.embarked||unit.kind!=='unit'||unit.owner<0)return;
        const d=Math.hypot(unit.x-e.x,unit.z-e.z);
        if(d>=9.2)return;
        if(e.herdOwner>=0&&sim.allied?.(e.herdOwner,unit.owner))allyGuard=true;
        if(d<nearestDist||(d===nearestDist&&nearestUnit&&unit.id<nearestUnit.id)){nearestDist=d;nearestUnit=unit;}
      });
      if(e.herdOwner<0&&nearestUnit){
        e.herdOwner=nearestUnit.owner;
      }else if(e.herdOwner>=0&&!allyGuard&&nearestUnit&&nearestDist<4.6&&!sim.allied?.(e.herdOwner,nearestUnit.owner)){
        e.herdOwner=nearestUnit.owner;
      }
      if(e.herdOwner>=0){
        let tc=null,tcDist=Infinity;
        const tcs=typeof sim.owned==='function'?sim.owned(e.herdOwner,'building','towncenter'):buildings;
        for(let b=0;b<tcs.length;b++){
          const site=tcs[b];
          if(site.hp<=0||site.kind!=='building'||site.owner!==e.herdOwner||site.type!=='towncenter'||site.progress<1)continue;
          const d=Math.hypot(site.x-e.x,site.z-e.z);
          if(d<tcDist){tcDist=d;tc=site;}
        }
        if(tc&&tcDist>7.8){
          const dx=tc.x-e.x,dz=tc.z-e.z,step=Math.min(tcDist-7.2,dt*2.4);
          const nx=clamp(e.x+(dx/tcDist)*step,-limit,limit);
          const nz=clamp(e.z+(dz/tcDist)*step,-limit,limit);
          const blocked=sim.isWater(nx,nz)||bridgeFootprint(sim.options.map,nx,nz,2.2)||
            sim.barriers?.some(b=>Math.hypot(b.x-nx,b.z-nz)<b.r+1.8)||
            buildingBlocksWildlife(sim,buildings,nx,nz,1.8,tc);
          if(!blocked){
            e.x=nx;e.z=nz;e.homeX=nx;e.homeZ=nz;
            e.angle=Math.atan2(dx,dz);
            e.wandering=true;
            continue;
          }
        }
        e.wandering=false;
        continue;
      }
    }

    e.grazeTimer=(e.grazeTimer??2)-dt;
    if(e.wandering){
      const dx=(e.wanderX??e.x)-e.x,dz=(e.wanderZ??e.z)-e.z,dist=Math.hypot(dx,dz);
      if(dist<.35||e.grazeTimer<=0){
        e.wandering=false;
        e.grazeTimer=3.2+((e.id*17+Math.floor(sim.time))%5);
      }else{
        const step=Math.min(dist,dt*1.35);
        const nx=clamp(e.x+(dx/dist)*step,-limit,limit);
        const nz=clamp(e.z+(dz/dist)*step,-limit,limit);
        const blocked=sim.isWater(nx,nz)||bridgeFootprint(sim.options.map,nx,nz,2.5)||
          sim.barriers?.some(b=>Math.hypot(b.x-nx,b.z-nz)<b.r+2.0)||
          buildingBlocksWildlife(sim,buildings,nx,nz,2.2);
        if(blocked){
          e.wandering=false;
          e.grazeTimer=2.5;
        }else{
          e.x=nx;e.z=nz;
          e.angle=Math.atan2(dx,dz);
        }
      }
    }else if(e.grazeTimer<=0){
      const hash=Math.sin(e.id*91.7+sim.time*3.1)*43758.5453;
      const frac=hash-Math.floor(hash);
      const ang=frac*Math.PI*2;
      const rad=2.5+((e.id*13)%5)*1.1;
      e.wanderX=clamp((e.homeX??e.x)+Math.cos(ang)*rad,-limit,limit);
      e.wanderZ=clamp((e.homeZ??e.z)+Math.sin(ang)*rad,-limit,limit);
      e.wandering=true;
      e.grazeTimer=4.5;
    }
  }
}
