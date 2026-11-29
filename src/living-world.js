import * as THREE from 'three';
import {seededRandom} from './data.js';
import {isSnowBiome,isAridBiome,isVolcanicBiome,isJungleBiome} from './terrain-biomes.js';
import {nearViewport,markInstancePrefix} from './render-batches.js';
import {standardMaterial} from './render-runtime.js';

const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const smoothstep=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
const APRON_SKIP=new Set(['wall','gate','farm','dock']);
const UP_Z=new THREE.Vector3(0,0,1);

function hash2(ix,iy){
  const n=Math.sin(ix*127.1+iy*311.7)*43758.5453123;
  return n-Math.floor(n);
}
function noise2(x,y){
  const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy;
  const ux=fx*fx*(3-2*fx),uy=fy*fy*(3-2*fy);
  const a=hash2(ix,iy),b=hash2(ix+1,iy),c=hash2(ix,iy+1),d=hash2(ix+1,iy+1);
  return a+(b-a)*ux+(c-a)*uy+(a-b-c+d)*ux*uy;
}
function fbm2(x,y,oct=3){
  let s=0,a=.5,f=1,norm=0;
  for(let i=0;i<oct;i++){s+=noise2(x*f,y*f)*a;norm+=a;a*=.5;f*=2.05;}
  return s/norm;
}

/**
 * Procedural radial medieval settlement courtyard & cobblestone apron texture:
 * organic flagstone cobbles near center transitioning smoothly into worn trodden
 * dirt and a 100% feathered outer alpha edge (zero hard square boundaries).
 */
export function settlementApronTexture(size=128){
  const data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++){
    const v=(y/(size-1))*2-1;
    for(let x=0;x<size;x++){
      const u=(x/(size-1))*2-1;
      const r=Math.hypot(u,v);
      const edgeNoise=(fbm2(u*3.4+4.1,v*3.4-2.7,3)-.5)*.26;
      const rad=r+edgeNoise;
      // Organic cobblestone paver pattern concentrated inside r < 0.72
      const gx=(u+1)*5.5,gy=(v+1)*5.5;
      const row=Math.floor(gy),stagger=(row%2)*.5;
      const cellX=gx+stagger,col=Math.floor(cellX);
      const fx=cellX-col,fy=gy-row;
      const bevel=Math.min(Math.min(fx,1-fx),Math.min(fy,1-fy));
      const mortar=smoothstep(.05,.15,bevel);
      const stoneVar=.86+hash2(col+17,row+31)*.24;
      const fine=fbm2(u*11.2,v*11.2,2);
      const cobbleZone=1-smoothstep(.42,.78,rad);
      const dirtTone=.74+fine*.22;
      const stoneTone=(.56+.44*mortar)*stoneVar*(.88+.16*fine);
      const luma=dirtTone*(1-cobbleZone)+stoneTone*cobbleZone;
      const alpha=smoothstep(.96,.48,rad)*(.74+.26*fine);
      const idx=(y*size+x)*4;
      data[idx]=Math.round(clamp(luma*228,0,255));
      data[idx+1]=Math.round(clamp(luma*214,0,255));
      data[idx+2]=Math.round(clamp(luma*186,0,255));
      data[idx+3]=Math.round(clamp(alpha*.82,0,1)*255);
    }
  }
  const tex=new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
}

/**
 * Closed low-poly 5-stalk golden medieval wheat sheaf geometry with upward-bent
 * normals and sun-ripened amber vertex color gradient (warm olive-gold root -> bright golden ear).
 */
