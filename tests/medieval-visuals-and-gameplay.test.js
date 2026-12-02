import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {Simulation} from '../src/simulation.js';
import {UNITS} from '../src/data.js';
import {battlePreset} from '../src/custom-battle.js';
import {GARRISONS,garrisonCount,garrisonArrows,canGarrisonUnit} from '../src/garrison.js';
import {shelterControls} from '../src/garrison-ui.js';
import {canConvertTarget,RELIC_GOLD_PER_SECOND,tradeRouteGold} from '../src/medieval-mechanics.js';
import {rebalanceSurplusMarket} from '../src/commander-ai.js';
import {shadeBattlefieldFog} from '../src/fog-surface.js';
import {installNodeRuntime} from '../src/render-runtime.js';
import {MeshStandardNodeMaterial,battlefieldFog} from '../src/render-nodes.js';
import {createWebGLBloomPipeline} from '../src/webgl-bloom.js';
import {resourceModel} from '../src/models-3d.js';
import {WorldView} from '../src/world.js';
import {entityDisplayName,entityStatusText,inspectorStatsMarkup,inspectorEyebrow} from '../src/entity-inspector.js';
import {ReplayDriver,MatchReplayRecorder,MEDIEVAL_EXPANSION_RULES_VERSION} from '../src/replay.js';

function makeRenderFixture(){
  const view=Object.create(WorldView.prototype);
  const mat=color=>new THREE.MeshStandardMaterial({color});
  view.materials={
    stone:mat(0xc1b9a4),stoneDark:mat(0x8c9288),plaster:mat(0xe6d5b4),wood:mat(0x756046),
    darkwood:mat(0x483c30),gold:mat(0xd9b865),iron:mat(0x8a9ba0),leaf:mat(0x617b4b),
    leafDark:mat(0x3e6550),trunk:mat(0x66563e),skin:mat(0xd2b08d),berry:mat(0x9d4d48),
    soil:mat(0x837052),furrow:mat(0x6b6343),crop:mat(0xc3ad62),water:mat(0x6a9fa6),
    shadow:new THREE.MeshBasicMaterial({color:0x26382c,transparent:true,opacity:.14}),
  };
  view.teamMaterials=[mat(0x397f8c),mat(0x9a687d)];
  view.roofMaterials=[mat(0x5a6c66),mat(0x8b5949)];
  view.geo={box:new THREE.BoxGeometry(1,1,1),sphere:new THREE.IcosahedronGeometry(1,0),cylinder:new THREE.CylinderGeometry(1,1,1,10),cone:new THREE.ConeGeometry(1,1,7),roof:new THREE.ConeGeometry(1,1,4)};
  view.sim={options:{seed:512,map:'highlands'},players:[{faction:'alder',age:2},{faction:'raven',age:2}]};
  return view;
}

test('Smooth misty Fog of War runs on WebGL2 (5 taps + mist contour) and WebGPU node materials',()=>{
  const fogMask=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);
  const fog={mask:{value:fogMask},scale:{value:1/160},enabled:{value:1},tint:{value:new THREE.Color(0x13201e)},blur:{value:1}};
  const glMat=new THREE.MeshStandardMaterial();
  shadeBattlefieldFog(glMat,{battleFog:fog});
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
  glMat.onBeforeCompile(shader);
  assert.equal((shader.fragmentShader.match(/texture2D\(frontierFogMask,/g)||[]).length,5);
  assert.match(shader.fragmentShader,/fogWisp/);
  assert.match(shader.fragmentShader,/fogMistColor/);
  assert.match(glMat.customProgramCacheKey(),/:battlefield-fog-v2$/);

  installNodeRuntime({battlefieldFog,MeshStandardNodeMaterial});
  try{
    const nodeMat=new MeshStandardNodeMaterial();
    shadeBattlefieldFog(nodeMat,{battleFog:fog});
    assert.ok(nodeMat.outputNode,'WebGPU misty fog attaches outputNode');
    nodeMat.dispose();
  }finally{
    installNodeRuntime(null);
    fogMask.dispose();
    glMat.dispose();
  }
});

test('WebGL2 bloom helper gracefully skips non-WebGL2 or mock renderers',()=>{
  assert.equal(createWebGLBloomPipeline(null),null);
  assert.equal(createWebGLBloomPipeline({renderer:{isWebGPURenderer:true}}),null);
  assert.equal(createWebGLBloomPipeline({renderer:{}}),null);
});

