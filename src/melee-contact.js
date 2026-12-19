import {UNITS} from './data.js';
import {GATE_ARCH_HALF_WIDTH} from './gate-behavior.js';
import {GATE_ARCH_RULES_VERSION,FORTIFICATIONS_RULES_VERSION} from './replay.js';
import {constructionHalfSize} from './construction-contact.js';
import {wallConnections,wallSupportConnections,wallTreeConnections} from './walls.js';
import {wallTier} from './fortified-walls.js';

const wallCache=new WeakMap();
const workGridCache=new WeakMap();
const FORT_BUCKET=8;

function addToSpatialBucket(buckets,minX,maxX,minZ,maxZ,item){
  const bx0=Math.floor(minX/FORT_BUCKET),bx1=Math.floor(maxX/FORT_BUCKET);
  const bz0=Math.floor(minZ/FORT_BUCKET),bz1=Math.floor(maxZ/FORT_BUCKET);
  for(let bx=bx0;bx<=bx1;bx++){
    let col=buckets.get(bx);
    if(!col){col=new Map();buckets.set(bx,col);}
    for(let bz=bz0;bz<=bz1;bz++){
      let list=col.get(bz);
      if(!list){list=[];col.set(bz,list);}
      list.push(item);
    }
  }
}

function fortificationCache(sim){
  let cache=wallCache.get(sim);
  if(!cache||cache.entities!==sim.entities||cache.revision!==sim.revision){
    const walls=sim.entities.filter(e=>e.hp>0&&e.kind==='building'&&['wall','gate'].includes(e.type));
    const links=walls.length?[...wallConnections(sim.entities),...wallTreeConnections(sim.entities),...wallSupportConnections(sim.entities)]:[];
    let wallBuckets=null,linkBuckets=null,gateBuckets=null;
    const gateOwners=new Set(),gatePaths=new Map();
    if(walls.length){
      wallBuckets=new Map();
      for(const w of walls){
        const pad=w.type==='gate'?3.6:2.4;
        addToSpatialBucket(wallBuckets,w.x-pad,w.x+pad,w.z-pad,w.z+pad,w);
        if(w.type==='gate'&&!(sim.simulationRules<GATE_ARCH_RULES_VERSION)){
          gateOwners.add(w.owner);
          gateBuckets??=new Map();
          addToSpatialBucket(gateBuckets,w.x-pad,w.x+pad,w.z-pad,w.z+pad,w);
        }
      }
      if(links.length){
        linkBuckets=new Map();
        for(const link of links){
          const a=link.collisionStart,b=link.collisionEnd;
          addToSpatialBucket(linkBuckets,Math.min(a.x,b.x)-1.6,Math.max(a.x,b.x)+1.6,Math.min(a.z,b.z)-1.6,Math.max(a.z,b.z)+1.6,link);
        }
      }
    }
    cache={entities:sim.entities,revision:sim.revision,walls,links,wallBuckets,linkBuckets,gateBuckets,gateOwners,gatePaths,nearby:new WeakMap()};
    wallCache.set(sim,cache);
  }
  return cache;
}

function wallsNear(sim,target){
  const cache=fortificationCache(sim);
  if(cache.nearby.has(target))return cache.nearby.get(target);
  const radius=target.r+12;
  const result={walls:cache.walls.filter(e=>e!==target&&Math.hypot(e.x-target.x,e.z-target.z)<radius),links:cache.links.filter(link=>Math.hypot(link.a.x-target.x,link.a.z-target.z)<radius||Math.hypot(link.b.x-target.x,link.b.z-target.z)<radius)};cache.nearby.set(target,result);return result;
}
function pointSegmentDistance(p,a,b){const dx=b.x-a.x,dz=b.z-a.z,squared=dx*dx+dz*dz,t=squared?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/squared)):0;return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);}
function segmentDistance(a,b,c,d){
  const cross=(p,q,r)=>(q.x-p.x)*(r.z-p.z)-(q.z-p.z)*(r.x-p.x),ab1=cross(a,b,c),ab2=cross(a,b,d),cd1=cross(c,d,a),cd2=cross(c,d,b);
  if(((ab1<=0&&ab2>=0)||(ab1>=0&&ab2<=0))&&((cd1<=0&&cd2>=0)||(cd1>=0&&cd2<=0))&&Math.max(Math.min(a.x,b.x),Math.min(c.x,d.x))<=Math.min(Math.max(a.x,b.x),Math.max(c.x,d.x))&&Math.max(Math.min(a.z,b.z),Math.min(c.z,d.z))<=Math.min(Math.max(a.z,b.z),Math.max(c.z,d.z)))return 0;
  return Math.min(pointSegmentDistance(a,c,d),pointSegmentDistance(b,c,d),pointSegmentDistance(c,a,b),pointSegmentDistance(d,a,b));
}

