import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {WorldView} from '../src/world.js';
import {BUILDINGS,UNITS,MAPS} from '../src/data.js';
import {buildingModel,unitModel,treeModel,resourceModel} from '../src/models-3d.js';
import {registerAuthoredAssets,registerSharedTrees,useSharedTrees,clearAuthoredAssets,workerVisualTask} from '../src/authored-assets.js';
import {animatePart} from '../src/world-polish.js';
import {UnitActions} from '../src/unit-actions.js';
import {mergeUnitModel} from '../src/unit-palette.js';
import {packBuildingModel} from '../src/structure-palette.js';
import {isSnowBiome} from '../src/terrain-biomes.js';
import {LOW_CATALOGUE_BUDGET} from '../scripts/blender/content-budget.mjs';

async function assetGLTF(bytes){
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
}
async function catalogue(detail){

  const bytes=await fs.readFile(new URL(`../src/assets3d/frontier-${detail==='high'?'near':'low'}.glb`,import.meta.url));
  const gltf=await assetGLTF(bytes);
  return registerAuthoredAssets(gltf,detail,bytes.length);
}
// Every authored mesh part, in draw order, with the flag that marks detail the
// phone catalogue is allowed to omit.
function meshParts(catalogue){
  const parts={};
  for(const [key,root] of catalogue.templates){
    const list=[];root.traverse(part=>{if(part.isMesh)list.push({name:part.name,nearOnly:!!part.userData.nearOnly});});
    parts[key]=list;
  }
  return parts;
}
function fixture(catalogue,faction='alder',owner=0){
  const view=Object.create(WorldView.prototype);
  view.materials={};for(const template of catalogue.templates.values())template.traverse(part=>{
    if(part.isMesh&&part.userData.assetMaterial&&!['team','teamRoof'].includes(part.userData.assetMaterial))
      view.materials[part.userData.assetMaterial]??=part.material.clone();
  });
  view.materials.water??=new THREE.MeshStandardMaterial();
  view.teamMaterials=Array.from({length:8},(_,i)=>new THREE.MeshStandardMaterial({color:i?0x9a687d:0x397f8c}));
  view.roofMaterials=view.teamMaterials.map(mat=>mat.clone());
  view.geo={box:new THREE.BoxGeometry(1,1,1),sphere:new THREE.IcosahedronGeometry(1,0),cylinder:new THREE.CylinderGeometry(1,1,1,10),cone:new THREE.ConeGeometry(1,1,7)};
  view.sim={players:Array.from({length:8},()=>({faction,age:3})),options:{seed:512,map:'highlands'},isWater:(x,z)=>z>5};
  return view;
}
function triangles(catalogue){let count=0;for(const geometry of catalogue.geometries)count+=(geometry.index?.count??geometry.attributes.position.count)/3;return count;}
function solid(root){
  const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  assert.ok(size.x>0&&size.y>0&&size.z>0);
  root.traverse(part=>{if(!part.isMesh)return;for(const attr of ['position','normal','uv','color'])assert.ok(part.geometry.attributes[attr]);assert.ok(part.geometry.attributes.position.array.every(Number.isFinite));});
}

