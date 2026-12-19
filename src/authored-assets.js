import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from './assets3d/catalogue.json' with {type:'json'};
import {bindWorkerToolJoints} from './worker-tool-rig.js';
import {bindFootJoints} from './foot-placement.js';
import {bindMountedFootRig} from './mounted-footing.js';
import {wallTier} from './fortified-walls.js';
import {wallBendKind} from './walls.js';
import {dockWaterAngle} from './naval-spacing.js';
import {treeBiome} from './terrain-biomes.js';
import {isAgeStyled,architectureAge,architectureStyle,applyArchitectureAge,strengthenArchitecture} from './architecture-age.js';
import {earlyAgeBuildingTemplate,earlyAgeGeometries} from './early-ages-art.js';
import {fortificationsBuildingTemplate,fortificationsGeometries} from './fortifications-art.js';
import {ironholdUnitTemplate,ironholdBuildingTemplate,ironholdGeometries} from './ironhold-art.js';
import {jadeHeroesUnitTemplate,jadeBuildingTemplate,jadeHeroesGeometries,rubblePropTemplate} from './jade-heroes-art.js';
import {tacticalDepthUnitTemplate,tacticalDepthBuildingTemplate,tacticalDepthGeometries} from './tactical-depth-art.js';
import {imperialUnitTemplate,imperialWildlifeGeometries} from './imperial-wildlife-art.js';
import {unitVisualTierKey} from './unit-upgrades.js';
import {readAssetResponse} from './load-progress.js';
import {loadStartupGraphics} from './offline-registration.js';
import {UNITS} from './data.js';
import {fitCharacterDress} from './character-dress.js';
import {addJadeCastleBanner,addJadeDockPier,addRegionalBanners,makeRegionalLandmark,matchRegionalAgeHeight,rebuildRegionalMill,useAuthoredSmithChimney} from './regional-building-details.js';

const LATE_JADE_HEIGHTS=new Set(['house','mill','camp','mine','range','stable','workshop','blacksmith','market','monastery','dock']);
const LATE_IRON_HEIGHTS=new Set(['house','mill','camp','mine','barracks','range','stable','blacksmith','market','dock']);
const LATE_SUN_HEIGHTS=new Set(['mine','range','blacksmith','market','dock']);
const LATE_LEGACY_HEIGHTS=new Set(['mine','dock']);
const RAVEN_SHIELDS=new Set(['towncenter','house','barracks','range','stable','workshop','blacksmith','market','tower','monastery']);

const sources={
  low:new URL('./assets3d/frontier-low.glb',import.meta.url).href,
  medium:new URL('./assets3d/frontier-balanced.glb',import.meta.url).href,
  high:new URL('./assets3d/frontier-near.glb',import.meta.url).href,
  // A genuinely decimated catalogue (scripts/blender/build-lod.mjs): 39% fewer
  // triangles than low, with the same 126 asset keys. Reserved for distant
  // geometry; no quality preset selects it by default.
  far:new URL('./assets3d/frontier-far.glb',import.meta.url).href,
  trees:new URL('./assets3d/frontier-trees.glb',import.meta.url).href,
};
const pending=new Map();
const loaded=new Map();
const retained=new Map(),reservations=new Map();
let active=null;
let loadSerial=0;
let sharedTrees=null,treesPending=null;

export function registerSharedTrees(gltf,bytes=0){
  const templates=new Map(),geometries=new Set();
  gltf.scene.traverse(node=>{if(node.userData.assetKey)templates.set(node.userData.assetKey,node);if(node.isMesh&&!geometries.has(node.geometry)){canonicalGeometry(node.geometry);geometries.add(node.geometry);}});
  const expected=manifest.models.filter(model=>model.key.startsWith('tree:')).map(model=>model.key);
  if(templates.size!==expected.length||expected.some(key=>!templates.has(key)))throw new Error('Shared tree artwork is incomplete.');
  return {templates,geometries,bytes};
}

export function useSharedTrees(catalogue,trees){
  // Other template roots retain their parent scene. Detach superseded trees
  // so that those parent links cannot retain an unused second forest roster.
  for(const [key,root]of trees.templates){const old=catalogue.templates.get(key);if(old&&old!==root)old.removeFromParent();catalogue.templates.set(key,root);}
  const used=new Set();for(const root of catalogue.templates.values())root.traverse(node=>{if(node.isMesh)used.add(node.geometry);});
  for(const geometry of catalogue.geometries)if(!used.has(geometry)){geometry.dispose();catalogue.geometries.delete(geometry);}
  catalogue.trees=trees;return catalogue;
}

async function sharedTreeCatalogue(){
  if(!treesPending)treesPending=(async()=>{
    const response=await fetch(sources.trees,{priority:'high'});if(!response.ok)throw new Error(`Tree asset request failed (${response.status}).`);
    const buffer=await readAssetResponse(response,'trees','Woodland'),gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer,'');
    return sharedTrees=registerSharedTrees(gltf,buffer.byteLength);
  })();
  try{return await treesPending;}catch(error){treesPending=null;throw error;}
}

