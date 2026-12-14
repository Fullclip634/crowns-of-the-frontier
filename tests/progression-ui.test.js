import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {MatchTimeline,matchSummaryMarkup} from '../src/match-timeline.js';
import {summarizeHoldings,holdingsMarkup} from '../src/save-preview.js';
import {frameStatistics} from '../scripts/frame-statistics.mjs';

test('save thumbnails show only living friendly holdings with bounded markup',()=>{
  const sim=new Simulation({mode:'campaign4',seed:4304});
  const snapshot=sim.serialize(),preview=summarizeHoldings(snapshot);
  assert.equal(preview.units,sim.population(0));
  assert.equal(preview.buildings,sim.owned(0,'building').length);
  assert.ok(preview.markers.some(n=>n>=3072));
  assert.ok(preview.markers.length<=96);
  snapshot.entities=snapshot.entities.filter(e=>e.owner===0);
  assert.deepEqual(summarizeHoldings(snapshot),preview);
  assert.equal(summarizeHoldings({...snapshot,options:{multiplayer:true}}),null);
  assert.doesNotMatch(holdingsMarkup({...preview,markers:['<script>']}),/script/);
});

test('timeline records population, age and gathered resources separately',()=>{
  const sim=new Simulation({mode:'campaign4',seed:4304});
  const tl=new MatchTimeline();
  tl.sample(sim);
  const first=tl.snapshot()[0];
  assert.equal(first.population[0],sim.population(0));
  assert.equal(first.ages[0],sim.players[0].age+1);
  assert.equal(first.gathered[0],0);
  for(let i=0;i<200;i++)sim.tick(.1);
  tl.sample(sim);
  assert.ok(tl.snapshot()[1].gathered[0]>0);
  for(const metric of ['population','ages','gathered']){
    const html=matchSummaryMarkup(sim,{won:false},{samples:tl.snapshot(),tab:'timeline',metric});
    assert.ok(html.includes('aria-pressed="true" data-summary-metric="'+metric+'"'));
    assert.match(html,/peak/);
    assert.doesNotMatch(html,/NaN|undefined/);
  }
  assert.match(matchSummaryMarkup(sim,{won:false}),/Strategy for your next attempt/);
  assert.doesNotMatch(matchSummaryMarkup(sim,{won:true}),/Strategy for your next attempt/);
});

test('low FPS includes slow outliers, with no rate for empty windows',()=>{
  const r=frameStatistics([...Array(198).fill(10),100,300]);
  assert.equal(r.minimumFps,3.33);
  assert.equal(r.onePercentLowFps,5);
  assert.equal(frameStatistics([]).onePercentLowFps,null);
});
