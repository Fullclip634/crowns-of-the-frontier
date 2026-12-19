import {unitUpgradeSpec} from './unit-upgrades.js';
import {wallTier} from './fortified-walls.js';
import manifest from './ui-art/icon-manifest.json' with {type:'json'};
const sprite=new URL('./ui-art/icons.svg',import.meta.url).href;
const available=new Set(manifest.icons);
const rankSilhouettes=new URL('./ui-art/unit-line-silhouettes.svg?no-inline',import.meta.url).href;
const lineTiles=Object.freeze([
  'spearman','swordsman','archer','knight',
  'pikeman','longswordsman','crossbowman','cavalier',
  'halberdier','champion','arbalester','paladin',
]);
export const UNIT_LINE_ICON_TILES=Object.freeze(Object.fromEntries(lineTiles.map((type,index)=>[type,index])));

export const FACTION_CREST_ICONS=Object.freeze({
  alder:'crest-alder',
  sun:'crest-sun',
  raven:'crest-raven',
  iron:'crest-iron',
  jade:'crest-jade',
});

export const HERO_SKILL_ICONS=Object.freeze({
  rally:'war-horn',
  shieldwall:'shield-check',
  solarblessing:'sun',
  arrowstorm:'bow-arrow',
  bloodlust:'swords',
  whirlwind:'axe',
  earthshaker:'hammer',
  anvilfortify:'anvil',
  dragonbanner:'flag-triangle-right',
  fireworkbarrage:'flame',
});

export const ICON_MAP=Object.freeze({
  food:'wheat',wood:'timber-logs',gold:'coins',stone:'mountain',pop:'users-round',population:'users-round',
  villager:'user-round',scout:'spyglass',spearman:'spear',archer:'bow-arrow',skirmisher:'javelin',swordsman:'sword',knight:'chess-knight',ram:'siege-ram',catapult:'catapult',trebuchet:'trebuchet',monk:'church',king:'crown',sentinel:'shield-half',marksman:'bow-arrow',outrider:'lance',ironbreaker:'hammer',chukonu:'crossbow',firelancer:'lance',hero_alder:'crown',hero_sun:'crown',hero_raven:'crown',hero_iron:'crown',hero_jade:'crown',cart:'wagon',tradecart:'wagon',fishingboat:'fish',galley:'sailboat',warship:'ship',transport:'ship-cargo',tradecog:'ship-cargo',
  towncenter:'landmark',house:'house',farm:'farm-plot',mill:'wind',camp:'trees',mine:'pickaxe',barracks:'swords',range:'crossbow',stable:'lance',workshop:'hammer',blacksmith:'anvil',market:'store',tower:'watchtower',bombard:'cannon',keep:'castle',wall:'brick-wall',gate:'door-open',palisade:'palisade',palisadeGate:'palisade-gate',fortifiedWallBuilding:'bastion',fortifiedGateBuilding:'fortified-gate',monastery:'church',wonder:'monument',dock:'anchor',
  shrine:'shrine',relic:'relic',sheep:'wheat',deer:'wheat',boar:'wheat',
  economy:'pickaxe',wheelbarrow:'wheelbarrow',attack:'swords',armor:'shield',ranged:'bodkin-arrow',fortification:'masonry',fortifiedWall:'bastion',arrowslits:'arrowslits',conscription:'scroll-seal',husbandry:'horseshoe',sanctuary:'lantern',shieldDrill:'shield-check',caravanLedger:'book-open',raidingParties:'spear',siegecraft:'anvil',imperialGunpowder:'sun',boilingOil:'cauldron',fireArrows:'flame',seamanship:'ship-wheel',age:'crown',
  pikeman:'spear',halberdier:'spear',longswordsman:'sword',champion:'sword',crossbowman:'crossbow',arbalester:'crossbow',cavalier:'chess-knight',paladin:'chess-knight',
  tutorial:'graduation-cap',skirmish:'swords',regicide:'crown',survival:'shield',endless:'hourglass',dominion:'shrine',sandbox:'tent-tree',tides:'anchor',koth:'crown',deathmatch:'swords',siege:'castle',custom:'users-round',campaign:'book-open',multiplayer:'network',
  ...HERO_SKILL_ICONS,
});

