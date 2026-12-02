/**
 * Sculpted painted-style heraldic vector SVG commander portraits for the Campaign World Map
 * Briefing Drawer, Commander Dialogue Banners, and War-Comms broadcasts.
 * Pure inline SVG (zero network fetches, zero GPU cost, crisp at any DPR).
 */
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export const COMMANDER_PROFILES=Object.freeze({
  'Marshal Elian':{
    title:'Vanguard Marshal',archetype:'knight',bg1:'#1d3a44',bg2:'#0b181d',rim:'#e4c579',accent:'#6bc3d1',
    cloak:'#245363',armor:'#9eb0b8',skin:'#ddb492',hair:'#4e3828',beard:true,
    emblem:'M32 10l6 10h-4v18h-4V20h-4l6-10z M22 34h20v4H22z',
  },
  'Quartermaster Sera':{
    title:'Road Quartermaster',archetype:'lady',bg1:'#263f31',bg2:'#0f1d15',rim:'#e7c97a',accent:'#9cd68d',
    cloak:'#2b5b3c',armor:'#b8aa88',skin:'#e5bfa0',hair:'#5a3522',diadem:false,
    emblem:'M18 22h28v4H18z M30 16h4v28h-4z',
  },
  'Castellan Maera':{
    title:'Keeper of Iron Ridge',archetype:'lady',bg1:'#343a40',bg2:'#14181c',rim:'#dfb96c',accent:'#c4cdd4',
    cloak:'#47525e',armor:'#b6bec6',skin:'#e2bda0',hair:'#372c2a',diadem:true,
    emblem:'M20 18h6v6h4v-6h4v6h4v-6h6v10H20z',
  },
  'Keeper Nalin':{
    title:'Shrine Custodian',archetype:'warden',bg1:'#1d3d3c',bg2:'#0b1b1b',rim:'#f0d484',accent:'#86e2cc',
    cloak:'#1e544c',armor:'#d4b872',skin:'#d8b08c',hair:'#3e322c',
    emblem:'M32 10l8 12-8 10-8-10z',
  },
  'Admiral Iven':{
    title:'Fleet Commander',archetype:'admiral',bg1:'#19324a',bg2:'#091420',rim:'#e6c77c',accent:'#7fc8f0',
    cloak:'#1a4268',armor:'#c8a85a',skin:'#d9ae8c',hair:'#9ea8b0',beard:true,
    emblem:'M32 12v28 M24 20h16 M20 34c3.2 5.6 8 8 12 8s8.8-2.4 12-8',
  },
  'Warden Ilya':{
    title:'Cinder Pass Warden',archetype:'lady',bg1:'#4a2820',bg2:'#1d0d09',rim:'#f0b86c',accent:'#ff9b5e',
    cloak:'#6e2d1d',armor:'#8e837c',skin:'#dfb290',hair:'#2a1d1a',diadem:true,
    emblem:'M32 10c4.8 5.6 7.2 10.4 4 15 3.6-.8 5.2 2 3.2 5.6-2 3.4-4.8 4.8-7.2 5.4-2.4-.6-5.2-2-7.2-5.4-2-3.6-.4-6.4 3.2-5.6-3.2-4.6-.8-9.4 4-15z',
  },
  'Forester Brann':{
    title:'Deepwood Pathfinder',archetype:'warden',bg1:'#213c26',bg2:'#0c1a0f',rim:'#dec278',accent:'#9fd47c',
    cloak:'#274f2c',armor:'#7c6244',skin:'#d6a984',hair:'#523824',beard:true,
    emblem:'M32 12l10 16h-6l8 12H20l8-12h-6z',
  },
  'Captain Sela':{
    title:'Frostmarch Defender',archetype:'lady',bg1:'#293d4a',bg2:'#0f1922',rim:'#d8e6ee',accent:'#a8d8f0',
    cloak:'#2c5168',armor:'#c5d4de',skin:'#ebd0ba',hair:'#8a5e3b',diadem:true,
    emblem:'M32 12v28 M22 18l20 12 M42 18L22 30',
  },
  'Queen Maren':{
    title:'Sovereign of the Frontier',archetype:'queen',bg1:'#522230',bg2:'#1d0a10',rim:'#f5d67e',accent:'#f5be78',
    cloak:'#7b1d32',armor:'#ecc870',skin:'#eccab0',hair:'#6e3220',
    emblem:'M18 22l6-10 8 7 8-7 6 10v6H18z',
  },
  'Lord Commander Aldric':{
    title:'Warden of the Iron Ring',archetype:'knight',bg1:'#273b47',bg2:'#0d161d',rim:'#f0cf7b',accent:'#8acde0',
    cloak:'#23475e',armor:'#b2c0c8',skin:'#dab292',hair:'#46382c',beard:true,
    emblem:'M18 16h28v24l-14 10-14-10z',
  },
  'Marshal Vayne':{
    title:'Pass Garrison Strategist',archetype:'knight',bg1:'#3b372c',bg2:'#16140f',rim:'#e6c678',accent:'#d6b984',
    cloak:'#5c4f34',armor:'#a4a094',skin:'#d9b08e',hair:'#3e342d',beard:false,
    emblem:'M14 44l18-30 18 30z',
  },
  'Lady Isolde':{
    title:'Bannerlord of Oakhold',archetype:'lady',bg1:'#223f32',bg2:'#0c1a14',rim:'#ebd083',accent:'#92d99b',
    cloak:'#245940',armor:'#c2c7be',skin:'#eac7ac',hair:'#7a4826',diadem:true,
    emblem:'M32 12c8 8 12 16 12 24H20c0-8 4-16 12-24z',
  },
  'Marshal Rowan':{
    title:'Warden of Ironfall Sanctuary',archetype:'knight',bg1:'#213c47',bg2:'#0b181e',rim:'#f0cf7b',accent:'#7bc4d6',
    cloak:'#215468',armor:'#b4c4cc',skin:'#e0b896',hair:'#5a3e28',beard:true,
    emblem:'M20 16h24v22l-12 10-12-10z M32 20v18',
  },
  'Lady Vaelen':{
    title:'Sunward Gorge Commander',archetype:'sunlady',bg1:'#4e381d',bg2:'#1d1308',rim:'#f4cf74',accent:'#ffd980',
    cloak:'#9a5d1c',armor:'#e8c166',skin:'#d6a278',hair:'#241814',
    emblem:'M32 10l5 11 11 3-11 5-5 11-5-11-11-3 11-5z',
  },
  'Jarl Torin':{
    title:'Lord of Frostfall Bastion',archetype:'jarl',bg1:'#243a4c',bg2:'#0d1720',rim:'#dcebf4',accent:'#9cd2f0',
    cloak:'#2c4a62',armor:'#9eb0be',skin:'#e4bfa4',hair:'#b88948',beard:true,
    emblem:'M32 12l12 8v16l-12 8-12-8V20z M24 24h16',
  },
  'Forgemaster Borin':{
    title:'Lord of the Anvil',archetype:'forgemaster',bg1:'#502b1a',bg2:'#1d0e07',rim:'#f0b068',accent:'#ff9854',
    cloak:'#6a2c16',armor:'#8e847e',skin:'#d8a886',hair:'#72341c',beard:true,
    emblem:'M20 18h24v10h-8v16h-8V28h-8z',
  },
  'Dragon Marshal Lin':{
    title:'Jade Imperial Marshal',archetype:'knight',bg1:'#174438',bg2:'#081b16',rim:'#f0cf78',accent:'#6de0b8',
    cloak:'#195b49',armor:'#c4b278',skin:'#e2bc96',hair:'#1e1a18',beard:false,
    emblem:'M32 10l8 10-8 10 8 10-8 10-8-10 8-10-8-10z',
  },
  'Royal Herald':{
    title:'Voice of the Realm',archetype:'herald',bg1:'#3f341a',bg2:'#171207',rim:'#f6d97c',accent:'#ffe699',
    cloak:'#72222c',armor:'#e6c164',skin:'#e4bea0',hair:'#4d3624',
    emblem:'M20 22l6-10 6 6 6-6 6 10v6H20z',
  },
  'Overlord Draven':{
    title:'Master of the Obsidian Crown',archetype:'warlord',bg1:'#4c1e1b',bg2:'#190908',rim:'#e57869',accent:'#ff9e90',
    cloak:'#6a1818',armor:'#4c484a',skin:'#cfa68c',hair:'#1e1818',
    emblem:'M18 16l28 28 M46 16L18 44',
  },
  'Lord Korr':{
    title:'Ironhold Siege Lord',archetype:'warlord',bg1:'#4b211a',bg2:'#1a0a07',rim:'#e57869',accent:'#ffa482',
    cloak:'#612416',armor:'#5e5856',skin:'#d2a688',hair:'#2a201c',
    emblem:'M20 18h24v10h-8v16h-8V28h-8z',
  },
  'General Syra':{
    title:'Crimson Vanguard Captain',archetype:'enemyLady',bg1:'#4c1e24',bg2:'#1b090c',rim:'#e57869',accent:'#ff9ea8',
    cloak:'#741c2c',armor:'#5c4e54',skin:'#ddb496',hair:'#22161a',
    emblem:'M18 16l28 28 M46 16L18 44',
  },
  'High Warlord Malrik':{
    title:'Scourge of the Deepwood',archetype:'warlord',bg1:'#481d1c',bg2:'#180808',rim:'#e57869',accent:'#ff9c8e',
    cloak:'#5c191a',armor:'#484448',skin:'#c99e82',hair:'#1c1616',
    emblem:'M18 16l28 28 M46 16L18 44',
  },
  'Overlord Malrik':{
    title:'Imperial Ravine Warlord',archetype:'warlord',bg1:'#481d1c',bg2:'#180808',rim:'#e57869',accent:'#ff9c8e',
    cloak:'#5c191a',armor:'#484448',skin:'#c99e82',hair:'#1c1616',
    emblem:'M18 16l28 28 M46 16L18 44',
  },
  'Jarl Skald':{
    title:'Warlord of the Glacial Siege',archetype:'jarl',bg1:'#461f22',bg2:'#180a0c',rim:'#e57869',accent:'#ffa89a',
    cloak:'#5b2024',armor:'#62666e',skin:'#d8b094',hair:'#8a7a6a',beard:true,hostile:true,
    emblem:'M32 12l12 8v16l-12 8-12-8V20z',
  },
  'Khan Varek':{
    title:'Raven Steppe Warlord',archetype:'warlord',bg1:'#4c1e22',bg2:'#1a090b',rim:'#e57869',accent:'#ffa296',
    cloak:'#661b24',armor:'#4e464a',skin:'#cfa282',hair:'#1e1818',
    emblem:'M18 16l28 28 M46 16L18 44',
  },
  'Sultan Zafar':{
    title:'Imperial Desert Sovereign',archetype:'sultan',bg1:'#4f241a',bg2:'#1c0b07',rim:'#e57869',accent:'#ffbd80',
    cloak:'#7a291a',armor:'#d4a652',skin:'#c99268',hair:'#1e1614',beard:true,
    emblem:'M32 10l5 11 11 3-11 5-5 11-5-11-11-3 11-5z',
  },
  'Temple Warden Arak':{
    title:'Guardian of the Coral Ruins',archetype:'warlord',bg1:'#46211c',bg2:'#180a08',rim:'#e57869',accent:'#ffa688',
    cloak:'#4e2a1e',armor:'#5a564e',skin:'#c89a78',hair:'#221c18',
    emblem:'M20 16h24v26H20z',
  },
});

