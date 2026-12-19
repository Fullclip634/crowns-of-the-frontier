import {AGES,BUILDINGS} from './data.js';
import {wallBuildCost} from './fortified-walls.js';
import {wallLinePoints,wallSupport} from './walls.js';

const finite=point=>point&&Number.isFinite(point.x)&&Number.isFinite(point.z);
const copy=point=>({x:point.x,z:point.z});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

function fortificationAt(walls,point){
  let closest=null,best=Infinity;
  for(const wall of walls){
    const dx=wall.x-point.x,dz=wall.z-point.z,d=dx*dx+dz*dz,r=wall.type==='gate'?wall.r+.5:1.8;
    if(d<r*r&&(d<best||d===best&&wall.id<closest.id)){closest=wall;best=d;}
  }
  return closest;
}
function supportAt(sim,point,owner,visible){
  return sim.entities.filter(entity=>wallSupport(entity,sim,owner)&&distance(entity,point)<=entity.r+1.1&&visible(entity))
    .sort((a,b)=>distance(a,point)-distance(b,point)||a.id-b.id)[0];
}
function supportContact(support,toward){
  const d=distance(support,toward);
  if(d<1e-8)return null;
  const offset=support.r+(support.type==='wood'?1.325:BUILDINGS.wall.r+.85);
  return {x:support.x+(toward.x-support.x)/d*offset,z:support.z+(toward.z-support.z)/d*offset};
}

export function wallPointerPoint(view,x,y){
  const target=view.pick(x,y);
  if(target?.hp>0&&(target.kind==='building'&&target.type!=='farm'&&(target.owner===0||view.sim?.allied(0,target.owner))||target.kind==='resource'&&!target.water&&['wood','stone','gold'].includes(target.type)))return copy(target);
  return view.groundPoint(x,y);
}

// A draft never spends resources or issues an order. Tap endpoints or drag;
// construction happens only through the separate Build action.
export class WallPlacement{
  constructor(){this.clear();}
  clear(){this.start=null;this.end=null;this.panning=false;this.corner=false;this.axisFirst='x';this.version=(this.version||0)+1;}
  point(point){if(!finite(point)||this.panning)return false;if(!this.start)this.start=copy(point);this.end=copy(point);this.version++;return true;}
  drag(from,to,corner=this.corner){if(!finite(from)||!finite(to)||this.panning)return false;if(!this.start)this.start=copy(from);this.end=copy(to);this.corner=Boolean(corner);this.version++;return true;}
  togglePan(){this.panning=!this.panning;this.version++;return this.panning;}
  toggleCorner(){this.corner=!this.corner;this.version++;return this.corner;}
  flipCornerAxis(){this.axisFirst=this.axisFirst==='x'?'z':'x';this.version++;return this.axisFirst;}
}

export function wallCornerTurnPoint(from,to,axisFirst='x'){
  return axisFirst==='z'?{x:from.x,z:to.z}:{x:to.x,z:from.z};
}

function planSingleWallRun(sim,draftStart,draftEnd,walls,owner,visible,exactStart=null){
  const startWall=exactStart||fortificationAt(walls,draftStart),endWall=fortificationAt(walls,draftEnd);
  const startSupport=startWall?null:supportAt(sim,draftStart,owner,visible),endSupport=endWall?null:supportAt(sim,draftEnd,owner,visible);
  const reverse=!startSupport&&(!!endSupport||!startWall&&!!endWall);
  const existingStart=reverse?endWall:startWall,existingEnd=reverse?startWall:endWall;
  const anchorStart=reverse?endSupport:startSupport,anchorEnd=reverse?startSupport:endSupport;
  const rawStart=existingStart||(reverse?draftEnd:draftStart),rawEnd=existingEnd||(reverse?draftStart:draftEnd);
  const startContact=anchorStart&&supportContact(anchorStart,rawEnd),endContact=anchorEnd&&supportContact(anchorEnd,rawStart);
  const from=copy(startContact||rawStart),end=copy(endContact||rawEnd);
  const anchored=!!anchorStart&&!!(anchorEnd||existingEnd),usableDirection=!anchorStart||startContact&&anchorStart.id!==anchorEnd?.id;
  const exactPoints=anchored&&usableDirection?wallLinePoints(from,end,true):[];
  const clearance=2*BUILDINGS.wall.r-.3;
  const exactFits=exactPoints.length>0&&exactPoints.every((point,i)=>i===0||distance(point,exactPoints[i-1])>=clearance+1e-9);
  const points=(usableDirection?(exactFits?exactPoints:wallLinePoints(from,end)):[]).slice(existingStart?1:0);
  return {points,from,end,existingStart,existingEnd,anchorStart,anchorEnd,exactFits,reverse};
}

