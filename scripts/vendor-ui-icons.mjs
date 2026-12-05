import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
const root=path.resolve(import.meta.dirname,'..'),version='1.61.0',integrity='yLAiQB3MWUJEstsEDAwenSA3m7vr1tdLvgnC16Q/XMxRRma0DWwMs8M2bWlvgShrIs1m2mWMJ+0AiahqQO4GrA==',gameCommit='82d948812bfe3f269ef8f731dcdb07b08160edc4';
const names=[
  'crown','castle','swords','shield','shield-half','shield-check','sword','bow-arrow','chess-knight','hammer','pickaxe',
  'wheat','coins','mountain','users-round','user-round','house','landmark','church','store','anvil','door-open',
  'brick-wall','wind','trees','ship','ship-cargo','ship-wheel','sailboat','fish','book-open','graduation-cap',
  'trophy','map','flag-triangle-right','tent-tree','settings','play','pause','x','check','chevron-right','chevron-down',
  'rotate-ccw','rotate-cw','zoom-in','zoom-out','columns-3','sun','ellipsis','menu','list-ordered','gift','clock','target',
  'square','message-square','save','folder-open','circle-help','circle-alert','volume-2','music','eye','bell','undo-2',
  'hand','network','anchor','wifi','globe','camera','copy','share-2','qr-code','flame','axe','route','lock',
];
// Original custom 24x24 medieval, tactical formation, and civilization heraldry stroke symbols
// authored to match Lucide's 1.8px round-cap geometry.
const customSymbols=[
  ['watchtower','<path d="M7 21h10" /><path d="M9 21 10 9h4l1 12" /><path d="M8 9h8V4h-2v2h-1.5V4h-1v2H10V4H8z" /><path d="M12 12v3" />'],
  ['spear','<path d="M3 21 15 9" /><path d="M21 3 13 7l4 4z" /><path d="m12.5 11.5 1.5 3" />'],
  ['javelin','<circle cx="10.5" cy="13.5" r="6" /><circle cx="10.5" cy="13.5" r="1.6" /><path d="M3 21 17 7" /><path d="M21 3l-6 2 4 4z" />'],
  ['crossbow','<path d="M4 20 20 4" /><path d="M16 4h4v4" /><path d="M8 4a9 9 0 0 1 12 12" /><path d="m8 4 3 9 9 3" />'],
  ['bodkin-arrow','<path d="M5 19 19 5" /><path d="M21 3l-5.5 1.5 4 4z" /><path d="M4 16v4h4" /><path d="M7 13v4h4" />'],
  ['spyglass','<path d="m3 19 2 2 4.5-4.5-2-2z" /><path d="m7.5 14.5 5.5-5.5 3 3-5.5 5.5" /><path d="m13 9 4-4 4 4-4 4z" />'],
  ['lance','<path d="M4 20 20 4" /><path d="m21 3-5 2 3 3z" /><path d="M15 9H7l2.5 2.2L7 13.5h5.5" />'],
  ['timber-logs','<circle cx="7" cy="17" r="3" /><path d="M7 14h10a3 3 0 0 1 0 6H7" /><circle cx="10.5" cy="11.5" r="2.8" /><path d="M10.5 8.7h8.2a2.8 2.8 0 0 1 0 5.6H16" /><circle cx="5.5" cy="11.5" r="2.5" /><path d="M5.5 9h3" />'],
  ['wagon','<path d="M4 14h15v3H4z" /><path d="M5 14V9.5a6.5 4.8 0 0 1 13 0V14" /><path d="M11.5 4.8V14" /><circle cx="7.5" cy="18.5" r="2" /><circle cx="15.5" cy="18.5" r="2" /><path d="M19 15.5h3" />'],
  ['wheelbarrow','<path d="M3 10h2.5l2.5 6h8.5l3.5-6H6.5" /><circle cx="17.5" cy="18.5" r="2.2" /><path d="M8 16v4" /><path d="M10.5 16l5 2" />'],
  ['war-horn','<path d="M3 14c1.5 3.8 5 5.5 9 4.5 3.6-.9 5.5-4.3 7.5-9.5l-4-2c-1.5 4-3 6.2-5.3 6.8-2.1.5-3.9-.3-5-2.3z" /><path d="M15.5 7 19.5 9" /><path d="M19 3.5a6 6 0 0 1 3 3.5" /><path d="M19.8 13.5a4.5 4.5 0 0 0 1.8-2" />'],
  ['cannon','<path d="m4 13 13-6 2 4.5-12.5 5.8a2.4 2.4 0 0 1-2.5-4.3z" /><circle cx="9.5" cy="17.5" r="3" /><path d="M12.5 17.5H20" /><path d="M19 6.5 21 5" />'],
  ['cauldron','<path d="M5 10h14" /><path d="M6 10v4a6 6 0 0 0 12 0v-4" /><path d="M8 19.2 6.5 21" /><path d="M16 19.2 17.5 21" /><path d="M9.5 7c0-1.4 1.2-1.8 1.2-3.2" /><path d="M14.5 7c0-1.4 1.2-1.8 1.2-3.2" />'],
  ['catapult','<path d="M3 18h18" /><circle cx="7" cy="19" r="2" /><circle cx="17" cy="19" r="2" /><path d="M7 17v-5h10v5" /><path d="m11 17-5-10" /><circle cx="5.2" cy="5.5" r="2" /><path d="M12 12v-5" />'],
  ['shrine','<path d="M5 21h14" /><path d="M7 18h10" /><path d="M8.5 18V7l3.5-4 3.5 4v11" /><path d="m12 9 1.8 2.5L12 14l-1.8-2.5z" />'],
  ['relic','<path d="M4 11h16v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M4 11 7 6h10l3 5" /><path d="M12 11v4" /><path d="M10.5 3h3" /><path d="M12 2v2" />'],
  ['arrowslits','<path d="M5 21h14" /><path d="M6 21V6h3v3h6V6h3v15" /><path d="M12 11v6" /><path d="M10.5 14h3" />'],
  ['palisade','<path d="M5 21V7l2-3 2 3v14" /><path d="M10 21V6l2-3 2 3v15" /><path d="M15 21V7l2-3 2 3v14" /><path d="M3 12h18" /><path d="M3 17h18" />'],
  ['hourglass','<path d="M6 3h12" /><path d="M6 21h12" /><path d="M7 3v3a5 5 0 0 0 5 5 5 5 0 0 0 5-5V3" /><path d="M7 21v-3a5 5 0 0 1 5-5 5 5 0 0 1 5 5v3" />'],
  ['lantern','<path d="M9 4h6" /><path d="M12 2v2" /><path d="M7 8h10l-1.5 11h-7z" /><path d="m8 8 1-4h6l1 4" /><path d="M12 12c1 1.2 1.4 2.2 0 3.5-1.4-1.3-1-2.3 0-3.5z" /><path d="M7 21h10" />'],
  ['scroll-seal','<path d="M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /><path d="M8 9h7" /><path d="M8 12.5h4.5" /><circle cx="15" cy="15.5" r="2" /><path d="M14.2 17.5 13.5 21" /><path d="M15.8 17.5 16.5 21" />'],
  ['monument','<path d="M4 21h16" /><path d="M6 18h12" /><path d="M8 18v-5a4 4 0 0 1 8 0v5" /><path d="M12 3v6" /><path d="M10 6h4" />'],
  ['farm-plot','<rect x="3" y="10" width="18" height="10" rx="1" /><path d="M7 10v10" /><path d="M12 10v10" /><path d="M17 10v10" /><path d="M12 10V4" /><path d="m9 6 3-2 3 2" />'],
  ['horseshoe','<path d="M6 5v7a6 6 0 0 0 12 0V5" /><path d="M4 5h4" /><path d="M16 5h4" /><circle cx="7.5" cy="11" r=".5" /><circle cx="16.5" cy="11" r=".5" /><circle cx="12" cy="17.5" r=".5" />'],
  ['bastion','<path d="M3 20h18" /><path d="M4 20V8h3v3h3V8h4v3h3V8h3v12" /><path d="M4 15h16" />'],
  ['formation-square','<rect x="4" y="4" width="4" height="4" rx=".8" /><rect x="10" y="4" width="4" height="4" rx=".8" /><rect x="16" y="4" width="4" height="4" rx=".8" /><rect x="4" y="10" width="4" height="4" rx=".8" /><rect x="10" y="10" width="4" height="4" rx=".8" /><rect x="16" y="10" width="4" height="4" rx=".8" /><rect x="4" y="16" width="4" height="4" rx=".8" /><rect x="10" y="16" width="4" height="4" rx=".8" /><rect x="16" y="16" width="4" height="4" rx=".8" />'],
  ['formation-line','<rect x="3" y="9" width="4" height="6" rx=".8" /><rect x="10" y="9" width="4" height="6" rx=".8" /><rect x="17" y="9" width="4" height="6" rx=".8" /><path d="M2 5h20" /><path d="M2 19h20" />'],
  ['formation-column','<rect x="9" y="3" width="6" height="4" rx=".8" /><rect x="9" y="10" width="6" height="4" rx=".8" /><rect x="9" y="17" width="6" height="4" rx=".8" /><path d="M5 2v20" /><path d="M19 2v20" />'],
  ['crest-alder','<path d="M12 22s7-3.5 7-9.5V6l-7-3-7 3v6.5C5 18.5 12 22 12 22z" /><path d="M8.5 10.5 10 8l2 2 2-2 1.5 2.5" /><path d="M9 14.5h6" /><path d="M12 10.5v6.5" />'],
  ['crest-sun','<path d="M12 22c4.5-2.2 7.5-5.8 7.5-10.2C19.5 7.4 16 4 12 2.5 8 4 4.5 7.4 4.5 11.8 4.5 16.2 7.5 19.8 12 22z" /><path d="M12 6.8v4.8" /><path d="M9.6 9.2h4.8" /><path d="m10.3 7.5 3.4 3.4" /><path d="m13.7 7.5-3.4 3.4" /><path d="M8.5 14.2a4.3 4.3 0 0 0 7 0" />'],
  ['crest-raven','<path d="M12 21V5" /><path d="M12 4c-2.5 2-6 3-9 2 1 4 4 7 9 8 5-1 8-4 9-8-3 1-6.5 0-9-2z" /><path d="M6.5 10.5 12 12l5.5-1.5" />'],
  ['crest-iron','<path d="M3 19h18" /><path d="M6 19v-3h12v3" /><path d="M8 16v-3l-4-2h16l-4 2v3" /><path d="m5 11 4-6 3 4 3-4 4 6" />'],
  ['crest-jade','<path d="M4 20h16" /><path d="M7 20v-5h10v5" /><path d="M4 15c3-.5 5-2 8-4 3 2 5 3.5 8 4" /><path d="M6 10c2.5-.5 4-1.5 6-3.5 2 2 3.5 3 6 3.5" /><path d="M12 3v3.5" />'],
  ['masonry','<path d="M3 16h8v5H3zM11 16h10v5H11M6 11h9v5H6" /><path d="m13 4 2-2 6 6-2 2zM16 7l-5 5" />'],
  ['shelter-entry','<path d="M9 9V6l6-3 6 3v15H9v-4M13 21v-4m4 4V9h-4v1M3 13h10m-3-3 3 3-3 3" />'],
];
const get=async url=>{const r=await fetch(url,{signal:AbortSignal.timeout(30000)});assert.ok(r.ok,url+' '+r.status);return Buffer.from(await r.arrayBuffer());};
const packedFile=path.join(root,'.tools/lucide-static-'+version+'.tgz');fs.mkdirSync(path.dirname(packedFile),{recursive:true});let packed=fs.existsSync(packedFile)?fs.readFileSync(packedFile):await get('https://registry.npmjs.org/lucide-static/-/lucide-static-'+version+'.tgz');
assert.equal(createHash('sha512').update(packed).digest('base64'),integrity);fs.writeFileSync(packedFile,packed);
const tar=gunzipSync(packed),files=new Map();for(let at=0;at+512<tar.length;){const name=tar.subarray(at,at+100).toString().replace(/\0.*$/s,''),size=parseInt(tar.subarray(at+124,at+136).toString().replace(/\0.*$/s,'').trim(),8)||0;if(!name)break;if(name==='package/LICENSE'||/^package\/icons\/[^/]+\.svg$/.test(name))files.set(name,tar.subarray(at+512,at+512+size).toString());at+=512+Math.ceil(size/512)*512;}
const inner=source=>{assert.ok(!/<(?:script|foreignObject|image|style|use)\b|\bon\w+=|javascript:|url\(/i.test(source));return source.slice(source.indexOf('>',source.indexOf('<svg'))+1,source.lastIndexOf('</svg>')).trim();};
const symbols=names.map(name=>{const source=files.get('package/icons/'+name+'.svg');assert.ok(source,'Missing Lucide '+name);return `<symbol id="icon-${name}" viewBox="0 0 24 24">${inner(source)}</symbol>`;});
const target=path.join(root,'src/ui-art');
const existingSvg=fs.existsSync(path.join(target,'icons.svg'))?fs.readFileSync(path.join(target,'icons.svg'),'utf8'):'';
const existingManifest=fs.existsSync(path.join(target,'icon-manifest.json'))?JSON.parse(fs.readFileSync(path.join(target,'icon-manifest.json'),'utf8')):null;
const game=[{name:'siege-ram',path:'skoll/siege-ram.svg',author:'Skoll'},{name:'trebuchet',path:'delapouite/trebuchet.svg',author:'Delapouite'}];
for(const item of game){
  item.source='https://game-icons.net/1x1/'+item.path.replace(/\.svg$/,'.html');
  const cachedMatch=existingSvg.match(new RegExp(`<symbol id="icon-${item.name}"[^>]*>[\\s\\S]*?</symbol>`));
  const cachedMeta=existingManifest?.gameIcons?.icons?.find(i=>i.name===item.name);
  if(cachedMatch&&cachedMeta?.sha256){
    item.sha256=cachedMeta.sha256;
    symbols.push(cachedMatch[0]);
  }else{
    const source=(await get('https://raw.githubusercontent.com/game-icons/icons/'+gameCommit+'/'+item.path)).toString();
    item.sha256=createHash('sha256').update(source).digest('hex');
    const body=inner(source).replace(/<path\s+d="M0 0h512v512H0z"\s*\/>/,'').replaceAll('fill="#fff"','fill="currentColor"');
    symbols.push(`<symbol id="icon-${item.name}" viewBox="0 0 512 512" fill="currentColor" stroke="none">${body}</symbol>`);
  }
}
for(const [name,body]of customSymbols){assert.ok(!/<(?:script|foreignObject|image|style|use)\b|\bon\w+=|javascript:|url\(/i.test(body));symbols.push(`<symbol id="icon-${name}" viewBox="0 0 24 24">${body}</symbol>`);}
const atlasPath=path.join(target,'medieval-icons-atlas.webp');
const atlasBytes=fs.existsSync(atlasPath)?fs.readFileSync(atlasPath):null;
const paintedAtlas=atlasBytes?{file:'medieval-icons-atlas.webp',grid:'8x14',cols:8,rows:14,tiles:112,width:1024,height:1792,bytes:atlasBytes.length,sha256:createHash('sha256').update(atlasBytes).digest('hex'),license:'Original project artwork (Crowns of the Frontier)'}:null;
const unitLinePath=path.join(target,'unit-line-atlas.webp');
const unitLineBytes=fs.existsSync(unitLinePath)?fs.readFileSync(unitLinePath):null;
const unitLineAtlas=unitLineBytes?{file:'unit-line-atlas.webp',grid:'4x3',cols:4,rows:3,tiles:12,width:512,height:384,bytes:unitLineBytes.length,sha256:createHash('sha256').update(unitLineBytes).digest('hex'),license:'Original project artwork (Crowns of the Frontier)'}:null;
const license=files.get('package/LICENSE'),credits=license+'\n\nSiege ram: Skoll; trebuchet: Delapouite. Game-icons.net, Creative Commons Attribution 3.0.\nhttps://creativecommons.org/licenses/by/3.0/\nChanges: scaled and recolored for the game interface.\n'+game.map(i=>i.source).join('\n')+'\n\nCustom medieval, formation, and faction heraldry stroke symbols, painted medieval-icons-atlas.webp, unit-line-atlas.webp, unit-line-silhouettes.svg, and royal heraldic app icon: Original artwork for Crowns of the Frontier.\n';
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),svg=`<svg xmlns="http://www.w3.org/2000/svg"><metadata>${escape(credits)}</metadata>${symbols.join('')}</svg>\n`;fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(target,'icons.svg'),svg);
const allIconIds=[...names,...game.map(i=>i.name),...customSymbols.map(([n])=>n)];
fs.writeFileSync(path.join(target,'icon-manifest.json'),JSON.stringify({lucide:{version,integrity,license:'ISC',source:'https://lucide.dev'},gameIcons:{commit:gameCommit,license:'CC BY 3.0',icons:game},customSymbols:customSymbols.map(([n])=>n),...(paintedAtlas?{paintedAtlas}:{}),...(unitLineAtlas?{unitLineAtlas}:{}),icons:allIconIds,spriteSHA256:createHash('sha256').update(svg).digest('hex')},null,2)+'\n');fs.writeFileSync(path.join(root,'public/ICON_LICENSES.txt'),credits);

