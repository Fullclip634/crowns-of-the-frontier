import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {standardMaterial} from './render-runtime.js';
import {wallConnections,wallSupportConnections,wallTreeConnections,isWallCorner} from './walls.js';
import {markInstancePrefix} from './render-batches.js';
import {terrainFloor} from './building-grounding.js';
import {wallTier,wallTierStyle,FORTIFIED_WALL_TECH} from './fortified-walls.js';
import {buildingDamageStage} from './building-damage-visuals.js';

// Sharpened tapered timber log stake geometry WITH fused horizontal lashing
// rails (total height 1.0, Y from -0.5 to +0.5) so adjacent instanced stakes
// interlock into a continuous lashed palisade wall in EXACTLY 1 draw batch!
function createStakeGeometry(){
  const shaft=new THREE.CylinderGeometry(.112,.132,.80,7);
  shaft.translate(0,-.10,0);
  const tip=new THREE.ConeGeometry(.112,.20,7);
  tip.translate(0,.40,0);
  const lowRail=new THREE.BoxGeometry(.34,.045,.30);
  lowRail.translate(0,-.24,0);
  const midRail=new THREE.BoxGeometry(.34,.045,.30);
  midRail.translate(0,.12,0);
  const parts=[shaft,tip,lowRail,midRail].map(g=>{
    const f=g.index?g.toNonIndexed():g;
    if(f!==g)g.dispose();
    for(const name of Object.keys(f.attributes))if(!['position','normal','uv'].includes(name))f.deleteAttribute(name);
    return f;
  });
  const merged=mergeGeometries(parts);
  for(const p of parts)p.dispose();
  merged.computeVertexNormals();
  return merged;
}

