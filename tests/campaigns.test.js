import test from 'node:test';
import assert from 'node:assert/strict';
import {Simulation} from '../src/simulation.js';
import {campaignObjective,CAMPAIGN_SCRIPTS} from '../src/campaigns.js';
import {DIFFICULTIES,MISSIONS} from '../src/data.js';
const advance=(s,seconds)=>{for(let i=0;i<seconds*10;i++)s.tick(.1);};
const quiet=mode=>{const s=new Simulation({mode,difficulty:'story'});s.tickAI=()=>{};return s;};

test('campaign settlement progresses through paid construction and training, freezes checkpoints, and completes conquest',()=>{
  const s=quiet('campaign1'),tc0=s.owned(0,'building','towncenter')[0],worker=s.owned(0,'unit','villager')[0],barracks=s.owned(0,'building','barracks')[0];
  assert.ok(s.build('house',tc0.x+3,tc0.z+19,[worker.id]));for(let i=0;i<6;i++)assert.ok(s.train(barracks.id,'spearman'));advance(s,125);
  assert.equal(s.campaignState.stage,2);assert.equal(s.ended,null);assert.ok(s.stats.gathered>=250);assert.ok(s.campaignCheckpoint);
  const snapshot=JSON.stringify(s.campaignCheckpoint);s.command([worker.id],{type:'move',x:tc0.x+19,z:tc0.z+20});advance(s,3);assert.equal(JSON.stringify(s.campaignCheckpoint),snapshot);
  const restored=Simulation.restore(JSON.parse(snapshot));assert.equal(restored.campaignState.stage,2);assert.ok(restored.campaignCheckpoint);assert.equal(restored.ended,null);
  const tc=s.owned(1,'building','towncenter')[0];s.hurt(tc,tc.hp,barracks);advance(s,1);assert.equal(s.ended.won,true);assert.ok(s.campaignState.finished);assert.ok(s.campaignState.optional);
});
test('destroying a capital early does not skip the current campaign objectives',()=>{
  const s=quiet('campaign1'),tc=s.owned(1,'building','towncenter')[0];s.hurt(tc,tc.hp,s.owned(0,'unit','scout')[0]);advance(s,2);
  assert.equal(s.ended,null);assert.equal(s.campaignState.stage,0);assert.match(campaignObjective(s).text,/250/);
});
test('caravan escort uses a reachable bridge route, remains distinct from the catalog, and recovers from loss through checkpoints',()=>{
  const s=quiet('campaign2'),cart=s.get(s.campaignState.cartId),soldiers=s.owned(0,'unit').filter(e=>['spearman','archer'].includes(e.type));
  assert.equal(cart.displayName,'Bridge caravan');s.guard(soldiers.map(e=>e.id),cart.id);s.command([cart.id],{type:'move',x:20,z:-8});advance(s,100);
  assert.ok(s.campaignState.stage>=1);assert.ok(cart.x>10);assert.ok(cart.hp>0);assert.ok(s.campaignCheckpoint);
  const checkpoint=JSON.parse(JSON.stringify(s.campaignCheckpoint));s.hurt(cart,cart.hp+1,s.owned(1,'unit')[0]);advance(s,1);assert.equal(s.ended.won,false);assert.match(s.ended.reason,/caravan/);
  const restored=Simulation.restore(checkpoint);assert.ok(restored.get(restored.campaignState.cartId));assert.equal(restored.ended,null);assert.equal(restored.campaignState.stage,checkpoint.campaignState.stage);
});
test('fortress defense requires a completed stronghold and all waves before victory',()=>{
  const s=quiet('campaign3'),tc0=s.owned(0,'building','towncenter')[0];for(let i=0;i<8;i++)s.spawnWave();for(const unit of s.owned(1,'unit'))s.hurt(unit,unit.hp,s.owned(0,'unit')[0]);advance(s,1);assert.equal(s.ended,null);
  const workers=s.owned(0,'unit','villager').slice(0,3);assert.ok(s.build('keep',tc0.x+3,tc0.z+19,workers.map(e=>e.id)));advance(s,110);
  assert.ok(s.campaignState.finished);assert.equal(s.ended.won,true);assert.equal(s.campaignState.stage,3);
});

