import {installSoundscape} from './soundscape.js';
import {installWeatherAudio} from './weather-audio.js';
import {installCombatAudio} from './combat-audio.js';
import {installVoiceSystem} from './voice-system.js';
import {installSampledAudio} from './sampled-audio.js';
import {buildMenuBladeBuffer} from './menu-audio.js';

const UI_CUE_NAMES=new Set([
  'select','order','coin','complete','alarm','victory',
  'defeat','age-up','chat-all','chat-team','flare','tribute','notice-warn',
  'place','bld-town','bld-castle','bld-dock','convert','relic',
  'gate-lock','gate-unlock','gate-open','gate-close','palisade-select',
]);

export class AudioEngine {
  constructor(settings){this.settings=settings;this.context=null;this.musicTimer=0;this.note=0;}
  unlock(){
    if(this.settings.volume<=0){if(this.master)this.master.gain.value=0;return;}
    if(!this.context){const C=window.AudioContext||window.webkitAudioContext;if(!C)return;try{const context=new C(),master=context.createGain();master.connect(context.destination);this.context=context;this.master=master;}catch{return;}}
    if(this.context.state==='suspended')try{this.context.resume()?.catch(()=>{});}catch{}
    this.master.gain.value=this.settings.volume*.24;
  }
  playMenuBlade(cue){
    const uiVolume=this.settings.uiVolume??1;
    if(this.settings.volume<=0||uiVolume<=0)return;
    this.unlock();
    const ctx=this.context;
    if(!ctx||ctx.state==='closed')return;
    const launch=cue==='launch';
    this.menuBladeBuffers??={};
    const buffer=this.menuBladeBuffers[cue]??=buildMenuBladeBuffer(ctx,launch);
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    const previous=this.menuBladeVoice;
    if(previous){
      const now=ctx.currentTime;
      previous.gain.gain.setTargetAtTime(0,now,.003);
      previous.source.stop(now+.01);
    }
    const voice={source,gain};
    this.menuBladeVoice=voice;
    source.buffer=buffer;
    gain.gain.value=(launch?.40:.27)*uiVolume;
    source.connect(gain);gain.connect(this.sfxBus||this.master);
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(this.menuBladeVoice===voice)this.menuBladeVoice=null;
    };
    // Scheduling while suspended lets the first user tap play after unlock resumes.
    source.start();
  }
  tone(freq,duration=.15,type='sine',gain=.15,delay=0){if(!this.context||this.settings.volume<=0)return;const t=this.context.currentTime+delay,o=this.context.createOscillator(),g=this.context.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(.001,t);g.gain.exponentialRampToValueAtTime(gain,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+duration);o.connect(g);g.connect(this.master);o.start(t);o.stop(t+duration+.02);}
  play(name){if(!this.context)return;this.master.gain.value=this.settings.volume*.24;
    const uiGain=this.settings.uiVolume??1;
    if(uiGain<=0&&UI_CUE_NAMES.has(name))return;
    const g=v=>v*uiGain;
    if(name==='select'){this.tone(392,.085,'sine',g(.1));this.tone(587.33,.1,'triangle',g(.06),.025);}
    if(name==='order'){this.tone(196,.085,'triangle',g(.11));this.tone(293.66,.11,'sine',g(.09),.045);}
    if(name==='coin'){this.tone(1174.66,.16,'sine',g(.08));this.tone(1479.98,.18,'sine',g(.07),.085);}
    if(name==='complete'){[293.66,369.99,440,587.33].forEach((f,i)=>this.tone(f,.42,'triangle',g(.095),i*.085));}
    if(name==='alarm'){[146.83,293.66,146.83,293.66].forEach((f,i)=>{this.tone(f,.42,'triangle',g(.10),i*.22);this.tone(f*1.183,.32,'sine',g(.045),i*.22);});}
    if(name==='victory'){this.tone(146.83,1.3,'triangle',g(.09));[293.66,369.99,440,587.33].forEach((f,i)=>this.tone(f,.92,'triangle',g(.13),i*.22));}
    if(name==='defeat'){[293.66,261.63,220,174.61].forEach((f,i)=>this.tone(f,.85,'triangle',g(.10),i*.28));this.tone(73.42,1.6,'sine',g(.08),0);}
    if(name==='age-up'){[293.66,440,587.33,739.99].forEach((f,i)=>this.tone(f,.78,'triangle',g(.115),i*.16));this.tone(146.83,1.3,'sine',g(.08),0);}
    if(name==='chat-all'){this.tone(880,.18,'sine',g(.075),0);}
    if(name==='chat-team'){this.tone(659.25,.16,'sine',g(.08),0);this.tone(987.77,.24,'sine',g(.085),.11);}
    if(name==='flare'){this.tone(783.99,.22,'sine',g(.09),0);this.tone(1174.66,.34,'triangle',g(.095),.12);}
    if(name==='tribute'){this.tone(1174.66,.16,'sine',g(.08),0);this.tone(1479.98,.18,'sine',g(.075),.07);this.tone(587.33,.42,'triangle',g(.07),.14);}
    if(name==='notice-warn'){this.tone(155.56,.09,'triangle',g(.075),0);this.tone(130.81,.12,'triangle',g(.07),.095);}
    if(name==='place'){this.tone(130.81,.11,'triangle',g(.12),0);this.tone(196,.08,'sine',g(.07),.04);}
    if(name==='bld-town'){this.tone(293.66,.18,'triangle',g(.085),0);this.tone(440,.22,'sine',g(.07),.06);}
    if(name==='bld-castle'){this.tone(146.83,.22,'triangle',g(.10),0);this.tone(220,.24,'sine',g(.07),.05);}
    if(name==='bld-dock'){this.tone(739.99,.24,'sine',g(.08),0);this.tone(220,.16,'triangle',g(.05),.04);}
    if(name==='palisade-select'){this.tone(112,.09,'triangle',g(.10),0);this.tone(168,.06,'sine',g(.055),.02);}
    if(name==='gate-lock'){this.tone(210,.09,'triangle',g(.11),0);this.tone(142,.15,'square',g(.055),.055);this.tone(92,.18,'triangle',g(.08),.09);}
    if(name==='gate-unlock'){this.tone(142,.08,'triangle',g(.09),0);this.tone(246.94,.12,'triangle',g(.085),.055);this.tone(329.63,.16,'sine',g(.06),.10);}
    if(name==='gate-open'){this.tone(92,.22,'sawtooth',.045,0);this.tone(138,.26,'triangle',.06,.05);this.tone(196,.18,'sine',.035,.14);}
    if(name==='gate-close'){this.tone(148,.20,'triangle',.06,0);this.tone(98,.24,'sawtooth',.045,.06);this.tone(68,.20,'sine',.09,.15);}
    if(name==='cannon'){this.tone(68,.38,'sine',.18,0);this.tone(110,.16,'triangle',.12,.01);}
    if(name==='trebuchet'){this.tone(155,.18,'triangle',.10,0);this.tone(240,.24,'sine',.08,.12);}
    if(name==='collapse'){this.tone(58,.46,'sine',.17,0);this.tone(92,.32,'triangle',.11,.08);}
    if(name==='hero-skill'){this.tone(293.66,.26,'triangle',.11,0);this.tone(440,.34,'triangle',.11,.08);this.tone(587.33,.46,'sine',.10,.18);}
    if(name==='boiling-oil'){this.tone(120,.28,'sawtooth',.08,0);this.tone(680,.26,'triangle',.06,.05);}
    if(name==='convert'){[220,277.18,329.63,440,554.37].forEach((f,i)=>this.tone(f,.72,'triangle',g(.085),i*.06));this.tone(110,.95,'sine',g(.07),0);}
    if(name==='relic'){[587.33,880,1174.66].forEach((f,i)=>this.tone(f,.62,'sine',g(.08),i*.09));this.tone(293.66,.85,'triangle',g(.06),0);}
  }
  tick(dt){if(!this.settings.music||!this.context)return;const mg=this.settings.musicVolume??1;if(mg<=0)return;this.musicTimer-=dt;if(this.musicTimer<=0){this.musicTimer=2.8;const notes=[130.81,164.81,196,146.83,130.81,174.61,196,146.83];const f=notes[this.note++%notes.length];this.tone(f,3.5,'sine',.045*mg);this.tone(f*2,2.8,'triangle',.018*mg,.3);}}
}

installSoundscape(AudioEngine);
installCombatAudio(AudioEngine);
installWeatherAudio(AudioEngine);
installVoiceSystem(AudioEngine);
// Install the recorded cues last. The procedural effects cover unavailable samples.
installSampledAudio(AudioEngine);
