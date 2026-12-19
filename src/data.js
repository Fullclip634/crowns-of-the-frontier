import {LIMESTONE_VALE,isLimestoneVale,VALE_SIZE} from './limestone-vale.js';
import {UNIT_UPGRADE_ICONS,UNIT_UPGRADE_TECH_DEFS} from './unit-upgrades.js';
export const WORLD = 160;
export const AGES = ['Frontier Age', 'Feudal Age', 'Castle Age', 'Imperial Age'];
export const RESOURCE = { food: 'Food', wood: 'Wood', gold: 'Gold', stone: 'Stone' };
export const RELEASE='2.6.1 - Fieldcraft and controls';
export const MAPS={highlands:{name:'Emerald highlands',desc:'Balanced forests, open fields, and wide battlefields.'},valley:{name:'The river crossing',desc:'A winding river divides the frontier. Fight for the central bridge.'},desert:{name:'Sunlit meadows',desc:'Open green meadows and scattered woodland clearings.'},winter:{name:'Winterwood',desc:'A snow-covered frontier with abundant northern forests.'},canyon:{name:'The iron frontier',desc:'Green foothills and exposed rock surround valuable central mines.'},rivers:{name:'Twin rivers',desc:'Two waterways and two bridges create a dangerous central corridor.'},
  arid:{name:'The amber wastes',desc:'Baked dunes and ochre mesas rich in gold and stone, where high ground decides every raid.'},
  tundra:{name:'Frostmarch',desc:'A frozen frontier of deep snow, northern pines, and exposed ridges with long sight lines.'},
  volcanic:{name:'The cinder reach',desc:'Black basalt, ash fields, and jagged cliffs. Rich ore sits behind terrain that punishes careless approaches.'},
  highland:{name:'The shattered crown',desc:'High stone plateaus and rugged slopes where holding elevation decides the fight.'},
  woodland:{name:'The deepwood',desc:'Dense old-growth forest with abundant wood and short sight lines. Ambush country.'},
  riverland:{name:'Willow vale',desc:'A lush river valley with abundant wild forage, soft ground, and gentle slopes.'},
  archipelago:{name:'The sundered isles',desc:'Broken coastal shelves linked by bridges, sandy inlets, fish-rich shallows, and high ground.'},
  ironpass:{name:'Iron pass',desc:'Steep stone cliffs divide the valley into three narrow mountain passes. Seal the gaps with gates and hold the high ground.'},
  blackwood:{name:'Blackwood',desc:'Dense ancient forest belts separate each clearing behind narrow woodland trails. Wall the corridors early to secure your economy.'},
  timbervale:{name:'Timbervale glades',desc:'Sunlit meadow clearings ringed by dense forests and granite bluffs. Seal three narrow woodland gaps with short walls to fortify your territory.'},
  bastion:{name:'Citadel arena',desc:'Every kingdom starts enclosed behind walls and gatehouses. Prepare siege engines before assaulting a fortified base.'},
  ironring:{name:'Ring of iron',desc:'Four mountain chains enclose a gold-rich central highland basin with four narrow passes.'},
  sunderedpass:{name:'Sundered pass',desc:'A north-to-south granite ridge divides west from east across three narrow mountain passes and sheltered valleys.'},
  oakhold:{name:'Oakhold glades',desc:'Woodland clearings and mossy crags linked by narrow forest trails that favor early walling.'},
  threecrowns:{name:'Three crowns crossing',desc:'Twin rivers spanned by stone bridges divide the basin while cliff ridges anchor the flanks.'},
  emberroad:{name:'The ember road',desc:'Volcanic basalt ridges funnel armies through a central ash pass and flanking gorges rich in gold and stone.'},
  frostvale:{name:'Frostmarch vale',desc:'Snow-clad alpine basins sheltered by icy peaks and spruce belts open onto a frozen crossroads.'},
  waterfallgorge:{name:'Waterfall gorge',desc:'A two-tier cliff waterfall feeds a canyon river crossed by an arched stone bridge, a southern bridge, and a shallow northern ford.'},
  frostfallsiege:{name:'Frostfall siege',desc:'Snow-capped cliffs and a rushing waterfall overlook an icy river crossed by two bridges and a shallow northern ford.'},
  deepwoodravine:{name:'Deepwood ravine',desc:'An ancient woodland gorge divided by cliff walls and three contested passes.'},
  templelagoon:{name:'Temple lagoon',desc:'A jungle waterfall, coral shallows, banyan and palm groves, and stepped stone temples across river delta bridges.'},
  ironfall:{name:'Ironfall pass',desc:'A cliff-locked mountain sanctuary behind a single narrow waterfall pass, built for defensive stands against outer armies.'}};
