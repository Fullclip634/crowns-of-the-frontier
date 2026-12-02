export const LIMESTONE_VALE='limestonevale-ridge';
export const LEGACY_VALE='limestonevale';
export const isLimestoneVale=map=>map===LIMESTONE_VALE||map===LEGACY_VALE;
export const VALE_SIZE=400;
export const LEGACY_VALE_SIZE=224;
const stretchX=1.76,stretchZ=1.60;
export const valePoint=(x,z)=>({x:x*stretchX,z:z*stretchZ});
export const VALE_HOME=66;
export const VALE_FORD_Z=0;
export const VALE_FORD={center:0,z:VALE_FORD_Z,halfLength:16,halfWidth:11};
export const VALE_SOUTH_FORD={center:0,z:104,halfLength:14,halfWidth:9};
export const VALE_HOLD_SECONDS=135;
export const VALE_SUPPLIES=300;
export const VALE_AI_START={story:310,normal:235,hard:70,brutal:0};
export const valeMuster=map=>({x:map===LEGACY_VALE?16:26,z:VALE_FORD_Z});

const terraceHeight=8.6;
const rampTop=40;
const rampFoot=20;
const rampHalfWidth=8;
const clamp=n=>Math.max(0,Math.min(1,n));
const smooth=n=>{const t=clamp(n);return t*t*(3-2*t);};

// Signed distance from either rounded hilltop. Both the height field and the
// navigation grid use this outline, with a ramp cut into each inner face.
function terraceDistance(x,z){
  const u=Math.abs(Math.abs(x)-VALE_HOME)-22,v=Math.abs(z)-27;
  return Math.hypot(Math.max(0,u),Math.max(0,v))+Math.min(0,Math.max(u,v))-7;
}

function legacyHeight(x,z){
  const d=terraceDistance(x,z),a=Math.abs(x),across=Math.abs(z-VALE_FORD_Z);
  const slope=1-smooth((d+1.5)/6);
  const ramp=a<VALE_HOME?(1-smooth((across-rampHalfWidth)/4))*smooth((a-rampFoot)/(rampTop-rampFoot)):0;
  const field=.62+.36*Math.sin(x*.084+z*.031)*Math.cos(z*.091-x*.018);
  const height=Math.max(slope,ramp);
  return field*(1-height)+terraceHeight*height;
}

const footing=[
  {model:'base-plateau',x:39,z:47,width:18,depth:15,height:4.8,r:10},
  {model:'outcrop',x:-38,z:-47,width:15,depth:13,height:6.8,r:8},
  {model:'stepped-cliff',x:-34,z:46,width:16,depth:12,height:4.7,r:9},
  {model:'mossy-rock',x:18,z:25,width:6,depth:6,height:2.0,r:3.7},
  {model:'mossy-rock',x:-21,z:-25,width:6,depth:6,height:2.4,r:3.7},
  {model:'scree',x:28,z:-22,width:8,depth:5,height:1.8,r:4.7,angle:.38},
  {model:'scree',x:-31,z:22,width:8,depth:5,height:2.0,r:4.7,angle:-.68},
];

export const LEGACY_VALE_ART=[
  ...footing,
  {model:'gravel',x:0,z:VALE_FORD_Z,width:27,depth:13,follow:true},
  ...[-1,1].flatMap(side=>[
    {model:'ramp',x:side*31,z:VALE_FORD_Z,width:15,depth:24,angle:Math.PI/2,follow:true},
    {model:'straight-cliff',x:side*37,z:-18,width:21,depth:10,height:8.3,angle:Math.PI/2},
    {model:'straight-cliff',x:side*37,z:18,width:21,depth:10,height:8.3,angle:Math.PI/2},
    {model:'inner-corner',x:side*44,z:-30,width:16,depth:13,height:8.1,angle:side*Math.PI/2},
    {model:'outer-corner',x:side*44,z:30,width:16,depth:14,height:8.3,angle:side*Math.PI},
    {model:'straight-cliff',x:side*65,z:-34,width:29,depth:9,height:8.0},
    {model:'straight-cliff',x:side*65,z:34,width:29,depth:9,height:8.0,angle:Math.PI},
    {model:'outer-corner',x:side*89,z:-29,width:19,depth:18,height:8.3,angle:-side*Math.PI/2},
    {model:'inner-corner',x:side*89,z:29,width:18,depth:16,height:8.3,angle:side*Math.PI/2},
    {model:'straight-cliff',x:side*95,z:-14,width:24,depth:9,height:8.2,angle:Math.PI/2},
    {model:'straight-cliff',x:side*95,z:10,width:24,depth:9,height:8.2,angle:Math.PI/2},
  ]),
];

