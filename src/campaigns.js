import {LIMESTONE_VALE,VALE_HOLD_SECONDS,VALE_SUPPLIES,valeMuster} from './limestone-vale.js';
import {UNITS} from './data.js';
import {CAMPAIGN_BOSSES,CAMPAIGN_SIDE_QUESTS,applyCampaignRelic,campaignSideQuestBaseline,campaignSideQuestDone,ironVanguardUnit} from './campaign-relics.js';
import {applyCampaignScenario,triggerWesternReliefArrival,triggerOakholdLiberation} from './campaign-scenarios.js';
import {clearStartingDeposits,clearStartingUnitPositions,ensureStartingSupplies,openStartingGateLanes} from './battlefield-start.js';
import {finishStartingWoodlines} from './terrain-barriers.js';
import {deployCampaignTroops,legacyCampaignReplay,tickCampaignAttacks} from './campaign-attacks.js';
const copy=value=>JSON.parse(JSON.stringify(value));
const army=s=>s.owned(0,'unit').filter(e=>!e.embarked&&!UNITS[e.type].naval&&!['worker','fisher','quest'].includes(UNITS[e.type].role)&&!['scout','king'].includes(e.type));
const completed=(s,type)=>s.owned(0,'building',type).filter(e=>e.progress>=1);
// Earlier recordings counted foundations. Live games and new recordings
// target operational barracks, even if the enemy has expanded since spawn.
const barracksMissions=new Set(['campaign7','campaign8','campaign9']);
function rivalBarracks(sim){
  const buildings=sim.owned(1,'building','barracks');
  return sim.options.replay&&!sim.options.completedBarracksOnly
    ?buildings:buildings.filter(b=>b.progress>=1);
}
const barracksCleared=sim=>rivalBarracks(sim).length===0;
const conquered=s=>!s.count(1,'building','towncenter');
const templeShrineHeld=s=>s.entities.some(e=>e.kind==='shrine'&&s.allied(0,e.owner));
const allHostileCapitalsFallen=s=>s.players.every((p,owner)=>!s.hostile(0,owner)||!s.count(owner,'building','towncenter'));
const siegeCount=s=>army(s).filter(e=>['ram','catapult','trebuchet'].includes(e.type)).length;
const troopsEast=(s,x)=>army(s).filter(e=>e.x>x).length;
const oakholdReady=s=>['blacksmith','stable','range'].some(type=>completed(s,type).length>0);
const onPass=s=>army(s).filter(e=>Math.hypot(e.x,e.z)<16).length;
const onSummit=s=>army(s).filter(e=>Math.hypot(e.x,e.z)<14).length;
const onBank=s=>{
  const {x,z}=valeMuster(s.options.map);
  return army(s).filter(e=>Math.hypot(e.x-x,e.z-z)<10&&e.x>8).length;
};
const holdsSummit=s=>completed(s,'keep').some(e=>Math.hypot(e.x,e.z)<26)||completed(s,'tower').some(e=>Math.hypot(e.x,e.z)<22)||onSummit(s)>=8;
const passPositions=[{x:-12,z:96},{x:-12,z:0},{x:-12,z:-104}];
const nearSunderedPass=e=>passPositions.some(pass=>Math.hypot(e.x-pass.x,e.z-pass.z)<32);
// Act V total-war wipeout helpers: an enemy base is only defeated when EVERY core/military/economic
// structure (Town Center, Keep, Barracks, Range, Stable, Workshop, Tower, Blacksmith, Market, Monastery,
// Mill, House, Dock, Camp) has been razed — not merely sniping the Town Center!
const BASE_STRUCTURE_IGNORE=new Set(['wall','gate','farm']);
export const baseStructures=(s,owner)=>s.owned(owner,'building').filter(b=>b.hp>0&&!BASE_STRUCTURE_IGNORE.has(b.type));
export const baseWiped=(s,owner)=>baseStructures(s,owner).length===0;
export const allHostileBasesWiped=s=>s.players.every((p,owner)=>!s.hostile(0,owner)||baseWiped(s,owner));
// The map and world view need only the target. Count bases for the HUD in
// the same pass, without sorting a list of every enemy structure per frame.
function baseTarget(sim,stage,progress){
  const buildings=sim.candidatesFor('building');
  const home=buildings.find(b=>b.owner===0&&b.type==='towncenter'&&b.hp>0)||sim.players[0]?.start||{x:0,z:0};
  let hostile=0,targets=0,standing=0,total=0,left=0,nearest=null,best=Infinity;
  for(let owner=1;owner<sim.players.length;owner++){
    if(!sim.allied(0,owner))total++;
    if(!sim.hostile(0,owner))continue;
    hostile|=1<<owner;
    if(!stage.targetOwners||stage.targetOwners.includes(owner))targets|=1<<owner;
  }
  for(const b of buildings){
    const bit=1<<b.owner;
    if(!(bit&hostile)||b.hp<=0||BASE_STRUCTURE_IGNORE.has(b.type))continue;
    standing|=bit;
    if(!(bit&targets))continue;
    left++;
    const distance=Math.hypot(b.x-home.x,b.z-home.z);
    // Preserve the previous owner-first, then entity-order tie break.
    if(distance<best||(distance===best&&b.owner<nearest.owner)){nearest=b;best=distance;}
  }
  if(progress){
    let alive=0;
    for(;standing;standing&=standing-1)alive++;
    progress.text=`Enemy bases: ${alive}/${total} · ${left} buildings left`;
  }
  return nearest?{x:Math.round(nearest.x),z:Math.round(nearest.z)}:null;
}
const DIFFICULTY_ORDER=['story','normal','hard','brutal'];
const meetsDifficulty=(sim,level)=>DIFFICULTY_ORDER.indexOf(sim.options.difficulty)>=DIFFICULTY_ORDER.indexOf(level);

// Timed reinforcements and narration. Events fire once, are recorded in the
// campaign history, survive save/restore through campaignState.fired, and never
// spawn on water or outside the map.
function spawnReinforcements(sim,spec){
  const owner=spec.owner??0,anchor=sim.owned(owner,'building','towncenter')[0]||sim.owned(owner,'unit','king')[0]||sim.owned(owner,'unit')[0]||(sim.players[owner]?.start?{...sim.players[owner].start,r:3}:null);if(!anchor)return 0;
  const count=Math.max(1,Math.round(spec.count||1)),placed=[];
  if(!legacyCampaignReplay(sim)){
    if(sim.players[owner]?.defeated||sim.players[owner]?.dormant)return 0;
    const attack=owner!==0&&sim.hostile(owner,0)&&!!UNITS[spec.type]?.damage;
    return deployCampaignTroops(sim,owner,Array(count).fill(spec.type),anchor,{attack,frontline:attack}).length;
  }
  for(let i=0;i<count;i++){
    let point=null;
    for(let attempt=0;attempt<24;attempt++){
      const angle=i*2.4+attempt*.7,radius=anchor.r+5+Math.floor(attempt/8)*3;
      const x=anchor.x+Math.cos(angle)*radius,z=anchor.z+Math.sin(angle)*radius;
      if(Math.abs(x)>sim.halfWorld-3||Math.abs(z)>sim.halfWorld-3||sim.isWater(x,z))continue;
      point={x,z};break;
    }
    if(!point)break;
    placed.push(sim.addUnit(spec.type,owner,point.x,point.z));
  }
  return placed.length;
}


