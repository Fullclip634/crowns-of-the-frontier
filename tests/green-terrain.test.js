import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {terrainBiome,LEGACY_MEADOW_MAPS} from '../src/terrain-biomes.js';
import {terrainWeights,roadDistance} from '../src/terrain-layout.js';
import {Landscape} from '../src/landscape.js';
import {GroundCover} from '../src/ground-cover.js';
import {MAPS} from '../src/data.js';
import {biomeCliffGeometry,clearBiomeArtwork,registerBiomeArtwork} from '../src/biome-art.js';
import {pebbleGeometry,TerrainDetails} from '../src/terrain-details.js';

test('Emerald Highlands uses its authored rock in the existing Performance batch',async()=>{
  const bytes=await readFile(new URL('../src/assets3d/frontier-highlands-rock.glb',import.meta.url));
  assert.ok(bytes.length<=10*1024);
  const {scene}=await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'');
  registerBiomeArtwork(scene);
  const fallback=pebbleGeometry();
  try{
    const land=new Landscape(512,'highlands',240);
    land.geometry(land.renderSize,112).dispose();
    const view={landscape:land,terrain:new THREE.Group(),settings:{quality:'low',fog:false},
      sim:{entities:[]},clock:0,target:new THREE.Vector3(),zoom:40,angle:0,tilt:.7};
    const detail=new TerrainDetails(view),geometry=detail.mesh.geometry;
    assert.ok(detail.mesh.material.vertexColors);
    assert.ok(geometry.index.count<=fallback.attributes.position.count);
    assert.ok(geometry.boundingBox.min.y<0&&geometry.boundingBox.max.y>0);
    assert.ok(detail.entries.some(entry=>entry.type==='ledge'));
    assert.ok(detail.entries.length<=120);
    assert.equal(biomeCliffGeometry('valley',{performance:true}),null);
    detail.update(false,true);
    assert.equal(view.terrainDetailDiagnostics.drawCalls,1);
    assert.equal(view.terrainDetailDiagnostics.triangles,detail.mesh.count*geometry.index.count/3);
    geometry.dispose();detail.mesh.material.dispose();detail.mesh.dispose();
  }finally{
    clearBiomeArtwork();
    fallback.dispose();
  }
});

test('legacy meadow maps keep predominantly grass, green ground cover and readable paths',()=>{
  // The seven original maps are the green meadow frontier. New biome kinds
  // deliberately use sand, snow, ash and rock palettes (Goal 3) and are
  // covered by terrain-biomes.test.js instead.
  for(const map of LEGACY_MEADOW_MAPS){
    const land=new Landscape(512,map,400),style=terrainBiome(map);let checked=0;
    for(let z=-150;z<=150;z+=30)for(let x=-150;x<=150;x+=30){
      if(roadDistance(x,z,land)<4||land.channels().some(c=>Math.abs(x-c.center-Math.sin(z*c.frequency)*c.bend)<c.width+8))continue;
      const weights=terrainWeights(land,x,1,z,1);assert.ok(weights.grass>.72,map+' retains grass on open flat land');checked++;
    }
    assert.ok(checked>40);for(const color of [...style.ground,style.map]){const value=new THREE.Color(color);assert.ok(value.g>value.r&&value.g>value.b,map+' uses natural green fields');}
    const town=land.settlements[0];assert.ok(terrainWeights(land,town.x,.65,town.z,1).soil>.85,'a real dirt path remains visible');
  }
  assert.equal(terrainBiome('winter').grassTint,0xffffff);assert.equal(MAPS.desert.name,'Sunlit meadows');
});

test('meadow and rocky-frontier vegetation stays within the existing instance budgets and uses green solid grass',()=>{
  for(const map of ['desert','canyon'])for(const quality of ['low','high']){
    const land=new Landscape(512,map,240),view={landscape:land,terrain:new THREE.Group(),settings:{quality,fog:false},sim:{entities:[],isExplored:()=>true},clock:0,target:new THREE.Vector3(),zoom:40,angle:0,tilt:.7},cover=new GroundCover(view);
    assert.ok(cover.entries.length>500);assert.ok(cover.mesh.instanceMatrix.count<=(quality==='high'?4800:1800));assert.equal(view.groundCoverDiagnostics.drawCalls,1);
    for(const entry of cover.entries){const color=new THREE.Color(entry.color);assert.ok(color.g>color.r&&color.g>color.b);assert.ok(Number.isFinite(entry.y));}
    cover.mesh.geometry.dispose();cover.mesh.material.dispose();cover.mesh.dispose();
  }
});
