import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Simulation} from '../src/simulation.js';
import {BUILDINGS,FACTIONS,MAPS,UNITS} from '../src/data.js';
import {HERO_DEFS,WONDER_POWERS} from '../src/heroes.js';
import {normalizePersonality} from '../src/ai-personalities.js';
import {SCENARIO_HERO_TITLES} from '../src/campaign-scenarios.js';
import {entityStatusText,inspectorStatsMarkup} from '../src/entity-inspector.js';
import {resourceBarMarkup} from '../src/resource-bar.js';
import {graphicsRecoveryMarkup} from '../src/graphics-recovery-ui.js';
import {battleObjectiveMarkup,battleResultMarkup,customBattleMarkup} from '../src/custom-battle-ui.js';
import {settingsModalMarkup} from '../src/menus-ui.js';
import {missionLoadingMarkup} from '../src/mission-loading.js';
import {shelterControls} from '../src/garrison-ui.js';

test('Crossbowman/Arbalester range bonus releases shots at upgraded range and Arbalester fires 10% faster',()=>{
  const sim=new Simulation({mode:'sandbox',seed:701});
  for(const e of sim.entities)if(e.kind==='resource')e.hp=0;
  sim.revision++;sim.visible.fill(1);
  sim.players[0].age=3;
  const archer=sim.addUnit('archer',0,0,0);
  const target=sim.addUnit('spearman',1,13.1,0);
  sim.players[0].tech.crossbowman=1;
  sim.players[0].tech.arbalester=1;
  sim.hit(archer,target);
  assert.ok(sim.projectiles.length===1,'Arbalester starts attack at +2 upgraded range');
  const cdArb=archer.cooldown;
  sim.time+=1;
  sim.tickProjectiles();
  assert.ok(sim.projectiles.some(s=>s.stage==='flight')||target.hp<target.maxHp,'Arbalester max-range shot releases instead of being dropped');
  // Compare Arbalester reload against plain archer
  const sim2=new Simulation({mode:'sandbox',seed:701});
  sim2.visible.fill(1);
  const plain=sim2.addUnit('archer',0,0,0),t2=sim2.addUnit('spearman',1,8,0);
  sim2.hit(plain,t2);
  assert.ok(cdArb<plain.cooldown,'Arbalester reload multiplier actually shortens attack interval');
});

test('Jade Wonder boosts Fire Lancer fire rate, Ironhold Wonder repairs Siege Galleons, and Alder Wonder skips mechanical trade units',()=>{
  const sim=new Simulation({mode:'sandbox',faction:'jade',seed:702});
  sim.players[0].age=3;
  const lancer=sim.addUnit('firelancer',0,0,0);
  const foe=sim.addUnit('spearman',1,2,0);
  sim.hit(lancer,foe);
  const baseCd=lancer.cooldown;
  sim.addBuilding('wonder',0,-15,0,true);
  lancer.cooldown=0;
  sim.hit(lancer,foe);
  assert.ok(lancer.cooldown<baseCd,'Jade Wonder speeds up Fire Lancer attacks');

  const ironSim=new Simulation({mode:'sandbox',faction:'iron',seed:703});
  ironSim.players[0].age=3;
  ironSim.addBuilding('wonder',0,0,0,true);
  const galleon=ironSim.addUnit('warship',0,10,0);
  galleon.hp=galleon.maxHp-50;
  for(let i=0;i<15;i++)ironSim.tick(.2);
  assert.ok(galleon.hp>galleon.maxHp-50,'Ironhold Wonder repairs Siege Galleons');

  const alderSim=new Simulation({mode:'sandbox',faction:'alder',seed:704});
  alderSim.players[0].age=3;
  alderSim.addBuilding('wonder',0,0,0,true);
  const cart=alderSim.addUnit('tradecart',0,10,0);
  cart.hp=cart.maxHp-20;
  for(let i=0;i<15;i++)alderSim.tick(.2);
  assert.equal(cart.hp,cart.maxHp-20,'Alder Wonder does not heal mechanical Trade Carts');
});

test('Campaign XIX hero title and Act V scenario AI personalities are valid',()=>{
  assert.equal(SCENARIO_HERO_TITLES.campaign19[5],'Dragon Marshal Lin');
  assert.equal(HERO_DEFS.hero_sun.title,'Sun Sultan');
  const src=fs.readFileSync(new URL('../src/campaign-scenarios.js',import.meta.url),'utf8');
  for(const match of src.matchAll(/aiPersonality:\s*'([^']+)'/g)){
    assert.equal(normalizePersonality(match[1]),match[1],`campaign-scenarios.js uses valid personality ${match[1]}`);
  }
});

