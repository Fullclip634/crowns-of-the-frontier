import * as THREE from 'three';
import {nodeRuntime} from './render-runtime.js';
import {terrainRoadPaths,strokeTaperedRoad,paintSettlementPaving} from './terrain-layout.js';
import {terrainBiome,isSnowBiome,isAridBiome,isRockyBiome,isVolcanicBiome} from './terrain-biomes.js';
import {createAtmosphereUniforms,CLOUD_SHADOW_GLSL} from './atmosphere-uniforms.js';
import {LIMESTONE_VALE} from './limestone-vale.js';

export function roadMask(land,quality='high'){
  const paths=terrainRoadPaths(land),size=quality==='low'?512:768,canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'),half=land.half,scale=size/land.worldSize;
  ctx.fillStyle='#000';ctx.fillRect(0,0,size,size);ctx.lineCap='round';ctx.lineJoin='round';
  const coastal=land.map==='coast'||land.map==='archipelago'||land.map==='templelagoon';
  const sandyBeach=!isSnowBiome(land.map)&&!isVolcanicBiome(land.map);
  const channels=land.channels?.()||[];
  if(channels.length&&typeof ctx.createImageData==='function'&&typeof ctx.putImageData==='function'){
    const mask=ctx.createImageData(size,size),pixels=mask.data;
    for(let i=3;i<pixels.length;i+=4)pixels[i]=255;
    const fade=(distance,width)=>{
      const t=Math.min(1,Math.max(0,distance/width));
      return (1-t)*(1-t)*(1+2*t);
    };
    for(const channel of channels)for(let row=0;row<size;row++){
      const z=(row+.5)/scale-half,center=channel.center+Math.sin(z*channel.frequency)*channel.bend;
      const coveWave=Math.sin(z*.11+channel.center*.7)*1.85+Math.cos(z*.23-channel.center*.4)*.95+Math.sin(z*.47)*.42;
      const bankWidth=coastal?Math.max(3.0,5.6+coveWave):Math.max(2.6,4.0+coveWave*.7);
      const left=Math.max(0,Math.floor((center-channel.width-bankWidth+half)*scale));
      const right=Math.min(size-1,Math.ceil((center+channel.width+bankWidth+half)*scale));
      for(let column=left;column<=right;column++){
        const side=(column+.5)/scale-half-center>=0?1:-1;
        const sideWave=Math.sin(z*.15*side+side*1.3)*(coastal?.75:.50);
        const distance=Math.abs((column+.5)/scale-half-center)-channel.width;
        const i=(row*size+column)*4;
        if(sandyBeach)pixels[i+1]=Math.max(pixels[i+1],236*fade(distance,Math.max(2.4,bankWidth+sideWave)));
        pixels[i+2]=Math.max(pixels[i+2],224*fade(distance+1.25,Math.max(2.0,bankWidth+sideWave*.5)));
      }
    }
    ctx.putImageData(mask,0,0);
  }
  // Red values above the lane range identify the flagstone pads; twin wheel ruts
  // stay <= 196 so cart tracks read with a grassy center crown and never trigger paving.
  for(const road of paths){
    const wheelOffset=(road.local?.62:.92)*scale,rutWidth=(road.local?.74:.96)*scale;
    strokeTaperedRoad(ctx,road.points,{half,size:land.worldSize,canvasSize:size,connected:road.connected,layers:[
      {width:(road.local?3.4:4.9)*scale,rgba:t=>`rgba(196,0,0,${(.28*t).toFixed(3)})`},
      {width:(road.local?1.2:1.6)*scale,rgba:t=>`rgba(196,0,0,${(.30*t).toFixed(3)})`},
      {width:rutWidth,offset:-wheelOffset,rgba:t=>`rgba(196,0,0,${(.82*t).toFixed(3)})`},
      {width:rutWidth,offset:wheelOffset,rgba:t=>`rgba(196,0,0,${(.82*t).toFixed(3)})`},
    ],gravelColor:a=>`rgba(196,0,0,${a.toFixed(3)})`});
  }
  paintSettlementPaving(ctx,land,half,scale,true);
  ctx.fillStyle='#000';
  for(const edge of [0,size-1]){ctx.fillRect(edge,0,1,size);ctx.fillRect(0,edge,size,1);}
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.NoColorSpace;return texture;
}

