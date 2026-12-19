import {blockWallConnections} from './walls.js';
import {BUILDINGS} from './data.js';
import {blockBridgeNavigation,bridgeNavigationGrid,bridgeStepClear,bridgePointClear,bridgeUnitClearance,BRIDGE_CLEARANCE} from './bridge-navigation.js';
import {alliedGatePathClearance,fortificationStepClear} from './melee-contact.js';
const MAX_BUILDING_RADIUS=Math.max(...Object.values(BUILDINGS).map(definition=>definition.r||0));
const constructionGrids=new WeakMap();

function collectContaining(entities,unit,result){
  for(const entity of entities){
    if(entity.kind!=='building'||entity.hp<=0||entity.type==='farm'||entity.type==='wall'||entity.type==='gate')continue;
    const dx=entity.x-unit.x,dz=entity.z-unit.z,radius=entity.r+.9;
    if(Math.abs(dx)>=radius||Math.abs(dz)>=radius)continue;
    if(Math.hypot(dx,dz)<radius)(result??=[]).push(entity);
  }
  return result;
}

function containingBuildings(sim,unit){
  // Most moves need no escape grid. Allocate only when a footprint overlaps.
  const buckets=sim.entityBuckets,cellSize=sim.entitySpatial?.cellSize||8,reach=MAX_BUILDING_RADIUS+.9;
  if(!buckets)return collectContaining(sim.candidatesFor?.('building')??sim.entities,unit,null);
  const minX=Math.floor((unit.x-reach)/cellSize),maxX=Math.floor((unit.x+reach)/cellSize);
  const minZ=Math.floor((unit.z-reach)/cellSize),maxZ=Math.floor((unit.z+reach)/cellSize);
  let result=null;
  for(let x=minX;x<=maxX;x++){
    const column=buckets.get(x);
    if(!column)continue;
    for(let z=minZ;z<=maxZ;z++){
      const cell=column.get(z);
      if(cell?.length)result=collectContaining(cell,unit,result);
    }
  }
  return result;
}

// A foundation can cover a unit already standing there. Let that unit leave
// the containing ordinary buildings, without opening them for other troops.
export function unitNavigationGrid(sim,unit,normalOverride=null){
  const naval=!!sim.unitDefinition(unit).naval,source=normalOverride||sim.grid(unit.owner,naval),size=sim.gridSize;
  if(naval)return source;const normal=bridgeNavigationGrid(sim,unit,source);
  const containing=containingBuildings(sim,unit);
  if(!containing)return normal;
  const key=`escape:${sim.players[unit.owner].team??unit.owner}:${containing.map(e=>e.id).join(',')}`,cache=normalOverride?null:(sim.unitEscapeGrids??=new Map());
  const stored=cache?.get(key);if(stored?.source===normal)return stored.data;
  const ignored=new Set(containing),buildings=sim.candidatesFor?.('building')??sim.entities;
  const others=buildings.filter(e=>!ignored.has(e)&&e.hp>0&&e.kind==='building'&&e.type!=='farm'&&!(e.type==='gate'&&!e.locked&&sim.allied(e.owner,unit.owner)));
  const data=normal.slice(),base=sim.grids.landBase.data;
  for(const building of containing){
    const a=sim.cell(building.x-building.r-.3,building.z-building.r-.3),b=sim.cell(building.x+building.r+.3,building.z+building.r+.3);
    for(let z=a.z;z<=b.z;z++)for(let x=a.x;x<=b.x;x++){
      const wx=x*2-sim.halfWorld+1,wz=z*2-sim.halfWorld+1,id=z*size+x;
      if(!normal[id]||Math.hypot(wx-building.x,wz-building.z)>=building.r+.9||base[id])continue;
      data[id]=others.some(e=>Math.hypot(wx-e.x,wz-e.z)<e.r+.9)?1:0;
    }
  }
  blockWallConnections(sim,data);blockBridgeNavigation(sim,data,bridgeUnitClearance(unit));data.bridgeClearance=normal.bridgeClearance;data.navigationKey=key;
  if(cache){cache.delete(key);cache.set(key,{source:normal,data});while(cache.size>16)cache.delete(cache.keys().next().value);}
  return data;
}

