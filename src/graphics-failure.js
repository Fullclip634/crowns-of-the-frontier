// A failed native device/backend cannot be repaired by rebuilding its scene.
export function graphicsNeedsReload(failure){return !!(failure?.deviceLost||failure?.backendError);}

// A later loss in a long-running match should still be recoverable. Limit
// repeated automatic replacements without disabling the player's retry button.
export function createRecoveryBudget(){
  const attempts=[];
  return (now=performance.now())=>{
    while(attempts.length&&now-attempts[0]>=60000)attempts.shift();
    if(attempts.length>=2)return false;
    attempts.push(now);
    return true;
  };
}
