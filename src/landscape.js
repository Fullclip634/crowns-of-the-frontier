import {LIMESTONE_VALE,VALE_ART,isLimestoneVale} from './limestone-vale.js';
import * as THREE from 'three';
import {standardMaterial} from './render-runtime.js';
import {seededRandom} from './data.js';
import {insideMap} from './map-geometry.js';
import {GroundCover} from './ground-cover.js';
import {applyGroundSurface,retainedSurfaceTextures} from './surface-assets.js';
import {configureWaterSurface,configureWaterPalette,animateWaterSurface} from './water-surface.js';
import {WATER_WAVE_BOUND} from './water-waves.js';
import {prepareTerrainGeometry,terrainRoadPaths,strokeTaperedRoad,paintSettlementPaving} from './terrain-layout.js';
import {TerrainDetails} from './terrain-details.js';
import {terrainRelief} from './terrain-relief.js';
import {terrainGridAxis,terrainGridCoordinate} from './terrain-grid.js';
import {highlandsMeadow,terrainMeadow} from './terrain-fields.js';
import {terrainClarityPixels} from './terrain-clarity.js';
import {waterChannels,waterFords,fordAt} from './map-water.js';
import {isSnowBiome,isAridBiome,isRockyBiome,isVolcanicBiome,isJungleBiome,terrainBiome} from './terrain-biomes.js';
import {bridgeAt,bridgeDeckHeight,bridgeSpans,bridgeArtwork,bridgeOuterHalfWidth,spanZ,spanRoadHalfWidth,spanOuterHalfWidth} from './bridge-layout.js';
import {buildBridges} from './bridge-art.js';
import {shadeBattlefieldFog} from './fog-surface.js';
import {buildFrontierFeatures,updateFrontierFeatures} from './frontier-features.js';

