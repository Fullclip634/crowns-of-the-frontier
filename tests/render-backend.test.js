import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createWorldRenderer,watchRendererDevice,preferCompatibilityRenderer} from '../src/render-context.js';
import {transitionRendererQuality} from '../src/render-quality.js';
import {releasePreparedPrograms} from '../src/shader-preparation.js';
import {graphicsRecoveryMarkup} from '../src/graphics-recovery-ui.js';
import {releaseRenderers} from '../src/render-lifecycle.js';

const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
test('device loss holds the battlefield and keeps the engine loss callback',()=>{
  let calls=0;const renderer={isWebGPURenderer:true,onDeviceLost(){assert.equal(this,renderer);calls++;}},view={renderer,renderQuality:'high',graphicsSceneValid:true};
  watchRendererDevice(view);renderer.onDeviceLost({message:'Disconnected'});
  assert.equal(calls,1);assert.equal(view.graphicsSceneValid,false);assert.deepEqual(view.graphicsFatal,{deviceLost:true,message:'Disconnected',quality:'high'});
  view.renderingReleased=true;view.graphicsFatal=null;renderer.onDeviceLost({message:'Page closed'});
  assert.equal(calls,2);assert.equal(view.graphicsFatal,null,'closing the page must not open another recovery dialog');
});

test('uncaptured native errors latch one recovery state while preserving diagnostics and disposal',()=>{
  const events=[],renderer={isWebGPURenderer:true,onError(info){assert.equal(this,renderer);events.push(info);}},view={renderer,renderQuality:'medium',graphicsSceneValid:true};watchRendererDevice(view);
  const event={api:'WebGPU',type:'GPUValidationError',message:'Bad buffer',originalEvent:{resource:'Do not retain the GPU event'}};renderer.onError(event);const failure=view.graphicsFatal;
  assert.deepEqual(failure,{backendError:true,type:'GPUValidationError',message:'Bad buffer',quality:'medium'});assert.equal(view.graphicsSceneValid,false);assert.equal(events[0],event);
  renderer.onError({type:'GPUOutOfMemoryError',message:'Another failure'});assert.equal(view.graphicsFatal,failure);assert.equal(events.length,2);
  renderer.onDeviceLost({message:'Device subsequently disconnected'});assert.equal(view.graphicsFatal.deviceLost,true);assert.notEqual(view.graphicsFatal,failure);const lost=view.graphicsFatal;renderer.onError(event);assert.equal(view.graphicsFatal,lost);
  view.renderingReleased=true;view.graphicsFatal=null;renderer.onError(event);assert.equal(view.graphicsFatal,null);assert.equal(events.length,4);
  const classic={onError(){}};watchRendererDevice({renderer:classic});assert.equal(Object.hasOwn(classic,'onDeviceLost'),false);
});

test('a shared device still holds the battlefield after a portrait replaces its property handler',()=>{
  const device=new EventTarget();let portraitCalls=0;const portrait=()=>portraitCalls++,view={renderQuality:'high',graphicsSceneValid:true,renderer:{isWebGPURenderer:true,backend:{device}}};watchRendererDevice(view);device.onuncapturederror=portrait;
  class GPUValidationError extends Error{}const event=Object.assign(new Event('uncapturederror'),{error:new GPUValidationError('Shared portrait device')});device.onuncapturederror(event);device.dispatchEvent(event);
  assert.equal(portraitCalls,1);assert.equal(device.onuncapturederror,portrait);assert.deepEqual(view.graphicsFatal,{backendError:true,type:'GPUValidationError',message:'Shared portrait device',quality:'high'});assert.equal(view.graphicsSceneValid,false);view.releaseRendererWatch();
});

test('device watches can be replaced and released without retaining callbacks or listeners',()=>{
  const device=new EventTarget();let calls=0;const original=()=>calls++,loss=()=>{},renderer={isWebGPURenderer:true,backend:{device},onError:original,onDeviceLost:loss},view={renderer,renderQuality:'medium',graphicsSceneValid:true};
  const first=watchRendererDevice(view),second=watchRendererDevice(view);first();renderer.onError({message:'One diagnostic'});assert.equal(calls,1);second();view.graphicsFatal=null;device.dispatchEvent(Object.assign(new Event('uncapturederror'),{error:new Error('Already detached')}));assert.equal(view.graphicsFatal,null);assert.equal(renderer.onError,original);assert.equal(renderer.onDeviceLost,loss);assert.equal(view.releaseRendererWatch,null);
  watchRendererDevice(view);renderer.dispose=()=>{assert.equal(renderer.onError,original);assert.equal(view.releaseRendererWatch,null);};assert.equal(releaseRenderers(view),true);assert.equal(watchRendererDevice(view),undefined);
});

