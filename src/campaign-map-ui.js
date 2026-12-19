import {DIFFICULTIES,FACTIONS,formatTime} from './data.js';
import {difficultyLabel} from './ui-format.js';
import {uiIcon,uiVectorIcon} from './ui-icons.js';
import {ATLAS_LANDMARKS,CAMPAIGN_ACTS,campaignAtlasState,difficultyBest} from './campaign-map-data.js';
import {CAMPAIGN_BOSSES,CAMPAIGN_SIDE_QUESTS,unlockedCampaignRelics} from './campaign-relics.js';
import {commanderPortraitSvg,commanderProfile} from './commander-portraits.js';

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/** Illuminated Renaissance parchment realm cartography (pure crisp SVG, zero GPU contexts, zero blur). */
function parchmentSvgMarkup(atlas,selectedId,actFilter){
  const routeSvg=atlas.routes.map(r=>{
    const dimmed=actFilter!=='all'&&r.act!==actFilter;
    const cls=`atlas-route ${r.conquered?'conquered':r.active?'active':'future'} ${dimmed?'dimmed':''}`;
    return `<path class="atlas-route-casing ${dimmed?'dimmed':''}" d="${r.d}" fill="none" stroke="#1d140a" stroke-opacity=".42" stroke-width="5.2" stroke-linecap="round"/><path class="${cls}" d="${r.d}" fill="none" />`;
  }).join('');

  const landmarksSvg=ATLAS_LANDMARKS.map(l=>`<text class="atlas-landmark ${l.kind}" x="${l.x}" y="${l.y}" text-anchor="middle">${esc(l.label)}</text>`).join('');

  // Hand-crafted ragged frontier continent + divided eastern island coastlines
  const mainCoast='M 54,518 C 38,468 46,412 58,366 C 48,324 62,272 78,224 C 92,174 114,124 152,86 C 194,54 252,44 316,46 C 378,42 444,48 506,56 C 578,60 656,58 738,68 C 812,56 882,78 892,130 C 902,176 878,200 876,228 C 896,268 886,322 854,352 C 818,376 766,368 724,394 C 686,416 668,462 622,492 C 574,522 508,528 442,524 C 374,528 308,518 242,526 C 178,534 94,544 54,518 Z';
  const eastIsle='M 728,456 C 744,424 786,404 834,412 C 874,418 906,442 914,478 C 918,506 894,530 854,540 C 806,552 752,542 724,514 C 708,494 714,474 728,456 Z';

  // Helper to paint shaded two-tone illustrated parchment mountains (sunlit east slope + ink-hatched west face)
  const peaks=(list,snow=false)=>list.map(([x,y,w,h])=>`
    <polygon points="${x-w},${y} ${x},${y-h} ${x+w},${y}" fill="${snow?'#d8e2e4':'#b0956a'}" stroke="#4a3822" stroke-width="1.35" stroke-linejoin="round"/>
    <polygon points="${x-w},${y} ${x},${y-h} ${x-w*.12},${y}" fill="${snow?'#98adb4':'#745c3c'}" fill-opacity=".72"/>
    ${snow?`<polygon points="${x-w*.36},${y-h*.64} ${x},${y-h} ${x+w*.34},${y-h*.62} ${x+w*.08},${y-h*.72} ${x-w*.1},${y-h*.66}" fill="#f6fafb" fill-opacity=".92"/>`:`<path d="M ${x-w*.62},${y-h*.22} L ${x-w*.26},${y-h*.56} M ${x-w*.42},${y-h*.12} L ${x-w*.14},${y-h*.38}" stroke="#3e2d1b" stroke-width=".9" stroke-opacity=".55"/>`}
  `).join('');

  // Layered medieval map tree clusters (evergreen pines & tropical canopy clusters)
  const pines=(pts,color='#2f4d2e')=>pts.map(([x,y,s=1])=>`
    <g transform="translate(${x},${y}) scale(${s})">
      <line x1="0" y1="2" x2="0" y2="6" stroke="#3b2c1a" stroke-width="1.6"/>
      <polygon points="-7,2 0,-11 7,2" fill="${color}" stroke="#1c2f1c" stroke-width=".8"/>
      <polygon points="-5.5,-3 0,-14 5.5,-3" fill="#466b3c" stroke="#1c2f1c" stroke-width=".7"/>
    </g>`).join('');

  return `<svg class="atlas-svg" viewBox="0 0 1000 580" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <defs>
      <radialGradient id="atlas-sea" cx="72%" cy="68%" r="76%">
        <stop offset="0%" stop-color="#284c56"/>
        <stop offset="48%" stop-color="#1b353e"/>
        <stop offset="85%" stop-color="#12252c"/>
        <stop offset="100%" stop-color="#0b171c"/>
      </radialGradient>
      <linearGradient id="atlas-land" x1="4%" y1="96%" x2="96%" y2="4%">
        <stop offset="0%" stop-color="#d7c294"/>
        <stop offset="34%" stop-color="#cbb282"/>
        <stop offset="68%" stop-color="#bfa67b"/>
        <stop offset="100%" stop-color="#cfd4d2"/>
      </linearGradient>
      <radialGradient id="atlas-parchment-glow" cx="46%" cy="50%" r="58%">
        <stop offset="0%" stop-color="#f6e7be" stop-opacity=".22"/>
        <stop offset="72%" stop-color="#c49d5e" stop-opacity=".06"/>
        <stop offset="100%" stop-color="#4e3519" stop-opacity=".34"/>
      </radialGradient>
      <radialGradient id="atlas-frost" cx="34%" cy="17%" r="36%">
        <stop offset="0%" stop-color="#e8eff1" stop-opacity=".88"/>
        <stop offset="62%" stop-color="#cbd7da" stop-opacity=".42"/>
        <stop offset="100%" stop-color="#c2ced0" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="atlas-cinder" cx="79%" cy="46%" r="22%">
        <stop offset="0%" stop-color="#7c3e2c" stop-opacity=".68"/>
        <stop offset="56%" stop-color="#5d4032" stop-opacity=".32"/>
        <stop offset="100%" stop-color="#5a4337" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="atlas-deepwood" cx="59%" cy="29%" r="19%">
        <stop offset="0%" stop-color="#48693e" stop-opacity=".58"/>
        <stop offset="100%" stop-color="#48693e" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="atlas-lagoon" cx="79%" cy="84%" r="16%">
        <stop offset="0%" stop-color="#3c8a7a" stop-opacity=".42"/>
        <stop offset="100%" stop-color="#3c8a7a" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="atlas-vignette" cx="50%" cy="50%" r="68%">
        <stop offset="55%" stop-color="#000" stop-opacity="0"/>
        <stop offset="100%" stop-color="#070d0f" stop-opacity=".46"/>
      </radialGradient>
      <filter id="atlas-coast-shadow" x="-5%" y="-5%" width="110%" height="110%">
        <feDropShadow dx="0" dy="4" stdDeviation="6" flood-color="#061013" flood-opacity=".62"/>
      </filter>
      <clipPath id="atlas-land-clip"><path d="${mainCoast}"/></clipPath>
      <clipPath id="atlas-isle-clip"><path d="${eastIsle}"/></clipPath>
    </defs>

    <!-- Procedural Ocean & Land Fallback Base (hidden when painted parchment atlas artwork is active) -->
    <g class="atlas-svg-base">
    <!-- Deep Cartographic Ocean + Nautical Rhumb Lines & Latitude Grid -->
    <rect width="1000" height="580" fill="url(#atlas-sea)"/>
    <g stroke="#e0c586" stroke-opacity=".08" stroke-width=".9">
      <line x1="0" y1="145" x2="1000" y2="145"/><line x1="0" y1="290" x2="1000" y2="290"/><line x1="0" y1="435" x2="1000" y2="435"/>
      <line x1="250" y1="0" x2="250" y2="580"/><line x1="500" y1="0" x2="500" y2="580"/><line x1="750" y1="0" x2="750" y2="580"/>
      <line x1="80" y1="0" x2="920" y2="580"/><line x1="920" y1="0" x2="80" y2="580"/>
      <circle cx="916" cy="494" r="96" fill="none"/><circle cx="916" cy="494" r="64" fill="none" stroke-dasharray="3 5"/>
      <circle cx="670" cy="495" r="56" fill="none" stroke-dasharray="2 6"/>
    </g>

    <!-- Bathymetric Coastal Shoal Rings (Illuminated Sea Contour) -->
    <path d="${mainCoast}" fill="none" stroke="#6db3bf" stroke-opacity=".18" stroke-width="18" stroke-linejoin="round"/>
    <path d="${mainCoast}" fill="none" stroke="#9ad5de" stroke-opacity=".22" stroke-width="6" stroke-dasharray="8 6"/>
    <path d="${eastIsle}" fill="none" stroke="#6db3bf" stroke-opacity=".20" stroke-width="15" stroke-linejoin="round"/>
    <path d="${eastIsle}" fill="none" stroke="#9ad5de" stroke-opacity=".24" stroke-width="5" stroke-dasharray="6 5"/>

    <!-- Miniature Inked Medieval Caravel Ship & Sea Wave Flourishes -->
    <g transform="translate(684,458)" opacity=".55" stroke="#c7e2e4" fill="none" stroke-width="1.2">
      <path d="M-12,4 Q0,9 12,4 L9,0 L-9,0 Z" fill="#826844" stroke="#d8c08a"/>
      <line x1="0" y1="0" x2="0" y2="-13" stroke="#d8c08a"/>
      <path d="M0,-12 Q8,-7 0,-2 Z" fill="#efe2c2" stroke="#b69864"/>
      <path d="M-16,10 Q-8,7 0,10 Q8,13 16,10" stroke-opacity=".6"/>
    </g>
    <g transform="translate(920,126)" opacity=".42" stroke="#9cd0d8" fill="none" stroke-width="1.3">
      <path d="M-24,4 Q-16,-2 -8,4 Q0,10 8,4 Q16,-2 24,4"/>
      <path d="M-16,11 Q-8,6 0,11 Q8,16 16,11"/>
    </g>

    <!-- Main Frontier Continent + Divided Coast Eastern Island -->
    <path filter="url(#atlas-coast-shadow)" fill="url(#atlas-land)" stroke="#5c4527" stroke-width="2.6" d="${mainCoast}"/>
    <path filter="url(#atlas-coast-shadow)" fill="url(#atlas-land)" stroke="#5c4527" stroke-width="2.4" d="${eastIsle}"/>

    <!-- Biome Tints, Inner Parchment Warmth & Topographic Contours Clipped Inside Coastlines -->
    <g clip-path="url(#atlas-land-clip)">
      <rect width="1000" height="580" fill="url(#atlas-parchment-glow)"/>
      <ellipse cx="326" cy="122" rx="248" ry="108" fill="url(#atlas-frost)"/>
      <ellipse cx="792" cy="264" rx="134" ry="96" fill="url(#atlas-cinder)"/>
      <ellipse cx="604" cy="176" rx="142" ry="82" fill="url(#atlas-deepwood)"/>
      <ellipse cx="148" cy="402" rx="92" ry="68" fill="url(#atlas-deepwood)" opacity=".55"/>
      <!-- Subtle parchment elevation contour lines -->
      <path fill="none" stroke="#6f5634" stroke-opacity=".20" stroke-width="1.1" stroke-dasharray="4 4"
        d="M 118,468 C 204,432 296,456 382,418 C 468,380 568,392 648,342 C 724,294 794,306 842,256"/>
      <path fill="none" stroke="#6f5634" stroke-opacity=".17" stroke-width="1" stroke-dasharray="3 5"
        d="M 140,218 C 244,188 378,194 494,162 C 602,132 706,154 786,198"/>
      <!-- Coastline interior ink hatch -->
      <path d="${mainCoast}" fill="none" stroke="#7d5f37" stroke-opacity=".35" stroke-width="6"/>
    </g>
    <g clip-path="url(#atlas-isle-clip)">
      <rect width="1000" height="580" fill="url(#atlas-parchment-glow)"/>
      <ellipse cx="810" cy="482" rx="92" ry="56" fill="url(#atlas-lagoon)"/>
      <path d="${eastIsle}" fill="none" stroke="#7d5f37" stroke-opacity=".32" stroke-width="5"/>
    </g>

    <!-- Winding Frontier River, Twin Rivers Branch, Waterfall Gorge Cascade & Inked Stone Bridges -->
    <g fill="none" stroke-linecap="round">
      <path stroke="#4d3b22" stroke-width="9.5" stroke-opacity=".32" d="M 294,46 C 282,138 308,214 274,292 C 244,358 268,438 228,524"/>
      <path stroke="#2a6070" stroke-width="6.8" stroke-opacity=".86" d="M 294,46 C 282,138 308,214 274,292 C 244,358 268,438 228,524"/>
      <path stroke="#7ec0ce" stroke-width="2.1" stroke-opacity=".72" d="M 294,46 C 282,138 308,214 274,292 C 244,358 268,438 228,524"/>
      <!-- Eastern Waterfall Gorge Tributary -->
      <path stroke="#2a6070" stroke-width="4.4" stroke-opacity=".75" d="M 548,66 C 534,132 512,188 476,246 C 446,294 472,368 446,456"/>
      <path stroke="#8ad0dc" stroke-width="1.5" stroke-opacity=".68" d="M 548,66 C 534,132 512,188 476,246 C 446,294 472,368 446,456"/>
      <!-- Stone Crossing Bridge Marker -->
      <path d="M 258,342 L 284,348 M 256,348 L 282,354" stroke="#efe2bf" stroke-width="2.2"/>
      <path d="M 464,250 L 486,256" stroke="#efe2bf" stroke-width="2"/>
    </g>

    <!-- Shaded Illustrated Alpine Mountain Ranges -->
    <g>
      <!-- Iron Ridge & Southern Bastion Peaks -->
      ${peaks([[348,434,20,28],[380,438,24,36],[414,434,19,26],[366,444,16,22]])}
      <!-- Cinder Volcanic Peaks -->
      ${peaks([[758,244,22,36],[796,248,28,48],[832,244,22,32],[778,252,18,26]])}
      <!-- Frostmarch & Shattered Crown Snow-Capped Glacier Ranges -->
      ${peaks([[186,134,24,36],[224,138,26,42],[258,132,18,26],[374,120,22,32],[414,124,26,40],[452,120,21,30]],true)}
      <!-- Sundered Pass Spine -->
      ${peaks([[518,320,16,24],[542,326,20,30],[566,322,15,22]])}
    </g>
    <!-- Volcanic Caldera Glow & Rising Ash Plume at Cinder Peaks -->
    <circle cx="796" cy="202" r="4" fill="#ff7d3b" opacity=".9"/>
    <circle cx="796" cy="202" r="11" fill="#f05a28" opacity=".26"/>
    <path d="M 796,197 C 792,186 804,178 812,169 C 818,162 828,160 834,154" fill="none" stroke="#4a3a34" stroke-width="3" stroke-linecap="round" stroke-opacity=".35"/>

    <!-- Layered Evergreen & Jungle Woodland Groves -->
    <g opacity=".82">
      ${pines([[562,162,1],[582,154,1.15],[602,166,.95],[632,158,1.1],[650,174,1],[570,192,.95],[616,188,.9],[106,404,1.05],[124,394,1.15],[142,410,.95],[162,398,.85],[118,424,.9]])}
      ${pines([[776,472,.95],[804,462,1.05],[838,476,.95],[862,494,.9]],'#245e46')}
    </g>

    <!-- Ornate Gilded 16-Point Cartographic Compass Rose -->
    <g transform="translate(916,494)" opacity=".9">
      <circle r="34" fill="#101e23" fill-opacity=".78" stroke="#d8be82" stroke-width="1.4"/>
      <circle r="29" fill="none" stroke="#d8be82" stroke-opacity=".42" stroke-width=".9" stroke-dasharray="2 3"/>
      <g fill="#8c7542" opacity=".78">
        <polygon points="0,-20 3.5,-4 0,-7 -3.5,-4" transform="rotate(45)"/>
        <polygon points="0,-20 3.5,-4 0,-7 -3.5,-4" transform="rotate(135)"/>
        <polygon points="0,-20 3.5,-4 0,-7 -3.5,-4" transform="rotate(225)"/>
        <polygon points="0,-20 3.5,-4 0,-7 -3.5,-4" transform="rotate(315)"/>
      </g>
      <polygon points="0,-28 5.5,-5.5 0,-10 -5.5,-5.5" fill="#f6da8a" stroke="#5e4314" stroke-width=".6"/>
      <polygon points="0,28 5.5,5.5 0,10 -5.5,5.5" fill="#a88e52"/>
      <polygon points="28,0 5.5,5.5 10,0 5.5,-5.5" fill="#c7ab68"/>
      <polygon points="-28,0 -5.5,5.5 -10,0 -5.5,-5.5" fill="#a88e52"/>
      <circle r="4.2" fill="#f7e2a0" stroke="#4f3710" stroke-width="1"/>
      <text x="0" y="-38" text-anchor="middle" fill="#f6da8a" font-size="10" font-weight="700" letter-spacing="1.4">N</text>
      <text x="0" y="45" text-anchor="middle" fill="#c9b176" font-size="8" font-weight="600">S</text>
      <text x="41" y="3" text-anchor="middle" fill="#c9b176" font-size="8" font-weight="600">E</text>
      <text x="-41" y="3" text-anchor="middle" fill="#c9b176" font-size="8" font-weight="600">W</text>
    </g>
    </g>

    <!-- Connected Campaign March Routes -->
    ${routeSvg}

    <!-- Geographic Region Typography -->
    ${landmarksSvg}

    <!-- Subtle Edge Vignette & Illuminated Double Filigree Frame -->
    <rect class="atlas-svg-vignette" width="1000" height="580" fill="url(#atlas-vignette)" pointer-events="none"/>
    <rect x="10" y="10" width="980" height="560" fill="none" stroke="#e2c57e" stroke-opacity=".46" stroke-width="1.6"/>
    <rect x="16" y="16" width="968" height="548" fill="none" stroke="#e2c57e" stroke-opacity=".22" stroke-width="1"/>
    <g stroke="#f0d58a" stroke-opacity=".68" stroke-width="1.6" fill="none">
      <path d="M 10,34 L 10,10 L 34,10 M 16,28 L 16,16 L 28,16"/>
      <path d="M 966,10 L 990,10 L 990,34 M 972,16 L 984,16 L 984,28"/>
      <path d="M 10,546 L 10,570 L 34,570 M 16,552 L 16,564 L 28,564"/>
      <path d="M 966,570 L 990,570 L 990,546 M 972,564 L 984,564 L 984,552"/>
    </g>
  </svg>`;
}

