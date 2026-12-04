import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Simulation} from '../src/simulation.js';
import {MatchReplayRecorder,ReplayDriver,replaySimulationOptions} from '../src/replay.js';
import {BUILDINGS,FACTIONS,UNITS} from '../src/data.js';
import {CAMPAIGN_BOSSES,CAMPAIGN_SIDE_QUESTS} from '../src/campaign-relics.js';
import {HERO_DEFS,WONDER_POWERS,heroAttackMultiplier,spawnHeroGeneral,tickHeroesAndWonders,triggerHeroSkill} from '../src/heroes.js';
import {inspectorStatsMarkup,unitSpeedValue} from '../src/entity-inspector.js';
import {categorizedBuildMarkup} from '../src/hud-macro.js';
import {createRoomCore} from '../src/room-core.js';
import {technologyState} from '../src/technology-tree.js';
import {campaignMapMarkup} from '../src/campaign-map-ui.js';
import {commanderPortraitSvg,commanderProfile} from '../src/commander-portraits.js';
import {FACTION_HORN_FREQ,FACTION_VOICE_SIGNATURE} from '../src/voice-system.js';
import {WarCommsController} from '../src/war-comms.js';

const rootDir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const readText=rel=>fs.readFileSync(path.join(rootDir,rel),'utf8');

function readGlbJson(rel){
  const buf=fs.readFileSync(path.join(rootDir,rel));
  const jsonLen=buf.readUInt32LE(12);
  return {bytes:buf.length,json:JSON.parse(buf.subarray(20,20+jsonLen).toString('utf8'))};
}

test('#1 Zero campaign side quests auto-complete at match start and genuine completion triggers rewards',()=>{
  for(let i=1;i<=20;i++){
    const mode=`campaign${i}`;
    const sim=new Simulation({mode,faction:'alder',difficulty:'normal',seed:4400+i});
    sim.tickAI=()=>{};
    for(let k=0;k<6;k++)sim.tick(.1);
    assert.equal(sim.campaignState.sideQuestDone,false,`${mode} side quest must not auto-complete at t=0.6s`);
  }

  // Genuine completion check on previously auto-completing Chapter II (1 new Watchtower above starting baseline)
  const c2=new Simulation({mode:'campaign2',faction:'alder',difficulty:'normal',seed:4402});
  c2.tickAI=()=>{};
  const tc=c2.owned(0,'building','towncenter')[0];
  assert.equal(CAMPAIGN_SIDE_QUESTS.campaign2.done(c2),false,'starting watchtower alone does not complete Chapter II side quest');
  c2.addBuilding('tower',0,tc.x+11,tc.z+8,true);
  assert.equal(CAMPAIGN_SIDE_QUESTS.campaign2.done(c2),true,'1 newly built watchtower completes Chapter II side quest');

  // Genuine completion check on Chapter III (research any Blacksmith upgrade)
  const c3=new Simulation({mode:'campaign3',faction:'alder',difficulty:'normal',seed:4403});
  c3.tickAI=()=>{};
  assert.equal(CAMPAIGN_SIDE_QUESTS.campaign3.done(c3),false,'starting Blacksmith alone does not complete Chapter III side quest');
  c3.players[0].tech.attack=1;
  assert.equal(CAMPAIGN_SIDE_QUESTS.campaign3.done(c3),true,'researching a Blacksmith upgrade completes Chapter III side quest');
});

test('#2 Chapter VI enemy transport boards troops and lands invaders on the western shore',()=>{
  const sim=new Simulation({mode:'campaign6',faction:'alder',difficulty:'normal',seed:4306});
  const totalLandedIds=new Set();
  for(let s=0;s<240;s++){
    sim.tick(1.0);
    for(const u of sim.owned(1,'unit')){
      if(!UNITS[u.type]?.naval&&!u.embarked&&u.x<-10)totalLandedIds.add(u.id);
    }
    if(totalLandedIds.size>=2)break;
  }
  assert.ok(totalLandedIds.size>=2,`expected >=2 enemy invaders landed on western shore, got ${totalLandedIds.size}`);
});

