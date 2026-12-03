import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {Simulation} from '../src/simulation.js';
import {MODES,TECHS} from '../src/data.js';
import {IMPERIAL_UPGRADES_RULES_VERSION,MEDIEVAL_EXPANSION_RULES_VERSION} from '../src/replay.js';
import {dryFootprint} from '../src/battlefield-start.js';
import {barrierCollision} from '../src/terrain-barriers.js';
import {unitAttackRange} from '../src/combat-targeting.js';
import {entityDisplayName,inspectorStatsMarkup,unitAttackValue} from '../src/entity-inspector.js';
import {technologyState} from '../src/technology-tree.js';
import {UNIT_UPGRADE_TECH_IDS,unitLineDisplayName,unitUpgradeTier,unitVisualTierKey} from '../src/unit-upgrades.js';
import {clearImperialWildlifeArtwork,cloneImperialWildlifeProp,imperialUnitTemplate,imperialWildlifeArtworkState,registerImperialWildlifeArtwork} from '../src/imperial-wildlife-art.js';
import {CUSTOM_HOLD_VICTORY_SECONDS,VICTORY_RULES} from '../src/custom-battle.js';
import {battleObjectiveMarkup} from '../src/custom-battle-ui.js';
import {applyWorkerDelta,createWorkerSession,encodeWorkerDelta} from '../src/sim-worker-protocol.js';
import {endlessObjectiveSummary,readEndlessRecord,recordEndlessResult,spawnEndlessWave} from '../src/endless-siege.js';

const root=path.resolve(fileURLToPath(new URL('../',import.meta.url)));

test('Blender 4.5 frontier-imperial-wildlife.glb packs all 7 sculpted wildlife, relic, and Imperial unit models cleanly',async()=>{
  const glbPath=path.join(root,'src/assets3d/frontier-imperial-wildlife.glb');
  assert.ok(fs.existsSync(glbPath),'frontier-imperial-wildlife.glb exists');
  const bytes=fs.readFileSync(glbPath);
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  await MeshoptDecoder.ready;
  const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer,'');

  clearImperialWildlifeArtwork();
  registerImperialWildlifeArtwork(gltf.scene);
  const state=imperialWildlifeArtworkState();
  assert.equal(state.models,7,'Registered all 7 sculpted models');

  // Verify sculpted wildlife & relic pivots/halos
  const sheep=cloneImperialWildlifeProp('wildlife:sheep');
  const boar=cloneImperialWildlifeProp('wildlife:boar');
  const relic=cloneImperialWildlifeProp('relic:sacred');
  assert.ok(sheep&&boar&&relic,'Cloned sheep, boar, and relic templates');
  let sheepHead=false,boarHead=false,relicHalo=false;
  sheep.traverse(n=>{if(n.userData?.deerHead)sheepHead=true;});
  boar.traverse(n=>{if(n.userData?.deerHead)boarHead=true;});
  relic.traverse(n=>{if(n.userData?.relicHalo)relicHalo=true;});
  assert.equal(sheepHead,true,'Sculpted sheep preserves articulated grazing head pivot');
  assert.equal(boarHead,true,'Sculpted wild boar preserves articulated head pivot');
  assert.equal(relicHalo,true,'Sculpted sacred relic preserves rotating halo mesh');

  // Verify all 4 Imperial unit templates & Paladin horse-IK articulation
  for(const tier of ['halberdier','champion','arbalester','paladin']){
    const entry=imperialUnitTemplate(tier);
    assert.ok(entry?.template,`Imperial template unit:${tier} is registered`);
    let meshCount=0,motionCount=0,horseLegs=0;
    entry.template.traverse(n=>{
      if(!n.isMesh)return;
      meshCount++;
      if(n.userData?.motion)motionCount++;
      if(['horseleg','horseknee','horsehoof'].includes(n.userData?.motion?.type))horseLegs++;
    });
    assert.ok(meshCount>=6,`unit:${tier} has sculpted multi-part geometry (${meshCount} meshes)`);
    assert.ok(motionCount>=4,`unit:${tier} preserves articulated studio rig joints`);
    if(tier==='paladin')assert.ok(horseLegs>=12,`unit:paladin preserves 3-bone articulated horse legs (${horseLegs})`);
  }
  clearImperialWildlifeArtwork();
});

