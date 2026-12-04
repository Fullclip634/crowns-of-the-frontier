import {AGES,DIFFICULTIES,FACTIONS,mapDefinition,MISSIONS,MODES} from './data.js';
import {VICTORY_RULES} from './custom-battle.js';
import {CAMPAIGN_NODES} from './campaign-map-data.js';
import {CAMPAIGN_BOSSES,CAMPAIGN_SIDE_QUESTS} from './campaign-relics.js';
import {CAMPAIGN_SCRIPTS} from './campaigns.js';
import {commanderPortraitSvg,commanderProfile} from './commander-portraits.js';
import {uiIcon} from './ui-icons.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/**
 * Rich Warcraft III / Age of Empires II-style pre-mission chronicle narratives
 * and tactical intelligence briefings for every handcrafted campaign chapter.
 */
export const MISSION_CHRONICLES=Object.freeze({
  campaign1:{
    act:'ACT I · THE FOOTHOLD',
    date:'Spring of the First Charter',
    chronicle:[
      'Beyond the old border stones, the green meadows have lain empty since earlier raids emptied the outlying villages. Settlers and builders now march north behind Marshal Elian’s banners to raise the first lasting foothold.',
      'Smoke already rises from the northeastern ridge. Rival raiders have staked an outpost in the hills. Grow your village, muster a company of soldiers, and drive them out before they overrun your settlement.',
    ],
    startingBase:'Frontier Camp · Town center, Mill, Barracks & Wood Groves',
    enemyIntel:'Northeastern Raider Outpost · Light Patrols',
    terrainIntel:'Open Emerald Meadows · Boulder Ridges & Berry Bushes',
    tip:'Keep villagers training continuously and use nearby boulder ridges to narrow enemy approaches.',
  },
  campaign2:{
    act:'ACT I · THE FOOTHOLD',
    date:'Month of High Waters',
    chronicle:[
      'An enemy garrison holds the far bank of the Old Stone Crossing, cutting off supplies to the northern border. Quartermaster Sera’s supply caravan waits on the western approach, ready to cross the arched bridge.',
      'The river splits the valley in two. Escort the caravan safely across the crossing—losing it ends the mission—then secure the eastern bank and break the rival settlement.',
    ],
    startingBase:'Western River Camp · Town center, Watchtower & Supply Caravan',
    enemyIntel:'Eastern River Garrison · Watchtower, Archers & Infantry',
    terrainIntel:'Winding Gorge River · Single Central Arched Stone Bridge',
    tip:'Escort the Supply Caravan with infantry and archers; losing the caravan immediately fails the mission.',
  },
  campaign3:{
    act:'ACT I · THE FOOTHOLD',
    date:'Autumn of Iron Ridge',
    chronicle:[
      'Warlord Varek’s warbands are massing along Iron Ridge. Castellan Maera’s masons have raised an outer stone wall, twin gatehouses, and flanking watchtowers, but the central Castle still needs to be built.',
      'Eight escalating waves of raiders, knights, battering rams, and mangonels will test your perimeter. Raise your Castle, repair damaged walls between waves, and hold the ridge.',
    ],
    startingBase:'Walled Ridge Stronghold · Stone Walls, Twin Gatehouses & Flanking Towers',
    enemyIntel:'Warlord Varek · 8 Escalating Assault Waves (Rams & Mangonels late)',
    terrainIntel:'Iron Ridge Escarpment · Natural Stone Outcrops Flanking the Approaches',
    tip:'Repair walls during the lulls between waves and garrison villagers inside Watchtowers when raiders reach the gate.',
  },
  campaign4:{
    act:'ACT I · THE FOOTHOLD',
    date:'Solstice of the Shrines',
    chronicle:[
      'Three stone shrines ring the sunlit Valley of Shrines, remnants of an older frontier whose trade tribute still draws rival banners. Keeper Nalin warns that whoever unites all three shrines commands the valley.',
      'Rocky crags divide the basin into natural approaches toward each shrine. Claim them with land troops, fortify the ground around them with watchtowers, and hold all three for three minutes, or conquer the rival capital.',
    ],
    startingBase:'Valley Forward Town · Fortified Outpost, Stable & Starting Patrol',
    enemyIntel:'Rival Shrine Claimants · Contesting All Three Valley Shrines',
    terrainIntel:'Sacred Basin · Rock Ridges Funneling Toward Three Ancient Shrines',
    tip:'Build Watchtowers beside captured shrines so enemy raiding parties cannot easily flip them back.',
  },
  campaign5:{
    act:'ACT II · THE BORDER WARS',
    date:'Siege of the Walled Capital',
    chronicle:[
      'Lord Draven has entrenched behind the stone curtain walls of the Walled Capital, supported by gatehouses, watchtowers, and an inner Castle overlooking the road.',
      'Marshal Elian has pitched an Imperial forward camp across the southern flats. Raise Siege Workshops, build Battering Rams, Mangonels, or Trebuchets, escort them with infantry and healers, and tear down Draven’s gates.',
    ],
    startingBase:'Imperial Forward Camp · Imperial Age Economy, Barracks, Range, Stable, Monastery & Blacksmith',
    enemyIntel:'Lord Draven · Walled Citadel, Gatehouses, Watchtowers & Inner Castle',
    terrainIntel:'Fortified Plains · Natural Cliff Shoulders Anchoring Enemy Ramparts',
    tip:'Never send rams alone. Pair them with armored Men-at-arms, villagers for repairs, and a Healer to sustain the escort.',
  },
  campaign6:{
    act:'ACT II · THE BORDER WARS',
    date:'Crossing of the Divided Sea',
    chronicle:[
      'Beyond the western headlands lies the Divided Sea, a wide strait patrolled by Corsair Admiral Rask. His ships threaten the fishing banks while shore towers watch the eastern beaches.',
      'Admiral Iven has secured a western harbor bay. Launch fishing boats to grow your food supply, escort your Transports with Galleys, and land an army across the strait—or bombard his shore with Imperial Siege Galleons.',
    ],
    startingBase:'Western Coastal Camp · Harbor, Watchtowers & Fishing Boat',
    enemyIntel:'Corsair Admiral Rask · Eastern Coastal Settlement & Patrolling Warships',
    terrainIntel:'Wide Sea Channel · Fish-Rich Shallows & Landing Coves',
    tip:'Escort your Transport ships with Galleys, and build a forward Harbor on the enemy shore once your landing secures a beachhead.',
  },
  campaign7:{
    act:'ACT II · THE BORDER WARS',
    date:'March of the Cinder Reach',
    chronicle:[
      'Dark basalt cliffs and ash fields guard the Ember Road, the only direct crossing through the volcanic frontier. Ash-Lord Kaelen’s camp straddles the high ground, sending raiders down into the lowlands.',
      'Volcanic rock ridges narrow the central valley into a tight pass. Hold the Ash Pass with a watchtower or troops, destroy the rival barracks, and raze Kaelen’s town center.',
    ],
    startingBase:'Southwestern Foothold · Town center, Watchtower & Highland Garrison',
    enemyIntel:'Ash-Lord Kaelen · Fortified Volcanic Settlement & High-Ground Patrols',
    terrainIntel:'Volcanic Cliffs · Impassable Basalt Ridges Forming Narrow Choke Passes',
    tip:'High ground grants up to +25% bonus combat damage. Claim the central ridge before committing to a major fight.',
  },
  campaign8:{
    act:'ACT III · THE SHATTERED CROWN',
    date:'Shadow of the Deepwood',
    chronicle:[
      'Old-growth evergreen canopies have overgrown the northern border road. Forester Brann’s scouts report rival garrisons entrenched inside the woodfort beyond the dense timber belts.',
      'Narrow woodland trails link the clearings. Build a lumber camp, block flank trails with short wooden palisades, destroy the rival barracks, and clear the woodfort.',
    ],
    startingBase:'Deepwood Clearing · Town center, Mill & Starting Escort',
    enemyIntel:'Deepwood Garrison · Fortified Woodfort Beyond the Forest Trails',
    terrainIntel:'Deepwood Canopy · Dense Forest Belts & Narrow Woodland Lanes',
    tip:'Scout the forest lanes early and block flank trails with short palisade walls to prevent worker raids.',
  },
  campaign9:{
    act:'ACT III · THE SHATTERED CROWN',
    date:'The Long Night of Frostmarch',
    chronicle:[
      'Winter winds sweep across Frostmarch as Siege-Master Torv encircles the northern frontier town. Cut off from the capital, Captain Sela’s garrison holds a walled stone perimeter against repeated assaults.',
      'Keep your town center standing for two and a half minutes until relief archers arrive, then counterattack, destroy the rival barracks feeding their waves, and end the siege.',
    ],
    startingBase:'Besieged Winter Town · Stone Walls, Twin Gatehouses & Watchtowers',
    enemyIntel:'Siege-Master Torv · Multi-Wave Winter Assaults & Northern Barracks',
    terrainIntel:'Frozen Tundra · Snow Drifts, Cliff Shoulders & Narrow Northern Road',
    tip:'Keep villagers stationed near the front gates to repair damaged stone walls and towers between waves.',
  },
  campaign10:{
    act:'ACT III · THE SHATTERED CROWN',
    date:'Battle for the Shattered Crown',
    chronicle:[
      'The northern border campaign converges on the Shattered Crown, a high stone plateau where Valkor the Usurper flies his banner above a fortified citadel.',
      'Queen Maren leads your staging settlement from the southern valley. Fight up the slopes to hold the central summit ridge, advance to the Imperial Age, and destroy both Valkor’s Castle and Town center.',
    ],
    startingBase:'Southern Staging Citadel · Walled Stronghold & Castle-Age Garrison',
    enemyIntel:'Valkor the Usurper · Castle-Age Citadel, Castle & Household Guard',
    terrainIntel:'Highland Plateaus · Steep Rock Ridges & Contested Central Summit',
    tip:'Raise a Castle on the central summit ridge to hold the high ground and stage Trebuchets against Valkor’s fortifications.',
  },
  campaign11:{
    act:'ACT IV · LEGENDS OF THE REALM',
    date:'Siege of the Iron Ring',
    chronicle:[
      'Your central stone citadel stands in the middle of the valley—fortified with stone walls, four gatehouses, watchtowers, and an inner Castle—while two rival warlords close in from the north, east, and south.',
      'Lord Korr presses the north and south gates while General Syra raids from the east. Hold your citadel for 105 seconds until Western Relief breaks through the mountain pass, then strike out together and defeat both warlords.',
    ],
    startingBase:'Central Stone Citadel · Castle, Full Stone Walls, 4 Gatehouses, 4 Towers & Full Economy',
    enemyIntel:'Encircled · Lord Korr (North Citadel & Southern Outpost) & General Syra (East)',
    terrainIntel:'Encircled Valley · Stone Ridges Framing Four Gate Approaches',
    tip:'Defend all four gates with mobile Knights and Healers. Once Western Relief arrives, focus one enemy capital at a time.',
  },
  campaign12:{
    act:'ACT IV · LEGENDS OF THE REALM',
    date:'Defense of the Sundered Pass',
    chronicle:[
      'Steep granite mountains divide the Sundered Pass into three narrow valleys. With limited stone to spare, use the cliff walls themselves and seal only the narrow gaps with walls, gates, and watchtowers.',
      'To the north, your Northern Ally holds the upper pass against enemy pressure. Secure the gaps, break Iron-Marshal Garen’s central fortress to seize its war chest, and march on the Eastern Empire.',
    ],
    startingBase:'Western Valley Citadel + Allied Northern Garrison',
    enemyIntel:'2 Fortified Castle-Age Armies · Central Pass Fortress & Eastern Capital',
    terrainIntel:'Granite Cliff Ranges · 3 Narrow Mountain Chokepoints',
    tip:'Short wall lines and a Gatehouse seal each cliff gap cleanly, saving stone for Castles behind the pass.',
  },
  campaign13:{
    act:'ACT IV · LEGENDS OF THE REALM',
    date:'March of the Fallen Banner',
    chronicle:[
      'Cut off without a town or villagers, your Sovereign rides through the Blackwood trails at the head of a royal guard of Knights, Archers, Men-at-arms, and Healers.',
      'Fight through the forest ambush and destroy the raider barracks and watchtower besieging the walled village of Oakhold. Once relieved, Oakhold joins your banner so you can rebuild and march north on Warlord Malrik.',
    ],
    startingBase:'No Starting Base · Royal Guard (Sovereign, Knights, Archers, Men-at-arms & Healers)',
    enemyIntel:'Oakhold Raider Camp + Warlord Malrik’s Northern Citadel',
    terrainIntel:'Dense Forest Corridors · Narrow Trails Opening Into Walled Oakhold',
    tip:'Keep your Healers behind your Knights to preserve every soldier until Oakhold is liberated.',
  },
  campaign14:{
    act:'ACT IV · LEGENDS OF THE REALM',
    date:'War of the Three Crowns',
    chronicle:[
      'Across a broad basin divided by twin rivers, stone bridges, and rocky ridges, your fortress stands beside Queen Maren’s northern stronghold in a 2v2 coalition war.',
      'Two walled Castle-Age rivals hold the eastern banks. Coordinate with Queen Maren, advance to the Imperial Age, hold the river crossings, and destroy both enemy capitals.',
    ],
    startingBase:'Walled Castle-Age Citadel + Queen Maren’s Northern Fortress (2v2)',
    enemyIntel:'Sunward Usurper & Raven Warlord · Walled Eastern Citadels',
    terrainIntel:'Twin Rivers · Arched Stone Bridges, Cliff Ridges & Woodland Flanks',
    tip:'Use the Alliance panel to share surplus resources and War Comms (Alt+1–4) to coordinate assaults with Queen Maren.',
  },
  campaign15:{
    act:'ACT V · THE GREAT FRONTIER WAR',
    date:'Siege of Ironfall Sanctuary',
    chronicle:[
      'Four hostile warlords have closed around Ironfall Sanctuary: Warlord Vex’s raiders, Siege-Master Krag’s Ironhold camp, Emir Soliman’s Sunward citadel, and Overlord Draven’s fortress. Sheer mountain cliffs and a waterfall funnel every approach into a single narrow pass.',
      'Inside the valley, your walled citadel stands beside Marshal Rowan’s fortress with sheltered mines and forests. Hold the pass together, coordinate with War Comms (Alt+1–4), and clear every main building of all four enemy bases.',
    ],
    startingBase:'Two Walled Citadels (You + Marshal Rowan) · Fortified Pass Gatehouse & Sheltered Mines',
    enemyIntel:'4 Rival Bases (2 Forward Camps + 2 Eastern Fortresses)',
    terrainIntel:'Ironfall Pass · Waterfall Gorge, Narrow Chokepoint & Sheltered Valley',
    tip:'Keep villagers repairing the pass gatehouse and towers while Marshal Rowan reinforces; press Alt+1 (Attack) or open War Comms when ready to counterattack together.',
  },
  campaign16:{
    act:'ACT V · THE GREAT FRONTIER WAR',
    date:'Battle of Waterfall Gorge',
    chronicle:[
      'A two-tier waterfall feeds the canyon river dividing west from east. Three ways cross the water: a central stone bridge, a southern bridge, and a shallow northern ford where cavalry can wade across.',
      'Lady Vaelen’s Sunward citadel holds the northern bluffs beside your camp. Coordinate with War Comms, guard the northern ford against flank raids, and clear both Lord Korr and General Syra from the gorge.',
    ],
    startingBase:'Walled Valley Fortresses (You + Lady Vaelen) · Two Bridges & Northern Ford',
    enemyIntel:'Lord Korr (Ironhold Siege) & General Syra (Raven Riders)',
    terrainIntel:'Waterfall Gorge · Two-Tier Waterfall, Two Bridges & Walkable Northern Ford',
    tip:'Guard the shallow northern ford with towers or spearmen; General Syra sends cavalry across it to raid villagers.',
  },
  campaign17:{
    act:'ACT V · THE GREAT FRONTIER WAR',
    date:'Winter of the Frozen Falls',
    chronicle:[
      'Snow sweeps down Frostfall Cliff as ice floes drift down the canyon river. Beyond two bridges and a shallow northern ford, two forward camps and Jarl Skald’s alpine stronghold prepare a winter siege.',
      'Jarl Torin’s northern bastion guards your flank. Watch all three river crossings, clear the forward camps first to cut off enemy siege pressure, and march east on Jarl Skald.',
    ],
    startingBase:'Walled Frozen Bastions (You + Jarl Torin) Facing Three Winter Forces',
    enemyIntel:'Frost Raiders Camp, Iron Siege Camp & Jarl Skald’s Alpine Fortress',
    terrainIntel:'Frostfall Siege · Snow Cliffs, Icy River, Two Bridges & Shallow Northern Ford',
    tip:'Watch the shallow northern ford as well as both bridges; use War Comms (Alt+2) early, then strike the forward camps together.',
  },
  campaign18:{
    act:'ACT V · THE GREAT FRONTIER WAR',
    date:'Expedition to the Emerald Lagoon',
    chronicle:[
      'Along the southern coast, banyan groves, coral reefs, and stepped stone temples overlook the river delta. Two rival warlords have fortified the eastern banks around the Emerald Temple Shrine.',
      'March alongside Admiral Iven across the delta bridges and shallow coral ford. Claim the central shrine for extra gold and clear both rival strongholds.',
    ],
    startingBase:'Walled Coastal Citadels (You + Admiral Iven)',
    enemyIntel:'Warlord Kael (Raven) & Temple Warden Arak (Ironhold)',
    terrainIntel:'Temple Lagoon · Jungle Waterfall, Banyan & Palm Groves, Stone Temples & Coral Ford',
    tip:'Capturing the central Emerald Temple Shrine (or clearing either rival base first) awards +400 Gold toward your push.',
  },
  campaign20:{
    act:'ACT V · THE GREAT FRONTIER WAR',
    date:'The Siege of Limestone Vale',
    chronicle:[
      'Across a broad river valley framed by stratified limestone cliffs, Warden Corvin holds an elevated ridge castle and eastern toll watchpost. Clearings, the valley shrine, sacred relics, and wild game lie between your terraced village and his gates.',
      'Weather Corvin’s crossing raids while building your economy, Blacksmith upgrades, and Siege Workshop. Seize the eastern bank across the ford, clear his toll watchpost, and bring down both his ridge Castle and Town center.',
    ],
    startingBase:'Western Terraced Village · Castle Age, Hero General, Sheep & Wild Game',
    enemyIntel:'Warden Corvin · River Toll Watchpost, Ridge Gatehouse & Elevated Castle',
    terrainIntel:'Limestone Vale · Limestone Cliffs, Twin River Fords, Sacred Relics & Valley Shrine',
    tip:'Herd your starting sheep, capture the southern Emerald Vale Shrine for passive gold, and build a Siege Workshop before crossing the ford.',
  },
  campaign19:{
    act:'ACT V · THE GREAT FRONTIER WAR',
    date:'The Clash of Deepwood Ravine',
    chronicle:[
      'Six Imperial kingdoms converge upon Deepwood Ravine, where a central road and two woodland passes break through steep stone cliffs.',
      'Queen Maren commands your northern wing while Dragon Marshal Lin brings Jade Empire crossbows, fire lancers, and siege to your south. Lead the three-kingdom alliance across the ravine and defeat all three rival empires.',
    ],
    startingBase:'Three Imperial Age Citadels (You + Queen Maren + Dragon Marshal Lin)',
    enemyIntel:'Overlord Malrik (Ironhold), Khan Varek (Raven) & Sultan Zafar (Sunward)',
    terrainIntel:'Deepwood Ravine · Cliff Walls, Central Road & Two Woodland Passes',
    tip:'Use War Comms (Alt+1) to focus all three allied armies on one enemy empire at a time.',
  },
});

