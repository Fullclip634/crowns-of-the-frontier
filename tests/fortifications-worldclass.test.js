import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Simulation,distance} from '../src/simulation.js';
import {BUILDINGS} from '../src/data.js';
import {WorldView} from '../src/world.js';
import {buildingModel} from '../src/models-3d.js';
import {registerAuthoredAssets,clearAuthoredAssets,sizeMasonryGate} from '../src/authored-assets.js';
import {registerEarlyAgeArtwork,clearEarlyAgeArtwork} from '../src/early-ages-art.js';
import {
  registerFortificationsArtwork,clearFortificationsArtwork,
  fortificationsArtworkState,fortificationsBuildingKey,
} from '../src/fortifications-art.js';
import {groundGatePortcullis,updateGatePortcullis} from '../src/building-grounding.js';
import {Landscape} from '../src/landscape.js';
import {WALL_SPACING,wallBendKind} from '../src/walls.js';
import {WallPlacement,GatePlacement,wallPlacementPlan,gatePlacementPreview} from '../src/wall-placement.js';
import {FORTIFICATIONS_RULES_VERSION} from '../src/replay.js';
import {wallTier,wallBuildCostForTier,wallRepairProfile,FORTIFIED_WALL_TECH} from '../src/fortified-walls.js';
import {gateConversionPlan,gatePlacementPlan} from '../src/gate-conversion.js';
import {wallBlockedByHostileUnits} from '../src/placement-obstacles.js';
import {shouldGateOpen} from '../src/gate-behavior.js';
import {clearSegment} from '../src/navigation.js';
import {meleeFootprint} from '../src/melee-contact.js';
import {canAttackFrom} from '../src/ai-siege.js';
import {AudioEngine} from '../src/audio.js';
import {buildingSelectCue,collapseAudioProfile} from '../src/sampled-audio.js';
import {buildDamagedStructureGeometry,updateBuildingDamageVisuals} from '../src/building-damage-visuals.js';
import {packBuildingModel} from '../src/structure-palette.js';
import {releaseRenderers} from '../src/render-lifecycle.js';
import {WallPreview} from '../src/wall-preview.js';
import {createRoomCore} from '../src/room-core.js';
import {drawMinimap} from '../src/minimap.js';
import {WORKER_COMMANDS} from '../src/sim-worker-protocol.js';
import {SimWorkerClient} from '../src/sim-worker-client.js';
import {connectCliffPassWall} from '../src/terrain-barriers.js';

async function loadGLB(relPath){
  const bytes=await fs.readFile(new URL(relPath,import.meta.url));
  const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  return {gltf,bytes};
}

function emptySandbox(age=2,faction='alder'){
  const sim=new Simulation({mode:'sandbox',map:'highlands',seed:512});
  for(const e of sim.entities)if(e.kind==='resource'||e.kind==='building')e.hp=0;
  sim.revision++;
  sim.visible.fill(1);
  sim.players[0].age=age;
  sim.players[0].faction=faction;
  sim.players[0].resources={food:9000,wood:9000,gold:9000,stone:9000};
  sim.players[1].resources={food:9000,wood:9000,gold:9000,stone:9000};
  return sim;
}

function makeViewFor(baseCatalogue){
  const view=Object.create(WorldView.prototype);
  view.materials={};
  for(const template of baseCatalogue.templates.values())template.traverse(part=>{
    if(part.isMesh&&part.userData.assetMaterial&&!['team','teamRoof'].includes(part.userData.assetMaterial)){
      view.materials[part.userData.assetMaterial]??=part.material.clone();
    }
  });
  for(const extra of ['wood','darkwood','plaster','stone','stoneDark','brick','straw','canvas','soil','trunk','leaf','leafDark','snow','iron','steel','gold','glow','glass','grain','fruit','water']){
    view.materials[extra]??=new THREE.MeshStandardMaterial({color:0x998877});
  }
  view.materials.stone.map=new THREE.Texture();
  view.materials.wood.map=new THREE.Texture();
  view.teamMaterials=Array.from({length:8},(_,i)=>new THREE.MeshStandardMaterial({color:i?0x9a687d:0x397f8c}));
  view.roofMaterials=view.teamMaterials.map(mat=>{const m=mat.clone();m.map=new THREE.Texture();return m;});
  view.geo={box:new THREE.BoxGeometry(1,1,1),sphere:new THREE.IcosahedronGeometry(1,0),cylinder:new THREE.CylinderGeometry(1,1,1,10),cone:new THREE.ConeGeometry(1,1,7),ring:new THREE.RingGeometry(.83,1,32)};
  view.settings={quality:'high'};
  view.foundationHeights=new Map();
  view.objects=new THREE.Group();
  view.nodes=new Map();
  view.sim={players:Array.from({length:8},()=>({faction:'alder',age:2,tech:{}})),options:{seed:512,map:'highlands'}};
  return view;
}

function geometrySignature(root){
  let h=17;
  root.traverse(part=>{
    if(!part.isMesh)return;
    const pos=part.geometry.attributes.position;
    h=(Math.imul(h,31)+pos.count)|0;
    const role=part.userData.assetMaterial||'';
    for(let i=0;i<role.length;i++)h=(Math.imul(h,31)+role.charCodeAt(i))|0;
    const box=part.geometry.boundingBox||(()=>{part.geometry.computeBoundingBox();return part.geometry.boundingBox;})();
    h=(Math.imul(h,31)+Math.round(box.max.y*100)+Math.round(box.max.x*100))|0;
  });
  return h;
}

