import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {attackFlight,updateFlight,releaseEffect,FlightEffects,ImpactEffects} from '../src/battle-effects.js';

test('projectiles follow raised, interpolated weapon positions and turn along their arc',()=>{
  const view={entityHeight:e=>e.kind==='building'?4:2},archer={kind:'unit',type:'archer',x:0,z:0,renderX:1,renderZ:2},target={kind:'unit',type:'swordsman',x:1,z:12};
  const shot={...attackFlight(view,archer,target),object:new THREE.Object3D()};
  assert.equal(shot.kind,'arrow');assert.ok(Math.abs(shot.from.y-4.1)<1e-8,'archer release starts at the aimed nock height');assert.ok(Math.abs(shot.from.x-.875)<1e-8,'the interpolated bowstring release remains attached to the drawing hand');assert.ok(Math.abs(shot.from.z-2.525)<1e-8);assert.equal(shot.to.y,3.35);
  updateFlight(shot,0);assert.ok(shot.object.position.distanceTo(shot.from)<1e-8);const rotation=shot.object.quaternion.clone();
  updateFlight(shot,.5);assert.ok(shot.object.position.y>(shot.from.y+shot.to.y)/2);updateFlight(shot,1);assert.ok(shot.object.position.distanceTo(shot.to)<1e-8);assert.ok(rotation.angleTo(shot.object.quaternion)>.05);
  for(const type of ['catapult','warship','galley','tower','swordsman']){
    const entity={...archer,type,kind:type==='tower'?'building':'unit'},f=attackFlight(view,entity,target);f.object=new THREE.Object3D();
    if(f.kind==='slash')f.object.material={};for(const t of [0,.2,.5,1]){updateFlight(f,t);assert.ok(f.object.position.toArray().every(Number.isFinite));assert.ok(Math.abs(f.object.quaternion.length()-1)<1e-8);}
    if(type==='tower')assert.ok(f.from.y>10);if(['catapult','warship'].includes(type))assert.ok(f.impact&&f.arc>1&&f.duration>shot.duration);
  }
});

test('combat mesh pools reuse completed shots, preserve shared geometry and bound retained objects',()=>{
  const pool=new FlightEffects(),scene=new THREE.Scene(),mesh=pool.acquire('arrow');scene.add(mesh);let disposed=false;pool.geometry.arrow.addEventListener('dispose',()=>disposed=true);
  releaseEffect({object:mesh,recycle:m=>pool.release(m)});assert.equal(scene.children.length,0);assert.equal(disposed,false);assert.equal(pool.acquire('arrow'),mesh);pool.release(mesh);
  for(const kind of ['arrow','stone','slash']){
    const a=pool.acquire(kind);scene.add(a);const geometry=pool.geometry[kind];assert.ok(geometry.attributes.position.array.every(Number.isFinite));geometry.computeBoundingBox();const size=geometry.boundingBox.getSize(new THREE.Vector3());assert.ok(size.x>0&&size.y>0&&size.z>=0);
    pool.release(a);assert.equal(pool.acquire(kind),a);pool.release(a);
  }
  const many=Array.from({length:120},()=>pool.acquire('slash'));many.forEach(m=>pool.release(m));assert.ok(pool.retained.size<=pool.limit);assert.equal(disposed,false);
  const geometry=new THREE.BoxGeometry(),material=new THREE.MeshBasicMaterial(),ordinary=new THREE.Mesh(geometry,material);let released=0;geometry.addEventListener('dispose',()=>released++);material.addEventListener('dispose',()=>released++);scene.add(ordinary);releaseEffect({object:ordinary});assert.equal(released,2);assert.equal(scene.children.length,0);
  pool.dispose();assert.equal(disposed,true);assert.equal(pool.retained.size,0);
});

test('impact feedback reuses meshes without sharing live colors, fading state or velocities',()=>{
  const pool=new ImpactEffects(),scene=new THREE.Scene(),first=pool.acquire('burst',0xff0000),second=pool.acquire('burst',0x00ff00),heal=pool.acquire('heal');
  scene.add(first,second,heal);assert.equal(first.geometry,second.geometry);assert.notEqual(first.material,second.material);assert.notEqual(first.userData.velocities,second.userData.velocities);
  first.userData.velocities[0].x=19;assert.equal(second.userData.velocities[0].x,0);assert.equal(first.material.color.getHex(),0xff0000);assert.equal(second.material.color.getHex(),0x00ff00);
  let disposed=0;first.geometry.addEventListener('dispose',()=>disposed++);first.material.addEventListener('dispose',()=>disposed++);first.scale.setScalar(.2);first.material.opacity=.1;first.rotation.set(1,2,3);
  releaseEffect({object:first,recycle:mesh=>pool.release(mesh)});assert.equal(disposed,0);assert.equal(scene.children.length,2);
  const reused=pool.acquire('burst',0x0000ff);assert.equal(reused,first);assert.equal(reused.material.color.getHex(),0x0000ff);assert.equal(reused.material.opacity,.8);assert.deepEqual(reused.scale.toArray(),[1,1,1]);assert.equal(reused.quaternion.angleTo(new THREE.Quaternion()),0);
  heal.material.opacity=.05;pool.release(heal);assert.equal(pool.acquire('heal'),heal);assert.equal(heal.material.opacity,.7);pool.release(heal);pool.release(heal);assert.equal(pool.free.heal.length,1);
  pool.dispose();assert.equal(disposed,2);assert.equal(scene.children.length,0);
});