// Build a temporary movement grid for AI placement checks without modifying
// the live simulation revision or invalidating every unit's cached route.
export function buildingPlacementGrid(sim,type,x,z,owner){
  const definition=BUILDINGS[type],grid=sim.grid(owner).slice();if(!definition||type==='farm'||type==='gate')return grid;
  const size=sim.gridSize,a=sim.cell(x-definition.r-.3,z-definition.r-.3),b=sim.cell(x+definition.r+.3,z+definition.r+.3);
  for(let cz=a.z;cz<=b.z;cz++)for(let cx=a.x;cx<=b.x;cx++)if(Math.hypot(cx*2-sim.halfWorld+1-x,cz*2-sim.halfWorld+1-z)<definition.r+.9)grid[cz*size+cx]=1;
  return grid;
}

// The last, geometry-checked construction step may enter a cell whose centre
// is covered only by the target's coarse radius. Every other obstacle remains.
export function constructionNavigationGrid(sim,target,owner){
  const normal=sim.grid(owner);let cache=constructionGrids.get(target);if(!cache){cache=new WeakMap();constructionGrids.set(target,cache);}const stored=cache.get(normal);if(stored)return stored;
  const data=normal.slice(),base=sim.grids.landBase.data,size=sim.gridSize;
  const buildings=sim.candidatesFor?.('building')??sim.entities;
  const others=buildings.filter(e=>{
    if(e===target||e.hp<=0||e.kind!=='building'||e.type==='farm'||(e.type==='gate'&&!e.locked&&sim.allied(e.owner,owner)))return false;
    // Only overlapping clearance areas can block a cell inside the target.
    const reach=(target.r+.9)+(e.r+.9);
    return Math.abs(e.x-target.x)<=reach&&Math.abs(e.z-target.z)<=reach;
  });
  const a=sim.cell(target.x-target.r-2,target.z-target.r-2),b=sim.cell(target.x+target.r+2,target.z+target.r+2);
  for(let z=a.z;z<=b.z;z++)for(let x=a.x;x<=b.x;x++){
    const wx=x*2-sim.halfWorld+1,wz=z*2-sim.halfWorld+1,id=z*size+x;
    if(Math.hypot(wx-target.x,wz-target.z)>=target.r+.9)continue;
    data[id]=base[id]||others.some(e=>Math.hypot(wx-e.x,wz-e.z)<e.r+.9)?1:0;
  }
  blockWallConnections(sim,data);data.navigationKey='construction:'+target.id+':'+sim.revision;cache.set(normal,data);return data;
}

function crowdCosts(sim,unit){
  if((unit.stuckTime||0)<1.8)return null;
  const costs=new Map(),naval=!!sim.unitDefinition(unit).naval,nearby=[];
  if(sim.unitBuckets){const bx=Math.floor(unit.x/4),bz=Math.floor(unit.z/4);for(let x=bx-4;x<=bx+4;x++){const column=sim.unitBuckets.get(x);if(!column)continue;for(let z=bz-4;z<=bz+4;z++)for(const other of column.get(z)||[])nearby.push(other);}}
  else nearby.push(...sim.entities.filter(e=>e.kind==='unit'));
  for(const other of nearby){
    if(other===unit||other.hp<=0||other.embarked||!!sim.unitDefinition(other).naval!==naval||Math.hypot(other.x-unit.x,other.z-unit.z)>14)continue;
    const radius=(unit.r+other.r)*.8+.9,a=sim.cell(other.x-radius,other.z-radius),b=sim.cell(other.x+radius,other.z+radius);
    for(let z=a.z;z<=b.z;z++)for(let x=a.x;x<=b.x;x++){
      const distance=Math.hypot(x*2-sim.halfWorld+1-other.x,z*2-sim.halfWorld+1-other.z),id=z*sim.gridSize+x;
      if(distance<radius)costs.set(id,(costs.get(id)||0)+(radius-distance)*4);
    }
  }
  return costs.size?costs:null;
}

