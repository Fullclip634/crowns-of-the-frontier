// Fog refresh runs less frequently than movement. Save visible runs so loading
// between refreshes does not reveal new cells or forget unseen resources.
export function captureFog(sim){
  if(sim.options.multiplayer)return undefined;
  const runs=[];
  for(let i=0;i<sim.visible.length;){
    if(!sim.visible[i]){i++;continue;}
    const start=i;
    while(sim.visible[i])i++;
    runs.push(start,i);
  }
  return {clock:sim.fogClock,runs};
}

export function restoreFog(sim,snapshot){
  if(sim.options.multiplayer||!snapshot)return false;
  const {clock,runs}=snapshot;
  if(!Number.isFinite(clock)||clock<0||clock>.5||!Array.isArray(runs)||runs.length%2||runs.length>sim.visible.length+1)return false;
  let last=0;
  for(let i=0;i<runs.length;i+=2){
    const start=runs[i],end=runs[i+1];
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<last||start>=end||end>sim.visible.length)return false;
    last=end;
  }
  sim.visible.fill(0);
  for(let i=0;i<runs.length;i+=2)sim.visible.fill(1,runs[i],runs[i+1]);
  sim.fogClock=clock;
  sim.fogRevision++;
  return true;
}