export function wallPlacementPlan(sim,draft,workerIds,owner=0,requireVisibility=false){
  const panMessage='Drag to move the map. Choose Place wall to continue.';
  const empty={segments:[],count:0,cost:{},canBuild:false,message:draft.panning?panMessage:'Select a start, then an end, or drag a wall line.',from:null,to:null};
  if(!finite(draft.start)||!finite(draft.end)||[draft.start,draft.end].some(p=>Math.abs(p.x)>sim.halfWorld||Math.abs(p.z)>sim.halfWorld))return empty;
  const visible=point=>requireVisibility?sim.canSee(owner,point):owner!==0||sim.isVisible(point.x,point.z);
  const walls=sim.entities.filter(entity=>entity.kind==='building'&&entity.hp>0&&entity.owner===owner&&['wall','gate'].includes(entity.type));
  const useCorner=Boolean(draft.corner)&&Math.abs(draft.end.x-draft.start.x)>=2.2&&Math.abs(draft.end.z-draft.start.z)>=2.2;
  const cornerTurn=useCorner?wallCornerTurnPoint(draft.start,draft.end,draft.axisFirst||'x'):null;
  const leg1=planSingleWallRun(sim,draft.start,cornerTurn||draft.end,walls,owner,visible);
  const leg2=cornerTurn?planSingleWallRun(sim,cornerTurn,draft.end,walls,owner,visible):null;
  const legEntries=[];
  const leg1Angle=-Math.atan2(leg1.end.z-leg1.from.z,leg1.end.x-leg1.from.x);
  const leg2Angle=leg2?-Math.atan2(leg2.end.z-leg2.from.z,leg2.end.x-leg2.from.x):leg1Angle;
  for(const [i,p]of leg1.points.entries())legEntries.push({point:p,leg:leg1,index:i,length:leg1.points.length,angle:leg1Angle,isCorner:false});
  if(leg2){
    if(legEntries.length)legEntries[legEntries.length-1].isCorner=true;
    for(const [i,p]of leg2.points.entries()){
      if(i===0&&legEntries.length&&distance(p,legEntries[legEntries.length-1].point)<1.6)continue;
      legEntries.push({point:p,leg:leg2,index:i,length:leg2.points.length,angle:leg2Angle,isCorner:false});
    }
  }
  const costEach=sim.cost(wallBuildCost(sim,owner,'wall'),owner,'building'),budget={...sim.players[owner].resources},cost={},segments=[];
  let blocked=0,unaffordable=0,reused=0,count=0,buildTo=null;
  for(let k=0;k<legEntries.length;k++){
    const {point,leg,index,length:legLen,angle,isCorner}=legEntries[k];
    const shown=visible(point),valid=shown&&sim.buildValid('wall',point.x,point.z,owner);
    if(!valid&&shown&&fortificationAt(walls,point)){
      if(index>=legLen-2&&leg.existingEnd&&leg.existingEnd.id!==leg.existingStart?.id&&buildTo&&distance(point,leg.existingEnd)<1.8&&distance(buildTo,leg.existingEnd)<=3.35)break;
      reused++;
      segments.push({...point,existing:true,angle,isCorner});
      continue;
    }
    const affordable=valid&&Object.entries(costEach).every(([resource,amount])=>(budget[resource]||0)>=amount);
    if(affordable){
      for(const [resource,amount]of Object.entries(costEach)){cost[resource]=(cost[resource]||0)+amount;budget[resource]-=amount;}
      count++;
    }
    if(!valid)blocked++;
    else if(!affordable)unaffordable++;
    const supports=[];
    if(valid&&index===0&&leg.anchorStart&&leg.anchorStart.type!=='wood')supports.push(leg.anchorStart.id);
    if(valid&&index===legLen-1&&leg.anchorEnd&&leg.anchorEnd.type!=='wood'&&distance(point,leg.end)<.4)supports.push(leg.anchorEnd.id);
    segments.push({...point,valid,affordable,supports,angle,isCorner});
    buildTo=copy(point);
  }
  const workers=workerIds.map(id=>sim.get(id)).filter(unit=>unit?.type==='villager'&&unit.owner===owner&&unit.hp>0&&!unit.embarked);
  const ageReady=sim.players[owner].age>=BUILDINGS.wall.age,canBuild=count>0&&workers.length>0&&ageReady&&!draft.panning;
  const skipped=[blocked&&`${blocked} blocked`,unaffordable&&`${unaffordable} insufficient resources`,reused&&`${reused} already built`].filter(Boolean);
  const attachment=!useCorner&&leg1.anchorStart?.type==='wood'&&leg1.anchorEnd?.type==='wood'&&leg1.exactFits?' Joined to both trees.':'';
  const message=draft.panning?panMessage:!workers.length?'Select a villager to build these walls.':!ageReady?`Advance to the ${AGES[BUILDINGS.wall.age]} to build walls.`
    :skipped.length?`${count?`${count} ${count===1?'section':'sections'} ready. `:''}${skipped.join(' · ')}.`:!count?'Choose another end point to extend the wall.':`${count} ${count===1?'section':'sections'} ready.${attachment}${useCorner?' (L-turn)':''}`;
  return {segments,count,cost,canBuild,message,from:leg1.from,to:useCorner?buildTo:(leg1.exactFits?leg1.end:buildTo),angle:leg1Angle,reverse:leg1.reverse,blocked,unaffordable,reused,start:copy(draft.start),end:copy(draft.end),corner:useCorner,cornerTurn,axisFirst:draft.axisFirst||'x'};
}
