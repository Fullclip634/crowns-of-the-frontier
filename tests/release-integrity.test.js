import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import validator from 'gltf-validator';
import {Simulation} from '../src/simulation.js';
import {BATTLE_SIZES,battlePreset} from '../src/custom-battle.js';
import {frameStatistics} from '../scripts/frame-statistics.mjs';
import {preserveSecondaryColors} from '../scripts/blender/build-lod.mjs';
import {campaignMapMarkup} from '../src/campaign-map-ui.js';

const restore=sim=>Simulation.restore(JSON.parse(JSON.stringify(sim.serialize())));
const locations=sim=>sim.entities.filter(e=>e.hp>0).map(({id,x,z,hp,amount})=>[id,x,z,hp,amount]);

test('current bridges preserve deposits on nearby banks and resume active routes',()=>{
  for(const id of [6,14,15,16,17,18,19]){
    const sim=new Simulation({mode:'campaign'+id,seed:4300+id,difficulty:'story'});
    for(let i=0;i<150;i++)sim.tick(.1);
    const loaded=restore(sim);
    assert.deepEqual(locations(loaded),locations(sim),'chapter '+id);
    for(let i=0;i<20;i++){sim.tick(.1);loaded.tick(.1);}
    assert.deepEqual(locations(loaded),locations(sim),'continued chapter '+id);
  }
});

test('coastal shoals stay within water and world bounds at every size',()=>{
  for(const mapSize of Object.keys(BATTLE_SIZES)){
    for(const mode of ['custom','tides']){
      const sim=new Simulation({mode,mapSize,map:'coast',slots:battlePreset('2v2'),seed:512});
      const fish=sim.entities.filter(e=>e.kind==='resource'&&e.water&&e.hp>0);
      assert.equal(fish.length,Math.round(sim.worldSize/(mode==='custom'?10:12)));
      for(const e of fish){
        assert.ok(Math.abs(e.z)+e.r<=sim.halfWorld&&sim.isWater(e.x,e.z),mode+' '+mapSize);
      }
    }
  }
  const legacy=new Simulation({mode:'campaign6',seed:4306,replay:true,battlefieldLayout:4});
  assert.ok(legacy.entities.some(e=>e.water&&e.z===166),'old replays keep original placement');
});

test('frame statistics retain all slow callbacks in both rate and percentiles',()=>{
  const r=frameStatistics([10,10,1000,2980]);
  assert.equal(r.fps,1);
  assert.equal(r.p99FrameMs,2980);
  assert.equal(r.stallsAtLeastMs[1000],2);
  assert.equal(frameStatistics([]).fps,null);
});

test('LOD repair preserves the secondary channel without tinting primary surfaces',()=>{
  const attributes={COLOR_1:0},both={COLOR_0:1,COLOR_1:2};
  const data={meshes:[{primitives:[{attributes},{attributes:both}]}]};
  assert.equal(preserveSecondaryColors(data),1);
  assert.equal(preserveSecondaryColors(data),0);
  assert.deepEqual(attributes,{_SECONDARY_COLOR:0});
  assert.deepEqual(both,{COLOR_0:1,COLOR_1:2});
});

test('runtime GLB catalogues meet glTF validation rules',async()=>{
  const root=new URL('../src/assets3d/',import.meta.url);
  const files=fs.readdirSync(root).filter(f=>f.endsWith('.glb'));
  assert.ok(files.length>=17);
  for(const file of files){
    const {issues}=await validator.validateBytes(new Uint8Array(fs.readFileSync(new URL(file,root))),{maxIssues:5000});
    assert.equal(issues.numErrors,0,file+' '+JSON.stringify(issues.messages.filter(m=>m.severity===0).slice(0,2)));
    // Blender's two preview meshes are parented to the corresponding armature.
    // The runtime reads the bones and clips, not preview mesh world transforms.
    for(const warning of issues.messages.filter(m=>m.severity===1)){
      assert.equal(file,'frontier-skeletal-rigs.glb');
      assert.equal(warning.code,'NODE_SKINNED_MESH_NON_ROOT');
    }
    assert.ok(issues.numWarnings<=2);
  }
});

test('progress summary separates historical wins from difficulty-specific crowns',()=>{
  const html=campaignMapMarkup({progress:{campaign1:true,campaign2:{won:true,byDifficulty:{hard:{seconds:90,optional:true}}}}});
  assert.match(html,/Campaign progress · 10%/);
  assert.match(html,/Conqueror<\/span><strong>1\/20<\/strong><span>1 crown/);
  assert.doesNotMatch(html,/role="tablist"/);
});
