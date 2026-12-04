import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {installCombatPresentation,combatTime} from '../src/combat-presentation.js';
import {installRealm3D} from '../src/realm-3d.js';
import {combatJointAngle} from '../src/combat-poses.js';
import {releaseDelay,projectileTargetHeight} from '../src/combat-timing.js';
import {attackFlight} from '../src/battle-effects.js';

test('bows draw before release, open after release and interpolate between simulation steps',()=>{
 const unit={type:'archer',kind:'unit',moving:false,order:{type:'attack',target:9}},joint={type:'forearm',side:1},interval=1.2,delay=releaseDelay(unit);
 const angle=age=>combatJointAngle({...unit,cooldown:interval-age},joint);
 assert.ok(angle(delay)<angle(0)-.5);assert.ok(angle(delay+.2)>angle(delay)+.5);
 const midway=combatJointAngle({...unit,cooldown:interval},joint,delay/2);assert.ok(midway<angle(0)&&midway>angle(delay));
 assert.equal(combatJointAngle({...unit,cooldown:interval,moving:true},joint),null);
});

test('authoritative flight and impact use the same building or artillery endpoint height',()=>{
 const view={entityHeight:e=>e.kind==='building'?4:2};
 for(const type of ['archer','catapult','warship'])for(const kind of ['unit','building']){
  const target={kind,type:kind==='unit'?'knight':'keep',x:10,z:10},source={kind:'unit',type,x:0,z:0,cooldown:3.4},siege=type!=='archer';
  const shot=attackFlight(view,source,target,0,{pendingImpact:true,flightDuration:.65,releasedAt:1,aimX:10,aimZ:10});
  assert.equal(shot.to.y,view.entityHeight(target)+projectileTargetHeight(target,siege));assert.equal(shot.impact,false);
 }
});

test('paused camera pans reveal in-flight meshes once without replaying or hiding their fixed age',()=>{
 class View{attach(sim){this.sim=sim;this.fx=[];}render(){}effect(event){this.fx.push({event});}}
 installCombatPresentation(View);const view=new View();view.target=new THREE.Vector3(500,0,0);view.zoom=44;view.angle=0;view.tilt=.6;view.camera=new THREE.PerspectiveCamera(45,1,.1,1000);view.camera.position.set(500,30,40);view.camera.lookAt(view.target);view.entityHeight=()=>0;
 const shot={id:1,stage:'flight',entity:{id:2,kind:'unit',type:'archer',owner:0,x:0,z:0},victim:{id:3,kind:'unit',type:'knight',owner:1,x:0,z:10},aim:{x:0,z:10},bonus:[],releasedAt:0,duration:.65,impactAt:.65};
 const sim={time:.2,options:{},projectiles:[shot]};view.attach(sim);view.render(0,false);assert.equal(view.fx.length,0);
 view.target.x=0;view.camera.position.x=0;view.camera.lookAt(view.target);view.render(0,false);assert.equal(view.fx.length,1);assert.equal(view.fx[0].event.flightAge,.2);
 view.render(0,false);view.target.x=1;view.render(0,false);assert.equal(view.fx.length,1,'seen shots stay deduplicated while panning');
 view.attach({...sim});view.render(0,false);assert.equal(view.fx.length,1,'scene recovery recreates the current flight once');
});

// combatTime is the clock the projectile visuals follow. It lets the renderer
// trail the simulation by up to 0.3 s for smoothness, without ever running ahead
// of the authoritative time or stalling behind it.

test('with no simulation the combat clock reads zero',()=>{
 assert.equal(combatTime({}),0);assert.equal(combatTime({sim:null}),0);
});

test('the combat clock normally follows the simulation',()=>{
 assert.equal(combatTime({sim:{time:12.5}}),12.5);
});

test('a render time up to 0.3s ahead of the simulation is honoured',()=>{
 assert.equal(combatTime({sim:{time:10},combatTime:10.2}),10.2);
 assert.equal(combatTime({sim:{time:10},combatTime:10.3}),10.3);
});