export class MinHeap {
  constructor(){this.ids=[];this.scores=[];this.size=0;}
  clear(){this.size=0;}
  get lowestScore(){return this.scores[0];}
  push(id,score){
    const {ids,scores}=this;
    let i=this.size++;
    while(i>0){
      const parent=(i-1)>>1;
      if(scores[parent]<=score)break;
      ids[i]=ids[parent];scores[i]=scores[parent];i=parent;
    }
    ids[i]=id;scores[i]=score;
  }
  pop(){
    if(!this.size)return null;
    const {ids,scores}=this,first=ids[0],size=--this.size;
    if(size){
      const last=ids[size],score=scores[size];let i=0;
      for(let child=i*2+1;child<size;child=i*2+1){
        if(child+1<size&&scores[child+1]<scores[child])child++;
        if(score<=scores[child])break;
        ids[i]=ids[child];scores[i]=scores[child];i=child;
      }
      ids[i]=last;scores[i]=score;
    }
    return first;
  }
}

// Visit every crossed cell, including both neighbors at a diagonal corner.
// A clear straight segment avoids running A* for open ground and short trips.
export function clearSegment(sim,grid,from,to){
  if(!grid.naval&&!bridgeStepClear(sim.options?.map,from.x,from.z,to.x,to.z,grid.bridgeClearance||BRIDGE_CLEARANCE))return false;
  const size=sim.gridSize,half=sim.halfWorld,start=sim.cell(from.x,from.z),end=sim.cell(to.x,to.z);
  let x=start.x,z=start.z;const dx=to.x-from.x,dz=to.z-from.z,sx=Math.sign(dx),sz=Math.sign(dz),tx=dx?2/Math.abs(dx):Infinity,tz=dz?2/Math.abs(dz):Infinity;
  let nextX=dx?((x+(sx>0?1:0))*2-half-from.x)/dx:Infinity,nextZ=dz?((z+(sz>0?1:0))*2-half-from.z)/dz:Infinity;
  const open=(xx,zz)=>xx>=0&&zz>=0&&xx<size&&zz<size&&!grid[zz*size+xx];if(!open(x,z))return false;
  for(let n=0;n<size*2+2;n++){
    if(x===end.x&&z===end.z)return true;
    if(Math.abs(nextX-nextZ)<1e-9){if(!open(x+sx,z)||!open(x,z+sz))return false;x+=sx;z+=sz;nextX+=tx;nextZ+=tz;}
    else if(nextX<nextZ){x+=sx;nextX+=tx;}else{z+=sz;nextZ+=tz;}
    if(!open(x,z))return false;
  }return false;
}

export function navigationRegions(sim,grid){
  if(grid.pathRegions)return grid.pathRegions;const size=sim.gridSize,labels=new Uint16Array(grid.length),queue=sim.regionQueue?.length===grid.length?sim.regionQueue:(sim.regionQueue=new Uint32Array(grid.length));let region=0;
  for(let first=0;first<grid.length;first++)if(!grid[first]&&!labels[first]){region++;let read=0,write=1;queue[0]=first;labels[first]=region;
    while(read<write){const id=queue[read++],x=id%size,z=Math.floor(id/size);let next;
      if(x>0){next=id-1;if(!grid[next]&&!labels[next]){labels[next]=region;queue[write++]=next;}}
      if(x<size-1){next=id+1;if(!grid[next]&&!labels[next]){labels[next]=region;queue[write++]=next;}}
      if(z>0){next=id-size;if(!grid[next]&&!labels[next]){labels[next]=region;queue[write++]=next;}}
      if(z<size-1){next=id+size;if(!grid[next]&&!labels[next]){labels[next]=region;queue[write++]=next;}}
    }
  }grid.pathRegions=labels;return labels;
}

function finishResourceApproach(sim,grid,unit,target,range,route){
  const resource=target.kind==='resource'&&['wood','gold','stone','food'].includes(target.type)&&!target.water,farm=target.kind==='building'&&target.type==='farm';
  if(!(resource||farm)||!(range>0)||unit.pathStatus!=='ready')return route;
  const last=route.at(-1)||unit,distance=Math.hypot(last.x-target.x,last.z-target.z);if(distance<=range+.000001||distance>range+1.5)return route;
  const point={x:target.x+(last.x-target.x)*range/distance,z:target.z+(last.z-target.z)*range/distance},limit=sim.halfWorld-3;
  // A coarse cell center can sit just outside tool reach. Finish within that
  // navigable space; never shorten the route through a resource or a wall.
  if(Math.abs(point.x)<=limit&&Math.abs(point.z)<=limit&&clearSegment(sim,grid,last,point)&&alliedGatePathClearance(sim,unit.owner)?.(last,point)!==false)route.push(point);return route;
}

