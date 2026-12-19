import {difficultyLabel} from './ui-format.js';
import {uiIcon} from './ui-icons.js';
import {AGES,MAPS,FACTIONS,DIFFICULTIES,formatTime} from './data.js';
import {AI_HEALTH_LEVELS,BATTLE_SIZES,POPULATION_LIMITS,VICTORY_RULES,CUSTOM_HOLD_VICTORY_SECONDS,PLAYER_COLORS,normalizeBattle} from './custom-battle.js';
import {AI_PACES} from './allied-ai.js';
import {AI_PERSONALITIES} from './ai-personalities.js';
import {customMapPreviewMarkup,updateCustomMapPreview} from './custom-map-preview.js';
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const options=(entries,current)=>entries.map(([value,label])=>`<option value="${value}" ${String(current)===String(value)?'selected':''}>${esc(label)}</option>`).join('');
const color=slotNumber=>'#'+PLAYER_COLORS[slotNumber-1].toString(16).padStart(6,'0');

export function customBattleMarkup(draft){
  const playerSlot=draft.spectator||Number(draft.playerSlot)===0?0:Number(draft.playerSlot)||1;
  const spectator=playerSlot===0;
  const roleOptions=draft.slots.map((slot,index)=>({slot,number:slot.slotNumber||index+1})).filter(({slot})=>slot.enabled!==false).map(({slot,number})=>[number,`Slot ${number}: ${slot.name||`Kingdom ${number}`} · Team ${slot.team}`]);
  roleOptions.push([0,'Spectator']);
  const popDesc={40:' · tiny armies',60:' · small armies',80:' · default',120:' · large armies',160:' · huge armies'};
  return `<div class="eyebrow">BATTLE SETUP</div><h2>Custom battle</h2><p class="modal-intro">Choose your kingdom, allies and opponents. Play against AI, watch an AI battle, or host a room for friends.</p><div class="battle-presets" aria-label="Quick team presets">${[['1v1','1 vs 1'],['2v2','2 vs 2'],['3v3','3 vs 3'],['4v4','4 vs 4'],['1v3','1 vs 3'],['ffa4','4-way free-for-all'],['ffa8','8-way free-for-all']].map(([id,label])=>`<button data-battle-preset="${id}">${label}</button>`).join('')}</div><div class="battle-setup-layout"><section class="battle-map-controls"><div class="setup-grid"><div><label class="field-label" for="custom-map">BATTLEFIELD</label><select id="custom-map">${options(Object.entries(MAPS).map(([id,data])=>[id,data.name]),draft.map)}</select></div><div><label class="field-label" for="custom-size">MAP SIZE</label><select id="custom-size">${options(Object.entries(BATTLE_SIZES).map(([id,data])=>[id,`${data.name} · ${data.desc}`]),draft.mapSize)}</select></div><div><label class="field-label" for="custom-seed">WORLD SEED</label><div style="display:flex;gap:6px;align-items:stretch"><input id="custom-seed" type="number" min="1" max="999999999" value="${draft.seed}" style="flex:1;min-width:0"><button type="button" class="secondary" data-random-seed="1" title="Generate a new random map seed" aria-label="Randomize world seed">↻</button></div></div></div></section>${customMapPreviewMarkup()}<section class="battle-settings"><div class="setup-grid"><div><label class="field-label" for="custom-age">STARTING AGE</label><select id="custom-age">${options(AGES.map((name,i)=>[i,name]),draft.startAge)}</select></div><div><label class="field-label" for="custom-resources">STARTING RESOURCES</label><select id="custom-resources">${options([['standard','Standard'],['rich','Abundant']],draft.resourceLevel)}</select></div><div><label class="field-label" for="custom-population">POPULATION PER KINGDOM</label><select id="custom-population" aria-describedby="custom-population-help">${options(POPULATION_LIMITS.map(limit=>[limit,`${limit}${popDesc[limit]||''}`]),draft.populationLimit??80)}</select><p id="custom-population-help" class="tree-note">Includes villagers, troops, and ships. Lower limits keep battles compact; higher limits allow larger armies.</p></div></div><label class="field-label" for="custom-player-slot">YOUR ROLE</label><select id="custom-player-slot">${options(roleOptions,playerSlot)}</select><p class="tree-note">Choose a kingdom to command, or select <strong>Spectator</strong> to watch. In a hosted room, friends join Human slots.</p><label class="field-label" for="custom-pace">AI BATTLE PACE</label><select id="custom-pace">${options(Object.entries(AI_PACES).map(([id,data])=>[id,data.name]),draft.aiPace||'balanced')}</select><p id="battle-pace-note" class="tree-note">Controls how early AI kingdoms launch major attacks. AI allies send reinforcements when a teammate’s base comes under attack.</p><label class="field-label" for="custom-victory">VICTORY CONDITION</label><select id="custom-victory">${options(Object.entries(VICTORY_RULES).map(([id,data])=>[id,data.name]),draft.victory)}</select><p id="battle-rule" class="tree-note"></p><label class="toggle"><input type="checkbox" id="custom-vision" ${draft.shareVision?'checked':''}> Share vision with allies</label><label class="toggle"><input type="checkbox" id="custom-remnants" ${draft.revealRemnants?'checked':''}> Reveal the final few enemy buildings after their capital falls</label></section></div><div class="battle-slots" aria-label="Kingdom slots">${draft.slots.map((slot,i)=>{const slotNumber=slot.slotNumber||i+1,selected=playerSlot===slotNumber,human=selected||slot.controller==='human';return `<section class="battle-slot ${slot.enabled===false?'closed':''} ${selected?'player-slot':''}" data-slot="${i}"><button type="button" class="battle-slot-number ${selected?'selected':''}" data-play-slot="${slotNumber}" aria-label="Play as kingdom slot ${slotNumber}" aria-pressed="${selected}" style="--army-color:${color(slotNumber)}" ${slot.enabled===false?'disabled':''}>${slotNumber}</button><div><label for="custom-name-${i}">KINGDOM</label><input id="custom-name-${i}" maxlength="24" value="${esc(slot.name)}" ${slot.enabled===false?'disabled':''}></div><div><label for="custom-type-${i}">CONTROL</label>${selected?'<span class="battle-human">You · Playing</span>':`<select id="custom-type-${i}">${options([['ai','AI commander'],['human','Human (multiplayer)'],['closed','Closed']],slot.enabled===false?'closed':human?'human':'ai')}</select>`}</div><div><label for="custom-faction-${i}">CIVILIZATION</label><select id="custom-faction-${i}" ${slot.enabled===false?'disabled':''}>${options(Object.entries(FACTIONS).map(([id,data])=>[id,data.name]),slot.faction)}</select></div><div><label for="custom-team-${i}">TEAM</label><select id="custom-team-${i}" ${slot.enabled===false?'disabled':''}>${options(Array.from({length:8},(_,n)=>[n+1,`Team ${n+1}`]),slot.team)}</select></div><div><label for="custom-difficulty-${i}">AI DIFFICULTY</label><select id="custom-difficulty-${i}" ${slot.enabled===false||human?'disabled':''}>${options(Object.entries(DIFFICULTIES).map(([id,data])=>[id,difficultyLabel(id,data.name)]),slot.difficulty)}</select><label for="custom-ai-health-${i}">AI HEALTH</label><select id="custom-ai-health-${i}" title="Maximum health of this AI kingdom's units and buildings" ${slot.enabled===false||human?'disabled':''}>${options(AI_HEALTH_LEVELS.map(level=>[level,level===100?'100% Standard':level+'%']),slot.aiHealth??100)}</select><label for="custom-personality-${i}">AI STYLE</label><select id="custom-personality-${i}" title="Tactical commander personality" ${slot.enabled===false||human?'disabled':''}>${options(Object.values(AI_PERSONALITIES).map(p=>[p.id,p.name]),slot.aiPersonality||'balanced')}</select></div></section>`;}).join('')}</div><p class="custom-validation" role="status"></p><div class="custom-launch"><button class="primary full" data-action="custom-start">${spectator?'Watch AI battle':'Play against AI'} ${uiIcon(spectator?'eye':'play')}</button><button class="secondary full" data-action="custom-host">${spectator?'Host as spectator':'Host multiplayer'}</button><small id="custom-network-note">Solo uses AI for the other kingdoms. Multiplayer friends join Human slots.</small></div>`;
}

