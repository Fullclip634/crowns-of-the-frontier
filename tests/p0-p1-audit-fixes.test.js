import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import * as THREE from 'three';
import WebSocket from 'ws';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Simulation} from '../src/simulation.js';
import {battlePreset,visibilityFor} from '../src/custom-battle.js';
import {WorldView} from '../src/world.js';
import {ensureModels} from '../src/models-3d.js';
import {registerEpicPropsArtwork,clearEpicPropsArtwork,cloneEpicProp,retainedEpicPropGeometries} from '../src/epic-props-art.js';
import {releaseRenderers} from '../src/render-lifecycle.js';
import {installNodeRuntime} from '../src/render-runtime.js';
import * as renderNodes from '../src/render-nodes.js';
import {createAtmosphereUniforms,applyAnalyticIblToMaterial} from '../src/atmosphere-uniforms.js';
import {createRoomCore} from '../src/room-core.js';
import {unitScreenHeight} from '../src/distance-lod.js';
import {hasDistinctFarUnit} from '../src/authored-assets.js';
import {registerJadeHeroesArtwork,clearJadeHeroesArtwork} from '../src/jade-heroes-art.js';
import {bridgeUnitClearance} from '../src/bridge-navigation.js';
import {landingClearance,landingGroundClearance} from '../src/disembark.js';
import {entityArmorTier} from '../src/health-layer.js';
import {installWeatherAudio} from '../src/weather-audio.js';
import {campaignMapMarkup} from '../src/campaign-map-ui.js';
import {BIOME_PROFILES,TREE_PALETTES,biomeProfile,treePalette} from '../src/terrain-biomes.js';
import {LIMESTONE_VALE,LEGACY_VALE} from '../src/limestone-vale.js';
import {createGameServer} from '../server/http-app.js';
import {attachRooms} from '../server/rooms.js';
import {writeReleaseManifest} from '../server/release.js';

const readText=rel=>fs.readFileSync(new URL(`../${rel}`,import.meta.url),'utf8');
const advance=(sim,seconds)=>{for(let i=0;i<seconds*10&&!sim.ended;i++)sim.tick(.1);};

