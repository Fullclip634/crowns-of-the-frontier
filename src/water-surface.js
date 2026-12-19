import {LIMESTONE_VALE,LEGACY_VALE} from './limestone-vale.js';
import {Vector3} from 'three';
import {nodeRuntime} from './render-runtime.js';
import {WATER_WAVES_GLSL,waterMotionScale} from './water-waves.js';

export const WATER_PALETTES=Object.freeze({
  [LIMESTONE_VALE]:Object.freeze({shallow:0x48ded4,deep:0x16688a,opacity:.87,foam:.62}),
  [LEGACY_VALE]:Object.freeze({shallow:0x48ded4,deep:0x16688a,opacity:.87,foam:.62}),
  river:Object.freeze({shallow:0x838268,deep:0x344f3f,opacity:.94,foam:.22}),
  valley:Object.freeze({shallow:0x4cdcf0,deep:0x137bc0,opacity:.88,foam:.64}),
  rivers:Object.freeze({shallow:0x52e0f4,deep:0x117ac4,opacity:.88,foam:.68}),
  coast:Object.freeze({shallow:0x58e6f6,deep:0x0f76c0,opacity:.87,foam:.76}),
  riverland:Object.freeze({shallow:0x4cdcf0,deep:0x137bc0,opacity:.88,foam:.64}),
  archipelago:Object.freeze({shallow:0x5cebf4,deep:0x0e78bc,opacity:.85,foam:.80}),
  volcanic:Object.freeze({shallow:0x8a6a54,deep:0x3a2c2a,opacity:.96,foam:.23}),
  waterfallgorge:Object.freeze({shallow:0x5ce8fa,deep:0x117ec8,opacity:.86,foam:.78}),
  frostfallsiege:Object.freeze({shallow:0x94e6f8,deep:0x1b74b0,opacity:.89,foam:.68}),
  templelagoon:Object.freeze({shallow:0x5af4ea,deep:0x0c88b2,opacity:.83,foam:.84}),
  ironfall:Object.freeze({shallow:0x52e0f6,deep:0x1278be,opacity:.87,foam:.72}),
  threecrowns:Object.freeze({shallow:0x52e0f4,deep:0x127ac2,opacity:.88,foam:.66}),
  sunderedpass:Object.freeze({shallow:0x50def2,deep:0x1478be,opacity:.88,foam:.64}),
  deepwoodravine:Object.freeze({shallow:0x4edae8,deep:0x1374b2,opacity:.89,foam:.62}),
});

export function configureWaterPalette(material,map){
  const palette=WATER_PALETTES[map]||WATER_PALETTES.river;
  material.color.setHex(0xffffff);
  material.frontierWaterShallow.value.setHex(palette.shallow);
  material.frontierWaterDeep.value.setHex(palette.deep);
  material.frontierWaterFoam.value=palette.foam;
  material.opacity=palette.opacity;
}

