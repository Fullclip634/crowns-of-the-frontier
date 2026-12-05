import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {WorldView} from '../src/world.js';
import {BUILDINGS,FACTIONS} from '../src/data.js';
import {buildingModel} from '../src/models-3d.js';
import {registerAuthoredAssets, clearAuthoredAssets} from '../src/authored-assets.js';
import {registerTacticalDepthArtwork,clearTacticalDepthArtwork} from '../src/tactical-depth-art.js';
import {registerIronholdArtwork,clearIronholdArtwork} from '../src/ironhold-art.js';
import {registerJadeHeroesArtwork,clearJadeHeroesArtwork} from '../src/jade-heroes-art.js';
import {registerEarlyAgeArtwork,clearEarlyAgeArtwork} from '../src/early-ages-art.js';
import {Simulation} from '../src/simulation.js';
import {dockPierCenter,dockWaterAngle,navalSpawnPoint,shipClearance,DOCK_PIER_RADIUS} from '../src/naval-spacing.js';
import {packBuildingModel} from '../src/structure-palette.js';
import {steepenRoof, strengthenArchitecture} from '../src/architecture-age.js';
import {
  installSampledAudio,
  collapseAudioProfile,
  MAX_COLLAPSE_VOICES,
  COLLAPSE_COOLDOWN,
} from '../src/sampled-audio.js';

const audioDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/audio');

const SUNWARD_KEYS = [
  'building:house:sun:0',
  'building:barracks:sun:0',
  'building:range:sun:0',
  'building:stable:sun:0',
  'building:workshop:sun:0',
  'building:blacksmith:sun:0',
  'building:market:sun:0',
  'building:monastery:sun:0',
  'building:mill:sun:0',
  'building:dock:sun:0',
  'building:tower:sun:0',
  'building:keep:sun:0',
  'building:wonder:sun:0',
  'building:towncenter:sun:0',
  'building:towncenter:sun:1',
  'building:towncenter:sun:2',
  'building:towncenter:sun:3',
];

const SUNWARD_TYPES = [
  'house', 'barracks', 'range', 'stable', 'workshop', 'blacksmith',
  'market', 'monastery', 'mill', 'dock', 'tower', 'keep', 'wonder', 'towncenter',
];

function mockAudioContext() {
  const nodes = [];
  const makeParam = initial => ({
    value: initial,
    setValueAtTime(v) { this.value = v; },
    linearRampToValueAtTime(v) { this.value = v; },
    exponentialRampToValueAtTime(v) { this.value = v; },
    setTargetAtTime(v) { this.value = v; },
    cancelScheduledValues() {},
  });
  const baseNode = kind => {
    const node = {
      kind,
      connections: [],
      disconnected: false,
      connect(dest) { this.connections.push(dest); return dest; },
      disconnect() { this.disconnected = true; },
    };
    nodes.push(node);
    return node;
  };
  return {
    state: 'running',
    currentTime: 10,
    nodes,
    createBufferSource() {
      return Object.assign(baseNode('source'), {
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        started: false,
        start() { this.started = true; },
        stop() { this.stopped = true; },
      });
    },
    createGain() {
      return Object.assign(baseNode('gain'), {gain: makeParam(1)});
    },
    createStereoPanner() {
      return Object.assign(baseNode('panner'), {pan: makeParam(0)});
    },
    createBiquadFilter() {
      return Object.assign(baseNode('filter'), {frequency: makeParam(20000), Q: makeParam(0.7)});
    },
    decodeAudioData: async data => ({decoded: true, bytes: data.byteLength}),
  };
}

function localFetch(url) {
  const name = decodeURIComponent(new URL(url).pathname.split('/').pop());
  const file = path.join(audioDir, name);
  return fs.readFile(file).then(bytes => {
    if (name === 'manifest.json') return {ok: true, json: async () => JSON.parse(bytes.toString('utf8'))};
    return {ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)};
  }).catch(() => ({ok: false}));
}