// Contact is measured against the visible building footprint, including the
// narrower wall and gate bodies, rather than a generous center-to-center radius.
export function meleeFootprint(target,sim=null){
  if(target.type==='wall'){
    if(sim&&!(sim.simulationRules<FORTIFICATIONS_RULES_VERSION)){
      const tier=wallTier(sim,target);
      return {x:1.425,z:tier==='palisade'?.48:tier==='fortified'?.86:.75};
    }
    return {x:1.425,z:.725};
  }
  if(target.type==='gate'){
    if(sim&&!(sim.simulationRules<FORTIFICATIONS_RULES_VERSION)){
      const tier=wallTier(sim,target);
      return {x:tier==='fortified'?2.90:tier==='palisade'?2.94:2.82,z:tier==='fortified'?.98:tier==='palisade'?.80:.88};
    }
    return {x:2.76,z:.85};
  }
  const half=constructionHalfSize(target);return {x:half,z:half};
}
function local(point,target){const angle=target.wallAngle||0,c=Math.cos(angle),s=Math.sin(angle),dx=point.x-target.x,dz=point.z-target.z;return {x:c*dx-s*dz,z:s*dx+c*dz,c,s};}
export function meleeBuildingAttack(unit,target){const def=UNITS[unit.type];return unit.kind==='unit'&&target.kind==='building'&&!!def?.damage&&!def.naval&&def.range<=5;}
export function meleeMinClearance(unit){return Math.max(.48,(unit.r||.65)*.78);}
export function meleeReach(unit){const def=UNITS[unit.type];return Math.max((unit.r||.65)+.15,Math.min(unit.type==='ram'?2.1:1.65,Math.max(1.2,(def?.range||2)*.65)));}
export function meleeSurfaceDistance(unit,target,sim=null){
  const p=local(unit,target),half=meleeFootprint(target,sim),x=Math.abs(p.x)-half.x,z=Math.abs(p.z)-half.z;
  return Math.hypot(Math.max(0,x),Math.max(0,z))+Math.min(0,Math.max(x,z));
}
export function buildingClearanceStep(sim,unit,fromX,fromZ,nx,nz){
  const def=UNITS[unit.type];
  if(!def||def.naval)return {x:nx,z:nz};
  const minGap=meleeMinClearance(unit);
  let x=nx,z=nz;
  const check=b=>{
    if(b.hp<=0||b.kind!=='building'||b.type==='farm'||(b.type==='gate'&&!b.locked&&sim.allied(unit.owner,b.owner)))return;
    const dx=x-b.x,dz=z-b.z,reach=(b.r||3)+minGap+2.2;
    if(dx*dx+dz*dz>reach*reach)return;
    const nextGap=meleeSurfaceDistance({x,z},b,sim);
    if(nextGap>=minGap)return;
    const curGap=meleeSurfaceDistance({x:fromX,z:fromZ},b,sim);
    if(nextGap>=curGap-1e-4)return;
    const p=local({x,z},b),half=meleeFootprint(b,sim);
    const cx=Math.max(-half.x,Math.min(half.x,p.x)),cz=Math.max(-half.z,Math.min(half.z,p.z));
    let ox=p.x-cx,oz=p.z-cz,len=Math.hypot(ox,oz);
    if(len<1e-5){
      const px=half.x-Math.abs(p.x),pz=half.z-Math.abs(p.z);
      if(px<=pz){ox=p.x>=0?1:-1;oz=0;}else{ox=0;oz=p.z>=0?1:-1;}
      len=1;
    }
    const push=Math.min(minGap,Math.max(0,curGap))-nextGap;
    if(push>0){
      const lnx=ox/len*push,lnz=oz/len*push;
      x+=p.c*lnx+p.s*lnz;
      z+=-p.s*lnx+p.c*lnz;
    }
  };
  if(sim.entityBuckets){
    const range=(sim.maxEntityRadius||8)+minGap+3;
    const minBx=Math.floor((x-range)/8),maxBx=Math.floor((x+range)/8);
    const minBz=Math.floor((z-range)/8),maxBz=Math.floor((z+range)/8);
    for(let bx=minBx;bx<=maxBx;bx++){
      const col=sim.entityBuckets.get(bx);if(!col)continue;
      for(let bz=minBz;bz<=maxBz;bz++){
        const bucket=col.get(bz);if(!bucket)continue;
        for(const b of bucket)check(b);
      }
    }
  }else{
    for(const b of sim.entities)check(b);
  }
  return {x,z};
}
export function meleeHeading(unit,target,sim=null){
  const p=local(unit,target),half=meleeFootprint(target,sim),x=Math.max(-half.x,Math.min(half.x,p.x)),z=Math.max(-half.z,Math.min(half.z,p.z));
  return Math.atan2(target.x+p.c*x+p.s*z-unit.x,target.z-p.s*x+p.c*z-unit.z);
}
export function meleePositions(unit,target,sim=null){
  const p=local(unit,target),half=meleeFootprint(target,sim),offset=Math.min(meleeReach(unit)-.08,Math.max(1.08,(unit.r||.65)+.25)),points=[];
  for(let face=0;face<4;face++){
    const horizontal=face<2,limit=Math.max(.1,(horizontal?half.z:half.x)-.2),nearest=Math.max(-limit,Math.min(limit,horizontal?p.z:p.x));
    for(const along of [nearest,0,-limit,limit]){
      const normal=(face===0||face===2?1:-1)*((horizontal?half.x:half.z)+offset),x=horizontal?normal:along,z=horizontal?along:normal;
      if(points.some(point=>Math.hypot(point.lx-x,point.lz-z)<.05))continue;
      points.push({x:target.x+p.c*x+p.s*z,z:target.z-p.s*x+p.c*z,lx:x,lz:z});
    }
  }return points;
}
export function meleeSegmentClear(from,to,target,margin=0,sim=null){
  const half=meleeFootprint(target,sim);
  return localBoxClear(local(from,target),local(to,target),-half.x-margin,half.x+margin,half.z+margin);
}

