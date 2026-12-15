import assert from 'node:assert/strict';
import {MISSIONS} from '../src/data.js';
import {Simulation} from '../src/simulation.js';
import {SIMULATION_STEP} from '../src/simulation-pacing.js';
import {check} from './simulation-checks.mjs';

// Play from the campaign atlas defaults with Sunward selected. Issue commands
// at five-second intervals. The caravan must survive the entire battle.
export function verifyCrossing(){
  const {id:mode,seed,map}=MISSIONS.find(m=>m.id==='campaign2');
  const difficulty='brutal',faction='sun',relic='frontier-charter';
  const sim=new Simulation({mode,seed,map,difficulty,faction,relic});
  const sites=type=>sim.owned(0,'building',type);
  const workers=()=>sim.owned(0,'unit','villager');
  const available=()=>workers().filter(unit=>unit.order?.type!=='build');
  const army=()=>sim.owned(0,'unit').filter(u=>u.type!=='villager'&&u.type!=='cart');

  function build(type){
    const builders=available().slice(0,3).map(unit=>unit.id);
    if(builders.length<2)return;
    // Place towers at the crossing and production buildings behind the town.
    const [left,right,top,bottom,step]=type==='tower'?[-23,-13,7,23,5]:[-126,-84,77,108,6];
    for(let z=top;z<=bottom;z+=step)for(let x=right;x>=left;x-=step){
      if(sim.isVisible(x,z)&&sim.buildValid(type,x,z,0))return sim.build(type,x,z,builders);
    }
  }

  function gather(){
    const distance=e=>Math.hypot(e.x+104,e.z-86);
    const sources=sim.entities.filter(e=>e.kind==='resource'&&e.hp>0&&e.amount>0&&!e.water&&sim.isVisible(e.x,e.z))
      .sort((a,b)=>distance(a)-distance(b));
    const jobs=['food','food','food','food','gold','gold','gold','wood','wood','stone'];
    for(const [index,unit] of available().entries()){
      const type=jobs[index%jobs.length];
      if(unit.order&&unit.gatherType===type)continue;
      // Use the third visible vein to avoid the crowded side of the mill.
      const source=sources.filter(e=>e.type===type)[type==='gold'?2:0];
      if(source)sim.smartCommand([unit.id],source,source.x,source.z);
    }
  }

  const cartId=sim.campaignState.cartId;
  sim.guard(army().map(u=>u.id),cartId);
  sim.command([cartId],{type:'move',x:20,z:-8});
  let marching=false;
  for(let tick=0;tick<8600&&!sim.ended;tick++){
    if(tick%50===0){
      const town=sites('towncenter')[0],age=sim.players[0].age,cart=sim.get(cartId);
      assert.ok(town&&cart,'Both the town and the caravan must survive');
      if(sim.campaignState.stage>=2&&cart.x>-110&&cart.order?.x!==-122){
        sim.command([cartId],{type:'move',x:-122,z:119});
      }
      if(age<2&&tick>2000)sim.research(town.id,'age');
      if(tick===0||tick===1100)sim.research(sites('mill')[0].id,'economy');
      // Pause production after the assault to reserve the Castle Age cost.
      const producing=tick<4100||age===2;
      if(producing&&workers().length<30&&town.queue.length<2)sim.train(town.id,'villager');
      if(sites('house').length<3||sim.population(0)+8>sim.capacity(0))build('house');
      if(!sites('market').length)build('market');
      if(sites('market')[0]?.progress>=1){
        const r=sim.players[0].resources;
        for(const k of ['stone','wood','food'])if(r[k]>(k==='food'?800:300)&&r.gold<400)sim.trade(k,false);
        if(r.gold>480&&r.food<650)sim.trade('food',true);
      }
      if(sites('tower').length<4)build('tower');
      if(sites('barracks').length<4)build('barracks');
      if(tick>400&&producing)for(const b of sites('barracks'))if(!b.queue.length)sim.train(b.id,'swordsman');
      if(!sites('blacksmith').length)build('blacksmith');
      for(const b of sites('blacksmith'))if(!b.queue.length)for(const tech of ['armor','attack'])if(sim.research(b.id,tech))break;
      if(tick%100===0)gather();
      const troops=army();
      if(troops.length>=36)marching=true;
      if(marching){
        const target=sim.owned(1,'building','towncenter').find(e=>sim.isVisible(e.x,e.z));
        const ids=troops.filter(u=>!u.order||u.order.type==='guard'||target&&u.order.target!==target.id).map(u=>u.id);
        if(ids.length&&target)sim.smartCommand(ids,target,target.x,target.z);
        else if(ids.length)sim.command(ids,{type:'attackmove',x:102,z:-84});
      }
    }
    sim.tick(SIMULATION_STEP);
  }
  check(sim);
  assert.ok(sim.ended?.won,sim.ended?.reason||'Chapter II timed out');
  assert.equal(sim.campaignState.stage,3);
  assert.ok(sim.get(cartId)&&sim.campaignState.optional&&sim.players[0].age>=2);
  return {mode,difficulty,seed,map,faction,relic,seconds:sim.time,bonus:sim.campaignState.optional};
}