test('a render time beyond the window falls back to the simulation',()=>{
 assert.equal(combatTime({sim:{time:10},combatTime:10.4}),10);
 assert.equal(combatTime({sim:{time:10},combatTime:99}),10);
});

test('a render time behind the simulation is never used',()=>{
 assert.equal(combatTime({sim:{time:10},combatTime:9.9}),10);
});

test('a non-finite render time is ignored',()=>{
 assert.equal(combatTime({sim:{time:10},combatTime:NaN}),10);
 assert.equal(combatTime({sim:{time:10},combatTime:undefined}),10);
});

// The projectile-impact branch decides what a hit looks like: a splash on water,
// a fireball with a crater and camera shake, a stone burst for siege, a single
// spark for a flaming arrow, or an arrow left stuck in a building.

function impactView(){
 class View{
   attach(sim){this.sim=sim;this.fx=[];}
   render(){}
   effect(e){this.log.push(['passthrough',e.type]);}
   entityHeight(){return 0;}
   burst(x,z,color,size){this.log.push(['burst',x,z,color,size]);this.fx.push({object:{position:{y:0}}});}
   splash(x,z,s){this.log.push(['splash',x,z,s]);}
   sparks(x,y,z,c,n){this.log.push(['sparks',x,y,z,c,n]);}
   smoke(x,y,z,s){this.log.push(['smoke',x,y,z,s]);}
   crater(x,z,r){this.log.push(['crater',x,z,r]);this.fx.push({crater:true,object:{position:{y:0}}});}
   siegeShockwave(x,z,r,c){this.log.push(['shockwave',x,z,r,c]);this.fx.push({shockwave:true,object:{position:{y:0}}});}
   stuckArrow(x,y,z,dx,dy,dz){this.log.push(['stuck',x,y,z]);this.fx.push({stuckArrow:true,object:{position:{y:0}}});}
   addCameraShake(a,b,x,z){this.log.push(['shake',a,b]);}
 }
 installCombatPresentation(View);
 const view=new View();
 view.log=[];
 view.fx=[]; // attach() normally creates this; these tests drive effect() directly
 view.sim=null; // nothing is hidden, so every impact is witnessed
 view.target=new THREE.Vector3(0,0,0);
 view.zoom=44;view.angle=0;view.tilt=.6;
 view.camera=new THREE.PerspectiveCamera(45,1,.1,1000);
 view.camera.position.set(0,30,40);
 view.camera.lookAt(view.target);
 view.camera.updateMatrixWorld();
 return view;
}
const names=view=>view.log.map(e=>e[0]);

test('a plain arrow hit makes a small burst and no crater',()=>{
 const view=impactView();
 view.effect({type:'projectile-impact',target:{x:0,z:0,kind:'unit',owner:1},damage:5});
 assert.ok(names(view).includes('burst'),'an arrow hit should burst');
 assert.ok(!names(view).includes('crater'),'an arrow must not crater the ground');
 assert.ok(!names(view).includes('shake'),'an arrow must not shake the camera');
});

test('a hit on water splashes instead of bursting',()=>{
 const view=impactView();
 view.effect({type:'projectile-impact',target:{x:0,z:0,kind:'unit',owner:1,water:true},damage:5});
 assert.ok(names(view).includes('splash'),'water should splash');
 assert.ok(!names(view).includes('burst'),'a splash is not a dust burst');
});

test('a fireball leaves a crater, a shockwave and shakes the camera',()=>{
 const view=impactView();
 view.effect({type:'projectile-impact',fireball:true,target:{x:0,z:0,kind:'unit',owner:1},damage:40});
 const n=names(view);
 assert.ok(n.includes('crater'),'a fireball craters the ground');
 assert.ok(n.includes('shockwave'),'a fireball pushes a shockwave');
 assert.ok(n.includes('shake'),'a fireball shakes the camera');
 assert.ok(n.includes('smoke'),'a fireball leaves smoke');
});