async function createSampledEngine() {
  class FakeEngine {
    constructor() {
      this.settings = {volume: 0.7, music: 0.4, sfx: 0.8, voice: 0.8};
      this.context = mockAudioContext();
      this.master = {name: 'master'};
      this.sfxBus = {name: 'sfxBus'};
      this.reverbSend = {name: 'reverbSend'};
      this.procedural = [];
      this.combatListener = entity => {
        const d = Math.hypot(entity.x || 0, entity.z || 0);
        if (d > 75) return null;
        return {
          pan: Math.max(-1, Math.min(1, (entity.x || 0) / 40)),
          gain: Math.max(0.02, 1 - d / 80),
        };
      };
    }
    unlock() { return this.context; }
    play(kind) { this.procedural.push(kind); }
    warHorn() { return true; }
    weather() {}
    scoreStage() { return 'peace'; }
    tick() {}
  }
  installSampledAudio(FakeEngine, {fetchData: localFetch, base: 'https://game.test/app/'});
  const engine = new FakeEngine();
  engine.unlock();
  await engine.sampleBank.load();
  await new Promise(resolve => setImmediate(resolve));
  return engine;
}

async function loadArtwork(file) {
  const bytes = await fs.readFile(new URL(`../src/assets3d/frontier-${file}.glb`, import.meta.url));
  const gltf = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return {gltf,bytes:bytes.length};
}

async function loadCatalogue(detail) {
  const file = detail === 'high' ? 'near' : detail === 'medium' ? 'balanced' : detail;
  const {gltf,bytes}=await loadArtwork(file);
  return registerAuthoredAssets(gltf, detail, bytes);
}

function sunwardViewFixture(assets, faction = 'sun', age = 2) {
  const view = Object.create(WorldView.prototype);
  view.materials = {};
  for (const template of assets.templates.values()) {
    template.traverse(part => {
      if (part.isMesh && part.userData.assetMaterial && !['team', 'teamRoof'].includes(part.userData.assetMaterial)) {
        view.materials[part.userData.assetMaterial] ??= part.material.clone();
      }
    });
  }
  view.materials.plaster ??= new THREE.MeshStandardMaterial({color: 0xe6d6b8});
  view.materials.water ??= new THREE.MeshStandardMaterial();
  view.teamMaterials = Array.from({length: 8}, (_, i) => new THREE.MeshStandardMaterial({color: i ? 0xc84030 : 0x2558c8}));
  view.roofMaterials = view.teamMaterials.map(mat => mat.clone());
  view.geo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.IcosahedronGeometry(1, 0),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 10),
    cone: new THREE.ConeGeometry(1, 1, 7),
    dome3d: new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
  };
  view.sim = {
    players: Array.from({length: 8}, () => ({faction, age})),
    options: {seed: 512, map: 'desert'},
    isWater: () => false,
  };
  view.settings = {quality: assets.detail};
  view.foundationHeights = new Map();
  view.materials.wood.map = new THREE.Texture();
  view.materials.stone.map = new THREE.Texture();
  view.materials.plaster.map = new THREE.Texture();
  for (const roof of view.roofMaterials) roof.map = new THREE.Texture();
  return view;
}