// Moving volume and slope normals stay on the GPU. Depth tint and a cheap sky
// approximation use existing terrain/light data without extra scene captures.
export function configureWaterSurface(material){
  if(material.frontierWaveTime)return;
  const time=material.frontierWaveTime={value:0};
  const sky=material.frontierWaterSky={value:material.color.clone().setHex(0xc4d9df)};
  const shallow=material.frontierWaterShallow={value:material.color.clone()};
  const deep=material.frontierWaterDeep={value:material.color.clone()};
  const foam=material.frontierWaterFoam={value:0};
  const ripples=material.frontierWaterRipples={value:.075};
  const detail=material.frontierWaterDetail={value:1};
  const motion=material.frontierWaterMotion={value:1};
  const light=material.frontierWaterLight={value:1};
  const sunDir=material.frontierWaterSunDir={value:new Vector3(-48,62,32).normalize()};
  const sunColor=material.frontierWaterSunColor={value:material.color.clone().setHex(0xffe4bd)};
  if(material.map?.isCanvasTexture){material.map.dispose();material.map=null;}
  configureWaterPalette(material,'river');
  material.metalness=0;material.roughness=.18;
  if(material.isNodeMaterial){nodeRuntime().water(material);return;}
  const previous=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    previous.call(material,shader,renderer);
    shader.uniforms.frontierWaterTime=time;
    shader.uniforms.frontierWaterSky=sky;
    shader.uniforms.frontierWaterShallow=shallow;
    shader.uniforms.frontierWaterDeep=deep;
    shader.uniforms.frontierWaterFoam=foam;
    shader.uniforms.frontierWaterRipples=ripples;
    shader.uniforms.frontierWaterDetail=detail;
    shader.uniforms.frontierWaterMotion=motion;
    shader.uniforms.frontierWaterLight=light;
    shader.uniforms.frontierWaterSunDir=sunDir;
    shader.uniforms.frontierWaterSunColor=sunColor;
    shader.vertexShader=`uniform float frontierWaterTime;
      uniform float frontierWaterMotion;
      attribute float frontierWaterDepth;
      attribute float frontierWaterShore;
      attribute float frontierWaterPier;
      varying vec2 vFrontierWaterXZ;
      varying vec3 vFrontierWaterBank;
      ${WATER_WAVES_GLSL}\n`+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`#include <beginnormal_vertex>
      float frontierWaveFade = smoothstep(0.0, 1.0, frontierWaterShore) * frontierWaterMotion;
      vec3 frontierWave = frontierWaterWaves(position.xz, frontierWaterTime) * frontierWaveFade;
      objectNormal = normalize(vec3(-frontierWave.y, 1.0, -frontierWave.z));`);
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      transformed.y += frontierWave.x;
      vFrontierWaterXZ = transformed.xz;
      vFrontierWaterBank = vec3(frontierWaterDepth, frontierWaterShore, frontierWaterPier);`);
    shader.fragmentShader=`uniform vec3 frontierWaterSky;
      uniform vec3 frontierWaterShallow;
      uniform vec3 frontierWaterDeep;
      uniform float frontierWaterFoam;
      uniform float frontierWaterTime;
      uniform float frontierWaterRipples;
      uniform float frontierWaterDetail;
      uniform float frontierWaterLight;
      uniform vec3 frontierWaterSunDir;
      uniform vec3 frontierWaterSunColor;
      varying vec2 vFrontierWaterXZ;
      varying vec3 vFrontierWaterBank;
      float frontierWaterNoise(vec2 point) {
        vec2 cell = floor(point), f = fract(point); f = f * f * (3.0 - 2.0 * f);
        vec3 p = fract(vec3(cell.xyx) * 0.1031); p += dot(p, p.yzx + 33.33);
        float a = fract((p.x + p.y) * p.z);
        p = fract(vec3((cell + vec2(1.0, 0.0)).xyx) * 0.1031); p += dot(p, p.yzx + 33.33);
        float b = fract((p.x + p.y) * p.z);
        p = fract(vec3((cell + vec2(0.0, 1.0)).xyx) * 0.1031); p += dot(p, p.yzx + 33.33);
        float c = fract((p.x + p.y) * p.z);
        p = fract(vec3((cell + vec2(1.0, 1.0)).xyx) * 0.1031); p += dot(p, p.yzx + 33.33);
        float d = fract((p.x + p.y) * p.z);
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }\n`+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float frontierShore = vFrontierWaterBank.y;
      float frontierDepth = min(max(0.0, vFrontierWaterBank.x), frontierShore * 1.6);
      float frontierChannelDepth = max(frontierDepth, frontierShore * 0.44);
      float frontierAbsorption = 1.0 - exp(-frontierChannelDepth * 1.55);
      // Spectral Beer-Lambert transmittance: red absorbs faster than green/blue for sunlit AoE2:DE turquoise clarity.
      vec3 frontierTransmit = exp(-frontierChannelDepth * vec3(2.10, 1.12, 0.74));
      float frontierCurrent = sin(vFrontierWaterXZ.x * 1.22 + sin(vFrontierWaterXZ.y * 0.34 + frontierWaterTime * 0.34) * 0.86 + vFrontierWaterXZ.y * 0.13 - frontierWaterTime * 0.55);
      // Organic wind-swept sunlit turquoise surface ripple streaks (domain-warped noise — zero regular polka-dots!)
      vec2 frontierRippleFlow = vec2(frontierWaterTime * 0.22, -frontierWaterTime * 0.14);
      float frontierWaveStreak;
      if (frontierWaterDetail > 0.5) {
        float frontierFlowWarp = frontierWaterNoise(vFrontierWaterXZ * 0.24 + frontierRippleFlow * 0.35) * 2.4;
        float frontierStreakA = frontierWaterNoise(vec2(vFrontierWaterXZ.x * 0.46 + frontierFlowWarp, vFrontierWaterXZ.y * 1.95 - frontierWaterTime * 0.44));
        float frontierStreakB = frontierWaterNoise(vec2(vFrontierWaterXZ.x * 1.20 - frontierFlowWarp * 0.65, vFrontierWaterXZ.y * 3.6 + frontierWaterTime * 0.54));
        frontierWaveStreak = smoothstep(0.54, 0.86, frontierStreakA * 0.60 + frontierStreakB * 0.40) * smoothstep(0.24, 1.15, frontierShore);
      } else {
        float frontierStreakA = frontierWaterNoise(vec2(vFrontierWaterXZ.x * 0.46 + frontierRippleFlow.x, vFrontierWaterXZ.y * 1.95 - frontierWaterTime * 0.44));
        frontierWaveStreak = smoothstep(0.54, 0.86, frontierStreakA) * smoothstep(0.24, 1.15, frontierShore);
      }
      vec3 frontierWaterBase = mix(frontierWaterDeep, frontierWaterShallow, clamp(frontierTransmit * 0.66 + (1.0 - frontierAbsorption) * 0.34, 0.0, 1.0));
      // Subtle submerged sandy/pebble bed glow visible through crystal-clear shallows.
      float frontierShallowVis = (1.0 - smoothstep(0.06, 1.18, frontierChannelDepth)) * smoothstep(0.0, 0.32, frontierShore);
      if (frontierWaterDetail > 0.5 && frontierShallowVis > 0.01) {
        float frontierBedA = frontierWaterNoise(vFrontierWaterXZ * 2.4);
        float frontierBedB = frontierWaterNoise(vFrontierWaterXZ * 6.2 + vec2(3.7, 1.9));
        float frontierPebbles = mix(frontierBedA, frontierBedB, 0.45);
        vec3 frontierBedTint = frontierWaterShallow * mix(vec3(0.92, 0.90, 0.76), vec3(1.18, 1.16, 1.02), frontierPebbles);
        frontierWaterBase = mix(frontierWaterBase, frontierBedTint, frontierShallowVis * 0.48);
      }
      diffuseColor.rgb *= frontierWaterBase * (1.03 + frontierCurrent * 0.11);
      diffuseColor.rgb += (frontierWaterShallow * 0.58 + vec3(0.36, 0.56, 0.62)) * frontierWaveStreak * 0.26 * frontierWaterLight;
      if (frontierWaterDetail > 0.5 && frontierChannelDepth < 1.65) {
        vec2 frontierWarp = vec2(
          frontierWaterNoise(vFrontierWaterXZ * 0.72 + vec2(frontierWaterTime * 0.11, -frontierWaterTime * 0.08)) - 0.5,
          frontierWaterNoise(vFrontierWaterXZ * 0.78 - vec2(frontierWaterTime * 0.09, frontierWaterTime * 0.12)) - 0.5
        ) * 0.55;
        vec2 frontierCausticUv = vFrontierWaterXZ + frontierWarp;
        float frontierCausticA = frontierWaterNoise(frontierCausticUv * 1.55 + vec2(frontierWaterTime * 0.24, frontierWaterTime * 0.15));
        float frontierCausticB = frontierWaterNoise(frontierCausticUv * 2.35 - vec2(frontierWaterTime * 0.18, -frontierWaterTime * 0.26));
        float frontierCausticC = frontierWaterNoise(frontierCausticUv * 3.8 + vec2(-frontierWaterTime * 0.21, frontierWaterTime * 0.19));
        float frontierWeb = pow(max(0.0, 1.0 - abs(frontierCausticA - frontierCausticB) * 2.15), 4.0);
        float frontierShimmer = pow(max(0.0, 1.0 - abs(frontierCausticB - frontierCausticC) * 2.3), 3.5) * 0.48;
        float frontierCaustic = (frontierWeb + frontierShimmer) * (1.0 - frontierAbsorption * 0.74) * frontierWaterLight;
        diffuseColor.rgb += (frontierWaterShallow * 0.72 + frontierWaterSunColor * 0.50) * frontierCaustic * (1.0 - smoothstep(0.68, 1.65, frontierChannelDepth)) * 0.44;
      }
      float frontierWetEdge = smoothstep(0.0, 0.56, frontierShore) * smoothstep(0.0, 0.14, frontierDepth);
      diffuseColor.a *= mix(0.26, 1.0, smoothstep(0.0, 0.80, frontierAbsorption)) * frontierWetEdge;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
      if (frontierWaterRipples > 0.0) {
        float frontierDistortion = 0.0;
        if (frontierWaterDetail > 0.5) {
          vec2 frontierFlow = vec2(frontierWaterTime * 0.09, frontierWaterTime * 0.06);
          frontierDistortion = (frontierWaterNoise(vFrontierWaterXZ * 0.30 + frontierFlow) - 0.5) * 4.1;
        }
        float frontierRippleA = cos(dot(vFrontierWaterXZ, vec2(3.7, 1.9)) + frontierWaterTime * 2.5 + frontierDistortion);
        float frontierRippleB = cos(dot(vFrontierWaterXZ, vec2(-2.1, 3.1)) - frontierWaterTime * 2.0 - frontierDistortion * 0.73);
        float frontierRippleC = cos(dot(vFrontierWaterXZ, vec2(1.3, -4.2)) + frontierWaterTime * 1.5 + frontierDistortion * 0.41);
        float frontierRippleD = frontierWaterDetail > 0.5 ? cos(dot(vFrontierWaterXZ, vec2(-3.8, -2.5)) + frontierWaterTime * 3.0 - frontierDistortion * 0.55) : 0.0;
        float frontierRippleE = frontierWaterDetail > 0.5 ? cos(dot(vFrontierWaterXZ, vec2(6.4, -5.1)) - frontierWaterTime * 3.7 + frontierDistortion * 0.62) : 0.0;
        vec2 frontierRippleSlope = frontierRippleA * vec2(0.42, 0.22) + frontierRippleB * vec2(-0.22, 0.31) + frontierRippleC * vec2(0.10, -0.27) + frontierRippleD * vec2(-0.18, -0.12) + frontierRippleE * vec2(0.11, -0.09);
        float frontierRippleCoverage = 1.0 / (1.0 + length(fwidth(vFrontierWaterXZ)) * 2.35);
        normal = normalize(normal + mat3(viewMatrix) * vec3(frontierRippleSlope.x, 0.0, frontierRippleSlope.y) * frontierWaterRipples * 1.12 * frontierRippleCoverage);
      }`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 frontierViewDir = normalize(vViewPosition);
      float frontierViewCosine = clamp(dot(normal, frontierViewDir), 0.0, 1.0);
      float frontierFresnel = 0.035 + 0.965 * pow(1.0 - frontierViewCosine, 4.4);
      vec3 frontierReflection = normalize(inverseTransformDirection(reflect(-frontierViewDir, normal), viewMatrix));
      float frontierSkyElevation = pow(clamp(frontierReflection.y, 0.0, 1.0), 0.62);
      vec3 frontierSkyGradient = mix(frontierWaterSky * 1.12, frontierWaterSky * vec3(0.52, 0.72, 0.96), frontierSkyElevation);
      float frontierReflBlend = clamp(frontierFresnel * 0.62, 0.0, 0.56) * mix(0.62, 1.0, smoothstep(0.0, 0.45, frontierShore));
      outgoingLight = mix(outgoingLight, frontierSkyGradient, frontierReflBlend);
      float frontierSunAlign = max(dot(frontierReflection, normalize(frontierWaterSunDir)), 0.0);
      float frontierGlint = pow(frontierSunAlign, 96.0) * 1.45 + pow(frontierSunAlign, 20.0) * 0.22;
      outgoingLight += frontierWaterSunColor * frontierGlint * frontierWaterLight * smoothstep(0.0, 0.32, frontierShore);
      if (frontierShore < 2.20 && frontierDepth < 0.96) {
        vec2 frontierDrift = vec2(frontierWaterTime * 0.16, -frontierWaterTime * 0.12);
        float frontierCells = frontierWaterNoise(vFrontierWaterXZ * 1.75 + frontierDrift);
        float frontierLace = frontierWaterDetail > 0.5 ? frontierWaterNoise(vFrontierWaterXZ * 4.4 - frontierDrift * 1.45) : frontierCells;
        float frontierFoamNoise = mix(frontierCells, frontierLace, 0.44);
        // Advancing & receding rhythmic surf band plus tight shoreline edge froth.
        float frontierSurfPhase = sin(frontierDepth * 6.8 - frontierWaterTime * 1.9 + frontierCells * 2.6 + dot(vFrontierWaterXZ, vec2(0.18, 0.24)));
        float frontierSurfBand = smoothstep(0.28, 0.88, frontierSurfPhase) * (1.0 - smoothstep(0.18, 0.86, frontierDepth)) * (1.0 - smoothstep(0.85, 2.20, frontierShore));
        float frontierWash = 0.12 * sin(dot(vFrontierWaterXZ, vec2(0.27, 0.58)) + frontierWaterTime * 1.15) + (frontierCells - 0.5) * 0.20;
        float frontierWaterline = (1.0 - smoothstep(0.14, 0.58, frontierDepth + frontierWash)) * (1.0 - smoothstep(0.55, 1.55, frontierShore));
        float frontierLacing = smoothstep(0.30, 0.76, frontierFoamNoise) * smoothstep(0.04, 0.20, frontierShore);
        float frontierFoamMask = clamp((frontierWaterline * 0.94 + frontierSurfBand * 0.64) * frontierLacing * frontierWaterFoam, 0.0, 0.95);
        vec3 frontierFoamColor = mix(vec3(0.88, 0.95, 0.97), vec3(0.99, 1.0, 1.0), frontierSurfBand) * frontierWaterLight;
        outgoingLight = mix(outgoingLight, frontierFoamColor, frontierFoamMask);
      }
      if (vFrontierWaterBank.z > 0.02) {
        float frontierPierWake = vFrontierWaterBank.z;
        float frontierPierPulse = 0.5 + 0.5 * sin(vFrontierWaterXZ.y * 3.8 - frontierWaterTime * 4.4 + abs(vFrontierWaterXZ.x) * 1.4);
        float frontierPierNoise = frontierWaterNoise(vFrontierWaterXZ * 2.9 - vec2(0.0, frontierWaterTime * 0.65));
        float frontierPierFoam = clamp(frontierPierWake * (0.48 + 0.52 * frontierPierPulse) * smoothstep(0.22, 0.78, frontierPierNoise + frontierPierWake * 0.35), 0.0, 0.78);
        outgoingLight = mix(outgoingLight, vec3(0.94, 0.98, 1.0) * frontierWaterLight, frontierPierFoam);
      }
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey=()=> 'frontier-water-depth-weather-v15';material.needsUpdate=true;
}

