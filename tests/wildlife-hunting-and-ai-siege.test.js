import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {canGatherWildlife,isLiveWildlife,wildlifeHuntMaxHp} from '../src/wildlife.js';
import {entityBarRatio,entityStatusText} from '../src/entity-inspector.js';
import {applyWorkerDelta,createWorkerSession,encodeWorkerDelta} from '../src/sim-worker-protocol.js';
import {rebalanceSurplusMarket} from '../src/commander-ai.js';

function createCustomAlliedSim(seed=8801){
  return new Simulation({
    mode:'custom',
    map:'highlands',
    seed,
    difficulty:'hard',
    custom:{
      kingdoms:[
        {faction:'alder',team:1,controller:'human',name:'Player'},
        {faction:'sun',team:1,controller:'ai',name:'Ally Kingdom'},
        {faction:'raven',team:2,controller:'ai',name:'Rival North'},
        {faction:'iron',team:2,controller:'ai',name:'Rival East'},
      ],
    },
  });
}

test('Sheep, deer, and wild boar must be killed before any food can be gathered',()=>{
  const sim=new Simulation({mode:'sandbox',map:'highlands',seed:9101});
  const tc=sim.owned(0,'building','towncenter')[0];
  const kills=[];
  sim.on(e=>{if(e.type==='wildlife-killed')kills.push(e);});

  // 1. Living Sheep: slaughter strike kills first with zero food gathered on killing blow, then harvests
  const sheep=sim.addResource('food',tc.x+10,tc.z,150);
  sheep.wildlife='sheep';sheep.displayName='Flock sheep';sheep.herdOwner=0;
  sheep.huntMaxHp=wildlifeHuntMaxHp('sheep');sheep.huntHp=sheep.huntMaxHp;sheep.carcass=false;
  const shepherd=sim.addUnit('villager',0,sheep.x+1.3,sheep.z);
  shepherd.order={type:'gather',target:sheep.id};

  assert.equal(isLiveWildlife(sheep),true);
  assert.match(entityStatusText(sim,sheep),/Slaughter first for 150 Food/);

  sim.tickUnit(shepherd,0.1);
  assert.equal(sheep.carcass,true,'Sheep died on slaughter blow');
  assert.equal(sheep.huntHp,0,'Sheep huntHp reached 0');
  assert.equal(sheep.displayName,'Slaughtered sheep');
  assert.equal(sheep.amount,150,'Zero food gathered on killing blow tick');
  assert.equal(shepherd.carry,0,'Shepherd carries 0 food until carcass harvesting starts');
  assert.equal(kills.length,1,'wildlife-killed event emitted for sheep');
  assert.match(entityStatusText(sim,sheep),/Carcass · 150 \/ 150 Food/);

  sim.tickUnit(shepherd,1.0);
  assert.ok(shepherd.carry>3.5&&sheep.amount<150,'Food harvesting begins only after sheep is killed');

  // 2. Living Wild Boar: requires 3 strikes, zero food while alive, fights back while alive, stops when dead
  const boar=sim.addResource('food',tc.x+16,tc.z+12,340);
  boar.wildlife='boar';boar.displayName='Wild boar';boar.homeX=boar.x;boar.homeZ=boar.z;boar.boarCooldown=0;
  boar.huntMaxHp=wildlifeHuntMaxHp('boar');boar.huntHp=boar.huntMaxHp;boar.carcass=false;
  const hunter=sim.addUnit('villager',0,boar.x+1.4,boar.z);
  const startHp=hunter.hp;
  hunter.order={type:'gather',target:boar.id};

  // Strike 1 (t=0.1s): boar drops 40 -> 26 HP, still alive, ZERO food taken
  sim.tick(0.1);
  assert.equal(boar.carcass,false,'Wild boar survives first hit');
  assert.equal(boar.huntHp,26);
  assert.equal(boar.amount,340,'No food gathered from living boar after strike 1');
  assert.equal(hunter.carry,0);
  assert.ok(hunter.hp<startHp,'Living wounded boar gores hunter');
  assert.ok(entityBarRatio(boar)<1&&entityBarRatio(boar)>0.5,'Inspector bar tracks live boar HP');

  // Tick through strike 2 (40->26->12): still alive, ZERO food taken
  for(let i=0;i<10;i++)sim.tick(0.1);
  assert.equal(boar.carcass,false,'Wild boar still alive after second hit');
  assert.equal(boar.huntHp,12);
  assert.equal(boar.amount,340,'Still zero food gathered while boar has 12 HP');

  // Tick through strike 3 (12->0): boar dies and becomes a carcass
  for(let i=0;i<10;i++)sim.tick(0.1);
  assert.equal(boar.carcass,true,'Wild boar dies on third hit');
  assert.equal(boar.huntHp,0);
  assert.equal(boar.displayName,'Hunted boar');
  const hpAfterBoarDeath=hunter.hp;
  const deadBoarPos={x:boar.x,z:boar.z};

  // Subsequent ticks: boar stays completely still, never attacks again, and hunter harvests food
  for(let i=0;i<15;i++)sim.tick(0.1);
  assert.equal(boar.x,deadBoarPos.x,'Dead boar carcass does not move');
  assert.equal(boar.z,deadBoarPos.z);
  assert.ok(hunter.hp>=hpAfterBoarDeath,'Dead boar carcass never damages hunter');
  assert.ok(boar.amount<340&&hunter.carry>0,'Hunter harvests food after boar is killed');

  // 3. Living Deer: requires 2 strikes with zero food while alive
  const deer=sim.addResource('food',tc.x-14,tc.z+12,280);
  deer.wildlife='deer';deer.displayName='Wild stag';
  deer.huntMaxHp=wildlifeHuntMaxHp('deer');deer.huntHp=deer.huntMaxHp;deer.carcass=false;
  const archerVil=sim.addUnit('villager',0,deer.x+1.3,deer.z);
  archerVil.order={type:'gather',target:deer.id};
  sim.tickUnit(archerVil,0.1);
  assert.equal(deer.carcass,false);
  assert.equal(deer.huntHp,10);
  assert.equal(deer.amount,280,'Zero food gathered from living deer');
  sim.tickUnit(archerVil,1.0);
  assert.equal(deer.carcass,true,'Deer slain on second hit');
  assert.equal(deer.displayName,'Hunted deer');
  assert.equal(deer.amount,280,'Zero food taken on killing tick');
  sim.tickUnit(archerVil,1.0);
  assert.ok(deer.amount<280&&archerVil.carry>0,'Deer carcass yields food once slain');
});

