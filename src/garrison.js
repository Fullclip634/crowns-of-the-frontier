import {BUILDINGS,UNITS} from './data.js';
import {formationSlot} from './tactics.js';
import {mechanicalUnit} from './maintenance.js';

export const GARRISONS={
  towncenter:{capacity:15,perArrow:3,damage:5,healRate:4},
  keep:{capacity:15,perArrow:3,damage:7,healRate:8},
  tower:{capacity:8,perArrow:3,damage:5,healRate:3},
  bombard:{capacity:5,perArrow:3,damage:6,healRate:3},
};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clone=value=>JSON.parse(JSON.stringify(value));
const eligible=(unit,owner)=>unit?.hp>0&&unit.owner===owner&&unit.type==='villager'&&!unit.embarked;
export const canGarrisonUnit=(unit,owner)=>{
  if(!unit||unit.hp<=0||unit.kind!=='unit'||unit.owner!==owner||unit.embarked)return false;
  const def=UNITS[unit.type];
  if(!def||def.naval)return false;
  if(def.role==='siege'||def.role==='trade'||def.role==='quest'||unit.type==='cart')return false;
  return true;
};
export const garrisonOccupants=(sim,site)=>(site.garrison||[]).map(id=>sim.get(id)).filter(u=>u?.hp>0&&u.embarked&&u.shelter===site.id);
export const garrisonCount=(sim,site)=>garrisonOccupants(sim,site).length;
export const garrisonArrows=(sim,site)=>{
  const def=GARRISONS[site.type];
  if(!def)return 0;
  let weight=0;
  for(const u of garrisonOccupants(sim,site)){
    const role=UNITS[u.type]?.role;
    weight+=role==='ranged'?2:1;
  }
  return weight>0?Math.min(10,Math.ceil(weight/def.perArrow)):0;
};

