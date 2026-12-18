import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {clearImperialWildlifeArtwork,cloneImperialWildlifeProp,registerImperialWildlifeArtwork} from '../src/imperial-wildlife-art.js';
import {bindWildlifeRig,updateWildlifeVisual} from '../src/wildlife-rig.js';
import {LocalMotion,renderPosition} from '../src/motion-smoothing.js';

const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));

async function loadTemplates(){
  const bytes=fs.readFileSync(path.join(root,'src/assets3d/frontier-imperial-wildlife.glb'));
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  await MeshoptDecoder.ready;
  const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer,'');
  clearImperialWildlifeArtwork();
  registerImperialWildlifeArtwork(gltf.scene);
}

function animal(kind){
  const node=cloneImperialWildlifeProp(`wildlife:${kind}`);
  assert.ok(node,`cloned wildlife:${kind}`);
  return node;
}

function stubView(extra={}){
  return {clock:0,entityHeight:()=>0,sim:{time:0},localBlend:1,...extra};
}

test('sculpted sheep and boar carry four articulated hip/knee legs with diagonal gait pairs',async()=>{
  await loadTemplates();
  for(const [kind,hipY] of [['sheep',0.56],['boar',0.58]]){
    const node=animal(kind),rig=bindWildlifeRig(node);
    assert.ok(rig,`wildlife:${kind} exposes an articulated leg rig`);
    assert.equal(node.userData.wildlifeRig,rig);
    assert.equal(rig.legs.length,4,`wildlife:${kind} has 4 leg pivots`);
    assert.equal(rig.legs.filter(leg=>leg.pair===0).length,2,`wildlife:${kind} has 2 legs in diagonal pair 0`);
    assert.equal(rig.legs.filter(leg=>leg.pair===1).length,2,`wildlife:${kind} has 2 legs in diagonal pair 1`);
    assert.equal(rig.legs.filter(leg=>leg.hip.position.z>0).length,2,`wildlife:${kind} has 2 front hips`);
    for(const pair of [0,1]){
      const legs=rig.legs.filter(leg=>leg.pair===pair);
      assert.ok(legs.some(leg=>leg.hip.position.z>0)&&legs.some(leg=>leg.hip.position.z<0),`pair ${pair} is a diagonal (front + back) pair`);
    }
    for(const leg of rig.legs){
      assert.ok(Math.abs(leg.hip.position.y-hipY)<1e-3,`${kind} hip pivot sits at the shoulder/haunch joint`);
      assert.equal(leg.knee.parent,leg.hip,`${kind} knee pivot is a child of the hip pivot`);
      const upper=leg.hip.children.find(child=>child.isMesh),lower=leg.knee.children.find(child=>child.isMesh);
      assert.ok(upper&&lower,`${kind} thigh and shank meshes are parented to their pivots`);
      assert.ok(upper.geometry.getAttribute('color')&&lower.geometry.getAttribute('color'),`${kind} leg meshes keep baked vertex colours`);
    }
    let head=null;
    node.traverse(part=>{if(part.userData?.deerHead)head=part;});
    assert.ok(head,`wildlife:${kind} keeps its articulated head pivot`);
    assert.equal(node.userData.deerHead,head);
  }
});