export function readBattleSetup(root=document){
  const get=id=>root.querySelector('#'+id),playerSlot=Number(get('custom-player-slot').value),spectator=playerSlot===0;
  const slots=Array.from({length:8},(_,i)=>{const type=get(`custom-type-${i}`),selected=!spectator&&playerSlot===i+1;return {name:get(`custom-name-${i}`).value,enabled:selected||type?.value!=='closed',controller:selected||type?.value==='human'?'human':'ai',faction:get(`custom-faction-${i}`).value,team:Number(get(`custom-team-${i}`).value),difficulty:get(`custom-difficulty-${i}`).value,aiHealth:Number(get(`custom-ai-health-${i}`)?.value??100),aiPersonality:get(`custom-personality-${i}`)?.value||'balanced'};});
  return {mode:'custom',slots,playerSlot,spectator,aiPace:get('custom-pace').value,map:get('custom-map').value,mapSize:get('custom-size').value,startAge:Number(get('custom-age').value),resourceLevel:get('custom-resources').value,populationLimit:Number(get('custom-population').value),seed:Math.max(1,Math.min(999999999,Math.abs(Number(get('custom-seed').value))||2026)),victory:get('custom-victory').value,shareVision:get('custom-vision').checked,revealRemnants:get('custom-remnants').checked};
}

