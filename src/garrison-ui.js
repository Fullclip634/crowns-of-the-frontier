import {GARRISONS,garrisonOccupants,garrisonArrows,canGarrisonUnit} from './garrison.js';
import {uiVectorIcon} from './ui-icons.js';

export function shelterControls(sim,selection){
  if(!selection.length||selection.some(e=>e.owner!==0))return '';
  if(selection.every(e=>e.type==='villager'&&!e.embarked))return `<button class="secondary" data-action="seek-shelter" title="Enter the nearest friendly Town Center, Castle, Watchtower, or Bombard tower to heal and add arrow fire">${uiVectorIcon('shelter-entry')} Shelter</button>`;
  if(selection.every(e=>canGarrisonUnit(e,0))&&selection.some(e=>e.type!=='villager'))return `<button class="secondary" data-action="garrison-units" title="Garrison troops inside the nearest friendly Town Center, Castle, Watchtower, or Bombard tower to heal and add arrow fire">${uiVectorIcon('shelter-entry')} Garrison</button>`;
  if(selection.length!==1)return '';
  const site=selection[0],definition=GARRISONS[site.type];if(!definition||site.progress<1)return '';
  const occupants=garrisonOccupants(sim,site),inside=occupants.length,incomingUnits=sim.owned(0,'unit').filter(u=>u.order?.type==='garrison'&&u.order.target===site.id),incoming=incomingUnits.length,isCannon=site.type==='bombard',arrows=isCannon?0:garrisonArrows(sim,site);
  const hasVillagers=occupants.some(u=>u.type==='villager')||incomingUnits.some(u=>u.type==='villager');
  const bellTip=isCannon?`Call nearby villagers into this Bombard tower. Sheltered occupants recover +${definition.healRate} HP/s.`:`Call nearby villagers into this building. Sheltered occupants recover +${definition.healRate} HP/s and add defensive arrows.`;
  const bell=`<button data-town-bell="${site.id}" title="${bellTip}"><span>${uiVectorIcon('shelter-entry')}</span><strong>Shelter</strong><small>${inside}/${definition.capacity} inside${incoming?' · '+incoming+' coming':''} · +${definition.healRate} HP/s</small></button>`;
  const releaseLabel=hasVillagers?'Return to work':'Ungarrison';
  const releaseSub=isCannon?`${inside} sheltered`:`+${arrows} defensive arrow${arrows===1?'':'s'}`;
  return bell+(inside+incoming?`<button data-return-work="${site.id}" title="Release garrisoned troops and return sheltered villagers to their previous work"><span>${uiVectorIcon('undo-2')}</span><strong>${releaseLabel}</strong><small>${releaseSub}</small></button>`:'');
}