test('P0-1: match transitions and node pruning preserve shared epic-prop geometries and cached textures until renderer teardown',async()=>{
  const bytes=fs.readFileSync(new URL('../src/assets3d/frontier-epic-props.glb',import.meta.url));
  const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  registerEpicPropsArtwork(gltf.scene);
  const prevDoc=globalThis.document,prevMM=globalThis.matchMedia;
  const grad={addColorStop(){}};
  const ctx2d=new Proxy({},{get(_t,p){if(p==='createRadialGradient'||p==='createLinearGradient')return()=>grad;if(p==='getImageData')return(_x,_y,w,h)=>({data:new Uint8ClampedArray((w||1)*(h||1)*4)});return()=>{};}});
  globalThis.document={createElement:()=>({width:64,height:64,style:{},getContext:()=>ctx2d,appendChild(){},setAttribute(){}})};
  globalThis.matchMedia=()=>({matches:false});
  try{
    const retained=retainedEpicPropGeometries();
    assert.ok(retained.size>0,'epic props GLB registers retained geometries');

    const disposedGeos=new Set(),disposedTexs=new Set();
    const trackGeo=geo=>{const orig=geo.dispose.bind(geo);geo.dispose=()=>{disposedGeos.add(geo);orig();};return geo;};
    const trackTex=tex=>{const orig=tex.dispose.bind(tex);tex.dispose=()=>{disposedTexs.add(tex);orig();};return tex;};
    for(const geo of retained)trackGeo(geo);

    const view=Object.create(WorldView.prototype);
    view.settings={quality:'medium',fog:true};
    view.scene=new THREE.Scene();
    view.scene.background=new THREE.Color(0x13201e);
    view.scene.fog=new THREE.Fog(0x13201e,115,275);
    view.sun=new THREE.DirectionalLight();
    view.hemi=new THREE.HemisphereLight();
    view.ghost=new THREE.Group();
    view.marker=new THREE.Group();
    view.groundSurface={material:new THREE.MeshStandardMaterial({color:0x557744})};
    view.selection=new Set();
    view.geo={box:new THREE.BoxGeometry(),sphere:new THREE.BoxGeometry(),cylinder:new THREE.BoxGeometry(),cone:new THREE.BoxGeometry(),roof:new THREE.BoxGeometry(),ring:new THREE.RingGeometry(.8,1,8)};
    const baseMats={stone:new THREE.MeshStandardMaterial(),stoneDark:new THREE.MeshStandardMaterial(),plaster:new THREE.MeshStandardMaterial(),wood:new THREE.MeshStandardMaterial(),darkwood:new THREE.MeshStandardMaterial(),water:new THREE.MeshStandardMaterial(),shadow:new THREE.MeshBasicMaterial()};
    view.materials=new Proxy(baseMats,{get(target,prop){if(typeof prop==='string'&&!(prop in target)&&!/Palette|Fog|teamRoof/.test(prop))target[prop]=new THREE.MeshStandardMaterial();return target[prop];}});
    view.teamMaterials=Array.from({length:8},()=>new THREE.MeshStandardMaterial());
    view.roofMaterials=Array.from({length:8},()=>new THREE.MeshStandardMaterial());
    view.objects=new THREE.Group();
    view.terrain=new THREE.Group();
    view.scene.add(view.terrain,view.objects,view.ghost,view.marker,view.sun,view.sun.target,view.hemi);
    view.nodes=new Map();
    view.treeIndices=new Map();
    view.unitBatches=new Map();
    view.fx=[];
    view.foundationHeights=new Map();
    view.fogTexture=trackTex(new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1));
    view.fogTint=new THREE.Color(0x13201e);
    view.battleFog={mask:{value:view.fogTexture},scale:{value:1/160},enabled:{value:1},tint:{value:view.fogTint},blur:{value:0}};
    view.forestShadowMap=trackTex(new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1));
    view.epicWaterTex=trackTex(new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1));
    view.epicMistTex=trackTex(new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1));
    view.epicFireTex=trackTex(new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1));
    view.epicSmokeTex=trackTex(new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1));
    view.epicPlumeGeo=trackGeo(new THREE.PlaneGeometry(1,1));
    view.epicSmokeGeo=trackGeo(new THREE.PlaneGeometry(1,1));
    view.epicMistGeo=trackGeo(new THREE.PlaneGeometry(1,1));
    view.target=new THREE.Vector3();
    view.camera=new THREE.PerspectiveCamera();
    view.zoom=58;view.angle=0;view.tilt=.5;
    view.updateCamera=()=>{};
    view.applyTeamColors=()=>{};
    view.buildLandscape=()=>{};
    view.buildForest=()=>{};
    view.updateFog=()=>{};
    view.focus=()=>{};
    view.renderer={dispose(){},shadowMap:{enabled:false},capabilities:{getMaxAnisotropy:()=>4}};
    ensureModels(view);

    // Mount cloned epic props (waterfall + deer) and cached billboard/shadow meshes into Match 1
    const waterfall=cloneEpicProp('waterfall:single');
    assert.ok(waterfall,'waterfall epic prop clones cleanly');
    view.terrain.add(waterfall);
    view.terrain.add(new THREE.Mesh(view.epicPlumeGeo,new THREE.MeshBasicMaterial({map:view.epicFireTex})));
    view.terrain.add(new THREE.Mesh(view.epicSmokeGeo,new THREE.MeshBasicMaterial({map:view.epicSmokeTex})));
    view.terrain.add(new THREE.Mesh(view.epicMistGeo,new THREE.MeshBasicMaterial({map:view.epicMistTex})));
    view.terrain.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({map:view.epicWaterTex})));
    view.objects.add(new THREE.Mesh(new THREE.PlaneGeometry(2,2),new THREE.MeshBasicMaterial({map:view.forestShadowMap})));

    // Prune a hunted deer node via releaseNode()
    const deer=cloneEpicProp('wildlife:deer');
    assert.ok(deer,'deer epic prop clones cleanly');
    deer.userData.entity=999;
    view.releaseNode(deer);
    for(const geo of retained)assert.equal(disposedGeos.has(geo),false,'pruning a deer never disposes shared epic-prop geometry');

    // Transition to Match 2 via attach()
    const sim=new Simulation({mode:'sandbox',map:'highlands',seed:512});
    sim.entities=[];
    view.attach(sim);
    for(const geo of retained)assert.equal(disposedGeos.has(geo),false,'attach() never disposes cached epic-prop GLB geometry');
    for(const geo of [view.epicPlumeGeo,view.epicSmokeGeo,view.epicMistGeo])assert.equal(disposedGeos.has(geo),false,'attach() never disposes cached epic particle geometry');
    for(const tex of [view.forestShadowMap,view.epicWaterTex,view.epicMistTex,view.epicFireTex,view.epicSmokeTex])assert.equal(disposedTexs.has(tex),false,'attach() never disposes cached epic/forest textures');

    // Full renderer teardown DOES release the view-owned cached textures/geos cleanly
    const cachedRefs=[view.forestShadowMap,view.epicWaterTex,view.epicMistTex,view.epicFireTex,view.epicSmokeTex,view.epicPlumeGeo,view.epicSmokeGeo,view.epicMistGeo];
    releaseRenderers(view);
    for(const tex of cachedRefs.slice(0,5))assert.equal(disposedTexs.has(tex),true,'releaseRenderers disposes cached textures');
    for(const geo of cachedRefs.slice(5))assert.equal(disposedGeos.has(geo),true,'releaseRenderers disposes cached geometries');
  }finally{
    if(prevDoc===undefined)delete globalThis.document;else globalThis.document=prevDoc;
    if(prevMM===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=prevMM;
    clearEpicPropsArtwork();
  }
});