export const CAMPAIGN_SCRIPTS={
  campaign1:{speaker:'Marshal Elian',intro:'Our people need a foothold before they need a war. Stock the settlement, raise another roof, and prepare a company to defend it.',
    stages:[
      {title:'A settlement supplied',text:'Gather 250 resources and complete a third house.',progress:s=>'Supplies: '+Math.min(250,Math.floor(s.stats.gathered))+'/250 · Houses: '+Math.min(3,completed(s,'house').length)+'/3',done:s=>s.stats.gathered>=250&&completed(s,'house').length>=3,dialogue:'The storehouses are filling. A settlement survives through many hands; keep your workers safe.'},
      {title:'A company assembled',text:'Field six land military units. Scouts do not count.',progress:s=>'Troops: '+Math.min(6,army(s).length)+'/6',done:s=>army(s).length>=6,dialogue:'Your company is ready. Spears stop riders; a mixed army will survive longer than a single line of troops.'},
      {title:'Clear the raider settlement',text:'Destroy the rival town center while protecting your own.',marker:{x:106,z:-90},done:conquered,dialogue:'The first frontier settlement stands. This land now has a future.'},
    ],optional:{text:'Finish with at least eight villagers alive.',done:s=>s.count(0,'unit','villager')>=8},
    events:[
      {at:45,id:'c1-foragers',text:'Foragers from the eastern woods ask to join the settlement.',reinforce:{type:'villager',count:2}},
      {at:100,id:'c1-militia',text:'Farmhands arrive from the outlying steadings with spears and shields.',reinforce:{type:'spearman',count:3}},
      {at:150,id:'c1-raid',minDifficulty:'hard',text:'Raiders are massing beyond the ridge. They have spotted your settlement.',reinforce:{owner:1,type:'spearman',count:2}},
    ]},
  campaign2:{speaker:'Quartermaster Sera',intro:'The eastern garrison has cut the supply road. Take the caravan across the central bridge and establish a safe bridgehead. Its loss ends the mission.',cart:{name:'Bridge caravan',x:-74,z:48},
    stages:[
      {title:'Escort the supplies',text:'Escort the caravan to the marked eastern bridgehead. Keep it alive.',marker:{x:20,z:-8},done:(s,q)=>{const cart=s.get(q.cartId);return cart&&!cart.embarked&&Math.hypot(cart.x-20,cart.z+8)<7;},onDone:(s,q)=>{if(!legacyCampaignReplay(s)){const cart=s.get(q.cartId);q.escortIntact=cart.hp>cart.maxHp*.5;}},dialogue:'The supplies have reached the far bank. Establish a position before pushing toward the garrison.'},
      {title:'Secure the bridgehead',text:'Complete a watchtower east of the river, or move five land military units onto the eastern bank.',marker:{x:20,z:-8},progress:s=>'Troops east of river: '+Math.min(5,troopsEast(s,10))+'/5',done:s=>completed(s,'tower').some(e=>e.x>10)||troopsEast(s,10)>=5,dialogue:'The bridgehead is secure. The garrison can no longer isolate our settlement.'},
      {title:'Break the garrison',text:'Reach the Castle Age and destroy the rival town center. Protect the caravan throughout.',marker:{x:102,z:-84},done:s=>s.players[0].age>=2&&conquered(s),dialogue:'The supply road is open. The caravan will carry word of your victory.'},
    ],optional:{text:'Complete the escort with the caravan above half health.',done:(s,q)=>q.escortIntact??((s.get(q.cartId)?.hp||0)>s.get(q.cartId)?.maxHp*.5)},
    events:[
      {at:70,id:'c2-bridgehead',text:'Villagers from the far bank volunteer to hold the bridgehead.',reinforce:{type:'spearman',count:2}},
      {at:140,id:'c2-caravan-intact',afterStage:1,when:(s,q)=>q.optionalMet,text:'The caravan is intact, and its guards will fight beside you.',reinforce:{type:'archer',count:2}},
      {at:140,id:'c2-caravan-hurt',afterStage:1,when:(s,q)=>!q.optionalMet,minDifficulty:'hard',text:'Word of a mauled caravan has reached the garrison. They press harder.',reinforce:{owner:1,type:'spearman',count:3}},
    ]},
  campaign3:{speaker:'Castellan Maera',intro:'The warbands are gathering beyond the ridge. Raise a castle, protect your economy, and prepare for eight assaults.',
    stages:[
      {title:'Raise the stronghold',text:'Complete a castle and keep it standing through the final assault.',done:s=>completed(s,'keep').length>0,dialogue:'Stone is only the beginning. Repair your defenses and keep producing reinforcements.'},
      {title:'Hold through the first assaults',text:'Survive until the fourth wave arrives with a castle standing.',done:s=>s.wave>=4&&completed(s,'keep').length>0,dialogue:'The early attacks were a test. Siege engines will follow; meet them outside your walls when you can.'},
      {title:'The last bastion',text:'Survive all eight waves, eliminate the attackers, and keep a castle standing.',done:s=>s.wave>=8&&!s.count(1,'unit')&&completed(s,'keep').length>0,dialogue:'The last warband has broken. Your stronghold has earned its name.'},
    ],optional:{text:'End with ten villagers alive to rebuild the frontier.',done:s=>s.count(0,'unit','villager')>=10},
    events:[
      {at:55,id:'c3-militia',text:'The outlying farms send spearmen to man the walls.',reinforce:{type:'spearman',count:3}},
      {at:115,id:'c3-archers',text:'Hunters arrive with bows and a full quiver.',reinforce:{type:'archer',count:2}},
      {at:90,id:'c3-sortie',minDifficulty:'brutal',when:s=>s.wave<8,text:'A warband sorties early to test the gate.',reinforce:{owner:1,type:'swordsman',count:2}},
    ]},
  campaign4:{speaker:'Keeper Nalin',intro:'Three shrines bind this valley together. Claim their ground with military units and defend the approaches. Conquering the rival capital is an alternative path to victory.',alternativeConquest:true,
    stages:[
      {title:'Claim the first shrine',text:'Capture any shrine with land military units.',marker:{x:-46,z:-40},done:s=>s.entities.some(e=>e.kind==='shrine'&&e.owner===0),dialogue:'The first shrine answers your banner. Its gold can sustain the struggle for the others.'},
      {title:'Unite the valley',text:'Capture all three shrines at the same time.',marker:{x:3,z:1},done:s=>s.entities.filter(e=>e.kind==='shrine').every(e=>e.owner===0),dialogue:'All three banners fly together. The rival will try to break the weakest position.'},
      {title:'Protect the sacred ground',text:'Hold all three shrines continuously for three minutes, or conquer the rival capital.',done:s=>s.hold>=180,dialogue:'The valley is united, and the shrines stand under your protection.'},
    ],optional:{text:'Win by shrine control rather than conquest.',done:(s,q)=>q.route!=='conquest'},
    events:[
      {at:200,id:'c4-pilgrims',when:s=>s.entities.filter(e=>e.kind==='shrine').every(e=>e.owner===0),text:'Pilgrims bring supplies to a valley united under one banner.',reinforce:{type:'villager',count:2}},
    ]},
  campaign5:{speaker:'Marshal Elian',intro:'The enemy capital stands behind gates and stone. Bring siege engines, protect their crews, and open a route for the army.',
    stages:[
      {title:'Assemble the siege train',text:'Field two siege engines. Rams, mangonels, and trebuchets count.',progress:s=>'Siege engines: '+Math.min(2,siegeCount(s))+'/2',done:s=>siegeCount(s)>=2,dialogue:'The siege train is ready. Keep infantry beside it, and use healers to preserve the escort.'},
      {title:'Breach the defenses',text:'Destroy the enemy gatehouse or a section of its starting wall.',marker:{x:102,z:-61},done:(s,q)=>q.defenses.some(id=>!s.get(id)),dialogue:'There is a breach in the line. Reinforce it before sending the siege engines toward the capital.'},
      {title:'End the northern campaign',text:'Destroy the rival town center and defend your own settlement.',marker:{x:106,z:-90},done:conquered,dialogue:'The capital has fallen. The northern war is won, though the work of rebuilding begins.'},
    ],optional:{text:'Finish with at least one siege engine surviving.',done:s=>army(s).some(e=>['ram','catapult','trebuchet'].includes(e.type))},
    events:[
      {at:70,id:'c5-crews',text:'Spearmen escorts arrive from the capital workshops.',reinforce:{type:'spearman',count:3}},
      {at:140,id:'c5-labour',text:'A labor company arrives to repair engines between assaults.',reinforce:{type:'villager',count:2}},
      {at:120,id:'c5-sally',minDifficulty:'hard',text:'The garrison sallies out to break the siege train.',reinforce:{owner:1,type:'knight',count:2}},
      {at:160,id:'c5-engine-intact',when:s=>army(s).some(e=>['ram','catapult','trebuchet'].includes(e.type)),text:'Your surviving engine crew trains a second company of guards.',reinforce:{type:'spearman',count:2}},
      {at:160,id:'c5-engine-lost',when:s=>!army(s).some(e=>['ram','catapult','trebuchet'].includes(e.type)),minDifficulty:'hard',text:'With the siege train broken, the garrison counterattacks in force.',reinforce:{owner:1,type:'knight',count:2}},
    ]},
  campaign6:{speaker:'Admiral Iven',intro:'The frontier war reaches the water. Secure a fishing economy, prepare the fleet, then choose a landing force or long-range naval siege.',
    stages:[
      {title:'Secure the fishing grounds',text:'Bring home 150 food with fishing boats.',done:(s,q)=>q.fish>=150,dialogue:'The fishing crews are supplying the fleet. Protect them; ships cannot replace a working economy.'},
      {title:'Choose the invasion',text:'Land four military units on the eastern coast, or field an Imperial siege galleon.',marker:{x:24,z:-56},progress:s=>'Troops ashore: '+Math.min(4,troopsEast(s,17))+'/4',done:s=>troopsEast(s,17)>=4||s.count(0,'unit','warship')>0,dialogue:'The invasion is underway. Establish a harbor on the far shore or use the fleet to support your land troops.'},
      {title:'Beyond the horizon',text:'Destroy the rival coastal town center. Land troops and naval artillery can both achieve victory.',marker:{x:102,z:-84},done:conquered,dialogue:'The coast is secure. From a frontier village, your kingdom has reached the horizon.'},
    ],optional:{text:'Complete a harbor on the eastern shore.',done:s=>completed(s,'dock').some(e=>e.x>17)},
    events:[
      {at:60,id:'c6-crews',text:'Coastal workers from the outer banks join your settlement.',reinforce:{type:'villager',count:2}},
      {at:150,id:'c6-marines',text:'Spearmen muster at your town center to reinforce the crossing.',reinforce:{type:'spearman',count:3}},
    ]},
  campaign7:{speaker:'Warden Ilya',intro:'The ember road is the only crossing through the cinder reach. Hold the ash pass, break the camp that feeds the raiders, and raze their settlement above the fields.',
    stages:[
      {title:'Hold the ash pass',text:'Complete a watchtower near the marked pass, or move five land military units onto it.',marker:{x:0,z:0},progress:s=>'Troops on pass: '+Math.min(5,onPass(s))+'/5',done:s=>completed(s,'tower').some(e=>Math.hypot(e.x,e.z)<24)||onPass(s)>=5,dialogue:'The pass is held. The cinder camp can no longer supply raiders freely.'},
      {title:'Break the cinder camp',text:'Destroy all completed rival barracks in the ash fields.',marker:{x:94,z:-80},done:barracksCleared,dialogue:'The barracks is gone. The enemy capital stands exposed above the road.'},
      {title:'Raze the ember settlement',text:'Destroy the rival town center and keep your own settlement standing.',marker:{x:106,z:-90},done:conquered,dialogue:'The ember road is open, and the mountain frontier is yours.'},
    ],optional:{text:'Finish with at least eight villagers alive.',done:s=>s.count(0,'unit','villager')>=8},
    events:[
      {at:50,id:'c7-guides',text:'Ash-field guides join you; they know which ground is safe.',reinforce:{type:'villager',count:2}},
      {at:120,id:'c7-wardens',text:'Pass wardens arrive with spears and shields.',reinforce:{type:'spearman',count:3}},
      {at:170,id:'c7-raid',minDifficulty:'hard',text:'Cinder raiders descend the pass to test your line.',reinforce:{owner:1,type:'swordsman',count:2}},
    ]},
  campaign8:{speaker:'Forester Brann',intro:'The deepwood has swallowed the border road. Raise a lumber camp, break the rival barracks, and raze the woodfort.',
    stages:[
      {title:'Raise a lumber camp',text:'Complete a lumber camp and maintain at least four land military units.',marker:{x:-82,z:96},progress:s=>'Camp: '+Math.min(1,completed(s,'camp').length)+'/1 · Troops: '+Math.min(4,army(s).length)+'/4',done:s=>completed(s,'camp').length>0&&army(s).length>=4,dialogue:'The camp is cutting and your escort is ready. The deepwood will not give up its road without a fight.'},
      {title:'Break the garrison',text:'Destroy all completed rival barracks in the deepwood settlement.',marker:{x:94,z:-80},done:barracksCleared,dialogue:'The barracks is down. Their town center stands exposed beyond the tree line.'},
      {title:'Clear the woodfort',text:'Destroy the rival town center and keep your own settlement standing.',marker:{x:106,z:-90},done:conquered,dialogue:'The woodfort has fallen. The border road is open again.'},
    ],optional:{text:'Finish with at least ten villagers alive.',done:s=>s.count(0,'unit','villager')>=10},
    events:[
      {at:60,id:'c8-woodcutters',text:'Woodcutters from the old camps join your logging crews.',reinforce:{type:'villager',count:2}},
      {at:130,id:'c8-archers',text:'Foresters arrive with hunting bows and knowledge of the trails.',reinforce:{type:'archer',count:2}},
      {at:180,id:'c8-ambush',minDifficulty:'hard',text:'An ambush party slips through the deepwood toward your camp.',reinforce:{owner:1,type:'spearman',count:3}},
    ]},
  campaign9:{speaker:'Captain Sela',intro:'Frostmarch is cut off and under siege. Hold your stone walls until the relief column can march, then destroy the barracks feeding their assaults.',
    stages:[
      {title:'Hold the line',text:'Keep your town center standing for two and a half minutes while the siege waves break against it.',seconds:150,done:(s,q)=>q.elapsed>=150,dialogue:'The walls still stand, and the besiegers are spent. Strike back before they regroup.'},
      {title:'Break the siege camp',text:'Destroy all completed rival barracks supplying the assaults.',marker:{x:94,z:-80},done:barracksCleared,dialogue:'Their barracks is burning. They have no garrison left to replace their losses.'},
      {title:'End the siege',text:'Destroy the rival town center and keep your own settlement standing.',marker:{x:106,z:-90},done:conquered,dialogue:'Frostmarch holds, and the road south is open again.'},
    ],optional:{text:'Hold with a completed watchtower and eight villagers alive.',done:s=>completed(s,'tower').length>0&&s.count(0,'unit','villager')>=8},
    events:[
      {at:30,id:'c9-militia',text:'The town militia falls in behind the walls.',reinforce:{type:'spearman',count:2}},
      {at:55,id:'c9-wave-one',text:'The first siege wave advances across the snow.',reinforce:{owner:1,type:'spearman',count:3}},
      {at:95,id:'c9-wave-two',text:'Armored men-at-arms join the second wave.',reinforce:{owner:1,type:'swordsman',count:2}},
      {at:120,id:'c9-relief',text:'Relief archers reach the gatehouse to bolster your defense.',reinforce:{type:'archer',count:3}},
      {at:135,id:'c9-wave-three',text:'A third wave pushes toward the gate.',reinforce:{owner:1,type:'swordsman',count:3}},
      {at:165,id:'c9-cavalry',minDifficulty:'hard',text:'Enemy riders circle the flanks to strike your villagers.',reinforce:{owner:1,type:'knight',count:2}},
    ]},
  campaign10:{speaker:'Queen Maren',intro:'The rival claim has been pressed to the last ridge above the shattered crown. Take the high ground, raise the Imperial banner, and end the northern war.',
    stages:[
      {title:'Claim the high ground',text:'Complete a castle or watchtower on the marked ridge, or hold the summit with eight land military units.',marker:{x:0,z:0},progress:s=>'Troops on summit: '+Math.min(8,onSummit(s))+'/8',done:holdsSummit,dialogue:'The ridge is yours. From here the whole valley is in sight, along with their castle.'},
      {title:'Raise the Imperial banner',text:'Reach the Imperial Age.',done:s=>s.players[0].age>=3,dialogue:'The Imperial banner flies. Your rivals have lost the last advantage they held.'},
      {title:'Break the last claim',text:'Destroy the rival castle and town center.',marker:{x:106,z:-90},done:s=>conquered(s)&&(legacyCampaignReplay(s)||!s.count(1,'building','keep')),dialogue:'The last claim is broken. The highland frontier answers to one banner.'},
    ],optional:{text:'Finish with the ridge still held and twelve villagers alive.',done:s=>(legacyCampaignReplay(s)?completed(s,'keep').length>0||completed(s,'tower').length>0:holdsSummit(s))&&s.count(0,'unit','villager')>=12},
    events:[
      {at:70,id:'c10-veterans',text:'Veterans of the border war answer the summons.',reinforce:{type:'swordsman',count:3}},
      {at:110,id:'c10-siege',text:'A battering ram arrives from the southern workshops.',reinforce:{type:'ram',count:1}},
      {at:160,id:'c10-counter',text:'The rival claim throws its household guard at the ridge.',reinforce:{owner:1,type:'knight',count:3}},
      {at:210,id:'c10-guard',minDifficulty:'hard',text:'Their last guard marches under the crown banner.',reinforce:{owner:1,type:'sentinel',count:2}},
    ]},
  campaign11:{speaker:'Lord Commander Aldric',intro:'Lord Korr and General Syra have closed the Iron Ring around our stone citadel. Hold our four gates for 105 seconds until Western Relief breaks through the pass and establishes a forward camp.',
    stages:[
      {title:'Hold the Iron Ring',text:'Defend your central walled citadel for 105 seconds until Western Relief breaks through the western cliffs.',seconds:105,marker:{x:0,z:0},done:(s,q)=>q.elapsed>=105,onDone:s=>{triggerWesternReliefArrival(s);},dialogue:'Horns sound from the western cliffs. Western Relief has broken through and raised a forward camp. Strike out together.'},
      {title:'Break the northern siege camp',text:'Coordinate with your Western Ally to destroy Lord Korr’s northern town center.',marker:{x:-14,z:-148},done:s=>!s.count(1,'building','towncenter'),dialogue:'Lord Korr’s siege camp has fallen. Turn east and drive out General Syra’s forces.'},
      {title:'Break the encirclement',text:'Destroy every remaining hostile town center across the valley.',marker:{x:148,z:8},done:allHostileCapitalsFallen,dialogue:'The Iron Ring is broken. The central citadel stands firm and the basin belongs to our alliance.'},
    ],optional:{text:'Keep your original central Castle standing throughout the siege.',done:(s,q)=>q.originalKeep?!!s.get(q.originalKeep):completed(s,'keep').length>0},
    events:[
      {at:32,id:'c11-north-probe',text:'Lord Korr’s northern vanguard probes the North Gate.',reinforce:{owner:1,type:'swordsman',count:3}},
      {at:64,id:'c11-east-riders',text:'General Syra’s cavalry sweeps toward the East Gate.',reinforce:{owner:2,type:'knight',count:2}},
      {at:88,id:'c11-south-pressure',minDifficulty:'hard',text:'Raiders from Lord Korr’s southern outpost press the South Gate.',reinforce:{owner:1,type:'spearman',count:4}},
      {at:145,id:'c11-ally-knights',text:'The Western Relief camp sends fresh knights to join your counter-offensive.',reinforce:{owner:3,type:'knight',count:3}},
    ]},
  campaign12:{speaker:'Marshal Vayne',intro:'Granite cliffs divide the Sundered Pass into three narrow valleys. Save your stone by walling the cliff gaps, hold beside your Northern Ally, and break the central pass fortress.',
    stages:[
      {title:'Fortify the cliff passes',text:'Add a watchtower or four completed wall or gate sections near a pass, or muster twelve land military units.',marker:passPositions[0],done:(s,q)=>{
        if(army(s).length>=12)return true;
        const towers=completed(s,'tower'),walls=[...completed(s,'wall'),...completed(s,'gate')];
        if(legacyCampaignReplay(s))return towers.length>=2||walls.length>=4;
        const newDefense=e=>!q.originalPassDefenses?.includes(e.id);
        return towers.some(e=>newDefense(e)&&nearSunderedPass(e))||passPositions.some(pass=>walls.filter(e=>newDefense(e)&&Math.hypot(e.x-pass.x,e.z-pass.z)<32).length>=4);
      },dialogue:'The mountain passes are secured. Prepare siege engines and assault the central fortress.'},
      {title:'Break the central fortress',text:'Destroy Iron-Marshal Garen’s central fortress town center to open the pass.',marker:{x:36,z:-6},done:s=>!s.count(1,'building','towncenter'),onDone:s=>{s.players[0].resources.gold+=300;s.players[0].resources.stone+=200;spawnReinforcements(s,{owner:3,type:'knight',count:4});},dialogue:'The central fortress has fallen. War chests seized (+300 Gold, +200 Stone), and our Northern Ally sends knights through the gap.'},
      {title:'Conquer the Eastern Empire',text:'Destroy the Eastern Empire capital and any rebuilt rival town centers.',marker:{x:138,z:-66},done:allHostileCapitalsFallen,dialogue:'The Sundered Pass is open from summit to valley. The eastern frontier is secured.'},
    ],optional:{text:'Win while your Northern Ally still controls its town center.',done:s=>s.count(3,'building','towncenter')>0},
    events:[
      {at:50,id:'c12-ally-rally',text:'Your Northern Ally sends archers to reinforce the upper pass.',reinforce:{owner:3,type:'archer',count:3}},
      {at:95,id:'c12-pass-sortie',text:'Enemy knights sally through the central mountain pass.',reinforce:{owner:1,type:'knight',count:2}},
      {at:155,id:'c12-empire-siege',minDifficulty:'hard',text:'The Eastern Empire rolls a battering ram toward the passes.',reinforce:{owner:2,type:'ram',count:1}},
    ]},
  campaign13:{speaker:'Lady Isolde',intro:'We have no town and no supplies, only our Sovereign and our royal guard. Fight through the Blackwood ambush, clear the raiders outside Oakhold, and liberate the walled village.',
    stages:[
      {title:'Liberate Oakhold',text:'Fight through the forest trail and destroy the Raider Barracks and Watchtower besieging Oakhold.',marker:{x:24,z:48},done:s=>!s.count(1,'building','barracks')&&!s.count(1,'building','tower'),onDone:s=>{triggerOakholdLiberation(s);},dialogue:'Oakhold’s gates open. The walled village and its ten villagers rally to your banner. Build up your town and march north.'},
      {title:'Rebuild in Oakhold',text:'Grow Oakhold to 14 villagers and complete a Blacksmith, Stable, or Archery range.',marker:{x:-34,z:24},progress:s=>'Villagers: '+Math.min(14,s.count(0,'unit','villager'))+'/14 · Building: '+(oakholdReady(s)?'1/1':'0/1'),done:s=>s.count(0,'unit','villager')>=14&&oakholdReady(s),dialogue:'Oakhold’s workshops are active again. Push north through the Blackwood trails toward Warlord Malrik’s citadel.'},
      {title:'Topple Warlord Malrik',text:'Breach the northern Blackwood citadel and destroy Warlord Malrik’s town center.',marker:{x:108,z:-98},done:s=>!s.count(2,'building','towncenter'),dialogue:'Warlord Malrik has fallen. From a lone guard in the woods, you have reclaimed the Deepwood.'},
    ],optional:{text:'Keep your Sovereign alive through the entire mission.',done:s=>s.count(0,'unit','king')>0},
    events:[
      {at:65,id:'c13-wood-scouts',afterStage:1,when:s=>s.campaignState?.stage>=1,text:'Oakhold rangers emerge from the forest trails to join your army.',reinforce:{owner:0,type:'archer',count:3}},
      {at:135,id:'c13-malrik-raid',minDifficulty:'hard',text:'Warlord Malrik dispatches knights down the forest road toward Oakhold.',reinforce:{owner:2,type:'knight',count:3}},
    ]},
  campaign14:{speaker:'Queen Maren',intro:'The War of Three Crowns reaches Twin rivers. My northern fortress stands beside your citadel. Advance to the Imperial Age, coordinate across the bridges, and break the rival coalition.',
    stages:[
      {title:'Break the first rival citadel',text:'Cross the rivers and destroy either the Sunward Usurper or Raven Warlord town center.',marker:{x:132,z:92},done:s=>!s.count(1,'building','towncenter')||!s.count(2,'building','towncenter'),onDone:s=>{const survivor=s.count(1,'building','towncenter')?1:2;spawnReinforcements(s,{owner:survivor,type:'knight',count:4});spawnReinforcements(s,{owner:0,type:'knight',count:3});spawnReinforcements(s,{owner:0,type:'trebuchet',count:1});},dialogue:'One rival citadel has fallen. The surviving warlord launches a counterattack, while my knights and a trebuchet ride to your banner.'},
      {title:'Imperial supremacy',text:'Advance to the Imperial Age or destroy the surviving rival’s Castle.',marker:{x:132,z:-96},done:s=>s.players[0].age>=3||[1,2].every(owner=>!s.count(owner,'building','keep')||!legacyCampaignReplay(s)&&!s.count(owner,'building','towncenter')),dialogue:'The balance shifts across Twin rivers. Press the final assault on the last enemy capital.'},
      {title:'Unite the three crowns',text:'Destroy both rival town centers to end the coalition war.',marker:{x:132,z:-96},done:allHostileCapitalsFallen,dialogue:'Both rival capitals have fallen. Twin rivers and the central frontier stand united.'},
    ],optional:{text:'Finish with Queen Maren’s allied capital still standing.',done:s=>s.count(3,'building','towncenter')>0},
    events:[
      {at:75,id:'c14-maren-support',text:'Queen Maren dispatches royal men-at-arms from her northern fortress.',reinforce:{owner:3,type:'swordsman',count:4}},
      {at:130,id:'c14-usurper-wave',text:'The rival coalition launches an assault across the Twin rivers bridges.',reinforce:{owner:2,type:'knight',count:3}},
      {at:190,id:'c14-imperial-siege',minDifficulty:'hard',text:'Rival battering rams roll toward the central river crossings.',reinforce:{owner:1,type:'ram',count:2}},
    ]},
  campaign15:{speaker:'Marshal Rowan',intro:'Four hostile warlords have encircled Ironfall Sanctuary, Commander. Our two walled citadels stand united behind this narrow waterfall pass. Hold the bridgehead with me, build up our siege force, and clear every enemy base outside.',
    stages:[
      {title:'Hold the narrow pass',text:'Survive for two minutes or destroy Warlord Vex’s entire base.',seconds:120,marker:{x:-14,z:0},done:(s,q)=>q.elapsed>=120||baseWiped(s,1),dialogue:'Their first wave broke against the pass. My knights are ready; use War Comms orders when you want to push out together.'},
      {title:'Clear the forward war-camps',text:'Break out through the pass with Marshal Rowan and destroy every main building in Warlord Vex’s and Siege-Master Krag’s forward camps.',marker:{x:44,z:64},targetOwners:[1,2],done:s=>baseWiped(s,1)&&baseWiped(s,2),onDone:s=>{s.players[0].resources.gold+=450;s.players[0].resources.stone+=350;spawnReinforcements(s,{owner:5,type:'knight',count:4});},dialogue:'Both outer war-camps are cleared. Seized war chests yield +450 Gold and +350 Stone. Now march on Emir Soliman and Overlord Draven.'},
      {title:'Defeat the four-crown coalition',text:'Destroy every main base building of all four rival warlords across Ironfall pass (excluding walls, gates, and farms).',marker:{x:136,z:88},done:allHostileBasesWiped,dialogue:'Not a rival stronghold remains standing. Two united banners have broken the siege of Ironfall.'},
    ],optional:{text:'Finish with Marshal Rowan’s allied citadel still standing.',done:s=>s.count(5,'building','towncenter')>0},
    events:[
      {at:22,id:'c15-draven-taunt',speaker:'Overlord Draven',role:'enemy',text:'Two cramped kingdoms hiding behind one pass. Four armies will bury your walls.'},
      {at:48,id:'c15-vex-raid',speaker:'Warlord Vex',role:'enemy',text:'Outriders forward. Test their bridgehead gate and burn their towers.',reinforce:{owner:1,type:'outrider',count:4}},
      {at:85,id:'c15-krag-siege',speaker:'Siege-Master Krag',role:'enemy',text:'Bring up the battering rams. Break open the pass gate.',reinforce:{owner:2,type:'ram',count:2}},
      {at:108,id:'c15-rowan-aid',speaker:'Marshal Rowan',role:'ally',text:'Hold the line, Commander. Fresh knights are riding to reinforce the pass.',reinforce:{owner:5,type:'knight',count:4}},
      {at:175,id:'c15-soliman-volley',speaker:'Emir Soliman',role:'enemy',text:'Sunward marksmen, take the ridge and pin their defenders.',reinforce:{owner:3,type:'marksman',count:4}},
      {at:240,id:'c15-draven-push',minDifficulty:'hard',speaker:'Overlord Draven',role:'enemy',text:'Enough delays. Send heavy knights across the pass.',reinforce:{owner:4,type:'knight',count:4}},
    ]},
  campaign16:{speaker:'Lady Vaelen',intro:'The waterfall splits this canyon in two, Commander. Watch the central stone bridge, the southern bridge, and the shallow northern ford. Coordinate with my Sunward garrison to defeat both rival strongholds.',
    stages:[
      {title:'Command the gorge crossings',text:'Survive for 90 seconds or destroy one of the original enemy watchtowers.',seconds:90,marker:{x:0,z:0},done:(s,q)=>q.elapsed>=90||(q.originalWatchtowers?q.originalWatchtowers.some(id=>!s.get(id)):!s.count(1,'building','tower')),dialogue:'The crossings are contested. Push over the central stone bridge or flank through the shallow northern ford.'},
      {title:'Raze the first river stronghold',text:'Destroy every main base building of either Lord Korr’s citadel or General Syra’s northern hold.',marker:{x:118,z:64},targetOwners:[1,2],done:s=>baseWiped(s,1)||baseWiped(s,2),onDone:s=>{spawnReinforcements(s,{owner:3,type:'marksman',count:4});},dialogue:'One river fortress is leveled. My Sunward marksmen march beside you to clear the valley.'},
      {title:'Claim Waterfall gorge',text:'Destroy all remaining enemy base buildings across the gorge.',marker:{x:118,z:-68},done:allHostileBasesWiped,dialogue:'No hostile stronghold remains in Waterfall gorge. The river crossings are yours.'},
    ],optional:{text:'Finish with Lady Vaelen’s citadel standing.',done:s=>s.count(3,'building','towncenter')>0},
    events:[
      {at:25,id:'c16-korr-taunt',speaker:'Lord Korr',role:'enemy',text:'Ironhold steel holds this gorge. Cross the bridge if you think you can take it.'},
      {at:65,id:'c16-syra-ford',speaker:'General Syra',role:'enemy',text:'Riders, wade through the shallow northern ford and strike their flank.',reinforce:{owner:2,type:'knight',count:3}},
      {at:125,id:'c16-vaelen-push',speaker:'Lady Vaelen',role:'ally',text:'Fresh marksmen are mustering at my citadel. Call the target when you are ready to push.',reinforce:{owner:3,type:'marksman',count:4}},
    ]},
  campaign17:{speaker:'Jarl Torin',intro:'Winter bites hard on Frostfall cliff, Commander. Three enemy forces wait beyond the icy river. Watch both bridges and the shallow northern ford, clear the outer camps, and bring down Jarl Skald’s fortress.',
    stages:[
      {title:'Weather the winter assault',text:'Survive for 100 seconds or clear either forward enemy camp.',seconds:100,marker:{x:-6,z:0},done:(s,q)=>q.elapsed>=100||baseWiped(s,1)||baseWiped(s,2),dialogue:'Their opening assault failed to crack our walls. Counterattack across the river and clear the outer camps.'},
      {title:'Clear the outer siege camps',text:'Destroy every main building in both the Frost Raiders camp and the Iron Siege Camp.',marker:{x:56,z:68},targetOwners:[1,2],done:s=>baseWiped(s,1)&&baseWiped(s,2),onDone:s=>{s.players[0].resources.wood+=400;s.players[0].resources.gold+=350;},dialogue:'Both outer camps are cleared. Now march east and raze Jarl Skald’s fortress.'},
      {title:'End the Frostfall siege',text:'Destroy every main base building of all three rival winter armies.',marker:{x:132,z:2},done:allHostileBasesWiped,dialogue:'All three enemy holds have fallen. Frostfall cliff is secure.'},
    ],optional:{text:'Keep Jarl Torin’s allied fortress standing.',done:s=>s.count(4,'building','towncenter')>0},
    events:[
      {at:24,id:'c17-skald-taunt',speaker:'Jarl Skald',role:'enemy',text:'Huddle behind your walls. Winter and three armies will finish what the snow started.'},
      {at:68,id:'c17-iron-ram',speaker:'Iron Siege-Captain',role:'enemy',text:'Roll the battering rams across the southern bridge.',reinforce:{owner:2,type:'ram',count:2}},
      {at:120,id:'c17-torin-charge',speaker:'Jarl Torin',role:'ally',text:'My household guard is marching to reinforce the central crossing.',reinforce:{owner:4,type:'sentinel',count:4}},
    ]},
  campaign18:{speaker:'Admiral Iven',intro:'Ancient stone temples overlook the coral shallows and delta bridges of Temple lagoon. Seize the central Emerald Temple Shrine with me, cross the waterways, and clear both rival jungle strongholds.',
    stages:[
      {title:'Secure a foothold in the lagoon',text:'Capture the central Emerald Temple Shrine or destroy either rival jungle base to earn 400 Gold.',marker:{x:-6,z:-10},
        done:s=>templeShrineHeld(s)||baseWiped(s,1)||baseWiped(s,2),
        onDone:s=>{s.players[0].resources.gold+=400;},
        dialogue:s=>templeShrineHeld(s)
          ?'We hold the Emerald Temple Shrine and gain 400 Gold.'
          :'The rival base has fallen. We gain 400 Gold. The shrine remains outside our control.'},
      {title:'Raze the first jungle stronghold',text:'Destroy every main base building of either Warlord Kael’s or Warden Arak’s jungle stronghold.',marker:{x:114,z:66},targetOwners:[1,2],done:s=>baseWiped(s,1)||baseWiped(s,2),dialogue:'One jungle stronghold has fallen. Finish the remaining warlord’s base.'},
      {title:'Master of Temple lagoon',text:'Destroy all remaining enemy base buildings across Temple lagoon.',marker:{x:114,z:-68},done:allHostileBasesWiped,dialogue:'Both rival forts have fallen. Temple lagoon is secured from waterfall to reef.'},
    ],optional:{text:'Finish with Admiral Iven’s citadel standing.',done:s=>s.count(3,'building','towncenter')>0},
    events:[
      {at:26,id:'c18-arak-taunt',speaker:'Temple Warden Arak',role:'enemy',text:'The jungle swallows trespassers. These temples will not fall to outsiders.'},
      {at:80,id:'c18-kael-flank',speaker:'Warlord Kael',role:'enemy',text:'Outriders, sweep through the shallow coral ford and raid their villagers.',reinforce:{owner:1,type:'outrider',count:4}},
      {at:135,id:'c18-iven-aid',speaker:'Admiral Iven',role:'ally',text:'Fresh Sunward knights are riding from my citadel to reinforce your push.',reinforce:{owner:3,type:'knight',count:3}},
    ]},
  campaign20:{speaker:'Marshal Elian',intro:'Warden Corvin has fortified the eastern limestone ridge and sealed the valley crossings. Hold our western terrace, gather supplies from the glades, and prepare siege engines to storm his ridge castle.',
    stages:[
      {title:'Hold the western terrace',text:'Protect your town center for 2 minutes 15 seconds and gather 300 supplies while fending off Corvin’s crossing raids.',seconds:VALE_HOLD_SECONDS,
        done:(s,q)=>q.elapsed>=VALE_HOLD_SECONDS&&s.stats.gathered>=VALE_SUPPLIES,
        dialogue:'Our terrace holds and the storehouses are stocked. Lead at least three soldiers across the Limestone Ford to seize the eastern bank.'},
      {title:'Seize the eastern bank',text:'Cross the Limestone Ford with at least three combat soldiers to claim the eastern bank staging ground. Scouts do not count.',marker:valeMuster(LIMESTONE_VALE),
        progress:s=>'Troops on bank: '+Math.min(3,onBank(s))+'/3',done:s=>onBank(s)>=3,
        dialogue:'The eastern bank is ours, and a mangonel is rolling out from our town. Clear Corvin’s toll watchpost, climb the eastern cliff ramp, and bring down his ridge castle.'},
      {title:'Storm Corvin’s ridge castle',text:'Destroy Corvin’s castle and town center. Breach the gate or a wall if you need a way in.',targetOwners:[1],
        done:s=>!s.count(1,'building','keep')&&!s.count(1,'building','towncenter'),
        dialogue:'Corvin’s stronghold lies in rubble and our banners fly over Limestone vale.'},
    ],
    optional:{text:'Finish with at least eight villagers alive.',done:s=>s.count(0,'unit','villager')>=8},
    events:[
      {at:54,id:'c20-first-raid',speaker:'Warden Corvin',role:'enemy',text:'Spearmen, cross the limestone ford and test their western terrace.',reinforce:{owner:1,type:'spearman',count:5}},
      {at:107,id:'c20-second-raid',speaker:'Warden Corvin',role:'enemy',text:'Archers, fire up the slope and keep them off the crossing.',reinforce:{owner:1,type:'archer',count:4}},
      {at:122,id:'c20-hard-ram',minDifficulty:'hard',speaker:'Warden Corvin',role:'enemy',text:'Roll the battering ram over the ford and break their gate.',reinforce:{owner:1,type:'ram',count:1}},
      {at:135,id:'c20-siege-aid',afterStage:1,speaker:'Marshal Elian',role:'ally',text:'A battering ram has arrived at our western town. Advance it behind your frontline toward the ford.',reinforce:{type:'ram',count:1}},
      {at:135,id:'c20-mangonel-aid',afterStage:2,speaker:'Marshal Elian',role:'ally',text:'A mangonel has arrived at our town. Use it to clear Corvin’s ridge defenders before pushing the gate.',reinforce:{type:'catapult',count:1}},
      {at:150,id:'c20-cavalry-aid',afterStage:2,speaker:'Marshal Elian',role:'ally',text:'Two fresh knights ride out from the western terrace to flank Corvin’s toll watchpost.',reinforce:{type:'knight',count:2}},
    ]},
  campaign19:{speaker:'Queen Maren',intro:'Every banner in the frontier meets at Deepwood ravine. You hold the center alongside Dragon Marshal Lin of the Jade Empire and my northern fortress. Three Imperial armies stand beyond the cliff passes. Advance together and break their coalition.',
    stages:[
      {title:'Break the first enemy empire',text:'Cross Deepwood ravine with Queen Maren and Dragon Marshal Lin and destroy every main building of any rival Imperial base.',marker:{x:124,z:0},targetOwners:[1,2,3],done:s=>[1,2,3].some(o=>baseWiped(s,o)),onDone:s=>{spawnReinforcements(s,{owner:4,type:'knight',count:4});spawnReinforcements(s,{owner:5,type:'trebuchet',count:1});},dialogue:'One enemy empire has fallen. Dragon Marshal Lin brings up a trebuchet and my knights advance through the ravine.'},
      {title:'Collapse the coalition',text:'Destroy at least two of the three rival Imperial bases.',marker:{x:118,z:-108},targetOwners:[1,2,3],done:s=>[1,2,3].filter(o=>baseWiped(s,o)).length>=2,dialogue:'Two rival empires are broken. Press on to the last remaining stronghold.'},
      {title:'The grand clash of crowns',text:'Destroy all remaining main base buildings of all three rival Imperial empires across Deepwood ravine.',marker:{x:118,z:108},done:allHostileBasesWiped,dialogue:'All three rival empires have fallen. Deepwood ravine and the great coalition war are won.'},
    ],optional:{text:'Finish with both Queen Maren’s and Dragon Marshal Lin’s capitals still standing.',done:s=>s.count(4,'building','towncenter')>0&&s.count(5,'building','towncenter')>0},
    events:[
      {at:20,id:'c19-malrik-taunt',speaker:'Overlord Malrik',role:'enemy',text:'Three empires against your alliance. Close the central pass and break their line.'},
      {at:65,id:'c19-borin-aid',speaker:'Dragon Marshal Lin',role:'ally',text:'Jade fire lancers are ready, Commander. Signal the target with War Comms and we strike together.',reinforce:{owner:5,type:'firelancer',count:4}},
      {at:115,id:'c19-varek-charge',speaker:'Khan Varek',role:'enemy',text:'Raven cavalry, ride through the northern pass and hit their flank.',reinforce:{owner:2,type:'knight',count:5}},
      {at:165,id:'c19-zafar-siege',minDifficulty:'hard',speaker:'Sultan Zafar',role:'enemy',text:'Bring forward the trebuchets. Break the central bastion.',reinforce:{owner:3,type:'trebuchet',count:2}},
    ]},
};