test('every Chapter III wave deploys its announced army and attacks an actual defense',()=>{
  const opening=JSON.stringify(quiet('campaign3').serialize());
  for(let wave=1;wave<=8;wave++){
    const s=Simulation.restore(JSON.parse(opening)),waveEvents=[],hits=[];
    s.wave=wave-1;
    s.time=s.nextWave-.05;
    s.on(e=>{
      if(e.type==='wave')waveEvents.push(e);
      if(e.type==='attack'&&e.entity.campaignAttack&&e.target.owner===0)hits.push(e);
    });
    s.tick(.1);
    const count=Math.round((5+wave*2.5)*DIFFICULTIES.story.wave),army=s.owned(1,'unit');
    assert.equal(waveEvents.length,1);
    assert.equal(waveEvents[0].count,count,`wave ${wave} announces the planned count`);
    assert.equal(army.length,count,`wave ${wave} deploys the announced count`);
    for(const unit of army){
      assert.equal(unit.order?.type,'attack');
      const cell=s.cell(unit.x,unit.z);
      assert.equal(s.grid(1)[cell.z*s.gridSize+cell.x],0,'the unit starts on reachable ground');
    }
    for(let i=0;i<340&&!hits.length;i++)s.tick(.1);
    assert.ok(hits.some(e=>['gate','wall','tower','towncenter'].includes(e.target.type)),`wave ${wave} reaches the defense and attacks it`);
  }
});

