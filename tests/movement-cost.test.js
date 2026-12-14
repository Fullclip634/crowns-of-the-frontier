import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MAPS} from '../src/data.js';
import {LIMESTONE_VALE,LEGACY_VALE} from '../src/limestone-vale.js';
import {biomeSpeedFactor,slopeAt,slopeSpeedFactor,tacticalHeight,terrainMoveFactor,terrainPhase} from '../src/terrain-elevation.js';
import {Simulation} from '../src/simulation.js';
import {unitNavigationGrid} from '../src/navigation.js';
import {SpatialBuckets} from '../src/spatial-buckets.js';

test('movement preserves slope and river penalties on every terrain for three seeds',()=>{
  for(const map of [...Object.keys(MAPS),LIMESTONE_VALE,LEGACY_VALE]){
    for(const seed of [512,4301,4320]){
      const phase=terrainPhase(seed);
      for(let i=-80;i<=80;i++){
        const x=i*1.8,z=Math.sin(i)*115;
        const previous=slopeSpeedFactor(slopeAt(map,seed,x,z,phase))*biomeSpeedFactor(map,tacticalHeight(map,seed,x,z,phase));
        assert.equal(terrainMoveFactor(map,seed,x,z,phase),previous);
      }
    }
  }
});

test('escape grids use the same open footprint boundary with or without spatial cells',()=>{
  const s=new Simulation({mode:'sandbox',seed:512});
  s.entities=[];s.index=new Map();s.revision++;s.grids={};
  const house=s.addBuilding('house',0,-8,-8,false);
  const u=s.addUnit('villager',0,-8,-8);
  const buckets=new SpatialBuckets(8);
  buckets.add(house,true);buckets.add(u,true);
  const normal=s.grid(0);
  for(const index of [null,buckets.columns]){
    s.entityBuckets=index;
    u.x=house.x+house.r+.9+.00001;
    assert.equal(unitNavigationGrid(s,u),normal);
    u.x-=.00002;
    assert.notEqual(unitNavigationGrid(s,u),normal);
    house.hp=0;
    assert.equal(unitNavigationGrid(s,u),normal);
    house.hp=1;
  }
});

test('a repeated waypoint cannot corrupt unit coordinates or consume a movement step twice',()=>{
  const sim=new Simulation({mode:'sandbox',seed:512}),hero=sim.addUnit('hero_alder',0,1,1);
  sim.pathTo=()=>[{x:1,z:1},{x:1,z:1},{x:1,z:1},{x:4,z:1}];
  sim.move(hero,{x:6,z:1},.1);
  assert.ok(hero.x>1&&hero.x<2);
  assert.equal(hero.z,1);
  assert.deepEqual(hero.path,[{x:4,z:1}]);
  hero.path=[{x:hero.x,z:1},{x:hero.x,z:1}];
  const x=hero.x;
  assert.equal(sim.move(hero,{x:6,z:1},.1),false);
  assert.equal(hero.x,x);
  assert.equal(hero.z,1);
});
