import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import {inflateSync} from 'node:zlib';
import {UNITS,BUILDINGS,TECHS,MODES,FACTIONS,costText} from '../src/data.js';import {HERO_DEFS} from '../src/heroes.js';import {uiIcon,uiVectorIcon,UI_ICONS,ICON_MAP,FACTION_CREST_ICONS,HERO_SKILL_ICONS,UNIT_LINE_ICON_TILES,unitLineIcon,buildingIconKey,entityPortraitIcon,factionCrestIcon,heroSkillIcon,productionItemIcon} from '../src/ui-icons.js';import {NEARBY_ICONS} from '../src/nearby-ui.js';import manifest from '../src/ui-art/icon-manifest.json' with {type:'json'};

function pngCornerPixel(bytes){
  const colorType=bytes[25],idats=[];
  for(let off=8;off<bytes.length;){const len=bytes.readUInt32BE(off),type=bytes.toString('ascii',off+4,off+8);if(type==='IDAT')idats.push(bytes.subarray(off+8,off+8+len));off+=12+len;}
  const raw=inflateSync(Buffer.concat(idats));
  return colorType===6?{r:raw[1],g:raw[2],b:raw[3],a:raw[4]}:{r:raw[1],g:raw[2],b:raw[3],a:255};
}

test('professional local SVG artwork covers every unit, building, technology, faction crest, hero skill, nearby control and game mode',()=>{
  const svg=fs.readFileSync(new URL('../src/ui-art/icons.svg',import.meta.url),'utf8'),ids=[...svg.matchAll(/<symbol id="icon-([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(ids,manifest.icons);assert.equal(new Set(ids).size,ids.length);assert.equal(createHash('sha256').update(svg).digest('hex'),manifest.spriteSHA256);assert.ok(Buffer.byteLength(svg)<35000);
  for(const key of [...Object.keys(UNITS),...Object.keys(BUILDINGS),...Object.keys(TECHS),...MODES.map(m=>m.id)]){assert.ok(ICON_MAP[key],key+' has a semantic icon');assert.ok(ids.includes(ICON_MAP[key]),key+' exists in the bundled artwork');assert.match(UI_ICONS[key],/<svg\b/);assert.match(UI_ICONS[key],/aria-hidden="true"/);}
  for(const faction of Object.keys(FACTIONS)){const id=FACTION_CREST_ICONS[faction];assert.ok(id&&ids.includes(id),`faction crest ${faction} exists in icons.svg`);assert.doesNotMatch(uiVectorIcon(id),/#icon-circle-help/);}
  for(const def of Object.values(HERO_DEFS))for(const sk of def.skills){const id=HERO_SKILL_ICONS[sk.id];assert.ok(id&&ids.includes(id),`hero skill ${sk.id} exists in icons.svg`);assert.doesNotMatch(uiVectorIcon(id),/#icon-circle-help/);}
  for(const formation of ['formation-square','formation-line','formation-column','route','lock']){assert.ok(ids.includes(formation),`${formation} exists in icons.svg`);}
  for(const [name,markup] of Object.entries(NEARBY_ICONS)){assert.match(markup,/#icon-/,'NEARBY_ICONS.'+name+' uses unified icons.svg sprite');assert.doesNotMatch(markup,/#icon-circle-help/);}
  assert.ok(manifest.paintedAtlas,'icon-manifest.json tracks painted atlas provenance');
  const atlasBytes=fs.readFileSync(new URL('../src/ui-art/medieval-icons-atlas.webp',import.meta.url));
  assert.equal(createHash('sha256').update(atlasBytes).digest('hex'),manifest.paintedAtlas.sha256,'painted atlas SHA-256 matches manifest');
  assert.ok(manifest.unitLineAtlas,'icon-manifest.json tracks unit-line atlas provenance');
  const unitLineBytes=fs.readFileSync(new URL('../src/ui-art/unit-line-atlas.webp',import.meta.url));
  assert.equal(createHash('sha256').update(unitLineBytes).digest('hex'),manifest.unitLineAtlas.sha256,'unit-line atlas SHA-256 matches manifest');
  // Modern non-medieval Lucide mismatches replaced with dedicated medieval vector symbols
  for(const bad of ['logs','shopping-cart','megaphone'])assert.ok(!ids.includes(bad),`legacy mismatched symbol ${bad} removed from icons.svg`);
  assert.equal(ICON_MAP.wood,'timber-logs');
  assert.equal(ICON_MAP.cart,'wagon');
  assert.equal(ICON_MAP.tradecart,'wagon');
  assert.equal(ICON_MAP.wheelbarrow,'wheelbarrow');
  assert.equal(HERO_SKILL_ICONS.rally,'war-horn');
  assert.doesNotMatch(svg,/<(?:script|image|foreignObject|style)\b|javascript:|\bon\w+=/i);assert.match(svg,/Lucide Icons and Contributors/);assert.match(svg,/Skoll/);assert.match(svg,/Delapouite/);assert.match(svg,/creativecommons.org\/licenses\/by\/3.0/);
  assert.match(uiIcon('not-a-real-icon'),/#icon-circle-help/);assert.doesNotMatch(uiIcon('" onclick="bad'),/onclick/);
});

test('resource costs use readable resource names in both tooltips and game messages',()=>{
  assert.equal(costText({wood:75,gold:20}),'75 Wood · 20 Gold');assert.equal(costText({food:30.2,stone:12}),'31 Food · 12 Stone');assert.equal(costText({}), '');
});

test('phone and installed-app icon exports match the attributed vector source with zero white corners and proper maskable entries',()=>{
  const root=new URL('../public/',import.meta.url),art=JSON.parse(fs.readFileSync(new URL('../src/ui-art/app-icon-manifest.json',import.meta.url))),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  assert.equal(hash(fs.readFileSync(new URL('icon.svg',root))),art.sourceSHA256);
  for(const file of art.files){
    const bytes=fs.readFileSync(new URL(file.file,root));
    assert.equal(bytes.readUInt32BE(16),file.size);assert.equal(bytes.readUInt32BE(20),file.size);
    assert.equal(hash(bytes),file.sha256);assert.ok(bytes.length<80000,`${file.file} stays lightweight (${bytes.length} bytes)`);
    const corner=pngCornerPixel(bytes);
    if(file.maskable){
      assert.equal(corner.a,255,file.file+' maskable/apple icon is full-bleed opaque');
      assert.ok(corner.r<40&&corner.g<60&&corner.b<50,`${file.file} corner is dark emerald, never white (got ${JSON.stringify(corner)})`);
    }else{
      assert.equal(corner.a,0,file.file+' rounded any-purpose PNG uses true transparent corners');
    }
  }
  const app=JSON.parse(fs.readFileSync(new URL('manifest.webmanifest',root)));
  for(const size of [192,512]){
    assert.ok(app.icons.some(icon=>icon.sizes===`${size}x${size}`&&icon.type==='image/png'&&icon.purpose==='any'),`manifest has dedicated ${size}px any icon`);
    assert.ok(app.icons.some(icon=>icon.sizes===`${size}x${size}`&&icon.type==='image/png'&&icon.purpose==='maskable'),`manifest has dedicated ${size}px maskable icon`);
  }
  assert.ok(app.icons.every(icon=>icon.purpose!=='any maskable'),'manifest avoids deprecated combined "any maskable" purpose');
});


test('each unit upgrade has a distinct painted tile and compact silhouette',()=>{
  const lines=[
    ['spearman','pikeman','halberdier'],
    ['swordsman','longswordsman','champion'],
    ['archer','crossbowman','arbalester'],
    ['knight','cavalier','paladin'],
  ];
  const keys=lines.flat();
  assert.equal(new Set(keys.map(key=>UNIT_LINE_ICON_TILES[key])).size,12);
  const silhouettes=fs.readFileSync(new URL('../src/ui-art/unit-line-silhouettes.svg',import.meta.url),'utf8');
  const shapes=[...silhouettes.matchAll(/<symbol id="unit-icon-([^"]+)"[^>]*>([\s\S]*?)<\/symbol>/g)];
  assert.deepEqual(new Set(shapes.map(match=>match[1])),new Set(keys));
  assert.equal(new Set(shapes.map(match=>match[2])).size,12);
  const atlas=fs.readFileSync(new URL('../src/ui-art/unit-line-atlas.webp',import.meta.url));
  assert.equal(atlas.subarray(8,12).toString('ascii'),'WEBP');
  assert.ok(atlas.length<55000);
  for(const [base,castle,imperial] of lines){
    const sim={players:[{tech:{}}]};
    assert.match(unitLineIcon(sim,base),new RegExp(`#unit-icon-${base}`));
    sim.players[0].tech[castle]=1;
    assert.match(unitLineIcon(sim,base),new RegExp(`#unit-icon-${castle}`));
    sim.players[0].tech[imperial]=1;
    const queued=productionItemIcon(sim,{type:base,kind:'unit'});
    assert.match(queued,/ui-line-compact/);
    assert.match(queued,new RegExp(`#unit-icon-${imperial}`));
    assert.match(UI_ICONS[imperial],/ui-line-icon/);
    assert.doesNotMatch(UI_ICONS[imperial],/ui-line-compact/);
  }
  assert.equal(productionItemIcon({}, {type:'villager',kind:'unit'}),UI_ICONS.villager);
});

test('Masonry uses dedicated artwork and Fortified walls keeps the bastion',()=>{
  assert.match(UI_ICONS.fortification,/ui-masonry-icon/);
  assert.match(UI_ICONS.fortification,/#icon-masonry/);
  assert.doesNotMatch(UI_ICONS.fortifiedWall,/ui-masonry-icon/);
  assert.match(UI_ICONS.fortifiedWall,/#icon-bastion/);
});

test('world entities, wall tiers, faction crests, and hero skills resolve dedicated painted artwork without question marks',()=>{
  const sim={players:[{age:0,tech:{}}]};
  assert.equal(buildingIconKey(sim,'wall',0),'palisade');
  assert.equal(buildingIconKey(sim,'gate',0),'palisadeGate');
  sim.players[0].age=2;
  assert.equal(buildingIconKey(sim,'wall',0),'wall');
  assert.equal(buildingIconKey(sim,'gate',0),'gate');
  sim.players[0].age=3;
  sim.players[0].tech.fortifiedWall=1;
  assert.equal(buildingIconKey(sim,'wall',0),'fortifiedWallBuilding');
  assert.equal(buildingIconKey(sim,'gate',0),'fortifiedGateBuilding');
  for(const entity of [
    {kind:'relic',type:'relic'},
    {kind:'shrine',type:'shrine'},
    {kind:'resource',type:'food',wildlife:'sheep'},
    {kind:'resource',type:'food',wildlife:'deer'},
    {kind:'resource',type:'food',wildlife:'boar'},
    {kind:'resource',type:'food',water:true},
    {kind:'resource',type:'wood'},
    {kind:'building',type:'wall',owner:0},
    {kind:'building',type:'gate',owner:0},
  ]){
    const markup=entityPortraitIcon(sim,entity);
    assert.match(markup,/ui-icon-painted/,`portrait for ${entity.kind}:${entity.wildlife||entity.type} is painted`);
    assert.doesNotMatch(markup,/#icon-circle-help/,`portrait for ${entity.kind}:${entity.wildlife||entity.type} never falls back to question mark`);
  }
  for(const faction of Object.keys(FACTIONS)){
    assert.match(factionCrestIcon(faction),/ui-icon-painted/);
    assert.doesNotMatch(factionCrestIcon(faction),/#icon-circle-help/);
  }
  for(const def of Object.values(HERO_DEFS))for(const sk of def.skills){
    assert.match(heroSkillIcon(sk.id),/ui-icon-painted/);
    assert.doesNotMatch(heroSkillIcon(sk.id),/#icon-circle-help/);
  }
});
