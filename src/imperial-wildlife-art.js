import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {canonicalGeometry} from './authored-assets.js';
import {readAssetResponse} from './load-progress.js';

const source=new URL('./assets3d/frontier-imperial-wildlife.glb',import.meta.url).href;
let pending=null,loaded=null;

const IMPERIAL_UNITS=new Set(['halberdier','champion','arbalester','paladin']);
const SCULPTED_WILDLIFE=new Set(['wildlife:sheep','wildlife:boar','relic:sacred']);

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

export async function loadImperialWildlifeArtwork(){
  if(loaded)return loaded;
  if(!pending)pending=(async()=>{
    const response=await fetch(source);
    if(!response.ok)throw new Error(`Imperial & wildlife artwork request failed (${response.status}).`);
    const buffer=await readAssetResponse(response,'imperial-wildlife','Imperial armies & wildlife');
    const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer,'');
    loaded=registerScene(gltf.scene);
    return loaded;
  })();
  try{return await pending;}catch(error){pending=null;throw error;}
}

export function registerImperialWildlifeArtwork(scene){
  loaded=registerScene(scene);
  return loaded;
}

export function clearImperialWildlifeArtwork(){
  loaded=null;pending=null;
}

export function imperialWildlifeArtworkState(){
  return loaded?{models:loaded.templates.size,geometries:loaded.geometries.size}:null;
}

export function imperialWildlifeGeometries(){
  return loaded?.geometries||null;
}

export function retainedImperialWildlifeGeometries(){
  return loaded?.geometries?new Set(loaded.geometries):new Set();
}

export function imperialUnitTemplate(tierKey){
  if(!loaded?.templates?.size||!IMPERIAL_UNITS.has(tierKey))return null;
  const key=`unit:${tierKey}`;
  const template=loaded.templates.get(key);
  return template?{key,template}:null;
}

export function cloneImperialWildlifeProp(key){
  if(!loaded?.templates?.size||!SCULPTED_WILDLIFE.has(key))return null;
  const root=loaded.templates.get(key);
  if(!root)return null;
  const clone=root.clone(true);
  clone.position.set(0,0,0);
  clone.rotation.set(0,0,0);
  clone.scale.set(1,1,1);
  return clone;
}