test('Allied villagers cannot steal or gather food from a teammate flock or freshly hunted carcass',()=>{
  const sim=createCustomAlliedSim(9102);
  assert.equal(sim.allied(0,1),true,'Owners 0 and 1 are allies');
  assert.equal(sim.hostile(0,2),true,'Owners 0 and 2 are enemies');

  const p0tc=sim.owned(0,'building','towncenter')[0];
  const sheep=sim.addResource('food',p0tc.x+8,p0tc.z,150);
  sheep.wildlife='sheep';sheep.displayName='Flock sheep';sheep.herdOwner=0;
  sheep.huntMaxHp=12;sheep.huntHp=12;sheep.carcass=false;

  // Allied villager right beside Player 0's live sheep
  const allyVil=sim.addUnit('villager',1,sheep.x+1.2,sheep.z);
  assert.equal(canGatherWildlife(sim,1,sheep),false,'Ally cannot gather teammate live sheep');
  assert.equal(canGatherWildlife(sim,0,sheep),true,'Owner can gather own sheep');

  // Right-click / smartCommand from ally must NOT issue gather on Player 0's sheep
  sim.smartCommand([allyVil.id],sheep,sheep.x,sheep.z,false,false,1);
  assert.notEqual(allyVil.order?.type,'gather','Allied smartCommand refuses to gather teammate sheep');

  // Even a forced gather order from an ally aborts immediately without hurting or harvesting the sheep
  allyVil.order={type:'gather',target:sheep.id};
  sim.tickUnit(allyVil,0.5);
  assert.equal(allyVil.order,null,'Forced allied gather order on teammate sheep is aborted');
  assert.equal(sheep.huntHp,12,'Teammate sheep took zero damage from ally');
  assert.equal(sheep.amount,150,'Teammate sheep lost zero food to ally');

  // Player 0 slaughters their own sheep -> ally STILL cannot poach the slaughtered sheep carcass
  const ownVil=sim.addUnit('villager',0,sheep.x-1.2,sheep.z);
  ownVil.order={type:'gather',target:sheep.id};
  sim.tickUnit(ownVil,0.1);
  assert.equal(sheep.carcass,true);
  assert.equal(sheep.herdOwner,0);
  assert.equal(sheep.carcassOwner,0);
  assert.equal(canGatherWildlife(sim,1,sheep),false,'Ally still cannot poach teammate slaughtered sheep carcass');

  // Player 0 hunts a boar -> ally cannot poach Player 0's boar carcass, but enemy CAN contest it
  const boar=sim.addResource('food',p0tc.x+15,p0tc.z-8,340);
  boar.wildlife='boar';boar.huntMaxHp=40;boar.huntHp=10;boar.carcass=false;
  const p0Hunter=sim.addUnit('villager',0,boar.x+1.2,boar.z);
  p0Hunter.order={type:'gather',target:boar.id};
  sim.tickUnit(p0Hunter,0.1);
  assert.equal(boar.carcass,true);
  assert.equal(boar.carcassOwner,0);
  assert.equal(canGatherWildlife(sim,0,boar),true,'Hunter kingdom harvests its own boar carcass');
  assert.equal(canGatherWildlife(sim,1,boar),false,'Allied kingdom does not poach teammate boar carcass');
  assert.equal(canGatherWildlife(sim,2,boar),true,'Hostile kingdom may raid/contest an enemy carcass');
});

