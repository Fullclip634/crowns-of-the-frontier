import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {MISSIONS} from '../src/data.js';
import {baseStructures,campaignMapMarker,campaignObjective,CAMPAIGN_SCRIPTS} from '../src/campaigns.js';

function chapter(n){
  const mission=MISSIONS[n-1];
  return new Simulation({mode:mission.id,map:mission.map||'highlands',seed:mission.seed,difficulty:'story'});
}

test('world and minimap match the journal target throughout all 60 campaign stages',()=>{
  for(const mission of MISSIONS){
    const sim=new Simulation({mode:mission.id,map:mission.map||'highlands',seed:mission.seed});
    for(const [i,stage] of CAMPAIGN_SCRIPTS[mission.id].stages.entries()){
      sim.campaignState.stage=i;
      const goal=campaignObjective(sim);
      assert.deepEqual(campaignMapMarker(sim),goal.marker);
      assert.doesNotMatch(goal.progressText,/undefined|NaN/);
      if(!mission.actFive||stage.seconds)continue;
      const rivals=sim.players.map((_,o)=>o).filter(o=>sim.hostile(0,o));
      const buildings=rivals.filter(o=>!stage.targetOwners||stage.targetOwners.includes(o)).flatMap(o=>baseStructures(sim,o));
      assert.ok(goal.progressText.endsWith(' · '+buildings.length+' buildings left'));
      if(mission.id==='campaign18'&&i===0)continue;
      const home=sim.owned(0,'building','towncenter')[0]||sim.players[0].start;
      const dist=e=>Math.hypot(e.x-home.x,e.z-home.z);
      const first=buildings.sort((a,b)=>dist(a)-dist(b))[0];
      assert.deepEqual(goal.marker,{x:Math.round(first.x),z:Math.round(first.z)});
    }
    sim.campaignState.finished=true;
    assert.equal(campaignMapMarker(sim),null);
  }
});

test('lost shrine is marked during the final hold and clears again after recapture',()=>{
  const sim=chapter(4);
  sim.campaignState.stage=2;
  for(const s of sim.candidatesFor('shrine'))s.owner=0;
  sim.hold=90;
  assert.equal(campaignMapMarker(sim),null);
  const shrine=sim.candidatesFor('shrine')[1];
  shrine.owner=1;
  sim.tickShrines(.1);
  assert.equal(sim.hold,0);
  const restored=Simulation.restore(JSON.parse(JSON.stringify(sim.serialize())));
  assert.deepEqual(campaignMapMarker(restored),{x:shrine.x,z:shrine.z});
  restored.get(shrine.id).owner=0;
  assert.equal(campaignMapMarker(restored),null);
});

test('allied capture priority, contested progress and dead units agree with or without owner buckets',()=>{
  for(const indexed of [false,true]){
    const sim=chapter(4),shrine=sim.candidatesFor('shrine')[0];
    sim.players.push({...sim.players[0],team:sim.players[0].team??0});
    sim.addUnit('spearman',2,shrine.x,shrine.z);
    sim.addUnit('spearman',0,shrine.x,shrine.z);
    const rival=sim.addUnit('spearman',1,shrine.x,shrine.z);
    sim.ownerIndexActive=indexed;
    sim.tickShrines(19);
    assert.equal(shrine.owner,-1);
    rival.hp=0;
    sim.tickShrines(19);
    assert.equal(shrine.owner,0);
  }
});

test('summit guidance excludes embarked troops, scouts and soldiers outside the capture radius',()=>{
  const sim=chapter(10);
  sim.addUnit('spearman',0,0,0);
  sim.addUnit('spearman',0,0,0).embarked=true;
  sim.addUnit('scout',0,0,0);
  sim.addUnit('spearman',0,14,0);
  assert.equal(campaignObjective(sim).progressText,'Troops on summit: 1/8');
});

test('newly defeated bases disappear from marker and counts without a stale cache',()=>{
  const sim=chapter(15);
  sim.campaignState.stage=1;
  const previous=campaignObjective(sim);
  sim.players[1].defeated=true;
  const next=campaignObjective(sim);
  assert.match(previous.progressText,/4\/4/);
  assert.equal(next.progressText,'Enemy bases: 3/4 · '+baseStructures(sim,2).length+' buildings left');
  assert.ok(baseStructures(sim,2).some(b=>Math.round(b.x)===next.marker.x&&Math.round(b.z)===next.marker.z));
});
