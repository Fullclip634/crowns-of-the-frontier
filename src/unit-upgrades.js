/**
 * AoE2-Grade Unit Line Upgrades (Castle & Imperial Age Promotions)
 * ================================================================
 * Four iconic military progression lines researched inside Barracks,
 * Archery Range, and Stable:
 *   - Spearman    -> Pikeman (Castle)       -> Halberdier (Imperial)
 *   - Man-at-arms -> Longswordsman (Castle) -> Champion (Imperial)
 *   - Archer      -> Crossbowman (Castle)   -> Arbalester (Imperial)
 *   - Knight      -> Cavalier (Castle)      -> Paladin (Imperial)
 *
 * Upgrading immediately promotes every living and newly trained unit in
 * that line (HP, ATK, ARM, range/anti-cav bonuses, display name, command
 * cards, and sculpted Blender 4.5 Imperial 3D silhouettes).
 */

export const UNIT_UPGRADE_LINES=Object.freeze({
  spearman:Object.freeze([
    Object.freeze({tier:0,tech:null,name:'Spearman',hpBonus:0,damageBonus:0,armorBonus:0,rangeBonus:0,antiCav:3.0,buildingBonus:0,reloadMult:1,visualKey:null}),
    Object.freeze({tier:1,tech:'pikeman',name:'Pikeman',hpBonus:35,damageBonus:4,armorBonus:1,rangeBonus:0,antiCav:3.6,buildingBonus:0,reloadMult:1,visualKey:null}),
    Object.freeze({tier:2,tech:'halberdier',name:'Halberdier',hpBonus:70,damageBonus:7,armorBonus:2,rangeBonus:0,antiCav:4.2,buildingBonus:0,reloadMult:1,visualKey:'halberdier'}),
  ]),
  swordsman:Object.freeze([
    Object.freeze({tier:0,tech:null,name:'Man-at-arms',hpBonus:0,damageBonus:0,armorBonus:0,rangeBonus:0,antiCav:0,buildingBonus:0,reloadMult:1,visualKey:null}),
    Object.freeze({tier:1,tech:'longswordsman',name:'Longswordsman',hpBonus:40,damageBonus:5,armorBonus:1,rangeBonus:0,antiCav:0,buildingBonus:0,reloadMult:1,visualKey:null}),
    Object.freeze({tier:2,tech:'champion',name:'Champion',hpBonus:85,damageBonus:10,armorBonus:2,rangeBonus:0,antiCav:0,buildingBonus:1.2,reloadMult:1,visualKey:'champion'}),
  ]),
  archer:Object.freeze([
    Object.freeze({tier:0,tech:null,name:'Archer',hpBonus:0,damageBonus:0,armorBonus:0,rangeBonus:0,antiCav:0,buildingBonus:0,reloadMult:1,visualKey:null}),
    Object.freeze({tier:1,tech:'crossbowman',name:'Crossbowman',hpBonus:20,damageBonus:3,armorBonus:0,rangeBonus:1,antiCav:0,buildingBonus:0,reloadMult:1,visualKey:null}),
    Object.freeze({tier:2,tech:'arbalester',name:'Arbalester',hpBonus:35,damageBonus:6,armorBonus:0,rangeBonus:2,antiCav:0,buildingBonus:0,reloadMult:.9,visualKey:'arbalester'}),
  ]),
  knight:Object.freeze([
    Object.freeze({tier:0,tech:null,name:'Knight',hpBonus:0,damageBonus:0,armorBonus:0,rangeBonus:0,antiCav:0,buildingBonus:0,reloadMult:1,visualKey:null}),
    Object.freeze({tier:1,tech:'cavalier',name:'Cavalier',hpBonus:50,damageBonus:5,armorBonus:1,rangeBonus:0,antiCav:0,buildingBonus:0,reloadMult:1,visualKey:null}),
    Object.freeze({tier:2,tech:'paladin',name:'Paladin',hpBonus:115,damageBonus:11,armorBonus:2,rangeBonus:0,antiCav:0,buildingBonus:0,reloadMult:1,visualKey:'paladin'}),
  ]),
});