// 8x14 packed full-color hand-painted medieval icon atlas (src/ui-art/medieval-icons-atlas.webp, 112 unique tiles, zero empty slots)
// Index -> [atlasIndex, rarityTier, optionalClass]
export const ATLAS_COLS=8,ATLAS_ROWS=14,ATLAS_TILES=ATLAS_COLS*ATLAS_ROWS;
export const PAINTED_ICONS=Object.freeze({
  // Row 0: Resources & Early Units (0..7)
  food:[0,'common'],wheat:[0,'common'],
  wood:[1,'common'],'timber-logs':[1,'common'],
  gold:[2,'common'],coins:[2,'common'],
  stone:[3,'common'],mountain:[3,'common'],
  pop:[4,'common'],population:[4,'common'],'users-round':[4,'common'],
  villager:[5,'common'],'user-round':[5,'common'],
  scout:[6,'uncommon'],spyglass:[6,'uncommon'],
  spearman:[7,'uncommon'],spear:[7,'uncommon'],pikeman:[7,'rare'],halberdier:[7,'legendary'],
  // Row 1: Core Units & Siege (8..15)
  archer:[8,'uncommon'],'bow-arrow':[8,'uncommon'],
  swordsman:[9,'uncommon'],sword:[9,'uncommon'],longswordsman:[9,'rare'],champion:[9,'legendary'],
  knight:[10,'rare'],'chess-knight':[10,'rare'],cavalier:[10,'epic'],paladin:[10,'legendary'],
  ram:[11,'rare'],'siege-ram':[11,'rare'],
  catapult:[12,'rare'],
  trebuchet:[13,'legendary'],
  monk:[14,'rare'],
  king:[15,'legendary'],crown:[15,'legendary'],
  // Row 2: Civ Unique Troops & Heroes (16..23)
  sentinel:[16,'epic'],'shield-half':[16,'epic'],
  marksman:[17,'epic'],crossbow:[17,'epic'],crossbowman:[17,'rare'],arbalester:[17,'legendary'],
  outrider:[18,'epic'],lance:[18,'epic'],
  ironbreaker:[19,'epic'],
  chukonu:[20,'epic'],
  firelancer:[21,'epic'],
  hero_alder:[22,'legendary'],
  hero_sun:[23,'legendary'],
  // Row 3: Heroes, Trade Cart & Naval Fleet (24..31)
  hero_raven:[24,'legendary'],
  hero_iron:[25,'legendary'],
  hero_jade:[26,'legendary'],
  tradecart:[27,'uncommon'],wagon:[27,'common'],
  fishingboat:[28,'common'],fish:[28,'common'],
  galley:[29,'rare'],sailboat:[29,'rare'],
  warship:[30,'rare'],ship:[30,'rare'],
  transport:[31,'rare'],'ship-cargo':[31,'rare'],
  // Row 4: Economy & Military Buildings (32..39)
  towncenter:[32,'uncommon'],landmark:[32,'uncommon'],
  house:[33,'common'],
  farm:[34,'common'],'farm-plot':[34,'common'],
  mill:[35,'common'],
  camp:[36,'common'],trees:[36,'common'],
  mine:[37,'common'],pickaxe:[37,'common'],
  barracks:[38,'uncommon'],
  range:[39,'uncommon'],
  // Row 5: Advanced & Defensive Buildings (40..47)
  stable:[40,'uncommon'],
  workshop:[41,'rare'],
  blacksmith:[42,'rare'],anvil:[42,'rare'],
  market:[43,'uncommon'],store:[43,'uncommon'],
  tower:[44,'rare'],watchtower:[44,'rare'],
  keep:[45,'epic'],castle:[45,'epic'],siege:[45,'epic'],
  wall:[46,'common'],'brick-wall':[46,'common'],
  gate:[47,'common'],
  // Row 6: Special Buildings & Core Techs (48..55)
  monastery:[48,'epic'],church:[48,'epic'],
  wonder:[49,'legendary'],monument:[49,'legendary'],
  dock:[50,'uncommon'],anchor:[50,'uncommon'],
  swords:[51,'uncommon'],attack:[51,'uncommon'],skirmish:[51,'uncommon'],
  shield:[52,'uncommon'],armor:[52,'uncommon'],
  fireArrows:[53,'epic'],
  bastion:[54,'epic'],fortifiedWall:[54,'epic'],
  husbandry:[55,'rare'],horseshoe:[55,'rare'],
  // Row 7: Unique Techs, Relics & Map (56..63)
  shieldDrill:[56,'rare'],'shield-check':[56,'rare'],
  caravanLedger:[57,'rare'],'book-open':[57,'uncommon'],
  boilingOil:[58,'epic'],cauldron:[58,'epic'],
  imperialGunpowder:[59,'legendary'],
  seamanship:[60,'rare'],'ship-wheel':[60,'rare'],
  hammer:[61,'uncommon'],siegecraft:[61,'rare'],
  trophy:[62,'legendary'],
  map:[63,'uncommon'],custom:[63,'rare'],'flag-triangle-right':[63,'uncommon'],
  // Row 8: Tactical Additions & Dedicated Techs (64..71)
  skirmisher:[64,'uncommon'],javelin:[64,'uncommon'],
  bombard:[65,'legendary'],cannon:[65,'legendary'],
  network:[66,'rare'],multiplayer:[66,'rare'],
  wheelbarrow:[67,'rare'],
  economy:[68,'uncommon'],
  ranged:[69,'uncommon'],'bodkin-arrow':[69,'uncommon'],
  sanctuary:[70,'rare'],
  arrowslits:[71,'epic'],
  // Row 9: Dedicated Techs, Trade Cog & Classic Modes (72..79)
  conscription:[72,'epic'],'scroll-seal':[72,'epic'],
  raidingParties:[73,'rare'],
  fortification:[74,'rare','ui-masonry-icon'],
  tradecog:[75,'uncommon'],
  tutorial:[76,'uncommon'],lantern:[76,'uncommon'],'graduation-cap':[76,'uncommon'],
  regicide:[77,'legendary'],
  koth:[78,'legendary'],
  deathmatch:[79,'epic'],
  // Row 10: Classic Modes, Age-Up, Caravan, Shrines & Relics (80..87)
  endless:[80,'legendary'],hourglass:[80,'legendary'],
  dominion:[81,'rare'],
  survival:[82,'rare'],
  sandbox:[83,'uncommon'],
  age:[84,'legendary'],
  cart:[85,'common'],
  shrine:[86,'epic'],
  relic:[87,'legendary'],
  // Row 11: Wildlife, Campaign Chronicle & Faction Heraldic Shields (88..95)
  sheep:[88,'common'],
  deer:[89,'uncommon'],
  boar:[90,'uncommon'],
  campaign:[91,'legendary'],
  'crest-alder':[92,'rare'],
  'crest-sun':[93,'legendary'],
  'crest-raven':[94,'epic'],
  'crest-iron':[95,'epic'],
  // Row 12: Jade Crest & Hero Active Skills (96..103)
  'crest-jade':[96,'uncommon'],
  rally:[97,'legendary'],
  shieldwall:[98,'rare'],
  solarblessing:[99,'legendary'],
  arrowstorm:[100,'epic'],
  bloodlust:[101,'epic'],
  whirlwind:[102,'epic'],
  earthshaker:[103,'legendary'],
  // Row 13: Hero Skills, Wall/Gate Age Tiers & Naval Warfare Mode (104..111)
  anvilfortify:[104,'rare'],
  dragonbanner:[105,'legendary'],
  fireworkbarrage:[106,'epic'],
  palisade:[107,'common'],
  palisadeGate:[108,'common'],
  fortifiedWallBuilding:[109,'epic'],
  fortifiedGateBuilding:[110,'epic'],
  tides:[111,'rare'],
});