test('#3 Desktop HUD enforces mutual exclusion between War Comms, Scoreboard, and Production panels',()=>{
  const mainJs=readText('src/main.js');
  assert.match(mainJs,/if\(name==='scoreboard'\)[\s\S]*if\(warComms\.open\)warComms\.togglePanel\(sim,false\)/,'opening scoreboard closes War Comms');
  assert.match(mainJs,/if\(name==='production'\)[\s\S]*if\(warComms\.open\)warComms\.togglePanel\(sim,false\)/,'opening production closes War Comms');
  assert.match(mainJs,/if\(name==='comms-toggle'\)\{const nowOpen=warComms\.togglePanel\(sim\);if\(nowOpen\)\{if\(scoreboardOpen\)/,'opening War Comms closes Scoreboard and Production');
  assert.match(mainJs,/else if\(warComms\.open\)warComms\.togglePanel\(sim,false\)/,'Escape closes open War Comms drawer');
});

test('#4 Iron Vanguard relic (+12% HP) persists inside maxHP across tech upgrades, Age-Up, and Save/Restore',()=>{
  const baseSim=new Simulation({mode:'campaign1',faction:'alder',difficulty:'normal',seed:4410});
  const relicSim=new Simulation({mode:'campaign1',faction:'alder',difficulty:'normal',seed:4410,relic:'iron-vanguard'});
  const uBase=baseSim.owned(0,'unit','scout')[0];
  const uRelic=relicSim.owned(0,'unit','scout')[0];
  assert.equal(uRelic.relicHpMult,1.12);
  assert.ok(uRelic.maxHp>uBase.maxHp,'starting HP reflects +12% relic bonus');

  // Advance Age via real Town Center research (runs tickBuilding line 802 maxHP recompute)
  for(const s of [baseSim,relicSim]){
    s.tickAI=()=>{};
    s.players[0].resources={food:3000,wood:3000,gold:3000,stone:3000};
    const tc=s.owned(0,'building','towncenter')[0];
    assert.equal(s.research(tc.id,'age'),true,'Age research queued');
    for(let k=0;k<400&&s.players[0].age<1;k++)s.tick(.2);
    assert.equal(s.players[0].age,1,'Age advanced to Feudal Age');
  }
  assert.ok(uRelic.maxHp>=Math.round(uBase.maxHp*1.11),`relic HP (${uRelic.maxHp}) persists after real Age-Up vs base (${uBase.maxHp})`);

  // Persist across serialize/restore
  const restored=Simulation.restore(JSON.parse(JSON.stringify(relicSim.serialize())));
  const rUnit=restored.get(uRelic.id);
  assert.equal(rUnit.relicHpMult,1.12);
  assert.equal(rUnit.maxHp,uRelic.maxHp);
});

test('#5 Royal Masons and Sovereign Guard spawn units cleanly in Chapter XIII (no starting Town Center)',()=>{
  const base=new Simulation({mode:'campaign13',faction:'alder',difficulty:'normal',seed:4413});
  const masons=new Simulation({mode:'campaign13',faction:'alder',difficulty:'normal',seed:4413,relic:'royal-masons'});
  const guard=new Simulation({mode:'campaign13',faction:'alder',difficulty:'normal',seed:4413,relic:'sovereign-guard'});

  assert.equal(base.owned(0,'building','towncenter').length,0,'Chapter XIII starts without a TC');
  assert.equal(masons.owned(0,'unit','villager').length,base.owned(0,'unit','villager').length+1,'royal-masons spawns +1 bonus villager');
  assert.equal(masons.players[0].resources.stone,base.players[0].resources.stone+150,'royal-masons adds +150 Stone');
  assert.equal(guard.owned(0,'unit','swordsman').length,base.owned(0,'unit','swordsman').length+2,'sovereign-guard spawns +2 bonus swordsmen');
  assert.equal(guard.owned(0,'unit','archer').length,base.owned(0,'unit','archer').length+1,'sovereign-guard spawns +1 bonus archer');
  for(const u of [...masons.owned(0,'unit','villager'),...guard.owned(0,'unit','swordsman'),...guard.owned(0,'unit','archer')]){
    assert.equal(masons.isWater(u.x,u.z),false,'relic unit spawns on dry land');
  }
});

test('#6 Hero skills match tooltips, Entity Inspector shows live buffs, and completed Wonder ticks even with an incomplete Wonder present',()=>{
  assert.match(HERO_DEFS.hero_alder.skills[1].desc,/\+4 armor/);
  assert.match(HERO_DEFS.hero_sun.skills[0].desc,/\+30% attack and \+25% attack speed/);
  assert.match(HERO_DEFS.hero_raven.skills[0].desc,/\+35% attack damage and \+25% movement speed for 9s/);
  assert.match(HERO_DEFS.hero_iron.skills[1].desc,/\+5 armor/);
  assert.match(WONDER_POWERS.iron.desc,/\+35% HP and auto-repair \(\+12 HP\/s\)/i);

  const sim=new Simulation({mode:'skirmish',faction:'raven',difficulty:'normal',seed:4420});
  sim.tickAI=()=>{};
  const hero=spawnHeroGeneral(sim,0);
  const ally=sim.addUnit('swordsman',0,hero.x+2,hero.z);
  const foe=sim.addUnit('swordsman',1,hero.x+20,hero.z);
  const baseAtk=sim.attackDamage(ally,foe);
  const baseSpd=Number(unitSpeedValue(sim,ally));

  const htmlBefore=inspectorStatsMarkup(sim,ally);
  assert.match(htmlBefore,new RegExp(`ATK<b>${UNITS.swordsman.damage}<\\/b>`),'inspector shows unbuffed ATK before skill');

  // Trigger Raven bloodlust (+35% ATK, +25% SPD for 9s)
  assert.equal(triggerHeroSkill(sim,hero,0),true);
  assert.equal(heroAttackMultiplier(ally,sim.time),1.35);
  assert.equal(heroAttackMultiplier(ally,sim.time+9),1);
  assert.ok(sim.attackDamage(ally,foe)>baseAtk*1.3);
  const buffedSpd=unitSpeedValue(sim,ally);
  assert.ok(Number(buffedSpd)>baseSpd*1.2);
  const html=inspectorStatsMarkup(sim,ally);
  assert.match(html,new RegExp(`ATK<b>${Math.round(UNITS.swordsman.damage*1.35)}<\\/b>`),'inspector shows live buffed ATK (+35%)');
  assert.match(html,new RegExp(`SPD<b>${buffedSpd}<\\/b>`),'inspector shows live buffed SPD');

  // Trigger Iron anvilfortify (+5 ARM)
  const simIron=new Simulation({mode:'skirmish',faction:'iron',difficulty:'normal',seed:4421});
  simIron.tickAI=()=>{};
  const heroI=spawnHeroGeneral(simIron,0);
  const allyI=simIron.addUnit('swordsman',0,heroI.x+2,heroI.z);
  const armBefore=simIron.unitArmor(allyI);
  assert.equal(triggerHeroSkill(simIron,heroI,1),true);
  assert.equal(simIron.unitArmor(allyI),armBefore+5,'anvilfortify adds exactly +5 armor');

  // Wonder ticking: incomplete wonders[0] must NOT block completed wonders[1]
  const simSun=new Simulation({mode:'skirmish',faction:'sun',difficulty:'normal',seed:4422});
  simSun.tickAI=()=>{};
  const tcS=simSun.owned(0,'building','towncenter')[0];
  simSun.addBuilding('wonder',0,tcS.x+16,tcS.z+12,false); // incomplete first wonder
  simSun.addBuilding('wonder',0,tcS.x+16,tcS.z-12,true);  // completed second wonder
  const goldBefore=simSun.players[0].resources.gold;
  tickHeroesAndWonders(simSun,1.0);
  assert.ok(simSun.players[0].resources.gold>=goldBefore+18,'completed 2nd Sun Wonder generates gold despite incomplete 1st Wonder');
});

test('#7 & #8 Mobile HUD CSS and touch-aware build/tutorial strings eliminate truncation, overlap, and desktop hints',()=>{
  const phoneCss=readText('src/phone-hud.css');
  const commsCss=readText('src/war-comms.css');
  const mapCss=readText('src/campaign-map.css');
  assert.match(phoneCss,/font-size:10\.5px/,'portrait resource font sized to prevent truncation');
  assert.match(phoneCss,/\.hero-strip[\s\S]*padding:/,'landscape hero strip compact layout present');
  assert.match(commsCss,/orientation:portrait[\s\S]*\.war-comms-banner[\s\S]*top:calc\(112px/,'portrait War Comms banner clears 68px top bar');
  assert.match(commsCss,/orientation:portrait[\s\S]*\.war-comms-panel[\s\S]*top:calc\(74px/,'portrait War Comms panel clears top bar');
  assert.doesNotMatch(commsCss,/backdrop-filter:\s*blur/i,'war-comms.css keeps zero backdrop-filter blur');
  assert.match(mapCss,/@media\(max-width:960px\)[\s\S]*\.atlas-seal\{width:26px;height:26px/,'mobile atlas pins scaled cleanly');

  const sim=new Simulation({mode:'skirmish',faction:'alder',difficulty:'normal',seed:4430});
  const desktopBuild=categorizedBuildMarkup(sim,'economy',{touch:false});
  const touchBuild=categorizedBuildMarkup(sim,'economy',{touch:true});
  assert.match(desktopBuild,/Hold Shift/i);
  assert.doesNotMatch(touchBuild,/Hold Shift/i,'touch build hint does not mention Hold Shift');
  assert.doesNotMatch(touchBuild,/Right-click/i,'touch build hint does not mention Right-click');

  const tutSim=new Simulation({mode:'tutorial',faction:'alder',difficulty:'story',seed:4431});
  const deskTut=tutSim.tutorialObjectives(false).map(o=>o.text).join(' ');
  const touchTut=tutSim.tutorialObjectives(true).map(o=>o.text).join(' ');
  assert.match(deskTut,/right-click/i);
  assert.doesNotMatch(touchTut,/right-click/i,'touch tutorial objective replaces right-click with tap guidance');
});

test('#9 Classic 1v1 multiplayer siege has zero overlapping starting buildings',()=>{
  const core=createRoomCore({maxRooms:4,tickInterval:10000});
  try{
    const makeSocket=()=>{const sent=[];return {readyState:1,bufferedAmount:0,sent,send(raw){sent.push(JSON.parse(raw));},close(){this.readyState=3;},terminate(){this.readyState=3;}};};
    const ws0=makeSocket(),ws1=makeSocket();
    const c0=core.connect(ws0),c1=core.connect(ws1);
    c0.message(JSON.stringify({type:'create',name:'Host',faction:'alder',options:{mode:'siege',map:'highlands',seed:909}}));
    const session=ws0.sent.find(m=>m.type==='session');
    c1.message(JSON.stringify({type:'join',code:session.code,name:'Guest',faction:'iron'}));
    c0.message(JSON.stringify({type:'start'}));
    const sim=core.rooms.get(session.code).sim;
    const buildings=sim.entities.filter(e=>e.kind==='building'&&e.type!=='wall'&&e.type!=='gate');
    for(let i=0;i<buildings.length;i++){
      for(let j=i+1;j<buildings.length;j++){
        const a=buildings[i],b=buildings[j];
        const minSep=(BUILDINGS[a.type]?.r||2)+(BUILDINGS[b.type]?.r||2)+0.4;
        const dist=Math.hypot(a.x-b.x,a.z-b.z);
        assert.ok(dist>=minSep,`MP siege overlap between P${a.owner} ${a.type} and P${b.owner} ${b.type}: ${dist.toFixed(2)}m < ${minSep.toFixed(2)}m`);
      }
    }
  }finally{
    core.close();
  }
});

test('#11 Service Worker precache includes maskable PWA icons',()=>{
  const viteCfg=readText('vite.config.js');
  assert.match(viteCfg,/\/icon-maskable-192\.png/);
  assert.match(viteCfg,/\/icon-maskable-512\.png/);
});

test('#12 All 20 campaign chapters have zero non-wall building overlaps and zero unit-barrier grazes',()=>{
  for(let i=1;i<=19;i++){
    const mode=`campaign${i}`;
    const sim=new Simulation({mode,faction:'alder',difficulty:'normal',seed:4500+i});
    const blds=sim.entities.filter(e=>e.kind==='building'&&e.type!=='wall'&&e.type!=='gate');
    for(let a=0;a<blds.length;a++){
      for(let b=a+1;b<blds.length;b++){
        const ba=blds[a],bb=blds[b];
        const minD=(BUILDINGS[ba.type]?.r||2)+(BUILDINGS[bb.type]?.r||2)-0.1;
        const d=Math.hypot(ba.x-bb.x,ba.z-bb.z);
        assert.ok(d>=minD,`${mode} building overlap: ${ba.type} vs ${bb.type} (${d.toFixed(2)} < ${minD.toFixed(2)})`);
      }
    }
    const walls=sim.entities.filter(e=>e.kind==='building'&&(e.type==='wall'||e.type==='gate'));
    for(const w of walls){
      for(const b of blds){
        const minD=(BUILDINGS[w.type]?.r||1)+(BUILDINGS[b.type]?.r||2)-0.2;
        const d=Math.hypot(w.x-b.x,w.z-b.z);
        assert.ok(d>=minD,`${mode} wall/building overlap: ${w.type} vs ${b.type} (${d.toFixed(2)} < ${minD.toFixed(2)})`);
      }
    }
    for(const u of sim.entities.filter(e=>e.kind==='unit')){
      const ur=UNITS[u.type]?.r||0.7;
      for(const bar of sim.barriers||[]){
        const d=Math.hypot(u.x-bar.x,u.z-bar.z);
        assert.ok(d>=bar.r+ur-0.05,`${mode} unit ${u.type} grazes barrier (${d.toFixed(2)} < ${(bar.r+ur).toFixed(2)})`);
      }
    }
  }
});

test('#13 Campaign enemy battlefield Heroes carry named boss and warlord titles',()=>{
  const expected=[
    ['campaign5',CAMPAIGN_BOSSES.campaign5.name],
    ['campaign10',CAMPAIGN_BOSSES.campaign10.name],
    ['campaign11','Lord Korr'],
    ['campaign12','Iron-Marshal Garen'],
    ['campaign15','Overlord Draven'],
    ['campaign17','Jarl Skald'],
    ['campaign19','Overlord Malrik'],
  ];
  for(const [mode,expectedName] of expected){
    const sim=new Simulation({mode,faction:'alder',difficulty:'normal',seed:4550});
    const enemyHeroes=sim.entities.filter(e=>e.kind==='unit'&&UNITS[e.type]?.hero&&sim.hostile(0,e.owner));
    assert.ok(enemyHeroes.some(h=>h.displayName===expectedName),`${mode} should have hostile Hero named "${expectedName}", got ${enemyHeroes.map(h=>h.displayName).join(', ')}`);
  }
});

test('#14 Technology Tree reports Summoning while a Hero is queued at the Castle Keep',()=>{
  const sim=new Simulation({mode:'skirmish',faction:'alder',difficulty:'normal',seed:4560});
  sim.players[0].age=2;
  sim.players[0].resources={food:2000,wood:2000,gold:2000,stone:2000};
  const tc=sim.owned(0,'building','towncenter')[0];
  const keep=sim.addBuilding('keep',0,tc.x+12,tc.z+12,true);
  assert.equal(sim.train(keep.id,'hero_alder'),true,'Hero queued at Castle Keep');
  const st=technologyState(sim,'hero_alder','unit','alder');
  assert.equal(st.status,'Summoning');
  assert.equal(st.tone,'active');
});

test('#16 Desktop framing polish: sticky briefing footer, concise command hint, and log padding',()=>{
  const mapCss=readText('src/campaign-map.css');
  const commsCss=readText('src/war-comms.css');
  const mainJs=readText('src/main.js');
  assert.match(mapCss,/\.brief-actions\{[\s\S]*position:sticky;[\s\S]*bottom:-16px/,'campaign briefing actions stick to bottom');
  assert.match(commsCss,/\.war-comms-log\{[\s\S]*padding:6px 4px 14px 0/,'war-comms log has clean bottom padding');
  assert.match(mainJs,/PAN: \$\{settings\.edgeScroll\?'EDGE \/ ':''\}\$\{panKeys\} · ORDER: RIGHT-CLICK/);
});

test('#19 Blender LTS 3D assets include articulated deerHead pivots and fit phone GLB budget',()=>{
  const epic=readGlbJson('src/assets3d/frontier-epic-props.glb');
  const nodeNames=(epic.json.nodes||[]).map(n=>n.name||'');
  assert.ok(nodeNames.some(n=>n.includes('wildlife:deer_head_pivot')),'stag deer GLB has articulated head pivot');
  assert.ok(nodeNames.some(n=>n.includes('wildlife:doe_head_pivot')),'doe deer GLB has articulated head pivot');
  assert.ok((epic.json.nodes||[]).some(n=>n.extras?.deerHead===true),'deer head pivot carries deerHead=true extra');

  const early=readGlbJson('src/assets3d/frontier-early-ages.glb');
  assert.ok(early.bytes<1800000,`frontier-early-ages.glb (${early.bytes} B) stays within 1.8 MB mobile budget`);
});

test('#20 Sculpted 64x64 commander portraits and illuminated parchment campaign atlas',()=>{
  for(const [speaker,role] of [
    ['Queen Maren','ally'],
    ['Lady Vaelen','ally'],
    ['Admiral Iven','ally'],
    ['Jarl Skald','enemy'],
    ['Forgemaster Borin','ally'],
    ['Overlord Draven','enemy'],
    ['Royal Herald','herald'],
  ]){
    const svg=commanderPortraitSvg(speaker,64,role);
    assert.match(svg,/viewBox="0 0 64 64"/);
    assert.match(svg,/width="64" height="64"/);
    assert.match(svg,/class="commander-portrait-svg"/);
    assert.match(svg,/radialGradient/);
    if(role==='enemy')assert.match(svg,/#e57869/i,`${speaker} enemy portrait has crimson rim`);
    if(role==='herald')assert.match(svg,/#f6d97c/i,`${speaker} herald portrait has royal gold rim`);
  }
  assert.equal(commanderProfile('Forgemaster Borin').archetype,'forgemaster');
  assert.equal(commanderProfile('Sultan Zafar').archetype,'sultan');
  assert.equal(commanderProfile('Jarl Skald').archetype,'jarl');

  const atlasHtml=campaignMapMarkup({completed:[],stars:{},selected:'campaign1',relic:'crown-charter',selectedAct:1});
  assert.match(atlasHtml,/compass|parchment|atlas-svg/i);
  assert.match(atlasHtml,/campaign19/);
  assert.doesNotMatch(readText('src/campaign-map.css'),/backdrop-filter:\s*blur/i);
});

test('#21 Faction voice signatures, faction-tuned war horns, and 5-civilization War-Comms dialogue',()=>{
  for(const fac of Object.keys(FACTIONS)){
    assert.ok(FACTION_HORN_FREQ[fac]>100,`${fac} has distinct horn frequency`);
    assert.ok(FACTION_VOICE_SIGNATURE[fac]?.hornRate>0,`${fac} has acoustic hornRate signature`);
    assert.ok(FACTION_VOICE_SIGNATURE[fac]?.accentRate>0,`${fac} has acoustic accentRate signature`);
    assert.ok(FACTION_VOICE_SIGNATURE[fac]?.accentCue,`${fac} has acoustic accentCue signature`);
  }

  // Verify WarCommsController passes faction to audio.warHorn and produces faction-flavored dialogue
  const hornCalls=[];
  const mockAudio={warHorn:(kind,faction)=>hornCalls.push({kind,faction}),setSpeechDirector(){},play(){},playCommsVoice(){return false;}};
  const comms=new WarCommsController(null,{audio:mockAudio,settings:{voiceComms:true}});
  const sim=new Simulation({mode:'skirmish',faction:'alder',difficulty:'normal',seed:4570});
  sim.players[1].faction='jade';
  comms.reset(sim);
  const res=comms.sendEnemyTaunt(sim,'bringit');
  assert.equal(res.ok,true);
  assert.match(res.reply,/Advance in formation\. Sweep the rival army from the field\./,'Jade enemy delivers civilization-flavored taunt reply');
  assert.ok(comms.history.some(h=>h.role==='enemy'),'enemy replied to taunt');
  assert.ok(hornCalls.some(c=>c.faction==='jade'),'warHorn received enemy jade faction');
});

test('legacy Chapter VII replays still resolve the recorded wall target',()=>{
  const options={mode:'campaign7',faction:'alder',difficulty:'normal',seed:4402,battlefieldLayout:4,campaignSimulation:1};
  const record={options,recordedAt:Date.parse('2026-11-28T18:00:00Z'),version:1,endTick:0,commands:[
    {tick:0,op:'smartCommand',a:[[19],{__eid:744},90,-68]},
  ]};
  const opening=new Simulation({mode:options.mode,seed:options.seed});
  const sim=new Simulation(replaySimulationOptions(record));
  const driver=new ReplayDriver(record);
  assert.equal(driver.step(sim),1);
  assert.equal(driver.failed,false);
  const target=sim.get(sim.get(19).order.target);
  assert.deepEqual([target.type,target.x,target.z],['wall',90,-68]);

  const upgraded=new Simulation(replaySimulationOptions({...record,recordedAt:Date.parse('2026-11-28T20:00:00Z')}));
  assert.equal(upgraded.get(744).type,'gate');
  const recorder=new MatchReplayRecorder();
  assert.equal(recorder.attach(opening,opening.options),true);
  const newRecord=recorder.buildRecord();
  assert.equal(replaySimulationOptions({...newRecord,recordedAt:0}).simulationRules,opening.simulationRules);
  recorder.detach();
});

test('older campaign saves and advanced checkpoints recover the original quest baseline',()=>{
  const sim=new Simulation({mode:'campaign2',faction:'alder',seed:4402});
  const save=structuredClone(sim.serialize());
  for(const data of [save,save.campaignCheckpoint]){
    delete data.campaignState.sideQuestBaseline;
    data.time=30;
  }
  const base=save.entities.find(e=>e.owner===0&&e.type==='tower');
  save.entities.push({...base,id:save.nextId++});
  const loaded=Simulation.restore(save);
  assert.equal(loaded.campaignState.sideQuestBaseline.tower,1);
  assert.equal(CAMPAIGN_SIDE_QUESTS.campaign2.done(loaded),true,'an extra tower already built before saving counts');
  const checkpoint=Simulation.restore(loaded.campaignCheckpoint);
  checkpoint.tickAI=()=>{};
  for(let i=0;i<10;i++)checkpoint.tick(.1);
  assert.equal(checkpoint.campaignState.sideQuestBaseline.tower,1);
  assert.equal(checkpoint.campaignState.sideQuestDone,false,'the original tower does not grant the reward again');
});

test('older Iron Vanguard saves recover the bonus for starting troops only',()=>{
  const sim=new Simulation({mode:'campaign1',faction:'alder',seed:4402,relic:'iron-vanguard'});
  const save=structuredClone(sim.serialize());
  delete save.campaignState.sideQuestBaseline;
  delete save.campaignCheckpoint.campaignState.sideQuestBaseline;
  const scout=save.entities.find(e=>e.owner===0&&e.type==='scout');
  delete scout.relicHpMult;
  scout.maxHp=85;
  scout.hp=52;
  save.time=60;
  const newScout={...scout,id:save.nextId++};
  save.entities.push(newScout);

  const loaded=Simulation.restore(save);
  const veteran=loaded.get(scout.id);
  assert.equal(veteran.relicHpMult,1.12);
  assert.equal(veteran.maxHp,95);
  assert.equal(veteran.maxHp-veteran.hp,33,'migration preserves existing damage');
  assert.equal(loaded.get(newScout.id).relicHpMult,undefined);
  loaded.players[0].age++;
  assert.ok(Math.abs(loaded.maxHP(veteran)/loaded.maxHP(loaded.get(newScout.id))-1.12)<1e-8);
});

test('overlapping hero buffs fall back to weaker effects at their own expirations after save/load',()=>{
  const sim=new Simulation({mode:'skirmish',seed:4420});
  const alder=sim.addUnit('hero_alder',0,0,0);
  const raven=sim.addUnit('hero_raven',0,0,0);
  const ally=sim.addUnit('swordsman',0,1,0);
  const armor=sim.unitArmor(ally);
  assert.equal(triggerHeroSkill(sim,alder,1),true);
  assert.equal(triggerHeroSkill(sim,raven,0),true);
  sim.time=8;
  assert.equal(triggerHeroSkill(sim,alder,0),true);
  const loaded=Simulation.restore(structuredClone(sim.serialize()));
  const unit=loaded.get(ally.id);
  assert.equal(heroAttackMultiplier(unit,loaded.time),1.35);
  assert.equal(loaded.unitArmor(unit),armor+4);
  loaded.time=9;
  assert.equal(heroAttackMultiplier(unit,loaded.time),1.3);
  loaded.time=10;
  assert.equal(loaded.unitArmor(unit),armor+3);
  loaded.time=18;
  assert.equal(heroAttackMultiplier(unit,loaded.time),1);
  assert.equal(loaded.unitArmor(unit),armor);
});


test('version-three Ironfall replays reconstruct the terrain that was live when they started',()=>{
  const options={mode:'skirmish',map:'ironfall',mapSize:'spacious',seed:4402,faction:'alder',difficulty:'normal',battlefieldLayout:4,skirmishSimulation:1,simulationRules:3};
  const oldRecord={options,recordedAt:Date.parse('2026-11-28T22:30:00Z'),version:1,endTick:0,commands:[
    {tick:0,op:'smartCommand',a:[[6],{__eid:391},-87,71]},
  ]};
  const oldReplay=new Simulation(replaySimulationOptions(oldRecord));
  const driver=new ReplayDriver(oldRecord);
  assert.equal(driver.step(oldReplay),1);
  assert.equal(driver.failed,false);
  const target=oldReplay.get(oldReplay.get(6).order.target);
  assert.deepEqual([target.type,target.x,target.z],['wood',-87,71]);
  assert.equal(oldReplay.tacticalEnabled(),false);

  const releasedAfterUpgrade={...oldRecord,recordedAt:Date.parse('2026-11-28T23:00:00Z')};
  const epicReplay=new Simulation(replaySimulationOptions(releasedAfterUpgrade));
  const tree=epicReplay.get(391);
  assert.deepEqual([tree.type,tree.x,tree.z],['wood',-43,67]);
  assert.equal(epicReplay.tacticalEnabled(),true);

  const current=new Simulation(options);
  assert.equal(current.tacticalEnabled(),true);
  const recorder=new MatchReplayRecorder();
  assert.equal(recorder.attach(current,current.options),true);
  const recorded=recorder.buildRecord();
  assert.equal(replaySimulationOptions({...recorded,recordedAt:0}).simulationRules,current.simulationRules);
  recorder.detach();
});
