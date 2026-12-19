import {unitNavigationGrid,constructionNavigationGrid,clearSegment} from './navigation.js';
import {constructionPositions,constructionSegmentClear} from './construction-contact.js';
import {meleePositions,meleeWorldSegmentClear,meleeWorkGrid} from './melee-contact.js';

// Local saves retain route reservations, never the large navigation grids
// or references to live entities. Multiplayer observations omit this data.
const approaches=new WeakMap();
const meleeApproaches=new WeakMap();

export function saveApproaches(sim){
  if(sim.options.multiplayer)return undefined;
  const rows=[];
  for(const unit of sim.candidatesFor('unit')){
    if(unit.hp<=0)continue;
    for(const cache of [approaches,meleeApproaches]){
      const state=cache.get(unit);
      if(!state)continue;
      const {key,point,entry,retryAt,final}=state;
      rows.push({id:unit.id,melee:cache===meleeApproaches,key,point:point&&{...point},entry:entry&&{...entry},retryAt,final});
    }
  }
  return rows.length?rows:undefined;
}

export function restoreApproaches(sim,rows){
  if(sim.options.multiplayer||!Array.isArray(rows))return;
  const valid=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)&&Math.max(Math.abs(p.x),Math.abs(p.z))<=sim.halfWorld;
  for(const row of rows){
    const unit=sim.get(row?.id);
    if(unit?.kind!=='unit'||typeof row.key!=='string'||!Number.isFinite(row.retryAt))continue;
    if((row.point!==null||row.entry!==null)&&(!valid(row.point)||!valid(row.entry)))continue;
    const cache=row.melee?meleeApproaches:approaches;
    cache.set(unit,{key:row.key,point:row.point&&{...row.point},entry:row.entry&&{...row.entry},retryAt:row.retryAt,final:row.final===true});
  }
}

export function approachConstruction(sim,worker,target,dt){
  return approach(sim,worker,target,dt,approaches,constructionPositions,constructionSegmentClear);
}
export function approachMelee(sim,unit,target,dt){
  return approach(sim,unit,target,dt,meleeApproaches,meleePositions,meleeWorldSegmentClear,meleeWorkGrid);
}

function approach(sim,worker,target,dt,cache,positions,segmentClear,resolveGrid=null){
  let approach=cache.get(worker);
  const key=[target.id,target.x,target.z,target.r,target.wallAngle||0,sim.revision].join(':');
  if(approach?.key===key&&approach.point&&!approach.grid){
    const grid=constructionNavigationGrid(sim,target,worker.owner);
    approach.grid=resolveGrid?resolveGrid(sim,worker,target,grid,approach.point):grid;
    if(!approach.grid)approach=null;
  }
  if(!approach||approach.key!==key||sim.time>=approach.retryAt&&(!approach.point||worker.stuckTime>1.8)){
    const grid=unitNavigationGrid(sim,worker),workGrid=constructionNavigationGrid(sim,target,worker.owner),limit=sim.halfWorld-3;
    // Preserve entity order for tie breaks. Most units are too far away to
    // affect the work face, so reject them before the exact distance test.
    const others=[],candidates=[],reach=target.r+8;
    for(const e of sim.candidatesFor('unit')){
      if(e===worker||e.hp<=0||e.embarked)continue;
      const dx=e.x-target.x,dz=e.z-target.z;
      if(Math.abs(dx)>=reach||Math.abs(dz)>=reach)continue;
      if(Math.hypot(dx,dz)<reach)others.push(e);
    }
    for(const point of positions(worker,target,sim)){
      if(Math.abs(point.x)>limit||Math.abs(point.z)>limit)continue;
      const cell=sim.cell(point.x,point.z),id=cell.z*sim.gridSize+cell.x;if(workGrid[id]&&!resolveGrid)continue;
      let cost=Math.hypot(point.x-worker.x,point.z-worker.z);
      for(const other of others){const gap=(worker.r+other.r)*.9+.2,distance=Math.hypot(point.x-other.x,point.z-other.z);if(distance<gap)cost+=(gap-distance)*18;
        const reserved=cache.get(other)?.point;if(reserved&&Math.hypot(point.x-reserved.x,point.z-reserved.z)<gap)cost+=8;
      }
      candidates.push({point,cost});
    }
    candidates.sort((a,b)=>a.cost-b.cost);let point=null,entry=null;
    for(const candidate of candidates){
      const candidateGrid=resolveGrid?resolveGrid(sim,worker,target,workGrid,candidate.point):workGrid;if(!candidateGrid)continue;
      if(Math.hypot(worker.x-candidate.point.x,worker.z-candidate.point.z)<=3&&segmentClear(worker,candidate.point,target,worker.r+.05,sim,worker)&&clearSegment(sim,candidateGrid,worker,candidate.point)){point=candidate.point;entry={x:worker.x,z:worker.z};approach={grid:candidateGrid};break;}
      const route=sim.pathTo(worker,candidate.point);if(worker.pathStatus!=='ready')continue;
      const last=route.at(-1)||worker,cell=sim.cell(candidate.point.x,candidate.point.z);
      if(!grid[cell.z*sim.gridSize+cell.x]){point=candidate.point;entry=point;approach={grid:candidateGrid};break;}
      if(segmentClear(last,candidate.point,target,worker.r+.05,sim,worker)&&clearSegment(sim,candidateGrid,last,candidate.point)){point=candidate.point;entry={x:last.x,z:last.z};approach={grid:candidateGrid};break;}
    }
    approach={key,point,entry,retryAt:sim.time+1.5,final:false,grid:approach?.grid||workGrid};cache.set(worker,approach);
    worker.path=[];worker.repath=0;
  }
  if(!approach.point){sim.blockedMovement(worker,dt);return false;}
  if(!approach.final&&Math.hypot(worker.x-approach.entry.x,worker.z-approach.entry.z)>.1)return sim.move(worker,approach.entry,dt,0,true);
  // The destination changes from the coarse entry to the exact work point.
  // Drop the previous path even though both points have no entity ID.
  if(!approach.final){approach.final=true;worker.path=[];worker.repath=0;}
  const grid=approach.grid||constructionNavigationGrid(sim,target,worker.owner),before={x:worker.x,z:worker.z,stuckTime:worker.stuckTime},moved=sim.move(worker,approach.point,dt,0,true,grid);
  if(!segmentClear(before,worker,target,worker.r+.05,sim,worker)){
    worker.x=before.x;worker.z=before.z;worker.stuckTime=before.stuckTime;worker.moving=false;sim.blockedMovement(worker,dt);return false;
  }
  return moved;
}
