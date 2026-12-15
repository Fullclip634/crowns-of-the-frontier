import {BlockedOrderObserver} from './blocked-order-observer.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {Simulation} from '../src/simulation.js';
import {battlePreset} from '../src/custom-battle.js';
const slots=battlePreset('4v4');for(const slot of slots)slot.difficulty='hard';
const sim=process.env.BENCH_RESUME?Simulation.restore(JSON.parse(fs.readFileSync(process.env.BENCH_RESUME,'utf8'))):new Simulation({mode:'custom',map:process.env.BENCH_MAP||'highlands',mapSize:'huge',seed:512,slots,resourceLevel:'standard',populationLimit:80});
// An AI controls the human slot only in this offline diagnostic, making it possible
// to observe a complete economy-to-siege match without synthetic damage or income.
sim.players[0].controller='ai';const seconds=Number(process.env.BENCH_SECONDS)||1200,samples=[],start=performance.now(),blocked={};let lastReport=0;
// Group stalls by unit and destination so repeated orders are distinguishable
// from independent traffic jams. Retain scalar samples, never live entities.
const stalls=new Map(),slowTicks=[];
const followUp=new BlockedOrderObserver();
const initialHeap=process.memoryUsage().heapUsed;
let peakSampledHeap=initialHeap;
sim.on(event=>{
  if(event.type!=='order-blocked')return;
  followUp.record(event.entity,sim.time);
  const {id,type,owner,x,z,order}=event.entity;
  const action=order?.type??'idle',target=order?.target??null;
  const key=JSON.stringify([owner,id,action,target,order?.x,order?.z]);
  const row=stalls.get(key)??{owner,id,type,action,target,destination:[order?.x,order?.z],first:sim.time,count:0};
  row.last=sim.time;
  row.position=[x,z];
  row.count++;
  stalls.set(key,row);
});
const support=[],projectiles={shots:0,garrisonArrows:0,impacts:0,siegeImpacts:0,primarySiegeMisses:0,maxPending:0};sim.on(event=>{if(event.type==='order-blocked')blocked[event.entity.owner]=(blocked[event.entity.owner]||0)+1;if(event.type==='ally-support')support.push({time:sim.time,owner:event.owner,ally:event.ally,count:event.count});if(event.type==='attack'&&event.pendingImpact){if(event.garrisonArrow)projectiles.garrisonArrows++;else projectiles.shots++;}if(event.type==='projectile-impact'){projectiles.impacts++;if(event.siege){projectiles.siegeImpacts++;if(!event.damage)projectiles.primarySiegeMisses++;}}});
const summary=()=>sim.players.map((p,owner)=>({owner,age:p.age,defeated:p.defeated,units:sim.population(owner),buildings:sim.owned(owner,'building').length,resources:Object.fromEntries(Object.entries(p.resources).map(([key,value])=>[key,Math.round(value)])),phase:sim.aiStates[owner]?.phase,stats:p.battleStats}));
while(sim.time<seconds&&!sim.ended){const before=performance.now();sim.tick(.1);const duration=performance.now()-before;
  samples.push(duration);
  followUp.sample(sim);
  if(duration>100)slowTicks.push({time:sim.time,duration,units:sim.candidatesFor('unit').length,revision:sim.revision});
  if(samples.length%100===0)peakSampledHeap=Math.max(peakSampledHeap,process.memoryUsage().heapUsed);
  for(const player of sim.players){
    for(const amount of Object.values(player.resources)){
      if(!Number.isFinite(amount)||amount<0)throw Error('Invalid treasury at '+sim.time);
    }
  }
  for(const unit of sim.candidatesFor('unit')){
    if(!Number.isFinite(unit.hp)||!Number.isFinite(unit.x)||!Number.isFinite(unit.z))throw Error('Invalid health or coordinates for unit '+unit.id+' at '+sim.time);
  }
  projectiles.maxPending=Math.max(projectiles.maxPending,sim.projectiles?.length||0);if(sim.time-lastReport>=60){lastReport=sim.time;console.log(JSON.stringify({time:Math.round(sim.time),elapsed:Math.round((performance.now()-start)/1000),ages:sim.players.map(p=>p.age),units:sim.players.map((p,i)=>sim.population(i)),dead:sim.players.filter(p=>p.defeated).length}));if(process.env.BENCH_SAVE)fs.writeFileSync(process.env.BENCH_SAVE,JSON.stringify(sim.serialize()));}}
samples.sort((a,b)=>a-b);const at=percent=>samples[Math.min(samples.length-1,Math.floor(samples.length*percent))];
const result={
  blockedOrderOutcomes60s:followUp.report(),
  stationaryExamples:followUp.stationaryExamples,
  heapBytes:{initialHeap,peakSampledHeap,finalHeap:process.memoryUsage().heapUsed},
  slowestOverBudget:slowTicks.sort((a,b)=>b.duration-a.duration).slice(0,20),
  mostFrequentStalls:[...stalls.values()].sort((a,b)=>b.count-a.count).slice(0,30),
  ticksOverBudget:samples.filter(ms=>ms>100).length,
  tickCount:samples.length,
  seed:sim.options.seed,map:sim.options.map,aiPace:sim.options.aiPace,simulatedSeconds:sim.time,ended:sim.ended,elapsedSeconds:(performance.now()-start)/1000,tickMilliseconds:{median:at(.5),p95:at(.95),p99:at(.99),max:samples.at(-1)},projectiles,firstOffensives:sim.players.map((p,owner)=>({owner,land:sim.aiStates[owner]?.firstAttackAt,naval:sim.aiStates[owner]?.navalFirstAttackAt})),support,blocked,kingdoms:summary()};
const output=process.env.BENCH_OUTPUT||`artifacts/battle-benchmark-${sim.options.map}.json`;fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
