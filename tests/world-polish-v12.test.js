import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Simulation} from '../src/simulation.js';
import {WORLD_POLISH_RULES_VERSION} from '../src/replay.js';
import {visibilityFor,battlePreset} from '../src/custom-battle.js';
import {Landscape,animateWater} from '../src/landscape.js';
import {TerrainDetails} from '../src/terrain-details.js';
import {releaseRenderers} from '../src/render-lifecycle.js';
import {drawBattlePreviewCanvas} from '../src/map-preview.js';
import {customMapTerrain} from '../src/sim-worker-protocol.js';
import {resolveUnitClip,registerSkeletalRigs,clearSkeletalRigs,sampleUnitSkeletalRotation} from '../src/skeletal-skinning.js';
import {registerAuthoredAssets,clearAuthoredAssets,authoredBuilding} from '../src/authored-assets.js';
import {registerEarlyAgeArtwork,clearEarlyAgeArtwork} from '../src/early-ages-art.js';
import {registerIronholdArtwork,clearIronholdArtwork} from '../src/ironhold-art.js';
import {registerJadeHeroesArtwork,clearJadeHeroesArtwork} from '../src/jade-heroes-art.js';

async function loadGlb(relPath){
  const buf=fs.readFileSync(new URL(relPath,import.meta.url));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'');
}

test('TerrainDetails.dispose releases InstancedMesh GPU buffers and releaseRenderers disposes terrainDetails',()=>{
  const sim=new Simulation({map:'waterfallgorge',mode:'skirmish',seed:2026});
  const land=new Landscape(sim.options.seed,sim.options.map,{worldSize:sim.worldSize,flatten:sim.spawnPositions});
  const terrain=new THREE.Group();
  const view={
    sim,
    landscape:land,
    terrain,
    target:new THREE.Vector3(),
    zoom:40,
    clock:0,
    settings:{quality:'medium',reduceFoliage:false},
    materials:{rock:new THREE.MeshStandardMaterial({color:0x888888})},
  };
  const details=new TerrainDetails(view);
  const instanced=[];
  terrain.traverse(child=>{if(child.isInstancedMesh)instanced.push(child);});
  assert.ok(instanced.length>=2,'TerrainDetails adds multiple InstancedMeshes');
  const disposed=new Set();
  for(const mesh of instanced){
    const orig=mesh.dispose.bind(mesh);
    mesh.dispose=()=>{disposed.add(mesh);orig();};
  }
  details.dispose();
  assert.equal(disposed.size,instanced.length,'every InstancedMesh.dispose() is invoked to free GPU buffers');
  assert.equal(terrain.children.length,0,'all TerrainDetails meshes are detached from terrain group');
  assert.doesNotThrow(()=>details.dispose(),'second TerrainDetails.dispose() is idempotent');
  view.materials.rock.dispose();

  let cleaned=0;
  const lifecycleView={
    terrainDetails:{dispose(){cleaned++;}},
    renderer:{dispose(){}},
  };
  assert.equal(releaseRenderers(lifecycleView),true);
  assert.equal(cleaned,1,'releaseRenderers disposes terrainDetails');
  assert.equal(lifecycleView.terrainDetails,null,'releaseRenderers clears terrainDetails reference');
});