export const ICONS = {food:'◒',wood:'♣',gold:'◆',stone:'⬟',pop:'♟',villager:'♟',scout:'♞',spearman:'⚑',archer:'➶',skirmisher:'⚐',swordsman:'⚔',knight:'♞',ram:'▰',catapult:'☄',monk:'✚',towncenter:'♜',house:'⌂',farm:'▤',mill:'✣',camp:'♣',mine:'⬟',barracks:'⚔',range:'➶',stable:'♞',workshop:'⚙',tower:'♜',bombard:'♖',keep:'♜',wall:'▥',gate:'⋂',market:'⚖',blacksmith:'⚒',monastery:'✚',wonder:'♛',age:'✧',economy:'♣',attack:'⚔',armor:'⬟',ranged:'➶',fortification:'♜',fortifiedWall:'▦',husbandry:'♞',sanctuary:'✚',wheelbarrow:'▤',conscription:'⚔',arrowslits:'♜'};
export const UNITS = {
  villager:{name:'Villager',desc:'Builds, repairs, farms, and gathers every land resource.',cost:{food:50},hp:55,damage:3,range:1.9,speed:4.1,time:12,age:0,at:['towncenter'],role:'worker',vision:15},
  scout:{name:'Scout',desc:'Fast reconnaissance. Reveals a wide area; weak in battle.',cost:{food:70},hp:85,damage:5,range:2,speed:7.5,time:16,age:0,at:['towncenter','stable'],role:'cavalry',vision:24},
  spearman:{name:'Spearman',desc:'Cheap defensive infantry. Deals triple damage to cavalry.',cost:{food:60,wood:25},hp:105,damage:10,range:2.5,speed:3.6,time:17,age:0,at:['barracks'],role:'spear',vision:15},
  archer:{name:'Archer',desc:'Ranged infantry. Counters spearmen; vulnerable to cavalry and skirmishers.',cost:{wood:50,gold:25},hp:65,damage:9,range:11,speed:3.7,time:18,age:1,at:['range'],role:'ranged',vision:17},
  skirmisher:{name:'Skirmisher',desc:'Cheap javelin counter trained without gold. High armor and bonus damage against ranged units; vulnerable to cavalry and men-at-arms.',model:'spearman',cost:{food:35,wood:45},hp:70,damage:7,armor:3,antiRanged:2.2,range:9.5,speed:3.75,time:16,age:1,at:['range'],role:'ranged',vision:17,cooldown:1.5},
  swordsman:{name:'Man-at-arms',desc:'Armored frontline infantry. Strong in melee against spearmen and skirmishers; vulnerable to archers and heavy cavalry.',cost:{food:75,gold:30},hp:145,damage:16,armor:3,range:2,speed:3.2,time:22,age:1,at:['barracks'],role:'infantry',vision:15},
  knight:{name:'Knight',desc:'Heavy cavalry. Devastates archers and skirmishers; beware of spearmen.',cost:{food:110,gold:65},hp:215,damage:24,armor:3,range:2.4,speed:6.2,time:29,age:2,at:['stable'],role:'cavalry',vision:18},
  ram:{name:'Battering ram',desc:'Slow, armored siege. Crushing damage to buildings. Villagers repair it using wood and gold.',cost:{wood:170,gold:50},hp:440,damage:38,armor:8,range:3.1,speed:2.5,time:32,age:2,at:['workshop'],role:'siege',vision:14},
  catapult:{name:'Mangonel',desc:'Castle Age splash siege. Hurls heavy boulders that smash packed archers, infantry, and outer defenses. Protect it from cavalry.',cost:{wood:195,gold:125},hp:170,damage:42,armor:1,range:19,speed:2.35,time:34,age:2,at:['workshop'],role:'siege',vision:22,cooldown:3.8,splashRadius:4},
  monk:{name:'Healer',desc:'Heals living allies, converts hostile soldiers and workers (not heroes, sovereigns, siege, or ships), and carries Sacred Relics to your Monastery.',cost:{gold:90},hp:65,damage:0,range:10,speed:3.1,time:25,age:2,at:['monastery'],role:'healer',vision:18},
  king:{name:'Sovereign',desc:'Your irreplaceable ruler in Regicide battles. Protect the sovereign at all costs.',cost:{},hp:360,damage:15,armor:4,range:2,speed:4.2,time:0,age:2,at:[],role:'infantry',vision:20},
};
export const BUILDINGS = {
  towncenter:{name:'Town center',desc:'The heart of your settlement. Trains villagers, scouts, and heroes, advances ages, garrisons up to 15 units, and receives all resources.',cost:{wood:300,stone:200},hp:2600,r:5,time:90,age:0,cap:15,drop:['food','wood','gold','stone'],damage:13,range:16,volley:2,reload:1.2},
  house:{name:'House',desc:'Adds 10 population capacity.',cost:{wood:55},hp:450,r:2.3,time:18,age:0,cap:10},
  farm:{name:'Farm',desc:'Renewable food source. Assign a villager to harvest.',cost:{wood:65},hp:250,r:3,time:12,age:0,resource:'food'},
  mill:{name:'Mill',desc:'Nearby food drop-off. Reduces walking time for farmers and foragers.',cost:{wood:90},hp:550,r:2.5,time:22,age:0,drop:['food']},
  camp:{name:'Lumber camp',desc:'A wood drop-off near forests.',cost:{wood:80},hp:450,r:2.2,time:18,age:0,drop:['wood']},
  mine:{name:'Mining camp',desc:'A drop-off point for gold and stone.',cost:{wood:85},hp:500,r:2.2,time:20,age:0,drop:['gold','stone']},
  barracks:{name:'Barracks',desc:'Trains spearmen, men-at-arms, and unique infantry, and researches infantry promotions.',cost:{wood:150},hp:1050,r:3.5,time:30,age:0},
  range:{name:'Archery range',desc:'Trains archers, skirmishers, and unique ranged units, and researches archery promotions.',cost:{wood:175},hp:950,r:3.5,time:32,age:1},
  stable:{name:'Stable',desc:'Trains scouts, knights, and unique cavalry, and researches cavalry upgrades.',cost:{wood:180},hp:1100,r:3.5,time:32,age:1},
  workshop:{name:'Siege workshop',desc:'Builds battering rams, mangonels, and giant trebuchets.',cost:{wood:220,gold:100},hp:1200,r:3.8,time:40,age:2},
  blacksmith:{name:'Blacksmith',desc:'Researches weapons, armor, and ranged upgrades.',cost:{wood:160},hp:900,r:2.8,time:30,age:1},
  market:{name:'Market',desc:'Buy or sell resources for gold, train Trade Carts for gold routes, and research economic upgrades.',cost:{wood:180},hp:900,r:3.4,time:32,age:1},
  tower:{name:'Watchtower',desc:'Automatically fires on enemies and provides wide vision.',cost:{wood:90,stone:130},hp:1400,r:2,time:35,age:1,damage:18,range:20,vision:27,volley:3,reload:1.1},
  bombard:{name:'Bombard tower',desc:'Imperial cannon bastion. Fires armor-piercing cannonballs with heavy bonus damage against siege engines.',cost:{stone:240,gold:140,wood:80},hp:2400,r:2.3,time:52,age:3,damage:78,penetration:5,siegeBonus:1.6,range:22,vision:29,volley:1,reload:3.2,splashRadius:2.4},
  keep:{name:'Castle',desc:'Fortified stronghold with heavy arrow fire, garrison space for 15 units, hero summoning, and 20 population capacity.',cost:{stone:550,wood:160},hp:4000,r:4.8,time:120,age:2,damage:35,range:23,cap:20,vision:30,volley:5,reload:1},
  wall:{name:'Stone wall',desc:'Blocks ground movement and connects automatically. Palisade (8 Wood, 400 HP) in Frontier & Feudal Ages, Stone (22 Stone, 1,400 HP) in Castle Age, and Fortified (4,000 HP, +4 armor) after research. Shift-drag walls for L-turns.',cost:{stone:22},hp:1400,r:1.5,time:9,age:0},
  gate:{name:'Gatehouse',desc:'Friendly units pass unless locked; enemies are blocked. Palisade gate (35 Wood, 550 HP) in Frontier & Feudal Ages, Stone (1,600 HP) in Castle Age, and Fortified (4,000 HP, +4 armor) after research. Press R to rotate or snap onto existing walls.',cost:{stone:90,wood:30},hp:1600,r:2.5,time:24,age:0},
  monastery:{name:'Monastery',desc:'Trains healers to mend allies and convert enemies, and houses up to 5 Sacred Relics for passive gold.',cost:{wood:200,gold:80},hp:1100,r:3.4,time:35,age:2},
  wonder:{name:'Grand monument',desc:'Imperial monument granting a kingdom-wide bonus while standing. In Monument race mode, defend it for 4 minutes to win.',cost:{wood:900,gold:900,stone:900},hp:5000,r:5.5,time:270,age:3},
};
export const TECHS = {
  economy:{name:'Efficient tools',desc:'+25% gathering speed per level.',at:['towncenter','market','mill','camp','mine'],cost:{food:120,wood:80},max:3,age:0,time:28},
  wheelbarrow:{name:'Wheelbarrow',desc:'Villagers move 15% faster and carry +35% more resources per trip.',at:['towncenter','mill'],cost:{food:175,wood:100},max:1,age:2,time:36},
  attack:{name:'Forged weapons',desc:'+20% melee attack per level.',at:['blacksmith'],cost:{food:130,gold:100},max:3,age:1,time:32},
  armor:{name:'Tempered armor',desc:'+2 armor and +15% maximum health per level.',at:['blacksmith'],cost:{food:100,gold:130},max:3,age:1,time:32},
  ranged:{name:'Bodkin arrows',desc:'+20% attack and +1 range per level for land ranged units.',at:['blacksmith','range'],cost:{wood:120,gold:110},max:3,age:1,time:32},
  fortification:{name:'Masonry',desc:'+30% building health and +15% building attack per level.',at:['towncenter','keep'],cost:{wood:100,stone:150},max:3,age:1,time:35},
  fortifiedWall:{name:'Fortified walls',desc:'Reinforces existing and future stone walls and gatehouses to 4,000 base health and +4 armor.',at:['towncenter','keep'],cost:{wood:150,stone:400,gold:250},max:1,age:3,time:55},
  arrowslits:{name:'Keep emplacements',desc:'Watchtowers, Castles, and Bombard towers gain +2 firing range and +20% attack speed.',at:['keep','towncenter'],cost:{wood:200,stone:250,gold:150},max:1,age:3,time:42},
  conscription:{name:'Conscription',desc:'Barracks, archery ranges, stables, workshops, castles, monasteries, and harbors train units 25% faster.',at:['keep','towncenter'],cost:{food:220,gold:220},max:1,age:3,time:42},
  husbandry:{name:'Husbandry',desc:'+20% cavalry movement speed.',at:['stable'],cost:{food:180,gold:80},max:1,age:1,time:30},
  sanctuary:{name:'Sanctuary',desc:'Healers move 25% faster, restore 40% more health, and convert enemies 20% faster.',at:['monastery'],cost:{gold:180,food:120},max:1,age:2,time:35},
};
export const AGE_COSTS = [{food:350,gold:150},{food:650,gold:350},{food:1000,gold:650}];
export function classicOpponentFaction(faction){
  return faction==='raven'?'sun':faction==='iron'?'alder':faction==='jade'?'iron':'raven';
}