export function findPath(sim,e,dest,range=0,normalOverride=null){
  const grid=unitNavigationGrid(sim,e,normalOverride),size=sim.gridSize||80,half=sim.halfWorld||80;
  const radius=bridgeUnitClearance(e),naval=!!sim.unitDefinition(e).naval,pointClear=point=>naval||bridgePointClear(sim.options?.map,point.x,point.z,radius);
  const gateClear=naval?null:alliedGatePathClearance(sim,e.owner);
  const accessible=(x,z,escape)=>naval||bridgePointClear(sim.options?.map,x,z,radius)&&
    (escape?bridgeStepClear(sim.options?.map,e.x,e.z,x,z,radius)&&fortificationStepClear(sim,e,e.x,e.z,x,z):(!gateClear||gateClear({x,z},{x,z})));
  const nearest=(cell,point,labels=null,region=0,escape=false)=>{if(!grid[cell.z*size+cell.x]&&(!labels||labels[cell.z*size+cell.x]===region)&&accessible(cell.x*2-half+1,cell.z*2-half+1,escape))return cell;let best=null,score=Infinity;
    for(let ring=1;ring<12;ring++){for(let z=Math.max(0,cell.z-ring);z<=Math.min(size-1,cell.z+ring);z++)for(let x=Math.max(0,cell.x-ring);x<=Math.min(size-1,cell.x+ring);x++)if(!grid[z*size+x]&&(!labels||labels[z*size+x]===region)){const wx=x*2-half+1,wz=z*2-half+1;if(!accessible(wx,wz,escape))continue;const n=Math.hypot(wx-point.x,wz-point.z)+Math.hypot(wx-e.x,wz-e.z)*.005;if(n<score){score=n;best={x,z};}}if(best&&score<ring*2)return best;}return best;};
  const cellPoint=id=>({x:id%size*2-half+1,z:Math.floor(id/size)*2-half+1});
  const requested=sim.cell(dest.x,dest.z),exact=!grid[requested.z*size+requested.x]&&pointClear(dest)&&(!gateClear||gateClear(dest,dest)),startCell=sim.cell(e.x,e.z),a=nearest(startCell,e,null,0,true);
  const area=range>0&&Number.isFinite(dest.r);
  let b=nearest(requested,dest);
  if(!a||!b&&!area){e.pathStatus='blocked';return[];}
  const traffic=crowdCosts(sim,e);
  const start=a.z*size+a.x;let end=b?b.z*size+b.x:-1;
  if(!area&&start===end&&(!gateClear||gateClear(e,exact?dest:cellPoint(start)))){e.pathStatus='ready';return finishResourceApproach(sim,grid,e,dest,range,[exact?{x:dest.x,z:dest.z}:{x:b.x*2-half+1,z:b.z*2-half+1}]);}
  if(!traffic&&exact&&(!gateClear||gateClear(e,dest))&&clearSegment(sim,grid,e,dest)){e.pathStatus='ready';return[{x:dest.x,z:dest.z}];}
  const labels=navigationRegions(sim,grid);let goals=null;
  // A mine, drop site or combat target can be approached from multiple sides.
  // Choose a reachable cell within working range instead of forcing every unit
  // through the same nearest cell. Crowd penalties remain soft traversal costs.
  if(area){goals=new Set();const low=sim.cell(dest.x-range,dest.z-range),high=sim.cell(dest.x+range,dest.z+range);
    for(let z=low.z;z<=high.z;z++)for(let x=low.x;x<=high.x;x++){const id=z*size+x,wx=x*2-half+1,wz=z*2-half+1;
      if(!grid[id]&&labels[id]===labels[start]&&Math.abs(wx)<=half-3&&Math.abs(wz)<=half-3&&Math.hypot(wx-dest.x,wz-dest.z)<=range)goals.add(id);
    }if(!goals.size)goals=null;
  }
  // A long-range attacker may reach a firing cell even if none of the cells
  // immediately around the target are navigable, as with coastal artillery.
  if(!goals&&!b){e.pathStatus='blocked';return[];}
  if(!goals&&start===end&&(!gateClear||gateClear(e,exact?dest:cellPoint(start)))){e.pathStatus='ready';return finishResourceApproach(sim,grid,e,dest,range,[exact?{x:dest.x,z:dest.z}:{x:b.x*2-half+1,z:b.z*2-half+1}]);}
  if(!goals&&labels[start]!==labels[end]){if(!exact)b=nearest(requested,dest,labels,labels[start]);if(exact||!b){e.pathStatus='blocked';return[];}end=b.z*size+b.x;}
  const scratch=sim.pathScratch?.size===size?sim.pathScratch:(sim.pathScratch={
    size,came:new Int32Array(size*size),cost:new Float32Array(size*size),
    marks:new Int32Array(size*size),estimate:new Float64Array(size*size),open:new MinHeap(),search:0,
  });
  const {came,cost,marks,estimate,open}=scratch;
  open.clear();
  // Signed marks identify the open and settled cells of this search. Most
  // routes visit a fraction of the battlefield, so leave other cells alone.
  if(scratch.search===0x7fffffff){marks.fill(0);scratch.search=0;}
  const search=++scratch.search,settled=-search;
  const h=goals?id=>Math.max(0,Math.hypot(id%size*2-half+1-dest.x,Math.floor(id/size)*2-half+1-dest.z)-range)/2:id=>Math.hypot(id%size-b.x,Math.floor(id/size)-b.z);
  came[start]=-1;cost[start]=0;marks[start]=search;
  let closest=start,closestH=h(start),found=-1,goalCost=Infinity,iterations=0;
  estimate[start]=closestH;open.push(start,closestH);
  const snappedStart=a.x!==startCell.x||a.z!==startCell.z;
  const visit=(current,id,step)=>{
    if(marks[id]===settled)return;
    const nextCost=cost[current]+step+(traffic?.get(id)||0);
    if(marks[id]===search&&nextCost>=cost[id])return;
    if(gateClear&&!gateClear(current===start&&!snappedStart?e:cellPoint(current),cellPoint(id)))return;
    if(marks[id]!==search)estimate[id]=h(id);
    marks[id]=search;cost[id]=nextCost;came[id]=current;
    open.push(id,nextCost+estimate[id]);
  };
  while(open.size&&iterations++<size*size*2){if(found>=0&&open.lowestScore>=goalCost)break;const current=open.pop();if(marks[current]===settled)continue;const remaining=estimate[current];if(remaining<closestH){closest=current;closestH=remaining;}
    if(goals?goals.has(current):current===end){const score=cost[current]+(goals&&current===start?traffic?.get(start)||0:0);if(score<goalCost){found=current;goalCost=score;}if(current!==start||!traffic?.get(start))break;}
    marks[current]=settled;
    const x=current%size,east=x+1<size&&!grid[current+1],west=x>0&&!grid[current-1];
    const south=current+size<grid.length&&!grid[current+size],north=current>=size&&!grid[current-size];
    // Reuse the four side checks at diagonal corners, retaining route tie order.
    if(east)visit(current,current+1,1);
    if(west)visit(current,current-1,1);
    if(south)visit(current,current+size,1);
    if(north)visit(current,current-size,1);
    if(east&&south&&!grid[current+size+1])visit(current,current+size+1,1.414);
    if(east&&north&&!grid[current-size+1])visit(current,current-size+1,1.414);
    if(west&&south&&!grid[current+size-1])visit(current,current+size-1,1.414);
    if(west&&north&&!grid[current-size-1])visit(current,current-size-1,1.414);
  }
  e.pathStatus=found<0?'blocked':'ready';const result=[];let id=found<0?closest:found;while(id!==start&&id>=0){result.push({x:id%size*2-half+1,z:Math.floor(id/size)*2-half+1});id=came[id];}result.reverse();if(found===start&&goals)result.push({x:a.x*2-half+1,z:a.z*2-half+1});if(found>=0&&exact&&!goals&&result.length){
    const previous=result.at(-2)||(snappedStart?cellPoint(start):e);
    if(!gateClear||gateClear(previous,dest))result[result.length-1]={x:dest.x,z:dest.z};
    else if(gateClear(result.at(-1),dest))result.push({x:dest.x,z:dest.z});
  }if(a.x!==startCell.x||a.z!==startCell.z)result.unshift({x:a.x*2-half+1,z:a.z*2-half+1});return finishResourceApproach(sim,grid,e,dest,range,result);
}