export function updateBattlePreview(root=document){
  const draft=readBattleSetup(root);
  root.querySelectorAll('.battle-slot').forEach((row,i)=>{const active=draft.slots[i].enabled;row.classList.toggle('closed',!active);row.classList.toggle('player-slot',draft.playerSlot===i+1);row.querySelectorAll('input,select').forEach(input=>{if(!input.id.includes('-type-'))input.disabled=!active||(input.id.includes('-difficulty-')||input.id.includes('-ai-health-')||input.id.includes('-personality-'))&&draft.slots[i].controller==='human';});});
  const warning=root.querySelector('.custom-validation'),launch=root.querySelector('[data-action=custom-start]'),host=root.querySelector('[data-action=custom-host]'),networkNote=root.querySelector('#custom-network-note');
  launch.innerHTML=`${draft.spectator?'Watch AI battle':'Play against AI'} ${uiIcon(draft.spectator?'eye':'play')}`;
  host.disabled=false;host.textContent=draft.spectator?'Host as spectator':'Host multiplayer';
  const humanSlots=draft.slots.filter((slot,i)=>slot.enabled&&slot.controller==='human'&&i+1!==draft.playerSlot).length;
  networkNote.textContent=humanSlots?`${humanSlots} Human ${humanSlots===1?'slot':'slots'} for friends when hosting.`:'Hosting opens one kingdom for a friend.';
  let battle;
  try{
    battle=normalizeBattle(draft);
    if(draft.startAge!==battle.startAge){
      draft.startAge=battle.startAge;
      root.querySelector('#custom-age').value=String(battle.startAge);
    }
    launch.disabled=false;
    warning.textContent=draft.spectator?'Watch a solo AI battle or create a multiplayer room as its spectator host.':'Matching team numbers are allies. Different team numbers are enemies.'+(draft.map==='coast'?' Naval maps support harbors, fleets, and coastal landings.':'');
    root.querySelector('#battle-summary').textContent=`${battle.slots.length} kingdoms · ${new Set(battle.slots.map(slot=>slot.team)).size} teams · ${BATTLE_SIZES[battle.mapSize].name}`;
  }catch(error){
    launch.disabled=true;
    host.disabled=true;
    warning.textContent=error.message;
    root.querySelector('#battle-summary').textContent='Add an opposing team to begin.';
  }
  root.querySelector('#battle-rule').textContent=VICTORY_RULES[draft.victory]?.desc??'';
  updateCustomMapPreview(root,draft,battle);
  return draft;
}