// Sculpted faceted royal heraldic app / PWA icon (pure original vector geometry — crisp from 16px favicon to 512px splash, compact PNG compression).
const appIconSvg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192">
  <metadata>Original royal heraldic emblem for Crowns of the Frontier.</metadata>
  <g id="icon-bg">
    <rect width="192" height="192" rx="38" fill="#0d2019"/>
    <rect x="6" y="6" width="180" height="180" rx="33" fill="#132c23"/>
    <polygon points="96,15 154,38 177,96 154,154 96,177 38,154 15,96 38,38" fill="#18372c"/>
    <rect x="13" y="13" width="166" height="166" rx="27" fill="none" stroke="#cfa44f" stroke-width="2.2" stroke-opacity=".62"/>
    <rect x="18" y="18" width="156" height="156" rx="23" fill="none" stroke="#f6e09e" stroke-width="1" stroke-opacity=".28"/>
    <circle cx="29" cy="29" r="2.6" fill="#dfb965" fill-opacity=".75"/>
    <circle cx="163" cy="29" r="2.6" fill="#dfb965" fill-opacity=".75"/>
    <circle cx="29" cy="163" r="2.6" fill="#dfb965" fill-opacity=".75"/>
    <circle cx="163" cy="163" r="2.6" fill="#dfb965" fill-opacity=".75"/>
  </g>
  <g id="icon-emblem" transform="translate(96 100) scale(0.91) translate(-96 -96)">
    <g id="crossed-swords">
      <polygon points="34,40 48,44 140,136 135,141" fill="#e2eaec"/>
      <polygon points="34,40 135,141 130,146 39,53" fill="#7c8e96"/>
      <polygon points="124,149 148,125 152,129 128,153" fill="#e6c36c"/>
      <polygon points="137,143 142,138 152,148 147,153" fill="#5e3a1c"/>
      <circle cx="153" cy="154" r="5.2" fill="#e9c66c" stroke="#5b3e0f" stroke-width="1.4"/>
      <polygon points="158,40 144,44 52,136 57,141" fill="#c7d3d8"/>
      <polygon points="158,40 57,141 62,146 153,53" fill="#64757d"/>
      <polygon points="68,149 44,125 40,129 64,153" fill="#cca348"/>
      <polygon points="55,143 50,138 40,148 45,153" fill="#4c2e15"/>
      <circle cx="39" cy="154" r="5.2" fill="#d1a64a" stroke="#5b3e0f" stroke-width="1.4"/>
    </g>
    <path d="M42 62 L96 54 L150 62 L147 112 C145 140 122 158 96 170 C70 158 47 140 45 112 Z" fill="#06100c" fill-opacity=".62"/>
    <path d="M41 58 L96 50 L96 165 C69 153 46 134 44 107 Z" fill="#f3d88c"/>
    <path d="M151 58 L96 50 L96 165 C123 153 146 134 148 107 Z" fill="#b78529"/>
    <path d="M41 58 L96 50 L151 58 L148 107 C146 134 123 153 96 165 C69 153 46 134 44 107 Z" fill="none" stroke="#472f09" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M49 65 L96 58 L96 156 C74 146 54 129 52 106 Z" fill="#194536"/>
    <path d="M143 65 L96 58 L96 156 C118 146 138 129 140 106 Z" fill="#102e23"/>
    <path d="M49 65 L96 58 L143 65 L140 106 C138 129 118 146 96 156 C74 146 54 129 52 106 Z" fill="none" stroke="#fae7ae" stroke-opacity=".42" stroke-width="1.1"/>
    <g id="citadel-keep">
      <path d="M62 84h6v5h5v-5h6v9H62z" fill="#f2d381"/>
      <rect x="62" y="93" width="17" height="36" fill="#ecc970"/>
      <rect x="62" y="91" width="17" height="3.2" fill="#fff0c4"/>
      <rect x="62" y="94.2" width="17" height="2" fill="#7c5616" fill-opacity=".55"/>
      <path d="M113 84h6v5h5v-5h6v9h-17z" fill="#b8862a"/>
      <rect x="113" y="93" width="17" height="36" fill="#ae7d25"/>
      <rect x="113" y="91" width="17" height="3.2" fill="#ddb457"/>
      <rect x="113" y="94.2" width="17" height="2" fill="#5e3f0e" fill-opacity=".6"/>
      <path d="M79 69h7v6h5.5v-6H96v11H79z" fill="#fae7b0"/>
      <path d="M96 69h4.5v6H106v-6h7v11H96z" fill="#cf9c3c"/>
      <rect x="79" y="80" width="17" height="58" fill="#f6dc93"/>
      <rect x="96" y="80" width="17" height="58" fill="#c99536"/>
      <rect x="79" y="78" width="17" height="3.6" fill="#fff3cf"/>
      <rect x="96" y="78" width="17" height="3.6" fill="#e2ba60"/>
      <rect x="79" y="81.6" width="34" height="2.4" fill="#6f4b12" fill-opacity=".55"/>
      <polygon points="62,127 96,127 96,142 74,138" fill="#e4be64"/>
      <polygon points="96,127 130,127 118,138 96,142" fill="#9f701f"/>
      <rect x="69" y="100" width="4" height="14" rx="2" fill="#0b1a14"/>
      <rect x="119" y="100" width="4" height="14" rx="2" fill="#091510"/>
      <rect x="93.5" y="87" width="5" height="13" rx="2.5" fill="#0b1a14"/>
      <path d="M84 139v-18a12 12 0 0 1 24 0v18z" fill="#0a1712" stroke="#6c4a12" stroke-width="2"/>
      <path d="M89.5 112v26M96 109v29M102.5 112v26M85 121h22M85 129h22" stroke="#b99242" stroke-width="1.3" stroke-opacity=".68"/>
      <path d="M62 84h6v5h5v-5h6V69h7v6h5.5v-6h9v6H106v-6h7v15h6v5h5v-5h6v43l-12 11-22 4-22-4-12-11z" fill="none" stroke="#472f09" stroke-width="1.5" stroke-linejoin="round"/>
    </g>
    <g id="sovereign-crown">
      <polygon points="75,44 82,25 96,38 110,25 117,44" fill="#825a16"/>
      <polygon points="66,46 61,27 79,37 96,19 96,46" fill="#fbe8b2"/>
      <polygon points="126,46 131,27 113,37 96,19 96,46" fill="#d09d3b"/>
      <rect x="66" y="42" width="30" height="9" rx="1.5" fill="#f3d47f"/>
      <rect x="96" y="42" width="30" height="9" rx="1.5" fill="#c28e2f"/>
      <path d="M66 51V46L61 27l18 10L96 19l17 18 18-10-5 19v5z" fill="none" stroke="#472f09" stroke-width="1.6" stroke-linejoin="round"/>
      <circle cx="61" cy="26" r="3.2" fill="#fff2c8" stroke="#5b3e0f" stroke-width="1"/>
      <circle cx="96" cy="18" r="3.9" fill="#fff4d2" stroke="#5b3e0f" stroke-width="1"/>
      <circle cx="131" cy="26" r="3.2" fill="#e5bf65" stroke="#5b3e0f" stroke-width="1"/>
      <polygon points="96,42.8 99.6,46.5 96,50.2 92.4,46.5" fill="#cf3038"/>
      <circle cx="95.1" cy="45.6" r="1.1" fill="#ff9ea2"/>
      <circle cx="79" cy="46.5" r="2.6" fill="#32b583"/>
      <circle cx="78.2" cy="45.8" r=".8" fill="#aff7dc"/>
      <circle cx="113" cy="46.5" r="2.6" fill="#27966b"/>
      <circle cx="112.2" cy="45.8" r=".8" fill="#9deed0"/>
    </g>
  </g>
</svg>
`;
fs.writeFileSync(path.join(root,'public/icon.svg'),appIconSvg);
console.log(JSON.stringify({passed:true,icons:allIconIds.length,spriteBytes:Buffer.byteLength(svg),paintedAtlasBytes:paintedAtlas?.bytes||0,unitLineAtlasBytes:unitLineAtlas?.bytes||0,runtimeDependenciesAdded:0}));
