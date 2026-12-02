import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Simulation} from '../src/simulation.js';
import {campaignObjective} from '../src/campaigns.js';
import {campaignAtlasState} from '../src/campaign-map-data.js';
import {MAPS,MISSIONS} from '../src/data.js';
import {Landscape} from '../src/landscape.js';
import {roadDistance} from '../src/terrain-layout.js';
import {WATER_WAVE_BOUND} from '../src/water-waves.js';
import {precacheFiles} from '../scripts/offline-assets.js';
import {LIMESTONE_VALE,LEGACY_VALE,VALE_SIZE,VALE_ART,valeMuster,valePoint,VALE_HOLD_SECONDS,VALE_SUPPLIES,valeCliffAt,valeHeight} from '../src/limestone-vale.js';
import {biomeAtmosphereKey} from '../src/sky-atmosphere.js';
import {terrainBiome} from '../src/terrain-biomes.js';

const VALE_MUSTER=valeMuster(LIMESTONE_VALE);
const advance=(sim,seconds)=>{for(let i=0;i<seconds*10&&!sim.ended;i++)sim.tick(.1);};
const roundTrip=value=>JSON.parse(JSON.stringify(value));

test('Limestone Vale unlocks after XIX and stays out of multiplayer and skirmish map lists',()=>{
  assert.equal(MISSIONS.at(-1).id,'campaign20');
  assert.equal(campaignAtlasState().nodes.at(-1).status,'locked');
  assert.equal(campaignAtlasState({campaign19:true}).nodes.at(-1).unlocked,true);
  assert.equal(MAPS[LIMESTONE_VALE],undefined);
});

test('pre-redesign saves keep their original battlefield and objective coordinates',()=>{
  const old=new Simulation({mode:'campaign20',map:LEGACY_VALE,replay:true,campaignSimulation:1,battlefieldLayout:4});
  old.campaignState.stage=1;
  const restored=Simulation.restore(roundTrip(old.serialize()));
  assert.equal(restored.options.map,LEGACY_VALE);
  assert.equal(restored.worldSize,224);
  assert.deepEqual(restored.spawnPositions,[{x:-66,z:0},{x:66,z:0}]);
  assert.deepEqual(campaignObjective(restored).marker,{x:16,z:0});
});