const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
export class Landscape {
  constructor(seed,map,worldSize=160,settlements=null,startingSites=null){this.worldSize=worldSize;this.half=worldSize/2;this.renderSize=worldSize*2;this.settlements=settlements||[{x:-37,z:30},{x:37,z:-30}];this.startingSites=startingSites;this.seed=seed;this.map=map;this.phase=seededRandom(seed+751)()*Math.PI*2;}
  channels(){return this.waterChannels??=waterChannels(this.map);}
  heightAt(x,z){
    const p=this.phase;
    let h=terrainRelief(this.map,x,z,p);
    let settleBlend=1;
    for(const point of this.settlements){
      const dx=x-point.x,dz=z-point.z,d=Math.hypot(dx,dz);
      if(d<72){
        const angle=Math.atan2(dz,dx),warp=1+.15*Math.sin(angle*2+p)+.10*Math.cos(angle*3-p);
        settleBlend=Math.min(settleBlend,smooth(12,48,d*warp));
      }
    }
    if(!isLimestoneVale(this.map))h=.65+(h-.65)*settleBlend;
    for(const channel of this.channels()){
      const d=Math.abs(x-channel.center-Math.sin(z*channel.frequency)*channel.bend);
      // The water mesh and naval navigation end at the same channel width.
      // Meet water level there instead of leaving a submerged "dry" bank.
      if(d<channel.width){
        const baseBed=-1.3+1.38*smooth(Math.max(0,channel.width-3),channel.width,d);
        const sandbar=(this.map==='coast'||this.map==='archipelago'||this.map==='templelagoon')?Math.sin(z*.085+channel.center)*Math.cos(x*.21)*.20*(1-smooth(Math.max(0,channel.width-3.2),channel.width-.4,d)):0;
        let bed=Math.min(.08,baseBed+sandbar);
        // Crossable shallow river fords raise the riverbed smoothly to an ankle-deep pebble shoal!
        const ford=fordAt(this.map,x,z,3.5);
        if(ford){
          const fBlend=1-smooth(ford.halfWidth*.55,ford.halfWidth+3.5,Math.abs(z-ford.z));
          const shoal=this.map===LIMESTONE_VALE ? .24+.018*Math.cos(x*.67) : -.11;
          bed+=(shoal-bed)*fBlend;
        }
        h=bed;
      }
      else{
        const side=x>=channel.center+Math.sin(z*channel.frequency)*channel.bend?1:-1;
        const bankSpan=Math.max(6.0,7.6+Math.sin(z*.095*side+channel.center*.7+side*1.1)*1.9+Math.cos(z*.21-side*.8)*1.0);
        if(d<channel.width+bankSpan){
          const ford=this.map===LIMESTONE_VALE?fordAt(this.map,x,z,3.5):null;
          const bank=ford ? .08+.16*(1-smooth(ford.halfWidth*.55,ford.halfWidth+3.5,Math.abs(z-ford.z))) : .08;
          h=bank+(Math.max(.3,h)-bank)*smooth(channel.width,channel.width+bankSpan,d);
        }
      }
      for(const span of bridgeSpans(this.map)){
        if(Math.abs(span.center-channel.center)>10)continue;
        const cz=spanZ(span),roadW=spanRoadHalfWidth(span);
        const outward=Math.abs(x-span.center)-span.halfLength,bank=smooth(-2.2,2.8,outward)*(1-smooth(10,18,outward)),across=1-smooth(roadW+.4,roadW+5.4,Math.abs(z-cz));
        const deckBase=bridgeArtwork.baseHeight;
        h+=(deckBase-h)*bank*across;
      }
    }
    // Keep every terrain triangle adjacent to the crossing below its lowest
    // paving. The collar covers the coarsest supported grid at every quality.
    const collar=Math.max(2,this.renderSize/112+1);
    for(const span of bridgeSpans(this.map)){
      const cz=spanZ(span),outerW=spanOuterHalfWidth(span),deckBase=bridgeArtwork.baseHeight;
      const along=1-smooth(span.halfLength+collar,span.halfLength+collar+4,Math.abs(x-span.center)),across=1-smooth(outerW+collar,outerW+4+collar,Math.abs(z-cz));
      h-=Math.max(0,h-(deckBase-.24))*along*across;
    }
    const edge=Math.max(Math.abs(x),Math.abs(z)),rise=smooth(this.half-4,this.half+30,edge);
    const ridges=7+Math.pow(Math.sin(x*.043+p)*Math.cos(z*.037-p),2)*18+Math.sin((x+z)*.07)*2;
    h+=rise*ridges;
    return h;
  }
  geometry(size=this.renderSize,segments=160,offset=0){
    const geo=new THREE.PlaneGeometry(size,size,segments,segments);geo.rotateX(-Math.PI/2);
    const pos=geo.getAttribute('position'),uv=geo.getAttribute('uv'),axis=size===this.renderSize?terrainGridAxis(size,segments):null;
    for(let i=0;i<pos.count;i++){
      const x=axis?axis[i%(segments+1)]:pos.getX(i),z=axis?axis[Math.floor(i/(segments+1))]:pos.getZ(i);
      pos.setXYZ(i,x,this.heightAt(x,z)+offset,z);uv.setXY(i,(x+size/2)/size,1-(z+size/2)/size);
    }
    if(size===this.renderSize&&offset===0){this.grid={segments,size,axis,heights:Float32Array.from({length:pos.count},(_,i)=>pos.getY(i))};}
    pos.needsUpdate=true;geo.computeVertexNormals();geo.computeBoundingBox();geo.computeBoundingSphere();return geo;
  }
  surfaceHeightAt(x,z){
    const grid=this.grid;if(!grid||Math.abs(x)>this.worldSize||Math.abs(z)>this.worldSize)return this.heightAt(x,z);
    const xx=terrainGridCoordinate(x,grid),zz=terrainGridCoordinate(z,grid),ix=Math.min(grid.segments-1,Math.floor(xx)),iz=Math.min(grid.segments-1,Math.floor(zz)),u=xx-ix,v=zz-iz,stride=grid.segments+1,a=iz*stride+ix;
    const h00=grid.heights[a],h10=grid.heights[a+1],h01=grid.heights[a+stride],h11=grid.heights[a+stride+1];
    return u+v<=1?h00+u*(h10-h00)+v*(h01-h00):h11+(1-u)*(h01-h11)+(1-v)*(h10-h11);
  }
  walkableHeightAt(x,z){
    const span=bridgeAt(this.map,x,z,3);
    if(!span||Math.abs(z-spanZ(span))>spanRoadHalfWidth(span)+1e-6)return this.surfaceHeightAt(x,z);
    const distance=Math.abs(x-span.center),deckBase=bridgeArtwork.baseHeight;
    if(distance<=span.halfLength)return bridgeDeckHeight(span,x);
    const outer=span.center+Math.sign(x-span.center)*(span.halfLength+3),blend=smooth(0,3,distance-span.halfLength);
    return Math.max(this.surfaceHeightAt(x,z),deckBase+(this.surfaceHeightAt(outer,z)-deckBase)*blend);
  }
  walkableSampleAt(x,z,output){
    const span=bridgeAt(this.map,x,z,3),grid=this.grid;
    if(!grid||Math.abs(x)>this.worldSize||Math.abs(z)>this.worldSize||span&&Math.abs(z-spanZ(span))<=spanRoadHalfWidth(span)+1e-6){
      output.height=this.walkableHeightAt(x,z);output.dx=(this.walkableHeightAt(x+.05,z)-this.walkableHeightAt(x-.05,z))/.1;output.dz=(this.walkableHeightAt(x,z+.05)-this.walkableHeightAt(x,z-.05))/.1;return output;
    }
    const xx=terrainGridCoordinate(x,grid),zz=terrainGridCoordinate(z,grid),ix=Math.min(grid.segments-1,Math.floor(xx)),iz=Math.min(grid.segments-1,Math.floor(zz)),u=xx-ix,v=zz-iz,stride=grid.segments+1,a=iz*stride+ix;
    const h00=grid.heights[a],h10=grid.heights[a+1],h01=grid.heights[a+stride],h11=grid.heights[a+stride+1],width=grid.axis?grid.axis[ix+1]-grid.axis[ix]:grid.size/grid.segments,depth=grid.axis?grid.axis[iz+1]-grid.axis[iz]:grid.size/grid.segments;
    if(u+v<=1){output.height=h00+u*(h10-h00)+v*(h01-h00);output.dx=(h10-h00)/width;output.dz=(h01-h00)/depth;}
    else{output.height=h11+(1-u)*(h01-h11)+(1-v)*(h10-h11);output.dx=(h11-h01)/width;output.dz=(h11-h10)/depth;}
    return output;
  }
  rayPoint(ray){
    // Sample the actual triangulated surface; never command on an invisible y=0 plane.
    let previous=null;
    for(let distance=0;distance<=Math.max(400,this.renderSize*1.5);distance+=2){const x=ray.origin.x+ray.direction.x*distance,y=ray.origin.y+ray.direction.y*distance,z=ray.origin.z+ray.direction.z*distance;
      if(Math.abs(x)>this.worldSize||Math.abs(z)>this.worldSize){previous=null;continue;}
      const delta=y-this.walkableHeightAt(x,z);
      if(delta<=0&&previous!==null){let lo=previous,hi=distance;for(let i=0;i<11;i++){const mid=(lo+hi)/2,xx=ray.origin.x+ray.direction.x*mid,zz=ray.origin.z+ray.direction.z*mid,yy=ray.origin.y+ray.direction.y*mid;if(yy>this.walkableHeightAt(xx,zz))lo=mid;else hi=mid;}const point=ray.at((lo+hi)/2,new THREE.Vector3());return insideMap(point.x,point.z,this.worldSize)?point:null;}
      previous=distance;
    }
    return null;
  }
  waterGeometry(channel,quality='low'){
    const vertices=[],uv=[],depth=[],shore=[],pier=[],indices=[],across=quality==='low'?8:Math.max(8,Math.ceil(channel.width*2/1.4)),length=this.worldSize/2;
    const spans=bridgeSpans(this.map).filter(s=>Math.abs(s.center-channel.center)<=10);
    // Give the shallow water more samples without adding rows or triangles.
    const offsets=Array.from({length:across+1},(_,col)=>{
      const u=2*col/across-1;
      return channel.width*u*(1+.44*(1-Math.abs(u)));
    });
    for(let row=0;row<=length;row++){const z=-this.half+row*2,mid=channel.center+Math.sin(z*channel.frequency)*channel.bend;
      for(const offset of offsets){
        const x=mid+offset;vertices.push(x,.08,z);uv.push(1+offset/channel.width,row*.07);
        depth.push(Math.max(0,.08-this.surfaceHeightAt(x,z)));shore.push(channel.width-Math.abs(offset));
        let wake=0;
        for(const span of spans){
          const cz=spanZ(span);
          if(z>cz-bridgeOuterHalfWidth-3.5&&z<cz+bridgeOuterHalfWidth+9.5){
            // Bridge stone piers sit at +-halfLength*.48 and abutments at +-halfLength*.92; emit animated wake downstream (+z).
            for(const px of [span.center-span.halfLength*.48,span.center+span.halfLength*.48,span.center-span.halfLength*.90,span.center+span.halfLength*.90]){
              const dx=Math.abs(x-px),dz=z-(cz+bridgeOuterHalfWidth*.35);
              const spread=dz>0?1.35+dz*.26:1.35;
              const along=dz>0?Math.max(0,1-dz/9.0):Math.max(0,1-Math.abs(dz)/4.2);
              const acrossW=Math.max(0,1-dx/spread);
              wake=Math.max(wake,acrossW*acrossW*along);
            }
          }
        }
        pier.push(wake);
      }
    }
    for(let row=0;row<length;row++)for(let col=0;col<across;col++){const a=row*(across+1)+col,b=a+across+1;indices.push(a,b,a+1,b,b+1,a+1);}
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('frontierWaterDepth',new THREE.Float32BufferAttribute(depth,1));geo.setAttribute('frontierWaterShore',new THREE.Float32BufferAttribute(shore,1));geo.setAttribute('frontierWaterPier',new THREE.Float32BufferAttribute(pier,1));geo.setIndex(indices);geo.computeVertexNormals();
    geo.computeBoundingBox();geo.boundingBox.min.y-=WATER_WAVE_BOUND;geo.boundingBox.max.y+=WATER_WAVE_BOUND;
    geo.computeBoundingSphere();geo.boundingSphere.radius+=WATER_WAVE_BOUND;return geo;
  }
}