// Uniform float attributes let the existing material/joint batches merge
// compressed meshes reliably, including normalized/interleaved source buffers.
export function canonicalGeometry(geometry){
  for(const name of ['position','normal','uv','color']){
    const attribute=geometry.getAttribute(name);if(!attribute)continue;
    const size=name==='color'?3:attribute.itemSize;
    // Decoder Float32 attributes already have the batch-compatible layout.
    // Keep their exact buffers instead of allocating a second complete roster.
    if(!attribute.isInterleavedBufferAttribute&&!attribute.normalized&&attribute.itemSize===size&&attribute.array instanceof Float32Array)continue;
    const values=new Float32Array(attribute.count*size);
    for(let i=0;i<attribute.count;i++)for(let k=0;k<size;k++)
      values[i*size+k]=attribute.getComponent(i,k);
    geometry.setAttribute(name,new THREE.BufferAttribute(values,size));
  }
  const positions=geometry.getAttribute('position');
  if(!geometry.getAttribute('color'))geometry.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(positions.count*3).fill(1),3));
  if(!geometry.getAttribute('uv')){
    const uv=new Float32Array(positions.count*2);
    for(let i=0;i<positions.count;i++){uv[i*2]=positions.getX(i)*.25;uv[i*2+1]=(positions.getY(i)+positions.getZ(i))*.25;}
    geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
  }
  if(!geometry.boundingBox)geometry.computeBoundingBox();if(!geometry.boundingSphere)geometry.computeBoundingSphere();
}

export function registerAuthoredAssets(gltf,detail='high',bytes=0,activate=true){
  const templates=new Map(),geometries=new Set();
  gltf.scene.traverse(node=>{
    if(node.userData.assetKey)templates.set(node.userData.assetKey,node);
    if(node.isMesh&&!geometries.has(node.geometry)){
      canonicalGeometry(node.geometry);geometries.add(node.geometry);
    }
  });
  const missing=manifest.models.filter(model=>!templates.has(model.key));
  if(missing.length)throw new Error('The 3D asset catalogue is incomplete: '+missing.map(model=>model.key).join(', '));
  const catalogue={templates,geometries,detail,bytes,source:'Blender'};
  if(activate)active=catalogue;
  return catalogue;
}

const detailFor=quality=>['high','medium'].includes(quality)?quality:'low';
async function catalogueFor(detail){
  if(!pending.has(detail))pending.set(detail,(async()=>{
    const [response,trees]=await Promise.all([fetch(sources[detail],{priority:detail==='far'?'low':'high'}),sharedTreeCatalogue()]);
    if(!response.ok)throw new Error(`3D asset request failed (${response.status}).`);
    const buffer=await readAssetResponse(response,detail,'3D models');
    const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf=await loader.parseAsync(buffer,'');
    const catalogue=useSharedTrees(registerAuthoredAssets(gltf,detail,buffer.byteLength,false),trees);loaded.set(detail,catalogue);return catalogue;
  })());
  try{return await pending.get(detail);}
  catch(error){pending.delete(detail);throw error;}
}

// `distant` is opt-in so the existing quality presets keep their exact art.
// It gives the render path a validated low-triangle catalogue to select for
// far-away instances without changing any current default.
export function detailForQuality(quality='high',{distant=false}={}){
  return distant?'far':detailFor(quality);
}

export async function loadAuthoredAssets(quality='high',options={}){
  const serial=++loadSerial,catalogue=await catalogueFor(detailForQuality(quality,options));if(serial===loadSerial)active=catalogue;return catalogue;
}

export function loadStartupAuthoredAssets(quality){
  return loadStartupGraphics(quality,sources,loadAuthoredAssets);
}

// Leases retain source meshes rather than a duplicate rendered battlefield.
// A failed rebuild can reconstruct the previous preset without another fetch.
export function retainAuthoredAssets(catalogue=active){
  if(catalogue)retained.set(catalogue,(retained.get(catalogue)||0)+1);let released=false;
  return {catalogue,activate(){if(released)throw new Error('Artwork lease already released.');loadSerial++;active=catalogue;},release(){if(released)return;released=true;if(catalogue){const count=retained.get(catalogue)-1;if(count)retained.set(catalogue,count);else retained.delete(catalogue);}}};
}

export async function prepareAuthoredAssets(quality,options={}){
  const detail=detailForQuality(quality,options);reservations.set(detail,(reservations.get(detail)||0)+1);
  try{return retainAuthoredAssets(await catalogueFor(detail));}
  finally{const count=reservations.get(detail)-1;if(count)reservations.set(detail,count);else reservations.delete(detail);}
}

export function authoredAssetState(){return active?{source:active.source,detail:active.detail,models:active.templates.size,bytes:active.bytes,sharedTrees:active.trees?.templates.size||0}:null;}

// A second, decimated catalogue can stay resident alongside the active one so
// distant instances can be built from it without swapping the whole scene.
// `loaded` is private; these accessors keep the render path from mutating it.
export function authoredCatalogue(detail){return loaded.get(detail)||null;}
let distantLease=null;
export async function preloadDistantAssets(){
  if(distantLease)return distantLease.catalogue;
  const catalogue=await catalogueFor('far');
  distantLease??=retainAuthoredAssets(catalogue);
  return catalogue;
}
export function releaseDistantAssets(){distantLease?.release();distantLease=null;}