test('building batching keeps solid bounds, team surfaces and moving pivots while sharing repeat geometry',async()=>{
  try{
    const assets=await catalogue('low');
    for(const faction of ['alder','sun','raven']){
      const view=fixture(assets,faction);view.settings={quality:'low'};view.foundationHeights=new Map();
      view.materials.wood.map=new THREE.Texture();view.materials.stone.map=new THREE.Texture();
      for(const roof of view.roofMaterials)roof.map=new THREE.Texture();
      for(const [type,data] of Object.entries(BUILDINGS)){
        const e={kind:'building',type,owner:0,r:data.r,x:0,z:0},raw=buildingModel(view,e);
        const bounds=new THREE.Box3().setFromObject(raw),before=[];raw.traverse(p=>{if(p.isMesh)before.push(p);});
        const packed=packBuildingModel(view,raw,e),after=[];packed.traverse(p=>{if(p.isMesh)after.push(p);});solid(packed);
        const changed=new THREE.Box3().setFromObject(packed);assert.ok(bounds.min.distanceTo(changed.min)<.001&&bounds.max.distanceTo(changed.max)<.001,type+' keeps its footprint');
        assert.ok(after.length<before.length,type+' reduces draw calls');
        assert.ok(after.length<=6,type+' remains a small number of draws');
        const staticMesh=after.find(p=>p.userData.structureSurface);
        assert.ok(staticMesh.geometry.index);assert.ok(staticMesh.geometry.attributes.structureEmission.array.every(Number.isFinite));
        if(type==='house'){
          const surfaces=staticMesh.geometry.attributes.structureSurface;
          assert.ok(Array.from({length:surfaces.count},(_,i)=>surfaces.getZ(i)).includes(4),'batched roofs retain their tile surface');
          assert.equal(staticMesh.material.frontierUniforms.roof.value,view.roofMaterials[0].map);
        }
        const again=view.makeBuilding(e),other=[];again.traverse(p=>{if(p.userData.structureSurface)other.push(p);});
        assert.equal(other[0].geometry,staticMesh.geometry,type+' shares geometry');
        assert.equal(view.mergeModel(packed),packed);
        if(type==='gate'){
          assert.ok(packed.userData.portcullis.children.some(p=>p.userData.structureSurface));
          const before=new THREE.Box3().setFromObject(packed.userData.portcullis);packed.userData.portcullis.position.y+=2.5;
          assert.ok(Math.abs(new THREE.Box3().setFromObject(packed.userData.portcullis).min.y-before.min.y-2.5)<.001);
        }
        if(type==='mill'){let rotor;packed.traverse(p=>{if(p.userData.windmill)rotor=p;});assert.ok(rotor.children.some(p=>p.userData.structureSurface));}
        let disposed=false;staticMesh.geometry.addEventListener('dispose',()=>disposed=true);view.releaseNode(packed);assert.equal(disposed,false);
      }
      const a=view.makeBuilding({kind:'building',type:'house',owner:0,x:0,z:0}),b=view.makeBuilding({kind:'building',type:'house',owner:1,x:0,z:0});
      let ga,gb;a.traverse(p=>{if(p.userData.structureSurface)ga=p.geometry;});b.traverse(p=>{if(p.userData.structureSurface)gb=p.geometry;});
      assert.notEqual(ga,gb);assert.notDeepEqual(ga.attributes.color.array,gb.attributes.color.array);
      // Construction clipping must preserve the same PBR shader callback.
      const building={progress:.4,r:2.3},node=a;view.renderer={};
      view.updateConstruction(building,node);for(const [mesh,original] of node.userData.construction.restore)assert.equal(mesh.material.onBeforeCompile,original.onBeforeCompile);
      building.progress=1;view.updateConstruction(building,node);assert.equal(node.userData.construction,undefined);
    }
  }finally{clearAuthoredAssets();}
});