test('Living medieval maps seed deer, sheep, boars, relics, lagoon fish, and canyon cliffs while preserving legacy replays',()=>{
  const skirmish=new Simulation({mode:'skirmish',map:'highlands',seed:2026});
  assert.equal(skirmish.simulationRules,MEDIEVAL_EXPANSION_RULES_VERSION);
  assert.ok(skirmish.entities.some(e=>e.wildlife==='deer'||e.wildlife==='doe'),'skirmish highlands has deer');
  assert.ok(skirmish.entities.some(e=>e.wildlife==='sheep'),'skirmish highlands has herdable sheep');
  assert.ok(skirmish.entities.some(e=>e.wildlife==='boar'),'skirmish highlands has wild boars');
  assert.ok(skirmish.candidatesFor('relic').length>=3,'skirmish highlands seeds sacred relics');

  const custom=new Simulation({mode:'custom',map:'riverland',mapSize:'spacious',seed:512,slots:battlePreset('2v2')});
  assert.ok(custom.entities.some(e=>e.wildlife==='deer'||e.wildlife==='doe'),'custom battle has deer');
  assert.ok(custom.entities.some(e=>e.wildlife==='sheep'),'custom battle has sheep');
  assert.ok(custom.entities.some(e=>e.wildlife==='boar'),'custom battle has wild boars');
  assert.ok(custom.entities.some(e=>e.kind==='resource'&&e.water),'riverland custom battle has fish shoals');
  assert.ok(custom.candidatesFor('relic').length>=3,'custom battle seeds sacred relics');

  const ch18=new Simulation({mode:'campaign18',seed:4318});
  assert.ok(ch18.entities.some(e=>e.kind==='resource'&&e.water),'Chapter XVIII temple lagoon teems with fish');

  const canyon=new Simulation({mode:'skirmish',map:'canyon',seed:818});
  assert.ok((canyon.barriers||[]).length>0,'canyon skirmish places outer rocky cliffs');

  // Legacy replay rules (<5) must not inject new entities or alter old layout
  const legacy=new Simulation({mode:'skirmish',map:'highlands',seed:2026,replay:true,simulationRules:4});
  assert.equal(legacy.candidatesFor('relic').length,0,'legacy v4 replay seeds zero relics');
  assert.equal(legacy.entities.some(e=>e.wildlife==='sheep'||e.wildlife==='boar'),false,'legacy v4 replay seeds zero sheep/boars');
});

test('3D models for Sacred Relic, Woolly Sheep, and Tusked Wild Boar build solid geometry',()=>{
  const view=makeRenderFixture();
  for(const entity of [
    {id:1,kind:'relic',type:'relic',x:0,z:0},
    {id:2,kind:'resource',type:'food',wildlife:'sheep',x:0,z:0},
    {id:3,kind:'resource',type:'food',wildlife:'boar',x:0,z:0},
  ]){
    const node=resourceModel(view,entity);
    const size=new THREE.Box3().setFromObject(node).getSize(new THREE.Vector3());
    assert.ok(size.x>0&&size.y>0&&size.z>0,`${entity.wildlife||entity.kind} has positive 3D volume`);
    if(entity.kind==='relic'){
      let hasHalo=false;
      node.traverse(c=>{if(c.userData?.relicHalo)hasHalo=true;});
      assert.equal(hasHalo,true,'Sacred Relic includes animated golden halo');
    }
  }
});

test('Military garrisoning shelters land soldiers, heals inside Castles, boosts ranged arrows, and preserves villager-only seekShelter',()=>{
  const sim=new Simulation({mode:'sandbox',map:'highlands',seed:77});
  sim.players[0].age=3;
  const keep=sim.addBuilding('keep',0,-15,15,true);
  const archer1=sim.addUnit('archer',0,keep.x+6,keep.z);
  const archer2=sim.addUnit('archer',0,keep.x+6.5,keep.z+1);
  const knight=sim.addUnit('knight',0,keep.x+7,keep.z-1);
  const ram=sim.addUnit('ram',0,keep.x+8,keep.z);
  knight.hp=knight.maxHp*.4;

  // Backwards-compatibility: seekShelter remains strictly villager-only
  assert.equal(sim.seekShelter([archer1.id,knight.id],keep.id,0),0);
  assert.equal(canGarrisonUnit(ram,0),false,'siege rams cannot garrison inside castles');
  assert.equal(canGarrisonUnit(knight,0),true,'knights can garrison');

  // UI exposes military garrison action
  assert.match(shelterControls(sim,[archer1,knight]),/data-action="garrison-units"/);

  // Right-click friendly Castle garrisons selected military troops
  sim.smartCommand([archer1.id,archer2.id,knight.id,ram.id],keep,keep.x,keep.z,false,false,0);
  for(let i=0;i<90;i++)sim.tick(.1);
  assert.equal(garrisonCount(sim,keep),3,'3 land military units garrisoned inside the Castle');
  assert.equal(ram.embarked,undefined,'siege ram stayed outside');

  // Ranged units add double arrow weight: (2+2+1) / 3 -> ceil(5/3) = 2 bonus arrows!
  assert.equal(garrisonArrows(sim,keep),2,'2 archers + 1 knight contribute 2 bonus arrows');

  // Garrisoned wounded knight recovers HP at Castle rate (+8 HP/s)
  const hpAfterEnter=knight.hp;
  for(let i=0;i<50;i++)sim.tick(.1);
  assert.ok(knight.hp>hpAfterEnter+25,`garrisoned knight healed inside Castle (${hpAfterEnter.toFixed(1)} -> ${knight.hp.toFixed(1)})`);
  assert.ok(GARRISONS.keep.healRate>GARRISONS.towncenter.healRate);

  // Ungarrison releases troops cleanly onto dry ground without worker gather orders
  const released=sim.returnToWork(keep.id,0);
  assert.equal(released,3);
  assert.equal(garrisonCount(sim,keep),0);
  assert.equal(knight.embarked,false);
  assert.equal(knight.order,null,'ungarrisoned knight is not assigned to gather resources');
});

