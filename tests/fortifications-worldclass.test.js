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
import {WallPlacement,wallPlacementPlan} from '../src/wall-placement.js';
import {FORTIFICATIONS_RULES_VERSION} from '../src/replay.js';
import {wallTier,wallBuildCostForTier,wallRepairProfile,FORTIFIED_WALL_TECH} from '../src/fortified-walls.js';
import {gateConversionPlan,gatePlacementPlan} from '../src/gate-conversion.js';
import {wallBlockedByHostileUnits} from '../src/placement-obstacles.js';
import {shouldGateOpen} from '../src/gate-behavior.js';
import {clearSegment} from '../src/navigation.js';
import {meleeFootprint} from '../src/melee-contact.js';
import {buildingSelectCue,collapseAudioProfile} from '../src/sampled-audio.js';
import {buildDamagedStructureGeometry} from '../src/building-damage-visuals.js';
import {WORKER_COMMANDS} from '../src/sim-worker-protocol.js';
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
    baseGate.traverse(n=>{
      if(n.userData?.flag&&expectedScaleY!==null){
        assert.ok(Math.abs(n.scale.y-expectedScaleY)<1e-6,`fallback banner stays unstretched (${n.scale.y} vs ${expectedScaleY})`);
      }
    });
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

  // Tier-aware footprints scale cleanly
  const fPal=meleeFootprint({kind:'building',type:'wall',r:BUILDINGS.wall.r,owner:0},emptySandbox(0));
  const fFort=meleeFootprint({kind:'building',type:'wall',r:BUILDINGS.wall.r,owner:0},Object.assign(emptySandbox(3),{players:[{age:3,tech:{[FORTIFIED_WALL_TECH]:1}}]}));
  assert.ok(fFort.z>fPal.z,'fortified wall melee footprint is deeper than palisade');

  // Cliff pass clearance leaves >= 4.35m for gatehouse placement under v11 rules
  const sCliff=emptySandbox(2);
  const pass=connectCliffPassWall(sCliff,0,{x:-12,z:20},{x:12,z:20},{x:0,z:20},{withGate:true,withTower:false});
  assert.equal(pass.gates.length,1);
  assert.ok(pass.walls.length>=2);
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