test('AoE2 Unit Line Upgrades enforce prerequisites, transform live stats/names/visuals, and keep legacy replays deterministic',()=>{
  assert.equal(UNIT_UPGRADE_TECH_IDS.length,8,'All 8 Castle & Imperial unit promotion techs defined');
  for(const id of UNIT_UPGRADE_TECH_IDS)assert.ok(TECHS[id],`TECHS.${id} registered`);

  const sim=new Simulation({mode:'sandbox',map:'highlands',seed:9201});
  const p0=sim.players[0];
  p0.age=3;
  p0.resources={food:9000,wood:9000,gold:9000,stone:9000};
  const tc=sim.owned(0,'building','towncenter')[0];
  const barracks=sim.addBuilding('barracks',0,tc.x+12,tc.z,true);
  const range=sim.addBuilding('range',0,tc.x+12,tc.z+10,true);
  const stable=sim.addBuilding('stable',0,tc.x-12,tc.z+10,true);

  const spear=sim.addUnit('spearman',0,tc.x+5,tc.z+5);
  const sword=sim.addUnit('swordsman',0,tc.x+6,tc.z+5);
  const arch=sim.addUnit('archer',0,tc.x+7,tc.z+5);
  const knight=sim.addUnit('knight',0,tc.x+8,tc.z+5);
  const enemyCav=sim.addUnit('knight',1,tc.x+15,tc.z+15);

  const baseSpearHp=spear.maxHp,baseSpearCavDmg=sim.attackDamage(spear,enemyCav);
  const baseArchRange=unitAttackRange(sim,arch),baseKnightHp=knight.maxHp,baseKnightArmor=sim.unitArmor(knight);

  // Imperial tier cannot be researched before Castle tier prerequisite
  assert.equal(sim.research(barracks.id,'halberdier'),false,'Cannot research Halberdier before Pikeman');
  assert.equal(technologyState(sim,'halberdier','tech',p0.faction).status,'Requires Pikeman');
  assert.equal(sim.research(stable.id,'paladin'),false,'Cannot research Paladin before Cavalier');

  // Research Castle tier promotions
  assert.equal(sim.research(barracks.id,'pikeman'),true);
  assert.equal(sim.research(range.id,'crossbowman'),true);
  assert.equal(sim.research(stable.id,'cavalier'),true);
  for(let i=0;i<450;i++)sim.tick(0.1);

  assert.equal(p0.tech.pikeman,1);
  assert.equal(p0.tech.crossbowman,1);
  assert.equal(p0.tech.cavalier,1);
  assert.equal(entityDisplayName(sim,spear),'Pikeman');
  assert.equal(entityDisplayName(sim,arch),'Crossbowman');
  assert.equal(entityDisplayName(sim,knight),'Cavalier');
  assert.ok(spear.maxHp>baseSpearHp,'Living Spearman HP upgraded on Pikeman completion');
  assert.ok(sim.attackDamage(spear,enemyCav)>baseSpearCavDmg*1.25,'Pikeman deals significantly higher anti-cav damage');
  assert.equal(unitAttackRange(sim,arch),baseArchRange+1,'Crossbowman gained +1 attack range');
  assert.equal(sim.unitArmor(knight),baseKnightArmor+1,'Cavalier gained +1 armor');

  // Now research Imperial tier promotions
  assert.equal(sim.research(barracks.id,'halberdier'),true);
  assert.equal(sim.research(barracks.id,'longswordsman'),true);
  assert.equal(sim.research(range.id,'arbalester'),true);
  assert.equal(sim.research(stable.id,'paladin'),true);
  for(let i=0;i<850;i++)sim.tick(0.1);
  assert.equal(sim.research(barracks.id,'champion'),true);
  for(let i=0;i<500;i++)sim.tick(0.1);

  assert.equal(unitUpgradeTier(sim,0,'spearman'),2);
  assert.equal(unitUpgradeTier(sim,0,'swordsman'),2);
  assert.equal(unitUpgradeTier(sim,0,'archer'),2);
  assert.equal(unitUpgradeTier(sim,0,'knight'),2);
  assert.equal(unitLineDisplayName(sim,'spearman',0),'Halberdier');
  assert.equal(unitLineDisplayName(sim,'swordsman',0),'Champion');
  assert.equal(unitLineDisplayName(sim,'archer',0),'Arbalester');
  assert.equal(unitLineDisplayName(sim,'knight',0),'Paladin');
  assert.equal(unitVisualTierKey(sim,spear),'halberdier');
  assert.equal(unitVisualTierKey(sim,sword),'champion');
  assert.equal(unitVisualTierKey(sim,arch),'arbalester');
  assert.equal(unitVisualTierKey(sim,knight),'paladin');
  assert.equal(unitAttackRange(sim,arch),baseArchRange+2,'Arbalester gained +2 attack range');
  assert.ok(knight.maxHp>baseKnightHp*1.4,'Paladin HP significantly upgraded');
  assert.ok(unitAttackValue(sim,knight)>30,'Inspector attack value reflects Paladin bonus');
  assert.match(inspectorStatsMarkup(sim,arch),/RNG<b>13m<\/b>/,'Inspector reflects Arbalester upgraded range');

  // AI researches unit-line upgrades in Imperial Age
  const aiSim=new Simulation({mode:'skirmish',map:'highlands',seed:9202,difficulty:'hard'});
  aiSim.players[1].age=3;
  aiSim.players[1].resources={food:3000,wood:2000,gold:2500,stone:800};
  const aiTc=aiSim.owned(1,'building','towncenter')[0];
  aiSim.addBuilding('barracks',1,aiTc.x+10,aiTc.z+8,true);
  aiSim.tickAI(1);
  const queued=aiSim.owned(1,'building').flatMap(b=>b.queue).filter(q=>q.kind==='tech');
  assert.ok(queued.some(q=>q.type==='pikeman'||q.type==='longswordsman'),'AI queues Castle/Imperial unit-line promotion techs');

  // Legacy replay rules (< IMPERIAL_UPGRADES_RULES_VERSION) reject new promotion techs cleanly
  const legacySim=new Simulation({mode:'sandbox',map:'highlands',seed:9203,replay:true,simulationRules:MEDIEVAL_EXPANSION_RULES_VERSION});
  legacySim.players[0].age=3;
  legacySim.players[0].resources={food:5000,wood:5000,gold:5000,stone:5000};
  const ltc=legacySim.owned(0,'building','towncenter')[0];
  const lbar=legacySim.addBuilding('barracks',0,ltc.x+12,ltc.z,true);
  assert.equal(legacySim.research(lbar.id,'pikeman'),false,'Legacy v5 replay does not unlock v6 unit line promotions');
});