test('Monk converts eligible enemy soldiers with faith cooldown and rejects heroes, kings, and siege',()=>{
  const sim=new Simulation({mode:'skirmish',map:'highlands',seed:901});
  const monk=sim.addUnit('monk',0,0,0);
  const enemyKnight=sim.addUnit('knight',1,5,0);
  const enemyRam=sim.addUnit('ram',1,30,30);
  const enemyKing=sim.addUnit('king',1,30,32);
  const enemyHero=sim.addUnit('hero_raven',1,30,34);
  for(const u of [enemyKnight,enemyRam,enemyKing,enemyHero])u.stance='hold';

  assert.equal(canConvertTarget(sim,monk,enemyKnight),true);
  assert.equal(canConvertTarget(sim,monk,enemyRam),false,'cannot convert siege');
  assert.equal(canConvertTarget(sim,monk,enemyKing),false,'cannot convert sovereign');
  assert.equal(canConvertTarget(sim,monk,enemyHero),false,'cannot convert hero');

  let convertedEvent=null;
  sim.on(e=>{if(e.type==='converted')convertedEvent=e;});
  sim.smartCommand([monk.id],enemyKnight,enemyKnight.x,enemyKnight.z,false,false,0);
  assert.equal(monk.order?.type,'convert');

  // Keep enemy knight stationary while the Monk completes its 4.5s conversion chant
  for(let i=0;i<60;i++){if(enemyKnight.owner===1)enemyKnight.order=null;sim.tick(.1);}
  assert.equal(enemyKnight.owner,0,'enemy knight flipped to player 0');
  assert.ok(convertedEvent&&convertedEvent.target.id===enemyKnight.id,'emitted converted event');
  assert.ok(monk.faithCooldown>10,'faith cooldown activates after conversion');
});

test('Sacred Relics can be gathered by Monks, enshrined in Monasteries for gold, persisted in saves, and dropped on destruction',()=>{
  const sim=new Simulation({mode:'sandbox',map:'highlands',seed:303});
  sim.players[0].age=3;
  const monastery=sim.addBuilding('monastery',0,-10,10,true);
  const relic=sim.addRelic(-4,10);
  const monk=sim.addUnit('monk',0,-6,10);

  assert.equal(entityDisplayName(sim,relic),'Sacred relic');
  assert.equal(inspectorEyebrow(sim,relic),'SACRED RELIC');
  assert.match(entityStatusText(sim,relic),/Sacred relic/);
  assert.match(inspectorStatsMarkup(sim,relic),/\+1\.2 Gold\/s/);

  sim.smartCommand([monk.id],relic,relic.x,relic.z,false,false,0);
  assert.equal(monk.order?.type,'pickup-relic');

  // Walk to relic -> auto-escort to monastery -> deposit
  for(let i=0;i<80;i++)sim.tick(.1);
  assert.equal(relic.hp,0,'ground relic picked up');
  assert.equal(monk.carryingRelic,false,'monk delivered relic');
  assert.equal(monastery.relics,1,'monastery holds 1 Sacred Relic');
  assert.match(inspectorStatsMarkup(sim,monastery),/1\/5/);

  // Generates passive gold over 10 seconds
  const goldBefore=sim.players[0].resources.gold;
  for(let i=0;i<100;i++)sim.tick(.1);
  const earned=sim.players[0].resources.gold-goldBefore;
  assert.ok(earned>=RELIC_GOLD_PER_SECOND*9.5,`monastery generated passive gold (${earned.toFixed(2)})`);

  // Save/restore preserves enshrined relics
  const restored=Simulation.restore(JSON.parse(JSON.stringify(sim.serialize())));
  assert.equal(restored.get(monastery.id).relics,1,'enshrined relic count survives save/restore');

  // Destroying monastery drops the Sacred Relic back onto the battlefield
  const relicsBeforeDestroy=restored.candidatesFor('relic').filter(r=>r.hp>0).length;
  restored.hurt(restored.get(monastery.id),99999,null);
  const relicsAfterDestroy=restored.candidatesFor('relic').filter(r=>r.hp>0).length;
  assert.equal(relicsAfterDestroy,relicsBeforeDestroy+1,'destroyed monastery drops its Sacred Relic');
});

