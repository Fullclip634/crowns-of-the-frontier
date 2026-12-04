import {releaseDelay} from './combat-timing.js';
import {rangedAttackInterval} from './projectile-combat.js';

// Only the rendered weapon and follow-through are timed from the visual release
// event. Projectile resolution and unit cooldowns remain simulation state.
const RELOAD_AT=.54;

export function recordSkirmisherRelease(view,event){
  if(event.entity.type!=='skirmisher')return;
  const elapsed=event.flightAge??0;
  if(elapsed>=RELOAD_AT)return;
  (view.skirmisherReleases??=new Map()).set(event.entity.id,(view.clock??0)-elapsed);
}

export function skirmisherReleaseElapsed(view,entity){
  if(entity.type!=='skirmisher')return;
  const released=view.skirmisherReleases?.get(entity.id);
  if(released===undefined)return;
  const elapsed=Math.max(0,(view.clock??0)-released);
  if(elapsed<RELOAD_AT)return elapsed;
}

export function pruneSkirmisherReleases(view){
  if(!view.skirmisherReleases?.size)return;
  const cutoff=view.clock-RELOAD_AT;
  for(const [id,released] of view.skirmisherReleases)if(released<=cutoff)view.skirmisherReleases.delete(id);
}

export function skirmisherPoseAge(view,entity,offset,elapsed){
  if(entity.type!=='skirmisher')return;
  if(elapsed!==undefined)return releaseDelay(entity)+elapsed;
  const sim=view.sim;
  if(entity.cooldown>0&&sim?.players?.[entity.owner]&&sim.faction&&sim.owned){
    return Math.max(0,rangedAttackInterval(sim,entity)-entity.cooldown+offset);
  }
}
