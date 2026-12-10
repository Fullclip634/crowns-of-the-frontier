import test from 'node:test';
import assert from 'node:assert/strict';
import {preferredRenderer,compatibleGraphicsURL,rememberCompatibleGraphics} from '../src/graphics-compatibility.js';

const memory=()=>{const values=new Map();return {getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};};
const href='https://example.test/game?room=ABC123#frontier';

test('new tabs prefer WebGPU while an actual compatible recovery is remembered in the current tab',()=>{
  const storage=memory();assert.equal(preferredRenderer(href,storage),'webgpu');
  const url=compatibleGraphicsURL(href,storage);assert.equal(new URL(url).searchParams.get('renderer'),'webgl');
  assert.equal(new URL(url).searchParams.get('room'),'ABC123');assert.equal(new URL(url).hash,'#frontier');
  assert.equal(preferredRenderer(href,storage),'webgl');assert.equal(preferredRenderer(href,memory()),'webgpu');
  assert.equal(preferredRenderer(href+'&renderer=webgpu',storage),'webgl','fragment contents are not renderer parameters');
  const retry=new URL(href);retry.searchParams.set('renderer','webgpu');assert.equal(preferredRenderer(retry.href,storage),'webgpu');
});

test('an in-page WebGL fallback remembers compatibility for the next visit',()=>{
  const storage=memory();
  rememberCompatibleGraphics(storage);
  assert.equal(preferredRenderer(href,storage),'webgl');
  assert.equal(new URL(href).searchParams.has('renderer'),false);
});

test('blocked browser storage still permits a compatible reload and explicit renderer selection',()=>{
  const storage={getItem(){throw Error('Storage disabled');},setItem(){throw Error('Storage disabled');}};
  assert.equal(preferredRenderer(href,storage),'webgpu');const url=compatibleGraphicsURL(href,storage);assert.equal(preferredRenderer(url,storage),'webgl');
  assert.equal(preferredRenderer(href,null),'webgpu');assert.equal(preferredRenderer(compatibleGraphicsURL(href,null),null),'webgl');
});
