import {WebGLRenderer} from 'three';
import {installNodeRuntime} from './render-runtime.js';

// Probe texture support on the actual game context without allocating the
// full-size backbuffer until its artwork has finished preparing.
// Fall back to a lighter non-MSAA context when mobile GPUs refuse high-perf MSAA.
export function createWorldRenderer(Renderer=WebGLRenderer,{compatible=false}={}){
  const profiles=[
    ...(compatible?[]:[{antialias:true,alpha:false,powerPreference:'high-performance'}]),
    {antialias:false,alpha:false,powerPreference:'default',failIfMajorPerformanceCaveat:false},
  ];
  let lastError=null;
  for(const options of profiles){
    try{
      const renderer=new Renderer(options);
      if(renderer.debug)renderer.debug.checkShaderErrors=false;
      return renderer;
    }catch(error){
      lastError=error;
    }
  }
  throw lastError;
}

async function createWorldRendererWithRetry(compatible=false, retryDelayMs=350){
  try{
    return createWorldRenderer(WebGLRenderer,{compatible});
  }catch(firstError){
    // Mobile browsers can briefly block WebGL creation while the GPU process resets after reload.
    await new Promise(resolve=>setTimeout(resolve,retryDelayMs));
    try{
      return createWorldRenderer(WebGLRenderer,{compatible});
    }catch{
      throw firstError;
    }
  }
}

export function preferCompatibilityRenderer(adapter,allowFallback){
  return allowFallback&&(adapter?.info?.isFallbackAdapter===true||adapter?.isFallbackAdapter===true);
}

// Prefer native WebGPU. An explicit compatibility request or failed startup
// creates a fresh WebGL canvas; a canvas cannot switch context types safely.
export async function initializeWorldRenderer({backend='webgpu',compatible=false,allowFallback=true,onFallback=()=>{}}={}){
  if(backend==='webgl'){
    installNodeRuntime(null);
    return createWorldRendererWithRetry(compatible);
  }
  let renderer;
  try{
    if(!globalThis.navigator?.gpu)throw new Error('WebGPU is unavailable in this browser or connection.');
    // An exposed API does not guarantee an eligible adapter. Check before
    // loading the node engine or creating its separate compatibility context.
    const adapter=await navigator.gpu.requestAdapter({powerPreference:compatible?'low-power':'high-performance',featureLevel:'compatibility'});
    if(!adapter)throw new Error('No usable WebGPU adapter is available on this device.');
    // Software WebGPU can initialize successfully and then lose its device
    // compiling the first battlefield. Retain WebGPU if WebGL is unavailable.
    if(preferCompatibilityRenderer(adapter,allowFallback)){
      try{
        const classic=createWorldRenderer(WebGLRenderer,{compatible:true});
        installNodeRuntime(null);
        return classic;
      }catch{/* The fallback adapter may be the only usable renderer. */}
    }
    const runtime=await import('./render-nodes.js');
    renderer=new runtime.WebGPURenderer({antialias:!compatible,alpha:false,powerPreference:compatible?'low-power':'high-performance'});
    await renderer.init();
    // The classic renderer retains the game's tested GLSL path. Do not install
    // node materials on the node renderer's automatic WebGL compatibility path.
    if(!renderer.backend.isWebGPUBackend)throw new Error('WebGPU is unavailable; using the compatibility renderer.');
    installNodeRuntime(runtime);return renderer;
  }catch(error){
    try{await renderer?.dispose();}catch{}
    installNodeRuntime(null);if(!allowFallback)throw error;onFallback(error);return createWorldRendererWithRetry(true);
  }
}

export function reportRenderFailure(view,error){
  holdRenderer(view,{backendError:true,type:String(error?.name||'GraphicsError').slice(0,80),message:String(error?.message||'The graphics backend could not render the battlefield.').slice(0,1000)});
}

export function rendererBackend(renderer){return renderer?.isWebGPURenderer?(renderer.backend?.isWebGPUBackend?'webgpu':'nodes-webgl'):'webgl';}

function holdRenderer(view,failure){
  if(view.renderingReleased)return;
  view.graphicsSceneValid=false;
  if(view.graphicsFatal?.deviceLost||view.graphicsFatal?.backendError&&!failure.deviceLost)return;
  view.graphicsFatal={...failure,quality:view.renderQuality};
  try{view.onGraphicsFailure?.(view.graphicsFatal);}catch{}
}

export function watchRendererDevice(view){
  view.releaseRendererWatch?.();
  const renderer=view.renderer;if(!renderer||view.renderingReleased)return;
  if(!renderer.isWebGPURenderer){
    const canvas=renderer.domElement;
    if(!canvas?.addEventListener)return;
    let active=true;
    const onLost=event=>{
      event?.preventDefault?.();
      holdRenderer(view,{deviceLost:true,message:String(event?.statusMessage||'The WebGL graphics context was lost.').slice(0,1000)});
    };
    const onRestored=()=>{
      if(view.renderingReleased||!view.graphicsFatal?.deviceLost)return;
      view.graphicsFatal=null;
      view.graphicsSceneValid=true;
    };
    canvas.addEventListener('webglcontextlost',onLost,false);
    canvas.addEventListener('webglcontextrestored',onRestored,false);
    const release=()=>{
      if(!active)return;active=false;
      canvas.removeEventListener('webglcontextlost',onLost,false);
      canvas.removeEventListener('webglcontextrestored',onRestored,false);
      if(view.releaseRendererWatch===release)view.releaseRendererWatch=null;
    };
    view.releaseRendererWatch=release;return release;
  }
  const previous=renderer.onDeviceLost,previousError=renderer.onError;
  const loss=info=>{
    holdRenderer(view,{deviceLost:true,message:String(info?.message||'The graphics device was disconnected.').slice(0,1000)});
    previous?.call(renderer,info);
  };
  const error=info=>{
    holdRenderer(view,{backendError:true,type:String(info?.type||'GPUError').slice(0,80),message:String(info?.message||'The graphics backend could not render the battlefield.').slice(0,1000)});
    previousError?.call(renderer,info);
  };
  renderer.onDeviceLost=loss;renderer.onError=error;
  // Portraits share the device. Each engine backend replaces its property
  // handler, so the battlefield also needs an independent device listener.
  const device=renderer.backend?.device,gpuError=event=>holdRenderer(view,{backendError:true,type:String(event.error?.constructor?.name||'GPUError').slice(0,80),message:String(event.error?.message||'The graphics backend could not render the battlefield.').slice(0,1000)});
  device?.addEventListener?.('uncapturederror',gpuError);let active=true;
  const release=()=>{
    if(!active)return;active=false;device?.removeEventListener?.('uncapturederror',gpuError);
    if(renderer.onDeviceLost===loss)renderer.onDeviceLost=previous;
    if(renderer.onError===error)renderer.onError=previousError;
    if(view.releaseRendererWatch===release)view.releaseRendererWatch=null;
  };
  view.releaseRendererWatch=release;return release;
}
