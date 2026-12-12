import test from 'node:test';
import assert from 'node:assert/strict';
import {TECHS} from '../src/data.js';
import {Simulation} from '../src/simulation.js';
import {campaignObjective} from '../src/campaigns.js';
import {campaignMasonryLimit,campaignRulesVersion} from '../src/campaign-balance.js';

function deepwood(options={}){
  const sim=new Simulation({mode:'campaign8',seed:4308,difficulty:'story',...options});
  sim.campaignState.stage=1;
  sim.addBuilding('barracks',1,120,-70,true);
  return sim;
}

function destroyOriginal(sim){
  const original=sim.owned(1,'building','barracks')[0];
  sim.hurt(original,original.hp+1,sim.owned(0,'unit')[0]);
  for(let i=0;i<10;i++)sim.tick(.1);
  assert.equal(sim.count(1,'building','barracks'),1);
}

test('Beginner Deepwood tracks the original barracks across saves and replays',()=>{
  const opening=deepwood();
  const original=opening.owned(1,'building','barracks')[0];
  for(const sim of [opening,Simulation.restore(JSON.parse(JSON.stringify(opening.serialize()))),deepwood({replay:true,campaignSimulation:2})]){
    assert.equal(sim.options.campaignSimulation,2);
    assert.equal(sim.campaignState.originalBarracks,original.id);
    assert.deepEqual(campaignObjective(sim).marker,{x:original.x,z:original.z});
    assert.match(campaignObjective(sim).text,/original barracks/);
    destroyOriginal(sim);
    assert.equal(sim.campaignState.stage,2);
    assert.equal(sim.ended,null);
  }
});

test('Deepwood on higher difficulties and old replays still requires every barracks',()=>{
  for(const options of [{difficulty:'normal'},{difficulty:'hard'},{difficulty:'brutal'},{replay:true,campaignSimulation:1}]){
    const sim=deepwood(options);
    assert.equal(sim.campaignState.originalBarracks,undefined);
    destroyOriginal(sim);
    assert.equal(sim.campaignState.stage,1);
  }
});

test('Beginner Masonry limits affect only the intended rival kingdoms',()=>{
  for(const mode of ['campaign8','campaign12','campaign14','campaign15','custom']){
    for(const difficulty of ['story','normal','hard','brutal']){
      const options={mode,difficulty};
      options.campaignSimulation=campaignRulesVersion(options);
      const limits=[0,1,2,3].map(owner=>campaignMasonryLimit(options,owner));
      const expected=[Infinity,Infinity,Infinity,Infinity];
      if(difficulty==='story'&&mode==='campaign12')expected[2]=2;
      if(difficulty==='story'&&mode==='campaign14')expected[1]=expected[2]=1;
      assert.deepEqual(limits,expected);
      assert.equal(campaignMasonryLimit({...options,campaignSimulation:1},2),Infinity);
    }
  }
});

test('campaign AI can research Masonry up to the cap without limiting allies or other difficulties',()=>{
  function queuesMasonry(mode,difficulty,level){
    const sim=new Simulation({mode,difficulty,map:mode==='campaign14'?'rivers':'ironpass',seed:4300+Number(mode.slice(8))});
    // Isolate the decision by making Masonry the only remaining technology.
    for(const player of sim.players.slice(1)){
      player.age=3;
      for(const [tech,def] of Object.entries(TECHS))player.tech[tech]=def.max;
      player.tech.fortification=level;
      for(const key in player.resources)player.resources[key]=5000;
    }
    sim.time=500;
    for(let i=0;i<6;i++)sim.tickCustomAI(10);
    return [1,2,3].map(owner=>sim.owned(owner,'building').some(b=>b.queue.some(item=>item.type==='fortification')));
  }
  assert.deepEqual(queuesMasonry('campaign12','story',2).slice(0,2),[true,false]);
  assert.deepEqual(queuesMasonry('campaign14','story',0),[true,true,true]);
  assert.deepEqual(queuesMasonry('campaign14','story',1),[false,false,true]);
  assert.deepEqual(queuesMasonry('campaign14','normal',1),[true,true,true]);
});