export const FACTIONS = {
  alder:{name:'The Alder Kingdom',motto:'Steadfast. Unbroken.',desc:'A resilient kingdom of stone and steel. Buildings have 20% more health; infantry and spearmen have 15% more health.',color:0x397f8c,bonus:'Fortified buildings · Hardy infantry',buildingHP:1.2,infantryHP:1.15,gather:1,cavalry:1,cost:1},
  sun:{name:'The Sunward Sultanate',motto:'Prosperity is power.',desc:'Master merchants of the sunlit frontier. Villagers gather 18% faster; buildings cost 10% less.',color:0xd4a24e,bonus:'Swift economy · Efficient construction',buildingHP:1,infantryHP:1,gather:1.18,cavalry:1,cost:.9},
  raven:{name:'The Raven Clans',motto:'Ride beyond the horizon.',desc:'Restless riders of the northern highlands. Cavalry move 15% faster and deal 20% more damage.',color:0x9a687d,bonus:'Strong cavalry · Fast riders',buildingHP:1,infantryHP:1,gather:1,cavalry:1.2,cost:1},
  iron:{name:'The Ironhold Vanguard',motto:'Forge and thunder.',desc:'Mountain engineers and siege masters. Mine gold and stone 20% faster; siege engines have 20% more health and cost 15% less.',color:0xc4603e,bonus:'Master miners · Armored siege',buildingHP:1,infantryHP:1,gather:1,mineGather:1.2,cavalry:1,cost:1,siegeHP:1.2,siegeCost:.85},
  jade:{name:'The Jade Empire',motto:'Discipline in jade. Thunder in fire.',desc:'Disciplined eastern dynasty of repeating crossbows and gunpowder lancers. Ranged units fire 15% faster; buildings rise 15% faster.',color:0x229972,bonus:'Rapid volleys · Swift construction',buildingHP:1,infantryHP:1,gather:1,cavalry:1,rangedRate:1.15,cost:1},
};
export const DIFFICULTIES = {
  story:{name:'Explorer',desc:'Room to learn. Slow raids and a forgiving opponent.',attack:220,ai:1.6,wave:.65},
  normal:{name:'Commander',desc:'An active opponent. Balance economy and defense.',attack:150,ai:1,wave:1},
  hard:{name:'Conqueror',desc:'Earlier raids, stronger armies, sustained pressure.',attack:95,ai:.72,wave:1.35},
  brutal:{name:'Legendary',desc:'Rapid expansion and coordinated assaults. Every decision counts.',attack:65,ai:.48,wave:1.75},
};
export const MODES = [
  {id:'tutorial',name:'First light',label:'LEARN TO RULE',desc:'Found your first settlement. A guided introduction to gathering, building, and command.',tag:'Tutorial',objective:'Complete the five settlement lessons.',time:'10–15 min'},
  {id:'skirmish',name:'Clash of crowns',label:'CONQUEST',desc:'Build an empire from a humble frontier village. Destroy every enemy town center to win.',tag:'Skirmish',objective:'Destroy the rival town center.',time:'20–40 min'},
  {id:'regicide',name:'Crownfall',label:'PROTECT THE SOVEREIGN',desc:'Every kingdom has a weakness. Defend your sovereign and hunt the enemy ruler in a Castle Age battle.',tag:'Regicide',objective:'Defeat the rival sovereign. Keep your own ruler alive.',time:'15–30 min'},
  {id:'survival',name:'The last bastion',label:'HOLD THE LINE',desc:'The warbands are coming. Fortify your town and survive ten increasingly dangerous waves.',tag:'Survival',objective:'Survive 10 waves and eliminate their soldiers.',time:'18–25 min'},
  {id:'endless',name:'Citadel siege',label:'ENDLESS DEFENSE',desc:'Command a fortified Castle Age citadel against escalating assault waves and a Warlord Boss every 5th wave.',tag:'Endless',objective:'Defend your town center for as many waves as possible.',time:'Endless'},
  {id:'dominion',name:'The sacred valley',label:'CONTROL THE FRONTIER',desc:'Capture the three ancient shrines with a land army. Hold all three for three minutes.',tag:'Dominion',objective:'Hold all 3 shrines for 180 seconds, or destroy the rival town center.',time:'20–35 min'},
  {id:'wonder',name:'An empire eternal',label:'LEAVE A LEGACY',desc:'Reach the Imperial Age, raise a grand monument, and defend it for four minutes.',tag:'Monument race',objective:'Defend a completed grand monument for 240 seconds, or conquer the rival.',time:'25–45 min'},
  {id:'sandbox',name:'A quiet kingdom',label:'BUILD WITHOUT PRESSURE',desc:'Shape a peaceful realm with abundant supplies. Experiment freely with units, buildings, and technologies.',tag:'Sandbox',objective:'Build and explore at your own pace. No enemy attacks.',time:'At your pace'},
];
export const MISSIONS = [
  {id:'campaign1',chapter:'I',name:'A foothold in the wild',desc:'Scouts have found fertile land beyond the old border. Grow your village, field six soldiers, and break the raider outpost.',objective:'Gather 250 resources, build a third house, field 6 soldiers, and destroy the rival town center.',age:0,enemies:3,seed:4301,worldSize:320},
  {id:'campaign2',chapter:'II',name:'The broken crossing',desc:'An enemy garrison controls the river bridge. Protect your supply caravan, secure the far bank, and break the rival settlement.',objective:'Escort the supply caravan safely across the crossing and destroy the rival town center.',age:1,enemies:9,seed:4302,map:'valley',worldSize:320},
  {id:'campaign3',chapter:'III',name:'A crown of stone',desc:'A border fortress faces a gathering storm. Build a castle and survive eight assaults from the enemy warbands.',objective:'Build a castle and survive 8 waves.',age:2,enemies:0,seed:4303,survival:true,waves:8,worldSize:320},
  {id:'campaign4',chapter:'IV',name:'Keepers of the valley',desc:'Three forgotten shrines unite the valley. Capture them before the rival kingdom claims their power.',objective:'Hold all shrines for 180 seconds, or conquer the enemy.',age:2,enemies:15,seed:4304,dominion:true,worldSize:320},
  {id:'campaign5',chapter:'V',name:'The final siege',desc:'The enemy capital stands behind walls and towers. Bring siege engines, break the gates, and end the northern campaign.',objective:'Destroy the fortified enemy capital.',age:3,enemies:22,seed:4305,fortress:true,worldSize:320},
];
export function seededRandom(seed){let s=seed>>>0;const rng=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};Object.defineProperty(rng,'state',{get:()=>s,set:value=>{s=value>>>0;}});return rng;}
export function formatTime(t){return `${Math.floor(t/60).toString().padStart(2,'0')}:${Math.floor(t%60).toString().padStart(2,'0')}`;}
export function costText(cost){return Object.entries(cost).map(([r,n])=>`${Math.ceil(n)} ${r[0].toUpperCase()+r.slice(1)}`).join(' · ');}
export function availableTo(definition,faction){return !!definition&&(!definition.faction||definition.faction===faction);}