test('a finishing siege impact on a building keeps its effects without camera shake',()=>{
 for(const fireball of [false,true]){
  const view=impactView();
  view.effect({type:'projectile-impact',siege:true,fireball,target:{x:0,z:0,kind:'building',owner:1,hp:0},damage:30});
  assert.ok(names(view).includes('shockwave'));
  assert.ok(!names(view).includes('shake'));
 }
});

test('a siege hit is smaller than a fireball but still shakes',()=>{
 const view=impactView();
 view.effect({type:'projectile-impact',siege:true,target:{x:0,z:0,kind:'unit',owner:1},damage:30});
 const n=names(view);
 assert.ok(n.includes('crater')&&n.includes('shockwave')&&n.includes('shake'));
 assert.ok(!n.includes('smoke'),'stone shot does not billow smoke like a fireball');
});

test('a flaming arrow only sparks',()=>{
 const view=impactView();
 view.effect({type:'projectile-impact',flaming:true,target:{x:0,z:0,kind:'unit',owner:1},damage:8});
 const n=names(view);
 assert.ok(n.includes('sparks'));
 assert.ok(!n.includes('crater'),'a flaming arrow is not artillery');
});

test('an arrow that hits a building stays in the wall',()=>{
 const view=impactView();
 view.effect({type:'projectile-impact',entity:{x:5,z:5},target:{x:0,z:0,kind:'building',owner:1},damage:4});
 assert.ok(names(view).includes('stuck'),'arrows should visibly stick into masonry');
});

test('a zero-damage hit still leaves an arrow in the ground',()=>{
 const view=impactView();
 view.effect({type:'projectile-impact',entity:{x:5,z:5},target:{x:0,z:0,kind:'unit',owner:1},damage:0});
 assert.ok(names(view).includes('stuck'),'a spent arrow should still be visible');
});

test('an event the combat layer does not handle is passed straight through',()=>{
 const view=impactView();
 view.effect({type:'attack',entity:{x:0,z:0},target:{x:1,z:1}});
 assert.deepEqual(view.log,[['passthrough','attack']],'ordinary events reach the base renderer unchanged');
});

test('explosive fire-lancer, bombard tower, and warship attacks resolve witnessed effects cleanly',()=>{
 class RealmView{
   attach(){}createNode(){}burst(){}effect(){}render(){}updateFog(){}
   groundHeight(){return 0;}entityHeight(){return 0;}
   sparks(...args){this.log.push(['sparks',...args]);}
   smoke(...args){this.log.push(['smoke',...args]);}
   addCameraShake(...args){this.log.push(['shake',...args]);}
 }
 installRealm3D(RealmView);
 const view=new RealmView();
 view.log=[];view.fx=[];view.foundationHeights=new Map();view.landscape={surfaceHeightAt:()=>0,walkableHeightAt:()=>0};view.scene=new THREE.Scene();view.settings={quality:'high'};
 view.sim=null;view.target=new THREE.Vector3(0,0,0);view.zoom=44;view.angle=0;view.tilt=.6;
 view.camera=new THREE.PerspectiveCamera(45,1,.1,1000);
 view.camera.position.set(0,30,40);view.camera.lookAt(view.target);view.camera.updateMatrixWorld();
 view.burst=(...args)=>{view.log.push(['burst',...args]);};

 view.effect({type:'attack',explosive:true,entity:{kind:'unit',type:'firelancer',owner:0,x:0,z:0},target:{kind:'unit',type:'spearman',owner:1,x:4,z:0}});
 assert.ok(names(view).includes('sparks')&&names(view).includes('burst'),'explosive fire-lancer attacks emit sparks and burst');

 for(const [kind,type]of [['building','bombard'],['unit','warship']]){
   view.log=[];
   view.effect({type:'attack',cannonball:true,entity:{kind,type,owner:0,x:0,z:0},target:{kind:'unit',type:'spearman',owner:1,x:8,z:0}});
   const n=names(view);
   assert.ok(n.includes('sparks')&&n.includes('smoke')&&n.includes('shake'),`${type} attacks emit muzzle flash, smoke, and camera shake`);
 }
 view.flightEffects?.dispose?.();
});