test('restoring a Chapter III save redirects stalled troops without repeating its wave',()=>{
  const old=new Simulation({mode:'campaign3',difficulty:'story',replay:true,battlefieldLayout:4});
  old.spawnWave();advance(old,15);
  assert.ok(old.owned(1,'unit').some(u=>!u.order&&u.pathStatus==='blocked'));
  const data=JSON.parse(JSON.stringify(old.serialize()));
  data.options.replay=false;
  const s=Simulation.restore(data),wave=[],hits=[];
  s.on(e=>{
    if(e.type==='wave')wave.push(e);
    if(e.type==='attack'&&e.entity.campaignAttack&&e.target.owner===0)hits.push(e);
  });
  for(let i=0;i<850&&!hits.length;i++)s.tick(.1);
  assert.equal(s.wave,1);
  assert.deepEqual(wave,[],'the existing wave was resumed');
  assert.ok(hits.length,'the restored attackers fight at the fort');
});
test('sacred valley supports both continuous shrine control and a recorded conquest alternative',()=>{
  const s=quiet('campaign4'),shrines=s.entities.filter(e=>e.kind==='shrine'),soldiers=s.owned(0,'unit').filter(e=>['spearman','archer'].includes(e.type));
  shrines.forEach((shrine,i)=>s.command(soldiers.slice(i*3,i*3+3).map(e=>e.id),{type:'move',x:shrine.x,z:shrine.z}));advance(s,260);
  assert.equal(s.ended?.won,true);assert.ok(s.campaignState.optional);assert.equal(s.campaignState.route,'objectives');
  const alternate=quiet('campaign4'),tc=alternate.owned(1,'building','towncenter')[0];alternate.hurt(tc,tc.hp,alternate.owned(0,'unit')[0]);advance(alternate,1);
  assert.equal(alternate.ended.won,true);assert.equal(alternate.campaignState.route,'conquest');assert.equal(alternate.campaignState.optional,false);
});
test('coastal campaign counts deposited fishing catch and permits a paid naval artillery route',()=>{
  const s=quiet('campaign6');s.emit('gathered',{owner:0,source:'villager',resource:'food',amount:500});assert.equal(s.campaignState.fish,0);advance(s,180);
  assert.ok(s.campaignState.fish>=150);assert.equal(s.campaignState.stage,1);
  const tc=s.owned(0,'building','towncenter')[0],dock=s.owned(0,'building','dock')[0];
  const mine=s.nearest(tc,e=>e.kind==='resource'&&e.type==='gold'&&e.x<0);
  assert.ok(mine);
  s.command(s.owned(0,'unit','villager').slice(0,5).map(e=>e.id),{type:'gather',target:mine.id});
  assert.ok(s.research(tc.id,'age'));advance(s,100);
  assert.ok(s.train(dock.id,'warship'));assert.ok(s.train(dock.id,'warship'));advance(s,100);
  assert.equal(s.campaignState.stage,2);
  const fleet=s.owned(0,'unit','warship').map(ship=>ship.id),guard=s.owned(1,'unit','galley')[0];
  assert.equal(fleet.length,2);
  s.command(fleet,{type:'attack',target:guard.id});advance(s,45);
  assert.equal(s.count(1,'unit','galley'),0);
  s.command(fleet,{type:'move',x:-8,z:-128});advance(s,85);
  const enemy=s.owned(1,'building','towncenter')[0];
  s.command(fleet,{type:'attack',target:enemy.id});advance(s,90);
  assert.equal(s.ended?.won,true,'a paid fleet can sail into range and bombard the capital to complete the chapter');
});
test('final siege progresses through paid siege production and an actual gate attack before conquest',()=>{
  const s=quiet('campaign5'),tc0=s.owned(0,'building','towncenter')[0],workers=s.owned(0,'unit','villager').slice(0,2);assert.ok(s.build('workshop',tc0.x+3,tc0.z+19,workers.map(e=>e.id)));advance(s,65);
  const workshop=s.owned(0,'building','workshop')[0];assert.equal(workshop.progress,1);assert.ok(s.train(workshop.id,'ram'));assert.ok(s.train(workshop.id,'ram'));advance(s,80);assert.equal(s.campaignState.stage,1);
  const gate=s.owned(1,'building','gate')[0],rams=s.owned(0,'unit','ram');s.command(rams.map(e=>e.id),{type:'attack',target:gate.id});advance(s,180);
  assert.ok(!s.get(gate.id));assert.equal(s.campaignState.stage,2);const tc=s.owned(1,'building','towncenter')[0];s.hurt(tc,tc.hp,s.owned(0,'unit')[0]);advance(s,1);assert.equal(s.ended.won,true);
});
test('existing campaign saves retain their legacy rules and do not gain a missing escort requirement',()=>{
  const s=quiet('campaign2'),data=JSON.parse(JSON.stringify(s.serialize()));delete data.campaignState;delete data.campaignCheckpoint;data.entities=data.entities.filter(e=>e.type!=='cart');
  const restored=Simulation.restore(data);assert.ok(restored.campaignState.legacy);assert.equal(campaignObjective(restored),null);assert.equal(restored.campaignCheckpoint,null);
  restored.emit('gathered',{owner:0,source:'fishingboat',resource:'food',amount:75});assert.deepEqual(restored.campaignState,{legacy:true});
});
test('scripted events fire once, reinforce on dry land, and are not replayed from a save',()=>{
  const s=quiet('campaign1'),before=s.owned(0,'unit','villager').length;
  advance(s,46);
  assert.ok(s.campaignState.fired.includes('c1-foragers'),'the timed event fired');
  assert.equal(s.owned(0,'unit','villager').length,before+2,'the reinforcement arrived');
  assert.ok(s.entities.filter(e=>e.kind==='unit').every(e=>!s.isWater(e.x,e.z)),'reinforcements land on dry ground');
  const history=s.campaignState.history.length;
  advance(s,6);
  assert.equal(s.campaignState.history.length,history,'an event only fires once');
  const restored=Simulation.restore(JSON.parse(JSON.stringify(s.serialize())));
  assert.deepEqual(restored.campaignState.fired,s.campaignState.fired,'fired events survive a save');
  advance(restored,10);
  assert.equal(restored.campaignState.history.length,history,'a restored save does not replay the event');
});
test('enemy pressure is gated by difficulty and never fires on story',()=>{
  const story=quiet('campaign1');advance(story,151);
  assert.ok(!story.campaignState.fired.includes('c1-raid'),'story difficulty skips the raid');
  const hard=new Simulation({mode:'campaign1',difficulty:'hard'});hard.tickAI=()=>{};
  const seen=[],original=hard.emit;hard.emit=function(type,data={}){if(type==='campaign-event')seen.push({...data});return original.call(this,type,data);};
  const before=hard.owned(1,'unit','spearman').length;
  advance(hard,151);
  assert.ok(hard.campaignState.fired.includes('c1-raid'),'hard difficulty fires the raid');
  assert.ok(hard.owned(1,'unit','spearman').length>before,'the raiders actually spawn');
  assert.ok(hard.entities.filter(e=>e.kind==='unit').every(e=>!hard.isWater(e.x,e.z)),'raiders land on dry ground');
  assert.equal(seen.find(event=>event.id==='c1-raid')?.enemy,true,'enemy events are flagged for the UI');
  assert.equal(seen.find(event=>event.id==='c1-foragers')?.enemy,false,'friendly events are flagged as friendly');
});
test('branching events follow the optional objective, not just the final medal',()=>{
  const armed=quiet('campaign5'),tc0=armed.owned(0,'building','towncenter')[0];armed.addUnit('ram',0,tc0.x+9,tc0.z+20);advance(armed,161);
  assert.ok(armed.campaignState.fired.includes('c5-engine-intact'),'a surviving engine opens the friendly branch');
  assert.ok(!armed.campaignState.fired.includes('c5-engine-lost'),'the failure branch does not fire');
  const unarmed=quiet('campaign5');advance(unarmed,161);
  assert.ok(!unarmed.campaignState.fired.includes('c5-engine-intact'),'no engine means no friendly branch');
  assert.ok(!unarmed.campaignState.fired.includes('c5-engine-lost'),'the counterattack branch stays difficulty-gated');
  assert.equal(unarmed.campaignState.optionalMet,false,'the optional objective is tracked continuously');
  assert.equal(armed.campaignState.optionalMet,true,'a surviving engine satisfies the optional objective');
});
test('the ember road chapter initializes on the volcanic frontier with a three-stage chain',()=>{
  const s=quiet('campaign7'),objective=campaignObjective(s);
  assert.equal(s.options.map,'volcanic','the chapter uses its own map');
  assert.equal(objective.total,3);
  assert.match(objective.text,/watchtower|pass/i);
  assert.ok(s.owned(1,'building','barracks').length,'the cinder camp the chapter asks for exists');
  assert.ok(s.entities.every(e=>Number.isFinite(e.hp)&&Number.isFinite(e.x)&&Number.isFinite(e.z)));
});
test('the deepwood chapter starts in the Feudal Age on the woodland map',()=>{
  const s=quiet('campaign8'),objective=campaignObjective(s);
  assert.equal(s.options.map,'woodland','the chapter uses its own map');
  assert.equal(s.players[0].age,1,'the chapter starts in the Feudal Age');
  assert.equal(objective.total,3);
  assert.match(objective.text,/lumber camp/i);
  assert.ok(s.owned(1,'building','barracks').length,'the ambush camp exists');
});
test('every scripted campaign initializes finite objective actors and a bounded starting checkpoint on all difficulties',()=>{
  for(const mode of Object.keys(CAMPAIGN_SCRIPTS))for(const difficulty of ['story','normal','hard','brutal']){
    const s=new Simulation({mode,difficulty});assert.equal(s.campaignState.stage,0);assert.equal(s.campaignState.history.length,1);assert.ok(s.campaignCheckpoint);assert.ok(JSON.stringify(s.serialize()).length<1000000);
    if(s.campaignState.cartId)assert.ok(s.get(s.campaignState.cartId));assert.ok(s.entities.every(e=>Number.isFinite(e.hp)&&Number.isFinite(e.x)&&Number.isFinite(e.z)));
  }
});