const ROLE_PROFILES=Object.freeze({
  enemy:{
    title:'Hostile Warlord',archetype:'warlord',bg1:'#4a1e1b',bg2:'#1b0908',rim:'#e57869',accent:'#ff9e90',
    cloak:'#681918',armor:'#4e484a',skin:'#d0a488',hair:'#1f1919',
    emblem:'M18 16l28 28 M46 16L18 44',
  },
  ally:{
    title:'Allied Commander',archetype:'knight',bg1:'#1a3e3a',bg2:'#091a18',rim:'#79d9cb',accent:'#9df5e8',
    cloak:'#1e544d',armor:'#a4bebc',skin:'#ddb494',hair:'#463426',beard:false,
    emblem:'M20 16h24v20l-12 10-12-10z',
  },
  herald:{
    title:'Royal Herald',archetype:'herald',bg1:'#3f331a',bg2:'#171208',rim:'#f4d378',accent:'#ffe291',
    cloak:'#70222a',armor:'#e4be62',skin:'#e4bea0',hair:'#4b3522',
    emblem:'M20 22l6-10 6 6 6-6 6 10v6H20z',
  },
  player:{
    title:'Royal Vanguard',archetype:'knight',bg1:'#2a3c42',bg2:'#0f181b',rim:'#f2cf78',accent:'#8cd6e6',
    cloak:'#234e5c',armor:'#b2c2ca',skin:'#e0b896',hair:'#4d3624',beard:true,
    emblem:'M32 10l8 12-8 20-8-20z',
  },
});