function initializeStory(sim){
  const script=CAMPAIGN_SCRIPTS[sim.options.mode];if(!script)return;
  if(!sim.options.replay){
    sim.options.campaignSimulation=2;
    if(barracksMissions.has(sim.options.mode))sim.options.completedBarracksOnly=true;
  }
  const q=sim.campaignState={stage:0,stageAt:0,elapsed:0,fish:0,clock:0,finished:false,route:'objectives',history:[{time:0,speaker:script.speaker,text:script.intro}],defenses:sim.owned(1,'building').filter(e=>['wall','gate'].includes(e.type)).map(e=>e.id),optional:false,fired:[],resolved:[],sideQuestDone:false,relic:sim.options.relic||null,sideQuestBaseline:campaignSideQuestBaseline(sim.entities)};
  if(!legacyCampaignReplay(sim))rememberObjectiveBuildings(sim,q,sim.entities);
  if(script.cart){const cart=sim.addUnit('cart',0,script.cart.x,script.cart.z);cart.displayName=script.cart.name;q.cartId=cart.id;}
  if(sim.options.relic)applyCampaignRelic(sim,sim.options.relic);
  sim.campaignCheckpoint=null;
}

function rememberObjectiveBuildings(sim,q,entities){
  const mode=sim.options.mode,buildings=entities.filter(e=>e.hp>0&&e.kind==='building');
  if(mode==='campaign11')q.originalKeep??=buildings.find(e=>e.owner===0&&e.type==='keep')?.id;
  if(mode==='campaign12')q.originalPassDefenses??=buildings.filter(e=>e.owner===0&&['tower','wall','gate'].includes(e.type)).map(e=>e.id);
  if(mode==='campaign16')q.originalWatchtowers??=buildings.filter(e=>e.type==='tower'&&sim.hostile(0,e.owner)).map(e=>e.id);
}

