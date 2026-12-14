import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {battlePreset} from '../src/custom-battle.js';
import {captureFog,restoreFog} from '../src/fog-snapshot.js';

test('a mid-refresh regicide save keeps exactly the same exploration and next refresh',()=>{
  const slots=battlePreset('ffa8').slice(0,5).map((slot,i)=>({...slot,team:i%2+1,
    faction:['iron','jade','alder','sun','raven'][i],difficulty:['brutal','story','normal','hard','brutal'][i]}));
  const sim=new Simulation({mode:'custom',map:'highlands',slots,seed:7334,mapSize:'vast',
    startAge:3,victory:'regicide',populationLimit:120,resourceLevel:'rich'});
  for(let i=0;i<50;i++)sim.tick(.1);
  assert.ok(sim.fogClock>0);
  const loaded=Simulation.restore(JSON.parse(JSON.stringify(sim.serialize())));
  for(let i=0;i<21;i++){
    assert.equal(loaded.fogClock,sim.fogClock);
    assert.deepEqual(loaded.visible,sim.visible);
    assert.deepEqual(loaded.explored,sim.explored);
    loaded.tick(.1);
    sim.tick(.1);
  }
});

test('invalid fog ranges do not partially mutate visibility and room saves omit them',()=>{
  const sim={options:{},visible:new Uint8Array([1,0,1,1,0]),fogClock:.3};
  const before=captureFog(sim);
  for(const runs of [[0,1,4,6],[0,4,2,3],[2],[0,NaN],[-1,1]]){
    assert.equal(restoreFog(sim,{clock:.1,runs}),false);
    assert.deepEqual(captureFog(sim),before);
  }
  sim.options.multiplayer=true;
  assert.equal(captureFog(sim),undefined);
  assert.equal(restoreFog(sim,before),false);
});