export function wheatSheafGeometry(){
  const positions=[],normals=[],colors=[],indices=[];
  const stalks=5;
  for(let s=0;s<stalks;s++){
    const ang=(s/stalks)*Math.PI*2+.42;
    const ca=Math.cos(ang),sa=Math.sin(ang),px=-sa,pz=ca;
    const ox=ca*.11,oz=sa*.11;
    const h=.72+(s%3)*.12,lean=.20+(s%2)*.07,w=.075;
    const base=positions.length/3;
    // Closed 3-sided tapered arched wheat stalk + plump golden grain head (12 tris/stalk)
    const rings=[
      [ox,0,oz,w*.68,[.58,.48,.20]],
      [ox+ca*lean*.42,h*.54,oz+sa*lean*.42,w*1.12,[.90,.74,.28]],
      [ox+ca*lean*.84,h*.86,oz+sa*lean*.84,w*.95,[1.0,.86,.38]],
    ];
    for(const [cx,cy,cz,rw,rgb] of rings){
      positions.push(
        cx-px*rw,cy,cz-pz*rw,
        cx+px*rw,cy,cz+pz*rw,
        cx+ca*rw*.95,cy,cz+sa*rw*.95,
      );
      for(let k=0;k<3;k++)colors.push(rgb[0],rgb[1],rgb[2]);
    }
    const tipX=ox+ca*(lean+.08),tipY=h,tipZ=oz+sa*(lean+.08);
    positions.push(tipX,tipY,tipZ);
    colors.push(1.0,.93,.54);
    indices.push(base,base+2,base+1);
    for(let r=0;r<2;r++){
      const r0=base+r*3,r1=base+(r+1)*3;
      for(let k=0;k<3;k++){
        const kn=(k+1)%3;
        indices.push(r0+k,r1+k,r1+kn,r0+k,r1+kn,r0+kn);
      }
    }
    const top=base+6,tip=base+9;
    indices.push(top,tip,top+1,top+1,tip,top+2,top+2,tip,top);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const nAttr=geo.attributes.normal,n=new THREE.Vector3();
  for(let i=0;i<nAttr.count;i++){
    n.fromBufferAttribute(nAttr,i).lerp(new THREE.Vector3(0,1,0),.72).normalize();
    nAttr.setXYZ(i,n.x,n.y,n.z);
  }
  geo.computeBoundingBox();geo.computeBoundingSphere();
  return geo;
}

/**
 * Sculpted closed soaring medieval bird (hawk/raven/gull) silhouette for sky wildlife.
 */
export function soaringBirdGeometry(){
  const positions=[],colors=[],indices=[];
  const pushQuad=(a,b,c,d,rgb)=>{
    const base=positions.length/3;
    positions.push(...a,...b,...c,...d);
    for(let k=0;k<4;k++)colors.push(rgb[0],rgb[1],rgb[2]);
    indices.push(base,base+1,base+2,base,base+2,base+3);
  };
  const bodyCol=[.72,.70,.68],wingCol=[.88,.86,.84],tipCol=[.52,.50,.50];
  // Sleek tapered fuselage diamond + fanned tail + broad swept wings (double-faced closed wedge)
  pushQuad([0,.06,.56],[-.12,0,.04],[0,-.04,-.52],[.12,0,.04],bodyCol);
  pushQuad([0,-.04,-.52],[-.12,0,.04],[0,.06,.56],[.12,0,.04],bodyCol);
  // Tail fan
  pushQuad([-.08,0,-.30],[-.24,.02,-.76],[.24,.02,-.76],[.08,0,-.30],tipCol);
  pushQuad([.08,0,-.30],[.24,.02,-.76],[-.24,.02,-.76],[-.08,0,-.30],tipCol);
  // Left & Right broad gliding wings (swept slightly back & upward dihedral)
  for(const side of [-1,1]){
    const inner=[side*.10,.02,.22],innerBack=[side*.10,.0,-.18];
    const mid=[side*.76,.14,.14],midBack=[side*.72,.10,-.22];
    const tip=[side*1.32,.04,-.12],tipBack=[side*1.22,.02,-.28];
    if(side>0){
      pushQuad(inner,mid,midBack,innerBack,wingCol);
      pushQuad(innerBack,midBack,mid,inner,wingCol);
      pushQuad(mid,tip,tipBack,midBack,tipCol);
      pushQuad(midBack,tipBack,tip,mid,tipCol);
    }else{
      pushQuad(innerBack,midBack,mid,inner,wingCol);
      pushQuad(inner,mid,midBack,innerBack,wingCol);
      pushQuad(midBack,tipBack,tip,mid,tipCol);
      pushQuad(mid,tip,tipBack,midBack,tipCol);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();geo.computeBoundingSphere();
  return geo;
}

export function ambientMoteTexture(size=32){
  const data=new Uint8Array(size*size*4),half=(size-1)*.5;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const r=Math.min(1,Math.hypot((x-half)/half,(y-half)/half));
    const glow=Math.pow(1-r,2.1);
    const core=Math.pow(clamp(1-r/.45,0,1),1.6);
    const a=clamp(glow*.75+core*.35,0,1);
    const idx=(y*size+x)*4;
    data[idx]=255;data[idx+1]=252;data[idx+2]=242;
    data[idx+3]=Math.round(a*255);
  }
  const tex=new THREE.DataTexture(data,size,size,THREE.RGBAFormat,THREE.UnsignedByteType);
  tex.colorSpace=THREE.SRGBColorSpace;
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

function apronTintFor(age,map,out){
  // Age 0 trampled mud -> Age I packed earth -> Age II medieval cobble -> Age III Imperial limestone
  const base=age>=3?0xd8d5cc:age===2?0xc8bca2:age===1?0xb69c78:0x9e8360;
  out.setHex(base);
  if(isSnowBiome(map))out.lerp(new THREE.Color(0xcbd7e2),age>=2?.36:.48);
  else if(isVolcanicBiome(map))out.lerp(new THREE.Color(0x524c48),.52);
  else if(isAridBiome(map))out.lerp(new THREE.Color(0xdcb982),.38);
  return out;
}

/**
 * Renders living medieval settlement details & ambient atmosphere in 4 batched GPU draw calls:
 * 1. Age-evolving cobblestone/dirt settlement courtyards under completed buildings
 * 2. Lush swaying golden wheat sheaves across completed farms
 * 3. Soaring hawks/ravens/gulls gliding high across mountain passes and towns
 * 4. Biome ambient motes (sunlit pollen, volcanic embers, snow spindrift, dusk/night fireflies)
 */
export class LivingWorld {
  constructor(view,parent){
    this.view=view;
    this.parent=parent;
    this.dummy=new THREE.Object3D();
    this.color=new THREE.Color();
    this.normal=new THREE.Vector3();
    this.quat=new THREE.Quaternion();
    this.apronCache=new Map();
    this.apronStamp='';
    this.farmStamp='';
    this.wheatSlots=[];
    this.map=view.sim?.options?.map||'highlands';
    this.seed=view.sim?.options?.seed||1;

    // 1. Settlement Ground Aprons (1 draw call)
    this.apronTex=settlementApronTexture(128);
    const apronGeo=new THREE.PlaneGeometry(1,1);
    const apronMat=new THREE.MeshBasicMaterial({
      map:this.apronTex,color:0xffffff,transparent:true,opacity:.84,
      depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    });
    this.aprons=new THREE.InstancedMesh(apronGeo,apronMat,256);
    this.aprons.name='Medieval settlement courtyards';
    this.aprons.count=0;this.aprons.visible=false;this.aprons.frustumCulled=false;
    this.aprons.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.aprons.renderOrder=1;
    this.aprons.raycast=()=>{};
    this.aprons.setColorAt(0,this.color.setHex(0xffffff));

    // 2. Lush Swaying Golden Wheat on Farms (1 draw call, up to 32 farms * 25 sheaves = 800)
    const wheatGeo=wheatSheafGeometry();
    const wheatMat=standardMaterial({color:0xffffff,vertexColors:true,roughness:.84,metalness:0});
    this.farmWheat=new THREE.InstancedMesh(wheatGeo,wheatMat,800);
    this.farmWheat.name='Swaying golden medieval wheat';
    this.farmWheat.count=0;this.farmWheat.visible=false;this.farmWheat.frustumCulled=false;
    this.farmWheat.castShadow=false;this.farmWheat.receiveShadow=true;
    this.farmWheat.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.farmWheat.raycast=()=>{};
    this.farmWheat.setColorAt(0,this.color.setHex(0xffffff));

    // 3. Soaring Sky Wildlife (1 draw call, up to 16 birds)
    const birdGeo=soaringBirdGeometry();
    const birdMat=standardMaterial({color:0xffffff,vertexColors:true,roughness:.75,metalness:0});
    this.birds=new THREE.InstancedMesh(birdGeo,birdMat,16);
    this.birds.name='Soaring medieval sky wildlife';
    this.birds.count=0;this.birds.visible=false;this.birds.frustumCulled=false;
    this.birds.castShadow=false;this.birds.receiveShadow=false;
    this.birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.birds.raycast=()=>{};
    this.birds.setColorAt(0,this.color.setHex(0xffffff));

    const rng=seededRandom(this.seed+9187);
    const half=Math.max(40,(view.sim?.worldSize||160)*.38);
    this.birdFlocks=Array.from({length:16},(_,i)=>({
      cx:(rng()-.5)*half*1.6,
      cz:(rng()-.5)*half*1.6,
      radius:12+rng()*22,
      alt:15+rng()*11,
      speed:(.18+rng()*.16)*(i%2?1:-1),
      phase:rng()*Math.PI*2,
      flapFreq:4.2+rng()*2.6,
      scale:.58+rng()*.34,
    }));

    // 4. Biome Ambient Atmosphere Motes & Night Fireflies (1 draw call)
    this.moteTex=ambientMoteTexture(32);
    const moteGeo=new THREE.PlaneGeometry(1,1);
    const moteMat=new THREE.MeshBasicMaterial({
      map:this.moteTex,color:0xffffff,transparent:true,opacity:.72,
      depthWrite:false,blending:THREE.AdditiveBlending,
    });
    this.motes=new THREE.InstancedMesh(moteGeo,moteMat,84);
    this.motes.name='Biome ambient motes and fireflies';
    this.motes.count=0;this.motes.visible=false;this.motes.frustumCulled=false;
    this.motes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.motes.renderOrder=4;
    this.motes.raycast=()=>{};
    this.motes.setColorAt(0,this.color.setHex(0xffffff));

    this.moteSeeds=Array.from({length:84},()=>({
      ox:(rng()-.5)*82,
      oz:(rng()-.5)*82,
      height:.45+rng()*5.2,
      phase:rng()*Math.PI*2,
      speed:.28+rng()*.55,
      size:.14+rng()*.20,
    }));

    parent.add(this.aprons,this.farmWheat,this.birds,this.motes);
  }

  update(time,night,windX,windZ,menu=false){
    const v=this.view,sim=v.sim;
    if(!sim){
      this.aprons.count=0;this.farmWheat.count=0;this.birds.count=0;this.motes.count=0;
      return;
    }
    const quality=v.settings?.quality||'medium';
    const reduced=!!v.settings?.reducedMotion;
    const fogActive=!menu&&v.settings?.fog!==false&&!sim.options?.spectator;
    const map=sim.options?.map||this.map||'highlands';
    const camQuat=v.camera?.quaternion;

    // 1. Update Settlement Ground Aprons (cached by sim revision + fogRevision + lighting)
    const buildings=typeof sim.candidatesFor==='function'?sim.candidatesFor('building'):(sim.entities||[]);
    let apronCount=0;
    const farms=[];
    for(const e of buildings){
      if(e.kind!=='building'||e.hp<=0||e.progress<1)continue;
      if(fogActive&&e.owner!==0&&!sim.isVisible(e.x,e.z))continue;
      if(e.type==='farm'){farms.push(e);continue;}
      if(APRON_SKIP.has(e.type)||apronCount>=256)continue;
      const ground=v.groundHeight?.(e.x,e.z)??0;
      const r=Math.max(1.8,e.r||2.2);
      if(!nearViewport(v,e.x,ground,e.z,r+12))continue;
      if(sim.isWater?.(e.x,e.z))continue;

      let pose=this.apronCache.get(e.id);
      if(!pose||pose.x!==e.x||pose.z!==e.z||pose.r!==r){
        const gh=v.groundHeight?.bind(v);
        if(gh){
          const hL=gh(e.x-.9,e.z),hR=gh(e.x+.9,e.z),hD=gh(e.x,e.z-.9),hU=gh(e.x,e.z+.9);
          this.normal.set(hL-hR,1.8,hD-hU).normalize();
          this.quat.setFromUnitVectors(UP_Z,this.normal);
        }else{
          this.quat.setFromEuler(new THREE.Euler(-Math.PI/2,0,0));
        }
        const span=r*(e.type==='towncenter'||e.type==='keep'||e.type==='wonder'?3.15:e.type==='tower'||e.type==='bombard'?2.55:2.85);
        this.dummy.position.set(e.x,ground+.048,e.z);
        this.dummy.quaternion.copy(this.quat);
        this.dummy.rotateZ((e.id*1.618)%Math.PI);
        this.dummy.scale.set(span,span,1);
        this.dummy.updateMatrix();
        pose={x:e.x,z:e.z,r,matrix:this.dummy.matrix.clone()};
        this.apronCache.set(e.id,pose);
      }
      this.aprons.setMatrixAt(apronCount,pose.matrix);
      const age=sim.players?.[e.owner]?.age??0;
      apronTintFor(age,map,this.color).multiplyScalar(1-night*.38);
      this.aprons.setColorAt(apronCount,this.color);
      apronCount++;
    }
    this.aprons.count=apronCount;
    this.aprons.visible=apronCount>0;
    if(apronCount>0){
      markInstancePrefix(this.aprons,apronCount);
      if(this.aprons.instanceColor){
        this.aprons.instanceColor.clearUpdateRanges();
        this.aprons.instanceColor.addUpdateRange(0,apronCount*3);
        this.aprons.instanceColor.needsUpdate=true;
      }
    }

    // 2. Lush Golden Medieval Wheat Overlay on Completed Farms
    let wheatCount=0;
    const gridN=quality==='low'?4:5;
    const step=gridN===5?1.02:1.28,halfSpan=(gridN-1)*.5*step;
    for(const farm of farms){
      const fg=v.groundHeight?.(farm.x,farm.z)??0;
      if(!nearViewport(v,farm.x,fg,farm.z,9))continue;
      const maxFood=Math.max(1,farm.maxFood||farm.food||250);
      const harvestRatio=clamp((farm.food??maxFood)/maxFood,0,1);
      const cropScale=.58+harvestRatio*.48;
      const dmgTint=farm.hp/Math.max(1,farm.maxHp)<.5?.72:1;
      for(let gx=0;gx<gridN&&wheatCount<800;gx++){
        for(let gz=0;gz<gridN&&wheatCount<800;gz++){
          const jx=(hash2(farm.id*13+gx,gz*7)-.5)*.34;
          const jz=(hash2(farm.id*19+gz,gx*11)-.5)*.34;
          const wx=farm.x-halfSpan+gx*step+jx;
          const wz=farm.z-halfSpan+gz*step+jz;
          const wy=v.groundHeight?.(wx,wz)??fg;
          const sway=reduced?0:Math.sin(time*2.0+wx*.65+wz*.52)*(.065+Math.hypot(windX,windZ)*.018);
          const sVar=(.84+hash2(gx+farm.id,gz*3)*.32)*cropScale;
          this.dummy.position.set(wx,wy+.14,wz);
          this.dummy.rotation.set(sway,hash2(gx*5,gz*9+farm.id)*Math.PI*2,sway*.7);
          this.dummy.scale.set(sVar*1.08,sVar*1.12,sVar*1.08);
          this.dummy.updateMatrix();
          this.farmWheat.setMatrixAt(wheatCount,this.dummy.matrix);
          const goldJitter=.92+hash2(gx*17,gz*13+farm.id)*.16;
          this.color.setRGB(goldJitter*dmgTint,goldJitter*.94*dmgTint,goldJitter*.76*dmgTint);
          this.farmWheat.setColorAt(wheatCount,this.color);
          wheatCount++;
        }
      }
    }
    this.farmWheat.count=wheatCount;
    this.farmWheat.visible=wheatCount>0;
    if(wheatCount>0){
      markInstancePrefix(this.farmWheat,wheatCount);
      if(this.farmWheat.instanceColor){
        this.farmWheat.instanceColor.clearUpdateRanges();
        this.farmWheat.instanceColor.addUpdateRange(0,wheatCount*3);
        this.farmWheat.instanceColor.needsUpdate=true;
      }
    }

    // 3. Soaring Medieval Sky Wildlife (hawks/ravens/gulls gliding over passes & valleys)
    const birdLimit=menu?0:quality==='low'?4:quality==='medium'?10:16;
    const isDarkBird=isVolcanicBiome(map)||isSnowBiome(map)||map==='ironpass'||map==='emberroad';
    const isGull=map==='coast'||map==='archipelago'||map==='templelagoon';
    const birdHex=isGull?0xf2f4f6:isDarkBird?0x2b2d34:0x584434;
    let birdCount=0;
    if(birdLimit>0&&night<.65){
      const tBird=reduced?1.2:time;
      const focusX=v.target?.x||0,focusZ=v.target?.z||0;
      for(let i=0;i<birdLimit;i++){
        const b=this.birdFlocks[i];
        // Keep flocks drifting organically around both landmarks and the player's viewport region
        const anchorX=i<6?focusX+(b.cx*.35):b.cx;
        const anchorZ=i<6?focusZ+(b.cz*.35):b.cz;
        const ang=b.phase+tBird*b.speed;
        const bx=anchorX+Math.cos(ang)*b.radius;
        const bz=anchorZ+Math.sin(ang)*b.radius;
        const by=(v.groundHeight?.(bx,bz)??0)+b.alt+Math.sin(tBird*.7+b.phase)*1.6;
        if(!nearViewport(v,bx,by,bz,18))continue;
        const heading=Math.atan2(-Math.sin(ang)*b.speed,Math.cos(ang)*b.speed);
        const flap=reduced?0:Math.sin(tBird*b.flapFreq+b.phase);
        const glide=flap>.25?Math.sin((flap-.25)*4.2)*.26:0;
        const bank=(b.speed>0?.22:-.22)+glide*.35;
        this.dummy.position.set(bx,by,bz);
        this.dummy.rotation.set(glide*.18,heading,bank);
        this.dummy.scale.set(b.scale,b.scale*(1+glide*.45),b.scale);
        this.dummy.updateMatrix();
        this.birds.setMatrixAt(birdCount,this.dummy.matrix);
        this.color.setHex(birdHex).multiplyScalar(.88+((i*7)%4)*.06);
        this.birds.setColorAt(birdCount,this.color);
        birdCount++;
      }
    }
    this.birds.count=birdCount;
    this.birds.visible=birdCount>0;
    if(birdCount>0){
      markInstancePrefix(this.birds,birdCount);
      if(this.birds.instanceColor){
        this.birds.instanceColor.clearUpdateRanges();
        this.birds.instanceColor.addUpdateRange(0,birdCount*3);
        this.birds.instanceColor.needsUpdate=true;
      }
    }

    // 4. Biome Ambient Motes (sunlit pollen, volcanic embers, snow spindrift, night fireflies)
    const moteLimit=menu?0:quality==='low'?20:quality==='medium'?48:84;
    let moteCount=0;
    if(moteLimit>0){
      const volc=isVolcanicBiome(map),snow=isSnowBiome(map),arid=isAridBiome(map)&&!volc,jungle=isJungleBiome(map);
      const fireflies=!volc&&!snow&&night>.22;
      const focusX=v.target?.x||0,focusZ=v.target?.z||0;
      const tMote=reduced?1.0:time;
      for(let i=0;i<moteLimit;i++){
        const m=this.moteSeeds[i];
        const driftX=snow?windX*tMote*1.35:arid?windX*tMote*.85:Math.sin(tMote*m.speed+m.phase)*1.8+windX*tMote*.22;
        const driftZ=snow?windZ*tMote*1.35:arid?windZ*tMote*.85:Math.cos(tMote*m.speed*.85+m.phase)*1.8+windZ*tMote*.22;
        const rx=((((m.ox+driftX)+41)%82)+82)%82-41;
        const rz=((((m.oz+driftZ)+41)%82)+82)%82-41;
        const mx=focusX+rx,mz=focusZ+rz;
        const gy=v.groundHeight?.(mx,mz)??0;
        const rise=volc?((m.height+tMote*m.speed*2.4)%9.5):fireflies?(0.55+Math.abs(Math.sin(tMote*m.speed+m.phase))*2.2):(m.height+Math.sin(tMote*m.speed+m.phase)*.65);
        const my=gy+rise;
        if(!nearViewport(v,mx,my,mz,6))continue;
        this.dummy.position.set(mx,my,mz);
        if(camQuat)this.dummy.quaternion.copy(camQuat);else this.dummy.rotation.set(0,0,0);
        const pulse=fireflies?(.25+.75*Math.pow(.5+.5*Math.sin(tMote*3.1+m.phase*3.7),2.2)):(.65+.35*Math.sin(tMote*2.2+m.phase*2.3));
        const sz=m.size*(volc?1.25:fireflies?1.35:snow?1.15:1.0)*(.75+.35*pulse);
        this.dummy.scale.set(sz,sz,1);
        this.dummy.updateMatrix();
        this.motes.setMatrixAt(moteCount,this.dummy.matrix);
        if(volc){
          this.color.setRGB(1.0*pulse,.44*pulse,.10*pulse);
        }else if(fireflies){
          const f=pulse*Math.min(1,(night-.15)*1.4);
          this.color.setRGB(.96*f,1.0*f,.42*f);
        }else if(snow){
          const f=pulse*(.78-night*.3);
          this.color.setRGB(.88*f,.94*f,1.0*f);
        }else if(arid){
          const f=pulse*(.64-night*.35);
          this.color.setRGB(1.0*f,.84*f,.52*f);
        }else{
          const f=pulse*(jungle?.56:.46)*(1-night*.6);
          this.color.setRGB(1.0*f,.95*f,.68*f);
        }
        this.motes.setColorAt(moteCount,this.color);
        moteCount++;
      }
    }
    this.motes.count=moteCount;
    this.motes.visible=moteCount>0;
    if(moteCount>0){
      markInstancePrefix(this.motes,moteCount);
      if(this.motes.instanceColor){
        this.motes.instanceColor.clearUpdateRanges();
        this.motes.instanceColor.addUpdateRange(0,moteCount*3);
        this.motes.instanceColor.needsUpdate=true;
      }
    }
  }

  dispose(){
    for(const mesh of [this.aprons,this.farmWheat,this.birds,this.motes]){
      mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();mesh.removeFromParent();
    }
    this.apronTex.dispose();
    this.moteTex.dispose();
    this.apronCache.clear();
  }
}
