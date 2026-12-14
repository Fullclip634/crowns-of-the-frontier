import {holdingsMarkup} from './save-preview.js';
import {DIFFICULTIES,FACTIONS,MAPS,MISSIONS,MODES,TECHS,UNITS,formatTime} from './data.js';
import {BATTLE_SIZES} from './custom-battle.js';
import {WEATHER_NAMES} from './weather.js';
import {LIGHTING_MODES} from './day-night.js';
import {FRAME_RATES} from './frame-pacing.js';
import {CAMERA_PRESETS} from './world.js';
import {difficultyLabel} from './ui-format.js';
import {UI_ICONS as ICONS,factionCrestIcon,uiIcon,uiVectorIcon} from './ui-icons.js';
import {terrainBiome} from './terrain-biomes.js';
import {mapPreviewSvg} from './map-preview.js';
import {AI_PERSONALITIES} from './ai-personalities.js';
import {REPLAY_VERSION} from './replay.js';
import {readEndlessRecord} from './endless-siege.js';

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const FACTION_SIGNATURES=Object.freeze({
  alder:{motto:'Steadfast. Unbroken.',unit:'sentinel',tech:'shieldDrill',accent:'#4fa896'},
  sun:{motto:'Prosperity is power.',unit:'marksman',tech:'caravanLedger',accent:'#e2b453'},
  raven:{motto:'Ride beyond the horizon.',unit:'outrider',tech:'raidingParties',accent:'#d9756d'},
  iron:{motto:'Forge and thunder.',unit:'ironbreaker',tech:'siegecraft',accent:'#c4603e'},
  jade:{motto:'Discipline in jade. Thunder in fire.',unit:'chukonu',extraUnit:'firelancer',tech:'imperialGunpowder',accent:'#229972'},
});

export const SETTINGS_TABS=Object.freeze([
  {id:'graphics',label:'Graphics',icon:'sun'},
  {id:'gameplay',label:'Gameplay & HUD',icon:'columns-3'},
  {id:'audio',label:'Audio',icon:'volume-2'},
  {id:'controls',label:'Controls',icon:'settings'},
  {id:'accessibility',label:'Accessibility',icon:'eye'},
]);