test('P0-2: Chapter XVIII supports multi-owner shrine capture and never auto-defeats on shrine timers while Dominion/KOTH still win at 180s',()=>{
  const s=new Simulation({mode:'campaign18',difficulty:'normal',seed:4318});
  s.tickAI=()=>{};
  s.tickCustomAI=()=>{};
  const shrine=s.entities.find(e=>e.kind==='shrine');
  assert.ok(shrine,'campaign18 has the Emerald Temple Shrine');
  // Clear starting units near shrine
  for(const u of s.entities.filter(e=>e.kind==='unit'))if(Math.hypot(u.x-shrine.x,u.z-shrine.z)<24){u.x+=40;}

  // Ally Owner 3 (Admiral Iven) can capture the shrine and share its vision
  const allySoldier=s.addUnit('knight',3,shrine.x+1,shrine.z);
  allySoldier.stance='hold';
  advance(s,20);
  assert.equal(shrine.owner,3,'allied Owner 3 captures the Emerald Temple Shrine');
  s.updateFog();
  assert.equal(s.isVisible(shrine.x,shrine.z),true,'allied shrine grants shared vision');
  allySoldier.hp=0;s.revision++;

  // Enemy Owner 2 (Temple Warden Arak) can recapture the shrine and hold it > 180s without bogus auto-defeat!
  const enemySoldier=s.addUnit('swordsman',2,shrine.x+1,shrine.z);
  enemySoldier.stance='hold';
  advance(s,20);
  assert.equal(shrine.owner,2,'hostile Owner 2 captures the Emerald Temple Shrine');
  advance(s,195);
  assert.equal(s.ended,null,'Chapter XVIII does not auto-defeat after 180s enemy shrine hold');
  assert.ok(s.enemyHold>=180,'enemyHold tracked accurately without triggering Dominion defeat');

  // Meanwhile, actual Dominion mode still triggers victory at 180s cleanly
  const dom=new Simulation({mode:'dominion',seed:512});
  dom.tickAI=()=>{};
  for(const sh of dom.candidatesFor('shrine'))sh.owner=0;
  dom.hold=179.5;
  advance(dom,1);
  assert.equal(dom.ended?.won,true,'Dominion mode still wins at 180s hold');
});

test('P0-3: Act IV & V campaign AIs read and advance their per-kingdom nextAttack timers',()=>{
  for(const mode of ['campaign11','campaign15','campaign19']){
    const sim=new Simulation({mode,difficulty:'normal',seed:4315});
    // Pick an active non-dormant hostile AI kingdom
    const owner=sim.players.findIndex((p,i)=>i>0&&!p.dormant&&sim.hostile(0,i));
    assert.ok(owner>0,`${mode} has active hostile AI`);
    const beforeGlobal=sim.nextAttack;
    sim.tickCustomAI(3.5);
    const state=sim.aiStates[owner];
    assert.ok(state&&Number.isFinite(state.nextAttack),`${mode} initializes aiStates[${owner}].nextAttack`);
    // Simulate attack phase past nextAttack + 55
    state.nextAttack=sim.time-60;
    state.phase='attack';
    sim.nextAttack=999999; // Prove tickAI reads state.nextAttack, NOT frozen sim.nextAttack!
    const tc=sim.owned(owner,'building','towncenter')[0];
    for(let i=0;i<10;i++)sim.addUnit('swordsman',owner,tc.x+8+i*.5,tc.z+8);
    sim.tickAI(owner);
    assert.ok(state.nextAttack>sim.time,`${mode} advances aiStates[${owner}].nextAttack instead of reading frozen sim.nextAttack`);
    assert.equal(sim.nextAttack,999999,`${mode} leaves legacy scalar sim.nextAttack untouched`);
    assert.ok(Number.isFinite(beforeGlobal));
  }
});

