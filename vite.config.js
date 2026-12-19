import {defineConfig} from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import {execSync} from 'node:child_process';
import {Script} from 'node:vm';
import {gzipSync} from 'node:zlib';
import {modelGzipName} from './server/model-transfer.js';
import {writeReleaseManifest} from './server/release.js';
import {precacheFiles} from './scripts/offline-assets.js';
import {fingerprintBuildId} from './scripts/build-safety.mjs';
let outputDirectory='dist',projectRoot='';
// Content-addressed instead of clock-based: identical sources produce identical
// build metadata, and the update poll only fires when something really changed.
const buildId=fingerprintBuildId(import.meta.dirname);
// Hosted agents stamp the revision through the environment. Local builds used
// to ship `commit: null`, which made a deployment impossible to verify against
// a revision, so fall back to the checked-out commit.
function releaseCommit(){
  const hosted=process.env.RENDER_GIT_COMMIT||process.env.GITHUB_SHA||process.env.COMMIT_REF;
  if(hosted)return hosted;
  try{return execSync('git rev-parse HEAD',{cwd:import.meta.dirname,stdio:['ignore','pipe','ignore']}).toString().trim();}catch{return undefined;}
}
const AUDIO_CHUNK_FILES=new Set([
  'audio.js','soundscape.js','sampled-audio.js','voice-system.js','combat-audio.js','weather-audio.js',
]);
const SIM_CHUNK_FILES=new Set([
  'simulation.js','commander-ai.js','campaigns.js','campaign-scenarios.js','terrain-barriers.js',
  'frontiers.js','custom-battle.js','navigation.js','walls.js','melee-contact.js','combat-targeting.js',
  'medieval-mechanics.js','heroes.js','wildlife.js','allied-ai.js','battlefield-start.js',
  'limestone-scenario.js','room-core.js','replay.js','garrison.js','projectile-combat.js','tactics.js',
  'skirmish-modes.js','campaign-attacks.js','fortified-walls.js','gate-conversion.js','wall-placement.js',
  'construction-approach.js','construction-contact.js','bridge-navigation.js','disembark.js','maintenance.js',
  'naval-spacing.js','placement-obstacles.js','resource-vision.js','starting-forests.js','field-forests.js',
  'work-ranges.js','dead-unit-cleanup.js','vision-circle.js','closest-candidates.js','spatial-buckets.js',
  'ai-assault.js','ai-fortifications.js','ai-personalities.js','ai-settlements.js','ai-siege.js',
  'ai-wall-layout.js','ai-waterways.js','gate-behavior.js',
]);
const WORLD_CHUNK_FILES=new Set([
  'world.js','world-polish.js','realm-3d.js','models-3d.js','battle-effects.js','terrain-details.js',
  'terrain-surface.js','landscape.js','frontier-features.js','ground-cover.js','authored-assets.js',
  'selection-overlays.js','skeletal-skinning.js','surface-assets.js','structure-palette.js',
  'early-ages-art.js','fortifications-art.js','ironhold-art.js','jade-heroes-art.js','biome-art.js','bridge-art.js',
  'epic-props-art.js','tactical-depth-art.js','wall-visuals.js','building-damage-visuals.js',
  'building-grounding.js','architecture-age.js','fog-surface.js','portrait-3d.js','render-context.js',
  'render-quality.js','render-runtime.js','render-batches.js','render-lifecycle.js','atmosphere-uniforms.js',
  'night-atmosphere.js','sky-atmosphere.js','surface-codecs.js','tree-lod.js','distance-lod.js',
  'entity-ground.js','farm-grounding.js','wall-preview.js','battle-remains.js','archery-pose.js',
  'work-pose.js','unit-locomotion.js','unit-actions.js','local-motion.js','foot-ground.js',
]);
export default defineConfig({
  server:{watch:{ignored:['**/.tools/**','**/artifacts/**']}},
  optimizeDeps:{include:['three/addons/loaders/GLTFLoader.js','three/addons/loaders/KTX2Loader.js','three/addons/libs/meshopt_decoder.module.js']},
  // Avoid shipping unminified source maps in production bundles.
  build:{emptyOutDir:true,sourcemap:false,rollupOptions:{output:{manualChunks(id){
    const norm=id.replace(/\\/g,'/');
    if(norm.includes('/node_modules/three/')){
      if(norm.includes('/webgpu/')||norm.includes('/tsl/')||norm.includes('three.webgpu')||norm.includes('three.tsl'))return undefined;
      if(norm.includes('/examples/'))return 'three-loaders';
      return 'three';
    }
    if(norm.includes('/src/')){
      const file=norm.slice(norm.lastIndexOf('/src/')+5);
      if(AUDIO_CHUNK_FILES.has(file))return 'audio-engine';
      if(SIM_CHUNK_FILES.has(file))return 'sim-engine';
      if(WORLD_CHUNK_FILES.has(file))return 'world-renderer';
    }
    return undefined;
  }}}},
  plugins:[{name:'offline-game',
    configResolved(config){projectRoot=config.root;outputDirectory=path.resolve(config.root,config.build.outDir);},
    transformIndexHtml(){return [{tag:'meta',attrs:{name:'frontier-build',content:buildId},injectTo:'head'}];},
    generateBundle(_options,bundle){
      for(const asset of Object.values(bundle)){
        if(asset.type!=='asset'||!asset.fileName.startsWith('assets/')||!asset.fileName.endsWith('.glb'))continue;
        const compressed=gzipSync(asset.source,{level:6});
        if(compressed.length<asset.source.length){
          this.emitFile({type:'asset',fileName:modelGzipName(asset.fileName),source:compressed});
        }
      }
    },
    // writeBundle runs only after a successful emit. closeBundle is also
    // invoked from Rollup's finally on failure, where a release error would
    // mask the actual build failure.
    writeBundle(options,bundle){
      const renderer=Object.values(bundle).find(item=>item.type==='chunk'&&item.facadeModuleId?.endsWith('/src/render-nodes.js'));
      // The entry awaits this module during startup. A static import back to
      // the entry would leave both chunks waiting before the renderer can boot.
      if(renderer?.imports.some(file=>bundle[file]?.isEntry))throw new Error('The WebGPU renderer chunk imports the game entry.');
      const emitted=Object.keys(bundle).filter(file=>file.startsWith('assets/')&&!file.endsWith('.map')).map(file=>'/'+file);
      const assets=emitted.length?emitted:fs.readdirSync(path.join(outputDirectory,'assets')).map(f=>'/assets/'+f);
      const fonts=fs.existsSync(path.join(outputDirectory,'fonts'))?fs.readdirSync(path.join(outputDirectory,'fonts')).map(f=>'/fonts/'+f):[];
      // Emitting in place means an old sample pack can linger in dist. Publish
      // exactly the cues named by the authored manifest and prune the rest.
      const audio=[];{
        const manifestPath=path.join(projectRoot,'public','audio','manifest.json');
        if(fs.existsSync(manifestPath)){
          const cues=JSON.parse(fs.readFileSync(manifestPath,'utf8')).cues||{};
          const cueFiles=Object.values(cues).flatMap(cue=>cue.fallbackFile?[cue.file,cue.fallbackFile]:[cue.file]);
          const expected=new Set(['manifest.json',...cueFiles]);
          audio.push('/audio/manifest.json',...cueFiles.map(file=>'/audio/'+file));
          const directory=path.join(outputDirectory,'audio');
          if(fs.existsSync(directory))for(const file of fs.readdirSync(directory))if(!expected.has(file))fs.unlinkSync(path.join(directory,file));
        }
      }
      const version='frontier-'+buildId+'-'+assets.join('').split('').reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,0);
      const files=['/index.html','/manifest.webmanifest','/icon.svg','/icon-192.png','/icon-512.png','/icon-maskable-192.png','/icon-maskable-512.png','/apple-touch-icon.png','/ICON_LICENSES.txt','/AUDIO_LICENSES.txt','/sw.js','/version.json',...assets,...fonts,...audio];
      const source=fs.readFileSync('scripts/sw-template.js','utf8').replace('__CACHE__',JSON.stringify(version)).replace('__FILES__',JSON.stringify(precacheFiles(['/',...files])));
      new Script(source,{filename:'sw.js'});
      fs.writeFileSync(path.join(outputDirectory,'sw.js'),source);
      const packageVersion=JSON.parse(fs.readFileSync('package.json','utf8')).version;
      fs.writeFileSync(path.join(outputDirectory,'version.json'),JSON.stringify({buildId,version:packageVersion}));
      writeReleaseManifest(outputDirectory,{buildId,version:packageVersion,commit:releaseCommit(),files});
    }}],
});