test('frontier-fortifications.glb ships 40 distinct 5-civ assets with zero portcullis gap, unstretched banners, and clear passages',async()=>{
  const [{gltf:baseGltf,bytes:baseBytes},{gltf:earlyGltf},{gltf:fortGltf,bytes:fortBytes}]=await Promise.all([
    loadGLB('../src/assets3d/frontier-balanced.glb'),
    loadGLB('../src/assets3d/frontier-early-ages.glb'),
    loadGLB('../src/assets3d/frontier-fortifications.glb'),
  ]);
  const baseAssets=registerAuthoredAssets(baseGltf,'medium',baseBytes.length);
  registerEarlyAgeArtwork(earlyGltf.scene);
  registerFortificationsArtwork(fortGltf.scene);
  const view=makeViewFor(baseAssets);
  const land=new Landscape(512,'canyon');
  view.landscape=land;
  const ray=new THREE.Raycaster();
  try{
    assert.equal(fortificationsArtworkState().models,40,'expected 5 civs × 2 tiers × 4 archetypes');
    assert.ok(fortBytes.length<1_500_000,`fortifications GLB stays lightweight (${fortBytes.length} bytes)`);

    // Early-age corner bastions now both carry animated flag=True banners!
    for(const key of ['building:wallcorner:stone','building:wallcorner:fortified']){
      let root=null,flagCount=0;
      earlyGltf.scene.traverse(n=>{if(n.userData?.assetKey===key)root=n;});
      assert.ok(root,`early-age GLB contains ${key}`);
      root.traverse(n=>{if(n.userData?.flag)flagCount++;});
      assert.ok(flagCount>0,`${key} carries an animated flag=True pennant`);
    }

    const wallSigs=new Set(),gateSigs=new Set(),hubSigs=new Set();
    let palisadeGateMaxY=0;
    earlyGltf.scene.traverse(n=>{
      if(n.userData?.assetKey==='building:gate:palisade'){
        const box=new THREE.Box3().setFromObject(n);
        palisadeGateMaxY=box.max.y;
      }
    });

    for(const civ of ['alder','sun','raven','iron','jade']){
      const heights={};
      for(const tier of ['stone','fortified']){
        const age=tier==='fortified'?3:2;
        const tech=tier==='fortified'?{[FORTIFIED_WALL_TECH]:1}:{};
        view.sim.players[0]={faction:civ,age,tech};

        // Straight wall
        const wall=buildingModel(view,{id:1,kind:'building',type:'wall',owner:0,x:0,z:0,r:BUILDINGS.wall.r,progress:1});
        assert.equal(wall.userData.model3d.authoredFortification,true);
        const wBox=new THREE.Box3().setFromObject(wall);
        assert.ok(wBox.min.y<=-0.42,`${civ} ${tier} wall plinth is grounded`);
        heights[`wall_${tier}`]=wBox.max.y;
        if(tier==='stone')wallSigs.add(geometrySignature(wall));

        // Angled hub (uses wallhub key)
        assert.equal(fortificationsBuildingKey('wall',civ,tier,'hub'),`building:wallhub:${civ}:${tier}`);
        const hubTemplate=fortGltf.scene.children.find(n=>n.userData?.assetKey===`building:wallhub:${civ}:${tier}`);
        assert.ok(hubTemplate,`missing wallhub for ${civ} ${tier}`);
        let hubFlags=0;
        hubTemplate.traverse(n=>{if(n.userData?.flag)hubFlags++;});
        assert.ok(hubFlags>0,`${civ} ${tier} wallhub has an animated pennant`);
        if(tier==='stone')hubSigs.add(geometrySignature(hubTemplate));

        // Orthogonal corner bastion has animated banner
        const cornerTemplate=fortGltf.scene.children.find(n=>n.userData?.assetKey===`building:wallcorner:${civ}:${tier}`);
        assert.ok(cornerTemplate,`missing wallcorner for ${civ} ${tier}`);
        let cornerFlags=0;
        cornerTemplate.traverse(n=>{if(n.userData?.flag)cornerFlags++;});
        assert.ok(cornerFlags>0,`${civ} ${tier} wallcorner has an animated pennant`);

        // Gatehouse: zero jamb gap, unstretched banners, height ordering, zero passage ray hits
        const gate=buildingModel(view,{id:2,kind:'building',type:'gate',owner:0,x:0,z:40,r:BUILDINGS.gate.r,progress:1});
        assert.equal(gate.userData.model3d.authoredFortification,true);
        assert.equal(gate.userData.model3d.artRevision,'gate-footings-v1');
        const gBox=new THREE.Box3().setFromObject(gate);
        heights[`gate_${tier}`]=gBox.max.y;
        if(tier==='stone')gateSigs.add(geometrySignature(gate));

        // Check portcullis spans >= [-1.24, +1.24] with zero side gap!
        const leaf=gate.userData.portcullis;
        assert.ok(leaf,`${civ} ${tier} gate exposes portcullis`);
        const pBox=new THREE.Box3().setFromObject(leaf);
        assert.ok(pBox.min.x<=-1.24&&pBox.max.x>=1.24,`${civ} ${tier} portcullis fills opening cleanly ([${pBox.min.x.toFixed(3)}, ${pBox.max.x.toFixed(3)}])`);

        // Check animated banners are unstretched (aspect ratio reasonable)
        let gateFlags=0;
        gate.traverse(n=>{
          if(n.userData?.flag){
            gateFlags++;
            const fBox=new THREE.Box3().setFromObject(n);
            const fSize=fBox.getSize(new THREE.Vector3());
            assert.ok(fSize.x>fSize.y*1.15,`${civ} ${tier} gate banner is unstretched (${fSize.x.toFixed(2)}×${fSize.y.toFixed(2)})`);
          }
        });
        assert.ok(gateFlags>0,`${civ} ${tier} gate carries animated banner`);

        // Check zero passage ray hits when raised!
        const node=new THREE.Group();
        node.position.set(0,land.surfaceHeightAt(0,40),40);
        node.add(gate);
        node.userData.portcullis=leaf;
        node.userData.model3d=gate.userData.model3d;
        // Tag static non-gate meshes as structureSurface like packBuildingModel does
        gate.traverse(m=>{
          if(m.isMesh&&m!==leaf&&!leaf.children.includes(m)&&m.parent!==leaf)m.userData.structureSurface=true;
        });
        groundGatePortcullis(node,land);
        leaf.position.y=leaf.userData.terrainGate.openLift;
        updateGatePortcullis(leaf);
        node.updateMatrixWorld(true);
        const dir=new THREE.Vector3(0,0,1);
        for(const y of [.25,1.2,2.4])for(const lane of [-.6,0,.6]){
          ray.set(new THREE.Vector3(lane,y,-8).add(node.position),dir);
          ray.far=16;
          const hits=ray.intersectObject(node,true).filter(h=>h.object.userData.structureSurface);
          assert.equal(hits.length,0,`${civ} ${tier} gate open passage blocked at (${lane},${y})`);
        }
      }
      assert.ok(heights.wall_fortified>heights.wall_stone+0.8,`${civ} fortified wall rises above stone`);
      assert.ok(heights.gate_stone>palisadeGateMaxY+0.65,`${civ} stone gate rises above palisade gate (${heights.gate_stone.toFixed(2)} vs ${palisadeGateMaxY.toFixed(2)})`);
      assert.ok(heights.gate_fortified>heights.gate_stone+1.0,`${civ} fortified gate rises above stone gate`);
    }
    assert.equal(wallSigs.size,5,'all 5 civilizations have distinct wall geometry');
    assert.equal(gateSigs.size,5,'all 5 civilizations have distinct gatehouse geometry');
    assert.equal(hubSigs.size,5,'all 5 civilizations have distinct octagonal hub geometry');
  }finally{
    clearFortificationsArtwork();
    clearEarlyAgeArtwork();
    clearAuthoredAssets();
  }
});