test('P0-4: WebGPU structurePalette compiles with zero tangentViewFrame recursion warnings and WebGPU props receive analytic IBL',async()=>{
  const webgpu=await import('three/webgpu');
  const warnings=[];
  const origWarn=console.warn;
  console.warn=(...args)=>{warnings.push(args.map(String).join(' '));};
  try{
    const renderer=new renderNodes.WebGPURenderer({canvas:{width:1280,height:720,style:{},addEventListener(){},removeEventListener(){}}});
    renderer._initialized=true;
    renderer.backend.hasFeature=()=>true;
    renderer.backend.has=()=>true;
    renderer.backend.compatibilityMode=false;
    renderer.backend.device={limits:{maxUniformBufferBindingSize:65536,maxStorageBufferBindingSize:134217728}};

    const tex=new THREE.DataTexture(new Uint8Array([148,128,102,255]),1,1);
    const structMat=new webgpu.MeshStandardNodeMaterial({vertexColors:true,roughness:.9});
    const structU={wood:{value:tex},stone:{value:tex},plaster:{value:tex},roof:{value:tex},woodNormal:{value:tex},stoneNormal:{value:tex},plasterNormal:{value:tex},roofNormal:{value:tex},woodArm:{value:tex},stoneArm:{value:tex},roofArm:{value:tex},normalAvailable:{value:new THREE.Vector3(1,1,1)},armAvailable:{value:new THREE.Vector3(1,1,1)},roofPbr:{value:new THREE.Vector3(1,1,1)},detail:{value:1},night:{value:0},snow:{value:0}};
    renderNodes.structurePalette(structMat,structU);
    const sGeo=new THREE.BoxGeometry(1,1,1),n=sGeo.attributes.position.count;
    sGeo.setAttribute('color',new THREE.BufferAttribute(new Float32Array(n*3).fill(1),3));
    sGeo.setAttribute('structureSurface',new THREE.BufferAttribute(new Float32Array(n*3).fill(2),3));
    sGeo.setAttribute('structureEmission',new THREE.BufferAttribute(new Float32Array(n*3).fill(0),3));
    sGeo.setAttribute('structureNightGlow',new THREE.BufferAttribute(new Float32Array(n).fill(-1),1));
    const sb=new webgpu.WGSLNodeBuilder(new THREE.Mesh(sGeo,structMat),renderer);
    sb.camera=new THREE.PerspectiveCamera();sb.scene=new THREE.Scene();
    sb.build();

    assert.equal(warnings.filter(w=>w.includes('Recursion detected')).length,0,`Zero TSL recursion warnings expected, got: ${warnings.join(' | ')}`);

    // Verify WebGPU standalone prop material receives analytic IBL & wetness via applyAnalyticIblToMaterial
    installNodeRuntime(renderNodes);
    try{
      const propMat=new webgpu.MeshStandardNodeMaterial({color:0xd9b865,metalness:.55,roughness:.42});
      const atm=createAtmosphereUniforms();
      applyAnalyticIblToMaterial(propMat,atm);
      assert.ok(propMat.outputNode,'WebGPU prop material gets analytic IBL outputNode');
      assert.ok(propMat.roughnessNode,'WebGPU prop material gets wetness roughnessNode');
      const pb=new webgpu.WGSLNodeBuilder(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),propMat),renderer);
      pb.camera=new THREE.PerspectiveCamera();pb.scene=new THREE.Scene();
      pb.build();
      assert.ok(pb.fragmentShader.length>200,'WebGPU standalone IBL prop compiles cleanly to WGSL');
      propMat.dispose();
    }finally{installNodeRuntime(null);}
    tex.dispose();structMat.dispose();sGeo.dispose();
  }finally{console.warn=origWarn;}
});

