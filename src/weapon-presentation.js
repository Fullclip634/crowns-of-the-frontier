import {Euler,Matrix4,Quaternion,Vector3} from 'three';
import {combatJointRotation} from './combat-poses.js';
import {meleeFootprint} from './melee-contact.js';

const WEAPON_PARTS={
  villager:/Steel_cutting_bevel|Forged_axe_blade|blade|Tool$/i,
  scout:/Figure20$|Blade$/i,outrider:/Figure20$|Blade$/i,
  spearman:/Figure23$|HalberdHead$/i,
  swordsman:/Figure24$|GreatswordBlade$/i,sentinel:/Figure24$|GreatswordBlade$/i,
  king:/Figure24$|Blade$/i,knight:/Figure24$|PaladinLance$/i,
  hero_alder:/GreatswordBlade$/,hero_sun:/SolarScimitar$/,hero_raven:/WarAxeBladeR$/,
  hero_iron:/RuneHammerHead$/,hero_jade:/GuandaoBlade$/,
  ram:/Craft_ram_steel|RamHead/i,
};

const STRIKE_DURATION=.29,PAYLOAD_RELOAD=.62;

export function weaponAnchor(model,type){
  const names=WEAPON_PARTS[type];
  if(!names)return null;
  model.updateMatrixWorld(true);
  const inverse=model.matrixWorld.clone().invert();
  let anchor=null,best=-Infinity;
  const point=new Vector3(),sum=new Vector3(),matrix=new Matrix4(),pivot=new Vector3();
  model.traverse(part=>{
    if(!part.isMesh||!names.test(part.name))return;
    const motion=part.userData.motion;
    const forearm=motion?.type==='workerTool'?motion.parent:motion;
    if(type==='ram'?motion?.type!=='ram':forearm?.type!=='forearm'||forearm.side!==1||!forearm.parent?.parent)return;
    const positions=part.geometry.attributes.position;
    matrix.multiplyMatrices(inverse,part.matrixWorld);
    if(type!=='ram')pivot.fromArray(forearm.pivot);
    let count=0,furthest=-Infinity;
    sum.set(0,0,0);
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(positions,i).applyMatrix4(matrix);
      const reach=type==='ram'?point.z:point.distanceTo(pivot);
      if(reach>furthest+.035){furthest=reach;sum.set(0,0,0);count=0;}
      if(reach>=furthest-.035){sum.add(point);count++;}
    }
    if(count&&furthest>best){best=furthest;anchor={point:sum.clone().divideScalar(count),userData:{motion}};}
  });
  return anchor;
}

export function weaponRoot(view,entity,fallbackHeading=0){
  const node=view.nodes?.get(entity.id),posed=node?.userData.headingReady;
  const x=posed?node.position.x:entity.x,z=posed?node.position.z:entity.z;
  const feet=view.footPoses?.get(entity.id);
  const root=(view.weaponRootMatrix??=new Matrix4());
  if(!view.disableFootPlacement&&feet?.kind==='horse'&&feet.x===x&&feet.z===z)return root.copy(feet.root);
  const ground=view.entityHeight(entity,x,z);
  const facing=posed?node.rotation.y:entity.heading??fallbackHeading;
  if(entity.type==='warship'){
    const clock=view.clock??0,id=entity.id??0;
    const angles=view.weaponRootAngles??=new Euler();
    return root.makeRotationFromEuler(angles.set(0,facing,Math.sin(clock*1.8+id)*.025))
      .setPosition(x,ground+Math.sin(clock*2+id)*.055,z);
  }
  const y=!view.disableFootPlacement&&feet?.x===x&&feet.z===z?feet.root.elements[13]:
    ground+(view.locomotion?.get(entity.id)?.bob||0);
  return root.makeRotationY(facing).setPosition(x,y,z);
}

function impactTarget(view,entity,target,root){
  const origin=new Vector3().setFromMatrixPosition(root);
  const x=target.renderX??target.x,z=target.renderZ??target.z,dx=origin.x-x,dz=origin.z-z;
  const length=Math.hypot(dx,dz)||1;
  const ground=view.entityHeight(target,x,z);
  if(target.kind!=='building')return new Vector3(x+dx/length*(target.r||.65),ground+(target.type==='knight'?2.2:1.45),z+dz/length*(target.r||.65));
  const angle=target.wallAngle||0,c=Math.cos(angle),s=Math.sin(angle),half=meleeFootprint(target,view.sim);
  const a=Math.max(-half.x,Math.min(half.x,c*dx-s*dz)),b=Math.max(-half.z,Math.min(half.z,s*dx+c*dz));
  return new Vector3(x+c*a+s*b,ground+(entity.type==='ram'?1.4:1.64),z-s*a+c*b);
}