test('Blender catalogues cover all civilizations, buildings, troops, resources and forest detail levels',async()=>{
  try{
    const authoredParts={},authoredBounds={};
    const treeBytes=await fs.readFile(new URL('../src/assets3d/frontier-trees.glb',import.meta.url));
    const trees=registerSharedTrees(await assetGLTF(treeBytes),treeBytes.length);
    for(const detail of ['low','high']){
      const assets=await catalogue(detail);useSharedTrees(assets,trees);assert.equal(assets.templates.size,126);
      authoredParts[detail]=meshParts(assets);
      authoredBounds[detail]=Object.fromEntries([...assets.templates].map(([key,root])=>{
        root.updateMatrixWorld(true);
        const size=new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
        return [key,size.toArray()];
      }));
      const manifest=JSON.parse(await fs.readFile(new URL('../src/assets3d/catalogue.json',import.meta.url),'utf8'));
      assert.deepEqual([...assets.templates.keys()].sort(),manifest.models.map(model=>model.key).sort());
      for(const faction of ['alder','sun','raven']){
        const view=fixture(assets,faction);
        for(const [type,data] of Object.entries(BUILDINGS)){
          const model=buildingModel(view,{kind:'building',type,owner:0,r:data.r,x:0,z:0});
          const regional=faction==='sun'&&type==='keep'?'aoe-sultanate-v1':
            faction==='raven'&&['keep','wonder'].includes(type)?'raven-stave-landmarks':null;
          if(regional){
            assert.ok(assets.templates.has(`building:${type}:${faction}:0`));
            assert.equal(model.userData.model3d.artRevision,regional);
            if(type==='keep')assert.equal(model.userData.model3d.authored,true,`${faction} ${type} is loaded from Blender`);
          }else assert.equal(model.userData.model3d.authored,true,`${type} is loaded from Blender`);
          solid(model);view.mergeModel(model);solid(model);
        }
        for(const type of Object.keys(UNITS)){
          const model=unitModel(view,{kind:'unit',type,owner:0,id:51});
          assert.equal(model.userData.model3d.authored,true);solid(model);view.mergeModel(model);solid(model);
        }
      }
      const view=fixture(assets);
      for(const biome of ['highlands','winter','desert'])for(let variant=0;variant<4;variant++)for(const far of [false,true])solid(treeModel(view,biome,variant,far));
      for(const type of ['food','gold','stone']){
        const model=resourceModel(view,{kind:'resource',id:51,type});solid(model);
        if(type==='food')continue;
        const parts=[];model.traverse(part=>{if(part.isMesh)parts.push(part);});
        const natural=type==='gold'?view.materials.oreRock:view.materials.rock;
        assert.ok(parts.some(part=>part.material===natural),'deposits use natural rock rather than a masonry wall');
        assert.ok(parts.every(part=>![view.materials.stone,view.materials.stoneDark].includes(part.material)));
        if(type==='gold')assert.ok(parts.some(part=>part.material===view.materials.oreGold),'metallic inclusions remain separate solid parts');
      }
      solid(resourceModel(view,{kind:'resource',id:52,type:'food',water:true}));
      solid(resourceModel(view,{kind:'shrine',id:53}));
    }
    // Packing must not delete authored geometry. gltfpack's default error bound
    // is 1% of the whole scene, which is larger than a gold nugget or a roof
    // finial, and it silently removed parts from 63 models before the bound was
    // made explicit. The phone catalogue may only drop parts the author marked
    // nearOnly; everything else has to reach both tiers.
    for(const [key,near] of Object.entries(authoredParts.high)){
      const expected=near.filter(part=>key.startsWith('tree:')||!part.nearOnly).map(part=>part.name).sort();
      const actual=authoredParts.low[key].map(part=>part.name).sort();
      assert.deepEqual(actual,expected,`${key} lost authored parts in the phone catalogue`);
    }
    for(const key of ['resource:gold:0','resource:gold:1','resource:gold:2','resource:gold:3'])
      assert.ok(authoredParts.high[key].some(part=>/GoldInclusions$/.test(part.name)),`${key} keeps its metallic inclusions`);
    // A quality switch swaps one catalogue for the other, so a model must not
    // change size when it does. Foliage and fruit clusters are exempt: their
    // extra leaf tips are authored detail that only the rich tier carries.
    for(const [key,near] of Object.entries(authoredBounds.high)){
      if(key.startsWith('tree:')||key.startsWith('resource:food:'))continue;
      const low=authoredBounds.low[key];
      for(let axis=0;axis<3;axis++){
        const drift=Math.abs(low[axis]-near[axis])/Math.max(.001,near[axis]);
        assert.ok(drift<.05,`${key} changes size between detail levels on axis ${axis}: ${near[axis].toFixed(2)} -> ${low[axis].toFixed(2)}`);
      }
    }
  }finally{clearAuthoredAssets();}
});