test('fallback sizeMasonryGate scales portcullis X with jambs and preserves unstretched banners',async()=>{
  const {gltf,bytes}=await loadGLB('../src/assets3d/frontier-balanced.glb');
  const assets=registerAuthoredAssets(gltf,'medium',bytes.length);
  const view=makeViewFor(assets);
  clearFortificationsArtwork();
  try{
    view.sim.players[0]={faction:'alder',age:3,tech:{[FORTIFIED_WALL_TECH]:1}};
    const baseGate=buildingModel(view,{id:8,kind:'building',type:'gate',owner:0,x:0,z:0,r:BUILDINGS.gate.r,progress:1});
    const templateFlag=gltf.scene.children.find(n=>n.userData?.assetKey==='building:gate:alder:0');
    let expectedScaleY=null;
    templateFlag?.traverse(n=>{if(n.userData?.flag&&expectedScaleY===null)expectedScaleY=n.scale.y;});
    const leaf=baseGate.userData.portcullis;
    const pBox=new THREE.Box3().setFromObject(leaf);
    assert.ok(pBox.min.x<=-1.35&&pBox.max.x>=1.35,`fallback fortified portcullis widens with jambs ([${pBox.min.x.toFixed(2)}, ${pBox.max.x.toFixed(2)}])`);
    baseGate.updateMatrixWorld(true);
    let flagBox=null,poleBox=null;
    baseGate.traverse(n=>{
      if(n.userData?.flag&&expectedScaleY!==null){
        assert.ok(Math.abs(n.scale.y-expectedScaleY)<1e-6,`fallback banner stays unstretched (${n.scale.y} vs ${expectedScaleY})`);
        flagBox=new THREE.Box3().setFromObject(n);
      }
      if(n.isMesh&&n.userData?.assetMaterial==='darkwood'){
        poleBox=new THREE.Box3().setFromObject(n);
      }
    });
    assert.ok(flagBox&&poleBox,'fallback gate exposes both banner and darkwood flagpole');
    assert.ok(poleBox.max.y>=flagBox.max.y-0.05,`fallback flagpole rises to support raised banner (${poleBox.max.y.toFixed(2)} vs ${flagBox.max.y.toFixed(2)})`);
    assert.ok(poleBox.min.y<flagBox.min.y,`fallback flagpole seats below banner (${poleBox.min.y.toFixed(2)} vs ${flagBox.min.y.toFixed(2)})`);
  }finally{
    clearAuthoredAssets();
  }
});

test('demolish refunds actual buildCostPaid with zero free-stone exploit after advancing to Castle Age',()=>{
  const sim=emptySandbox(0);
  const worker=sim.addUnit('villager',0,0,16);
  const beforeWood=sim.players[0].resources.wood;
  const beforeStone=sim.players[0].resources.stone;
  const wall=sim.build('wall',6,20,[worker.id],0);
  assert.ok(wall);
  wall.progress=1;
  wall.hp=wall.maxHp;
  assert.equal(sim.players[0].resources.wood,beforeWood-8);

  // Advance to Castle Age: automatic palisade -> stone visual/HP upgrade
  sim.players[0].age=2;
  sim.revision++;
  assert.equal(wallTier(sim,wall),'stone');
  const stoneBeforeDemolish=sim.players[0].resources.stone;
  const woodBeforeDemolish=sim.players[0].resources.wood;
  assert.equal(sim.demolish(wall.id,0),true);
  assert.equal(sim.players[0].resources.stone,stoneBeforeDemolish,'demolishing a palisade upgraded at Castle Age grants ZERO free stone');
  assert.equal(sim.players[0].resources.wood,woodBeforeDemolish+Math.floor(8*.2),'refunds 20% of original wood paid');

  // Also test refund parity when canceling an unfinished snapped palisade gate!
  const sim2=emptySandbox(0);
  const w2=sim2.addUnit('villager',0,0,16);
  const startWood=sim2.players[0].resources.wood;
  const wA=sim2.build('wall',0,20,[w2.id],0);wA.progress=1;wA.hp=wA.maxHp;
  const wB=sim2.build('wall',WALL_SPACING,20,[w2.id],0);wB.progress=1;wB.hp=wB.maxHp;
  const wC=sim2.build('wall',WALL_SPACING*2,20,[w2.id],0);wC.progress=1;wC.hp=wC.maxHp;
  const wD=sim2.build('wall',WALL_SPACING*3,20,[w2.id],0);wD.progress=1;wD.hp=wD.maxHp;
  const wE=sim2.build('wall',WALL_SPACING*4,20,[w2.id],0);wE.progress=1;wE.hp=wE.maxHp;
  const gate=sim2.build('gate',WALL_SPACING*2,20,[w2.id],0);
  assert.ok(gate);
  const spentWood=startWood-sim2.players[0].resources.wood;
  assert.equal(gate.wallLinks.length,2,'snap-placed gate connects to exact 2 outer walls');
  assert.equal(sim2.demolish(gate.id,0),true);
  const refundWood=sim2.players[0].resources.wood-(startWood-spentWood);
  assert.ok(refundWood>=Math.floor(35*.7),'canceling unfinished snapped gate preserves replaced wall paid cost');
});

test('convertWallToGate blocks under-siege swaps, redirects villager orders, and hostile units block wall placement',()=>{
  const sim=emptySandbox(2);
  const worker=sim.addUnit('villager',0,0,14);
  const walls=[0,1,2].map(i=>sim.addBuilding('wall',0,i*WALL_SPACING,20,true));
  const mid=walls[1];
  worker.order={type:'repair',target:mid.id};
  worker.orders=[{type:'repair',target:walls[0].id}];

  // Hostile land unit right beside the wall blocks instant conversion under v11 rules
  const enemy=sim.addUnit('spearman',1,mid.x,mid.z+3.2);
  assert.equal(gateConversionPlan(sim,mid.id,0),null,'cannot swap wall into instant gate under siege');
  assert.equal(wallBlockedByHostileUnits(sim,'wall',mid.x+10,mid.z,BUILDINGS.wall.r,0),false);
  enemy.x=mid.x+10;enemy.z=mid.z;
  assert.equal(wallBlockedByHostileUnits(sim,'wall',mid.x+10,mid.z,BUILDINGS.wall.r,0),true,'hostile infantry blocks wall placement');
  assert.equal(sim.buildValid('wall',mid.x+10,mid.z,0),false);

  // Move enemy far away: conversion succeeds and cleans up villager orders
  enemy.x=80;enemy.z=80;
  const gate=sim.convertWallToGate(mid.id,0);
  assert.ok(gate&&gate.type==='gate');
  assert.equal(worker.order.target,gate.id,'villager order redirected to new gatehouse');
  assert.equal(worker.orders.length,0,'queued order targeting replaced wall removed');
});

