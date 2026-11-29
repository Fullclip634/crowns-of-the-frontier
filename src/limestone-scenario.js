import {VALE_HOME,valeCliffAt} from './limestone-vale.js';

export function buildLimestoneScenario(sim){
  sim.spawnPositions=[{x:-VALE_HOME,z:0},{x:VALE_HOME,z:0}];
  const difficulty=sim.options.difficulty;
  const veteran=difficulty==='hard'||difficulty==='brutal';
  sim.nextAttack={story:400,normal:335,hard:255,brutal:220}[difficulty];
  for(const [owner,start] of sim.spawnPositions.entries()){
    const side=owner===0?-1:1;
    const addBuilding=(type,x,z)=>sim.addBuilding(type,owner,start.x+side*x,z,true);
    const addUnit=(type,x,z)=>sim.addUnit(type,owner,start.x+side*x,z);
    const player=sim.players[owner];
    Object.assign(player,{start,age:2,resources:{food:620,wood:560,gold:310,stone:280}});
    if(owner===1){
      player.name='Warden Corvin';
      if(!veteran)player.resources={food:280,wood:360,gold:170,stone:180};
    }

    addBuilding('towncenter',0,-7);
    addBuilding('house',12,-13);
    addBuilding('house',14,13);
    addBuilding('barracks',0,14);
    addBuilding('range',-8,-17);
    addBuilding('mill',12,0);
    if(owner===1){
      const keep=addBuilding('keep',-2,7);
      keep.displayName='Corvin’s stronghold';
      addBuilding('tower',-20,-13);
      if(veteran) {
        addBuilding('tower',-20,13);
        addBuilding('workshop',4,-19);
      }
    }

    for(let i=0;i<10;i++)addUnit('villager',6+i%5*2,-1-Math.floor(i/5)*2);
    const force=owner===0?['scout','spearman','spearman','archer','archer','swordsman']:
      ['spearman','spearman','spearman','archer','archer','archer','swordsman','knight'];
    force.forEach((type,index)=>addUnit(type,-11+index%4*2,-3+Math.floor(index/4)*5));

    const woodline=(x,z,count)=>{for(let i=0;i<count;i++){
      const wx=start.x+side*(x+i%4*2.7+(sim.rng()-.5)*.65),wz=z+Math.floor(i/4)*2.6+(sim.rng()-.5)*.65;
      if(!valeCliffAt(wx,wz,1.4))sim.addNaturalResource('wood',wx,wz,240);
    }};
    woodline(7,20,12);
    woodline(10,-27,12);
    for(const [type,x,z,count,amount] of [['food',20,0,4,300],['gold',3,23,3,760],['stone',-2,-26,3,760]]){
      for(let i=0;i<count;i++)sim.addNaturalResource(type,start.x+side*x,z+i*2.8,amount);
    }
    for(const [cx,cz,count] of [[47,-57,34],[73,55,36],[91,-70,26],[30,56,22],[76,87,22],[16,-33,18],[17,43,16]]){
      for(let i=0;i<count;i++){
        const x=side*(cx+(sim.rng()-.5)*26),z=cz+(sim.rng()-.5)*27;
        if(!valeCliffAt(x,z,1.5)&&!sim.isWater(x,z)&&Math.abs(x)>10&&!sim.entities.some(e=>Math.hypot(e.x-x,e.z-z)<e.r+1.35)){
          sim.addNaturalResource('wood',x,z,220);
        }
      }
    }
    for(const [type,x,z] of [['gold',26,-38],['stone',59,47],['food',26,39]]){
      for(let i=0;i<3;i++)sim.addNaturalResource(type,side*x,z+i*3,800);
    }
    sim.assignEconomy(owner);
  }
  sim.updateFog();
}
