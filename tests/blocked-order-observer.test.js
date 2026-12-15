import test from 'node:test';
import assert from 'node:assert/strict';
import {BlockedOrderObserver} from '../scripts/blocked-order-observer.mjs';

test('blocked-order reporting distinguishes displacement, removal, boarding and incomplete observation',()=>{
  const observer=new BlockedOrderObserver();
  const units=Array.from({length:5},(_,id)=>({id,x:2,z:5}));
  const sim={time:30,get:id=>units[id]};
  for(const unit of units)observer.record(unit,unit.id===4?25:0);
  units[0].x+=2;
  units[1]=null;
  units[2].embarked=7;
  units[3].z+=1.9;
  observer.sample(sim);
  assert.deepEqual(observer.report(),{moved:1,removed:1,embarked:1,stationary:0,incomplete:2});
  sim.time=60;
  observer.sample(sim);
  assert.deepEqual(observer.report(),{moved:1,removed:1,embarked:1,stationary:1,incomplete:1});
});

test('a repeated block starts its own observation window without erasing an earlier one',()=>{
  const observer=new BlockedOrderObserver(),unit={id:7,x:0,z:0,order:{type:'move',x:5,z:18}};
  observer.record(unit,0);
  unit.order.x=12;
  observer.record(unit,35);
  unit.order=null;
  observer.sample({time:60,get:()=>unit});
  assert.equal(observer.stationaryExamples[0].after.action,'idle');
  assert.deepEqual(observer.stationaryExamples[0].destination,[5,18]);
  unit.z=-3;
  observer.sample({time:61,get:()=>unit});
  assert.deepEqual(observer.report(),{moved:1,removed:0,embarked:0,stationary:1,incomplete:0});
});
