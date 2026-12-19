import {SpatialBuckets} from './spatial-buckets.js';

// Placement uses static objects, not the unit index captured at tick start:
// another commander may have placed a new foundation during this same tick.
const indices=new WeakMap();
function addObstacle(index,entity){
  if(entity.kind!=='building'&&entity.kind!=='resource')return;
  index.buckets.add(entity);index.radius=Math.max(index.radius,entity.r||0);
}

export function recordPlacementAppend(sim,entity,previousRevision){
  const index=indices.get(sim);
  if(!index||index.entities!==sim.entities||index.length!==sim.entities.length-1||index.revision!==previousRevision)return;
  addObstacle(index,entity);index.length=sim.entities.length;index.revision=sim.revision;
}

function obstacleIndex(sim){
  let index=indices.get(sim);
  if(!index){index={buckets:new SpatialBuckets(8)};indices.set(sim,index);}
  if(index.entities!==sim.entities||index.length!==sim.entities.length||index.revision!==sim.revision){
    index.buckets.reset();index.radius=0;
    for(const entity of sim.entities)addObstacle(index,entity);
    index.entities=sim.entities;index.length=sim.entities.length;index.revision=sim.revision;
  }
  return index;
}

export function placementCollision(sim,type,x,z,radius,ignored){
  x=Number(x);z=Number(z);
  const index=obstacleIndex(sim),reach=radius+index.radius+.8,columns=index.buckets.columns;
  const lowX=Math.floor((x-reach)/8),highX=Math.floor((x+reach)/8),lowZ=Math.floor((z-reach)/8),highZ=Math.floor((z+reach)/8);
  for(let bx=lowX;bx<=highX;bx++){
    const column=columns.get(bx);if(!column)continue;
    for(let bz=lowZ;bz<=highZ;bz++)for(const entity of column.get(bz)||[]){
      if(entity.hp<=0||ignored?.has(entity.id)||entity.kind==='resource'&&(entity.water||!['wood','gold','stone'].includes(entity.type)))continue;
      const clearance=type==='wall'&&entity.kind==='resource'&&entity.type==='wood'?entity.r+.8:entity.r+radius+(type==='wall'&&entity.type==='wall'?-.3:.8);
      const dx=entity.x-x,dz=entity.z-z;if(Math.sqrt(dx*dx+dz*dz)<clearance)return true;
    }
  }
  return false;
}

// Reject placing wall or gate foundations directly onto living hostile land
// units (including siege engines) so players cannot trap armies inside masonry.
export function wallBlockedByHostileUnits(sim,type,x,z,radius,owner=0){
  if(type!=='wall'&&type!=='gate')return false;
  const check=unit=>{
    if(!unit||unit.hp<=0||unit.kind!=='unit'||unit.embarked||unit.wildlife||unit.owner<0)return false;
    if(typeof sim.hostile==='function'?!sim.hostile(owner,unit.owner):unit.owner===owner)return false;
    if(sim.unitDefinition?.(unit)?.naval)return false;
    const min=radius+(unit.r||.65)+.15;
    const dx=unit.x-x,dz=unit.z-z;
    return dx*dx+dz*dz<min*min;
  };
  if(sim.unitBuckets?.size){
    const reach=radius+2.5,bx0=Math.floor((x-reach)/4),bx1=Math.floor((x+reach)/4),bz0=Math.floor((z-reach)/4),bz1=Math.floor((z+reach)/4);
    for(let bx=bx0;bx<=bx1;bx++){
      const col=sim.unitBuckets.get(bx);if(!col)continue;
      for(let bz=bz0;bz<=bz1;bz++){
        const bucket=col.get(bz);if(!bucket)continue;
        for(let i=0;i<bucket.length;i++)if(check(bucket[i]))return true;
      }
    }
    return false;
  }
  const units=typeof sim.candidatesFor==='function'?sim.candidatesFor('unit'):sim.entities;
  for(let i=0;i<units.length;i++)if(check(units[i]))return true;
  return false;
}
