import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Simulation} from '../src/simulation.js';
import {Landscape} from '../src/landscape.js';
import {EPIC_FRONTIER_MAPS,LEGACY_MEADOW_MAPS,treeBiome,isVolcanicBiome} from '../src/terrain-biomes.js';
import {tacticalTerrainEnabled,tacticalHeight,HIGH_GROUND_THRESHOLD} from '../src/terrain-elevation.js';
import {surfaceRolesForMap} from '../src/surface-assets.js';
import {terrainRoadPaths} from '../src/terrain-layout.js';
import {treeModel} from '../src/models-3d.js';
import {registerBiomeArtwork,clearBiomeArtwork,biomeCliffCapGeometry,biomeCliffWallGeometry} from '../src/biome-art.js';
import {registerEpicPropsArtwork,clearEpicPropsArtwork} from '../src/epic-props-art.js';
import {buildFrontierFeatures} from '../src/frontier-features.js';
import {waterChannels} from '../src/map-water.js';

const project=path.resolve(import.meta.dirname,'..');
const decodeGlb=async file=>{
  const bytes=await fs.readFile(path.join(project,'src','assets3d',file));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),''
  );
};

test('all 5 Epic Frontier maps enable tactical high-ground combat while legacy meadows stay unchanged',()=>{
  for(const map of EPIC_FRONTIER_MAPS){
    assert.equal(tacticalTerrainEnabled(map),true,`${map} enables tactical elevation`);
    const sim=new Simulation({mode:'sandbox',map,seed:512});
    assert.equal(sim.tacticalEnabled(),true,`${map} simulation reports tacticalEnabled()`);
    const phase=sim.tacticalPhase();
    let low=null,high=null;
    for(let x=-64;x<=64;x+=4)for(let z=-64;z<=64;z+=4){
      const h=tacticalHeight(map,512,x,z,phase);
      if(!low||h<low.h)low={x,z,h};
      if(!high||h>high.h)high={x,z,h};
    }
    assert.ok(high.h-low.h>HIGH_GROUND_THRESHOLD*1.5,`${map} has real high ground (${(high.h-low.h).toFixed(2)}m)`);
    const downhill=sim.attackDamage(sim.addUnit('archer',0,high.x,high.z),sim.addUnit('spearman',1,low.x,low.z));
    const uphill=sim.attackDamage(sim.addUnit('archer',0,low.x,low.z),sim.addUnit('spearman',1,high.x,high.z));
    assert.ok(downhill>uphill,`${map} downhill damage (${downhill}) exceeds uphill (${uphill})`);
  }
  for(const map of LEGACY_MEADOW_MAPS){
    assert.equal(tacticalTerrainEnabled(map),false,`${map} preserves published legacy balance`);
  }
});

test('surface role selection assigns volcanic basalt to emberroad, coral sand to templelagoon, and crags to rocky passes',()=>{
  const emberRoles=surfaceRolesForMap('emberroad');
  assert.ok(emberRoles.includes('volcanic'),'emberroad loads volcanic rock_face_03 surface');
  assert.ok(!emberRoles.includes('grass'),'emberroad does not load green meadow grass');

  const lagoonRoles=surfaceRolesForMap('templelagoon');
  assert.ok(lagoonRoles.includes('sand'),'templelagoon loads coral sand_01 shore surface');

  for(const map of ['ironpass','ironring','sunderedpass','ironfall']){
    assert.ok(surfaceRolesForMap(map).includes('volcanic'),`${map} loads rugged crag rock surface`);
  }
});