/** Hero Gothic Iron, Dark Oak & Illuminated Parchment Main Menu (responsive across desktop & mobile). */
export function landingMarkup(latestSave=null,progress={}){
  const chapterCount=MISSIONS.length;
  const completedCount=MISSIONS.filter(m=>progress?.[m.id]?.won||progress?.[m.id]===true).length;
  const featuredMission=MISSIONS.find(m=>!(progress?.[m.id]?.won||progress?.[m.id]===true))||MISSIONS[chapterCount-1];
  const rankTitle=completedCount>=chapterCount?'HIGH SOVEREIGN':completedCount>=12?'GRAND MARSHAL':completedCount>=5?'FRONTIER WARDEN':'BANNER COMMANDER';
  const progressPct=Math.round((completedCount/Math.max(1,chapterCount))*100);
  const resumeCard=latestSave
    ? `<button id="resume" class="hero-continue" data-load-slot="${esc(latestSave.slotId)}">
        <span class="hero-continue-icon">${uiIcon('rotate-ccw')}</span>
        <span class="hero-continue-copy">
          <small>CONTINUE SAVED KINGDOM</small>
          <strong>${esc(latestSave.modeName)} · ${esc(latestSave.factionName)}</strong>
          <em>${esc(latestSave.ageName)} · ${esc(latestSave.mapName)} · ${formatTime(latestSave.time)}</em>
        </span>
        <span class="hero-arrow">${uiIcon('chevron-right')}</span>
      </button>`
    : `<button id="resume" class="resume hidden" data-action="resume">${uiIcon('rotate-ccw')} Resume saved kingdom</button>`;

  const gothicArchSvg=`<svg class="hero-gothic-arch" viewBox="0 0 360 54" preserveAspectRatio="none" aria-hidden="true">
    <path d="M 4,52 L 4,14 L 356,14 L 356,52" fill="none" stroke="rgba(226,192,118,.42)" stroke-width="1.5"/>
    <path d="M 16,52 C 24,26 52,16 88,16 C 122,16 144,28 152,50 M 208,50 C 216,28 238,16 272,16 C 308,16 336,26 344,52" fill="none" stroke="rgba(164,142,102,.34)" stroke-width="1.4"/>
    <path d="M 122,52 C 138,20 162,8 180,4 C 198,8 222,20 238,52" fill="none" stroke="rgba(242,208,124,.56)" stroke-width="1.8"/>
    <polygon points="180,3 185,12 180,21 175,12" fill="#e8c673" opacity=".88"/>
    <circle cx="16" cy="14" r="3" fill="#c9a55b"/><circle cx="344" cy="14" r="3" fill="#c9a55b"/>
  </svg>`;

  const heraldicShieldSvg=`<svg class="commander-seal-svg" viewBox="0 0 48 54" aria-hidden="true">
    <path d="M 5,5 L 43,5 L 43,29 C 43,41 32,48 24,52 C 16,48 5,41 5,29 Z" fill="#2c1d13" stroke="#e4be6a" stroke-width="2.4"/>
    <clipPath id="mc-seal-clip"><path d="M 7,7 L 41,7 L 41,28.5 C 41,39 31,45.5 24,49.2 C 17,45.5 7,39 7,28.5 Z"/></clipPath>
    <g clip-path="url(#mc-seal-clip)">
      <rect x="7" y="7" width="17" height="20" fill="#23483b"/>
      <rect x="24" y="7" width="17" height="20" fill="#822720"/>
      <rect x="7" y="27" width="17" height="24" fill="#822720"/>
      <rect x="24" y="27" width="17" height="24" fill="#23483b"/>
      <line x1="24" y1="7" x2="24" y2="50" stroke="#e4be6a" stroke-width="1.2"/>
      <line x1="7" y1="27" x2="41" y2="27" stroke="#e4be6a" stroke-width="1.2"/>
      <polygon points="24,13 27,21 35,21 29,26 31,34 24,29 17,34 19,26 13,21 21,21" fill="#f3d482" stroke="#5b3e12" stroke-width=".9"/>
    </g>
  </svg>`;

  return `
    <div class="landing-embers" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
    <header class="landing-header">
      <a class="brand" href="#" aria-label="Crowns of the Frontier"><span class="crest">${uiVectorIcon('castle')}</span><span class="brand-wordmark">CROWNS <span class="brand-sub">OF THE FRONTIER</span></span></a>
      <div class="header-links">
        <button data-action="tech-tree" title="Open technology tree">${uiVectorIcon('columns-3')}<span>Tech tree</span></button>
        <button data-action="saves" title="Saved kingdoms">${uiVectorIcon('folder-open')}<span>Saves</span></button>
        <button data-action="settings" aria-label="Settings">${uiVectorIcon('settings')}<span>Settings</span></button>
      </div>
    </header>
    <main class="landing-main hero-layout">
      <div class="hero-column">
        <span class="hero-banner hero-banner-left" aria-hidden="true"></span>
        <span class="hero-banner hero-banner-right" aria-hidden="true"></span>
        ${gothicArchSvg}
        <div class="eyebrow"><span class="short-rule"></span> REAL-TIME STRATEGY</div>
        <h1>Crowns <em>of the</em><br>Frontier<span class="title-dot">.</span></h1>
        <p class="intro">Build a kingdom and command your army.</p>
        ${resumeCard}
        <nav class="hero-nav" aria-label="Main menu">
          <button class="hero-btn primary" data-action="campaign">
            <span class="hero-btn-icon">${uiIcon('crown')}</span>
            <span class="hero-btn-copy"><strong>Campaign</strong><small>${chapterCount} campaign chapters</small></span>
            ${uiIcon('chevron-right')}
          </button>
          <button class="hero-btn" data-action="skirmish-hub">
            <span class="hero-btn-icon">${uiIcon('swords')}</span>
            <span class="hero-btn-copy"><strong>Skirmish & Modes</strong><small>Skirmish, Regicide, King of the Hill, Castle Siege, Naval & more</small></span>
            ${uiIcon('chevron-right')}
          </button>
          <button class="hero-btn" data-action="custom-battle">
            <span class="hero-btn-icon">${uiIcon('custom')}</span>
            <span class="hero-btn-copy"><strong>Custom Battle</strong><small>Up to 8 kingdoms · alliances, victory rules & AI</small></span>
            ${uiIcon('chevron-right')}
          </button>
          <button class="hero-btn" data-action="lan">
            <span class="hero-btn-icon">${uiIcon('network')}</span>
            <span class="hero-btn-copy"><strong>Multiplayer</strong><small>Online rooms & local Nearby Wi-Fi / QR</small></span>
            ${uiIcon('chevron-right')}
          </button>
          <div class="hero-subrow">
            <button class="hero-mini" data-mode="tutorial">${uiVectorIcon('graduation-cap')}<span>Tutorial</span></button>
            <button class="hero-mini" data-action="codex">${uiVectorIcon('book-open')}<span>Field guide</span></button>
            <button class="hero-mini" data-action="saves">${uiVectorIcon('folder-open')}<span>Saves</span></button>
            <button id="install" class="hero-mini hidden" data-action="install">${uiVectorIcon('castle')}<span>Install</span></button>
          </div>
        </nav>
      </div>
      <div class="landing-deck" aria-label="Frontier Chronicle and Commander Status">
        <section class="landing-chronicle-card">
          <div class="chronicle-card-thumb" aria-hidden="true"></div>
          <div class="chronicle-card-copy">
            <span class="chronicle-card-kicker">FRONTIER CHRONICLE · CHAPTER ${esc(featuredMission.chapter)}</span>
            <strong>${esc(featuredMission.name)}</strong>
            <p>${esc(featuredMission.objective)}</p>
            <button type="button" class="chronicle-card-cta" data-action="campaign"><span>OPEN CAMPAIGN ATLAS</span>${uiIcon('chevron-right')}</button>
          </div>
        </section>
        <aside class="landing-commander-seal">
          <div class="commander-seal-emblem">${heraldicShieldSvg}</div>
          <div class="commander-seal-body">
            <div class="commander-seal-top">
              <strong>${rankTitle}</strong>
              <span title="Campaign chapters completed">${completedCount}/${chapterCount}</span>
            </div>
            <div class="commander-seal-bar" aria-hidden="true"><i style="width:${progressPct}%"></i></div>
            <div class="commander-seal-actions">
              <button type="button" data-action="saves">${uiVectorIcon('folder-open')}<span>Saves</span></button>
              <button type="button" data-action="settings" aria-label="Open settings">${uiVectorIcon('settings')}</button>
            </div>
          </div>
        </aside>
      </div>
    </main>
    <footer class="landing-footer">For a wider view, turn your phone sideways.</footer>
  `;
}