test('workers switch solid tools with their current job and nested joints preserve a rigid pose',async()=>{
  try{
    const assets=await catalogue('low'),view=fixture(assets);view.unitActions=new UnitActions();
    const e={kind:'unit',id:51,type:'villager',owner:0,moving:false,carryType:'wood',hp:40,x:0,z:0,work:0};
    view.sim.get=id=>id===undefined?null:({type:{1:'gold',2:'stone',3:'farm',4:'food',5:'wood'}[id]||'house',kind:id===3||id===6?'building':'resource',hp:10,maxHp:100,progress:id===3?1:.2,amount:100,x:0,z:0,r:1});
    for(const [order,variant] of [[{type:'gather',target:1},'mine'],[{type:'gather',target:2},'mine'],[{type:'gather',target:3},'food'],[{type:'gather',target:4},'food'],[{type:'gather',target:5},'wood'],[{type:'build',target:6},'build'],[{type:'repair',target:6},'build']]){
      e.order=order;assert.equal(workerVisualTask(view,e),variant);
      const model=view.mergeModel(unitModel(view,e));solid(model);
      assert.equal(model.userData.model3d.figure,'adult');assert.equal(model.userData.model3d.variant,variant);
      let tool;model.traverse(part=>{if(part.userData.motion?.type==='workerTool')tool=part;});
      // Merged parts keep the complete wrist -> shoulder -> torso pose chain.
      const parts=[];model.traverse(part=>{if(part.userData.motion?.type==='forearm')parts.push(part);});
      assert.ok(parts.length);assert.ok(tool,'the tool has an independent wrist grip');assert.equal(tool.userData.motion.parent.type,'forearm');assert.equal(tool.userData.motion.parent.parent.type,'arm');assert.equal(tool.userData.motion.parent.parent.parent.type,'torso');
      view.clock=view.sim.time=e.work=.1;view.unitActions.update(view,e,1);const first=animatePart(view,tool,e,new THREE.Matrix4()).clone();view.clock=view.sim.time=e.work=.4;view.unitActions.update(view,e,1);
      const second=animatePart(view,tool,e,new THREE.Matrix4()).clone();
      assert.notDeepEqual(first.elements,second.elements);assert.ok(second.elements.every(Number.isFinite));assert.ok(Math.abs(second.determinant()-1)<.001);
    }
    assert.equal(workerVisualTask(view,{...e,type:'knight'}),'standard');
    for(const [activity,gatherType,expected] of [['gather','gold','mine'],['gather','food','food'],['build',null,'build'],['repair',null,'build']]){
      const observed={...e,order:undefined,activity,gatherType,carryType:null};assert.equal(workerVisualTask(view,observed),expected);
      const local={...observed,activity:undefined,order:{type:activity}},model=mergeUnitModel(view,unitModel(view,observed));let right;model.traverse(part=>{if(part.userData.motion?.type==='forearm'&&part.userData.motion.side>0)right=part;});assert.ok(right);
      assert.deepEqual(animatePart(view,right,observed,new THREE.Matrix4()).clone().elements,animatePart(view,right,local,new THREE.Matrix4()).clone().elements,'observed allied work uses the same solid tool and joint pose');
    }
  }finally{clearAuthoredAssets();}
});

