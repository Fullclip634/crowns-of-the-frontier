import {recordHeroCast,playOffensiveHeroSkill} from './hero-skill-visuals.js';
import {weaponAnchor,separateSiegePayload} from './weapon-presentation.js';
import {updateFogTexture} from './fog-texture.js';
import {installWorldPolish} from './world-polish.js';
import {installVisualDepth} from './visual-depth.js';
import {installRealm3D} from './realm-3d.js';
import {installCampaignView} from './campaign-view.js';
import {installWeather} from './weather.js';
import {installWorldInteractions} from './world-interactions.js';
import * as THREE from 'three';
import {standardMaterial,nodeRuntime} from './render-runtime.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {WORLD, FACTIONS, UNITS, BUILDINGS, seededRandom} from './data.js';
import {insideMap} from './map-geometry.js';
import {terrainBiome,isSnowBiome,isVolcanicBiome} from './terrain-biomes.js';
import {authoredAssetState,authoredCatalogue,hasDistinctFarUnit,prepareAuthoredAssets,workerVisualTask,trimAuthoredAssets} from './authored-assets.js';
import {retainedEpicPropGeometries} from './epic-props-art.js';
import {unitScreenHeight,lodDecision} from './distance-lod.js';
import {beginUnitFrame,writeUnitPose,endUnitFrame,nearViewport,installRenderFrame,markInstancePrefix,prepareViewport} from './render-batches.js';
import {sceneNodeFor,releaseSceneNode} from './scene-nodes.js';
import {installBattleRemains} from './battle-remains.js';
import {applySurfaceMaterials,hasSurfaceAssetsForMap,loadSurfaceAssets,retainedSurfaceTextures,trimSurfaceAssets} from './surface-assets.js';
import {refreshGroundSurface} from './landscape.js';
import {mergeUnitModel} from './unit-palette.js';
import {installStructurePalette} from './structure-palette.js';
import {targetFrameRate} from './frame-pacing.js';
import {updateFlight,releaseEffect,witnessedEffect,ImpactEffects,AttackEffects,BuildingDamageEffects} from './battle-effects.js';
import {LocalMotion,smoothHeading,renderPosition} from './motion-smoothing.js';
import {pickFruitVolume} from './resource-picking.js';
import {UnitLocomotion} from './locomotion.js';
import {vfxBudget,particleCount,effectsAllowed,createFrameTimer,vfxFrameReport} from './vfx-budget.js';
import {UnitActions} from './unit-actions.js';
import {pruneFootPlacements,visualBodyOffset} from './foot-placement.js';
import {createRigidUnitPart,disposeRigidPart} from './rig-batches.js';
import {animateSceneDecorations} from './scene-animation.js';
import {setShadowEnabled,applyRendererQuality,transitionRendererQuality} from './render-quality.js';
import {warmRuntimePrograms} from './shader-preparation.js';
import {WallVisuals} from './wall-visuals.js';
import {scheduleShadows,positionShadowLight} from './shadow-sampling.js';
import {createGpuFrameTimer,effectiveFrameSeconds} from './gpu-timing.js';
import {ensureModelIndices} from './vertex-layout.js';
import {createWorldRenderer} from './render-context.js';
import {graphicsCheckpoint} from './graphics-checkpoint.js';
import {installCombatPresentation,combatTime} from './combat-presentation.js';
import {projectileTargetHeight} from './combat-timing.js';
import {createAtmosphereUniforms} from './atmosphere-uniforms.js';
import {UnitOcclusion} from './unit-occlusion.js';
import {SelectionOverlays,selectionColorHex} from './selection-overlays.js';

const CANONICAL_MERGE_ATTRS=new Set(['position','normal','uv','color']);
function normalizeMergeGeometries(geometries){
  if(!geometries.length)return geometries;
  let hasNormal=false,hasUv=false,hasColor=false;
  for(const geometry of geometries){
    for(const name of Object.keys(geometry.attributes))if(!CANONICAL_MERGE_ATTRS.has(name))geometry.deleteAttribute(name);
    if(geometry.getAttribute('normal'))hasNormal=true;
    if(geometry.getAttribute('uv'))hasUv=true;
    if(geometry.getAttribute('color'))hasColor=true;
  }
  for(const geometry of geometries){
    const count=geometry.getAttribute('position')?.count||0;
    if(hasNormal&&!geometry.getAttribute('normal'))geometry.computeVertexNormals();
    if(hasUv&&!geometry.getAttribute('uv'))geometry.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(count*2),2));
    if(hasColor){
      const existing=geometry.getAttribute('color');
      if(!existing)geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(count*3).fill(1),3));
      else if(existing.itemSize!==3){
        const rgb=new Float32Array(count*3);
        for(let i=0;i<count;i++){rgb[i*3]=existing.getX(i);rgb[i*3+1]=existing.getY(i);rgb[i*3+2]=existing.getZ(i);}
        geometry.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3));
      }
    }
  }
  return geometries;
}

