import {UNITS,seededRandom} from './data.js';
import {bridgeFootprint} from './bridge-layout.js';
import {MEDIEVAL_EXPANSION_RULES_VERSION} from './replay.js';
import {waterwayRegion} from './ai-waterways.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

export const CONVERSION_RANGE=10;
export const CONVERSION_BREAK_RANGE=14;
export const CONVERSION_DURATION=4.5;
export const CONVERSION_SANCTUARY_DURATION=3.6;
export const FAITH_COOLDOWN=18;

export const MAX_MONASTERY_RELICS=5;
export const RELIC_GOLD_PER_SECOND=1.2;

export const TRADE_GOLD_PER_METER=.38;
export const TRADE_MIN_GOLD=12;
export const TRADE_MAX_GOLD=95;
export const DOMESTIC_TRADE_FACTOR=.65;

/** Check whether a Monk can convert a hostile living target unit ("Wololo"). */
export function canConvertTarget(sim,monk,target){
  if(!monk||monk.hp<=0||monk.kind!=='unit'||monk.type!=='monk'||monk.embarked||monk.carryingRelic)return false;
  if(!target||target.hp<=0||target.kind!=='unit'||target.embarked)return false;
  if(!sim.hostile(monk.owner,target.owner))return false;
  const def=UNITS[target.type];
  if(!def||def.hero||def.naval||def.role==='siege'||def.role==='quest')return false;
  if(target.type==='king'||target.type==='cart')return false;
  return true;
}

/** Find the best trade destination Market/Dock for a Trade Cart or Trade Cog. */
export function findTradePartner(sim,unit,homeBuilding=null){
  const siteType=unit.type==='tradecog'?'dock':'market';
  const isCog=unit.type==='tradecog';
  const unitRegion=isCog&&sim.options?.map==='archipelago'?waterwayRegion(sim,unit,unit.owner):null;
  const origin=homeBuilding||unit;
  const candidates=sim.candidatesFor('building').filter(b=>{
    if(b.hp<=0||b.progress<1||b.type!==siteType)return false;
    if(homeBuilding&&b.id===homeBuilding.id)return false;
    if(!sim.allied(unit.owner,b.owner))return false;
    if(b.owner===unit.owner&&distance(b,origin)<20)return false;
    if(isCog&&unitRegion!==null){
      const port=sim.spawnPoint?.(b,true);
      if(!port||waterwayRegion(sim,port,unit.owner)!==unitRegion)return false;
    }
    return true;
  });
  const allied=candidates.filter(b=>b.owner!==unit.owner).sort((a,b)=>distance(b,origin)-distance(a,origin)||a.id-b.id);
  if(allied.length)return allied[0];
  // Solo / 1v1 fallback: allow trading between two distant owned Markets or Harbors at 65% yield.
  const domestic=candidates.filter(b=>b.owner===unit.owner).sort((a,b)=>distance(b,origin)-distance(a,origin)||a.id-b.id);
  return domestic[0]||null;
}

/** Find the nearest own completed Market/Dock to serve as home depot for a trade route. */
export function findHomeTradeBuilding(sim,unit,partner){
  const siteType=unit.type==='tradecog'?'dock':'market';
  const isCog=unit.type==='tradecog';
  const unitRegion=isCog&&sim.options?.map==='archipelago'?waterwayRegion(sim,unit,unit.owner):null;
  return sim.owned(unit.owner,'building',siteType).filter(b=>{
    if(b.progress<1||(partner&&b.id===partner.id))return false;
    if(isCog&&unitRegion!==null){
      const port=sim.spawnPoint?.(b,true);
      if(!port||waterwayRegion(sim,port,unit.owner)!==unitRegion)return false;
    }
    return true;
  }).sort((a,b)=>distance(a,unit)-distance(b,unit)||a.id-b.id)[0]||null;
}

/** Compute gold earned on one completed trade trip between home and partner buildings. */
export function tradeRouteGold(sim,owner,home,partner){
  const dist=Math.max(18,distance(home,partner));
  const alliedFactor=partner.owner!==owner?1:DOMESTIC_TRADE_FACTOR;
  const ledger=1+(sim.players[owner]?.tech?.caravanLedger||0)*.2;
  return Math.max(TRADE_MIN_GOLD,Math.min(TRADE_MAX_GOLD,Math.round(dist*TRADE_GOLD_PER_METER*alliedFactor*ledger)));
}

/**
 * Deterministically seeds Sacred Relics in contested midfield clearings on modern matches
 * without consuming sim.rng or colliding with bases, water, bridges, cliffs, or buildings.
 */
