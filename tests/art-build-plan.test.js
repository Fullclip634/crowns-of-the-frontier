import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {artBuildPlan} from '../scripts/blender/build-plan.mjs';
import {rebuildAtlasPlan,validateRebuiltCatalogue,REQUIRED_CATALOGUE_REVISIONS,PROMOTABLE_CATALOGUE_FILES} from '../scripts/blender/rebuild-atlas.mjs';

test('candidate and partial art exports cannot target the playable model directory',()=>{
  const project=path.resolve('.'),live=artBuildPlan(project);
  assert.equal(live.outputDirectory,path.join(project,'src','assets3d'));
  for(const args of [['--stage'],['--stage','--resources-only']]){
    const plan=artBuildPlan(project,args);assert.notEqual(plan.outputDirectory,live.outputDirectory);assert.notEqual(plan.rawDirectory,live.rawDirectory);
    assert.ok(plan.outputDirectory.startsWith(path.join(project,'.tools','art-candidate')+path.sep));
    if(plan.resources)assert.notEqual(plan.sourceDirectory,live.sourceDirectory);
  }
});
test('partial previews and invalid options fail before any output can overwrite the complete roster',()=>{
  const project=path.resolve('.');for(const args of [['--resources-only'],['--output','../dist'],['--stage','--stage'],['--stgae']])assert.throws(()=>artBuildPlan(project,args));
});
test('rebuild-atlas preserves every shipped catalogue revision, existing script, and synchronized LOD',()=>{
  const project=path.resolve('.'),plan=rebuildAtlasPlan();
  const ids=plan.steps.map(step=>step.id);
  for(const required of ['base','worker-tools','figure-forms','bows','horse-legs','mounted-forms','siege-naval','castle','sunward','regional-castles','regional-wonders','shared-trees','balanced','lod']){
    assert.ok(ids.includes(required),`canonical rebuild plan includes ${required}`);
  }
  assert.ok(ids.indexOf('castle')<ids.indexOf('sunward')&&ids.indexOf('sunward')<ids.indexOf('regional-castles')&&ids.indexOf('regional-castles')<ids.indexOf('regional-wonders'));
  assert.ok(ids.indexOf('regional-wonders')<ids.indexOf('lod'));
  for(const step of plan.steps){
    assert.ok(fs.existsSync(path.join(project,step.script)),`stage script exists: ${step.script}`);
  }
  assert.equal(PROMOTABLE_CATALOGUE_FILES.has('frontier-jade-heroes.glb'),false,'promote never overwrites supplementary GLBs');
  assert.equal(PROMOTABLE_CATALOGUE_FILES.has('frontier-ironhold.glb'),false,'promote never overwrites supplementary GLBs');
  const summary=validateRebuiltCatalogue(path.join(project,'src','assets3d'));
  assert.equal(summary.models,126);
  for(const key of REQUIRED_CATALOGUE_REVISIONS)assert.ok(summary.revisions[key],`live catalogue records ${key}`);
});
