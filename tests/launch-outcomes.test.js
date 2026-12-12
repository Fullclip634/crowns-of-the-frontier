import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {MISSIONS,MODES} from '../src/data.js';
import {battlePreset,VICTORY_RULES} from '../src/custom-battle.js';

// Synthetic losses exercise the actual damage and end-of-match handlers.
// Keep a real save immediately before the loss to test recovery independently.
function destroy(game,targets,attacker){
  assert.ok(targets.length);
  for(const target of targets)game.hurt(target,target.hp+10000,attacker);
  for(let i=0;i<12&&!game.ended;i++)game.tick(.1);
}

for(const {id} of [...MISSIONS,...MODES]){
  if(id==='custom')continue;
  test(id+' handles opening losses and the previous save stays playable',()=>{
    const game=new Simulation({mode:id,seed:2026});
    const save=JSON.stringify(game.serialize());
    const targets=id==='campaign13'?game.owned(0,'unit'):id==='regicide'?game.owned(0,'unit','king'):game.owned(0,'building','towncenter');
    destroy(game,targets,game.owned(1,'unit')[0]);
    if(id==='sandbox')assert.ok(!game.ended);
    else assert.equal(game.ended?.won,false);
    const restored=Simulation.restore(JSON.parse(save));
    restored.tick(.1);
    assert.ok(!restored.ended&&restored.time>0);
  });
}

for(const victory of Object.keys(VICTORY_RULES)){
  test(victory+' resolves alliance elimination on both sides after resume',()=>{
    for(const team of [1,2]){
      const initial=new Simulation({mode:'custom',victory,slots:battlePreset('2v2'),seed:2026});
      const game=Simulation.restore(JSON.parse(JSON.stringify(initial.serialize())));
      assert.equal(game.options.victory,victory);
      const attacker=game.owned(team===1?2:0,'unit')[0];
      for(const owner of team===1?[0,1]:[2,3]){
        const targets=victory==='regicide'?game.owned(owner,'unit','king'):
          victory==='capital'?game.owned(owner,'building','towncenter'):
          [...game.owned(owner,'building'),...(victory==='conquest'?game.owned(owner,'unit'):[])];
        destroy(game,targets,attacker);
        if(owner%2===0)assert.ok(!game.ended,'a surviving ally must keep the battle open');
      }
      assert.equal(game.ended?.won,team===2);
    }
  });
}
