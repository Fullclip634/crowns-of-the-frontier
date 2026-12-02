// Model decorations are fixed when the scene node is created. Keep their
// references instead of walking every mesh in every building each frame.
const decorations=new WeakMap();
export function animateSceneDecorations(view,node,entity){
  let parts=decorations.get(node);
  if(!parts){parts={flags:[],mills:[],gold:[],relics:[]};node.traverse(child=>{if(child.userData.flag)parts.flags.push(child);if(child.userData.windmill)parts.mills.push(child);if(child.userData.relicHalo)parts.relics.push(child);if(entity.kind==='shrine'&&child.material===view.materials.gold)parts.gold.push(child);});decorations.set(node,parts);}
  const reduced=!!view.settings?.reducedMotion;
  const built=(entity.progress??1)>=1;
  if(!reduced){
    const wind=view.weatherState?.wind;
    const yawScale=wind?(1+Math.min(1.2,Math.max(0,wind-1.4)*.35)):1;
    const rollScale=wind?(1+Math.min(1.4,wind*.28)):1;
    for(let i=0;i<parts.flags.length;i++){
      const phase=view.clock*2.5+entity.id*1.1+i*.85;
      parts.flags[i].rotation.y=Math.sin(phase)*.13*yawScale;
      parts.flags[i].rotation.z=Math.cos(phase*1.36+.4)*.045*rollScale;
    }
    if(entity.type==='mill'&&built)for(const child of parts.mills)child.rotation.z=view.clock*.62;
    for(const child of parts.relics){child.rotation.y=view.clock*1.15;child.position.y=1.42+Math.sin(view.clock*2.1)*.14;}
  }
  for(const child of parts.gold){child.position.y=Math.sin(view.clock*1.4)*.22;child.rotation.y=view.clock*.4;}
}