test('a timed stage counts its own clock and cannot complete early',()=>{
  const s=quiet('campaign9');
  assert.equal(s.campaignState.stage,0);
  advance(s,140);
  assert.equal(s.campaignState.stage,0,'the hold is not over before its two and a half minutes');
  assert.ok(campaignObjective(s).elapsed>=138,'the objective reports how long the stage has run');
  advance(s,12);
  assert.equal(s.campaignState.stage,1,'the hold completes once the clock runs out');
  assert.ok(s.campaignState.elapsed<5,'the next stage starts its own clock');
  assert.equal(s.campaignState.history.at(-1).text,CAMPAIGN_SCRIPTS.campaign9.stages[0].dialogue);
});

test('a timed stage does not jump forward when an older save is loaded',()=>{
  const s=quiet('campaign9');
  advance(s,40);
  const save=JSON.parse(JSON.stringify(s.serialize()));
  delete save.campaignState.stageAt;
  const restored=Simulation.restore(save);
  restored.tickAI=()=>{};
  restored.tick(.1);restored.tick(.1);
  assert.equal(restored.campaignState.stage,0,'a save without a stage start begins counting at load');
  assert.ok(campaignObjective(restored).elapsed<1);
});

function destroy(s,owner,...types){
  const enemy=s.owned(owner,'building').filter(e=>!types.length||types.includes(e.type));
  assert.ok(enemy.length,`owner ${owner} has the required structures`);
  for(const building of enemy)s.hurt(building,building.hp,s.owned(0,'unit')[0]);
}

