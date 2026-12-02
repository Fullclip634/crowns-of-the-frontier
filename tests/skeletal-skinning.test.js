import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {
  registerSkeletalRigs,
  clearSkeletalRigs,
  hasSkeletalRigs,
  skeletalRigDiagnostics,
  resolveUnitClip,
  sampleSkeletalClip,
  sampleUnitSkeletalRotation,
  computeSeamSkinWeights,
} from '../src/skeletal-skinning.js';
import {createRigidUnitPart,disposeRigidPart} from '../src/rig-batches.js';

const GLB_URL=new URL('../src/assets3d/frontier-skeletal-rigs.glb',import.meta.url);
const BLEND_URL=new URL('../art/figures/frontier-rigged-armature.blend',import.meta.url);

test('Blender 4.5 LTS skeletal GLB ships genuine armatures, JOINTS_0/WEIGHTS_0 skinning, and all 6 core clips',async()=>{
  assert.ok(fs.existsSync(BLEND_URL),'editable Blender armature source exists');
  assert.ok(fs.existsSync(GLB_URL),'runtime skeletal rigs GLB exists');
  const bytes=fs.readFileSync(GLB_URL);
  assert.ok(bytes.length>15000&&bytes.length<500000,`GLB stays compact (${bytes.length} bytes)`);
  assert.equal(bytes.subarray(0,4).toString('ascii'),'glTF');

  // Inspect raw glTF JSON chunk to guarantee genuine skins + JOINTS_0/WEIGHTS_0 + 6 clips
  const jsonLen=bytes.readUInt32LE(12);
  const gltfJson=JSON.parse(bytes.subarray(20,20+jsonLen).toString('utf8'));
  assert.ok(Array.isArray(gltfJson.skins)&&gltfJson.skins.length>=2,'contains both humanoid and cavalry skins');
  const hasJointsAndWeights=(gltfJson.meshes||[]).some(m=>(m.primitives||[]).some(p=>p.attributes?.JOINTS_0!==undefined&&p.attributes?.WEIGHTS_0!==undefined));
  assert.equal(hasJointsAndWeights,true,'skinned primitives carry JOINTS_0 and WEIGHTS_0 attributes');

  const clipNames=new Set((gltfJson.animations||[]).map(a=>a.name));
  for(const required of ['idle','walk','charge','attack','gather','die']){
    assert.ok(clipNames.has(required),`GLB exports required skeletal clip "${required}"`);
  }

  // Parse via Three.js GLTFLoader and verify bind-pose-relative delta sampling (no 180-deg flips!)
  const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  registerSkeletalRigs(gltf);
  try{
    assert.equal(hasSkeletalRigs(),true);
    const diag=skeletalRigDiagnostics();
    assert.equal(diag.loaded,true);
    assert.ok(diag.skinCount>=2);
    assert.ok(diag.clipNames.includes('idle')&&diag.clipNames.includes('die'));

    const out={x:0,y:0,z:0};
    // Idle chest breathing stays subtle (< 0.25 rad)
    assert.equal(sampleSkeletalClip('idle','Chest',0.25,out),true);
    assert.ok(Math.abs(out.x)<0.25&&Math.abs(out.y)<0.25&&Math.abs(out.z)<0.25,`idle Chest delta stays gentle (${out.x.toFixed(3)},${out.y.toFixed(3)},${out.z.toFixed(3)})`);

    // Walk Thigh_L swings smoothly without bind-pose 180-deg flip
    assert.equal(sampleSkeletalClip('walk','Thigh_L',0.0,out),true);
    assert.ok(Math.abs(out.x)>0.20&&Math.abs(out.x)<1.0,`walk Thigh_L pitch is natural (${out.x.toFixed(3)} rad)`);

    // Charge leans aggressively forward; attack swings weapon arm; die collapses Pelvis
    assert.equal(sampleSkeletalClip('charge','Chest',0.0,out),true);
    assert.ok(Math.abs(out.x)>0.12&&Math.abs(out.x)<0.8);
    assert.equal(sampleSkeletalClip('attack','UpperArm_R',5/18,out),true);
    assert.ok(Math.hypot(out.x,out.y,out.z)>0.5,'attack windup raises weapon arm');
    assert.equal(sampleSkeletalClip('gather','UpperArm_R',0.0,out),true);
    assert.ok(Math.hypot(out.x,out.y,out.z)>0.4,'gather clip lifts tool arm');
    assert.equal(sampleSkeletalClip('die','Pelvis',1.0,out),true);
    assert.ok(Math.hypot(out.x,out.y,out.z)>0.8,'die clip collapses pelvis');

    // Clip selection adapts cleanly across idle, walk, charge, cavalry, and death
    assert.equal(resolveUnitClip({type:'swordsman',moving:false,hp:60},null),'idle');
    assert.equal(resolveUnitClip({type:'swordsman',moving:true,hp:60},null),'walk');
    assert.equal(resolveUnitClip({type:'swordsman',moving:true,hp:60,order:{type:'attack'}},null),'charge');
    assert.equal(resolveUnitClip({type:'knight',moving:false,hp:120},null),'cavalry_idle');
    assert.equal(resolveUnitClip({type:'knight',moving:true,hp:120},null),'cavalry_charge');
    assert.equal(resolveUnitClip({type:'swordsman',moving:false,hp:0},null),'die');

    // Live runtime sampler returns bounded Euler angles for marching troops
    const view={clock:1.2};
    const e={id:42,type:'spearman',moving:true,hp:65};
    assert.equal(sampleUnitSkeletalRotation(view,{type:'arm',side:1,pivot:[0.4,1.4,0]},e,out),true);
    assert.ok(Number.isFinite(out.x)&&Math.abs(out.x)<1.2);
  }finally{
    clearSkeletalRigs();
  }
});

