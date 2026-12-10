import {graphicsNeedsReload} from './graphics-failure.js';

export function graphicsFailureMessage(quality){
  const name={low:'Performance',medium:'Balanced',high:'High'}[quality]||'the previous quality';
  return `Graphics could not change. Restored ${name}. Try again when you are ready.`;
}

export function graphicsRecoveryMarkup({playing,network,saved,deviceLost=false,backendError=false,support='',nearby=false,nearbyHost=false,replay=false}){
  const replacement=graphicsNeedsReload({deviceLost,backendError});
  let description='Try restoring the battlefield, or reload the game.';
  if(nearbyHost)description='Try restoring graphics while keeping the room open. Reloading will end the local room for all players.';
  else if(nearby)description='Try restoring graphics here. If you reload, scan a new invite from the host to rejoin.';
  else if(replacement)description='The graphics renderer stopped. Try restoring it here to keep your session open.';
  else if(network)description='Your multiplayer session remains on the server. Try again, or reload and open Multiplayer to rejoin.';
  else if(playing&&!replay)description='Your match is still in memory. Try restoring the battlefield, or save it before reloading.';
  const note=nearbyHost?'Local Nearby rooms run in this browser tab and are never saved as a local game.':network?'Multiplayer sessions reconnect through your room; a partial room view is never saved as a local game.':replay?'Replays remain saved on this device.':saved?'Your current kingdom has also been saved on this device.':playing?'Keep this page open until graphics recover or your kingdom can be saved.':'Your graphics settings are preserved.';
  const reloadLabel=nearbyHost?'Reload and end room':network?'Reload and rejoin':playing&&!replay?'Save and reload':'Reload game';
  return `<h2>Recover graphics</h2><p class="modal-intro">${description}</p><div class="pause-actions"><button class="primary full" data-action="retry-battlefield">Try graphics again</button><button class="secondary full" data-action="reload-battlefield">${reloadLabel}</button></div><p id="graphics-recovery-note" class="settings-note" role="status">${note}</p>${support}`;
}