// Keep the active catalogue and anything still used by a scene during a switch.
// Old quality catalogues otherwise retain both CPU arrays and GPU buffers.
export function trimAuthoredAssets(view){
  const pinned=new Set();for(const scene of [view.scene,view.modelPortrait?.scene])scene?.traverse(node=>{if(node.geometry)pinned.add(node.geometry);});
  let evicted=0;
  for(const [detail,catalogue]of loaded){
    if(catalogue===active||retained.has(catalogue)||reservations.has(detail)||[...catalogue.geometries].some(geometry=>pinned.has(geometry)))continue;
    for(const geometry of catalogue.geometries)geometry.dispose();
    const materials=new Set();for(const [key,root]of catalogue.templates){if(catalogue.trees?.templates.has(key))continue;root.traverse(node=>{if(node.isMesh)for(const material of Array.isArray(node.material)?node.material:[node.material])materials.add(material);});}for(const material of materials)material.dispose();
    loaded.delete(detail);pending.delete(detail);evicted++;
  }
  view.authoredGeometry=new Set([...(sharedTrees?.geometries||[]),...(earlyAgeGeometries()||[]),...(fortificationsGeometries()||[]),...(ironholdGeometries()||[]),...(jadeHeroesGeometries()||[]),...(tacticalDepthGeometries()||[]),...(imperialWildlifeGeometries()||[]),...(active?.geometries||[]),...[...loaded.values(),...retained.keys()].flatMap(catalogue=>[...catalogue.geometries])]);
  view.artCacheDiagnostics={catalogues:[...loaded.keys()],bytes:[...loaded.values()].reduce((sum,c)=>sum+c.bytes,sharedTrees?.bytes||0),sharedTreeBytes:sharedTrees?.bytes||0,evicted,retained:retained.size,reservations:reservations.size};return view.artCacheDiagnostics;
}
export function clearAuthoredAssets(){active=null;}

function bindAuthoredTemplate(view,template,key,owner=0,detail='high'){
  const root=template.clone(true);
  if(key.startsWith('unit:villager'))bindWorkerToolJoints(root);
  const terrainFeet=key.startsWith('unit:')&&bindFootJoints(root);
  const terrainHorse=key.startsWith('unit:')&&bindMountedFootRig(root);
  if(key.startsWith('unit:'))fitCharacterDress(root,key.split(':')[1],detail);
  view.authoredGeometry??=new Set();
  root.traverse(part=>{
    if(part.userData.assetBody)root.userData.body=part;
    if(part.userData.gate)root.userData.portcullis=part;
    if(!part.isMesh)return;
    const authoredRole=part.userData.assetMaterial;
    // Ore uses natural boulder grain; buildings retain their masonry surfaces.
    // Gold inclusions remain their separate metallic geometry and material.
    const deposit=/^resource:(stone|gold):/.test(key);
    const role=deposit&&['stone','stoneDark'].includes(authoredRole)?(key.startsWith('resource:gold:')?'oreRock':'rock'):deposit&&key.startsWith('resource:gold:')&&authoredRole==='gold'?'oreGold':authoredRole;
    const material=role==='team'?view.teamMaterials[owner]:role==='teamRoof'?view.roofMaterials[owner]:view.materials[role];
    if(!material)throw new Error(`Unknown 3D surface '${role}' in '${key}'.`);
    material.vertexColors=true;part.material=material;
    part.userData.surfaceRole=role;
    part.castShadow=true;part.receiveShadow=true;
    view.authoredGeometry.add(part.geometry);
  });
  root.userData.model3d={...root.userData.model3d,...(terrainFeet?{terrainFeet:true}:{}),...(terrainHorse?{terrainHorse:true}:{}),authored:true,detail};
  return root;
}

function cloneAsset(view,key,owner=0,catalogue=null){
  const source=catalogue||active;
  const template=source?.templates.get(key);if(!template)return null;
  const root=bindAuthoredTemplate(view,template,key,owner,key.startsWith('tree:')&&source.trees?'shared':source.detail);
  view.artDiagnostics=authoredAssetState();
  return root;
}

export function orientDockPier(view,root,e){
  const angle=dockWaterAngle(view.sim,e);
  root.traverse(part=>{
    if(!part.userData.dockPier)return;
    part.rotation.y=-angle;
  });
}

