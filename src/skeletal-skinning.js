import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {UNITS} from './data.js';
import {readAssetResponse} from './load-progress.js';

const skeletalRigsUrl=new URL('./assets3d/frontier-skeletal-rigs.glb',import.meta.url).href;

const SEAM_BLEND_RADIUS=0.14;

/** Maps runtime articulated joint types to Blender skeletal armature bone names. */
export function mapJointToBone(joint,entity=null){
  if(!joint||!joint.type)return null;
  const side=(joint.side??1)>=0?'R':'L';
  const mounted=Boolean(joint.riding||UNITS[entity?.type]?.role==='cavalry'||entity?.type==='paladin');
  switch(joint.type){
    case 'torso':return mounted?'Rider_Torso':'Chest';
    case 'head':return mounted?(joint.riding?null:'Horse_Head'):'Head';
    case 'arm':return mounted?(side==='R'?'Rider_Arm_R':'UpperArm_L'):`UpperArm_${side}`;
    case 'forearm':return `Forearm_${side}`;
    case 'leg':return `Thigh_${side}`;
    case 'knee':return `Shin_${side}`;
    case 'horseleg':{
      const front=(joint.pivot?.[2]??0)>=0;
      return `Horse_${front?'F':'B'}${side}_Upper`;
    }
    default:return null;
  }
}

/** Smooth dual-bone seam weights near each part's hinge pivot (0 extra draw calls). */
export function computeSeamSkinWeights(geometry,motion,jointIndex,parentJointIndex){
  const pos=geometry.attributes.position;
  const count=pos.count;
  const skinJoint=new Float32Array(count).fill(parentJointIndex);
  const skinWeight=new Float32Array(count).fill(1.0);
  if(!motion?.pivot||parentJointIndex===jointIndex||parentJointIndex<0){
    return {skinJoint,skinWeight};
  }
  const [px,py,pz]=motion.pivot;
  // Exclude weapons/bows/wheels/siege arms from soft hinge blending so blades stay crisp
  if(motion.heldJavelin||motion.type==='wheel'||motion.type==='bow'||motion.type==='ram'||motion.type==='siege'||motion.type==='siegearm'||motion.type==='sail'||motion.type==='oar'){
    return {skinJoint,skinWeight};
  }
  const r2=SEAM_BLEND_RADIUS*SEAM_BLEND_RADIUS;
  for(let i=0;i<count;i++){
    const dx=pos.getX(i)-px;
    const dy=pos.getY(i)-py;
    const dz=pos.getZ(i)-pz;
    const d2=dx*dx+dy*dy+dz*dz;
    if(d2<r2){
      const t=Math.sqrt(d2)/SEAM_BLEND_RADIUS;
      const smooth=t*t*(3-2*t);
      skinWeight[i]=0.55+0.45*smooth;
    }
  }
  return {skinJoint,skinWeight};
}

const _qA=new THREE.Quaternion();
const _qB=new THREE.Quaternion();
const _qOut=new THREE.Quaternion();
const _eulerOut=new THREE.Euler(0,0,0,'XYZ');

let registry=null;
let loadPromise=null;

