import {unitUpgradeSpec} from './unit-upgrades.js';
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

export const ICON_MAP=Object.freeze({
  food:'wheat',wood:'logs',gold:'coins',stone:'mountain',pop:'users-round',population:'users-round',
  villager:'user-round',scout:'spyglass',spearman:'spear',archer:'bow-arrow',skirmisher:'spear',swordsman:'sword',knight:'chess-knight',ram:'siege-ram',catapult:'trebuchet',trebuchet:'trebuchet',monk:'church',king:'crown',sentinel:'shield-half',marksman:'crossbow',outrider:'lance',ironbreaker:'hammer',chukonu:'crossbow',firelancer:'lance',hero_alder:'crown',hero_sun:'crown',hero_raven:'crown',hero_iron:'crown',hero_jade:'crown',cart:'shopping-cart',tradecart:'shopping-cart',fishingboat:'fish',galley:'sailboat',warship:'ship',transport:'ship-cargo',tradecog:'ship-cargo',
  towncenter:'landmark',house:'house',farm:'farm-plot',mill:'wind',camp:'trees',mine:'pickaxe',barracks:'swords',range:'crossbow',stable:'lance',workshop:'hammer',blacksmith:'anvil',market:'store',tower:'watchtower',bombard:'bastion',keep:'castle',wall:'brick-wall',gate:'door-open',monastery:'church',wonder:'monument',dock:'anchor',
  economy:'coins',wheelbarrow:'shopping-cart',attack:'swords',armor:'shield',ranged:'bow-arrow',fortification:'masonry',fortifiedWall:'bastion',arrowslits:'watchtower',conscription:'shield-check',husbandry:'horseshoe',sanctuary:'church',shieldDrill:'shield-check',caravanLedger:'book-open',raidingParties:'spear',siegecraft:'anvil',imperialGunpowder:'sun',boilingOil:'bastion',fireArrows:'bow-arrow',seamanship:'ship-wheel',age:'crown',
  pikeman:'spear',halberdier:'spear',longswordsman:'sword',champion:'sword',crossbowman:'crossbow',arbalester:'crossbow',cavalier:'chess-knight',paladin:'chess-knight',
  tutorial:'graduation-cap',skirmish:'swords',regicide:'crown',survival:'shield',endless:'castle',dominion:'landmark',sandbox:'tent-tree',tides:'sailboat',koth:'crown',deathmatch:'swords',siege:'castle',custom:'users-round',campaign:'book-open',multiplayer:'network',
});