test('Custom Battle supports Regicide, Sacred Relic Victory, and Sacred Shrines Dominion rules with worker sync',()=>{
  assert.ok(VICTORY_RULES.regicide&&VICTORY_RULES.relic&&VICTORY_RULES.shrine,'All 3 new Custom Battle victory rules registered');

  // 1. Custom Regicide (2v2): spawns Sovereign + Castle per kingdom; killing enemy Kings wins!
  const regSim=new Simulation({
    mode:'custom',map:'highlands',mapSize:'spacious',seed:9301,victory:'regicide',
    slots:[
      {enabled:true,name:'Alder',faction:'alder',team:1,controller:'human',difficulty:'normal'},
      {enabled:true,name:'Raven',faction:'raven',team:2,controller:'ai',difficulty:'normal'},
    ],
  });
  assert.equal(regSim.owned(0,'unit','king').length,1,'Player 0 spawns Sovereign King');
  assert.equal(regSim.owned(1,'unit','king').length,1,'Player 1 spawns Sovereign King');
  assert.ok(regSim.owned(0,'building','keep').length>=1,'Player 0 spawns Regicide Castle');
  assert.match(battleObjectiveMarkup(regSim),/YOUR SOVEREIGN/);
  const enemyKing=regSim.owned(1,'unit','king')[0];
  enemyKing.hp=0;
  regSim.checkVictory();
  assert.equal(regSim.players[1].defeated,true,'Killing rival Sovereign eliminates kingdom immediately');
  assert.equal(regSim.ended?.won,true,'Player alliance wins Custom Regicide');

  // 2. Custom Sacred Relic Victory + Web Worker sync
  const session=createWorkerSession({
    options:{
      mode:'custom',map:'highlands',mapSize:'spacious',seed:9302,victory:'relic',
      slots:[
        {enabled:true,name:'Alder',faction:'alder',team:1,controller:'human',difficulty:'normal'},
        {enabled:true,name:'Sun',faction:'sun',team:2,controller:'ai',difficulty:'normal'},
      ],
    },
    matchId:2,
  });
  const relicSim=session.sim;
  const relicShadow=new Simulation(relicSim.options);
  const tc0=relicSim.owned(0,'building','towncenter')[0];
  const mon=relicSim.addBuilding('monastery',0,tc0.x+14,tc0.z,true);
  const relics=relicSim.entities.filter(e=>e.kind==='relic'&&e.hp>0);
  assert.equal(relics.length,3);
  assert.match(battleObjectiveMarkup(relicSim),/0 \/ 3 enshrined/);
  for(const relic of relics){
    const monk=relicSim.addUnit('monk',0,relic.x+1,relic.z);
    monk.order={type:'pickup-relic',target:relic.id};
    relicSim.tickUnit(monk,.1);
    assert.equal(monk.carryingRelic,true);
    Object.assign(monk,{x:mon.x,z:mon.z+mon.r+1,order:{type:'deposit-relic',target:mon.id}});
    relicSim.tickUnit(monk,.1);
  }
  assert.equal(mon.relics,3);
  relicSim.tick(1.0);
  assert.equal(relicSim.customRelicHold?.team,1,'Enshrining every generated relic starts the victory countdown');
  assert.ok(relicSim.customRelicHold.seconds>=1.0);
  const {packet}=encodeWorkerDelta(session,{steps:1});
  applyWorkerDelta(relicShadow,packet);
  assert.equal(relicShadow.customRelicHold?.team,1,'Worker delta syncs customRelicHold to main thread');
  assert.equal(relicShadow.customRelicGoal,3);
  assert.match(battleObjectiveMarkup(relicShadow),/3 \/ 3 enshrined/);
  assert.match(battleObjectiveMarkup(relicShadow),/RELIC VICTORY IN/);
  relicSim.tick(CUSTOM_HOLD_VICTORY_SECONDS);
  assert.equal(relicSim.ended?.won,true,'Holding every relic for 180s achieves Sacred Relic Victory');

  // 3. Custom Sacred Shrines Dominion
  const shrineSim=new Simulation({
    mode:'custom',map:'highlands',mapSize:'spacious',seed:9303,victory:'shrine',
    slots:[
      {enabled:true,name:'Alder',faction:'alder',team:1,controller:'human',difficulty:'normal'},
      {enabled:true,name:'Iron',faction:'iron',team:2,controller:'ai',difficulty:'normal'},
    ],
  });
  const shrines=shrineSim.entities.filter(e=>e.hp>0&&e.kind==='shrine');
  assert.equal(shrines.length,3,'Custom Shrine mode spawns 3 contested Ancient Shrines');
  for(const s of shrines)s.owner=0;
  shrineSim.tick(1.0);
  assert.equal(shrineSim.customShrineHold?.team,1,'Team 1 begins Shrine Victory hold');
  assert.match(battleObjectiveMarkup(shrineSim),/Held ·/);
  shrineSim.tick(CUSTOM_HOLD_VICTORY_SECONDS);
  assert.equal(shrineSim.ended?.won,true,'Holding all 3 Shrines for 180s achieves Dominion Victory');
});

