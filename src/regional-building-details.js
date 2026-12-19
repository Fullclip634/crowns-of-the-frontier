import * as THREE from 'three';
import {DOCK_PIER_OFFSET} from './naval-spacing.js';

function piece(root,geometry,material,x,y,z,sx,sy,sz){
  const mesh=new THREE.Mesh(geometry,material);
  mesh.position.set(x,y,z);
  mesh.scale.set(sx,sy,sz);
  mesh.castShadow=mesh.receiveShadow=true;
  root.add(mesh);
  return mesh;
}

function shapes(view,root){
  const {box,cylinder,roof3d,dome3d}=view.geo;
  return {
    block:(m,...dims)=>piece(root,box,m,...dims),
    round:(m,...dims)=>piece(root,cylinder,m,...dims),
    roof:(m,...dims)=>piece(root,roof3d,m,...dims),
    dome:(m,...dims)=>piece(root,dome3d,m,...dims),
  };
}

function staticBounds(root,includePier=false){
  const bounds=new THREE.Box3(),box=new THREE.Box3(),local=new THREE.Matrix4();
  root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert();
  const visit=node=>{
    if(node.userData.windmill||(!includePier&&node.userData.dockPier)||node.userData.flag)return;
    if(node.isMesh){
      if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
      local.multiplyMatrices(inverse,node.matrixWorld);
      bounds.union(box.copy(node.geometry.boundingBox).applyMatrix4(local));
    }
    for(const child of node.children)visit(child);
  };
  visit(root);
  return bounds;
}

export function rebuildRegionalMill(view,root){
  let rotor;
  root.traverse(node=>{if(node.userData.windmill)rotor=node;});
  if(!rotor)return;
  // Use the visible body and roof to keep the entire sweep in front.
  const body=staticBounds(root),axle=rotor.position;
  const radius=Math.min(2.35,axle.y-.18);
  if(body.isEmpty()||radius<=.5)return;
  const oldZ=axle.z;
  axle.z=Math.max(oldZ,body.max.z+.28);
  rotor.clear();
  const {block}=shapes(view,root),m=view.materials;
  block(m.darkwood,axle.x,axle.y,(oldZ+axle.z)/2,.29,.29,axle.z-oldZ+.24).userData.windmillMount=true;
  shapes(view,rotor).round(m.iron,0,0,0,.24,.25,.24).rotateX(Math.PI/2);
  for(let i=0;i<4;i++){
    const arm=new THREE.Group();
    arm.rotation.z=Math.PI/4+i*Math.PI/2;
    rotor.add(arm);
    const sail=shapes(view,arm);
    sail.block(m.darkwood,0,radius*.5,0,.12,radius,.13);
    sail.block(m.canvas,.21,radius*.64,.015,.44,radius*.61,.055);
    for(const y of [.35,.56,.77,.94])sail.block(m.wood,.21,radius*y,.06,.49,.065,.065);
    sail.block(m.wood,.43,radius*.64,.056,.055,radius*.64,.07);
  }
}

export function addJadeDockPier(view,root){
  let wharf;
  root.traverse(node=>{if(node.userData.dockPier)wharf=node;});
  if(!wharf)return;
  delete wharf.userData.dockPier;
  const pier=new THREE.Group();
  pier.name='Water-facing Jade jetty';
  pier.userData.dockPier=true;
  root.add(pier);
  const {block,round}=shapes(view,pier),m=view.materials;
  block(m.wood,DOCK_PIER_OFFSET,.52,0,3,.24,1.68);
  for(const x of [2.05,4.28])for(const z of [-.69,.69]){
    round(m.darkwood,x,-.64,z,.135,2.95,.135);
    block(m.lacquer,x,.67,z,.23,.16,.23);
  }
  for(let x=1.74;x<4.6;x+=.34)block(m.darkwood,x,.654,0,.035,.026,1.68);
}

export function addJadeCastleBanner(view,root,owner){
  const team=view.teamMaterials[owner],{cloth3d,cylinder}=view.geo;
  if(!team||!cloth3d||!cylinder)return;

  // Extend the authored gold finial on the front-left pagoda tower.
  const x=-3.45,z=3.45,base=5.84,top=6.85,width=1.12,height=.62;
  piece(root,cylinder,view.materials.gold,x,(base+top)*.5,z,.045,top-base,.045);
  const banner=piece(root,cloth3d,team,x+width*.47,top-height*.55,z,width,height,1);
  banner.userData.flag=true;
}

export function supportIronholdOreCart(view,root){
  const {block,round}=shapes(view,root),m=view.materials;
  for(const z of [.84,1.86]){
    block(m.darkwood,-.82,.047,z,1.75,.11,.14);
    for(const x of [-1.29,-.35])round(m.iron,x,.17,z,.17,.12,.17).rotateX(Math.PI/2);
  }
}

