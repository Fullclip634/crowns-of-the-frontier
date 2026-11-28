import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Simulation} from '../src/simulation.js';
import {Landscape} from '../src/landscape.js';
import {TerrainDetails} from '../src/terrain-details.js';
import {
  registerBiomeArtwork,clearBiomeArtwork,
  biomeCliffWallVariants,biomeCliffSpurGeometry,biomeMountainVariants,
} from '../src/biome-art.js';
import {AudioEngine} from '../src/audio.js';
import {synthesizeCombat} from '../src/combat-audio.js';
import {ImpactEffects} from '../src/battle-effects.js';

const project=path.resolve(import.meta.dirname,'..');
const decodeGlb=async file=>{
  const bytes=await fs.readFile(path.join(project,'src','assets3d',file));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''
  );
};

function mockAudioContext(){
  const makeParam=(v=0)=>({
    value:v,
    setTargetAtTime(target){this.value=target;},
    setValueAtTime(val){this.value=val;},
    exponentialRampToValueAtTime(val){this.value=val;},
  });
  return {
    state:'running',sampleRate:22050,currentTime:1,destination:{},
    createGain(){return {gain:makeParam(1),connect(){},disconnect(){}};},
    createDynamicsCompressor(){return {threshold:makeParam(-16),ratio:makeParam(4),knee:makeParam(12),attack:makeParam(.004),release:makeParam(.16),connect(){},disconnect(){}};},
    createBiquadFilter(){return {type:'lowpass',frequency:makeParam(400),Q:makeParam(1),connect(){},disconnect(){}};},
    createStereoPanner(){return {pan:makeParam(0),connect(){},disconnect(){}};},
    createBuffer(ch,len){const arr=new Float32Array(len);return {length:len,duration:len/22050,getChannelData:()=>arr};},
    createBufferSource(){return {buffer:null,loop:false,playbackRate:makeParam(1),connect(){},disconnect(){},start(){},stop(){}};},
    createOscillator(){return {type:'sine',frequency:makeParam(220),connect(){},disconnect(){},start(){},stop(){}};},
  };
}

test('Step 1: Blender frontier-biome-art.glb delivers multi-variant cliffs, tapered pass-mouth spurs, 3 mountain massifs, and welded ridge caps',async()=>{
  const gltf=await decodeGlb('frontier-biome-art.glb');
  registerBiomeArtwork(gltf.scene);
  try{
    for(const map of ['ironpass','arid','frostfallsiege','volcanic']){
      const variants=biomeCliffWallVariants(map);
      assert.equal(variants.length,3,`${map} loads 3 distinct Blender cliffwall silhouettes`);
      const spur=biomeCliffSpurGeometry(map);
      assert.ok(spur&&spur.attributes.position.count>=120,`${map} loads tapered pass-mouth spur geometry`);
      for(const g of variants)g.dispose();
      spur.dispose();
    }
    for(const map of ['ironpass','frostfallsiege','volcanic']){
      const mtns=biomeMountainVariants(map);
      assert.equal(mtns.length,3,`${map} loads 3 distinct Blender mountain silhouettes`);
      for(const g of mtns)g.dispose();
    }

    // Verify TerrainDetails classifies pass-mouth spurs & builds continuous welded plateau ribbon on mountain passes
    for(const map of ['ironpass','frostfallsiege']){
      const sim=new Simulation({mode:'skirmish',map,seed:2026});
      const land=new Landscape(2026,map,sim.worldSize,sim.spawnPositions,sim.startingSites);
      const ground=land.geometry(land.renderSize,112);
      const view={
        landscape:land,terrain:new THREE.Group(),
        settings:{quality:'high',fog:false},sim,clock:0,
        target:new THREE.Vector3(0,0,0),zoom:58,angle:0,tilt:.62,
      };
      const details=new TerrainDetails(view);
      assert.ok(details.cliffWallMeshes.length>=2,`${map} batches multiple cliffwall silhouettes`);
      assert.ok(details.cliffSpurEntries.length>=2,`${map} places tapered pass-mouth spurs at ridge ends (${details.cliffSpurEntries.length})`);
      assert.ok(details.ridgeCapMesh&&details.ridgeCapMesh.geometry.attributes.position.count>=60,`${map} builds continuous welded ridge plateau cap`);
      assert.ok(details.mountainMeshes.length>=2,`${map} batches multiple mountain massif silhouettes`);
      assert.ok(details.fogMaterials.includes(details.ridgeCapMesh.material),`${map} ridgeCapMesh participates in battlefield fog shading`);
      ground.dispose();
    }
  }finally{
    clearBiomeArtwork();
  }
});

