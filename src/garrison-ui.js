import {GARRISONS,garrisonCount,garrisonArrows,canGarrisonUnit} from './garrison.js';
import {uiVectorIcon} from './ui-icons.js';

export function shelterControls(sim,selection){
  if(!selection.length||selection.some(e=>e.owner!==0))return '';
  if(selection.every(e=>e.type==='villager'&&!e.embarked))return `<button class="secondary" data-action="seek-shelter" title="Enter the nearest town center, castle or watchtower with space">${uiVectorIcon('shelter-entry')} Shelter</button>`;
  if(selection.every(e=>canGarrisonUnit(e,0))&&selection.some(e=>e.type!=='villager'))return `<button class="secondary" data-action="garrison-units" title="Garrison troops inside the nearest friendly Castle, Town Center, or Watchtower to heal and fire bonus defensive arrows">${uiVectorIcon('shelter-entry')} Garrison</button>`;
  if(selection.length!==1)return '';
  const site=selection[0],definition=GARRISONS[site.type];if(!definition||site.progress<1)return '';
  const inside=garrisonCount(sim,site),incoming=sim.owned(0,'unit').filter(u=>u.order?.type==='garrison'&&u.order.target===site.id).length,arrows=garrisonArrows(sim,site);
  const bell=`<button data-town-bell="${site.id}" title="Call nearby villagers into this building. Sheltered occupants recover +${definition.healRate} HP/s and add defensive arrows."><span>${uiVectorIcon('shelter-entry')}</span><strong>Shelter</strong><small>${inside}/${definition.capacity} inside${incoming?' · '+incoming+' coming':''} · +${definition.healRate} HP/s</small></button>`;
  return bell+(inside+incoming?`<button data-return-work="${site.id}" title="Release garrisoned troops and return sheltered villagers to their previous work"><span>${uiVectorIcon('undo-2')}</span><strong>Return to work</strong><small>+${arrows} defensive arrows</small></button>`:'');
}