export function workerVisualTask(view,e){
  if(e.type!=='villager')return 'standard';
  const activity=e.order?.type||e.activity;
  if(['build','repair'].includes(activity))return 'build';
  const target=view.sim?.get?.(e.order?.target),resource=activity==='gather'?target?.type||e.gatherType||e.carryType:e.carryType;
  if(['gold','stone'].includes(resource))return 'mine';
  if(resource==='food'||resource==='farm')return 'food';
  return 'wood';
}
export function authoredRubbleProp(view){
  const template=rubblePropTemplate();
  if(!template)return null;
  return bindAuthoredTemplate(view,template,'prop:rubble',0,'jade-heroes');
}
export function hasDistinctFarUnit(e,catalogue=null,sim=null){
  if(!catalogue||!e)return false;
  if(e.type==='ironbreaker'&&ironholdUnitTemplate(e.type))return false;
  if(jadeHeroesUnitTemplate(e.type))return false;
  if(tacticalDepthUnitTemplate(e.type))return false;
  if(sim&&imperialUnitTemplate(unitVisualTierKey(sim,e)))return false;
  return true;
}
export function authoredUnit(view,e,catalogue=null){
  const task=workerVisualTask(view,e);
  const tierKey=unitVisualTierKey(view.sim,e);
  const imperialUnit=tierKey?imperialUnitTemplate(tierKey):null;
  if(imperialUnit){
    const root=bindAuthoredTemplate(view,imperialUnit.template,imperialUnit.key,e.owner,'imperial-wildlife');
    root.userData.unitVisualTier=tierKey;
    root.userData.model3d={...root.userData.model3d,type:e.type,imperialTier:tierKey};
    return root;
  }
  const ironUnit=e.type==='ironbreaker'?ironholdUnitTemplate(e.type):null;
  if(ironUnit){
    const root=bindAuthoredTemplate(view,ironUnit.template,ironUnit.key,e.owner,'ironhold');
    root.userData.model3d={...root.userData.model3d,type:e.type};
    return root;
  }
  const jadeHeroUnit=jadeHeroesUnitTemplate(e.type);
  if(jadeHeroUnit){
    const root=bindAuthoredTemplate(view,jadeHeroUnit.template,jadeHeroUnit.key,e.owner,'jade-heroes');
    // Radiant Hero General ground halo ring so Heroes are unmistakably heroic on any screen size!
    if(UNITS[e.type]?.hero&&view.geo?.ring){
      const haloMat=new THREE.MeshBasicMaterial({color:0xf5d46e,transparent:true,opacity:.68,side:THREE.DoubleSide,depthWrite:false});
      const halo=new THREE.Mesh(view.geo.ring,haloMat);
      halo.rotation.x=-Math.PI/2;
      halo.position.y=.08;
      halo.scale.setScalar(1.55);
      halo.userData.heroHalo=true;
      root.add(halo);
    }
    root.userData.model3d={...root.userData.model3d,type:e.type};
    return root;
  }
  const tacticalUnit=tacticalDepthUnitTemplate(e.type);
  if(tacticalUnit){
    const root=bindAuthoredTemplate(view,tacticalUnit.template,tacticalUnit.key,e.owner,'tactical-depth');
    root.userData.model3d={...root.userData.model3d,type:e.type};
    return root;
  }
  const modelType=UNITS[e.type]?.model;
  const root=(e.type==='villager'?cloneAsset(view,`unit:villager:${task}`,e.owner,catalogue):null)
    ||cloneAsset(view,`unit:${e.type}`,e.owner,catalogue)
    ||(modelType?cloneAsset(view,`unit:${modelType}`,e.owner,catalogue):null);
  if(root&&e.type==='skirmisher'&&view.geo?.cylinder&&view.materials?.wood&&view.materials?.gold){
    if(!view.geo.cylinder.getAttribute('color'))canonicalGeometry(view.geo.cylinder);
    const parent=root.userData.body||root;
    const buckler=new THREE.Mesh(view.geo.cylinder,view.materials.wood);
    buckler.position.set(-.42,1.28,.24);
    buckler.rotation.set(Math.PI/2,0,-.35);
    buckler.scale.set(.44,.07,.44);
    buckler.castShadow=true;buckler.receiveShadow=true;
    const boss=new THREE.Mesh(view.geo.cylinder,view.materials.gold);
    boss.position.set(-.45,1.28,.29);
    boss.rotation.set(Math.PI/2,0,-.35);
    boss.scale.set(.15,.09,.15);
    boss.castShadow=true;
    parent.add(buckler,boss);
  }
  if(root&&modelType&&root.userData.model3d)root.userData.model3d={...root.userData.model3d,type:e.type};
  return root;
}
function crownBombardTower(view,root){
  const m=view.materials;
  if(!m?.stoneDark||!m?.iron||!view.geo?.cylinder||!view.geo?.box||root.userData.bombardCrowned)return;
  if(!view.geo.cylinder.getAttribute('color'))canonicalGeometry(view.geo.cylinder);
  if(!view.geo.box.getAttribute('color'))canonicalGeometry(view.geo.box);
  root.userData.bombardCrowned=true;
  root.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(root);
  const size=bounds.isEmpty()?new THREE.Vector3(2.8,7.2,2.8):bounds.getSize(new THREE.Vector3());
  const radius=Math.max(1.15,Math.min(2.1,Math.min(size.x,size.z)*.48));
  const deckY=Math.max(4.6,bounds.max.y*.74);
  const add=(geo,mat,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0)=>{
    const piece=new THREE.Mesh(geo,mat);
    piece.position.set(x,y,z);piece.scale.set(sx,sy,sz);piece.rotation.set(rx,ry,rz);
    piece.castShadow=true;piece.receiveShadow=true;piece.userData.architectureDetail=true;
    root.add(piece);
  };
  // Heavy fortified stone cannon drum & Imperial gold rim collar.
  add(view.geo.cylinder,m.stoneDark,0,deckY,0,radius*1.22,.72,radius*1.22);
  if(m.gold)add(view.geo.cylinder,m.gold,0,deckY+.38,0,radius*1.25,.12,radius*1.25);
  // Four cardinal blackened cast-iron cannon barrels with brass muzzle rings.
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2,sin=Math.sin(a),cos=Math.cos(a);
    add(view.geo.cylinder,m.iron,sin*(radius*1.08),deckY+.18,cos*(radius*1.08),.20,1.45,.20,Math.PI/2,0,-a);
    if(m.gold)add(view.geo.cylinder,m.gold,sin*(radius*1.46),deckY+.18,cos*(radius*1.46),.24,.16,.24,Math.PI/2,0,-a);
    // Heavy corner stone bastions flanking the lower shaft.
    const ba=a+Math.PI/4;
    add(view.geo.box,m.stoneDark,Math.sin(ba)*radius*.98,1.55,Math.cos(ba)*radius*.98,.58,3.1,.58,0,ba,0);
  }
}
export function authoredBuilding(view,e){
  const tacticalBld=tacticalDepthBuildingTemplate(e.type);
  if(tacticalBld){
    const root=bindAuthoredTemplate(view,tacticalBld.template,tacticalBld.key,e.owner,'tactical-depth');
    root.userData.model3d={...root.userData.model3d,type:e.type};
    return root;
  }
  const rawFaction=view.sim?.players[e.owner]?.faction||'alder';
  const faction=(rawFaction==='iron'||rawFaction==='jade')?'alder':rawFaction;
  const isBombard=e.type==='bombard';
  const modelType=isBombard?'tower':e.type;
  const playerAge=isBombard?3:architectureAge(view.sim,e);
  if(!view.exportingOriginalCatalogue&&!(['keep','wonder'].includes(e.type)&&active?.templates?.has(`building:${e.type}:${rawFaction}:0`))){
    const landmark=makeRegionalLandmark(view,e,rawFaction,playerAge);
    if(landmark)return landmark;
  }
  const polish=!view.exportingOriginalCatalogue;
  const tier=(e.type==='wall'||e.type==='gate')?wallTier(view.sim,e):'stone';
  const bend=e.type==='wall'?wallBendKind(view.sim,e):'none';
  const corner=e.type==='wall'&&bend==='corner';
  if(!view.exportingOriginalCatalogue&&(e.type==='wall'||e.type==='gate')&&tier!=='palisade'){
    const fort=fortificationsBuildingTemplate(e.type,rawFaction,tier,bend);
    if(fort){
      const root=bindAuthoredTemplate(view,fort.template,fort.key,e.owner,'fortifications');
      root.userData.model3d={
        ...root.userData.model3d,
        authoredFortification:true,
        wallTier:tier,
        ...(e.type==='wall'?{wallCorner:corner||bend==='hub',wallBend:bend}:{}),
        ...(fort.template.userData.gateHousingHeight?{gateHousingHeight:fort.template.userData.gateHousingHeight}:{}),
        ...(fort.template.userData.artRevision?{artRevision:fort.template.userData.artRevision}:{}),
      };
      return root;
    }
  }
  const jadeModel=rawFaction==='jade'?jadeBuildingTemplate(modelType,playerAge):null;
  if(jadeModel){
    const root=bindAuthoredTemplate(view,jadeModel.template,jadeModel.key,e.owner,'jade-heroes');
    if(isBombard){root.scale.set(root.scale.x*1.12,root.scale.y*1.14,root.scale.z*1.12);crownBombardTower(view,root);return root;}
    if(polish&&e.type==='mill')rebuildRegionalMill(view,root);
    if(jadeModel.feudal){
      if(polish&&e.type==='dock')addJadeDockPier(view,root);
      const sc=jadeModel.scale||1;
      if(sc!==1){for(const child of root.children){child.position.multiplyScalar(sc);child.scale.multiplyScalar(sc);}}
      const style=architectureStyle(playerAge);
      root.userData.model3d={
        ...root.userData.model3d,
        authoredAgeVariant:true,
        ...(e.type==='towncenter'||e.type==='dock'||isAgeStyled(e.type)?{architectureAge:playerAge,architectureLabel:style.label}:{}),
      };
      if(e.type==='dock')orientDockPier(view,root,e);
      if(e.type==='blacksmith')root.userData.chimneyOutlet=new THREE.Vector3(-1.38,4.68,.15).multiplyScalar(sc);
      else if(e.type==='house')root.userData.chimneyOutlet=new THREE.Vector3(-1.28,3.78,-.55).multiplyScalar(sc);
      else if(e.type==='towncenter')root.userData.chimneyOutlet=new THREE.Vector3(1.45,5.08,-1.55).multiplyScalar(sc);
      return root;
    }
    const styledAge=e.type==='towncenter'?Math.max(2,Math.min(3,playerAge)):playerAge;
    if(e.type==='towncenter'||e.type==='dock'||isAgeStyled(e.type))root.userData.model3d={...root.userData.model3d,architectureAge:styledAge};
    if(e.type==='keep')root.scale.set(root.scale.x*1.25,root.scale.y*1.28,root.scale.z*1.25);
    if(polish&&LATE_JADE_HEIGHTS.has(e.type)){
      const jadePrev=jadeBuildingTemplate(modelType,1)||earlyAgeBuildingTemplate(modelType,faction,1)||(e.type==='monastery'&&active?.templates?.get(`building:monastery:${faction}:0`)?{template:active.templates.get(`building:monastery:${faction}:0`),scale:1}:null);
      matchRegionalAgeHeight(root,jadePrev,e.type==='monastery'?1.4:1.24);
    }
    if(polish&&e.type==='dock')addJadeDockPier(view,root);
    if(polish)addRegionalBanners(view,root,e);
    if(!polish||!['wonder','monastery'].includes(e.type))foundation(view,root,e,styledAge);
    if(polish&&e.type==='keep')addJadeCastleBanner(view,root,e.owner);
    if(e.type==='dock')orientDockPier(view,root,e);
    if(e.type==='blacksmith')root.userData.chimneyOutlet=new THREE.Vector3(-1.58,5.48,.05);
    else if(e.type==='workshop')root.userData.chimneyOutlet=new THREE.Vector3(2.15,5.98,-1.35);
    else if(e.type==='house')root.userData.chimneyOutlet=new THREE.Vector3(-1.38,4.18,-.65);
    else if(e.type==='towncenter')root.userData.chimneyOutlet=new THREE.Vector3(2.45,6.68,-1.75);
    return root;
  }
  const ironModel=rawFaction==='iron'?ironholdBuildingTemplate(modelType,playerAge):null;
  if(ironModel){
    const root=bindAuthoredTemplate(view,ironModel.template,ironModel.key,e.owner,'ironhold');
    if(isBombard){root.scale.set(root.scale.x*1.12,root.scale.y*1.14,root.scale.z*1.12);crownBombardTower(view,root);return root;}
    if(polish&&e.type==='mill')rebuildRegionalMill(view,root);
    if(ironModel.feudal){
      const earlyScale=ironModel.scale||1;
      if(earlyScale!==1){
        for(const child of root.children){
          child.position.multiplyScalar(earlyScale);
          child.scale.multiplyScalar(earlyScale);
        }
      }
      const style=architectureStyle(playerAge);
      root.userData.model3d={
        ...root.userData.model3d,
        authoredAgeVariant:true,
        ...(e.type==='towncenter'||e.type==='dock'||isAgeStyled(e.type)?{architectureAge:playerAge,architectureLabel:style.label}:{}),
      };
      if(e.type==='dock')orientDockPier(view,root,e);
      if(e.type==='blacksmith')root.userData.chimneyOutlet=new THREE.Vector3(-1.48,4.82,.15).multiplyScalar(earlyScale);
      else if(e.type==='house')root.userData.chimneyOutlet=new THREE.Vector3(-1.42,3.88,-.62).multiplyScalar(earlyScale);
      else if(e.type==='towncenter')root.userData.chimneyOutlet=new THREE.Vector3(1.55,5.15,-1.60).multiplyScalar(earlyScale);
      return root;
    }
    const styledAge=e.type==='towncenter'?Math.max(2,Math.min(3,playerAge)):playerAge;
    if(e.type==='towncenter'||e.type==='dock'||isAgeStyled(e.type))root.userData.model3d={...root.userData.model3d,architectureAge:styledAge};
    if(e.type==='keep')root.scale.set(root.scale.x*1.25,root.scale.y*1.28,root.scale.z*1.25);
    if(polish&&LATE_IRON_HEIGHTS.has(e.type))matchRegionalAgeHeight(root,ironholdBuildingTemplate(modelType,1)||earlyAgeBuildingTemplate(modelType,faction,1));
    if(!polish||e.type!=='wonder')foundation(view,root,e,styledAge);
    if(e.type==='dock')orientDockPier(view,root,e);
    if(e.type==='blacksmith')root.userData.chimneyOutlet=new THREE.Vector3(-1.95,5.95,.15);
    else if(e.type==='workshop')root.userData.chimneyOutlet=new THREE.Vector3(2.68,7.05,-1.35);
    else if(e.type==='towncenter')root.userData.chimneyOutlet=new THREE.Vector3(2.65,7.85,-3.15);
    return root;
  }
  const early=earlyAgeBuildingTemplate(e.type,faction,playerAge,tier,corner||bend==='hub');
  if(early){
    const root=bindAuthoredTemplate(view,early.template,early.key,e.owner,'early-ages');
    const earlyScale=early.scale||1;
    if(earlyScale!==1){
      // Scale children uniformly so root.scale stays (1,1,1): keeps selection rings,
      // construction rising animation, windmill blades, and vertex AO exact.
      for(const child of root.children){
        child.position.multiplyScalar(earlyScale);
        child.scale.multiplyScalar(earlyScale);
      }
    }
    const style=architectureStyle(playerAge);
    root.userData.model3d={
      ...root.userData.model3d,
      authoredAgeVariant:true,
      ...(e.type==='towncenter'||e.type==='dock'||isAgeStyled(e.type)?{architectureAge:playerAge,architectureLabel:style.label}:{}),
      ...(e.type==='wall'||e.type==='gate'?{wallTier:tier}:{}),
      ...(e.type==='wall'?{wallCorner:corner||bend==='hub',wallBend:bend}:{}),
      ...(early.template.userData.gateHousingHeight?{gateHousingHeight:early.template.userData.gateHousingHeight}:{}),
      ...(early.template.userData.artRevision?{artRevision:early.template.userData.artRevision}:{}),
    };
    if(e.type==='dock')orientDockPier(view,root,e);
    // Pinpoint chimney smoke outlets (Blender (x,y,z) -> Three.js (x,z,-y)), scaled in lockstep with earlyScale!
    if(playerAge===1){
      if(e.type==='blacksmith')root.userData.chimneyOutlet=new THREE.Vector3(-1.48,4.82,.15).multiplyScalar(earlyScale);
      else if(e.type==='house')root.userData.chimneyOutlet=new THREE.Vector3(-1.42,3.88,-.62).multiplyScalar(earlyScale);
      else if(e.type==='towncenter')root.userData.chimneyOutlet=new THREE.Vector3(1.55,5.62,-1.60).multiplyScalar(earlyScale);
    }
    return root;
  }
  const age=e.type==='towncenter'?(view.sim?.players[e.owner]?.age||0):0;
  const root=cloneAsset(view,`building:${modelType}:${faction}:${age}`,e.owner);
  // Landmark buildings gain age-specific massing and crenellation from their
  // single authored base; Castle & Imperial Age visuals remain completely unchanged.
  if(root){
    const styledAge=e.type==='towncenter'?Math.max(0,Math.min(3,age)):playerAge;
    if(e.type==='towncenter'||e.type==='dock'||isAgeStyled(modelType))root.userData.model3d={...root.userData.model3d,architectureAge:styledAge};
    const legacy=rawFaction==='alder'||rawFaction==='raven';
    if(polish&&legacy&&styledAge>=2&&e.type==='monastery')root.userData.model3d.preserveRoofSilhouette=true;
    if(isAgeStyled(modelType))applyArchitectureAge(view,root,e,styledAge);
    if(polish&&legacy&&styledAge>=2&&e.type==='blacksmith')useAuthoredSmithChimney(root);
    if(polish&&rawFaction==='sun'&&styledAge>=2&&LATE_SUN_HEIGHTS.has(e.type))matchRegionalAgeHeight(root,earlyAgeBuildingTemplate(modelType,'sun',1,tier,corner));
    if(polish&&legacy&&styledAge>=2&&LATE_LEGACY_HEIGHTS.has(e.type))matchRegionalAgeHeight(root,earlyAgeBuildingTemplate(modelType,faction,1,tier,corner));
    if(polish&&rawFaction==='raven'&&styledAge>=2&&RAVEN_SHIELDS.has(e.type))addRegionalBanners(view,root,e);
    if(e.type==='keep')root.scale.set(root.scale.x*1.25,root.scale.y*1.28,root.scale.z*1.25);
    if(isBombard){root.scale.set(root.scale.x*1.12,root.scale.y*1.14,root.scale.z*1.12);crownBombardTower(view,root);}
    strengthenArchitecture(view,root,e,styledAge);
    foundation(view,root,e,styledAge);
  }
  if(root&&e.type==='dock')orientDockPier(view,root,e);
  if(root&&(e.type==='wall'||e.type==='gate')){
    root.userData.model3d={...root.userData.model3d,wallTier:tier,...(e.type==='wall'?{wallCorner:corner||bend==='hub',wallBend:bend}:{})};
    if(e.type==='wall'){
      if(tier==='fortified')root.traverse(part=>{
        if(part.isMesh){part.position.y*=1.19;part.scale.set(part.scale.x*1.06,part.scale.y*1.19,part.scale.z*1.14);}
      });
      if(tier!=='palisade')crenellate(view,root,tier);
    }else if(tier!=='palisade')sizeMasonryGate(view,root,tier);
  }
  return root;
}