test('P1-1: Multiplayer allows gathering explored resources in fog (blocking unseen enemies) and matches SP tactical vision modifiers',()=>{
  const core=createRoomCore({maxRooms:2});
  try{
    const sentA=[],sentB=[];
    const wsA={readyState:1,send:s=>sentA.push(JSON.parse(s))};
    const wsB={readyState:1,send:s=>sentB.push(JSON.parse(s))};
    const a=core.connect(wsA),b=core.connect(wsB);
    a.message(JSON.stringify({type:'create',name:'Host',options:{mode:'skirmish',map:'highlands',seed:512}}));
    const code=sentA.find(m=>m.type==='session').code;
    b.message(JSON.stringify({type:'join',name:'Guest',code}));
    a.message(JSON.stringify({type:'start'}));
    const room=core.rooms.get(code);
    const sim=room.sim;
    const worker=sim.owned(0,'unit','villager')[0];
    const farGold=sim.addResource('gold',55,55,400);
    const farEnemy=sim.addUnit('spearman',1,55,45);
    assert.equal(sim.canSee(0,farGold),false);
    assert.equal(sim.canSee(0,farEnemy),false);

    // Unexplored resource is still blocked
    worker.order=null;
    a.message(JSON.stringify({type:'action',method:'smartCommand',args:[[worker.id],farGold.id,farGold.x,farGold.z,false,false]}));
    assert.equal(worker.order,null,'unexplored resource cannot be targeted');

    // Mark cell explored (fog of war) — resource gather now works!
    const cell=sim.cell(farGold.x,farGold.z);
    room.explored[0][cell.z*sim.gridSize+cell.x]=1;
    a.message(JSON.stringify({type:'action',method:'smartCommand',args:[[worker.id],farGold.id,farGold.x,farGold.z,false,false]}));
    assert.equal(worker.order?.type,'gather','explored resource in fog accepts gather command');
    assert.equal(worker.order?.target,farGold.id);

    // Unseen enemy in explored fog is STILL strictly blocked!
    const enemyCell=sim.cell(farEnemy.x,farEnemy.z);
    room.explored[0][enemyCell.z*sim.gridSize+enemyCell.x]=1;
    const prevOrder=worker.order;
    a.message(JSON.stringify({type:'action',method:'smartCommand',args:[[worker.id],farEnemy.id,farEnemy.x,farEnemy.z,false,false]}));
    assert.equal(worker.order,prevOrder,'unseen enemy unit in explored fog stays blocked');
  }finally{core.close();}

  // SP/MP vision parity on tactical biomes (woodland -2 vs tundra +1)
  const visCount=map=>{
    const s=new Simulation({mode:'sandbox',map,seed:512});
    s.entities=s.entities.filter(e=>e.owner!==0);
    s.addUnit('scout',0,0,0);
    const exp=new Uint8Array(s.gridSize**2);
    const vis=visibilityFor(s,0,exp);
    return vis.reduce((sum,v)=>sum+v,0);
  };
  assert.ok(visCount('woodland')<visCount('tundra'),'visibilityFor applies woodland/tundra biome vision modifiers');

  const woodSim=new Simulation({mode:'sandbox',map:'woodland',seed:512});
  woodSim.entities=woodSim.entities.filter(e=>e.owner!==0);
  woodSim.addUnit('scout',0,0,0);
  // Scout base vision 24, woodland -2 -> 22; target at distance 23 (r=0.5) should NOT be visible
  assert.equal(woodSim.canSee(0,{x:23,z:0,r:.5,kind:'unit',owner:1}),false,'canSee honors woodland -2 sight modifier');
});

test('P1-2: Jade Empire fights in Chapter XIX (all 5 civilizations present) and Custom Battle presets cycle all 5 factions',()=>{
  const sim=new Simulation({mode:'campaign19',faction:'alder',difficulty:'normal',seed:4319});
  const factions=new Set(sim.players.map(p=>p.faction));
  for(const f of ['alder','sun','raven','iron','jade'])assert.ok(factions.has(f),`campaign19 includes ${f}`);
  assert.equal(sim.players[5].faction,'jade');
  assert.match(sim.players[5].name,/Dragon Marshal Lin/);
  assert.ok(sim.owned(5,'unit','chukonu').length>0,'Jade ally fields Repeating Crossbowmen');
  assert.ok(sim.owned(5,'unit','firelancer').length>0,'Jade ally fields Fire Lancers');

  const preset4v4=battlePreset('4v4');
  const presetFactions=new Set(preset4v4.map(s=>s.faction));
  for(const f of ['alder','sun','raven','iron','jade'])assert.ok(presetFactions.has(f),`battlePreset('4v4') includes ${f}`);
});