export const UNIT_UPGRADE_TECH_DEFS=Object.freeze({
  pikeman:{
    name:'Pikeman',
    desc:'Promotes all Spearmen to Pikemen: +35 base HP, +4 attack, +1 armor, and 3.6× bonus vs cavalry.',
    at:['barracks'],cost:{food:215,gold:90},max:1,age:2,time:35,upgradesUnit:'spearman',upgradeTier:1,
  },
  halberdier:{
    name:'Halberdier',
    desc:'Promotes all Pikemen to Imperial Halberdiers: +70 base HP, +7 attack, +2 armor, 4.2× vs cavalry, and heavy poleaxe armor.',
    at:['barracks'],cost:{food:300,gold:400},max:1,age:3,time:42,requires:'pikeman',upgradesUnit:'spearman',upgradeTier:2,
  },
  longswordsman:{
    name:'Longswordsman',
    desc:'Promotes all Men-at-arms to Longswordsmen: +40 base HP, +5 attack, and +1 armor.',
    at:['barracks'],cost:{food:200,gold:85},max:1,age:2,time:35,upgradesUnit:'swordsman',upgradeTier:1,
  },
  champion:{
    name:'Champion',
    desc:'Promotes all Longswordsmen to Imperial Champions: +85 base HP, +10 attack, +2 armor, bonus building damage, and greatsword plate.',
    at:['barracks'],cost:{food:420,gold:240},max:1,age:3,time:45,requires:'longswordsman',upgradesUnit:'swordsman',upgradeTier:2,
  },
  crossbowman:{
    name:'Crossbowman',
    desc:'Promotes all Archers to Crossbowmen: +20 base HP, +3 attack, and +1 firing range.',
    at:['range'],cost:{food:175,gold:100},max:1,age:2,time:35,upgradesUnit:'archer',upgradeTier:1,
  },
  arbalester:{
    name:'Arbalester',
    desc:'Promotes all Crossbowmen to Imperial Arbalesters: +35 base HP, +6 attack, +2 range, faster volleys, and steel arbalest.',
    at:['range'],cost:{food:350,gold:280},max:1,age:3,time:42,requires:'crossbowman',upgradesUnit:'archer',upgradeTier:2,
  },
  cavalier:{
    name:'Cavalier',
    desc:'Promotes all Knights to Cavaliers: +50 base HP, +5 attack, and +1 armor.',
    at:['stable'],cost:{food:300,gold:250},max:1,age:2,time:40,upgradesUnit:'knight',upgradeTier:1,
  },
  paladin:{
    name:'Paladin',
    desc:'Promotes all Cavaliers to Imperial Paladins: +115 base HP, +11 attack, +2 armor, and full gilded barded warhorse armor.',
    at:['stable'],cost:{food:650,gold:450},max:1,age:3,time:50,requires:'cavalier',upgradesUnit:'knight',upgradeTier:2,
  },
});

export const UNIT_UPGRADE_ICONS=Object.freeze({
  pikeman:'⚑',
  halberdier:'⚑',
  longswordsman:'⚔',
  champion:'⚔',
  crossbowman:'➶',
  arbalester:'➶',
  cavalier:'♞',
  paladin:'♞',
});

export const UNIT_UPGRADE_TECH_IDS=Object.freeze(Object.keys(UNIT_UPGRADE_TECH_DEFS));

export function isUnitUpgradeTech(techId){
  return Object.hasOwn(UNIT_UPGRADE_TECH_DEFS,techId);
}

export function unitUpgradePrerequisitesMet(player,techId){
  const def=UNIT_UPGRADE_TECH_DEFS[techId];
  if(!def?.requires)return true;
  return (player?.tech?.[def.requires]||0)>0;
}

export function unitUpgradeTier(sim,owner,unitType){
  const line=UNIT_UPGRADE_LINES[unitType];
  if(!line)return 0;
  const tech=sim?.players?.[owner]?.tech;
  if(!tech)return 0;
  if((tech[line[2].tech]||0)>0)return 2;
  if((tech[line[1].tech]||0)>0)return 1;
  return 0;
}

export function unitUpgradeSpec(sim,owner,unitType){
  const line=UNIT_UPGRADE_LINES[unitType];
  if(!line)return null;
  return line[unitUpgradeTier(sim,owner,unitType)]||line[0];
}

export function unitLineDisplayName(sim,unitType,owner=0,fallback=''){
  const spec=unitUpgradeSpec(sim,owner,unitType);
  return spec?spec.name:fallback;
}

export function unitVisualTierKey(sim,entity){
  if(!entity||entity.kind!=='unit')return null;
  const spec=unitUpgradeSpec(sim,entity.owner,entity.type);
  return spec?.visualKey||null;
}

export function unitTierSignature(sim,entity){
  if(!entity||entity.kind!=='unit')return '';
  const tier=unitUpgradeTier(sim,entity.owner,entity.type);
  return tier>0?`${entity.type}:t${tier}`:'';
}