// Most classic markers predate the rebuilt terrain. Bind combat objectives to
// the actual building so adjustments to the map or a defended checkpoint
// cannot leave the player following an old coordinate.
const campaignBuildingTargets={
  campaign20:[null,null,[['keep','towncenter'],1]],
  campaign1:[null,null,['towncenter',1]],campaign2:[null,null,['towncenter',1]],
  campaign5:[null,null,['towncenter',1]],campaign6:[null,null,['towncenter',1]],
  campaign7:[null,['barracks',1],['towncenter',1]],campaign8:[null,['barracks',1],['towncenter',1]],
  campaign9:[null,['barracks',1],['towncenter',1]],campaign10:[null,null,[['keep','towncenter'],1]],
  campaign11:[null,['towncenter',1],['towncenter',1,2]],campaign12:[null,['towncenter',1],['towncenter',2,1]],
  campaign13:[[['barracks','tower'],1],null,['towncenter',2]],campaign14:[['towncenter',1,2],['keep',1,2],['towncenter',1,2]],
};

export function campaignMapMarker(sim,progress=null){
  const q=sim.campaignState,script=CAMPAIGN_SCRIPTS[sim.options.mode];
  if(!q||q.legacy||q.finished||!script)return null;
  const stage=script.stages[Math.min(q.stage,script.stages.length-1)];
  const mode=sim.options.mode;
  if(sim.mission?.actFive&&(q.stage>0||!stage.seconds)){
    const target=baseTarget(sim,stage,progress);
    if(target&&(mode!=='campaign18'||q.stage>0))return target;
  }
  if(mode==='campaign5'&&q.stage===1&&sim.battlefieldLayout>=2){
    for(const id of q.defenses){
      const gate=sim.get(id);
      if(gate?.type==='gate')return {x:gate.x,z:gate.z};
    }
  }
  if(mode==='campaign2'&&q.stage===2&&conquered(sim)){
    // The capital can fall before the player finishes researching Castle Age.
    const home=sim.owned(0,'building','towncenter').find(b=>b.progress>=1);
    return home&&sim.players[0].age<2?{x:home.x,z:home.z}:null;
  }
  if(mode==='campaign20'){
    if(q.stage===1)return valeMuster(sim.options.map);
    if(q.stage===2&&sim.options.valeSettlements===1&&sim.count(1,'building','keep')&&sim.count(1,'building','towncenter')){
      for(const id of q.defenses){
        const gate=sim.get(id);
        if(gate?.displayName==='Corvin’s ridge gate')return {x:gate.x,z:gate.z};
      }
    }
  }
  if(mode==='campaign4'||mode==='campaign18'&&q.stage===0){
    const shrine=sim.candidatesFor('shrine').find(e=>!sim.allied(0,e.owner));
    if(shrine)return {x:shrine.x,z:shrine.z};
  }
  const target=campaignBuildingTargets[mode]?.[q.stage];
  if(target){
    const [types,...owners]=target;
    for(const type of Array.isArray(types)?types:[types])for(const owner of owners){
      if(mode==='campaign14'&&type==='keep'&&!sim.count(owner,'building','towncenter'))continue;
      if(type==='barracks'&&barracksMissions.has(mode)){
        const barracks=rivalBarracks(sim),target=barracks[0];
        if(progress)progress.text='Rival barracks remaining: '+barracks.length;
        return target?{x:target.x,z:target.z}:null;
      }
      const building=sim.owned(owner,'building',type)[0];
      if(building)return {x:building.x,z:building.z};
    }
  }
  return stage.marker||null;
}