test('a native fault during an asynchronous rebuild cannot mark invalid graphics valid again',async()=>{
  for(const type of ['deviceLost','backendError']){
    const rebuilding=deferred(),resume=deferred();let restored=0,released=0;
    const view={settings:{quality:'high'},sim:{},renderQuality:'low',scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),materials:{},graphicsSceneValid:true,
      renderer:{isWebGPURenderer:true,shadowMap:{enabled:false},getPixelRatio:()=>1,setPixelRatio(){}},sun:{shadow:{map:null,mapSize:{x:1024,y:1024,set(x,y){this.x=x;this.y=y;}}}}};watchRendererDevice(view);
    const change=transitionRendererQuality(view,'high',async()=>{},async()=>{rebuilding.resolve();await resume.promise;},()=>({restore(){restored++;},release(){released++;}}));await rebuilding.promise;
    if(type==='deviceLost')view.renderer.onDeviceLost({message:'Lost during rebuild'});else view.renderer.onError({type:'GPUInternalError',message:'Failed during rebuild'});const failure=view.graphicsFatal;resume.resolve();
    assert.equal(await change,false);assert.equal(view.graphicsFatal,failure);assert.equal(view.graphicsSceneValid,false);assert.equal(restored,0);assert.equal(released,1);assert.equal(view.graphicsRebuilding,null);assert.equal(view.graphicsLoading,null);
  }
});

test('an uncaptured native error during quality preparation blocks further quality requests',async()=>{
  const preparing=deferred(),resume=deferred();let restored=0,released=0;
  const view={settings:{quality:'high'},sim:{},renderQuality:'low',scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),materials:{},graphicsSceneValid:true,
    renderer:{isWebGPURenderer:true,shadowMap:{enabled:false},getPixelRatio:()=>1,setPixelRatio(){}},sun:{shadow:{map:null,mapSize:{x:1024,y:1024,set(x,y){this.x=x;this.y=y;}}}}};watchRendererDevice(view);
  const change=transitionRendererQuality(view,'high',async()=>{preparing.resolve();await resume.promise;},()=>assert.fail('faulted preparation cannot rebuild the scene'),()=>({restore(){restored++;},release(){released++;}}));await preparing.promise;view.renderer.onError({type:'GPUOutOfMemoryError',message:'Out of memory'});const failure=view.graphicsFatal;resume.resolve();
  assert.equal(await change,false);assert.equal(view.graphicsFatal,failure);assert.equal(view.graphicsSceneValid,false);assert.equal(restored,0);assert.equal(released,0);
  let prepared=false;assert.equal(await transitionRendererQuality(view,'low',async()=>{prepared=true;},()=>{}),false);assert.equal(prepared,false);
});

