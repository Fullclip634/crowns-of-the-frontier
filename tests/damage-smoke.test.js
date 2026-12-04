import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {WorldView} from '../src/world.js';
import {BuildingDamageEffects} from '../src/battle-effects.js';

test('collapse dust still emits while the persistent damage batches are present', () => {
  const view = Object.create(WorldView.prototype);
  view.scene = new THREE.Scene();
  view.fx = [];
  view.settings = {quality: 'low'};
  view.buildingDamage = new BuildingDamageEffects(view.scene);

  try {
    assert.equal(view.smoke(0,1,0),true);
    assert.equal(view.fx.length,1);
    assert.equal(view.fx[0].smoke,true);
  } finally {
    view.impactEffects?.dispose();
    view.buildingDamage.dispose();
  }
});

test('building collapse emits dust and craters without moving the camera',()=>{
  const view=Object.create(WorldView.prototype);
  view.fx=[];
  view.settings={quality:'medium'};
  const seen=[];
  for(const effect of ['burst','sparks','smoke','crater','siegeShockwave','dust','addCameraShake']){
    view[effect]=()=>seen.push(effect);
  }
  view.effect({type:'death',entity:{kind:'building',owner:0,r:4,x:4,z:8}});
  assert.ok(seen.includes('dust'));
  assert.ok(seen.includes('crater'));
  assert.ok(!seen.includes('addCameraShake'));
});