export function sizeMasonryGate(view,root,tier){
  const fortified=tier==='fortified',rise=fortified?1.70:1.48;
  const metadata=root.userData.model3d;
  const width=fortified?1.12:metadata.authored?1.08:1,depth=fortified?1.36:metadata.authored?1.30:1;
  const gate=root.userData.portcullis;
  const housing=(metadata.gateHousingHeight??3.5)*rise;
  metadata.gateHousingHeight=housing;
  // Detect any flag & pole mesh so banners never distort vertically into tall ribbons.
  const isFlag=part=>Boolean(part.userData?.flag||part.parent?.userData?.flag||part.userData?.assetMaterial==='team');
  const isPole=part=>part.userData?.assetMaterial==='darkwood';
  for(const part of root.children){
    if(!part.isMesh)continue;
    if(isFlag(part)){
      part.position.y*=rise;
      continue;
    }
    if(isPole(part)){
      if(!part.geometry.boundingBox)part.geometry.computeBoundingBox();
      const topY=(part.geometry.boundingBox?.max.y??0)*part.scale.y;
      part.position.y=part.position.y*rise+topY*(rise-1);
      continue;
    }
    part.scale.set(part.scale.x*width,part.scale.y*rise,part.scale.z*depth);
    part.position.y*=rise;
  }
  // Raise the leaf AND widen X proportionally with the stone arch jambs so zero gap opens on the sides.
  gate?.traverse(part=>{
    if(!part.isMesh)return;
    part.position.x*=width;part.scale.x*=width;
    part.position.y*=rise;part.scale.y*=rise;
  });
  if(!fortified)return;

  // The parapet and piers merge into the existing static masonry batch, positioned clear of glass slits.
  const {box}=view.geo,{stone,stoneDark}=view.materials;
  if(!box||!stone||!stoneDark)return;
  const masonry=(material,x,y,z,w,h,d)=>{
    const piece=new THREE.Mesh(box,material);
    piece.position.set(x,y,z);
    piece.scale.set(w,h,d);
    root.add(piece);
  };
  masonry(stoneDark,0,housing+.28,0,4.20,.50,2.08);
  masonry(stone,0,housing+.58,0,4.34,.18,2.22);
  const pierRise=rise/1.32;
  for(const side of [-1,1]){
    for(const x of [-1.36,0,1.36])masonry(stoneDark,x,housing+.96,side*.88,.76,.74,.46);
    for(const x of [-1.92,1.92]){
      masonry(stoneDark,x,2.02*pierRise,side*1.32,.52,3.72*pierRise,.42);
      masonry(stone,x,3.92*pierRise,side*1.32,.64,.26*pierRise,.52);
    }
    for(const x of [-2.70,2.70]){
      masonry(stoneDark,x,2.38*pierRise,side*1.28,.82,4.38*pierRise,.48);
      masonry(stone,x,4.64*pierRise,side*1.30,.96,.26*pierRise,.58);
    }
  }
}