export function campaignObjective(sim){
  const q=sim.campaignState,script=CAMPAIGN_SCRIPTS[sim.options.mode];
  if(!q||q.legacy||q.finished||!script)return null;
  const sq=CAMPAIGN_SIDE_QUESTS[sim.options.mode]||null;
  const boss=CAMPAIGN_BOSSES[sim.options.mode]||null;
  const stage=script.stages[Math.min(q.stage,script.stages.length-1)];
  const progress={text:''},marker=campaignMapMarker(sim,progress);
  let progressText=progress.text;
  if(sim.mission?.survival&&sim.wave>0)progressText='Attackers still alive: '+sim.count(1,'unit');
  if(stage.progress)progressText=stage.progress(sim);
  if(sim.options.mode==='campaign2'){
    const cart=sim.get(q.cartId);
    const health=cart?'Caravan: '+Math.ceil(100*cart.hp/cart.maxHp)+'%':'';
    if(q.stage===2){
      const ready=sim.players[0].age>=2;
      progressText=ready?'Castle Age reached':'Reach Castle Age';
      if(conquered(sim))progressText='Capital fallen · '+progressText;
    }
    progressText=[progressText,health].filter(Boolean).join(' · ');
  }
  if(sim.options.mode==='campaign12'&&q.stage===2&&sim.count(1,'building','towncenter')){
    progressText='The central fortress has rebuilt its town center.';
  }
  if(q.stage===2&&(sim.options.mode==='campaign10'||sim.options.mode==='campaign20')){
    const keep=sim.count(1,'building','keep'),capital=sim.count(1,'building','towncenter');
    progressText='Castle: '+(keep?'standing':'fallen')+' · Town center: '+(capital?'standing':'fallen');
  }
  if(sim.options.mode==='campaign20'&&q.stage===0){
    progressText=`Supplies gathered: ${Math.min(VALE_SUPPLIES,Math.floor(sim.stats.gathered))}/${VALE_SUPPLIES}`;
  }
  return {...stage,marker,progressText,index:q.stage,total:script.stages.length,optional:script.optional.text,cart:q.cartId?sim.get(q.cartId):null,fish:q.fish,elapsed:q.elapsed||0,sideQuest:sq?{id:sq.id,title:sq.title,text:sq.text,rewardText:sq.rewardText,done:!!q.sideQuestDone}:null,boss};
}