test('singleplayer updateFog matches canSee and visibilityFor under WORLD_POLISH_RULES_VERSION while keeping legacy replays intact',()=>{
  for(const map of ['highlands','volcanic','emberroad']){
    const sim=new Simulation({map,mode:'skirmish',seed:2026});
    assert.ok(sim.simulationRules>=WORLD_POLISH_RULES_VERSION);
    for(const e of sim.entities){
      if(e.owner===0&&(e.kind==='unit'||e.kind==='building'))e.hp=0;
    }
    sim.revision++;
    const spots=[{x:-34,z:-28},{x:26,z:30},{x:-18,z:32}];
    for(const p of spots){
      if(!sim.isWater(p.x,p.z))sim.addUnit('scout',0,p.x,p.z);
    }
    sim.updateFog();
    const explored=new Uint8Array(sim.gridSize*sim.gridSize);
    const vis=visibilityFor(sim,0,explored,false);
    assert.deepEqual(sim.visible,vis,`${map}: singleplayer updateFog matches visibilityFor exactly`);
    for(const u of sim.candidatesFor('unit')){
      if(u.owner!==0||u.hp<=0)continue;
      const inside={x:u.x+10,z:u.z,r:0.1,kind:'unit',owner:1};
      assert.equal(sim.isVisible(inside.x,inside.z),sim.canSee(0,inside),`${map}: inner point visible parity`);
    }
  }

  // Legacy replay rules (< WORLD_POLISH_RULES_VERSION) must preserve legacy originHeight vision
  const legacy=new Simulation({map:'highlands',mode:'skirmish',seed:2026,simulationRules:WORLD_POLISH_RULES_VERSION-1});
  legacy.updateFog();
  const explored=new Uint8Array(legacy.gridSize*legacy.gridSize);
  assert.deepEqual(legacy.visible,visibilityFor(legacy,0,explored,false),'legacy simulationRules preserves fog vs visibilityFor parity');
});

test('animateWater advances glacial ice floes proportionally to dt and realm-3d forwards dt',()=>{
  const mesh=new THREE.Mesh();
  const makeView=()=>({
    clock:1.5,
    scene:{},
    materials:{water:{}},
    settings:{reducedMotion:false,quality:'medium'},
    frontierFeatures:{
      waterTex:null,
      mistNodes:[],
      flames:[],
      smokes:[],
      iceFloes:[{
        mesh,
        z:0,
        speed:2.0,
        minZ:-40,
        maxZ:40,
        offset:0,
        phase:0,
        channel:{center:0,frequency:0.05,bend:4},
        spans:[],
      }],
    },
  });
  const vSlow=makeView(),vFast=makeView(),vZero=makeView();
  animateWater(vSlow,0.02);
  animateWater(vFast,0.05);
  animateWater(vZero,0);
  assert.ok(Math.abs(vZero.frontierFeatures.iceFloes[0].z-0)<1e-9,'dt=0 keeps ice floe stationary');
  assert.ok(Math.abs(vSlow.frontierFeatures.iceFloes[0].z-0.04)<1e-6,'dt=0.02 advances by speed*0.02');
  assert.ok(Math.abs(vFast.frontierFeatures.iceFloes[0].z-0.10)<1e-6,'dt=0.05 advances by speed*0.05');

  const realmSrc=fs.readFileSync(new URL('../src/realm-3d.js',import.meta.url),'utf8');
  assert.match(realmSrc,/animateWater\(this,dt\)/,'realm-3d render passes frame dt to animateWater');
});