function groundMap(landscape,quality='high',barriers=null){
  const mapSize=quality==='low'?768:1536,pxScale=mapSize/1536;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=mapSize;
  const ctx=canvas.getContext('2d'),rng=seededRandom(landscape.seed+818),size=landscape.renderSize,half=size/2;
  const highlands=landscape.map==='highlands',meadowAt=highlands?highlandsMeadow:terrainMeadow;
  const winter=isSnowBiome(landscape.map),arid=isAridBiome(landscape.map),rocky=isRockyBiome(landscape.map),palette=terrainBiome(landscape.map).ground;
  const field=document.createElement('canvas');field.width=field.height=256;const fieldContext=field.getContext('2d'),pixels=fieldContext.createImageData(256,256),colors=palette.map(hex=>[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16)));
  for(let row=0;row<256;row++)for(let column=0;column<256;column++){
    const value=meadowAt((column+.5)/256*size-half,(row+.5)/256*size-half,landscape.phase),a=value<.5?colors[2]:colors[0],b=value<.5?colors[0]:colors[1],blend=value<.5?value*2:(value-.5)*2,index=(row*256+column)*4;
    for(let component=0;component<3;component++)pixels.data[index+component]=a[component]+(b[component]-a[component])*blend;
    pixels.data[index+3]=255;
  }
  fieldContext.putImageData(pixels,0,0);ctx.drawImage(field,0,0,mapSize,mapSize);
  // Real elevation-derived shading: ridges catch warm light, lee slopes fall
  // into cool shadow, and steep faces expose bedrock. One merged texture.
  const clarity=terrainClarityPixels(landscape),res=clarity.resolution;
  const overlay=document.createElement('canvas');overlay.width=overlay.height=res;const overlayContext=overlay.getContext('2d');
  overlayContext.putImageData(new ImageData(clarity.relief,res,res),0,0);ctx.drawImage(overlay,0,0,mapSize,mapSize);
  overlayContext.putImageData(new ImageData(clarity.rock,res,res),0,0);ctx.drawImage(overlay,0,0,mapSize,mapSize);
  // Coherent, restrained grain: the old 38k single-pixel speckles read as mud.
  const volcanicGround=isVolcanicBiome(landscape.map);
  const grain=winter?['#d6cf9310','#2f492210']:arid?['#e8d3a414','#8a6b3a12']:rocky?['#b9b8aa12','#3c3a3410']:['#c3d2a912','#254d2a0e'];
  const grainCount=quality==='low'?3500:9000;
  for(let i=0;i<grainCount;i++){ctx.fillStyle=grain[i%2];ctx.fillRect(rng()*mapSize,rng()*mapSize,(1+rng()*2)*pxScale,(1+rng()*3)*pxScale);}
  // Natural feathered biome mottling (sunlit clover clearings, mossy woodland glades,
  // warm dune drifts, glacial snowbanks & dark volcanic ash pockets) for organic realism!
  const patchPalette=winter?['rgba(238,246,252,0.16)','rgba(148,176,188,0.14)']
    :volcanicGround?['rgba(72,72,80,0.16)','rgba(16,16,20,0.22)']
    :arid?['rgba(236,204,142,0.17)','rgba(156,118,68,0.14)']
    :rocky?['rgba(154,174,126,0.14)','rgba(92,108,82,0.13)']
    :['rgba(154,202,98,0.13)','rgba(46,94,44,0.12)'];
  for(let i=0;i<44;i++){
    const px=rng()*mapSize,py=rng()*mapSize,rad=(48+rng()*128)*pxScale;
    const grad=ctx.createRadialGradient(px,py,rad*.08,px,py,rad);
    grad.addColorStop(0,patchPalette[i%2]);
    grad.addColorStop(1,'rgba(0,0,0,0)');
    ctx.fillStyle=grad;ctx.beginPath();ctx.arc(px,py,rad,0,Math.PI*2);ctx.fill();
  }
  const scale=mapSize/size;
  if(landscape.map===LIMESTONE_VALE&&typeof ctx.createRadialGradient==='function'){
    // Chapter XX exclusive AoE2:DE painterly surface brushwork: sunlit golden-ochre dirt clearings,
    // lush spring-emerald meadow glows, deep mossy woodland shadow pockets & grounded cliff-foot humus.
    const valeRng=seededRandom(landscape.seed+2048);
    const valeBrush=[
      ['rgba(218,174,98,0.34)','rgba(196,148,76,0.12)'],
      ['rgba(154,210,74,0.24)','rgba(118,176,58,0.08)'],
      ['rgba(30,68,24,0.26)','rgba(42,84,32,0.08)'],
    ];
    for(let i=0;i<92;i++){
      const wx=(valeRng()-.5)*landscape.worldSize*.96,wz=(valeRng()-.5)*landscape.worldSize*.96;
      const px=(wx+half)*scale,py=(wz+half)*scale,rad=(16+valeRng()*38)*scale;
      const [c0,c1]=valeBrush[i%valeBrush.length];
      const grad=ctx.createRadialGradient(px,py,rad*.10,px,py,rad);
      grad.addColorStop(0,c0);grad.addColorStop(.58,c1);grad.addColorStop(1,'rgba(0,0,0,0)');
      ctx.fillStyle=grad;ctx.beginPath();ctx.arc(px,py,rad,0,Math.PI*2);ctx.fill();
    }
    // Warm sunlit worn village aprons around both starting hilltops & crossing glades
    for(const site of landscape.startingSites||[]){
      const sx=(site.x+half)*scale,sz=(site.z+half)*scale,rad=(site.r*2.4+5.5)*scale;
      const grad=ctx.createRadialGradient(sx,sz,rad*.14,sx,sz,rad);
      grad.addColorStop(0,'rgba(212,168,96,0.42)');
      grad.addColorStop(.55,'rgba(186,144,78,0.18)');
      grad.addColorStop(1,'rgba(0,0,0,0)');
      ctx.fillStyle=grad;ctx.beginPath();ctx.arc(sx,sz,rad,0,Math.PI*2);ctx.fill();
    }
    // Ground every sculpted Blender limestone cliff seamlessly into valley humus
    for(const site of VALE_ART){
      if(site.follow)continue;
      const cx=(site.x+half)*scale,cz=(site.z+half)*scale,rad=Math.max(site.width,site.depth)*.76*scale;
      const grad=ctx.createRadialGradient(cx,cz,rad*.22,cx,cz,rad);
      grad.addColorStop(0,'rgba(36,46,28,0.44)');
      grad.addColorStop(.62,'rgba(56,64,42,0.18)');
      grad.addColorStop(1,'rgba(0,0,0,0)');
      ctx.fillStyle=grad;ctx.beginPath();ctx.arc(cx,cz,rad,0,Math.PI*2);ctx.fill();
    }
  }
  const shore=landscape.map==='coast'||landscape.map==='archipelago'||landscape.map==='templelagoon';
  const jungle=isJungleBiome(landscape.map);
  for(const channel of landscape.channels()){
    ctx.lineCap='round';ctx.lineJoin='round';
    // Warm sunlit AoE2:DE golden sandy riverbanks & coastal coves across all temperate/tropical waterways!
    const bankBands=winter
      ? [[12,'#b8c8cc',.50],[7.2,'#ddeaf0',.92]]
      : volcanicGround
        ? [[11,'#463c38',.55],[5.8,'#5d5048',.90]]
        : arid
          ? [[13,'#c4a068',.50],[7.4,'#e4ca90',.90]]
          : shore
            ? (jungle?[[18,'#e0ca88',.42],[12.0,'#f7ecc2',.86],[5.2,'#e5d098',1]]:[[16.5,'#d8c288',.42],[10.8,'#f3e6ba',.86],[4.6,'#decb96',1]])
            : [[13.5,'#ccb882',.40],[8.4,'#efe2b6',.82],[3.8,'#dac692',1]];
    for(const [extra,color,alpha] of bankBands){
      ctx.beginPath();
      for(let z=-half;z<=half;z+=3){
        const cx=channel.center+Math.sin(z*channel.frequency)*channel.bend;
        const cove=Math.sin(z*.11+channel.center*.7)*2.2+Math.cos(z*.23-channel.center*.4)*1.1+Math.sin(z*.15+1.3)*.75;
        const px=(cx+channel.width+extra*.5+cove+half)/size*mapSize,py=(z+half)/size*mapSize;
        if(z===-half)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      }
      for(let z=half;z>=-half;z-=3){
        const cx=channel.center+Math.sin(z*channel.frequency)*channel.bend;
        const cove=Math.sin(z*.11+channel.center*.7)*2.2+Math.cos(z*.23-channel.center*.4)*1.1-Math.sin(z*.15-1.3)*.75;
        ctx.lineTo((cx-channel.width-extra*.5-cove+half)/size*mapSize,(z+half)/size*mapSize);
      }
      ctx.closePath();ctx.globalAlpha=alpha;ctx.fillStyle=color;ctx.fill();
    }
    ctx.globalAlpha=1;
  }
  // Paint bright sandy/pebbly shallow river fords clearly across walkable crossings!
  for(const ford of waterFords(landscape.map)){
    const ch=landscape.channels().find(c=>c.center===ford.center);
    const mid=ch?ch.center+Math.sin(ford.z*ch.frequency)*ch.bend:ford.center;
    const fx=(mid+half)*scale,fz=(ford.z+half)*scale,fw=ford.halfLength*1.15*scale,fh=ford.halfWidth*1.05*scale;
    const grad=ctx.createRadialGradient(fx,fz,fh*.15,fx,fz,Math.max(fw,fh));
    grad.addColorStop(0,winter?'rgba(220,234,242,0.92)':jungle?'rgba(246,234,186,0.96)':'rgba(238,220,170,0.96)');
    grad.addColorStop(.68,winter?'rgba(186,208,218,0.68)':jungle?'rgba(210,228,184,0.66)':'rgba(206,194,148,0.66)');
    grad.addColorStop(1,'rgba(180,170,132,0)');
    ctx.save();ctx.translate(fx,fz);ctx.scale(fw/Math.max(fw,fh),fh/Math.max(fw,fh));
    ctx.fillStyle=grad;ctx.beginPath();ctx.arc(0,0,Math.max(fw,fh),0,Math.PI*2);ctx.fill();ctx.restore();
    if(landscape.map===LIMESTONE_VALE){
      const gravel=seededRandom(landscape.seed+917);
      for(let i=0;i<460;i++){
        const x=(gravel()-.5)*36,z=(gravel()-.5)*19;
        const edge=6.6+1.45*Math.sin(x*.35)+.65*Math.cos(x*.62);
        if(Math.abs(z)>edge||(x/19)**2+(z/9)**2>1)continue;
        const r=.17+gravel()*.40;
        ctx.fillStyle=i%3===0?'rgba(93,80,60,.55)':'rgba(228,215,186,.62)';
        ctx.beginPath();ctx.ellipse(fx+x*scale,fz+z*scale,r*1.5*scale,r*scale,x*.11,0,Math.PI*2);ctx.fill();
      }
    }
  }
  // Organic worn cart trails tinted to match each biome with tapered wilderness ends.
  const volcanic=isVolcanicBiome(landscape.map);
  const roadShoulder=highlands?[119,99,67]:volcanic?[48,42,39]:winter?[152,162,158]:arid?[148,116,70]:[134,104,64];
  const roadTrack=highlands?[179,149,105]:volcanic?[92,80,72]:winter?[198,206,200]:arid?[202,170,118]:rocky?[188,166,124]:[204,168,108];
  for(const road of terrainRoadPaths(landscape)){
    const wheelSpacing=road.local?.57:.79,wheelWidth=road.local?.37:.48;
    strokeTaperedRoad(ctx,road.points,{half,size,canvasSize:mapSize,connected:road.connected,layers:[
      {width:(road.local?3.2:4.4)*scale,rgba:t=>`rgba(${roadShoulder[0]},${roadShoulder[1]},${roadShoulder[2]},${(.34*t).toFixed(3)})`},
      {width:(road.local?2.1:2.8)*scale,rgba:t=>`rgba(${roadTrack[0]},${roadTrack[1]},${roadTrack[2]},${(.84*t).toFixed(3)})`},
      ...[-wheelSpacing,wheelSpacing].map(offset=>({width:wheelWidth*scale,offset:offset*scale,rgba:t=>`rgba(${roadShoulder[0]},${roadShoulder[1]},${roadShoulder[2]},${(.55*t).toFixed(3)})`})),
    ],gravelColor:a=>`rgba(${roadTrack[0]},${roadTrack[1]},${roadTrack[2]},${a.toFixed(3)})`});
  }
  paintSettlementPaving(ctx,landscape,half,scale);
  // Subtle cliff-foot ambient occlusion & rocky scree grounding beneath mountain/cliff barrier chains (0 extra draw calls!)
  if(barriers?.length&&typeof ctx.createRadialGradient==='function'){
    const aoInner=winter?'rgba(96,120,144,0.34)':volcanic?'rgba(12,12,16,0.44)':arid?'rgba(116,82,46,0.34)':'rgba(44,50,38,0.38)';
    const aoMid=winter?'rgba(124,146,168,0.16)':volcanic?'rgba(24,24,28,0.20)':arid?'rgba(146,106,62,0.16)':'rgba(66,70,54,0.16)';
    for(const b of barriers){
      const bx=(b.x+half)*scale,bz=(b.z+half)*scale,rad=Math.max(3.6,(b.r||3.2)*(b.kind==='mountain'?1.65:1.50))*scale;
      const g=ctx.createRadialGradient(bx,bz,rad*.22,bx,bz,rad);
      g.addColorStop(0,aoInner);g.addColorStop(.60,aoMid);g.addColorStop(1,'rgba(0,0,0,0)');
      ctx.fillStyle=g;ctx.beginPath();ctx.arc(bx,bz,rad,0,Math.PI*2);ctx.fill();
    }
  }
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=quality==='low'?1:8;texture.userData.clarity=clarity.diagnostics;return texture;
}