export function seedSacredRelics(sim,options={}){
  if(sim.simulationRules<MEDIEVAL_EXPANSION_RULES_VERSION)return [];
  const mode=sim.options?.mode;
  if(sim.mission||mode==='tutorial'||mode==='survival')return [];
  const map=sim.options?.map;
  const count=options.count??(sim.worldSize>=300?5:3);
  const rng=seededRandom((sim.options?.seed||2026)+8831+(options.seedOffset||0));
  const half=sim.halfWorld-12;
  const bases=(sim.players||[]).map(p=>p?.start).filter(Boolean);
  const placed=[];

  for(let i=0;i<count;i++){
    const baseAngle=(i/count)*Math.PI*2+rng()*.55;
    for(let attempt=0;attempt<28;attempt++){
      const ang=baseAngle+(attempt%14)*(Math.PI/7)+(rng()-.5)*.28;
      const band=attempt<14?(.20+rng()*.24):(.32+rng()*.34);
      const radius=half*band;
      const x=Math.max(-half,Math.min(half,Math.cos(ang)*radius));
      const z=Math.max(-half,Math.min(half,Math.sin(ang)*radius));
      if(sim.isWater(x,z)||bridgeFootprint(map,x,z,6))continue;
      if(sim.barriers?.some(b=>Math.hypot(b.x-x,b.z-z)<b.r+4.5))continue;
      if(bases.some(b=>Math.hypot(b.x-x,b.z-z)<26))continue;
      if(placed.some(r=>Math.hypot(r.x-x,r.z-z)<22))continue;
      if(sim.entities.some(e=>e.hp>0&&(
        (e.kind==='building'||e.kind==='shrine')&&Math.hypot(e.x-x,e.z-z)<e.r+6||
        e.kind==='resource'&&Math.hypot(e.x-x,e.z-z)<e.r+2.4
      )))continue;
      placed.push(sim.addRelic(x,z));
      break;
    }
  }
  return placed;
}

function dropRelicSafe(sim,x,z,angleOffset=0){
  const limit=sim.halfWorld-4;
  for(let ring=0;ring<4;ring++){
    for(let step=0;step<12;step++){
      const a=angleOffset+step*(Math.PI/6),rad=ring===0?0:1.8+ring*1.6;
      const cx=Math.max(-limit,Math.min(limit,x+Math.cos(a)*rad));
      const cz=Math.max(-limit,Math.min(limit,z+Math.sin(a)*rad));
      if(sim.isWater(cx,cz))continue;
      if(sim.barriers?.some(b=>Math.hypot(b.x-cx,b.z-cz)<b.r+1.5))continue;
      return sim.addRelic(cx,cz);
    }
  }
  return sim.addRelic(Math.max(-limit,Math.min(limit,x)),Math.max(-limit,Math.min(limit,z)));
}