function extractClipBank(gltf){
  const clips=new Map();
  const skins=[];
  const restByBone=new Map();
  gltf.scene?.traverse(node=>{
    if(node.isBone){
      restByBone.set(node.name,node.quaternion.clone().invert());
    }
    if(node.isSkinnedMesh&&node.skeleton){
      skins.push({
        name:node.name,
        bones:node.skeleton.bones.map(b=>b.name),
      });
    }
  });
  const qTmp=new THREE.Quaternion();
  for(const clip of gltf.animations||[]){
    const boneTracks=new Map();
    const translationTracks=new Map();
    for(const track of clip.tracks||[]){
      if(track.name.endsWith('.quaternion')){
        const boneName=track.name.slice(0,-'.quaternion'.length);
        const restInv=restByBone.get(boneName);
        const raw=track.values;
        const deltas=new Float32Array(raw.length);
        for(let i=0;i<raw.length;i+=4){
          qTmp.set(raw[i],raw[i+1],raw[i+2],raw[i+3]);
          // Strip bind-pose rest orientation so sampling yields pure local pose delta
          if(restInv)qTmp.premultiply(restInv);
          qTmp.normalize();
          deltas[i]=qTmp.x;
          deltas[i+1]=qTmp.y;
          deltas[i+2]=qTmp.z;
          deltas[i+3]=qTmp.w;
        }
        boneTracks.set(boneName,{
          times:track.times,
          values:deltas,
        });
      }else if(track.name.endsWith('.position')){
        const boneName=track.name.slice(0,-'.position'.length);
        const raw=track.values;
        const deltas=new Float32Array(raw.length);
        const x0=raw[0]||0,y0=raw[1]||0,z0=raw[2]||0;
        for(let i=0;i<raw.length;i+=3){
          deltas[i]=raw[i]-x0;
          deltas[i+1]=raw[i+1]-y0;
          deltas[i+2]=raw[i+2]-z0;
        }
        translationTracks.set(boneName,{
          times:track.times,
          values:deltas,
        });
      }
    }
    clips.set(clip.name,{
      name:clip.name,
      duration:Math.max(clip.duration||0.001,0.001),
      tracks:boneTracks,
      translations:translationTracks,
    });
  }
  return {
    loaded:true,
    skins,
    clips,
    clipNames:[...clips.keys()],
  };
}

export function registerSkeletalRigs(gltf){
  registry=extractClipBank(gltf);
  return registry;
}

export function clearSkeletalRigs(){
  registry=null;
  loadPromise=null;
}

export function hasSkeletalRigs(){
  return Boolean(registry?.loaded&&registry.clips.size>0);
}

export function skeletalRigDiagnostics(){
  if(!registry)return {loaded:false,skinCount:0,clipNames:[]};
  return {
    loaded:true,
    skinCount:registry.skins.length,
    skins:registry.skins.map(s=>({name:s.name,boneCount:s.bones.length})),
    clipNames:registry.clipNames.slice(),
  };
}

export async function loadSkeletalRigs(url=skeletalRigsUrl){
  if(registry?.loaded)return registry;
  if(loadPromise)return loadPromise;
  loadPromise=(async()=>{
    const response=await fetch(url);
    if(!response.ok)throw new Error(`Skeletal rigs request failed (${response.status}).`);
    const buffer=await readAssetResponse(response,'skeletal-rigs','Skeletal character rigs');
    const gltf=await new GLTFLoader().parseAsync(buffer,'');
    return registerSkeletalRigs(gltf);
  })().catch(err=>{
    loadPromise=null;
    throw err;
  });
  return loadPromise;
}

/** Chooses the active Blender skeletal animation clip name for a unit state. */
export function resolveUnitClip(entity,gait){
  if(!entity)return 'idle';
  if((entity.hp??1)<=0)return 'die';
  const def=UNITS[entity.type];
  const mounted=Boolean(def?.role==='cavalry'||entity.type==='paladin');
  const blend=gait?.blend??Number(Boolean(entity.moving));
  if(blend>0.08){
    const charging=Boolean(entity.order?.type==='attack'||entity.order?.type==='attackmove'||entity.order?.type==='attackMove'||entity.target||entity.lastCombatTargetId);
    if(mounted)return 'cavalry_charge';
    return charging?'charge':'walk';
  }
  if(mounted)return 'cavalry_idle';
  if(entity.order?.type==='gather'||entity.order?.type==='build'||entity.order?.type==='repair')return 'gather';
  if((entity.cooldown??0)>0&&(entity.order?.type==='attack'||entity.lastCombatTargetId)&&def?.role!=='ranged'&&def?.role!=='siege')return 'attack';
  return 'idle';
}