test('Web Worker delta protocol syncs wildlife huntHp, carcass state, ownership, and kill events',()=>{
  const session=createWorkerSession({options:{mode:'sandbox',map:'highlands',seed:9103},matchId:1});
  const sim=session.sim;
  const shadow=new Simulation({mode:'sandbox',map:'highlands',seed:9103});
  const sheep=sim.entities.find(e=>e.kind==='resource'&&e.wildlife==='sheep');
  assert.ok(sheep,'Sandbox highlands spawned a flock sheep');

  const vil=sim.addUnit('villager',0,sheep.x+1.2,sheep.z);
  vil.order={type:'gather',target:sheep.id};
  sim.tick(0.1);
  assert.equal(sheep.carcass,true,'Worker sim slaughtered sheep');

  const {packet}=encodeWorkerDelta(session,{steps:1});
  const forwarded=[];
  applyWorkerDelta(shadow,packet,{onEvent:e=>forwarded.push(e)});

  const shadowSheep=shadow.get(sheep.id);
  assert.equal(shadowSheep.carcass,true,'Shadow entity synced carcass=true');
  assert.equal(shadowSheep.huntHp,0,'Shadow entity synced huntHp=0');
  assert.equal(shadowSheep.displayName,'Slaughtered sheep','Shadow entity synced slaughtered displayName');
  assert.equal(shadowSheep.herdOwner,0,'Shadow entity synced herdOwner');
  assert.equal(shadowSheep.carcassOwner,0,'Shadow entity synced carcassOwner');
  assert.ok(forwarded.some(e=>e.type==='wildlife-killed'),'wildlife-killed event forwarded to main thread');
});