test('P1-3 & P1-4: Expansion units have proper LOD heights, no duplicate far LOD, trebuchet clearances, and accurate armor tiers',async()=>{
  assert.equal(unitScreenHeight('trebuchet'),5);
  assert.equal(unitScreenHeight('firelancer'),4);
  assert.equal(unitScreenHeight('fishingboat'),4);
  for(const h of ['hero_alder','hero_sun','hero_raven','hero_iron','hero_jade'])assert.equal(unitScreenHeight(h),4);

  assert.equal(bridgeUnitClearance({type:'trebuchet',r:1.1}),3.3);
  assert.equal(landingClearance({type:'trebuchet',r:1.1}),3.3);
  assert.equal(landingGroundClearance({type:'trebuchet',r:1.1}),2.1);

  const sim=new Simulation({mode:'sandbox',seed:512});
  assert.equal(entityArmorTier(sim,{kind:'building',type:'bombard',owner:0,progress:1}),3,'Bombard Tower is armor tier 3');
  assert.equal(entityArmorTier(sim,{kind:'building',type:'wall',owner:0,progress:1}),2,'Base wall is armor tier 2');
  sim.players[0].tech.fortification=1;
  assert.equal(entityArmorTier(sim,{kind:'building',type:'wall',owner:0,progress:1}),2,'Masonry (fortification) alone does not inflate wall armor tier');
  sim.players[0].tech.fortifiedWall=1;
  assert.equal(entityArmorTier(sim,{kind:'building',type:'wall',owner:0,progress:1}),3,'Fortified Stone Walls tech upgrades wall armor tier to 3');

  // Expansion unit with jade-heroes template reports hasDistinctFarUnit === false
  const jBytes=fs.readFileSync(new URL('../src/assets3d/frontier-jade-heroes.glb',import.meta.url));
  const jGltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(jBytes.buffer.slice(jBytes.byteOffset,jBytes.byteOffset+jBytes.byteLength),'');
  registerJadeHeroesArtwork(jGltf.scene);
  try{
    const fakeFar={detail:'far',templates:new Map()};
    assert.equal(hasDistinctFarUnit({type:'trebuchet'},fakeFar),false,'trebuchet skips duplicate full-poly far batch');
    assert.equal(hasDistinctFarUnit({type:'hero_jade'},fakeFar),false,'hero_jade skips duplicate full-poly far batch');
    assert.equal(hasDistinctFarUnit({type:'archer'},fakeFar),true,'core archer still uses decimated far batch');
  }finally{clearJadeHeroesArtwork();}
});

test('P1-5: WorldView.mergeModel preserves articulated deerHead pivot meshes for grazing animation',()=>{
  const view=Object.create(WorldView.prototype);
  view.materials={shadow:new THREE.MeshBasicMaterial()};
  const group=new THREE.Group();
  const mat=new THREE.MeshStandardMaterial();
  const bodyA=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),mat);
  const bodyB=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),mat);
  const headPivot=new THREE.Group();
  headPivot.userData.deerHead=true;
  const headMesh=new THREE.Mesh(new THREE.BoxGeometry(.4,.4,.4),mat);
  headPivot.add(headMesh);
  group.add(bodyA,bodyB,headPivot);

  view.mergeModel(group);
  assert.equal(headPivot.children.length,1,'deerHead pivot keeps its child mesh after mergeModel');
  assert.equal(headPivot.children[0],headMesh);
  assert.equal(group.children.includes(headPivot),true,'deerHead pivot remains in scene hierarchy');
  // Two body meshes merged into one
  const topMeshes=group.children.filter(c=>c.isMesh);
  assert.equal(topMeshes.length,1,'non-head body meshes still merge cleanly');
});

