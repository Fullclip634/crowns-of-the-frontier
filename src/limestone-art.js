import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {standardMaterial} from './render-runtime.js';
import {shadeBattlefieldFog} from './fog-surface.js';
import {VALE_ART,LEGACY_VALE_ART,LEGACY_VALE} from './limestone-vale.js';

const source=new URL('./assets3d/limestone-vale.glb',import.meta.url).href;

function fitPiece(model,site,land){
  const geometry=model.geometry.clone();
  const size=model.geometry.boundingBox.getSize(new THREE.Vector3());
  const position=geometry.attributes.position,follow=site.follow;
  const base=follow?0:Math.min(land.heightAt(site.x,site.z),land.heightAt(site.x-6,site.z),land.heightAt(site.x+6,site.z),
    land.heightAt(site.x,site.z-6),land.heightAt(site.x,site.z+6))-.65;
  geometry.scale(site.width/size.x,(site.height||.28)/size.y,site.depth/size.z);
  if(follow&&land.map!==LEGACY_VALE){
    // Bury the manufactured outer edges so the road surface tapers into soil.
    for(let i=0;i<position.count;i++){
      const edge=Math.max(Math.abs(position.getX(i))/(site.width*.5),Math.abs(position.getZ(i))/(site.depth*.5));
      const fade=THREE.MathUtils.smoothstep(edge,.51,.89);
      position.setY(i,position.getY(i)-.23*fade);
    }
  }
  geometry.rotateY(site.angle||0);
  geometry.translate(site.x,base,site.z);
  if(follow){
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),z=position.getZ(i);
      // These shallow surface pieces follow the same ground that units use.
      position.setY(i,land.surfaceHeightAt(x,z)+.028+position.getY(i));
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}

export async function addLimestoneArt(view){
  const land=view.landscape;
  const placements=land.map===LEGACY_VALE?LEGACY_VALE_ART:VALE_ART;
  try{
    const gltf=await new GLTFLoader().loadAsync(source);
    const models=new Map(),materials=new Set();
    gltf.scene.traverse(node=>{
      if(!node.isMesh)return;
      node.geometry.computeBoundingBox();
      models.set(node.name,node);
      materials.add(node.material);
    });
    const map=models.values().next().value?.material.map;
    try{
      if(view.landscape!==land||view.renderingReleased||view.graphicsFatal)return false;
      if(!map||placements.some(site=>!models.has(site.model)))throw new Error('Limestone Vale models are incomplete.');
      const batches=new Map();
      for(const site of placements){
        const key=site.follow?'road':(site.x<0?'west':'east')+(site.z<0?' north':' south');
        if(!batches.has(key))batches.set(key,[]);
        batches.get(key).push(fitPiece(models.get(site.model),site,land));
      }
      const hasVertexColors=[...models.values()].every(model=>Boolean(model.geometry.attributes.color));
      const material=shadeBattlefieldFog(standardMaterial({map,roughness:.89,metalness:.02,vertexColors:hasVertexColors}),view);
      for(const [name,geometries] of batches){
        const geometry=mergeGeometries(geometries);
        for(const part of geometries)part.dispose();
        const mesh=new THREE.Mesh(geometry,material);
        mesh.name='Limestone Vale '+name;
        mesh.castShadow=name!=='road'&&view.settings.quality!=='low';
        mesh.receiveShadow=true;
        mesh.userData.limestoneArt=true;
        view.terrain.add(mesh);
      }
      return true;
    }finally{
      for(const model of models.values())model.geometry.dispose();
      for(const material of materials)material.dispose();
      if(!view.terrain.children.some(mesh=>mesh.userData.limestoneArt&&mesh.material.map===map))map?.dispose();
    }
  }catch(error){
    // The terrain and its navigation remain intact if artwork cannot stream.
    console.warn('Limestone Vale artwork could not load:',error.message);
    return false;
  }
}