test('moving sheep and boar swing diagonal legs, flex knees only on the forward swing, and settle to graze when idle',async()=>{
  await loadTemplates();
  for(const kind of ['sheep','boar']){
    const node=animal(kind),rig=bindWildlifeRig(node),head=node.userData.deerHead;
    const view=stubView(),e={id:7,kind:'resource',type:'food',wildlife:kind,x:0,z:0,angle:0,hp:10,wandering:true};
    const pairA=rig.legs.find(leg=>leg.pair===0),pairB=rig.legs.find(leg=>leg.pair===1);
    const dt=1/60,speed=kind==='boar'?2.9:2.4;
    let maxSwing=0,maxKnee=0,minKnee=Infinity,maxBob=0,maxHead=0,previousHip=0;
    for(let i=0;i<240;i++){
      e.x+=speed*dt;view.clock+=dt;
      updateWildlifeVisual(view,node,e,dt);
      const hip=pairA.hip.rotation.x,knee=pairA.knee.rotation.x,delta=hip-previousHip;previousHip=hip;
      assert.ok(Math.abs(hip+pairB.hip.rotation.x)<1e-6,`${kind} diagonal pairs swing in exact anti-phase`);
      assert.ok(knee>=-1e-9,`${kind} knees never hyper-extend backwards`);
      if(knee>0.2&&node.userData.wildlifeGait.blend>0.995)assert.ok(delta<=1e-3,`${kind} knees only flex while the leg swings forward`);
      maxSwing=Math.max(maxSwing,Math.abs(hip));maxKnee=Math.max(maxKnee,knee);minKnee=Math.min(minKnee,knee);
      maxBob=Math.max(maxBob,node.position.y);if(node.userData.wildlifeGait.blend>0.995)maxHead=Math.max(maxHead,Math.abs(head.rotation.x));
    }
    assert.ok(maxSwing>0.35,`${kind} hips swing through a visible stride (${maxSwing.toFixed(2)} rad)`);
    assert.ok(maxKnee>0.4,`${kind} knees flex through the swing phase (${maxKnee.toFixed(2)} rad)`);
    assert.equal(minKnee,0,`${kind} stance legs stay straight`);
    assert.ok(maxBob>0.015&&maxBob<0.06,`${kind} body bobs with the trot (${maxBob.toFixed(3)} m)`);
    assert.ok(maxHead>0.02&&maxHead<0.3,`${kind} head carries naturally while moving (${maxHead.toFixed(3)} rad)`);
    // Stop: legs settle to neutral and the head returns to grazing (never dipping upward).
    e.wandering=false;
    for(let i=0;i<180;i++){view.clock+=dt;updateWildlifeVisual(view,node,e,dt);}
    for(const leg of rig.legs){
      assert.ok(Math.abs(leg.hip.rotation.x)<1e-3&&Math.abs(leg.knee.rotation.x)<1e-3,`${kind} legs settle when standing`);
    }
    assert.ok(head.rotation.x>=-1e-9,`${kind} grazing only dips the head downward`);
    assert.ok(Math.abs(head.rotation.y)<=0.221,`${kind} idle head glances stay subtle`);
    // Paused simulation (wandering flag still set, no displacement) must not run in place.
    e.wandering=true;
    for(let i=0;i<120;i++){view.clock+=dt;updateWildlifeVisual(view,node,e,dt);}
    for(const leg of rig.legs)assert.ok(Math.abs(leg.hip.rotation.x)<1e-3,`${kind} does not trot in place while frozen`);
    // Carcass pose folds the body onto its side with neutral limbs.
    e.carcass=true;updateWildlifeVisual(view,node,e,dt);
    assert.ok(Math.abs(node.rotation.z-Math.PI*.48)<1e-9,`${kind} carcass lies on its side`);
    assert.equal(node.rotation.x,0);assert.equal(head.rotation.x,0);assert.equal(head.rotation.y,0);
    for(const leg of rig.legs){assert.equal(leg.hip.rotation.x,0);assert.equal(leg.knee.rotation.x,0);}
  }
});

