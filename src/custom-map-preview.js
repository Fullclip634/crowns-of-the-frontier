import {MAPS,FACTIONS} from './data.js';
import {BATTLE_SIZES,landBattleSpawns,spawnContext} from './custom-battle.js';
import {channelAt,fordAt} from './map-water.js';
import {bridgeAt} from './bridge-layout.js';
import {drawBattlePreviewCanvas} from './map-preview.js';
import {uiIcon} from './ui-icons.js';

const relationships={you:'You',ally:'Ally',rival:'Rival',kingdom:'Kingdom'};
const markerColors={you:'#f0d08a',ally:'#91d7ff',rival:'#ffa997',kingdom:'#e6e8d4'};
const sessions=new WeakMap();

export function customMapMarkers(battle){
  const {map,worldSize,slots,spectator,playerSlot}=battle;
  const water=(x,z)=>channelAt(map,x,z)&&!bridgeAt(map,x,z,-.6)&&!fordAt(map,x,z);
  const spawns=landBattleSpawns(spawnContext(map,worldSize,water),slots,worldSize);
  const player=slots.find(slot=>slot.slotNumber===playerSlot);
  return slots.map((slot,index)=>{
    const role=spectator||!player?'kingdom':slot===player?'you':slot.team===player.team?'ally':'rival';
    return {...slot,role,x:spawns[index].x/worldSize+.5,y:spawns[index].z/worldSize+.5};
  }).sort((a,b)=>a.slotNumber-b.slotNumber);
}

const legend=spectator=>`<ul class="custom-map-legend" aria-label="Kingdom markers">${(spectator?['kingdom']:['you','ally','rival']).map(role=>`<li><i class="custom-map-symbol ${role}" aria-hidden="true"></i>${role==='ally'?'Allies':role==='rival'?'Rivals':relationships[role]}</li>`).join('')}</ul>`;

export function customMapPreviewMarkup(){
  return `<aside class="battle-preview custom-map-preview">
    <button type="button" class="custom-map-open" aria-haspopup="dialog">
      <canvas id="battle-preview" width="260" height="260" aria-hidden="true"></canvas>
      <span>${uiIcon('map')} Enlarge map</span>
    </button>
    <div class="custom-map-summary"><strong id="custom-map-preview-name"></strong><p id="battle-summary"></p><div data-map-legend></div></div>
    <dialog class="custom-map-dialog" aria-labelledby="custom-map-dialog-title">
      <header class="custom-map-header">
        <div><h3 id="custom-map-dialog-title"></h3><p data-map-description></p></div>
        <button type="button" class="secondary custom-map-close" aria-label="Close map preview">${uiIcon('x')}</button>
      </header>
      <div class="custom-map-layout">
        <div class="custom-map-viewport" tabindex="0" role="region" aria-label="Battlefield map. Use arrow keys to pan when zoomed.">
          <div class="custom-map-surface"><canvas width="640" height="640" aria-hidden="true"></canvas><div class="custom-map-markers"></div></div>
        </div>
        <aside class="custom-map-sidebar">
          <div class="custom-map-tools" aria-label="Map zoom">
            <button type="button" class="secondary" data-map-zoom="out" aria-label="Zoom out">−</button>
            <button type="button" class="secondary" data-map-zoom="reset" aria-label="Reset zoom">100%</button>
            <button type="button" class="secondary" data-map-zoom="in" aria-label="Zoom in">+</button>
          </div>
          <div data-map-legend></div>
          <ul class="custom-map-legend terrain" aria-label="Terrain features">
            <li><i class="bridge"></i> Bridge</li><li><i class="ford"></i> Shallow ford</li><li><i class="cliff"></i> Impassable cliff</li>
          </ul>
          <div class="custom-map-detail" data-map-kingdom aria-live="polite">Select a kingdom marker to see its details.</div>
          <p class="custom-map-status" data-map-status role="status"></p>
        </aside>
      </div>
    </dialog>
  </aside>`;
}

function paint(canvas,options,markers=[],detail=null){
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  const size=canvas.width;
  drawBattlePreviewCanvas(ctx,{map:options.map,worldSize:options.worldSize,seed:options.seed,size,detail});
  for(const {x,y,role,slotNumber} of markers){
    const px=x*size,py=y*size;
    ctx.fillStyle=markerColors[role];ctx.strokeStyle='#172923';ctx.lineWidth=2.5;
    ctx.beginPath();
    if(role==='you'){ctx.moveTo(px,py-16);ctx.lineTo(px+16,py);ctx.lineTo(px,py+16);ctx.lineTo(px-16,py);ctx.closePath();}
    else if(role==='rival')ctx.rect(px-12,py-12,24,24);
    else ctx.arc(px,py,13,0,Math.PI*2);
    ctx.fill();ctx.stroke();
    ctx.fillStyle='#13221c';ctx.font='bold 15px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(slotNumber,px,py);
  }
}