test('P1-6: Weather mute zeroes windGain, Wonder alerts do not replay on save restore, and AI scouts scale on 320x320 maps',()=>{
  // Weather audio mute
  class MockAudio{
    constructor(settings){this.settings=settings;this.context={currentTime:1,createBufferSource:()=>({connect(){},start(){}}),createBiquadFilter:()=>({frequency:{value:0},connect(){}}),createGain:()=>({gain:{value:0,setTargetAtTime(v){this.last=v;}},connect(){}})};this.noise={};this.master={};this.windGain={gain:{last:null,setTargetAtTime(v){this.last=v;}}};}
    impact(){}tone(){}
  }
  installWeatherAudio(MockAudio);
  const a=new MockAudio({volume:.8,music:true,weatherSounds:false});
  a.weather({type:'rain',amount:.6,cloud:.8},true);
  assert.equal(a.windGain.gain.last,0,'weatherSounds=false zeroes windGain even when music is enabled');

  // Wonder alert persistence across save/load
  const sim=new Simulation({mode:'sandbox',faction:'alder',seed:512});
  sim.players[0].age=3;
  const tc=sim.owned(0,'building','towncenter')[0];
  sim.addBuilding('wonder',0,tc.x+16,tc.z,true);
  const events=[];
  sim.on(e=>{if(e.type==='wonder-completed'||e.type==='wonder-started')events.push(e);});
  advance(sim,1.5);
  assert.equal(events.filter(e=>e.type==='wonder-completed').length,1,'Wonder completion announces once');

  const saved=JSON.parse(JSON.stringify(sim.serialize()));
  const restored=Simulation.restore(saved);
  const replayEvents=[];
  restored.on(e=>{if(e.type==='wonder-completed'||e.type==='wonder-started')replayEvents.push(e);});
  advance(restored,2);
  assert.equal(replayEvents.length,0,'Restoring a saved Wonder never re-fires wonder-completed');

  // Legacy save without announcedWonders also stays silent
  delete saved.announcedWonders;
  const legacyRestored=Simulation.restore(saved);
  const legacyEvents=[];
  legacyRestored.on(e=>{if(e.type==='wonder-completed'||e.type==='wonder-started')legacyEvents.push(e);});
  advance(legacyRestored,2);
  assert.equal(legacyEvents.length,0,'Legacy save without announcedWonders does not replay stale Wonder completion');

  // Large 320x320 1v1 AI scout waypoints scale beyond old [-62, 55] box
  const big=new Simulation({mode:'skirmish',map:'highlands',worldSize:320,seed:512});
  const tc1=big.owned(1,'building','towncenter')[0];
  const scout=big.owned(1,'unit','scout')[0]||big.addUnit('scout',1,tc1.x+6,tc1.z);
  scout.order=null;
  big.aiClock=99;
  big.tickAI();
  // Advance a couple decisions so scout picks a non-origin scaled waypoint
  for(let i=0;i<3;i++){scout.order=null;big.tickAI();}
  assert.ok(Math.hypot(scout.order.x,scout.order.z)>70,`320x320 1v1 AI scout ranges outward (got ${scout.order.x},${scout.order.z})`);
});

test('P1-7 & P1-9: Atlas Direct-Entry badge, graphics-status non-overlap, WCAG viewport, limestonevale profiles, and visual-qa selectors',()=>{
  const atlasHtml=campaignMapMarkup({progress:{},selectedId:'campaign15',actFilter:'all',freeSelect:false});
  assert.match(atlasHtml,/class="brief-badge direct-entry">Open Act<\/span>/,'Chapter XV displays the open-act badge');
  assert.match(atlasHtml,/data-atlas-launch="campaign15"/,'Chapter XV stays directly launchable');

  const phoneCss=readText('src/phone-hud.css');
  assert.match(phoneCss,/\.graphics-status\{[^}]*right:/,'graphics-status sits top-right away from centered war-comms banner');

  const html=readText('index.html');
  assert.doesNotMatch(html,/user-scalable=no|maximum-scale=1/i,'index.html allows user pinch-zoom (WCAG 1.4.4)');

  assert.ok(BIOME_PROFILES[LIMESTONE_VALE]&&BIOME_PROFILES[LEGACY_VALE],'Limestone Vale registered in BIOME_PROFILES');
  assert.ok(TREE_PALETTES[LIMESTONE_VALE]&&TREE_PALETTES[LEGACY_VALE],'Limestone Vale registered in TREE_PALETTES');
  assert.ok(biomeProfile(LIMESTONE_VALE).cliffs>0);
  assert.notEqual(treePalette(LIMESTONE_VALE).leaf,treePalette('highlands').leaf);

  const qa=readText('scripts/visual-qa.mjs');
  assert.doesNotMatch(qa,/Begin your reign/,'visual-qa.mjs no longer clicks removed menu button');
  assert.match(qa,/skirmish-hub/,'visual-qa.mjs launches through current Skirmish Hub');
});

