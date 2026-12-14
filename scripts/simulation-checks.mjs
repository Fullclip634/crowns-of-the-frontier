import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {SIMULATION_STEP} from '../src/simulation-pacing.js';

const restore=s=>Simulation.restore(JSON.parse(JSON.stringify(s.serialize())));
// JSON stores -0 as 0. Compare coordinates at exact numeric precision.
const state=s=>s.entities.filter(e=>e.hp>0).map(e=>[e.id,e.owner,e.type,e.hp,e.x+0,e.z+0,e.amount]);
export function check(s){
  const ids=new Set();
  for(const p of s.players){
    for(const [type,value] of Object.entries(p.resources)){
      assert.ok(Number.isFinite(value)&&value>=0,'invalid '+type+' in '+s.options.mode);
    }
  }
  for(const e of s.entities){
    assert.ok(!ids.has(e.id),'duplicate entity '+e.id);
    ids.add(e.id);
    if(e.hp<=0)continue;
    assert.ok([e.x,e.z,e.hp].every(Number.isFinite),'non-finite entity '+e.id);
    assert.ok(Math.max(Math.abs(e.x),Math.abs(e.z))<=s.halfWorld,'outside world '+e.id);
  }
}
export function advance(s,ticks){
  for(let i=0;i<ticks;i++)s.tick(SIMULATION_STEP);
}
export function verifyResume(sim,context,ticks){
  check(sim);
  const loaded=restore(sim);
  assert.deepEqual(state(loaded),state(sim),context+' at load');
  advance(sim,ticks);
  advance(loaded,ticks);
  assert.deepEqual(state(loaded),state(sim),context+' after resume');
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.players)),JSON.parse(JSON.stringify(sim.players)),context+' kingdoms');
  assert.equal(loaded.rng.state,sim.rng.state,context+' seed state');
  assert.deepEqual(loaded.visible,sim.visible,context+' visible terrain');
  assert.equal(loaded.fogClock,sim.fogClock,context+' fog timer');
  assert.deepEqual(loaded.explored,sim.explored,context+' explored terrain');
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.stats)),JSON.parse(JSON.stringify(sim.stats)),context+' counters');
  check(loaded);
}