function legacyCliffAt(x,z,padding){
  const d=terraceDistance(x,z),a=Math.abs(x),across=Math.abs(z-VALE_FORD_Z);
  const ramp=a>=rampFoot-padding&&a<VALE_HOME&&across<=rampHalfWidth-padding;
  return (!ramp&&d>=-3-padding&&d<=6+padding)||
    footing.some(site=>Math.abs(site.x-x)<site.r+padding&&Math.hypot(site.x-x,site.z-z)<site.r+padding);
}

export const VALE_STARTS=[{x:-66,z:0},{x:69,z:-23}];
const westRamp=[[-47,14],[-35,9],[-22,3],[-13,0]];
const eastRamp=[[13,0],[26,-2],[38,-9],[48,-19],[58,-23]];
export const VALE_ROAD=[[-66,-7],[-57,5],...westRamp,...eastRamp,[69,-30]].map(([x,z])=>[x*stretchX,z*stretchZ]);

function ridgeDistance(x,z){
  const west=x<0;
  const centerX=west?-72+3*Math.sin(z*.085):70+4*Math.sin((z+18)*.105)+.18*(z+23);
  const centerZ=west?8:-25;
  const u=Math.abs(x-centerX)-(west?24:18);
  const v=Math.abs(z-centerZ)-(west?29:18);
  const radius=west?8:9;
  return Math.hypot(Math.max(0,u),Math.max(0,v))+Math.min(0,Math.max(u,v))-radius
    +1.25*Math.sin(x*.15+z*.28)+.62*Math.sin(x*.36-z*.14);
}

function rampOffset(x,z){
  const nodes=x<0?westRamp:eastRamp;
  for(let i=1;i<nodes.length;i++){
    const [a,az]=nodes[i-1],[b,bz]=nodes[i];
    if(x>=a&&x<=b)return Math.abs(z-az-(bz-az)*(x-a)/(b-a));
  }
  return Infinity;
}

export function valeHeight(x,z,map=LIMESTONE_VALE){
  if(map===LEGACY_VALE)return legacyHeight(x,z);
  x/=stretchX;z/=stretchZ;
  const west=x<0,d=ridgeDistance(x,z);
  const offset=rampOffset(x,z);
  const ramp=(1-smooth((offset-(west?8:7))/4))*smooth(west?(-x-20)/24:(x-24)/25);
  const face=1-smooth((d+1.5)/6);
  const floor=.70+.46*Math.sin(x*.088+z*.025)*Math.cos(z*.065-x*.023);
  const top=west?7.5:10.6;
  const northBluff=1-smooth(Math.hypot((x+28)/13,(z+48)/21));
  const southShoulder=1-smooth(Math.hypot((x-33)/20,(z-40)/15));
  return floor+(top-floor)*Math.max(face,ramp)+northBluff*4.8+southShoulder*3.5;
}

const ridgeFooting=[
  {model:'base-plateau',x:-45,z:64,width:18,depth:14,height:3.8,r:10,angle:.27},
  {model:'outcrop',x:39,z:31,width:16,depth:13,height:6.6,r:8,angle:-.87},
  {model:'mossy-rock',x:-24,z:-27,width:5.5,depth:5.5,height:2.1,r:3.2,angle:.4},
  {model:'mossy-rock',x:26,z:17,width:5.5,depth:5.5,height:2.1,r:3.2,angle:-.64},
  {model:'scree',x:-31,z:31,width:8.5,depth:5.5,height:1.8,r:4.7,angle:.48},
  {model:'scree',x:39,z:13,width:8.5,depth:5.5,height:2.1,r:4.7,angle:-.76},
  {model:'outcrop',x:-27,z:-48,width:16,depth:13,height:4.8,r:9,angle:-.40},
  {model:'straight-cliff',x:-20,z:-57,width:18,depth:8.5,height:5.0,r:9.5,angle:1.16},
  {model:'stepped-cliff',x:30,z:39,width:18,depth:11.5,height:3.8,r:9.5,angle:-.46},
  {model:'outcrop',x:-22,z:82,width:16,depth:13,height:6.2,r:8.5,angle:.52},
  {model:'mossy-rock',x:19,z:-64,width:6.4,depth:6.0,height:2.5,r:3.6,angle:-.35},
  {model:'base-plateau',x:74,z:54,width:19,depth:15,height:4.8,r:10,angle:-.42},
  {model:'outcrop',x:-78,z:-74,width:17,depth:13,height:6.4,r:8.5,angle:.74},
  {model:'stepped-cliff',x:62,z:-82,width:20,depth:11,height:5.6,r:9.5,angle:-.28},
];