export function applyTerrainShading(material,land,quality,surfaces,dimensions,atmosphere=null){
  const grass=surfaces.grass;if(!grass?.color)return;
  const soil=surfaces.soil||grass,rock=surfaces.rock||grass,paving=surfaces.paving||surfaces.stone||rock,normal=quality!=='low'&&grass.normal;
  material.bumpMap?.dispose();material.bumpMap=null;
  material.normalMap=normal||null;material.roughnessMap=null;
  const biome=terrainBiome(land.map),snow=isSnowBiome(land.map),arid=isAridBiome(land.map),volcanic=Boolean(biome.ash),rocky=isRockyBiome(land.map);
  const limestoneVale=land.map===LIMESTONE_VALE;
  const shore=!snow&&!volcanic&&((land.channels?.()?.length||0)>0||land.map==='coast'||land.map==='archipelago');
  const amount=snow?.82:arid?.90:rocky?.92:limestoneVale?.90:.88;
  for(const texture of material.frontierOwnedTextures||[])texture.dispose();
  const roads=roadMask(land,quality);material.frontierOwnedTextures=[roads];
  const atm=atmosphere||createAtmosphereUniforms();
  const lowDetail=quality==='low';
  const uniforms={
    grass:{value:grass.color},soil:{value:soil.color||grass.color},rock:{value:rock.color||grass.color},
    paving:{value:paving.color||rock.color||grass.color},
    grassNormal:{value:normal||null},soilNormal:{value:normal?(soil.normal||grass.normal):null},rockNormal:{value:normal?(rock.normal||grass.normal):null},
    grassArm:{value:quality==='high'?grass.arm||null:null},soilArm:{value:quality==='high'?soil.arm||grass.arm||null:null},rockArm:{value:quality==='high'?rock.arm||grass.arm||null:null},
    scale:{value:new THREE.Vector3(land.renderSize/(dimensions.grass||2),land.renderSize/(dimensions.soil||1.3),land.renderSize/(dimensions.rock||90))},
    amount:{value:amount},tint:{value:new THREE.Color(snow?0xf8fbff:volcanic?0xdce0e8:arid?0xf6e6c8:rocky?0xe5e7df:limestoneVale?0xf2f0dc:0xe8edd8)},grassTint:{value:new THREE.Color(biome.grassTint)},
    soilTint:{value:new THREE.Color(snow?0xdbe6ec:volcanic?0x78767d:arid?0xd6ae72:limestoneVale?0xe2be7c:shore?0xdecb9c:0xc6b89a)},
    macroReference:{value:new THREE.Color(biome.ground[0])},macroStrength:{value:snow?.38:1},
    cliffTint:{value:new THREE.Color(biome.cliff||0x86847c)},
    plazaTint:{value:new THREE.Color(biome.plaza||0x9d998c)},
    biomeFlags:{value:new THREE.Vector4(snow?1:0,arid&&!volcanic?1:0,volcanic?1:0,shore?1:0)},
    limestoneVale,
    roads:{value:roads},
    cloudMap:atm.cloudMap,cloudOffset:atm.cloudOffset,cloudScale:atm.cloudScale,cloudStrength:atm.cloudStrength,
    wetness:atm.wetness,iblSky:atm.iblSky,
    atmosphere:atm,
    lowDetail,
  };
  material.frontierTerrainUniforms=uniforms;
  material.defines={...material.defines};delete material.defines.FRONTIER_TERRAIN_ARM;
  if(quality==='high')material.defines.FRONTIER_TERRAIN_ARM='';
  if(material.isNodeMaterial){nodeRuntime().terrain(material,uniforms);return;}
  const desert=arid&&!volcanic;
  const beachDeclGlsl=shore
    ? 'float terrainBeach = smoothstep(0.06, 0.76, roadSample.g + edgeNoise * 0.55 * roadSample.g) * (1.0 - smoothstep(0.32, 0.80, terrainBlend.z)) * (1.0 - terrainRoad * 0.85);'
    : 'float terrainBeach = 0.0;';
  const grassGlsl=snow ? `
      // Real CC0 snow_02 albedo with cool glacial wind-drifted troughs and bright sunlit alpine crests.
      float driftWave = sin(vTerrainWorldPos.x * 0.34 - vTerrainWorldPos.z * 0.17 + sin(vTerrainWorldPos.z * 0.12) * 1.5);
      float snowSparkle = sin(vTerrainWorldPos.x * 5.6 + vTerrainWorldPos.z * 4.8) * cos(vTerrainWorldPos.z * 5.2 - vTerrainWorldPos.x * 4.3);
      vec3 snowTint = mix(vec3(0.84, 0.93, 1.04), vec3(1.13, 1.15, 1.18), smoothstep(-0.60, 0.60, driftWave));
      vec3 lushGrass = grassSample * snowTint * (0.98 + 0.055 * snowSparkle) * mix(vec3(1.0), terrainMacro, 0.45);`
    : desert ? `
      // Real CC0 sand_01 albedo with wind-carved dune ridges and warm dry ochre grit.
      float sandRipple = sin(vTerrainWorldPos.x * 2.9 + vTerrainWorldPos.z * 1.2 + sin(vTerrainWorldPos.z * 0.42) * 1.7);
      float duneCrest = sin(vTerrainWorldPos.x * 0.16 - vTerrainWorldPos.z * 0.11 + sin(vTerrainWorldPos.z * 0.08) * 1.4);
      vec3 duneShade = mix(vec3(0.88, 0.74, 0.54), vec3(1.14, 1.02, 0.80), smoothstep(-0.68, 0.68, sandRipple * 0.68 + duneCrest * 0.42));
      vec3 lushGrass = grassSample * mix(vec3(1.0), frontierTerraingrassTint * 1.20, 0.52) * duneShade * terrainMacro;`
    : volcanic ? `
      // Real CC0 weathered rock_face_03 charcoal basalt crust & wind-swept ash with readable daylight value separation.
      float ashDrift = sin(vTerrainWorldPos.x * 0.48 - vTerrainWorldPos.z * 0.36 + sin(vTerrainWorldPos.z * 0.22) * 1.6);
      float basaltGrit = sin(vTerrainWorldPos.x * 4.8 + vTerrainWorldPos.z * 3.9) * cos(vTerrainWorldPos.z * 4.3 - vTerrainWorldPos.x * 5.1);
      vec3 basaltMono = mix(vec3(dot(grassSample, vec3(0.3, 0.59, 0.11))), grassSample, 0.38);
      vec3 lushGrass = mix(basaltMono, soilSample * 0.72, 0.14) * frontierTerraingrassTint * mix(vec3(0.76, 0.78, 0.83), vec3(1.16, 1.14, 1.18), smoothstep(-0.52, 0.52, ashDrift)) * (0.94 + 0.08 * basaltGrit) * terrainMacro;`
    : limestoneVale ? `
      // Chapter XX exclusive AoE2:DE painterly ground: vibrant sunlit emerald-lime glades organically
      // interwoven with warm golden-ochre worn dirt clearings and crisp ragged grass-tuft borders.
      float cloverDapple = sin(vTerrainWorldPos.x * 0.34 + vTerrainWorldPos.z * 0.28) * cos(vTerrainWorldPos.x * 0.24 - vTerrainWorldPos.z * 0.40);
      float gladeTone = sin(vTerrainWorldPos.x * 0.095 - vTerrainWorldPos.z * 0.115 + sin(vTerrainWorldPos.x * 0.055) * 1.8);
      float tuftGrain = sin(vTerrainWorldPos.x * 3.1 + cos(vTerrainWorldPos.z * 2.4)) * cos(vTerrainWorldPos.z * 2.9 - sin(vTerrainWorldPos.x * 2.2));
      float fineGrain = sin(vTerrainWorldPos.x * 7.6 - vTerrainWorldPos.z * 6.8) * cos(vTerrainWorldPos.z * 7.1 + vTerrainWorldPos.x * 5.9);
      vec3 meadowPalette = mix(vec3(0.56, 0.84, 0.48), vec3(1.18, 1.32, 0.68), smoothstep(-0.54, 0.52, cloverDapple * 0.56 + gladeTone * 0.48));
      vec3 emeraldTurf = grassSample * frontierTerraingrassTint * terrainMacro * meadowPalette * (0.94 + 0.12 * tuftGrain + 0.05 * fineGrain);
      vec2 valeWarp = vTerrainWorldPos.xz * 0.068 + vec2(
        sin(vTerrainWorldPos.z * 0.092 + cos(vTerrainWorldPos.x * 0.074) * 1.45) * 0.92,
        cos(vTerrainWorldPos.x * 0.088 - sin(vTerrainWorldPos.z * 0.078) * 1.35) * 0.92
      );
      float valeFieldA = sin(valeWarp.x * 1.72 + cos(valeWarp.y * 1.48)) * cos(valeWarp.y * 1.56 - sin(valeWarp.x * 1.36));
      float valeFieldB = sin(vTerrainWorldPos.x * 0.19 - vTerrainWorldPos.z * 0.15 + valeFieldA * 1.6);
      float valeGrassLuma = dot(grassSample, vec3(0.3, 0.59, 0.11));
      float valeDirtMask = smoothstep(0.16, 0.56, valeFieldA * 0.66 + valeFieldB * 0.26 + (0.48 - valeGrassLuma) * 0.36 + tuftGrain * 0.08) * (1.0 - smoothstep(0.28, 0.70, terrainBlend.z));
      float valeDirtCore = smoothstep(0.34, 0.82, valeDirtMask);
      vec3 valeSoilTex = mix(vec3(dot(soilSample, vec3(0.3, 0.59, 0.11))), soilSample, 0.65);
      vec3 valeOchreRim = valeSoilTex * vec3(1.20, 0.86, 0.44);
      vec3 valeOchreSun = valeSoilTex * vec3(1.48, 1.16, 0.64) * (0.95 + 0.09 * fineGrain);
      vec3 valeOchre = mix(valeOchreRim, valeOchreSun, valeDirtCore) * mix(vec3(1.0), terrainMacro, 0.40);
      vec3 lushGrass = mix(emeraldTurf, valeOchre, valeDirtMask * 0.90);`
    : `
      float cloverDapple = sin(vTerrainWorldPos.x * 0.38 + vTerrainWorldPos.z * 0.31) * cos(vTerrainWorldPos.x * 0.27 - vTerrainWorldPos.z * 0.44);
      float gladeTone = sin(vTerrainWorldPos.x * 0.11 - vTerrainWorldPos.z * 0.14 + sin(vTerrainWorldPos.x * 0.06) * 1.6);
      float tuftGrain = sin(vTerrainWorldPos.x * 3.1 + cos(vTerrainWorldPos.z * 2.4)) * cos(vTerrainWorldPos.z * 2.9 - sin(vTerrainWorldPos.x * 2.2));
      float fineGrain = sin(vTerrainWorldPos.x * 7.6 - vTerrainWorldPos.z * 6.8) * cos(vTerrainWorldPos.z * 7.1 + vTerrainWorldPos.x * 5.9);
      vec3 meadowPalette = mix(vec3(0.82, 0.92, 0.80), vec3(1.10, 1.14, 0.88), smoothstep(-0.48, 0.52, cloverDapple * 0.72 + gladeTone * 0.34));
      vec3 lushGrass = grassSample * frontierTerraingrassTint * terrainMacro * meadowPalette * (0.95 + 0.10 * tuftGrain + 0.045 * fineGrain);`;
  const rockGlsl=volcanic ? `
      float crevice = frontierVolcanicFissure(vTerrainWorldPos);
      float ledgeDust = smoothstep(0.66, 0.91, vTerrainNormalY);
      vec3 obsidianRock = mix(vec3(dot(rockSample, vec3(0.3, 0.59, 0.11))), rockSample, 0.35);
      vec3 rawRock = obsidianRock * frontierTerraincliffTint * strata * (1.0 - crevice * 0.48);
      // Sculpted charcoal-slate basalt with localized molten magma veins along rocky slopes & volcanic fissures.
      rawRock *= vec3(0.86, 0.88, 0.94);
      float slopeCrag = 1.0 - smoothstep(0.80, 0.96, vTerrainNormalY);
      float emberMask = smoothstep(0.36, 0.88, crevice) * smoothstep(0.46, 0.84, terrainBlend.z) * (0.06 + 0.94 * slopeCrag);
      float coreHot = smoothstep(0.64, 0.95, crevice) * emberMask;
      rawRock += (vec3(1.85, 0.36, 0.04) * emberMask * 0.82 + vec3(2.30, 1.18, 0.30) * coreHot * 0.80);`
    : `
      float creviceA = smoothstep(0.34, 0.88, abs(sin(vTerrainWorldPos.x * 1.65 - vTerrainWorldPos.y * 2.8) * cos(vTerrainWorldPos.z * 1.65 + vTerrainWorldPos.y * 2.5)));
      float vertFissure = 1.0 - smoothstep(0.05, 0.34, abs(sin(vTerrainWorldPos.x * 1.15 + vTerrainWorldPos.z * 0.95 + sin(vTerrainWorldPos.y * 1.2) * 0.45)));
      float crevice = clamp(creviceA * 0.72 + vertFissure * 0.52 * (1.0 - vTerrainNormalY), 0.0, 1.0);
      float ledgeDust = smoothstep(0.72, 0.93, vTerrainNormalY);
      float rimHighlight = smoothstep(0.54, 0.72, vTerrainNormalY) * (1.0 - smoothstep(0.76, 0.92, vTerrainNormalY));
      vec3 rawRock = rockSample * frontierTerraincliffTint * strata * (1.0 - crevice * 0.50);
      rawRock = mix(rawRock, rawRock * vec3(1.16, 1.12, 1.01) + vec3(0.06, 0.05, 0.03), rimHighlight * 0.65);`;
  const beachSoilGlsl=shore ? `
      if (terrainBeach > 0.01) {
        // Warm sunlit AoE2:DE golden-cream sandy riverbank & cove beach with damp swash darkening at the waterline.
        float swashRipple = sin(vTerrainWorldPos.x * 2.6 + vTerrainWorldPos.z * 1.5 + sin(vTerrainWorldPos.z * 0.42) * 1.3);
        vec3 sandGrain = mix(vec3(dot(soilSample, vec3(0.3, 0.59, 0.11))), soilSample, 0.48);
        vec3 beachWarmth = mix(vec3(1.06, 0.96, 0.72), vec3(1.26, 1.16, 0.92), smoothstep(-0.65, 0.65, swashRipple));
        vec3 beachSand = sandGrain * beachWarmth * mix(1.0, 0.74, terrainShore * 0.78);
        finalSoil = mix(finalSoil, beachSand, terrainBeach);
      }` : '';
  const snowRoughGlsl=snow ? 'terrainRoughness = mix(terrainRoughness, 0.44, 0.38);' : '';
  const soilSampleGlsl=(volcanic||limestoneVale)
    ? 'vec3 soilSample = mix(texture2D(frontierTerrainsoil, soilUv).rgb, texture2D(frontierTerrainsoil, antiTileRot * (soilUv * 0.19) + vec2(0.31, 0.17)).rgb, 0.44);'
    : `vec3 soilSample = vec3(0.5);
      if (terrainBlend.y > 0.005${shore?' || terrainBeach > 0.01':''}) {
        soilSample = mix(textureGrad(frontierTerrainsoil, soilUv, soilDx, soilDy).rgb, textureGrad(frontierTerrainsoil, antiTileRot * (soilUv * 0.19) + vec2(0.31, 0.17), antiTileRot * (soilDx * 0.19), antiTileRot * (soilDy * 0.19)).rgb, 0.44);
      }`;
  const terrainSampleGlsl=lowDetail ? `
      vec3 grassSample = clamp((texture2D(frontierTerraingrass, grassUv * 0.52).rgb - 0.5) * 1.40 + 0.5, 0.05, 1.40);
      vec3 soilSample = texture2D(frontierTerrainsoil, soilUv * 0.55).rgb;
      vec3 rockSample = texture2D(frontierTerrainrock, rockUv * 5.5).rgb;`
    : `
      const mat2 antiTileRot = mat2(0.836, -0.548, 0.548, 0.836);
      vec3 grassMicro = texture2D(frontierTerraingrass, grassUv * 1.18).rgb;
      vec3 grassMeso = texture2D(frontierTerraingrass, antiTileRot * (grassUv * 0.21) + vec2(0.19, 0.43)).rgb;
      vec3 grassMacro = texture2D(frontierTerraingrass, grassUv * 0.052 + vec2(0.61, 0.27)).rgb;
      vec3 grassSample = mix(mix(grassMicro, grassMeso, 0.42), grassMacro, 0.18);
      grassSample = clamp((grassSample - 0.5) * 1.44 + 0.5, 0.05, 1.42);
      ${soilSampleGlsl}
      vec3 triW = pow(abs(vTerrainWorldNormal), vec3(4.5));
      triW /= max(triW.x + triW.y + triW.z, 0.001);
      vec3 rockSample = vec3(0.5);
      if (terrainBlend.z > 0.005) {
        vec3 rockTop = mix(textureGrad(frontierTerrainrock, rockUv * 5.5, rockDx * 5.5, rockDy * 5.5).rgb, textureGrad(frontierTerrainrock, antiTileRot * (rockUv * 13.5) + vec2(0.23, 0.41), antiTileRot * (rockDx * 13.5), antiTileRot * (rockDy * 13.5)).rgb, 0.44);
        vec3 rockSideX = textureGrad(frontierTerrainrock, vTerrainWorldPos.zy * 0.088, worldDx.zy * 0.088, worldDy.zy * 0.088).rgb;
        vec3 rockSideZ = textureGrad(frontierTerrainrock, vTerrainWorldPos.xy * 0.088 + vec2(0.37, 0.19), worldDx.xy * 0.088, worldDy.xy * 0.088).rgb;
        rockSample = rockSideX * triW.x + rockTop * triW.y + rockSideZ * triW.z;
      }`;
  const pavingTexGlsl=lowDetail
    ? 'vec3 pavingTex = textureGrad(frontierTerrainpaving, pavingUv, pavingDx, pavingDy).rgb;'
    : `vec3 pavingBase = textureGrad(frontierTerrainpaving, pavingUv, pavingDx, pavingDy).rgb;
        vec3 pavingVar = textureGrad(frontierTerrainpaving, antiTileRot * (pavingUv * 0.31) + vec2(0.41, 0.19), antiTileRot * (pavingDx * 0.31), antiTileRot * (pavingDy * 0.31)).rgb;
        vec3 pavingTex = mix(pavingBase, pavingVar, 0.22);`;
  const cloudLightGlsl=lowDetail
    ? ''
    : ' * frontierCloudLight(vTerrainWorldPos.xz, frontierTerraincloudMap, frontierTerraincloudOffset, frontierTerraincloudScale, frontierTerraincloudStrength, frontierTerrainiblSky)';
  material.onBeforeCompile=shader=>{
    for(const [key,value]of Object.entries(uniforms))if(key!=='atmosphere'&&key!=='lowDetail'&&key!=='limestoneVale')shader.uniforms['frontierTerrain'+key]=value;
    shader.vertexShader='attribute vec3 terrainMix;\nvarying vec3 vTerrainMix;\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNormal;\nvarying float vTerrainNormalY;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>','#include <color_vertex>\nvTerrainMix = terrainMix;\nvTerrainWorldPos = position;\nvTerrainWorldNormal = normalize(normal);\nvTerrainNormalY = normal.y;');
    shader.fragmentShader=`varying vec3 vTerrainMix;
      varying vec3 vTerrainWorldPos;
      varying vec3 vTerrainWorldNormal;
      varying float vTerrainNormalY;
      uniform sampler2D frontierTerraingrass;
      uniform sampler2D frontierTerrainsoil;
      uniform sampler2D frontierTerrainrock;
      uniform sampler2D frontierTerrainpaving;
      uniform sampler2D frontierTerraingrassNormal;
      uniform sampler2D frontierTerrainsoilNormal;
      uniform sampler2D frontierTerrainrockNormal;
      uniform sampler2D frontierTerraingrassArm;
      uniform sampler2D frontierTerrainsoilArm;
      uniform sampler2D frontierTerrainrockArm;
      uniform sampler2D frontierTerrainroads;
      uniform sampler2D frontierTerraincloudMap;
      uniform vec2 frontierTerraincloudOffset;
      uniform float frontierTerraincloudScale;
      uniform float frontierTerraincloudStrength;
      uniform float frontierTerrainwetness;
      uniform vec3 frontierTerrainiblSky;
      uniform vec3 frontierTerrainscale;
      uniform vec3 frontierTerraintint;
      uniform vec3 frontierTerraingrassTint;
      uniform vec3 frontierTerrainsoilTint;
      uniform vec3 frontierTerrainmacroReference;
      uniform vec3 frontierTerraincliffTint;
      uniform vec3 frontierTerrainplazaTint;
      uniform vec4 frontierTerrainbiomeFlags;
      uniform float frontierTerrainmacroStrength;
      uniform float frontierTerrainamount;
      vec3 frontierHeightBlend(vec3 weights, vec3 heights) {
        vec3 h = weights * pow(max(heights, vec3(0.06)), vec3(2.35));
        return h / max(dot(h, vec3(1.0)), 0.001);
      }
      float frontierVolcanicFissure(vec3 p) {
        // Multi-frequency jagged basalt fractures broken into localized magma pockets.
        vec2 q = p.xz * 0.34 + vec2(p.y * 0.42, -p.y * 0.36);
        vec2 warp = vec2(
          sin(q.x * 2.1 + cos(q.y * 1.9)) * 0.72 + cos(q.y * 4.3 - q.x * 3.1) * 0.28,
          cos(q.y * 2.3 - sin(q.x * 2.0)) * 0.72 + sin(q.x * 4.1 + q.y * 3.3) * 0.28
        );
        vec2 w = q + warp * 0.58;
        float jag = sin(w.x * 5.7 - w.y * 4.9) * 0.16 + cos(w.x * 8.3 + w.y * 7.1) * 0.09;
        float ridgeA = abs(sin(w.x * 1.65 + w.y * 1.05 + jag) + cos(w.x * 0.92 - w.y * 1.75 - jag));
        float ridgeB = abs(sin(w.x * 3.4 - w.y * 2.5 + jag * 1.4) + cos(w.y * 3.1 + w.x * 2.2));
        float crackA = 1.0 - smoothstep(0.015, 0.17, ridgeA);
        float crackB = (1.0 - smoothstep(0.014, 0.12, ridgeB)) * 0.50;
        // Localized volcanic pockets so fissures break naturally on ridges & ravines instead of covering flat plains.
        float pocket = smoothstep(0.42, 0.84, sin(p.x * 0.085 + cos(p.z * 0.072) * 1.8) * cos(p.z * 0.081 - sin(p.x * 0.068) * 1.5) * 0.5 + 0.5);
        return clamp(max(crackA, crackB) * pocket, 0.0, 1.0);
      }
      ${CLOUD_SHADOW_GLSL}\n`+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      vec3 terrainBlend = max(vTerrainMix, vec3(0.0));
      vec3 roadSample = texture2D(frontierTerrainroads, vMapUv * 2.0 - 0.5).rgb;
      float terrainPaving = smoothstep(0.81, 0.99, roadSample.r);
      float roadStrength = min(roadSample.r * 1.30, 1.0);
      float edgeNoise = sin(vTerrainWorldPos.x * 1.45 + vTerrainWorldPos.z * 1.15) * cos(vTerrainWorldPos.x * 0.85 - vTerrainWorldPos.z * 1.65) * 0.14;
      float terrainRoad = smoothstep(0.08, 0.88, roadStrength + edgeNoise * roadStrength);
      float terrainShore = smoothstep(0.05, 0.75, roadSample.b) * (1.0 - smoothstep(0.35, 0.85, terrainBlend.z));
      ${beachDeclGlsl}
      terrainBlend = mix(terrainBlend, vec3(0.0, 1.0, 0.0), clamp(terrainRoad * 0.78 + ${shore?'max(terrainShore, terrainBeach)':'terrainShore'} * 0.68, 0.0, 0.94));
      vec2 grassUv = vMapUv * frontierTerrainscale.x;
      vec2 soilUv = vMapUv * frontierTerrainscale.y;
      vec2 rockUv = vMapUv * frontierTerrainscale.z;
      // Compute screen-space gradients before branching on interpolated weights.
      vec2 grassDx = dFdx(grassUv), grassDy = dFdy(grassUv);
      vec2 soilDx = dFdx(soilUv), soilDy = dFdy(soilUv);
      vec2 rockDx = dFdx(rockUv), rockDy = dFdy(rockUv);
      vec3 worldDx = dFdx(vTerrainWorldPos), worldDy = dFdy(vTerrainWorldPos);
      vec2 pavingDx = worldDx.xz * 0.36, pavingDy = worldDy.xz * 0.36;
      ${terrainSampleGlsl}
      vec3 sampleLuma = vec3(dot(grassSample, vec3(0.3, 0.59, 0.11)), dot(soilSample, vec3(0.3, 0.59, 0.11)), dot(rockSample, vec3(0.3, 0.59, 0.11)) + 0.16);
      terrainBlend = frontierHeightBlend(terrainBlend, sampleLuma);
      vec3 terrainMacro = mix(vec3(1.0), clamp(diffuseColor.rgb / frontierTerrainmacroReference, vec3(0.68), vec3(1.26)), frontierTerrainmacroStrength);${grassGlsl}
      float strataWarp = sin(vTerrainWorldPos.x * 0.19) * 1.5 + cos(vTerrainWorldPos.z * 0.19) * 1.5;
      float strata = 0.84 + 0.20 * sin(vTerrainWorldPos.y * 6.4 + strataWarp) + 0.08 * cos(vTerrainWorldPos.y * 15.2 + strataWarp * 1.7);${rockGlsl}
      vec3 finalRock = mix(rawRock, lushGrass * 0.90, ledgeDust * ${snow?'0.68':desert?'0.12':volcanic?'0.16':limestoneVale?'0.52':'0.36'});
      vec3 finalSoil = soilSample * frontierTerrainsoilTint * mix(1.0, 0.70, terrainShore) * mix(1.0, 0.88, terrainRoad);${beachSoilGlsl}
      vec3 terrainColor = lushGrass * terrainBlend.x + finalSoil * terrainBlend.y + finalRock * terrainBlend.z;
      // Real 1k CC0 medieval flagstone cobblestone plazas around settlements.
      float pavingLuma = 0.5;
      float pavingAo = 1.0;
      if (terrainPaving > 0.01) {
        vec2 pavingUv = vTerrainWorldPos.xz * 0.36;
        ${pavingTexGlsl}
        pavingLuma = dot(pavingTex, vec3(0.3, 0.59, 0.11));
        pavingAo = mix(0.72, 1.04, smoothstep(0.16, 0.68, pavingLuma));
        // Subtle soil/moss in mortar seams near courtyard perimeter so plazas blend naturally.
        float mortar = 1.0 - smoothstep(0.18, 0.44, pavingLuma);
        float edgeWear = (1.0 - smoothstep(0.25, 0.88, terrainPaving)) * 0.65;
        vec3 plazaColor = pavingTex * mix(vec3(1.0), frontierTerrainplazaTint * 1.25, 0.45) * pavingAo;
        plazaColor = mix(plazaColor, finalSoil * 0.85, clamp(mortar * 0.32 + edgeWear * 0.48, 0.0, 0.75));
        terrainColor = mix(terrainColor, plazaColor, terrainPaving * 0.90);
      }
      float packedGround = terrainRoad * 0.18 * (1.0 - terrainPaving * 0.85);
      diffuseColor.rgb = mix(diffuseColor.rgb, terrainColor * frontierTerraintint, frontierTerrainamount * (1.0 - packedGround));
      float rainDarken = mix(1.0, 0.78, frontierTerrainwetness * (0.45 + 0.55 * max(terrainRoad, max(terrainPaving, terrainBlend.z))));
      diffuseColor.rgb *= rainDarken${cloudLightGlsl};`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #ifdef USE_NORMALMAP_TANGENTSPACE
      vec3 gsNormal = vec3(0.0);
      float gsWeight = 0.0;
      if (terrainBlend.x > 0.005) {
        vec3 grassNorm = mix(textureGrad(frontierTerraingrassNormal, grassUv, grassDx, grassDy).xyz, textureGrad(frontierTerraingrassNormal, grassUv * 0.17, grassDx * 0.17, grassDy * 0.17).xyz, 0.44);
        gsNormal += grassNorm * terrainBlend.x;
        gsWeight += terrainBlend.x;
      }
      if (terrainBlend.y > 0.005) {
        vec3 soilNorm = mix(textureGrad(frontierTerrainsoilNormal, soilUv, soilDx, soilDy).xyz, textureGrad(frontierTerrainsoilNormal, soilUv * 0.19, soilDx * 0.19, soilDy * 0.19).xyz, 0.40);
        gsNormal += soilNorm * terrainBlend.y;
        gsWeight += terrainBlend.y;
      }
      vec3 terrainNormal = gsWeight > 0.001 ? gsNormal / gsWeight : vec3(0.5, 0.5, 1.0);
      terrainNormal = terrainNormal * 2.0 - 1.0;
      terrainNormal.xy *= 0.68 * (1.0 - terrainPaving * 0.55);
      vec3 blendedViewNormal = normalize(tbn * terrainNormal);
      if (terrainBlend.z > 0.005) {
        // Ben Golus Whiteout triplanar normal mapping in world space (proper axis swizzle).
        vec3 wn = normalize(vTerrainWorldNormal);
        vec3 tnY = textureGrad(frontierTerrainrockNormal, rockUv * 6.5, rockDx * 6.5, rockDy * 6.5).xyz * 2.0 - 1.0;
        vec3 tnX = textureGrad(frontierTerrainrockNormal, vTerrainWorldPos.zy * 0.088, worldDx.zy * 0.088, worldDy.zy * 0.088).xyz * 2.0 - 1.0;
        vec3 tnZ = textureGrad(frontierTerrainrockNormal, vTerrainWorldPos.xy * 0.088 + vec2(0.37, 0.19), worldDx.xy * 0.088, worldDy.xy * 0.088).xyz * 2.0 - 1.0;
        float rockRelief = 1.0 - terrainPaving * 0.55;
        tnY.xy *= rockRelief; tnX.xy *= rockRelief; tnZ.xy *= rockRelief;
        // Landscape top UV has +u=+x and +v=-z, so flip tnY.y onto world Z.
        vec3 wNormX = vec3(abs(tnX.z) * wn.x, tnX.y + wn.y, tnX.x + wn.z);
        vec3 wNormY = vec3(tnY.x + wn.x, abs(tnY.z) * wn.y, -tnY.y + wn.z);
        vec3 wNormZ = vec3(tnZ.x + wn.x, tnZ.y + wn.y, abs(tnZ.z) * wn.z);
        vec3 rockWorldNormal = normalize(wNormX * triW.x + wNormY * triW.y + wNormZ * triW.z);
        vec3 rockViewNormal = normalize(mat3(viewMatrix) * rockWorldNormal);
        float rockShare = terrainBlend.z / max(gsWeight + terrainBlend.z, 0.001);
        blendedViewNormal = normalize(mix(blendedViewNormal, rockViewNormal, rockShare));
      }
      vec2 pavingBump = clamp(vec2(dFdx(pavingLuma), dFdy(pavingLuma)) * 10.0, vec2(-0.48), vec2(0.48)) * smoothstep(0.08, 0.38, terrainPaving);
      normal = normalize(blendedViewNormal + tbn * vec3(pavingBump, 0.0));
      #endif`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      float terrainAo = 1.0;
      #ifdef FRONTIER_TERRAIN_ARM
      vec2 accumArm = vec2(0.0);
      float armWeightSum = 0.0;
      if (terrainBlend.x > 0.005) {
        accumArm += textureGrad(frontierTerraingrassArm, grassUv * 0.17, grassDx * 0.17, grassDy * 0.17).rg * terrainBlend.x;
        armWeightSum += terrainBlend.x;
      }
      if (terrainBlend.y > 0.005) {
        accumArm += textureGrad(frontierTerrainsoilArm, soilUv * 0.19, soilDx * 0.19, soilDy * 0.19).rg * terrainBlend.y;
        armWeightSum += terrainBlend.y;
      }
      if (terrainBlend.z > 0.005) {
        vec2 rockArmTop = textureGrad(frontierTerrainrockArm, rockUv * 6.5, rockDx * 6.5, rockDy * 6.5).rg;
        vec2 rockArmX = textureGrad(frontierTerrainrockArm, vTerrainWorldPos.zy * 0.088, worldDx.zy * 0.088, worldDy.zy * 0.088).rg;
        vec2 rockArmZ = textureGrad(frontierTerrainrockArm, vTerrainWorldPos.xy * 0.088 + vec2(0.37, 0.19), worldDx.xy * 0.088, worldDy.xy * 0.088).rg;
        accumArm += (rockArmX * triW.x + rockArmTop * triW.y + rockArmZ * triW.z) * terrainBlend.z;
        armWeightSum += terrainBlend.z;
      }
      vec2 terrainArm = armWeightSum > 0.001 ? accumArm / armWeightSum : vec2(1.0, 0.85);
      terrainAo = mix(1.0, terrainArm.r, 0.65);
      float terrainRoughness = terrainArm.g;
      terrainRoughness = mix(terrainRoughness, 0.30, terrainShore * 0.62);
      ${snowRoughGlsl}
      float pavingRough = mix(0.92, 0.62, smoothstep(0.22, 0.78, pavingLuma));
      roughnessFactor *= mix(clamp(terrainRoughness, 0.22, 1.0), pavingRough, terrainPaving);
      #endif
      terrainAo *= mix(1.0, pavingAo, terrainPaving * 0.85);
      float wetSurface = frontierTerrainwetness * (0.35 + 0.65 * max(terrainRoad, max(terrainPaving, terrainBlend.z)));
      roughnessFactor = clamp(mix(roughnessFactor, 0.22, wetSurface * 0.74), 0.16, 1.0);`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= terrainAo;');
  };
  material.customProgramCacheKey=()=>`frontier-terrain-v17:${land.map}:${land.renderSize}:${quality}`;
  material.userData.surface='Locally bundled biome-authentic PBR grass, snow, sand, basalt, cobblestone and rocky terrain';
  material.needsUpdate=true;
}