test('ranged and melee combat pose the actual nested rigs without changing volume or producing invalid transforms',async()=>{
  try{
    const assets=await catalogue('low'),view=fixture(assets);view.clock=1;
    const poses={};
    for(const type of ['archer','marksman','spearman','swordsman']){
      const entity={kind:'unit',id:51,type,owner:0,moving:false,cooldown:UNITS[type].cooldown||1.2,order:{type:'attack',target:9}},model=mergeUnitModel(view,unitModel(view,entity));
      const parts=[];model.traverse(part=>{if(part.userData.motion?.type==='forearm')parts.push(part);});assert.ok(parts.length>=2);
      const frames=[];for(const ratio of [1,.7,.3,0]){entity.cooldown=(UNITS[type].cooldown||1.2)*ratio;for(const part of parts){const matrix=animatePart(view,part,entity,new THREE.Matrix4()).clone();assert.ok(matrix.elements.every(Number.isFinite));assert.ok(Math.abs(matrix.determinant()-1)<.001);frames.push(matrix.elements);}}
      assert.notDeepEqual(frames[0],frames[2],type+' has a release/recovery pose');
      entity.cooldown=Math.max(0,(UNITS[type].cooldown||1.2)-.5);poses[type]=parts.map(part=>animatePart(view,part,entity,new THREE.Matrix4()).clone().elements);
    }
    assert.notDeepEqual(poses.archer,poses.swordsman,'bows do not use a sword swing');
    assert.notDeepEqual(poses.archer,poses.marksman,'the slower firing interval is represented');
  }finally{clearAuthoredAssets();}
});

test('Blender joints, gates, windmills, shore orientation and team surfaces retain gameplay semantics',async()=>{
  try{
    const assets=await catalogue('low'),view=fixture(assets),e={kind:'unit',id:51,type:'knight',owner:7,moving:true,cooldown:0};
    const model=view.mergeModel(unitModel(view,e));let joint;
    model.traverse(part=>{if(part.userData.motion?.type==='knee')joint=part;});assert.ok(joint);
    view.clock=.1;const first=animatePart(view,joint,e,new THREE.Matrix4()).clone();view.clock=.4;
    assert.notDeepEqual(first.elements,animatePart(view,joint,e,new THREE.Matrix4()).elements);
    let team=false;unitModel(view,{...e,type:'villager'}).traverse(part=>{if(part.material===view.teamMaterials[7])team=true;});assert.ok(team);
    const gate=view.mergeModel(buildingModel(view,{kind:'building',type:'gate',owner:0,r:2.5,x:0,z:0}));assert.ok(gate.userData.portcullis?.children.some(part=>part.isMesh));
    const mill=view.mergeModel(buildingModel(view,{kind:'building',type:'mill',owner:0,r:2.5,x:0,z:0}));let rotor;mill.traverse(part=>{if(part.userData.windmill)rotor=part;});assert.ok(rotor?.children.some(part=>part.isMesh));
    const dock=buildingModel(view,{kind:'building',type:'dock',owner:0,r:3.6,x:0,z:0});let pier;dock.traverse(part=>{if(part.userData.dockPier)pier=part;});assert.ok(pier);assert.ok(Math.abs(pier.rotation.y)>0);
  }finally{clearAuthoredAssets();}
});

test('phone assets preserve the complete catalogue with smaller download and geometry budgets',async()=>{
  try{
    const high=await catalogue('high'),low=await catalogue('low');
    assert.deepEqual([...low.templates.keys()].sort(),[...high.templates.keys()].sort());
    assert.ok(low.bytes<high.bytes*.5);assert.ok(triangles(low)<triangles(high)*.6);
    // The ceiling covers the complete authored catalogue. It is a download
    // budget, not a geometry target: the previous 4.125 MiB figure was only
    // reachable by simplifying away small authored parts.
    assert.ok(low.bytes<LOW_CATALOGUE_BUDGET);
  }finally{clearAuthoredAssets();}
});

