import test from 'node:test';
import assert from 'node:assert/strict';
import {AudioEngine} from '../src/audio.js';
import {buildMenuBladeBuffer,menuButtonCue} from '../src/menu-audio.js';

function target({area='#landing',action='',attributes=[],disabled=false}={}){
  const button={
    dataset:{action},
    matches:selector=>disabled&&selector.includes(':disabled'),
    hasAttribute:name=>attributes.includes(name),
    closest:selector=>selector.split(',').includes(area)?button:null,
  };
  return {closest:()=>button};
}

test('menu buttons play a blade cue outside gameplay and battle buttons use the launch accent',()=>{
  assert.equal(menuButtonCue(target(),false),'click');
  assert.equal(menuButtonCue(target({area:'#modal-root',action:'close'}),false),'click');
  assert.equal(menuButtonCue(target({area:'#modal-root',action:'custom-start'}),false),'launch');
  assert.equal(menuButtonCue(target({area:'#modal-root',attributes:['data-atlas-launch']}),false),'launch');
  assert.equal(menuButtonCue(target({area:'#modal-root',attributes:['data-start']}),false),'launch');
  assert.equal(menuButtonCue(target({area:'#chronicle-root',action:'chronicle-begin'}),true),'launch');
  assert.equal(menuButtonCue(target({disabled:true}),false),null);
  assert.equal(menuButtonCue(target({area:'#hud',action:'attack'}),true),null);
  assert.equal(menuButtonCue(target({area:'#modal-root',action:'select-hero'}),true),null);
  assert.equal(menuButtonCue({closest:()=>null},false),null);
});

function mockContext(){
  const sources=[],gains=[];
  return {
    state:'suspended',sampleRate:44100,currentTime:0,sources,gains,
    createBuffer(channels,length,sampleRate){
      const samples=new Float32Array(length);
      return {channels,length,sampleRate,getChannelData:()=>samples};
    },
    createBufferSource(){
      const source={connect(){},disconnect(){},start(){this.started=true;},stop(time){this.stoppedAt=time;}};
      sources.push(source);
      return source;
    },
    createGain(){
      const node={gain:{setTargetAtTime(){},value:0},connect(bus){this.bus=bus;},disconnect(){}};
      gains.push(node);
      return node;
    },
  };
}

test('blade cues are short, trimmed to silence and peak-limited',()=>{
  const context=mockContext();
  for(const [launch,duration] of [[false,.15],[true,.22]]){
    const samples=buildMenuBladeBuffer(context,launch).getChannelData(0);
    assert.equal(samples.length,Math.ceil(duration*context.sampleRate));
    assert.equal(Math.abs(samples[0]),0);
    assert.equal(Math.abs(samples.at(-1)),0);
    assert.ok(samples.every(sample=>Number.isFinite(sample)&&Math.abs(sample)<=.841));
    assert.ok(samples.some(sample=>Math.abs(sample)>.7));
  }
});

test('first menu click schedules playback, and repeats reuse audio with UI volume applied',()=>{
  const audio=new AudioEngine({volume:.65,uiVolume:.5});
  const context=mockContext();
  audio.context=context;
  audio.sfxBus={name:'sfx'};
  let unlocks=0;
  audio.unlock=()=>{unlocks++;};
  audio.playMenuBlade('click');
  const first=context.sources[0];
  assert.equal(unlocks,1);
  assert.equal(first.started,true);
  assert.equal(context.gains[0].gain.value,.135);
  assert.equal(context.gains[0].bus,audio.sfxBus);

  context.currentTime=.08;
  audio.playMenuBlade('click');
  assert.equal(context.sources[1].buffer,first.buffer);
  assert.equal(first.stoppedAt,.09);
  first.onended();
  assert.equal(audio.menuBladeVoice.source,context.sources[1]);

  audio.playMenuBlade('launch');
  assert.equal(context.gains[2].gain.value,.20);
  assert.ok(context.sources[2].buffer.length>first.buffer.length);

  audio.settings.uiVolume=0;
  audio.playMenuBlade('click');
  audio.settings.uiVolume=1;
  audio.settings.volume=0;
  audio.playMenuBlade('launch');
  assert.equal(context.sources.length,3);
});
