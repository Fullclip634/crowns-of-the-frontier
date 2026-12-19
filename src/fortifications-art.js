import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {canonicalGeometry} from './authored-assets.js';
import {readAssetResponse} from './load-progress.js';

const source=new URL('./assets3d/frontier-fortifications.glb',import.meta.url).href;
let pending=null,loaded=null;

function registerScene(scene){
  const templates=new Map(),geometries=new Set();
  scene.updateMatrixWorld(true);
  scene.traverse(node=>{
    if(node.isMesh&&!geometries.has(node.geometry)){
      canonicalGeometry(node.geometry);
      geometries.add(node.geometry);
    }
    const key=node.userData.assetKey;
    if(key)templates.set(key,node);
  });
  return {templates,geometries};
}

export async function loadFortificationsArtwork(){
  if(loaded)return loaded;
  if(!pending)pending=(async()=>{
    const response=await fetch(source);
    if(!response.ok)throw new Error(`Fortification artwork request failed (${response.status}).`);
    const buffer=await readAssetResponse(response,'fortifications','Fortified walls and gates');
    const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer,'');
    loaded=registerScene(gltf.scene);
    return loaded;
  })();
  try{return await pending;}catch(error){pending=null;throw error;}
}

/** Register pre-decoded fortification artwork (used by deterministic Node tests). */
export function registerFortificationsArtwork(scene){
  loaded=registerScene(scene);
  return loaded;
}

export function clearFortificationsArtwork(){
  loaded=null;pending=null;
}

export function fortificationsArtworkState(){
  return loaded?{models:loaded.templates.size,geometries:loaded.geometries.size}:null;
}

export function fortificationsGeometries(){
  return loaded?.geometries||null;
}

const VALID_FACTIONS=new Set(['alder','sun','raven','iron','jade']);

export function fortificationsBuildingKey(type,faction='alder',tier='stone',bend='none'){
  if(tier!=='stone'&&tier!=='fortified')return null;
  if(type!=='wall'&&type!=='gate')return null;
  const civ=VALID_FACTIONS.has(faction)?faction:'alder';
  if(type==='gate')return `building:gate:${civ}:${tier}`;
  if(bend==='hub')return `building:wallhub:${civ}:${tier}`;
  if(bend==='corner')return `building:wallcorner:${civ}:${tier}`;
  return `building:wall:${civ}:${tier}`;
}

export function fortificationsBuildingTemplate(type,faction='alder',tier='stone',bend='none'){
  if(!loaded?.templates?.size)return null;
  const key=fortificationsBuildingKey(type,faction,tier,bend);
  if(!key)return null;
  const template=loaded.templates.get(key);
  return template?{key,template}:null;
}