test('both ramps and the ford admit siege, cliffs block land movement and foundations',()=>{
  const sim=new Simulation({mode:'campaign20',seed:4320});
  const cellBlocked=(x,z)=>{const cell=sim.cell(x,z);return !!sim.grid(0)[cell.z*sim.gridSize+cell.x];};
  assert.equal(sim.isWater(0,0),false);
  assert.equal(sim.isWater(0,16),true);
  assert.equal(cellBlocked(0,16),true);
  assert.equal(sim.worldSize,VALE_SIZE);
  assert.equal(VALE_SIZE,400);
  assert.ok(Math.hypot(sim.spawnPositions[1].x-sim.spawnPositions[0].x,sim.spawnPositions[1].z-sim.spawnPositions[0].z)>230);
  assert.ok(valeHeight(...Object.values(valePoint(69,-23)))>valeHeight(...Object.values(valePoint(-66,0)))+2);
  const cliffSpot=valePoint(-36,18),rampSpot=valePoint(-33,8.5),buildSpot=valePoint(-86,-4);
  assert.equal(cellBlocked(cliffSpot.x,cliffSpot.z),true);
  assert.equal(cellBlocked(rampSpot.x,rampSpot.z),false);
  assert.equal(sim.buildValid('workshop',buildSpot.x,buildSpot.z),true);
  assert.equal(sim.buildValid('house',cliffSpot.x,cliffSpot.z,1),false);
  assert.equal(sim.buildValid('house',rampSpot.x,rampSpot.z,1),false);
  assert.equal(sim.buildValid('dock',-8,37,1),false);
  for(const entity of sim.entities.filter(e=>e.kind==='building'&&e.type!=='wall'||e.kind==='unit')){
    assert.equal(valeCliffAt(entity.x,entity.z,entity.kind==='building'?entity.r:.3),false,entity.type);
  }
  // Verify living AoE2 countryside, landmarks, shrines, relics, boss & hero generals
  assert.equal(sim.entities.filter(e=>e.kind==='shrine').length,1);
  assert.equal(sim.entities.filter(e=>e.kind==='relic').length,3);
  assert.ok(sim.entities.filter(e=>e.wildlife==='sheep').length>=4);
  assert.ok(sim.entities.filter(e=>e.wildlife==='boar').length>=2);
  assert.ok(sim.entities.filter(e=>e.wildlife==='deer'||e.wildlife==='doe').length>=9);
  assert.ok(sim.entities.filter(e=>e.water&&e.type==='food').length>=10);
  assert.ok(sim.entities.some(e=>e.owner===0&&e.type.startsWith('hero_')));
  assert.ok(sim.entities.some(e=>e.owner===1&&e.displayName==='Warden Corvin'));
  assert.ok(sim.battlefieldProps.length>=16);
  // Chapter XX exclusive palette & atmosphere leave other maps untouched
  assert.equal(biomeAtmosphereKey(LIMESTONE_VALE),'limestonevale');
  assert.equal(biomeAtmosphereKey('highlands'),'temperate');
  assert.notEqual(terrainBiome(LIMESTONE_VALE).ground[0],terrainBiome('highlands').ground[0]);

  sim.tickAI=()=>{};
  const start=valePoint(-53,0),end=valePoint(58,-23);
  const ram=sim.addUnit('ram',0,start.x,start.z);
  assert.equal(sim.count(0,'building','farm'),4);
  assert.equal(sim.count(0,'building','keep'),0);
  assert.equal(sim.count(1,'building','farm'),0);
  const gate=sim.owned(1,'building','gate')[0];
  assert.equal(gate.wallLinks.length,2);
  assert.equal(sim.pathTo(ram,end).length,0,'the closed gate seals the only walkable entrance');
  for(const e of sim.owned(1,'unit'))e.hp=0;
  for(const tower of sim.owned(1,'building','tower'))tower.cooldown=1e6;
  sim.command([ram.id],{type:'attack',target:gate.id});
  const passed=new Set();
  for(let n=0;n<1600&&gate.hp>0;n++){
    sim.tick(.1);
    assert.equal(sim.isWater(ram.x,ram.z),false);
    assert.equal(valeCliffAt(ram.x,ram.z),false);
    if(ram.x>-39)passed.add('western ramp');
    if(ram.x>0)passed.add('ford');
    if(ram.x>40)passed.add('eastern ramp');
  }
  assert.ok(gate.hp<=0,'the ram can reach and destroy the gate using ordinary orders');
  assert.deepEqual([...passed],['western ramp','ford','eastern ramp']);
  sim.command([ram.id],{type:'move',...end});
  for(let n=0;n<140&&Math.hypot(ram.x-end.x,ram.z-end.z)>1.5;n++)sim.tick(.1);
  assert.ok(Math.hypot(ram.x-end.x,ram.z-end.z)<=1.5,'ram actually arrives on the eastern hill');
});

test('the gravel ridge stays continuous above waves at both terrain resolutions',()=>{
  const land=new Landscape(4320,LIMESTONE_VALE,MISSIONS.at(-1).worldSize);
  for(const segments of [112,160]){
    const geometry=land.geometry(land.renderSize,segments);
    for(let x=-7;x<=7;x+=.5){
      for(const z of [-3,0,3]){
        assert.ok(land.surfaceHeightAt(x,z)>.08+WATER_WAVE_BOUND,`ford gap at ${x},${z} (${segments})`);
      }
      assert.ok(roadDistance(x,0,land,2.8)<1e-8);
    }
    assert.ok(land.surfaceHeightAt(0,14)<0,'the river beyond the ford remains underwater');
    geometry.dispose();
  }
});