Object.assign(UNITS,{
  sentinel:{name:'Alder sentinel',desc:'Alder unique heavy infantry. Durable against arrows; slow and vulnerable to concentrated siege.',faction:'alder',model:'swordsman',cost:{food:90,gold:55},hp:175,damage:15,armor:6,range:2,speed:2.65,time:26,age:2,at:['barracks'],role:'infantry',vision:15},
  marksman:{name:'Sunward marksman',desc:'Sunward unique longbow infantry. Long reach and 2 armor penetration; slow attacks and vulnerable to cavalry.',faction:'sun',model:'archer',cost:{food:60,gold:60},hp:80,damage:15,armor:0,penetration:2,range:14,speed:3.2,time:28,age:2,at:['range'],role:'ranged',vision:21,cooldown:1.8},
  outrider:{name:'Raven outrider',desc:'Raven unique light cavalry. Fast raiders deal double damage to workers; vulnerable to spearmen and heavy cavalry.',faction:'raven',model:'scout',cost:{food:80,wood:30,gold:30},hp:120,damage:11,armor:0,range:2,speed:8,time:22,age:2,at:['stable'],role:'cavalry',vision:23,workerBonus:2},
  ironbreaker:{name:'Ironhold ironbreaker',desc:'Ironhold unique heavy infantry. Pierces 3 armor and deals 50% bonus damage to buildings; slow and vulnerable to archers and heavy cavalry.',faction:'iron',model:'swordsman',cost:{food:85,gold:65},hp:155,damage:18,armor:4,penetration:3,buildingBonus:1.5,range:2,speed:2.75,time:27,age:2,at:['barracks'],role:'infantry',vision:15,cooldown:1.35},
  chukonu:{name:'Repeating crossbowman',desc:'Jade Empire unique ranged infantry. Fires short-range 3-bolt volleys against light infantry; outranged by archers and countered by heavy armor.',faction:'jade',model:'archer',cost:{wood:70,gold:55},hp:72,damage:5.5,burstCount:3,armor:0,penetration:1,range:10,speed:3.55,time:26,age:2,at:['range'],role:'ranged',vision:18,cooldown:1.7},
  firelancer:{name:'Fire lancer',desc:'Jade Empire unique gunpowder shock cavalry. Lightly armored, but explosive lance blasts punish packed archers and fortifications.',faction:'jade',model:'knight',cost:{food:125,gold:90},hp:165,damage:19,armor:1,penetration:1,buildingBonus:1.25,splashRadius:2.6,range:2.6,speed:6.1,time:32,age:2,at:['stable'],role:'cavalry',vision:18,cooldown:1.5},
  trebuchet:{name:'Giant trebuchet',desc:'Imperial counterweight siege engine. Hurls flaming boulders across rivers and cliffs to bring down castles and walls.',model:'catapult',cost:{wood:280,gold:200},hp:250,damage:76,armor:2,buildingBonus:2.2,splashRadius:5.2,range:28,speed:1.95,time:44,age:3,at:['workshop'],role:'siege',vision:26,cooldown:4.2},
  hero_alder:{name:'Marshal Rowan',desc:'Alder Hero General. Casts War Horn Rally and Aegis Bastion automatically in battle. Re-trainable at a Castle or Town center if fallen.',faction:'alder',hero:true,maxAlive:1,model:'knight',cost:{food:220,gold:200},hp:680,damage:34,armor:7,range:2.6,speed:5.9,time:32,age:2,at:['keep','towncenter'],role:'cavalry',vision:23,cooldown:1.05},
  hero_sun:{name:'Sun Sultan',desc:'Sunward Hero General. Casts Solar Blessing and Sunfire Volley automatically in battle. Re-trainable at a Castle or Town center if fallen.',faction:'sun',hero:true,maxAlive:1,model:'knight',cost:{food:220,gold:200},hp:620,damage:32,armor:5,range:3.0,speed:6.1,time:32,age:2,at:['keep','towncenter'],role:'cavalry',vision:24,cooldown:1.05},
  hero_raven:{name:'Shadow Khan',desc:'Raven Hero General. Casts Warband Charge and Storm of Axes automatically in battle. Re-trainable at a Castle or Town center if fallen.',faction:'raven',hero:true,maxAlive:1,model:'knight',cost:{food:220,gold:200},hp:640,damage:38,armor:5,range:2.5,speed:6.6,time:32,age:2,at:['keep','towncenter'],role:'cavalry',vision:24,cooldown:1.0},
  hero_iron:{name:'Forgemaster Borin',desc:'Ironhold Hero General. Heavy armored champion who casts Earthshaker Slam and Ironclad Forge automatically in battle. Re-trainable at a Castle or Town center if fallen.',faction:'iron',hero:true,maxAlive:1,model:'swordsman',cost:{food:220,gold:200},hp:820,damage:38,armor:9,buildingBonus:1.7,range:2.6,speed:4.2,time:32,age:2,at:['keep','towncenter'],role:'infantry',vision:22,cooldown:1.15},
  hero_jade:{name:'Dragon Marshal',desc:'Jade Hero General. Casts Dragon Banner and Imperial Firestorm automatically in battle. Re-trainable at a Castle or Town center if fallen.',faction:'jade',hero:true,maxAlive:1,model:'knight',cost:{food:220,gold:200},hp:660,damage:35,armor:6,range:2.8,speed:6.2,time:32,age:2,at:['keep','towncenter'],role:'cavalry',vision:24,cooldown:1.05},
});
Object.assign(TECHS,{
  shieldDrill:{name:'Shield drill',desc:'Alder unique technology: infantry and spearmen gain 2 armor.',faction:'alder',at:['blacksmith'],cost:{food:250,gold:200},max:1,age:2,time:45},
  caravanLedger:{name:'Caravan ledger',desc:'Sunward unique technology: market sales yield 90 gold, purchases provide 110 resources, and trade routes earn +20% gold.',faction:'sun',at:['market'],cost:{wood:200,gold:250},max:1,age:2,time:45},
  raidingParties:{name:'Raiding parties',desc:'Raven unique technology: cavalry move 10% faster and earn 3 gold for each enemy unit they defeat.',faction:'raven',at:['stable'],cost:{food:300,gold:250},max:1,age:2,time:45},
  siegecraft:{name:'Master siegecraft',desc:'Ironhold unique technology: siege engines move 15% faster and deal 15% more damage.',faction:'iron',at:['workshop'],cost:{wood:250,gold:250},max:1,age:2,time:45},
  imperialGunpowder:{name:'Imperial gunpowder',desc:'Jade unique technology: Fire Lancers, Repeating Crossbowmen, and Giant Trebuchets deal +20% damage.',faction:'jade',at:['workshop','blacksmith'],cost:{wood:220,gold:260},max:1,age:2,time:45},
  boilingOil:{name:'Boiling oil',desc:'Completed Gatehouses automatically pour boiling oil on nearby enemies every 2.2s, dealing heavy damage to siege rams.',at:['keep','towncenter'],cost:{wood:180,gold:200,stone:120},max:1,age:2,time:38},
  fireArrows:{name:'Flaming arrows',desc:'Armed buildings and ranged units deal +30% bonus damage to siege engines and buildings.',at:['blacksmith','range','keep'],cost:{wood:200,gold:180},max:1,age:2,time:38},
  ...UNIT_UPGRADE_TECH_DEFS,
});
Object.assign(ICONS,{sentinel:'♜',marksman:'➶',outrider:'♞',ironbreaker:'⚒',chukonu:'➶',firelancer:'☄',trebuchet:'☄',hero_alder:'♛',hero_sun:'♛',hero_raven:'♛',hero_iron:'♛',hero_jade:'♛',shieldDrill:'⛨',caravanLedger:'⚖',raidingParties:'⚑',siegecraft:'⚙',imperialGunpowder:'☄',boilingOil:'♨',fireArrows:'➶',endless:'♜',...UNIT_UPGRADE_ICONS});
UNITS.cart={name:'Supply caravan',desc:'A campaign supply wagon. Escort it with military units; it cannot attack or be trained.',cost:{},hp:240,damage:0,range:0,speed:3.2,time:0,age:0,at:[],role:'quest',vision:14,radius:1.15};
ICONS.cart='▰';
FACTIONS.alder.desc+=' Unique sentinel infantry and Shield drill reinforce the frontline.';
FACTIONS.sun.desc+=' Unique marksmen provide long-range support; Caravan ledger improves market and trade routes.';
FACTIONS.raven.desc+=' Unique outriders raid workers; Raiding parties reward cavalry victories.';
FACTIONS.iron.desc+=' Unique ironbreakers crush armor and walls; Master siegecraft empowers siege engines.';
FACTIONS.jade.desc+=' Unique repeating crossbowmen, fire lancers, and Imperial gunpowder strengthen ranged and siege warfare.';