test('impact pools bound retained GPU objects, dispose overflow and release shared geometry only at teardown',()=>{
  const pool=new ImpactEffects(),bursts=Array.from({length:60},()=>pool.acquire('burst')),rings=Array.from({length:12},()=>pool.acquire('heal'));
  let burstGeometry=0,ringGeometry=0,meshes=0,materials=0;
  pool.geometry.burst.addEventListener('dispose',()=>burstGeometry++);pool.geometry.heal.addEventListener('dispose',()=>ringGeometry++);
  for(const mesh of [...bursts,...rings]){mesh.material.addEventListener('dispose',()=>materials++);if(mesh.isInstancedMesh)mesh.addEventListener('dispose',()=>meshes++);pool.release(mesh);}
  assert.equal(pool.retained.size,pool.limit);assert.equal(materials,24);assert.equal(meshes,24);assert.equal(burstGeometry,0);assert.equal(ringGeometry,0);
  pool.dispose();pool.dispose();assert.equal(materials,72);assert.equal(meshes,60);assert.equal(burstGeometry,1);assert.equal(ringGeometry,1);assert.equal(pool.retained.size,0);assert.throws(()=>pool.acquire('burst'),/disposed/);
});

test('kinetic combat vfx pools support directional sparks and ground crater decals', () => {
  const pool = new ImpactEffects(), scene = new THREE.Scene();
  const sparks = pool.acquire('sparks', 0xffd700);
  const crater = pool.acquire('crater');
  scene.add(sparks, crater);

  assert.equal(sparks.isInstancedMesh, true);
  assert.equal(sparks.count, 12);
  assert.equal(sparks.userData.velocities.length, 12);
  assert.equal(crater.isMesh, true);
  assert.equal(crater.material.opacity, 0.7);

  releaseEffect({ object: sparks, recycle: m => pool.release(m) });
  releaseEffect({ object: crater, recycle: m => pool.release(m) });
  assert.equal(scene.children.length, 0);

  const reusedSparks = pool.acquire('sparks', 0xffffff);
  assert.equal(reusedSparks, sparks);
  pool.release(reusedSparks);

  pool.dispose();
  assert.throws(() => pool.acquire('sparks'), /disposed/);
});

test('flight draws pack visible opaque shots while preserving pose and pool lifetime',()=>{
  const pool=new FlightEffects(),scene=new THREE.Scene();
  const arrow=pool.acquire('arrow'),hidden=pool.acquire('arrow'),stone=pool.acquire('stone'),slash=pool.acquire('slash');
  arrow.position.set(-2,4,5);
  arrow.rotation.y=.61;
  hidden.position.x=9;
  stone.position.set(-4,6,8);
  scene.add(slash);
  const fx=[{kind:'arrow',object:arrow},{kind:'arrow',object:hidden},{kind:'stone',object:stone},{kind:'slash',object:slash}];
  const view={scene,fx,battleFog:{enabled:{value:1}},sim:{isVisible:x=>x<0}};
  pool.syncBatches(view);
  const batches=[pool.batches.arrow,pool.batches.stone];
  assert.equal(scene.children.length,3);
  assert.deepEqual(batches.map(batch=>batch.count),[1,1]);
  assert.ok(batches.every(batch=>batch.visible&&batch.isInstancedMesh));
  const matrix=new THREE.Matrix4();
  pool.batches.arrow.getMatrixAt(0,matrix);
  for(let i=0;i<16;i++)assert.ok(Math.abs(matrix.elements[i]-arrow.matrix.elements[i])<1e-6);
  view.battleFog.enabled.value=0;
  pool.syncBatches(view);
  assert.equal(pool.batches.arrow.count,2);
  assert.equal(pool.batches.arrow.instanceMatrix.updateRanges[0].count,32);
  pool.clearBatches();
  assert.ok(batches.every(batch=>!batch.visible&&batch.count===0));
  view.fx=fx.slice(0,2);
  pool.syncBatches(view);
  assert.equal(pool.batches.arrow,batches[0]);
  assert.equal(pool.batches.stone.visible,false);
  pool.dispose();
  pool.dispose();
  assert.equal(scene.children.length,0);
});

test('siege engines and galleons use distinct batched projectiles on their existing trajectories',()=>{
  const view={entityHeight:()=>0},target={kind:'building',type:'keep',x:16,z:12};
  const pool=new FlightEffects(),scene=new THREE.Scene();
  const shot=type=>attackFlight(view,{kind:'unit',type,x:0,z:0},target);
  const mangonel=shot('catapult'),trebuchet=shot('trebuchet'),warship=shot('warship');
  assert.equal(mangonel.kind,'mangonel');
  assert.equal(trebuchet.kind,'fireball');
  assert.equal(warship.kind,'cannonball');
  assert.ok(warship.from.distanceTo(new THREE.Vector3(0,2.26,2.98).applyAxisAngle(new THREE.Vector3(0,1,0),Math.atan2(16,12)))<1e-8);
  assert.ok(trebuchet.arc>mangonel.arc);
  const fx=[mangonel,trebuchet,warship].map(flight=>({...flight,object:pool.acquire(flight.kind)}));
  for(const effect of fx){
    const geometry=pool.geometry[effect.kind];
    assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
    updateFlight(effect,0);
    assert.ok(effect.object.position.distanceTo(effect.from)<1e-8);
    updateFlight(effect,1);
    assert.ok(effect.object.position.distanceTo(effect.to)<1e-8);
    updateFlight(effect,.5);
  }
  pool.syncBatches({scene,fx});
  assert.equal(scene.children.length,3);
  assert.ok(scene.children.every(mesh=>mesh.isInstancedMesh&&mesh.count===1));
  assert.notEqual(pool.geometry.mangonel,pool.geometry.stone);
  pool.dispose();
});