function localBoxClear(a,b,minX,maxX,depth){
  let enter=0,exit=1;
  for(const [origin,delta,min,max]of [[a.x,b.x-a.x,minX,maxX],[a.z,b.z-a.z,-depth,depth]]){
    if(Math.abs(delta)<1e-9){if(origin<=min||origin>=max)return true;continue;}
    const first=(min-origin)/delta,second=(max-origin)/delta;enter=Math.max(enter,Math.min(first,second));exit=Math.min(exit,Math.max(first,second));if(enter>exit)return true;
  }
  return exit<0||enter>1;
}

function alliedGateClear(from,to,gate,sim=null){
  const half=meleeFootprint(gate,sim),a=local(from,gate),b=local(to,gate);
  const slabs=gate.progress<1||gate.locked?[[-half.x,half.x]]:[[-half.x,-GATE_ARCH_HALF_WIDTH],[GATE_ARCH_HALF_WIDTH,half.x]];
  for(const [min,max] of slabs){
    if(localBoxClear(a,b,min,max,half.z))continue;
    // A gate can be built over a unit or loaded with a unit inside its old
    // footprint. Let that unit leave by the nearest face.
    if(a.x>min&&a.x<max&&Math.abs(a.z)<half.z){
      const gaps=[a.x-min,max-a.x,a.z+half.z,half.z-a.z];
      const nearest=Math.min(...gaps);
      if((gaps[0]===nearest&&b.x<a.x)||(gaps[1]===nearest&&b.x>a.x)||
         (gaps[2]===nearest&&b.z<a.z)||(gaps[3]===nearest&&b.z>a.z))continue;
    }
    return false;
  }
  return true;
}

export function alliedGatePathClearance(sim,owner){
  const {gateBuckets,gateOwners,gatePaths}=fortificationCache(sim);
  if(!gateBuckets)return null;
  if(gatePaths.has(owner))return gatePaths.get(owner);
  const clear=[...gateOwners].some(gateOwner=>sim.allied(owner,gateOwner))?(from,to)=>{
    const minX=Math.floor(Math.min(from.x,to.x)/FORT_BUCKET),maxX=Math.floor(Math.max(from.x,to.x)/FORT_BUCKET);
    const minZ=Math.floor(Math.min(from.z,to.z)/FORT_BUCKET),maxZ=Math.floor(Math.max(from.z,to.z)/FORT_BUCKET);
    for(let x=minX;x<=maxX;x++){
      const col=gateBuckets.get(x);if(!col)continue;
      for(let z=minZ;z<=maxZ;z++){
        const bucket=col.get(z);if(!bucket)continue;
        for(const gate of bucket)if(gate.hp>0&&sim.allied(owner,gate.owner)&&!alliedGateClear(from,to,gate,sim))return false;
      }
    }
    return true;
  }:null;
  gatePaths.set(owner,clear);
  return clear;
}