test('building collapse audio scales by structure class, avoids double reverb, and caps simultaneous voices', async () => {
  // 1. Structure-size pitch & gain profile checks
  const wonderProf = collapseAudioProfile({type: 'wonder', progress: 1, hp: 0});
  const keepProf = collapseAudioProfile({type: 'keep', progress: 1, hp: 0});
  const barracksProf = collapseAudioProfile({type: 'barracks', progress: 1, hp: 0});
  const houseProf = collapseAudioProfile({type: 'house', progress: 1, hp: 0});
  const unfinishedProf = collapseAudioProfile({type: 'wonder', progress: 0.35, hp: 0});
  assert.ok(wonderProf.gain > barracksProf.gain && barracksProf.gain > houseProf.gain, 'monumental buildings rumble louder than barracks and houses');
  assert.ok(wonderProf.rate < barracksProf.rate && barracksProf.rate < houseProf.rate, 'monumental buildings pitch deeper than light timber buildings');
  assert.equal(keepProf.rate, wonderProf.rate, 'keeps share the monumental collapse profile');
  assert.ok(unfinishedProf.gain < houseProf.gain, 'unfinished foundations collapse softer than finished structures');

  // 2. Live engine playback: dry routing (reverb: false), cooldown, MAX_COLLAPSE_VOICES, distance low-pass & cleanup
  const engine = await createSampledEngine();

  // Offscreen collapse beyond hearing range returns false without consuming cooldown or voice slots
  assert.equal(engine.triggerSiegeStinger('collapse', {type: 'house', x: 120, z: 0, progress: 1}), false, 'offscreen collapse is silently ignored');
  assert.equal(engine.collapseVoices?.size ?? 0, 0, 'offscreen collapse consumes zero voice slots');

  // First collapse plays cleanly, routed dry to sfxBus (no double reverbSend!)
  assert.equal(engine.triggerSiegeStinger('collapse', {type: 'barracks', x: 4, z: 0, progress: 1}), true);
  const firstSrc = engine.context.nodes.filter(n => n.kind === 'source').at(-1);
  const firstGain = engine.context.nodes.filter(n => n.kind === 'gain').at(-1);
  assert.ok(firstSrc?.started, 'first collapse starts immediately');
  assert.ok(!firstGain.connections.includes(engine.reverbSend), 'collapse does not feed into runtime reverbSend (avoids double slapback reverb)');

  // Immediate duplicate collapse on same tick (e.g. splash or eliminateKingdom) is throttled by COLLAPSE_COOLDOWN
  assert.equal(engine.triggerSiegeStinger('collapse', {type: 'house', x: 5, z: 1, progress: 1}), false, 'same-tick duplicate collapse is throttled');
  engine.context.currentTime += COLLAPSE_COOLDOWN * 0.5;
  assert.equal(engine.triggerSiegeStinger('collapse', {type: 'house', x: 5, z: 1, progress: 1}), false, 'collapse inside cooldown window is throttled');

  // Distant collapse past cooldown plays with distance lowpass filter and 0.80x overlap attenuation
  engine.context.currentTime += COLLAPSE_COOLDOWN + 0.05;
  assert.equal(engine.triggerSiegeStinger('collapse', {type: 'towncenter', x: 42, z: 0, progress: 1}), true, 'second collapse past cooldown plays');
  const secondSrc = engine.context.nodes.filter(n => n.kind === 'source').at(-1);
  const filters = engine.context.nodes.filter(n => n.kind === 'filter');
  assert.ok(filters.length >= 1, 'distant collapse engages distance air-absorption lowpass filter');
  assert.equal(filters.at(-1).type, 'lowpass', 'distance filter uses lowpass topology');
  assert.ok(filters.at(-1).frequency.value < 6000, `distant collapse rolls off harsh treble (${filters.at(-1).frequency.value} Hz)`);

  // Third overlapping collapse while 2 voices are still active is blocked by MAX_COLLAPSE_VOICES
  assert.equal(MAX_COLLAPSE_VOICES, 2);
  engine.context.currentTime += COLLAPSE_COOLDOWN + 0.1;
  assert.equal(engine.triggerSiegeStinger('collapse', {type: 'house', x: 6, z: 2, progress: 1}), false, 'polyphony cap blocks 3rd overlapping collapse');

  // Finishing active voices frees slots and disconnects filter/nodes cleanly
  firstSrc.onended();
  secondSrc.onended();
  assert.equal(filters.at(-1).disconnected, true, 'distance lowpass filter disconnects on voice end');
  assert.equal(engine.triggerSiegeStinger('collapse', {type: 'keep', x: 3, z: 0, progress: 1}), true, 'slot reopens after previous collapses end');
});