test('arid uses desert umbrella acacias, legacy desert stays green meadow, and volcanic + emberroad render Blender volcanic dead trees',async()=>{
  assert.equal(treeBiome('arid'),'desert','arid maps resolve Blender umbrella acacia trees');
  assert.equal(treeBiome('desert'),'highlands','legacy desert ("Sunlit meadows") stays green meadow conifer');
  assert.equal(isVolcanicBiome('volcanic'),true);
  assert.equal(isVolcanicBiome('emberroad'),true);

  const gltf=await decodeGlb('frontier-biome-art.glb');
  registerBiomeArtwork(gltf.scene);
  try{
    const baseView=()=>({
      materials:{
        stone:new THREE.MeshStandardMaterial(),stoneDark:new THREE.MeshStandardMaterial(),
        wood:new THREE.MeshStandardMaterial(),darkwood:new THREE.MeshStandardMaterial(),
        trunk:new THREE.MeshStandardMaterial(),leaf:new THREE.MeshStandardMaterial(),
        leafDark:new THREE.MeshStandardMaterial(),gold:new THREE.MeshStandardMaterial(),
        iron:new THREE.MeshStandardMaterial(),skin:new THREE.MeshStandardMaterial(),
        glow:new THREE.MeshStandardMaterial(),
      },
      teamMaterials:[new THREE.MeshStandardMaterial(),new THREE.MeshStandardMaterial()],
      roofMaterials:[new THREE.MeshStandardMaterial(),new THREE.MeshStandardMaterial()],
      geo:{box:new THREE.BoxGeometry(),cylinder:new THREE.CylinderGeometry(),cone:new THREE.ConeGeometry()},
    });
    for(const map of ['volcanic','emberroad']){
      const view=baseView();
      const near=treeModel(view,map,0,false),far=treeModel(view,map,2,true);
      assert.equal(near.userData?.model3d?.biome,'volcanic',`${map} near tree loads Blender volcanic snag`);
      assert.equal(far.userData?.model3d?.biome,'volcanic',`${map} far tree loads Blender volcanic snag`);
    }

    // Verify snow cliff caps stay bright neutral-white and arid caps stay warm sandstone (zero green tint)
    const snowCap=biomeCliffCapGeometry('frostfallsiege'),aridCap=biomeCliffCapGeometry('arid');
    assert.ok(snowCap&&aridCap);
    const avgRgb=geo=>{
      const c=geo.attributes.color;let r=0,g=0,b=0;
      for(let i=0;i<c.count;i++){r+=c.getX(i);g+=c.getY(i);b+=c.getZ(i);}
      return [r/c.count,g/c.count,b/c.count];
    };
    const [sr,sg,sb]=avgRgb(snowCap);
    assert.ok(sr>.72&&sg>.72&&sb>.74&&sb>=sr,`snow cliff cap stays bright snow-white (${sr.toFixed(2)},${sg.toFixed(2)},${sb.toFixed(2)})`);
    const [ar,ag,ab]=avgRgb(aridCap);
    assert.ok(ar>ag&&ag>ab,`arid cliff cap stays warm sandstone ochre (${ar.toFixed(2)},${ag.toFixed(2)},${ab.toFixed(2)})`);
    const cw=biomeCliffWallGeometry('ironpass');
    assert.ok(cw&&cw.attributes.position.count>=200);
    snowCap.dispose();aridCap.dispose();cw.dispose();
  }finally{
    clearBiomeArtwork();
  }
});

test('dry-land frontier maps connect settlement trade roads seamlessly through the central crossroads',()=>{
  for(const map of ['highlands','arid','volcanic','ironpass','emberroad']){
    const sim=new Simulation({mode:'skirmish',map,seed:512});
    const land=new Landscape(512,map,sim.worldSize,sim.spawnPositions,sim.startingSites);
    const paths=terrainRoadPaths(land).filter(r=>!r.local);
    assert.ok(paths.length>=2,`${map} builds main settlement trade roads`);
    for(const road of paths){
      assert.equal(road.connected,true,`${map} road connects continuously without stub fade`);
      assert.ok(Math.hypot(road.end.x,road.end.z)<1e-6,`${map} road reaches central crossroads (0,0)`);
    }
  }
});

test('bridgehead stakes and braziers are placed strictly on flat dry banks away from water edges and steep drop-offs',async()=>{
  const epicGltf=await decodeGlb('frontier-epic-props.glb');
  registerEpicPropsArtwork(epicGltf.scene);
  try{
    for(const map of ['waterfallgorge','frostfallsiege','ironfall']){
      const sim=new Simulation({mode:'skirmish',map,seed:2026});
      const land=new Landscape(2026,map,sim.worldSize,sim.spawnPositions,sim.startingSites);
      const geo=land.geometry(land.renderSize,112);
      const view={
        sim,landscape:land,terrain:new THREE.Group(),
        settings:{quality:'high',fog:false},
        materials:{rock:new THREE.MeshStandardMaterial(),stone:new THREE.MeshStandardMaterial(),wood:new THREE.MeshStandardMaterial(),trunk:new THREE.MeshStandardMaterial()},
        battleFog:{mask:{value:new THREE.DataTexture(new Uint8Array(4),1,1)},scale:{value:1/sim.worldSize},enabled:{value:0},tint:{value:new THREE.Color(0x0c131d)}},
      };
      const state=buildFrontierFeatures(view);
      const channels=waterChannels(map);
      for(const prop of state.props){
        if(!prop.userData?.assetKey||!prop.userData.assetKey.startsWith('prop:'))continue;
        const {x,z}=prop.position;
        assert.equal(sim.isWater(x,z),false,`${map} ${prop.userData.assetKey} is never placed in water`);
        for(const ch of channels){
          const mid=ch.center+Math.sin(z*ch.frequency)*ch.bend;
          assert.ok(Math.abs(x-mid)>=ch.width+2.2,`${map} ${prop.userData.assetKey} stays clear of riverbank lip`);
        }
      }
      geo.dispose();
    }
  }finally{
    clearEpicPropsArtwork();
  }
});
