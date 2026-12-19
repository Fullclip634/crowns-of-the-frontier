import {meleeSurfaceDistance} from './melee-contact.js';

const RECOVERY=.28;

export function recordIronbreakerStrike(view,entity,target){
  const distance=target.kind==='building'?meleeSurfaceDistance(entity,target,view.sim):
    Math.hypot(entity.x-target.x,entity.z-target.z)-(target.r||.65);
  const reach=Math.min(1,Math.max(0,(distance-.85)/.49));
  (view.ironbreakerStrikes??=new Map()).set(entity.id,{started:view.clock??0,reach});
}

export function prepareIronbreakerPose(view,entity){
  if(entity.type!=='ironbreaker')return;
  const strike=view.ironbreakerStrikes?.get(entity.id);
  if(!strike)return;
  const age=(view.clock??0)-strike.started;
  if(age>=RECOVERY)return;
  const pose=view.ironbreakerPoseScratch??={};
  pose.reach=strike.reach;
  pose.recovery=Math.max(0,age)/RECOVERY;
  return pose;
}

export function pruneIronbreakerStrikes(view){
  if(!view.ironbreakerStrikes?.size)return;
  const cutoff=view.clock-RECOVERY;
  for(const [id,strike] of view.ironbreakerStrikes)if(strike.started<=cutoff)view.ironbreakerStrikes.delete(id);
}