export const VALE_ART=[
  ...ridgeFooting,
  {model:'gravel',x:0,z:0,width:26,depth:12,height:.12,angle:0,follow:true},
  {model:'ramp',x:-32,z:8,width:12,depth:32,height:.10,angle:1.99,follow:true},
  {model:'ramp',x:39,z:-10,width:10.5,depth:30,height:.10,angle:2.12,follow:true},
  {model:'outcrop',x:-38,z:-7,width:19,depth:11,height:6.8,angle:1.29},
  {model:'straight-cliff',x:-40,z:30,width:19,depth:9,height:7.4,angle:1.40},
  {model:'inner-corner',x:-48,z:40,width:16,depth:12,height:7.0,angle:-1.8},
  {model:'stepped-cliff',x:-65,z:46,width:25,depth:10,height:6.6,angle:-.20},
  {model:'straight-cliff',x:-91,z:45,width:25,depth:9,height:7.0,angle:.21},
  {model:'outer-corner',x:-96,z:-25,width:20,depth:16,height:7.2,angle:-.55},
  {model:'straight-cliff',x:-62,z:-29,width:24,depth:9,height:6.8,angle:-.17},
  {model:'outcrop',x:-43,z:-20,width:13,depth:9,height:6.6,angle:.5},
  {model:'outer-corner',x:46,z:-33,width:20,depth:14,height:10.4,angle:1.37},
  {model:'straight-cliff',x:53,z:-47,width:17,depth:10,height:9.6,angle:-.32},
  {model:'stepped-cliff',x:73,z:-50,width:25,depth:9,height:9.2,angle:.18},
  {model:'inner-corner',x:87,z:-45,width:15,depth:12,height:9.4,angle:.65},
  {model:'straight-cliff',x:92,z:-16,width:21,depth:9,height:10.0,angle:1.24},
  {model:'stepped-cliff',x:82,z:-1,width:26,depth:10,height:9.4,angle:-.32},
  {model:'straight-cliff',x:54,z:0,width:25,depth:9,height:9.6,angle:.39},
  {model:'outer-corner',x:45,z:-1,width:12,depth:9,height:8.8,angle:-1.54},
].map(site=>({...site,...valePoint(site.x,site.z),width:site.width*(site.follow?1.26:1.52),depth:site.depth*(site.follow?1.26:1.52)}));

export function valeCliffAt(x,z,padding=0,map=LIMESTONE_VALE){
  if(map===LEGACY_VALE)return legacyCliffAt(x,z,padding);
  x/=stretchX;z/=stretchZ;padding/=stretchZ;
  const d=ridgeDistance(x,z);
  const ramp=rampOffset(x,z)<=(x<0?8:7)-padding;
  return (!ramp&&d>=-3-padding&&d<=6+padding)||
    ridgeFooting.some(site=>Math.hypot(site.x-x,site.z-z)<site.r+padding);
}

export function valeBuildBlocked(x,z,r,map=LIMESTONE_VALE){
  if(valeCliffAt(x,z,r,map))return true;
  if(map===LEGACY_VALE)return Math.abs(x)+r>=rampFoot&&Math.abs(x)-r<=rampTop&&Math.abs(z-VALE_FORD_Z)<rampHalfWidth+r;
  x/=stretchX;z/=stretchZ;r/=stretchZ;
  return rampOffset(x,z)<(x<0?8:7)+r&&Math.abs(x)+r>=20&&ridgeDistance(x,z)>-4-r;
}
