import * as THREE from 'three';
import {basicMaterial,nodeRuntime} from './render-runtime.js';
import {applyRigShader} from './rig-batches.js';
import {unitScreenHeight} from './distance-lod.js';
import {selectionColorHex} from './selection-overlays.js';

const MAX_UNITS=16;
const BLOCKER_REFRESH=.08;
const blockProjection=new THREE.Vector3();

function screenBounds(camera,point,radius,target){
  blockProjection.copy(point).applyMatrix4(camera.matrixWorldInverse);
  const depth=-blockProjection.z;
  if(depth+radius<camera.near||depth-radius>camera.far)return false;
  const lens=camera.projectionMatrix.elements,d=Math.max(camera.near,depth),near=Math.max(camera.near,depth-radius);
  target.x=blockProjection.x*lens[0]/d-lens[8];
  target.y=blockProjection.y*lens[5]/d-lens[9];
  target.rx=(lens[0]+Math.abs(target.x))*radius/near;
  target.ry=(lens[5]+Math.abs(target.y))*radius/near;
  target.near=depth-radius;
  target.far=depth+radius;
  return Math.abs(target.x)<1+target.rx&&Math.abs(target.y)<1+target.ry;
}

function canCover(blocker,unit){
  return blocker.near<unit.far&&Math.abs(blocker.x-unit.x)<blocker.rx+unit.rx&&
    Math.abs(blocker.y-unit.y)<blocker.ry+unit.ry;
}

function classicOutlineMaterial(mask,texel){
  return new THREE.ShaderMaterial({
    transparent:true,depthTest:false,depthWrite:false,toneMapped:false,
    uniforms:{mask:{value:mask},texel},
    vertexShader:`varying vec2 maskUv;void main(){maskUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
      uniform sampler2D mask;uniform vec2 texel;varying vec2 maskUv;
      void main(){
        vec4 center=texture2D(mask,maskUv);
        vec4 r=texture2D(mask,maskUv+vec2(texel.x,0.));
        vec4 l=texture2D(mask,maskUv-vec2(texel.x,0.));
        vec4 t=texture2D(mask,maskUv+vec2(0.,texel.y));
        vec4 b=texture2D(mask,maskUv-vec2(0.,texel.y));
        vec4 sum=r+l+t+b;
        float opacity=max(max(r.a,l.a),max(t.a,b.a))*(1.-center.a)*.94;
        gl_FragColor=vec4(sum.rgb/max(.001,sum.a),opacity);
        #include <colorspace_fragment>
      }`,
  });
}

export class UnitOcclusion {
  constructor(view){
    this.view=view;
    this.actors=[];
    this.actorSlots=[];
    this.blockers=new Map();
    this.bounds={};
    this.sphere=new THREE.Sphere();
    this.point=new THREE.Vector3();
    this.matrix=new THREE.Matrix4();
    this.blockersDirty=true;
    this.nextBlockers=0;
    this.selectionKey='';
  }