test('broadleaf tips, meadow conifer sprays and winter boughs use solid foliage',async()=>{
  try{
    const high=await catalogue('high');
    for(let variant=0;variant<4;variant++){
      const root=high.templates.get('tree:highlands:'+variant+':near'),roles=new Set();
      assert.equal(root.userData.foliageSpecies,'meadow conifer');
      root.traverse(part=>{if(part.isMesh)roles.add(part.userData.assetMaterial);});
      assert.deepEqual(roles,new Set(['trunk','leaf','leafDark']));
      solid(root);
    }
    const biome='desert';
    for(let variant=0;variant<4;variant++){
      const root=high.templates.get(`tree:${biome}:${variant}:near`);let leaves=0;
      root.traverse(part=>{
        if(!part.isMesh||!['leaf','leafDark'].includes(part.userData.assetMaterial))return;
        leaves++;const g=part.geometry,p=g.attributes.position,index=g.index;
        const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();let volume=0;
        for(let i=0;i<(index?.count??p.count);i+=3){
          a.fromBufferAttribute(p,index?index.getX(i):i);b.fromBufferAttribute(p,index?index.getX(i+1):i+1);c.fromBufferAttribute(p,index?index.getX(i+2):i+2);
          volume+=a.dot(b.cross(c))/6;
        }
        assert.ok(volume>.001,'leaf surfaces face outward around a positive closed volume');
      });
      assert.equal(leaves,2);solid(root);
    }
    for(const detail of ['high','low']){
      const assets=detail==='high'?high:await catalogue('low');
      const root=assets.templates.get('tree:winter:0:near');let boughs=0;
      root.traverse(part=>{if(part.isMesh&&part.name.includes('_Boughs'))boughs++;});assert.ok(boughs);solid(root);
      if(detail==='low')for(const root of assets.templates.values())root.traverse(part=>assert.notEqual(part.userData.foliageDetail,'closed leaf tips'));
    }
  }finally{clearAuthoredAssets();}
});

test('joint palette batching preserves team colors, metal, cloth and solid animated bounds',async()=>{
  try{
    const assets=await catalogue('low'),view=fixture(assets);
    for(const type of ['villager','knight','archer','galley']){
      const e={kind:'unit',id:54,type,owner:7,moving:true},raw=unitModel(view,e),before=new THREE.Box3().setFromObject(raw),old=view.mergeModel(unitModel(view,e)),packed=mergeUnitModel(view,raw);
      let prior=0,count=0,metal=false;const modes=new Set();old.traverse(part=>{if(part.isMesh)prior++;});
      packed.traverse(part=>{if(!part.isMesh)return;count++;if(part.material.transparent)return;const surface=part.geometry.attributes.unitSurface;assert.equal(surface.count,part.geometry.attributes.position.count);assert.ok(part.geometry.attributes.color.array.every(Number.isFinite));for(let i=0;i<surface.count;i++){if(surface.getY(i)>.3)metal=true;modes.add(surface.getZ(i));}});
      if(type==='villager')for(const mode of [2,3,4,5])assert.ok(modes.has(mode),'merged workers preserve every character surface role');
      solid(packed);const after=new THREE.Box3().setFromObject(packed);assert.ok(before.min.distanceTo(after.min)<.001);assert.ok(before.max.distanceTo(after.max)<.001);assert.ok(count<prior*.8,`${type} draws fewer surfaces`);
      if(type==='knight')assert.ok(metal);
      let moving;packed.traverse(part=>{if(part.userData.motion?.type==='arm')moving=part;});
      if(moving){view.clock=.1;const first=animatePart(view,moving,e,new THREE.Matrix4()).clone();view.clock=.4;assert.notDeepEqual(first.elements,animatePart(view,moving,e,new THREE.Matrix4()).elements);}
    }
  }finally{clearAuthoredAssets();}
});

