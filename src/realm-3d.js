import * as THREE from 'three';
import {entityGroundHeight} from './entity-ground.js';
import {nodeRuntime,standardMaterial} from './render-runtime.js';
import {treeDetail,farFootprintScale,footprintScaledMatrix,treeTint} from './tree-lod.js';
import {treeDetailThreshold} from './distance-lod.js';
import {targetFrameRate} from './frame-pacing.js';
import {BUILDINGS,UNITS,seededRandom} from './data.js';
import {Landscape,buildLandscape,animateWater} from './landscape.js';
import {ensureModels,buildingModel,unitModel,resourceModel,treeModel} from './models-3d.js';
import {renderModelPortrait} from './portrait-3d.js';
import {nearViewport,markInstancePrefix,prepareViewport} from './render-batches.js';
import {applySurfaceMaterials} from './surface-assets.js';
import {attackFlight,updateFlight,FlightEffects,witnessedEffect,fireLanceFlashPoint,ironbreakerImpactPoint} from './battle-effects.js';
import {fitFarmTerrain,farmSelectionGeometry} from './farm-grounding.js';
import {groundBuildingFoundation,groundGatePortcullis,updateGatePortcullis,syncFoundationMaterials,fitBuildingSelectionRing} from './building-grounding.js';
import {wallTier,FORTIFIED_WALL_TECH} from './fortified-walls.js';
import {wallBendKind} from './walls.js';
import {treePalette,isSnowBiome,isAridBiome,isVolcanicBiome} from './terrain-biomes.js';
import {architectureAge,architectureOutdated} from './architecture-age.js';
import {shadeBattlefieldFog} from './fog-surface.js';
import {updateBridgeVisibility} from './bridge-art.js';
import {shouldGateOpen} from './gate-behavior.js';
import {updateBuildingDamageVisuals} from './building-damage-visuals.js';
import {selectionColorHex} from './selection-overlays.js';
import {fordAt} from './map-water.js';
import {retainedEpicPropGeometries} from './epic-props-art.js';
import {retainedImperialWildlifeGeometries} from './imperial-wildlife-art.js';
import {unitVisualTierKey} from './unit-upgrades.js';
import {recordSkirmisherRelease} from './skirmisher-visuals.js';
import {recordCrossbowVolley} from './crossbow-visuals.js';
import {recordIronbreakerStrike} from './ironbreaker-visuals.js';
import {ironbreakerHammerFace} from './ironhold-art.js';
import {recordWeaponStrike,weaponRoot,recordSiegeRelease} from './weapon-presentation.js';
import {animatePart} from './world-polish.js';
import {orientDockPier} from './authored-assets.js';
import {updateWildlifeVisual} from './wildlife-rig.js';

export function forestTransform(view,base,id,leaves=false,fall=null){
  const pose=view.forestPose??=new THREE.Matrix4(),rotation=view.forestRotation??=new THREE.Matrix4();pose.copy(base);
  if(fall){const t=Math.max(0,Math.min(1,(view.clock-fall.at)/1.5));rotation.makeRotationZ(t*t*1.48);pose.multiply(rotation);}
  else if(leaves&&view.settings.quality!=='low'&&!view.settings.reducedMotion&&!view.settings.reduceFoliage){
    const wind=view.atmosphereUniforms?.wind?.value;
    const wLen=wind?Math.hypot(wind.x,wind.z):0;
    const speed=wLen>.001?Math.max(.55,Math.min(2.4,wLen*.7)):1;
    const wx=wLen>.001?wind.x/wLen:1;
    const wz=wLen>.001?wind.z/wLen:0;
    const amp=.009+(view.weatherState?.amount||0)*.015;
    const primary=Math.sin(view.clock*(1.08+.14*speed)+id*.27);
    const gust=Math.sin(view.clock*(2.15+.25*speed)+id*.71)*.22;
    const sway=(primary+gust)*amp;
    rotation.makeRotationZ(sway*(wLen>.001?.75+.25*Math.abs(wx):1));
    pose.multiply(rotation);
    if(wLen>.001&&Math.abs(wz)>.08){
      const cross=view.forestCrossRotation??=new THREE.Matrix4();
      cross.makeRotationX(sway*wz*.45);
      pose.multiply(cross);
    }
  }
  return pose;
}

function forestShadowTexture(){
  const size=64,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size*2-1,v=(y+.5)/size*2-1,r=Math.hypot(u,v);
    // Soft multi-lobe humus + dappled canopy shadow fading cleanly to 0 at r=1.
    const angle=Math.atan2(v,u);
    const rim=Math.max(0,1-Math.min(1,r/(.94+.05*Math.sin(angle*5+.6)+.03*Math.cos(angle*3-1.1))));
    const alpha=Math.pow(rim,1.65);
    const i=(y*size+x)*4;
    data[i]=255;data[i+1]=255;data[i+2]=255;data[i+3]=Math.round(alpha*255);
  }
  const tex=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  tex.needsUpdate=true;
  return tex;
}