test('all 16 Sunward Sultanate buildings carry authentic metadata, grounded plinths, clean geometry, and zero regressions', async () => {
  try {
    for (const detail of ['low', 'medium', 'high']) {
      const assets = await loadCatalogue(detail);
      for (const key of SUNWARD_KEYS) {
        const root = assets.templates.get(key);
        assert.ok(root, `${detail} missing ${key}`);
        assert.equal(root.userData.model3d?.artRevision, 'aoe-sultanate-v1', `${detail} ${key} carries Sultanate revision`);
        assert.equal(root.userData.model3d?.preserveRoofSilhouette, true, `${detail} ${key} protects roof silhouette`);
        assert.equal(root.userData.model3d?.skipGenericFortification, true, `${detail} ${key} skips European box fortifications`);

        root.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(root);
        assert.ok(bounds.min.y <= -0.35, `${detail} ${key} grounds plinth below -0.35 (${bounds.min.y.toFixed(2)})`);
        assert.ok(bounds.max.y >= 3.2, `${detail} ${key} has stately vertical presence (${bounds.max.y.toFixed(2)}m)`);

        let tris = 0;
        let hasWindmill = false;
        let mounts = 0;
        let hasDockPier = false;
        root.traverse(part => {
          if (part.userData.windmill) hasWindmill = true;
          if (part.isMesh && part.userData.windmillMount) mounts++;
          if (part.userData.dockPier) hasDockPier = true;
          if (!part.isMesh) return;
          const pos = part.geometry.attributes.position;
          const col = part.geometry.attributes.color;
          assert.ok(pos && pos.count > 0, `${detail} ${key} mesh has vertices`);
          for (let i = 0; i < pos.array.length; i++) assert.ok(Number.isFinite(pos.array[i]), `${detail} ${key} finite positions`);
          if (col) for (let i = 0; i < col.array.length; i++) assert.ok(Number.isFinite(col.array[i]), `${detail} ${key} finite vertex colors`);
          tris += (part.geometry.index?.count ?? pos.count) / 3;
        });
        assert.ok(tris >= 300, `${detail} ${key} has rich architectural detail (${Math.round(tris)} tris)`);
        if (key === 'building:mill:sun:0') {
          assert.equal(hasWindmill, true, `${detail} sun mill retains animated windmill rotor`);
          assert.equal(mounts, 3, `${detail} sun mill retains all 3 solid windmill mount pieces`);
        }
        if (key === 'building:dock:sun:0') {
          assert.equal(hasDockPier, true, `${detail} sun dock retains oriented dockPier`);
        }
      }

      // Sunward Castle is now authored as a Sultanate citadel while Alder remains untouched
      assert.equal(assets.templates.get('building:keep:sun:0')?.userData.model3d?.artRevision, 'aoe-sultanate-v1', `${detail} sun keep uses its authored Sultanate citadel`);
      assert.equal(assets.templates.get('building:keep:alder:0')?.userData.model3d?.artRevision, 'aoe2-fortress-v1', `${detail} alder keep remains untouched AoE2 fortress`);
      assert.notEqual(assets.templates.get('building:house:alder:0')?.userData.model3d?.artRevision, 'aoe-sultanate-v1', `${detail} alder house remains untouched`);
      assert.notEqual(assets.templates.get('building:house:raven:0')?.userData.model3d?.artRevision, 'aoe-sultanate-v1', `${detail} raven house remains untouched`);
    }
  } finally {
    clearAuthoredAssets();
  }
});

test('runtime Sultanate buildings resist roof stretching, skip European box props, pack cleanly, and switch from warm Castle stone to pale Imperial ashlar', async () => {
  const assets = await loadCatalogue('low');
  try {
    for (const type of SUNWARD_TYPES) {
      const masonryLight = [];
      for (const age of [2, 3]) {
        const view = sunwardViewFixture(assets, 'sun', age);
        const entity = {id: 100 + age, kind: 'building', type, owner: 0, r: BUILDINGS[type].r, x: 0, z: 0};
        const raw = buildingModel(view, entity);

        // Guard checks: steepenRoof is a no-op and strengthenArchitecture adds zero European corner boxes
        assert.equal(steepenRoof(raw, 1.38), false, `${type} age ${age} blocks steepenRoof distortion`);
        strengthenArchitecture(view, raw, entity, age);
        let genericFort = 0;
        raw.traverse(part => { if (part.userData.ageFortification) genericFort++; });
        assert.equal(genericFort, 0, `${type} age ${age} adds zero generic European ageFortification boxes`);

        const packed = packBuildingModel(view, raw, entity);
        const surfaces = [];
        packed.traverse(part => { if (part.isMesh && part.userData.structureSurface) surfaces.push(part); });
        assert.ok(surfaces.length >= 1 && surfaces.length <= 2, `${type} age ${age} packs to 1-2 static structure surfaces`);

        let red = 0, blue = 0, count = 0;
        for (const mesh of surfaces) {
          const surface = mesh.geometry.attributes;
          for (let i = 0; i < surface.color.count; i++) {
            const materialMode = surface.structureSurface.getZ(i);
            if (materialMode !== 2 && (age === 3 || materialMode !== 3)) continue;
            if (age === 3 && surface.structureNightGlow.getX(i) !== -1) continue;
            red += surface.color.getX(i);
            blue += surface.color.getZ(i);
            count++;
          }
        }
        assert.ok(count > 0, `${type} age ${age} has the expected wall surface`);
        if (age === 2) assert.ok(red / blue > 1.15, `${type} Castle stone is warm brown`);
        else assert.ok(red / blue < 1.13, `${type} Imperial ashlar is near-neutral`);
        masonryLight.push((red + blue) / (2 * count));
      }
      assert.ok(masonryLight[1] > masonryLight[0], `${type} Imperial masonry is lighter than Castle masonry`);
    }

    // Procedural fallback also builds flat crenelated Sultanate terrace roofs (zero dome3d ball on house!)
    clearAuthoredAssets();
    const procView = sunwardViewFixture(assets, 'sun', 2);
    const procHouse = buildingModel(procView, {kind: 'building', type: 'house', owner: 0, r: BUILDINGS.house.r, x: 0, z: 0});
    let domeMeshes = 0;
    procHouse.traverse(part => { if (part.isMesh && part.geometry === procView.geo.dome3d) domeMeshes++; });
    assert.equal(domeMeshes, 0, 'procedural Sunward house fallback contains zero dome3d balls');
  } finally {
    clearAuthoredAssets();
  }
});