export function battleObjectiveMarkup(sim){
  const spectator=sim.options.spectator;
  const victory=sim.options.victory;
  let tracker='';
  if(victory==='regicide'&&!spectator){
    const king=sim.owned(0,'unit','king')[0];
    tracker=`<div class="objective-progress"><span>YOUR SOVEREIGN</span><strong>${king?`${Math.ceil(king.hp)} HP · Keep safe`:'Fallen'}</strong></div>`;
  }else if(victory==='relic'){
    const team=sim.players[0]?.team;
    const byTeam=new Map();
    for(const b of sim.candidatesFor('building'))if(b.hp>0&&b.type==='monastery'&&b.progress>=1&&b.relics>0){
      const t=sim.players[b.owner]?.team;
      if(t!=null)byTeam.set(t,(byTeam.get(t)||0)+b.relics);
    }
    const hold=sim.customRelicHold;
    const timer=hold?.team!=null?`<div class="objective-progress"><span>${!spectator&&hold.team===team?'RELIC VICTORY IN':`TEAM ${hold.team} RELIC VICTORY IN`}</span><strong>${formatTime(Math.max(0,Math.ceil(CUSTOM_HOLD_VICTORY_SECONDS-(hold.seconds||0))))}</strong></div>`:'';
    const goal=sim.customRelicGoal;
    if(spectator){
      const top=[...byTeam.entries()].sort((a,b)=>b[1]-a[1])[0];
      const progress=goal>0?(top?`Team ${top[0]}: ${top[1]} / ${goal}`:`0 / ${goal} enshrined`):'No relics on this battlefield';
      tracker=`<div class="objective-progress"><span>SACRED RELICS</span><strong>${progress}</strong></div>${timer}`;
    }else{
      const allyRelics=byTeam.get(team)||0;
      const progress=goal>0?`${allyRelics} / ${goal} enshrined`:'No relics on this battlefield';
      tracker=`<div class="objective-progress"><span>ALLIANCE RELICS</span><strong>${progress}</strong></div>${timer}`;
    }
  }else if(victory==='shrine'){
    const team=sim.players[0]?.team;
    const shrines=sim.candidatesFor('shrine').filter(s=>s.hp>0);
    const hold=sim.customShrineHold;
    const icons=shrines.map(s=>`<span class="${!spectator&&s.owner>=0&&sim.players[s.owner]?.team===team?'owned':s.owner>=0?'rival':''}">${uiIcon('shrine')}</span>`).join('');
    const controlledCount=spectator?shrines.filter(s=>s.owner>=0).length:shrines.filter(s=>s.owner>=0&&sim.players[s.owner]?.team===team).length;
    const label=hold?.team!=null?`${!spectator&&hold.team===team?'Held':'Team '+hold.team} · ${formatTime(Math.max(0,Math.ceil(CUSTOM_HOLD_VICTORY_SECONDS-(hold.seconds||0))))} left`:`${controlledCount} / ${shrines.length} ${spectator?'claimed':'shrines'}`;
    tracker=`<div class="shrine-status">${icons}<strong>${label}</strong></div>`;
  }
  const hasHumans=sim.players.some(p=>p.controller==='human');
  const specNote=hasHumans?'Observing the match. Select a kingdom to move the camera; the battle continues until one team remains.':'Every kingdom is AI controlled. Select a kingdom to move the camera; the battle continues until one team remains.';
  return `<div class="objective-eyebrow">${spectator?'SPECTATOR':'CUSTOM BATTLE'}<span>${sim.players.length} KINGDOMS</span></div><h3>${spectator?'Battlefield observer':'War of the kingdoms'}</h3><details class="battle-rules"><summary>${VICTORY_RULES[victory].name}</summary><p>${VICTORY_RULES[victory].desc}</p></details>${tracker}${spectator?`<p class="battle-spectating">${specNote}</p>`:sim.players[0].defeated?'<p class="battle-spectating">Your kingdom is eliminated. Watch your allies fight for the team victory.</p>':''}<div class="battle-roster">${sim.players.map((player,i)=>`<button data-focus-kingdom="${i}" title="Locate ${esc(player.name)}" class="${player.defeated?'defeated':''}"><i style="background:#${player.color.toString(16).padStart(6,'0')}"></i><span><strong>${esc(player.name)}</strong><small>Team ${player.team} · ${spectator?(player.controller==='human'?'Human':'AI'):i===0?'You':sim.allied(0,i)?'Ally':'Enemy'}</small></span><em>${player.defeated?'Eliminated':player.controller==='human'?'Human':DIFFICULTIES[player.difficulty].name}</em></button>`).join('')}</div>`;
}