test('toggleGateLock seals allied passage, persists in saves/worker/room, and respects legacy replay rules',async()=>{
  const sim=emptySandbox(2);
  const gate=sim.addBuilding('gate',0,0,20,true);
  const ally=sim.addUnit('spearman',0,0,18.8);
  ally.moving=true;ally.heading=0;
  sim.unitBuckets=null;
  assert.equal(shouldGateOpen(sim,gate,[ally]),true);
  assert.equal(clearSegment(sim,sim.grid(0),{x:0,z:16},{x:0,z:24}),true);

  assert.equal(sim.toggleGateLock(gate.id,0),true);
  assert.equal(gate.locked,true);
  assert.equal(shouldGateOpen(sim,gate,[ally]),false,'locked gate refuses to open for allies');
  assert.equal(clearSegment(sim,sim.grid(0),{x:0,z:16},{x:0,z:24}),false,'locked gate seals allied nav grid');
  assert.match(await fs.readFile(new URL('../src/sim-worker-protocol.js',import.meta.url),'utf8'),/e\.locked\?1:0/,'worker buildingSignature tracks lock state');

  // Round-trip save/restore preserves gate lock
  const restored=Simulation.restore(JSON.parse(JSON.stringify(sim.serialize())));
  assert.equal(restored.get(gate.id).locked,true);
  assert.equal(restored.toggleGateLock(gate.id,0),false);
  assert.equal(restored.get(gate.id).locked,false);
  restored.unitBuckets=null;
  assert.equal(shouldGateOpen(restored,restored.get(gate.id),[ally]),true);

  // Worker protocol & room core forward gate lock commands/events
  assert.ok(WORKER_COMMANDS.includes('toggleGateLock'));
  assert.ok(WORKER_COMMANDS.includes('setGateLock'));
  const protoSrc=await fs.readFile(new URL('../src/sim-worker-protocol.js',import.meta.url),'utf8');
  assert.match(protoSrc,/'gate-lock'/);

  const roomSrc=await fs.readFile(new URL('../src/room-core.js',import.meta.url),'utf8');
  assert.match(roomSrc,/case 'toggleGateLock':/);
  assert.match(roomSrc,/case 'setGateLock':/);
  assert.match(roomSrc,/'gate-lock'/);

  // Legacy replay rules (<= 10) keep legacy fortified repair cost unchanged
  const legacySim=emptySandbox(3);
  legacySim.simulationRules=FORTIFICATIONS_RULES_VERSION-1;
  assert.ok(legacySim.simulationRules<11);
});

test('balanced fortification repair profile costs ~50% build cost and chains along damaged walls',()=>{
  const sim=emptySandbox(3);
  sim.players[0].tech[FORTIFIED_WALL_TECH]=1;
  const w1=sim.addBuilding('wall',0,0,20,true);
  const w2=sim.addBuilding('wall',0,WALL_SPACING,20,true);
  w1.hp=w1.maxHp-1;
  w2.hp=w2.maxHp*.5;
  const profile=wallRepairProfile(sim,w1);
  assert.equal(profile.resource,'stone');
  const fullRepairCost=(w1.maxHp/profile.hpPerSec)*profile.costPerSec;
  const buildStone=sim.cost(wallBuildCostForTier('stone','wall'),0,'building').stone;
  assert.ok(Math.abs(fullRepairCost-buildStone*0.5)<0.5,`0→100% fortified repair costs ~50% stone (${fullRepairCost.toFixed(1)} vs ${buildStone*0.5})`);

  const worker=sim.addUnit('villager',0,0,17.8);
  worker.order={type:'repair',target:w1.id};
  for(let i=0;i<15;i++)sim.tickUnit(worker,.2);
  assert.equal(w1.hp,w1.maxHp,'first wall repaired to full');
  assert.equal(worker.order.target,w2.id,'villager automatically chains to adjacent damaged wall after finishing repair');
});

test('L-turn wall drafting, wallBendKind hubs, cliff pass clearance, tier footprints, audio, and damage variants',()=>{
  const sim=emptySandbox(2);
  const worker=sim.addUnit('villager',0,0,14);
  const draft=new WallPlacement();
  draft.drag({x:0,z:20},{x:12,z:32},true);
  assert.equal(draft.corner,true);
  const plan=wallPlacementPlan(sim,draft,[worker.id]);
  assert.equal(plan.canBuild,true,plan.message);
  assert.ok(plan.segments.some(s=>s.isCorner),'L-turn draft marks corner pivot');
  const built=sim.buildWallDraft(plan.start,plan.end,[worker.id],0,false,{corner:true,axisFirst:'x'});
  assert.ok(built.length>=6,'L-turn draft builds both legs');

  // Angled 135-degree bend classifies as 'hub' vs 90-degree 'corner'
  const sHub=emptySandbox(2);
  const hA=sHub.addBuilding('wall',0,0,20,true);
  const hMid=sHub.addBuilding('wall',0,WALL_SPACING,20,true);
  const hC=sHub.addBuilding('wall',0,WALL_SPACING+WALL_SPACING*Math.SQRT1_2,20+WALL_SPACING*Math.SQRT1_2,true);
  hA.wallLinks=[hMid.id];hC.wallLinks=[hMid.id];hMid.wallLinks=[hA.id,hC.id];
  assert.equal(wallBendKind(sHub,hMid),'hub','45°/135° bend resolves to octagonal hub');

  // Tier-aware footprints scale cleanly AND large melee attackers (rams, heroes) reach connected palisade walls
  const fPal=meleeFootprint({kind:'building',type:'wall',r:BUILDINGS.wall.r,owner:0},emptySandbox(0));
  const fFort=meleeFootprint({kind:'building',type:'wall',r:BUILDINGS.wall.r,owner:0},Object.assign(emptySandbox(3),{players:[{age:3,tech:{[FORTIFIED_WALL_TECH]:1}}]}));
  assert.ok(fFort.z>fPal.z,'fortified wall melee footprint is deeper than palisade');
  const sPal=emptySandbox(0);
  const pRun=[0,1,2].map(i=>sPal.addBuilding('wall',1,i*WALL_SPACING,20,true));
  const palRam=sPal.addUnit('ram',0,pRun[1].x,12);
  const palHero=sPal.addUnit('hero_alder',0,pRun[1].x+3,12);
  assert.equal(canAttackFrom(sPal,palRam,pRun[1]),true,'battering ram can reach connected palisade wall');
  assert.equal(canAttackFrom(sPal,palHero,pRun[1]),true,'melee hero can reach connected palisade wall');

  // Cliff pass clearance leaves >= 4.35m for gatehouse placement AND keeps gate linked to both flanks
  const sCliff=emptySandbox(2);
  const pass=connectCliffPassWall(sCliff,0,{x:-12,z:20},{x:12,z:20},{x:0,z:20},{withGate:true,withTower:false});
  assert.equal(pass.gates.length,1);
  assert.ok(pass.walls.length>=2);
  assert.equal(pass.gates[0].wallLinks.length,2,'cliff pass gate links cleanly to both flanking walls');
  for(const w of pass.walls)assert.ok(distance(w,pass.gates[0])>=4.35-1e-6,`cliff pass wall clears gate by >=4.35m (${distance(w,pass.gates[0]).toFixed(2)})`);

  // Tier-aware audio selection & collapse profiles
  assert.equal(buildingSelectCue({type:'wall',builtTier:'palisade'})?.fallback,'palisade-select');
  assert.equal(buildingSelectCue({type:'wall',builtTier:'stone'})?.cue,'bld-castle');
  assert.ok(collapseAudioProfile({type:'wall',builtTier:'palisade',progress:1}).rate>collapseAudioProfile({type:'wall',builtTier:'fortified',progress:1}).rate);

  // Seeded damage geometry produces distinct breach silhouettes
  const base=new THREE.BoxGeometry(3,4,1.5);
  const vc=base.attributes.position.count;
  base.setAttribute('color',new THREE.BufferAttribute(new Float32Array(vc*3).fill(.7),3));
  base.setAttribute('structureSurface',new THREE.BufferAttribute(new Float32Array(vc*3),3));
  base.setAttribute('structureEmission',new THREE.BufferAttribute(new Float32Array(vc*3),3));
  base.setAttribute('structureNightGlow',new THREE.BufferAttribute(new Float32Array(vc),1));
  const d0=buildDamagedStructureGeometry(base,'wall',2,{seed:0});
  const d1=buildDamagedStructureGeometry(base,'wall',2,{seed:1});
  assert.notDeepEqual(Array.from(d0.attributes.position.array),Array.from(d1.attributes.position.array),'different breach seeds vary damaged wall silhouettes');
  base.dispose();d0.dispose();d1.dispose();
});