  initialize(){
    const Target=this.view.renderer.isWebGPURenderer?THREE.RenderTarget:THREE.WebGLRenderTarget;
    this.target=new Target(1,1,{depthBuffer:true,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
    this.maskScene=new THREE.Scene();
    this.maskScene.background=null;
    this.texel={value:new THREE.Vector2()};
    // Scenery writes depth only. Unit silhouettes use the opposite depth test.
    this.blockerMaterial=basicMaterial({colorWrite:false,side:THREE.DoubleSide,toneMapped:false});
    this.overlay=new THREE.Mesh(new THREE.PlaneGeometry(2,2),nodeRuntime()?.createSelectionOutlineMaterial(this.target.texture,this.texel)||classicOutlineMaterial(this.target.texture,this.texel));
    this.overlay.frustumCulled=false;
    this.overlay.renderOrder=10000;
    this.overlay.visible=false;
    this.view.scene.add(this.overlay);
  }

  collectActors(){
    const {sim,camera,nodes,selection}=this.view;
    this.actors.length=0;
    for(const id of selection){
      const node=nodes.get(id);
      if(!node?.visible||!node.userData.batch)continue;
      const unit=sim.get(id);
      if(!unit||unit.kind!=='unit'||unit.owner<0||!(unit.hp>0)||unit.embarked)continue;
      if(unit.owner!==0&&!sim.isVisible(unit.x,unit.z))continue;
      const batch=node.userData.batch;
      if(!batch)continue;
      const actor=this.actorSlots[this.actors.length]??={bounds:{}};
      const height=unitScreenHeight(unit.type);
      this.point.copy(node.position).y+=height*.5;
      if(!screenBounds(camera,this.point,Math.max(height,(unit.r||1)*2.2)*.85,actor.bounds))continue;
      let partIndex=batch.renderIds.indexOf(id),parts=batch.parts;
      if(partIndex<0){partIndex=batch.farRenderIds.indexOf(id);parts=batch.farParts;}
      if(partIndex<0)continue;
      actor.id=id;actor.node=node;actor.unit=unit;actor.parts=parts;actor.row=partIndex;
      this.actors.push(actor);
      if(this.actors.length===MAX_UNITS)break;
    }
  }

  addBlocker(mesh){
    if(!mesh?.visible||!mesh.isMesh||mesh.material?.transparent||mesh.material?.depthWrite===false)return;
    const geometry=mesh.geometry;
    if(!geometry.boundingSphere)geometry.computeBoundingSphere();
    const bounds=geometry.boundingSphere;
    if(!bounds||!Number.isFinite(bounds.radius))return;
    mesh.updateWorldMatrix(true,false);
    for(let index=0,count=mesh.isInstancedMesh?mesh.count:1;index<count;index++){
      if(mesh.isInstancedMesh){mesh.getMatrixAt(index,this.matrix);this.matrix.premultiply(mesh.matrixWorld);}
      else this.matrix.copy(mesh.matrixWorld);
      this.sphere.copy(bounds).applyMatrix4(this.matrix);
      if(!screenBounds(this.view.camera,this.sphere.center,this.sphere.radius,this.bounds)||
        !this.actors.some(actor=>canCover(this.bounds,actor.bounds)))continue;
      this.addBlockerMatrix(geometry,this.matrix);
    }
  }

  addBlockerMatrix(geometry,matrix){
    let batch=this.blockers.get(geometry);
    if(!batch){
      batch={mesh:new THREE.InstancedMesh(geometry,this.blockerMaterial,16),capacity:16};
      batch.mesh.count=0;batch.mesh.frustumCulled=false;
      this.maskScene.add(batch.mesh);
      this.blockers.set(geometry,batch);
    }
    if(batch.mesh.count===batch.capacity){
      const old=batch.mesh;
      batch.capacity*=2;
      batch.mesh=new THREE.InstancedMesh(geometry,this.blockerMaterial,batch.capacity);
      batch.mesh.frustumCulled=false;
      batch.mesh.count=old.count;
      batch.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      old.removeFromParent();
      old.dispose();
      this.maskScene.add(batch.mesh);
    }
    batch.mesh.setMatrixAt(batch.mesh.count++,matrix);
    batch.lastUsed=this.view.clock;
  }

  refreshBlockers(){
    const view=this.view,{terrainDetails}=view;
    for(const {mesh} of this.blockers.values())mesh.count=0;
    const buildings=view.sim.candidatesFor('building');
    for(const building of buildings){
      const node=view.nodes.get(building.id);
      if(node?.visible)node.traverseVisible(mesh=>{if(!mesh.userData.selection)this.addBlocker(mesh);});
    }
    for(const forest of view.forest??[]){
      for(const set of forest.sets)for(const part of set.parts)this.addBlocker(part);
    }
    for(const wall of view.wallVisuals?.meshes??[])this.addBlocker(wall);
    for(const {mesh} of terrainDetails?.cliffWallMeshes??[])this.addBlocker(mesh);
    for(const {mesh} of terrainDetails?.mountainMeshes??[])this.addBlocker(mesh);
    for(const mesh of [terrainDetails?.ridgeCapMesh,terrainDetails?.cliffSpurMesh,terrainDetails?.cliffCapMesh])this.addBlocker(mesh);

    // Include the terrain only if it can rise between the camera and an actor.
    // This skips the extra pass for an open formation on flat ground.
    const camera=view.camera.position;
    const terrainCanCover=this.actors.some(({node,unit})=>{
      const {x,y,z}=node.position,height=unitScreenHeight(unit.type),dx=x-camera.x,dz=z-camera.z;
      const steps=Math.ceil(Math.hypot(dx,dz)/1.8);
      for(let step=1;step<steps;step++){
        const t=step/steps;
        if(view.groundHeight(camera.x+dx*t,camera.z+dz*t)>THREE.MathUtils.lerp(camera.y,y+height*.2,t))return true;
      }
      return false;
    });
    if(terrainCanCover&&view.groundSurface?.visible)this.addBlocker(view.groundSurface);
    this.hasBlockers=false;
    for(const [geometry,batch] of this.blockers){
      const {mesh}=batch;
      mesh.visible=mesh.count>0;
      if(mesh.visible){
        mesh.instanceMatrix.needsUpdate=true;
        this.hasBlockers=true;
      }else if(view.clock-batch.lastUsed>2){
        mesh.removeFromParent();
        mesh.dispose();
        this.blockers.delete(geometry);
      }
    }
  }

  syncMaskActors(){
    let slot=0;
    this.masks??=[];
    for(const {unit,parts,row} of this.actors){
      for(const part of parts){
        if(part.material?.transparent)continue;
        let mask=this.masks[slot];
        if(mask?.part!==part){
          if(mask){mask.mesh.removeFromParent();mask.mesh.material.dispose();}
          const material=basicMaterial({depthFunc:THREE.GreaterDepth,depthWrite:false,toneMapped:false});
          const mesh=new THREE.Mesh(part.geometry,material);
          mesh.frustumCulled=false;
          mesh.matrixAutoUpdate=false;
          mesh.renderOrder=1;
          const rig=part.userData.rigidRig,rigRow={value:row};
          if(rig){
            if(material.isNodeMaterial)nodeRuntime().rigidPose(material,rig,rigRow);
            else{
              material.onBeforeCompile=shader=>applyRigShader(shader,rig.uniform,rigRow);
              material.customProgramCacheKey=()=> 'unit-occlusion-rig';
            }
          }
          mask={mesh,part,rig,rigRow};
          this.masks[slot]=mask;
          this.maskScene.add(mesh);
        }
        const {mesh,rig,rigRow}=mask;
        mesh.visible=true;
        mesh.material.color.setHex(selectionColorHex(this.view.sim,unit));
        if(rig){rigRow.value=row;mesh.matrix.copy(part.matrixWorld);}
        else{part.getMatrixAt(row,mesh.matrix);mesh.matrix.premultiply(part.matrixWorld);}
        mesh.matrixWorldNeedsUpdate=true;
        slot++;
      }
    }
    for(let i=slot;i<this.masks.length;i++)this.masks[i].mesh.visible=false;
  }

  update(menu){
    if(this.overlay)this.overlay.visible=false;
    if(this.failed)return;
    try{this.renderMask(menu);}
    catch(error){
      this.failed=true;
      this.dispose();
      console.warn('Selected-unit outlines could not render.',error);
    }
  }

  renderMask(menu){
    this.actors.length=0;
    if(menu||!this.view.selection.size){this.selectionKey='';return;}
    this.collectActors();
    if(!this.actors.length){this.selectionKey='';return;}
    if(!this.target)this.initialize();
    const key=this.actors.map(actor=>actor.id).join(',');
    const view=this.view;
    if(this.blockersDirty||key!==this.selectionKey||view.clock>=this.nextBlockers){
      this.refreshBlockers();
      this.selectionKey=key;
      this.nextBlockers=view.clock+BLOCKER_REFRESH;
      this.blockersDirty=false;
    }
    if(!this.hasBlockers)return;
    const renderer=view.renderer;
    const width=view.container.clientWidth||1,height=view.container.clientHeight||1;
    const scale=Math.min(.8,960/Math.max(width,height));
    this.target.setSize(Math.max(1,Math.ceil(width*scale)),Math.max(1,Math.ceil(height*scale)));
    this.texel.value.set(1.6/width,1.6/height);
    this.syncMaskActors();
    const previous=renderer.getRenderTarget(),autoClear=renderer.autoClear,alpha=renderer.getClearAlpha();
    const clearColor=renderer.getClearColor(this.clearColor??=new THREE.Color());
    try{
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0,0);
      renderer.autoClear=true;
      renderer.render(this.maskScene,view.camera);
      this.overlay.visible=true;
    }finally{
      renderer.setRenderTarget(previous);
      renderer.setClearColor(clearColor,alpha);
      renderer.autoClear=autoClear;
    }
  }

  reset(){
    this.blockersDirty=true;
    this.selectionKey='';
    this.actors.length=0;
    this.actorSlots.length=0;
    if(this.overlay)this.overlay.visible=false;
    for(const {mesh} of this.blockers.values()){mesh.removeFromParent();mesh.dispose();}
    this.blockers.clear();
    for(const {mesh} of this.masks??[]){mesh.removeFromParent();mesh.material.dispose();}
    this.masks=[];
  }

  dispose(){
    this.reset();
    this.overlay?.removeFromParent();
    this.overlay?.geometry.dispose();
    this.overlay?.material.dispose();
    this.target?.dispose();
    this.blockerMaterial?.dispose();
    this.overlay=this.target=this.blockerMaterial=this.maskScene=null;
  }
}
