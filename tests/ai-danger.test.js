import test from 'node:test';
import assert from 'node:assert/strict';
import {observedDanger,economicDanger} from '../src/ai-settlements.js';
import {BUILDINGS,UNITS} from '../src/data.js';

test('resource screening agrees with exact distance for every threat and range boundary',()=>{
  for(const [kind,catalogue] of [['unit',UNITS],['building',BUILDINGS]]){
    for(const [type,d] of Object.entries(catalogue)){
      const enemy={type,kind,x:0,z:0},state={known:{e:enemy}};
      for(const margin of [0,8,12]){
        const danger=observedDanger(state,margin);
        const r=(kind==='building'?(d.range||0)+16:25)+margin;
        for(const [x,z] of [[0,0],[r,0],[-r,0],[0,r],[r-1e-8,0],[r+1e-8,0],[r*.6,r*.8],[r,r]]){
          const expected=!!d.damage&&type!=='scout'&&Math.hypot(x,z)<r;
          assert.equal(danger({x,z}),expected,type);
          assert.equal(economicDanger(state,{x,z},margin),expected,type);
        }
      }
    }
  }
});

test('observed threats are scoped to one decision and one commander',()=>{
  const state={known:{a:{kind:'unit',type:'archer',x:1,z:0}}},point={x:0,z:0};
  const previous=observedDanger(state);
  state.known.a.x=100;
  assert.equal(previous(point),true);
  assert.equal(observedDanger(state)(point),false);
  assert.equal(observedDanger({})(point),false);
});