const DEFAULT_PROFILE=Object.freeze({
  title:'Frontier Commander',archetype:'knight',bg1:'#22382e',bg2:'#0e1a15',rim:'#e4c579',accent:'#b5d8a8',
  cloak:'#264e3b',armor:'#9eb0a6',skin:'#deb696',hair:'#483424',beard:false,
  emblem:'M32 12l10 8v12l-10 8-10-8V20z',
});

export function commanderProfile(speaker='',role=''){
  const clean=String(speaker||'').replace(/\s*\([^)]*\)\s*/g,'').trim();
  return COMMANDER_PROFILES[speaker]||COMMANDER_PROFILES[clean]||ROLE_PROFILES[role]||DEFAULT_PROFILE;
}

function renderPortraitBust(p,gid){
  const cloak=p.cloak||'#284c58',armor=p.armor||'#aab8c0',skin=p.skin||'#deb694',hair=p.hair||'#4a3424',rim=p.rim||'#e4c579';
  const a=p.archetype||'knight';

  // Common sculpted shoulders, cloak & gorget armor base
  const shoulders=`
    <path d="M9 61c2.2-12.5 9.2-19 23-19s20.8 6.5 23 19z" fill="${cloak}"/>
    <path d="M12 61c2-10.5 8.2-15.5 20-15.5s18 5 20 15.5z" fill="url(#${gid}-arm)"/>
    <path d="M10 56c3.5-5.5 7.5-8.5 13-9.5l-2 9.5z M54 56c-3.5-5.5-7.5-8.5-13-9.5l2 9.5z" fill="${armor}" fill-opacity=".86" stroke="#0d1412" stroke-opacity=".35" stroke-width=".9"/>
    <path d="M23 44.5c3 3.2 15 3.2 18 0l2 6.5c-4 3.5-18 3.5-22 0z" fill="${rim}" fill-opacity=".88"/>
    <rect x="28" y="38" width="8" height="8.5" rx="3" fill="${skin}"/>`;

  // Menacing full-helmed rival warlord (horned dark-steel greathelm + glowing visor slit + spiked pauldrons)
  if(a==='warlord'){
    return `${shoulders}
      <path d="M11 49l5-7 5 4z M53 49l-5-7-5 4z" fill="${armor}" stroke="${rim}" stroke-width=".9"/>
      <path d="M20 26c0-8 5.2-13.5 12-13.5S44 18 44 26v12.5c0 3.2-5 6.8-12 7.8-7-1-12-4.6-12-7.8z" fill="url(#${gid}-arm)" stroke="#120b0b" stroke-width="1"/>
      <path d="M20 22c-5-4-7-9.5-5-14 2.8 3.6 5.5 6.4 8.5 8z M44 22c5-4 7-9.5 5-14-2.8 3.6-5.5 6.4-8.5 8z" fill="${rim}"/>
      <path d="M31 12.5h2v32h-2z" fill="${rim}" fill-opacity=".75"/>
      <path d="M23 28.5h18v3.6H23z" fill="#180909"/>
      <path d="M25.5 29.8h4.5v1.3h-4.5z M34 29.8h4.5v1.3H34z" fill="#ff7c5e"/>
      <path d="M25 36.5h14M26.5 39.5h11" stroke="#180909" stroke-width="1.2" stroke-linecap="round"/>`;
  }

  // Sculpted human face (warm shading, brow, eyes, nose shadow, lips)
  const female=a==='queen'||a==='lady'||a==='sunlady'||a==='enemyLady';
  const faceW=female?9.6:10.4;
  const face=`
    <ellipse cx="32" cy="29.5" rx="${faceW}" ry="11.2" fill="url(#${gid}-skin)"/>
    <path d="M${32-faceW+1.2} 31c1.2 6.8 5.2 9.8 ${faceW-1.2} 9.8s${faceW-2.4}-3 ${faceW-1.2}-9.8" fill="#000" fill-opacity=".08"/>
    <path d="M26.2 27.6c1.4-.9 3.2-.9 4.2-.2 M33.6 27.4c1-.7 2.8-.7 4.2.2" stroke="${hair}" stroke-width="1.2" stroke-linecap="round" fill="none"/>
    <circle cx="28.3" cy="29.8" r="1.25" fill="#1e1714"/><circle cx="35.7" cy="29.8" r="1.25" fill="#1e1714"/>
    <circle cx="28.7" cy="29.4" r=".4" fill="#fff"/><circle cx="36.1" cy="29.4" r=".4" fill="#fff"/>
    <path d="M32 29.5v4.3l-1 .8" stroke="#9e6d52" stroke-width="1" stroke-linecap="round" fill="none"/>
    <path d="M29.4 36.4c1.6.9 3.6.9 5.2 0" stroke="${female?'#9e4b48':'#8a5744'}" stroke-width="1.2" stroke-linecap="round" fill="none"/>`;

  const beardMarkup=p.beard
    ? `<path d="M22.2 31.5c.4 6.8 4.4 12.2 9.8 12.8 5.4-.6 9.4-6 9.8-12.8-1.8 3.2-5 4.8-9.8 4.8s-8-1.6-9.8-4.8z" fill="${hair}"/>
       <path d="M27.6 35.4c2.4-1.2 6.4-1.2 8.8 0-.8 1.5-2.6 2-4.4 2s-3.6-.5-4.4-2z" fill="${hair}"/>`
    : '';

  if(a==='queen'){
    return `${shoulders}
      <path d="M16 45c2-4 5-6.5 16-6.5s14 2.5 16 6.5l-2 5.5c-4-2-24-2-28 0z" fill="#f5efe0"/>
      <path d="M19 26c0-9 5.5-15 13-15s13 6 13 15v15c-2.5 2-4.5 2-6 1V28H25v14c-1.5 1-3.5 1-6-1z" fill="${hair}"/>
      ${face}
      <path d="M21 20l3-8.5 5 5.2L32 10l3 6.7 5-5.2 3 8.5v2.6H21z" fill="url(#${gid}-gold)" stroke="#4c3108" stroke-width=".7"/>
      <circle cx="32" cy="18.6" r="1.7" fill="#c92a3e"/>
      <circle cx="25.5" cy="19.5" r="1.1" fill="#f8e6a8"/><circle cx="38.5" cy="19.5" r="1.1" fill="#f8e6a8"/>`;
  }

  if(a==='sunlady'){
    return `${shoulders}
      <path d="M18 24c0-9 6-14.5 14-14.5S46 15 46 24v20c-3.5 1.8-6 1.5-7.5 0V26H25.5v18c-1.5 1.5-4 1.8-7.5 0z" fill="${cloak}" stroke="${rim}" stroke-width=".8"/>
      ${face}
      <path d="M21.5 21.5c3.2-3.4 17.8-3.4 21 0l-1.2 3c-3-2.2-15.6-2.2-18.6 0z" fill="url(#${gid}-gold)"/>
      <polygon points="32,14 35,19.5 32,23 29,19.5" fill="#ffd970" stroke="#5e3a0a" stroke-width=".6"/>`;
  }

  if(a==='lady'||a==='enemyLady'){
    return `${shoulders}
      <path d="M20 26c0-8.5 5.2-14.2 12-14.2S44 17.5 44 26v14.5c-2.2 1.8-4 1.6-5.2.6V27H25.2v14.1c-1.2 1-3 1.2-5.2-.6z" fill="${hair}"/>
      ${face}
      <path d="M21.5 23.5c2.5-5.2 18.5-5.2 21 0-4.2-2.2-16.8-2.2-21 0z" fill="${hair}"/>
      ${p.diadem||a==='enemyLady'?`<path d="M22.5 20.5l4.2-4.2L32 19l5.3-2.7 4.2 4.2v2.2h-19z" fill="url(#${gid}-gold)" stroke="#3e2a0c" stroke-width=".6"/>`:`<path d="M21.8 22.5c3.2-4.8 17.2-4.8 20.4 0l-1.4 2.4c-3.2-2.4-14.4-2.4-17.6 0z" fill="${cloak}" stroke="${rim}" stroke-width=".7"/>`}`;
  }

  if(a==='admiral'){
    return `${shoulders}
      <path d="M13 48h7v3.5h-7z M44 48h7v3.5h-7z" fill="url(#${gid}-gold)"/>
      ${face}${beardMarkup}
      <path d="M16 22.5c3.5-8.5 28.5-8.5 32 0-4.5-2-27.5-2-32 0z" fill="#132c46" stroke="${rim}" stroke-width="1"/>
      <path d="M21 20.5c2.6-6.2 19.4-6.2 22 0z" fill="#1b3c5e"/>
      <path d="M31.2 14.5h1.6v5.2h-1.6z M28.5 17.6h7v1.4h-7z" fill="${rim}"/>`;
  }

  if(a==='jarl'){
    return `${shoulders}
      <path d="M13 47c3.5-3.2 8.5-4.5 19-4.5s15.5 1.3 19 4.5l-2 5.5c-4.5-2.2-29.5-2.2-34 0z" fill="#6b5a4a"/>
      ${face}${beardMarkup}
      <path d="M20.5 24c0-7.5 5-12.5 11.5-12.5S43.5 16.5 43.5 24v2.5H20.5z" fill="url(#${gid}-arm)" stroke="#1a2228" stroke-width=".9"/>
      <path d="M20.5 22.5h23v3h-23z M30.8 22.5h2.4v9.2h-2.4z" fill="url(#${gid}-gold)"/>
      <path d="M21 19c-4.5-2.5-6.5-6.5-4.8-10.5 2.5 3 4.8 4.8 7.2 5.6z M43 19c4.5-2.5 6.5-6.5 4.8-10.5-2.5 3-4.8 4.8-7.2 5.6z" fill="${p.hostile?rim:'#dce6ec'}"/>`;
  }

  if(a==='forgemaster'){
    return `${shoulders}
      <path d="M12 52h40v4H12z" fill="${rim}" fill-opacity=".28"/>
      ${face}
      <path d="M21 31c.2 7.5 4.6 14 11 14.8 6.4-.8 10.8-7.3 11-14.8-2.2 3.2-5.4 5-11 5s-8.8-1.8-11-5z" fill="${hair}"/>
      <path d="M27 35.6c2.6-1.4 7.4-1.4 10 0-.8 1.8-3 2.3-5 2.3s-4.2-.5-5-2.3z" fill="${hair}"/>
      <path d="M20.5 23.5c.8-7 5.5-11.2 11.5-11.2s10.7 4.2 11.5 11.2z" fill="url(#${gid}-arm)" stroke="#24150e" stroke-width=".9"/>
      <rect x="20" y="21.2" width="24" height="3.6" rx="1" fill="url(#${gid}-gold)"/>
      <rect x="30.2" y="16" width="3.6" height="5.5" fill="#ff9a52"/>`;
  }

  if(a==='sultan'){
    return `${shoulders}
      ${face}${beardMarkup}
      <path d="M19 24.5c-.8-7.8 4.5-14 13-14s13.8 6.2 13 14c-4-2.4-22-2.4-26 0z" fill="#8b2a1c" stroke="${rim}" stroke-width=".9"/>
      <path d="M20.5 20.5c5.5-2.4 17.5-2.4 23 0 M22 16.5c4.5-1.8 15.5-1.8 20 0" stroke="${rim}" stroke-opacity=".65" stroke-width="1.1" fill="none"/>
      <polygon points="32,12 34.5,17 32,20.5 29.5,17" fill="#ffe184"/>`;
  }

  if(a==='warden'){
    return `${shoulders}
      <path d="M17 44c0-17 4.5-31 15-31s15 14 15 31c-2.5 2-4.8 2.2-6.5 1.2V26c-2.5-3.2-14.5-3.2-17 0v19.2c-1.7 1-4 .8-6.5-1.2z" fill="${cloak}" stroke="${rim}" stroke-opacity=".5" stroke-width=".9"/>
      ${face}${beardMarkup}
      <path d="M20.5 23.5c3.5-4.5 19.5-4.5 23 0-4.2-2.2-18.8-2.2-23 0z" fill="#0c1814" fill-opacity=".42"/>`;
  }

  if(a==='herald'){
    return `${shoulders}
      <path d="M22 46c3 4 17 4 20 0" stroke="url(#${gid}-gold)" stroke-width="2.4" stroke-dasharray="2.6 1.6" fill="none"/>
      ${face}
      <path d="M20 22.5c2.2-7.5 21.8-7.5 24 0l-1.5 2.4c-3.8-2-17.2-2-21 0z" fill="#7c202a" stroke="${rim}" stroke-width=".9"/>
      <path d="M38 16c4-3.8 7.5-4.2 9.5-2.5-1.2 3.2-3.8 5.2-7.5 5.8z" fill="#ffe699"/>`;
  }

  // Default: Noble Knight Marshal (open-face sculpted steel sallet/circlet + burnished pauldrons)
  return `${shoulders}
    ${face}${beardMarkup}
    <path d="M20.5 24c.5-7.4 5.2-12 11.5-12s11 4.6 11.5 12c-3.8-2-19.2-2-23 0z" fill="url(#${gid}-arm)" stroke="#162226" stroke-width=".9"/>
    <path d="M20.5 22.2c4.5-1.8 18.5-1.8 23 0v2.4c-4.5-1.6-18.5-1.6-23 0z" fill="url(#${gid}-gold)"/>
    <path d="M30.8 11.8h2.4v10.4h-2.4z" fill="url(#${gid}-gold)"/>`;
}