function linkCollisionRadius(sim,link){
  if(!sim||sim.simulationRules<FORTIFICATIONS_RULES_VERSION)return .85;
  const wall=link.a.type==='wall'?link.a:link.b.type==='wall'?link.b:link.a;
  return wallTier(sim,wall)==='palisade'?.60:.85;
}

// Near a connected wall, a coarse two-unit cell can be marked blocked even
// though the attack point is outside the masonry. Check the actual swept body
// against neighboring walls and joints before opening that one cell.
export function meleeWorldSegmentClear(from,to,target,margin,sim,unit){
  if(!meleeSegmentClear(from,to,target,margin,sim))return false;
  if(target.type!=='wall'&&target.type!=='gate')return true;
  const nearby=wallsNear(sim,target);
  for(const wall of nearby.walls)if(wall.type==='gate'&&!wall.locked&&sim.allied(unit.owner,wall.owner)?!(sim.simulationRules<GATE_ARCH_RULES_VERSION)&&!alliedGateClear(from,to,wall,sim):!meleeSegmentClear(from,to,wall,margin,sim))return false;
  for(const link of nearby.links){
    if(segmentDistance(from,to,link.collisionStart,link.collisionEnd)<linkCollisionRadius(sim,link)+margin)return false;
  }
  return true;
}

export function meleeWorkGrid(sim,unit,target,grid,point){
  const cell=sim.cell(point.x,point.z),index=cell.z*sim.gridSize+cell.x;if(!grid[index])return grid;
  if(!['wall','gate'].includes(target.type)||sim.grids.landBase.data[index]||!meleeWorldSegmentClear(point,point,target,unit.r+.05,sim,unit))return null;
  const x=cell.x*2-sim.halfWorld+1,z=cell.z*2-sim.halfWorld+1;
  if(sim.entities.some(e=>e!==target&&e.hp>0&&e.kind==='building'&&!['wall','gate','farm'].includes(e.type)&&Math.hypot(e.x-x,e.z-z)<e.r+.9))return null;
  let cache=workGridCache.get(grid);if(!cache){cache=new Map();workGridCache.set(grid,cache);}if(cache.has(index))return cache.get(index);
  const copy=grid.slice();copy[index]=0;copy.bridgeClearance=grid.bridgeClearance;copy.navigationKey=(grid.navigationKey||'')+':melee:'+target.id+':'+index;cache.set(index,copy);
  while(cache.size>16)cache.delete(cache.keys().next().value);return copy;
}

