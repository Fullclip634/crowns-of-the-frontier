import {AGES,BUILDINGS} from './data.js';
import {wallBuildCost} from './fortified-walls.js';
import {gatePlacementPlan} from './gate-conversion.js';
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
  clear(){this.start=null;this.end=null;this.panning=false;this.corner=false;this.cornerPinned=false;this.axisFirst='x';this.version=(this.version||0)+1;}
  point(point){if(!finite(point)||this.panning)return false;if(!this.start)this.start=copy(point);this.end=copy(point);this.version++;return true;}
  drag(from,to,corner=this.cornerPinned){if(!finite(from)||!finite(to)||this.panning)return false;if(!this.start)this.start=copy(from);this.end=copy(to);this.corner=Boolean(corner||this.cornerPinned);this.version++;return true;}
  togglePan(){this.panning=!this.panning;this.version++;return this.panning;}
  toggleCorner(){const next=!this.corner;this.cornerPinned=next;this.corner=next;this.version++;return this.corner;}
  flipCornerAxis(){this.axisFirst=this.axisFirst==='x'?'z':'x';this.version++;return this.axisFirst;}
}

// Touch and desktop gate placement draft: desktop hovers & single-clicks while
// touch previews first, allows live rotation/panning, and confirms via Place gate.
export class GatePlacement{
  constructor(){this.clear();}
  clear(){this.point=null;this.angle=0;this.touchPreview=false;this.placed=false;this.version=(this.version||0)+1;}
  preview(point,touch=false){if(!finite(point))return false;this.point=copy(point);if(touch)this.touchPreview=true;this.version++;return true;}
  rotate(){this.angle=(this.angle+Math.PI/4)%Math.PI;this.version++;return this.angle;}
  markPlaced(){this.placed=true;this.point=null;this.touchPreview=false;this.version++;}
}