test('wall segments carry real battlements instead of a bare authored box',async()=>{
  try{
    const assets=await catalogue('low'),view=fixture(assets);
    const battlements=node=>{const list=[];node.traverse(part=>{if(part.userData.architectureDetail)list.push(part);});return list;};
    const wall=buildingModel(view,{kind:'building',type:'wall',owner:0,r:BUILDINGS.wall.r,x:0,z:0});
    const stone=battlements(wall);
    assert.ok(stone.length>=3,`a wall run needs a row of merlons, found ${stone.length}`);
    const bodyTop=new THREE.Box3();for(const part of wall.children)if(part.isMesh&&!part.userData.architectureDetail)bodyTop.expandByObject(part);
    for(const merlon of stone){
      assert.ok(merlon.geometry===view.geo.box,'battlements share the box geometry');
      assert.equal(merlon.material,view.materials.stone,'battlements are masonry, not a flat dark block');
      assert.ok(merlon.position.y>bodyTop.max.y,'merlons sit above the wall, never inside it');
    }
    view.sim.players[0].tech={fortifiedWall:1};
    const fortified=buildingModel(view,{kind:'building',type:'wall',owner:0,r:BUILDINGS.wall.r,x:0,z:0});
    const heavy=battlements(fortified);
    assert.ok(heavy.length>=3);
    assert.ok(heavy[0].scale.y>stone[0].scale.y,'the fortified tier raises taller battlements');
    const side=part=>part.position.z;
    assert.ok(heavy.some(part=>side(part)<-.15)&&heavy.some(part=>side(part)>.15),'fortified parapets leave a passage between two ranks');
    assert.ok(stone.some(part=>side(part)<-.15)&&stone.some(part=>side(part)>.15),'standard stone walls carry symmetrical front and back crenellations');
  }finally{clearAuthoredAssets();}
});

test('fortified gates add a parapet around a taller portcullis and keep one static draw',async()=>{
  try{
    const assets=await catalogue('low');
    for(const faction of ['alder','sun','raven']){
      const view=fixture(assets,faction);view.settings={quality:'low'};
      const e={kind:'building',type:'gate',owner:0,r:BUILDINGS.gate.r,x:0,z:0};
      const stone=buildingModel(view,e),stoneLeaf=new THREE.Box3().setFromObject(stone.userData.portcullis);
      view.sim.players[0].tech={fortifiedWall:1};
      const fortified=buildingModel(view,e),leaf=new THREE.Box3().setFromObject(fortified.userData.portcullis);
      assert.equal(fortified.userData.model3d.wallTier,'fortified');
      const housing=fortified.userData.model3d.gateHousingHeight;
      assert.ok(housing>stone.userData.model3d.gateHousingHeight);
      assert.ok(leaf.min.x<=stoneLeaf.min.x&&leaf.max.x>=stoneLeaf.max.x,'fortified portcullis widens proportionally with its jambs to prevent side gaps');
      assert.ok(leaf.max.y>stoneLeaf.max.y&&leaf.max.y<housing);
      const additions=fortified.children.filter(part=>part.geometry===view.geo.box);
      assert.equal(additions.filter(part=>part.position.y>housing+.7).length,6,'both faces have a fortified parapet');
      for(const part of additions){
        const bounds=new THREE.Box3().setFromObject(part);
        if(bounds.min.y<housing)assert.ok(bounds.max.x<leaf.min.x||bounds.min.x>leaf.max.x,'the piers stay outside the passage');
      }
      const packed=packBuildingModel(view,fortified,e);
      assert.equal(packed.children.filter(part=>part.isMesh&&part.userData.structureSurface).length,1);
      assert.equal(packed.userData.portcullis.children.filter(part=>part.isMesh).length,1);
    }
  }finally{clearAuthoredAssets();}
});