function masonryTones(root) {
  const counts={warm:0,pale:0};
  root.traverse(part=>{
    const attributes=part.geometry?.attributes;
    if(!attributes?.structureSurface)return;
    const {structureSurface,structureNightGlow}=attributes;
    for(let i=0;i<structureSurface.count;i++){
      if(structureSurface.getZ(i)===2)counts[structureNightGlow.getX(i)===-1?'pale':'warm']++;
    }
  });
  return counts;
}

test('every civilization has pale Imperial Bombard masonry in both authored model paths',async()=>{
  const [assets,tactical,iron,jade]=await Promise.all([
    loadCatalogue('low'),loadArtwork('tactical-depth'),loadArtwork('ironhold'),loadArtwork('jade-heroes'),
  ]);
  registerTacticalDepthArtwork(tactical.gltf.scene);
  registerIronholdArtwork(iron.gltf.scene);
  registerJadeHeroesArtwork(jade.gltf.scene);
  try{
    for(const path of ['tactical','fallback']){
      if(path==='fallback')clearTacticalDepthArtwork();
      for(const faction of Object.keys(FACTIONS)){
        const view=sunwardViewFixture(assets,faction,3);
        const entity={id:1,kind:'building',type:'bombard',owner:0,r:BUILDINGS.bombard.r,x:0,z:0};
        const tones=masonryTones(packBuildingModel(view,buildingModel(view,entity),entity));
        assert.ok(tones.pale>0,`${path} ${faction} Bombard uses pale Imperial stone`);
        if(path==='tactical'||faction!=='sun')assert.equal(tones.warm,0);
      }
    }
  }finally{
    clearTacticalDepthArtwork();clearIronholdArtwork();clearJadeHeroesArtwork();clearAuthoredAssets();
  }
});

test('both Sunward Castle ages carry full Sultanate battlements, gilded ogee dome, and age-accurate masonry',async()=>{
  const assets=await loadCatalogue('low');
  try{
    for(const age of [2,3]){
      const view=sunwardViewFixture(assets,'sun',age);
      const r=BUILDINGS.keep.r,entity={id:1,kind:'building',type:'keep',owner:0,r,x:0,z:0};
      const castle=buildingModel(view,entity);
      assert.equal(castle.userData.model3d.authored,true);
      assert.equal(castle.userData.model3d.artRevision,'aoe-sultanate-v1');
      const stoneMesh=[];
      castle.traverse(part=>{if(part.isMesh&&part.userData.assetMaterial==='stone')stoneMesh.push(part);});
      assert.ok(stoneMesh.length>=1,'Sunward Castle includes dressed sandstone masonry & battlements');
      const pos=stoneMesh[0].geometry.attributes.position;
      const sides={front:false,back:false,left:false,right:false};
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
        if(y>=4.7&&y<=5.8){
          if(z>2.2)sides.front=true;
          if(z<-2.2)sides.back=true;
          if(x<-2.2)sides.left=true;
          if(x>2.2)sides.right=true;
        }
      }
      assert.deepEqual(sides,{front:true,back:true,left:true,right:true},`age ${age} Sunward Castle has parapet battlements on all four roof-deck sides`);
      assert.ok(masonryTones(packBuildingModel(view,castle,entity))[age===3?'pale':'warm']>0);
    }
  }finally{clearAuthoredAssets();}
});