export function animateWaterSurface(view){
  const still=view.settings.reducedMotion;
  const time=view.materials.water.frontierWaveTime;if(time)time.value=still?0:view.clock;
  const sky=view.materials.water.frontierWaterSky;if(sky&&view.scene.background?.isColor)sky.value.copy(view.scene.background);
  const wet=Math.max(0,Math.min(1,view.weatherState?.amount||0));
  const quality=view.settings.quality;
  const ripples=view.materials.water.frontierWaterRipples;if(ripples)ripples.value=(quality==='high'?.103:quality==='low'?.051:.083)*(still?1:1+wet*.35);
  const detail=view.materials.water.frontierWaterDetail;if(detail)detail.value=quality==='low'?0:1;
  const motion=view.materials.water.frontierWaterMotion;if(motion)motion.value=waterMotionScale(still?0:wet);
  const light=view.materials.water.frontierWaterLight;if(light)light.value=Math.max(.18,Math.min(1,((view.sun?.intensity??2.7)+(view.hemi?.intensity??.9)*.45)/3.105));
  const sunDir=view.materials.water.frontierWaterSunDir;
  if(sunDir&&view.sun?.position){
    sunDir.value.copy(view.sun.position);
    if(view.sun.target?.position)sunDir.value.sub(view.sun.target.position);
    if(sunDir.value.lengthSq()>1e-6)sunDir.value.normalize();
  }
  const sunColor=view.materials.water.frontierWaterSunColor;if(sunColor&&view.sun?.color?.isColor)sunColor.value.copy(view.sun.color);
  const diagnostics=view.waterDiagnostics??={animation:'GPU mesh displacement',geometryUploadsPerFrame:0};
  diagnostics.meshes=view.waterMeshes?.length||0;
  diagnostics.motionScale=motion?.value||1;diagnostics.reducedMotion=!!still;
}
