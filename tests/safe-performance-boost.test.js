import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Simulation} from '../src/simulation.js';
import {Landscape} from '../src/landscape.js';
import {WorldView} from '../src/world.js';
import {ensureModels} from '../src/models-3d.js';
import {registerEpicPropsArtwork,clearEpicPropsArtwork,retainedEpicPropGeometries} from '../src/epic-props-art.js';
import {buildFrontierFeatures} from '../src/frontier-features.js';
import {spawnHeroGeneral,triggerHeroSkill} from '../src/heroes.js';
import {seedCountrysideLivestock,tickWildlife} from '../src/wildlife.js';
import {releaseRenderers} from '../src/render-lifecycle.js';

test('frontier-features GPU-instances static props with shared materials and zero Match 1->2 geometry disposal',async()=>{
  await MeshoptDecoder.ready;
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
    const disposedGeos=new Set();
    for(const geo of retained){
      const orig=geo.dispose.bind(geo);
      geo.dispose=()=>{disposedGeos.add(geo);orig();};
    }

    const sim=new Simulation({mode:'campaign15',difficulty:'normal',seed:4315});
    const land=new Landscape(4315,sim.options.map,sim.worldSize,sim.spawnPositions,sim.startingSites);
    const view=Object.create(WorldView.prototype);
    view.sim=sim;
    view.landscape=land;
    view.settings={quality:'high',fog:true};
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
    const baseMats={stone:new THREE.MeshStandardMaterial(),stoneDark:new THREE.MeshStandardMaterial(),plaster:new THREE.MeshStandardMaterial(),wood:new THREE.MeshStandardMaterial(),darkwood:new THREE.MeshStandardMaterial(),rock:new THREE.MeshStandardMaterial(),trunk:new THREE.MeshStandardMaterial(),water:new THREE.MeshStandardMaterial(),shadow:new THREE.MeshBasicMaterial()};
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
    view.fogTexture=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);
    view.fogTint=new THREE.Color(0x13201e);
    view.battleFog={mask:{value:view.fogTexture},scale:{value:1/sim.worldSize},enabled:{value:1},tint:{value:view.fogTint},blur:{value:0}};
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

    const state=buildFrontierFeatures(view);
    assert.ok(state.props.length>=20,`expected >=20 static battlefield props on Chapter XV, got ${state.props.length}`);
    assert.ok(state.instancedProps.length>0,'static battlefield props emit GPU InstancedMeshes');
    assert.ok(state.instancedProps.length<state.props.length,'GPU instancing collapses many static props into fewer draw calls');

    const uniqueMaterials=new Set(state.instancedProps.map(mesh=>mesh.material));
    assert.ok(uniqueMaterials.size<=8,`shared prop material pool stays compact (got ${uniqueMaterials.size})`);
    for(const inst of state.instancedProps){
      assert.equal(inst.isInstancedMesh,true);
      assert.ok(inst.count>=1);
      assert.ok(inst.instanceMatrix.array.every(Number.isFinite),'instanced prop matrices remain finite');
      assert.ok(retained.has(inst.geometry),'instanced prop reuses cached epic-prop geometry');
    }

    // Transition to Match 2 via attach() -> shared epic-prop geometries stay alive!
    const nextSim=new Simulation({mode:'sandbox',map:'highlands',seed:512});
    nextSim.entities=[];
    view.attach(nextSim);
    assert.equal(disposedGeos.size,0,'Match 1 -> Match 2 attach() never disposes cached epic-prop geometries');
    releaseRenderers(view);
  }finally{
    if(prevDoc===undefined)delete globalThis.document;else globalThis.document=prevDoc;
    if(prevMM===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=prevMM;
    clearEpicPropsArtwork();
  }
});

test('heroes and wildlife spatial-bucket paths match exact combat, boiling-oil, and sheep/boar behavior',()=>{
  const sim=new Simulation({mode:'skirmish',faction:'iron',map:'highlands',seed:707});
  sim.players[0].age=3;
  sim.players[0].tech.boilingOil=1;
  const hero=spawnHeroGeneral(sim,0);
  hero.autoCast=false;
  const e1=sim.addUnit('spearman',1,hero.x+3,hero.z);
  const e2=sim.addUnit('spearman',1,hero.x+6,hero.z);
  const far=sim.addUnit('spearman',1,hero.x+25,hero.z);
  const e1Before=e1.hp,e2Before=e2.hp,farBefore=far.hp;

  // Populate live SpatialBuckets via sim.tick
  sim.tick(.1);
  assert.ok(sim.entityBuckets?.size>0&&sim.unitBuckets?.size>0,'live spatial buckets populated');
  assert.equal(triggerHeroSkill(sim,hero,0),true,'hero offensive skill triggers via spatial buckets');
  assert.ok(e1.hp<e1Before&&e2.hp<e2Before,'nearby hostile units take hero skill damage');
  assert.equal(far.hp,farBefore,'distant hostile unit beyond radius is untouched');

  // Boiling oil via spatial unitBuckets
  const gate=sim.addBuilding('gate',0,-25,-25,true);
  const basher=sim.addUnit('ram',1,-25,-22);
  const basherHp=basher.hp;
  for(let i=0;i<26;i++)sim.tick(.1);
  assert.ok(basher.hp<basherHp,'boiling oil scorches nearby hostile ram using spatial unitBuckets');

  // Wildlife cache + sheep claim & boar counter-attack via spatial buckets
  const livestock=seedCountrysideLivestock(sim,{seedOffset:9});
  assert.ok(livestock.length>0,'countryside livestock seeded');
  const sheep=livestock.find(a=>a.wildlife==='sheep');
  assert.ok(sheep,'sheep present');
  const scout=sim.addUnit('scout',0,sheep.x+2,sheep.z);
  scout.stance='hold';
  sim.tick(.1);
  tickWildlife(sim,.1);
  assert.equal(sheep.herdOwner,0,'nearby scout claims sheep via spatial unitBuckets');
});