test('P1-8: HTTP server enforces GET/HEAD (405), emits security headers, and WS server rate-limits per-IP upgrades',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'frontier-sec-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.mkdirSync(path.join(root,'assets'));
  const buildId='1792788311104';
  fs.writeFileSync(path.join(root,'index.html'),`<html><head><meta name="frontier-build" content="${buildId}"><script type="module" src="/assets/index-sec.js"></script></head></html>`);
  fs.writeFileSync(path.join(root,'assets/index-sec.js'),'console.log(1);');
  fs.writeFileSync(path.join(root,'version.json'),JSON.stringify({buildId,version:'2.6.1'}));
  writeReleaseManifest(root,{buildId,version:'2.6.1',files:['/index.html','/assets/index-sec.js','/version.json']});

  const app=createGameServer({root,environment:{},roomOptions:{maxConnectionsPerIp:2,maxUpgradesPerMinute:10}});
  await new Promise(resolve=>app.server.listen(0,'127.0.0.1',resolve));
  const sockets=new Set();
  app.server.on('connection',s=>{sockets.add(s);s.on('close',()=>sockets.delete(s));});
  t.after(async()=>{for(const s of sockets)s.destroy();app.rooms?.close();await new Promise(resolve=>app.server.close(resolve));});
  const base=`http://127.0.0.1:${app.server.address().port}`;

  // 405 Method Not Allowed on POST & DELETE
  for(const method of ['POST','DELETE','PUT']){
    const res=await fetch(base+'/',{method});
    assert.equal(res.status,405,`${method} rejected with 405`);
    assert.equal(res.headers.get('allow'),'GET, HEAD');
    assert.equal(res.headers.get('x-content-type-options'),'nosniff');
  }

  // Security headers present on index, /health, and 404
  for(const url of ['/','/health','/missing-file']){
    const res=await fetch(base+url);
    assert.equal(res.headers.get('x-content-type-options'),'nosniff',`${url} sets X-Content-Type-Options`);
    assert.equal(res.headers.get('x-frame-options'),'DENY',`${url} sets X-Frame-Options`);
    assert.equal(res.headers.get('referrer-policy'),'strict-origin-when-cross-origin',`${url} sets Referrer-Policy`);
    assert.match(res.headers.get('content-security-policy')||'',/default-src 'self'/,`${url} sets CSP`);
  }

  // Per-IP concurrent WebSocket cap rejects 3rd simultaneous socket
  const openWs=()=>new Promise((resolve,reject)=>{
    const ws=new WebSocket(base.replace('http:','ws:')+'/socket');
    ws.once('open',()=>resolve(ws));
    ws.once('error',err=>reject(err));
  });
  const ws1=await openWs(),ws2=await openWs();
  t.after(()=>{ws1.terminate();ws2.terminate();});
  await assert.rejects(()=>openWs(),/429|Unexpected server response/,'3rd concurrent socket from same IP rejected with 429');

  // Separate server testing upgrade rate window
  const s2=http.createServer(),r2=attachRooms(s2,{maxConnectionsPerIp:10,maxUpgradesPerMinute:4});
  await new Promise(resolve=>s2.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{r2.close();await new Promise(resolve=>s2.close(resolve));});
  const wsUrl=`ws://127.0.0.1:${s2.address().port}/socket`;
  const opened=[];
  for(let i=0;i<4;i++){
    const ws=await new Promise((res,rej)=>{const c=new WebSocket(wsUrl);c.once('open',()=>res(c));c.once('error',rej);});
    opened.push(ws);
    ws.close();
  }
  await assert.rejects(()=>new Promise((res,rej)=>{const c=new WebSocket(wsUrl);c.once('open',()=>res(c));c.once('error',rej);}),/429|Unexpected server response/,'5th upgrade in 1 minute rejected with 429');
  for(const ws of opened)ws.terminate();
});