test('Imperial AI Siege Scaling builds 2 Siege Workshops and sells hoarded Imperial food into gold',()=>{
  const sim=new Simulation({mode:'skirmish',map:'highlands',seed:9104,difficulty:'hard'});
  const p1=sim.players[1];
  const tc=sim.owned(1,'building','towncenter')[0];

  // Put AI in Imperial Age with strong economy & all prerequisite production buildings
  p1.age=3;
  p1.resources={food:4800,wood:2400,gold:1650,stone:900};
  const market=sim.addBuilding('market',1,tc.x+12,tc.z+10,true);
  sim.addBuilding('barracks',1,tc.x-12,tc.z+8,true);
  sim.addBuilding('barracks',1,tc.x-18,tc.z+8,true);
  sim.addBuilding('barracks',1,tc.x-24,tc.z+8,true);
  sim.addBuilding('range',1,tc.x-12,tc.z-8,true);
  sim.addBuilding('range',1,tc.x-18,tc.z-8,true);
  sim.addBuilding('stable',1,tc.x+12,tc.z-8,true);
  sim.addBuilding('stable',1,tc.x+18,tc.z-8,true);
  sim.addBuilding('blacksmith',1,tc.x+6,tc.z+14,true);
  sim.addBuilding('monastery',1,tc.x-6,tc.z+14,true);
  sim.addBuilding('workshop',1,tc.x+18,tc.z+14,true);
  for(let i=0;i<18;i++)sim.addUnit('villager',1,tc.x-4+(i%6)*1.6,tc.z-4+Math.floor(i/6)*1.6);

  // Imperial market rebalancing sells >3600 Food even when Gold is 1650 (< 2200 Imperial target)
  const trades=rebalanceSurplusMarket(sim,1,[market]);
  assert.ok(trades>=2,`Expected Imperial food-to-gold rebalancing trades, got ${trades}`);
  assert.ok(p1.resources.gold>1750,`Expected gold to climb toward 2200 Imperial target, got ${p1.resources.gold}`);

  // Imperial AI constructs a second Siege Workshop when already owning 1
  for(let i=0;i<5;i++)sim.tickAI(1);
  const workshops=sim.owned(1,'building','workshop').length;
  assert.equal(workshops,2,`Expected Imperial AI to scale up to 2 Siege Workshops, got ${workshops}`);

  // Castle Age stays capped at 1 Siege Workshop
  const castleSim=new Simulation({mode:'skirmish',map:'highlands',seed:9105,difficulty:'hard'});
  const c1=castleSim.players[1];
  const ctc=castleSim.owned(1,'building','towncenter')[0];
  c1.age=2;
  c1.resources={food:400,wood:2400,gold:400,stone:400}; // Not saving for Imperial Age
  castleSim.addBuilding('market',1,ctc.x+12,ctc.z+10,true);
  castleSim.addBuilding('barracks',1,ctc.x-12,ctc.z+8,true);
  castleSim.addBuilding('barracks',1,ctc.x-18,ctc.z+8,true);
  castleSim.addBuilding('barracks',1,ctc.x-24,ctc.z+8,true);
  castleSim.addBuilding('range',1,ctc.x-12,ctc.z-8,true);
  castleSim.addBuilding('range',1,ctc.x-18,ctc.z-8,true);
  castleSim.addBuilding('stable',1,ctc.x+12,ctc.z-8,true);
  castleSim.addBuilding('stable',1,ctc.x+18,ctc.z-8,true);
  castleSim.addBuilding('blacksmith',1,ctc.x+6,ctc.z+14,true);
  castleSim.addBuilding('monastery',1,ctc.x-6,ctc.z+14,true);
  castleSim.addBuilding('workshop',1,ctc.x+18,ctc.z+14,true);
  for(let i=0;i<18;i++)castleSim.addUnit('villager',1,ctc.x-4+(i%6)*1.6,ctc.z-4+Math.floor(i/6)*1.6);
  for(let i=0;i<5;i++)castleSim.tickAI(1);
  assert.equal(castleSim.owned(1,'building','workshop').length,1,'Castle Age AI stays at 1 Siege Workshop');
});