// The authored buildings were modelled with their walls meeting the ground
// plane, so they read as pasted onto the grass. The procedural fallback has
// always drawn a stone slab under each building; the authored path did not.
// A shallow plinth restores that foundation without changing the silhouette.
function foundation(view,root,e,age=0){
  const body=view.materials?.stoneDark;
  if(!body||!view.geo?.box||root.userData.foundation)return;
  // Walls, fields and towers are excluded: a wall segment must not gain a
  // skirt, a field is soil rather than masonry, and a tower's own footing is
  // already authored. A mill keeps a plinth but one that does not protrude at
  // all, because its blades sweep close to the front wall.
  if(['farm','dock','wall','gate','tower','bombard'].includes(e.type))return;
  const overhang=['mill','keep','wonder'].includes(e.type)?1:1.12;
  root.updateMatrixWorld(true);
  // Measure the building only. A rotor or a moving gate sits outside the walls
  // and would otherwise inflate the plinth until it clipped the blades.
  const bounds=new THREE.Box3(),part=new THREE.Box3();
  root.traverse(node=>{
    if(!node.isMesh||node.userData.windmillMount)return;
    for(let parent=node;parent&&parent!==root;parent=parent.parent)if(parent.userData?.windmill||parent.userData?.gate)return;
    bounds.union(part.setFromObject(node));
  });
  if(bounds.isEmpty())return;
  const size=bounds.getSize(new THREE.Vector3());
  if(size.x<.6||size.z<.6)return;
  root.userData.foundation=true;
  // The slab is a child of the root, so it inherits the age massing scale.
  // Divide the measured world size by that scale to keep the plinth flush with
  // the walls instead of overshooting them at higher ages.
  const sx=root.scale.x||1,sy=root.scale.y||1,sz=root.scale.z||1;
  const slabH=e.type==='keep'||e.type==='wonder'?.14:e.type==='mill'?.46:.46+Math.max(0,Math.min(3,age))*.08;
  const slabY=e.type==='keep'||e.type==='wonder'?bounds.min.y+slabH*.5:bounds.min.y+.10+(slabH-.46)*.5;
  const slab=new THREE.Mesh(view.geo.box,body);
  slab.position.set((bounds.min.x+bounds.max.x)/2/sx,slabY/sy,(bounds.min.z+bounds.max.z)/2/sz);
  slab.scale.set(size.x*overhang/sx,slabH/sy,size.z*overhang/sz);
  slab.userData.architectureDetail=true;
  root.add(slab);
}