test('Sunward Castles and Mining Camps turn promoted masonry pale only at Imperial Age',async()=>{
  const assets=await loadCatalogue('low');
  try{
    for(const type of ['keep','mine']){
      for(const age of [2,3]){
        const view=sunwardViewFixture(assets,'sun',age);
        const entity={id:1,kind:'building',type,owner:0,r:BUILDINGS[type].r,x:0,z:0};
        const tones=masonryTones(packBuildingModel(view,buildingModel(view,entity),entity));
        if(age===2){assert.ok(tones.warm>0);assert.equal(tones.pale,0);}
        else{
          assert.ok(tones.pale>0,`${type} Imperial masonry uses pale ashlar`);
          if(type==='mine')assert.equal(tones.warm,0);
          else assert.ok(tones.pale>tones.warm*2,`Sunward Imperial Castle masonry is predominantly pale ashlar while keeping terracotta ablaq trim (${tones.pale} pale vs ${tones.warm} brick)`);
        }
      }
    }
  }finally{clearAuthoredAssets();}
});

test('Sunward house terraces are paved in every quality and late awnings switch to tile',async()=>{
  try{
    for(const detail of ['low','medium','high']){
      const assets=await loadCatalogue(detail);
      const terraceColors=[];
      for(const age of [1,2,3]){
        const view=sunwardViewFixture(assets,'sun',age);
        const entity={id:age,kind:'building',type:'house',owner:0,r:BUILDINGS.house.r,x:0,z:0};
        const packed=packBuildingModel(view,buildingModel(view,entity),entity);
        let terraces=0,tiles=0,brightness=0;
        packed.traverse(part=>{
          if(!part.userData.structureSurface)return;
          const {position,uv,structureSurface,color}=part.geometry.attributes;
          for(let i=0;i<position.count;i++){
            const x=position.getX(i),z=position.getZ(i);
            if(structureSurface.getZ(i)===2&&Math.abs(uv.getX(i)-x*.62)<1e-5&&Math.abs(uv.getY(i)-z*.62)<1e-5){
              terraces++;
              brightness+=color.getX(i)+color.getY(i)+color.getZ(i);
            }
            if(structureSurface.getZ(i)===4&&Math.abs(uv.getX(i)-x*.105)<1e-5&&Math.abs(uv.getY(i)-z*.115)<1e-5)tiles++;
          }
        });
        assert.ok(terraces>0,`${detail} age ${age} has terrace paving`);
        assert.equal(tiles>0,age>=2,`${detail} age ${age} has the expected awning finish`);
        terraceColors.push(brightness/terraces);
      }
      assert.ok(terraceColors[2]>terraceColors[1],`${detail} Imperial terrace is lighter than Castle sandstone`);
      clearAuthoredAssets();
    }
  }finally{
    clearAuthoredAssets();
  }
});


