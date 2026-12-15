import {verifyCrossing} from './verify-crossing.mjs';
import {advance,check,verifyResume} from './simulation-checks.mjs';
// Extended release check. Keep slow seed sweeps outside the interactive test run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Simulation} from '../src/simulation.js';
import {MAPS,MISSIONS,DIFFICULTIES} from '../src/data.js';
import {BATTLE_SIZES,battlePreset} from '../src/custom-battle.js';
import {SIMULATION_STEP} from '../src/simulation-pacing.js';

const campaigns=[],maps=[],victories=[],legacyVictories=[];
const charter='frontier-charter';
// Sunward opening: maintain three barracks and two ranges, then advance
// toward the objective marker. Only target a capital in player vision.
function establishFoothold(difficulty,relic){
  const sim=new Simulation({relic,mode:'campaign1',seed:4301,difficulty,faction:'sun'});
  const sites=type=>sim.owned(0,'building',type);
  const workers=()=>sim.owned(0,'unit','villager');
  const available=()=>workers().filter(unit=>unit.order?.type!=='build');
  const build=type=>{
    const builders=available().slice(0,3).map(unit=>unit.id);
    if(builders.length<2)return;
    for(let z=64;z<=108;z+=6)for(let x=-84;x>=-126;x-=6){
      if(sim.isVisible(x,z)&&sim.buildValid(type,x,z,0))return sim.build(type,x,z,builders);
    }
  };
  const gather=()=>{
    const distance=e=>Math.hypot(e.x+104,e.z-86);
    const sources=sim.entities.filter(e=>e.kind==='resource'&&e.hp>0&&e.amount>0&&!e.water&&sim.isVisible(e.x,e.z))
      .sort((a,b)=>distance(a)-distance(b));
    for(const [index,unit] of available().entries()){
      const type=index%10<4?'food':index%10<(!relic&&difficulty==='brutal'?6:7)?'gold':'wood';
      if(unit.order&&unit.gatherType===type)continue;
      const source=sources.find(e=>e.type===type);
      if(source)sim.smartCommand([unit.id],source,source.x,source.z);
    }
  };
  const upgradeTools=Boolean(relic)||['hard','brutal'].includes(difficulty);
  const marchAt=relic?{story:28,normal:30,hard:32,brutal:28}[difficulty]:(upgradeTools?32:25);
  let marching=false;
  for(let tick=0;tick<8600&&!sim.ended;tick++){
    if(tick%50===0){
      const town=sites('towncenter')[0],age=sim.players[0].age;
      if(!town)break;
      if(tick===0)sim.research(town.id,'age');
      if(upgradeTools&&(tick===0||tick===1100))sim.research(sites('mill')[0].id,'economy');
      if(workers().length<26&&town.queue.length<2)sim.train(town.id,'villager');
      if(sites('house').length<3||sim.population(0)+8>sim.capacity(0))build('house');
      if(sites('barracks').length<3)build('barracks');
      if(age&&sites('range').length<2)build('range');
      for(const b of sites('range'))if(b.queue.length<2)sim.train(b.id,'archer');
      if(age&&!sites('blacksmith').length)build('blacksmith');
      for(const b of sites('blacksmith')){
        if(!b.queue.length)for(const tech of ['armor','attack','ranged'])if(sim.research(b.id,tech))break;
      }
      for(const b of sites('barracks'))if(age&&b.queue.length<2)sim.train(b.id,'swordsman');
      if(tick%100===0)gather();
      const army=sim.owned(0,'unit').filter(u=>u.type!=='villager');
      if(army.length>=marchAt)marching=true;
      if(marching){
        const target=sim.owned(1,'building','towncenter').find(e=>sim.isVisible(e.x,e.z));
        const ids=army.filter(u=>!u.order||target&&u.order.target!==target.id).map(u=>u.id);
        if(ids.length&&target)sim.smartCommand(ids,target,106,-90);
        else if(ids.length)sim.command(ids,{type:'attackmove',x:106,z:-90});
      }
    }
    sim.tick(SIMULATION_STEP);
  }
  check(sim);
  assert.ok(sim.ended?.won,'Chapter I '+difficulty);
  return {mode:'campaign1',difficulty,seconds:sim.time,bonus:sim.campaignState.optional};
}

