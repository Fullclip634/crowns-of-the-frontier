import {graphicsNeedsReload} from './graphics-failure.js';

export function graphicsFailureMessage(quality){
  const name={low:'Performance',medium:'Balanced',high:'High'}[quality]||'the previous quality';
  return `Graphics could not change. Restored ${name}. Try again when you are ready.`;
}

export function graphicsRecoveryMarkup({playing,network,saved,deviceLost=false,backendError=false,support='',nearby=false,nearbyHost=false,replay=false}){
  const reload=graphicsNeedsReload({deviceLost,backendError});
  let description;
  if(nearbyHost){
    description=deviceLost?'The graphics device disconnected. Because this device is hosting a Nearby room, reloading with compatible graphics will end the local room for all players.':backendError?'Graphics could not render this battlefield. Because this device is hosting a Nearby room, reloading with compatible graphics will end the local room for all players.':'This device is hosting a Nearby room. Try restoring graphics first; reloading will end the local room for all players.';
  }else if(nearby){
    description=deviceLost?'The graphics device disconnected. Reload with compatible graphics, then scan a new Nearby invite from the host to rejoin.':backendError?'Graphics could not render this battlefield. Reload with compatible graphics, then scan a new Nearby invite from the host to rejoin.':'Your Nearby session stays open on the host for two minutes. Try restoring graphics, or reload and scan a new invite to rejoin.';
  }else{
    description=deviceLost?(network?'The graphics device disconnected. Reload and open Multiplayer to rejoin your session promptly.':'The graphics device disconnected. Reload with compatible graphics to restore the battlefield.'):backendError?(network?'Graphics could not render this battlefield. Reload with compatible graphics, then open Multiplayer to rejoin your session promptly.':playing&&!replay?'Graphics could not render this battlefield. Save and reload with compatible graphics to restore your kingdom.':'Graphics could not render the battlefield. Reload with compatible graphics to open the game.'):(network?'Your multiplayer session remains on the server. Try again, or reload and open Multiplayer to rejoin your previous session promptly.':playing&&!replay?'Your match is still in memory. Try restoring the battlefield, or save it before reloading.':'Try restoring the battlefield, or reload the game.');
  }
  const note=nearbyHost?'Local Nearby rooms run in this browser tab and are never saved as a local game.':network?'Multiplayer sessions reconnect through your room; a partial room view is never saved as a local game.':replay?'Replays remain saved on this device.':saved?'Your current kingdom has also been saved on this device.':playing?reload?'Keep this page open until your kingdom can be saved.':'Keep this page open until graphics recover or your kingdom can be saved.':'Your graphics settings are preserved.';
  const reloadLabel=nearbyHost?'Reload and end room':network?'Reload and rejoin':playing&&!replay?'Save and reload':'Reload game';
  return `<h2>Recover graphics</h2><p class="modal-intro">${description}</p><div class="pause-actions">${reload?'':'<button class="primary full" data-action="retry-battlefield">Try graphics again</button>'}<button class="${reload?'primary':'secondary'} full" data-action="reload-battlefield">${reloadLabel}</button></div><p id="graphics-recovery-note" class="settings-note" role="status">${note}</p>${support}`;
}