/** Zero-GC quaternion slerp sampler returning local XYZ Euler radians for one bone. */
export function sampleSkeletalClip(clipName,boneName,normalizedTime,out){
  const clip=registry?.clips.get(clipName);
  if(!clip)return false;
  const track=clip.tracks.get(boneName);
  if(!track||track.times.length===0)return false;
  const times=track.times;
  const vals=track.values;
  const count=times.length;
  const loop=clipName!=='die';
  const norm=loop?(((normalizedTime%1)+1)%1):Math.min(1,Math.max(0,normalizedTime));
  const t=norm*clip.duration;

  let lo=0;
  let hi=count-1;
  if(t<=times[0]){
    _qOut.set(vals[0],vals[1],vals[2],vals[3]);
  }else if(t>=times[hi]){
    const off=hi*4;
    _qOut.set(vals[off],vals[off+1],vals[off+2],vals[off+3]);
  }else{
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(times[mid]<=t)lo=mid;else hi=mid;
    }
    const span=Math.max(times[hi]-times[lo],1e-6);
    const alpha=(t-times[lo])/span;
    const o0=lo*4;
    const o1=hi*4;
    _qA.set(vals[o0],vals[o0+1],vals[o0+2],vals[o0+3]);
    _qB.set(vals[o1],vals[o1+1],vals[o1+2],vals[o1+3]);
    _qOut.slerpQuaternions(_qA,_qB,alpha);
  }
  _eulerOut.setFromQuaternion(_qOut,'XYZ');
  out.x=_eulerOut.x;
  out.y=_eulerOut.y;
  out.z=_eulerOut.z;
  return true;
}

/** Zero-GC linear sampler returning local XYZ translation delta relative to frame 0. */
export function sampleSkeletalTranslation(clipName,boneName,normalizedTime,out){
  const clip=registry?.clips.get(clipName);
  if(!clip)return false;
  const track=clip.translations?.get(boneName);
  if(!track||track.times.length===0)return false;
  const times=track.times,vals=track.values,count=times.length;
  const loop=clipName!=='die';
  const norm=loop?(((normalizedTime%1)+1)%1):Math.min(1,Math.max(0,normalizedTime));
  const t=norm*clip.duration;
  if(t<=times[0]){out.x=vals[0];out.y=vals[1];out.z=vals[2];return true;}
  if(t>=times[count-1]){const off=(count-1)*3;out.x=vals[off];out.y=vals[off+1];out.z=vals[off+2];return true;}
  let lo=0,hi=count-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(times[mid]<=t)lo=mid;else hi=mid;}
  const alpha=(t-times[lo])/Math.max(times[hi]-times[lo],1e-6);
  const o0=lo*3,o1=hi*3;
  out.x=vals[o0]+(vals[o1]-vals[o0])*alpha;
  out.y=vals[o0+1]+(vals[o1+1]-vals[o0+1])*alpha;
  out.z=vals[o0+2]+(vals[o1+2]-vals[o0+2])*alpha;
  return true;
}

/**
 * Evaluates Blender skeletal locomotion/idle pose for articulated troop joints
 * while scaling smoothly by locomotion gait blend so transitions never pop.
 */
export function sampleUnitSkeletalRotation(view,joint,entity,out){
  if(!registry?.loaded||!joint||!entity)return false;
  const boneName=mapJointToBone(joint,entity);
  if(!boneName)return false;
  const gait=view.jointPoseEntity===entity?view.jointPoseGait:view.locomotion?.get(entity.id);
  const clipName=resolveUnitClip(entity,gait);
  const blend=gait?.blend??Number(Boolean(entity.moving));
  // Synchronize locomotion clips to the exact stride phase so footsteps remain locked
  const phase=(clipName==='walk'||clipName==='charge'||clipName==='cavalry_charge')
    ? ((gait?.phase??(view.clock*8.5+(entity.id||0)*0.7))/(Math.PI*2))
    : clipName==='attack'
      ? (1-Math.min(1,Math.max(0,(entity.cooldown||0)/(UNITS[entity.type]?.cooldown||1.2))))
      : ((view.clock*0.5)+(entity.id||0)*0.17);
  if(!sampleSkeletalClip(clipName,boneName,phase,out))return false;
  if(clipName==='walk'||clipName==='charge'||clipName==='cavalry_charge'){
    const scale=Math.min(1,Math.max(0,blend));
    out.x*=scale;
    out.y*=scale;
    out.z*=scale;
  }
  return true;
}