test('Endless Citadel Siege builds a fortified Castle Age citadel, spawns Boss Waves & bounties past Wave 10, and records personal best',()=>{
  assert.ok(MODES.some(m=>m.id==='endless'),'Endless Citadel Siege registered in MODES');
  const sim=new Simulation({mode:'endless',map:'highlands',faction:'alder',difficulty:'normal',seed:9401});
  assert.equal(sim.players[0].age,2,'Starts in Castle Age');
  assert.ok(sim.owned(0,'building','keep').length>=1,'Citadel starts with a completed Castle');
  assert.ok(sim.owned(0,'building','wall').length>=8,'Citadel starts enclosed with stone walls');
  assert.ok(sim.owned(0,'building','gate').length>=1,'Citadel starts with gatehouses');
  assert.ok(sim.owned(0,'unit','hero_alder').length===1,'Player Hero General starts in citadel');
  assert.equal(sim.owned(1,'building','towncenter').length,0,'No rival Town Center in Endless mode');

  const bounties=[],waves=[];
  sim.on(e=>{
    if(e.type==='endless-bounty')bounties.push(e);
    if(e.type==='wave')waves.push(e);
  });

  // Advance through 11 waves (past classic Survival's 10-wave limit!)
  for(let w=1;w<=11;w++){
    const spawned=spawnEndlessWave(sim);
    assert.equal(spawned,true,`Wave ${w} spawned cleanly`);
    // Clear wave enemies to keep test fast & verify endless never prematurely wins
    if(w===5||w===10){
      assert.equal(waves.at(-1).boss,true,`Wave ${w} is a Boss Warlord Wave`);
      assert.ok(sim.owned(1,'unit').some(u=>u.displayName?.includes(`Wave ${w}`)),`Wave ${w} spawned Boss Warlord Hero`);
    }
    for(const e of sim.owned(1,'unit'))e.hp=0;
    sim.checkVictory();
    assert.equal(sim.ended,null,`Endless mode continues past Wave ${w} without auto-winning`);
  }
  assert.equal(sim.wave,11,'Reached Wave 11 seamlessly');
  assert.ok(bounties.length>=10,'Plunder bounties awarded across waves');
  assert.ok(sim.players[1].tech.halberdier===1&&sim.players[1].tech.paladin===1,'Late waves escalate horde to Imperial Halberdiers & Paladins');

  // Verify personal best persistence & defeat condition
  const mem=new Map();
  const storage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)};
  sim.stats.kills=145;
  const saved=recordEndlessResult(sim,storage);
  assert.equal(saved.bestWave,11);
  assert.equal(saved.bestKills,145);
  assert.equal(readEndlessRecord(storage)?.bestWave,11);
  assert.equal(endlessObjectiveSummary(sim,storage).nextBossWave,15);

  for(const tc of sim.owned(0,'building','towncenter'))tc.hp=0;
  sim.checkVictory();
  assert.equal(sim.ended?.won,false,'Citadel defeat ends run gracefully with wave summary');
  assert.match(sim.ended.reason,/11 waves/);
});