function captureCheckpoint(sim,campaignState){
  sim._capturingCheckpoint=true;
  try{
    const full=sim.serialize();
    delete full.campaignCheckpoint;
    return copy({...full,campaignState,checkpointTag:true});
  }finally{
    sim._capturingCheckpoint=false;
  }
}

function migrateCampaignOpening(sim,data,checkpoint){
  const state=sim.campaignState;
  if(state.sideQuestBaseline)return;

  // Use an opening snapshot when possible. Later checkpoints already include player construction.
  const opening=data.time===0?data.entities:checkpoint?.time===0?checkpoint.entities:
    new sim.constructor({...data.options,replay:true,simulationRules:0}).entities;
  state.sideQuestBaseline=campaignSideQuestBaseline(opening);
  if((state.relic??sim.options.relic)!=='iron-vanguard')return;

  const startingUnits=new Map(opening.filter(ironVanguardUnit).map(e=>[e.id,e.type]));
  for(const unit of sim.owned(0,'unit')){
    if(!ironVanguardUnit(unit)||startingUnits.get(unit.id)!==unit.type||unit.relicHpMult)continue;
    unit.relicHpMult=1.12;
    const maxHp=Math.round(sim.maxHP(unit));
    unit.hp=Math.min(maxHp,unit.hp+Math.max(0,maxHp-unit.maxHp));
    unit.maxHp=maxHp;
  }
}