export function installGarrison(Simulation){
  const p=Simulation.prototype,restore=Simulation.restore,base={tickUnit:p.tickUnit,assignWorker:p.assignWorker,hit:p.hit,hurt:p.hurt,command:p.command,smartCommand:p.smartCommand,tick:p.tick,serialize:p.serialize,demolish:p.demolish};
  const sendToGarrison=(sim,ids,siteId,owner,allowMilitary)=>{
    const sites=sim.owned(owner,'building').filter(b=>b.progress>=1&&GARRISONS[b.type]&&(siteId===null||b.id===siteId));let count=0;
    const maxDist=siteId!==null&&allowMilitary?120:allowMilitary?64:50;
    for(const id of [...new Set(ids)]){
      const unit=sim.get(id);
      if(allowMilitary?!canGarrisonUnit(unit,owner):!eligible(unit,owner))continue;
      if(unit.order?.type==='garrison'&&(siteId===null||unit.order.target===siteId)){count++;continue;}
      const site=sites.filter(b=>garrisonCount(sim,b)+sim.owned(owner,'unit').filter(u=>!u.embarked&&u.id!==id&&u.order?.type==='garrison'&&u.order.target===b.id).length<GARRISONS[b.type].capacity).sort((a,b)=>distance(a,unit)-distance(b,unit)||a.id-b.id)[0];
      if(!site||distance(unit,site)>maxDist)continue;
      const route=sim.pathTo(unit,site,site.r+2);if(unit.pathStatus==='blocked'||route.length&&distance(route.at(-1),site)>site.r+3)continue;
      if(unit.order?.type!=='garrison')unit.shelterWork={order:unit.type==='villager'&&unit.order?clone(unit.order):null,orders:unit.type==='villager'?clone(unit.orders||[]):[],stance:unit.stance};
      base.command.call(sim,[unit.id],{type:'garrison',target:site.id});count++;
    }return count;
  };
  p.seekShelter=function(ids,siteId=null,owner=0){
    return sendToGarrison(this,ids,siteId,owner,false);
  };
  p.garrisonUnits=function(ids,siteId=null,owner=0){
    return sendToGarrison(this,ids,siteId,owner,true);
  };
  p.smartCommand=function(ids,target,x,z,append=false,attackMove=false,owner=0){
    if(!attackMove&&target?.kind==='building'&&target.owner===owner&&target.progress>=1&&GARRISONS[target.type]){
      const military=[],rest=[];
      for(const id of ids){
        const u=this.get(id);
        if(u&&u.type!=='villager'&&canGarrisonUnit(u,owner))military.push(id);
        else rest.push(id);
      }
      if(military.length){
        const sent=this.garrisonUnits(military,target.id,owner);
        if(sent>0){
          const overflow=military.filter(id=>{const u=this.get(id);return u&&u.order?.type!=='garrison';});
          if(overflow.length||rest.length)base.smartCommand.call(this,[...rest,...overflow],target,x,z,append,attackMove,owner);
          return true;
        }
      }
    }
    return base.smartCommand.call(this,ids,target,x,z,append,attackMove,owner);
  };
  p.townBell=function(id,owner=0){
    const site=this.get(id);if(!site||site.owner!==owner||site.progress<1||!GARRISONS[site.type])return false;
    const ids=this.owned(owner,'unit','villager').filter(u=>eligible(u,owner)&&distance(u,site)<36).sort((a,b)=>distance(a,site)-distance(b,site)||a.id-b.id).map(u=>u.id);
    const sent=this.seekShelter(ids,id,owner);if(sent)this.emit('town-bell',{entity:site,count:sent});return sent;
  };
  p.returnToWork=function(id,owner=0){
    const site=this.get(id);if(!site||site.owner!==owner||!GARRISONS[site.type])return false;
    return release(this,site,false,true);
  };
  p.assignWorker=function(unit){if(unit.embarked)return;return base.assignWorker.call(this,unit);};
  p.command=function(ids,order,append=false){
    if(order.type==='attack'&&this.get(order.target)?.embarked)return false;
    // A later player order cancels a pending shelter reservation. Occupants use
    // Return to work rather than silently moving while still hidden inside.
    const available=ids.filter(id=>{const u=this.get(id);if(u?.shelter)return false;if(u?.order?.type==='garrison'&&order.type!=='garrison')delete u.shelterWork;return true;});
    return base.command.call(this,available,order,append);
  };
  p.tickUnit=function(unit,dt){
    if(unit.order?.type==='attack'&&this.get(unit.order.target)?.embarked)this.finishOrder(unit);
    if(unit.order?.type==='garrison'&&!unit.embarked){
      const site=this.get(unit.order.target);
      if(!site||site.owner!==unit.owner||site.progress<1||!GARRISONS[site.type]||garrisonCount(this,site)>=GARRISONS[site.type].capacity){restoreWork(this,unit);return;}
      if(distance(unit,site)>site.r+2.6){this.move(unit,site,dt,site.r+2.2);return;}
      site.garrison??=[];if(!site.garrison.includes(unit.id))site.garrison.push(unit.id);
      unit.shelter=site.id;unit.embarked=true;unit.transport=site.id;unit.x=site.x;unit.z=site.z;unit.order=null;unit.orders=[];unit.path=[];unit.aiFleeing=0;unit.moving=false;this.sightCache=null;this.emit('garrison',{entity:unit,target:site});return;
    }
    return base.tickUnit.call(this,unit,dt);
  };
  p.hit=function(entity,target){
    if(target.embarked||entity.embarked)return;
    const fire=entity.kind==='building'&&GARRISONS[entity.type]&&entity.cooldown<=0&&this.hostile(entity.owner,target.owner),arrows=fire?garrisonArrows(this,entity):0;
    base.hit.call(this,entity,target);
    for(let i=0;i<arrows&&target.hp>0;i++){
      const defense=target.kind==='unit'?this.unitArmor(target):5,bonus=GARRISONS[entity.type].damage*(1+(this.players[entity.owner].tech.fortification||0)*.15),amount=Math.max(1,bonus-defense);
      this.hurt(target,amount,entity);this.emit('attack',{entity,target,damage:amount,garrisonArrow:i+1});
    }
  };
  p.hurt=function(target,amount,attacker){
    if(target.embarked&&attacker&&this.get(target.transport))return;
    const alive=target.hp>0;base.hurt.call(this,target,amount,attacker);
    if(alive&&target.hp<=0&&target.kind==='building'&&GARRISONS[target.type])release(this,target,true,false);
    if(alive&&target.hp<=0&&target.shelter){const site=this.get(target.shelter);if(site?.garrison)site.garrison=site.garrison.filter(id=>id!==target.id);}
  };
  p.demolish=function(id,owner=0){const site=this.get(id),result=base.demolish.call(this,id,owner);if(result&&GARRISONS[site?.type])release(this,site,true,true,true);return result;};
  p.tick=function(dt){
    base.tick.call(this,dt);if(this.ended)return;
    // Garrisoned living troops and villagers steadily mend inside Castles, Town Centers, and Towers.
    for(const site of this.candidatesFor('building')){
      if(site.hp<=0||site.progress<1||!site.garrison?.length)continue;
      const def=GARRISONS[site.type];
      if(!def?.healRate)continue;
      const rate=def.healRate*dt;
      for(const id of site.garrison){
        const u=this.get(id);
        if(u&&u.hp>0&&u.hp<u.maxHp&&u.shelter===site.id&&!mechanicalUnit(u)){
          u.hp=Math.min(u.maxHp,u.hp+rate);
        }
      }
    }
    this.shelterClock=(this.shelterClock||0)+dt;if(this.shelterClock<2)return;this.shelterClock=0;
    for(let owner=0;owner<this.players.length;owner++){
      if(this.players[owner].controller==='human'||owner===0&&this.players[0].controller!=='ai')continue;
      const hostiles=this.entities.filter(e=>e.hp>0&&e.kind==='unit'&&!e.embarked&&this.hostile(owner,e.owner)&&UNITS[e.type]?.damage>0),villagers=this.owned(owner,'unit','villager');
      for(const site of this.owned(owner,'building').filter(b=>b.progress>=1&&GARRISONS[b.type])){
        const danger=hostiles.filter(e=>distance(e,site)<BUILDINGS[site.type].range+9&&this.canSee(owner,e));
        if(danger.length){site.shelterSafeSince=null;const threatened=villagers.filter(u=>eligible(u,owner)&&u.order?.type!=='garrison'&&distance(u,site)<32&&danger.some(enemy=>distance(enemy,u)<(UNITS[enemy.type].range||2)+10));this.seekShelter(threatened.map(u=>u.id),site.id,owner);}
        else if(garrisonCount(this,site)||this.owned(owner,'unit').some(u=>u.order?.type==='garrison'&&u.order.target===site.id)){site.shelterSafeSince??=this.time;if(this.time-site.shelterSafeSince>12)this.returnToWork(site.id,owner);}
      }
    }
  };
  p.serialize=function(){return {...base.serialize.call(this),shelterClock:this.shelterClock||0};};
  Simulation.restore=function(data){const sim=restore.call(this,data);sim.shelterClock=data.shelterClock||0;return sim;};
}