function foundation(view,e){
  if(e.type==='farm')return view.landscape.surfaceHeightAt(e.x,e.z);
  const r=e.r*.65;let height=view.landscape.surfaceHeightAt(e.x,e.z);
  for(const x of [-r,r])for(const z of [-r,r])height=Math.max(height,view.landscape.surfaceHeightAt(e.x+x,e.z+z));
  return height-.12;
}
function buildForest(view){
  view.forest=[];const trees=view.sim.entities.filter(e=>e.type==='wood'&&(e.hp>0||view.sim.resourceMemory?.has(e.id))),rng=seededRandom(view.sim.options.seed+191);
  const materials=new Map();
  const leafy=new Set([view.materials.leaf,view.materials.leafDark]);
  const map=view.sim.options.map,volcanic=isVolcanicBiome(map);
  const canopyScale=volcanic?1.04:map==='arid'?.98:isAridBiome(map)?.84:isSnowBiome(map)?.96:map==='woodland'?1.12:1;
  const shadowColor=volcanic?0x14100e:isSnowBiome(map)?0x3a4d62:isAridBiome(map)?0x4a3822:0x172414;
  const shadowOpacity=volcanic?.36:isSnowBiome(map)?.24:isAridBiome(map)?.26:.38;
  view.forestShadow=null;
  if(trees.length){
    const shadowMat=shadeBattlefieldFog(standardMaterial({
      map:view.forestShadowMap??=forestShadowTexture(),
      color:shadowColor,transparent:true,opacity:shadowOpacity,
      roughness:1,metalness:0,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    }),view);
    const shadowGeo=view.geo.forestShadow??=(()=>{const g=new THREE.PlaneGeometry(1,1);g.rotateX(-Math.PI/2);return g;})();
    view.forestShadow=new THREE.InstancedMesh(shadowGeo,shadowMat,trees.length);
    view.forestShadow.count=0;view.forestShadow.castShadow=false;view.forestShadow.receiveShadow=false;
    view.forestShadow.frustumCulled=false;view.forestShadow.renderOrder=1;
    view.objects.add(view.forestShadow);
  }
  const up=new THREE.Vector3(0,1,0),slopeNormal=new THREE.Vector3(),slopeQuat=new THREE.Quaternion(),shadowDummy=new THREE.Object3D();
  for(let variant=0;variant<4;variant++){
    const entries=trees.filter(e=>e.id%4===variant);if(!entries.length)continue;
    const sets=[],footprint=[];
    // Bark keeps its authored colour; only the canopy varies per tree.
    const tints=entries.map(e=>{const tint=treeTint(e.id);return new THREE.Color().setRGB(tint.r,tint.g,tint.b);});
    for(const far of [false,true]){
      const rawModel=treeModel(view,map,variant,far);
      const model=view.mergeModel(rawModel),parts=[],ids=[];
      model.updateMatrixWorld(true);const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3());
      footprint.push(Math.max(size.x,size.z));
      model.traverse(part=>{
        if(!part.isMesh)return;
        if(view.settings.quality==='low'&&part.userData.foliageDetail==='closed leaf tips')return;
        const source=part.material;
        if(!materials.has(source)){const cloned=shadeBattlefieldFog(source.clone(),view);materials.set(source,cloned);}
        const mesh=new THREE.InstancedMesh(part.geometry,materials.get(source),entries.length);mesh.count=0;mesh.castShadow=part.userData.foliageDetail!=='closed leaf tips';mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.userData.treeIds=ids;mesh.userData.model3d={kind:'resource',type:'wood'};
        const isLeaf=leafy.has(source)||source===view.materials.jungleLeaf;
        mesh.userData.foliageSway=isLeaf||source===view.materials.snow;
        // One forest built from a single canopy still reads as rows of copies.
        // A small per-tree tint breaks that up without new geometry, and it is
        // derived from the tree id so it never changes between frames.
        if(isLeaf){for(let i=0;i<entries.length;i++)mesh.setColorAt(i,tints[i]);if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
        view.objects.add(mesh);parts.push(mesh);
      });
      sets.push({parts,ids});
    }
    const matrices=[],shadowMatrices=[];
    const canopyDiameter=Math.max(2.6,Math.min(5.6,(footprint[0]||3.2)*1.18));
    for(const e of entries){
      const dummy=new THREE.Object3D();
      // Subtle sub-cell jitter (±0.42m) + varied height/width + natural trunk lean
      // breaks up grid rows while keeping trunks inside their exact simulation cell.
      const jx=(rng()-.5)*.84,jz=(rng()-.5)*.84,px=e.x+jx,pz=e.z+jz;
      const py=view.landscape.surfaceHeightAt(px,pz);
      const hL=view.landscape.surfaceHeightAt(px-.8,pz),hR=view.landscape.surfaceHeightAt(px+.8,pz);
      const hD=view.landscape.surfaceHeightAt(px,pz-.8),hU=view.landscape.surfaceHeightAt(px,pz+.8);
      const slope=Math.hypot(hR-hL,hU-hD)/1.6;
      const hScale=(.72+rng()*.62)*canopyScale,wScale=hScale*(.88+rng()*.24);
      dummy.position.set(px,py-Math.min(.22,slope*.24),pz);
      dummy.rotation.set((rng()-.5)*.08,rng()*6.28,(rng()-.5)*.08);
      dummy.scale.set(wScale,hScale,wScale);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
      slopeNormal.set(hL-hR,1.6,hD-hU).normalize();
      slopeQuat.setFromUnitVectors(up,slopeNormal);
      shadowDummy.position.set(px,py+.055,pz);
      shadowDummy.quaternion.copy(slopeQuat);
      shadowDummy.scale.set(canopyDiameter*wScale,1,canopyDiameter*wScale);
      shadowDummy.updateMatrix();
      shadowMatrices.push(shadowDummy.matrix.clone());
    }
    // The authored far canopy is decimated and can also be smaller than the
    // near one. Restoring its footprint keeps distant trees reading as trees
    // instead of shrinking into a blob.
    const farScale=farFootprintScale(footprint[0],footprint[1]);
    // Widen the far canopy only. Scaling the whole basis would also stretch the
    // trunk and make distant trees taller than the near model, which pops at
    // the swap distance.
    const farMatrices=matrices.map(matrix=>footprintScaledMatrix(matrix,farScale));
    view.forest.push({entries,sets,matrices,farMatrices,shadowMatrices});
  }
  view.treeIndices.clear();view.forestFog(true);
}
export function scaffoldMaterials(view,age){
  const m=view.materials||{};
  const map=m.plaster?.map||null,normal=m.wood?.normalMap||null;
  if(!view.scaffoldDriftwoodMat)view.scaffoldDriftwoodMat=standardMaterial({color:0xb2a28a,roughness:.92,metalness:0});
  if(!view.scaffoldOakMat)view.scaffoldOakMat=standardMaterial({color:0x9c7b52,roughness:.90,metalness:0});
  if(!view.scaffoldPlankMat)view.scaffoldPlankMat=standardMaterial({color:0xc9a976,roughness:.92,metalness:0});
  for(const mat of [view.scaffoldDriftwoodMat,view.scaffoldOakMat,view.scaffoldPlankMat]){
    if(mat.map!==map||mat.normalMap!==normal){mat.map=map;mat.normalMap=normal;mat.needsUpdate=true;}
  }
  return age===0
    ?{pole:view.scaffoldDriftwoodMat,plank:view.scaffoldDriftwoodMat}
    :{pole:view.scaffoldOakMat,plank:view.scaffoldPlankMat};
}
function constructionStage(progress){return progress<.35?0:progress<.70?1:2;}
function scaffold(view,e,stage=0,targetHeight=5){
  const g=new THREE.Group(),age=architectureAge(view.sim,e);
  const {pole,plank}=scaffoldMaterials(view,age);
  const isWall=e.type==='wall',isGate=e.type==='gate';
  const rx=isWall?1.46:isGate?2.65:Math.max(1.45,Math.min(4.8,(e.r||2.2)*.92));
  const rz=isWall?.64:isGate?1.15:rx;
  const fullH=Math.max(2.4,Math.min(11,targetHeight||Math.min(7.5,(e.r||2)*1.6)));
  const h=stage===0?Math.min(1.35,fullH*.38):stage===1?Math.max(2.1,fullH*.68):Math.max(2.6,fullH*.94);
  const rPole=stage===0?.085:.10;

  // Ground wooden perimeter sleepers & corner foundation stakes
  for(const sx of [-rx,rx])for(const sz of [-rz,rz])view.cylinder(g,pole,sx,h*.5,sz,rPole,h);
  for(const sz of [-rz,rz])view.box(g,pole,0,.09,sz,rx*2.08,.14,.16);
  for(const sx of [-rx,rx])view.box(g,pole,sx,.09,0,.16,.14,rz*2.08);

  if(stage===0){
    // Stage 0 (0-35%): Low waist-high framing rails + stacked lumber pile + builder's tool crate!
    const railY=Math.min(.82,h*.72);
    for(const sz of [-rz,rz])view.box(g,pole,0,railY,sz,rx*2.04,.10,.10);
    for(const sx of [-rx,rx])view.box(g,pole,sx,railY,0,.10,.10,rz*2.04);
    for(let k=0;k<3;k++)view.box(g,plank,-rx*.35,.14+k*.13,rz+.42,Math.min(2.1,rx*1.15),.11,.15);
    view.box(g,plank,rx*.48,.26,rz+.38,.52,.46,.46);
    return view.mergeModel(g);
  }

  // Stage 1 (35-70%) & Stage 2 (70-99%): Mid/upper timber ledgers, worker walkway planks, cross-braces & leaning ladder!
  const tiers=stage===1?[h*.48,h*.95]:[h*.44,h*.88];
  for(const yy of tiers){
    for(const sz of [-rz,rz])view.box(g,pole,0,yy,sz,rx*2.12,.12,.11);
    for(const sx of [-rx,rx])view.box(g,pole,sx,yy,0,.11,.12,rz*2.12);
  }
  // Wide sunlit wooden walkway plank decks perched along front & side scaffold ledgers
  const deckY=tiers[0]+.10;
  view.box(g,plank,0,deckY,rz+.18,rx*1.95,.09,.48);
  if(!isWall)view.box(g,plank,rx+.18,deckY,0,.48,.09,rz*1.85);
  if(stage===2&&!isWall)view.box(g,plank,0,tiers[1]+.10,-rz-.16,rx*1.90,.09,.46);

  // Diagonal timber X-bracing on front & back faces (visible wooden carpentry, not thin black lines)
  const braceLen=Math.hypot(rx*2,h*.88),braceAng=Math.atan2(rx*2,h*.88);
  for(const sz of [-rz,rz]){
    const b1=view.box(g,pole,0,h*.48,sz,.095,braceLen,.085);b1.rotation.z=braceAng;
  }
  // Leaning builder's ladder climbing up to the walkway deck!
  const lx=rx*.45,lzBot=rz+.95,lzTop=rz+.14,lLen=Math.hypot(deckY+.25,lzBot-lzTop),lPitch=-Math.atan2(lzBot-lzTop,deckY+.25);
  for(const ox of [-.24,.24]){
    const rail=view.box(g,pole,lx+ox,(deckY+.25)*.5,(lzBot+lzTop)*.5,.065,lLen,.065);
    rail.rotation.x=lPitch;
  }
  for(let r=1;r<=4;r++){
    const f=r/5;
    view.box(g,plank,lx,f*(deckY+.15),lzBot+(lzTop-lzBot)*f,.50,.055,.065);
  }
  if(stage===2&&!isWall){
    // Top corner timber hoist beam for raising roof beams!
    view.box(g,pole,-rx,h+.52,rz,.11,1.05,.11);
    view.box(g,pole,-rx+.52,h+.92,rz,1.15,.10,.10);
  }
  return view.mergeModel(g);
}

