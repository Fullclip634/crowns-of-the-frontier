import {isLimestoneVale} from './limestone-vale.js';
import {tacticalHeight,localReferenceHeight,elevationVisionBonus,biomeVisionModifier} from './terrain-elevation.js';
import {UNITS,BUILDINGS,TECHS} from './data.js';
import {disembarkSlots} from './disembark.js';
import {bridgeFootprint,bridgeSpans} from './bridge-layout.js';
import {navigationRegions} from './navigation.js';
import {takeFromResource} from './resource-vision.js';
import {seedArchipelagoFish,seedWaterwayFish,waterwayRegion} from './ai-waterways.js';
import {MEDIEVAL_EXPANSION_RULES_VERSION,STARTING_SETTLEMENT_RULES_VERSION,WORLD_POLISH_RULES_VERSION} from './replay.js';
import {navalSpawnPoint,dockPierCenter,DOCK_PIER_RADIUS} from './naval-spacing.js';
import {formationSlot} from './tactics.js';
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
// Sight buckets are rebuilt for every owner on every tick, so the key must not
// allocate. Coordinates are bounded by the world half-size, well inside the
// 10-bit range either side of the offset.
const sightCellIndex=(cx,cz)=>((cx+512)<<10)|((cz+512)&1023);
const sightCell=(x,z)=>sightCellIndex(Math.floor(x/16),Math.floor(z/16));
// The closest clear cell can be a pocket enclosed by later construction.
// Prefer an exit that shares the town center's navigation region.
function townCenterRegion(sim,grid,labels,owner){
  const center=sim.owned(owner,'building','towncenter').find(building=>building.hp>0&&building.progress>=1);
  if(!center)return 0;
  const cell=sim.cell(center.x,center.z),size=sim.gridSize,limit=Math.ceil(center.r)+6;
  for(let ring=1;ring<=limit;ring++){
    const counts=new Map();let found=false;
    for(let z=cell.z-ring;z<=cell.z+ring;z++)for(let x=cell.x-ring;x<=cell.x+ring;x++){
      if(x<0||z<0||x>=size||z>=size||Math.max(Math.abs(x-cell.x),Math.abs(z-cell.z))!==ring)continue;
      const id=z*size+x;if(grid[id])continue;const label=labels[id];counts.set(label,(counts.get(label)||0)+1);found=true;
    }
    if(found){let best=0,most=0;for(const [label,count]of counts)if(count>most){best=label;most=count;}return best;}
  }
  return 0;
}