function labelMarker(marker){
  const civilization=FACTIONS[marker.faction]?.name??FACTIONS.alder.name;
  return `${marker.name} · Team ${marker.team} · ${civilization}`;
}

function showKingdom(preview,marker){
  const detail=preview.dialog.querySelector('[data-map-kingdom]');
  const name=document.createElement('strong');
  const info=document.createElement('span');
  name.textContent=marker.name;
  info.textContent=`${relationships[marker.role]} · Team ${marker.team} · ${FACTIONS[marker.faction]?.name??FACTIONS.alder.name}`;
  detail.replaceChildren(name,info);
  for(const button of preview.markers.children)button.setAttribute('aria-pressed',String(Number(button.dataset.slot)===marker.slotNumber));
}

function addMarkers(preview){
  preview.markers.replaceChildren();
  for(const marker of preview.data.markers){
    const button=document.createElement('button');
    button.type='button';
    button.className=`custom-map-marker ${marker.role}`;
    button.dataset.slot=marker.slotNumber;
    button.style.left=`${marker.x*100}%`;
    button.style.top=`${marker.y*100}%`;
    button.textContent=marker.slotNumber;
    button.setAttribute('aria-label',`${relationships[marker.role]} · ${labelMarker(marker)}`);
    button.setAttribute('aria-pressed','false');
    button.addEventListener('click',()=>showKingdom(preview,marker));
    preview.markers.append(button);
  }
}

function setZoom(preview,zoom,center=true){
  const {viewport,surface}=preview;
  const oldSize=surface.offsetWidth||1;
  const x=preview.zoom===1?.5:(viewport.scrollLeft+viewport.clientWidth/2)/oldSize;
  const y=preview.zoom===1?.5:(viewport.scrollTop+viewport.clientHeight/2)/oldSize;
  preview.zoom=Math.min(2.5,Math.max(1,zoom));
  const base=Math.min(viewport.clientWidth,viewport.clientHeight);
  surface.style.setProperty('--map-side',`${Math.max(1,Math.floor(base*preview.zoom))}px`);
  if(center&&preview.zoom>1){
    viewport.scrollLeft=x*surface.offsetWidth-viewport.clientWidth/2;
    viewport.scrollTop=y*surface.offsetHeight-viewport.clientHeight/2;
  }else{viewport.scrollTop=0;viewport.scrollLeft=0;}
  preview.dialog.querySelector('[data-map-zoom=reset]').textContent=`${Math.round(preview.zoom*100)}%`;
  preview.dialog.querySelector('[data-map-zoom=out]').disabled=preview.zoom===1;
  preview.dialog.querySelector('[data-map-zoom=in]').disabled=preview.zoom===2.5;
}

function loadTerrain(preview){
  const {dialog,data}=preview,status=dialog.querySelector('[data-map-status]');
  const draw=detail=>paint(preview.surface.querySelector('canvas'),data.options,[],detail);
  if(preview.terrainKey===data.key){draw(preview.terrain);status.textContent='';return;}
  draw(null);
  if(!data.battle){status.textContent='Enable two opposing kingdoms to preview their starting positions.';return;}
  status.textContent='Generating battlefield…';
  let worker;
  try{worker=new Worker(new URL('./sim-worker.js',import.meta.url),{type:'module',name:'crowns-map-preview'});}
  catch{status.textContent='Terrain overview · detailed cliffs and spawns load when the match starts.';return;}
  const finish=()=>{
    clearTimeout(timeout);
    worker.terminate();
    if(preview.cancelTerrain===finish)preview.cancelTerrain=null;
  };
  const failed=()=>{finish();status.textContent='Terrain overview · detailed cliffs and spawns load when the match starts.';};
  const timeout=setTimeout(failed,7000);
  preview.cancelTerrain=finish;
  worker.addEventListener('error',failed);
  worker.addEventListener('message',({data:message})=>{
    if(message.type==='ready')return;
    if(message.type!=='custom-map-terrain'){failed();return;}
    finish();
    if(!dialog.open||preview.data!==data)return;
    preview.terrainKey=data.key;preview.terrain=message.detail;
    draw(message.detail);
    for(const marker of data.markers){
      const point=message.detail.starts[marker.slotNumber];
      if(!point)continue;
      marker.x=point.x/data.options.worldSize+.5;
      marker.y=point.z/data.options.worldSize+.5;
      const button=preview.markers.querySelector(`[data-slot="${marker.slotNumber}"]`);
      if(button){button.style.left=`${marker.x*100}%`;button.style.top=`${marker.y*100}%`;}
    }
    status.textContent='';
  });
  worker.postMessage({type:'custom-map-terrain',options:data.battle});
}

