import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {Matrix4,Scene,Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {UNITS} from '../src/data.js';
import {Simulation} from '../src/simulation.js';
import {UnitActions} from '../src/unit-actions.js';
import {bindWorkerToolJoints} from '../src/worker-tool-rig.js';
import {animatePart} from '../src/world-polish.js';
import {attackFlight} from '../src/battle-effects.js';
import {weaponAnchor,recordWeaponStrike,separateSiegePayload,siegePayloadPart,recordSiegeRelease} from '../src/weapon-presentation.js';
import {registerJadeHeroesArtwork,clearJadeHeroesArtwork} from '../src/jade-heroes-art.js';
import {registerTacticalDepthArtwork,clearTacticalDepthArtwork} from '../src/tactical-depth-art.js';
import {releaseDelay} from '../src/combat-timing.js';
import {playOffensiveHeroSkill,recordHeroCast,activeHeroCast} from '../src/hero-skill-visuals.js';
import {combatPerspective} from '../server/combat-perspective.js';

async function catalogue(name){
  const bytes=await fs.readFile(new URL(`../src/assets3d/frontier-${name}.glb`,import.meta.url));
  const {scene}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const templates=new Map();
  scene.traverse(node=>{if(node.userData.assetKey)templates.set(node.userData.assetKey,node);});
  return {scene,templates};
}

test('all reviewed melee models keep their weapon grip through a forward hit and recovery',async()=>{
  const [base,jade,imperial]=await Promise.all(['low','jade-heroes','imperial-wildlife'].map(catalogue));
  const models=new Map([...base.templates,...jade.templates,...imperial.templates]);
  const cases={villager:'villager',scout:'scout',outrider:'outrider',spearman:'spearman',swordsman:'swordsman',
    sentinel:'sentinel',knight:'knight',king:'king',hero_alder:'hero_alder',hero_sun:'hero_sun',
    hero_raven:'hero_raven',hero_iron:'hero_iron',hero_jade:'hero_jade',ram:'ram'};
  const root=new Matrix4(),target={kind:'unit',type:'swordsman',x:0,z:1.58,r:.65};
  for(const [type,model] of Object.entries(cases)){
    const entity={type,kind:'unit',id:1,x:0,z:0,cooldown:UNITS[type].cooldown||1.2};
    const figure=models.get(`unit:${model}`).clone(true);
    if(type==='villager')assert.ok(bindWorkerToolJoints(figure)>0);
    const anchor=weaponAnchor(figure,type);
    assert.ok(anchor,`missing ${type} weapon anchor`);
    const view={clock:1,entityHeight:()=>0};
    const before=anchor.point.clone().applyMatrix4(animatePart(view,anchor,entity,root));
    const victim=type==='ram'?{kind:'building',type:'wall',x:0,z:1.87,r:1.5}:target;
    assert.equal(recordWeaponStrike(view,entity,victim,anchor,root),true);
    const hit=anchor.point.clone().applyMatrix4(animatePart(view,anchor,entity,root));
    assert.ok(hit.z>.3&&hit.toArray().every(Number.isFinite),`${type} weapon reaches forward: ${hit.toArray()}`);
    if(type==='ram')assert.ok(Math.abs(hit.z-(victim.z-.725))<.06,'the ram retracts from a nearby wall face');
    else assert.ok(hit.distanceTo(new Vector3(0,1.45,.93))<before.distanceTo(new Vector3(0,1.45,.93)),`${type} moves toward the target`);
    view.clock+=.35;
    assert.ok(anchor.point.clone().applyMatrix4(animatePart(view,anchor,entity,root)).distanceTo(before)<1e-6);
  }
  for(const [type,model] of [['spearman','halberdier'],['swordsman','champion'],['knight','paladin']]){
    assert.ok(weaponAnchor(models.get(`unit:${model}`),type),`missing upgraded ${type} weapon anchor`);
  }
});

test('siege flight uses the posed boulder and hides only the loaded payload after release',async()=>{
  const [tactical,jade]=await Promise.all(['tactical-depth','jade-heroes'].map(catalogue));
  registerTacticalDepthArtwork(tactical.scene);
  registerJadeHeroesArtwork(jade.scene);
  try{
    for(const [type,assets] of [['catapult',tactical],['trebuchet',jade]]){
      const template=assets.templates.get(`unit:${type}`),part=siegePayloadPart(template);
      const entity={kind:'unit',type,id:1,owner:0,x:0,z:0,heading:0,cooldown:UNITS[type].cooldown-releaseDelay({type})};
      const target={kind:'building',type:'keep',x:0,z:12};
      const view={clock:1,entityHeight:()=>0};
      part.geometry.computeBoundingBox();
      const expected=part.geometry.boundingBox.getCenter(new Vector3()).applyMatrix4(part.matrixWorld)
        .applyMatrix4(animatePart(view,part,entity,new Matrix4()));
      const event={entity,pendingImpact:true,aimX:0,aimZ:12,releasedAt:1,flightDuration:.7};
      assert.ok(attackFlight(view,entity,target,0,event).from.distanceTo(expected)<1e-6);
      const clone=template.clone(true);
      separateSiegePayload(clone);
      const released=siegePayloadPart(clone);
      assert.equal(part.userData.motion.siegePayload,undefined);
      recordSiegeRelease(view,event);
      assert.ok(animatePart(view,released,entity,new Matrix4()).getMaxScaleOnAxis()<.001);
      assert.ok(animatePart(view,part,entity,new Matrix4()).getMaxScaleOnAxis()>.99);
      view.clock+=.7;
      assert.ok(animatePart(view,released,entity,new Matrix4()).getMaxScaleOnAxis()>.99);
    }
  }finally{clearTacticalDepthArtwork();clearJadeHeroesArtwork();}
});

test('conversion uses its own casting pose and stops when the channel ends',()=>{
  const sim=new Simulation({mode:'sandbox',map:'highlands',seed:77});
  const healer=sim.addUnit('monk',0,0,0),target=sim.addUnit('swordsman',1,0,3);
  const actions=new UnitActions();
  healer.order={type:'convert',target:target.id};
  sim.tickUnit(healer,.2);
  assert.equal(actions.update({sim},healer,.1).task,'convert');
  healer.order=null;
  sim.tickUnit(healer,.1);
  assert.equal(actions.update({sim},healer,.1).active,false);
});

test('offensive ability effects use distinct cues and disclose only visible targets',()=>{
  const targets=[{id:1,kind:'unit',owner:1,type:'swordsman',x:2,z:1},{id:2,kind:'unit',owner:1,type:'swordsman',x:10,z:1}];
  const hero={id:3,kind:'unit',owner:0,type:'hero_sun'};
  const base={type:'hero-skill',entity:hero,x:0,z:0,offensive:true,visualTargets:targets,radius:14};
  const sim={canSee:(_side,target)=>target.x<3,isVisible:x=>x<3};
  assert.deepEqual(combatPerspective(sim,0,base).visualTargets,[targets[0]]);
  assert.deepEqual(combatPerspective(sim,0,base,{observer:true}).visualTargets,targets);
  for(const [skill,kind] of [['arrowstorm','arrow'],['fireworkbarrage','fireball'],['whirlwind','slash'],['earthshaker',null]]){
    const calls=[];
    const view={clock:1,sim,scene:new Scene(),fx:[],settings:{quality:'low'},groundHeight:()=>0,entityHeight:()=>0,
      sparks:()=>calls.push('spark'),heroShockwave:()=>calls.push('quake'),crater:()=>{},burst:()=>{}};
    const event={...base,skillId:skill};
    recordHeroCast(view,event);
    assert.equal(activeHeroCast(view,hero).skill,skill);
    playOffensiveHeroSkill(view,event);
    if(kind==='slash')assert.equal(view.fx.filter(effect=>effect.kind===kind).length,2);
    else if(kind)assert.equal(view.fx.filter(effect=>effect.kind===kind).length,1);
    else assert.ok(calls.includes('quake'));
    view.flightEffects?.dispose();
  }
});
