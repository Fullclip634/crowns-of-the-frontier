import {captureFog,restoreFog} from './fog-snapshot.js';
import {LIMESTONE_VALE,LEGACY_VALE,LEGACY_VALE_SIZE,isLimestoneVale,valeCliffAt,valeBuildBlocked} from './limestone-vale.js';
import {buildLimestoneScenario} from './limestone-scenario.js';
import {EPIC_TERRAIN_RULES_VERSION,MEDIEVAL_EXPANSION_RULES_VERSION,IMPERIAL_UPGRADES_RULES_VERSION,STARTING_SETTLEMENT_RULES_VERSION,WORLD_POLISH_RULES_VERSION,SIMULATION_RULES_VERSION} from './replay.js';
import {isUnitUpgradeTech,unitUpgradePrerequisitesMet,unitUpgradeSpec} from './unit-upgrades.js';
import {setupEndlessCitadel,spawnEndlessWave} from './endless-siege.js';
import {retireDeadUnits} from './dead-unit-cleanup.js';
import {revealVisionCircle} from './vision-circle.js';
import {takeFromResource,revealResourceChanges,serializeResourceMemory,restoreResourceMemory} from './resource-vision.js';
import {installFrontiers} from './frontiers.js';
import {findPath,clearSegment,unitNavigationGrid,navigationRegions} from './navigation.js';
import {installTactics,formationSlot,formationDestinations} from './tactics.js';
import {installCommanderAI} from './commander-ai.js';
import {installCampaigns} from './campaigns.js';
import {installCustomBattle,normalizeBattle,BATTLE_SIZES} from './custom-battle.js';
import {SpatialBuckets,forEachNearbyUnit} from './spatial-buckets.js';
import {placementCollision,recordPlacementAppend,wallBlockedByHostileUnits} from './placement-obstacles.js';
import {connectWall,restoreWallLinks,blockWallConnections,wallLinePoints,wallEndpointTree} from './walls.js';
import {wallPlacementPlan} from './wall-placement.js';
import {gateConversionPlan,gatePlacementPlan} from './gate-conversion.js';
import {plantStartingForests,reservedStartingLand} from './starting-forests.js';
import {groupFieldForests} from './field-forests.js';
import {installGarrison} from './garrison.js';
import {installProjectileCombat} from './projectile-combat.js';
import {mechanicalUnit,healableUnit,repairableTarget,repairMechanical,peekBuildingWorkFactor,recordBuildingWork} from './maintenance.js';
import {gatheringRange,gatheringApproach,gatheringPathRange} from './work-ranges.js';
import {constructionFace,constructionHeading} from './construction-contact.js';
import {approachConstruction,approachMelee,saveApproaches,restoreApproaches} from './construction-approach.js';
import {meleeBuildingAttack,meleeReach,meleeSurfaceDistance,meleeHeading,meleeMinClearance,buildingClearanceStep,fortificationStepClear,clampFortificationStep,alliedGatePathClearance} from './melee-contact.js';
import {bridgeAt,bridgeFootprint,clearSavedBridgeResources,bridgeRoadHalfWidth} from './bridge-layout.js';
import {blockBridgeNavigation,bridgeStepClear,bridgeUnitClearance,restoreBridgeOccupants} from './bridge-navigation.js';
import {WORLD, UNITS, BUILDINGS, TECHS, AGE_COSTS, FACTIONS, DIFFICULTIES, MISSIONS, seededRandom,availableTo,classicOpponentFaction} from './data.js';
import {wallBaseHP,wallArmorBonus,isFortifiable,FORTIFIED_WALL_TECH,wallBuildCost,wallBuildCostForTier,wallBuildTime,wallRepairProfile,wallTier} from './fortified-walls.js';
import {FORTIFICATIONS_RULES_VERSION} from './replay.js';
import {tacticalHeight,localReferenceHeight,terrainPhase,highGroundMultiplier,elevationVisionBonus,terrainMoveFactor,biomeVisionModifier,tacticalTerrainEnabled} from './terrain-elevation.js';
import {barrierHash,stampBarriersOnGrid,barrierCollision,applyMapGeography,buildNaturalFortifiedBase} from './terrain-barriers.js';
import {channelAt,fordAt,dryBankFootprint,drySettlementStart,landBank,waterChannels} from './map-water.js';
import {ravineRoadAt} from './terrain-layout.js';
import {deployCampaignTroops,legacyCampaignReplay,tickCampaignAttacks} from './campaign-attacks.js';
import {deploySurvivalWave,placeSkirmishShrines,recoverSurvivalAttacker,usesSkirmishRules} from './skirmish-modes.js';
import {biomeProfile,EPIC_FRONTIER_MAPS} from './terrain-biomes.js';
import {seedDeerHerds,seedCountrysideLivestock,tickWildlife,canGatherWildlife,huntWildlife} from './wildlife.js';
import {installMedievalMechanics,seedSacredRelics} from './medieval-mechanics.js';
import {tickHeroesAndWonders,awardHeroExperience,wonderPowerFor,HERO_DEFS,isHeroUnit,triggerHeroSkill,heroAttackMultiplier,heroArmorBonus} from './heroes.js';
import {closestCandidates} from './closest-candidates.js';
import {navalPairClearance,separationUnitVector,resolveNavalSpacing,navalDestinationOccupied} from './naval-spacing.js';
import {BATTLEFIELD_LAYOUT_VERSION,replaceSkirmishStone,replaceSkirmishDeposits,spaceStartingBuildings} from './battlefield-start.js';
import {unitAttackRange,ensureGuardPost,applyRallyOrder,alertNearbyDefenders,pickCombatTarget,pickBuildingTarget} from './combat-targeting.js';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export const distance=(a,b)=>Math.sqrt((a.x-b.x)**2+(a.z-b.z)**2);
const CELL=2;
const FIELD_RECOVERY_DELAY=8,FIELD_RECOVERY_RADIUS=18,FIELD_RECOVERY_RATE=.015;
const landGrids=new Map();

function baseLandGrid(sim){
  const size=sim.gridSize,custom=sim.isWater!==Simulation.prototype.isWater;
  const key=custom?null:`${sim.options.map}:${size}:${sim.halfWorld}`;
  if(key&&landGrids.has(key))return landGrids.get(key);
  const base=new Uint8Array(size*size);
  const limestone=isLimestoneVale(sim.options.map);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const wx=x*CELL-sim.halfWorld+1,wz=z*CELL-sim.halfWorld+1;
    if(sim.isWater(wx,wz)||limestone&&valeCliffAt(wx,wz,.8,sim.options.map))base[z*size+x]=1;
  }
  blockBridgeNavigation(sim,base);
  if(key)landGrids.set(key,base);
  return base;
}

// Replenish only resources lost to water or the map edge during relocation.
function replaceMissingShoreResources(sim,owner){
  const {start}=sim.players[owner],{map}=sim.options,bank=landBank(map,start.x,start.z);
  const limit=sim.halfWorld-5,supplyRange=42,available=new Set();
  for(const entity of sim.entities){
    if(entity.kind==='resource'&&!entity.water&&distance(entity,start)<=supplyRange&&landBank(map,entity.x,entity.z)===bank)available.add(entity.type);
  }
  for(const [type,amount] of [['wood',220],['food',350],['gold',1800],['stone',1800]]){
    if(available.has(type))continue;
    let reserve=null;
    for(const radius of [16,22,29,36]){
      for(let i=0;i<24;i++){
        const angle=i*Math.PI/12,x=start.x+Math.cos(angle)*radius,z=start.z+Math.sin(angle)*radius;
        if(Math.abs(x)>limit||Math.abs(z)>limit||!dryBankFootprint(map,x,z,2,bank)||sim.startClearing(x,z))continue;
        if(sim.entities.some(entity=>distance(entity,{x,z})<entity.r+3))continue;
        reserve={x,z};
        break;
      }
      if(reserve)break;
    }
    if(reserve)sim.addNaturalResource(type,reserve.x,reserve.z,amount);
  }
}