test('native backend recovery retries in place and offers a reload as a fallback',()=>{
  for(const network of [false,true]){const html=graphicsRecoveryMarkup({playing:true,network,saved:false,backendError:true});assert.match(html,/keep your session open/);assert.match(html,/data-action="reload-battlefield"/);assert.match(html,/primary full" data-action="retry-battlefield"/);assert.match(html,network?/never saved as a local game/:/until graphics recover or your kingdom can be saved/);}
});

test('a quality warm-up cannot revive a lost device or rebuild through recovery',async()=>{
  const preparing=deferred(),resume=deferred();let restored=0,released=0;
  const view={settings:{quality:'high'},sim:{},renderQuality:'low',scene:new THREE.Scene(),camera:new THREE.PerspectiveCamera(),materials:{},graphicsSceneValid:true,
    renderer:{isWebGPURenderer:true,onDeviceLost(){},shadowMap:{enabled:false},getPixelRatio:()=>1,setPixelRatio(){}},
    sun:{shadow:{map:null,mapSize:{x:1024,y:1024,set(x,y){this.x=x;this.y=y;}}}}};
  watchRendererDevice(view);
  const change=transitionRendererQuality(view,'high',async()=>{preparing.resolve();await resume.promise;},()=>assert.fail('lost device cannot rebuild the scene'),()=>({restore(){restored++;},release(){released++;}}));
  await preparing.promise;view.renderer.onDeviceLost({message:'Lost while preparing'});const failure=view.graphicsFatal;resume.resolve();
  assert.equal(await change,false);assert.equal(view.graphicsFatal,failure);assert.equal(view.graphicsSceneValid,false);assert.equal(restored,0);assert.equal(released,0);assert.equal(view.graphicsLoading,null);assert.equal(view.graphicsRebuilding??null,null);
  let prepared=false;assert.equal(await transitionRendererQuality(view,'low',async()=>{prepared=true;},()=>{}),false);assert.equal(prepared,false);
  releasePreparedPrograms(view);
});

test('a disconnected device offers a retry and reports a saved kingdom',()=>{
  const html=graphicsRecoveryMarkup({playing:true,network:false,saved:true,deviceLost:true});
  assert.match(html,/graphics renderer stopped/);assert.match(html,/data-action="reload-battlefield"/);assert.match(html,/primary full" data-action="retry-battlefield"/);assert.match(html,/saved on this device/);
});

test('a failed downgrade keeps a node-renderer shadow target alive for its cached bindings',async()=>{
  let disposed=0;const target={dispose(){disposed++;}},view={settings:{quality:'medium'},sim:{},renderQuality:'high',materials:{},
    renderer:{isWebGPURenderer:true,shadowMap:{enabled:true},getPixelRatio:()=>1,setPixelRatio(){}},
    sun:{shadow:{map:target,mapSize:{x:2048,y:2048,set(x,y){this.x=x;this.y=y;}}}}};
  await assert.rejects(transitionRendererQuality(view,'medium',async()=>{assert.equal(view.sun.shadow.map,target);assert.equal(view.sun.shadow.mapSize.x,1024);throw Error('Network unavailable');},()=>assert.fail('failed art cannot replace the scene')),/Network unavailable/);
  assert.equal(disposed,0);assert.equal(view.sun.shadow.map,target);assert.equal(view.sun.shadow.mapSize.x,2048);assert.equal(view.renderer.shadowMap.enabled,true);assert.equal(view.renderQuality,'high');
});

test('createWorldRenderer falls back to a lightweight non-MSAA context and WebGL context restoration clears deviceLost automatically',()=>{
  const attempts=[];
  class FakeRenderer{
    constructor(opts){
      attempts.push(opts);
      if(opts.antialias)throw new Error('THREE.WebGLRenderer: Error creating WebGL context.');
      this.debug={checkShaderErrors:true};
    }
  }
  const renderer=createWorldRenderer(FakeRenderer);
  assert.equal(attempts.length,2,'falls back when MSAA high-performance WebGL fails');
  assert.equal(attempts[1].antialias,false);
  assert.equal(renderer.debug.checkShaderErrors,false);

  const canvas=new EventTarget();
  const view={renderer:{domElement:canvas},renderQuality:'high',graphicsSceneValid:true};
  const release=watchRendererDevice(view);
  canvas.dispatchEvent(Object.assign(new Event('webglcontextlost'),{preventDefault(){}}));
  assert.equal(view.graphicsFatal?.deviceLost,true);
  assert.equal(view.graphicsSceneValid,false);
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.equal(view.graphicsFatal,null,'restored WebGL context clears the recovery lock automatically');
  assert.equal(view.graphicsSceneValid,true);
  release();
});

test('in-page device recovery offers a fresh renderer before a reload',()=>{
  const html=graphicsRecoveryMarkup({playing:true,network:true,nearbyHost:true,deviceLost:true});
  assert.match(html,/primary full" data-action="retry-battlefield"/);
  assert.match(html,/Reload and end room/);
  assert.match(html,/keeping the room open/);
});

test('a compatibility replacement starts without multisampling or a high-power request',()=>{
  const attempts=[];
  class FakeRenderer{constructor(options){attempts.push(options);}}
  createWorldRenderer(FakeRenderer,{compatible:true});
  assert.deepEqual(attempts,[{antialias:false,alpha:false,powerPreference:'default',failIfMajorPerformanceCaveat:false}]);
});

test('software adapters prefer compatibility graphics only when fallback is permitted',()=>{
  for(const adapter of [{info:{isFallbackAdapter:true}},{isFallbackAdapter:true}]){
    assert.equal(preferCompatibilityRenderer(adapter,true),true);
    assert.equal(preferCompatibilityRenderer(adapter,false),false);
  }
  for(const adapter of [{info:{isFallbackAdapter:false}},{}])assert.equal(preferCompatibilityRenderer(adapter,true),false);
});