export function battleResultMarkup(sim){
  if(sim.options.mode!=='custom')return '';
  const players=sim.players||[];
  const maxGathered=Math.max(1,...players.map(p=>p.battleStats?.gathered||0));
  const maxKills=Math.max(1,...players.map(p=>p.battleStats?.kills||0));
  const tableRows=players.map(player=>`<tr><th>${esc(player.name)}</th><td>${player.team}</td><td>${player.battleStats.kills}</td><td>${Math.floor(player.battleStats.gathered)}</td></tr>`).join('');
  const cards=players.map((player,i)=>{
    const s=player.battleStats||{};
    const kd=s.lost>0?(s.kills/s.lost).toFixed(1):s.kills;
    const isTopGather=s.gathered===maxGathered&&maxGathered>0;
    const isTopKills=s.kills===maxKills&&maxKills>0;
    const colorHex='#'+(player.color?player.color.toString(16).padStart(6,'0'):PLAYER_COLORS[i]?.toString(16).padStart(6,'0')||'c5ae76');
    const badge=isTopKills?`<span class="analytics-badge badge-warlord">${uiIcon('swords')} Top Kills</span>`:isTopGather?`<span class="analytics-badge badge-economy">${uiIcon('wheat')} Economy Leader</span>`:!player.defeated?`<span class="analytics-badge badge-survivor">${uiIcon('shield-check')} Survivor</span>`:'';
    const gatherPct=Math.round((s.gathered/maxGathered)*100);
    const killPct=Math.round((s.kills/maxKills)*100);
    return `<article class="analytics-card ${player.defeated?'defeated':''}">
      <div class="analytics-card-header">
        <i class="analytics-dot" style="background:${colorHex}"></i>
        <strong>${esc(player.name)}</strong>
        <span class="analytics-team">Team ${player.team}</span>
        ${badge}
      </div>
      <div class="analytics-bars">
        <div class="analytics-bar-row">
          <small>Gathered (${Math.floor(s.gathered)})</small>
          <div class="analytics-bar-track"><div class="analytics-bar-fill gold-bar" style="width:${gatherPct}%"></div></div>
        </div>
        <div class="analytics-bar-row">
          <small>Kills (${s.kills} · KD ${kd})</small>
          <div class="analytics-bar-track"><div class="analytics-bar-fill red-bar" style="width:${killPct}%"></div></div>
        </div>
      </div>
    </article>`;
  }).join('');
  return `<div class="battle-result-table"><table><caption>Kingdom results</caption><thead><tr><th>Kingdom</th><th>Team</th><th>Kills</th><th>Gathered</th></tr></thead><tbody>${tableRows}</tbody></table></div><div class="battle-analytics-panel"><div class="analytics-heading"><span>BATTLE SUMMARY</span></div><div class="analytics-grid">${cards}</div></div>`;
}