// Aim a rigid forearm and its weapon with a two-link solve. The arm lengths and
// the weapon grip stay fixed. The reach clamp keeps outliers from stretching.
function strikeJoints(entity,anchor,local){
  const motion=anchor.userData.motion,forearm=motion.type==='workerTool'?motion.parent:motion;
  const arm=forearm.parent,torso=arm.parent,angles={};
  combatJointRotation(entity,torso,0,angles);
  const torsoPivot=new Vector3().fromArray(torso.pivot);
  const torsoRotation=new Quaternion().setFromEuler(new Euler(angles.x||0,angles.y||0,angles.z||0)).invert();
  const target=local.clone().sub(torsoPivot).applyQuaternion(torsoRotation).add(torsoPivot);
  const shoulder=new Vector3().fromArray(arm.pivot),elbow=new Vector3().fromArray(forearm.pivot);
  const upper=elbow.clone().sub(shoulder),lower=anchor.point.clone().sub(elbow);
  const a=upper.length(),b=lower.length(),direction=target.sub(shoulder),distance=direction.length();
  if(a<.05||b<.08||distance<.01)return null;
  direction.divideScalar(distance);
  const d=Math.max(Math.abs(a-b)+.005,Math.min(a+b-.005,distance));
  const along=(a*a+d*d-b*b)/(2*d);
  const hint=new Vector3(1,-.45,0);
  hint.addScaledVector(direction,-hint.dot(direction)).normalize();
  const elbowOffset=direction.clone().multiplyScalar(along).addScaledVector(hint,Math.sqrt(Math.max(0,a*a-along*along)));
  const upperPose=new Quaternion().setFromUnitVectors(upper.normalize(),elbowOffset.clone().normalize());
  const forearmDirection=direction.multiplyScalar(d).sub(elbowOffset).normalize().applyQuaternion(upperPose.clone().invert());
  const lowerPose=new Quaternion().setFromUnitVectors(lower.normalize(),forearmDirection);
  return {arm:upperPose,forearm:lowerPose,...(motion.type==='workerTool'?{workerTool:new Quaternion()}:{})};
}

export function recordWeaponStrike(view,entity,target,anchor,root){
  const local=impactTarget(view,entity,target,root).applyMatrix4(root.clone().invert());
  const pose=entity.type==='ram'?{extension:Math.max(-1.15,Math.min(.40,local.z-anchor.point.z))}:strikeJoints(entity,anchor,local);
  if(!pose)return false;
  (view.weaponStrikes??=new Map()).set(entity.id,{started:view.clock??0,...pose});
  return true;
}

export function activeWeaponStrike(view,entity){
  const strike=view.weaponStrikes?.get(entity.id);
  const elapsed=strike?(view.clock??0)-strike.started:Infinity;
  return elapsed<STRIKE_DURATION?strike:null;
}

export function strikeWeight(view,strike){
  const t=Math.max(0,Math.min(1,((view.clock??0)-strike.started)/STRIKE_DURATION));
  return 1-t*t*(3-2*t);
}

export function strikeJointMatrix(view,strike,joint,matrix){
  const contact=strike&&joint.side===1&&strike[joint.type];
  if(!contact?.isQuaternion)return matrix;
  const q=view.strikeQuaternion??=new Quaternion();
  return matrix.makeRotationFromQuaternion(q.setFromRotationMatrix(matrix).slerp(contact,strikeWeight(view,strike)));
}

export function recordSiegeRelease(view,event){
  if(!event.pendingImpact||!['catapult','trebuchet'].includes(event.entity.type))return;
  const age=event.flightAge??0;
  if(age>=PAYLOAD_RELOAD)return;
  (view.siegeReleases??=new Map()).set(event.entity.id,(view.clock??0)-age);
}

export function siegePayloadHidden(view,entity){
  const started=view.siegeReleases?.get(entity.id);
  return started!==undefined&&(view.clock??0)-started<PAYLOAD_RELOAD;
}

export function pruneWeaponPresentation(view){
  const now=view.clock;
  if(view.weaponStrikes?.size)for(const [id,strike] of view.weaponStrikes)if(now-strike.started>=STRIKE_DURATION)view.weaponStrikes.delete(id);
  if(view.siegeReleases?.size)for(const [id,start] of view.siegeReleases)if(now-start>=PAYLOAD_RELOAD)view.siegeReleases.delete(id);
}

export function siegePayloadPart(model){
  if(!model)return null;
  let payload=null;
  model.traverse(part=>{if(part.isMesh&&part.userData.motion?.type==='siegearm'&&/(?:ArmBoulder|FireBoulder)$/.test(part.name))payload=part;});
  return payload;
}

export function separateSiegePayload(model){
  const part=siegePayloadPart(model);
  if(part)part.userData.motion={...part.userData.motion,siegePayload:true};
}