export function uiVectorIcon(name,extraClass=''){
  const requested=ICON_MAP[name]||name,id=available.has(requested)?requested:'circle-help';
  const cls=extraClass?`ui-icon ${extraClass}`:'ui-icon';
  return `<svg class="${cls}" width="20" height="20" viewBox="0 0 ${id==='siege-ram'||id==='trebuchet'?'512 512':'24 24'}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><use href="${sprite}#icon-${id}"></use></svg>`;
}
export function uiIcon(name,variant){
  const painted=PAINTED_ICONS[name];
  if(!painted)return uiVectorIcon(name);
  const [idx,tier,artClass='']=painted;
  const rank=Object.hasOwn(UNIT_LINE_ICON_TILES,name)?UNIT_LINE_ICON_TILES[name]:undefined;
  if(rank!==undefined){
    const x=(rank%4)*100/3,y=Math.floor(rank/4)*50;
    const mode=variant==='compact'?' ui-line-compact':variant==='adaptive'?' ui-line-adaptive':'';
    return `<bdi class="ui-icon ui-icon-painted ui-tier-${tier} ui-line-icon${mode}" style="--line-x:${x}%;--line-y:${y}%" aria-hidden="true"><svg class="ui-line-silhouette" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="${rankSilhouettes}#unit-icon-${name}"></use></svg></bdi>`;
  }
  const svg=uiVectorIcon(name);
  const art=artClass?` ${artClass}`:'';
  const x=((idx%ATLAS_COLS)/(ATLAS_COLS-1)*100).toFixed(3),y=(Math.floor(idx/ATLAS_COLS)/(ATLAS_ROWS-1)*100).toFixed(3);
  return `<bdi class="ui-icon ui-icon-painted ui-tier-${tier}${art}" style="--pi-x:${x}%;--pi-y:${y}%" aria-hidden="true">${svg.replace('class="ui-icon"','class="ui-icon-fallback"')}</bdi>`;
}
export const UI_ICONS=Object.freeze(Object.fromEntries(Object.keys(ICON_MAP).map(key=>[key,uiIcon(key)])));
const compactLineIcons=Object.fromEntries(lineTiles.map(key=>[key,uiIcon(key,'compact')]));
const adaptiveLineIcons=Object.fromEntries(lineTiles.map(key=>[key,uiIcon(key,'adaptive')]));