function groundRelief(seed){
  const c=document.createElement('canvas');c.width=c.height=128;const ctx=c.getContext('2d'),rng=seededRandom(seed+11);
  ctx.fillStyle='#808080';ctx.fillRect(0,0,128,128);
  for(let i=0;i<4500;i++){const gray=70+Math.floor(rng()*120);ctx.strokeStyle=`rgb(${gray},${gray},${gray})`;const x=rng()*128,y=rng()*128;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+.4,y+2+rng()*3);ctx.stroke();}
  const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(90,90);t.anisotropy=4;return t;
}

function buildGroundMaterial(view){
  const land=view.landscape,material=standardMaterial({map:groundMap(land,view.settings.quality,view.sim?.barriers),bumpMap:groundRelief(land.seed),bumpScale:.09,roughness:1});
  applyGroundSurface(material,land,view.settings.quality,view.atmosphereUniforms);
  view.battleFog.scale.value=1/land.worldSize;
  view.fogTint?.setHex?.(land.map===LIMESTONE_VALE?0x0b1810:0x13201e);
  shadeBattlefieldFog(material,view);
  return material;
}

export function refreshGroundSurface(view){
  const ground=view.groundSurface;
  if(!ground||!view.landscape)return false;
  const previous=ground.material;
  const retained=new Set([view.fogTexture,...retainedSurfaceTextures()]);
  ground.material=buildGroundMaterial(view);
  if(previous&&previous!==ground.material){
    for(const key of ['map','bumpMap','normalMap','roughnessMap'])if(previous[key]&&!retained.has(previous[key]))previous[key].dispose();
    for(const texture of previous.frontierOwnedTextures||[])texture.dispose();
    previous.dispose();
  }
  return true;
}