export function commanderPortraitSvg(speaker='',size=42,role=''){
  const p=commanderProfile(speaker,role);
  const gid=`cp-${String(speaker||role||'default').toLowerCase().replace(/[^a-z0-9]+/g,'-')}`;
  const armor=p.armor||'#aab8c0',skin=p.skin||'#deb694',rim=p.rim||'#e4c579';
  return `<svg class="commander-portrait-svg" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="${esc(speaker||'Commander')} heraldic portrait">
    <defs>
      <radialGradient id="${gid}" cx="40%" cy="28%" r="74%">
        <stop offset="0%" stop-color="${p.bg1}"/>
        <stop offset="68%" stop-color="${p.bg2}"/>
        <stop offset="100%" stop-color="#070c0b"/>
      </radialGradient>
      <linearGradient id="${gid}-arm" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#eef4f6" stop-opacity=".95"/>
        <stop offset="48%" stop-color="${armor}"/>
        <stop offset="100%" stop-color="#2a3236"/>
      </linearGradient>
      <linearGradient id="${gid}-skin" x1="25%" y1="15%" x2="80%" y2="95%">
        <stop offset="0%" stop-color="#f8dec4"/>
        <stop offset="55%" stop-color="${skin}"/>
        <stop offset="100%" stop-color="#a87758"/>
      </linearGradient>
      <linearGradient id="${gid}-gold" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#fff0b8"/>
        <stop offset="55%" stop-color="${rim}"/>
        <stop offset="100%" stop-color="#8f6722"/>
      </linearGradient>
      <clipPath id="${gid}-clip"><rect x="3" y="3" width="58" height="58" rx="8"/></clipPath>
    </defs>
    <rect x="1.5" y="1.5" width="61" height="61" rx="9" fill="url(#${gid})" stroke="${rim}" stroke-width="2.4"/>
    <g clip-path="url(#${gid}-clip)">
      <path d="${p.emblem}" fill="${p.accent}" fill-opacity=".14" stroke="${p.accent}" stroke-opacity=".22" stroke-width="1.2"/>
      ${renderPortraitBust(p,gid)}
      <rect x="3" y="3" width="58" height="58" rx="8" fill="none" stroke="#000" stroke-opacity=".34" stroke-width="2"/>
    </g>
    <rect x="5" y="5" width="54" height="54" rx="6.5" fill="none" stroke="${rim}" stroke-opacity=".38" stroke-width="1"/>
    <circle cx="7.5" cy="7.5" r="1.4" fill="${rim}" fill-opacity=".75"/>
    <circle cx="56.5" cy="7.5" r="1.4" fill="${rim}" fill-opacity=".75"/>
    <circle cx="7.5" cy="56.5" r="1.4" fill="${rim}" fill-opacity=".75"/>
    <circle cx="56.5" cy="56.5" r="1.4" fill="${rim}" fill-opacity=".75"/>
  </svg>`;
}