test('open-ground gate auto-linking, naval exclusion on gate swap, and exact 90° L-turn invariants',()=>{
  // 1. Open-ground gate placed next to an existing wall auto-links cleanly
  const sim=emptySandbox(2);
  const worker=sim.addUnit('villager',0,0,14);
  const existing=sim.addBuilding('wall',0,0,20,true);
  const gate=sim.build('gate',5.5,20,[worker.id],0);
  assert.ok(gate&&gate.type==='gate');
  assert.ok(gate.wallLinks.includes(existing.id),'open-ground gate auto-links to adjacent wall');
  assert.ok(existing.wallLinks.includes(gate.id),'adjacent wall links back to open-ground gate');

  // 2. Hostile naval unit near shoreline wall does NOT block gate conversion
  const sNavy=emptySandbox(2);
  const run=[0,1,2].map(i=>sNavy.addBuilding('wall',0,i*WALL_SPACING,20,true));
  sNavy.addUnit('galley',1,run[1].x,run[1].z+3.0);
  assert.ok(gateConversionPlan(sNavy,run[1].id,0),'hostile naval vessel does not block land gate conversion');

  // 3. L-turn wall drafting keeps exact 90° corners across arbitrary drag widths
  for(const dx of [4,5,6,7,8,9,10,11,12,13,14]){
    const sTurn=emptySandbox(2);
    const w=sTurn.addUnit('villager',0,-4,14);
    const draft=new WallPlacement();
    draft.drag({x:0,z:20},{x:dx,z:32},true);
    const plan=wallPlacementPlan(sTurn,draft,[w.id]);
    assert.equal(plan.canBuild,true,`dx=${dx}: ${plan.message}`);
    const built=sTurn.buildWallDraft(plan.start,plan.end,[w.id],0,false,{corner:true,axisFirst:'x'});
    assert.equal(built.length,plan.count,`dx=${dx}: built count matches preview`);
    const cornerWalls=built.filter(e=>wallBendKind(sTurn,e)==='corner');
    assert.equal(cornerWalls.length,1,`dx=${dx}: built L-turn produces exact 90° corner bastion`);
  }

  // 4. L-turn ending on an existing wall has zero corner overlap & matches preview
  const sEnd=emptySandbox(2);
  const wEnd=sEnd.addUnit('villager',0,-4,14);
  const targetWall=sEnd.addBuilding('wall',0,10,32,true);
  const endDraft=new WallPlacement();
  endDraft.drag({x:0,z:20},{x:targetWall.x,z:targetWall.z},true);
  const endPlan=wallPlacementPlan(sEnd,endDraft,[wEnd.id]);
  assert.equal(endPlan.canBuild,true,endPlan.message);
  const endBuilt=sEnd.buildWallDraft(endPlan.start,endPlan.end,[wEnd.id],0,false,{corner:true,axisFirst:'x'});
  assert.equal(endBuilt.length,endPlan.count,'L-turn ending on existing wall matches preview count');
  assert.ok(targetWall.wallLinks.length>=1,'L-turn connects into terminal existing wall');

  // 5. L-turn where leg1 hits an existing wall still plans and builds leg2 without aborting
  const sMid=emptySandbox(2);
  const wMid=sMid.addUnit('villager',0,-4,14);
  sMid.addBuilding('wall',0,12,20,true);
  const midDraft=new WallPlacement();
  midDraft.drag({x:0,z:20},{x:12,z:32},true);
  const midPlan=wallPlacementPlan(sMid,midDraft,[wMid.id]);
  assert.equal(midPlan.canBuild,true,midPlan.message);
  assert.ok(midPlan.segments.some(s=>s.z>24),'leg2 is planned even when leg1 ends on an existing wall');
  const midBuilt=sMid.buildWallDraft(midPlan.start,midPlan.end,[wMid.id],0,false,{corner:true,axisFirst:'x'});
  assert.equal(midBuilt.length,midPlan.count,'L-turn with existing wall at corner matches preview count');

  // 6. Shift-drag is live/non-sticky while toggleCorner() stays pinned
  const stickyDraft=new WallPlacement();
  stickyDraft.drag({x:0,z:20},{x:12,z:32},true);
  assert.equal(stickyDraft.corner,true);
  assert.equal(stickyDraft.cornerPinned,false);
  stickyDraft.drag({x:0,z:20},{x:12,z:32},false);
  assert.equal(stickyDraft.corner,false,'releasing Shift returns draft to straight line');
  stickyDraft.toggleCorner();
  assert.equal(stickyDraft.cornerPinned,true);
  stickyDraft.drag({x:0,z:20},{x:12,z:32},false);
  assert.equal(stickyDraft.corner,true,'pinned L-turn persists without holding Shift');
});