export function unitLineIconKey(sim,type,owner=0){
  return unitUpgradeSpec(sim,owner,type)?.tech??type;
}

export function unitLineIcon(sim,type,owner=0,variant='adaptive'){
  const key=unitLineIconKey(sim,type,owner);
  const variants=variant==='compact'?compactLineIcons:adaptiveLineIcons;
  return variants[key]??UI_ICONS[key]??uiIcon('user-round');
}

export function buildingIconKey(sim,entityOrType,owner=0){
  const isObj=entityOrType&&typeof entityOrType==='object';
  const type=isObj?entityOrType.type:entityOrType;
  if(type==='wall'||type==='gate'){
    const resolvedOwner=isObj?entityOrType.owner:owner;
    const tier=wallTier(sim,isObj?entityOrType:{kind:'building',type,owner:resolvedOwner});
    if(tier==='palisade')return type==='gate'?'palisadeGate':'palisade';
    if(tier==='fortified')return type==='gate'?'fortifiedGateBuilding':'fortifiedWallBuilding';
  }
  return type;
}

export function buildingIcon(sim,entityOrType,owner=0){
  const key=buildingIconKey(sim,entityOrType,owner);
  return UI_ICONS[key]??uiIcon(key);
}

export function entityPortraitIcon(sim,entity){
  if(!entity)return uiIcon('circle-help');
  if(entity.water)return uiIcon('fish');
  if(entity.kind==='relic')return UI_ICONS.relic;
  if(entity.kind==='shrine')return UI_ICONS.shrine;
  if(entity.kind==='resource'&&entity.wildlife&&PAINTED_ICONS[entity.wildlife])return UI_ICONS[entity.wildlife]??uiIcon(entity.wildlife);
  if(entity.kind==='unit')return unitLineIcon(sim,entity.type,entity.owner);
  if(entity.kind==='building')return buildingIcon(sim,entity,entity.owner);
  return UI_ICONS[entity.type]??uiIcon(entity.type||'circle-help');
}

export function factionCrestIcon(faction){
  return uiIcon(FACTION_CREST_ICONS[faction]||'crest-alder');
}

export function heroSkillIcon(skillId){
  return PAINTED_ICONS[skillId]?uiIcon(skillId):uiVectorIcon(HERO_SKILL_ICONS[skillId]||'flame');
}

export function productionIconKey(sim,item,owner=0){
  return item.kind==='unit'?unitLineIconKey(sim,item.type,owner):item.kind==='age'?'age':item.type;
}

export function productionItemIcon(sim,item,owner=0){
  const key=productionIconKey(sim,item,owner);
  return compactLineIcons[key]??UI_ICONS[key]??UI_ICONS.age;
}