function hold(s){
  const {seconds}=campaignObjective(s);
  assert.ok(seconds>0);
  s.time=s.campaignState.stageAt+seconds+.01;
}

test('Emerald Temple Lagoon describes the route taken and awards the first-stage gold once',()=>{
  for(const route of ['shrine','base']){
    const s=quiet('campaign18');
    s.campaignState.sideQuestDone=true;
    const shrine=s.entities.find(e=>e.kind==='shrine');
    if(route==='shrine')shrine.owner=0;
    else destroy(s,1);
    const before=s.players[0].resources.gold;
    const messages=[];
    s.on(e=>{if(e.type==='campaign-stage')messages.push(e.text);});
    advance(s,1);
    assert.equal(Math.floor(s.players[0].resources.gold-before),400,'ignore fractional shrine income');
    const message=messages[0];
    assert.ok(s.campaignState.history.some(entry=>entry.text===message));
    assert.match(message,route==='shrine'?/We hold the Emerald Temple Shrine/:/The shrine remains outside our control/);
    assert.equal(shrine.owner,route==='shrine'?0:-1);
    const restored=Simulation.restore(JSON.parse(JSON.stringify(s.campaignCheckpoint)));
    const checkpointGold=restored.players[0].resources.gold;
    advance(restored,1);
    assert.equal(Math.floor(restored.players[0].resources.gold-checkpointGold),0);
  }
});