test('wildlife renders interpolated 10 Hz ticks, smooths turns, and advances the gait by distance walked',async()=>{
  await loadTemplates();
  const node=animal('sheep'),rig=bindWildlifeRig(node);
  const motion=new LocalMotion();
  const sheep={id:11,kind:'resource',type:'food',wildlife:'sheep',hp:10,x:0,z:0,angle:0,wandering:true};
  const sim={entities:[sheep],time:0,candidatesFor:()=>[sheep]};
  motion.capture(sim);
  sheep.x=0.24;sim.time=0.1;motion.commit(sim);
  assert.equal(motion.previous.size,1,'LocalMotion captures live wildlife positions');
  const view={clock:0.1,entityHeight:()=>0,sim,localMotion:motion,localBlend:0};
  assert.ok(Math.abs(renderPosition(view,sheep).x-0)<1e-9,'shared render position starts at the previous tick');
  view.localBlend=0.5;
  assert.ok(Math.abs(renderPosition(view,sheep).x-0.12)<1e-6,'shared render position interpolates wildlife for picking and overlays');
  updateWildlifeVisual(view,node,sheep,0.016);
  const state=node.userData.wildlifeGait;
  assert.equal(state.phase,0,'no stride before any distance is covered');
  view.localBlend=0.75;
  updateWildlifeVisual(view,node,sheep,0.016);
  assert.ok(Math.abs(node.position.x-0.18)<1e-6,'render position interpolates between fixed simulation ticks');
  assert.ok(state.phase>0&&state.phase<Math.PI,'gait phase advances proportionally to distance walked');
  for(let i=0;i<6;i++){
    view.clock+=0.016;motion.capture(sim);sheep.x+=0.24;sim.time+=0.1;motion.commit(sim);
    updateWildlifeVisual(view,node,sheep,0.016);
  }
  const expected=0.24*6+0.24*0.75;
  assert.ok(Math.abs(node.position.x-expected)<1e-6,'body glides part-way between simulation ticks');
  assert.ok(state.blend>0.5,'sustained movement blends into the trot');
  assert.ok(Math.abs(rig.legs[0].hip.rotation.x)>0.05,'legs are mid-stride while gliding');
  // A teleport (spawn/reset) must not spin the legs or trigger a phantom stride.
  const before=state.phase;sheep.x=30;motion.capture(sim);sim.time+=0.1;motion.commit(sim);
  updateWildlifeVisual(view,node,sheep,0.016);
  assert.equal(state.phase,before,'teleports do not advance the gait phase');
  assert.ok(Math.abs(node.position.x-30)<1e-6);
  // Heading changes ease toward the target instead of snapping.
  const boarNode=animal('boar');bindWildlifeRig(boarNode);
  const boar={id:12,kind:'resource',type:'food',wildlife:'boar',hp:10,x:0,z:0,angle:0,wandering:true};
  const view2=stubView();
  updateWildlifeVisual(view2,boarNode,boar,0.016);
  assert.equal(boarNode.rotation.y,0,'first frame faces the current heading');
  boar.angle=Math.PI/2;
  updateWildlifeVisual(view2,boarNode,boar,0.016);
  assert.ok(boarNode.rotation.y>0&&boarNode.rotation.y<Math.PI/2,'heading eases in from the previous facing');
  for(let i=0;i<90;i++){view2.clock+=0.016;updateWildlifeVisual(view2,boarNode,boar,0.016);}
  assert.ok(Math.abs(boarNode.rotation.y-Math.PI/2)<1e-3,'heading converges on the travel direction');
});

test('unrigged deer keep the legacy hop and grazing fallback',()=>{
  const node=new THREE.Group(),head=new THREE.Group();
  head.userData.deerHead=true;node.add(head);node.userData.deerHead=head;
  const view=stubView();
  const deer={id:21,kind:'resource',type:'food',wildlife:'deer',hp:10,x:1,z:2,angle:0.4,wandering:true};
  let maxHop=0,maxHead=0;
  for(let i=0;i<60;i++){
    view.clock+=1/60;updateWildlifeVisual(view,node,deer,1/60);
    maxHop=Math.max(maxHop,node.position.y);maxHead=Math.max(maxHead,Math.abs(head.rotation.x));
    assert.ok(Math.abs(node.rotation.y-0.4)<1e-9,'legacy deer heading is unchanged');
  }
  assert.ok(maxHop>0&&maxHop<=0.0651,'deer keep their stride hop');
  assert.ok(maxHead>0&&maxHead<=0.0801,'deer keep their stride head nod');
  deer.wandering=false;deer.carcass=true;updateWildlifeVisual(view,node,deer,1/60);
  assert.ok(Math.abs(node.rotation.z-Math.PI*.48)<1e-9,'deer carcass still rests on its side');
});