export class Simulation {
  constructor(options={},restoring=false) {
    this.options={mode:'skirmish',faction:'alder',difficulty:'normal',map:'highlands',seed:2026,...options};
    this.mission=MISSIONS.find(m=>m.id===this.options.mode);if(this.mission?.map)this.options.map=this.mission.map;
    if(this.options.map===LIMESTONE_VALE&&(restoring||options.replay)&&options.map!==LIMESTONE_VALE)this.options.map=LEGACY_VALE;
    if(this.options.map===LIMESTONE_VALE&&!restoring&&!options.replay)this.options.valeSettlements=1;
    if(this.options.mode==='siege')this.options.map='ironpass';
    if(this.options.mode==='custom')this.options=normalizeBattle(this.options);
    if(!restoring&&this.options.mode!=='custom'&&usesSkirmishRules(this))this.options.skirmishSimulation=1;
    this.simulationRules=this.options.replay?(this.options.simulationRules??0):SIMULATION_RULES_VERSION;
    this.options.simulationRules=this.simulationRules;
    this.battlefieldLayout=restoring||this.options.replay?(this.options.battlefieldLayout??0):BATTLEFIELD_LAYOUT_VERSION;
    if(this.battlefieldLayout>0)this.options.battlefieldLayout=this.battlefieldLayout;
    const defaultMapSize=['timbervale','bastion','ironpass','blackwood','ironring','sunderedpass','oakhold','threecrowns','emberroad','frostvale',...EPIC_FRONTIER_MAPS].includes(this.options.map)?240:WORLD;
    const requestedSize=this.options.map===LEGACY_VALE?LEGACY_VALE_SIZE:this.mission?(this.mission.worldSize||WORLD):(Number(this.options.worldSize)||BATTLE_SIZES[this.options.mapSize]?.size||defaultMapSize);
    this.worldSize=this.options.mode==='custom'?this.options.worldSize:requestedSize;this.halfWorld=this.worldSize/2;this.gridSize=this.worldSize/CELL;
    this.rng=seededRandom(this.options.seed);this.entities=[];this.barriers=[];this.battlefieldProps=[];this.nextId=1;this.time=0;this.revision=0;
    this.listeners=[];this.events=[];this.ended=null;this.wave=0;this.nextWave=90;this.hold=0;this.enemyHold=0;this.wonderTime=[0,0];
    this.stats={gathered:0,kills:0,lost:0,built:0,trained:0};this.tutorialStep=0;this.tutorialFlags={};this.grids={};
    this.explored=new Uint8Array(this.gridSize*this.gridSize);this.visible=new Uint8Array(this.gridSize*this.gridSize);this.fogClock=0;this.fogRevision=0;this.aiClock=0;this.nextAttack=DIFFICULTIES[this.options.difficulty].attack;
    this.players=this.options.mode==='custom'?this.options.slots.map(slot=>({...this.makePlayer(slot.faction),...slot})):[this.makePlayer(this.options.faction),this.makePlayer(classicOpponentFaction(this.options.faction))];
    this.initialize();
    if(!restoring&&this.battlefieldLayout>=5&&clearSavedBridgeResources(this).size)this.updateFog();
    this.startingSites=this.entities
      .filter(e=>e.kind==='building'&&e.owner>=0&&!['wall','gate','tower','bombard','farm'].includes(e.type))
      .map(({x,z,r,owner,type})=>({x,z,r,owner,type}));
  }
  makePlayer(faction){return {faction,resources:{food:550,wood:550,gold:250,stone:250},age:0,formation:'square',tech:Object.fromEntries(Object.keys(TECHS).map(type=>[type,0])),agePending:false};}
  on(fn){this.listeners.push(fn);}
  emit(type,data={}){const event={type,...data};this.events.push(event);for(const fn of this.listeners)fn(event);}
  get(id){return this.entities.find(e=>e.id===id&&e.hp>0);}
  // The unit/building/shrine shortlist (plus per-owner unit/building buckets)
  // is rebuilt at most once per tick and shared by owned(), count(), visibility,
  // fog, and rendering without altering entity order or determinism.
  ensureCandidateCache(){
    let cache=this.ownedCandidates;
    if(!cache||cache.entities!==this.entities||cache.length!==this.entities.length||cache.time!==this.time||cache.revision!==this.revision){
      cache={entities:this.entities,length:this.entities.length,time:this.time,revision:this.revision,unit:[],building:[],shrine:[],relic:[],nonWood:[],unitByOwner:new Map(),buildingByOwner:new Map()};
      for(const e of this.entities){
        if(e.kind==='unit'){
          cache.unit.push(e);
          let list=cache.unitByOwner.get(e.owner);
          if(!list){list=[];cache.unitByOwner.set(e.owner,list);}
          list.push(e);
        }else if(e.kind==='building'){
          cache.building.push(e);
          let list=cache.buildingByOwner.get(e.owner);
          if(!list){list=[];cache.buildingByOwner.set(e.owner,list);}
          list.push(e);
        }else if(e.kind==='shrine'){
          cache.shrine.push(e);
        }else if(e.kind==='relic'){
          cache.relic.push(e);
        }
        if(!(e.kind==='resource'&&e.type==='wood'))cache.nonWood.push(e);
      }
      this.ownedCandidates=cache;
    }
    return cache;
  }
  candidatesFor(kind){
    if(kind!=='unit'&&kind!=='building'&&kind!=='shrine'&&kind!=='relic'&&kind!=='nonWood')return this.entities;
    return this.ensureCandidateCache()[kind];
  }
  ownedCandidatesFor(owner,kind){
    // Per-owner buckets are used during tick() where entity ownership is controlled
    // by the simulation (and Oakhold liberation clears ownedCandidates). Outside tick(),
    // fall back to the live kind shortlist so direct owner mutations stay immediately visible.
    if(this.ownerIndexActive){
      if(kind==='unit')return this.ensureCandidateCache().unitByOwner.get(owner)||[];
      if(kind==='building')return this.ensureCandidateCache().buildingByOwner.get(owner)||[];
    }
    return this.candidatesFor(kind);
  }
  owned(owner,kind,type){
    const candidates=this.ownedCandidatesFor(owner,kind);
    // Keep life, ownership and type live; callers receive their own array.
    const result=[];for(const e of candidates)if(e.hp>0&&e.owner===owner&&(!kind||e.kind===kind)&&(!type||e.type===type))result.push(e);return result;
  }
  // Counting is the common case and must not allocate a result array; the AI
  // asks for population and capacity many times per decision.
  count(owner,kind,type){
    let total=0;for(const e of this.ownedCandidatesFor(owner,kind))if(e.hp>0&&e.owner===owner&&(!kind||e.kind===kind)&&(!type||e.type===type))total++;return total;
  }
  faction(owner){return FACTIONS[this.players[owner].faction];}
  allied(a,b){return a>=0&&b>=0&&!!this.players[a]&&!!this.players[b]&&(this.players[a].team??a)===(this.players[b].team??b);}
  hostile(a,b){return a>=0&&b>=0&&!!this.players[a]&&!!this.players[b]&&!this.allied(a,b)&&!this.players[a].defeated&&!this.players[b].defeated;}
  difficulty(owner=1){return this.players[owner]?.difficulty||this.options.difficulty;}
  startClearing(x,z){
    if(bridgeFootprint(this.options.map,x,z,8)||ravineRoadAt(this.options.map,x,z))return true;
    const custom=this.options.mode==='custom',bases=this.spawnPositions;
    if(custom?this.players.some(player=>player.start&&Math.hypot(x-player.start.x,z-player.start.z-16)<11):Math.min(Math.hypot(x+36,z-49),Math.hypot(x-36,z+49),...(bases?[Math.hypot(x-(bases[0].x+3),z-(bases[0].z+19)),Math.hypot(x-(bases[1].x-4),z-(bases[1].z-15))]:[]))<12)return true;
    if(this.options.map!=='coast')return false;
    return custom?this.players.some(player=>player.start&&Math.hypot(x-Math.sin(player.start.z*.03)*2-Math.sign(player.start.x)*20,z-player.start.z)<8):Math.min(Math.hypot(x+19,z-25),Math.hypot(x-19,z+25),...(bases?[Math.hypot(x+19,z-(bases[0].z-5)),Math.hypot(x-19,z-(bases[1].z+9))]:[]))<8;
  }
  initialize(){
    if(this.mission?.map===LIMESTONE_VALE)return buildLimestoneScenario(this);
    const m=this.options.mode,mission=this.mission, peaceful=m==='sandbox'||m==='tutorial', survival=m==='survival'||mission?.survival;
    const mapScale=this.worldSize/WORLD,scale=mission?1:mapScale,shift=!mission&&scale>1;
    // Grand 320x320 classic campaigns anchor Player 0 deep in the southwest frontier
    // (-104, 86) and Enemy 1 far across the northeast realm (106, -90) — ~274m apart
    // (standard AoE2/AoE4 campaign scale with wide contested midfield & spacious valleys).
    const expandedMission=Boolean(mission&&!mission.actFour&&this.worldSize>WORLD);
    const coastalMission=expandedMission&&(mission.map==='coast'||mission.map==='valley');
    let dx0=expandedMission?(coastalMission?-61:-65):(shift?Math.round(-44*scale)-(-39):0);
    let dz0=expandedMission?(coastalMission?52:56):(shift?Math.round(35*scale)-30:0);
    let dx1=expandedMission?(coastalMission?62:66):(mission?0:Math.round(46*scale)-40);
    let dz1=expandedMission?(coastalMission?-50:-56):(mission?0:Math.round(-39*scale)-(-34));
    // Put Chapter VI's coastal capital within siege galleon range. The
    // northern shore keeps it distant from the player's starting harbor.
    if(m==='campaign6'&&!legacyCampaignReplay(this)){dx1=-1;dz1=-103;}
    if(m==='tides'&&usesSkirmishRules(this)){dx0=0;dx1=-1;}
    this.spawnPositions=[{x:-39+dx0,z:30+dz0},{x:40+dx1,z:-34+dz1}];
    this.players.forEach((p,i)=>{p.start=this.spawnPositions[i]||this.spawnPositions[0];p.age=m==='deathmatch'?3:(m==='regicide'||m==='siege')?2:mission?.age||0;});
    if(m==='regicide')this.players.forEach(p=>p.resources={food:1000,wood:1000,gold:650,stone:650});
    if(m==='deathmatch'){this.players.forEach(p=>p.resources={food:10000,wood:10000,gold:6000,stone:4000});this.nextAttack=Math.min(this.nextAttack,65);}
    if(m==='siege'){this.players.forEach(p=>p.resources={food:1400,wood:1400,gold:1000,stone:1200});this.nextAttack=Math.min(this.nextAttack,75);}
    if(m==='sandbox'){this.players[0].resources={food:6000,wood:6000,gold:6000,stone:6000};this.players[0].age=3;}
    if(survival){this.players[0].resources={food:1000,wood:1100,gold:600,stone:800};this.players[0].age=Math.max(1,this.players[0].age);}
    this.addBuilding('towncenter',0,-39+dx0,30+dz0,true);
    this.addBuilding('house',0,-48+dx0,20+dz0,true);this.addBuilding('house',0,-30+dx0,40+dz0,true);
    this.addBuilding('mill',0,-49+dx0,36+dz0,true);
    this.addBuilding('barracks',0,-27+dx0,24+dz0,true);
    const startWorkers=mission?.age?12:(m==='deathmatch'||m==='siege')?10:8;
    for(let i=0;i<startWorkers;i++)this.addUnit('villager',0,-43+dx0+(i%4)*2.4,43+dz0+Math.floor(i/4)*2.4);
    this.addUnit('scout',0,-27+dx0,33+dz0);
    if(m==='regicide')this.addUnit('king',0,-39+dx0,21+dz0);
    if(m==='deathmatch'){
      this.addBuilding('range',0,-47+dx0,10+dz0,true);this.addBuilding('stable',0,-24+dx0,13+dz0,true);
      this.addBuilding('workshop',0,-19+dx0,33+dz0,true);this.addBuilding('blacksmith',0,-40+dx0,15+dz0,true);
      this.addBuilding('house',0,-55+dx0,28+dz0,true);this.addBuilding('house',0,-36+dx0,48+dz0,true);
    }
    if(m==='siege'){
      this.addBuilding('keep',0,(this.battlefieldLayout>=1?-35:-28)+dx0,(this.battlefieldLayout>=1?19:20)+dz0,true);this.addBuilding('range',0,-49+dx0,17+dz0,true);
      this.addBuilding('blacksmith',0,-51+dx0,42+dz0,true);this.addBuilding('stable',0,-27+dx0,40+dz0,true);
      const garrison=['spearman','spearman','spearman','spearman','archer','archer','archer','archer','swordsman','swordsman','knight','knight'];
      garrison.forEach((type,i)=>this.addUnit(type,0,-35+dx0+(i%4)*2.2,22+dz0-Math.floor(i/4)*2.2));
    }
    if(survival||mission?.age){for(let i=0;i<8;i++)this.addUnit(i%3?'spearman':'archer',0,-23+dx0+i%4*2,34+dz0+Math.floor(i/4)*2);this.addBuilding('range',0,-47+dx0,10+dz0,true);}
    if(!peaceful&&!survival&&m!=='endless'){
      this.addBuilding('towncenter',1,40+dx1,-34+dz1,true);this.addBuilding('house',1,51+dx1,-26+dz1,true);this.addBuilding('house',1,29+dx1,-43+dz1,true);this.addBuilding('barracks',1,(shift||expandedMission?28+dx1:33),(shift||expandedMission?-24+dz1:-28),true);this.addBuilding('mill',1,49+dx1,-44+dz1,true);
      for(let i=0;i<(mission?.age?12:(m==='deathmatch'||m==='siege')?10:8);i++)this.addUnit('villager',1,33+dx1+i%4*2,-43+dz1-Math.floor(i/4)*2);
      const count=m==='siege'?0:(mission?.enemies??5);
      if(m==='regicide')this.addUnit('king',1,40+dx1,-43+dz1);
      for(let i=0;i<count;i++)this.addUnit(this.players[1].age>=2&&i%4===0?'knight':this.players[1].age>=1&&i%3===0?'archer':'spearman',1,25+dx1+i%6*2,-35+dz1-Math.floor(i/6)*2);
      if(m==='deathmatch'){
        this.addBuilding('range',1,48+dx1,-14+dz1,true);this.addBuilding('stable',1,25+dx1,-17+dz1,true);
        this.addBuilding('workshop',1,20+dx1,-37+dz1,true);this.addBuilding('blacksmith',1,41+dx1,-19+dz1,true);
        this.addBuilding('house',1,56+dx1,-32+dz1,true);this.addBuilding('house',1,37+dx1,-52+dz1,true);
      }
      if(m==='siege'){
        if(this.options.multiplayer){
          this.addBuilding('keep',1,(this.battlefieldLayout>=1?35:28)+dx1,(this.battlefieldLayout>=1?-19:-20)+dz1,true);this.addBuilding('range',1,49+dx1,-17+dz1,true);
          this.addBuilding('blacksmith',1,51+dx1,-42+dz1,true);this.addBuilding('stable',1,27+dx1,-40+dz1,true);
        }else{
          this.addBuilding('keep',1,(this.battlefieldLayout>=1?37:29)+dx1,(this.battlefieldLayout>=1?-48:-23)+dz1,true);this.addBuilding('workshop',1,24+dx1,-39+dz1,true);
          this.addBuilding('range',1,51+dx1,-22+dz1,true);this.addBuilding('stable',1,38+dx1,-18+dz1,true);
          this.addBuilding('blacksmith',1,53+dx1,-38+dz1,true);
          this.addBuilding('tower',1,21+dx1,-27+dz1,true);this.addBuilding('tower',1,35+dx1,-12+dz1,true);
          const vanguard=['ram','ram','catapult','knight','knight','knight','knight','swordsman','swordsman','swordsman','swordsman','archer','archer','archer','archer'];
          vanguard.forEach((type,i)=>this.addUnit(type,1,19+dx1+(i%5)*2.4,-22+dz1+Math.floor(i/5)*2.4));
        }
      }
      if(mission?.age>=1)this.addBuilding('range',1,52+dx1,-12+dz1,true);
      if(mission?.age>=2){this.addBuilding('stable',1,37+dx1,-13+dz1,true);this.addBuilding('blacksmith',1,58+dx1,-38+dz1,true);}
      if(mission?.fortress){
        this.addBuilding('keep',1,35+dx1,-49+dz1,true);this.addBuilding('tower',1,18+dx1,-20+dz1,true);this.addBuilding('tower',1,53+dx1,-4+dz1,true);
        if(this.battlefieldLayout<2){
          for(let x=15;x<=62;x+=3)if(Math.abs(x-36)>4)this.addBuilding('wall',1,x+dx1,-5+dz1,true);
          this.addBuilding('gate',1,36+dx1,-5+dz1,true);
        }
      }
    }
    const movedStarts=[];
    // Keep the opening army, buildings and nearby resource offsets on one bank.
    if(!mission&&waterChannels(this.options.map).length)for(let owner=0;owner<2;owner++){
      const start=this.spawnPositions[owner],sites=this.entities.filter(entity=>entity.owner===owner);
      const dry=drySettlementStart(this.options.map,this.halfWorld,start,sites);
      if(dry===start)continue;
      const dx=dry.x-start.x,dz=dry.z-start.z;
      for(const site of sites){site.x+=dx;site.z+=dz;}
      this.players[owner].start=this.spawnPositions[owner]=dry;
      movedStarts.push(owner);
      if(owner===0){dx0+=dx;dz0+=dz;}else{dx1+=dx;dz1+=dz;}
    }
    if(this.battlefieldLayout>=1)spaceStartingBuildings(this);
    // Mirrored resources give both starting settlements the same opportunities.
    const clusters=[[-57,15,'wood',20,true],[-13,49,'wood',22,true],[-53,51,'food',7,true],[-24,15,'gold',5,true],[-57,30,'stone',5,true],[-58,-32,'wood',25,false],[-25,-40,'gold',7,false],[-16,-16,'stone',6,false],[-14,13,'food',7,false],[-65,64,'wood',18,false]];
    const edgeLimit=this.halfWorld-5;
    const equalizeStone=!mission&&m==='skirmish'&&this.simulationRules>=STARTING_SETTLEMENT_RULES_VERSION;
    const equalizeAll=!mission&&m==='skirmish'&&this.simulationRules>=WORLD_POLISH_RULES_VERSION;
    const plannedVeins=[];
    for(const [x,z,type,count,local]of clusters)for(const sign of [1,-1])for(let i=0;i<count;i++){
      const bx=local?x*sign+(sign===1?dx0:dx1):x*sign*mapScale,bz=local?z*sign+(sign===1?dz0:dz1):z*sign*mapScale;
      const nx=clamp(bx+(this.rng()-.5)*(type==='wood'?18:7),-edgeLimit,edgeLimit),nz=clamp(bz+(this.rng()-.5)*(type==='wood'?18:7),-edgeLimit,edgeLimit);
      if(type==='wood'&&reservedStartingLand(this,nx,nz))continue;
      const point={x:nx,z:nz};
      const trackDeposit=equalizeAll&&local&&(type==='stone'||type==='gold'||type==='food')||equalizeStone&&local&&type==='stone';
      const vein=trackDeposit?{owner:sign===1?0:1,type,amount:type==='food'?350:1800,point}:null;
      if(vein)plannedVeins.push(vein);
      if(this.entities.some(e=>e.kind==='building'&&distance(e,point)<e.r+3)||this.isWater(nx,nz)||this.startClearing(nx,nz))continue;
      const resource=this.addNaturalResource(type,nx,nz,type==='wood'?220:type==='food'?350:1800);
      if(vein){vein.deposit=resource;resource.startDeposit=vein.owner;}
    }
    const span=145*mapScale;
    for(let i=0;i<28;i++){const x=(this.rng()-.5)*span,z=(this.rng()-.5)*span;if(!this.isWater(x,z)&&!reservedStartingLand(this,x,z)&&!this.startClearing(x,z)&&!this.entities.some(e=>e.kind==='building'&&distance(e,{x,z})<e.r+5))this.addNaturalResource('wood',x,z,240);}
    if(this.options.map==='winter')for(let i=0;i<85;i++){const x=(this.rng()-.5)*span,z=(this.rng()-.5)*span;if(!reservedStartingLand(this,x,z)&&!this.startClearing(x,z)&&!this.entities.some(e=>e.kind==='building'&&distance(e,{x,z})<e.r+6))this.addNaturalResource('wood',x,z,260);}
    if(this.options.map==='canyon'){
      if(this.simulationRules>=WORLD_POLISH_RULES_VERSION){
        for(let i=0;i<18;i++){
          const type=i%2?'stone':'gold';
          let placed=false;
          for(let attempt=0;attempt<18&&!placed;attempt++){
            const x=(this.rng()-.5)*28*mapScale,z=(this.rng()-.5)*65*mapScale;
            if(this.isWater(x,z)||this.startClearing(x,z))continue;
            if(this.entities.some(e=>e.hp>0&&((e.kind==='building'&&distance(e,{x,z})<e.r+3)||(e.kind==='resource'&&!e.water&&(e.type==='gold'||e.type==='stone')&&distance(e,{x,z})<3.0))))continue;
            this.addNaturalResource(type,x,z,2200);
            placed=true;
          }
        }
      }else for(let i=0;i<18;i++){const x=(this.rng()-.5)*28*mapScale,z=(this.rng()-.5)*65*mapScale;this.addNaturalResource(i%2?'stone':'gold',x,z,2200);}
    }
    // New biomes carry their own economy: arid/volcanic/highland worlds are
    // mineral rich and timber poor, woodlands and valleys reverse that. The
    // amounts use the same seeded RNG, so replays and saves stay deterministic.
    if(this.mapSupportsTacticalTerrain()){
      const profile=biomeProfile(this.options.map);
      for(const [type,factor]of [['wood',profile.wood],['food',profile.food],['gold',profile.gold],['stone',profile.stone]]){
        const extra=Math.round(Math.max(0,factor-1)*26)-Math.round(Math.max(0,1-factor)*10);
        for(let i=0;i<extra;i++){
          const x=(this.rng()-.5)*140*mapScale,z=(this.rng()-.5)*140*mapScale;
          if(this.isWater(x,z)||reservedStartingLand(this,x,z)||this.startClearing(x,z)||this.entities.some(e=>e.kind==='building'&&distance(e,{x,z})<e.r+4))continue;
          this.addNaturalResource(type,x,z,type==='wood'?220:type==='food'?350:1800);
        }
        if(this.simulationRules>=WORLD_POLISH_RULES_VERSION&&extra<0){
          const pool=this.entities.filter(e=>e.hp>0&&e.kind==='resource'&&!e.water&&e.type===type&&e.startDeposit===undefined&&e.startForest===undefined&&!this.spawnPositions.some(p=>distance(e,p)<38));
          const removeCount=Math.min(pool.length,type==='wood'?Math.round(-extra*14):-extra);
          for(let i=0;i<removeCount&&pool.length>0;i++){
            const pick=Math.floor(this.rng()*pool.length);
            pool[pick].hp=0;
            pool.splice(pick,1);
          }
        }
      }
    }
    if(mapScale>1){
      const extraScattered=Math.round(140*(mapScale-1));
      for(let i=0;i<extraScattered;i++){
        const x=(this.rng()-.5)*(this.worldSize-16),z=(this.rng()-.5)*(this.worldSize-16);
        if(this.isWater(x,z)||reservedStartingLand(this,x,z)||this.startClearing(x,z)||this.entities.some(e=>e.kind==='building'&&distance(e,{x,z})<e.r+6))continue;
        this.addNaturalResource(i%19===0?'gold':i%23===0?'stone':'wood',x,z,i%19===0||i%23===0?2200:260);
      }
    }
    if(m==='dominion'||mission?.dominion){const shrineScale=expandedMission?1.75:scale;for(const [x,z]of [[-26*shrineScale,-23*shrineScale],[3,1],[28*shrineScale,25*shrineScale]])this.addShrine(x,z);}
    plantStartingForests(this);
    groupFieldForests(this);
    if(!mission)applyMapGeography(this);
    if(plannedVeins.length){
      if(equalizeAll)replaceSkirmishDeposits(this,plannedVeins);
      else replaceSkirmishStone(this,plannedVeins);
    }
    const legacyDeerMaps=[...EPIC_FRONTIER_MAPS,'timbervale','oakhold','threecrowns','frostvale','ironring','sunderedpass'];
    const livingDeerMaps=[...legacyDeerMaps,'highlands','valley','desert','winter','rivers','woodland','riverland','blackwood','bastion'];
    const worldPolishDeerMaps=[...livingDeerMaps,'tundra','highland','archipelago','ironpass','coast','canyon'];
    if(!mission&&m!=='tutorial'&&(legacyDeerMaps.includes(this.options.map)||(this.simulationRules>=MEDIEVAL_EXPANSION_RULES_VERSION&&livingDeerMaps.includes(this.options.map))||(this.simulationRules>=WORLD_POLISH_RULES_VERSION&&worldPolishDeerMaps.includes(this.options.map))))seedDeerHerds(this);
    seedCountrysideLivestock(this);
    seedSacredRelics(this);
    if(m==='koth'){
      let spot={x:0,z:0},found=false;
      for(let r=0;r<=36&&!found;r+=3){
        const steps=r===0?1:16;
        for(let i=0;i<steps;i++){
          const a=i*Math.PI*2/steps,x=Math.cos(a)*r,z=Math.sin(a)*r;
          if(this.isWater(x,z)||bridgeFootprint(this.options.map,x,z,5))continue;
          if(this.barriers.some(b=>Math.hypot(b.x-x,b.z-z)<b.r+4))continue;
          if(this.entities.some(e=>e.hp>0&&e.kind==='building'&&distance(e,{x,z})<e.r+5))continue;
          spot={x,z};found=true;break;
        }
      }
      for(const e of this.entities)if(e.hp>0&&e.kind==='resource'&&!e.water&&distance(e,spot)<7.5)e.hp=0;
      const monument=this.addShrine(spot.x,spot.z);
      monument.displayName='Crown monument';
      this.revision++;
    }
    if((m==='dominion'||m==='koth')&&usesSkirmishRules(this))placeSkirmishShrines(this);
    if(m==='siege'){
      const tc0=this.spawnPositions[0],tc1=this.spawnPositions[1];
      buildNaturalFortifiedBase(this,0,tc0,{radius:27,gates:['north','east'],towers:true,complete:true,wallGaps:true,includeResources:false,keepClear:[{x:tc1.x,z:tc1.z,r:34},{x:0,z:0,r:16}],seedOffset:51,backToBorder:true});
      if(this.options.multiplayer)buildNaturalFortifiedBase(this,1,tc1,{radius:27,gates:['south','west'],towers:true,complete:true,wallGaps:true,includeResources:false,keepClear:[{x:tc0.x,z:tc0.z,r:34},{x:0,z:0,r:16}],seedOffset:73,backToBorder:true});
      this.revision++;
    }
    if(m==='endless'){
      setupEndlessCitadel(this);
    }
    for(const owner of movedStarts)replaceMissingShoreResources(this,owner);
    this.assignEconomy(0);this.assignEconomy(1);this.updateFog();
  }
  addResource(type,x,z,amount){const previousRevision=this.revision,e={id:this.nextId++,kind:'resource',type,x,z,hp:1,maxHp:1,amount,initialAmount:amount,r:type==='wood'?1.1:1.7,owner:-1};this.entities.push(e);if(['wood','gold','stone'].includes(type))this.revision++;recordPlacementAppend(this,e,previousRevision);return e;}
  addNaturalResource(type,x,z,baseAmount){return this.addResource(type,x,z,baseAmount*2);}
  addShrine(x,z){const e={id:this.nextId++,kind:'shrine',type:'shrine',x,z,hp:1,maxHp:1,r:3,owner:-1,progress:0,capturer:-1};this.entities.push(e);return e;}
  maxHP(e){const p=this.players[e.owner],f=this.faction(e.owner),d=e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type];const upgHp=e.kind==='unit'?(unitUpgradeSpec(this,e.owner,e.type)?.hpBonus||0):0;const base=(e.kind==='building'&&isFortifiable(e)?wallBaseHP(this,e):d.hp)+upgHp;const ironWonder=e.kind==='unit'&&(d.role==='siege'||e.type==='ironbreaker')&&wonderPowerFor(this,e.owner)?.faction==='iron'?1.35:1;const heroScale=e.kind==='unit'&&e.heroLevel>1?Math.pow(1.16,e.heroLevel-1):1;const vetScale=e.kind==='unit'&&!d.hero&&e.vetRank?1+e.vetRank*.10:1;const relicScale=e.kind==='unit'&&e.relicHpMult?e.relicHpMult:1;return base*(p.controller==='ai'?(p.aiHealth??100)/100:1)*(e.kind==='building'?f.buildingHP*(1+p.tech.fortification*.3):(1+p.age*.13)*(1+p.tech.armor*.15)*(d.role==='infantry'||d.role==='spear'?f.infantryHP:1)*(d.role==='siege'?(f.siegeHP||1):1)*ironWonder*heroScale*vetScale*relicScale);}
  addBuilding(type,owner,x,z,complete=false,layout){const d=BUILDINGS[type],previousRevision=this.revision;const e={id:this.nextId++,kind:'building',type,owner,x,z,r:d.r,hp:1,maxHp:1,progress:complete?1:0,queue:[],rally:null,cooldown:0};e.maxHp=this.maxHP(e);e.hp=complete?e.maxHp:e.maxHp*.12;if(type==='wall'||type==='gate'){e.builtTier=wallTier(this,e);e.buildCostPaid=layout?.buildCostPaid?{...layout.buildCostPaid}:this.cost(wallBuildCost(this,owner,type),owner,'building');if(type==='gate')e.locked=!!layout?.locked;}this.entities.push(e);if(layout?.angle!==undefined)e.wallAngle=layout.angle;if(layout?.links)e.wallLinks=layout.links;else if(!layout?.skipAutoLink)connectWall(e,this.entities);this.revision++;recordPlacementAppend(this,e,previousRevision);this.emit('spawn',{entity:e});return e;}
  addUnit(type,owner,x,z){const previousRevision=this.revision,d=UNITS[type],e={id:this.nextId++,kind:'unit',type,owner,x,z,r:d.radius??(type==='ram'||type==='trebuchet'?1.35:type==='catapult'?1.1:d.hero?.85:.65),hp:1,maxHp:1,order:null,orders:[],path:[],cooldown:0,carry:0,carryType:null,repath:0,stance:type==='king'?'hold':'aggressive',work:0};if(d.hero){e.displayName=HERO_DEFS[type]?.title||d.name;e.heroLevel=1;e.heroXp=0;e.autoCast=true;e.skillCooldowns=[0,0];}e.maxHp=this.maxHP(e);e.hp=e.maxHp;this.entities.push(e);recordPlacementAppend(this,e,previousRevision);this.emit('spawn',{entity:e});return e;}
  population(owner){return this.count(owner,'unit');}
  capacity(owner){const limit=this.options.populationLimit||160;let total=0;for(const e of this.candidatesFor('building'))if(e.hp>0&&e.owner===owner&&e.progress>=1)total+=BUILDINGS[e.type].cap||0;return Math.min(limit,total);}
  reservedPopulation(owner){let total=0;for(const e of this.candidatesFor('building'))if(e.hp>0&&e.owner===owner)for(const q of e.queue)if(q.kind==='unit')total++;return total;}
  cost(cost,owner=0,kind='',unitType=''){const f=this.faction(owner),factor=kind==='building'?f.cost:kind==='unit'&&UNITS[unitType]?.role==='siege'?(f.siegeCost||1):1;return Object.fromEntries(Object.entries(cost).map(([r,n])=>[r,Math.ceil(n*factor)]));}
  canAfford(cost,owner=0){return Object.entries(cost).every(([r,n])=>this.players[owner].resources[r]>=n);}
  spend(cost,owner){if(!this.canAfford(cost,owner))return false;for(const[r,n]of Object.entries(cost))this.players[owner].resources[r]-=n;return true;}
  fail(message,owner=0){this.emit('notice',{message,owner,tone:'warning'});return false;}
  buildValid(type,x,z,owner=0,ignored){const d=BUILDINGS[type];if(!d)return false;
    if(type==='gate'&&ignored===undefined)return gatePlacementPlan(this,x,z,owner).valid;
    if(Math.abs(x)>this.halfWorld-d.r-2||Math.abs(z)>this.halfWorld-d.r-2||this.isWater(x,z)||bridgeFootprint(this.options.map,x,z,d.r)||fordAt(this.options.map,x,z,d.r))return false;
    if(isLimestoneVale(this.options.map)&&valeBuildBlocked(x,z,d.r,this.options.map))return false;
    const edge=d.r;for(const dx of [-edge,0,edge])for(const dz of [-edge,0,edge])if(this.isWater(x+dx,z+dz))return false;
    if(owner===0&&!this.isVisible(x,z))return false;
    if(barrierCollision(this,type,x,z,d.r))return false;
    if(!(this.simulationRules<FORTIFICATIONS_RULES_VERSION)&&wallBlockedByHostileUnits(this,type,x,z,d.r,owner))return false;
    return !placementCollision(this,type,x,z,d.r,ignored);
  }
  build(type,x,z,workerIds,owner=0,append=false,layout){const d=BUILDINGS[type];if(!d||this.players[owner].age<d.age)return this.fail('Advance to the required age first.',owner);
    const workers=workerIds.map(id=>this.get(id)).filter(e=>e?.owner===owner&&e.type==='villager'&&!e.embarked);if(!workers.length)return this.fail('Select a villager to construct buildings.',owner);
    const gatePlan=type==='gate'&&layout?.angle===undefined?gatePlacementPlan(this,x,z,owner):null;
    if(gatePlan?!gatePlan.valid:!this.buildValid(type,x,z,owner))return this.fail('Choose open, visible land for this building.',owner);
    const buildCost=gatePlan?gatePlan.cost:this.cost(wallBuildCost(this,owner,type),owner,'building');
    if(!this.spend(buildCost,owner))return this.fail('Not enough resources.',owner);
    const paidCost={...buildCost};
    if(gatePlan?.sections.length){
      for(const wall of gatePlan.sections){
        const prior=wall.buildCostPaid||this.cost(wallBuildCostForTier(wall.builtTier||wallTier(this,wall),'wall'),owner,'building');
        for(const [r,n]of Object.entries(prior))paidCost[r]=(paidCost[r]||0)+n;
        wall.hp=0;wall.demolished=true;
      }
      for(const other of this.entities)if(other.hp>0&&other.wallLinks?.length)other.wallLinks=other.wallLinks.filter(id=>!gatePlan.ids.has(id));
    }
    const buildX=gatePlan?gatePlan.x:x,buildZ=gatePlan?gatePlan.z:z;
    const snappedGate=Boolean(gatePlan?.sections.length);
    const outerLinks=snappedGate?gatePlan.outer.filter(wall=>wall.hp>0).map(wall=>wall.id):null;
    const buildLayout={...layout,...(gatePlan&&gatePlan.angle!==undefined?{angle:gatePlan.angle}:{}),...(snappedGate?{skipAutoLink:true,links:outerLinks}:{}),...(type==='wall'||type==='gate'?{buildCostPaid:paidCost}:{})};
    const e=this.addBuilding(type,owner,buildX,buildZ,false,buildLayout);
    if(gatePlan?.outer.length){
      e.wallLinks??=[];
      for(const wall of gatePlan.outer){
        if(wall.hp<=0)continue;
        if(!e.wallLinks.includes(wall.id))e.wallLinks.push(wall.id);
        wall.wallLinks??=[];
        if(!wall.wallLinks.includes(e.id))wall.wallLinks.push(e.id);
      }
      this.revision++;
    }
    if(gatePlan?.ids.size){
      for(const u of this.owned(owner,'unit','villager')){
        if(u.order?.type==='build'&&gatePlan.ids.has(u.order.target))u.order.target=e.id;
        if(u.orders?.length)u.orders=u.orders.filter(o=>!(o.type==='build'&&gatePlan.ids.has(o.target)));
      }
    }
    this.command(workers.map(w=>w.id),{type:'build',target:e.id},append);this.tutorialFlags.build=true;return e;
  }
  buildWallLine(from,to,workerIds,owner=0,requireVisibility=false){
    if(!from||!to||![from.x,from.z,to.x,to.z].every(Number.isFinite)||[from.x,from.z,to.x,to.z].some(n=>Math.abs(n)>this.halfWorld))return[];
    const existing=this.owned(owner,'building','wall').filter(e=>distance(e,from)<1.8).sort((a,b)=>distance(a,from)-distance(b,from))[0],start=existing||from,built=[];
    const endWall=this.owned(owner,'building','wall').filter(e=>e!==existing&&distance(e,to)<1.8).sort((a,b)=>distance(a,to)-distance(b,to))[0];
    const exact=!!wallEndpointTree(this,start)&&!!(wallEndpointTree(this,to)||endWall),points=wallLinePoints(start,to,exact);
    for(let i=existing?1:0;i<points.length;i++){const point=points[i];if(requireVisibility&&!this.canSee(owner,point)){this.fail('Construct walls within your visible territory.',owner);break;}
      if(endWall&&distance(point,endWall)<1.8&&built.length&&distance(built.at(-1),endWall)<=3.35)break;
      const wall=this.build('wall',point.x,point.z,workerIds,owner,built.length>0);if(!wall)break;wall.wallRun=existing?.wallRun||built[0]?.id||wall.id;wall.wallIndex=(existing?.wallIndex||0)+built.length+1;built.push(wall);
    }return built;
  }
  buildWallDraft(start,end,workerIds,owner=0,requireVisibility=false,options=null){
    const plan=wallPlacementPlan(this,{start,end,corner:!!options?.corner,axisFirst:options?.axisFirst||'x'},workerIds,owner,requireVisibility);
    if(!plan.canBuild){this.fail(plan.message,owner);return [];}
    const built=[];
    for(const point of plan.segments){
      if(!point.valid||!point.affordable)continue;
      const wall=this.build('wall',point.x,point.z,workerIds,owner,built.length>0,{angle:point.angle??plan.angle});
      if(!wall)continue;
      wall.wallRun=built[0]?.id??wall.id;
      wall.wallIndex=built.length;
      if(point.supports.length)wall.wallSupports=point.supports;
      built.push(wall);
    }
    return built;
  }
  convertWallToGate(id,owner=0){
    const plan=gateConversionPlan(this,id,owner);
    if(!plan)return this.fail('Choose the middle of three uncontested, completed straight wall sections with space for a gatehouse.',owner);
    if(!this.spend(plan.cost,owner))return this.fail('Not enough resources for this gatehouse.',owner);
    const health=Math.min(...plan.sections.map(wall=>wall.hp/wall.maxHp));
    const paidCost={...plan.cost};
    for(const wall of plan.sections){
      const prior=wall.buildCostPaid||this.cost(wallBuildCostForTier(wall.builtTier||wallTier(this,wall),'wall'),owner,'building');
      for(const [r,n]of Object.entries(prior))paidCost[r]=(paidCost[r]||0)+n;
      wall.hp=0;wall.demolished=true;
    }
    const {x,z}=plan.center;
    const gate=this.addBuilding('gate',owner,x,z,true,{angle:plan.angle,links:plan.outer.map(wall=>wall.id),buildCostPaid:paidCost});
    gate.hp=gate.maxHp*health;
    for(const wall of plan.outer)wall.wallLinks=[...wall.wallLinks.filter(id=>!plan.ids.has(id)),gate.id];
    // Redirect or clear villager orders referencing the replaced wall sections.
    for(const u of this.owned(owner,'unit','villager')){
      if(u.order&&['build','repair'].includes(u.order.type)&&plan.ids.has(u.order.target)){
        u.order.target=gate.id;
        if(u.order.type==='build'&&gate.hp<gate.maxHp)u.order.type='repair';
        else if(u.order.type==='build')this.finishOrder(u);
      }
      if(u.orders?.length)u.orders=u.orders.filter(o=>!(o&&['build','repair'].includes(o.type)&&plan.ids.has(o.target)));
    }
    this.revision++;
    return gate;
  }
  setGateLock(gateId,locked,owner=0){
    const gate=this.get(gateId);
    if(!gate||gate.hp<=0||gate.kind!=='building'||gate.type!=='gate'||gate.owner!==owner)return false;
    const next=Boolean(locked);
    if(Boolean(gate.locked)===next)return next;
    gate.locked=next;
    this.revision++;
    this.emit('gate-lock',{entity:gate,locked:next,owner});
    return next;
  }
  toggleGateLock(gateId,owner=0){
    const gate=this.get(gateId);
    if(!gate||gate.hp<=0||gate.kind!=='building'||gate.type!=='gate'||gate.owner!==owner)return null;
    return this.setGateLock(gateId,!gate.locked,owner);
  }
  train(buildingId,type){const b=this.get(buildingId),d=UNITS[type];if(!b||b.kind!=='building'||b.progress<1||!d||!d.at.includes(b.type))return false;
    const owner=b.owner,p=this.players[owner];if(p.age<d.age)return this.fail('This troop requires a later age.',owner);
    if(!availableTo(d,p.faction))return this.fail('This troop belongs to another civilization.',owner);
    if(d.maxAlive){
      const alive=d.hero?this.owned(owner,'unit').filter(u=>UNITS[u.type]?.hero).length:this.count(owner,'unit',type);
      const queued=this.owned(owner,'building').reduce((n,site)=>n+site.queue.filter(q=>q.kind==='unit'&&(d.hero?UNITS[q.type]?.hero:q.type===type)).length,0);
      if(alive+queued>=d.maxAlive)return this.fail(d.hero?'Your Hero General is already on the field or being summoned.':'Maximum limit reached for this unit.',owner);
    }
    const capacity=this.capacity(owner);
    if(this.population(owner)+this.reservedPopulation(owner)>=capacity)return this.fail(capacity>=(this.options.populationLimit||160)?`Population limit reached (${this.options.populationLimit||160} per kingdom).`:'Housing capacity reached. Build another house.',owner);
    if(b.queue.length>=8)return this.fail('Training queue is full.',owner);
    const unitCost=this.cost(d.cost,owner,'unit',type);
    if(!this.spend(unitCost,owner))return this.fail('Not enough resources.',owner);
    b.queue.push({kind:'unit',type,remaining:d.time,total:d.time,cost:{...unitCost}});return true;
  }
  research(buildingId,type){const b=this.get(buildingId);if(!b||b.kind!=='building'||b.progress<1)return false;const p=this.players[b.owner];
    if(type==='age'){
      if(b.type!=='towncenter'||p.age>=3||p.agePending)return false;
      const cost=AGE_COSTS[p.age];if(!this.spend(cost,b.owner))return this.fail('Not enough food and gold to advance.',b.owner);
      p.agePending=true;b.queue.push({kind:'age',type,remaining:55+p.age*20,total:55+p.age*20,cost:{...cost}});return true;
    }
    const d=TECHS[type];if(!availableTo(d,p.faction)||!d.at.includes(b.type)||p.age<d.age||p.tech[type]>=Math.min(d.max,p.age+1))return false;
    if(isUnitUpgradeTech(type)&&this.simulationRules<IMPERIAL_UPGRADES_RULES_VERSION)return false;
    if(!unitUpgradePrerequisitesMet(p,type))return this.fail(`Research ${TECHS[d.requires]?.name||d.requires} first.`,b.owner);
    if(this.owned(b.owner,'building').some(e=>e.queue.some(q=>q.kind==='tech'&&q.type===type)))return this.fail('This technology is already being researched.',b.owner);
    const cost=Object.fromEntries(Object.entries(d.cost).map(([r,n])=>[r,n*(p.tech[type]+1)]));if(!this.spend(cost,b.owner))return this.fail('Not enough resources for research.',b.owner);
    b.queue.push({kind:'tech',type,remaining:d.time,total:d.time,cost});return true;
  }
  cancelQueue(buildingId,index,owner=0){const b=this.get(buildingId);if(!b||b.owner!==owner)return;const[q]=b.queue.splice(index,1);if(q){for(const[r,n]of Object.entries(q.cost))this.players[owner].resources[r]+=n;if(q.kind==='age')this.players[owner].agePending=false;}}
  demolish(buildingId,owner=0){const b=this.get(buildingId);if(!b||b.owner!==owner||b.kind!=='building')return false;
    if(b.type==='towncenter'&&this.owned(owner,'building','towncenter').length===1)return this.fail('Your last town center must stand.',owner);
    while(b.queue.length)this.cancelQueue(b.id,0,owner);const rate=b.progress<1?.7:.2;const refundBase=b.buildCostPaid&&Object.keys(b.buildCostPaid).length?b.buildCostPaid:isFortifiable(b)&&b.builtTier?this.cost(wallBuildCostForTier(b.builtTier,b.type),owner,'building'):this.cost(wallBuildCost(this,owner,b.type),owner,'building');for(const [r,n]of Object.entries(refundBase))this.players[owner].resources[r]+=Math.floor(n*rate);b.demolished=true;b.hp=0;this.revision++;this.emit('death',{entity:b});return true;
  }
  trade(resource,buy,owner=0){if(!['food','wood','stone'].includes(resource))return false;if(!this.owned(owner,'building','market').some(b=>b.progress>=1))return this.fail('Build a market to trade resources.',owner);const p=this.players[owner];const cost=buy?{gold:130}:{[resource]:100};if(!this.spend(cost,owner))return this.fail('Not enough resources for this trade.',owner);p.resources[buy?resource:'gold']+=(buy?100:70)+(p.tech.caravanLedger?(buy?10:20):0);this.emit('sound',{name:'coin',owner});return true;}
  command(ids,order,append=false){const units=ids.map(id=>this.get(id)).filter(e=>e?.kind==='unit');
    const destinations=order.type==='move'||order.type==='attackmove'?formationDestinations(this,units,order,append):null;
    units.forEach(e=>{
      const o={...order,...destinations?.get(e)};if(o.type==='build'&&e.type==='villager'&&this.get(o.target)?.type==='wall')o.wallConstruction=true;if(!append)e.wallConstructionSkipped=[];
      if(append&&e.order){if(e.orders.length<32)e.orders.push(o);}else{e.order=o;e.orders=[];e.path=[];e.repath=0;e.stuckTime=0;e.pathStatus='pending';delete e.helpTargetId;delete e.helpUntil;if(e.stance==='hold'&&['attack','attackmove','patrol','guard'].includes(o.type))e.stance='aggressive';else if(e.stance==='defensive'&&['move','attackmove'].includes(o.type)&&Number.isFinite(o.x)&&Number.isFinite(o.z)){e.guardX=o.x;e.guardZ=o.z;}}
    });if(units.some(e=>e.owner===0)){if(units.some(e=>e.type!=='villager')&&['move','attackmove','attack'].includes(order.type))this.tutorialFlags.command=true;this.emit('order',{order});}
  }
  smartCommand(ids,target,x,z,append=false,attackMove=false,owner=0){const owned=ids.map(id=>this.get(id)).filter(e=>e?.owner===owner);const units=owned.filter(e=>e.kind==='unit');
    const rallyTarget=target&&(target.kind==='resource'||(target.kind==='building'&&target.owner===owner&&(target.progress<1||target.type==='farm')))?target.id:null;
    for(const b of owned.filter(e=>e.kind==='building')){b.rally={x,z,target:rallyTarget};}
    if(!target){if(units.length)this.command(units.map(e=>e.id),{type:attackMove?'attackmove':'move',x,z},append);return;}
    const move={type:attackMove?'attackmove':'move',x,z},moving=[];
    for(const unit of units){let order=move;
      if(this.hostile(owner,target?.owner)&&target.kind!=='resource')order={type:'attack',target:target.id};
      else if(unit.type==='villager'&&target?.kind==='resource'&&canGatherWildlife(this,owner,target))order={type:'gather',target:target.id};
      else if(unit.type==='villager'&&target?.kind==='building'&&this.allied(owner,target.owner)){order=target.owner===owner&&target.progress<1?{type:'build',target:target.id}:target.type==='farm'&&target.owner===owner?{type:'gather',target:target.id}:target.progress>=1?{type:'repair',target:target.id}:order;}
      else if(unit.type==='villager'&&mechanicalUnit(target)&&this.allied(owner,target.owner)&&target.hp<target.maxHp)order={type:'repair',target:target.id};
      else if(unit.type==='monk'&&this.allied(owner,target?.owner)&&healableUnit(target))order={type:'heal',target:target.id};
      if(order===move)moving.push(unit.id);else this.command([unit.id],order,append);
    }
    if(moving.length)this.command(moving,move,append);
  }
  stop(ids){for(const id of ids){const e=this.get(id);if(e?.kind==='unit'){e.order=null;e.orders=[];e.path=[];e.wallConstructionSkipped=[];e.stance='hold';e.pathStatus='idle';e.stuckTime=0;delete e.helpTargetId;delete e.helpUntil;delete e.guardX;delete e.guardZ;delete e.lastCombatTargetId;}}}
  isWater(x,z){const map=this.options.map;if(bridgeAt(map,x,z,-.6))return false;if(fordAt(map,x,z))return false;return channelAt(map,x,z);}
  cell(x,z){return {x:clamp(Math.floor((x+this.halfWorld)/CELL),0,this.gridSize-1),z:clamp(Math.floor((z+this.halfWorld)/CELL),0,this.gridSize-1)};}
  grid(owner){if(this.grids[owner]?.revision===this.revision)return this.grids[owner].data;
    const size=this.gridSize,teamKey='team-'+(this.players[owner].team??owner);if(this.grids[teamKey]?.revision===this.revision){this.grids[owner]=this.grids[teamKey];return this.grids[owner].data;}
    if(this.grids.landBase?.revision!==this.revision||this.grids.landBase?.size!==size){
      let resHash=0,resCount=0;
      for(let i=0;i<this.entities.length;i++){
        const e=this.entities[i];
        if(e.hp>0&&e.kind==='resource'&&!e.water&&(e.type==='wood'||e.type==='gold'||e.type==='stone')){
          resHash=(Math.imul(resHash,31)+e.id)|0;
          resCount++;
        }
      }
      resHash=(Math.imul(resHash,31)+barrierHash(this.barriers))|0;
      if(this.grids.landBase?.resHash!==resHash||this.grids.landBase?.resCount!==resCount||this.grids.landBase?.size!==size){const base=baseLandGrid(this).slice();
        for(const e of this.entities)if(e.hp>0&&e.kind==='resource'&&!e.water&&['wood','gold','stone'].includes(e.type)){const a=this.cell(e.x-e.r-.2,e.z-e.r-.2),b=this.cell(e.x+e.r+.2,e.z+e.r+.2),center=this.cell(e.x,e.z);base[center.z*size+center.x]=1;for(let z=a.z;z<=b.z;z++)for(let x=a.x;x<=b.x;x++)if(Math.hypot(x*CELL-this.halfWorld+1-e.x,z*CELL-this.halfWorld+1-e.z)<e.r+.1)base[z*size+x]=1;}
        stampBarriersOnGrid(this,base);
        this.grids.landBase={revision:this.revision,resHash,resCount,size,data:base};
      }else this.grids.landBase.revision=this.revision;
      const parent=Object.getPrototypeOf(this),parentGrids=parent?.grids;
      if(parentGrids&&parentGrids!==this.grids&&parent.revision===this.revision&&(!parentGrids.landBase||parentGrids.landBase.revision!==this.revision||parentGrids.landBase.resHash!==resHash||parentGrids.landBase.resCount!==resCount||parentGrids.landBase.size!==size)){
        parentGrids.landBase={...this.grids.landBase};
      }
    }
    const data=this.grids.landBase.data.slice();
    for(const e of this.candidatesFor('building'))if(e.hp>0&&e.type!=='farm'&&!(e.type==='gate'&&!e.locked&&this.allied(e.owner,owner))){
      const a=this.cell(e.x-e.r-.3,e.z-e.r-.3),b=this.cell(e.x+e.r+.3,e.z+e.r+.3);
      for(let z=a.z;z<=b.z;z++)for(let x=a.x;x<=b.x;x++)if(Math.hypot(x*CELL-this.halfWorld+1-e.x,z*CELL-this.halfWorld+1-e.z)<e.r+.9)data[z*size+x]=1;
    }
    blockWallConnections(this,data);this.grids[owner]=this.grids[teamKey]={revision:this.revision,data};return data;
  }
  unitDefinition(e){return UNITS[e.type];}
  pathTo(e,dest,range=0){return findPath(this,e,dest,range);}
  move(e,dest,dt,stop=0,precise=false,normalOverride=null){if(distance(e,dest)<=Math.max(stop,precise?.05:.65)){e.stuckTime=0;return true;}e.repath-=dt;
    const grid=unitNavigationGrid(this,e,normalOverride),navigationKey=grid.navigationKey||'',targetId=dest.id??null,rangeChanged=(e.pathRange??0)!==stop,targetChanged=e.pathTargetId!==targetId;let navigationChanged=(e.pathNavigationKey||'')!==navigationKey;
    if(e.path.length&&(e.pathRevision!==this.revision||navigationChanged)){
      const gateClear=grid.naval?null:alliedGatePathClearance(this,e.owner);let previous=e,clear=true;
      for(const point of e.path){if(!clearSegment(this,grid,previous,point)||gateClear?.(previous,point)===false){clear=false;break;}previous=point;}
      if(clear){e.pathRevision=this.revision;e.pathNavigationKey=navigationKey;navigationChanged=false;}
    }
    if(!e.path.length&&e.pathStatus==='blocked'&&e.pathRevision===this.revision&&e.repath>0&&!navigationChanged&&!rangeChanged&&!targetChanged){this.blockedMovement(e,dt);return false;}
    if(!e.path.length||e.pathRevision!==this.revision||navigationChanged||rangeChanged||targetChanged||e.repath<=0&&Math.hypot(dest.x-(e.pathTargetX??Infinity),dest.z-(e.pathTargetZ??Infinity))>2){e.path=normalOverride?findPath(this,e,dest,stop,normalOverride):this.pathTo(e,dest,stop);e.repath=1.5;e.pathRevision=this.revision;e.pathNavigationKey=navigationKey;e.pathTargetX=dest.x;e.pathTargetZ=dest.z;e.pathTargetId=targetId;e.pathRange=stop;}
    let point=e.path[0];if(!point){this.blockedMovement(e,dt);return false;}let dx=point.x-e.x,dz=point.z-e.z,len=Math.hypot(dx,dz);
    if(len<(e.path.length>1?.5:.05)){
      // A snapped start and its first goal can refer to the same grid cell.
      // Consume coincident points before normalizing the movement vector.
      do{
        e.path.shift();
        point=e.path[0];
        if(!point){
          if(distance(e,dest)<=Math.max(stop,precise?.05:1.5)){e.stuckTime=0;return true;}
          this.blockedMovement(e,dt);
          return false;
        }
        dx=point.x-e.x;
        dz=point.z-e.z;
        len=Math.hypot(dx,dz);
      }while(len===0);
    }
    const d=UNITS[e.type],p=this.players[e.owner];const speed=d.speed*(d.role==='cavalry'?(1+p.tech.husbandry*.2)*(this.players[e.owner].faction==='raven'?1.15:1)*(1+(p.tech.raidingParties||0)*.1):1)*(d.role==='siege'?(1+(p.tech.siegecraft||0)*.15):1)*(d.role==='worker'?(1+(p.tech.wheelbarrow||0)*.15):1)*(d.role==='healer'?(1+(p.tech.sanctuary||0)*.25):1)*((e.buffSpeedUntil||0)>this.time?1.25:1)*(wonderPowerFor(this,e.owner)?.faction==='raven'?1.14:1);
    // Steep cliffs and soft valley lowlands slow troops on tactical-terrain maps;
    // legacy maps keep their published movement speeds.
    const terrainSpeed=!d.naval&&this.tacticalEnabled()
      ?terrainMoveFactor(this.options.map,this.options.seed,e.x,e.z,this.tacticalPhase()):1;
    const step=Math.min(len,speed*terrainSpeed*(d.naval?1+(p.tech.seamanship||0)*.15:1)*dt);
    let nx=e.x+dx/len*step,nz=e.z+dz/len*step;
    const bx=Math.floor(e.x/4),bz=Math.floor(e.z/4),span=d.naval?2:1;
    for(let ox=-span;ox<=span;ox++){const column=this.unitBuckets?.get(bx+ox);if(!column)continue;for(let oz=-span;oz<=span;oz++){
      const neighbors=column.get(bz+oz);if(!neighbors)continue;
      for(const other of neighbors){
        if(other===e||other.embarked||!!UNITS[other.type].naval!==!!d.naval)continue;
        const sx=nx-other.x,sz=nz-other.z,min=d.naval?navalPairClearance(e,other):(e.r+other.r)*.8;
        if(sx*sx+sz*sz>=min*min)continue;
        if(d.naval){const vec=separationUnitVector({x:nx,z:nz,id:e.id},other);const push=(min-vec.dist)*.42;nx+=vec.x*push;nz+=vec.z*push;}
        else{const sep=Math.hypot(sx,sz);if(sep<min&&sep>.01){nx+=sx/sep*(min-sep)*.2;nz+=sz/sep*(min-sep)*.2;}}
      }
    }}
    if(!d.naval){
      if(e.order?.type==='attack'){const cleared=buildingClearanceStep(this,e,e.x,e.z,nx,nz);nx=cleared.x;nz=cleared.z;}
      const clamped=clampFortificationStep(this,e,e.x,e.z,nx,nz);nx=clamped.x;nz=clamped.z;
    }
    const c=this.cell(nx,nz),current=this.cell(e.x,e.z),oldX=e.x,oldZ=e.z,radius=bridgeUnitClearance(e),map=this.options.map;
    if((!grid[c.z*this.gridSize+c.x]||grid[current.z*this.gridSize+current.x])&&(d.naval||bridgeStepClear(map,e.x,e.z,nx,nz,radius)&&fortificationStepClear(this,e,e.x,e.z,nx,nz))){e.x=clamp(nx,-this.halfWorld+3,this.halfWorld-3);e.z=clamp(nz,-this.halfWorld+3,this.halfWorld-3);}else{
      const horizontal=this.cell(nx,e.z),vertical=this.cell(e.x,nz);
      if(!grid[horizontal.z*this.gridSize+horizontal.x]&&(d.naval||bridgeStepClear(map,e.x,e.z,nx,e.z,radius)&&fortificationStepClear(this,e,e.x,e.z,nx,e.z)))e.x=clamp(nx,-this.halfWorld+3,this.halfWorld-3);else if(!grid[vertical.z*this.gridSize+vertical.x]&&(d.naval||bridgeStepClear(map,e.x,e.z,e.x,nz,radius)&&fortificationStepClear(this,e,e.x,e.z,e.x,nz)))e.z=clamp(nz,-this.halfWorld+3,this.halfWorld-3);else{e.path=[];e.repath=0;}
    }
    e.moving=Math.hypot(e.x-oldX,e.z-oldZ)>.015;if(e.moving)e.stuckTime=0;else this.blockedMovement(e,dt);
    e.heading=Math.atan2(dx,dz);return distance(e,dest)<=Math.max(stop,precise?.05:1.5);
  }
  blockedMovement(e,dt){e.stuckTime=(e.stuckTime||0)+dt;if(e.stuckTime>2&&e.pathStatus!=='blocked'){e.path=[];e.repath=0;}
    if(e.stuckTime<6)return;e.pathStatus='blocked';e.blockedAt=this.time;e.stuckTime=0;
    if(e.owner===0&&this.time-(this.lastBlockedNotice??-10)>4){this.lastBlockedNotice=this.time;this.emit('notice',{owner:0,message:'A unit cannot reach its destination. Choose another route or open the obstruction.',tone:'warning'});}
    this.emit('order-blocked',{entity:e});if(!e.order&&e.stance==='defensive'){e.guardX=e.x;e.guardZ=e.z;}const target=this.get(e.order?.target);if(e.order?.type==='build'&&e.type==='villager'&&target?.type==='wall')this.finishWallOrder(e,target,true);else this.finishOrder(e);
  }
  nearest(e,predicate,max=Infinity,combatOnly=false,targetOwners=-1,visitor=null){
    let best=null,nearest=max;
    const consider=target=>{
      if(target.hp<=0||target===e||combatOnly&&target.kind!=='unit'&&target.kind!=='building')return;
      if(!(targetOwners&(1<<target.owner)))return;
      // Keep the original strict surface-distance test and stable tie order.
      const limit=visitor?max:nearest;
      const dx=e.x-target.x,dz=e.z-target.z,reach=limit+target.r+1e-9;
      if(reach<0||dx*dx+dz*dz>reach*reach)return;
      if(visitor){const gap=Math.hypot(dx,dz)-target.r;if(gap<max)visitor(target,gap);return;}
      if(!predicate(target))return;
      const gap=Math.hypot(dx,dz)-target.r;
      if(gap<nearest){nearest=gap;best=target;}
    };
    if(Number.isFinite(max)&&this.entityBuckets){
      const range=max+(this.maxEntityRadius||8)+2;
      const minX=Math.floor((e.x-range)/8),maxX=Math.floor((e.x+range)/8);
      const minZ=Math.floor((e.z-range)/8),maxZ=Math.floor((e.z+range)/8);
      for(let x=minX;x<=maxX;x++){
        const column=this.entityBuckets.get(x);
        if(!column)continue;
        for(let z=minZ;z<=maxZ;z++){
          const bucket=column.get(z);
          if(!bucket||combatOnly&&bucket.combatOwners!==undefined&&!(bucket.combatOwners&targetOwners))continue;
          const candidates=combatOnly?bucket.combat:bucket;
          if(candidates)for(const target of candidates)consider(target);
        }
      }
    }else for(const target of this.entities)consider(target);
    return best;
  }
  nearestDrop(e,resource,naval=false){
    if(this.dropCache?.revision!==this.revision||this.dropCache.entities!==this.entities){
      const sites=new Map();for(const b of this.entities)if(b.hp>0&&b.kind==='building'&&b.progress>=1&&BUILDINGS[b.type].drop){if(!sites.has(b.owner))sites.set(b.owner,[]);sites.get(b.owner).push(b);}
      this.dropCache={revision:this.revision,entities:this.entities,sites};
    }
    let best=null,nearest=Infinity;for(const b of this.dropCache.sites.get(e.owner)||[]){if(b.hp<=0||b.progress<1||!BUILDINGS[b.type].drop.includes(resource)||naval&&b.type!=='dock')continue;const d=distance(e,b)-b.r;if(d<nearest){nearest=d;best=b;}}return best;
  }
  // Tactical elevation is opt-in per map kind: the new cliff biomes get real
  // high-ground combat, while legacy maps keep their calibrated balance.
  tacticalPhase(){return this.tacticalPhaseValue??=terrainPhase(this.options.seed);}
  mapSupportsTacticalTerrain(){return tacticalTerrainEnabled(this.options.map,this.simulationRules>=EPIC_TERRAIN_RULES_VERSION);}
  tacticalEnabled(){return this.options.tacticalTerrain===true||this.options.tacticalTerrain!==false&&this.mapSupportsTacticalTerrain();}
  terrainCombatMultiplier(e,target,role){
    if(!this.tacticalEnabled()||!e||!target)return 1;
    const phase=this.tacticalPhase(),flat=this.simulationRules>=WORLD_POLISH_RULES_VERSION?this.spawnPositions:null;
    const a=tacticalHeight(this.options.map,this.options.seed,e.x,e.z,phase,flat),b=tacticalHeight(this.options.map,this.options.seed,target.x,target.z,phase,flat);
    return highGroundMultiplier(a,b,{siege:role==='siege'||target.kind==='building'});
  }
  attackDamage(e,target){const d=e.kind==='unit'?UNITS[e.type]:BUILDINGS[e.type],p=this.players[e.owner],role=d.role,rangedLand=role==='ranged'&&!d.naval,meleeLand=!d.naval&&role!=='ranged'&&role!=='siege';const upg=e.kind==='unit'?unitUpgradeSpec(this,e.owner,e.type):null;let n=(d.damage||0)+(upg?.damageBonus||0);if(d.naval)n*=1+(p.tech.seamanship||0)*.2;
    if(e.kind==='building')n*=1+p.tech.fortification*.15;
    else{n*=1+p.age*.12;if(rangedLand)n*=1+(p.tech.ranged||0)*.2;else if(meleeLand)n*=1+(p.tech.attack||0)*.2;if(role==='cavalry')n*=this.faction(e.owner).cavalry;if(role==='siege')n*=1+(p.tech.siegecraft||0)*.15;if(e.heroLevel>1)n*=1+(e.heroLevel-1)*.16;if(!d.hero&&e.vetRank)n*=1+e.vetRank*.10;n*=heroAttackMultiplier(e,this.time);}
    const ownerWonder=wonderPowerFor(this,e.owner);
    if(ownerWonder?.faction==='raven'&&e.kind==='unit')n*=1.22;
    if(ownerWonder?.faction==='iron'&&(role==='siege'||target.kind==='building'))n*=1.35;
    const other=target.kind==='unit'?UNITS[target.type]:null;if(role==='spear'&&other?.role==='cavalry')n*=(upg?.antiCav||3);if(role==='ranged'&&other?.role==='spear')n*=1.5;if(d.antiRanged&&other?.role==='ranged')n*=d.antiRanged;if(d.siegeBonus&&other?.role==='siege')n*=d.siegeBonus;if(role==='cavalry'&&other?.role==='ranged')n*=1.7;if(role==='siege')n*=target.kind==='building'?3*(d.buildingBonus||1):e.type==='ram'?.22:1;
    if(target.kind==='building'&&role!=='siege')n*=Math.max(upg?.buildingBonus||0,d.buildingBonus||.65);
    if(other?.role==='worker')n*=d.workerBonus||1;
    if((p.tech?.fireArrows||0)>0&&(e.kind==='building'||role==='ranged')&&(target.kind==='building'||other?.role==='siege'))n*=1.3;
    if((p.tech?.imperialGunpowder||0)>0&&['firelancer','chukonu','trebuchet'].includes(e.type))n*=1.2;
    n*=this.terrainCombatMultiplier(e,target,role);
    const alderWallBonus=target.kind==='building'&&['wall','gate','tower','bombard','keep'].includes(target.type)&&wonderPowerFor(this,target.owner)?.faction==='alder'?4:0;
    const armor=target.kind==='unit'?this.unitArmor(target):(role==='ranged'?5:1)+wallArmorBonus(this,target)+alderWallBonus;return Math.max(1,n-Math.max(0,armor-(d.penetration||0)));
  }
  unitArmor(e){const d=UNITS[e.type],p=this.players[e.owner];return (d.armor||0)+(unitUpgradeSpec(this,e.owner,e.type)?.armorBonus||0)+p.tech.armor*2+(['infantry','spear'].includes(d.role)?(p.tech.shieldDrill||0)*2:0)+heroArmorBonus(e,this.time);}
  isKingdomThreat(target){
    if(!target||target.owner!==0)return false;
    if(target.kind==='building')return true;
    const role=UNITS[target.type]?.role;
    if(role==='worker'||role==='fisher'||role==='quest')return true;
    // Combat troops engaging enemies in the field or assaulting an enemy base must NOT
    // trigger "Your kingdom is under attack!" — only fire when fighting inside our own base.
    let nearHome=false;
    for(const b of this.candidatesFor('building')){
      if(b.hp<=0)continue;
      if(b.owner===0&&!['wall','gate','farm'].includes(b.type)&&distance(b,target)<22)nearHome=true;
      else if(b.owner>=0&&this.hostile(0,b.owner)&&distance(b,target)<26)return false;
    }
    return nearHome;
  }
  hurt(target,amount,attacker){if(target.hp<=0||attacker?.owner>=0&&target.owner>=0&&!this.hostile(attacker.owner,target.owner))return;target.hp-=amount;if(target.kind==='unit')target.lastDamaged=this.time;if(attacker?.id!=null&&attacker.owner>=0&&target.owner>=0&&this.hostile(attacker.owner,target.owner)){target.lastAttackerId=attacker.id;target.lastAttackedAt=this.time;alertNearbyDefenders(this,target,attacker);}if(target.owner===0&&this.time-(this.lastAlarm||-20)>12&&this.isKingdomThreat(target)){this.lastAlarm=this.time;this.emit('alarm',{x:target.x,z:target.z,targetKind:target.kind,targetType:target.type});}
    if(target.hp<=0){target.hp=0;this.revision++;if(attacker?.owner===0)this.stats.kills++;if(target.owner===0)this.stats.lost++;if(target.kind==='unit'&&attacker?.kind==='unit'&&attacker.owner!==target.owner&&UNITS[attacker.type]?.role==='cavalry'&&this.players[attacker.owner]?.tech?.raidingParties)this.players[attacker.owner].resources.gold+=3;
      // Soldier Veterancy: non-hero combat troops earn ★ / ★★ / ★★★ ranks with kills (+10% ATK & HP per rank!)
      if(attacker?.kind==='unit'&&attacker.hp>0&&attacker.owner!==target.owner&&!UNITS[attacker.type]?.hero&&attacker.type!=='villager'&&(UNITS[attacker.type]?.damage||0)>0){
        attacker.kills=(attacker.kills||0)+1;
        const nextRank=attacker.kills>=9?3:attacker.kills>=5?2:attacker.kills>=2?1:0;
        if(nextRank>(attacker.vetRank||0)){
          const prevMax=attacker.maxHp;
          attacker.vetRank=nextRank;
          attacker.maxHp=this.maxHP(attacker);
          attacker.hp=Math.min(attacker.maxHp,attacker.hp+Math.max(0,attacker.maxHp-prevMax)+Math.round(attacker.maxHp*.12));
          this.emit('veteran',{entity:attacker,owner:attacker.owner,rank:nextRank});
        }
      }
      // Spoils of War: razing completed hostile structures yields instant plunder gold & timber!
      if(target.kind==='building'&&target.progress>=1&&attacker?.owner>=0&&this.hostile(attacker.owner,target.owner)&&this.players[attacker.owner]){
        const spoils=['towncenter','keep','wonder'].includes(target.type)?{gold:140,wood:100}:['barracks','range','stable','workshop','blacksmith','market','monastery','dock','bombard'].includes(target.type)?{gold:65,wood:55}:['tower','gate'].includes(target.type)?{gold:40,wood:35}:['house','mill','camp','mine','farm'].includes(target.type)?{gold:25,wood:25}:null;
        if(spoils){
          this.players[attacker.owner].resources.gold+=spoils.gold;
          this.players[attacker.owner].resources.wood+=spoils.wood;
          this.emit('spoils',{owner:attacker.owner,target,gold:spoils.gold,wood:spoils.wood});
        }
      }
      awardHeroExperience(this,attacker,target);this.emit('death',{entity:target});for(const q of target.queue||[])if(q.kind==='age')this.players[target.owner].agePending=false;}}
  hit(e,target){if(e.cooldown>0||!this.hostile(e.owner,target.owner))return;e.heading=Math.atan2(target.x-e.x,target.z-e.z);const amount=this.attackDamage(e,target);this.hurt(target,amount,e);let cd=e.kind==='building'?(BUILDINGS[e.type]?.reload||1.6):UNITS[e.type].cooldown||1.2;if(e.kind==='building'&&['tower','keep','bombard'].includes(e.type)&&(this.players[e.owner]?.tech?.arrowslits||0)>0)cd/=1.2;if(e.kind==='unit'){if((e.buffHasteUntil||0)>this.time)cd/=1.25;const def=UNITS[e.type];const upg=unitUpgradeSpec(this,e.owner,e.type);if(upg?.reloadMult&&upg.reloadMult!==1)cd*=upg.reloadMult;if(def.role==='ranged'&&this.faction(e.owner)?.rangedRate)cd/=this.faction(e.owner).rangedRate;if((def.role==='ranged'||def.role==='siege'||e.type==='firelancer')&&wonderPowerFor(this,e.owner)?.faction==='jade')cd/=1.25;}e.cooldown=cd;
    const splash=e.kind==='unit'?(UNITS[e.type]?.splashRadius||(['catapult','warship'].includes(e.type)?4:0)):(BUILDINGS[e.type]?.splashRadius||0);
    if(splash>0)forEachNearbyUnit(this,target.x,target.z,splash,nearby=>{if(nearby.hp>0&&!nearby.embarked&&this.hostile(e.owner,nearby.owner)&&nearby!==target&&distance(nearby,target)<splash)this.hurt(nearby,amount*(e.type==='trebuchet'?.65:.58),e);});
    this.emit('attack',{entity:e,target,damage:amount,explosive:e.type==='firelancer',fireball:e.type==='trebuchet',cannonball:e.type==='bombard',javelin:e.type==='skirmisher'});
  }
  finishOrder(e){e.order=e.orders.shift()||null;e.path=[];e.repath=0;if(e.stance==='defensive'&&e.order&&['move','attackmove'].includes(e.order.type)&&Number.isFinite(e.order.x)&&Number.isFinite(e.order.z)){e.guardX=e.order.x;e.guardZ=e.order.z;}}
  finishWallOrder(e,previous,blocked=false){
    if(blocked){e.wallConstructionSkipped??=[];if(!e.wallConstructionSkipped.includes(previous.id))e.wallConstructionSkipped.push(previous.id);}
    this.finishOrder(e);if(e.order)return;
    const skipped=new Set(e.wallConstructionSkipped||[]),run=previous?.wallRun;
    const walls=this.owned(e.owner,'building','wall').filter(wall=>wall.progress<1&&!skipped.has(wall.id)).sort((a,b)=>{
      const sameA=!!run&&a.wallRun===run,sameB=!!run&&b.wallRun===run;if(sameA!==sameB)return sameA?-1:1;
      return (sameA?(a.wallIndex||0)-(b.wallIndex||0):distance(e,a)-distance(e,b))||a.id-b.id;
    });
    for(const wall of walls){let route=[];if(distance(e,wall)>wall.r+3){route=this.pathTo(e,wall);if(e.pathStatus==='blocked'||!route.length||distance(route.at(-1),wall)>wall.r+3){e.wallConstructionSkipped??=[];e.wallConstructionSkipped.push(wall.id);continue;}}
      e.order={type:'build',target:wall.id,wallConstruction:true};e.path=route;e.pathStatus='ready';e.stuckTime=0;e.repath=1.5;e.pathRevision=this.revision;e.pathTargetX=wall.x;e.pathTargetZ=wall.z;e.pathTargetId=wall.id;e.pathRange=0;return;
    }
    if(!walls.length)e.pathStatus='idle';
  }
  finishWallRepairOrder(e,previous){
    this.finishOrder(e);if(e.order)return;
    if(this.simulationRules<FORTIFICATIONS_RULES_VERSION)return;
    // Automatically chain along connected/nearby damaged allied walls & gates so players avoid repetitive micro.
    const linked=new Set(previous?.wallLinks||[]);
    const candidates=this.entities.filter(b=>b.hp>0&&b.kind==='building'&&b.progress>=1&&b.hp<b.maxHp&&['wall','gate'].includes(b.type)&&this.allied(e.owner,b.owner)&&(linked.has(b.id)||distance(e,b)<=12)).sort((a,b)=>Number(linked.has(b.id))-Number(linked.has(a.id))||distance(e,a)-distance(e,b)||a.id-b.id);
    for(const wall of candidates){
      let route=[];
      if(distance(e,wall)>wall.r+3){route=this.pathTo(e,wall);if(e.pathStatus==='blocked'||!route.length||distance(route.at(-1),wall)>wall.r+3)continue;}
      e.order={type:'repair',target:wall.id,wallRepair:true};e.path=route;e.pathStatus='ready';e.stuckTime=0;e.repath=1.5;e.pathRevision=this.revision;e.pathTargetX=wall.x;e.pathTargetZ=wall.z;e.pathTargetId=wall.id;e.pathRange=0;return;
    }
  }
  tickUnit(e,dt){e.moving=false;e.cooldown=Math.max(0,e.cooldown-dt);const d=UNITS[e.type],order=e.order;if(order?.type==='attack'&&!d.damage){this.finishOrder(e);return;}
    if(e.hp>0&&e.hp<e.maxHp&&!e.embarked&&!mechanicalUnit(e)&&this.time-(e.lastDamaged??-Infinity)>=FIELD_RECOVERY_DELAY){
      const base=this.nearest(e,t=>t.hp>0&&t.kind==='building'&&t.progress>=1&&['towncenter','keep'].includes(t.type)&&this.allied(e.owner,t.owner),FIELD_RECOVERY_RADIUS);
      if(base)e.hp=Math.min(e.maxHp,e.hp+Math.max(1,e.maxHp*FIELD_RECOVERY_RATE)*dt);
    }
    if(d.role==='healer'){
      const target=order?.type==='heal'?this.get(order.target):this.nearest(e,t=>this.allied(t.owner,e.owner)&&healableUnit(t)&&t.hp<t.maxHp,12,true);
      if(healableUnit(target)&&this.allied(e.owner,target.owner)&&target.hp<target.maxHp){if(distance(e,target)>d.range+target.r)this.move(e,target,dt,d.range);else if(e.cooldown<=0){const healAmt=Math.round(12*(1+(this.players[e.owner]?.tech?.sanctuary||0)*.4));target.hp=Math.min(target.maxHp,target.hp+healAmt);e.cooldown=1;this.emit('heal',{entity:e,target});}return;}
    }
    let combat=null;
    const isWall=t=>t.kind==='building'&&(t.type==='wall'||t.type==='gate');
    if(order?.type==='attack'){const target=this.get(order.target);if(target&&this.hostile(e.owner,target.owner))combat=target;}
    else if(d.damage&&d.role!=='worker'&&(!order||['attackmove','patrol','guard'].includes(order.type))){
      const guard=order?.type==='guard'?(this.get(order.target)||e):null;
      const ownerMask=this.combatTargetOwners?.[e.owner];
      combat=pickCombatTarget(this,e,order,guard,ownerMask);
    }
    e.lastCombatTargetId=combat?combat.id:null;
    if(combat&&meleeBuildingAttack(e,combat)){
      const gap=meleeSurfaceDistance(e,combat,this);
      if(gap>meleeReach(e)||gap<meleeMinClearance(e)*.65){
        if(e.stance!=='hold'||order?.type==='attack'){
          approachMelee(this,e,combat,dt);
          // If an interior building is truly sealed behind walls, switch to breaking the nearest wall/gate!
          if(order?.type!=='attack'&&!isWall(combat)&&e.pathStatus==='blocked'){
            const blocker=this.nearest(e,t=>this.hostile(e.owner,t.owner)&&!t.embarked&&isWall(t),14,true,this.combatTargetOwners?.[e.owner]);
            if(blocker){
              if(meleeSurfaceDistance(e,blocker,this)<=meleeReach(e)){e.heading=meleeHeading(e,blocker,this);this.hit(e,blocker);}
              else approachMelee(this,e,blocker,dt);
            }
          }
        }
      }
      else{e.heading=meleeHeading(e,combat,this);this.hit(e,combat);}return;
    }
    if(combat){const range=Math.max(unitAttackRange(this,e)+combat.r,combat.kind==='building'?combat.r+3:0);
      if(distance(e,combat)>range){
        if(e.stance!=='hold'||order?.type==='attack'){
          this.move(e,combat,dt,range);
          // If a melee unit is sealed out from reaching an interior enemy unit, attack the nearest blocking wall/gate.
          if(order?.type!=='attack'&&d.range<=4&&!isWall(combat)&&e.pathStatus==='blocked'){
            const blocker=this.nearest(e,t=>this.hostile(e.owner,t.owner)&&!t.embarked&&isWall(t),14,true,this.combatTargetOwners?.[e.owner]);
            if(blocker){
              if(meleeSurfaceDistance(e,blocker,this)<=meleeReach(e)){e.heading=meleeHeading(e,blocker,this);this.hit(e,blocker);}
              else approachMelee(this,e,blocker,dt);
            }
          }
        }
      }else{e.heading=Math.atan2(combat.x-e.x,combat.z-e.z);this.hit(e,combat);}return;
    }
    if(!order){
      if(e.stance==='defensive'&&!['worker','fisher','transport'].includes(d.role)){
        const post=ensureGuardPost(e);
        if(distance(e,post)>2.2)this.move(e,post,dt,1.4);
      }
      return;
    }
    if(order.type==='attack'||order.type==='heal'){this.finishOrder(e);return;}
    if(order.type==='move'||order.type==='attackmove'){
      const exact=order.type==='move'&&order.aiFortification===true,formation=order.formation===true;
      const arrival=exact?0:formation ? .55 : 1.4;
      if((d.naval&&!exact&&!formation&&navalDestinationOccupied(this,e,order))||this.move(e,order,dt,arrival,exact||formation))this.finishOrder(e);return;
    }
    if(order.type==='patrol'){if(this.move(e,order,dt,1.4)){if(e.orders.length)this.finishOrder(e);else{[order.x,order.originX]=[order.originX,order.x];[order.z,order.originZ]=[order.originZ,order.z];e.path=[];e.repath=0;}}return;}
    if(order.type==='guard'){const ally=this.get(order.target);if(!ally||!this.allied(ally.owner,e.owner)){this.finishOrder(e);return;}const point=formationSlot(this,e,{x:ally.x+(order.offsetX||0),z:ally.z+(order.offsetZ||0)});if(distance(e,point)>3)this.move(e,point,dt,2);return;}
    let target=this.get(order.target);if(!target&&order.type==='gather'&&e.carry>0){order.returning=true;target={kind:'resource',type:e.carryType};}if(!target){
      if(order.type==='gather'){
        if(e.orders.length){this.finishOrder(e);return;}
        if(this.players[e.owner].controller==='ai'||e.owner>0&&this.players[e.owner].controller!=='human'){this.assignWorker(e);return;}
        const eligible=t=>t.hp>0&&(t.kind==='resource'&&!t.water&&t.type===(e.gatherType||'wood')&&t.amount>0&&canGatherWildlife(this,e.owner,t)||t.type==='farm'&&e.gatherType==='food'&&t.owner===e.owner&&t.progress>=1);
        const tryAssign=resource=>{
          const range=gatheringPathRange(e,resource),route=this.pathTo(e,resource,range);
          if(e.pathStatus==='blocked'||!route.length||distance(route.at(-1),resource)>gatheringRange(e,resource))return false;
          e.order={type:'gather',target:resource.id};e.path=route;e.repath=1.5;e.pathRevision=this.revision;e.pathTargetX=resource.x;e.pathTargetZ=resource.z;e.pathTargetId=resource.id;e.pathRange=range;return true;
        };
        const nearSources=closestCandidates(this.entities,8,eligible,resource=>distance(e,resource));
        for(const resource of nearSources)if(tryAssign(resource))return;
        if(nearSources.length===8){
          const tried=new Set(nearSources),grid=unitNavigationGrid(this,e),labels=navigationRegions(this,grid),size=this.gridSize,startCell=this.cell(e.x,e.z);
          const startRegion=labels[startCell.z*size+startCell.x];
          const regionReachable=t=>{
            if(!eligible(t)||tried.has(t))return false;
            if(!startRegion)return true;
            const range=gatheringPathRange(e,t),low=this.cell(t.x-range,t.z-range),high=this.cell(t.x+range,t.z+range);
            for(let z=low.z;z<=high.z;z++)for(let x=low.x;x<=high.x;x++)if(labels[z*size+x]===startRegion)return true;
            return false;
          };
          const fallback=this.entities.filter(regionReachable).sort((a,b)=>distance(e,a)-distance(e,b));
          for(const resource of fallback)if(tryAssign(resource))return;
        }
      }
      if(order.type==='build'&&e.type==='villager'&&(order.wallConstruction||this.entities.some(wall=>wall.id===order.target&&wall.type==='wall'&&wall.owner===e.owner)))this.finishWallOrder(e,this.entities.find(wall=>wall.id===order.target));else this.finishOrder(e);return;
    }
    if(order.type==='build'||order.type==='repair'){
      if(e.type!=='villager'||(order.type==='build'?target.kind!=='building'||target.owner!==e.owner:!repairableTarget(target)||!this.allied(target.owner,e.owner))){this.finishOrder(e);return;}
      if(target.progress>=1&&target.hp>=target.maxHp){if(order.type==='build'&&target.type==='wall')this.finishWallOrder(e,target);else if(order.type==='repair'&&(target.type==='wall'||target.type==='gate'))this.finishWallRepairOrder(e,target);else this.finishOrder(e);if(!e.order&&target.type==='farm')e.order={type:'gather',target:target.id};return;}
      const face=target.kind==='building'?constructionFace(e,target):-1;
      if(target.kind==='building'){if(face<0){approachConstruction(this,e,target,dt);return;}e.heading=constructionHeading(target,face);}
      else{if(distance(e,target)>target.r+3){this.move(e,target,dt,target.r+2.7);return;}e.heading=Math.atan2(target.x-e.x,target.z-e.z);}
      if(target.progress<1){const share=recordBuildingWork(this,e,target,'build'),buildRate=this.players[target.owner]?.faction==='jade'?1.15:1;const delta=(dt*buildRate*share)/wallBuildTime(this,target.owner,target.type);target.progress=Math.min(1,target.progress+delta);target.hp=Math.min(target.maxHp,target.hp+target.maxHp*.88*delta);
        if(target.progress>=1){target.hp=target.maxHp;if(target.owner===0){this.stats.built++;this.tutorialFlags[target.type]=true;this.emit('complete',{entity:target});}this.revision++;}}
      else if(target.hp<target.maxHp){if(mechanicalUnit(target)){if(!repairMechanical(this,e,target,dt))this.finishOrder(e);}else if((target.type==='wall'||target.type==='gate')&&!(this.simulationRules<FORTIFICATIONS_RULES_VERSION)){const profile=wallRepairProfile(this,target),share=peekBuildingWorkFactor(this,e,target,'repair'),cost=dt*profile.costPerSec*share;if(this.players[e.owner].resources[profile.resource]>=cost){recordBuildingWork(this,e,target,'repair');this.players[e.owner].resources[profile.resource]-=cost;target.hp=Math.min(target.maxHp,target.hp+dt*profile.hpPerSec*share);}else this.finishOrder(e);}else{const resource=['wall','gate'].includes(target.type)?(wallTier(this,target)==='palisade'?'wood':'stone'):['tower','bombard','keep','wonder'].includes(target.type)?'stone':'wood';const share=peekBuildingWorkFactor(this,e,target,'repair'),cost=dt*.6*share;if(this.players[e.owner].resources[resource]>=cost){recordBuildingWork(this,e,target,'repair');this.players[e.owner].resources[resource]-=cost;target.hp=Math.min(target.maxHp,target.hp+dt*23*share);}else this.finishOrder(e);}}
      else{if(order.type==='build'&&target.type==='wall')this.finishWallOrder(e,target);else if(order.type==='repair'&&(target.type==='wall'||target.type==='gate'))this.finishWallRepairOrder(e,target);else this.finishOrder(e);if(!e.order&&target.type==='farm')e.order={type:'gather',target:target.id};
      }return;
    }
    if(order.type==='gather'){
      if(e.type!=='villager')return this.finishOrder(e);const type=target.kind==='resource'?target.type:target.type==='farm'?'food':null;if(!type)return this.finishOrder(e);e.gatherType=type;
      const capacity=Math.round(18*(1+(this.players[e.owner]?.tech?.wheelbarrow||0)*.35));if(e.carryType&&e.carryType!==type&&e.carry>0)order.returning=true;
      if(e.carry>=capacity||order.returning){order.returning=true;const drop=this.nearestDrop(e,e.carryType||type);
        if(!drop)return;if(distance(e,drop)>drop.r+2.6){this.move(e,drop,dt,drop.r+2.3);return;}
        e.heading=Math.atan2(drop.x-e.x,drop.z-e.z);
        this.players[e.owner].resources[e.carryType||type]+=e.carry;this.emit('gathered',{owner:e.owner,amount:e.carry,resource:e.carryType||type});if(e.owner===0){this.stats.gathered+=e.carry;this.tutorialFlags.gather=true;}e.carry=0;e.carryType=null;order.returning=false;e.path=[];e.repath=0;return;
      }
      if(!canGatherWildlife(this,e.owner,target)){this.finishOrder(e);return;}
      if(distance(e,target)>gatheringRange(e,target)){this.move(e,target,dt,gatheringApproach(e,target));return;}
      if(huntWildlife(this,e,target,dt))return;
      e.heading=Math.atan2(target.x-e.x,target.z-e.z);
      const f=this.faction(e.owner),mineBonus=(type==='gold'||type==='stone')?(f.mineGather||1):1;
      const huntBonus=target.wildlife?1.35:1;
      const rate=(type==='food'?3.1:type==='wood'?2.9:2.6)*f.gather*mineBonus*huntBonus*(1+this.players[e.owner].tech.economy*.25),n=Math.min(dt*rate,capacity-e.carry,target.amount??Infinity);e.carry+=n;e.carryType=type;e.work+=dt;
      if(target.amount!==undefined&&takeFromResource(this,target,n)){this.revision++;this.emit('depleted',{entity:target});if(e.carry>0)order.returning=true;}
    }
  }
  tickBuilding(e,dt){if(e.progress<1)return;e.cooldown=Math.max(0,e.cooldown-dt);const d=BUILDINGS[e.type],ownerPlayer=this.players[e.owner];
    if(d.damage&&e.cooldown<=0){
      const mask=this.combatTargetOwners?.[e.owner];
      const fireRange=d.range+(['tower','keep','bombard'].includes(e.type)?(ownerPlayer?.tech?.arrowslits||0)*2:0);
      const enemy=pickBuildingTarget(this,e,fireRange,mask);
      if(enemy)this.hit(e,enemy);
    }
    const q=e.queue[0];if(!q)return;if(q.kind==='unit'&&this.population(e.owner)>=this.capacity(e.owner))return;const conscriptionBoost=q.kind==='unit'&&['barracks','range','stable','workshop','keep','monastery','dock'].includes(e.type)&&(ownerPlayer?.tech?.conscription||0)>0?1.25:1;q.remaining-=dt*conscriptionBoost*(q.kind==='unit'&&wonderPowerFor(this,e.owner)?.faction==='sun'?1.25:1);
    if(q.remaining<=0){e.queue.shift();const p=this.players[e.owner];
      if(q.kind==='unit'){const unit=this.addUnit(q.type,e.owner,e.x,e.z+e.r+3);const free=this.pathTo(unit,{x:e.x+e.r+5,z:e.z+e.r+5})[0];if(free){unit.x=free.x;unit.z=free.z;}if(e.rally)applyRallyOrder(this,unit,e);if(unit.type==='villager'&&!unit.order)this.assignWorker(unit);if(e.owner===0){this.stats.trained++;this.emit('trained',{entity:unit});}}
      else{if(q.kind==='age'){p.age++;p.agePending=false;}else p.tech[q.type]++;
        // Reaching Castle Age upgrades wooden palisades to stone walls, and
        // Fortified Walls reinforces stone masonry. Bump revision so instanced
        // connectors and packed building nodes rebuild immediately.
        const structural=q.type===FORTIFIED_WALL_TECH||(q.kind==='age'&&p.age===2);
        for(const target of this.owned(e.owner).filter(t=>t.kind==='unit'||t.kind==='building')){const ratio=target.hp/target.maxHp;target.maxHp=this.maxHP(target);target.hp=target.maxHp*ratio;}
        if(structural)this.revision++;
        this.emit('research',{tech:q.type,age:p.age,owner:e.owner});}
    }
  }
  assignWorker(e){const types=['food','wood','gold','stone'],counts={food:0,wood:0,gold:0,stone:0},res=this.players[e.owner]?.resources||{};for(const worker of this.owned(e.owner,'unit','villager'))if(worker.gatherType in counts)counts[worker.gatherType]++;const weight=t=>(t==='wood'?4:t==='food'?4:t==='gold'?1.5:1)/(1+Math.max(0,(res[t]||0)-600)/1200);let type=types.reduce((a,b)=>(counts[a]/weight(a))<(counts[b]/weight(b))?a:b);
    let resource=this.nearest(e,t=>t.kind==='resource'&&!t.water&&t.type===type&&t.amount>0&&canGatherWildlife(this,e.owner,t));if(!resource)resource=this.nearest(e,t=>t.type==='farm'&&t.owner===e.owner&&t.progress>=1);if(resource){e.gatherType=resource.type==='farm'?'food':resource.type;e.order={type:'gather',target:resource.id};e.path=[];}}
  assignEconomy(owner){for(const e of this.owned(owner,'unit','villager'))if(!e.order)this.assignWorker(e);}
  aiBuild(type,owner=1){const tc=this.owned(owner,'building','towncenter')[0];if(!tc)return false;const worker=this.owned(owner,'unit','villager').find(w=>!['build','repair'].includes(w.order?.type));if(!worker)return false;
    const limit=this.halfWorld-9;
    for(let i=0;i<24;i++){const angle=this.rng()*Math.PI*2,r=12+this.rng()*23,x=clamp(tc.x+Math.cos(angle)*r,-limit,limit),z=clamp(tc.z+Math.sin(angle)*r,-limit,limit);if(this.buildValid(type,x,z,owner))return this.build(type,x,z,[worker.id],owner);}return false;
  }
  tickAI(){const m=this.options.mode;if(this.options.multiplayer||['sandbox','tutorial','survival','endless'].includes(m)||this.mission?.survival)return;const p=this.players[1],difficulty=DIFFICULTIES[this.options.difficulty],tc=this.owned(1,'building','towncenter')[0];if(!tc)return;
    this.assignEconomy(1);const workers=this.owned(1,'unit','villager');
    if(workers.length<22&&!tc.queue.some(q=>q.kind==='unit'))this.train(tc.id,'villager');
    if(this.capacity(1)-this.population(1)-this.reservedPopulation(1)<5&&!this.owned(1,'building','house').some(b=>b.progress<1))this.aiBuild('house');
    if(p.age<3&&!p.agePending&&workers.length>=10&&this.canAfford(AGE_COSTS[p.age],1))this.research(tc.id,'age');
    const priorities=['barracks',...(p.age>=1?['range','stable','blacksmith','market']:[]),...(p.age>=2?['workshop','tower','monastery']:[])];
    for(const type of priorities)if(!this.owned(1,'building',type).length&&this.canAfford(BUILDINGS[type].cost,1)){this.aiBuild(type);break;}
    const berries=this.entities.some(e=>e.hp>0&&e.kind==='resource'&&e.type==='food'&&!e.water&&e.amount>0&&distance(e,tc)<52);
    if((!berries||p.resources.food<150)&&this.owned(1,'building','farm').length<Math.max(5,Math.ceil(workers.length*.35)))this.aiBuild('farm');
    for(const b of this.owned(1,'building').filter(e=>e.progress>=1&&e.queue.length<2)){
      const choices=Object.entries(UNITS).filter(([type,d])=>type!=='villager'&&type!=='scout'&&d.age<=p.age&&d.at.includes(b.type));
      if(choices.length){const [type]=choices[Math.floor(this.rng()*choices.length)];this.train(b.id,type);}
      if(b.type==='blacksmith'){for(const tech of ['attack','armor','ranged'])if(p.tech[tech]<p.age&&!b.queue.length)this.research(b.id,tech);}
    }
    const soldiers=this.owned(1,'unit').filter(e=>e.type!=='villager'&&e.type!=='fishingboat'&&e.type!=='king'&&!e.embarked);
    if(this.time>=this.nextAttack&&soldiers.length>=4){const target=this.options.mode==='regicide'?this.owned(0,'unit','king')[0]:this.owned(0,'building','towncenter')[0];if(target){this.command(soldiers.map(e=>e.id),{type:'attackmove',x:target.x,z:target.z});this.nextAttack=this.time+Math.max(35,70*difficulty.ai);this.emit('raid',{});}}
    const king=this.owned(1,'unit','king')[0];if(king&&king.hp<king.maxHp*.6&&tc)king.order={type:'move',x:tc.x+8,z:tc.z-7};
    if((m==='dominion'||m==='koth'||this.mission?.dominion)&&this.time>65){const free=soldiers.filter(e=>!e.order||e.order.type!=='attack');for(const shrine of this.entities.filter(e=>e.kind==='shrine'&&e.owner!==1)){const group=free.splice(0,3);this.command(group.map(e=>e.id),{type:'attackmove',x:shrine.x,z:shrine.z});}}
    if(m==='wonder'&&p.age===3&&this.time>700&&!this.owned(1,'building','wonder').length&&this.canAfford(BUILDINGS.wonder.cost,1))this.aiBuild('wonder');
  }
  spawnWave(){
    const wave=this.wave+1,difficulty=DIFFICULTIES[this.options.difficulty],s=this.worldSize/WORLD;
    const sides=[{x:58*s,z:55*s},{x:-58*s,z:-55*s},{x:60*s,z:-50*s}],base=sides[(wave-1)%sides.length];
    const types=Array.from({length:Math.round((5+wave*2.5)*difficulty.wave)},(_,i)=>{
      if(wave>=8&&i%10===0)return 'catapult';
      if(wave>=5&&i%8===0)return 'ram';
      if(wave>=3&&i%4===0)return 'knight';
      return i%3===0?'archer':'spearman';
    });
    const previousAge=this.players[1].age;
    this.players[1].age=Math.min(3,Math.floor(wave/3));
    let count=types.length;
    const revisedCampaign=this.mission?.survival&&!legacyCampaignReplay(this);
    const revisedSurvival=this.options.mode==='survival'&&usesSkirmishRules(this);
    if(revisedCampaign||revisedSurvival){
      count=revisedCampaign?deployCampaignTroops(this,1,types,base,{attack:true,frontline:true}).length:
        deploySurvivalWave(this,types,[base,...sides.filter(point=>point!==base)]);
      if(!count){this.players[1].age=previousAge;this.nextWave=this.time+5;return;}
    }else{
      const tc=this.owned(0,'building','towncenter')[0];
      for(const [i,type] of types.entries()){
        const unit=this.addUnit(type,1,base.x+i%6*1.8,base.z+Math.floor(i/6)*1.8);
        if(tc)unit.order={type:'attackmove',x:tc.x,z:tc.z};
      }
    }
    this.wave=wave;this.nextWave=this.time+95;this.emit('wave',{wave,count});
    // Supply caravans reward surviving a wave without removing the need for an economy.
    if(this.wave>1)for(const key of ['food','wood','gold'])this.players[0].resources[key]+=80+this.wave*15;
  }
  tickShrines(dt){const shrines=this.candidatesFor('shrine');if(!shrines.length)return;
    const revised=(this.options.mode==='dominion'||this.options.mode==='koth')&&usesSkirmishRules(this);
    const eligible=e=>revised?!e.embarked&&!UNITS[e.type].naval&&UNITS[e.type].damage>0:e.type!=='villager';
    for(const s of shrines){
      // Owners are visited in order, so the first ally retains capture priority.
      // A second team contests the shrine regardless of later arrivals.
      let side=-1;
      for(let owner=0;owner<this.players.length;owner++){
        let present=false;
        for(const unit of this.ownedCandidatesFor(owner,'unit')){
          if(unit.owner===owner&&unit.hp>0&&eligible(unit)&&distance(s,unit)<7){present=true;break;}
        }
        if(!present)continue;
        if(side>=0&&!this.allied(side,owner)){side=-1;break;}
        if(side<0)side=owner;
      }
      if(side>=0&&s.owner!==side){if(s.capturer!==side){s.capturer=side;s.progress=0;}s.progress+=dt;if(s.progress>=18){s.owner=side;s.progress=0;this.emit('capture',{owner:side});}}else if(side<0)s.progress=Math.max(0,s.progress-dt*.5);
      if(s.owner>=0&&this.players[s.owner])this.players[s.owner].resources.gold+=dt*.55;
    }
    const isKoth=this.options.mode==='koth';
    const shrineVictory=this.options.mode==='dominion'||isKoth||Boolean(this.mission?.dominion);
    this.hold=shrines.every(e=>e.owner>=0&&(e.owner===0||this.allied(0,e.owner)))?this.hold+dt:0;
    this.enemyHold=shrines.every(e=>e.owner>=0&&this.hostile(0,e.owner))?this.enemyHold+dt:0;
    if(!shrineVictory)return;
    if(revised&&!this.count(0,'building','towncenter'))return;
    if(this.hold>=180)this.end(true,isKoth?'The central monument belongs to your crown.':'The sacred valley is yours.');
    if(this.enemyHold>=180&&(!revised||this.count(1,'building','towncenter')))this.end(false,isKoth?'The rival kingdom held the central monument.':'The rival kingdom united the sacred valley.');
  }
  tickWonderRace(dt){
    const revised=usesSkirmishRules(this);
    if(revised&&!this.count(0,'building','towncenter'))return;
    if(revised)this.wonderTargets??=[null,null];
    for(let owner=0;owner<2;owner++){
      const complete=this.owned(owner,'building','wonder').filter(e=>e.progress>=1);
      if(revised){
        const previous=this.wonderTargets[owner],current=complete.find(e=>e.id===previous)||complete[0];
        if(previous!=null&&previous!==current?.id)this.wonderTime[owner]=0;
        this.wonderTargets[owner]=current?.id??null;
      }
      this.wonderTime[owner]=complete.length?this.wonderTime[owner]+dt:0;
      if(this.wonderTime[owner]>=240&&(!revised||this.count(owner,'building','towncenter')))this.end(owner===0,owner===0?'Your monument will stand for a thousand years.':'The rival monument secured their legacy.');
    }
  }
  unitVision(e){
    if(!e)return 15;
    if(Number.isFinite(e.vision))return e.vision;
    const base=UNITS[e.type]?.vision||15;
    const mult=e.owner===0&&e.type==='scout'&&Number.isFinite(this.campaignRelicVisionBonus)&&this.campaignRelicVisionBonus>1?this.campaignRelicVisionBonus:1;
    return Math.round(base*mult);
  }
  toggleHeroAutoCast(heroId,owner=0){
    const h=this.get(heroId);
    if(!h||h.hp<=0||h.owner!==owner||!isHeroUnit(h))return null;
    h.autoCast=h.autoCast===false;
    return h.autoCast;
  }
  castHeroSkill(heroId,slot,owner=0){
    const h=this.get(heroId);
    if(!h||h.hp<=0||h.owner!==owner||!isHeroUnit(h))return false;
    return triggerHeroSkill(this,h,Number(slot)||0);
  }
  isVisible(x,z){const c=this.cell(x,z);return !!this.visible[c.z*this.gridSize+c.x];}
  isExplored(x,z){const c=this.cell(x,z);return !!this.explored[c.z*this.gridSize+c.x];}
  updateFog(){this.visible.fill(0);for(const owner of this.revealedOwners||[])for(const e of this.owned(owner,'building')){const c=this.cell(e.x,e.z),r=Math.ceil(e.r/2)+2;for(let z=Math.max(0,c.z-r);z<=Math.min(this.gridSize-1,c.z+r);z++)for(let x=Math.max(0,c.x-r);x<=Math.min(this.gridSize-1,c.x+r);x++){this.visible[z*this.gridSize+x]=1;this.explored[z*this.gridSize+x]=1;}}
    const shared=(this.options.mode==='custom'&&this.options.shareVision)||(this.mission&&this.players.length>2),tactical=this.tacticalEnabled(),phase=tactical?this.tacticalPhase():0,polish=this.simulationRules>=WORLD_POLISH_RULES_VERSION,originHeight=tactical&&!polish?tacticalHeight(this.options.map,this.options.seed,0,0,phase):0,biomeBonus=tactical?biomeVisionModifier(this.options.map):0,flat=polish?this.spawnPositions:null;
    for(const e of this.candidatesFor('unit')){if(e.hp<=0||e.embarked||!(e.owner===0||shared&&this.allied(0,e.owner)))continue;let r=this.unitVision(e);if(tactical){const unitH=tacticalHeight(this.options.map,this.options.seed,e.x,e.z,phase,flat);const refH=polish?localReferenceHeight(this.options.map,this.options.seed,e.x,e.z,phase,flat):originHeight;r=Math.max(6,r+elevationVisionBonus(unitH,refH)+biomeBonus);}const c=this.cell(e.x,e.z);revealVisionCircle(this.visible,this.explored,this.gridSize,c.x,c.z,Math.ceil(r/2));}
    for(const e of this.candidatesFor('building')){if(e.hp<=0||e.embarked||e.progress<=0||!(e.owner===0||shared&&this.allied(0,e.owner)))continue;const c=this.cell(e.x,e.z);revealVisionCircle(this.visible,this.explored,this.gridSize,c.x,c.z,Math.ceil((BUILDINGS[e.type].vision||18)/2));}
    for(const s of this.candidatesFor('shrine')){if(s.owner<0||!(s.owner===0||shared&&this.allied(0,s.owner)))continue;const c=this.cell(s.x,s.z);for(let z=Math.max(0,c.z-9);z<=Math.min(this.gridSize-1,c.z+9);z++)for(let x=Math.max(0,c.x-9);x<=Math.min(this.gridSize-1,c.x+9);x++){this.visible[z*this.gridSize+x]=1;this.explored[z*this.gridSize+x]=1;}}
    revealResourceChanges(this);
    this.fogRevision++;
  }
  tutorialObjectives(touch=false){return [
    {text:'Gather 100 resources. Your villagers are already working.',done:this.stats.gathered>=100},
    {text:'Select villagers, open Build, and construct a house.',done:Boolean(this.tutorialFlags.house)},
    {text:'Select the barracks and train 3 spearmen.',done:this.owned(0,'unit','spearman').length>=3},
    {text:touch?'Tap the ground to command your troops.':'Right-click the ground to command your troops.',done:Boolean(this.tutorialFlags.command)},
    {text:'Select the town center and advance to the Feudal Age.',done:this.players[0].age>=1},
  ];}
  end(won,reason){if(this.ended)return;this.ended={won,reason};this.emit('end',this.ended);}
  checkVictory(){if(this.options.mode==='sandbox')return;
    if(this.options.mode==='regicide'){if(!this.owned(0,'unit','king').length)this.end(false,'Your sovereign has fallen.');else if(!this.owned(1,'unit','king').length)this.end(true,'The rival sovereign is defeated. Your crown endures.');return;}
    if(this.options.mode==='siege'){if(!this.owned(0,'building','keep').length)return this.end(false,'Your castle has fallen to the siege.');if(!this.owned(0,'building','towncenter').length)return this.end(false,'Your last town center has fallen.');if(!this.owned(1,'building','keep').length)return this.end(true,'The rival stronghold has fallen. Iron Pass is yours.');return;}
    if(this.options.mode==='campaign13'&&this.campaignState&&this.campaignState.stage===0){
      if(!this.owned(0,'unit','king').length&&!this.owned(0,'unit').length)return this.end(false,'Your royal vanguard fell before Oakhold could be rescued.');
      return;
    }
    if(this.options.mode==='endless'){if(!this.owned(0,'building','towncenter').length)this.end(false,`Your fortified citadel endured ${this.wave} ${this.wave===1?'wave':'waves'} and claimed ${this.stats.kills} foes before falling.`);return;}
    if(!this.owned(0,'building','towncenter').length)return this.end(false,'Your last town center has fallen.');
    if(this.mission?.actFour||this.mission?.actFive)return;
    if(this.options.mode==='tutorial'){if(this.tutorialObjectives().every(o=>o.done))this.end(true,'Your first settlement is thriving. You are ready to rule.');return;}
    const survival=this.options.mode==='survival'||this.mission?.survival;if(survival){const max=this.mission?.waves||10;if(this.wave>=max&&!this.owned(1,'unit').length&&(!this.mission||this.owned(0,'building','keep').some(b=>b.progress>=1)))this.end(true,'Your kingdom endured every assault.');return;}
    if(!this.owned(1,'building','towncenter').length){if(this.options.mode==='campaign1'&&(!this.owned(0,'building','barracks').length||this.owned(0,'unit').filter(e=>e.type!=='villager'&&e.type!=='scout').length<6))return;if(this.options.mode==='campaign2'&&this.players[0].age<2)return;this.end(true,'The rival capital has fallen. The frontier is yours.');}
  }
  tick(dt){if(this.ended)return;this.time+=dt;
    this.ownerIndexActive=true;
    try{
    const entities=this.entitySpatial??=new SpatialBuckets(8),units=this.unitSpatial??=new SpatialBuckets(4);entities.reset();units.reset();this.entityBuckets=entities.columns;this.unitBuckets=units.columns;this.maxEntityRadius=0;
    for(const e of this.entities)if(e.hp>0){entities.add(e,e.kind==='unit'||e.kind==='building');this.maxEntityRadius=Math.max(this.maxEntityRadius,e.r||0);if(e.kind==='unit'&&!e.embarked)units.add(e);}
    // Reuse the team lookup for all unit and tower searches during this tick.
    const owners=this.combatTargetOwners??=[];
    for(let owner=0;owner<this.players.length;owner++){
      let mask=0;
      for(let other=0;other<this.players.length;other++)if(this.hostile(owner,other))mask|=1<<other;
      owners[owner]=mask;
    }
    // Keep the start-of-tick snapshot semantics without allocating a full copy.
    const tickEntityCount=this.entities.length;
    for(let i=0;i<tickEntityCount;i++){const e=this.entities[i];if(e.hp>0){if(e.kind==='unit')this.tickUnit(e,dt);else if(e.kind==='building')this.tickBuilding(e,dt);}}
    resolveNavalSpacing(this,dt);
    tickWildlife(this,dt);
    tickHeroesAndWonders(this,dt);
    this.tickProjectiles();
    this.aiClock+=dt;if(this.options.mode==='custom'||this.players.length>2)this.tickCustomAI(dt);else if(this.aiClock>=3*DIFFICULTIES[this.options.difficulty].ai){this.aiClock=0;this.tickAI();}
    const survival=this.options.mode==='survival'||this.mission?.survival;if(survival&&this.time>=this.nextWave&&this.wave<(this.mission?.waves||10))this.spawnWave();
    if(this.options.mode==='endless'&&this.time>=this.nextWave)spawnEndlessWave(this);
    if((this.options.mode==='survival'||this.options.mode==='endless')&&this.wave>0&&usesSkirmishRules(this)&&this.time>=(this.nextSurvivalAttackCheck??0)){
      this.nextSurvivalAttackCheck=this.time+.5;
      tickCampaignAttacks(this,recoverSurvivalAttacker);
    }
    this.tickShrines(dt);
    if(this.options.mode==='wonder')this.tickWonderRace(dt);
    this.fogClock+=dt;if(this.fogClock>.5){this.updateFog();this.fogClock=0;}this.checkVictory();
    retireDeadUnits(this);
    // Bound event history; observers receive events immediately.
    if(this.events.length>200)this.events.splice(0,100);
    }finally{this.ownerIndexActive=false;}
  }
  serialize(){return {version:1,bridgeRoadHalfWidth,fogSnapshot:captureFog(this),navigationRevision:this.revision,routeReservations:saveApproaches(this),nextSurvivalAttackCheck:this.nextSurvivalAttackCheck,rngState:this.rng.state,commanderAI:this.commanderAI||null,campaignRelicVisionBonus:this.campaignRelicVisionBonus||null,options:this.options,entities:this.entities,barriers:this.barriers||[],battlefieldProps:this.battlefieldProps||[],players:this.players,nextId:this.nextId,time:this.time,wave:this.wave,nextWave:this.nextWave,nextAttack:this.nextAttack,hold:this.hold,enemyHold:this.enemyHold,wonderTime:this.wonderTime,...(this.wonderTargets?{wonderTargets:this.wonderTargets}:{}),...(this._announcedWonders?{announcedWonders:{...this._announcedWonders}}:{}),...(Number.isFinite(this._heroScanClock)?{heroScanClock:this._heroScanClock}:{}),...(Number.isFinite(this._wonderClock)?{wonderClock:this._wonderClock}:{}),...(Number.isFinite(this._oilClock)?{oilClock:this._oilClock}:{}),stats:this.stats,tutorialFlags:this.tutorialFlags,explored:Array.from(this.explored),ended:this.ended,...serializeResourceMemory(this)};}
  static restore(data){
    if(data.version!==1||!Array.isArray(data.entities)||!data.players)throw new Error('Unsupported save file');
    const s=new Simulation(data.options,true);
    // Version-one saves store each opening location on the player. Restore
    // the original terrain and roads around that layout, even across map revisions.
    const starts=s.spawnPositions.map((start,owner)=>data.players[owner]?.start??start);
    for(const site of s.startingSites){
      const seeded=s.spawnPositions[site.owner],saved=starts[site.owner];
      site.x+=saved.x-seeded.x;
      site.z+=saved.z-seeded.z;
    }
    s.spawnPositions=starts;
    for(const key of ['entities','players','nextId','time','wave','nextWave','nextAttack','hold','enemyHold','wonderTime','stats','tutorialFlags','ended'])s[key]=data[key];
    if(Array.isArray(data.wonderTargets))s.wonderTargets=[data.wonderTargets[0]??null,data.wonderTargets[1]??null];
    if(data.announcedWonders&&typeof data.announcedWonders==='object')s._announcedWonders={...data.announcedWonders};
    else{
      const announced={};
      for(const e of s.entities){
        if(e.hp>0&&e.kind==='building'&&e.type==='wonder'){
          announced[`start:${e.owner}:${e.id}`]=true;
          if(e.progress>=1)announced[`done:${e.owner}:${e.id}`]=true;
        }
      }
      if(Object.keys(announced).length)s._announcedWonders=announced;
    }
    if(Number.isFinite(data.nextSurvivalAttackCheck))s.nextSurvivalAttackCheck=data.nextSurvivalAttackCheck;
    if(Number.isFinite(data.heroScanClock))s._heroScanClock=data.heroScanClock;
    if(Number.isFinite(data.wonderClock))s._wonderClock=data.wonderClock;
    if(Number.isFinite(data.oilClock))s._oilClock=data.oilClock;
    if(Number.isFinite(data.campaignRelicVisionBonus))s.campaignRelicVisionBonus=data.campaignRelicVisionBonus;
    for(const pl of s.players){if(pl)pl.tech={...Object.fromEntries(Object.keys(TECHS).map(type=>[type,0])),...(pl.tech||{})};}
    s.commanderAI=data.commanderAI||null;
    s.barriers=Array.isArray(data.barriers)?data.barriers.map(b=>({...b})):[];
    s.battlefieldProps=Array.isArray(data.battlefieldProps)?data.battlefieldProps.map(b=>({...b})):[];
    restoreWallLinks(s.entities);
    if(data.rngState!==undefined)s.rng.state=data.rngState;
    s.explored=Uint8Array.from(data.explored);
    // Paths carry the revision at which they were computed. Retain the
    // matching world revision until an actual obstacle or save repair changes it.
    s.revision=Number.isSafeInteger(data.navigationRevision)&&data.navigationRevision>=0
      ?data.navigationRevision:s.revision+1;
    s.grids={};
    clearSavedBridgeResources(s);
    restoreBridgeOccupants(s,data.bridgeRoadHalfWidth);
    if(!s.ended&&!s.options.skirmishSimulation&&['dominion','koth'].includes(s.options.mode)&&usesSkirmishRules(s))placeSkirmishShrines(s,{repairOnly:true});
    s.index=null;
    if(s.revision===data.navigationRevision)restoreApproaches(s,data.routeReservations);
    s.revealedOwners=data.revealedOwners||[];
    restoreResourceMemory(s,data.resourceMemory);
    if(s.revision!==data.navigationRevision||!restoreFog(s,data.fogSnapshot))s.updateFog();
    return s;
  }
}

installFrontiers(Simulation);
installTactics(Simulation);
installCommanderAI(Simulation);
installCampaigns(Simulation);
installCustomBattle(Simulation);
installGarrison(Simulation);
installMedievalMechanics(Simulation);
installProjectileCombat(Simulation);