// Controlled objective fixtures. These test transitions and restoration, not
// tactical difficulty. Use the actual mission seed, map and difficulty rules.
function muster(s,count,x,z){
  for(let i=0;i<count;i++)s.addUnit('spearman',0,x+i%3,z+Math.floor(i/3));
}
const capital=s=>destroy(s,1,'towncenter');
const scenarios={
  campaign1:[s=>{s.stats.gathered=250;s.addBuilding('house',0,-70,80,true);},s=>muster(s,6,-70,70),capital],
  campaign2:[s=>{Object.assign(s.get(s.campaignState.cartId),{x:20,z:-8});},s=>muster(s,5,20,-8),s=>{s.players[0].age=2;capital(s);}],
  campaign3:[s=>s.addBuilding('keep',0,-70,80,true),s=>{s.wave=4;},s=>{s.wave=8;}],
  campaign4:[s=>{s.candidatesFor('shrine')[0].owner=0;},s=>{for(const shrine of s.candidatesFor('shrine'))shrine.owner=0;},s=>{s.hold=180;}],
  campaign5:[s=>{for(let i=0;i<2;i++)s.addUnit('ram',0,-70+i*4,70);},s=>destroy(s,1,'gate'),capital],
  campaign6:[s=>s.emit('gathered',{owner:0,source:'fishingboat',resource:'food',amount:150}),s=>muster(s,4,26,-58),capital],
  campaign20:[s=>{s.stats.gathered=300;hold(s);},s=>{const point=campaignObjective(s).marker;muster(s,3,point.x,point.z);},s=>destroy(s,1,'keep','towncenter')],
  campaign7:[s=>s.addBuilding('tower',0,10,0,true),s=>destroy(s,1,'barracks'),s=>destroy(s,1,'towncenter')],
  campaign8:[s=>s.addBuilding('camp',0,-82,96,true),s=>destroy(s,1,'barracks'),s=>destroy(s,1,'towncenter')],
  campaign9:[hold,s=>destroy(s,1,'barracks'),s=>destroy(s,1,'towncenter')],
  campaign10:[s=>s.addBuilding('tower',0,10,0,true),s=>{s.players[0].age=3;},s=>{
    destroy(s,1,'towncenter');
    advance(s,1);
    assert.equal(s.ended,null,'the surviving keep still prevents victory');
    assert.deepEqual(campaignObjective(s).marker,{x:s.owned(1,'building','keep')[0].x,z:s.owned(1,'building','keep')[0].z});
    destroy(s,1,'keep');
  }],
  campaign11:[hold,s=>{
    assert.equal(s.players[3].dormant,false);
    assert.equal(s.count(3,'building','towncenter'),1,'western relief establishes its camp');
    destroy(s,1,'towncenter');
  },s=>destroy(s,2,'towncenter')],
  campaign12:[s=>{
    s.addBuilding('tower',0,-128,95,true);advance(s,1);
    assert.equal(s.campaignState.stage,0,'a watchtower far from the passes does not advance the objective');
    s.addBuilding('tower',0,-29,93,true);
  },s=>destroy(s,1,'towncenter'),s=>destroy(s,2,'towncenter')],
  campaign13:[s=>{
    s.time=69;advance(s,1);
    assert.ok(!s.campaignState.fired.includes('c13-wood-scouts'));
    destroy(s,1,'barracks','tower');
  },s=>{
    assert.ok(s.count(0,'building','towncenter'),'Oakhold transfers to the player after the battle');
    advance(s,1);
    assert.ok(s.campaignState.fired.includes('c13-wood-scouts'),'scouts arrive when a slower liberation is completed');
    const capital=s.owned(0,'building','towncenter')[0];
    while(s.count(0,'unit','villager')<14)s.addUnit('villager',0,capital.x-10,capital.z-8);
    s.addBuilding('blacksmith',0,capital.x+18,capital.z+10,true);
  },s=>destroy(s,2,'towncenter')],
  campaign14:[s=>destroy(s,1,'towncenter'),s=>{
    assert.ok(s.count(1,'building','keep'));
    destroy(s,2,'keep');
  },s=>destroy(s,2,'towncenter')],
  campaign15:[hold,s=>{destroy(s,1);destroy(s,2);},s=>{destroy(s,3);destroy(s,4);}],
  campaign16:[s=>{
    const tower=s.owned(1,'building','tower')[0];
    assert.ok(s.count(1,'building','tower')>1);
    s.hurt(tower,tower.hp,s.owned(0,'unit')[0]);
  },s=>destroy(s,1),s=>destroy(s,2)],
  campaign17:[hold,s=>{destroy(s,1);destroy(s,2);},s=>destroy(s,3)],
  campaign18:[s=>{
    const shrine=s.entities.find(e=>e.kind==='shrine'),soldier=s.owned(0,'unit','swordsman')[0];
    assert.deepEqual(campaignObjective(s).marker,{x:shrine.x,z:shrine.z});
    soldier.x=shrine.x;soldier.z=shrine.z;
    advance(s,19);
    assert.equal(shrine.owner,0,'shrine capture advances through the regular sim');
  },s=>destroy(s,1),s=>destroy(s,2)],
  campaign19:[s=>destroy(s,1),s=>destroy(s,2),s=>destroy(s,3)],
};

for(const mission of MISSIONS)for(const difficulty of Object.keys(DIFFICULTIES)){
  const mode=mission.id;
  test(mode+' '+difficulty+' advances all objectives through checkpoint retries and victory',()=>{
    let s=new Simulation({mode,difficulty,seed:mission.seed,map:mission.map||'highlands'});
    s.tickAI=()=>{};
    assert.equal(scenarios[mode].length,CAMPAIGN_SCRIPTS[mode].stages.length);
    for(const [i,complete] of scenarios[mode].entries()){
      const goal=campaignObjective(s);
      assert.equal(goal?.index,i);
      assert.equal(s.ended,null);
      assert.equal(s.options.difficulty,difficulty);
      complete(s);
      advance(s,1);
      assert.equal(s.campaignState.stage,i+1,mode+' completes '+goal.title);
      if(i+1===goal.total)break;
      assert.equal(s.ended,null);
      const saved=Simulation.restore(JSON.parse(JSON.stringify(s.serialize())));
      assert.equal(campaignObjective(saved).index,i+1);
      const checkpoint=JSON.parse(JSON.stringify(saved.campaignCheckpoint));
      s=Simulation.restore(checkpoint);
      s.tickAI=()=>{};
      assert.equal(s.campaignState.stage,i+1);
      assert.equal(s.campaignCheckpoint.campaignState.stage,i+1);
      assert.equal(campaignObjective(s).title,campaignObjective(saved).title);
      assert.deepEqual(campaignObjective(s).marker,campaignObjective(saved).marker);
    }
    assert.equal(s.ended?.won,true);
    assert.equal(s.campaignState.finished,true);
    assert.equal(campaignObjective(s),null);
  });
}

