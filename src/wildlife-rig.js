import {smoothHeading} from './motion-smoothing.js';

// Trot tuning per species: stride length in metres for one full two-step cycle,
// hip swing and knee flexion in radians, plus body bob/pitch and head carriage.
const GAIT={
  sheep:{stride:1.15,swing:.5,knee:.72,bob:.03,pitch:.02,head:-.09,nod:.045},
  boar:{stride:1.35,swing:.6,knee:.82,bob:.042,pitch:.03,head:.09,nod:.06},
};

/** Collects the authored head and hip/knee leg pivots (with diagonal pairs) of a cloned animal. */
export function bindWildlifeRig(root){
  const legs=[];
  let head=null;
  root.traverse(part=>{
    if(part.userData?.deerHead)head=part;
    if(!part.userData?.legHip)return;
    const knee=part.children.find(child=>child.userData?.legKnee);
    if(knee)legs.push({hip:part,knee,pair:part.userData.legPair?1:0});
  });
  if(head)root.userData.deerHead=head;
  if(!legs.length)return null;
  const rig={legs};
  root.userData.wildlifeRig=rig;
  return rig;
}

function gaitState(node){
  return node.userData.wildlifeGait??={phase:0,blend:0,x:NaN,z:NaN,movedAt:-Infinity};
}

/**
 * Drives one wildlife node: carcass pose, articulated sheep/boar trot cycle
 * (diagonal hip swing + swing-phase knee flexion, body bob, head carriage and
 * grazing), and the legacy hop/graze fallback for unrigged species such as deer.
 */
export function updateWildlifeVisual(view,node,e,dt){
  const clock=view.clock,ground=view.entityHeight(e),head=node.userData.deerHead,rig=node.userData.wildlifeRig;
  // The 10 Hz simulation is interpolated between frames (LocalMotion) so the body
  // glides smoothly and the gait advances by distance covered, never foot-sliding.
  const point=view.localMotion?.sample?view.localMotion.sample(e,view.localBlend??1,view.sim?.time):e;
  const x=point.x,z=point.z;
  if(e.carcass){
    // Slain sheep / boar / deer rests on its side on the terrain as a harvestable carcass!
    node.position.set(e.x,ground+.16,e.z);
    node.rotation.y=e.angle||0;
    node.rotation.x=0;
    node.rotation.z=Math.PI*.48;
    if(head){head.rotation.x=0;head.rotation.y=0;}
    if(rig){const s=gaitState(node);s.blend=0;s.x=e.x;s.z=e.z;for(const leg of rig.legs){leg.hip.rotation.x=0;leg.knee.rotation.x=0;}}
    return;
  }
  const gait=rig&&GAIT[e.wildlife];
  if(!gait){
    // Unrigged species (deer/doe): gentle grazing dip and stride hop.
    const hop=e.wandering?Math.abs(Math.sin(clock*7.5+e.id))*.065:0;
    node.position.set(x,ground+hop,z);
    node.rotation.y=e.angle||0;
    node.rotation.z=0;
    if(head){
      node.rotation.x=e.wandering?Math.sin(clock*7.5+e.id)*.028:0;
      const grazeCycle=Math.sin(clock*1.2+e.id*1.9);
      head.rotation.x=e.wandering?Math.sin(clock*7.5+e.id+.6)*.08:(grazeCycle>.15?(grazeCycle-.15)*.62:0);
      head.rotation.y=e.wandering?0:Math.sin(clock*.75+e.id*2.3)*.22;
    }else node.rotation.x=e.wandering?Math.sin(clock*7.5+e.id)*.04:Math.max(0,Math.sin(clock*1.4+e.id*1.7))*.18;
    return;
  }
  const s=gaitState(node);
  const step=Number.isFinite(s.x)?Math.hypot(x-s.x,z-s.z):0;
  s.x=x;s.z=z;
  const walked=step>1e-4&&step<.6;
  if(walked)s.movedAt=clock;
  const moving=!!e.wandering&&(walked||clock-s.movedAt<.3);
  s.blend+=((moving?1:0)-s.blend)*(1-Math.exp(-Math.max(0,dt)*11));
  if(s.blend<.002)s.blend=0;
  if(walked)s.phase=(s.phase+(step/gait.stride)*Math.PI*2)%(Math.PI*2);
  const b=s.blend,p=s.phase;
  const bob=(1+Math.cos(p*2))*.5*gait.bob*b+Math.sin(clock*1.7+e.id)*.006*(1-b);
  node.position.set(x,ground+bob,z);
  node.rotation.y=smoothHeading(node,e.angle||0,dt);
  node.rotation.x=Math.sin(p*2)*gait.pitch*b;
  node.rotation.z=0;
  for(const leg of rig.legs){
    // Diagonal pairs (FL+BR, FR+BL) are half a cycle apart; knees only flex
    // during the forward swing half so planted hooves stay straight.
    const phase=p+(leg.pair?Math.PI:0);
    leg.hip.rotation.x=Math.sin(phase)*gait.swing*b;
    leg.knee.rotation.x=Math.max(0,-Math.cos(phase))*gait.knee*b;
  }
  if(head){
    const grazeCycle=Math.sin(clock*1.2+e.id*1.9);
    const graze=grazeCycle>.15?(grazeCycle-.15)*.62:0;
    const charge=e.wildlife==='boar'&&(e.hunterId!=null||(e.huntHp??Infinity)<(e.huntMaxHp??Infinity));
    const carry=gait.head*(charge?1.7:1)+Math.sin(p*2+.4)*gait.nod;
    head.rotation.x=graze*(1-b)+carry*b;
    head.rotation.y=Math.sin(clock*.75+e.id*2.3)*.22*(1-b);
  }
}
