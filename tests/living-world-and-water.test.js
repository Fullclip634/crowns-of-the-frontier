import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  LivingWorld,
  settlementApronTexture,
  wheatSheafGeometry,
  soaringBirdGeometry,
  ambientMoteTexture,
} from '../src/living-world.js';
import {configureWaterSurface} from '../src/water-surface.js';
import {animateSceneDecorations} from '../src/scene-animation.js';

test('LivingWorld procedural textures and geometries are finite, closed, and cleanly feathered',()=>{
  const apron=settlementApronTexture(64);
  assert.equal(apron.image.width,64);
  // Corner pixels must be completely transparent so courtyards never show hard square seams
  assert.equal(apron.image.data[3],0,'apron top-left corner alpha is 0');
  const centerIdx=((32*64)+32)*4+3;
  assert.ok(apron.image.data[centerIdx]>120,'apron center is opaque cobblestone');
  apron.dispose();

  const wheat=wheatSheafGeometry();
  assert.ok(wheat.attributes.position.count>=40,'wheat sheaf has rich multi-stalk geometry');
  assert.ok(wheat.attributes.color&&wheat.attributes.normal,'wheat sheaf has vertex colors and bent normals');
  wheat.dispose();

  const bird=soaringBirdGeometry();
  assert.ok(bird.attributes.position.count>=24,'soaring bird has sculpted wings and tail');
  bird.dispose();

  const mote=ambientMoteTexture(32);
  assert.equal(mote.image.data[3],0,'mote corner alpha is 0');
  mote.dispose();
});

test('LivingWorld populates settlement courtyards, golden farm wheat, sky birds, biome embers/fireflies, and respects fog & dispose',()=>{
  const parent=new THREE.Group();
  const entities=[
    {id:1,kind:'building',type:'towncenter',owner:0,x:0,z:0,r:3.2,hp:800,maxHp:800,progress:1},
    {id:2,kind:'building',type:'keep',owner:0,x:10,z:-4,r:3.5,hp:1200,maxHp:1200,progress:1},
    {id:3,kind:'building',type:'farm',owner:0,x:-8,z:6,r:2.8,hp:200,maxHp:200,progress:1,food:250,maxFood:250},
    {id:4,kind:'building',type:'house',owner:1,x:14,z:6,r:2.2,hp:400,maxHp:400,progress:1},
    {id:5,kind:'building',type:'wall',owner:0,x:6,z:6,r:1.2,hp:300,maxHp:300,progress:1},
  ];
  const sim={
    options:{map:'highlands',seed:2026},worldSize:240,
    players:[{age:2},{age:2}],
    entities,
    candidatesFor:()=>entities,
    isVisible:(x)=>x<12, // Enemy house at x=14 is hidden in fog
    isWater:()=>false,
  };
  const view={
    sim,
    settings:{quality:'high',fog:true,reducedMotion:false},
    target:new THREE.Vector3(0,0,0),zoom:48,angle:0,tilt:.62,
    groundHeight:()=>1.0,
    camera:new THREE.PerspectiveCamera(45,1.6,1,300),
  };
  view.camera.position.set(0,38,44);
  view.camera.lookAt(0,1,0);
  view.camera.updateMatrixWorld();

  const lw=new LivingWorld(view,parent);
  lw.update(2.4,0,1.6,.8,false);

  // Only own visible non-wall/non-farm buildings (TC + Keep) get settlement aprons; hidden enemy house excluded!
  assert.equal(lw.aprons.count,2,'renders cobblestone courtyards for visible own TC & Keep only');
  assert.equal(lw.farmWheat.count,25,'renders 25 golden wheat sheaves across completed farm');
  assert.ok(lw.birds.count>=1,'renders soaring hawks/birds in daylight viewport');
  assert.ok(lw.motes.count>=8,'renders ambient sunlit meadow motes');

  // Night mode switches temperate motes to warm golden fireflies and grounds birds
  lw.update(6.2,1.0,1.2,.4,false);
  assert.equal(lw.birds.count,0,'daylight birds roost during deep night');
  assert.ok(lw.motes.count>=8,'night fireflies remain active in meadows');

  // Volcanic map spawns rising embers even at night
  sim.options.map='emberroad';
  lw.update(8.0,.8,1.5,.6,false);
  assert.ok(lw.motes.count>=8,'volcanic map emits rising ash embers');

  lw.dispose();
  assert.equal(parent.children.length,0,'dispose removes all LivingWorld meshes cleanly');
});

test('Upgraded water shader enables steep-bank shoreline lap foam and multi-axis banner flutter responds to wind',()=>{
  const mat=new THREE.MeshStandardMaterial({transparent:true,opacity:.88});
  configureWaterSurface(mat);
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
  mat.onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes('frontierShore < 2.65'),'shoreline foam covers steep riverbanks and canyon gorges');
  assert.ok(shader.fragmentShader.includes('frontierBankLap'),'animated bank lap ribbon is compiled into water shader');
  assert.ok(shader.fragmentShader.includes('frontierChannelDepth'),'channel depth gradient deepens mid-river contrast');
  mat.dispose();

  const node=new THREE.Group();
  const flag=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));
  flag.userData.flag=true;
  node.add(flag);
  const calmView={clock:1.1,settings:{reducedMotion:false},weatherState:{wind:1.0},materials:{}};
  animateSceneDecorations(calmView,node,{id:7,kind:'building',type:'keep',progress:1});
  const calmZ=flag.rotation.z;
  const stormView={clock:1.1,settings:{reducedMotion:false},weatherState:{wind:3.4},materials:{}};
  animateSceneDecorations(stormView,node,{id:7,kind:'building',type:'keep',progress:1});
  assert.ok(Math.abs(flag.rotation.z)>Math.abs(calmZ),'storm winds amplify heraldic banner cloth flutter');
});