/** Visual Skirmish Hub with visual Mode cards, Civilization Crest cards, and Visual Biome Map picker. */
export function skirmishHubMarkup({mode='skirmish',faction='alder',difficulty='normal',aiPersonality='balanced',map='highlands',mapSize='large',seed=2026}={}){
  const activeMode=MODES.find(m=>m.id===mode)||MODES[0];
  const modes=MODES.filter(m=>m.id!=='custom');
  const activeMap=activeMode.map||map;
  const mapLocked=Boolean(activeMode.map);

  const hasDifficulty=!['tutorial','sandbox'].includes(activeMode.id);
  const hasRivalAi=!['tutorial','sandbox','survival','endless'].includes(activeMode.id);
  const modeCards=modes.map(m=>`<button type="button" class="hub-mode-card ${m.id===activeMode.id?'active':''}" data-hub-mode="${m.id}" aria-pressed="${m.id===activeMode.id}">
    <span class="hub-mode-icon">${uiIcon(m.id)}</span>
    <div><strong>${esc(m.tag)}</strong><small>${esc(m.name)}</small></div>
    <em>${esc(m.id==='endless'&&readEndlessRecord()?.bestWave?`Best: Wave ${readEndlessRecord().bestWave}`:(m.time||''))}</em>
  </button>`).join('');

  const civCards=Object.entries(FACTIONS).map(([id,f])=>{
    const sig=FACTION_SIGNATURES[id]||{motto:'',unit:'spearman',tech:'economy',accent:'#d9bc7a'};
    const u=UNITS[sig.unit],u2=sig.extraUnit?UNITS[sig.extraUnit]:null,t=TECHS[sig.tech];
    return `<button type="button" class="civ-card ${id===faction?'active':''}" data-hub-faction="${id}" aria-pressed="${id===faction}" style="--civ-accent:${sig.accent}">
      <div class="civ-card-top"><span class="civ-swatch civ-crest" aria-hidden="true">${factionCrestIcon(id)}</span><div><strong>${esc(f.name)}</strong><small>${esc(sig.motto)}</small></div></div>
      <p>${esc(f.desc)}</p>
      <div class="civ-uniques">
        <span>${ICONS[sig.unit]||uiIcon('swords')} <b>${esc(u?.name||'')}</b></span>
        ${u2?`<span>${ICONS[sig.extraUnit]||uiIcon('swords')} <b>${esc(u2.name)}</b></span>`:''}
        <span>${ICONS[sig.tech]||uiIcon('age')} <b>${esc(t?.name||'')}</b></span>
      </div>
    </button>`;
  }).join('');

  const mapChoices=mapLocked?[[activeMap,MAPS[activeMap]]]:Object.entries(MAPS);
  const mapCards=mapChoices.map(([id,m])=>{
    const biome=terrainBiome(id);
    const preview=`<span class="biome-swatch" style="background:${biome.map}">${mapPreviewSvg(id)}</span>
      <div><strong>${esc(m.name)}</strong><small>${esc(m.desc)}</small></div>`;
    if(mapLocked)return `<div class="biome-card active">${preview}</div>`;
    const selected=id===activeMap;
    return `<button type="button" class="biome-card ${selected?'active':''}" data-hub-map="${id}" aria-pressed="${selected}" title="${esc(m.desc)}">${preview}</button>`;
  }).join('');

  return `<div class="eyebrow">SKIRMISH & CLASSIC MODES</div>
    <h2>Prepare for battle</h2>
    <p class="modal-intro">${esc(activeMode.desc)}</p>

    <div class="hub-section">
      <label class="field-label">GAME MODE</label>
      <div class="hub-mode-grid">${modeCards}</div>
    </div>

    <div class="hub-section">
      <label class="field-label">CHOOSE YOUR CIVILIZATION</label>
      <div class="civ-card-grid">${civCards}</div>
    </div>

    <div class="hub-section">
      <label class="field-label">BATTLEFIELD BIOME ${mapLocked?'<small>(fixed by mode)</small>':''}</label>
      <div class="biome-card-grid">${mapCards}</div>
    </div>

    <div class="setup-grid hub-footer-grid">
      <div>
        <label class="field-label" for="difficulty">DIFFICULTY</label>
        <select id="difficulty" ${hasDifficulty?'':'disabled'}>${Object.entries(DIFFICULTIES).map(([id,d])=>`<option value="${id}" ${id===difficulty?'selected':''}>${difficultyLabel(id,d.name)}</option>`).join('')}</select>
        <div id="difficulty-description" class="faction-description">${esc(hasDifficulty?(DIFFICULTIES[difficulty]?.desc||''):'No enemy attacks in this mode.')}</div>
      </div>
      <div>
        <label class="field-label" for="map-size">BATTLEFIELD SIZE</label>
        <select id="map-size">${Object.entries(BATTLE_SIZES).map(([id,s])=>`<option value="${id}" ${id===mapSize?'selected':''}>${esc(s.name)} · ${esc(s.desc)}</option>`).join('')}</select>
      </div>
      <div>
        <label class="field-label" for="ai-personality">RIVAL AI PERSONALITY</label>
        <select id="ai-personality" ${hasRivalAi?'':'disabled'}>${Object.values(AI_PERSONALITIES).map(p=>`<option value="${p.id}" ${p.id===aiPersonality?'selected':''}>${esc(p.name)}</option>`).join('')}</select>
        <div id="ai-personality-description" class="faction-description">${esc(hasRivalAi?(AI_PERSONALITIES[aiPersonality]||AI_PERSONALITIES.balanced).desc:hasDifficulty?'Wave defense mode · rival commander personality is not used.':'No rival commander in this mode.')}</div>
      </div>
      <div>
        <label class="field-label" for="seed">WORLD SEED</label>
        <input id="seed" type="number" min="1" max="999999999" value="${seed}">
      </div>
    </div>

    <input type="hidden" id="faction" value="${esc(faction)}">
    <input type="hidden" id="map" value="${esc(activeMap)}">

    <div class="mission-brief">
      <span>VICTORY CONDITION</span>
      <p>${esc(activeMode.objective)}</p>
      <small>${esc(activeMode.time||'Skirmish match')}</small>
    </div>
    <button class="primary full" data-start="${esc(activeMode.id)}">${activeMode.id==='tutorial'?'Start the tutorial':'Launch battle'} ${uiIcon('chevron-right')}</button>`;
}