test('GPU 2-bone seam skinning blends vertices near joint hinges while keeping 1 draw call and WebGPU/WebGL2 shaders valid',()=>{
  const geo=new THREE.BoxGeometry(0.3,0.7,0.3,2,6,2);
  geo.translate(0.4,1.1,0);
  const {skinJoint,skinWeight}=computeSeamSkinWeights(geo,{type:'arm',pivot:[0.4,1.43,0],side:1},1,0);
  let blended=0,rigid=0;
  for(let i=0;i<skinWeight.length;i++){
    assert.equal(skinJoint[i],0);
    if(skinWeight[i]<0.999){blended++;assert.ok(skinWeight[i]>=0.55);}
    else rigid++;
  }
  assert.ok(blended>0,'shoulder seam vertices receive smooth dual-bone blend weights');
  assert.ok(rigid>0,'distal limb vertices remain 100% rigid');
  geo.dispose();

  // Verify createRigidUnitPart attaches unitSkinJoint + unitSkinWeight and injects LBS into WebGL2 color + depth passes
  const material=new THREE.MeshStandardMaterial();
  const model=new THREE.Group();
  const body=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.8,0.4),material);
  body.geometry.translate(0,1.0,0);
  const arm=new THREE.Mesh(new THREE.BoxGeometry(0.2,0.6,0.2,2,4,2),material);
  arm.geometry.translate(0.35,1.15,0);
  arm.userData.motion={type:'arm',pivot:[0.35,1.42,0],side:1};
  model.add(body,arm);
  model.updateMatrixWorld();

  const view={clock:0,renderer:{domElement:new EventTarget(),isWebGPURenderer:false}};
  const batch={capacity:32,renderIds:[1],ids:[1],free:[]};
  const mesh=createRigidUnitPart(view,model,batch);
  try{
    assert.ok(mesh.geometry.attributes.unitSkinJoint,'merged geometry carries unitSkinJoint');
    assert.ok(mesh.geometry.attributes.unitSkinWeight,'merged geometry carries unitSkinWeight');
    const std={vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader,uniforms:{}};
    const depth={vertexShader:THREE.ShaderLib.depth.vertexShader,fragmentShader:THREE.ShaderLib.depth.fragmentShader,uniforms:{}};
    mesh.material.onBeforeCompile(std);
    mesh.customDepthMaterial.onBeforeCompile(depth);
    assert.match(std.vertexShader,/attribute float unitSkinWeight/);
    assert.match(std.vertexShader,/m0 \* unitSkinWeight \+ m1 \* \(1\.0 - unitSkinWeight\)/);
    assert.match(depth.vertexShader,/attribute float unitSkinWeight/);
  }finally{
    disposeRigidPart(mesh);mesh.geometry.dispose();mesh.dispose();body.geometry.dispose();arm.geometry.dispose();material.dispose();
  }

  // Verify WebGPU render-nodes.js rigidPose also includes dual-bone linear-blend skinning
  const renderNodesSrc=fs.readFileSync(new URL('../src/render-nodes.js',import.meta.url),'utf8');
  assert.match(renderNodesSrc,/attribute\('unitSkinJoint','float'\)/);
  assert.match(renderNodesSrc,/attribute\('unitSkinWeight','float'\)/);
});