function bannerMounts(root){
  const bounds=staticBounds(root);
  if(bounds.isEmpty())return [];
  const body=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  const span=Math.min(body.x*.65,3.6),width=Math.min(.76,span*.25);
  const mounts=[],ray=new THREE.Raycaster(),origin=new THREE.Vector3(),direction=new THREE.Vector3();
  const meshes=[];
  const collect=node=>{
    if(node.userData.windmill||node.userData.windmillMount||node.userData.dockPier||node.userData.flag)return;
    if(node.isMesh&&node.material.side===THREE.FrontSide)meshes.push(node);
    for(const child of node.children)collect(child);
  };
  collect(root);
  // Find the facade behind each banner instead of hanging it from the roof's bounding box.
  for(const side of [-1,1]){
    direction.set(0,0,-side).transformDirection(root.matrixWorld);
    const before=mounts.length;
    for(const x of [center.x-span*.37,center.x+span*.37,center.x]){
      if(x===center.x&&mounts.length>before)break;
      for(const fraction of [.50,.39,.30,.61,.23]){
        const y=bounds.min.y+body.y*fraction;
        origin.set(x,y,(side>0?bounds.max.z:bounds.min.z)+side);
        ray.set(root.localToWorld(origin),direction);
        const hit=ray.intersectObjects(meshes,false)[0];
        if(!hit)continue;
        const z=root.worldToLocal(hit.point).z+side*.04;
        mounts.push({side,x,y,z,width});
        break;
      }
    }
  }
  return mounts;
}

export function addRegionalBanners(view,root,e){
  const team=view.teamMaterials[e.owner],m=view.materials;
  if(!team||!view.geo.box||!view.geo.cylinder)return;
  const faction=view.sim.players[e.owner]?.faction;
  const {architectureAge,detail}=root.userData.model3d;
  const key=[faction,e.type,architectureAge,detail].join(':');
  view.regionalBannerMounts??=new Map();
  if(!view.regionalBannerMounts.has(key))view.regionalBannerMounts.set(key,bannerMounts(root));
  const {block,round}=shapes(view,root);
  for(const {side,x,y,z,width} of view.regionalBannerMounts.get(key)){
    block(m.darkwood,x,y+.46,z,width+.18,.09,.12);
    block(team,x,y,z,width,.84,.075).userData.regionalBanner=side;
    block(m.gold,x,y-.35,z+side*.052,width*.88,.075,.04);
    if(faction==='raven'){
      round(team,x,y+.03,z+side*.075,.34,.1,.34).rotateX(Math.PI/2);
      round(m.iron,x,y+.03,z+side*.14,.085,.045,.085).rotateX(Math.PI/2);
    }
  }
}

export function matchRegionalAgeHeight(root,early,limit=1.24){
  if(!early)return;
  const prevBox=staticBounds(early.template);
  const includePier=prevBox.isEmpty();
  const previous=(includePier?staticBounds(early.template,true):prevBox).getSize(new THREE.Vector3()).y*(early.scale||1);
  const current=staticBounds(root,includePier).getSize(new THREE.Vector3()).y*(root.scale.y||1);
  if(current>.5)root.scale.y*=Math.min(limit,Math.max(1,previous/current));
}

export function useAuthoredSmithChimney(root){
  // The legacy forge stack is baked into the brick mesh with the furnace.
  const summit=new THREE.Vector3(),point=new THREE.Vector3();
  let top=-Infinity;
  root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert();
  root.traverse(part=>{
    if(!part.isMesh||part.userData.assetMaterial!=='brick')return;
    const matrix=inverse.clone().multiply(part.matrixWorld),positions=part.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(positions,i).applyMatrix4(matrix);
      if(Math.abs(point.x-1.2)<.65&&Math.abs(point.z-1.3)<.65&&point.y>top){
        top=point.y;
        summit.copy(point);
      }
    }
  });
  if(Number.isFinite(top)){
    summit.x=1.2;
    summit.z=1.3;
    summit.y+=.08;
    root.userData.chimneyOutlet=summit;
  }
}