test('Relic victory restores a fixed goal and returns relics held by a defeated kingdom',()=>{
  const sim=new Simulation({mode:'custom',map:'highlands',mapSize:'spacious',seed:9302,victory:'relic'});
  const [deposited,carried]=sim.entities.filter(e=>e.kind==='relic'&&e.hp>0);
  const rival=sim.owned(2,'building','towncenter')[0];
  const monastery=sim.addBuilding('monastery',2,rival.x+12,rival.z,true);
  const monk=sim.addUnit('monk',2,rival.x+8,rival.z);
  deposited.hp=0;
  monastery.relics=1;
  carried.hp=0;
  monk.carryingRelic=true;

  const save=JSON.parse(JSON.stringify(sim.serialize()));
  const legacySave={...save,options:{...save.options,simulationRules:IMPERIAL_UPGRADES_RULES_VERSION}};
  delete legacySave.customRelicGoal;
  const restored=Simulation.restore(legacySave);
  assert.equal(restored.customRelicGoal,3,'Older saves count relics on the ground, in transit and in monasteries');
  assert.equal(Simulation.restore(save).customRelicGoal,3);
  assert.equal(restored.resign(2),true);
  assert.equal(restored.entities.filter(e=>e.kind==='relic'&&e.hp>0).length,3);
  assert.equal(restored.customRelicGoal,3);

  const large=new Simulation({...sim.options,mapSize:'large',seed:2026});
  assert.equal(large.customRelicGoal,5);
  const replay=new Simulation({...sim.options,replay:true,simulationRules:IMPERIAL_UPGRADES_RULES_VERSION});
  assert.equal(replay.customRelicGoal,5,'Version-six replays keep the objective used when recorded');
});

