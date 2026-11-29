import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {configureWaterSurface} from '../src/water-surface.js';
import {animateSceneDecorations} from '../src/scene-animation.js';

test('shallow shoreline foam and wind-driven banner flutter remain available',()=>{
  const mat=new THREE.MeshStandardMaterial({transparent:true,opacity:.88});
  configureWaterSurface(mat);
  const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
  mat.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/frontierShore < 2\.20 && frontierDepth < 0\.96/);
  assert.doesNotMatch(shader.fragmentShader,/frontierBankLap/);
  assert.match(shader.fragmentShader,/frontierChannelDepth/);
  mat.dispose();

  const node=new THREE.Group();
  const flag=new THREE.Mesh(new THREE.BoxGeometry(1,1,1));
  flag.userData.flag=true;
  node.add(flag);
  const calmView={clock:1.1,settings:{reducedMotion:false},weatherState:{wind:1.0},materials:{}};
  animateSceneDecorations(calmView,node,{id:7,kind:'building',type:'keep',progress:1});
  const calmZ=flag.rotation.z;
  const stormView={clock:1.1,settings:{reducedMotion:false},weatherState:{wind:3.4},materials:{}};
  animateSceneDecorations(stormView,node,{id:7,kind:'building',type:'keep',progress:1});
  assert.ok(Math.abs(flag.rotation.z)>Math.abs(calmZ),'storm winds amplify heraldic banner cloth flutter');
});