test('regional building heights and Ironhold mine rails have zero duplicates and proper Castle Age scaling',async()=>{
  const [lowGlb,earlyGlb,ironGlb,jadeGlb]=await Promise.all([
    loadGlb('../src/assets3d/frontier-low.glb'),
    loadGlb('../src/assets3d/frontier-early-ages.glb'),
    loadGlb('../src/assets3d/frontier-ironhold.glb'),
    loadGlb('../src/assets3d/frontier-jade-heroes.glb'),
  ]);
  registerAuthoredAssets(lowGlb,'low');
  registerEarlyAgeArtwork(earlyGlb.scene);
  registerIronholdArtwork(ironGlb.scene);
  registerJadeHeroesArtwork(jadeGlb.scene);
  try{
    const makeView=(faction,age)=>{
      const mat=()=>new THREE.MeshStandardMaterial();
      const cache=new Map();
      const materials=new Proxy({},{get:(_,k)=>{if(!cache.has(k))cache.set(k,mat());return cache.get(k);}});
      return {
        sim:{
          players:[{faction,age,tech:{}}],
          isWater:()=>false,
          worldSize:160,
          halfWorld:80,
          entities:[],
        },
        teamMaterials:[mat(),mat()],
        roofMaterials:[mat(),mat()],
        materials,
        geo:{
          box:new THREE.BoxGeometry(1,1,1),
          cylinder:new THREE.CylinderGeometry(.5,.5,1,8),
          cloth3d:new THREE.PlaneGeometry(1,1),
        },
        settings:{quality:'low'},
      };
    };
    const topY=root=>{root.updateMatrixWorld(true);return new THREE.Box3().setFromObject(root).max.y;};

    // 1. Ironhold Castle Mine must not duplicate baked GLB rails/wheels with procedural meshes
    const ironView=makeView('iron',2);
    const ironMine=authoredBuilding(ironView,{id:1,kind:'building',type:'mine',owner:0,x:0,z:0,r:2.6});
    let procCylinders=0,procRailBoxes=0;
    ironMine.traverse(n=>{
      if(!n.isMesh)return;
      if(n.geometry===ironView.geo.cylinder)procCylinders++;
      if(n.geometry===ironView.geo.box&&!n.userData.foundation&&Math.abs(n.position.y-0.047)<0.02)procRailBoxes++;
    });
    assert.equal(procCylinders,0,'Ironhold Castle Mine spawns zero duplicate procedural wheel cylinders');
    assert.equal(procRailBoxes,0,'Ironhold Castle Mine spawns zero duplicate procedural rail boxes');

    // 2. Jade Dock grows cleanly from Feudal to Castle while keeping its oriented water jetty
    const jadeFeudalDock=authoredBuilding(makeView('jade',1),{id:2,kind:'building',type:'dock',owner:0,x:0,z:0,r:3.2});
    const jadeCastleDock=authoredBuilding(makeView('jade',2),{id:3,kind:'building',type:'dock',owner:0,x:0,z:0,r:3.2});
    assert.ok(jadeCastleDock.scale.y>1.05,`Jade Castle Dock matches Feudal height (scaleY=${jadeCastleDock.scale.y.toFixed(3)})`);
    assert.ok(topY(jadeCastleDock)>=topY(jadeFeudalDock)-0.05,'Jade Castle Dock stands at least as tall as Feudal Jade Dock');
    let hasJetty=false;
    jadeCastleDock.traverse(n=>{if(n.userData.dockPier&&n.name==='Water-facing Jade jetty')hasJetty=true;});
    assert.equal(hasJetty,true,'Jade Castle Dock retains its water-facing jetty');

    // 3. Jade Monastery scales cleanly with its 1.4 cap instead of staying unscaled at 7.85m
    const jadeMonastery=authoredBuilding(makeView('jade',2),{id:4,kind:'building',type:'monastery',owner:0,x:0,z:0,r:3.2});
    assert.ok(jadeMonastery.scale.y>1.25&&jadeMonastery.scale.y<=1.4,`Jade Monastery scales cleanly (scaleY=${jadeMonastery.scale.y.toFixed(3)})`);
    assert.ok(topY(jadeMonastery)>=10.0,`Jade Monastery reaches landmark height (${topY(jadeMonastery).toFixed(2)}m)`);

    // 4. Alder and Raven Castle Mines must not double-scale root.scale.y on top of applyArchitectureAge
    for(const faction of ['alder','raven']){
      const mine=authoredBuilding(makeView(faction,2),{id:5,kind:'building',type:'mine',owner:0,x:0,z:0,r:2.6});
      assert.ok(mine.scale.y<=1.32,`${faction} Castle Mine avoids double vertical scaling (scaleY=${mine.scale.y.toFixed(3)})`);
    }
  }finally{
    clearJadeHeroesArtwork();
    clearIronholdArtwork();
    clearEarlyAgeArtwork();
    clearAuthoredAssets();
  }
});