export function mapDefinition(id){
  if(isLimestoneVale(id))return {name:'Limestone vale',desc:'A wooded village shelf faces Corvin’s high ridge across two shallow river fords.'};
  return MAPS[id];
}
MAPS.coast={name:'The divided coast',desc:'Two kingdoms separated by a wide sea channel. Fish, fight, and land troops across the water.'};
Object.assign(ICONS,{dock:'⚓',fishingboat:'⚓',galley:'⛵',warship:'⛵',transport:'⚓',tradecart:'⚖',tradecog:'⛵',king:'♛'});
BUILDINGS.dock={name:'Harbor',desc:'Build near the shore. Trains fishing boats, trade cogs, galleys, siege galleons, and transports; receives fish.',cost:{wood:180},hp:1400,r:3.6,time:35,age:0,drop:['food'],shore:true};
Object.assign(UNITS,{
  fishingboat:{name:'Fishing boat',desc:'Harvests fish shoals and returns its catch to a harbor. A vulnerable but efficient food economy.',cost:{wood:90},hp:110,damage:0,range:0,speed:4.5,time:20,age:0,at:['dock'],role:'fisher',naval:true,vision:16},
  galley:{name:'Galley',desc:'Swift arrow ship. Protects fishing boats and hunts unarmed vessels.',cost:{wood:180,gold:70},hp:240,damage:18,range:19,speed:5.7,time:30,age:1,at:['dock'],role:'ranged',naval:true,vision:24},
  warship:{name:'Siege galleon',desc:'Heavy, long-range artillery ship. Bombards shoreline fortifications.',cost:{wood:320,gold:220},hp:450,damage:50,armor:4,range:29,speed:3.8,time:45,age:3,at:['dock'],role:'siege',naval:true,vision:30,cooldown:3},
  transport:{name:'Transport ship',desc:'Carries up to 8 land troops. Command troops onto it, sail across, then select a shore to unload.',cost:{wood:140,gold:50},hp:340,damage:0,range:0,speed:5.3,time:25,age:0,at:['dock'],role:'transport',naval:true,vision:20,capacity:8},
  tradecart:{name:'Trade cart',desc:'Merchant caravan that shuttles gold between your Market and an allied or distant Market. Longer routes yield more gold.',model:'cart',cost:{wood:75,gold:50},hp:75,damage:0,range:0,speed:4.8,time:24,age:1,at:['market'],role:'trade',vision:14,radius:1.1},
  tradecog:{name:'Trade cog',desc:'Merchant vessel that sails between your Harbor and an allied or distant Harbor to generate steady gold.',model:'transport',cost:{wood:90,gold:50},hp:130,damage:0,range:0,speed:5.4,time:26,age:1,at:['dock'],role:'trade',naval:true,vision:16},
});
TECHS.seamanship={name:'Seamanship',desc:'+15% ship speed and +20% ship attack per level.',at:['dock'],cost:{wood:160,gold:120},max:2,age:1,time:35};
ICONS.seamanship='⚓';
MODES.push({id:'tides',name:'Masters of the tide',label:'NAVAL CONQUEST',tag:'Naval warfare',map:'coast',desc:'Two kingdoms face each other across the sea. Fish to grow your economy, escort transports, and land an army on the rival coast.',objective:'Destroy the rival town center. Use transports or Siege galleons.',time:'25–45 min'});
MODES.push({id:'koth',name:'Crown of the hill',label:'KING OF THE HILL',tag:'King of the hill',desc:'Capture the central hill shrine with a land army and hold it for three minutes, or destroy the rival capital.',objective:'Capture and hold the central shrine for 180 seconds, or destroy the rival town center.',time:'15–30 min'});
MODES.push({id:'deathmatch',name:'Imperial deathmatch',label:'IMPERIAL DEATHMATCH',tag:'Grand war',desc:'Skip the early village phase and start directly in the Imperial Age with full treasuries and military buildings ready.',objective:'Destroy the rival town center in an Imperial Age battle.',time:'15–25 min'});
MODES.push({id:'siege',name:'Bastion under siege',label:'CASTLE SIEGE',tag:'Castle siege',map:'ironpass',desc:'Command a mountain-backed stone castle in Iron pass against a rival siege army massing across the valley with rams and mangonels. Defend your castle and break theirs.',objective:'Protect your castle and town center. Destroy the rival castle to win.',time:'20–35 min'});
MISSIONS.push({id:'campaign6',chapter:'VI',name:'Beyond the horizon',desc:'The frontier war reaches the sea. Build a fleet, protect your fishing grounds, and carry an army across the strait.',objective:'Destroy the rival coastal capital.',age:2,enemies:12,seed:4306,map:'coast',worldSize:320});
MISSIONS.push({id:'campaign7',chapter:'VII',name:'The ember road',desc:'A volcanic frontier blocks the last supply road. Hold the ash pass, clear all completed rival barracks, and destroy the ember town center.',objective:'Hold the ash pass, destroy all completed rival barracks, and raze the rival town center.',age:2,enemies:14,seed:4307,map:'volcanic',worldSize:320});
MISSIONS.push({id:'campaign8',chapter:'VIII',name:'The deepwood oath',desc:'The old forest has swallowed the border road. Raise a lumber camp, clear all completed rival barracks, and raze the woodfort town center.',objective:'Build a lumber camp, destroy all completed rival barracks, and raze the rival town center.',age:1,enemies:10,seed:4308,map:'woodland',worldSize:320});
MISSIONS.push({id:'campaign9',chapter:'IX',name:'The long night',desc:'Frostmarch is cut off and under siege. Hold your stone walls until relief can march, then destroy all completed rival barracks and town center.',objective:'Hold your town center for two and a half minutes, destroy all completed rival barracks, and raze the rival capital.',age:2,enemies:15,seed:4309,map:'tundra',worldSize:320});
MISSIONS.push({id:'campaign10',chapter:'X',name:'The last claim',desc:'The rival claim has been pressed to the last ridge above the shattered crown. Take the high ground, reach the Imperial Age, and destroy both their castle and capital.',objective:'Hold the ridge, reach the Imperial Age, and destroy the rival castle and town center.',age:2,enemies:16,seed:4310,map:'highland',worldSize:320});
MISSIONS.push({id:'campaign11',chapter:'XI',name:'The ring of iron',desc:'Your stone citadel is encircled by Lord Korr and General Syra. Hold the four gates until Western Relief breaks through the cliffs, then break the northern siege camp and destroy both rival capitals.',objective:'Hold the citadel until Western Relief arrives, break the northern siege camp, and destroy both rival capitals.',age:2,enemies:20,seed:4311,map:'ironpass',worldSize:360,actFour:true});
MISSIONS.push({id:'campaign12',chapter:'XII',name:'The sundered pass',desc:'Stone mountain ranges divide the valley into three narrow passes. Fortify the gaps beside your Northern Ally, break Iron-Marshal Garen’s central fortress, and conquer the eastern capital.',objective:'Fortify the passes, destroy the central fortress, and conquer the eastern capital.',age:2,enemies:18,seed:4312,map:'ironpass',worldSize:360,actFour:true});
MISSIONS.push({id:'campaign13',chapter:'XIII',name:'The fallen banner',desc:'Cut off without a town and leading only your royal guard, fight through Blackwood ambushes to liberate the walled village of Oakhold, take command of its town, and topple Warlord Malrik.',objective:'Liberate the besieged village of Oakhold, then destroy Warlord Malrik’s northern citadel.',age:2,enemies:16,seed:4313,map:'blackwood',worldSize:320,actFour:true});
MISSIONS.push({id:'campaign14',chapter:'XIV',name:'Crown of three kingdoms',desc:'A 2v2 coalition war across Twin rivers and granite cliffs. Fight alongside Queen Maren’s fortress, advance to the Imperial Age, and defeat both rival capitals.',objective:'Coordinate with Queen Maren to reach Imperial Age and destroy both rival capitals.',age:2,enemies:24,seed:4314,map:'rivers',worldSize:360,actFour:true});
MISSIONS.push({id:'campaign15',chapter:'XV',name:'The gates of ironfall',desc:'Two united fortresses shelter behind a single narrow waterfall pass against four hostile armies outside. Survive the first assault beside Marshal Rowan, build your siege force, and clear all four enemy bases.',objective:'Survive two minutes or raze Vex’s base, then clear all four enemy bases.',age:2,enemies:28,seed:4315,map:'ironfall',worldSize:360,actFive:true});
MISSIONS.push({id:'campaign16',chapter:'XVI',name:'Bridge of embers',desc:'A two-tier waterfall splits a canyon river crossed by two bridges and a shallow northern ford. Fight beside Lady Vaelen to win the crossings and defeat both rival river bases.',objective:'Survive 90 seconds or destroy an original enemy watchtower, then clear both enemy bases.',age:2,enemies:22,seed:4316,map:'waterfallgorge',worldSize:360,actFive:true});
MISSIONS.push({id:'campaign17',chapter:'XVII',name:'Frostfall siege',desc:'Snowy waterfall cliffs and an icy river shelter your bastion while three enemy forces close in across two bridges and a northern ford. Hold the crossings beside Jarl Torin and defeat all three rivals.',objective:'Survive 100 seconds or clear a forward camp, then defeat all three rival winter bases.',age:2,enemies:26,seed:4317,map:'frostfallsiege',worldSize:360,actFive:true});
MISSIONS.push({id:'campaign18',chapter:'XVIII',name:'Emerald temple lagoon',desc:'Along the jungle coast, ancient stone temples overlook coral shallows and river delta bridges. March beside Admiral Iven to seize the central temple shrine and defeat both rival warlords.',objective:'Claim the temple shrine beside Admiral Iven and destroy both rival jungle bases.',age:2,enemies:22,seed:4318,map:'templelagoon',worldSize:360,actFive:true});
MISSIONS.push({id:'campaign19',chapter:'XIX',name:'The grand clash of crowns',desc:'A 3v3 Imperial Age war across the cliff passes of Deepwood ravine. Fight alongside Queen Maren and Dragon Marshal Lin to defeat all three rival Imperial kingdoms.',objective:'Fight beside your two allies to destroy all three rival Imperial bases.',age:3,enemies:32,seed:4319,map:'deepwoodravine',worldSize:360,actFive:true});
MISSIONS.push({id:'campaign20',chapter:'XX',name:'Limestone vale',desc:'Command a hilltop village across a broad limestone river valley. Weather Warden Corvin’s raids, claim the valley shrine and sacred relics, seize the eastern bank, and storm his ridge castle and town center.',objective:'Hold the western terrace, seize the eastern bank, and destroy Corvin’s castle and town center.',age:2,seed:4320,map:LIMESTONE_VALE,worldSize:VALE_SIZE});
for(const key of Object.keys(ICONS))ICONS[key]+='\uFE0E';

MODES.push({id:'custom',name:'War of the kingdoms',label:'CUSTOM BATTLE',tag:'Custom',desc:'Choose civilizations, allied and enemy teams, independent AI difficulties, large battlefields, and the victory rule. Play solo or host friends.',objective:'Eliminate the opposing kingdoms using the selected victory condition.',time:'At your pace'});