test('authored buildings sit on a foundation instead of on bare grass',async()=>{
  try{
    const assets=await catalogue('low'),view=fixture(assets);
    for(const type of ['house','barracks','market','keep']){
      const model=buildingModel(view,{kind:'building',type,owner:0,r:BUILDINGS[type].r,x:0,z:0});
      const slabs=[];model.traverse(part=>{if(part.userData.architectureDetail)slabs.push(part);});
      assert.equal(slabs.length,1,`${type} has exactly one foundation slab`);
      const slab=new THREE.Box3().setFromObject(slabs[0]),body=new THREE.Box3().setFromObject(model);
      assert.ok(slab.max.y<body.max.y*.35,`${type} foundation stays low`);
      assert.ok(slab.max.x-slab.min.x>=body.max.x-body.min.x-.02,`${type} foundation covers the footprint: slab ${(slab.max.x-slab.min.x).toFixed(2)} vs body ${(body.max.x-body.min.x).toFixed(2)}`);
      assert.ok(slab.max.x-slab.min.x<(body.max.x-body.min.x)*1.2,`${type} foundation does not overshoot the walls`);
      assert.equal(slabs[0].material,view.materials.stoneDark);
    }
    // Walls and fields are excluded: a wall segment must not gain a skirt, and a
    // field is soil rather than masonry.
    const wall=buildingModel(view,{kind:'building',type:'wall',owner:0,r:BUILDINGS.wall.r,x:0,z:0});
    const wallSlabs=[];wall.traverse(part=>{if(part.userData.architectureDetail&&part.geometry===view.geo.box&&part.scale.y>=.4&&part.scale.y<=.5&&part.scale.x>2.5)wallSlabs.push(part);});
    assert.equal(wallSlabs.length,0,'walls are not given a foundation skirt');
  }finally{clearAuthoredAssets();}
});

test('each age gives a building a taller, steeper roof that stays attached to its walls',async()=>{
  try{
    const assets=await catalogue('low');
    const measured=[];
    for(const age of [0,1,2,3]){
      const view=fixture(assets);
      view.sim.players=Array.from({length:8},()=>({faction:'alder',age}));
      const model=buildingModel(view,{kind:'building',type:'house',owner:0,r:BUILDINGS.house.r,x:0,z:0});
      model.updateMatrixWorld(true);
      const box=material=>{let out=null;model.traverse(part=>{if(part.isMesh&&part.userData.assetMaterial===material)out=new THREE.Box3().setFromObject(part);});return out;};
      const wall=box('plaster'),roof=box('teamRoof'),chimney=box('brick');
      assert.ok(wall&&roof&&chimney,'the house keeps its walls, roof and chimney');
      for(const value of [wall.min.y,wall.max.y,roof.min.y,roof.max.y,chimney.max.y])assert.ok(Number.isFinite(value));
      assert.ok(Math.abs(roof.min.y-wall.max.y)<.12,`age ${age}: the roof still meets the wall top (${roof.min.y.toFixed(2)} vs ${wall.max.y.toFixed(2)})`);
      measured.push({age,roofTop:roof.max.y,eave:roof.min.y,chimney:chimney.max.y,pitch:roof.max.y-roof.min.y});
    }
    for(let i=1;i<measured.length;i++){
      const previous=measured[i-1],current=measured[i];
      assert.ok(current.roofTop>previous.roofTop+.25,`age ${current.age} stands taller than age ${previous.age}`);
      assert.ok(current.pitch>previous.pitch+.15,`age ${current.age} has a steeper roof`);
      assert.ok(current.chimney>previous.chimney+.1,`age ${current.age} raises the chimney with the roof`);
    }
    assert.ok(measured[3].roofTop>measured[0].roofTop*1.35,'Imperial is visibly taller than Dark Age');
  }finally{clearAuthoredAssets();}
});

test('every map uses its biome-matched authored tree template at both camera distances',async()=>{
  try{
    const assets=await catalogue('high'),view=fixture(assets);
    for(const map of Object.keys(MAPS))for(let variant=0;variant<4;variant++)for(const far of [false,true]){
      const tree=treeModel(view,map,variant,far);
      const family=isSnowBiome(map)?'winter':map==='arid'?'desert':'highlands';
      const detail=far?'far':'near';
      assert.equal(tree.userData.assetKey,['tree',family,variant,detail].join(':'),map);
    }
  }finally{clearAuthoredAssets();}
});
