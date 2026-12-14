// Extended release check. Keep slow seed sweeps outside the interactive test run.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Simulation} from '../src/simulation.js';
import {MAPS,MISSIONS,DIFFICULTIES} from '../src/data.js';
import {BATTLE_SIZES,battlePreset} from '../src/custom-battle.js';
import {SIMULATION_STEP} from '../src/simulation-pacing.js';

const campaigns=[],maps=[],victories=[];
const restore=s=>Simulation.restore(JSON.parse(JSON.stringify(s.serialize())));
const state=s=>s.entities.filter(e=>e.hp>0).map(e=>[e.id,e.owner,e.type,e.hp,e.x,e.z,e.amount]);
function check(s){
  const ids=new Set();
  for(const e of s.entities){
    assert.ok(!ids.has(e.id),'duplicate entity '+e.id);
    ids.add(e.id);
    if(e.hp<=0)continue;
    assert.ok([e.x,e.z,e.hp].every(Number.isFinite),'non-finite entity '+e.id);
    assert.ok(Math.max(Math.abs(e.x),Math.abs(e.z))<=s.halfWorld,'outside world '+e.id);
  }
}
function advance(s,ticks){
  for(let i=0;i<ticks;i++)s.tick(SIMULATION_STEP);
}
function verifyResume(sim,context,ticks){
  check(sim);
  const loaded=restore(sim);
  assert.deepEqual(state(loaded),state(sim),context+' at load');
  advance(sim,ticks);
  advance(loaded,ticks);
  assert.deepEqual(state(loaded),state(sim),context+' after resume');
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.players)),JSON.parse(JSON.stringify(sim.players)),context+' kingdoms');
  assert.equal(loaded.rng.state,sim.rng.state,context+' seed state');
  check(loaded);
}

// Play the authored defense using visible enemies, normal gathering, paid
// production and construction. No time jumps, direct damage or AI overrides.
function defend(difficulty){
  const sim=new Simulation({mode:'campaign3',difficulty,seed:4303});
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
  return {difficulty,seconds:sim.time,wave:sim.wave};
}

for(const difficulty of Object.keys(DIFFICULTIES)){
  victories.push(defend(difficulty));
  console.log('Chapter III',victories.at(-1));
  for(const {id:mode,seed} of MISSIONS){
    const sim=new Simulation({mode,difficulty,seed});
    advance(sim,150);
    verifyResume(sim,mode+' '+difficulty,20);
    assert.equal(sim.ended,null);
    campaigns.push({mode,seed,difficulty});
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
fs.writeFileSync('test-results/scenarios.json',JSON.stringify({campaigns,maps,victories},null,2));
console.log('Campaign openings',campaigns.length,'map layouts',maps.length,'Chapter III victories',victories.length);