export function installFrontiers(Simulation){
  const p=Simulation.prototype,original={};
  for(const method of ['initialize','grid','buildValid','tickUnit','tickBuilding','hurt','smartCommand','assignWorker','tickAI','serialize','addUnit','addBuilding','addResource','addShrine'])original[method]=p[method];
  for(const method of ['addUnit','addBuilding','addResource','addShrine'])p[method]=function(...args){const entity=original[method].apply(this,args);this.index?.set(entity.id,entity);if(['unit','building'].includes(entity.kind))this.sightCache=null;if(entity.kind==='unit'&&UNITS[entity.type].naval)entity.r=entity.type==='warship'?2:1.6;return entity;};
  p.get=function(id){if(!this.index)this.index=new Map(this.entities.map(e=>[e.id,e]));const e=this.index.get(id);return e?.hp>0?e:null;};
  const restore=Simulation.restore;
  Simulation.restore=function(data){const sim=restore.call(this,data);sim.index=new Map(sim.entities.map(e=>[e.id,e]));sim.sightCache=null;for(const player of sim.players)for(const key of Object.keys(TECHS))player.tech[key]??=0;sim.intel=data.intel||{};return sim;};
  p.initialize=function(){this.intel={};if(this.options.mode==='tides')this.options.map='coast';if(this.options.mode==='siege')this.options.map='ironpass';original.initialize.call(this);
    this.players.forEach(player=>{player.tech.seamanship??=0;});
    if(this.options.map==='archipelago')seedArchipelagoFish(this);
    if(['templelagoon','riverland','waterfallgorge','threecrowns','rivers'].includes(this.options.map)&&this.simulationRules>=MEDIEVAL_EXPANSION_RULES_VERSION)seedWaterwayFish(this);
    if(['valley','frostfallsiege','ironfall'].includes(this.options.map)&&this.simulationRules>=WORLD_POLISH_RULES_VERSION)seedWaterwayFish(this);
    if(this.options.map==='coast'){
      // Recordings made before rules version 3 still start the Coast tutorial in Feudal.
      const teachAgeUp=this.options.mode==='tutorial'&&this.simulationRules>=3;
      for(const player of this.players){
        if(!teachAgeUp)player.age=Math.max(1,player.age);
        player.resources.wood+=350;
        player.resources.gold+=180;
      }
      const endless=this.options.mode==='endless'&&this.simulationRules>=STARTING_SETTLEMENT_RULES_VERSION;
      for(const owner of [0,1]){
        if(owner===1&&(endless||['sandbox','tutorial','survival'].includes(this.options.mode)||this.mission?.survival))continue;
        const sign=owner===0?-1:1,tc=this.owned(owner,'building','towncenter')[0],dockZ=this.mission?(this.worldSize>=300?(owner===0?58:-58):(owner===0?25:-25)):(tc?tc.z+(owner===0?-5:9):(owner===0?25:-25));
        const mid=Math.sin(dockZ*.03)*2;
        this.addBuilding('dock',owner,mid+sign*17.5,dockZ,true);
        const boat=this.addUnit('fishingboat',owner,mid+sign*10,dockZ+(owner===0?-1:1));
        this.addUnit('galley',owner,mid+sign*9,dockZ+(owner===0?-11:11));this.addUnit('transport',owner,mid+sign*10,dockZ+(owner===0?9:-9));
        boat.order={type:'gather',target:null};
      }
      if(this.battlefieldLayout>=5&&this.worldSize>160){
        // Keep the previous number of shoals and RNG draws, distributing
        // them across the whole channel instead of repeating its north half.
        const count=Math.round(this.worldSize/12);
        for(let i=0;i<count;i++){
          const z=(i+.5)*this.worldSize/count-this.halfWorld;
          const fish=this.addNaturalResource('food',Math.sin(z*.03)*2+(this.rng()-.5)*15,z,2200);
          fish.water=true;
          fish.r=2.1;
        }
      }else{
        for(let i=0;i<12;i++){const fish=this.addNaturalResource('food',(this.rng()-.5)*17,-66+i*12,2200);fish.water=true;fish.r=2.1;}
        if(this.worldSize>160)for(let i=12;i<Math.round(this.worldSize/12);i++){const z=-this.halfWorld+14+i*12,fish=this.addNaturalResource('food',Math.sin(z*.03)*2+(this.rng()-.5)*15,z,2200);fish.water=true;fish.r=2.1;}
      }
      for(const e of this.entities.filter(e=>e.kind==='unit'||e.kind==='building')){e.maxHp=this.maxHP(e);e.hp=e.maxHp;}
      for(const boat of this.entities.filter(e=>e.type==='fishingboat'))this.assignWorker(boat);
      this.updateFog();
    }
  };
  const water=p.isWater;
  p.isWater=function(x,z){return this.options.map==='coast'?Math.abs(x-Math.sin(z*.03)*2)<14:water.call(this,x,z);};
  p.grid=function(owner,naval=false){if(!naval)return original.grid.call(this,owner);
    const size=this.gridSize,half=this.halfWorld;
    if(!this.grids.seaBase||this.grids.seaBase.size!==size){
      const base=new Uint8Array(size*size);base.naval=true;
      for(let z=0;z<size;z++)for(let x=0;x<size;x++)base[z*size+x]=this.isWater(x*2-half+1,z*2-half+1)?0:1;
      this.grids.seaBase={size,data:base};
    }
    const buildings=typeof this.candidatesFor==='function'?this.candidatesFor('building'):this.entities;
    let dockHash=0,dockCount=0;
    for(let i=0;i<buildings.length;i++){const b=buildings[i];if(b.hp>0&&b.kind==='building'&&b.type==='dock'){dockHash=(Math.imul(dockHash,31)+b.id)|0;dockCount++;}}
    const cached=this.grids.seaNav;
    if(cached&&cached.size===size&&cached.dockHash===dockHash&&cached.dockCount===dockCount)return cached.data;
    const data=this.grids.seaBase.data.slice();data.naval=true;
    for(let i=0;i<buildings.length;i++){
      const b=buildings[i];if(b.hp<=0||b.kind!=='building'||b.type!=='dock')continue;
      const pier=dockPierCenter(this,b),coreR=Math.max(b.r,3.4)+.35,pierR=DOCK_PIER_RADIUS-.15;
      const lo=this.cell(Math.min(b.x-coreR,pier.x-pierR),Math.min(b.z-coreR,pier.z-pierR));
      const hi=this.cell(Math.max(b.x+coreR,pier.x+pierR),Math.max(b.z+coreR,pier.z+pierR));
      for(let z=lo.z;z<=hi.z;z++)for(let x=lo.x;x<=hi.x;x++){
        const wx=x*2-half+1,wz=z*2-half+1;
        if(Math.hypot(wx-b.x,wz-b.z)<coreR||Math.hypot(wx-pier.x,wz-pier.z)<pierR)data[z*size+x]=1;
      }
    }
    this.grids.seaNav={size,dockHash,dockCount,data};
    return data;
  };
  p.buildValid=function(type,x,z,owner=0,ignored){if(type!=='dock')return original.buildValid.call(this,type,x,z,owner,ignored);
    if(isLimestoneVale(this.options.map))return false;
    if(Math.abs(x)>this.halfWorld-6||Math.abs(z)>this.halfWorld-6||this.isWater(x,z)||bridgeFootprint(this.options.map,x,z,BUILDINGS.dock.r)||owner===0&&!this.isVisible(x,z))return false;
    let shore=false;for(let i=0;i<16;i++)if(this.isWater(x+Math.cos(i*Math.PI/8)*7,z+Math.sin(i*Math.PI/8)*7))shore=true;
    return shore&&!this.entities.some(e=>e.hp>0&&(e.kind==='building'||e.kind==='resource'&&!e.water&&['wood','gold','stone'].includes(e.type))&&distance(e,{x,z})<e.r+BUILDINGS.dock.r+.8);
  };
  p.spawnPoint=function(building,naval=false,unitType='galley',ignoreUnit=null){
    if(naval)return navalSpawnPoint(this,building,unitType,ignoreUnit);
    const grid=this.grid(building.owner,false);let best=null,score=Infinity,connected=null,connectedScore=Infinity;
    const labels=navigationRegions(this,grid),region=townCenterRegion(this,grid,labels,building.owner),candidates=new Map();
    for(let x=-14;x<=14;x+=2)for(let z=-14;z<=14;z+=2){const sample={x:building.x+x,z:building.z+z},cell=this.cell(sample.x,sample.z),point={x:cell.x*2-this.halfWorld+1,z:cell.z*2-this.halfWorld+1},n=distance(point,building),id=cell.z*this.gridSize+cell.x,valid=n>=building.r+1&&Math.abs(point.x)<=this.halfWorld-3&&Math.abs(point.z)<=this.halfWorld-3&&!grid[id];if(!valid)continue;if(n<score){best=point;score=n;}const label=labels[id],entry=candidates.get(label);if(entry){entry.count++;if(n<entry.distance){entry.point=point;entry.distance=n;}}else candidates.set(label,{count:1,point,distance:n});if(region&&labels[id]===region&&n<connectedScore){connected=point;connectedScore=n;}}if(connected)return connected;if(candidates.size){let chosen=null;for(const entry of candidates.values())if(!chosen||entry.count>chosen.count||entry.count===chosen.count&&entry.distance<chosen.distance)chosen=entry;return chosen.point;}return best;
  };
  p.tickBuilding=function(e,dt){const before=this.nextId;original.tickBuilding.call(this,e,dt);for(let id=before;id<this.nextId;id++){const unit=this.get(id);if(unit?.kind!=='unit')continue;if(unit.owner>0)this.emit('stat-trained',{entity:unit});const isNaval=!!UNITS[unit.type].naval;const spawn=this.spawnPoint(e,isNaval,unit.type,unit);if(spawn){unit.x=spawn.x;unit.z=spawn.z;unit.path=[];}
      if(isNaval&&(unit.order?.type==='move'||unit.order?.type==='attackmove')&&!unit.order.target){
        const peers=this.owned(unit.owner,'unit').filter(other=>other!==unit&&!other.embarked&&UNITS[other.type]?.naval).map(other=>({x:other.order?.x??other.x,z:other.order?.z??other.z,type:other.type,r:other.r}));
        const slot=formationSlot(this,unit,unit.order,peers);
        unit.order={...unit.order,x:slot.x,z:slot.z};
      }
      if(unit.type==='fishingboat')this.assignWorker(unit);
    }
  };
  p.assignWorker=function(e){if(e.type==='fishingboat'){const region=(this.options.map==='archipelago'||(this.simulationRules>=WORLD_POLISH_RULES_VERSION&&bridgeSpans(this.options.map).length>0))?waterwayRegion(this,e):null;
      const fish=this.nearest(e,t=>t.kind==='resource'&&t.water&&t.amount>0&&(region===null||region>0&&waterwayRegion(this,t,e.owner)===region));if(fish){e.gatherType='food';e.order={type:'gather',target:fish.id};e.path=[];}return;}original.assignWorker.call(this,e);};
  p.smartCommand=function(ids,target,x,z,append=false,attackMove=false,owner=0){
    if(!Number.isFinite(x)||!Number.isFinite(z)||Math.abs(x)>this.halfWorld||Math.abs(z)>this.halfWorld)return false;
    const units=ids.map(id=>this.get(id)).filter(e=>e?.owner===owner&&e.kind==='unit');if(this.allied(owner,target?.owner)&&target.kind==='unit'&&UNITS[target.type].naval&&(target.type!=='transport'||target.hp<target.maxHp)&&units.every(e=>e.type==='villager')){this.command(units.map(e=>e.id),{type:'repair',target:target.id},append);return;}
    if(target?.type==='transport'&&this.allied(owner,target.owner)){for(const e of units)if(!UNITS[e.type].naval)this.command([e.id],{type:'board',target:target.id},append);return;}
    const fishers=units.filter(e=>e.type==='fishingboat');if(target?.water){for(const e of fishers)this.command([e.id],{type:'gather',target:target.id},append);if(!fishers.length)this.fail('Only fishing boats can harvest fish shoals.',owner);return;}
    const legal=ids.filter(id=>{const e=this.get(id);return e?.kind!=='unit'||!!UNITS[e.type].naval===this.isWater(x,z)||target?.kind==='building'||this.hostile(owner,target?.owner);});
    if(legal.length<ids.length)this.fail('Ships sail on water. Land troops need a transport to cross the sea.',owner);
    original.smartCommand.call(this,legal,target,x,z,append,attackMove,owner);
  };
  p.unload=function(id,x,z,owner=0){const ship=this.get(id);if(!ship||ship.owner!==owner||ship.type!=='transport'||![x,z].every(Number.isFinite))return false;
    if(Math.abs(x)>this.halfWorld-3||Math.abs(z)>this.halfWorld-3||this.isWater(x,z)||distance(ship,{x,z})>11)return this.fail('Choose a shore within 11 meters of the transport.',owner);
    const cell=this.cell(x,z);if(this.grid(owner)[cell.z*this.gridSize+cell.x])return this.fail('Choose open land to disembark.',owner);
    const passengers=[...new Set(ship.passengers||[])].map(pid=>this.get(pid)).filter(e=>e?.kind==='unit'&&e.embarked&&e.transport===ship.id&&!UNITS[e.type].naval&&this.allied(owner,e.owner));
    if(!passengers.length)return this.fail('This transport has no passengers to unload.',owner);
    const slots=disembarkSlots(this,ship,{x,z},passengers);if(!slots.length)return this.fail('No clear landing space. Move the transport or choose another beach.',owner);
    for(const {unit:e,point}of slots){e.embarked=false;e.transport=null;e.x=point.x;e.z=point.z;e.order=null;e.orders=[];e.path=[];e.pathStatus='idle';e.repath=0;e.stuckTime=0;e.moving=false;delete e.renderX;delete e.renderZ;}
    ship.passengers=passengers.filter(e=>e.embarked).map(e=>e.id);this.sightCache=null;this.emit('unload',{entity:ship,count:slots.length,remaining:ship.passengers.length});
    if(ship.passengers.length)this.emit('notice',{owner,message:`${slots.length} disembarked; ${ship.passengers.length} remain aboard. Clear room or choose another beach.`,tone:'info'});return true;
  };
  p.tickUnit=function(e,dt){
    if(e.embarked){const ship=this.get(e.transport);if(!ship){e.hp=0;return;}e.x=ship.x;e.z=ship.z;return;}
    if(e.order?.type==='board'){
      const ship=this.get(e.order.target);if(!ship||!this.allied(ship.owner,e.owner)||ship.type!=='transport'){this.finishOrder(e);return;}
      if((ship.passengers||[]).length>=8){this.finishOrder(e);return;}
      if(distance(e,ship)>6){this.move(e,ship,dt,5);return;}
      ship.passengers??=[];ship.passengers.push(e.id);e.embarked=true;e.transport=ship.id;e.order=null;e.path=[];this.emit('board',{entity:e,target:ship});return;
    }
    if(e.type==='fishingboat'){
      e.moving=false;e.cooldown=Math.max(0,e.cooldown-dt);const order=e.order;if(!order){if(e.stance!=='hold')this.assignWorker(e);return;}
      if(order.type!=='gather')return original.tickUnit.call(this,e,dt);
      const target=this.get(order.target);if(!target&&e.carry>0)order.returning=true;else if(!target){this.assignWorker(e);return;}
      if(e.carry>=75||order.returning){order.returning=true;let dock=this.nearestDrop(e,'food',true);
        if(this.options.map==='archipelago'){
          const region=waterwayRegion(this,e),previous=this.get(order.returnDock);
          dock=previous?.hp>0?previous:this.owned(e.owner,'building','dock').filter(site=>{
            const port=site.progress>=1&&this.spawnPoint(site,true);
            return port&&region>0&&waterwayRegion(this,port,e.owner)===region;
          }).sort((a,b)=>distance(a,e)-distance(b,e))[0];
          order.returnDock=dock?.id;
        }
        if(!dock)return;if(distance(e,dock)>dock.r+6.2){this.move(e,dock,dt,dock.r+5.6);return;}
        this.players[e.owner].resources.food+=e.carry;this.emit('gathered',{owner:e.owner,amount:e.carry,resource:'food',source:'fishingboat'});if(e.owner===0)this.stats.gathered+=e.carry;e.carry=0;e.carryType=null;order.returning=false;e.path=[];return;}
      if(distance(e,target)>target.r+2){this.move(e,target,dt,target.r+1.5);return;}
      const n=Math.min(75-e.carry,target.amount,dt*4*(1+this.players[e.owner].tech.economy*.25));e.carry+=n;e.carryType='food';if(takeFromResource(this,target,n))order.returning=true;return;
    }
    const site=e.order?.type==='build'?this.get(e.order.target):null,progress=site?.progress;
    original.tickUnit.call(this,e,dt);
    if(e.owner>0&&site&&progress<1&&site.progress>=1)this.emit('stat-complete',{entity:site});
    if(this.options.map==='coast'&&!this.options.multiplayer&&this.options.mode!=='custom'&&e.type==='transport'&&e.owner===1&&!e.landing&&(e.passengers||[]).length){const shore={x:-18,z:this.worldSize>=300?(this.simulationRules===0?58:22):30};if(distance(e,shore)<(this.simulationRules===0?11:12)&&this.unload(e.id,shore.x,shore.z,1)&&!e.passengers.length)e.order={type:'move',x:10,z:this.worldSize>=300?-56:-24};}
  };
  p.hurt=function(e,amount,attacker){const hp=e.hp;if(attacker?.owner>=0)e.lastAttacker=attacker.owner;original.hurt.call(this,e,amount,attacker);if(hp>0&&e.hp<=0&&e.kind==='unit'){this.revision--;for(const id of e.passengers||[]){const passenger=this.get(id);if(passenger)this.hurt(passenger,passenger.hp,attacker);}}};
  p.canSee=function(owner,entity){
    if(this.options.mode==='custom'&&entity.kind==='building'&&this.revealedOwners?.includes(entity.owner))return true;
    const shared=this.options.mode==='custom'&&this.options.shareVision,key=shared?'team:'+this.players[owner].team:'owner:'+owner;
    const tactical=typeof this.tacticalEnabled==='function'&&this.tacticalEnabled(),phase=tactical?this.tacticalPhase():0,polish=this.simulationRules>=WORLD_POLISH_RULES_VERSION,originHeight=tactical&&!polish?tacticalHeight(this.options.map,this.options.seed,0,0,phase):0,biomeBonus=tactical?biomeVisionModifier(this.options.map):0;
    const unitSight=e=>{
      let r=typeof this.unitVision==='function'?this.unitVision(e):(Number.isFinite(e.vision)?e.vision:UNITS[e.type].vision);
      if(tactical){
        const flat=polish?this.spawnPositions:null;
        const unitH=tacticalHeight(this.options.map,this.options.seed,e.x,e.z,phase,flat);
        const refH=polish?localReferenceHeight(this.options.map,this.options.seed,e.x,e.z,phase,flat):originHeight;
        r=Math.max(6,r+elevationVisionBonus(unitH,refH)+biomeBonus);
      }
      return r;
    };
    if(this.sightCache?.time!==this.time||this.sightCache?.revision!==this.revision)this.sightCache={time:this.time,revision:this.revision,teams:new Map()};
    let sight=this.sightCache.teams.get(key);if(!sight){sight={buckets:new Map(),range:0};
      const addSource=(e,vision)=>{const cell=sightCell(e.x,e.z);let list=sight.buckets.get(cell);if(!list){list=[];sight.buckets.set(cell,list);}list.push(e);if(vision>sight.range)sight.range=vision;};
      if(typeof this.candidatesFor==='function'){
        for(const e of this.candidatesFor('unit'))if(e.hp>0&&!e.embarked&&(e.owner===owner||shared&&this.allied(owner,e.owner)))addSource(e,unitSight(e));
        for(const e of this.candidatesFor('building'))if(e.hp>0&&!e.embarked&&e.progress>0&&(e.owner===owner||shared&&this.allied(owner,e.owner)))addSource(e,BUILDINGS[e.type].vision||18);
      }else for(const e of this.entities)if(e.hp>0&&!e.embarked&&(e.owner===owner||shared&&this.allied(owner,e.owner))&&(e.kind==='unit'||e.kind==='building'&&e.progress>0))addSource(e,e.kind==='unit'?unitSight(e):BUILDINGS[e.type].vision||18);
      this.sightCache.teams.set(key,sight);}
    const range=sight.range+(entity.r||0)+2;
    for(let x=Math.floor((entity.x-range)/16);x<=Math.floor((entity.x+range)/16);x++)for(let z=Math.floor((entity.z-range)/16);z<=Math.floor((entity.z+range)/16);z++){const sources=sight.buckets.get(sightCellIndex(x,z));if(!sources)continue;for(const source of sources)if(source.hp>0&&!source.embarked&&distance(source,entity)<(source.kind==='unit'?unitSight(source):BUILDINGS[source.type].vision||18)+(entity.r||0))return true;}return false;
  };
  p.tickAI=function(){if(this.options.multiplayer)return;original.tickAI.call(this);if(['sandbox','tutorial','survival'].includes(this.options.mode)||this.mission?.survival)return;
    const player=this.players[1],tc=this.owned(1,'building','towncenter')[0];if(!tc)return;
    const seen=this.owned(0,'unit').filter(e=>this.canSee(1,e));for(const e of seen)this.intel[e.type]=this.time;
    const threat=seen.filter(e=>e.type!=='villager'&&distance(e,tc)<32);
    const army=this.owned(1,'unit').filter(e=>!['villager','fishingboat','king'].includes(e.type)&&!e.embarked);
    if(threat.length){this.command(army.filter(e=>!UNITS[e.type].naval).map(e=>e.id),{type:'attackmove',x:threat[0].x,z:threat[0].z});}
    if(seen.some(e=>UNITS[e.type].role==='cavalry'))for(const b of this.owned(1,'building','barracks'))if(b.progress>=1&&b.queue.length<2)this.train(b.id,'spearman');
    if(seen.some(e=>UNITS[e.type].role==='ranged')&&player.age>=2)for(const b of this.owned(1,'building','stable'))if(b.progress>=1&&b.queue.length<2)this.train(b.id,'knight');
    for(const building of this.owned(1,'building').filter(b=>b.progress>=1&&b.hp<b.maxHp*.55)){
      const worker=this.owned(1,'unit','villager').find(v=>!['repair','build'].includes(v.order?.type));if(worker)this.command([worker.id],{type:'repair',target:building.id});break;
    }
    if(this.options.map==='coast'){
      const dock=this.owned(1,'building','dock').find(b=>b.progress>=1);if(!dock)return;
      if(dock.queue.length<2){const fish=this.owned(1,'unit','fishingboat').length,transports=this.owned(1,'unit','transport').length;this.train(dock.id,fish<3?'fishingboat':!transports?'transport':player.age>=3?'warship':'galley');}
      const ships=army.filter(e=>UNITS[e.type].naval&&UNITS[e.type].damage);
      const target=this.owned(0,'unit').find(e=>UNITS[e.type].naval&&this.canSee(1,e))||this.owned(0,'building','dock')[0];
      if(target&&this.time>50)this.command(ships.map(e=>e.id),{type:'attack',target:target.id});
      for(const ship of this.owned(1,'unit','transport')){ship.passengers??=[];if(ship.passengers.length>=4){ship.order={type:'move',x:-10,z:30};continue;}if(!ship.passengers.length&&ship.x<0){ship.order={type:'move',x:10,z:-24};continue;}const troops=army.filter(e=>!UNITS[e.type].naval&&!e.embarked&&distance(e,tc)<35&&e.order?.type!=='board').slice(0,8-ship.passengers.length);for(const e of troops)this.command([e.id],{type:'board',target:ship.id});}
    }
  };
  p.serialize=function(){return {...original.serialize.call(this),intel:this.intel};};
}
