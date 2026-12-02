import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {landingMarkup} from '../src/menus-ui.js';
import {campaignMapMarkup} from '../src/campaign-map-ui.js';
import {missionLoadingMarkup} from '../src/mission-loading.js';

test('AAA Iron, Oak & Illuminated Parchment artwork assets exist and stay lightweight',()=>{
  const heroUrl=new URL('../src/ui-art/frontier-warcamp-hero.jpg',import.meta.url);
  const atlasUrl=new URL('../src/ui-art/campaign-parchment-atlas.jpg',import.meta.url);
  assert.ok(fs.existsSync(heroUrl),'frontier-warcamp-hero.jpg exists');
  assert.ok(fs.existsSync(atlasUrl),'campaign-parchment-atlas.jpg exists');
  const heroBytes=fs.readFileSync(heroUrl);
  const atlasBytes=fs.readFileSync(atlasUrl);
  assert.equal(heroBytes[0],0xff);assert.equal(heroBytes[1],0xd8,'hero art is valid JPEG');
  assert.equal(atlasBytes[0],0xff);assert.equal(atlasBytes[1],0xd8,'atlas art is valid JPEG');
  assert.ok(heroBytes.length>60000&&heroBytes.length<550000,`hero art stays web-optimized (${heroBytes.length} bytes)`);
  assert.ok(atlasBytes.length>60000&&atlasBytes.length<550000,`atlas art stays web-optimized (${atlasBytes.length} bytes)`);
});

test('medieval-chrome.css uses zero backdrop-filter blur, guards reduced motion, and leaves #hud untouched',()=>{
  const css=fs.readFileSync(new URL('../src/medieval-chrome.css',import.meta.url),'utf8');
  const rulesOnly=css.replace(/\/\*[\s\S]*?\*\//g,'');
  assert.doesNotMatch(rulesOnly,/backdrop-filter\s*:\s*blur/i,'zero expensive backdrop-filter blur');
  assert.doesNotMatch(rulesOnly,/filter\s*:\s*drop-shadow/i,'zero CSS drop-shadow filters so mobile GPUs never allocate 40+ offscreen FBOs');
  assert.doesNotMatch(rulesOnly,/\.hero-(continue|btn)::before/,'uses ::after for sheen without breaking left-border contract');
  assert.doesNotMatch(rulesOnly,/#hud\b/,'leaves live in-game battlefield HUD completely untouched');
  assert.match(css,/\.landing\.hidden \.landing-embers\{display:none\}/,'menu embers disable completely when gameplay starts');
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)/,'respects OS reduced-motion preference');
  assert.match(css,/html\.reduced-motion/,'respects in-game reduced-motion toggle');
  assert.match(css,/frontier-warcamp-hero\.jpg/,'applies dusk war-camp key art');
  assert.match(css,/campaign-parchment-atlas\.jpg/,'applies illuminated parchment atlas art');
  assert.match(rulesOnly,/\.chronicle-map-frame\{[^}]*campaign-parchment-atlas\.jpg/,'Chronicle loading inset uses illuminated parchment atlas art instead of old tan blob');
  assert.match(rulesOnly,/\.chronicle-minimap \.chronicle-minimap-base\{display:none\}/,'hides old procedural Chronicle minimap shapes');
  assert.match(rulesOnly,/@media\(max-width:960px\),\(max-height:540px\)[\s\S]*?\.atlas-title-ribbon\{display:none\}/,'hides floating title ribbon on phone/compact maps so it never covers Chapter X');
  assert.match(rulesOnly,/@media\(max-width:960px\),\(max-height:540px\)[\s\S]*?width:18px;height:20px/,'scales compact mobile campaign shields cleanly so pins never collide');
  assert.match(rulesOnly,/#modal-root \.atlas-shell \.brief-setup select[\s\S]*?font-size:10\.5px!important/,'prevents coarse-pointer 16px select clipping in phone Campaign briefing');
  assert.doesNotMatch(rulesOnly,/mc-backdrop-fade/,'modal backdrop stays immediately solid opaque and never ghosts the home menu behind it');
  assert.match(rulesOnly,/\.atlas-shell\.mc-enter\{[^}]*mc-modal-unfurl/,'atlas unfurl only runs on fresh open (.mc-enter), never re-triggering on chapter/act selection');
  assert.match(rulesOnly,/#modal-root \.modal\.mc-enter\{[^}]*mc-modal-unfurl/,'modal unfurl only runs on fresh open (.mc-enter)');
});

test('Main Menu renders Gothic iron frame, Parchment Chronicle strip, and Heraldic Commander Seal with campaign progress',()=>{
  const fresh=landingMarkup(null,{});
  assert.match(fresh,/hero-gothic-arch/);
  assert.match(fresh,/landing-embers/);
  assert.match(fresh,/landing-chronicle-card/);
  assert.match(fresh,/landing-commander-seal/);
  assert.match(fresh,/BANNER COMMANDER/);
  assert.match(fresh,/0\/20/);

  const veteran=landingMarkup(null,{
    campaign1:{won:true},campaign2:{won:true},campaign3:{won:true},campaign4:{won:true},campaign5:{won:true},
  });
  assert.match(veteran,/FRONTIER WARDEN/);
  assert.match(veteran,/5\/20/);
});

test('Campaign World Map renders parchment Act title ribbon, sculpted shield states, and CURRENT MISSION badge',()=>{
  const html=campaignMapMarkup({
    progress:{campaign1:{won:true,difficulty:'hard',optional:false,seconds:300}},
    selectedId:'campaign2',
    actFilter:'all',
    freeSelect:false,
  });
  assert.match(html,/class="atlas-title-ribbon"[\s\S]*THE FRONTIER REALM/);
  assert.match(html,/class="atlas-current-ribbon"[^>]*>CURRENT MISSION</);
  assert.match(html,/class="atlas-svg-base"/);
  assert.match(html,/#icon-check/,'completed chapter shield shows gold check');
  assert.match(html,/#icon-lock/,'locked chapter shield shows forged iron padlock');

  const chronicle=missionLoadingMarkup({mode:'campaign15',faction:'alder',difficulty:'normal'});
  assert.match(chronicle,/class="chronicle-minimap-base"/,'Chronicle inset wraps procedural base so painted parchment atlas renders underneath');
});