test('every chapter survives a real opening without throwing or firing unknown events',()=>{
  for(const mode of Object.keys(CAMPAIGN_SCRIPTS)){
    const script=CAMPAIGN_SCRIPTS[mode],s=quiet(mode);
    // Ninety seconds covers the earliest scripted events in every chapter, so a
    // bad predicate or a missing reinforcement type fails here rather than in a
    // player's session.
    advance(s,90);
    const q=s.campaignState;
    assert.ok(Number.isFinite(s.time),`${mode} keeps a finite clock`);
    assert.ok(q.stage>=0&&q.stage<=script.stages.length,`${mode} stage stays in range`);
    const known=new Set((script.events||[]).map(event=>event.id));
    for(const id of q.fired)assert.ok(known.has(id),`${mode} fired ${id}, which the script declares`);
    for(const entry of q.history)assert.ok(Number.isFinite(entry.time)&&typeof entry.text==='string'&&entry.text.length>0,`${mode} history entries are complete`);
    assert.ok(s.entities.every(e=>Number.isFinite(e.hp)&&Number.isFinite(e.x)&&Number.isFinite(e.z)),`${mode} keeps every entity finite`);
    assert.ok(JSON.stringify(s.serialize()).length<1000000,`${mode} still saves compactly`);
  }
});

test('campaign checkpoints capture and restore full subsystem state including AI, alarms, shelter clock, and projectiles',()=>{
  const s=quiet('campaign15');
  // Opening checkpoint must include all outer serializer fields without recursive checkpoint nesting
  for(const key of ['aiStates','teamAlarms','revealedOwners','shelterClock','projectiles','nextProjectileId']){
    assert.ok(Object.hasOwn(s.campaignCheckpoint,key),`opening checkpoint includes ${key}`);
  }
  assert.equal(Object.hasOwn(s.campaignCheckpoint,'campaignCheckpoint'),false,'checkpoint does not nest itself');

  // Populate live subsystem state right before advancing from stage 0 -> stage 1
  s.aiStates={1:{openingDone:true,lastAttack:42}};
  s.teamAlarms={1:{x:-20,z:12,at:120}};
  s.revealedOwners=[2];
  s.shelterClock=1.25;
  const archer=s.owned(0,'unit').find(u=>u.type==='archer'||u.type==='crossbowman')||s.addUnit('archer',0,-50,0);
  const foe=s.owned(1,'unit')[0];
  archer.x=foe.x-8;archer.z=foe.z;archer.cooldown=0;
  s.hit(archer,foe);
  assert.ok(s.projectiles.length>=1,'in-flight projectile created before checkpoint');

  // Advance timer past stage 0 hold to trigger a mid-mission stage checkpoint
  s.time=125;
  s.tick(1.0);
  assert.equal(s.campaignState.stage,1);
  const cp=JSON.parse(JSON.stringify(s.campaignCheckpoint));
  assert.deepEqual(cp.aiStates,s.aiStates);
  assert.deepEqual(cp.aiStates[1],{openingDone:true,lastAttack:42});
  assert.deepEqual(cp.teamAlarms,{1:{x:-20,z:12,at:120}});
  assert.deepEqual(cp.revealedOwners,[2]);
  assert.equal(cp.shelterClock,1.25);
  assert.ok(Array.isArray(cp.projectiles)&&cp.nextProjectileId>=1);
  assert.equal(Object.hasOwn(cp,'campaignCheckpoint'),false);

  const restored=Simulation.restore(cp);
  assert.deepEqual(restored.aiStates,cp.aiStates);
  assert.deepEqual(restored.teamAlarms,{1:{x:-20,z:12,at:120}});
  assert.deepEqual(restored.revealedOwners,[2]);
  assert.equal(restored.shelterClock,1.25);
  assert.equal(restored.nextProjectileId,cp.nextProjectileId);
  assert.equal(restored.projectiles.length,cp.projectiles.length);
  assert.ok(restored.campaignCheckpoint,'restored checkpoint remains available for another retry');
});
