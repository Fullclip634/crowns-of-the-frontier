import {releaseDelay} from './combat-timing.js';
import {rangedAttackInterval} from './projectile-combat.js';

const MAX_BOLT_SPACING=.075;
const AIM_HOLD=.55;

export function crossbowBoltSpacing(duration){
  // Leave enough flight time for the last bolt to reach the existing impact.
  return Math.min(MAX_BOLT_SPACING,duration*.28);
}

export function recordCrossbowVolley(view,event){
  if(event.entity.type!=='chukonu'||!event.pendingImpact)return;
  const age=event.flightAge??0;
  if(age>=AIM_HOLD)return;
  (view.crossbowVolleys??=new Map()).set(event.entity.id,{
    started:(view.clock??0)-age,spacing:crossbowBoltSpacing(event.flightDuration),
  });
}

export function prepareCrossbowPose(view,entity,offset){
  if(entity.type!=='chukonu')return;
  const pose=view.crossbowPoseScratch??={};
  const volley=view.crossbowVolleys?.get(entity.id);
  if(volley){
    const elapsed=Math.max(0,(view.clock??0)-volley.started);
    if(elapsed<AIM_HOLD){
      pose.age=releaseDelay(entity)+elapsed;
      pose.spacing=volley.spacing;
      return pose;
    }
  }
  const sim=view.sim;
  if(entity.cooldown>0&&!entity.moving&&sim?.players?.[entity.owner]&&sim.faction&&sim.owned){
    pose.age=Math.max(0,rangedAttackInterval(sim,entity)-entity.cooldown+offset);
    pose.spacing=MAX_BOLT_SPACING;
    return pose;
  }
}

export function pruneCrossbowVolleys(view){
  if(!view.crossbowVolleys?.size)return;
  const cutoff=view.clock-AIM_HOLD;
  for(const [id,volley] of view.crossbowVolleys)if(volley.started<=cutoff)view.crossbowVolleys.delete(id);
}

export function crossbowRecoil(elapsed,spacing=MAX_BOLT_SPACING){
  if(elapsed<=0)return 0;
  const cycle=elapsed/spacing;
  if(cycle>=3)return 0;
  return Math.sin(Math.PI*(cycle-Math.floor(cycle)))*.13;
}