export function installMedievalMechanics(Simulation){
  const p=Simulation.prototype;
  const base={
    smartCommand:p.smartCommand,
    tickUnit:p.tickUnit,
    tickBuilding:p.tickBuilding,
    hurt:p.hurt,
    demolish:p.demolish,
  };

  p.addRelic=function(x,z){
    const e={id:this.nextId++,kind:'relic',type:'relic',owner:-1,x,z,r:1.15,hp:1,maxHp:1,displayName:'Sacred relic'};
    this.entities.push(e);
    this.index?.set(e.id,e);
    this.ownedCandidates=null;
    this.emit('spawn',{entity:e});
    return e;
  };

  p.smartCommand=function(ids,target,x,z,append=false,attackMove=false,owner=0){
    if(target&&target.hp>0&&!attackMove){
      const handled=[],rest=[];
      for(const id of ids){
        const unit=this.get(id);
        if(!unit||unit.owner!==owner||unit.kind!=='unit'||unit.embarked){rest.push(id);continue;}
        // Monk -> pick up Sacred Relic
        if(unit.type==='monk'&&target.kind==='relic'&&!unit.carryingRelic){
          this.command([unit.id],{type:'pickup-relic',target:target.id},append);
          handled.push(id);continue;
        }
        // Monk carrying Relic -> deposit into allied completed Monastery
        if(unit.type==='monk'&&unit.carryingRelic&&target.kind==='building'&&target.type==='monastery'&&target.progress>=1&&this.allied(owner,target.owner)&&(target.relics||0)<MAX_MONASTERY_RELICS){
          this.command([unit.id],{type:'deposit-relic',target:target.id},append);
          handled.push(id);continue;
        }
        // Monk -> convert eligible hostile unit ("Wololo")
        if(unit.type==='monk'&&canConvertTarget(this,unit,target)){
          this.command([unit.id],{type:'convert',target:target.id},append);
          handled.push(id);continue;
        }
        // Trade Cart -> trade with allied or distant Market
        if(unit.type==='tradecart'&&target.kind==='building'&&target.type==='market'&&target.progress>=1&&this.allied(owner,target.owner)){
          const home=findHomeTradeBuilding(this,unit,target);
          if(home&&(target.owner!==owner||distance(home,target)>=20)){
            this.command([unit.id],{type:'trade',partner:target.id,home:home.id,outbound:true},append);
            handled.push(id);continue;
          }
        }
        // Trade Cog -> trade with allied or distant Harbor/Dock
        if(unit.type==='tradecog'&&target.kind==='building'&&target.type==='dock'&&target.progress>=1&&this.allied(owner,target.owner)){
          const home=findHomeTradeBuilding(this,unit,target);
          if(home&&(target.owner!==owner||distance(home,target)>=20)){
            this.command([unit.id],{type:'trade',partner:target.id,home:home.id,outbound:true},append);
            handled.push(id);continue;
          }
        }
        rest.push(id);
      }
      if(handled.length){
        if(rest.length)base.smartCommand.call(this,rest,target,x,z,append,attackMove,owner);
        return true;
      }
    }
    return base.smartCommand.call(this,ids,target,x,z,append,attackMove,owner);
  };

  p.tickUnit=function(e,dt){
    if(e.type==='monk'&&e.faithCooldown>0)e.faithCooldown=Math.max(0,e.faithCooldown-dt);
    const order=e.order;
    if(e.type==='monk'&&order?.type!=='convert'&&(e.convertTarget||e.convertProgress)){
      e.convertTarget=null;e.convertProgress=0;e.convertChantTick=0;
    }

    if(!e.embarked&&e.type==='monk'&&order?.type==='convert'){
      e.moving=false;
      const target=this.get(order.target);
      if(!canConvertTarget(this,e,target)){
        e.convertTarget=null;e.convertProgress=0;e.convertChantTick=0;
        this.finishOrder(e);return;
      }
      const d=distance(e,target);
      if(d>CONVERSION_RANGE+(target.r||0)){
        if(d>CONVERSION_BREAK_RANGE+(target.r||0)){e.convertProgress=0;e.convertTarget=null;}
        this.move(e,target,dt,CONVERSION_RANGE-.5);
        return;
      }
      e.heading=Math.atan2(target.x-e.x,target.z-e.z);
      if(e.faithCooldown>0){e.convertProgress=0;return;}
      if(e.convertTarget!==target.id){e.convertTarget=target.id;e.convertProgress=0;e.convertChantTick=0;}
      e.convertProgress=(e.convertProgress||0)+dt;
      e.convertChantTick=(e.convertChantTick||0)+dt;
      if(e.convertChantTick>=1.1){
        e.convertChantTick=0;
        this.emit('convert-chant',{entity:e,target,owner:e.owner,x:target.x,z:target.z});
      }
      const required=(this.players[e.owner]?.tech?.sanctuary||0)>0?CONVERSION_SANCTUARY_DURATION:CONVERSION_DURATION;
      if(e.convertProgress>=required){
        const previousOwner=target.owner;
        target.owner=e.owner;
        target.order=null;target.orders=[];target.path=[];target.repath=0;target.lastCombatTargetId=null;
        target.stance='aggressive';
        this.ownedCandidates=null;
        this.sightCache=null;
        this.revision++;
        e.faithCooldown=FAITH_COOLDOWN;
        e.convertTarget=null;e.convertProgress=0;e.convertChantTick=0;
        this.finishOrder(e);
        this.emit('converted',{entity:e,target,owner:e.owner,previousOwner,x:target.x,z:target.z});
      }
      return;
    }

    if(!e.embarked&&e.type==='monk'&&order?.type==='pickup-relic'){
      e.moving=false;
      const relic=this.get(order.target);
      if(e.carryingRelic||!relic||relic.kind!=='relic'){this.finishOrder(e);return;}
      if(distance(e,relic)>relic.r+1.6){this.move(e,relic,dt,relic.r+1.2);return;}
      relic.hp=0;
      e.carryingRelic=true;
      this.ownedCandidates=null;
      this.revision++;
      this.emit('relic-pickup',{entity:e,owner:e.owner,x:e.x,z:e.z});
      // Automatically escort the Sacred Relic home to the nearest allied Monastery with space.
      const monastery=this.candidatesFor('building')
        .filter(b=>b.hp>0&&b.progress>=1&&b.type==='monastery'&&this.allied(e.owner,b.owner)&&(b.relics||0)<MAX_MONASTERY_RELICS)
        .sort((a,b)=>distance(a,e)-distance(b,e)||a.id-b.id)[0];
      if(monastery){e.order={type:'deposit-relic',target:monastery.id};e.path=[];e.repath=0;}
      else this.finishOrder(e);
      return;
    }

    if(!e.embarked&&e.type==='monk'&&order?.type==='deposit-relic'){
      e.moving=false;
      const monastery=this.get(order.target);
      if(!e.carryingRelic||!monastery||monastery.type!=='monastery'||monastery.progress<1||!this.allied(e.owner,monastery.owner)||(monastery.relics||0)>=MAX_MONASTERY_RELICS){
        this.finishOrder(e);return;
      }
      if(distance(e,monastery)>monastery.r+2.4){this.move(e,monastery,dt,monastery.r+2.0);return;}
      e.carryingRelic=false;
      monastery.relics=(monastery.relics||0)+1;
      this.finishOrder(e);
      this.emit('relic-deposit',{entity:e,target:monastery,owner:monastery.owner,relics:monastery.relics,x:monastery.x,z:monastery.z});
      return;
    }

    if(!e.embarked&&(e.type==='tradecart'||e.type==='tradecog')&&order?.type==='trade'){
      e.moving=false;
      const siteType=e.type==='tradecog'?'dock':'market';
      let partner=this.get(order.partner);
      let home=this.get(order.home);
      if(!home||home.type!==siteType||home.owner!==e.owner||home.progress<1){
        home=findHomeTradeBuilding(this,e,partner);
        order.home=home?.id??null;
      }
      if(!partner||partner.type!==siteType||partner.progress<1||!this.allied(e.owner,partner.owner)||(partner.id===home?.id)){
        partner=findTradePartner(this,e,home);
        order.partner=partner?.id??null;
      }
      if(!home||!partner){this.finishOrder(e);return;}
      const dockR=e.type==='tradecog'?6.2:2.8;
      if(order.outbound!==false){
        if(distance(e,partner)>partner.r+dockR){this.move(e,partner,dt,partner.r+dockR-.5);return;}
        e.carry=tradeRouteGold(this,e.owner,home,partner);
        e.carryType='gold';
        order.outbound=false;
        e.path=[];e.repath=0;
        return;
      }
      if(distance(e,home)>home.r+dockR){this.move(e,home,dt,home.r+dockR-.5);return;}
      const payout=e.carry>0?e.carry:tradeRouteGold(this,e.owner,home,partner);
      if(this.players[e.owner]){
        this.players[e.owner].resources.gold+=payout;
        if(e.owner===0)this.stats.gathered+=payout;
      }
      e.carry=0;e.carryType=null;
      order.outbound=true;
      e.path=[];e.repath=0;
      this.emit('trade-gold',{entity:e,owner:e.owner,amount:payout,x:home.x,z:home.z});
      return;
    }

    return base.tickUnit.call(this,e,dt);
  };

  p.tickBuilding=function(e,dt){
    if(e.progress>=1&&e.type==='monastery'&&e.relics>0&&this.players[e.owner]){
      const gold=e.relics*RELIC_GOLD_PER_SECOND*dt;
      this.players[e.owner].resources.gold+=gold;
      if(e.owner===0)this.stats.gathered+=gold;
    }
    const before=this.nextId;
    base.tickBuilding.call(this,e,dt);
    // Auto-start freshly trained Trade Carts & Trade Cogs onto the richest allied or distant trade route!
    for(let id=before;id<this.nextId;id++){
      const unit=this.get(id);
      if(!unit||unit.kind!=='unit'||unit.order)continue;
      if(unit.type==='tradecart'||unit.type==='tradecog'){
        const partner=findTradePartner(this,unit,e);
        if(partner)unit.order={type:'trade',partner:partner.id,home:e.id,outbound:true};
      }
    }
  };

  p.hurt=function(target,amount,attacker){
    const alive=target?.hp>0;
    base.hurt.call(this,target,amount,attacker);
    if(alive&&target.hp<=0){
      if(target.kind==='unit'&&target.carryingRelic){
        target.carryingRelic=false;
        dropRelicSafe(this,target.x,target.z,0);
        this.emit('relic-drop',{x:target.x,z:target.z,owner:target.owner});
      }else if(target.kind==='building'&&target.type==='monastery'&&target.relics>0){
        const count=target.relics;
        target.relics=0;
        for(let i=0;i<count;i++)dropRelicSafe(this,target.x,target.z,i*(Math.PI*2/count));
        this.emit('relic-drop',{x:target.x,z:target.z,owner:target.owner,count});
      }
    }
  };

  p.demolish=function(id,owner=0){
    const site=this.get(id);
    const held=site?.kind==='building'&&site.type==='monastery'?(site.relics||0):0;
    const result=base.demolish.call(this,id,owner);
    if(result&&held>0&&site){
      site.relics=0;
      for(let i=0;i<held;i++)dropRelicSafe(this,site.x,site.z,i*(Math.PI*2/held));
      this.emit('relic-drop',{x:site.x,z:site.z,owner:site.owner,count:held});
    }
    return result;
  };
}