test('Inspector building ATK uses per-arrow damage, Bombard hides bogus garrison arrows, and Resource bar respects max cap',()=>{
  const sim=new Simulation({mode:'sandbox',seed:705});
  sim.players[0].age=3;
  const keep=sim.addBuilding('keep',0,15,15,true);
  const keepStats=inspectorStatsMarkup(sim,keep);
  assert.match(keepStats,/ATK<b>7×5<\/b>/,'Castle displays per-arrow 7×5 instead of inflated 35×5');
  const bombard=sim.addBuilding('bombard',0,-15,15,true);
  const bombardStats=inspectorStatsMarkup(sim,bombard);
  assert.match(bombardStats,/ATK<b>78<\/b>/,'Bombard tower displays single cannonball damage');
  assert.doesNotMatch(shelterControls(sim,[bombard]),/defensive arrow/i,'Bombard tower shelter UI does not promise defensive arrows');

  const spear=sim.addUnit('spearman',0,5,5);
  sim.players[0].tech.pikeman=1;
  assert.match(inspectorStatsMarkup(sim,spear),/3\.6× vs Cavalry/);
  sim.players[0].tech.halberdier=1;
  assert.match(inspectorStatsMarkup(sim,spear),/4\.2× vs Cavalry/);

  const relic={kind:'relic',type:'relic',id:999,hp:1};
  assert.match(entityStatusText(sim,relic),/Healer/);
  assert.doesNotMatch(entityStatusText(sim,relic),/Monk/);

  const atCap=resourceBarMarkup({resources:{food:100,wood:100,gold:100,stone:100}},160,160,null,160);
  assert.doesNotMatch(atCap,/Build a House/);
  assert.match(atCap,/Population limit reached/);
});

test('Audited copy regressions stay eliminated across settings, lobby, briefings, and recovery UI',()=>{
  const settingsHtml=settingsModalMarkup({settings:{volume:.7,frameRate:'auto',cameraPreset:'balanced',minimapSide:'right',edgeScroll:true,edgeScrollSpeed:1,weather:'auto',lighting:'day'},graphicsMode:'auto',rendererStatusText:'WebGL 2 active'});
  assert.doesNotMatch(settingsHtml,/AoE2/);
  assert.match(settingsHtml,/Classic RTS/);

  const ch19Html=missionLoadingMarkup({mode:'campaign19',faction:'alder',difficulty:'normal',map:'deepwoodravine'});
  assert.doesNotMatch(ch19Html,/Forgemaster Borin/);
  assert.match(ch19Html,/Dragon Marshal Lin/);
  const ch12Html=missionLoadingMarkup({mode:'campaign12',faction:'alder',difficulty:'normal',map:'ironpass'});
  assert.doesNotMatch(ch12Html,/Iron-Captain Drax/);

  const customHtml=customBattleMarkup({map:'highlands',mapSize:'vast',seed:1,startAge:0,resourceLevel:'standard',populationLimit:80,playerSlot:1,spectator:false,aiPace:'balanced',victory:'annihilation',shareVision:true,revealRemnants:true,slots:[{enabled:true,name:'A',faction:'alder',team:1,difficulty:'normal'},{enabled:true,name:'B',faction:'sun',team:2,difficulty:'normal'}]});
  assert.doesNotMatch(customHtml,/60 · smaller armies/);
  assert.match(customHtml,/60 · small armies/);

  const nearbyHostRecovery=graphicsRecoveryMarkup({playing:true,network:true,saved:false,deviceLost:true,nearby:true,nearbyHost:true});
  assert.match(nearbyHostRecovery,/end the local room/);
  assert.doesNotMatch(nearbyHostRecovery,/Play with friends|remains on the server/);

  const sim=new Simulation({mode:'custom',spectator:true,seed:706});
  const resHtml=battleResultMarkup(sim);
  assert.match(resHtml,/<th>Kills<\/th>/);
  assert.doesNotMatch(resHtml,/TACTICAL ASSESSMENT/);
  assert.match(battleObjectiveMarkup(sim),/SPECTATOR/);
  assert.ok(!MAPS.desert.desc.toLowerCase().includes('desert'));
  assert.ok(!BUILDINGS.wonder.desc.includes('Super-Power'));
  assert.ok(!WONDER_POWERS.alder.desc.includes('100%'));
  assert.ok(FACTIONS.jade.motto&&UNITS.monk.name==='Healer');
});