/** 5-Tab Organized Settings Modal (all inputs stay mounted in DOM so Apply Settings reads every tab seamlessly!). */
export function settingsModalMarkup({settings,graphicsMode,rendererStatusText,graphicsSupportHtml,activeTab='graphics'}={}){
  const tabsHtml=SETTINGS_TABS.map(t=>`<button type="button" class="settings-tab ${t.id===activeTab?'active':''}" data-settings-tab="${t.id}" aria-pressed="${t.id===activeTab}">${uiVectorIcon(t.icon)}<span>${t.label}</span></button>`).join('');
  const pane=id=>`settings-pane ${id===activeTab?'active':''}`;
  const volPct=v=>`${Math.round((v??1)*100)}%`;

  return `<h2>Settings</h2>
    <nav class="settings-tabs" aria-label="Settings categories">${tabsHtml}</nav>

    <div class="${pane('graphics')}" data-pane="graphics">
      <label class="field-label" for="quality">GRAPHICS QUALITY</label>
      <select id="quality" aria-describedby="graphics-quality-help">
        <option value="auto" ${graphicsMode==='auto'?'selected':''}>Automatic · adjust to your device</option>
        <option value="high" ${graphicsMode==='high'?'selected':''}>High · detailed models & sharp surfaces</option>
        <option value="medium" ${graphicsMode==='medium'?'selected':''}>Balanced · detailed bases, lighter armies</option>
        <option value="low" ${graphicsMode==='low'?'selected':''}>Performance · lighter models & soft ground shadows</option>
      </select>
      <p id="graphics-quality-help" class="settings-note">Automatic may lower graphics to keep play smooth. High, Balanced, and Performance stay at your chosen quality.</p>
      <p id="renderer-status" class="settings-note">${esc(rendererStatusText||'')}</p>
      ${graphicsSupportHtml||''}
      <label class="field-label" for="frame-rate">FRAME RATE TARGET</label>
      <select id="frame-rate">${Object.entries(FRAME_RATES).map(([id,name])=>`<option value="${id}" ${settings.frameRate===id?'selected':''}>${esc(name)}</option>`).join('')}</select>
      <label class="field-label" for="lighting-mode">BATTLEFIELD LIGHTING</label>
      <select id="lighting-mode">${Object.entries(LIGHTING_MODES).map(([id,name])=>`<option value="${id}" ${(settings.lighting||'day')===id?'selected':''}>${esc(name)}</option>`).join('')}</select>
      <label class="field-label" for="weather-mode">WEATHER</label>
      <select id="weather-mode"><option value="auto" ${settings.weather==='auto'?'selected':''}>Automatic weather</option>${Object.entries(WEATHER_NAMES).map(([id,name])=>`<option value="${id}" ${settings.weather===id?'selected':''}>${esc(name)}</option>`).join('')}</select>
      <label class="toggle"><input id="reduce-foliage" type="checkbox" ${settings.reduceFoliage?'checked':''}> Reduce foliage detail <small>Fewer grass tufts and shrubs; stops foliage sway.</small></label>
      <label class="toggle"><input id="distant-units" type="checkbox" ${settings.distantUnits!==false?'checked':''}> Simplified distant units <small>Lower-detail models for small distant troops (takes effect on reload).</small></label>
      <label class="toggle"><input id="fog" type="checkbox" ${settings.fog?'checked':''}> Fog of war shading <small>Visual fog shading only; enemy visibility rules remain active.</small></label>
      <label class="toggle"><input id="weather-lightning" type="checkbox" ${settings.lightning?'checked':''}> Lightning flashes <small>Reduced motion also disables flashes.</small></label>
    </div>

    <div class="${pane('gameplay')}" data-pane="gameplay">
      <label class="field-label" for="health-bar-mode">UNIT & BUILDING HEALTH BARS</label>
      <select id="health-bar-mode">
        <option value="smart" ${(settings.healthBarMode||'smart')==='smart'?'selected':''}>Smart · damaged & selected entities</option>
        <option value="always" ${settings.healthBarMode==='always'?'selected':''}>Always visible on all units & buildings</option>
      </select>
      <label class="field-label" for="hud-scale">HUD SCALE (DESKTOP & TABLET)</label>
      <select id="hud-scale">
        <option value="0.9" ${String(settings.hudScale||'1')==='0.9'?'selected':''}>90% · Compact battlefield view</option>
        <option value="1" ${String(settings.hudScale||'1')==='1'?'selected':''}>100% · Standard balanced</option>
        <option value="1.1" ${String(settings.hudScale||'1')==='1.1'?'selected':''}>110% · Large & legible</option>
      </select>
      <label class="field-label" for="minimap-side">MINIMAP &amp; COMMANDS</label>
      <select id="minimap-side">
        <option value="left" ${(settings.minimapSide||'left')==='left'?'selected':''}>Bottom-left (Default)</option>
        <option value="right" ${settings.minimapSide==='right'?'selected':''}>Bottom-right (Classic RTS) · Commands on left</option>
      </select>
      <label class="field-label" for="camera-preset">CAMERA VIEW</label>
      <select id="camera-preset">${Object.entries(CAMERA_PRESETS).map(([id,p])=>`<option value="${id}" ${settings.cameraPreset===id?'selected':''}>${esc(p.label)}</option>`).join('')}</select>
      <p class="settings-note">Use landscape on phones. Drag to pan, tap to select or command, long-press to select without issuing an order, and pinch to zoom.</p>
    </div>

    <div class="${pane('audio')}" data-pane="audio">
      <label class="field-label" for="volume">MASTER VOLUME <span data-vol-label="volume">${volPct(settings.volume)}</span></label>
      <input type="range" id="volume" min="0" max="1" step=".05" value="${settings.volume}">
      <label class="field-label" for="music-volume">MUSIC VOLUME <span data-vol-label="music-volume">${volPct(settings.musicVolume??1)}</span></label>
      <input type="range" id="music-volume" min="0" max="1" step=".05" value="${settings.musicVolume??1}">
      <label class="field-label" for="voice-volume">VOICES &amp; COMMS <span data-vol-label="voice-volume">${volPct(settings.voiceVolume??1)}</span></label>
      <input type="range" id="voice-volume" min="0" max="1" step=".05" value="${settings.voiceVolume??1}">
      <label class="field-label" for="ui-volume">UI &amp; ALERT CUES <span data-vol-label="ui-volume">${volPct(settings.uiVolume??1)}</span></label>
      <input type="range" id="ui-volume" min="0" max="1" step=".05" value="${settings.uiVolume??1}">
      <label class="toggle"><input id="music" type="checkbox" ${settings.music?'checked':''}> Ambient music</label>
      <label class="toggle"><input id="voice-comms" type="checkbox" ${settings.voiceComms!==false?'checked':''}> Commander &amp; warlord voices</label>
      <label class="toggle"><input id="tts-narration" type="checkbox" ${settings.ttsNarration?'checked':''}> Read full messages aloud (Browser speech) <small>Off by default. When off, the game plays short recorded voice cues.</small></label>
      <label class="toggle"><input id="unit-voices" type="checkbox" ${settings.unitVoices!==false?'checked':''}> Unit responses &amp; acknowledgments</label>
      <label class="toggle"><input id="war-horns" type="checkbox" ${settings.warHorns!==false?'checked':''}> Brass war horn &amp; rally alerts</label>
      <label class="toggle"><input id="weather-sounds" type="checkbox" ${settings.weatherSounds?'checked':''}> Rain, wind, and thunder sounds</label>
    </div>

    <div class="${pane('controls')}" data-pane="controls">
      <label class="toggle"><input id="edge-scroll" type="checkbox" ${settings.edgeScroll?'checked':''}> Mouse edge scrolling</label>
      <label class="field-label" for="edge-scroll-speed">EDGE PAN SPEED</label>
      <input type="range" id="edge-scroll-speed" min=".5" max="2" step=".25" value="${settings.edgeScrollSpeed}">
      <div id="settings-keybinds-anchor"></div>
    </div>

    <div class="${pane('accessibility')}" data-pane="accessibility">
      <label class="toggle"><input id="high-contrast" type="checkbox" ${settings.highContrast?'checked':''}> Higher contrast interface</label>
      <label class="toggle"><input id="colorblind" type="checkbox" ${settings.colorblind?'checked':''}> Color-blind safe team colors <small>Swaps kingdom colors for a palette that stays distinct without red/green separation.</small></label>
      <label class="toggle"><input id="reduced-motion" type="checkbox" ${settings.reducedMotion?'checked':''}> Reduce decorative motion</label>
    </div>

    <div class="settings-footer">
      <button class="primary full" data-action="apply-settings">Apply settings ${uiIcon('check')}</button>
    </div>`;
}

