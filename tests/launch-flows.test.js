import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {MISSIONS,MODES,MAPS} from '../src/data.js';
import {battlePreset} from '../src/custom-battle.js';
import {customMapMarkers} from '../src/custom-map-preview.js';

for(const {id} of [...MISSIONS,...MODES]){
  test(id+' opens and resumes with the same kingdoms and battlefield',()=>{
    const game=new Simulation({mode:id,seed:2026});
    for(let i=0;i<100;i++)game.tick(.1);
    assert.ok(!game.ended);
    const restored=Simulation.restore(JSON.parse(JSON.stringify(game.serialize())));
    assert.equal(restored.options.mode,id);
    assert.equal(restored.mission?.id,game.mission?.id);
    assert.equal(restored.time,game.time);
    assert.equal(restored.worldSize,game.worldSize);
    const kingdoms=s=>s.players.map(({faction,age,start,resources})=>({faction,age,start,resources}));
    assert.deepEqual(kingdoms(restored),kingdoms(game));
    restored.tick(.1);
    assert.ok(restored.time>game.time&&!restored.ended);
  });
}

for(const map of Object.keys(MAPS)){
  test(map+' previews match both four and eight starting positions',()=>{
    for(const [mapSize,preset,count] of [['spacious','4v4',8],['vast','2v2',4]]){
      const game=new Simulation({mode:'custom',map,mapSize,slots:battlePreset(preset),seed:2026});
      const markers=customMapMarkers(game.options);
      assert.equal(game.options.map,map);
      assert.equal(markers.length,count);
      assert.equal(game.players.length,count);
      markers.forEach((m,i)=>{
        const {x,z}=game.players[i].start;
        assert.ok(Math.hypot((m.x-.5)*game.worldSize-x,(m.y-.5)*game.worldSize-z)<.001);
      });
    }
  });
}

test('a full barracks rejects extra spending and destruction cancels pending troops',()=>{
  const game=new Simulation({mode:'skirmish',seed:2026});
  const barracks=game.owned(0,'building','barracks')[0];
  for(let i=0;i<8;i++)assert.ok(game.train(barracks.id,'spearman'));
  const resources={...game.players[0].resources};
  assert.equal(game.train(barracks.id,'spearman'),false);
  assert.deepEqual(game.players[0].resources,resources);
  game.hurt(barracks,1e6,game.owned(1,'unit')[0]);
  for(let i=0;i<800;i++)game.tick(.1);
  assert.equal(game.owned(0,'unit','spearman').length,0);
});