// 8x9 packed full-color hand-painted medieval icon atlas (src/ui-art/medieval-icons-atlas.webp)
// Index -> [atlasIndex, rarityTier]
const ATLAS_COLS=8,ATLAS_ROWS=9;
export const PAINTED_ICONS=Object.freeze({
  // Resources & Economy
  food:[0,'common'],wheat:[0,'common'],
  wood:[1,'common'],logs:[1,'common'],
  gold:[2,'common'],coins:[2,'common'],economy:[2,'uncommon'],
  stone:[3,'common'],mountain:[3,'common'],
  pop:[4,'common'],population:[4,'common'],'users-round':[4,'common'],
  // Core Units & Siege
  villager:[5,'common'],'user-round':[5,'common'],
  scout:[6,'uncommon'],spyglass:[6,'uncommon'],
  spearman:[7,'uncommon'],spear:[7,'uncommon'],pikeman:[7,'rare'],halberdier:[7,'legendary'],
  archer:[8,'uncommon'],'bow-arrow':[8,'uncommon'],
  swordsman:[9,'uncommon'],sword:[9,'uncommon'],longswordsman:[9,'rare'],champion:[9,'legendary'],
  knight:[10,'rare'],'chess-knight':[10,'rare'],cavalier:[10,'epic'],paladin:[10,'legendary'],
  ram:[11,'rare'],'siege-ram':[11,'rare'],
  catapult:[12,'rare'],
  trebuchet:[13,'legendary'],
  monk:[14,'rare'],sanctuary:[14,'rare'],
  king:[15,'legendary'],age:[15,'legendary'],crown:[15,'legendary'],regicide:[15,'legendary'],koth:[15,'legendary'],
  // Civ Unique Troops, Hero Generals & Naval Fleet
  sentinel:[16,'epic'],'shield-half':[16,'epic'],
  marksman:[17,'epic'],crossbow:[17,'epic'],crossbowman:[17,'rare'],arbalester:[17,'legendary'],
  outrider:[18,'epic'],lance:[18,'epic'],raidingParties:[18,'rare'],
  ironbreaker:[19,'epic'],
  chukonu:[20,'epic'],
  firelancer:[21,'epic'],
  hero_alder:[22,'legendary'],
  hero_sun:[23,'legendary'],
  hero_raven:[24,'legendary'],
  hero_iron:[25,'legendary'],
  hero_jade:[26,'legendary'],
  cart:[27,'common'],tradecart:[27,'uncommon'],'shopping-cart':[27,'common'],
  fishingboat:[28,'common'],fish:[28,'common'],
  galley:[29,'rare'],sailboat:[29,'rare'],tides:[29,'rare'],
  warship:[30,'rare'],ship:[30,'rare'],
  transport:[31,'rare'],tradecog:[31,'uncommon'],'ship-cargo':[31,'rare'],
  // Buildings
  towncenter:[32,'uncommon'],landmark:[32,'uncommon'],dominion:[32,'rare'],
  house:[33,'common'],
  farm:[34,'common'],'farm-plot':[34,'common'],
  mill:[35,'common'],
  camp:[36,'common'],trees:[36,'common'],
  mine:[37,'common'],pickaxe:[37,'common'],
  barracks:[38,'uncommon'],
  range:[39,'uncommon'],
  stable:[40,'uncommon'],
  workshop:[41,'rare'],
  blacksmith:[42,'rare'],anvil:[42,'rare'],
  market:[43,'uncommon'],store:[43,'uncommon'],
  tower:[44,'rare'],watchtower:[44,'rare'],arrowslits:[44,'epic'],
  keep:[45,'epic'],castle:[45,'epic'],siege:[45,'epic'],endless:[45,'legendary'],
  wall:[46,'common'],'brick-wall':[46,'common'],
  gate:[47,'common'],
  monastery:[48,'epic'],church:[48,'epic'],
  wonder:[49,'legendary'],monument:[49,'legendary'],
  dock:[50,'uncommon'],anchor:[50,'uncommon'],
  // Technologies, Commands & Game Modes
  swords:[51,'uncommon'],attack:[51,'uncommon'],skirmish:[51,'uncommon'],deathmatch:[51,'epic'],
  shield:[52,'uncommon'],armor:[52,'uncommon'],survival:[52,'rare'],
  fireArrows:[53,'epic'],ranged:[53,'uncommon'],
  bastion:[54,'epic'],fortification:[0,'rare','ui-masonry-icon'],fortifiedWall:[54,'epic'],
  husbandry:[55,'rare'],horseshoe:[55,'rare'],
  shieldDrill:[56,'rare'],'shield-check':[56,'rare'],conscription:[56,'epic'],
  'book-open':[57,'uncommon'],caravanLedger:[57,'rare'],campaign:[57,'legendary'],tutorial:[57,'uncommon'],'graduation-cap':[57,'uncommon'],
  boilingOil:[58,'epic'],
  imperialGunpowder:[59,'legendary'],
  seamanship:[60,'rare'],'ship-wheel':[60,'rare'],
  hammer:[61,'uncommon'],siegecraft:[61,'rare'],
  trophy:[62,'legendary'],
  map:[63,'uncommon'],sandbox:[63,'uncommon'],custom:[63,'rare'],'flag-triangle-right':[63,'uncommon'],
  // Row 8 dedicated upgrades (eliminates Skirmisher/Bombard/Multiplayer/Wheelbarrow collisions)
  skirmisher:[64,'uncommon'],
  bombard:[65,'legendary'],
  network:[66,'rare'],multiplayer:[66,'rare'],
  wheelbarrow:[67,'rare'],
});

export const FACTION_CREST_ICONS=Object.freeze({
  alder:'crest-alder',
  sun:'crest-sun',
  raven:'crest-raven',
  iron:'crest-iron',
  jade:'crest-jade',
});

export const HERO_SKILL_ICONS=Object.freeze({
  rally:'megaphone',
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

export function productionIconKey(sim,item,owner=0){
  return item.kind==='unit'?unitLineIconKey(sim,item.type,owner):item.kind==='age'?'age':item.type;
}

export function productionItemIcon(sim,item,owner=0){
  const key=productionIconKey(sim,item,owner);
  return compactLineIcons[key]??UI_ICONS[key]??UI_ICONS.age;
}