// Hard swept-segment barrier against walls, hostile gates, and wall joints.
// Guarantees crowd pushes, meleeWorkGrid cells, and blocked-cell escapes can
// never let an enemy unit cross through an intact wall or hostile gatehouse,
// while leaving completed allied gate archways open for friendly traffic.
export function fortificationStepClear(sim,unit,fromX,fromZ,toX,toZ){
  const cache=fortificationCache(sim);
  if(!cache.wallBuckets)return true;
  const from={x:fromX,z:fromZ},to={x:toX,z:toZ};
  const minBx=Math.floor(Math.min(fromX,toX)/FORT_BUCKET),maxBx=Math.floor(Math.max(fromX,toX)/FORT_BUCKET);
  const minBz=Math.floor(Math.min(fromZ,toZ)/FORT_BUCKET),maxBz=Math.floor(Math.max(fromZ,toZ)/FORT_BUCKET);
  const margin=Math.min(.42,meleeMinClearance(unit)*.85);
  for(let bx=minBx;bx<=maxBx;bx++){
    const col=cache.wallBuckets.get(bx);if(!col)continue;
    for(let bz=minBz;bz<=maxBz;bz++){
      const bucket=col.get(bz);if(!bucket)continue;
      for(let i=0;i<bucket.length;i++){
        const b=bucket[i];
        if(b.hp<=0)continue;
        if(b.type==='gate'&&!b.locked&&sim.allied(unit.owner,b.owner)){
          if(cache.gateBuckets&&!alliedGateClear(from,to,b,sim))return false;
          continue;
        }
        if(meleeSegmentClear(from,to,b,margin,sim))continue;
        const curGap=meleeSurfaceDistance(from,b,sim),nextGap=meleeSurfaceDistance(to,b,sim);
        if(curGap<margin&&nextGap>curGap+1e-4&&meleeSegmentClear(from,to,b,0,sim))continue;
        return false;
      }
    }
  }
  if(cache.linkBuckets){
    for(let bx=minBx;bx<=maxBx;bx++){
      const col=cache.linkBuckets.get(bx);if(!col)continue;
      for(let bz=minBz;bz<=maxBz;bz++){
        const bucket=col.get(bz);if(!bucket)continue;
        for(let i=0;i<bucket.length;i++){
          const link=bucket[i];
          if(link.a.hp<=0||link.b.hp<=0)continue;
          const alliedGate=(link.a.type==='gate'&&!link.a.locked&&sim.allied(unit.owner,link.a.owner))||(link.b.type==='gate'&&!link.b.locked&&sim.allied(unit.owner,link.b.owner));
          const radius=alliedGate?.68:.86;
          const segDist=segmentDistance(from,to,link.collisionStart,link.collisionEnd);
          if(segDist>=radius)continue;
          const fromDist=pointSegmentDistance(from,link.collisionStart,link.collisionEnd);
          const toDist=pointSegmentDistance(to,link.collisionStart,link.collisionEnd);
          if(fromDist<radius&&toDist>fromDist+1e-4&&segDist>=.25)continue;
          return false;
        }
      }
    }
  }
  return true;
}

// Slide crowded ground units smoothly along the exterior face of walls and
// hostile gates using the starting side's outward normal, preventing crowd
// separation from pushing attackers across the wall/gate centerline.
export function clampFortificationStep(sim,unit,fromX,fromZ,nx,nz){
  const cache=fortificationCache(sim);
  if(!cache.wallBuckets)return {x:nx,z:nz};
  const margin=Math.min(.42,meleeMinClearance(unit)*.85);
  let x=nx,z=nz;
  const minBx=Math.floor(Math.min(fromX,x)/FORT_BUCKET),maxBx=Math.floor(Math.max(fromX,x)/FORT_BUCKET);
  const minBz=Math.floor(Math.min(fromZ,z)/FORT_BUCKET),maxBz=Math.floor(Math.max(fromZ,z)/FORT_BUCKET);
  const from={x:fromX,z:fromZ};
  for(let bx=minBx;bx<=maxBx;bx++){
    const col=cache.wallBuckets.get(bx);if(!col)continue;
    for(let bz=minBz;bz<=maxBz;bz++){
      const bucket=col.get(bz);if(!bucket)continue;
      for(let i=0;i<bucket.length;i++){
        const b=bucket[i];
        if(b.hp<=0||(b.type==='gate'&&!b.locked&&sim.allied(unit.owner,b.owner)))continue;
        const to={x,z};
        const crossed=!meleeSegmentClear(from,to,b,0,sim);
        const nextGap=meleeSurfaceDistance(to,b,sim);
        if(!crossed&&nextGap>=margin)continue;
        const curGap=meleeSurfaceDistance(from,b,sim);
        if(!crossed&&nextGap>=curGap-1e-4)continue;
        const pf=local(from,b),pt=local(to,b),half=meleeFootprint(b,sim);
        const cx=Math.max(-half.x,Math.min(half.x,pf.x)),cz=Math.max(-half.z,Math.min(half.z,pf.z));
        let ox=pf.x-cx,oz=pf.z-cz,len=Math.hypot(ox,oz);
        if(len<1e-5){
          if(half.x-Math.abs(pf.x)<=half.z-Math.abs(pf.z)){ox=pf.x>=0?1:-1;oz=0;}else{ox=0;oz=pf.z>=0?1:-1;}
          len=1;
        }
        const nxL=ox/len,nzL=oz/len;
        const signed=(pt.x-cx)*nxL+(pt.z-cz)*nzL;
        const targetDist=Math.min(margin,Math.max(.05,curGap));
        if(signed<targetDist){
          const push=targetDist-signed;
          x+=(pf.c*nxL+pf.s*nzL)*push;
          z+=(-pf.s*nxL+pf.c*nzL)*push;
        }
      }
    }
  }
  return {x,z};
}