test('drawBattlePreviewCanvas renders walls, gates, food, fish, shrines, and relics with zero extra strokes',()=>{
  const options={mode:'custom',map:'bastion',mapSize:'spacious',seed:512,slots:battlePreset('2v2'),victory:'relic'};
  const detail=customMapTerrain(options);
  assert.ok(detail.walls.length>0,'bastion detail includes starting walls and gates');
  assert.ok(detail.food.length>0,'bastion detail includes food nodes');
  const syntheticDetail={
    ...detail,
    food:[...detail.food,{type:'food',x:12,z:-12,r:1.5,water:true}],
    shrines:[{x:0,z:0,r:2.5}],
    relics:[{x:20,z:20,r:1.0}],
    walls:[...detail.walls,{type:'gate',x:-15,z:-15,r:2.2,wallAngle:0.5}],
  };
  const filledStyles=new Set();
  let strokeCalls=0;
  const ctx={
    fillStyle:'',strokeStyle:'',lineWidth:0,
    fillRect(){filledStyles.add(this.fillStyle);},
    beginPath(){},moveTo(){},lineTo(){},arc(){},closePath(){},
    fill(){filledStyles.add(this.fillStyle);},
    stroke(){strokeCalls++;},
  };
  drawBattlePreviewCanvas(ctx,{map:options.map,worldSize:240,seed:options.seed,size:260,detail:syntheticDetail});
  assert.equal(strokeCalls,0,'detailed custom map preview uses zero strokes');
  for(const [label,color] of [
    ['walls','#c8c1b0'],
    ['gates','#f3e6c2'],
    ['berries','#b57960'],
    ['fish','#c5dee2'],
    ['shrines','#e8d69c'],
    ['relics','#ffe268'],
  ]){
    assert.ok(filledStyles.has(color),`detailed preview renders ${label} (${color})`);
  }
});

test('skeletal resolveUnitClip handles lowercase attackmove and prevents ranged/siege melee lunge clips',async()=>{
  assert.equal(resolveUnitClip({type:'swordsman',moving:true,hp:60,order:{type:'attackmove'}},null),'charge');
  assert.equal(resolveUnitClip({type:'spearman',moving:true,hp:55,lastCombatTargetId:77},null),'charge');
  assert.equal(resolveUnitClip({type:'swordsman',moving:false,hp:60,cooldown:0.6,order:{type:'attack'}},null),'attack');
  assert.equal(resolveUnitClip({type:'swordsman',moving:false,hp:60,cooldown:0.6,lastCombatTargetId:77},null),'attack');
  assert.equal(resolveUnitClip({type:'archer',moving:false,hp:45,cooldown:0.6,order:{type:'attack'}},null),'idle');
  assert.equal(resolveUnitClip({type:'skirmisher',moving:false,hp:45,cooldown:0.6,order:{type:'attack'}},null),'idle');
  assert.equal(resolveUnitClip({type:'chukonu',moving:false,hp:45,cooldown:0.6,order:{type:'attack'}},null),'idle');
  assert.equal(resolveUnitClip({type:'catapult',moving:false,hp:120,cooldown:1.0,order:{type:'attack'}},null),'idle');

  const rigGlb=await loadGlb('../src/assets3d/frontier-skeletal-rigs.glb');
  registerSkeletalRigs(rigGlb);
  try{
    const outEarly={x:0,y:0,z:0},outLate={x:0,y:0,z:0};
    const joint={type:'arm',side:1,pivot:[0.4,1.4,0]};
    assert.equal(sampleUnitSkeletalRotation({clock:0},joint,{id:1,type:'swordsman',moving:false,hp:60,cooldown:0.9,order:{type:'attack'}},outEarly),true);
    assert.equal(sampleUnitSkeletalRotation({clock:0},joint,{id:1,type:'swordsman',moving:false,hp:60,cooldown:0.2,order:{type:'attack'}},outLate),true);
    const delta=Math.hypot(outEarly.x-outLate.x,outEarly.y-outLate.y,outEarly.z-outLate.z);
    assert.ok(delta>0.05,'attack clip phase advances with unit cooldown even at fixed view.clock');
  }finally{
    clearSkeletalRigs();
  }
});