test('regional building fixes preserve ownership, moving geometry and age progression',async()=>{
  const [assets,early,iron,jade]=await Promise.all([
    loadCatalogue('low'),loadArtwork('early-ages'),loadArtwork('ironhold'),loadArtwork('jade-heroes'),
  ]);
  registerEarlyAgeArtwork(early.gltf.scene);
  registerIronholdArtwork(iron.gltf.scene);
  registerJadeHeroesArtwork(jade.gltf.scene);
  const entity=(type,owner=0)=>({id:owner+1,type,owner,kind:'building',r:BUILDINGS[type].r,x:0,z:0});
  const parts=(root,key)=>{
    const found=[];
    root.traverse(part=>{if(part.userData[key])found.push(part);});
    return found;
  };
  const height=root=>new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3()).y;
  try{
    for(const faction of ['jade','iron']){
      const view=sunwardViewFixture(assets,faction,1);
      for(const age of [1,2,3]){
        view.sim.players[0].age=age;
        const mill=buildingModel(view,entity('mill'));
        const [rotor]=parts(mill,'windmill');
        assert.equal(rotor.children.filter(part=>part.isGroup).length,4);
        const body=new THREE.Box3();
        for(const part of mill.children){
          if(part!==rotor&&!part.userData.windmillMount)body.union(new THREE.Box3().setFromObject(part));
        }
        for(let turn=0;turn<16;turn++){
          rotor.rotation.z=turn*Math.PI/8;
          mill.updateMatrixWorld(true);
          const blades=new THREE.Box3().setFromObject(rotor);
          assert.ok(blades.min.y>0&&blades.min.z>body.max.z,`${faction} age ${age} rotor clears ground and roof`);
        }
      }

      const type=faction==='jade'?'house':'range';
      view.sim.players[0].age=1;
      const feudal=height(buildingModel(view,entity(type)));
      view.sim.players[0].age=2;
      assert.ok(height(buildingModel(view,entity(type)))>=feudal-.15);
      assert.equal(buildingModel(view,entity('wonder')).userData.foundation,undefined);
    }
    const jadeView=sunwardViewFixture(assets,'jade',3);
    for(const type of ['house','mill','camp','mine','workshop','blacksmith','tower','monastery','wonder','dock','towncenter','keep']){
      for(const owner of [0,1]){
        const ent=entity(type,owner),root=buildingModel(jadeView,ent);
        const banners=parts(root,'regionalBanner');
        assert.ok(banners.some(banner=>banner.userData.regionalBanner===1)&&banners.some(banner=>banner.userData.regionalBanner===-1),`${type} has ownership marks on both sides`);
        assert.ok(banners.every(part=>part.material===jadeView.teamMaterials[owner]));
        packBuildingModel(jadeView,root,ent);
      }
    }
    const coast=new Simulation({mode:'custom',map:'coast',startAge:2,seed:512,slots:[
      {faction:'jade',team:1},
      {faction:'alder',team:2},
    ]});
    const dock=coast.owned(0,'building','dock')[0];
    assert.ok(dock);
    jadeView.sim=coast;
    const [jetty]=parts(buildingModel(jadeView,dock),'dockPier');
    assert.equal(jetty.name,'Water-facing Jade jetty');
    assert.equal(jetty.rotation.y,-dockWaterAngle(coast,dock));
    const pier=dockPierCenter(coast,dock);
    for(const type of ['fishingboat','transport','galley','warship']){
      const spawn=navalSpawnPoint(coast,dock,type);
      assert.ok(spawn&&coast.isWater(spawn.x,spawn.z));
      assert.ok(Math.hypot(spawn.x-pier.x,spawn.z-pier.z)>=DOCK_PIER_RADIUS+shipClearance(type)-.25);
    }
    for(const faction of ['alder','raven']){
      const view=sunwardViewFixture(assets,faction,3);
      const monastery=buildingModel(view,entity('monastery'));
      assert.equal(monastery.userData.model3d.preserveRoofSilhouette,true);
      assert.equal(monastery.userData.model3d.architecturePitch,undefined);
      const smith=buildingModel(view,entity('blacksmith'));
      assert.ok(smith.userData.chimneyOutlet);
      assert.equal(smith.userData.chimneyOutlet.x,1.2);
      assert.equal(smith.userData.chimneyOutlet.z,1.3);
    }
    const raven=sunwardViewFixture(assets,'raven',3),sun=sunwardViewFixture(assets,'sun',3);
    const ravenKeep=buildingModel(raven,entity('keep'));
    assert.equal(ravenKeep.userData.model3d.artRevision,'raven-stave-landmarks');
    assert.equal(ravenKeep.userData.model3d.authored,true);
    assert.equal(buildingModel(raven,entity('wonder')).userData.model3d.artRevision,'raven-stave-landmarks');
    const keep=buildingModel(sun,entity('keep'));
    assert.equal(keep.userData.model3d.artRevision,'aoe-sultanate-v1');
    assert.equal(keep.userData.model3d.authored,true);
    let hasGoldCrown=false;
    keep.traverse(part=>{if(part.isMesh&&part.userData.assetMaterial==='gold')hasGoldCrown=true;});
    assert.ok(hasGoldCrown,'Sunward Castle features its sculpted golden ogee dome and crescent alem');
  }finally{
    clearEarlyAgeArtwork();
    clearIronholdArtwork();
    clearJadeHeroesArtwork();
    clearAuthoredAssets();
  }
});