function fogScenery(view,node){
  const materials=view.sceneryFogMaterials??=new Map();
  node.traverse(part=>{
    if(!part.isMesh)return;
    const source=part.material;
    if(!materials.has(source)){
      const material=source.clone();
      material.onBeforeCompile=source.onBeforeCompile;
      material.customProgramCacheKey=source.customProgramCacheKey;
      materials.set(source,shadeBattlefieldFog(material,view));
    }
    part.material=materials.get(source);
  });
}

export function installRealm3D(WorldView){
  const p=WorldView.prototype,attach=p.attach,render=p.render,effect=p.effect,burst=p.burst;
  p.attach=function(sim){
    const sameSimulation=this.sim===sim;
    this.hideGhost();this.ghost.userData.type=null;
    if(this.forestShadow){this.forestShadow.material?.dispose?.();this.forestShadow=null;}
    this.landscape=new Landscape(sim.options.seed,sim.options.map,sim.worldSize,sim.spawnPositions,sim.startingSites);this.foundationHeights=new Map();this.forest=[];this.forestLodState=new Map();this.forestRefresh=undefined;this.waterMeshes=[];this.frameFrustum=null;this.lastArchCheckKey='';this.lastUnitTierKey=undefined;this.lastForestFogRev=undefined;this.lastForestResRev=undefined;this.lastForestMenu=undefined;this.lastForestThreshold=undefined;
    while(this.teamMaterials.length<sim.players.length){const material=this.teamMaterials[0].clone();this.teamMaterials.push(material);if(this.roofMaterials){const roof=this.roofMaterials[0].clone();this.roofMaterials.push(roof);this.materials['teamRoof'+(this.roofMaterials.length-1)]=roof;}}
    attach.call(this,sim);if(this.materials)scaffoldMaterials(this,0);this.camera.far=Math.max(400,sim.worldSize*2);this.camera.updateProjectionMatrix();const home=sim.owned(0,'building','towncenter')[0];if(!sameSimulation&&home)this.focus(home.x,home.z);this.scene.fog.near=115;this.scene.fog.far=275;
  };
  p.buildLandscape=function(){
    ensureModels(this);applySurfaceMaterials(this);syncFoundationMaterials(this);
    const roofColors={alder:new THREE.Color(0x687982),raven:new THREE.Color(0x716d68),sun:new THREE.Color(0x9d754d),iron:new THREE.Color(0x5e5854),jade:new THREE.Color(0x4c7366)};
    for(const [i,player] of this.sim.players.entries()){
      this.roofMaterials[i].color.copy(roofColors[player.faction]||roofColors.alder).lerp(this.teamMaterials[i].color,.11);
    }
    const palette=treePalette(this.sim.options.map);
    this.materials.leaf.color.setHex(palette.leaf);
    this.materials.leafDark.color.setHex(palette.leafDark);
    if(this.materials.trunk)this.materials.trunk.color.setHex(palette.trunk);
    if(this.materials.snow)this.materials.snow.color.setHex(palette.snow);
    buildLandscape(this);
  };
  p.buildForest=function(){buildForest(this);};
  p.makeSea=function(){}; // The elevated landscape owns all river/coast meshes.
  p.makeBuilding=function(e){return buildingModel(this,e);};
  p.makeUnit=function(e,catalogue=null){return unitModel(this,e,catalogue);};
  p.groundHeight=function(x,z){return this.landscape?.walkableHeightAt(x,z)||0;};
  p.entityHeight=function(e,x=e.x,z=e.z){
    if(e.water||UNITS[e.type]?.naval)return .08;
    if(e.kind==='building'){if(!this.foundationHeights.has(e.id))this.foundationHeights.set(e.id,foundation(this,e));return this.foundationHeights.get(e.id);}
    return entityGroundHeight(this,e,x,z);
  };
  p.forestFog=function(menu=false){
    if(this.camera?.isCamera&&this.camera.matrixWorldInverse)prepareViewport(this);
    const dx=this.camera.position.x-this.target.x,dz=this.camera.position.z-this.target.z,length2=dx*dx+dz*dz;
    // Normalize projected height to at least 720px so phones keep the same
    // detailed spruce silhouettes and shadows as desktops at identical framing.
    const pixels=Math.max(720,this.container?.clientHeight||globalThis.innerHeight||720);
    const projection=pixels/(2*Math.tan(THREE.MathUtils.degToRad(this.camera.fov)*.5));
    const lod=this.forestLodState??=new Map();
    // Real GPU time when available, CPU frame time otherwise. Keep trees
    // consistently on the detailed conifer mesh across normal RTS zoom and
    // reserve the lighter mesh only for genuine GPU overload or far edges.
    const budgetMs=1000/targetFrameRate(this.settings);
    const quality=this.settings.quality;
    const lodOptions=quality==='low'?{base:54,maximum:96}:quality==='medium'?{base:28,maximum:62}:{base:22,maximum:52};
    const threshold=treeDetailThreshold(this.frameTimeMs,budgetMs,lodOptions);
    this.forestDetailThreshold=threshold;
    let shadowCount=0;const useShadow=quality!=='low'&&this.forestShadow;
    this.fallSlots=new Map();for(const batch of this.forest||[]){for(const set of batch.sets)set.ids.length=0;batch.entries.forEach((e,i)=>{
      const current=this.sim.resourceMemory?.get(e.id)??this.sim.get(e.id),fall=this.treeFalls?.get(e.id);
      if(!(current?.hp>0||fall))return;
      const groundY=batch.matrices[i]?.elements[13]??this.groundHeight(e.x,e.z);
      if(!nearViewport(this,e.x,groundY+3,e.z,14))return;
      if(!(menu||this.settings.fog===false||this.sim.isExplored(e.x,e.z)))return;
      const along=length2>0?((e.x-this.target.x)*dx+(e.z-this.target.z)*dz)/length2:0,side=Math.hypot(e.x-this.target.x-along*dx,e.z-this.target.z-along*dz),lineHeight=this.target.y+(this.camera.position.y-this.target.y)*along;
      if(!menu&&this.tilt<.61&&along>.12&&along<1&&side<3.2&&lineHeight<groundY+8)return;
      const distance=Math.hypot(this.camera.position.x-e.x,this.camera.position.y-groundY-3,this.camera.position.z-e.z),screenHeight=6*projection/Math.max(1,distance),detail=treeDetail(screenHeight,quality,lod.get(e.id),{threshold}),set=batch.sets[detail.near?0:1],index=set.ids.length,base=detail.near?batch.matrices[i]:batch.farMatrices[i];lod.set(e.id,detail);set.ids.push(e.id);for(const part of set.parts)part.setMatrixAt(index,forestTransform(this,base,e.id,part.userData.foliageSway,fall));if(fall)this.fallSlots.set(e.id,{parts:set.parts,index,base});else if(useShadow&&batch.shadowMatrices?.[i]){this.forestShadow.setMatrixAt(shadowCount++,batch.shadowMatrices[i]);}
    });for(const set of batch.sets)for(const part of set.parts){part.count=set.ids.length;markInstancePrefix(part);part.boundingSphere=null;}}
    if(this.forestShadow){this.forestShadow.count=useShadow?shadowCount:0;markInstancePrefix(this.forestShadow);this.forestShadow.boundingSphere=null;}
  };
  p.foliageFog=function(menu){this.forestFog(menu);};
  p.releaseNode=function(node){
    const sharedMaterials=new Set([...Object.values(this.materials),...this.teamMaterials,...(this.sceneryFogMaterials?.values()||[]),...(this.scaffoldDriftwoodMat?[this.scaffoldDriftwoodMat]:[]),...(this.scaffoldOakMat?[this.scaffoldOakMat]:[]),...(this.scaffoldPlankMat?[this.scaffoldPlankMat]:[]),...(this.lockBarMat?[this.lockBarMat]:[]),...(this.lockIronMat?[this.lockIronMat]:[]),...(this.damagedGateMaterials?.values()||[])]),sharedGeometry=new Set([...Object.values(this.geo),...(this.authoredGeometry||[]),...(this.sharedModelGeometry||[]),...retainedEpicPropGeometries(),...retainedImperialWildlifeGeometries()]);
    node.traverse(mesh=>{if(!mesh.isMesh)return;if(!sharedGeometry.has(mesh.geometry))mesh.geometry.dispose();if(!sharedMaterials.has(mesh.material))mesh.material.dispose();});
    this.foundationHeights.delete(node.userData.entity);
  };
  p.pruneMissing=function(presentIndex=null){
    const present=presentIndex?null:new Set(this.sim.entities.filter(e=>e.hp>0).map(e=>e.id));
    for(const [id,node]of this.nodes)if(presentIndex?!(presentIndex.get(id)?.hp>0):!present.has(id)){
      if(node.userData.batch){const {batch,index}=node.userData;batch.ids[index]=null;batch.free.push(index);}
      this.releaseNode(node);node.removeFromParent();this.nodes.delete(id);
    }
  };
  p.createNode=function(e){
    let node;
    if(e.kind==='unit')node=this.unitNode(e);
    else node=this.mergeModel(e.kind==='building'?this.makeBuilding(e):resourceModel(this,e));
    if(e.kind==='resource'||e.kind==='shrine'||e.kind==='relic')fogScenery(this,node);
    node.position.set(e.x,this.entityHeight(e),e.z);node.userData.entity=e.id;node.userData.model3d={...node.userData.model3d,kind:e.kind,type:e.water?'fish':e.type};
    if(e.kind==='building'&&!['farm','dock'].includes(e.type)){if(e.type==='wall'||e.type==='gate')node.rotation.y=e.wallAngle||0;groundBuildingFoundation(node,this.landscape);}
    if(e.type==='gate')groundGatePortcullis(node,this.landscape);
    node.traverse(child=>child.userData.entity=e.id);if(!node.userData.batch)this.objects.add(node);this.nodes.set(e.id,node);
    if(e.kind==='building'){const field=e.type==='farm',geometry=field?(this.geo.farmRing??=farmSelectionGeometry()):(this.geo.buildingRing??=new THREE.RingGeometry(.955,1,64)),ring=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:selectionColorHex(this.sim,e,true),transparent:true,opacity:.94,side:THREE.DoubleSide,depthWrite:false}));ring.rotation.x=-Math.PI/2;ring.position.y=.07;ring.scale.setScalar(e.r+(field?.14:.48));ring.visible=false;node.add(ring);node.userData.ring=ring;}
    if(e.type==='farm'){fitFarmTerrain(node,this.landscape);node.traverse(child=>{if(child.isMesh)child.castShadow=false;});}
    else if(e.kind==='building'&&e.type!=='dock')fitBuildingSelectionRing(node,this.landscape);
    return node;
  };
  p.updateConstruction=function(e,node){
    const measureHeight=()=>{
      node.updateMatrixWorld(true);
      const box=new THREE.Box3().setFromObject(node);
      return box.isEmpty()?Math.max(3,(e.r||2)*1.8):Math.max(2.6,Math.min(14,box.max.y-node.position.y+.35));
    };
    const disposeFrame=frame=>{
      if(!frame)return;
      const shared=new Set([...Object.values(this.geo),...(this.authoredGeometry||[]),...(this.sharedModelGeometry||[]),...retainedEpicPropGeometries(),...retainedImperialWildlifeGeometries()]);
      frame.traverse(mesh=>{if(mesh.isMesh&&!shared.has(mesh.geometry))mesh.geometry.dispose();});
      frame.removeFromParent();
    };
    if(this.renderer.isWebGPURenderer){
      if(e.progress<1){
        const stage=constructionStage(e.progress);
        if(!node.userData.construction){
          const targetHeight=measureHeight();
          const plane=new THREE.Plane(new THREE.Vector3(0,-1,0),0),group=new (nodeRuntime().ClippingGroup)();
          group.clippingPlanes=[plane];group.clipShadows=true;
          for(const child of [...node.children])if(child!==node.userData.ring)group.add(child);
          node.add(group);const frame=scaffold(this,e,stage,targetHeight);node.add(frame);
          node.userData.construction={plane,group,frame,stage,targetHeight};
        }else if(node.userData.construction.stage!==stage){
          disposeFrame(node.userData.construction.frame);
          const frame=scaffold(this,e,stage,node.userData.construction.targetHeight);
          node.add(frame);node.userData.construction.frame=frame;node.userData.construction.stage=stage;
        }
        node.userData.construction.plane.constant=node.position.y+Math.max(.14,e.progress*node.userData.construction.targetHeight);
      }else if(node.userData.construction){
        const {group,frame}=node.userData.construction;
        for(const child of [...group.children])node.add(child);group.removeFromParent();
        disposeFrame(frame);delete node.userData.construction;
      }
      return;
    }
    if(e.progress<1){
      const stage=constructionStage(e.progress);
      if(!node.userData.construction){
        const targetHeight=measureHeight();
        const plane=new THREE.Plane(new THREE.Vector3(0,-1,0),0),materials=[],restore=[];
        node.traverse(mesh=>{if(!mesh.isMesh||mesh===node.userData.ring)return;const original=mesh.material,clipped=original.clone();clipped.defines={...original.defines};clipped.onBeforeCompile=original.onBeforeCompile;clipped.customProgramCacheKey=original.customProgramCacheKey;clipped.clippingPlanes=[plane];clipped.clipShadows=true;mesh.material=clipped;materials.push(clipped);restore.push([mesh,original]);});
        const frame=scaffold(this,e,stage,targetHeight);node.add(frame);node.userData.construction={plane,materials,restore,frame,stage,targetHeight};this.renderer.localClippingEnabled=true;
      }else if(node.userData.construction.stage!==stage){
        disposeFrame(node.userData.construction.frame);
        const frame=scaffold(this,e,stage,node.userData.construction.targetHeight);
        node.add(frame);node.userData.construction.frame=frame;node.userData.construction.stage=stage;
      }
      node.userData.construction.plane.constant=node.position.y+Math.max(.14,e.progress*node.userData.construction.targetHeight);
    }else if(node.userData.construction){
      const data=node.userData.construction;for(const [mesh,material]of data.restore)mesh.material=material;for(const material of data.materials)material.dispose();disposeFrame(data.frame);delete node.userData.construction;
    }
  };
  p.showGhost=function(type,x,z,valid,angle=0){
    const moved=this.ghost.position.x!==x||this.ghost.position.z!==z;
    const faction=this.sim?.players?.[0]?.faction||'alder',age=architectureAge(this.sim,{owner:0});
    const ghostKey=(type==='wall'||type==='gate')?`${type}:${faction}:${age}:${wallTier(this.sim,{kind:'building',type,owner:0})}`:`${type}:${faction}:${age}`;
    if(this.ghost.userData.type!==ghostKey){
      this.ghost.userData.farmGroundX=this.ghost.userData.farmGroundZ=undefined;
      this.ghost.userData.foundationGroundX=this.ghost.userData.foundationGroundZ=this.ghost.userData.foundationGroundAngle=undefined;
      this.ghost.traverse(mesh=>{if(mesh.isMesh){if(!Object.values(this.geo).includes(mesh.geometry)&&!this.authoredGeometry?.has(mesh.geometry)&&!this.sharedModelGeometry?.has(mesh.geometry))mesh.geometry.dispose();if(mesh.userData.previewMaterial)mesh.material.dispose();}});this.clearGroup(this.ghost);
      const model=this.mergeModel(this.makeBuilding({kind:'building',type,owner:0,r:BUILDINGS[type]?.r||2.5,x,z}));
      model.traverse(mesh=>{if(!mesh.isMesh)return;const original=mesh.material;mesh.material=original.clone();mesh.material.defines={...original.defines};mesh.material.onBeforeCompile=original.onBeforeCompile;mesh.material.customProgramCacheKey=original.customProgramCacheKey;mesh.material.transparent=true;mesh.material.opacity=.38;mesh.material.depthWrite=false;mesh.material.clippingPlanes=null;mesh.castShadow=false;mesh.userData.previewMaterial=true;});this.ghost.add(model);this.ghost.userData.type=ghostKey;
    }
    const rotationY=(type==='wall'||type==='gate')?(angle||0):0;
    this.ghost.position.set(x,foundation(this,{type,r:BUILDINGS[type]?.r||2.5,x,z}),z);this.ghost.rotation.y=rotationY;this.ghost.visible=true;
    if(type==='dock'&&faction==='jade'&&moved)orientDockPier(this,this.ghost,{x,z});
    if(type==='farm'&&(this.ghost.userData.farmGroundX!==x||this.ghost.userData.farmGroundZ!==z)){fitFarmTerrain(this.ghost,this.landscape,true);this.ghost.userData.farmGroundX=x;this.ghost.userData.farmGroundZ=z;}
    if(!['farm','dock'].includes(type)&&(this.ghost.userData.foundationGroundX!==x||this.ghost.userData.foundationGroundZ!==z||this.ghost.userData.foundationGroundAngle!==rotationY)){groundBuildingFoundation(this.ghost.children[0],this.landscape,true);this.ghost.userData.foundationGroundX=x;this.ghost.userData.foundationGroundZ=z;this.ghost.userData.foundationGroundAngle=rotationY;}
    this.ghost.traverse(mesh=>{if(mesh.isMesh)mesh.material.color.setHex(valid?0x8de3c5:0xee816a);});
  };
  p.burst=function(x,z,color,size){const count=this.fx.length;burst.call(this,x,z,color,size);for(let i=count;i<this.fx.length;i++)this.fx[i].object.position.y=this.groundHeight(x,z)+.4;};
  p.effect=function(event){
    if(event.type==='attack'){
      const {entity,target}=event;
      if(entity.type==='ironbreaker'&&ironbreakerHammerFace()){
        if(witnessedEffect(this,entity)&&witnessedEffect(this,target)){
          recordIronbreakerStrike(this,entity,target);
          const point=ironbreakerImpactPoint(this,entity);
          if(point&&nearViewport(this,point.x,point.y,point.z,3)){
            this.sparks(point.x,point.y,point.z,target.kind==='building'?0xd9c6a0:0xffe2a4,.85,.19);
          }
        }
        return;
      }
      const anchor=this.nodes?.get(entity.id)?.userData.batch?.weapon;
      if(anchor&&entity.kind==='unit'){
        if(witnessedEffect(this,entity)&&witnessedEffect(this,target)){
          const root=weaponRoot(this,entity);
          const rootPosition=(this.weaponRootScratch??=new THREE.Vector3()).setFromMatrixPosition(root);
          if(!nearViewport(this,rootPosition.x,rootPosition.y+1.5,rootPosition.z,5))return;
          if(recordWeaponStrike(this,entity,target,anchor,root)){
            const point=(this.weaponImpactScratch??=new THREE.Vector3()).copy(anchor.point)
              .applyMatrix4(animatePart(this,anchor,entity,root));
            if(nearViewport(this,point.x,point.y,point.z,3)){
              this.sparks(point.x,point.y,point.z,target.kind==='building'?0xd9c6a0:0xffdfa4,entity.type==='ram'?1.25:.78,.19);
            }
            return;
          }
        }else return;
      }
      recordSiegeRelease(this,event);
      if(event.explosive&&event.entity.type==='firelancer'&&witnessedEffect(this,event.entity)){
        const point=fireLanceFlashPoint(this,event.entity);
        if(point&&nearViewport(this,point.x,point.y,point.z,3))this.sparks(point.x,point.y,point.z,0xfff1b6,.9,.15);
      }
      if(event.explosive&&event.target&&witnessedEffect(this,event.target)){
        const gy=this.groundHeight?.(event.target.x,event.target.z)||0;
        this.sparks(event.target.x,gy+1.1,event.target.z,0xff8e2c,1.45);
        this.burst(event.target.x,event.target.z,0xff7424,1.2);
      }
      recordSkirmisherRelease(this,event);
      recordCrossbowVolley(this,event);
      if(this.fx.length>(this.settings.quality==='low'?32:90))return;
      const flight=attackFlight(this,event.entity,event.target,event.garrisonArrow||0,event),pool=this.flightEffects??=new FlightEffects(),object=pool.acquire(flight.kind);
      // Crisp cannon muzzle flash & gunpowder smoke plume for Bombard Towers and Warships!
      if((event.entity?.type==='bombard'||event.entity?.type==='warship')&&witnessedEffect(this,event.entity)){
        this.sparks?.(flight.from.x,flight.from.y,flight.from.z,0xffb84c,1.35);
        this.smoke?.(flight.from.x,flight.from.y+.15,flight.from.z,1.05);
        this.addCameraShake?.(.14,.16,event.entity.x,event.entity.z);
      }
      if(flight.crossbow)object.scale.z=.72;
      const shot={...flight,object,time:(event.flightAge||0)-(flight.launchDelay||0),recycle:mesh=>pool.release(mesh)};updateFlight(shot,Math.min(1,shot.time/shot.duration));if(flight.kind==='slash')this.scene.add(object);this.fx.push(shot);return;
    }
    const count=this.fx.length;effect.call(this,event);
    for(let i=count;i<this.fx.length;i++){
      const f=this.fx[i];if(f.particles)continue;
      if(event.type==='heal'){
        f.groundY=this.entityHeight(event.target);
      }
    }
  };
  p.render=function(dt,menu){
    animateWater(this,dt);
    updateBridgeVisibility(this,menu);
    if(this.materials.glow)this.materials.glow.emissiveIntensity=1.48+Math.sin(this.clock*7.2)*.28+Math.sin(this.clock*13.7)*.12;
    for(const [id,slot]of this.fallSlots||[]){const fall=this.treeFalls?.get(id);if(!fall)continue;const matrix=forestTransform(this,slot.base,id,false,fall);for(const part of slot.parts){part.setMatrixAt(slot.index,matrix);markInstancePrefix(part);}}
    let landUnits=null;
    const buildings=typeof this.sim?.candidatesFor==='function'?this.sim.candidatesFor('building'):(this.sim?.entities||[]);
    let archTier=0;
    const players=this.sim?.players;
    if(players)for(let i=0;i<players.length;i++)archTier=archTier*64+Math.min(3,players[i]?.age||0)*16+Math.min(15,(players[i]?.tech?.[FORTIFIED_WALL_TECH]||0)+1);
    const archKey=`${this.sim?.revision??-1}:${archTier}`;
    const archDirty=archKey!==this.lastArchCheckKey;
    if(archDirty)this.lastArchCheckKey=archKey;
    for(const e of buildings){
      if(e.kind!=='building')continue;
      let node=this.nodes.get(e.id);if(!node)continue;
      if(e.hp>0&&(archDirty||!node.userData.archChecked)){
        const desiredBend=e.type==='wall'?wallBendKind(this.sim,e):'none';
        const currentBend=node.userData.model3d?.wallBend??(node.userData.model3d?.wallCorner?'corner':'none');
        if(architectureOutdated(this.sim,e,node)||((e.type==='wall'||e.type==='gate')&&(node.userData.model3d?.wallTier??'stone')!==wallTier(this.sim,e))||(e.type==='wall'&&currentBend!==desiredBend)){
          const previousGate=node.userData.portcullis;
          const prevOpenLift=previousGate?.userData.terrainGate?.openLift;
          this.releaseNode(node);node.removeFromParent();this.nodes.delete(e.id);node=this.createNode(e);
          const upgradedGate=node.userData.portcullis;
          if(prevOpenLift&&upgradedGate?.userData.terrainGate){
            upgradedGate.position.y=THREE.MathUtils.clamp(previousGate.position.y/prevOpenLift,0,1)*upgradedGate.userData.terrainGate.openLift;
          }
        }
        node.userData.archChecked=true;
      }
      const gate=node.userData.portcullis;
      if(node.userData.selectionRingFitted&&(e.type==='wall'||e.type==='gate'))node.userData.ring.rotation.z=-(e.wallAngle||0);
      if(gate){
        if(!this.sim.unitBuckets?.size&&!landUnits){
          landUnits=(typeof this.sim.candidatesFor==='function'?this.sim.candidatesFor('unit'):this.sim.entities).filter(u=>u.hp>0&&u.kind==='unit'&&!u.embarked&&!UNITS[u.type]?.naval);
        }
        const open=shouldGateOpen(this.sim,e,landUnits);
        if(node.userData.gateOpenState!==undefined&&node.userData.gateOpenState!==open&&!menu){
          this.audio?.playGateSfx?.(open?'open':'close',e,this.sim);
        }
        node.userData.gateOpenState=open;
        const desired=open?(gate.userData.terrainGate?.openLift||2.5):0;
        const rate=open?11:14;
        gate.position.y=Math.abs(desired-gate.position.y)<.002?desired:gate.position.y+(desired-gate.position.y)*Math.min(1,dt*rate);
        updateGatePortcullis(gate);
        // Visual locked-gate iron crossbar + crimson seal crest visible on both sides of the archway.
        if(e.locked){
          if(!node.userData.lockBar){
            const barMat=this.lockBarMat??=standardMaterial({color:0xc93b34,emissive:0x5a100d,emissiveIntensity:.55,roughness:.45,metalness:.55});
            const frameMat=this.lockIronMat??=standardMaterial({color:0x2b2d31,roughness:.55,metalness:.75});
            const lockGroup=new THREE.Group();
            lockGroup.name='Gate lock seal';
            const barGeo=this.geo.lockBar??=new THREE.BoxGeometry(2.58,.18,.34);
            const crestGeo=this.geo.lockCrest??=new THREE.OctahedronGeometry(.26,0);
            const bar=new THREE.Mesh(barGeo,frameMat);
            bar.position.set(0,1.62,0);
            const crest=new THREE.Mesh(crestGeo,barMat);
            crest.position.set(0,1.62,.20);
            const crestBack=new THREE.Mesh(crestGeo,barMat);
            crestBack.position.set(0,1.62,-.20);
            lockGroup.add(bar,crest,crestBack);
            node.add(lockGroup);
            node.userData.lockBar=lockGroup;
          }
          node.userData.lockBar.visible=true;
        }else if(node.userData.lockBar){
          node.userData.lockBar.visible=false;
        }
      }
      updateBuildingDamageVisuals(this,e,node);
    }
    // Live swap unit meshes to sculpted Blender 4.5 Imperial models when Halberdier/Champion/Arbalester/Paladin completes!
    if(players){
      let unitTierMask=0;
      for(let i=0;i<players.length;i++){
        const t=players[i]?.tech;
        unitTierMask=unitTierMask*16+(t?.halberdier?1:0)+(t?.champion?2:0)+(t?.arbalester?4:0)+(t?.paladin?8:0);
      }
      if(this.lastUnitTierKey!==undefined&&this.lastUnitTierKey!==unitTierMask){
        const units=typeof this.sim?.candidatesFor==='function'?this.sim.candidatesFor('unit'):(this.sim?.entities||[]);
        for(const u of units){
          if(u.hp<=0||u.kind!=='unit')continue;
          const desired=unitVisualTierKey(this.sim,u)||'';
          const node=this.nodes.get(u.id);
          if(!node||(node.userData.unitVisualTier||'')===desired)continue;
          this.releaseNode(node);node.removeFromParent();this.nodes.delete(u.id);
          this.createNode(u);
        }
      }
      this.lastUnitTierKey=unitTierMask;
    }
    // Live grazing & strolling animation for Blender 3D deer herds, articulated sheep & boar trots!
    if(this.sim?.entities){
      const wildlife=typeof this.sim.candidatesFor==='function'?this.sim.candidatesFor('nonWood'):this.sim.entities;
      for(let i=0;i<wildlife.length;i++){
        const e=wildlife[i];
        if(!e.wildlife||e.hp<=0)continue;
        const node=this.nodes.get(e.id);
        if(!node)continue;
        updateWildlifeVisual(this,node,e,dt);
      }
      if(!menu&&this.settings.quality!=='low'&&this.sim.options?.map){
        const mapId=this.sim.options.map;
        const units=typeof this.sim.candidatesFor==='function'?this.sim.candidatesFor('unit'):this.sim.entities;
        for(const u of units){
          if(u.hp<=0||u.embarked||!u.moving||UNITS[u.type]?.naval)continue;
          if(!fordAt(mapId,u.x,u.z))continue;
          if(this.clock-(u._fordSplashAt||0)<.45)continue;
          u._fordSplashAt=this.clock;
          if(this.fx.length<95&&this.impactEffects){
            const wake=this.impactEffects.acquire('wake');
            wake.position.set(u.x,0.13,u.z);
            wake.rotation.x=-Math.PI/2;
            wake.scale.setScalar(.55);
            this.scene.add(wake);
            this.fx.push({kind:'wake',object:wake,time:0,duration:.65,recycle:m=>this.impactEffects.release(m)});
          }
        }
      }
    }
    this.groundCover?.update(menu);
    this.terrainDetails?.update(menu);
    const swayDisabled=!!(this.settings.reducedMotion||this.settings.reduceFoliage);
    const forestSwinging=!swayDisabled&&this.settings.quality!=='low';
    const fogRev=this.sim?.fogRevision,resRev=this.sim?.resourceRevision||0;
    const configChanged=this.lastForestAngle!==this.angle||this.lastForestTilt!==this.tilt||this.lastForestQuality!==this.settings.quality||this.lastForestScale!==this.dynamicScale||this.lastForestAspect!==this.camera.aspect||this.lastForestHeight!==this.container.clientHeight||this.lastForestSwayDisabled!==swayDisabled||this.lastForestMenu!==menu;
    const panChanged=Math.hypot((this.target.x||0)-(this.lastForestX??Infinity),(this.target.z||0)-(this.lastForestZ??Infinity))>=2||Math.abs((this.zoom||0)-(this.lastForestZoom??Infinity))>=1.2;
    const cameraMoved=this.lastForestX!==this.target.x||this.lastForestZ!==this.target.z||this.lastForestZoom!==this.zoom;
    const forestStateChanged=this.lastForestFogRev!==fogRev||this.lastForestResRev!==resRev||Boolean(this.treeFalls?.size);
    const forestInterval=this.settings.quality==='high'?.16:this.settings.quality==='medium'?.26:.45;
    const panInterval=Math.min(forestInterval,.05);
    const due=this.clock-this.forestRefresh>(cameraMoved?panInterval:forestInterval);
    let needForest=configChanged||panChanged||forestStateChanged||this.forestRefresh===undefined||(forestSwinging&&due)||(cameraMoved&&due);
    if(!needForest&&!forestSwinging&&due){
      const budgetMs=1000/targetFrameRate(this.settings);
      const q=this.settings.quality;
      const lodOpts=q==='low'?{base:54,maximum:96}:q==='medium'?{base:28,maximum:62}:{base:22,maximum:52};
      const nextThreshold=treeDetailThreshold(this.frameTimeMs,budgetMs,lodOpts);
      if(nextThreshold!==this.lastForestThreshold)needForest=true;
      else this.forestRefresh=this.clock;
    }
    if(needForest){this.forestFog(menu);this.forestRefresh=this.clock;this.lastForestAngle=this.angle;this.lastForestZoom=this.zoom;this.lastForestX=this.target.x;this.lastForestZ=this.target.z;this.lastForestTilt=this.tilt;this.lastForestQuality=this.settings.quality;this.lastForestScale=this.dynamicScale;this.lastForestAspect=this.camera.aspect;this.lastForestHeight=this.container.clientHeight;this.lastForestSwayDisabled=swayDisabled;this.lastForestMenu=menu;this.lastForestFogRev=fogRev;this.lastForestResRev=resRev;this.lastForestThreshold=this.forestDetailThreshold;}
    render.call(this,dt,menu);
    if(!menu)renderModelPortrait(this);
  };
}

