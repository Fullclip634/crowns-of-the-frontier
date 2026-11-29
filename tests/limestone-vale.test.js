import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Simulation} from '../src/simulation.js';
import {campaignObjective} from '../src/campaigns.js';
import {campaignAtlasState} from '../src/campaign-map-data.js';
import {MAPS,MISSIONS} from '../src/data.js';
import {precacheFiles} from '../scripts/offline-assets.js';
import {LIMESTONE_VALE,VALE_ART,VALE_MUSTER,VALE_HOLD_SECONDS,VALE_SUPPLIES,valeCliffAt,valeHeight} from '../src/limestone-vale.js';

const advance=(sim,seconds)=>{for(let i=0;i<seconds*10&&!sim.ended;i++)sim.tick(.1);};
const roundTrip=value=>JSON.parse(JSON.stringify(value));

test('Limestone Vale unlocks after XIX and stays out of multiplayer and skirmish map lists',()=>{
  assert.equal(MISSIONS.at(-1).id,'campaign20');
  assert.equal(campaignAtlasState().nodes.at(-1).status,'locked');
  assert.equal(campaignAtlasState({campaign19:true}).nodes.at(-1).unlocked,true);
  assert.equal(MAPS[LIMESTONE_VALE],undefined);
});

test('both ramps and the ford admit siege, cliffs block land movement and foundations',()=>{
  const sim=new Simulation({mode:'campaign20',seed:4320});
  const cellBlocked=(x,z)=>{const cell=sim.cell(x,z);return !!sim.grid(0)[cell.z*sim.gridSize+cell.x];};
  assert.equal(sim.isWater(0,0),false);
  assert.equal(sim.isWater(0,16),true);
  assert.equal(cellBlocked(0,16),true);
  assert.ok(valeHeight(-66,0)-valeHeight(-15,0)>7);
  assert.equal(cellBlocked(-36,18),true);
  assert.equal(cellBlocked(-38,0),false);
  assert.equal(sim.buildValid('workshop',-70,5),true);
  assert.equal(sim.buildValid('house',-36,18,1),false);
  assert.equal(sim.buildValid('house',-33,0,1),false);
  assert.equal(sim.buildValid('dock',-8,37,1),false);
  for(const entity of sim.entities.filter(e=>e.kind==='building'||e.kind==='unit')){
    assert.equal(valeCliffAt(entity.x,entity.z,entity.kind==='building'?entity.r:.3),false,entity.type);
  }

  sim.tickAI=()=>{};
  const ram=sim.addUnit('ram',0,-53,0);
  sim.command([ram.id],{type:'move',x:55,z:0});
  const passed=new Set();
  for(let n=0;n<450&&ram.x<54;n++){
    sim.tick(.1);
    assert.equal(sim.isWater(ram.x,ram.z),false);
    assert.equal(valeCliffAt(ram.x,ram.z),false);
    if(ram.x>-39)passed.add('western ramp');
    if(ram.x>0)passed.add('ford');
    if(ram.x>40)passed.add('eastern ramp');
  }
  assert.deepEqual([...passed],['western ramp','ford','eastern ramp']);
  assert.ok(ram.x>=54,'ram actually arrives on the eastern hill');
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
  advance(sim,35);
  assert.equal(sim.campaignState.stage,2);
  const keep=sim.owned(1,'building','keep')[0],capital=sim.owned(1,'building','towncenter')[0];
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