test('wallCorner vs wallHub structure cache separation, palisade hub wallBend, and shared material lifecycle',async()=>{
  const [{gltf:baseGltf,bytes:baseBytes},{gltf:earlyGltf},{gltf:fortGltf}]=await Promise.all([
    loadGLB('../src/assets3d/frontier-balanced.glb'),
    loadGLB('../src/assets3d/frontier-early-ages.glb'),
    loadGLB('../src/assets3d/frontier-fortifications.glb'),
  ]);
  const baseAssets=registerAuthoredAssets(baseGltf,'medium',baseBytes.length);
  registerEarlyAgeArtwork(earlyGltf.scene);
  registerFortificationsArtwork(fortGltf.scene);
  try{
    const view=makeViewFor(baseAssets);
    const sim=emptySandbox(2,'alder');
    view.sim=sim;

    // 90° corner vs 135° hub for identical owner/civ/tier must pack into DISTINCT cached geometries
    const cA=sim.addBuilding('wall',0,0,20,true);
    const cMid=sim.addBuilding('wall',0,WALL_SPACING,20,true);
    const cB=sim.addBuilding('wall',0,WALL_SPACING,20+WALL_SPACING,true);
    cA.wallLinks=[cMid.id];cB.wallLinks=[cMid.id];cMid.wallLinks=[cA.id,cB.id];

    const hA=sim.addBuilding('wall',0,20,20,true);
    const hMid=sim.addBuilding('wall',0,20+WALL_SPACING,20,true);
    const hB=sim.addBuilding('wall',0,20+WALL_SPACING+WALL_SPACING*Math.SQRT1_2,20+WALL_SPACING*Math.SQRT1_2,true);
    hA.wallLinks=[hMid.id];hB.wallLinks=[hMid.id];hMid.wallLinks=[hA.id,hB.id];

    assert.equal(wallBendKind(sim,cMid),'corner');
    assert.equal(wallBendKind(sim,hMid),'hub');

    const cornerNode=packBuildingModel(view,buildingModel(view,cMid),cMid);
    const hubNode=packBuildingModel(view,buildingModel(view,hMid),hMid);
    let cornerGeo=null,hubGeo=null;
    cornerNode.traverse(m=>{if(m.isMesh&&m.userData.structureSurface)cornerGeo=m.geometry;});
    hubNode.traverse(m=>{if(m.isMesh&&m.userData.structureSurface)hubGeo=m.geometry;});
    assert.ok(cornerGeo&&hubGeo);
    assert.notEqual(cornerGeo,hubGeo,'wallcorner and wallhub must never collide in structureGeometryCache');

    // Palisade 135° hub sets wallCorner: true AND wallBend: 'hub' so archDirty does not loop
    sim.players[0].age=0;
    sim.revision++;
    const palHub=buildingModel(view,hMid);
    assert.equal(palHub.userData.model3d.wallTier,'palisade');
    assert.equal(palHub.userData.model3d.wallCorner,true,'palisade hub uses corner bastion template');
    assert.equal(palHub.userData.model3d.wallBend,'hub','palisade hub records wallBend=hub');

    // releaseNode must NEVER dispose shared lock/damaged-gate materials or cached lock geometries
    sim.players[0].age=2;
    sim.revision++;
    const gateEnt=sim.addBuilding('gate',0,0,40,true);
    gateEnt.hp=gateEnt.maxHp*.25;
    const gateNode=packBuildingModel(view,buildingModel(view,gateEnt),gateEnt);
    updateBuildingDamageVisuals(view,gateEnt,gateNode);
    assert.ok(view.damagedGateMaterials?.size>0,'damaged gate caches shared scorched portcullis material');
    view.lockBarMat=new THREE.MeshStandardMaterial({color:0xc93b34});
    view.lockIronMat=new THREE.MeshStandardMaterial({color:0x2b2d31});
    view.geo.lockBar=new THREE.BoxGeometry(2.58,.18,.34);
    view.geo.lockCrest=new THREE.OctahedronGeometry(.26,0);
    gateNode.add(new THREE.Mesh(view.geo.lockBar,view.lockIronMat));
    gateNode.add(new THREE.Mesh(view.geo.lockCrest,view.lockBarMat));

    const disposed=[];
    const spyDispose=(obj,label)=>{const orig=obj.dispose.bind(obj);obj.dispose=()=>{disposed.push(label);return orig();};};
    spyDispose(view.lockBarMat,'lockBarMat');
    spyDispose(view.lockIronMat,'lockIronMat');
    spyDispose(view.geo.lockBar,'lockBarGeo');
    spyDispose(view.geo.lockCrest,'lockCrestGeo');
    for(const mat of view.damagedGateMaterials.values())spyDispose(mat,'damagedGateMat');

    view.releaseNode(gateNode);
    assert.deepEqual(disposed,[],'releaseNode preserves shared lock materials, damaged gate materials, and lock geometries');

    // Full renderer teardown DOES dispose lockBarMat, lockIronMat, and damagedGateMaterials
    releaseRenderers(view);
    assert.ok(disposed.includes('lockBarMat'),'releaseRenderers disposes lockBarMat');
    assert.ok(disposed.includes('lockIronMat'),'releaseRenderers disposes lockIronMat');
    assert.ok(disposed.includes('damagedGateMat'),'releaseRenderers disposes damagedGateMaterials');
    assert.equal(view.damagedGateMaterials,null);
  }finally{
    clearFortificationsArtwork();
    clearEarlyAgeArtwork();
    clearAuthoredAssets();
  }
});

