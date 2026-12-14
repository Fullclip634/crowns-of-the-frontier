// Deterministic coverage across settings, with a distinct seed per fixture.
// Each map is exercised with every player count and all five map sizes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Simulation} from '../src/simulation.js';
import {MAPS,FACTIONS,DIFFICULTIES} from '../src/data.js';
import {BATTLE_SIZES,battlePreset,POPULATION_LIMITS,VICTORY_RULES} from '../src/custom-battle.js';
import {advance,verifyResume} from './simulation-checks.mjs';

const cases=[],failures=[];
const pick=(catalogue,n)=>Object.keys(catalogue)[n%Object.keys(catalogue).length];
for(const map of Object.keys(MAPS)){
  for(let players=2;players<=8;players++){
    const n=cases.length;
    const slots=battlePreset('ffa8').slice(0,players).map((slot,i)=>({
      ...slot,faction:pick(FACTIONS,n+i),difficulty:pick(DIFFICULTIES,n+i),
      team:n%2===0?i+1:1+(i%2)
    }));
    const fixture={map,players,seed:7043+97*n,mapSize:pick(BATTLE_SIZES,n),startAge:n%4,
      victory:pick(VICTORY_RULES,n),populationLimit:POPULATION_LIMITS[n%POPULATION_LIMITS.length],
      resourceLevel:n%3?'standard':'rich'};
    console.log('Checking',JSON.stringify(fixture));
    const sim=new Simulation({...fixture,slots,mode:'custom'});
    assert.equal(sim.players.length,players);
    for(let i=0;i<players;i++){
      assert.ok(sim.owned(i,'building','towncenter').length>0);
      assert.ok(sim.owned(i,'unit','villager').length>0);
    }
    advance(sim,50);
    try{verifyResume(sim,JSON.stringify(fixture),20);}
    catch(error){failures.push({fixture,message:error.message.slice(0,600)});console.error("FAIL",error.message.slice(0,600));}
    assert.equal(sim.ended,null);
    cases.push(fixture);
  }
}
assert.deepEqual(failures,[]);
fs.mkdirSync('test-results',{recursive:true});
fs.writeFileSync('test-results/map-matrix.json',JSON.stringify(cases,null,2));
console.log('Passed',cases.length,'custom battles');