test('Endless citadel places the keep and military buildings on clear ground across sizes and biomes',()=>{
  for(const map of ['highlands','archipelago','ironpass'])for(const mapSize of ['spacious','large','epic']){
    const sim=new Simulation({mode:'endless',map,mapSize,seed:2026});
    const buildings=sim.owned(0,'building');
    const label=`${map} ${mapSize}`;
    for(const type of ['keep','range','stable','blacksmith','workshop','market']){
      const b=buildings.find(entity=>entity.type===type);
      assert.ok(b,`${label}: ${type} is present`);
      assert.ok(dryFootprint(sim,b,b.r),`${label}: ${type} stands on dry land`);
      assert.equal(barrierCollision(sim,type,b.x,b.z,b.r),false,`${label}: ${type} clears natural barriers`);
      for(const other of buildings){
        if(other===b)continue;
        assert.ok(Math.hypot(b.x-other.x,b.z-other.z)>=b.r+other.r,`${label}: ${type} clears ${other.type}`);
      }
    }
  }
  const replay=new Simulation({mode:'endless',map:'highlands',mapSize:'large',seed:2026,replay:true,simulationRules:IMPERIAL_UPGRADES_RULES_VERSION});
  const keep=replay.owned(0,'building','keep')[0];
  assert.deepEqual([keep.x,keep.z],[-77,62],'Version-six recordings keep their original layout');
});

test('Endless Siege expands the defensive perimeter and keeps wider routes between support buildings',()=>{
  const options={mode:'endless',map:'highlands',mapSize:'large',seed:2026};
  const original=new Simulation({...options,replay:true,simulationRules:7});
  const expanded=new Simulation(options);
  const center=sim=>sim.owned(0,'building','towncenter')[0];
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  const innerGateRadius=sim=>Math.min(...sim.owned(0,'building','gate').map(gate=>distance(center(sim),gate)));
  assert.ok(innerGateRadius(expanded)>innerGateRadius(original)+7);

  const supportTypes=['keep','range','stable','blacksmith','workshop','market'];
  const buildings=expanded.owned(0,'building');
  const support=buildings.filter(building=>supportTypes.includes(building.type));
  assert.equal(support.length,supportTypes.length);
  for(const building of support){
    assert.ok(dryFootprint(expanded,building,building.r));
    for(const other of buildings){
      if(building===other)continue;
      assert.ok(distance(building,other)>=building.r+other.r+2,
        `${building.type} should leave a clear aisle next to ${other.type}`);
    }
  }
  spawnEndlessWave(expanded);
  assert.equal(expanded.wave,1);
  assert.ok(expanded.owned(1,'unit').every(unit=>unit.order));
});