test('Step 2: Spatial waterfall/river ambience, heavy weapon stingers, shield synthesis, and combat VFX pools work cleanly',()=>{
  // 1. Shield block combat sound synthesis produces finite normalized PCM
  const shieldPcm=synthesizeCombat('shield',22050,1);
  assert.ok(shieldPcm.length>1000,'shield synthesis produces full PCM buffer');
  assert.ok(shieldPcm.every(Number.isFinite),'shield PCM samples are finite');
  let peak=0;
  for(let i=0;i<shieldPcm.length;i++)peak=Math.max(peak,Math.abs(shieldPcm[i]));
  assert.ok(peak>.5&&peak<=.85,`shield PCM normalized cleanly (peak=${peak.toFixed(3)})`);

  // 2. Spatial waterfall roar swells when camera pans near a waterfall and silences when inactive
  const prevWin=globalThis.window;
  const ctx=mockAudioContext();
  globalThis.window={AudioContext:function(){return ctx;}};
  try{
    const engine=new AudioEngine({volume:.8,music:true,weatherSounds:true,voiceVolume:1,musicVolume:1});
    engine.unlock();
    engine.setCombatListener(()=>({gain:.85,pan:.25}));
    const wfView={
      target:new THREE.Vector3(0,0,-70),zoom:48,angle:0,
      frontierFeatures:{waterfalls:[{position:new THREE.Vector3(0,0,-74)}],flames:[]},
      landscape:{channels:()=>[]},
    };
    const sim={options:{map:'waterfallgorge'},entities:[]};
    engine.sceneScanTimer=1;
    engine.updateScene({dt:.5,view:wfView,sim,active:true});
    assert.ok(engine.waterBedGain.gain.value>.04,`waterfall roar swells near cascade (${engine.waterBedGain.gain.value.toFixed(4)})`);
    assert.ok(engine.waterBedFilter.frequency.value>=850,'waterfall filter brightens for rushing whitewater');

    // Panning far away lowers water bed cleanly
    wfView.target.set(0,0,70);
    engine.sceneScanTimer=1;
    engine.updateScene({dt:.5,view:wfView,sim,active:true});
    assert.equal(engine.waterBedGain.gain.value,0,'waterfall roar fades out far from cascade');

    // Heavy weapon & tree-fall stingers execute cleanly without throwing
    for(const kind of ['cannon','trebuchet','collapse','tree-fall','oil','hero','wonder']){
      engine.triggerSiegeStinger(kind,{x:0,z:0,owner:0});
    }
  }finally{
    globalThis.window=prevWin;
  }

  // 3. New ImpactEffects kinds (splash, stuckArrow, shockRing) pool & recycle cleanly
  const pool=new ImpactEffects();
  try{
    const splash=pool.acquire('splash',0xdaf6fc);
    const arrow=pool.acquire('stuckArrow');
    const ring=pool.acquire('shockRing',0xffb464);
    assert.equal(splash.isInstancedMesh,true,'splash uses single instanced droplet batch');
    assert.equal(arrow.isMesh,true,'stuckArrow acquires pooled shaft mesh');
    assert.equal(ring.isMesh,true,'shockRing acquires pooled shockwave ring');
    pool.release(splash);pool.release(arrow);pool.release(ring);
    assert.equal(pool.acquire('splash'),splash,'splash pools and reuses without reallocating');
    assert.equal(pool.acquire('stuckArrow'),arrow,'stuckArrow pools and reuses without reallocating');
    assert.equal(pool.acquire('shockRing'),ring,'shockRing pools and reuses without reallocating');
  }finally{
    pool.dispose();
  }
});