export function campaignMapMarkup({progress={},selectedId='campaign1',actFilter='all',freeSelect=false,setupOptions={}}={}){
  const atlas=campaignAtlasState(progress,freeSelect);
  const selected=atlas.nodes.find(n=>n.id===selectedId)||atlas.nodes.find(n=>n.status==='current')||atlas.nodes[0];
  const factionVal=setupOptions.faction||'alder';
  const diffVal=setupOptions.difficulty||'normal';

  const actTabs=CAMPAIGN_ACTS.map(a=>`<button type="button" class="atlas-act-tab ${a.id===actFilter?'active':''}" data-atlas-act="${a.id}" aria-pressed="${a.id===actFilter}"><strong>${esc(a.label)}</strong><small>${esc(a.subtitle)}</small></button>`).join('');

  const activeActObj=CAMPAIGN_ACTS.find(a=>a.id===actFilter)||CAMPAIGN_ACTS[0];
  const ribbonTitle=actFilter==='all'?'THE FRONTIER REALM':`${activeActObj.label} · ${activeActObj.subtitle}`;

  const nodeButtons=atlas.nodes.map(n=>{
    const active=n.id===selected.id;
    const dimmed=actFilter!=='all'&&n.act!==actFilter;
    const icon=n.optional?uiVectorIcon('trophy'):n.completed?uiVectorIcon('check'):n.status==='current'?uiVectorIcon('swords'):n.status==='locked'?uiVectorIcon('lock'):uiVectorIcon('swords');
    const currentRibbon=n.status==='current'?'<span class="atlas-current-ribbon" aria-hidden="true">CURRENT MISSION</span>':'';
    return `<button type="button" class="atlas-node status-${n.status} ${active?'selected':''} ${dimmed?'dimmed':''}" style="left:${(n.x/10).toFixed(2)}%;top:${(n.y/5.8).toFixed(2)}%" data-atlas-node="${n.id}" aria-pressed="${active}" aria-describedby="atlas-status-${n.id}" title="Chapter ${n.chapter} · ${esc(n.name)} — ${esc(n.region)}">
      <span class="atlas-seal">${icon}</span>
      <span class="atlas-pin-label"><b>${n.chapter}</b> <em>${esc(n.name)}</em></span>
      ${currentRibbon}
      <span hidden id="atlas-status-${n.id}">${n.status==='current'?'Current mission':n.status}</span>
    </button>`;
  }).join('');

  const chapterOptions=atlas.nodes.filter(n=>actFilter==='all'||n.act===actFilter);
  const chapterPicker=`<label class="atlas-chapter-picker" for="atlas-chapter">
    <span class="field-label">Chapter</span>
    <select id="atlas-chapter">
      ${chapterOptions.some(n=>n.id===selected.id)?'':'<option value="" selected disabled>Choose a chapter</option>'}
      ${chapterOptions.map(n=>`<option value="${n.id}" ${n.id===selected.id?'selected':''}>${n.chapter} · ${esc(n.name)}${n.unlocked?'':' (Locked)'}</option>`).join('')}
    </select>
  </label>`;

  const completedPercent=Math.round(100*atlas.completedCount/Math.max(1,atlas.total));
  const tierRecords=Object.entries(DIFFICULTIES).map(([id,d])=>{
    const records=atlas.nodes.map(node=>difficultyBest(progress[node.id],id)).filter(Boolean);
    const crowns=records.filter(record=>record.optional).length;
    return `<li><span>${esc(d.name)}</span><strong>${records.length}/${atlas.total}</strong><span>${crowns} ${crowns===1?'crown':'crowns'}</span></li>`;
  }).join('');
  const stagesHtml=selected.stages.map((st,i)=>`<li><span class="brief-step">${i+1}</span><div><strong>${esc(st.title)}</strong><p>${esc(st.text)}</p></div></li>`).join('');
  const medalHtml=selected.medal?`<div class="brief-medal tier-${selected.medal.tier}">${uiVectorIcon(selected.optional?'trophy':'shield-check')}<span><strong>${esc(selected.medal.label)}</strong>${selected.seconds!==null?` · Overall best ${formatTime(selected.seconds)}`:''}${selected.optional?' · Bonus Crown':''}</span></div>`:'';
  const boss=CAMPAIGN_BOSSES[selected.id]||null;
  const sideQuest=CAMPAIGN_SIDE_QUESTS[selected.id]||null;
  const relics=unlockedCampaignRelics(progress,freeSelect);
  const selectedRelic=relics.some(r=>r.id===setupOptions.relic&&r.unlocked)?setupOptions.relic:'frontier-charter';
  const activeRelicObj=relics.find(r=>r.id===selectedRelic)||relics[0];
  const bossHtml=boss?`<div class="brief-boss">${uiVectorIcon('swords')}<div><span>RIVAL COMMANDER · ${esc(boss.fortress)}</span><strong>${esc(boss.name)}</strong><small>${esc(boss.title)}</small></div></div>`:'';
  const sideQuestHtml=sideQuest?`<div class="brief-sidequest">${uiVectorIcon('flag-triangle-right')}<div><strong>Side Quest · ${esc(sideQuest.title)}</strong><p>${esc(sideQuest.text)}</p><small>Reward: ${esc(sideQuest.rewardText)}</small></div></div>`:'';
  const speakerProfile=commanderProfile(selected.speaker);

  return `<div class="atlas-shell" role="dialog" aria-modal="true" aria-labelledby="atlas-heading">
    <header class="atlas-topbar">
      <div class="atlas-brand">
        <span class="atlas-crest">${uiVectorIcon('crown')}</span>
        <div>
          <h2 id="atlas-heading">Campaign World Map</h2>
        </div>
      </div>
      <nav class="atlas-acts" aria-label="Campaign acts">${actTabs}</nav>
      <div class="atlas-top-actions">
        <span class="atlas-progress-pill" title="Completed chapters and bonus crowns">${uiVectorIcon('trophy')} <strong>${atlas.completedCount}/${atlas.total}</strong> · ${uiVectorIcon('crown')} <strong>${atlas.optionalCount||0}</strong></span>
        <button type="button" class="atlas-chip ${freeSelect?'active':''}" data-action="atlas-free-select" aria-pressed="${freeSelect}" title="Unlock all chapters to play in any order">${uiVectorIcon('map')}<span>Free Select</span></button>
        <button type="button" class="atlas-chip" data-mode="tutorial" title="Play the First light interactive tutorial">${uiVectorIcon('graduation-cap')}<span>Tutorial</span></button>
        <button type="button" class="atlas-chip" data-action="custom-battle" title="Create a custom multi-kingdom battle">${uiVectorIcon('users-round')}<span>Custom</span></button>
        <button type="button" class="atlas-close" data-action="close" aria-label="Close campaign map">${uiVectorIcon('x')}</button>
      </div>
    </header>

    <div class="atlas-workspace">
      <div class="atlas-stage" role="group" aria-label="Interactive Frontier Realm Map">
        <div class="atlas-canvas">
          <div class="atlas-title-ribbon" aria-hidden="true"><span>${esc(ribbonTitle)}</span></div>
          ${parchmentSvgMarkup(atlas,selected.id,actFilter)}
          <div class="atlas-nodes-layer">${nodeButtons}</div>
        </div>
        <div class="atlas-legend">
          <span><i class="leg-dot completed"></i> Conquered</span>
          <span><i class="leg-dot current"></i> Current</span>
          <span><i class="leg-dot unlocked"></i> Available</span>
          <span><i class="leg-dot locked"></i> Locked</span>
          <span class="atlas-lore-note">${esc(selected.region)} · ${esc(selected.lore)}</span>
        </div>
      </div>

      <aside class="atlas-briefing" aria-label="Mission briefing">
        ${chapterPicker}
        <div class="brief-header">
          <div class="brief-tags">
            <span class="brief-chapter">CHAPTER ${selected.chapter}</span>
            <span class="brief-badge">${esc(selected.archetype)}</span>
            <span class="brief-badge age">${esc(selected.ageName)}</span>
            ${!selected.unlockAfter&&selected.id!=='campaign1'?'<span class="brief-badge direct-entry">Open Act</span>':''}
          </div>
          <h3>${esc(selected.name)}</h3>
          <p class="brief-region">${uiVectorIcon('map')} ${esc(selected.region)} · ${esc(selected.mapName)}</p>
        </div>

        ${medalHtml}
        ${bossHtml}

        <blockquote class="brief-quote">
          <div class="brief-portrait">${commanderPortraitSvg(selected.speaker,44)}</div>
          <div>
            <span class="brief-speaker">${esc(selected.speaker)} <small>· ${esc(speakerProfile.title)}</small></span>
            <p>“${esc(selected.intro)}”</p>
          </div>
        </blockquote>

        <div class="brief-section">
          <h4>MISSION OBJECTIVES</h4>
          <ol class="brief-objectives">${stagesHtml||`<li><span class="brief-step">1</span><div><strong>Victory</strong><p>${esc(selected.objective)}</p></div></li>`}</ol>
          ${sideQuestHtml}
          ${selected.optionalText?`<div class="brief-bonus">${uiVectorIcon('trophy')}<div><strong>Bonus Crown Objective</strong><p>${esc(selected.optionalText)}</p></div></div>`:''}
        </div>

        <details class="atlas-records">
          <summary>Campaign progress · ${completedPercent}%</summary>
          <p>${atlas.completedCount} of ${atlas.total} chapters won · ${atlas.optionalCount} bonus crowns</p>
          <ul>${tierRecords}</ul>
          <small>Difficulty totals count recorded times only. Older victories still count toward overall progress.</small>
        </details>

        <div class="brief-relic-box">
          <label class="field-label" for="atlas-relic">CAMPAIGN RELIC <small>(${relics.filter(r=>r.unlocked).length}/${relics.length} UNLOCKED · ${atlas.optionalCount||0} CROWNS)</small></label>
          <select id="atlas-relic">${relics.map(r=>`<option value="${r.id}" data-description="${esc(r.desc)}" ${r.id===selectedRelic?'selected':''} ${r.unlocked?'':'disabled'}>${esc(r.name)} · ${esc(r.badge)}${r.unlocked?'':` (Unlock: ${r.unlockWins} wins or ${r.unlockCrowns} crowns)`}</option>`).join('')}</select>
          <small class="brief-relic-desc" aria-live="polite">${esc(activeRelicObj?.desc||'')}</small>
        </div>

        <div class="brief-actions">
          <div class="brief-setup">
            <div>
              <label class="field-label" for="atlas-faction">CIVILIZATION</label>
              <select id="atlas-faction">${Object.entries(FACTIONS).map(([id,f])=>`<option value="${id}" ${id===factionVal?'selected':''}>${esc(f.name)}</option>`).join('')}</select>
            </div>
            <div>
              <label class="field-label" for="atlas-difficulty">DIFFICULTY</label>
              <select id="atlas-difficulty">${Object.entries(DIFFICULTIES).map(([id,d])=>{
                const best=difficultyBest(progress[selected.id],id);
                const result=best?` · ✓ ${formatTime(best.seconds)}${best.optional?' ♛':''}`:'';
                return `<option value="${id}" ${id===diffVal?'selected':''}>${esc(difficultyLabel(id,d.name))}${result}</option>`;
              }).join('')}</select>
            </div>
          </div>
          ${selected.unlocked
            ? `<button type="button" class="primary full" data-atlas-launch="${selected.id}">Launch Chapter ${selected.chapter} ${uiIcon('chevron-right')}</button>`
            : `<button type="button" class="secondary full" data-action="atlas-free-select">Enable Free Select to play now</button>`}
        </div>
      </aside>
    </div>
  </div>`;
}

/** Upgraded in-mission AoE2/AoE4-style dismissible Commander Dialogue Banner markup with heraldic SVG portrait. */
export function commanderBannerMarkup({speaker='Frontier Marshal',title='',text=''}={}){
  if(!text)return '';
  return `<div class="commander-banner" role="status" aria-live="polite">
    <span class="commander-crest portrait-host">${commanderPortraitSvg(speaker,38)}</span>
    <div class="commander-copy">
      <div class="commander-meta"><strong>${esc(speaker)}</strong>${title?`<span>${esc(title)}</span>`:''}</div>
      <p>${esc(text)}</p>
    </div>
    <button type="button" class="commander-dismiss" data-action="dismiss-dialogue" aria-label="Dismiss message">${uiIcon('x')}</button>
  </div>`;
}
