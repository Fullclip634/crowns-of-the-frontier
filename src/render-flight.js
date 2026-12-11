import {reportRenderFailure} from './render-context.js';

// Bound queued frames on WebGPU so input and quality changes can catch up with
// a busy GPU. Simulation and browser animation frames continue independently.
export function canSubmitFrame(view,now){
  const queue=view.renderer?.backend?.device?.queue;
  if(!view.renderer?.backend?.isWebGPUBackend||!queue?.onSubmittedWorkDone)return true;
  const state=view.renderFlight??={pending:0,submitted:0,skipped:0,failed:0};
  if(state.pending<2)return true;
  // Count only continuously observed stalls. A suspended tab or long pause
  // can leave a large gap between checks even with a healthy device.
  now??=performance.now();
  if(state.lastCheck==null||now-state.lastCheck>1000)state.blockedSince=now;
  state.lastCheck=now;
  if(now-state.blockedSince>=15000&&!view.graphicsFatal){
    reportRenderFailure(view,new Error('The WebGPU queue stopped completing frames.'));
  }
  state.skipped++;return false;
}

export function submittedFrame(view){
  const queue=view.renderer?.backend?.device?.queue;
  if(!view.renderer?.backend?.isWebGPUBackend||!queue?.onSubmittedWorkDone)return;
  const state=view.renderFlight??={pending:0,submitted:0,skipped:0,failed:0};
  state.lastCheck=null;state.pending++;state.submitted++;
  let completion;try{completion=queue.onSubmittedWorkDone();}catch{state.pending--;state.failed++;return;}
  Promise.resolve(completion).then(()=>{state.pending--;},()=>{state.pending--;state.failed++;});
}