/** Multi-Slot Save & Replay Manager Modal (Auto-Save + 3 Manual Slots + Recent Match Replays). */
export function saveManagerMarkup(slots,{canSave=false,networkActive=false,replays=[]}={}){
  const fmtDate=ts=>ts?new Date(ts).toLocaleString(undefined,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}):'';
  const rows=slots.map(s=>`<article class="save-slot-card ${s.exists?'occupied':'empty'}">
    <div class="save-slot-info">
      <div class="save-slot-head">
        <strong>${esc(s.label)}</strong>
        ${s.exists&&s.savedAt?`<small>${esc(fmtDate(s.savedAt))}</small>`:''}
      </div>
      ${s.exists
        ? `<p>${s.chapter?`Chapter ${esc(s.chapter)} · `:''}${esc(s.modeName)} · ${esc(s.factionName)}</p>
           <small>${esc(s.ageName)} · ${esc(s.mapName)} · ${formatTime(s.time)}</small>
           ${holdingsMarkup(s.holdings)}`
        : `<p class="save-slot-blank">Empty slot · ready to save a match.</p>`}
    </div>
    <div class="save-slot-actions">
      ${canSave&&!networkActive&&!s.readOnly?`<button type="button" class="secondary" data-save-slot="${esc(s.slotId)}">${uiIcon('save')}<span>${s.exists?'Overwrite':'Save'}</span></button>`:''}
      ${s.exists?`<button type="button" class="primary" data-load-slot="${esc(s.slotId)}">${uiIcon('play')}<span>Load</span></button>`:''}
      ${s.exists&&!s.readOnly&&s.slotId!=='auto'?`<button type="button" class="save-delete" data-delete-slot="${esc(s.slotId)}" aria-label="Delete ${esc(s.label)}" title="Delete save">${uiIcon('x')}</button>`:''}
    </div>
  </article>`).join('');

  const replayRows=replays.length?`<div class="replay-section">
    <label class="field-label">RECENT BATTLE REPLAYS (${replays.length})</label>
    <div class="save-slots-list">${replays.map(r=>`<article class="save-slot-card occupied replay-card">
      <div class="save-slot-info">
        <div class="save-slot-head">
          <strong>${esc(r.modeName)} · ${r.won===true?'Victory':r.won===false?'Defeat':'Recorded'}</strong>
          ${r.recordedAt?`<small>${esc(fmtDate(r.recordedAt))}</small>`:''}
        </div>
        <p>${esc(r.factionName)} · ${esc(r.mapName)}</p>
        <small>${esc(r.ageName)} · ${formatTime(r.duration||0)}${Number.isInteger(r.commandCount??r.commands?.length)?` · ${r.commandCount??r.commands.length} commands`:''}</small>
        ${r.version===REPLAY_VERSION?'':'<small>Legacy recording · playback may differ from the original battle.</small>'}
      </div>
      <div class="save-slot-actions">
        <button type="button" class="primary" data-play-replay="${esc(r.id)}">${uiIcon('play')}<span>Watch</span></button>
        <button type="button" class="save-delete" data-delete-replay="${esc(r.id)}" aria-label="Delete replay" title="Delete replay">${uiIcon('x')}</button>
      </div>
    </article>`).join('')}</div>
  </div>`:'';

  return `<h2>Saved kingdoms & replays</h2>
    <p class="modal-intro">${networkActive?'Multiplayer rooms reconnect through the room session. Local save slots and replays are available for solo battles and campaigns.':'Auto-save updates every minute of match time during solo play. Use the three manual slots for separate matches, or watch recent solo replays.'}</p>
    <div class="save-slots-list">${rows}</div>
    ${replayRows}`;
}