function wirePreview(root){
  const dialog=root.querySelector('dialog'),opener=root.querySelector('.custom-map-open');
  const viewport=dialog.querySelector('.custom-map-viewport'),surface=viewport.firstElementChild;
  const preview={dialog,opener,viewport,surface,markers:surface.querySelector('.custom-map-markers'),zoom:1};
  sessions.set(root,preview);
  opener.addEventListener('click',()=>{
    if(dialog.open)return;
    const {options}=preview.data;
    dialog.querySelector('#custom-map-dialog-title').textContent=MAPS[options.map].name;
    dialog.querySelector('[data-map-description]').textContent=`${options.worldSize} × ${options.worldSize} · Seed ${options.seed}`;
    dialog.querySelector('[data-map-legend]').innerHTML=legend(preview.data.spectator);
    dialog.querySelector('[data-map-kingdom]').textContent='Select a kingdom marker to see its details.';
    addMarkers(preview);
    dialog.showModal();
    setZoom(preview,1,false);
    loadTerrain(preview);
  });
  dialog.querySelector('.custom-map-close').addEventListener('click',()=>dialog.close());
  dialog.addEventListener('close',()=>{preview.cancelTerrain?.();opener.focus({preventScroll:true});});
  dialog.addEventListener('keydown',event=>{
    // The parent setup already manages Escape and focus. Let the top-layer
    // dialog handle these keys while it is open.
    if(event.key==='Escape'||event.key==='Tab')event.stopPropagation();
  });
  viewport.addEventListener('keydown',event=>{
    if(event.target!==viewport)return;
    const step=36;
    const delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.key];
    if(delta){event.preventDefault();viewport.scrollBy(...delta);}
  });
  viewport.addEventListener('wheel',event=>{
    if(!event.ctrlKey&&!event.metaKey)return;
    event.preventDefault();
    setZoom(preview,preview.zoom+Math.sign(-event.deltaY)*.5);
  },{passive:false});
  let drag;
  viewport.addEventListener('pointerdown',event=>{
    if(preview.zoom===1||event.pointerType!=='mouse'||event.button!==0||event.target.closest('button'))return;
    drag={x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove',event=>{
    if(!drag)return;
    viewport.scrollLeft=drag.left+drag.x-event.clientX;
    viewport.scrollTop=drag.top+drag.y-event.clientY;
  });
  viewport.addEventListener('lostpointercapture',()=>{drag=null;});
  for(const button of dialog.querySelectorAll('[data-map-zoom]')){
    button.addEventListener('click',()=>setZoom(preview,button.dataset.mapZoom==='reset'?1:preview.zoom+(button.dataset.mapZoom==='in'?.5:-.5)));
  }
  if(typeof ResizeObserver==='function'){
    const observer=new ResizeObserver(()=>{if(dialog.open)setZoom(preview,preview.zoom);});
    dialog.addEventListener('close',()=>observer.disconnect());
    opener.addEventListener('click',()=>observer.observe(viewport));
  }
  return preview;
}

export function updateCustomMapPreview(root,draft,battle){
  const section=root.querySelector('.custom-map-preview');
  if(!section)return;
  const preview=sessions.get(section)??wirePreview(section);
  const options={map:draft.map,worldSize:BATTLE_SIZES[draft.mapSize]?.size??480,seed:draft.seed};
  const markers=battle?customMapMarkers(battle):[];
  const key=JSON.stringify(battle);
  const spectator=Boolean(draft.spectator);
  preview.data={options,battle,markers,key,spectator};
  section.querySelector('#custom-map-preview-name').textContent=MAPS[options.map].name;
  section.querySelector('[data-map-legend]').innerHTML=legend(spectator);
  paint(section.querySelector('#battle-preview'),options,markers);
}