export function buildLandscape(view){
  const land=view.landscape,segments=view.settings.quality==='low'?112:160,material=buildGroundMaterial(view);
  const geometry=land.geometry(land.renderSize,segments),details=prepareTerrainGeometry(geometry,land);
  geometry.setAttribute('terrainMix',new THREE.BufferAttribute(details.weights,3));view.terrainDiagnostics=details.diagnostics;
  const ground=new THREE.Mesh(geometry,material);ground.receiveShadow=true;ground.renderOrder=-1;ground.userData.landscape=true;view.terrain.add(ground);view.groundSurface=ground;
  view.waterMeshes=[];
  if(!view.materials.water.frontierWaveTime){configureWaterSurface(view.materials.water);shadeBattlefieldFog(view.materials.water,view);}
  configureWaterPalette(view.materials.water,land.map);
  for(const channel of land.channels()){
    const water=new THREE.Mesh(land.waterGeometry(channel,view.settings.quality),view.materials.water);water.userData.channel=channel;view.terrain.add(water);view.waterMeshes.push(water);
  }
  buildBridges(view);
  view.groundCover=new GroundCover(view);
  shadeBattlefieldFog(view.groundCover.mesh.material,view);
  view.terrainDetails=new TerrainDetails(view);
  for(const mat of view.terrainDetails.fogMaterials||[view.terrainDetails.mesh.material])shadeBattlefieldFog(mat,view);
  buildFrontierFeatures(view);
  if(isLimestoneVale(land.map)&&typeof window!=='undefined'){
    view.limestoneArtReady=import('./limestone-art.js')
      .then(({addLimestoneArt})=>view.landscape===land&&!view.renderingReleased&&addLimestoneArt(view))
      .catch(error=>{console.warn('Limestone Vale artwork could not load:',error.message);return false;});
  }
}

export function animateWater(view,dt=0.016){
  animateWaterSurface(view);
  updateFrontierFeatures(view,dt);
}
