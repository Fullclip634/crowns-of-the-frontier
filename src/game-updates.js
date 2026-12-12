export async function currentGameUpdate(buildId,fetcher=fetch){
  try{
    const response=await fetcher('/version.json',{cache:'no-store'});if(!response.ok)return null;
    const data=await response.json();return typeof data.buildId==='string'&&/^\d{10,20}$/.test(data.buildId)&&data.buildId!==buildId?data:null;
  }catch{return null;}
}

export function installGameUpdates({buildId,canRefresh,beforeRefresh}){
  let latest=null,deferredBuild=null,busy=false,refreshing=false;
  const notice=document.createElement('aside');notice.id='game-update';notice.className='game-update hidden';notice.setAttribute('role','status');
  notice.innerHTML='<div><strong>A game update is ready</strong><span>You can finish your match before refreshing.</span></div><button class="secondary">Save and refresh</button><button type="button" class="secondary update-later">Later</button>';
  document.body.append(notice);const button=notice.querySelector('button'),hint=notice.querySelector('span');
  const later=notice.querySelector('.update-later');
  later.onclick=()=>{
    if(refreshing||!latest)return;
    deferredBuild=latest.buildId;
    notice.classList.add('hidden');
  };
  const check=async()=>{
    if(busy||refreshing)return;
    busy=true;
    try{
      const update=navigator.onLine===false?null:await currentGameUpdate(buildId);
      if(refreshing)return;
      latest=update;
      if(!latest||latest.buildId===deferredBuild){notice.classList.add('hidden');return;}
      notice.classList.remove('hidden');
      const ready=canRefresh();
      button.disabled=!ready;
      button.textContent=ready?'Save and refresh':'Leave the room to update';
    }finally{busy=false;}
  };
  button.onclick=async()=>{
    if(refreshing||!latest||navigator.onLine===false||!canRefresh())return;
    refreshing=true;
    later.disabled=true;
    button.disabled=true;
    hint.textContent='Saving your match before refreshing.';
    try{
      if(await beforeRefresh()===false){hint.textContent='Your match could not be saved. Finish it before refreshing.';return;}
      if(navigator.onLine===false){hint.textContent='Reconnect to refresh your game.';return;}
      if(!canRefresh()){hint.textContent='Leave the room to update.';return;}
      const url=new URL(location.href);url.searchParams.set('build',latest.buildId);location.assign(url);
    }finally{
      refreshing=false;
      later.disabled=false;
      button.disabled=!canRefresh();
    }
  };
  if(!document.hidden)check();const timer=setInterval(()=>{if(!document.hidden)check();},30000);return {check,dispose(){clearInterval(timer);notice.remove();}};
}