// The authored wall segment is a ninety-six triangle box, so a run of walls read
// as a plain parapet with no battlements at all. The procedural fallback has
// merlons and the authored model did not. These are added through the structure
// palette, so they take the same masonry texture, roughness and lighting as the
// wall they sit on rather than the flat dark material that made the old
// ornaments look like black blocks.
function crenellate(view,root,tier){
  const materials=view.materials,body=tier==='fortified'?materials?.stoneDark:materials?.stone;
  if(!body||!view.geo?.box||root.userData.crenellated)return;
  root.userData.crenellated=true;
  root.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(root),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  if(!(size.x>.5||size.z>.5)||size.y<1)return;
  const alongX=size.x>=size.z,span=alongX?size.x:size.z,depth=alongX?size.z:size.x;
  const heavy=tier==='fortified',count=Math.max(3,Math.round(span/1.05)),course=span/count;
  const coping=materials.stone||body;
  const profile=heavy?{offset:depth*.31,width:depth*.26,height:.69}:{offset:depth*.23,width:depth*.32,height:.49};
  const add=(along,height,across,w,h,d,material)=>{
    const piece=new THREE.Mesh(view.geo.box,material);
    piece.position.set(center.x+(alongX?along:across),height,center.z+(alongX?across:along));
    piece.scale.set(alongX?w:d,h,alongX?d:w);
    piece.userData.architectureDetail=true;
    root.add(piece);
  };
  // Set the battlements on the outer edges so the fortified wall has a
  // recessed walkway. The dressed caps remain part of the packed masonry.
  for(const edge of [-1,1]){
    const across=edge*profile.offset,base=bounds.max.y;
    const sillHeight=heavy?.20:.15;
    add(0,base+sillHeight*.53,across,span*.98,sillHeight,profile.width+.07,body);
    for(let i=0;i<count;i++){
      const along=(i+.5)*course-span/2;
      const width=course*(heavy?.65:.59),top=base+profile.height;
      add(along,base+profile.height*.53,across,width,profile.height,profile.width,body);
      add(along,top+.087,across,width+.07,.13,profile.width+.09,coping);
    }
  }
}
export function authoredResource(view,e){
  const key=e.kind==='shrine'?'resource:shrine':e.water?'resource:fish':`resource:${e.type}:${e.id%4}`;
  return cloneAsset(view,key,Math.max(0,e.owner||0));
}
export function authoredTree(view,map,variant,far){
  const biome=treeBiome(map),detail=far?'far':'near';
  return cloneAsset(view,`tree:${biome}:${variant}:${detail}`)||cloneAsset(view,`tree:highlands:${variant}:${detail}`);
}
