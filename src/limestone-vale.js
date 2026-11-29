export const LIMESTONE_VALE='limestonevale';
export const VALE_SIZE=224;
export const VALE_HOME=66;
export const VALE_FORD_Z=0;
export const VALE_FORD={center:0,z:VALE_FORD_Z,halfLength:13,halfWidth:9};
export const VALE_HOLD_SECONDS=135;
export const VALE_SUPPLIES=300;
export const VALE_AI_START={story:310,normal:235,hard:70,brutal:0};
export const VALE_MUSTER={x:16,z:VALE_FORD_Z};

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

export function valeHeight(x,z){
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

export const VALE_ART=[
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

export function valeCliffAt(x,z,padding=0){
  const d=terraceDistance(x,z),a=Math.abs(x),across=Math.abs(z-VALE_FORD_Z);
  const ramp=a>=rampFoot-padding&&a<VALE_HOME&&across<=rampHalfWidth-padding;
  return (!ramp&&d>=-3-padding&&d<=6+padding)||
    footing.some(site=>Math.abs(site.x-x)<site.r+padding&&Math.hypot(site.x-x,site.z-z)<site.r+padding);
}

export function valeBuildBlocked(x,z,r){
  if(valeCliffAt(x,z,r))return true;
  // Keep foundations off the graded ramp even when the path itself is clear.
  return Math.abs(x)+r>=rampFoot&&Math.abs(x)-r<=rampTop&&Math.abs(z-VALE_FORD_Z)<rampHalfWidth+r;
}