export function makeRegionalLandmark(view,e,faction,age){
  if(!view.geo.roof3d||!view.geo.dome3d||age<2)return null;
  const sun=faction==='sun'&&e.type==='keep';
  const raven=faction==='raven'&&['keep','wonder'].includes(e.type);
  if(!sun&&!raven)return null;
  const root=new THREE.Group(),m=view.materials,team=view.teamMaterials[e.owner];
  const {block,round,roof,dome}=shapes(view,root);
  const r=e.r,imperial=age===3,trim=imperial?m.gold:m.iron;
  block(m.stoneDark,0,-.07,0,r*1.64,.86,r*1.54);
  let flagMount;
  if(sun){
    // Sandstone citadel with a central domed sanctuary and stepped corner towers.
    block(m.stone,0,r*.48,-r*.12,r*1.24,r*.97,r*1.16);
    block(m.stoneDark,0,r*.72,-r*.12,r*1.27,.19,r*1.19);
    round(m.stone,0,r*1.04,-r*.12,r*.31,r*.20,r*.31);
    dome(imperial?m.gold:view.roofMaterials[e.owner],0,r*1.14,-r*.12,r*.32,r*.43,r*.32);
    round(trim,0,r*1.59,-r*.12,.12,.36,.12);
    for(const x of [-r*.56,r*.56])for(const z of [-r*.49,r*.47]){
      round(m.stone,x,r*.40,z,r*.23,r*.94,r*.23);
      round(m.stoneDark,x,r*.80,z,r*.25,.19,r*.25);
      round(m.stone,x,r*.88,z,r*.26,.24,r*.26);
      for(let i=0;i<8;i++){
        const a=i*Math.PI/4;
        block(m.stone,x+Math.cos(a)*r*.19,r*.94,z+Math.sin(a)*r*.19,.30,.34,.30);
      }
    }
    // The roof deck and the four towers share a continuous defensive parapet.
    for(const z of [-r*.665,r*.425]){
      block(m.stone,0,r*1.005,z,r*1.15,r*.11,r*.07);
      for(const x of [-.33,-.165,0,.165,.33])block(m.stone,x*r,r*1.08,z,r*.083,r*.07,r*.079);
    }
    for(const x of [-r*.585,r*.585]){
      block(m.stone,x,r*1.005,-r*.12,r*.07,r*.11,r*.98);
      for(const z of [-.43,-.275,-.12,.035,.19])block(m.stone,x,r*1.08,z*r,r*.079,r*.07,r*.083);
    }
    block(m.darkwood,0,r*.20,r*.48,r*.37,r*.40,.14);
    if(view.geo.arch3d)piece(root,view.geo.arch3d,m.stone,0,.31,r*.51,r*.61,r*.52,.30);
    block(team,0,r*.56,r*.48,r*.31,r*.21,.09);
    for(const x of [-r*.29,r*.29]){
      block(m.darkwood,x,r*.71,r*.465,.14,r*.15,.08);
      block(m.stoneDark,x,r*.615,r*.473,.24,.08,.18);
    }
    for(const z of [-r*.49,r*.25])for(const side of [-1,1]){
      block(m.darkwood,side*r*.624,r*.67,z,.08,r*.18,.18);
    }
    flagMount=[-r*.56,r*.99,r*.47];
  }else{
    // Stave hall with a high central nave, low aisles and crossed ridge timbers.
    const height=r*(e.type==='wonder'?1.05:.79);
    block(m.stone,0,r*.15,0,r*1.55,r*.35,r*1.37);
    block(m.darkwood,0,height*.54,-r*.10,r*.91,height,r*1.27);
    roof(view.roofMaterials[e.owner],0,height*1.03,-r*.10,r*1.02,r*.65,r*1.43);
    for(const x of [-r*.54,r*.54]){
      block(m.wood,x,height*.36,-r*.07,r*.43,height*.7,r*1.20);
      roof(m.slate||view.roofMaterials[e.owner],x,height*.72,-r*.07,r*.49,r*.32,r*1.32);
      for(const z of [-r*.60,r*.49])block(m.darkwood,x,height*.37,z,.23,height*.78,.26);
    }
    if(e.type==='keep'){
      for(const x of [-r*.64,r*.64]){
        block(m.stone,x,r*.42,r*.44,r*.34,r*.86,r*.34);
        block(m.darkwood,x,r*.90,r*.44,r*.40,r*.22,r*.39);
        roof(m.slate,x,r*1.02,r*.44,r*.44,r*.32,r*.42);
        block(m.iron,x,r*.72,r*.615,.085,r*.20,.06);
        for(const side of [-1,1])block(m.wood,x+side*r*.13,r*.90,r*.64,.14,r*.26,.10);
      }
    }
    const front=r*.57;
    block(m.iron,0,r*.28,front,r*.33,r*.52,.13);
    block(team,0,height*.81,front,r*.40,r*.21,.1);
    for(const x of [-r*.35,r*.35]){
      block(m.wood,x,height*.55,front+.025,.17,height*.87,.13);
      round(team,x,r*.54,front+.12,.25,.09,.25).rotateX(Math.PI/2);
      round(m.iron,x,r*.54,front+.18,.075,.045,.075).rotateX(Math.PI/2);
    }
    for(const z of [front+.05,-r*.83])for(const side of [-1,1]){
      block(m.wood,side*r*.11,height*1.03+r*.57,z,.16,r*.48,.17).rotateZ(side*.57);
    }
    flagMount=[0,height*1.03+r*.64,-r*.10];
  }
  if(view.geo.cloth3d){
    const [x,y,z]=flagMount;
    round(m.darkwood,x,y+.49,z,.055,1.12,.055);
    piece(root,view.geo.cloth3d,team,x+.43,y+.77,z,.89,.58,1).userData.flag=true;
  }
  if(e.type==='keep')root.scale.set(1.19,imperial?1.48:1.38,1.19);
  root.userData.model3d={
    kind:'building',type:e.type,architectureAge:age,wallTier:'stone',volumetric:true,
    artRevision:sun?'aoe-sultanate-v1':'raven-stave-landmarks',
  };
  return root;
}