export function roomLobbyMarkup(room){
  const isCustom=room.options.mode==='custom',watcher=room.options.hostSpectator&&room.players.find(player=>player.side===room.slots.length);
  const intro=room.nearby?(isCustom?'Friends join Human slots via Nearby invite, choose an available slot, and mark themselves ready. AI kingdoms are ready automatically.':'The host starts once both commanders join over Nearby.'):(`Share the room code. ${isCustom?'Friends join Human slots, choose an available slot, and mark themselves ready. AI kingdoms are ready automatically.':'The host starts once both commanders join.'}`);
  return `<h2>${isCustom?'Custom battle lobby':'Multiplayer lobby'}</h2><p class="modal-intro">${intro}</p><div class="room-code" id="room-code">${room.code}</div>${isCustom?`${watcher?`<p class="settings-note"><strong>${esc(watcher.name)}</strong> · Spectator host</p>`: ''}<div class="room-grid">${room.slots.map(slot=>{const participant=room.players.find(player=>player.side===slot.side);const badgeCls=slot.controller==='ai'?'is-ai':participant?.ready?'is-ready':participant?'is-waiting':'is-open';return `<article class="lobby-card ${badgeCls}"><strong>${slot.slotNumber}. ${esc(participant?.name||slot.name)}</strong><small>Team ${slot.team} · ${esc(FACTIONS[slot.faction].name)}</small><span class="ready-pill ${badgeCls}">${slot.controller==='ai'?`AI · ${DIFFICULTIES[slot.difficulty].name} · ${slot.aiHealth??100}% HP`:participant?`${participant.connected?'Connected':'Disconnected'} · ${participant.ready?'Ready':'Not ready'}`:'Open Human slot'}</span>${room.host&&slot.controller==='ai'?`<label for="lobby-ai-health-${slot.slotNumber}">AI health</label><select id="lobby-ai-health-${slot.slotNumber}" data-ai-health-slot="${slot.slotNumber}" aria-label="AI health for ${esc(slot.name)}">${options(AI_HEALTH_LEVELS.map(level=>[level,level+'%']),slot.aiHealth??100)}</select>`: ''}</article>`;}).join('')}</div>${!room.host?`<label class="field-label" for="lobby-slot">YOUR SLOT / TEAM</label><select id="lobby-slot">${room.slots.filter(slot=>slot.controller==='human'&&(slot.side===room.selfSide||!room.players.some(player=>player.side===slot.side))).map(slot=>`<option value="${slot.slotNumber}" ${slot.side===room.selfSide?'selected':''}>Slot ${slot.slotNumber} · Team ${slot.team}</option>`).join('')}</select>`:''}${room.spectator?'':`<button class="secondary full" data-action="lan-ready" aria-pressed="${room.selfReady}">${room.selfReady?'Ready · select to cancel':'Mark yourself ready'}</button>`}`:`<div class="room-players">${room.players.map(player=>`<article class="lobby-card is-ready"><span class="status-dot"></span><strong>${esc(player.name)}</strong><small>${FACTIONS[player.faction].name}</small></article>`).join('')}${room.players.length<2?'<article class="waiting-player lobby-card is-open"><strong>Waiting for a rival…</strong></article>':''}</div>`}${room.host?`<button class="primary full" data-action="lan-start" ${!room.canStart?'disabled':''}>Start the battle ${uiIcon("chevron-right")}</button>`:`<p class="modal-intro">${isCustom?'The host starts when all Human slots are connected and ready.':'Waiting for the host to start the battle.'}</p>`}<button class="text-button" data-action="lan-leave">Leave room</button>`;
}
