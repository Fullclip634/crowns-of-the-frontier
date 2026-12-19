import * as THREE from 'three';
import {standardMaterial} from './render-runtime.js';
import {WALL_SPACING} from './walls.js';
import {wallTier,wallTierStyle} from './fortified-walls.js';
import {markInstancePrefix} from './render-batches.js';

// One instanced wall preview mesh, corner bastion pivot marker, endpoint markers,
// and an optional gate-snap indicator highlighting replaced walls + outer links.
export class WallPreview{
  constructor(view){
    this.view=view;
    this.group=new THREE.Group();
    this.group.name='Wall placement preview';
    this.group.visible=false;
    view.scene.add(this.group);
    this.pose=new THREE.Object3D();
    this.color=new THREE.Color();
    const material=standardMaterial({color:0xffffff,transparent:true,opacity:.45,depthWrite:false,roughness:.92});
    this.walls=new THREE.InstancedMesh(new THREE.BoxGeometry(WALL_SPACING+.03,1,1),material,201);
    this.walls.count=0;
    this.walls.frustumCulled=false;
    this.walls.renderOrder=4;
    this.group.add(this.walls);

    const geometry=new THREE.CylinderGeometry(.38,.44,.22,16);
    const startMaterial=standardMaterial({color:0xf0d48e,roughness:.75});
    const endMaterial=standardMaterial({color:0x8de3c5,roughness:.75});
    const cornerMaterial=standardMaterial({color:0xffd166,transparent:true,opacity:.82,roughness:.65});
    this.start=new THREE.Mesh(geometry,startMaterial);
    this.end=new THREE.Mesh(geometry,endMaterial);
    this.corner=new THREE.Mesh(new THREE.CylinderGeometry(1.18,1.28,.34,8),cornerMaterial);
    this.corner.visible=false;
    this.corner.renderOrder=5;
    this.group.add(this.start,this.end,this.corner);

    // Keep gate-snap highlight rings inside this.group so WallPreview adds only 1 root object to view.scene.
    const snapMat=standardMaterial({color:0xffffff,transparent:true,opacity:.56,depthWrite:false,roughness:.8});
    this.snapRings=new THREE.InstancedMesh(new THREE.RingGeometry(1.15,1.52,20).rotateX(-Math.PI/2),snapMat,12);
    this.snapRings.count=0;
    this.snapRings.visible=false;
    this.snapRings.frustumCulled=false;
    this.snapRings.renderOrder=6;
    this.group.add(this.snapRings);
  }
  show(plan){
    const view=this.view,defaultAngle=plan.angle??0,count=Math.min(201,plan.segments.length);
    const tier=view.sim?wallTier(view.sim,{kind:'building',type:'wall',owner:0}):'stone';
    const style=wallTierStyle(tier);
    const wallH=tier==='palisade'?3.15:tier==='fortified'?4.75:3.65;
    const wallD=style.depth;
    let cornerPoint=null;
    for(let i=0;i<count;i++){
      const point=plan.segments[i];
      const segAngle=point.angle??defaultAngle;
      if(point.isCorner)cornerPoint=point;
      const isEndCap=Boolean(point.supports?.length);
      this.pose.position.set(point.x,view.groundHeight(point.x,point.z)+wallH*.5+.05,point.z);
      this.pose.rotation.set(0,segAngle,0);
      this.pose.scale.set(isEndCap?.72:1,point.isCorner?wallH*1.12:wallH,point.isCorner?wallD*1.18:wallD);
      this.pose.updateMatrix();
      this.walls.setMatrixAt(i,this.pose.matrix);
      const hex=point.existing?0xaeb5c0:!point.valid?0xee816a:!point.affordable?0xe2b466:point.isCorner?0xffd166:0x8de3c5;
      this.walls.setColorAt(i,this.color.setHex(hex));
    }
    this.walls.count=count;
    this.walls.visible=count>0;
    markInstancePrefix(this.walls);
    if(this.walls.instanceColor){
      this.walls.instanceColor.clearUpdateRanges();
      this.walls.instanceColor.addUpdateRange(0,count*3);
      this.walls.instanceColor.needsUpdate=true;
    }
    for(const [mesh,point]of [[this.start,plan.start],[this.end,plan.end]]){
      mesh.visible=!!point;
      if(point)mesh.position.set(point.x,view.groundHeight(point.x,point.z)+.19,point.z);
    }
    this.corner.visible=!!cornerPoint;
    if(cornerPoint){
      this.corner.position.set(cornerPoint.x,view.groundHeight(cornerPoint.x,cornerPoint.z)+wallH+.16,cornerPoint.z);
    }
    this.group.visible=!!count||!!plan.start;
    this.clearGateSnap();
    view.hideGhost();
    view.wallPreviewDiagnostics={segments:count,blocked:plan.blocked||0,unaffordable:plan.unaffordable||0,drawCalls:count?(cornerPoint?4:3):plan.start?2:0,from:plan.from,to:plan.to,tier,corner:!!cornerPoint};
  }
  showGateSnap(plan){
    const outerWalls=plan?.outer||plan?.outerLinks||[];
    if(!plan?.sections?.length&&!outerWalls.length){this.clearGateSnap();return;}
    const view=this.view;
    let count=0;
    for(const section of plan.sections||[]){
      if(count>=12)break;
      this.pose.position.set(section.x,view.groundHeight(section.x,section.z)+.24,section.z);
      this.pose.rotation.set(0,0,0);
      this.pose.scale.set(1,1,1);
      this.pose.updateMatrix();
      this.snapRings.setMatrixAt(count,this.pose.matrix);
      this.snapRings.setColorAt(count,this.color.setHex(0xe8995a));
      count++;
    }
    for(const entry of outerWalls){
      if(count>=12)break;
      const other=typeof entry==='object'&&entry?entry:view.sim?.get?.(entry);
      if(!other||other.hp<=0)continue;
      this.pose.position.set(other.x,view.groundHeight(other.x,other.z)+.24,other.z);
      this.pose.rotation.set(0,0,0);
      this.pose.scale.set(.85,.85,.85);
      this.pose.updateMatrix();
      this.snapRings.setMatrixAt(count,this.pose.matrix);
      this.snapRings.setColorAt(count,this.color.setHex(0x63e2b7));
      count++;
    }
    this.snapRings.count=count;
    this.snapRings.visible=count>0;
    markInstancePrefix(this.snapRings);
    if(this.snapRings.instanceColor&&count>0){
      this.snapRings.instanceColor.clearUpdateRanges();
      this.snapRings.instanceColor.addUpdateRange(0,count*3);
      this.snapRings.instanceColor.needsUpdate=true;
    }
    this.walls.visible=this.walls.count>0;
    if(count>0)this.group.visible=true;
  }
  clearGateSnap(){
    this.snapRings.visible=false;
    this.snapRings.count=0;
    if(this.walls.count===0&&!this.start.visible&&!this.end.visible)this.group.visible=false;
  }
  hide(){
    this.group.visible=false;
    this.walls.count=0;
    this.walls.visible=false;
    this.corner.visible=false;
    this.start.visible=false;
    this.end.visible=false;
    this.clearGateSnap();
    this.view.wallPreviewDiagnostics={segments:0,drawCalls:0};
  }
}