function restoreWork(sim,unit){
  const work=unit.shelterWork;delete unit.shelterWork;delete unit.aiFleeing;
  unit.order=work?.order||null;unit.orders=work?.orders||[];unit.stance=work?.stance||'aggressive';unit.path=[];unit.repath=0;
  if(unit.order?.target&&!sim.get(unit.order.target)){unit.order=null;unit.orders=[];}
  if(!unit.order&&unit.type==='villager')sim.assignWorker(unit);
}

function release(sim,site,destroyed,resume,demolished=false){
  const pending=sim.owned(site.owner,'unit').filter(u=>u.order?.type==='garrison'&&u.order.target===site.id);for(const unit of pending)restoreWork(sim,unit);
  const reserved=[],remaining=[];let count=pending.length;
  for(const id of site.garrison||[]){
    const unit=sim.get(id);if(!unit||unit.shelter!==site.id)continue;
    let point=null;
    for(let ring=0;ring<4&&!point;ring++)for(let i=0;i<24;i++){
      const angle=i*Math.PI/12,r=destroyed?2+ring*2:site.r+2+ring*2,candidate={x:site.x+Math.cos(angle)*r,z:site.z+Math.sin(angle)*r};
      if(Math.abs(candidate.x)>sim.halfWorld-2||Math.abs(candidate.z)>sim.halfWorld-2||sim.isWater(candidate.x,candidate.z)||reserved.some(p=>distance(p,candidate)<1.35))continue;
      const cell=sim.cell(candidate.x,candidate.z);if(sim.grid(unit.owner)[cell.z*sim.gridSize+cell.x])continue;
      point=formationSlot(sim,unit,candidate,reserved);if(distance(point,candidate)>2)point=null;else break;
    }
    if(!point){if(destroyed)sim.hurt(unit,unit.hp,null);else remaining.push(id);continue;}
    reserved.push(point);unit.embarked=false;unit.transport=null;delete unit.shelter;unit.x=point.x;unit.z=point.z;unit.renderX=point.x;unit.renderZ=point.z;unit.path=[];unit.repath=0;unit.moving=false;
    if(destroyed&&!demolished){unit.hp=Math.max(1,unit.hp*.65);delete unit.shelterWork;unit.order=null;unit.orders=[];if(unit.type==='villager')sim.assignWorker(unit);}else if(resume)restoreWork(sim,unit);count++;
  }
  site.garrison=remaining;sim.sightCache=null;if(count)sim.emit('ungarrison',{entity:site,count});return count;
}
