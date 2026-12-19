import {disposeSkyDome} from './sky-atmosphere.js';
import {disposeRuntimePrograms} from './shader-preparation.js';

// Navigation must release GPU contexts before the next document loads its art.
// Cached back/forward documents keep their live renderer and resume normally.
export function releaseRenderers(view){
  if(!view||view.renderingReleased)return false;
  view.renderingReleased=true;
  view.releaseRendererWatch?.();
  if(view.resize)globalThis.window?.removeEventListener('resize',view.resize);
  view.gpuTimer?.dispose();
  disposeRuntimePrograms(view);
  view.impactEffects?.dispose();
  view.buildingDamage?.dispose();
  view.selectionOverlays?.dispose();
  view.unitOcclusion?.dispose();
  view.flightEffects?.dispose();
  view.attackEffects?.dispose();
  view.terrainDetails?.dispose?.();
  view.terrainDetails=null;
  view.bloomPipeline?.dispose?.();
  view.bloomPipeline=null;
  view.webglBloomPipeline?.dispose?.();
  view.webglBloomPipeline=null;
  view.webglBloomLoading=false;
  disposeSkyDome(view);
  for(const key of ['forestShadowMap','epicWaterTex','epicMistTex','epicFireTex','epicSmokeTex','epicPlumeGeo','epicSmokeGeo','epicMistGeo','lockBarMat','lockIronMat']){
    view[key]?.dispose?.();
    view[key]=null;
  }
  if(view.damagedGateMaterials){
    for(const mat of view.damagedGateMaterials.values())mat?.dispose?.();
    view.damagedGateMaterials.clear();
    view.damagedGateMaterials=null;
  }
  view.environmentTarget?.dispose();
  view.environmentTarget=null;
  const renderers=new Set([view.renderer,view.modelPortrait?.renderer].filter(Boolean));
  for(const renderer of renderers){
    try{renderer.dispose()?.catch?.(()=>{});}catch{}
    try{renderer.forceContextLoss?.();}catch{}
  }
  return true;
}