// Connected walls use shared instanced batches rather than a new mesh and
// material per connection: sharpened weathered timber palisade stakes in
// Age 1-2, crenellated brown stone masonry in Castle Age, and towering
// silver fortified masonry after upgrade.
export class WallVisuals{
  constructor(view){
    this.view=view;
    this.group=new THREE.Group();
    this.group.name='Connected stone walls';
    view.objects.add(this.group);
    this.capacity=0;
    this.links=[];
    this.revision=-1;
    this.matrix=new THREE.Matrix4();
    this.tint=new THREE.Color();
    this.palisadeMaterial=null;
    this.stakeGeo=null;
    this.lastHashA=0;
    this.lastHashB=0;
    this.allocate(32);
  }
  ensurePalisadeMaterial(){
    if(!this.view.materials.wood)return null;
    if(!this.palisadeMaterial){
      // Neutral pale weathered driftwood tint over actual wood grain texture so
      // instanced palisade stakes read as carved timber rather than flat plaster.
      this.palisadeMaterial=standardMaterial({color:0xffffff,roughness:.93,metalness:0});
    }
    const woodMap=this.view.materials.wood?.map||null;
    const plasterMap=this.view.materials.plaster?.map||null;
    const map=woodMap||plasterMap||null;
    const normal=this.view.materials.wood?.normalMap||null;
    if(this.palisadeMaterial.map!==map||this.palisadeMaterial.normalMap!==normal){
      this.palisadeMaterial.map=map;
      this.palisadeMaterial.normalMap=normal;
      this.palisadeMaterial.needsUpdate=true;
    }
    return this.palisadeMaterial;
  }
  allocate(capacity){
    for(const mesh of this.meshes||[]){mesh.removeFromParent();mesh.dispose();}
    this.capacity=capacity;
    this.stone=new THREE.InstancedMesh(this.view.geo.box,this.view.materials.stone,capacity*7);
    this.foundation=new THREE.InstancedMesh(this.view.geo.box,this.view.materials.stoneDark,capacity);
    const palMat=this.ensurePalisadeMaterial();
    if(palMat){
      if(!this.stakeGeo)this.stakeGeo=createStakeGeometry();
      this.palisade=new THREE.InstancedMesh(this.stakeGeo,palMat,capacity*12);
      this.meshes=[this.stone,this.foundation,this.palisade];
    }else{
      this.palisade=null;
      this.meshes=[this.stone,this.foundation];
    }
    for(const mesh of this.meshes){
      mesh.count=0;
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.frustumCulled=false;
      mesh.userData.wallIds=[];
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0,this.tint.setHex(0xffffff));
      this.group.add(mesh);
    }
    this.lastHashA=0;
    this.lastHashB=0;
    this.lastVisible=-1;
  }
  piece(mesh,link,start,end,groundA,groundB,y,height,depth,color){
    if(mesh.count>=mesh.instanceMatrix.count)return;
    const dx=end.x-start.x,dz=end.z-start.z,len=Math.hypot(dx,dz);
    if(len<.01)return;
    const index=mesh.count++,cx=(start.x+end.x)/2,cz=(start.z+end.z)/2;
    this.matrix.set(dx,0,-dz/len*depth,cx,groundB-groundA,height,0,(groundA+groundB)/2+y,dz,0,dx/len*depth,cz,0,0,0,1);
    mesh.setMatrixAt(index,this.matrix);
    mesh.userData.wallIds[index]=link.a.type==='wall'?link.a.id:link.b.id;
    mesh.setColorAt(index,this.tint.setHex(color));
  }
  stake(mesh,link,x,z,yCenter,height,width,depth,dx,dz,color,lean=0){
    if(mesh.count>=mesh.instanceMatrix.count)return;
    const index=mesh.count++;
    const sx=-dz*depth,sz=dx*depth;
    this.matrix.set(
      dx*width,lean*dx,sx,x,
      0,height,0,yCenter,
      dz*width,lean*dz,sz,z,
      0,0,0,1,
    );
    mesh.setMatrixAt(index,this.matrix);
    mesh.userData.wallIds[index]=link.a.type==='wall'?link.a.id:link.b.id;
    mesh.setColorAt(index,this.tint.setHex(color));
  }
  update(menu){
    const v=this.view,fogVersion=v.fogTexture?.version??0;
    const revisionChanged=this.revision!==v.sim.revision||this.entities!==v.sim.entities;
    let tierVersion=0;
    const players=v.sim.players;
    if(players)for(let i=0;i<players.length;i++){
      tierVersion=tierVersion*64+Math.min(3,players[i]?.age||0)*16+Math.min(15,(players[i]?.tech?.[FORTIFIED_WALL_TECH]||0)+1);
    }
    if(revisionChanged){
      const buildings=typeof v.sim.candidatesFor==='function'?v.sim.candidatesFor('building'):v.sim.entities;
      let hasWall=false,hasGate=false;
      for(const e of buildings)if(e.hp>0&&e.kind==='building'){if(e.type==='wall'){hasWall=true;break;}if(e.type==='gate')hasGate=true;}
      this.links=hasWall||hasGate?[...wallConnections(buildings),...(hasWall?wallTreeConnections(v.sim.entities):[]),...(hasWall?wallSupportConnections(v.sim.entities):[])].filter(link=>link.gap>.015||Math.hypot(link.end.x-link.start.x,link.end.z-link.start.z)<.12):[];
      this.revision=v.sim.revision;this.entities=v.sim.entities;
    }
    const shown=e=>menu||e.owner===0||v.sim.isVisible(e.x,e.z);
    const tierOf=link=>{
      const ta=wallTier(v.sim,link.a),tb=wallTier(v.sim,link.b);
      if(ta==='fortified'||tb==='fortified')return 'fortified';
      const wa=link.a.type==='wall'||link.a.type==='gate',wb=link.b.type==='wall'||link.b.type==='gate';
      if((wa&&ta==='palisade')||(wb&&tb==='palisade'))if((!wa||ta==='palisade')&&(!wb||tb==='palisade'))return 'palisade';
      return 'stone';
    };
    let damageHash=0;
    for(let i=0;i<this.links.length;i++){
      const link=this.links[i],dmg=Math.max(buildingDamageStage(link.a),buildingDamageStage(link.b));
      if(dmg)damageHash=(Math.imul(damageHash,31)+((i+1)*3+dmg))|0;
    }
    if(!revisionChanged&&this.lastMenu===menu&&this.lastFogVersion===fogVersion&&this.lastCount===this.links.length&&this.lastTierVersion===tierVersion&&this.lastDamageHash===damageHash)return;
    this.lastMenu=menu;this.lastFogVersion=fogVersion;this.lastCount=this.links.length;this.lastTierVersion=tierVersion;this.lastDamageHash=damageHash;
    let capacity=this.capacity;while(capacity<this.links.length)capacity*=2;if(capacity!==this.capacity)this.allocate(capacity);

    // Zero-allocation numeric dirty hash replaces per-revision string concatenation.
    let hashA=17,hashB=31,visible=0;
    for(let i=0;i<this.links.length;i++){
      const link=this.links[i];
      const vis=shown(link.a)&&shown(link.b)?1:0;
      if(!vis)continue;
      const prog=Math.min(link.a.progress??1,link.b.progress??1);
      if(prog<=0)continue;
      visible++;
      const tierCode=tierOf(link)==='fortified'?2:tierOf(link)==='palisade'?1:0;
      const dmg=Math.max(buildingDamageStage(link.a),buildingDamageStage(link.b));
      hashA=(Math.imul(hashA,37)+link.a.id*7+link.b.id*13+Math.round(link.start.x*100)*3+Math.round(link.end.x*100)*5)|0;
      hashB=(Math.imul(hashB,41)+Math.round(link.start.z*100)*7+Math.round(link.end.z*100)*11+Math.round(prog*1000)*3+tierCode*17+dmg*53)|0;
    }
    if(visible===this.lastVisible&&hashA===this.lastHashA&&hashB===this.lastHashB)return;
    this.lastVisible=visible;this.lastHashA=hashA;this.lastHashB=hashB;

    for(const mesh of this.meshes){mesh.count=0;mesh.userData.wallIds.length=0;}
    for(const link of this.links){
      if(!shown(link.a)||!shown(link.b))continue;
      const progress=Math.min(link.a.progress??1,link.b.progress??1);
      if(progress<=0)continue;
      const tier=tierOf(link),style=wallTierStyle(tier);
      const dmg=Math.max(buildingDamageStage(link.a),buildingDamageStage(link.b));
      const asym=((link.a.id*7+link.b.id*13)%3)-1;
      const ga=v.entityHeight(link.a),gb=v.entityHeight(link.b);
      const span=Math.hypot(link.end.x-link.start.x,link.end.z-link.start.z);
      const d=Math.hypot(link.b.x-link.a.x,link.b.z-link.a.z);
      const dx=span>.001?(link.end.x-link.start.x)/span:(link.b.x-link.a.x)/d;
      const dz=span>.001?(link.end.z-link.start.z)/span:(link.b.z-link.a.z)/d;
      const inA=isWallCorner(v.sim,link.a)?.32:.08,inB=isWallCorner(v.sim,link.b)?.32:.08;
      const start={x:link.start.x-dx*inA,z:link.start.z-dz*inA},end={x:link.end.x+dx*inB,z:link.end.z+dz*inB};
      const land=v.landscape||{surfaceHeightAt:(x,z)=>v.groundHeight?.(x,z)??Math.min(ga,gb)};
      const floor=terrainFloor(land,Math.min(start.x,end.x)-1.06,Math.max(start.x,end.x)+1.06,Math.min(start.z,end.z)-1.06,Math.max(start.z,end.z)+1.06)-.12;
      if(tier==='palisade'&&this.palisade){
        this.ensurePalisadeMaterial();
        const run=Math.hypot(end.x-start.x,end.z-start.z),steps=Math.max(4,Math.min(12,Math.ceil(run/.22)));
        for(let k=0;k<steps;k++){
          const t=(k+.5)/steps,px=start.x+(end.x-start.x)*t,pz=start.z+(end.z-start.z)*t,g=ga+(gb-ga)*t;
          const breachCenter=.5+asym*.1;
          const centerFrac=Math.max(0,1-Math.abs(t-breachCenter)*2.25);
          const breakScale=dmg===2?(1-centerFrac*.70-((k*17)%10)/45):dmg===1?(1-centerFrac*.36-((k*13)%7)/38):1;
          const vary=(.90+((k*41+link.a.id*13)%15)/100)*Math.max(.24,breakScale);
          const top=g+style.height*progress*vary,bot=Math.min(g-.40,floor);
          const shade=dmg===2?(k%3===0?0x726453:k%3===1?0x625647:0x52483b):dmg===1?(k%3===0?0x9a8973:k%3===1?0x887966:0x786b59):(k%3===0?0xc2b299:k%3===1?0xae9f87:0x9b8c75);
          const lean=dmg===2?(((k%2)*2-1)*.08):(((k+link.a.id)%3-1)*.015);
          this.stake(this.palisade,link,px,pz,(top+bot)*.5,Math.max(.34,top-bot),1.05,1.05,dx,dz,shade,lean);
        }
        continue;
      }
      const stoneTint=dmg===2?(tier==='fortified'?0x6c727c:0x827b71):dmg===1?(tier==='fortified'?0x8c939e:0xc4bbb0):style.color;
      const depth=Math.max(.42,Math.max(ga,gb)+.29-floor);
      this.piece(this.foundation,link,start,end,ga,gb,.29-depth/2,depth,style.foundationDepth,dmg===2?0x68635c:style.foundationColor);
      if(dmg===2&&progress>.8){
        // Critically breached masonry connector with deterministic per-link asymmetry.
        const b1=.24+asym*.05,b2=.74+asym*.04;
        const p1={x:start.x+(end.x-start.x)*b1,z:start.z+(end.z-start.z)*b1};
        const p2={x:start.x+(end.x-start.x)*b2,z:start.z+(end.z-start.z)*b2};
        const g1=ga+(gb-ga)*b1,g2=ga+(gb-ga)*b2;
        this.piece(this.stone,link,start,p1,ga,g1,style.bodyY*.74,style.height*.74,style.depth,stoneTint);
        this.piece(this.stone,link,p2,end,g2,gb,style.bodyY*.78,style.height*.78,style.depth,stoneTint);
        this.piece(this.stone,link,p1,p2,g1,g2,style.bodyY*.34,style.height*.34,style.depth*.92,0x645e56);
        continue;
      }
      const hScale=dmg===1?.86:1;
      this.piece(this.stone,link,start,end,ga,gb,style.bodyY*progress*hScale,style.height*progress*hScale,style.depth,stoneTint);
      if(progress>.8&&dmg===0){
        const corniceY=(style.bodyY+style.height/2-.02)*progress;
        // Corbelled parapet string-course capping the wall connector seamlessly.
        this.piece(this.stone,link,start,end,ga,gb,corniceY,.20,style.depth+.08,stoneTint);
        // Symmetrical front & back crenellated merlons matching sculpted wall height.
        const merlonHalf=Math.min(.27,Math.max(.14,link.gap*.34));
        const midX=(start.x+end.x)/2,midZ=(start.z+end.z)/2;
        const nx=-dz,nz=dx,edgeOff=Math.max(.25,style.depth*.36);
        const capThick=Math.min(.32,style.depth*.22);
        for(const side of [-1,1]){
          const capA={x:midX-dx*merlonHalf+nx*side*edgeOff,z:midZ-dz*merlonHalf+nz*side*edgeOff};
          const capB={x:midX+dx*merlonHalf+nx*side*edgeOff,z:midZ+dz*merlonHalf+nz*side*edgeOff};
          this.piece(this.stone,link,capA,capB,ga,gb,style.capY*progress,style.capHeight*progress,capThick,stoneTint);
        }
      }else if(progress>.8&&dmg===1){
        // One surviving chipped merlon on a damaged masonry connector.
        const mid={x:start.x+(end.x-start.x)*(asym>=0?.25:.75),z:start.z+(end.z-start.z)*(asym>=0?.25:.75)};
        const half=Math.min(.22,Math.max(.12,link.gap*.24));
        const gMid=ga+(gb-ga)*(asym>=0?.25:.75);
        this.piece(this.stone,link,{x:mid.x-dx*half,z:mid.z-dz*half},{x:mid.x+dx*half,z:mid.z+dz*half},gMid,gMid,style.capY*hScale*.96,style.capHeight*.78,style.depth*.86,stoneTint);
      }
    }
    for(const mesh of this.meshes){
      markInstancePrefix(mesh);
      mesh.boundingSphere=null;
      if(mesh.instanceColor&&mesh.count>0){
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0,mesh.count*3);
        mesh.instanceColor.needsUpdate=true;
      }
    }
    const activeBatches=this.palisade?((this.stone.count>0?2:0)+(this.palisade.count>0?1:0)||2):2;
    v.wallDiagnostics={connections:this.links.length,visible,batches:activeBatches,stoneInstances:this.stone.count,palisadeInstances:this.palisade?.count||0};
  }
  dispose(){
    for(const mesh of this.meshes){mesh.removeFromParent();mesh.dispose();}
    this.stakeGeo?.dispose();this.stakeGeo=null;
    this.palisadeMaterial?.dispose();this.palisadeMaterial=null;
    this.group.removeFromParent();
  }
}
