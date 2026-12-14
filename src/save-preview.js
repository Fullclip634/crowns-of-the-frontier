// A 32 by 32 tactical thumbnail of the player's own holdings. Only occupied
// cells enter the metadata cache, never hidden opponents or terrain assets.
export function summarizeHoldings(snapshot){
  if(snapshot.options?.multiplayer||!Array.isArray(snapshot.entities))return null;
  const size=Math.sqrt(snapshot.explored?.length||0)*2;
  const cells=new Map();
  let units=0,buildings=0;
  for(const e of snapshot.entities){
    if(!e||e.owner!==0||!(e.hp>0)||!['building','unit'].includes(e.kind))continue;
    if(e.kind==='building')buildings++;
    else units++;
    if(!size||e.embarked||!Number.isFinite(e.x)||!Number.isFinite(e.z))continue;
    const cell=v=>Math.max(0,Math.min(31,Math.floor((v/size+.5)*32)));
    const index=cell(e.x)+32*cell(e.z);
    const rank=e.type==='towncenter'?3:e.kind==='building'?2:1;
    cells.set(index,Math.max(rank,cells.get(index)||0));
  }
  const markers=[...cells].sort((a,b)=>b[1]-a[1]).slice(0,96).map(([i,r])=>i+1024*r);
  return {units,buildings,markers};
}

export function holdingsMarkup(data){
  if(!Array.isArray(data?.markers)||!Number.isSafeInteger(data.units)||!Number.isSafeInteger(data.buildings))return '';
  const marks=data.markers.slice(0,96).reverse().map(n=>{
    if(!Number.isInteger(n)||n<1024||n>=4096)return '';
    const x=n%32+.5,y=Math.floor(n%1024/32)+.5,rank=Math.floor(n/1024);
    return `<circle cx="${x}" cy="${y}" r="${rank*.52}" fill="${['','#96d7c3','#efbd69','#fff6dc'][rank]}"/>`;
  }).join('');
  const map=marks?`<svg class="holdings-map" viewBox="-1 -1 34 34" aria-hidden="true"><path d="M16 0V32M0 16H32" stroke="#596044" stroke-width=".4"/>${marks}</svg>`:'';
  return `<span class="holdings">${map}<span>${data.units} ${data.units===1?'unit':'units'} · ${data.buildings} ${data.buildings===1?'building':'buildings'}</span></span>`;
}