export function installCampaigns(Simulation){
  const p=Simulation.prototype,initialize=p.initialize,tick=p.tick,end=p.end,emit=p.emit,serialize=p.serialize,restore=Simulation.restore;
  // AI turns can fall between a fatal hit and the half-second objective check.
  // Only a missing capital is checked here. Surviving Act V bases may rebuild.
  p.campaignDefeatPending=function(owner){
    const q=this.campaignState;
    if(!q||q.legacy||q.finished||!(this.options.campaignSimulation>=2)||!this.hostile(0,owner))return false;
    if(this.mission?.actFive)return baseWiped(this,owner);
    const mode=this.options.mode,script=CAMPAIGN_SCRIPTS[mode];
    if(script.alternativeConquest)return conquered(this);
    const target=campaignBuildingTargets[mode]?.[q.stage];
    if(!target||!target.includes(owner))return false;
    const types=target[0];
    if(!(Array.isArray(types)?types.includes('towncenter'):types==='towncenter'))return false;
    return script.stages[q.stage].done(this,q);
  };
  p.initialize=function(){
    initialize.call(this);
    if(this.mission)applyCampaignScenario(this);
    initializeStory(this);
    if(this.battlefieldLayout>=1){
      openStartingGateLanes(this);
      clearStartingDeposits(this);
      finishStartingWoodlines(this);
      ensureStartingSupplies(this);
      clearStartingUnitPositions(this);
      this.updateFog();
    }
    if(this.campaignState)this.campaignCheckpoint=captureCheckpoint(this,this.campaignState);
  };
  p.emit=function(type,data={}){if(type==='gathered'&&data.owner===0&&data.source==='fishingboat'&&this.campaignState&&!this.campaignState.legacy)this.campaignState.fish+=data.amount;emit.call(this,type,data);};
  p.end=function(won,reason){if(won&&this.campaignState&&!this.campaignState.legacy&&!this.campaignState.finished)return;end.call(this,won,reason);};
  p.tick=function(dt){tick.call(this,dt);const q=this.campaignState,script=CAMPAIGN_SCRIPTS[this.options.mode];if(!q||!script||q.finished||this.ended)return;
    const revisedRules=!legacyCampaignReplay(this);
    if(q.legacy){
      if(revisedRules&&this.mission?.survival&&this.time>=(this.campaignAttackAt??0)){
        this.campaignAttackAt=this.time+.5;
        tickCampaignAttacks(this);
      }
      return;
    }
    // Stages that ask the player to hold out need a clock. Older saves have no
    // stage start, so they begin counting from the moment they are loaded
    // rather than instantly completing a timed objective. The elapsed time is
    // updated every tick so the HUD and the objective never show a stale value.
    if(q.stageAt===undefined)q.stageAt=this.time;
    q.elapsed=Math.max(0,this.time-q.stageAt);
    q.clock=(q.clock||0)+dt;if(q.clock<.5)return;q.clock=0;
    if(revisedRules)tickCampaignAttacks(this);
    q.fired??=[];q.resolved??=[];
    // Track the optional objective continuously so later events can branch on
    // how the mission is actually going, not only on the final medal.
    q.optionalMet=!!script.optional?.done(this,q);
    const sideQuest=CAMPAIGN_SIDE_QUESTS[this.options.mode];
    if(sideQuest&&!q.sideQuestDone&&campaignSideQuestDone(this,sideQuest)){
      q.sideQuestDone=true;
      sideQuest.reward(this,spawnReinforcements);
      q.history.push({time:this.time,speaker:script.speaker,text:`Side objective completed (${sideQuest.title}): ${sideQuest.rewardText}.`});
      this.emit('campaign-sidequest',{id:sideQuest.id,speaker:script.speaker,title:sideQuest.title,rewardText:sideQuest.rewardText});
    }
    for(const event of script.events||[]){
      if(q.resolved.includes(event.id)||this.time<event.at)continue;
      if(event.minDifficulty&&!meetsDifficulty(this,event.minDifficulty))continue;
      if(revisedRules&&event.afterStage&&q.stage<event.afterStage)continue;
      // A resolved event is never re-evaluated; only an executed one is
      // recorded as fired, so tests and the HUD can tell a skipped branch from
      // a branch that actually happened.
      if(event.when&&!event.when(this,q)){q.resolved.push(event.id);continue;}
      if(event.reinforce){
        const owner=event.reinforce.owner??0;
        if(revisedRules&&this.players[owner]?.defeated){q.resolved.push(event.id);continue;}
        if(revisedRules&&this.time<(q.reinforceRetry?.[event.id]??0))continue;
        if(!spawnReinforcements(this,event.reinforce)&&revisedRules){
          (q.reinforceRetry??={})[event.id]=this.time+5;
          continue;
        }
        if(q.reinforceRetry)delete q.reinforceRetry[event.id];
      }
      q.resolved.push(event.id);
      q.fired.push(event.id);
      q.history.push({time:this.time,speaker:event.speaker||script.speaker,text:event.text});
      const isEnemy=event.role==='enemy'||(!!event.reinforce&&(event.reinforce.owner??0)!==0&&!this.allied(0,event.reinforce.owner));
      this.emit('campaign-event',{id:event.id,speaker:event.speaker||script.speaker,role:event.role||(isEnemy?'enemy':'ally'),text:event.text,enemy:isEnemy});
    }
    if(q.cartId&&!this.get(q.cartId)){end.call(this,false,'The supply caravan was lost. Restore a checkpoint or begin the escort again.');return;}
    // Act V total-war elimination: each enemy warlord only falls when ALL of their base structures
    // are wiped out (walls/gates/farms then collapse cleanly). Reveal last <=4 structures so no stray
    // building ever hides in fog!
    if(this.mission?.actFive){
      for(let owner=1;owner<this.players.length;owner++){
        const pl=this.players[owner];
        if(!pl||pl.defeated||!this.hostile(0,owner))continue;
        const structs=baseStructures(this,owner);
        if(structs.length===0){
          pl.defeated=true;
          for(const e of this.entities){
            if(e.hp>0&&e.owner===owner&&(e.kind==='building'||e.kind==='unit')){
              e.hp=0;
              if(e.queue)e.queue=[];
              if(e.garrison)e.garrison=[];
              if(e.passengers)e.passengers=[];
              e.order=null;
              if(e.orders)e.orders=[];
              this.emit('death',{entity:e});
            }
          }
          this.revision++;
          this.emit('kingdom-defeated',{owner,name:pl.name,reason:'Base destroyed'});
          this.updateFog();
        }else if(structs.length<=4){
          for(const b of structs){
            const c=this.cell(b.x,b.z);
            for(let dz=-4;dz<=4;dz++)for(let dx=-4;dx<=4;dx++){
              const gx=c.x+dx,gz=c.z+dz;
              if(gx>=0&&gz>=0&&gx<this.gridSize&&gz<this.gridSize){
                const idx=gz*this.gridSize+gx;
                this.explored[idx]=1;this.visible[idx]=1;
              }
            }
          }
        }
      }
    }
    if(script.alternativeConquest&&conquered(this)){q.route='conquest';q.stage=script.stages.length;q.finished=true;q.optional=false;end.call(this,true,'The rival capital has fallen. The valley is secured by conquest.');return;}
    const stage=script.stages[q.stage];if(!stage?.done(this,q))return;
    const dialogue=typeof stage.dialogue==='function'?stage.dialogue(this,q):stage.dialogue;
    stage.onDone?.(this,q);
    q.history.push({time:this.time,speaker:script.speaker,text:dialogue});q.stage++;q.stageAt=this.time;q.elapsed=0;this.emit('campaign-stage',{speaker:script.speaker,title:stage.title,text:dialogue,stage:q.stage,total:script.stages.length});
    if(q.stage>=script.stages.length){q.finished=true;q.optional=!!script.optional.done(this,q);end.call(this,true,dialogue);return;}
    this.campaignCheckpoint=captureCheckpoint(this,q);this.emit('campaign-checkpoint',{stage:q.stage});
  };
  p.serialize=function(options){
    const save=serialize.call(this,options);
    if(this._capturingCheckpoint)return {...save,campaignState:this.campaignState||null};
    const checkpoint=this.campaignCheckpoint;
    let campaignCheckpoint=checkpoint||null;
    // The opening checkpoint and current save usually share the same cliffs.
    // Keep both copies only when a mission has since changed the terrain.
    if(checkpoint?.barriers?.length&&checkpoint.barriers.length===save.barriers.length&&
      JSON.stringify(checkpoint.barriers)===JSON.stringify(save.barriers)){
      const {barriers,...rest}=checkpoint;
      campaignCheckpoint={...rest,sharedBarriers:true};
    }
    return {...save,campaignState:this.campaignState||null,campaignCheckpoint};
  };
  Simulation.restore=function(data){
    const sim=restore.call(this,data);
    sim.campaignState=data.campaignState?copy(data.campaignState):sim.mission?{legacy:true}:null;
    const checkpoint=data.campaignCheckpoint;
    if(checkpoint?.sharedBarriers){
      const {sharedBarriers,...rest}=checkpoint;
      sim.campaignCheckpoint=copy({...rest,barriers:data.barriers||[]});
    }else sim.campaignCheckpoint=checkpoint?copy(checkpoint):data.checkpointTag?copy(data):null;
    if(sim.campaignState&&!sim.campaignState.legacy&&!sim.options.replay){
      sim.options.campaignSimulation=2;
      if(barracksMissions.has(sim.options.mode))sim.options.completedBarracksOnly=true;
      const startingCheckpoint=sim.campaignCheckpoint;
      migrateCampaignOpening(sim,data,startingCheckpoint);
      if(startingCheckpoint?.campaignState?.stage===0)rememberObjectiveBuildings(sim,sim.campaignState,startingCheckpoint.entities);
    }
    return sim;
  };
}