test('Trade Carts and Trade Cogs shuttle gold between Markets and Harbors continuously',()=>{
  const sim=new Simulation({mode:'sandbox',map:'highlands',seed:404});
  sim.players[0].age=2;
  const m1=sim.addBuilding('market',0,-24,0,true);
  const m2=sim.addBuilding('market',0,12,0,true);
  const cart=sim.addUnit('tradecart',0,-20,0);
  assert.equal(UNITS.tradecart.role,'trade');
  assert.equal(UNITS.tradecog.role,'trade');
  assert.ok(tradeRouteGold(sim,0,m1,m2)>=12);

  const goldBefore=sim.players[0].resources.gold;
  let payouts=0;
  sim.on(e=>{if(e.type==='trade-gold'&&e.owner===0)payouts++;});
  sim.smartCommand([cart.id],m2,m2.x,m2.z,false,false,0);
  assert.equal(cart.order?.type,'trade');

  for(let i=0;i<220;i++)sim.tick(.1);
  assert.ok(payouts>=1,'Trade Cart completed at least one gold round-trip');
  assert.ok(sim.players[0].resources.gold>goldBefore+10,'Trade Cart deposited real gold');
});

test('Herdable Sheep trot toward owner Town Center when discovered and Wild Boar counters solitary hunters',()=>{
  const sim=new Simulation({mode:'sandbox',map:'highlands',seed:505});
  const tc=sim.owned(0,'building','towncenter')[0];
  // Place a fresh neutral sheep 18m from TC and a scout beside it
  const sheep=sim.addResource('food',tc.x+18,tc.z,150);
  sheep.wildlife='sheep';sheep.herdOwner=-1;sheep.homeX=sheep.x;sheep.homeZ=sheep.z;
  const scout=sim.addUnit('scout',0,sheep.x+3,sheep.z);
  scout.stance='hold';
  const startDist=Math.hypot(sheep.x-tc.x,sheep.z-tc.z);
  for(let i=0;i<35;i++)sim.tick(.1);
  assert.equal(sheep.herdOwner,0,'scout claimed neutral flock sheep');
  const endDist=Math.hypot(sheep.x-tc.x,sheep.z-tc.z);
  assert.ok(endDist<startDist-4,`claimed sheep trotted toward Town Center (${startDist.toFixed(1)} -> ${endDist.toFixed(1)})`);

  // Place a Wild Boar and send a villager to hunt it
  const boar=sim.addResource('food',tc.x+14,tc.z+14,340);
  boar.wildlife='boar';boar.homeX=boar.x;boar.homeZ=boar.z;boar.boarCooldown=0;
  const hunter=sim.addUnit('villager',0,boar.x+1.5,boar.z);
  const startHp=hunter.hp;
  sim.command([hunter.id],{type:'gather',target:boar.id});
  for(let i=0;i<40;i++)sim.tick(.1);
  assert.ok(boar.amount<boar.initialAmount,'hunter harvested food from Wild Boar');
  assert.ok(hunter.hp<startHp&&hunter.hp>0,'Wild Boar gored hunter briefly without instantly killing them');
});

test('Late-game AI market rebalancing sells surplus food/wood into gold and replays deterministically',()=>{
  const sim=new Simulation({mode:'skirmish',map:'highlands',seed:606});
  const market=sim.addBuilding('market',1,30,-20,true);
  sim.players[1].resources={food:3400,wood:2800,gold:200,stone:400};
  const trades=rebalanceSurplusMarket(sim,1,[market]);
  assert.ok(trades>=2,'AI sold hoarded food/wood via Market');
  assert.ok(sim.players[1].resources.gold>300,'AI gained gold from surplus sales');

  // Full deterministic replay check with modern MEDIEVAL_EXPANSION_RULES_VERSION
  const live=new Simulation({mode:'skirmish',map:'highlands',seed:707});
  const recorder=new MatchReplayRecorder();
  recorder.attach(live,live.options);
  for(let i=0;i<30;i++)live.tick(.1);
  const record=JSON.parse(JSON.stringify(recorder.buildRecord({won:true})));
  const playback=new Simulation({...record.options,replay:true});
  const driver=new ReplayDriver(record,{});
  for(let i=0;i<30;i++){driver.step(playback);playback.tick(.1);}
  assert.equal(playback.entities.length,live.entities.length,'modern replay preserves exact entity count');
  assert.equal(playback.rng.state,live.rng.state,'modern replay preserves exact RNG state');
});