const mat=(color,extra={})=>standardMaterial({color,roughness:1,...extra});
const MIN_CAMERA_ZOOM=16,MAX_CAMERA_ZOOM=60,MAX_CAMERA_DISTANCE=84;
export const CAMERA_PRESETS={balanced:{label:'Perspective',tilt:32*Math.PI/180,zoom:42},cinematic:{label:'Close view',tilt:20*Math.PI/180,zoom:28},tactical:{label:'Overview',tilt:56*Math.PI/180,zoom:46}};
export class WorldView {
  constructor(container,settings,renderer=createWorldRenderer()){
    this.container=container;this.settings=settings;this.nodes=new Map();this.selection=new Set();this.fx=[];this.treeIndices=new Map();this.unitBatches=new Map();this.dynamicScale=1;this.frameAverage=.016;this.performanceClock=0;this.vfxTimer=createFrameTimer({targetSeconds:1/targetFrameRate(settings)});this.target=new THREE.Vector3(-37,0,29);this.angle=Math.PI/4;this.zoom=48;this.tilt=(CAMERA_PRESETS[settings.cameraPreset]||CAMERA_PRESETS.balanced).tilt;
    // GPU timer queries are an opt-in diagnostic: on ANGLE/D3D11 they can
    // more than halve the frame rate. Default quality adaptation uses CPU
    // frame time plus WebGPU queue pressure, which has no measurement cost.
    this.renderer=renderer;this.gpuTimer=settings?.gpuTiming===true?createGpuFrameTimer(renderer):null;this.renderer.setPixelRatio(Math.min(devicePixelRatio,settings.quality==='high'?2:settings.quality==='low'?1:1.25));this.renderer.setSize(container.clientWidth||innerWidth,container.clientHeight||innerHeight,false);this.renderer.shadowMap.enabled=settings.quality!=='low';this.renderer.shadowMap.type=THREE.PCFShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.AgXToneMapping;this.renderer.toneMappingExposure=1.22;container.appendChild(this.renderer.domElement);
    this.atmosphereUniforms=createAtmosphereUniforms();
    this.bloomPipeline=null;
    this.webglBloomPipeline=null;
    this.webglBloomLoading=false;
    this.webglBloomFailed=false;
    this.renderQuality=settings.quality;this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0xb6cfdc);this.scene.fog=new THREE.Fog(0xb6cfdc,112,245);
    this.camera=new THREE.PerspectiveCamera(46,innerWidth/innerHeight,.5,400);this.raycaster=new THREE.Raycaster();this.mouse=new THREE.Vector2();this.plane=new THREE.Plane(new THREE.Vector3(0,1,0),0);this.clock=0;this.ruinClock=0;
    this.hemi=new THREE.HemisphereLight(0xddf2ff,0x6d844c,1.16);this.scene.add(this.hemi);this.sun=new THREE.DirectionalLight(0xfff1cf,3.12);this.sun.position.set(-48,62,32);this.sun.castShadow=true;this.sun.shadow.mapSize.set(settings.quality==='high'?2048:1024,settings.quality==='high'?2048:1024);this.sun.shadow.radius=settings.quality==='high'?1.85:2.15;Object.assign(this.sun.shadow.camera,{left:-55,right:55,top:55,bottom:-55,near:1,far:180});this.sun.shadow.bias=-.00025;this.sun.shadow.normalBias=.025;nodeRuntime()?.configureDirectionalShadow(this.sun,this.renderer);this.scene.add(this.sun,this.sun.target);
    this.materials={stone:mat(0xc1b9a4),stoneDark:mat(0x8c9288),plaster:mat(0xe6d5b4),wood:mat(0x756046),darkwood:mat(0x483c30),roof:mat(0x5a6c66),roofRed:mat(0x8b5949),gold:mat(0xd9b865,{metalness:.35,roughness:.55}),iron:mat(0x5a636a,{metalness:.68,roughness:.46}),leaf:mat(0x617b4b),leafDark:mat(0x3e6550),trunk:mat(0x66563e),skin:mat(0xd2b08d),berry:mat(0x9d4d48),soil:mat(0x837052),furrow:mat(0x6b6343),crop:mat(0xc3ad62),water:mat(0x6a9fa6,{metalness:.35,roughness:.25,transparent:true,opacity:.85}),shadow:new THREE.MeshBasicMaterial({color:0x26382c,transparent:true,opacity:.14,depthWrite:false})};
    this.geo={box:new THREE.BoxGeometry(1,1,1),sphere:new THREE.IcosahedronGeometry(1,0),cylinder:new THREE.CylinderGeometry(1,1,1,10),cone:new THREE.ConeGeometry(1,1,7),roof:new THREE.ConeGeometry(1,1,4),ring:new THREE.RingGeometry(.83,1,32)};
    this.teamMaterials=[mat(0x397f8c),mat(0x9a687d)];
    this.terrain=new THREE.Group();this.scene.add(this.terrain);this.objects=new THREE.Group();this.scene.add(this.objects);
    this.fogCanvas=document.createElement('canvas');this.fogCanvas.width=this.fogCanvas.height=80;this.fogCtx=this.fogCanvas.getContext('2d');
    this.fogTexture=new THREE.CanvasTexture(this.fogCanvas);this.fogTexture.flipY=false;this.fogTexture.generateMipmaps=false;this.fogTexture.minFilter=THREE.LinearFilter;this.fogTexture.magFilter=THREE.LinearFilter;this.fogUploadedVersion=-1;
    this.fogTint=new THREE.Color(0x13201e);
    this.battleFog={mask:{value:this.fogTexture},scale:{value:1/WORLD},enabled:{value:0},tint:{value:this.fogTint},blur:{value:settings.quality==='low'?0:1}};
    this.disableFootPlacement=settings.quality==='low';
    this.marker=new THREE.Group();for(let i=0;i<4;i++){const m=new THREE.Mesh(this.geo.box,new THREE.MeshBasicMaterial({color:0xf5d991}));m.scale.set(.13,.06,1.4);m.position.set(Math.sin(i*Math.PI/2)*1.8,.45,Math.cos(i*Math.PI/2)*1.8);m.rotation.y=i*Math.PI/2;this.marker.add(m);}this.scene.add(this.marker);this.marker.visible=false;
    this.canvasRect=null;
    this.ghost=new THREE.Group();this.scene.add(this.ghost);this.resize=()=>{const width=this.container.clientWidth||innerWidth,height=this.container.clientHeight||innerHeight;this.camera.aspect=width/height;this.camera.updateProjectionMatrix();this.renderer.setSize(width,height,false);this.webglBloomPipeline?.setSize?.(width,height);this.canvasRect=null;this.updateCamera();};window.addEventListener('resize',this.resize);this.resize();
    this.buildingDamage=new BuildingDamageEffects(this.scene,settings.quality);
    this.selectionOverlays=new SelectionOverlays(this);
    this.unitOcclusion=new UnitOcclusion(this);
    this.hoverEntityId=null;
  }
  piece(parent,geometry,material,x,y,z,sx=1,sy=1,sz=1,ry=0){const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.rotation.y=ry;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;}
  box(g,m,x,y,z,w,h,d,ry=0){return this.piece(g,this.geo.box,m,x,y,z,w,h,d,ry);}
  cylinder(g,m,x,y,z,r,h){return this.piece(g,this.geo.cylinder,m,x,y,z,r,h,r);}
  roof(g,m,x,y,z,w,h,d){return this.piece(g,this.geo.roof,m,x,y,z,w,h,d,Math.PI/4);}
  clearGroup(group){for(const child of [...group.children])group.remove(child);}
  mergeModel(group){
    group.updateMatrixWorld(true);const byMaterial=new Map(),remove=[];
    // Head and leg pivots keep their own meshes so articulated parts stay animatable.
    const inPivot=node=>{for(let p=node;p&&p!==group;p=p.parent){const u=p.userData;if(u?.deerHead||u?.legHip||u?.legKnee)return true;}return false;};
    group.traverse(child=>{if(!child.isMesh||child.userData.flag||child.userData.relicHalo||child.parent.userData.windmill||child.parent.userData.gate||child.parent.userData.dockPier||inPivot(child))return;const key=child.material.uuid+':'+JSON.stringify(child.userData.motion||null);if(!byMaterial.has(key))byMaterial.set(key,{material:child.material,geometries:[],motion:child.userData.motion});const geometry=child.geometry.clone().applyMatrix4(child.matrixWorld);ensureModelIndices(geometry);byMaterial.get(key).geometries.push(geometry);remove.push(child);});
    for(const child of remove)child.removeFromParent();
    for(const {material,geometries,motion} of byMaterial.values()){normalizeMergeGeometries(geometries);const geometry=mergeGeometries(geometries);if(geometry){const mesh=new THREE.Mesh(geometry,material);mesh.castShadow=material!==this.materials.shadow;mesh.receiveShadow=true;mesh.userData.motion=motion;group.add(mesh);}for(const geo of geometries)geo.dispose();}
    return group;
  }
  distantCatalogue(){return this.settings.distantUnits===false?null:authoredCatalogue('far');}
  unitDetail(e,x,y,z){
    if(!this.distantCatalogue())return 'near';
    const quality=this.settings.quality;
    const baseThreshold=quality==='low'?48:quality==='medium'?36:26;
    const budgetMs=1000/(quality==='low'?30:quality==='medium'?45:60);
    const pressure=this.frameTimeMs>budgetMs*1.15?Math.min(1.65,this.frameTimeMs/budgetMs):1;
    const distance=Math.hypot(this.camera.position.x-x,this.camera.position.y-y,this.camera.position.z-z);
    const previous=(this.unitLodState??=new Map()).get(e.id);
    const decision=lodDecision({distance,worldHeight:unitScreenHeight(e.type),viewportHeight:this.frameViewportHeight||this.container?.clientHeight||globalThis.innerHeight||720,fovDegrees:this.camera.fov,previous,threshold:baseThreshold*pressure,hysteresis:.8,enabled:true});
    this.unitLodState.set(e.id,decision);
    return decision.detail;
  }
  unitNode(e){const variant=workerVisualTask(this,e),key=`${e.type}:${variant}`,rigid=this.settings.rigidUnits!==false;let batch=this.unitBatches.get(key);
    if(!batch){const capacity=Math.max(512,this.sim.players.length*(this.sim.options.populationLimit||160)),far=this.distantCatalogue();
      const raw=this.makeUnit(e,null);
      const weapon=weaponAnchor(raw,e.type);
      if(e.type==='catapult'||e.type==='trebuchet')separateSiegePayload(raw);
      const model=mergeUnitModel(this,raw,true);model.updateMatrixWorld(true);
      batch={parts:[],farParts:[],ids:[],renderIds:[],farRenderIds:[],free:[],capacity,model3d:model.userData.model3d,weapon};
      const fill=(source,parts,renderIds,castFarShadow)=>{
        if(rigid){const part=createRigidUnitPart(this,source,batch,renderIds);if(part){part.castShadow=castFarShadow;parts.push(part);this.objects.add(part);}}
        source.traverse(part=>{if(!part.isMesh||rigid&&!part.material.transparent)return;const geometry=part.geometry.clone().applyMatrix4(part.matrixWorld);geometry.setAttribute('instanceOwner',new THREE.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage));const inst=new THREE.InstancedMesh(geometry,part.material,capacity);inst.count=0;inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);inst.castShadow=castFarShadow&&part.material!==this.materials.shadow;inst.receiveShadow=true;inst.frustumCulled=false;inst.userData.unitIds=renderIds;inst.userData.motion=part.userData.motion;parts.push(inst);this.objects.add(inst);});
        this.releaseNode(source);
      };
      fill(model,batch.parts,batch.renderIds,true);
      if(far&&hasDistinctFarUnit(e,far)){const distantRaw=this.makeUnit(e,far);if(e.type==='catapult'||e.type==='trebuchet')separateSiegePayload(distantRaw);const distant=mergeUnitModel(this,distantRaw,true);distant.updateMatrixWorld(true);fill(distant,batch.farParts,batch.farRenderIds,this.settings.quality==='high');}
      this.unitBatches.set(key,batch);}
    const index=batch.free.length?batch.free.pop():batch.ids.length;batch.ids[index]=e.id;
    const node=new THREE.Group();node.userData.batch=batch;node.userData.index=index;node.userData.model3d=batch.model3d;node.userData.unitVariant=variant;return node;
  }
  groundTexture(seed,map){const c=document.createElement('canvas');c.width=c.height=1024;const ctx=c.getContext('2d'),rng=seededRandom(seed);ctx.fillStyle=isSnowBiome(map)?'#d3dbcd':terrainBiome(map).ground[0];ctx.fillRect(0,0,1024,1024);
    for(let i=0;i<65000;i++){const x=rng()*1024,y=rng()*1024;ctx.fillStyle=rng()>.5?'rgba(43,68,35,.075)':'rgba(230,221,168,.07)';ctx.fillRect(x,y,2+rng()*7,2+rng()*7);}
    for(const sign of [1,-1]){ctx.strokeStyle='#ab9d78';ctx.lineWidth=20;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(((-39*sign+80)/160)*1024,((30*sign+80)/160)*1024);ctx.lineTo(((-27*sign+80)/160)*1024,((24*sign+80)/160)*1024);ctx.lineTo(((-27*sign+80)/160)*1024,((0+80)/160)*1024);ctx.stroke();}
    const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;return texture;
  }
  attach(sim){const camera=this.sim===sim?{target:this.target.clone(),zoom:this.zoom,angle:this.angle,tilt:this.tilt}:null;if(this.sim!==sim){this.skirmisherReleases?.clear();this.crossbowVolleys?.clear();this.ironbreakerStrikes?.clear();this.weaponStrikes?.clear();this.siegeReleases?.clear();this.heroCastPoses?.clear();}this.sim=sim;this.canvasRect=null;
    this.wallVisuals?.dispose();this.wallVisuals=null;
    this.unitOcclusion?.reset();
    if(this.selectionOverlays){this.selectionOverlays.treeForestRef=null;this.selectionOverlays.treeCoords=null;this.selectionOverlays.rangeKey='';}
    this.hoverEntityId=null;
    this.jointPoseCache=new Map();this.jointPoseSlots=[];this.jointPoseEntity=null;this.jointPoseRoot=null;
    this.localMotion??=new LocalMotion();this.localMotion.clear();this.localBlend=1;
    this.locomotion??=new UnitLocomotion();this.locomotion.clear();this.locomotionPrunedAt=0;
    this.footPoses=new Map();this.footPoseEntity=null;
    this.unitActions??=new UnitActions();this.unitActions.clear();
    for(const batch of this.unitBatches.values())for(const part of [...batch.parts,...(batch.farParts||[])]){disposeRigidPart(part);part.geometry.dispose();part.dispose();part.removeFromParent();}this.unitBatches.clear();this.unitLodState?.clear();
    const sharedGeometry=new Set([...Object.values(this.geo),...(this.authoredGeometry||[]),...(this.sharedModelGeometry||[]),...retainedEpicPropGeometries(),...[this.epicPlumeGeo,this.epicSmokeGeo,this.epicMistGeo].filter(Boolean)]),sharedMaterials=new Set([...Object.values(this.materials),...this.teamMaterials,...(this.sceneryFogMaterials?.values()||[])]),sharedTextures=new Set([this.fogTexture,...retainedSurfaceTextures(),...[this.forestShadowMap,this.epicWaterTex,this.epicMistTex,this.epicFireTex,this.epicSmokeTex].filter(Boolean)]);
    for(const material of sharedMaterials)for(const key of ['map','bumpMap','normalMap','roughnessMap'])if(material[key])sharedTextures.add(material[key]);
    this.terrainDetails?.dispose?.();this.terrainDetails=null;
    for(const root of [this.objects,this.terrain])root.traverse(child=>{if(!child.isMesh)return;if(child.geometry&&!sharedGeometry.has(child.geometry))child.geometry.dispose();if(child.isInstancedMesh)child.dispose();if(child.material&&!sharedMaterials.has(child.material)){for(const key of ['map','bumpMap','normalMap','roughnessMap'])if(child.material[key]&&!sharedTextures.has(child.material[key]))child.material[key].dispose();for(const texture of child.material.frontierOwnedTextures||[])texture.dispose();child.material.dispose();}});
    for(const material of this.sceneryFogMaterials?.values()||[])material.dispose();
    this.sceneryFogMaterials?.clear();
    this.clearGroup(this.objects);this.clearGroup(this.terrain);this.nodes.clear();this.treeIndices.clear();for(const f of this.fx)releaseEffect(f);this.fx=[];this.flightEffects?.clearBatches();
    this.applyTeamColors(sim);
    this.buildLandscape(sim);if(camera){this.target.copy(camera.target);this.zoom=camera.zoom;this.angle=camera.angle;this.tilt=camera.tilt;this.updateCamera();}else{const home=sim.owned(0,'building','towncenter')[0]||sim.players[0].start||{x:-37,z:30};this.zoom=58;this.focus(home.x,home.z);}prepareViewport(this);this.buildForest(sim);
    for(const entity of sim.entities){const e=sim.resourceMemory?.get(entity.id)??entity;if(e.hp>0&&!(e.kind==='resource'&&e.type==='wood'))sceneNodeFor(this,e,e.owner===0||e.kind==='shrine'||sim.isVisible(e.x,e.z)||(e.kind==='resource'||e.kind==='relic')&&sim.isExplored(e.x,e.z));}
    this.updateFog();
    trimAuthoredAssets(this);
    const activeMap=sim?.options?.map,activeQuality=this.renderQuality||this.settings.quality;
    const surfaceToken=(this.surfaceMapToken||0)+1;this.surfaceMapToken=surfaceToken;
    const canStreamSurfaces=retainedSurfaceTextures().size>0||(typeof window!=='undefined'&&typeof Image!=='undefined');
    if(activeMap&&canStreamSurfaces&&!hasSurfaceAssetsForMap(activeQuality,activeMap)){
      this.surfaceMapReady=loadSurfaceAssets(activeQuality,this.renderer,{map:activeMap})
        .then(()=>true,error=>{console.warn('Biome surfaces could not load:',error.message);return false;})
        .then(complete=>{
          if(this.sim!==sim||this.renderingReleased||this.graphicsFatal||this.graphicsLoading||this.graphicsRebuilding||this.surfaceMapToken!==surfaceToken)return false;
          applySurfaceMaterials(this);refreshGroundSurface(this);trimSurfaceAssets(this);this.runtimeProgramsReady=warmRuntimePrograms(this,{force:true});return complete;
        });
    }else{
      this.surfaceMapReady=Promise.resolve(true);
      trimSurfaceAssets(this);
    }
  }
  // Team colour lives on shared materials, so a palette change is a handful of
  // hex writes rather than a scene rebuild. Both the rebuild path and the
  // colour-blind setting call through here so they cannot drift apart.
  applyTeamColors(sim){
    if(!sim)return;
    sim.players.forEach((player,i)=>{if(this.teamMaterials[i])this.teamMaterials[i].color.setHex(player.color??FACTIONS[player.faction].color);});
  }
  makeRiver(center=0,width=5){const vertices=[],indices=[];for(let i=0;i<=80;i++){const z=-80+i*2,x=center+Math.sin(z*.045)*(width===5?4:3);vertices.push(x-width,.08,z,x+width,.08,z);if(i<80){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setIndex(indices);geo.computeVertexNormals();this.terrain.add(new THREE.Mesh(geo,this.materials.water));
    const bridge=new THREE.Group();this.box(bridge,this.materials.wood,center,.38,0,15,.55,15);for(let z=-7;z<=7;z+=2)this.box(bridge,this.materials.darkwood,center,.7,z,15,.14,.12);for(const z of [-7,7]){this.box(bridge,this.materials.darkwood,center,1.4,z,15,.22,.22);for(const x of [-7,-3,3,7])this.box(bridge,this.materials.darkwood,center+x,1,z,.3,2,.3);}this.terrain.add(this.mergeModel(bridge));
  }
  flag(g,team,x,y,z,size=1){this.cylinder(g,this.materials.darkwood,x,y/2,z,.07,y);const flag=this.box(g,team,x+size*.5,y-.45,z,size,.75*size,.035);flag.userData.flag=true;}
  houseModel(g,team,x,z,scale=1){const m=this.materials;this.box(g,m.stone,x,.25,z,4.1*scale,.5,3.8*scale);this.box(g,m.plaster,x,1.7*scale,z,3.8*scale,2.8*scale,3.4*scale);this.roof(g,team,x,3.45*scale,z,3.3*scale,2.3*scale,3*scale);
    this.box(g,m.darkwood,x,1.25*scale,z+1.73*scale,.8*scale,2*scale,.08);for(const side of [-1,1]){this.box(g,m.darkwood,x+side*1.3*scale,1.95*scale,z+1.75*scale,.5*scale,.65*scale,.06);this.box(g,m.wood,x+side*1.85*scale,1.65*scale,z+1.74*scale,.15,2.8*scale,.12);}this.box(g,m.darkwood,x,2.9*scale,z+1.75*scale,3.8*scale,.18,.12);this.box(g,m.stoneDark,x+1.1*scale,3.7*scale,z-.6*scale,.45,1.8*scale,.5);
  }
  towerModel(g,team,x,z,scale=1,roof=true){const m=this.materials;this.cylinder(g,m.stoneDark,x,.3,z,1.65*scale,.6);this.cylinder(g,m.stone,x,3*scale,z,1.35*scale,6*scale);this.cylinder(g,m.stoneDark,x,5.8*scale,z,1.6*scale,.65);for(let i=0;i<8;i++){const a=i*Math.PI/4;this.box(g,m.stone,x+Math.sin(a)*1.4*scale,6.3*scale,z+Math.cos(a)*1.4*scale,.65*scale,.8*scale,.65*scale,a);}this.box(g,m.darkwood,x,3.8*scale,z+1.36*scale,.34,1.1,.05);if(roof)this.roof(g,team,x,7.2*scale,z,2.1*scale,2.5*scale,2.1*scale);}
  makeBuilding(e){const g=new THREE.Group(),m=this.materials,team=this.teamMaterials[e.owner];const t=e.type;
    const shadow=new THREE.Mesh(new THREE.CircleGeometry(e.r*1.2,24),m.shadow);shadow.rotation.x=-Math.PI/2;shadow.position.y=.03;g.add(shadow);
    if(t==='farm'){this.box(g,m.soil,0,.08,0,5.5,.15,5.5);for(let i=-2;i<=2;i++){this.box(g,m.furrow,i,.15,0,.15,.1,5.1);for(let k=-2;k<=2;k++)this.piece(g,this.geo.cone,m.crop,i+.3,.4,k,.18,.8,.18);}for(const x of [-3,3])for(const z of [-3,3])this.box(g,m.wood,x,.45,z,.15,.9,.15);return g;}
    if(t==='wall'){this.box(g,m.stoneDark,0,.35,0,2.9,.8,2.1);this.box(g,m.stone,0,1.92,0,2.85,3.55,1.45);for(const edge of [-1,1])for(const x of [-1,0,1])this.box(g,m.stone,x,3.95,edge*.56,.58,.78,.32);return g;}
    if(t==='gate'){for(const x of [-2,2])this.towerModel(g,team,x,0,.58,false);this.box(g,m.stone,0,3.55,0,4.2,1.25,1.6);this.box(g,team,0,4.25,0,4.8,.55,1.95);const gate=new THREE.Group();for(let x=-1.15;x<=1.15;x+=.38)this.box(gate,m.iron,x,1.45,.04,.08,2.6,.08);for(const yy of [.7,1.45,2.2])this.box(gate,m.iron,0,yy,.04,2.5,.09,.1);gate.userData.gate=true;g.userData.portcullis=gate;g.add(gate);return g;}
    if(t==='tower'){this.towerModel(g,team,0,0,1,true);this.flag(g,team,0,9,0,.9);return g;}
    if(t==='keep'){this.box(g,m.stone,0,3,0,6,6,6);for(const x of [-3,3])for(const z of [-3,3])this.towerModel(g,team,x,z,.85,false);this.roof(g,team,0,7.3,0,4,3.6,4);this.box(g,m.darkwood,0,1.5,3.02,1.5,3,.08);this.flag(g,team,0,10,0,1.5);return g;}
    if(t==='wonder'){for(let i=0;i<3;i++)this.box(g,m.stone,0,.3+i*.5,0,10-i*1.5,.6,10-i*1.5);this.box(g,m.plaster,0,3.1,0,5.5,4,5.5);for(const x of [-2.5,2.5])for(const z of [-2.5,2.5]){this.cylinder(g,m.stone,x,4,z,.4,5.5);this.roof(g,m.gold,x,7.4,z,1.2,1.8,1.2);}this.cylinder(g,m.stone,0,6.4,0,2.2,3);this.piece(g,new THREE.SphereGeometry(2.25,12,8,0,Math.PI*2,0,Math.PI/2),m.gold,0,7.9,0);this.flag(g,team,0,11,0,1.5);return g;}
    if(t==='towncenter'){this.houseModel(g,team,0,0,1.4);this.houseModel(g,team,-3,-1,.85);this.houseModel(g,team,3,-1,.85);this.towerModel(g,team,0,-2,.65,true);this.box(g,m.wood,0,1,3.5,6,.3,1.8);for(const x of [-2.7,2.7])this.box(g,m.darkwood,x,.6,3.5,.18,1.3,.18);this.flag(g,team,0,8,1,1.5);return g;}
    if(t==='house'){this.houseModel(g,team,0,0);return g;}
    if(t==='mill'){this.houseModel(g,team,0,0,.9);const blades=new THREE.Group();blades.position.set(0,3,1.7);for(let i=0;i<4;i++){const blade=this.box(blades,m.wood,0,1.35,0,.35,2.9,.16);blade.position.set(Math.sin(i*Math.PI/2)*1.5,Math.cos(i*Math.PI/2)*1.5,0);blade.rotation.z=-i*Math.PI/2;}blades.userData.windmill=true;g.add(blades);return g;}
    if(t==='camp'||t==='mine'){this.box(g,m.stoneDark,0,.15,0,4,.3,3.5);for(const x of [-1.6,1.6])for(const z of [-1.3,1.3])this.box(g,m.wood,x,1.2,z,.2,2.4,.2);this.roof(g,team,0,2.5,0,3,1.5,2.7);for(let i=0;i<5;i++){if(t==='camp'){const log=this.cylinder(g,m.trunk,-1+i*.4,.5,1.3,.25,2);log.rotation.x=Math.PI/2;}else this.piece(g,this.geo.sphere,m.stoneDark,-1+i*.5,.4,1.2,.4,.5,.6);}return g;}
    this.houseModel(g,team,0,0,t==='monastery'?1.35:1.1);
    if(t==='barracks'){this.box(g,m.stoneDark,0,.12,3.5,6,.2,2);for(const x of [-2,2]){this.box(g,m.wood,x,1.4,3.4,.16,2.8,.16);this.box(g,m.wood,x,2,3.4,1.4,.16,.2);}this.flag(g,team,2.4,5,2.4,1.1);}
    if(t==='range'){for(const x of [-2,0,2]){this.box(g,m.wood,x,.8,3.5,.15,1.6,.15);const target=this.piece(g,this.geo.cylinder,m.plaster,x,1.6,3.5,.7,.1,.7);target.rotation.x=Math.PI/2;const bull=this.piece(g,this.geo.cylinder,team,x,1.6,3.58,.25,.11,.25);bull.rotation.x=Math.PI/2;}}
    if(t==='stable'){for(const x of [-2.8,2.8]){this.box(g,m.wood,x,.7,2.5,.18,1.4,4);this.box(g,m.wood,x,1,2.5,.2,.2,4);}this.box(g,m.wood,0,.3,3.5,4,.6,.7);}
    if(t==='workshop'){this.box(g,m.wood,0,.7,3.3,3,.8,1);for(const x of [-1.3,1.3]){const wheel=this.cylinder(g,m.darkwood,x,.65,3.3,.65,.15);wheel.rotation.z=Math.PI/2;}this.box(g,m.wood,0,1.7,3.3,.2,2.3,.2,-.4);}
    if(t==='blacksmith'){this.box(g,m.stoneDark,2,2,0,1.2,4,1.2);this.box(g,m.iron,0,.7,3,1.4,.3,.7);this.box(g,m.iron,0,.35,3,.5,.7,.5);}
    if(t==='market'){for(let i=-1;i<=1;i++){this.box(g,m.wood,i*2,1,3.3,1.7,1.4,.8);this.box(g,i%2===0?team:m.plaster,i*2,2.1,3.3,1.9,.16,1.3);}for(let i=0;i<6;i++)this.piece(g,this.geo.sphere,m.gold,-2+i*.75,1.8,3.3,.2,.2,.2);}
    if(t==='monastery'){this.towerModel(g,team,0,-2,.6,true);this.box(g,m.gold,0,7.6,-2,.2,1.5,.2);this.box(g,m.gold,0,7.8,-2,.8,.16,.18);}
    return g;
  }
  makeUnit(e){const g=new THREE.Group(),m=this.materials,team=this.teamMaterials[e.owner],t=e.type;const shadow=new THREE.Mesh(new THREE.CircleGeometry(t==='ram'?1.6:.9,12),m.shadow);shadow.rotation.x=-Math.PI/2;shadow.position.y=.04;g.add(shadow);const body=new THREE.Group();g.add(body);g.userData.body=body;
    if(t==='ram'||t==='catapult'){this.box(body,m.wood,0,.8,0,1.6,.65,2.8);for(const x of [-.95,.95])for(const z of [-.8,.8]){const wheel=this.cylinder(body,m.darkwood,x,.55,z,.55,.2);wheel.rotation.z=Math.PI/2;}
      if(t==='ram'){this.roof(body,team,0,1.9,0,1.8,1.2,2.7);const log=this.cylinder(body,m.trunk,0,1.15,1.1,.23,3.3);log.rotation.x=Math.PI/2;this.box(body,m.iron,0,1.15,2.7,.55,.55,.4);}else{this.box(body,m.wood,0,2,0,.3,3.4,.3);const arm=this.box(body,m.wood,0,3,0,.22,.22,4.6);arm.rotation.x=-.6;this.box(body,m.stoneDark,0,1.5,-1.6,.75,1,.75);this.flag(body,team,.9,2.2,0,.5);}return g;}
    let y=0;
    if(t==='knight'||t==='scout'){this.box(body,m.darkwood,0,1,0,.8,.7,1.7);this.box(body,m.darkwood,0,1.6,.72,.45,.85,.65);this.piece(body,this.geo.sphere,m.darkwood,0,1.85,1,.35,.35,.5);for(const x of [-.28,.28])for(const z of [-.55,.55])this.box(body,m.darkwood,x,.45,z,.16,.9,.16);this.box(body,team,0,1.2,0,.9,.25,1);y=.9;}
    this.box(body,t==='swordsman'||t==='knight'?m.iron:team,0,1.05+y,0,.58,.75,.4);this.piece(body,this.geo.sphere,m.skin,0,1.66+y,0,.25,.28,.25);
    if(t!=='villager'&&t!=='monk')this.piece(body,this.geo.sphere,m.iron,0,1.85+y,-.02,.27,.15,.28);
    if(t==='monk'){this.piece(body,this.geo.cone,m.plaster,0,.8,0,.5,1.6,.5);this.box(body,m.gold,.45,1.3,.2,.07,1.8,.07);}
    for(const side of [-1,1]){this.box(body,m.darkwood,side*.16,.35+y,0,.18,.65,.2);this.box(body,t==='knight'?m.iron:team,side*.4,1.1+y,0,.18,.65,.2);}
    if(t==='spearman'||t==='knight'||t==='scout'){this.box(body,m.wood,.55,1.5+y,.1,.065,2.8,.065);this.piece(body,this.geo.cone,m.iron,.55,3+y,.1,.14,.45,.14);}
    if(t==='swordsman'){this.box(body,m.iron,.5,1.2,.45,.09,.08,1.2);this.box(body,team,-.5,1.1,.2,.08,.8,.55);}
    if(t==='king'){this.cylinder(body,m.gold,0,1.95,0,.29,.22);for(let i=0;i<5;i++)this.piece(body,this.geo.cone,m.gold,Math.sin(i*Math.PI*.4)*.23,2.15,Math.cos(i*Math.PI*.4)*.23,.075,.3,.075);this.box(body,m.gold,.5,1.2,.4,.09,.1,1.1);this.box(body,team,0,1.15,-.27,.72,1.05,.06);}
    if(t==='archer'){const bow=new THREE.Mesh(new THREE.TorusGeometry(.45,.045,4,12,Math.PI),m.wood);bow.position.set(.5,1.2,.1);bow.rotation.z=-Math.PI/2;body.add(bow);}
    if(t==='villager'){this.box(body,m.wood,.5,1.2,.1,.07,1.3,.07);this.box(body,m.iron,.5,1.8,.1,.5,.16,.1);}
    return g;
  }
  createNode(e){if(e.kind==='resource'&&e.type==='wood')return;let g;
    if(e.kind==='building')g=this.mergeModel(this.makeBuilding(e));else if(e.kind==='unit')g=this.unitNode(e);else{g=new THREE.Group();if(e.kind==='shrine'){this.cylinder(g,this.materials.stoneDark,0,.25,0,3,.5);for(const x of [-1.5,1.5])for(const z of [-1.5,1.5])this.cylinder(g,this.materials.stone,x,2,z,.35,4);this.roof(g,this.materials.stone,0,4.2,0,3,1.4,3);this.piece(g,this.geo.sphere,this.materials.gold,0,2,0,.8,.8,.8);}else if(e.type==='food'){for(let i=0;i<4;i++){this.piece(g,this.geo.sphere,this.materials.leaf,-.7+i*.45,.75,(i%2)*.6,1,1,1);for(let j=0;j<3;j++)this.piece(g,this.geo.sphere,this.materials.berry,-.8+i*.5,1.2,j*.35-.2,.16,.16,.16);}}else{for(let i=0;i<4;i++)this.piece(g,this.geo.sphere,e.type==='gold'?this.materials.gold:this.materials.stoneDark,(i%2)*1.25-.6,.7,Math.floor(i/2)*1.2-.6,.85,1.1+i*.13,1);}}
    if(e.kind==='resource'||e.kind==='shrine')g=this.mergeModel(g);
    g.position.set(e.x,0,e.z);g.userData.entity=e.id;g.traverse(child=>child.userData.entity=e.id);if(!g.userData.batch)this.objects.add(g);this.nodes.set(e.id,g);
    if(e.kind==='building'){const r=new THREE.Mesh(this.geo.ring,new THREE.MeshBasicMaterial({color:selectionColorHex(this.sim,e,true),transparent:true,opacity:.92,side:THREE.DoubleSide,depthWrite:false}));r.rotation.x=-Math.PI/2;r.position.y=.13;r.scale.setScalar(e.r+(.6));r.visible=false;r.userData.selection=true;g.add(r);g.userData.ring=r;}
    return g;
  }
  updateFog(){this.fogRevision=this.sim.fogRevision;return updateFogTexture(this);}
  groundPoint(clientX,clientY){const rect=this.renderer.domElement.getBoundingClientRect();this.mouse.set((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1);this.raycaster.setFromCamera(this.mouse,this.camera);const point=this.landscape?this.landscape.rayPoint(this.raycaster.ray):this.raycaster.ray.intersectPlane(this.plane,new THREE.Vector3());return point&&insideMap(point.x,point.z,this.sim?.worldSize||WORLD)?point:null;}
  pick(clientX,clientY){this.groundPoint(clientX,clientY);const hits=this.raycaster.intersectObjects(this.objects.children,true);for(const hit of hits){let id=hit.object.userData.entity;if(hit.object.userData.treeIds)id=hit.object.userData.treeIds[hit.instanceId];if(hit.object.userData.unitIds)id=hit.object.userData.unitIds[hit.instanceId];if(hit.object.userData.wallIds)id=hit.object.userData.wallIds[hit.instanceId];const e=this.sim.resourceMemory?.get(id)??this.sim.get(id);if(e&&!(e.hp<=0)&&(e.owner===0||e.kind==='shrine'||this.sim.isVisible?.(e.x,e.z)||((e.kind==='resource'||e.kind==='relic')&&this.sim.isExplored?.(e.x,e.z))))return e;}return pickFruitVolume(this);}
  project(e,rect=this.renderer.domElement.getBoundingClientRect()){const x=e.renderX??e.x,z=e.renderZ??e.z,v=(this.projectVec??=new THREE.Vector3()).set(x,this.entityHeight(e,x,z)+(e.kind==='building'?7:UNITS[e.type]?.naval?5:3),z).project(this.camera);return {x:rect.left+(v.x+1)*rect.width/2,y:rect.top+(1-v.y)*rect.height/2,visible:v.z>-1&&v.z<1};}
  focus(x,z){if(!Number.isFinite(x)||!Number.isFinite(z))return;const limit=(this.sim?.worldSize||WORLD)/2-8,xx=Math.max(-limit,Math.min(limit,x)),zz=Math.max(-limit,Math.min(limit,z));this.target.set(xx,this.groundHeight?.(xx,zz)||0,zz);this.updateCamera();}
  pan(dx,dz){const c=Math.cos(this.angle),s=Math.sin(this.angle);this.focus(this.target.x+dx*c+dz*s,this.target.z-dx*s+dz*c);}
  updateCamera(){
    // A steep overview can pull farther back at the same horizontal zoom.
    this.zoom=THREE.MathUtils.clamp(this.zoom,MIN_CAMERA_ZOOM,Math.min(MAX_CAMERA_ZOOM,MAX_CAMERA_DISTANCE*Math.cos(this.tilt)));
    let sx=0,sy=0,sz=0;
    if(this.cameraShake&&this.cameraShake.time<this.cameraShake.duration&&!this.settings?.reducedMotion){
      const sh=this.cameraShake,rem=1-sh.time/sh.duration,amp=sh.intensity*rem*rem;
      sx=Math.sin(sh.time*62)*amp;sy=Math.cos(sh.time*79)*amp*.55;sz=Math.sin(sh.time*53+1.7)*amp;
    }
    this.camera.position.set(this.target.x+Math.sin(this.angle)*this.zoom+sx,this.target.y+Math.tan(this.tilt)*this.zoom+sy,this.target.z+Math.cos(this.angle)*this.zoom+sz);this.camera.lookAt(this.target);this.camera.updateMatrixWorld();if(this.sun){const span=Math.max(34,Math.min(110,this.zoom*.95)),camera=this.sun.shadow.camera;Object.assign(camera,{left:-span,right:span,top:span,bottom:-span});camera.updateProjectionMatrix();positionShadowLight(this,span);}}
  addCameraShake(intensity=.22,duration=.26,x=null,z=null){
    if(this.settings?.reducedMotion||!(intensity>0)||!(duration>0))return;
    let scale=1;
    if(Number.isFinite(x)&&Number.isFinite(z)&&this.target){
      const dist=Math.hypot(x-this.target.x,z-this.target.z);
      if(dist>Math.max(55,this.zoom*1.25))return;
      scale=Math.max(.18,1-dist/Math.max(55,this.zoom*1.25));
    }
    const power=Math.min(.55,intensity*scale);
    if(!this.cameraShake||power>=this.cameraShake.intensity*(1-this.cameraShake.time/Math.max(.01,this.cameraShake.duration))){
      this.cameraShake={intensity:power,time:0,duration};
    }
  }
  setCameraPreset(value,resetZoom=false){const key=CAMERA_PRESETS[value]?value:'balanced',preset=CAMERA_PRESETS[key];this.settings.cameraPreset=key;this.tilt=preset.tilt;if(resetZoom)this.zoom=preset.zoom+(matchMedia('(pointer: coarse)').matches?4:0);this.updateCamera();return preset.label;}
  zoomBy(delta){this.zoom+=delta;this.updateCamera();}
  showGhost(type,x,z,valid){if(this.ghost.userData.type!==type){this.clearGroup(this.ghost);const d=BUILDINGS[type];const m=new THREE.Mesh(new THREE.BoxGeometry(d.r*2,2,d.r*2),new THREE.MeshBasicMaterial({color:0x78c7ac,transparent:true,opacity:.35,depthWrite:false}));m.position.y=1;this.ghost.add(m);const edges=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry),new THREE.LineBasicMaterial({color:0x78c7ac}));edges.position.y=1;this.ghost.add(edges);this.ghost.userData.type=type;}this.ghost.position.set(x,.2,z);this.ghost.visible=true;this.ghost.children.forEach(c=>c.material.color.setHex(valid?0x9de2bc:0xeb7b65));}
  hideGhost(){this.ghost.visible=false;this.wallPreview?.clearGateSnap?.();}
  vfxReport(){return vfxFrameReport(this);}
  celebrateBuild(entity){if(!entity||this.settings?.reducedMotion||!witnessedEffect(this,entity))return;const gy=this.groundHeight?.(entity.x,entity.z)||0,r=Math.max(1.4,entity.r||2);this.sparks(entity.x,gy+Math.min(2.6,r*.8),entity.z,0xffe494,Math.min(1.5,r*.45));if(this.settings?.quality!=='low')this.dust(entity.x,entity.z,Math.min(1.8,r*.65),0xe6d3a6);}
  celebrateAgeUp(entity){if(!entity||this.settings?.reducedMotion)return;const gy=this.groundHeight?.(entity.x,entity.z)||0;this.sparks(entity.x,gy+3.4,entity.z,0xffdf7a,1.8);if(this.settings?.quality!=='low')this.dust(entity.x,entity.z,2.1,0xf0d998);}
  mark(x,z,kind='move'){if(this.selectionOverlays){this.selectionOverlays.addCommandDecal(x,z,kind,!!this.sim?.isWater?.(x,z));this.marker.visible=false;this.markerTime=0;return;}this.marker.position.set(x,this.groundHeight(x,z)+.12,z);this.marker.visible=true;this.markerTime=.8;}
  burst(x,z,color=0xe8c28b,size=1){if(!effectsAllowed(this.fx.length,vfxBudget(this.renderQuality||this.settings.quality).effects))return;const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('burst',color),dummy=this.effectDummy??=new THREE.Object3D(),velocities=object.userData.velocities;object.position.set(x,(this.groundHeight?.(x,z)||0)+.4,z);dummy.position.set(0,0,0);dummy.rotation.set(0,0,0);dummy.scale.setScalar(size);dummy.updateMatrix();const count=particleCount(8,this.vfxTimer?.pressure??0,this.renderQuality||this.settings.quality);object.count=count;for(let i=0;i<count;i++){const a=Math.random()*Math.PI*2,velocity=velocities[i];velocity.x=Math.cos(a)*(1+Math.random()*2)*size;velocity.y=(2+Math.random()*3)*size;velocity.z=Math.sin(a)*(1+Math.random()*2)*size;object.setMatrixAt(i,dummy.matrix);}markInstancePrefix(object,count);this.scene.add(object);this.fx.push({object,time:0,duration:.75,particles:velocities,size,recycle:mesh=>pool.release(mesh)});}
  sparks(x,y,z,color=0xffe680,size=1,duration=.32){if(!effectsAllowed(this.fx.length,vfxBudget(this.renderQuality||this.settings.quality).effects))return;const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('sparks',color),dummy=this.effectDummy??=new THREE.Object3D(),velocities=object.userData.velocities;object.position.set(x,y,z);dummy.position.set(0,0,0);dummy.rotation.set(0,0,0);dummy.scale.setScalar(size);dummy.updateMatrix();const count=particleCount(12,this.vfxTimer?.pressure??0,this.renderQuality||this.settings.quality);object.count=count;for(let i=0;i<count;i++){const a=Math.random()*Math.PI*2,velocity=velocities[i];velocity.x=Math.cos(a)*(2+Math.random()*3)*size;velocity.y=(1.5+Math.random()*4)*size;velocity.z=Math.sin(a)*(2+Math.random()*3)*size;object.setMatrixAt(i,dummy.matrix);}markInstancePrefix(object,count);this.scene.add(object);this.fx.push({object,time:0,duration,sparks:velocities,size,recycle:mesh=>pool.release(mesh)});}
  crater(x,z,size=1.4,duration=3.5){if(!effectsAllowed(this.fx.length,vfxBudget(this.renderQuality||this.settings.quality).effects))return;const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('crater'),gh=this.groundHeight?.bind(this),ground=(gh?.(x,z)||0)+.08;object.position.set(x,ground,z);object.scale.setScalar(size);if(gh){const hL=gh(x-.8,z),hR=gh(x+.8,z),hD=gh(x,z-.8),hU=gh(x,z+.8),n=new THREE.Vector3(hL-hR,1.6,hD-hU).normalize(),q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),n);object.quaternion.copy(q);}else object.rotation.x=-Math.PI/2;this.scene.add(object);this.fx.push({object,time:0,duration,crater:true,size,recycle:mesh=>pool.release(mesh)});}
  wake(x,z,heading,size=1){const budget=vfxBudget(this.renderQuality||this.settings.quality).effects;if(!effectsAllowed(this.fx.length+8,budget))return;const ax=Math.sin(heading),az=Math.cos(heading);if(this.sim?.isWater&&(!this.sim.isWater(x,z)||!this.sim.isWater(x-ax*1.5*size,z-az*1.5*size)||!this.sim.isWater(x-ax*2.9*size,z-az*2.9*size)))return;const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('wake');object.position.set(x,.105,z);object.rotation.set(0,heading,0);object.scale.setScalar(size);this.scene.add(object);this.fx.push({object,time:0,duration:1.15,wake:true,size,recycle:mesh=>pool.release(mesh)});}
  dust(x,z,size=1,color=0xd8cbb0){const budget=vfxBudget(this.renderQuality||this.settings.quality).effects;if(!effectsAllowed(this.fx.length+10,budget))return;const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('dust',color);object.position.set(x,(this.groundHeight?.(x,z)||0)+.08,z);object.rotation.set(0,Math.random()*Math.PI*2,0);object.scale.setScalar(size);this.scene.add(object);this.fx.push({object,time:0,duration:.75,dust:true,size,recycle:mesh=>pool.release(mesh)});}
  splash(x,z,size=1){
    if(!this.fx||!this.scene||!effectsAllowed(this.fx.length,vfxBudget(this.renderQuality||this.settings?.quality).effects))return;
    const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('splash',0xe2f8ff),dummy=this.effectDummy??=new THREE.Object3D(),velocities=object.userData.velocities;
    object.position.set(x,.22,z);dummy.position.set(0,0,0);dummy.rotation.set(0,0,0);dummy.scale.setScalar(size);dummy.updateMatrix();
    const count=particleCount(10,this.vfxTimer?.pressure??0,this.renderQuality||this.settings?.quality);object.count=count;
    for(let i=0;i<count;i++){const a=Math.random()*Math.PI*2,v=velocities[i];v.x=Math.cos(a)*(.9+Math.random()*1.8)*size;v.y=(3.1+Math.random()*3.6)*size;v.z=Math.sin(a)*(.9+Math.random()*1.8)*size;object.setMatrixAt(i,dummy.matrix);}
    markInstancePrefix(object,count);this.scene.add(object);
    this.fx.push({object,time:0,duration:.64,splash:velocities,size,recycle:mesh=>pool.release(mesh)});
    this.siegeShockwave?.(x,z,Math.max(2.0,size*2.2),0xebfaff,.12);
    if(this.settings?.quality!=='low')this.dust?.(x,z,Math.max(1.05,size*.95),0xe6f8ff);
  }
  siegeShockwave(x,z,maxScale=3.6,color=0xd8c8a4,fixedY=null){
    if(!this.fx||!this.scene||!effectsAllowed(this.fx.length,vfxBudget(this.renderQuality||this.settings?.quality).effects))return;
    const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('shockRing',color);
    const gh=this.groundHeight?.bind(this),gy=fixedY!==null?fixedY:(gh?.(x,z)||0);
    if(fixedY===null&&gh){
      const hL=gh(x-1.1,z),hR=gh(x+1.1,z),hD=gh(x,z-1.1),hU=gh(x,z+1.1);
      const n=new THREE.Vector3(hL-hR,2.2,hD-hU).normalize();
      object.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),n);
      object.position.set(x,gy+.18,z);
    }else{
      object.rotation.x=-Math.PI/2;
      object.position.set(x,gy+.06,z);
    }
    this.scene.add(object);
    this.fx.push({object,time:0,duration:.58,shockRing:true,maxScale,groundY:gy,fixedY,recycle:mesh=>pool.release(mesh)});
  }
  stuckArrow(x,y,z,dx=0,dy=-1,dz=1){
    if(!this.fx||!this.scene||this.settings?.quality==='low'||this.settings?.reducedMotion)return;
    const budget=vfxBudget(this.renderQuality||this.settings?.quality).effects;
    if(!effectsAllowed(this.fx.length+6,budget))return;
    let activeArrows=0;for(const f of this.fx)if(f.stuckArrow)activeArrows++;
    if(activeArrows>=18)return;
    const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('stuckArrow');
    object.position.set(x,y,z);
    const dir=(this.effectDir??=new THREE.Vector3()).set(dx,dy,dz);
    if(dir.lengthSq()>1e-6)object.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),dir.normalize());
    this.scene.add(object);
    this.fx.push({object,time:0,duration:4.2,stuckArrow:true,recycle:mesh=>pool.release(mesh)});
  }
  treeFallBurst(x,z){
    if(!this.fx||!this.scene||this.settings?.reducedMotion)return;
    const map=this.sim?.options?.map||'highlands';
    const leafCol=isSnowBiome(map)?0xeaf4fa:isVolcanicBiome(map)?0x4a4440:map==='arid'?0x9c9658:0x4b7d38;
    const gy=this.groundHeight?.(x,z)||0;
    this.burst?.(x,z,leafCol,1.15);
    if(this.settings?.quality!=='low')this.dust?.(x,z,1.15,isSnowBiome(map)?0xdfeef6:0x8c7758);
    this.sparks?.(x,gy+1.6,z,0x8a6d48,.75);
  }
  smoke(x,y,z,size=1){
    if(!effectsAllowed(this.fx.length,vfxBudget(this.renderQuality||this.settings.quality).effects))return false;
    const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('burst',0x4a4640),dummy=this.effectDummy??=new THREE.Object3D(),velocities=object.userData.velocities;
    object.position.set(x,y,z);dummy.position.set(0,0,0);dummy.rotation.set(0,0,0);dummy.scale.setScalar(size);dummy.updateMatrix();
    const count=particleCount(5,this.vfxTimer?.pressure??0,this.renderQuality||this.settings.quality);object.count=count;
    for(let i=0;i<count;i++){const a=Math.random()*Math.PI*2,velocity=velocities[i];velocity.x=Math.cos(a)*.4*size;velocity.y=(.7+Math.random()*.7)*size;velocity.z=Math.sin(a)*.4*size;object.setMatrixAt(i,dummy.matrix);}
    markInstancePrefix(object,count);this.scene.add(object);
    this.fx.push({object,time:0,duration:1.8,particles:velocities,smoke:true,size,recycle:mesh=>pool.release(mesh)});
    return true;
  }
  heroShockwave(x,z,color=0xf5d46e,radius=10){
    if(!effectsAllowed(this.fx.length,vfxBudget(this.renderQuality||this.settings.quality).effects))return;
    const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('heal',color);
    const gy=this.groundHeight?.(x,z)||0;
    object.rotation.x=-Math.PI/2;
    object.position.set(x,gy+.28,z);
    this.scene.add(object);
    this.fx.push({object,time:0,duration:.95,shockwave:true,maxScale:Math.max(4,Math.min(14,radius*.85)),groundY:gy,recycle:mesh=>pool.release(mesh)});
    this.sparks(x,gy+1.2,z,color,1.6);
  }
  effect(event){
    const e=event.entity;
    if(event.type==='hero-skill'){
      if(e&&!witnessedEffect(this,e))return;
      if(event.offensive)recordHeroCast(this,event);
    }
    if(!effectsAllowed(this.fx.length,vfxBudget(this.renderQuality||this.settings.quality).events))return;
    if(event.type==='death'&&!witnessedEffect(this,e))return;
    if(event.type==='heal'&&!witnessedEffect(this,event.target))return;
    if(event.type==='hero-skill'){
      if(event.offensive)playOffensiveHeroSkill(this,event);
      else this.heroShockwave(event.x,event.z,event.color||0xf5d46e,event.radius||12);
      return;
    }
    if(event.type==='hero-levelup'&&e){
      if(!witnessedEffect(this,e))return;
      this.heroShockwave(e.x,e.z,0xffdf6b,7);
      this.celebrateAgeUp(e);
      return;
    }
    if(event.type==='boiling-oil'){
      if(this.battleFog?.enabled.value&&!this.sim?.isVisible?.(event.x,event.z))return;
      const gy=this.groundHeight?.(event.x,event.z)||0;
      this.burst(event.x,event.z,0xff6a1a,2.2);
      this.sparks(event.x,gy+2.8,event.z,0xff9e32,2.0);
      this.smoke(event.x,gy+1.6,event.z,1.8);
      this.crater(event.x,event.z,2.2,5.5);
      this.siegeShockwave?.(event.x,event.z,4.2,0xff8e36);
      this.addCameraShake?.(.22,.22,event.x,event.z);
      return;
    }
    if(event.type==='wonder-completed'){
      this.heroShockwave(event.x,event.z,0xffdf7a,14);
      const gy=this.groundHeight?.(event.x,event.z)||0;
      this.sparks(event.x,gy+4.8,event.z,0xffe488,2.4);
      return;
    }
    if(event.type==='attack'){
      if(event.explosive&&event.target){
        const gy=this.groundHeight?.(event.target.x,event.target.z)||0;
        this.sparks(event.target.x,gy+1.1,event.target.z,0xff8e2c,1.45);
        this.burst(event.target.x,event.target.z,0xff7424,1.2);
      }
      const target=event.target,ranged=e.kind==='building'||UNITS[e.type].range>5,siege=['catapult','trebuchet','warship'].includes(e.type),kind=siege?'siege':ranged?'arrow':'slash';
      const pool=this.attackEffects??=new AttackEffects(),object=pool.acquire(kind,event.fireball?0xff6a18:siege?0xf0a564:event.flaming?0xff9c34:0xf3db9b);
      object.position.set(e.x,3,e.z);this.scene.add(object);
      this.fx.push({object,time:0,duration:siege?.65:ranged?.3:.2,from:new THREE.Vector3(e.x,e.kind==='building'?5:1.6,e.z),to:new THREE.Vector3(target.x,1.2,target.z),arc:siege?10:1,impact:siege,recycle:mesh=>pool.release(mesh)});
    }else if(event.type==='death'){const gy=this.groundHeight?.(e.x,e.z)||0;this.burst(e.x,e.z,e.kind==='building'?0xa99e8e:0xcbb28d,e.kind==='building'?2.6:1);
      // Collapsing buildings leave craters and kick up rubble and dust.
      if(e.kind==='building'){
        const r=Math.max(1.6,e.r||2);
        this.sparks(e.x,gy+1.1,e.z,0xffb35c,Math.min(2.2,r*.5));
        this.smoke(e.x,gy+.9,e.z,Math.min(2.6,r*.65));
        this.crater(e.x,e.z,r*1.3,12);
        if(this.settings?.quality!=='low'){
          this.burst?.(e.x,e.z,0x857b6e,Math.min(2.4,r*.7));
          this.siegeShockwave?.(e.x,e.z,Math.min(6.5,r*1.9),0xcab99c);
          this.dust?.(e.x,e.z,Math.min(3.2,r*1.05),0xb9ab94);
        }
      }
    }
    else if(event.type==='heal'){const pool=this.impactEffects??=new ImpactEffects(),object=pool.acquire('heal',0x91e0b4);object.rotation.x=-Math.PI/2;object.position.set(event.target.x,.3,event.target.z);this.scene.add(object);this.fx.push({object,time:0,duration:.65,heal:true,recycle:mesh=>pool.release(mesh)});}
  }
  quality(value){this.settings.quality=value;this.graphicsError=null;this.graphicsRestoredQuality=null;let artwork;const request=(this.graphicsRequest||0)+1;
    const detail=['high','medium'].includes(value)?value:'low';
    if(!this.graphicsLoading&&!this.graphicsFatal&&this.graphicsSceneValid!==false&&authoredAssetState()?.detail===detail&&this.surfaceQuality===value){this.graphicsRequest=(this.graphicsRequest||0)+1;applyRendererQuality(this,value);return this.graphicsReady=Promise.resolve(true);}
    return this.graphicsReady=transitionRendererQuality(this,value,async()=>{
      const map=this.sim?.options?.map||'highlands';
      const [models]=await Promise.allSettled([prepareAuthoredAssets(value),loadSurfaceAssets(value,this.renderer,{map}).catch(error=>console.warn('Detailed surfaces could not load:',error.message))]);
      if(models.status==='rejected')throw models.reason;artwork=models.value;
    },()=>{
      const target=this.target.clone(),zoom=this.zoom,angle=this.angle,tilt=this.tilt,forestLodState=this.forestLodState;
      artwork.activate();
      if(this.sim){this.attach(this.sim);this.forestLodState=forestLodState;this.target.copy(target);this.zoom=zoom;this.angle=angle;this.tilt=tilt;this.updateCamera();}
    },()=>graphicsCheckpoint(this)).catch(error=>{if(this.graphicsRequest===request)this.graphicsError=error.message;console.warn('Detailed graphics could not load:',error.message);return false;}).finally(()=>{artwork?.release();if(!this.renderingReleased){trimAuthoredAssets(this);trimSurfaceAssets(this);}});
  }
  // Real presented-frame time is a free and reliable signal even when the GPU
  // timer is disabled or automatic quality is off: a GPU-bound frame delays
  // the next animation frame as well as the GPU query.
  get frameTimeMs(){const gpu=this.gpuTimer?.frameMs;return Number.isFinite(gpu)&&gpu>0?gpu:(this.frameAverage||0)*1000;}
  adapt(dt){this.frameAverage=this.frameAverage*.97+dt*.03;if(this.settings.autoQuality===false||this.graphicsLoading||this.graphicsRebuilding||this.graphicsFatal){this.renderPressure=null;this.performanceClock=0;return;}const flight=this.renderer.backend?.isWebGPUBackend?this.renderFlight:null,pressure=flight?(this.renderPressure??={submitted:flight.submitted,skipped:flight.skipped}):null;this.performanceClock+=dt;if(this.performanceClock<5)return;this.performanceClock=0;
    const base=Math.min(devicePixelRatio,this.settings.quality==='high'?2:this.settings.quality==='low'?1:1.25),budget=1/targetFrameRate(this.settings);
    let submitted=0,held=0;if(pressure){submitted=Math.max(0,flight.submitted-pressure.submitted);held=Math.max(0,flight.skipped-pressure.skipped);pressure.submitted=flight.submitted;pressure.skipped=flight.skipped;}
    // Real GPU time when the browser exposes timer queries; CPU frame time is
    // otherwise a systematically optimistic signal for a GPU-bound scene.
    const gpuMs=this.gpuTimer?.frameMs??null;
    const average=effectiveFrameSeconds({cpuSeconds:this.frameAverage,gpuMs,budgetSeconds:budget,submitted,held});
    this.graphicsPressure={cpuFrameSeconds:this.frameAverage,gpuFrameMs:gpuMs,effectiveFrameSeconds:average,submitted,held,targetFPS:1/budget};
    if(average>budget*1.35&&this.settings.quality==='high'){this.quality('medium');return;}
    if(average>budget*1.6&&this.settings.quality==='medium'){this.quality('low');return;}
    if(average>budget*1.2&&this.dynamicScale>.62){this.dynamicScale=Math.max(.62,this.dynamicScale-.12);this.renderer.setPixelRatio(base*this.dynamicScale);}
    else if(average>budget*1.8)setShadowEnabled(this,false);
    else if(average<budget*1.05&&this.dynamicScale<1){this.dynamicScale=Math.min(1,this.dynamicScale+.08);this.renderer.setPixelRatio(base*this.dynamicScale);}
  }
  updateBattleEffects(dt,wallStep){
    const sim=this.sim,fog=this.battleFog.enabled.value,time=combatTime(this);
    for(let i=this.fx.length-1;i>=0;i--){
      const f=this.fx[i],object=f.object;
      if(f.authoritative){
        f.time=Math.max(f.time,time-f.releasedAt);
        const target=f.tracked&&sim.get(f.tracked);
        if(target&&!target.embarked&&witnessedEffect(this,target)){
          f.to.x=target.renderX??target.x;f.to.z=target.renderZ??target.z;
          f.to.y=this.entityHeight(target,f.to.x,f.to.z)+projectileTargetHeight(target)+(target.kind==='unit'?visualBodyOffset(this,target):0);
        }
      }else{
        f.time+=f.crater?wallStep:dt;
      }
      const t=f.time/f.duration;
      if(t>=1){
        if(f.impact&&(!fog||sim.isVisible(f.to.x,f.to.z))){
          if(sim?.isWater?.(f.to.x,f.to.z)){
            this.splash?.(f.to.x,f.to.z,Math.max(1.2,f.impactSize||1.6));
          }else{
            this.burst(f.to.x,f.to.z,f.impactColor??0xe9ac65,f.impactSize??1.8);
            this.crater(f.to.x,f.to.z,(f.impactSize||1.8)*.9);
            this.sparks(f.to.x,(this.groundHeight?.(f.to.x,f.to.z)||0)+.3,f.to.z,0xffd68a,1.2);
            this.siegeShockwave?.(f.to.x,f.to.z,(f.impactSize||1.6)*2.1,f.fireball?0xffb05c:0xd8c8a4);
            this.addCameraShake?.(f.fireball?.32:.20,.26,f.to.x,f.to.z);
            if(this.settings.quality!=='low')this.dust?.(f.to.x,f.to.z,(f.impactSize||1.6)*1.15,f.impactColor??0xc8baa0);
          }
        }
        releaseEffect(f);
        this.fx.splice(i,1);
        continue;
      }
      if(f.from)updateFlight(f,t);
      // Opaque shots are culled at their current position during batch packing.
      if(['arrow','firearrow','javelin','stone','mangonel','fireball','cannonball'].includes(f.kind))continue;
      object.visible=!fog||sim.isVisible(object.position.x,object.position.z);
      if(!object.visible)continue;
      if(f.particles){
        const dummy=this.effectDummy??=new THREE.Object3D();
        for(let j=0;j<object.count;j++){
          const v=f.particles[j];
          if(f.smoke){
            dummy.position.set(v.x*f.time,v.y*f.time,v.z*f.time);
            dummy.scale.setScalar(f.size*(.65+t*1.25));
          }else{
            dummy.position.set(v.x*f.time,Math.max(0,v.y*f.time-5*f.time*f.time),v.z*f.time);
            dummy.scale.setScalar(f.size*(1-t*.6));
          }
          dummy.rotation.set(t*3,j+t*3,t);
          dummy.updateMatrix();
          object.setMatrixAt(j,dummy.matrix);
        }
        markInstancePrefix(object);
        object.material.opacity=(1-t)*(f.smoke?.55:1);
      }else if(f.splash){
        const dummy=this.effectDummy??=new THREE.Object3D();
        for(let j=0;j<object.count;j++){
          const v=f.splash[j];
          dummy.position.set(v.x*f.time,Math.max(0,v.y*f.time-9.5*f.time*f.time),v.z*f.time);
          dummy.scale.setScalar(f.size*(.9+t*.5)*(1-t*.75));
          dummy.rotation.set(t*2,j,t*2);
          dummy.updateMatrix();
          object.setMatrixAt(j,dummy.matrix);
        }
        markInstancePrefix(object);
        object.material.opacity=(1-t)*.88;
      }else if(f.stuckArrow){
        object.material.opacity=t<.75?.92:(1-(t-.75)/.25)*.92;
      }else if(f.sparks){
        const dummy=this.effectDummy??=new THREE.Object3D();
        for(let j=0;j<object.count;j++){
          const v=f.sparks[j],vx=v.x,vy=v.y-16*f.time,vz=v.z;
          dummy.position.set(vx*f.time,Math.max(0,v.y*f.time-8*f.time*f.time),vz*f.time);
          dummy.scale.setScalar(f.size*(1-t*.85));
          dummy.rotation.set(0,0,0);
          dummy.lookAt(dummy.position.x+vx,dummy.position.y+vy,dummy.position.z+vz);
          dummy.updateMatrix();
          object.setMatrixAt(j,dummy.matrix);
        }
        markInstancePrefix(object);
        object.material.opacity=1-t;
      }else if(f.wake){
        object.scale.set(f.size*(.78+t*.65),1,f.size*(.72+t*.75));
        object.material.opacity=Math.min(1,t*5)*(1-t)*(1-t)*.52;
      }else if(f.dust){
        object.scale.setScalar(f.size*(.7+t*1.25));
        object.position.y+=dt*.65;
        object.material.opacity=(1-t)*.34;
      }else if(f.crater){
        object.material.opacity=(1-t)*.7;
      }else if(f.shockRing){
        const ease=1-Math.pow(1-t,2.3);
        object.scale.setScalar(.55+ease*(f.maxScale||4.0)*.58);
        object.material.opacity=(1-t)*(1-t*.32)*.64;
        object.position.y=f.fixedY!==null?(f.fixedY+.06):((f.groundY||0)+.18+t*.12);
      }else if(f.shockwave){
        const ease=1-Math.pow(1-t,2.4);
        object.scale.setScalar(.8+ease*(f.maxScale||9));
        object.material.opacity=(1-t)*.82;
        object.position.y=(f.groundY||0)+.24+t*.45;
      }else if(f.heal){
        object.scale.setScalar(1+t);
        object.material.opacity=(1-t)*.6;
        object.position.y=(f.groundY||0)+.3+t*1.2;
      }else if(f.death){
        object.scale.setScalar(1+t*3);
        object.material.opacity=(1-t)*.4;
      }
    }
    this.flightEffects?.syncBatches(this);
  }

  render(dt,menu=false){if(!this.sim)return;this.vfxTimer?.sample(dt);this.clock+=dt;const stepWall=Math.max(dt,this.wallStep??dt);this.ruinClock=(this.ruinClock??0)+stepWall;this.wallStep=undefined;
    if(this.cameraShake){
      this.cameraShake.time+=dt;
      if(menu||this.settings?.reducedMotion||this.cameraShake.time>=this.cameraShake.duration){this.cameraShake=null;this.updateCamera();}
      else this.updateCamera();
    }
    if(this.fogRevision!==this.sim.fogRevision)this.updateFog();
    this.battleFog.enabled.value=Number(!menu&&this.settings.fog!==false&&!this.sim.options.spectator);
    const activeQuality=this.renderQuality||this.settings.quality;
    if(this.battleFog.blur)this.battleFog.blur.value=activeQuality==='low'?0:1;
    this.disableFootPlacement=activeQuality==='low';
    this.frameViewportHeight=this.container?.clientHeight||globalThis.innerHeight||720;
    beginUnitFrame(this,false);
    const cullMargin=this.renderer?.shadowMap?.enabled?20:10;
    this.buildingDamage?.beginFrame(this.camera);
    const wind=this.atmosphereUniforms?.wind?.value;
    const remembered=menu?null:this.sim.resourceMemory;
    const renderEntities=!this.treeIndices?.size&&typeof this.sim.candidatesFor==='function'?this.sim.candidatesFor('nonWood'):this.sim.entities;
    for(const entity of renderEntities){const e=remembered?.get(entity.id)??entity;if(e.kind==='resource'&&e.type==='wood'){
        if(e.hp<=0&&this.treeIndices.has(e.id)){const i=this.treeIndices.get(e.id),dummy=new THREE.Object3D();dummy.scale.set(0,0,0);dummy.updateMatrix();this.treeTrunks.setMatrixAt(i,dummy.matrix);this.treeLeaves.setMatrixAt(i*2,dummy.matrix);this.treeLeaves.setMatrixAt(i*2+1,dummy.matrix);this.treeTrunks.instanceMatrix.needsUpdate=true;this.treeLeaves.instanceMatrix.needsUpdate=true;this.treeIndices.delete(e.id);}continue;
      }
      const visible=menu||e.owner===0||e.kind==='shrine'||this.sim.isVisible(e.x,e.z)||((e.kind==='resource'||e.kind==='relic')&&this.sim.isExplored(e.x,e.z));let node=sceneNodeFor(this,e,visible);if(!node)continue;
      if(node.userData.batch&&node.userData.unitVariant!==workerVisualTask(this,e)){releaseSceneNode(this,e,node);node=this.createNode(e);}
      node.visible=visible&&!e.embarked;
      // Hidden and embarked units keep their authoritative simulation state;
      // their render-only gait and work poses can wait until they are visible.
      if(e.kind==='unit'&&(!visible||e.embarked))continue;
      const position=renderPosition(this,e),rx=position.x,rz=position.z,ground=this.entityHeight(e,rx,rz);e.renderX=rx;e.renderZ=rz;
      // Keep positions current for projectiles, picking and camera focus while
      // skipping animation poses and offscreen meshes outside the viewport + shadow margin.
      if(node.userData.batch&&!nearViewport(this,rx,ground,rz,13)){node.visible=false;node.position.set(rx,ground,rz);node.rotation.y=e.heading||0;continue;}
      if(!node.userData.batch&&!nearViewport(this,rx,ground,rz,(e.r||2.5)+cullMargin)){node.visible=false;node.position.set(rx,ground,rz);continue;}
      const heading=e.kind==='unit'?smoothHeading(node,e.heading,dt):0,gait=e.kind==='unit'?this.locomotion.update(e,rx,rz,dt):null;
      if(e.kind==='unit')this.unitActions.update(this,e,dt);
      if(node.userData.batch){
        node.position.set(rx,ground,rz);node.rotation.y=heading;
        const {batch}=node.userData,dummy=(this.poseDummy??=new THREE.Object3D());dummy.position.set(rx,ground+(UNITS[e.type].naval?Math.sin(this.clock*2+e.id)*.055:gait.bob),rz);dummy.rotation.set(0,heading,UNITS[e.type].naval?Math.sin(this.clock*1.8+e.id)*.025:0);dummy.scale.setScalar(1);dummy.updateMatrix();node.visible=writeUnitPose(this,batch,e,dummy.matrix,true,this.unitDetail(e,rx,ground,rz));
      if(UNITS[e.type].naval&&e.moving&&!this.settings?.reducedMotion){this.wakeTimes??=new Map();const lastWake=this.wakeTimes.get(e.id)??-1;if(this.clock-lastWake>.34){this.wakeTimes.set(e.id,this.clock);const stern=e.type==='warship'?2.6:e.type==='fishingboat'?1.5:2.0;this.wake(rx-Math.sin(heading)*stern,rz-Math.cos(heading)*stern,heading,e.type==='warship'?1.25:e.type==='fishingboat'?.85:1.0);}}
      else if(['knight','scout','outrider','firelancer','hero_raven','hero_sun'].includes(e.type)&&e.moving&&this.settings.quality!=='low'&&!this.settings?.reducedMotion&&(this.vfxTimer?.pressure??0)<.45){this.dustTimes??=new Map();const lastDust=this.dustTimes.get(e.id)??-1;if(this.clock-lastDust>.42){this.dustTimes.set(e.id,this.clock);const map=this.sim?.options?.map,dustCol=isSnowBiome(map)?0xdbe6f0:isVolcanicBiome(map)?0x524c48:map==='arid'?0xdfb97a:0xd5c4a2;this.dust(rx-Math.sin(heading)*.95,rz-Math.cos(heading)*.95,.72,dustCol);}}
      continue;
      }
      if(!visible||e.embarked)continue;
      // Wildlife positions (interpolated glide + trot bob) are owned by the rig update.
      if(!e.wildlife)node.position.set(rx,ground,rz);if(e.kind==='unit'){node.rotation.y=heading;const body=node.userData.body;if(body){body.position.y=e.moving?Math.sin(this.clock*10+e.id)*.065:0;if(e.type==='villager'&&e.order?.type==='gather'&&!e.moving)body.rotation.z=Math.sin(this.clock*6)*.08;else body.rotation.z=0;}}
      if(e.kind==='building'){
        if(e.type==='wall'||e.type==='gate')node.rotation.y=e.wallAngle||0;this.updateConstruction(e,node);
        if(e.progress>.02&&e.progress<1&&this.settings?.quality!=='low'&&!this.settings?.reducedMotion&&(this.vfxTimer?.pressure??0)<.45){
          this.buildDustTimes??=new Map();const lastBuildDust=this.buildDustTimes.get(e.id)??-2;
          if(this.clock-lastBuildDust>1.35){this.buildDustTimes.set(e.id,this.clock);const ang=this.clock*1.9+e.id,rad=Math.max(.8,(e.r||2)*.55);this.dust(rx+Math.cos(ang)*rad,rz+Math.sin(ang)*rad,Math.min(1.15,(e.r||2)*.38),0xd6c4a0);}
        }
        this.buildingDamage?.add(e,node,this.clock,dt,wind,this.settings.reducedMotion);
      }if(node.userData.ring){const show=this.selection.has(e.id)||this.hoverEntityId===e.id;node.userData.ring.visible=show;if(show&&node.userData.ring.material?.color)node.userData.ring.material.color.setHex(selectionColorHex(this.sim,e,e.kind==='building'));}
      animateSceneDecorations(this,node,e);
    }
    this.updateBattleEffects(dt,stepWall);
    this.buildingDamage?.endFrame();
    this.selectionOverlays?.update(menu);
    if(this.markerTime>0){this.markerTime-=dt;this.marker.rotation.y+=dt;this.marker.visible=this.markerTime>0;}
    this.interactions?.alignCargoFeet();
    endUnitFrame(this);
    if(this.clock-this.locomotionPrunedAt>2){this.locomotion.prune(this.sim);this.unitActions.prune(this.sim);pruneFootPlacements(this,this.sim);this.locomotionPrunedAt=this.clock;}
    this.wallVisuals??=new WallVisuals(this);this.wallVisuals.update(menu);
    scheduleShadows(this);
    // Bracket only the draw call: the simulation/animation work above is CPU
    // time and belongs to the other half of the timing comparison.
    this.gpuTimer?.begin();
    try{
      this.unitOcclusion?.update(menu);
      const wantBloom=this.renderer?.backend?.isWebGPUBackend&&this.renderQuality==='high'&&this.settings?.bloom!==false&&!this.bloomFailed;
      if(wantBloom&&!this.bloomPipeline&&nodeRuntime()?.createBloomPipeline){
        try{this.bloomPipeline=nodeRuntime().createBloomPipeline(this);}
        catch(error){this.bloomFailed=true;this.bloomPipeline=null;}
      }else if(!wantBloom&&this.bloomPipeline){
        try{this.bloomPipeline.dispose?.();}catch{}
        this.bloomPipeline=null;
      }
      if(this.bloomPipeline){
        try{this.bloomPipeline.render();}
        catch(error){this.bloomFailed=true;try{this.bloomPipeline.dispose?.();}catch{}this.bloomPipeline=null;this.renderer.render(this.scene,this.camera);}
      }else{
        // Pre-upload dirty dynamic textures before WebGL 2 opens its MSAA render
        // pass so mobile tile GPUs never split/resolve the pass mid-frame.
        if(!this.renderer.isWebGPURenderer&&typeof this.renderer.initTexture==='function'){
          if(this.fogTexture&&this.fogUploadedVersion!==this.fogTexture.version){
            this.renderer.initTexture(this.fogTexture);
            this.fogUploadedVersion=this.fogTexture.version;
          }
          for(const batch of this.unitBatches.values()){
            for(const part of batch.parts){const rig=part.userData?.rigidRig;if(rig?.texture&&part.visible&&(rig.fullUpload||rig.dirtyRows?.size))this.renderer.initTexture(rig.texture);}
            if(batch.farParts)for(const part of batch.farParts){const rig=part.userData?.rigidRig;if(rig?.texture&&part.visible&&(rig.fullUpload||rig.dirtyRows?.size))this.renderer.initTexture(rig.texture);}
          }
        }
        const wantWebGLBloom=!this.renderer.isWebGPURenderer&&this.renderQuality==='high'&&this.settings?.bloom!==false&&!this.webglBloomFailed&&typeof window!=='undefined'&&typeof this.renderer?.getDrawingBufferSize==='function';
        if(wantWebGLBloom&&!this.webglBloomPipeline&&!this.webglBloomLoading){
          this.webglBloomLoading=true;
          import('./webgl-bloom.js').then(({createWebGLBloomPipeline})=>{
            this.webglBloomLoading=false;
            if(this.renderingReleased||this.renderer?.isWebGPURenderer||this.renderQuality!=='high'||this.settings?.bloom===false||this.webglBloomFailed)return;
            try{this.webglBloomPipeline=createWebGLBloomPipeline(this);}
            catch{this.webglBloomFailed=true;this.webglBloomPipeline=null;}
          }).catch(()=>{this.webglBloomLoading=false;this.webglBloomFailed=true;});
        }else if(!wantWebGLBloom&&this.webglBloomPipeline){
          try{this.webglBloomPipeline.dispose?.();}catch{}
          this.webglBloomPipeline=null;
        }
        if(this.webglBloomPipeline){
          try{this.webglBloomPipeline.render();}
          catch{this.webglBloomFailed=true;try{this.webglBloomPipeline.dispose?.();}catch{}this.webglBloomPipeline=null;this.renderer.render(this.scene,this.camera);}
        }else{
          this.renderer.render(this.scene,this.camera);
        }
      }
    }
    finally{this.gpuTimer?.end();}
  }
}

installWorldPolish(WorldView);
installVisualDepth(WorldView);
installRealm3D(WorldView);
installCampaignView(WorldView);
installWeather(WorldView);
installWorldInteractions(WorldView);
installBattleRemains(WorldView);
installStructurePalette(WorldView);
installCombatPresentation(WorldView);
installRenderFrame(WorldView);