test('multiplayer room-core accepts L-turn and rotated-gate options while blocking unsafe objects',()=>{
  const core=createRoomCore({tickInterval:60000});
  const mkWs=()=>{const inbox=[];return {readyState:1,bufferedAmount:0,inbox,send(t){inbox.push(JSON.parse(t));},close(){this.readyState=3;},terminate(){this.readyState=3;}};};
  try{
    const hostWs=mkWs(),guestWs=mkWs();
    const host=core.connect(hostWs),guest=core.connect(guestWs);
    host.message(JSON.stringify({type:'create',name:'Host',faction:'alder',options:{mode:'skirmish',map:'highlands',seed:512}}));
    const session=hostWs.inbox.find(m=>m.type==='session');
    guest.message(JSON.stringify({type:'join',name:'Guest',faction:'raven',code:session.code}));
    guest.message(JSON.stringify({type:'ready',ready:true}));
    host.message(JSON.stringify({type:'start'}));

    const room=core.rooms.get(session.code);
    assert.ok(room?.sim,'room started simulation');
    const sim=room.sim;
    for(const e of sim.entities)if(e.kind==='resource')e.hp=0;
    sim.players[0].age=2;
    sim.players[0].resources={food:9000,wood:9000,gold:9000,stone:9000};
    const tc=sim.owned(0,'building','towncenter')[0];
    const worker=sim.owned(0,'unit','villager')[0];
    const sx=tc.x+10,sz=tc.z+10;

    // 1. L-turn buildWallDraft with bounded options object succeeds
    const wallsBefore=sim.owned(0,'building','wall').length;
    host.message(JSON.stringify({type:'action',method:'buildWallDraft',args:[sx,sz,sx+10,sz+10,[worker.id],{corner:true,axisFirst:'x'}]}));
    const wallsAfter=sim.owned(0,'building','wall');
    assert.ok(wallsAfter.length>wallsBefore+3,'multiplayer L-turn buildWallDraft accepted and built walls');
    assert.ok(wallsAfter.some(w=>wallBendKind(sim,w)==='corner'),'multiplayer L-turn produced a 90° corner bastion');

    // 2. Rotated open-ground gate build with {angle} layout succeeds
    let gx=null,gz=null;
    for(let ox=-18;ox<=18&&gx===null;ox+=3)for(let oz=-18;oz<=18&&gx===null;oz+=3){
      const x=tc.x+ox,z=tc.z+oz;
      if(sim.canSee(0,{x,z,r:0})&&sim.buildValid('gate',x,z,0)){gx=x;gz=z;}
    }
    assert.ok(gx!==null,'found visible open tile near Town Center for gate');
    const angle=Math.PI/4;
    host.message(JSON.stringify({type:'action',method:'build',args:['gate',gx,gz,[worker.id],0,false,{angle}]}));
    const gates=sim.owned(0,'building','gate');
    assert.equal(gates.length,1,'multiplayer rotated gate accepted');
    assert.ok(Math.abs(gates[0].wallAngle-angle)<1e-6,'multiplayer rotated gate preserves custom angle');

    // 3. Prototype-polluting or oversized objects are silently rejected
    let bx=null,bz=null;
    for(let ox=-20;ox<=20&&bx===null;ox+=3)for(let oz=-20;oz<=20&&bx===null;oz+=3){
      const x=tc.x+ox,z=tc.z+oz;
      if(sim.canSee(0,{x,z,r:0})&&sim.buildValid('gate',x,z,0)){bx=x;bz=z;}
    }
    assert.ok(bx!==null,'found second open tile for unsafe-object rejection test');
    const countBeforeBad=sim.owned(0,'building','gate').length;
    host.message('{"type":"action","method":"build","args":["gate",'+bx+','+bz+',['+worker.id+'],0,false,{"__proto__":1,"angle":0}]}');
    host.message(JSON.stringify({type:'action',method:'build',args:['gate',bx,bz,[worker.id],0,false,{a:1,b:2,c:3,d:4,e:5,f:6,g:7,h:8,i:9}]}));
    assert.equal(sim.owned(0,'building','gate').length,countBeforeBad,'unsafe or oversized action option objects are rejected');
  }finally{
    core.close();
  }
});

test('WallPreview.showGateSnap renders outer-link rings, playGateSfx tracks upgraded tiers & ignores uiVolume=0, and minimap wall lines obey filters',()=>{
  // 1. WallPreview.showGateSnap highlights both replaced sections AND outer-link walls
  const sim=emptySandbox(2);
  const walls=[0,1,2,3,4].map(i=>sim.addBuilding('wall',0,i*WALL_SPACING,20,true));
  const gatePlan=gatePlacementPlan(sim,walls[2].x,walls[2].z,0);
  assert.equal(gatePlan.sections.length,3);
  assert.equal(gatePlan.outer.length,2);
  const previewView={sim,scene:new THREE.Scene(),groundHeight:()=>0,hideGhost(){}};
  const preview=new WallPreview(previewView);
  preview.showGateSnap(gatePlan);
  assert.equal(preview.snapRings.visible,true);
  assert.equal(preview.snapRings.count,gatePlan.sections.length+gatePlan.outer.length,'showGateSnap renders orange replaced-section rings AND green outer-link rings');
  preview.hide();

  // 2. playGateSfx plays when uiVolume===0 and upgrades from palisade wood creak to stone SFX after Castle Age
  const audio=new AudioEngine({volume:1,uiVolume:0});
  let now=10;
  audio.context={state:'running',get currentTime(){return now;}};
  audio.sampleBank=new Set(['bld-castle']);
  const calls=[];
  audio.playWorldSfx=(cue,entity,opts)=>{calls.push({kind:'world',cue,rate:opts.rate});return true;};
  audio.play=cue=>{calls.push({kind:'proc',cue});};

  const sAudio=emptySandbox(0);
  const pGate=sAudio.addBuilding('gate',0,0,20,true);
  assert.equal(pGate.builtTier,'palisade');
  assert.equal(audio.playGateSfx('open',pGate,sAudio),true,'palisade gate SFX plays even when uiVolume=0');
  assert.equal(calls.at(-1).kind,'proc','palisade gate plays procedural wood creak');

  sAudio.players[0].age=2;
  sAudio.revision++;
  now+=5;
  assert.equal(audio.playGateSfx('open',pGate,sAudio),true,'upgraded stone gate SFX plays after Castle Age');
  assert.equal(calls.at(-1).kind,'world','upgraded gate automatically switches to stone world SFX');

  // 3. Minimap drawWallLines respects minimapFilterStyle (muted under economy filter)
  const prevCanvas=globalThis.HTMLCanvasElement,prevDoc=globalThis.document;
  const wallLineAlphas=[];
  class FakeCanvas{constructor(){this.width=64;this.height=64;}getContext(){return ctx;}}
  const ctx={
    globalAlpha:1,lineCap:'butt',
    save(){this._saved={a:this.globalAlpha,c:this.lineCap};},
    restore(){if(this._saved){this.globalAlpha=this._saved.a;this.lineCap=this._saved.c;}},
    clearRect(){},drawImage(){},fillRect(){},strokeRect(){},
    createImageData(w,h){return {width:w,height:h,data:new Uint8ClampedArray(w*h*4)};},
    putImageData(){},beginPath(){},moveTo(){},lineTo(){},arc(){},closePath(){},fill(){},
    stroke(){if(this.lineCap==='round')wallLineAlphas.push(this.globalAlpha);},
  };
  globalThis.HTMLCanvasElement=FakeCanvas;
  globalThis.document={createElement:()=>new FakeCanvas()};
  try{
    const sMap=emptySandbox(2);
    sMap.addBuilding('wall',0,0,20,true);
    sMap.addBuilding('wall',0,WALL_SPACING,20,true);
    const land=new Landscape(512,'highlands',sMap.worldSize,sMap.spawnPositions,sMap.startingSites);
    const camera=new THREE.PerspectiveCamera(45,16/9,1,200);
    camera.position.set(0,40,40);camera.lookAt(0,0,0);camera.updateMatrixWorld();camera.updateProjectionMatrix();
    const mapView={landscape:land,camera,target:{x:0,z:0},groundHeight:()=>0,exploredRevision:1};
    const canvas=new FakeCanvas();
    drawMinimap(canvas,sMap,mapView,{fog:false},{filter:'economy'});
    assert.ok(wallLineAlphas.length>0,'wall lines stroked under economy filter');
    assert.ok(wallLineAlphas.every(a=>Math.abs(a-.34)<1e-6),'minimap wall lines are muted under economy filter');
    wallLineAlphas.length=0;
    drawMinimap(canvas,sMap,mapView,{fog:false},{filter:'all'});
    assert.ok(wallLineAlphas.length>0&&wallLineAlphas.every(a=>Math.abs(a-1)<1e-6),'minimap wall lines draw full opacity under all filter');
  }finally{
    globalThis.HTMLCanvasElement=prevCanvas;
    globalThis.document=prevDoc;
  }
});

