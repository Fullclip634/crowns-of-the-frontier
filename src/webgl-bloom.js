import * as THREE from 'three';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';

/**
 * Lightweight WebGL2 cinematic bloom pipeline matching WebGPU's warm medieval glow
 * (campfires, torches, flaming arrows, night hearth windows, and sunlit stone highlights)
 * while preserving crisp UI/terrain readability and native AgX tone mapping via OutputPass.
 */
export function createWebGLBloomPipeline(view){
  const renderer=view?.renderer;
  if(!renderer||renderer.isWebGPURenderer||typeof renderer.getDrawingBufferSize!=='function')return null;
  const size=renderer.getDrawingBufferSize(new THREE.Vector2());
  const width=Math.max(2,Math.round(size.x||view.container?.clientWidth||globalThis.innerWidth||1280));
  const height=Math.max(2,Math.round(size.y||view.container?.clientHeight||globalThis.innerHeight||720));
  const pixelRatio=typeof renderer.getPixelRatio==='function'?renderer.getPixelRatio():1;
  const cssWidth=Math.max(2,Math.round(width/Math.max(1,pixelRatio)));
  const cssHeight=Math.max(2,Math.round(height/Math.max(1,pixelRatio)));

  const target=new THREE.WebGLRenderTarget(width,height,{
    type:THREE.HalfFloatType,
    minFilter:THREE.LinearFilter,
    magFilter:THREE.LinearFilter,
    depthBuffer:true,
    stencilBuffer:false,
  });
  const composer=new EffectComposer(renderer,target);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(cssWidth,cssHeight);

  const renderPass=new RenderPass(view.scene,view.camera);
  // Subtle medieval threshold keeps sunlit grass & UI parchment crisp while letting
  // torches, flaming arrows, fire plumes, and night window lights radiate warmly.
  const bloomPass=new UnrealBloomPass(new THREE.Vector2(Math.max(2,Math.round(cssWidth*.5)),Math.max(2,Math.round(cssHeight*.5))),.22,.42,1.05);
  const outputPass=new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  let disposed=false;
  return {
    composer,
    bloomPass,
    setSize(nextWidth,nextHeight){
      if(disposed)return;
      const w=Math.max(2,Math.round(nextWidth||cssWidth));
      const h=Math.max(2,Math.round(nextHeight||cssHeight));
      const pr=typeof renderer.getPixelRatio==='function'?renderer.getPixelRatio():1;
      composer.setPixelRatio(pr);
      composer.setSize(w,h);
      bloomPass.resolution.set(Math.max(2,Math.round(w*.5)),Math.max(2,Math.round(h*.5)));
    },
    render(){
      if(disposed)return;
      composer.render();
    },
    dispose(){
      if(disposed)return;
      disposed=true;
      try{bloomPass.dispose?.();}catch{}
      try{outputPass.dispose?.();}catch{}
      try{composer.dispose?.();}catch{}
      try{target.dispose?.();}catch{}
    },
  };
}