export function gatePlacementPreview(sim,draft,workerIds=[],owner=0){
  const deg=Math.round(((draft.angle%Math.PI)+Math.PI)%Math.PI*180/Math.PI)%180;
  const ageReady=sim.players[owner].age>=BUILDINGS.gate.age;
  if(!draft.point){
    return {point:null,x:0,z:0,valid:false,affordable:true,canBuild:false,snapped:false,sections:[],outer:[],cost:null,angle:draft.angle,angleDeg:deg,layout:undefined,gateSnap:null,hasWorkers:true,ageReady};
  }
  const plan=gatePlacementPlan(sim,draft.point.x,draft.point.z,owner);
  const workers=workerIds.map(id=>sim.get(id)).filter(unit=>unit?.type==='villager'&&unit.owner===owner&&unit.hp>0&&!unit.embarked);
  const affordable=sim.canAfford(plan.cost,owner);
  const snapped=Boolean(plan.sections?.length);
  const angle=snapped?(plan.angle||0):draft.angle;
  const angleDeg=Math.round(((angle%Math.PI)+Math.PI)%Math.PI*180/Math.PI)%180;
  const canBuild=Boolean(plan.valid&&affordable&&workers.length>0&&ageReady);
  const layout=!snapped&&draft.angle!==0?{angle:draft.angle}:undefined;
  return {point:copy(draft.point),x:plan.x,z:plan.z,valid:plan.valid,affordable,canBuild,snapped,sections:plan.sections,outer:plan.outer,cost:plan.cost,angle,angleDeg,layout,gateSnap:plan,hasWorkers:workers.length>0,ageReady};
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

function planForwardLegFromPivot(sim,pivot,draftEnd,walls,owner,visible,pivotWall=null){
  const endWall=fortificationAt(walls,draftEnd);
  const resolvedEndWall=endWall&&endWall.id!==pivotWall?.id?endWall:null;
  const endSupport=resolvedEndWall?null:supportAt(sim,draftEnd,owner,visible);
  const endContact=endSupport&&supportContact(endSupport,pivot);
  const from=copy(pivot),end=copy(endContact||resolvedEndWall||draftEnd);
  const anchored=Boolean(resolvedEndWall||endSupport);
  const exactPoints=anchored?wallLinePoints(from,end,true):[];
  const clearance=2*BUILDINGS.wall.r-.3;
  const exactFits=exactPoints.length>0&&exactPoints.every((point,i)=>i===0||distance(point,exactPoints[i-1])>=clearance+1e-9);
  // Always skip index 0 because the corner pivot is already provided by leg 1.
  const points=(exactFits?exactPoints:wallLinePoints(from,end)).slice(1);
  return {points,from,end,existingStart:pivotWall,existingEnd:resolvedEndWall,anchorStart:null,anchorEnd:endSupport,exactFits,reverse:false};
}

export function wallPlacementPlan(sim,draft,workerIds,owner=0,requireVisibility=false){
  const panMessage='Drag to move the map. Choose Place wall to continue.';
  const empty={segments:[],count:0,cost:{},canBuild:false,message:draft.panning?panMessage:'Select a start, then an end, or drag a wall line.',from:null,to:null};
  if(!finite(draft.start)||!finite(draft.end)||[draft.start,draft.end].some(p=>Math.abs(p.x)>sim.halfWorld||Math.abs(p.z)>sim.halfWorld))return empty;
  const visible=point=>requireVisibility?sim.canSee(owner,point):owner!==0||sim.isVisible(point.x,point.z);
  const walls=sim.entities.filter(entity=>entity.kind==='building'&&entity.hp>0&&entity.owner===owner&&['wall','gate'].includes(entity.type));
  const axisFirst=draft.axisFirst==='z'?'z':'x';
  const useCorner=Boolean(draft.corner)&&Math.abs(draft.end.x-draft.start.x)>=2.2&&Math.abs(draft.end.z-draft.start.z)>=2.2;
  const rawCornerTurn=useCorner?wallCornerTurnPoint(draft.start,draft.end,axisFirst):null;
  const leg1Raw=planSingleWallRun(sim,draft.start,rawCornerTurn||draft.end,walls,owner,visible);

  const legs=[];
  let cornerTurn=rawCornerTurn;
  if(useCorner){
    // Orient leg 1 continuously from start -> corner so the actual corner wall
    // always becomes the pivot for leg 2 and receives the corner marker.
    const leg1=leg1Raw.reverse?{
      points:leg1Raw.points.slice().reverse(),
      from:leg1Raw.end,
      end:leg1Raw.from,
      existingStart:leg1Raw.existingEnd,
      existingEnd:leg1Raw.existingStart,
      anchorStart:leg1Raw.anchorEnd,
      anchorEnd:leg1Raw.anchorStart,
      exactFits:leg1Raw.exactFits,
      reverse:false,
    }:leg1Raw;
    const leg1Angle=-Math.atan2(leg1.end.z-leg1.from.z,leg1.end.x-leg1.from.x);
    const pivotWall=leg1.existingEnd||null;
    const pivot=pivotWall?copy(pivotWall):leg1.points.length?copy(leg1.points[leg1.points.length-1]):copy(rawCornerTurn);
    cornerTurn=pivot;
    const markLastAsCorner=!pivotWall&&leg1.points.length>0;
    legs.push({leg:leg1,angle:leg1Angle,cornerIndex:markLastAsCorner?leg1.points.length-1:-1});

    const endAnchored=Boolean(fortificationAt(walls,draft.end)||supportAt(sim,draft.end,owner,visible));
    const leg2Target=endAnchored?copy(draft.end):(axisFirst==='z'?{x:draft.end.x,z:pivot.z}:{x:pivot.x,z:draft.end.z});
    const leg2=planForwardLegFromPivot(sim,pivot,leg2Target,walls,owner,visible,pivotWall);
    const leg2Angle=-Math.atan2(leg2.end.z-leg2.from.z,leg2.end.x-leg2.from.x);
    legs.push({leg:leg2,angle:leg2Angle,cornerIndex:-1});
  }else{
    const leg1Angle=-Math.atan2(leg1Raw.end.z-leg1Raw.from.z,leg1Raw.end.x-leg1Raw.from.x);
    legs.push({leg:leg1Raw,angle:leg1Angle,cornerIndex:-1});
  }

  const costEach=sim.cost(wallBuildCost(sim,owner,'wall'),owner,'building'),budget={...sim.players[owner].resources},cost={},segments=[];
  let blocked=0,unaffordable=0,reused=0,count=0,buildTo=null;
  for(const {leg,angle,cornerIndex}of legs){
    const pts=leg.points,legLen=pts.length;
    let legBuildTo=null;
    for(let index=0;index<legLen;index++){
      const point=pts[index],isCorner=index===cornerIndex;
      const shown=visible(point),valid=shown&&sim.buildValid('wall',point.x,point.z,owner);
      if(!valid&&shown&&fortificationAt(walls,point)){
        if(index>=legLen-2&&leg.existingEnd&&leg.existingEnd.id!==leg.existingStart?.id&&legBuildTo&&distance(point,leg.existingEnd)<1.8&&distance(legBuildTo,leg.existingEnd)<=3.35)break;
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
      legBuildTo=copy(point);
      buildTo=legBuildTo;
    }
  }
  const workers=workerIds.map(id=>sim.get(id)).filter(unit=>unit?.type==='villager'&&unit.owner===owner&&unit.hp>0&&!unit.embarked);
  const ageReady=sim.players[owner].age>=BUILDINGS.wall.age,canBuild=count>0&&workers.length>0&&ageReady&&!draft.panning;
  const skipped=[blocked&&`${blocked} blocked`,unaffordable&&`${unaffordable} insufficient resources`,reused&&`${reused} already built`].filter(Boolean);
  const attachment=!useCorner&&leg1Raw.anchorStart?.type==='wood'&&leg1Raw.anchorEnd?.type==='wood'&&leg1Raw.exactFits?' Joined to both trees.':'';
  const message=draft.panning?panMessage:!workers.length?'Select a villager to build these walls.':!ageReady?`Advance to the ${AGES[BUILDINGS.wall.age]} to build walls.`
    :skipped.length?`${count?`${count} ${count===1?'section':'sections'} ready. `:''}${skipped.join(' · ')}.`:!count?'Choose another end point to extend the wall.':`${count} ${count===1?'section':'sections'} ready.${attachment}${useCorner?' (L-turn)':''}`;
  return {segments,count,cost,canBuild,message,from:legs[0].leg.from,to:useCorner?buildTo:(leg1Raw.exactFits?leg1Raw.end:buildTo),angle:legs[0].angle,reverse:leg1Raw.reverse,blocked,unaffordable,reused,start:copy(draft.start),end:copy(draft.end),corner:useCorner,cornerTurn,axisFirst};
}
