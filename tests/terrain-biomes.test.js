import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {MAPS} from '../src/data.js';
import {Simulation} from '../src/simulation.js';
import {Landscape} from '../src/landscape.js';
import {terrainRelief,broadRelief,tacticalHeight,terrainPhase,highGroundMultiplier,slopeAt,slopeSpeedFactor,biomeVisionModifier,biomeSpeedFactor,tacticalTerrainEnabled,HIGH_GROUND_THRESHOLD} from '../src/terrain-elevation.js';
import {terrainWeights} from '../src/terrain-layout.js';
import {waterChannels,channelAt,dryBankFootprint,landBank} from '../src/map-water.js';
import {bridgeSpans} from '../src/bridge-layout.js';
import {terrainBiome,biomeProfile,isSnowBiome,isAridBiome,treePalette,LEGACY_MEADOW_MAPS,NEW_BIOME_MAPS} from '../src/terrain-biomes.js';
import {drawBattlePreviewCanvas} from '../src/map-preview.js';
import {BATTLE_SIZES,battlePreset,normalizeBattle} from '../src/custom-battle.js';
import {customMapMarkers} from '../src/custom-map-preview.js';
import {customMapTerrain} from '../src/sim-worker-protocol.js';

const hex=value=>new THREE.Color(value);

test('new map kinds are registered with distinct palettes and gameplay profiles',()=>{
  for(const map of NEW_BIOME_MAPS){
    assert.ok(MAPS[map]?.name,map+' is selectable');
    assert.ok(MAPS[map].desc.length>30,map+' explains its premise');
    const style=terrainBiome(map),profile=biomeProfile(map);
    assert.equal(style.ground.length,3);
    assert.ok(profile.strength>0&&profile.cliffs>0,map+' has cliffs');
    assert.ok(profile.wood>0&&profile.gold>0&&profile.stone>0&&profile.food>0);
  }
  assert.equal(NEW_BIOME_MAPS.length,7);
  assert.equal(LEGACY_MEADOW_MAPS.includes('highlands'),true);
  // Palettes must be genuinely different, not seven shades of green.
  const signatures=NEW_BIOME_MAPS.map(map=>{
    const c=hex(terrainBiome(map).ground[0]);
    return `${Math.round(c.r*10)}:${Math.round(c.g*10)}:${Math.round(c.b*10)}`;
  });
  assert.equal(new Set(signatures).size,NEW_BIOME_MAPS.length,'every biome has a distinct base colour');
  for(const map of ['arid','tundra','volcanic']){
    const c=hex(terrainBiome(map).ground[0]);
    assert.ok(!(c.g>c.r&&c.g>c.b),map+' is not another green meadow');
  }
  assert.equal(isSnowBiome('tundra'),true);
  assert.equal(isSnowBiome('winter'),true);
  assert.equal(isSnowBiome('arid'),false);
  assert.equal(isAridBiome('arid'),true);
  assert.equal(isAridBiome('volcanic'),true);
  // Every registered map gets a distinct climate-matched conifer palette.
  for(const map of Object.keys(MAPS)){
    const pal=treePalette(map);
    assert.ok(Number.isInteger(pal.leaf)&&Number.isInteger(pal.leafDark)&&Number.isInteger(pal.trunk),map+' has tree colors');
    assert.match(pal.minimap,/^#[0-9a-f]{6}$/i,map+' has minimap wood tint');
  }
  assert.notEqual(treePalette('arid').leaf,treePalette('highlands').leaf,'arid uses warm desert cedar foliage');
  assert.notEqual(treePalette('volcanic').leaf,treePalette('highlands').leaf,'volcanic uses ash-charred conifer foliage');
  assert.notEqual(treePalette('tundra').leaf,treePalette('winter').leaf,'tundra uses cooler glacial blue-spruce foliage');
});

test('cliffs and plateaus create measurable elevation range on every new map',()=>{
  for(const map of NEW_BIOME_MAPS){
    const land=new Landscape(512,map,400),geometry=land.geometry(land.renderSize,112);
    const range=geometry.boundingBox.max.y-geometry.boundingBox.min.y;
    assert.ok(range>10,map+' has real relief: '+range);
    assert.ok(geometry.attributes.position.array.every(Number.isFinite),map+' geometry is finite');
    const flats=new Set(),phase=land.phase;
    for(let x=-70;x<=70;x+=7)for(let z=-70;z<=70;z+=7)flats.add(Math.round(terrainRelief(map,x,z,phase)));
    assert.ok(flats.size>6,map+' has varied elevations, not a flat plane');
    geometry.dispose();
  }
});

test('tactical height uses the same seeded relief as the rendered terrain',()=>{
  for(const map of NEW_BIOME_MAPS){
    const seed=913,phase=terrainPhase(seed),land=new Landscape(seed,map,400);
    for(const [x,z]of [[-37,30],[0,0],[27,19],[52,43]]){
      const tactical=tacticalHeight(map,seed,x,z),rendered=broadRelief(map,x,z,land.phase);
      assert.ok(Math.abs(tactical-rendered)<1e-9,`${map} shares one height field at ${x},${z}`);
    }
  }
  assert.equal(tacticalTerrainEnabled('highlands'),false,'legacy maps keep published balance');
  assert.equal(tacticalTerrainEnabled('volcanic'),true);
});

test('high ground gives a bounded, measurable combat advantage',()=>{
  assert.equal(highGroundMultiplier(5,5),1,'flat ground is neutral');
  const downhill=highGroundMultiplier(12,0),uphill=highGroundMultiplier(0,12);
  assert.ok(downhill>1.1&&downhill<=1.25,'downhill bonus is capped');
  assert.ok(uphill<.95&&uphill>=.85,'uphill penalty is capped');
  assert.equal(highGroundMultiplier(HIGH_GROUND_THRESHOLD,0,{siege:true}),1,'siege keeps neutral on the threshold');
  assert.ok(highGroundMultiplier(12,0,{siege:true})<downhill,'siege gets half the effect');
  assert.ok(slopeSpeedFactor(.1)===1);
  assert.ok(slopeSpeedFactor(2)<1&&slopeSpeedFactor(2)>=.65,'steep slopes slow but never stop units');
});

test('high-ground advantage is real in simulation damage on cliff maps',()=>{
  const sim=new Simulation({mode:'sandbox',map:'highland',seed:512});
  assert.equal(sim.tacticalEnabled(),true);
  const phase=sim.tacticalPhase();
  let low=null,high=null;
  for(let x=-70;x<=70;x+=2)for(let z=-70;z<=70;z+=2){
    const h=tacticalHeight('highland',512,x,z,phase);
    if(!low||h<low.h)low={x,z,h};
    if(!high||h>high.h)high={x,z,h};
  }
  assert.ok(high.h-low.h>HIGH_GROUND_THRESHOLD*2,'map has a real hill and valley');
  const archer=type=>sim.addUnit(type,0,high.x,high.z),enemy=type=>sim.addUnit(type,1,low.x,low.z);
  const fromAbove=sim.attackDamage(archer('archer'),enemy('spearman'));
  const fromBelow=sim.attackDamage(sim.addUnit('archer',0,low.x,low.z),sim.addUnit('spearman',1,high.x,high.z));
  assert.ok(fromAbove>fromBelow,`downhill shots hit harder: ${fromAbove} vs ${fromBelow}`);
  const legacy=new Simulation({mode:'sandbox',map:'highlands',seed:512});
  assert.equal(legacy.tacticalEnabled(),false);
  assert.equal(legacy.terrainCombatMultiplier({x:60,z:60},{x:0,z:0},'ranged'),1);
});

test('water channels are shared by rendering and navigation',()=>{
  for(const map of ['coast','valley','rivers','riverland','archipelago']){
    const channels=waterChannels(map);
    assert.ok(channels.length>0,map+' has water');
    const land=new Landscape(512,map,400);
    assert.deepEqual(land.channels(),channels);
    // Coast is the naval map: it is crossed by transports, not bridges.
    assert.equal(bridgeSpans(map).length,map==='coast'?0:channels.length,map+' bridge layout is intentional');
    const c=channels[0],z=40,x=c.center+Math.sin(z*c.frequency)*c.bend;
    assert.equal(channelAt(map,x,z),true,`${map} water agrees at a sample point`);
    const sim=new Simulation({mode:'sandbox',map,seed:512});
    assert.equal(sim.isWater(x,z),true,`${map} navigation agrees with the rendered water`);
  }
  assert.equal(waterChannels('arid').length,0,'desert is dry');
  assert.equal(new Simulation({mode:'sandbox',map:'arid',seed:1}).isWater(0,60),false);
});

test('every new map generates a playable seeded simulation',()=>{
  for(const map of NEW_BIOME_MAPS){
    const sim=new Simulation({mode:'sandbox',map,seed:4301});
    assert.ok(sim.owned(0,'building','towncenter').length>0,map+' has a capital');
    assert.ok(sim.entities.filter(e=>e.kind==='resource').length>40,map+' has an economy');
    const profile=biomeProfile(map),wood=sim.entities.filter(e=>e.kind==='resource'&&e.type==='wood').length,stone=sim.entities.filter(e=>e.kind==='resource'&&e.type==='stone').length;
    assert.ok(profile.wood>profile.stone?wood>=stone*.5:stone>0,map+' resource mix is coherent');
    assert.ok(sim.entities.every(e=>Number.isFinite(e.x)&&Number.isFinite(e.z)));
    for(let i=0;i<50;i++)sim.tick(.1);
    assert.ok(sim.stats.gathered>=0,map+' advances without error');
  }
});

test('terrain splat weights give new biomes a distinct surface signature',()=>{
  const flat=map=>{
    const land=new Landscape(512,map,400);
    return terrainWeights(land,20,1,20,1);
  };
  const meadow=flat('highlands'),arid=flat('arid'),rocky=flat('volcanic');
  assert.ok(meadow.grass>.72,'legacy meadow stays grassy');
  assert.ok(arid.soil+arid.rock>meadow.soil+meadow.rock,'arid ground is bare earth/stone');
  assert.ok(rocky.rock>meadow.rock,'volcanic ground is exposed rock');
  for(const map of NEW_BIOME_MAPS){
    const w=flat(map);
    assert.ok(Number.isFinite(w.grass)&&Number.isFinite(w.soil)&&Number.isFinite(w.rock));
    assert.ok(Math.abs(w.grass+w.soil+w.rock-1)<1e-6,map+' weights are normalized');
  }
  const archShore=terrainWeights(new Landscape(512,'archipelago',400),40-8-.5,1,0,1);
  assert.ok(archShore.soil>.5,'archipelago shores expose sandy beach inlets');
});

test('biome tactical rules enforce woodland sight lines, tundra ridges, and riverland soft ground',()=>{
  assert.equal(biomeVisionModifier('woodland'),-2);
  assert.equal(biomeVisionModifier('tundra'),1);
  assert.equal(biomeVisionModifier('highlands'),0);
  assert.ok(biomeSpeedFactor('riverland',.25)<1&&biomeSpeedFactor('riverland',.25)>=.88);
  assert.equal(biomeSpeedFactor('riverland',2),1);
  assert.equal(biomeSpeedFactor('highland',.25),1);

  const visibleArea=map=>{
    const sim=new Simulation({mode:'sandbox',map,seed:512});
    sim.entities=sim.entities.filter(e=>e.owner!==0);
    sim.addUnit('scout',0,0,0);
    sim.updateFog();
    return sim.visible.reduce((sum,cell)=>sum+cell,0);
  };
  assert.ok(visibleArea('woodland')<visibleArea('tundra'),'woodland shortens sight lines while tundra opens them');

  const riverSim=new Simulation({mode:'sandbox',map:'riverland',seed:512}),phase=riverSim.tacticalPhase();
  let soft=null;
  for(let x=-60;x<=60;x+=4)for(let z=-60;z<=60;z+=4){
    if(riverSim.isWater(x,z))continue;
    const h=tacticalHeight('riverland',512,x,z,phase),slope=slopeAt('riverland',512,x,z,phase);
    if(h<.5&&slope<.35){soft={x,z};break;}
  }
  assert.ok(soft,'riverland has gentle low soft ground');
  const unit=riverSim.addUnit('spearman',0,soft.x,soft.z),startX=unit.x;
  riverSim.move(unit,{x:soft.x+10,z:soft.z},.1);
  const moved=Math.hypot(unit.x-startX,unit.z-soft.z);
  assert.ok(moved>0&&moved<.36*.98,'soft valley ground slightly slows land troops on riverland');
});

test('custom battle preview aligns water channels with authoritative map geometry',()=>{
  for(const map of ['rivers','riverland','archipelago']){
    const strokes=[];
    let currentPath=[],activeStyle=null,activeWidth=0;
    const ctx={
      fillStyle:'',strokeStyle:'',lineWidth:0,font:'',textAlign:'',textBaseline:'',
      fillRect(){},clearRect(){},arc(){},fill(){},fillText(){},
      beginPath(){currentPath=[];},
      moveTo(x,y){currentPath.push([x,y]);},
      lineTo(x,y){currentPath.push([x,y]);},
      stroke(){if(currentPath.length>1)strokes.push({style:activeStyle,width:activeWidth,points:currentPath});},
    };
    Object.defineProperty(ctx,'strokeStyle',{get:()=>activeStyle,set:v=>{activeStyle=v;}});
    Object.defineProperty(ctx,'lineWidth',{get:()=>activeWidth,set:v=>{activeWidth=v;}});
    const channels=waterChannels(map),worldSize=BATTLE_SIZES.vast.size;
    drawBattlePreviewCanvas(ctx,{map,worldSize,seed:512,size:260});
    assert.equal(strokes.length,channels.length,map+' preview draws each channel');
    channels.forEach((ch,idx)=>{
      const [px,py]=strokes[idx].points[0],z=(py/260-.5)*worldSize;
      const expectedX=((ch.center+Math.sin(z*ch.frequency)*ch.bend)/worldSize+.5)*260;
      assert.ok(Math.abs(px-expectedX)<1e-6,`${map} preview channel ${idx} matches world channel`);
    });
  }
});

test('classic shoreline starts keep settlements and their first resources on dry ground',()=>{
  for(const [map,mode,seed,worldSize] of [
    ['archipelago','sandbox',512,160],['archipelago','skirmish',2026,160],
    ['archipelago','regicide',7,240],['riverland','survival',1,160],['rivers','survival',512,160],
  ]){
    const sim=new Simulation({map,mode,seed,worldSize});
    for(const [owner,player] of sim.players.entries()){
      const sites=sim.entities.filter(entity=>entity.owner===owner);
      if(!sites.length)continue;
      const {start}=player,bank=landBank(map,start.x,start.z);
      for(const site of sites){
        const clearance=site.type==='towncenter'?1.8:site.kind==='building'?1.15:.25;
        assert.ok(dryBankFootprint(map,site.x,site.z,site.r+clearance,bank),[map,mode,owner,site.type].join(' '));
      }
      for(const type of ['wood','food','gold','stone']){
        assert.ok(sim.entities.some(entity=>entity.kind==='resource'&&entity.type===type&&Math.hypot(entity.x-start.x,entity.z-start.z)<=42&&landBank(map,entity.x,entity.z)===bank),[map,mode,owner,type].join(' '));
      }
    }
    const {x,z}=sim.players[0].start,channel=waterChannels(map).at(-1),farZ=-sim.halfWorld+5;
    assert.ok(sim.isVisible(x,z));
    assert.equal(sim.isExplored(channel.center+Math.sin(farZ*channel.frequency)*channel.bend,farZ),false);
  }
});

test('shoreline saves retain the saved opening positions and terrain footprints',()=>{
  const sim=new Simulation({map:'archipelago',mode:'sandbox',seed:512});
  const data=JSON.parse(JSON.stringify(sim.serialize()));
  const relocated=Simulation.restore(data);
  assert.deepEqual(relocated.spawnPositions,sim.spawnPositions);
  assert.deepEqual(relocated.startingSites,sim.startingSites);

  const savedStart={x:-39,z:30},start=data.players[0].start;
  const dx=savedStart.x-start.x,dz=savedStart.z-start.z;
  for(const entity of data.entities.filter(entity=>entity.owner===0)){entity.x+=dx;entity.z+=dz;}
  data.players[0].start=savedStart;
  const legacy=Simulation.restore(data),site=legacy.startingSites.find(site=>site.owner===0&&site.type==='towncenter');
  assert.deepEqual(legacy.spawnPositions[0],savedStart);
  assert.deepEqual({x:site.x,z:site.z},savedStart);
  assert.deepEqual(legacy.startingSites.filter(site=>site.owner===0).map(({x,z})=>[x,z]),sim.startingSites.filter(site=>site.owner===0).map(({x,z})=>[x+dx,z+dz]));
  assert.ok(legacy.isVisible(site.x,site.z));
});


test('Custom map preview markers match eight-kingdom starts and identify each relationship',()=>{
  for(const map of Object.keys(MAPS)){
    const battle=normalizeBattle({
      mode:'custom',map,mapSize:'large',seed:2026,slots:battlePreset('4v4'),playerSlot:3,
    });
    const markers=customMapMarkers(battle);
    const detail=customMapTerrain(battle);
    assert.equal(markers.length,8,map);
    assert.deepEqual(markers.filter(m=>m.role==='you').map(m=>m.slotNumber),[3],map);
    assert.equal(markers.filter(m=>m.role==='ally').length,3,map);
    assert.equal(markers.filter(m=>m.role==='rival').length,4,map);
    for(const marker of markers){
      const start=detail.starts[marker.slotNumber];
      assert.ok(Math.abs(marker.x-(start.x/battle.worldSize+.5))<1e-9,map);
      assert.ok(Math.abs(marker.y-(start.z/battle.worldSize+.5))<1e-9,map);
    }
  }
  const battle=normalizeBattle({mode:'custom',map:'highlands',slots:battlePreset('ffa8'),spectator:true,playerSlot:0});
  assert.ok(customMapMarkers(battle).every(marker=>marker.role==='kingdom'));
});

test('the enlarged map data contains the generated cliffs, woodlines and minerals for the selected seed',()=>{
  const options={mode:'custom',map:'waterfallgorge',mapSize:'spacious',seed:512,slots:battlePreset('ffa8')};
  const sim=new Simulation(options),detail=customMapTerrain(options);
  assert.ok(detail.barriers.length>0);
  assert.deepEqual(detail.barriers,sim.barriers.map(({x,z,r})=>({x,z,r})));
  assert.equal(detail.resources.length,sim.entities.filter(e=>e.kind==='resource'&&e.hp>0&&['wood','gold','stone'].includes(e.type)).length);
  assert.ok(detail.resources.some(resource=>resource.type==='wood'));
  assert.notDeepEqual(customMapTerrain({...options,seed:513}).resources,detail.resources);
});

test('volcanic and emberroad palettes stay dark charcoal without crushing linear reflectance to pitch black',()=>{
  const fs=globalThis.process?.getBuiltinModule?.('node:fs');
  for(const map of ['volcanic','emberroad']){
    const style=terrainBiome(map);
    const ground=hex(style.ground[0]),tint=hex(style.grassTint),cliff=hex(style.cliff);
    const luma=c=>0.2126*c.r+0.7152*c.g+0.0722*c.b;
    assert.ok(luma(ground)>=0.05&&luma(ground)<=0.16,`${map} base ground stays readable dark charcoal (got ${luma(ground).toFixed(4)})`);
    assert.ok(luma(tint)>=0.25&&luma(tint)<=0.48,`${map} grassTint avoids crushing PBR basalt texture (got ${luma(tint).toFixed(4)})`);
    assert.ok(luma(cliff)>=0.14&&luma(cliff)<=0.32,`${map} cliff tint preserves rock slope relief (got ${luma(cliff).toFixed(4)})`);
    assert.ok(!(ground.g>ground.r&&ground.g>ground.b),`${map} stays cool charcoal instead of green`);
  }
  if(fs){
    const glsl=fs.readFileSync(new URL('../src/terrain-surface.js',import.meta.url),'utf8');
    const tsl=fs.readFileSync(new URL('../src/render-nodes.js',import.meta.url),'utf8');
    assert.match(glsl,/mix\(vec3\(0\.76,\s*0\.78,\s*0\.83\),\s*vec3\(1\.16,\s*1\.14,\s*1\.18\)/,'WebGL2 volcanic ash drift avoids black crush');
    assert.match(glsl,/rawRock \*= vec3\(0\.86,\s*0\.88,\s*0\.94\)/,'WebGL2 volcanic rock keeps slope detail');
    assert.match(tsl,/mix\(vec3\(\.76,\.78,\.83\),vec3\(1\.16,1\.14,1\.18\)/,'WebGPU volcanic ash drift matches WebGL2');
    assert.match(tsl,/mul\(vec3\(\.86,\.88,\.94\)\)/,'WebGPU volcanic rock matches WebGL2');
  }
});