test('Limestone Vale runs timed raids and completes all objectives through a save and checkpoint',()=>{
  let sim=new Simulation({mode:'campaign20',seed:4320,difficulty:'normal'});
  advance(sim,VALE_HOLD_SECONDS-2);
  assert.equal(sim.campaignState.stage,0);
  assert.ok(sim.stats.gathered>=VALE_SUPPLIES);
  assert.ok(sim.campaignState.fired.includes('c20-first-raid'));
  assert.ok(sim.campaignState.fired.includes('c20-second-raid'));
  assert.equal(sim.get(sim.owned(0,'building','towncenter')[0]?.id)?.type,'towncenter');
  sim=Simulation.restore(roundTrip(sim.serialize()));
  advance(sim,4);
  assert.equal(sim.campaignState.stage,1);
  assert.deepEqual(campaignObjective(sim).marker,VALE_MUSTER);
  assert.equal(sim.campaignCheckpoint.campaignState.stage,1);
  assert.equal(sim.campaignState.fired.filter(id=>id==='c20-first-raid').length,1);

  sim=Simulation.restore(roundTrip(sim.campaignCheckpoint));
  const force=sim.owned(0,'unit').filter(e=>['spearman','swordsman','archer'].includes(e.type)).slice(0,3);
  assert.equal(force.length,3);
  sim.command(force.map(e=>e.id),{type:'move',...VALE_MUSTER});
  advance(sim,50);
  assert.equal(sim.campaignState.stage,2);
  const keep=sim.owned(1,'building','keep')[0],capital=sim.owned(1,'building','towncenter')[0];
  const gate=sim.owned(1,'building','gate')[0];
  assert.deepEqual(campaignObjective(sim).marker,{x:gate.x,z:gate.z});
  sim.hurt(gate,gate.hp,force[0]);
  assert.deepEqual(campaignObjective(sim).marker,{x:keep.x,z:keep.z});
  sim.hurt(keep,keep.hp,force[0]);
  advance(sim,1);
  assert.equal(sim.ended,null);
  assert.deepEqual(campaignObjective(sim).marker,{x:capital.x,z:capital.z});
  sim.hurt(capital,capital.hp,force[0]);
  advance(sim,1);
  assert.equal(sim.ended?.won,true);
});

test('losing the town center ends the mission',()=>{
  const sim=new Simulation({mode:'campaign20',seed:4320});
  const center=sim.owned(0,'building','towncenter')[0];
  sim.hurt(center,center.hp,sim.owned(1,'unit','knight')[0]);
  advance(sim,1);
  assert.equal(sim.ended?.won,false);
});

test('the chapter-only catalogue packs all ten models, one shared atlas and bounded geometry',()=>{
  const bytes=readFileSync(new URL('../src/assets3d/limestone-vale.glb',import.meta.url));
  const doc=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  const drawnModels=new Set(VALE_ART.map(site=>site.model));
  const meshNodes=doc.nodes.filter(node=>node.mesh!==undefined);
  assert.deepEqual(new Set(meshNodes.map(node=>node.name)),drawnModels);
  assert.equal(drawnModels.size,10);
  assert.equal(doc.images.length,1);
  assert.equal(doc.materials.length,1);
  assert.ok(bytes.length<2_200_000);
  const triangles=new Map(meshNodes.map(node=>[node.name,doc.meshes[node.mesh].primitives.reduce(
    (n,prim)=>n+doc.accessors[prim.indices].count/3,0)]));
  assert.ok([...triangles.values()].every(count=>count>0&&count<=5000));
  assert.ok(VALE_ART.reduce((n,site)=>n+triangles.get(site.model),0)<120_000);
  assert.deepEqual(precacheFiles(['/assets/limestone-vale-hash123.glb']),[]);
});