/** Small Warcraft-style cartographer inset showing the campaign march path over the illuminated parchment atlas. */
function miniRouteMapSvg(missionId){
  const idx=CAMPAIGN_NODES.findIndex(n=>n.id===missionId);
  if(idx<0)return '';
  const target=CAMPAIGN_NODES[idx];
  const prev=idx>0?CAMPAIGN_NODES[idx-1]:null;
  const routePts=CAMPAIGN_NODES.slice(0,idx+1).map(n=>`${n.x},${n.y}`).join(' ');
  const dots=CAMPAIGN_NODES.slice(0,Math.min(CAMPAIGN_NODES.length,idx+2)).map(n=>{
    const cur=n.id===missionId;
    return `<circle cx="${n.x}" cy="${n.y}" r="${cur?16:8}" fill="${cur?'#f2c45a':'#2d6e3b'}" stroke="${cur?'#fff6d4':'#f3d98e'}" stroke-width="${cur?4:2.5}"/>`;
  }).join('');
  return `<svg class="chronicle-minimap" viewBox="0 0 1000 580" preserveAspectRatio="none" aria-hidden="true">
    <g class="chronicle-minimap-base">
      <defs>
        <radialGradient id="cm-sea" cx="72%" cy="70%" r="76%">
          <stop offset="0%" stop-color="#1e353d"/>
          <stop offset="100%" stop-color="#0d181c"/>
        </radialGradient>
        <linearGradient id="cm-land" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#bda476"/>
          <stop offset="60%" stop-color="#ab9468"/>
          <stop offset="100%" stop-color="#b4b9ba"/>
        </linearGradient>
      </defs>
      <rect width="1000" height="580" fill="url(#cm-sea)"/>
      <path fill="url(#cm-land)" stroke="#5b462b" stroke-width="4" d="M 52,520 C 42,420 56,280 96,170 C 134,88 228,46 362,48 C 482,50 618,62 732,118 C 824,162 886,222 874,306 C 864,368 784,368 726,392 C 674,414 668,468 614,496 C 538,534 422,524 316,522 C 218,520 112,542 52,520 Z"/>
      <path fill="url(#cm-land)" stroke="#5b462b" stroke-width="3.5" d="M 730,454 C 756,418 812,402 864,422 C 910,440 924,492 890,524 C 846,554 764,548 726,512 C 708,494 712,474 730,454 Z"/>
      <path fill="none" stroke="#2d5f6e" stroke-width="9" stroke-opacity=".7" d="M 294,48 C 282,138 308,214 274,292 C 244,358 268,438 228,524"/>
    </g>
    ${idx>0?`<polyline points="${routePts}" fill="none" stroke="rgba(246,232,194,.72)" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${routePts}" fill="none" stroke="#7e2216" stroke-width="6" stroke-dasharray="14 9" stroke-linecap="round" stroke-linejoin="round"/>`:''}
    ${prev?`<line x1="${prev.x}" y1="${prev.y}" x2="${target.x}" y2="${target.y}" stroke="#ffe082" stroke-width="6" stroke-dasharray="10 7" stroke-linecap="round"/>`:''}
    ${dots}
    <circle cx="${target.x}" cy="${target.y}" r="30" fill="rgba(255,222,120,.22)" stroke="#fff0b3" stroke-width="3.5" stroke-dasharray="7 5"/>
  </svg>`;
}

const MODE_CHRONICLES=Object.freeze({
  koth:{
    startingBase:'Frontier Settlement · Race for the Central Hill Shrine',
    enemyIntel:'Rival Commander contesting the central hill shrine',
    tip:'Send an early force to capture the central hill shrine, then fortify nearby approaches with watchtowers and walls to hold the 3-minute countdown.',
  },
  deathmatch:{
    startingBase:'Imperial Age Treasury (10,000 Food/Wood · 6,000 Gold · 4,000 Stone) + Military Buildings',
    enemyIntel:'Imperial Age Rival · Immediate Large-Scale Battle',
    tip:'Begin training troops and researching upgrades right away. Build extra barracks, stables, and siege workshops to put your Imperial treasury to work.',
  },
  siege:{
    startingBase:'Mountain-Backed Stone Castle · Castle, Curtain Walls, Gatehouses & Starting Garrison',
    enemyIntel:'Rival Siege Army across Iron pass with Rams, Mangonels & Cavalry',
    tip:'Keep villagers near your gates to repair masonry under ram fire, use your Castle and towers to thin infantry, and counterattack with siege once their first push breaks.',
  },
  endless:{
    startingBase:'Fortified Castle Age Citadel · Castle, Stone Walls, Twin Gatehouses, Military Buildings & Hero General',
    enemyIntel:'Escalating Assault Waves · Infantry, Cavalry, Siege & a Warlord Boss Every 5th Wave',
    tip:'Repair outer walls between waves, research Castle and Imperial unit promotions (Pikeman to Halberdier, Crossbowman to Arbalester, Cavalier to Paladin), and reinvest wave bounties.',
  },
});

/**
 * Renders the full-screen Warcraft III / Age of Empires II-style Pre-Battle
 * Chronicle & Loading Screen for campaign chapters, skirmishes, and custom battles.
 */
export function missionLoadingMarkup(options={}){
  const mode=options.mode||'skirmish';
  const mission=MISSIONS.find(m=>m.id===mode)||null;
  const script=mission?CAMPAIGN_SCRIPTS[mode]:null;
  const chronicle=mission?MISSION_CHRONICLES[mode]:null;
  const modeChronicle=!mission?MODE_CHRONICLES[mode]:null;
  const boss=mission?CAMPAIGN_BOSSES[mode]:null;
  const sideQuest=mission?CAMPAIGN_SIDE_QUESTS[mode]:null;
  const modeDef=MODES.find(m=>m.id===mode)||MODES[0];
  const mapId=mission?.map||modeDef?.map||options.map||'highlands';
  const mapDef=mapDefinition(mapId)||mapDefinition('highlands');
  const factionDef=FACTIONS[options.faction||'alder']||FACTIONS.alder;
  const diffDef=DIFFICULTIES[options.difficulty||'normal']||DIFFICULTIES.normal;

  const eyebrow=chronicle?.act||(mission?`CHAPTER ${mission.chapter}`:`${(modeDef.label||'BATTLE').toUpperCase()} · ${mapDef.name.toUpperCase()}`);
  const title=mission?`Chapter ${mission.chapter}: ${mission.name}`:`${modeDef.name}`;
  const subtitle=chronicle?.date||`${factionDef.name} · ${diffDef.name} · ${mapDef.name}`;
  const speaker=script?.speaker||factionDef.name;
  const speakerInfo=commanderProfile(speaker);

  const paragraphs=chronicle?.chronicle||[
    modeDef.desc,
    `Your banner of ${factionDef.name} deploys across ${mapDef.name}. ${mapDef.desc}`,
  ];
  const startingBase=chronicle?.startingBase||modeChronicle?.startingBase||(mapId==='bastion'?'Pre-Walled Stone Bastion · Towers & Gatehouse Ready':`Frontier Settlement · ${AGES[options.startAge??mission?.age??0]||'Frontier Age'}`);
  const activeSlots=(options.slots||[]).filter(s=>s&&s.enabled!==false);
  const customOthers=Math.max(1,activeSlots.length?activeSlots.length-(options.spectator?0:1):3);
  const enemyIntel=chronicle?.enemyIntel||modeChronicle?.enemyIntel||(mode==='custom'?`${customOthers} Active Kingdoms · Custom Rules`:`Rival Commander (${diffDef.name})`);
  const terrainIntel=chronicle?.terrainIntel||`${mapDef.name} · ${mapDef.desc}`;
  const customRule=mode==='custom'&&options.victory?VICTORY_RULES[options.victory]:null;
  const primaryGoal=mission?.objective||(customRule?`${customRule.name}: ${customRule.desc}`:modeDef.objective)||'Eliminate the opposing forces.';
  const tip=chronicle?.tip||modeChronicle?.tip||'Use natural cliffs, rivers, and dense tree lines as natural barriers to save stone and wood.';

  const leftVisual=mission
    ? `<div class="chronicle-map-card">
        <div class="chronicle-map-frame">${miniRouteMapSvg(mission.id)}</div>
        <div class="chronicle-commander-card">
          <div class="chronicle-portrait">${commanderPortraitSvg(speaker)}</div>
          <div>
            <small>${esc(speakerInfo.title)}</small>
            <strong>${esc(speaker)}</strong>
            <p>“${esc(script?.intro||mission.desc)}”</p>
          </div>
        </div>
        ${boss?`<div class="chronicle-boss-strip">${uiIcon('swords')}<div><small>RIVAL COMMANDER · ${esc(boss.fortress)}</small><strong>${esc(boss.name)}</strong><span>${esc(boss.title)}</span></div></div>`:''}
      </div>`
    : `<div class="chronicle-map-card skirmish-card">
        <div class="chronicle-emblem-stage">
          <span class="chronicle-crest-seal">${uiIcon(mode==='tides'?'anchor':mode==='custom'?'custom':mode==='siege'||mode==='endless'?'castle':mode==='deathmatch'?'swords':'crown')}</span>
          <small>${esc(factionDef.motto)}</small>
          <strong>${esc(factionDef.name)}</strong>
          <p>${esc(factionDef.bonus)}</p>
        </div>
        <div class="chronicle-tip-box">
          <span>${uiIcon('book-open')} FIELD DOCTRINE</span>
          <p>${esc(tip)}</p>
        </div>
      </div>`;

  return `<div class="chronicle-overlay" id="chronicle-overlay" role="dialog" aria-modal="true" aria-labelledby="chronicle-title">
    <div class="chronicle-backdrop-art"></div>
    <div class="chronicle-frame">
      <header class="chronicle-header">
        <div class="chronicle-title-wrap">
          <span class="chronicle-eyebrow">${esc(eyebrow)}</span>
          <h2 id="chronicle-title">${esc(title)}</h2>
          <span class="chronicle-subtitle">${esc(subtitle)}</span>
        </div>
        <div class="chronicle-badges">
          <span>${uiIcon('shield')} ${esc(factionDef.name)}</span>
          <span>${uiIcon('swords')} ${esc(diffDef.name)}</span>
          <span>${uiIcon('map')} ${esc(mapDef.name)}</span>
        </div>
      </header>

      <div class="chronicle-body">
        ${leftVisual}
        <section class="chronicle-scroll" aria-label="Mission chronicle and briefing">
          <div class="chronicle-scroll-heading"><span>WAR CHRONICLE</span><i></i></div>
          <div class="chronicle-prose">
            ${paragraphs.map((p,i)=>`<p class="${i===0?'dropcap':''}">${esc(p)}</p>`).join('')}
          </div>

          <div class="chronicle-intel-grid">
            <article>
              <span>${uiIcon('castle')} STARTING BASE</span>
              <strong>${esc(startingBase)}</strong>
            </article>
            <article>
              <span>${uiIcon('swords')} ENEMY FORCES</span>
              <strong>${esc(enemyIntel)}</strong>
            </article>
            <article>
              <span>${uiIcon('map')} TERRAIN &amp; PASSES</span>
              <strong>${esc(terrainIntel)}</strong>
            </article>
          </div>

          <div class="chronicle-orders">
            <div>
              <small>PRIMARY ORDERS</small>
              <p>${esc(primaryGoal)}</p>
            </div>
            ${sideQuest?`<div class="chronicle-side-pill"><small>SIDE QUEST · ${esc(sideQuest.rewardText)}</small><p>${esc(sideQuest.title)}: ${esc(sideQuest.text)}</p></div>`:''}
          </div>
          ${mission?`<p class="chronicle-field-tip">${uiIcon('book-open')} <strong>Tactical Tip:</strong> ${esc(tip)}</p>`:''}
        </section>
      </div>

      <footer class="chronicle-footer">
        <div class="chronicle-progress-wrap" id="chronicle-progress-wrap" role="status" aria-live="polite">
          <div class="chronicle-progress-meta">
            <span id="chronicle-status-text">Preparing battlefield &amp; forces…</span>
            <strong id="chronicle-percent">15%</strong>
          </div>
          <div class="chronicle-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="15" id="chronicle-progressbar">
            <i id="chronicle-progress-fill" style="width:15%"></i>
          </div>
        </div>
        <button type="button" class="chronicle-begin-btn hidden" id="chronicle-begin-btn" data-action="chronicle-begin">
          ${uiIcon('swords')}
          <span>Begin Battle</span>
          ${uiIcon('chevron-right')}
        </button>
      </footer>
    </div>
  </div>`;
}