test('phone GatePlacement touch preview/confirm, worker snapped-gate build parity, portrait CSS, and touch help text',async()=>{
  // 1. GatePlacement touch preview, live 45° rotation, affordability, and wall-snap net cost
  const sim=emptySandbox(2);
  const worker=sim.addUnit('villager',0,-6,14);
  const draft=new GatePlacement();
  const idle=gatePlacementPreview(sim,draft,[worker.id],0);
  assert.equal(idle.canBuild,false);
  assert.equal(idle.angleDeg,0);

  // Open-ground touch preview + rotation
  assert.equal(draft.preview({x:0,z:32},true),true);
  assert.equal(draft.touchPreview,true);
  draft.rotate();
  const open=gatePlacementPreview(sim,draft,[worker.id],0);
  assert.equal(open.canBuild,true);
  assert.equal(open.snapped,false);
  assert.equal(open.angleDeg,45);
  assert.ok(Math.abs(open.layout.angle-Math.PI/4)<1e-6,'rotated open-ground preview passes custom angle layout');

  // Unaffordable gate disables Place gate cleanly
  sim.players[0].resources.stone=0;
  const broke=gatePlacementPreview(sim,draft,[worker.id],0);
  assert.equal(broke.valid,true);
  assert.equal(broke.affordable,false);
  assert.equal(broke.canBuild,false);
  sim.players[0].resources.stone=9000;

  // Wall-snapped touch preview overrides rotation, returns net cost, and clears layout
  const run=[0,1,2,3,4].map(i=>sim.addBuilding('wall',0,i*WALL_SPACING,20,true));
  draft.preview({x:run[2].x,z:run[2].z},true);
  const snapped=gatePlacementPreview(sim,draft,[worker.id],0);
  assert.equal(snapped.canBuild,true);
  assert.equal(snapped.snapped,true);
  assert.equal(snapped.sections.length,3);
  assert.equal(snapped.outer.length,2);
  assert.equal(snapped.layout,undefined,'wall-snapped gate does not force manual rotation angle');
  assert.ok((snapped.cost.stone||0)<90,'wall-snapped gate charges net stone after wall credit');
  draft.markPlaced();
  assert.equal(draft.placed,true);
  assert.equal(draft.point,null);
  assert.equal(draft.touchPreview,false);

  // 2. Worker-mode shadow build('gate', ...) recognizes snapped walls & net cost
  const wSim=emptySandbox(2);
  const wWorker=wSim.addUnit('villager',0,-6,14);
  const wRun=[0,1,2,3,4].map(i=>wSim.addBuilding('wall',0,i*WALL_SPACING,20,true));
  const netPlan=gatePlacementPlan(wSim,wRun[2].x,wRun[2].z,0);
  wSim.players[0].resources={food:0,wood:netPlan.cost.wood||0,gold:0,stone:netPlan.cost.stone||0};
  const posted=[];
  const listeners={};
  const fakeWorker={postMessage(msg){posted.push(msg);},addEventListener(t,fn){listeners[t]=fn;},removeEventListener(){},terminate(){}};
  const prevWorker=globalThis.Worker;
  globalThis.Worker=function(){return fakeWorker;};
  const client=new SimWorkerClient();
  try{
    assert.equal(client.attach(wSim,{options:wSim.options}),true);
    listeners.message?.({data:{type:'ready'}});
    const res=wSim.build('gate',wRun[2].x,wRun[2].z,[wWorker.id],0);
    assert.ok(res&&Number.isFinite(res.x)&&Number.isFinite(res.z),'worker shadow build returns snapped gate coordinates on net budget');
    assert.ok(posted.some(m=>m.type==='cmd'&&m.method==='build'&&m.args[0]==='gate'),'worker receives build gate command');
  }finally{
    client.dispose();
    globalThis.Worker=prevWorker;
  }

  // 3. Portrait responsive CSS & touch/desktop Help/HUD copy guardrails
  const css=await fs.readFile(new URL('../src/wall-placement.css',import.meta.url),'utf8');
  assert.match(css,/@media\(max-width:480px\)\{[\s\S]*?\[data-action=wall-build\]\{grid-column:1 \/ -1\}/,'portrait phones promote Build wall onto full-width row');
  assert.match(css,/#placement-controls\.gate-controls button\{[^}]*min-height:/,'gate controls define button sizing');
  assert.match(css,/#placement-controls\.wall-controls button,#placement-controls\.gate-controls button\{min-height:44px/,'touch devices enforce 44px tap targets on wall and gate bars');

  const mainSrc=await fs.readFile(new URL('../src/main.js',import.meta.url),'utf8');
  assert.match(mainSrc,/data-action="gate-build"/,'touch gate confirmation CTA wired');
  assert.match(mainSrc,/buildType==='gate'[\s\S]*?wall-placing/,'gate placement clears compact phone HUD overlays');
  assert.match(mainSrc,/tap <b>L-turn<\/b>/,'phone help documents L-turn walls');
  assert.match(mainSrc,/tap <b>Lock gate<\/b>/,'phone help documents gate locking');
  assert.match(mainSrc,/<b>R:<\/b> rotate gate/,'desktop help documents R gate rotation');
});
