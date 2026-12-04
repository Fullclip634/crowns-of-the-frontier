import {Vector3} from 'three';
import {FlightEffects,updateFlight,witnessedEffect} from './battle-effects.js';
import {projectileTargetHeight} from './combat-timing.js';
import {nearViewport} from './render-batches.js';
import {effectsAllowed,vfxBudget} from './vfx-budget.js';

const CAST_DURATION=.62;

export function recordHeroCast(view,event){
  if(event.offensive&&event.entity?.id!=null)(view.heroCastPoses??=new Map()).set(event.entity.id,{skill:event.skillId,start:view.clock??0});
}

export function activeHeroCast(view,entity){
  if(!entity.type?.startsWith('hero_'))return;
  const cast=view.heroCastPoses?.get(entity.id);
  if(cast&&(view.clock??0)-cast.start<CAST_DURATION)return cast;
}

export function pruneHeroCasts(view){
  if(!view.heroCastPoses?.size)return;
  for(const [id,cast] of view.heroCastPoses)if(view.clock-cast.start>=CAST_DURATION)view.heroCastPoses.delete(id);
}

export function castJointRotation(view,cast,joint,out){
  if(!cast)return false;
  const age=Math.max(0,(view.clock??0)-cast.start);
  const weight=1-Math.min(1,age/CAST_DURATION);
  const sweep=Math.sin(Math.PI*Math.min(1,age/.39));
  out.x=out.y=out.z=0;
  if(cast.skill==='earthshaker'){
    if(joint.type==='torso')out.x=.48*weight;
    else if(joint.type==='arm')out.x=(joint.side>0?-1.17:-.60)*weight;
    else if(joint.type==='forearm')out.x=(joint.side>0?2.30:.35)*weight;
    else return false;
  }else if(cast.skill==='whirlwind'){
    if(joint.type==='torso')out.y=.90*sweep;
    else if(joint.type==='arm'){out.x=-.90*weight;out.z=joint.side*.68*sweep;}
    else if(joint.type==='forearm')out.x=.62*weight;
    else return false;
  }else{
    if(joint.type==='torso')out.x=-.16*weight;
    else if(joint.type==='arm'){out.x=(joint.side>0?-1.56:-.62)*weight;out.z=joint.side*.19*weight;}
    else if(joint.type==='forearm')out.x=.47*weight;
    else return false;
  }
  return true;
}

function addFlight(view,kind,from,to,duration,extra={}){
  if(!effectsAllowed(view.fx.length,vfxBudget(view.renderQuality||view.settings.quality).effects))return;
  const pool=view.flightEffects??=new FlightEffects(),object=pool.acquire(kind);
  const {scale=1,...motion}=extra;
  object.scale.setScalar(scale);
  const effect={kind,object,from,to,duration,time:0,recycle:mesh=>pool.release(mesh),...motion};
  if(kind==='slash'){object.rotation.x=-Math.PI/2;view.scene.add(object);}
  updateFlight(effect,0);
  view.fx.push(effect);
}

export function playOffensiveHeroSkill(view,event){
  const {x,z,radius,skillId,color}=event;
  const ground=view.groundHeight(x,z);
  if(!nearViewport(view,x,ground,z,radius||14))return;
  if(skillId==='earthshaker'){
    view.heroShockwave(x,z,0xf09b4f,radius);
    view.crater(x,z,2.4,4);
    view.burst(x,z,0xbc9975,1.7);
  }else if(skillId==='whirlwind'){
    const from=new Vector3(x,ground+2.05,z);
    for(const offset of [0,Math.PI])addFlight(view,'slash',from,from,.37,{scale:3.8,spinOffset:offset});
  }else{
    const firestorm=skillId==='fireworkbarrage';
    const from=new Vector3(x,ground+3.35,z);
    view.sparks(x,from.y,z,firestorm?0xffa75e:0xffe29c,.92,.20);
    const limit=view.settings.quality==='low'?3:6;
    const targets=(event.visualTargets||[]).filter(target=>witnessedEffect(view,target)).slice(0,limit);
    for(const target of targets){
      const targetY=view.entityHeight(target,target.x,target.z)+projectileTargetHeight(target);
      const to=new Vector3(target.x,targetY,target.z);
      addFlight(view,firestorm?'fireball':'arrow',from,to,firestorm?.34:.22,{arc:firestorm?2.1:1.35,alignFlight:true,scale:firestorm?.52:1.12});
      view.sparks(to.x,to.y,to.z,firestorm?0xff9a48:color||0xffdd9b,.62,.18);
    }
  }
}