// Play the authored defense using visible enemies, normal gathering, paid
// production and construction. No time jumps, direct damage or AI overrides.
function defend(difficulty,relic){
  const sim=new Simulation({relic,mode:'campaign3',difficulty,seed:4303});
  const builders=n=>sim.owned(0,'unit','villager').slice(0,n).map(e=>e.id);
  const distance=e=>Math.hypot(e.x+104,e.z-86);
  const nearest=(a,b)=>distance(a)-distance(b);
  const visible=e=>sim.isVisible(e.x,e.z);
  assert.ok(sim.build('keep',-96,63,builders(6)));
  for(let tick=0;tick<12000&&!sim.ended;tick++){
    if(tick===600){
      const stone=sim.entities.filter(e=>e.hp>0&&e.type==='stone'&&visible(e)).sort(nearest)[0];
      if(stone)sim.smartCommand(builders(5),stone,stone.x,stone.z);
    }
    if(tick===2000)sim.build('keep',-102,100,builders(6));
    if(tick===2500)sim.build('keep',-113,101,builders(6));
    if(tick%100===0){
      for(const [building,type] of [['barracks','spearman'],['range','archer']]){
        const site=sim.owned(0,'building',building)[0];
        if(site)sim.train(site.id,type);
      }
      const enemies=sim.owned(1,'unit').filter(visible).sort(nearest);
      const target=enemies.find(e=>['trebuchet','catapult','ram'].includes(e.type))||enemies[0];
      const army=sim.owned(0,'unit').filter(e=>e.type!=='villager').map(e=>e.id);
      if(target&&distance(target)<63)sim.smartCommand(army,target,target.x,target.z);
      else if(!target)sim.smartCommand(army,null,-94,78);
      const tc=sim.owned(0,'building','towncenter')[0];
      if(tc&&tc.hp<tc.maxHp)sim.smartCommand(builders(5),tc,tc.x,tc.z);
    }
    sim.tick(SIMULATION_STEP);
  }
  assert.ok(sim.ended?.won&&sim.wave===8&&sim.campaignState.optional,'Chapter III '+difficulty);
  return {mode:'campaign3',difficulty,seconds:sim.time,wave:sim.wave};
}

// Use the three marked shrine positions, paid training queues and normal
// construction. Reinforce the weakest group, weighting the exposed center.
function holdValley(difficulty,relic){
  const sim=new Simulation({relic,mode:'campaign4',seed:4304,difficulty});
  const shrines=sim.candidatesFor('shrine'),groups=new Map();
  assert.equal(shrines.length,3);
  const centerWeight=['hard','brutal'].includes(difficulty)?2:1;
  for(let tick=0;tick<3600&&!sim.ended;tick++){
    if(tick%50===0){
      if(tick<=700&&tick%350===0){
        const builders=sim.owned(0,'unit','villager').slice(0,3).map(u=>u.id);
        sim.build('house',-110+tick/35,106,builders);
      }
      for(const [site,type] of [['stable','knight'],['range','archer'],['barracks','spearman']]){
        const building=sim.owned(0,'building',site)[0];
        if(building&&building.queue.length<2)sim.train(building.id,type);
      }
      const army=sim.owned(0,'unit').filter(u=>u.type!=='villager');
      for(const unit of army){
        if(!groups.has(unit.id)){
          const strength=shrines.map((_,j)=>army.filter(u=>groups.get(u.id)===j).length/(j===1?centerWeight:1));
          groups.set(unit.id,strength.indexOf(Math.min(...strength)));
        }
        const target=shrines[groups.get(unit.id)];
        if(Math.hypot(unit.x-target.x,unit.z-target.z)>5&&unit.order?.type!=='attack'){
          sim.smartCommand([unit.id],null,target.x,target.z);
        }
      }
    }
    sim.tick(SIMULATION_STEP);
  }
  check(sim);
  assert.ok(sim.ended?.won&&sim.hold>=180&&sim.campaignState.optional,'Chapter IV '+difficulty);
  return {mode:'campaign4',difficulty,seconds:sim.time,hold:sim.hold};
}

for(const difficulty of Object.keys(DIFFICULTIES)){
  // Keep the original no-relic simulations separate from the selectable
  // atlas setup. Never count both as two different difficulty victories.
  for(const play of [establishFoothold,defend,holdValley]){
    legacyVictories.push(play(difficulty));
    const result=play(difficulty,charter);
    victories.push({...result,relic:charter,faction:play===establishFoothold?'sun':'alder'});
    console.log('Atlas victory',victories.at(-1));
  }
  if(difficulty==='brutal'){
    victories.push(verifyCrossing());
    console.log('Atlas victory',victories.at(-1));
  }
  for(const {id:mode,seed,map} of MISSIONS){
    for(const relic of [undefined,charter]){
      const sim=new Simulation({mode,difficulty,seed,map:map||'highlands',relic});
      advance(sim,150);
      verifyResume(sim,[mode,difficulty,relic||'no relic'].join(' '),20);
      assert.equal(sim.ended,null);
      campaigns.push({mode,seed,difficulty,relic:relic??null});
    }
  }
}
for(const mapSize of Object.keys(BATTLE_SIZES)){
  for(const map of Object.keys(MAPS)){
    const sim=new Simulation({mode:'custom',slots:battlePreset('4v4'),mapSize,map,seed:512});
    assert.equal(sim.players.length,8);
    verifyResume(sim,map+' '+mapSize,0);
    maps.push({map,mapSize,seed:512});
  }
  console.log(mapSize,maps.length);
}
fs.mkdirSync('test-results',{recursive:true});
fs.writeFileSync('test-results/scenarios.json',JSON.stringify({campaigns,maps,victories,legacyVictories},null,2));
console.log('Campaign openings',campaigns.length,'map layouts',maps.length,'Natural victories',victories.length);
