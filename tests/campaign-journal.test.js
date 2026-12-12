import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {MISSIONS} from '../src/data.js';
import {CAMPAIGN_SCRIPTS} from '../src/campaigns.js';
import {journalMarkup} from '../src/campaign-journal.js';

const escape=text=>String(text).replaceAll('<','&lt;').replaceAll('>','&gt;');
test('all campaign stages offer distinct, opt-in advice and keep the journal read-only',()=>{
  const tips=new Set();
  for(const mission of MISSIONS){
    const sim=new Simulation({mode:mission.id,map:mission.map||'highlands',seed:mission.seed});
    const script=CAMPAIGN_SCRIPTS[mission.id];
    for(const [i,stage] of script.stages.entries()){
      sim.campaignState.stage=i;
      const before=JSON.stringify(sim.serialize());
      const html=journalMarkup(sim,escape);
      assert.ok(html.includes(escape(stage.title)));
      assert.ok(html.includes(escape(stage.text)));
      assert.ok(html.includes(escape(script.optional.text)));
      const tip=html.match(/<details><summary>Strategy tip<\/summary><p>([^<]+)<\/p><\/details>/);
      assert.ok(tip,mission.id+' '+i);
      tips.add(tip[1]);
      assert.doesNotMatch(html,/NaN|undefined/);
      assert.equal(JSON.stringify(sim.serialize()),before);
    }
  }
  assert.equal(tips.size,60);
});

test('journal restores the stage clock, escapes history and omits finished objectives',()=>{
  const sim=new Simulation({mode:'campaign9',seed:4309});
  sim.campaignState.elapsed=61.5;
  sim.campaignState.history.push({time:61,speaker:'<name>',text:'<dialogue>'});
  const restored=Simulation.restore(JSON.parse(JSON.stringify(sim.serialize())));
  const html=journalMarkup(restored,escape);
  assert.match(html,/0?1:29 remaining/);
  assert.match(html,/&lt;name&gt;/);
  assert.match(html,/&lt;dialogue&gt;/);
  restored.campaignState.finished=true;
  assert.doesNotMatch(journalMarkup(restored,escape),/journal-current|Strategy tip/);
});

test('coastal journal displays deposited fish while the first objective is active',()=>{
  const s=new Simulation({mode:'campaign6',map:'coast',seed:4306});
  s.campaignState.fish=74.75;
  assert.match(journalMarkup(s,escape),/Fishing catch: 74\/150/);
  s.campaignState.stage=1;
  assert.doesNotMatch(journalMarkup(s,escape),/Fishing catch:/);
});
