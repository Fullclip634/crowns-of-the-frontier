import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {campaignObjective,CAMPAIGN_SCRIPTS} from '../src/campaigns.js';

for(const mode of ['campaign7','campaign8','campaign9']){
  test(mode+' counts completed barracks and follows the next target through a save',()=>{
    const sim=new Simulation({mode,difficulty:'story'});
    sim.campaignState.stage=1;
    const first=sim.owned(1,'building','barracks')[0];
    const foundation=sim.addBuilding('barracks',1,50,-40,false);
    const next=sim.addBuilding('barracks',1,72,-42,true);
    assert.ok(foundation.progress<1);
    assert.equal(campaignObjective(sim).progressText,'Rival barracks remaining: 2');
    sim.hurt(first,first.hp,sim.owned(0,'unit')[0]);
    const restored=Simulation.restore(JSON.parse(JSON.stringify(sim.serialize())));
    const objective=campaignObjective(restored);
    assert.deepEqual(objective.marker,{x:next.x,z:next.z});
    assert.equal(objective.progressText,'Rival barracks remaining: 1');
    assert.equal(objective.done(restored),false);
    restored.hurt(restored.get(next.id),next.hp,restored.owned(0,'unit')[0]);
    assert.equal(campaignObjective(restored).marker,null);
    assert.equal(objective.done(restored),true);
    for(let n=0;n<6;n++)restored.tick(.1);
    assert.equal(restored.campaignState.stage,2);
    assert.equal(restored.campaignCheckpoint.campaignState.stage,2);
  });
  test(mode+' preserves earlier recording rules and counts newly completed buildings',()=>{
    const sim=new Simulation({mode,difficulty:'story'});
    assert.equal(sim.options.completedBarracksOnly,true);
    const done=CAMPAIGN_SCRIPTS[mode].stages[1].done;
    for(const old of [true,false]){
      const options={...sim.options,replay:true};
      if(old)delete options.completedBarracksOnly;
      const replay=new Simulation(options);
      const foundation=replay.addBuilding('barracks',1,50,-40,false);
      for(const b of replay.owned(1,'building','barracks'))if(b!==foundation)replay.hurt(b,b.hp,replay.owned(0,'unit')[0]);
      assert.equal(done(replay),!old);
      foundation.progress=1;
      assert.equal(done(replay),false);
    }
  });
}
