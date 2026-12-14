import {campaignObjective,CAMPAIGN_SCRIPTS} from './campaigns.js';
import {formatTime} from './data.js';

// Keep advice in the pause view. No strings or UI state enter the simulation.
const advice={
  campaign1:[
    'Finish the third house early. Research Efficient tools at the mill so the town center can keep training villagers.',
    'Spearmen count toward your six. Advance to the Feudal Age to train men-at-arms from several barracks at once.',
    'Six soldiers unlock the assault. Keep training while you defend home. Try gathering about thirty troops, upgrade their weapons at the blacksmith and march together.'
  ],
  campaign2:[
    'Send guards ahead to the bridge. Move the caravan only after the path is clear.',
    'Leave a guard with the caravan while five soldiers move past the eastern end of the bridge.',
    'Keep the caravan away from the assault. Save food and gold for the Castle Age even if the enemy capital has fallen.'
  ],
  campaign3:[
    'Reserve wood and stone for the castle. Put it close enough to cover the town center.',
    'Keep builders near the castle for repairs and train archers between waves.',
    'Pull surviving troops back after each wave. Send cavalry to intercept siege engines before they reach the castle.'
  ],
  campaign4:[
    'Move a group onto the shrine and keep enemy troops outside the circle until capture finishes.',
    'Split your troops between the three shrines. Build watchtowers near the crossings and reinforce the center.',
    'Losing a shrine resets the timer. Follow the marker to reclaim it, or destroy the rival town center to win by conquest.'
  ],
  campaign5:[
    'Protect the siege engines you already have. A workshop can train replacements.',
    'Send infantry in front and direct your engines at the original gate or a neighboring wall section.',
    'Move your escort through the breach before sending the engines toward the town center.'
  ],
  campaign6:[
    'Protect the fishing boats until they unload at a dock. Food carried aboard does not count yet.',
    'Choose a landing or save for the Imperial Age. A siege galleon can complete this stage without a landing.',
    'Gather several siege galleons behind a galley escort. Sail along the coast until the capital comes within range.'
  ],
  campaign7:[
    'Group five soldiers on the pass itself. Scouts can reveal the route but do not count toward the group.',
    'Follow the marker after each barracks falls. A second completed barracks can keep the camp active.',
    'Leave a reserve on the pass to intercept raids as the main force attacks the town center.'
  ],
  campaign8:[
    'Finish the camp beside a woodline. Keep four soldiers alive until construction ends.',
    'Use the marker to find the next completed barracks among the trees. Clear a route for siege engines first.',
    'Keep a patrol on the forest road while your main force attacks the capital.'
  ],
  campaign9:[
    'Protect repair crews behind the defenses. Meet enemy siege engines outside the town center.',
    'Send a strike force to the marked barracks and check the remaining count after each attack.',
    'Keep recruiting at home while the siege force moves from the last barracks to the capital.'
  ],
  campaign10:[
    'Gather eight soldiers close to the summit marker, or escort villagers there to build a watchtower.',
    'Keep the town center queue short so age research can start as soon as you have the supplies.',
    'Protect long-range siege engines with infantry. Check the marker again after the castle falls.'
  ],
  campaign11:[
    'Keep a mobile reserve inside the ring. Move it to whichever gate is taking the heaviest damage.',
    'Advance toward the northern camp with relief troops and keep an escape route to the ring.',
    'Scout the remaining approaches and focus on one hostile town center at a time.'
  ],
  campaign12:[
    'Build four new wall sections at the same pass. If the approaches are occupied, train twelve troops at home instead.',
    'Move the escort through the narrow pass first so siege engines have room to deploy.',
    'Leave a guard at the captured pass while the main force heads east.'
  ],
  campaign13:[
    'Keep your Sovereign behind the guard. Destroy both the raider barracks and the watchtower to free Oakhold.',
    'Train villagers while others build a range, stable or blacksmith. Replace any workers lost before the building is complete.',
    'Build up a siege escort in Oakhold before committing the army to the northern trail.'
  ],
  campaign14:[
    'Choose one river crossing for the main attack. Leave scouts watching the other approach.',
    'Prepare for a counterattack. Advancing to the Imperial Age can spare you a direct assault on the remaining castle.',
    'Regroup with reinforcements before crossing the river to the surviving capital.'
  ],
  campaign15:[
    'Defend the narrow entrance until the timer expires. Clearing the entire forward base also ends the wait.',
    'Check the marked camps for houses and economic buildings after their defenses fall.',
    'Follow the marker to surviving buildings. Walls, gates and farms can be left standing.'
  ],
  campaign16:[
    'If the crossing is too costly, hold your side of the gorge until the timer expires.',
    'Choose one river fortress and clear its outlying buildings before changing crossings.',
    'Check both banks for distant docks and houses. Use the nearest crossing to reach the marker.'
  ],
  campaign17:[
    'Keep a reserve between the bridges and move it toward each new attack.',
    'Clear both outer camps. Check the remaining building count before heading toward the winter capital.',
    'Sweep the edges of each camp for houses and drop sites. Walls, gates and farms do not count.'
  ],
  campaign18:[
    'Escort troops onto the central shrine and hold it until capture completes. An entire rival base is the other route.',
    'Concentrate on one stronghold and search its shoreline for docks.',
    'Follow the marker between the remaining bases. Check for isolated economic buildings along the lagoon.'
  ],
  campaign19:[
    'Concentrate your army on one base. Its houses and economic buildings count toward elimination.',
    'Regroup with your allies and finish a second base before opening a third front.',
    'Check the building count as you sweep the ravine. Ignore farms, walls and gates once the path is clear.'
  ],
  campaign20:[
    'Keep villagers gathering during the raids. The timer and the supply target must both be complete.',
    'Keep three combat soldiers together at the marked point beyond the ford. Scouts can lead the way.',
    'Escort your ram up the approach. After the breach, keep siege engines protected until both the castle and town center fall.'
  ]
};

export function campaignTip(mode,stage){
  return advice[mode]?.[stage]||'';
}

export function journalMarkup(sim,escape){
  const mode=sim.options.mode,goal=campaignObjective(sim);
  const history=sim.campaignState.history.map(entry=>
    `<article><span>${escape(entry.speaker)} · ${formatTime(entry.time)}</span><p>${escape(entry.text)}</p></article>`
  ).join('');
  let current='';
  if(goal){
    const hint=campaignTip(mode,goal.index);
    const parts=[goal.progressText];
    if(goal.seconds&&goal.elapsed<goal.seconds)parts.push(formatTime(Math.ceil(goal.seconds-goal.elapsed))+' remaining');
    if(mode==='campaign6'&&goal.index===0)parts.push('Fishing catch: '+Math.min(150,Math.floor(goal.fish))+'/150');
    if(mode==='campaign4'&&goal.index===2)parts.push('Hold: '+formatTime(sim.hold)+' / 03:00');
    const progress=parts.filter(Boolean).join(' · ');
    current=`<article class="journal-current"><span>Objective ${goal.index+1} / ${goal.total}</span>
      <strong class="campaign-stage-title">${escape(goal.title)}</strong><p>${escape(goal.text)}</p>
      ${progress?`<p>${escape(progress)}</p>`:''}
      ${hint?`<details><summary>Strategy tip</summary><p>${escape(hint)}</p></details>`:''}</article>`;
  }
  return `<h2>Campaign journal</h2><div class="campaign-journal">${current}${history}</div>
    <p class="journal-optional">Optional goal: ${escape(CAMPAIGN_SCRIPTS[mode].optional.text)}</p>`;
}
