import test from 'node:test';
import assert from 'node:assert/strict';
import {canSubmitFrame,submittedFrame} from '../src/render-flight.js';

test('a busy WebGPU queue admits two frames and resumes after completion',async()=>{
  const done=[],view={renderer:{backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>new Promise(resolve=>done.push(resolve))}}}}};
  assert.equal(canSubmitFrame(view),true);submittedFrame(view);
  assert.equal(canSubmitFrame(view),true);submittedFrame(view);
  assert.equal(canSubmitFrame(view),false);assert.equal(view.renderFlight.pending,2);
  done.shift()();await Promise.resolve();assert.equal(canSubmitFrame(view),true);
  submittedFrame(view);assert.equal(canSubmitFrame(view),false);
  done.forEach(resolve=>resolve());await Promise.resolve();assert.equal(view.renderFlight.pending,0);
});

test('device failure releases the frame budget without unhandled rejections',async()=>{
  const view={renderer:{backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>Promise.reject(new Error('lost'))}}}}};
  submittedFrame(view);await Promise.resolve();assert.equal(view.renderFlight.pending,0);assert.equal(view.renderFlight.failed,1);
  view.renderer.backend.device.queue.onSubmittedWorkDone=()=>{throw Error('lost');};submittedFrame(view);assert.equal(view.renderFlight.pending,0);assert.equal(view.renderFlight.failed,2);
  const legacy={renderer:{backend:{isWebGLBackend:true}}};submittedFrame(legacy);assert.equal(canSubmitFrame(legacy),true);assert.equal(legacy.renderFlight,undefined);
});

import {createRecoveryBudget} from '../src/graphics-failure.js';

test('an unresponsive WebGPU queue triggers recovery once after continuous backpressure',()=>{
  const failures=[],view={onGraphicsFailure:e=>failures.push(e),renderer:{backend:{isWebGPUBackend:true,device:{queue:{onSubmittedWorkDone:()=>new Promise(()=>{})}}}}};
  submittedFrame(view);submittedFrame(view);
  canSubmitFrame(view,0);
  for(let t=60000;t<75000;t+=500)assert.equal(canSubmitFrame(view,t),false);
  assert.equal(failures.length,0);
  canSubmitFrame(view,75000);canSubmitFrame(view,75500);
  assert.equal(failures.length,1);assert.equal(view.graphicsFatal.backendError,true);
});

test('automatic recovery permits later losses and bounds rapid replacement attempts',()=>{
  const attempt=createRecoveryBudget();
  assert.ok(attempt(0));assert.ok(attempt(5000));assert.equal(attempt(59999),false);
  assert.ok(attempt(60000));assert.equal(attempt(60001),false);assert.ok(attempt(65000));
});
