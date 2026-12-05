// Rasterize the royal heraldic vector mark into exact any-purpose & W3C maskable PNG icons,
// then losslessly recompress IDAT streams at zlib level 9 while keeping row 0 unfiltered for deterministic pixel checks.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {inflateSync,deflateSync} from 'node:zlib';import {chromium} from 'playwright-core';

const crcTable=new Uint32Array(256);
for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);crcTable[n]=c>>>0;}
function crc32(buf){let c=0xffffffff;for(let i=0;i<buf.length;i++)c=crcTable[(c^buf[i])&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function makeChunk(type,data){const len=Buffer.alloc(4),t=Buffer.from(type,'ascii'),crc=Buffer.alloc(4);len.writeUInt32BE(data.length,0);crc.writeUInt32BE(crc32(Buffer.concat([t,data])),0);return Buffer.concat([len,t,data,crc]);}
function optimizePng(pngBytes){
  const sig=pngBytes.subarray(0,8),chunks=[],idats=[];
  for(let off=8;off<pngBytes.length;){
    const len=pngBytes.readUInt32BE(off),type=pngBytes.toString('ascii',off+4,off+8),data=pngBytes.subarray(off+8,off+8+len);
    if(type==='IDAT')idats.push(data);
    else if(type==='IHDR'||type==='IEND')chunks.push({type,data});
    off+=12+len;
  }
  const ihdr=chunks.find(c=>c.type==='IHDR').data;
  const w=ihdr.readUInt32BE(0),h=ihdr.readUInt32BE(4),ct=ihdr[9],bpp=ct===6?4:3,stride=w*bpp;
  const raw=inflateSync(Buffer.concat(idats));
  // Unfilter scanlines first
  const pixels=Buffer.alloc(h*stride);
  const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
  for(let y=0;y<h;y++){
    const f=raw[y*(stride+1)],src=y*(stride+1)+1,dst=y*stride;
    for(let x=0;x<stride;x++){
      const v=raw[src+x],a=x>=bpp?pixels[dst+x-bpp]:0,b=y>0?pixels[dst-stride+x]:0,c=x>=bpp&&y>0?pixels[dst-stride+x-bpp]:0;
      pixels[dst+x]=(f===0?v:f===1?v+a:f===2?v+b:f===3?v+((a+b)>>1):v+paeth(a,b,c))&255;
    }
  }
  // Adaptive per-row filter (keep row 0 filter=0 None so corner byte reads stay direct & lossless)
  const out=Buffer.alloc(h*(stride+1));
  const cand=[Buffer.alloc(stride),Buffer.alloc(stride),Buffer.alloc(stride),Buffer.alloc(stride),Buffer.alloc(stride)];
  for(let y=0;y<h;y++){
    const rowOff=y*stride,outOff=y*(stride+1);
    if(y===0){out[outOff]=0;pixels.copy(out,outOff+1,0,stride);continue;}
    let bestF=0,bestScore=Infinity;
    for(let f=0;f<5;f++){
      const buf=cand[f];let score=0;
      for(let x=0;x<stride;x++){
        const v=pixels[rowOff+x],a=x>=bpp?pixels[rowOff+x-bpp]:0,b=pixels[rowOff-stride+x],c=x>=bpp?pixels[rowOff-stride+x-bpp]:0;
        const d=(f===0?v:f===1?v-a:f===2?v-b:f===3?v-((a+b)>>1):v-paeth(a,b,c))&255;
        buf[x]=d;score+=d<128?d:256-d;
      }
      if(score<bestScore){bestScore=score;bestF=f;}
    }
    out[outOff]=bestF;cand[bestF].copy(out,outOff+1);
  }
  const bestIdat=deflateSync(out,{level:9,memLevel:9});
  const packed=Buffer.concat([sig,makeChunk('IHDR',ihdr),makeChunk('IDAT',bestIdat),makeChunk('IEND',Buffer.alloc(0))]);
  return packed.length<pngBytes.length?packed:pngBytes;
}

const root=path.resolve(import.meta.dirname,'..'),source=fs.readFileSync(path.join(root,'public/icon.svg'),'utf8');
// Build full-bleed opaque maskable / Apple Touch variant from the exact same vector emblem
// (no rounded corners; emblem scaled comfortably inside W3C 80% safe zone so OS masks never clip or expose white slivers).
const maskableBg=`<g id="icon-bg">
    <rect width="192" height="192" fill="#0d2019"/>
    <circle cx="96" cy="96" r="78" fill="#153227"/>
    <circle cx="96" cy="96" r="71" fill="none" stroke="#cfa44f" stroke-width="1.8" stroke-opacity=".40"/>
    <circle cx="96" cy="96" r="66" fill="none" stroke="#f6e09e" stroke-width=".9" stroke-opacity=".20"/>
  </g>`;
const maskableSource=source
  .replace(/<g id="icon-bg">[\s\S]*?<\/g>/,maskableBg)
  .replace(/<g id="icon-emblem"[^>]*>/,'<g id="icon-emblem" transform="translate(96 98) scale(0.72) translate(-96 -96)">');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex'),report={sourceSHA256:hash(source),files:[]};
const browserCandidates=[process.env.UI_ICON_BROWSER,chromium.executablePath(),'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].filter(Boolean);
const executablePath=browserCandidates.find(p=>fs.existsSync(p));
const launchOpts={headless:true,args:['--disable-gpu','--no-sandbox','--disable-dev-shm-usage'],...(executablePath?{executablePath}:{})};
let browser;
try{
  browser=await chromium.launch(launchOpts);
  const context=await browser.newContext({deviceScaleFactor:1}),page=await context.newPage();
  const exports=[
    ['apple-touch-icon.png',180,maskableSource,false],
    ['icon-192.png',192,source,true],
    ['icon-512.png',512,source,true],
    ['icon-maskable-192.png',192,maskableSource,false],
    ['icon-maskable-512.png',512,maskableSource,false],
  ];
  for(const [file,size,svgMarkup,transparent]of exports){
    await page.setViewportSize({width:size,height:size});
    await page.setContent(`<style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:${transparent?'transparent':'#0d2019'}}body>svg{width:100%;height:100%;display:block}</style>`+svgMarkup);
    const bytes=optimizePng(await page.screenshot({omitBackground:transparent}));assert.equal(bytes.readUInt32BE(16),size);assert.equal(bytes.readUInt32BE(20),size);fs.writeFileSync(path.join(root,'public',file),bytes);report.files.push({file,size,bytes:bytes.length,sha256:hash(bytes),maskable:!transparent});
  }
  fs.writeFileSync(path.join(root,'src/ui-art/app-icon-manifest.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,...report}));
}finally{await browser?.close().catch(()=>{});}
