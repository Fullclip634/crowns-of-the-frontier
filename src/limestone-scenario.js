import {connectCliffPassWall} from './terrain-barriers.js';
import {VALE_HOME,VALE_STARTS,LEGACY_VALE,valeCliffAt,valePoint} from './limestone-vale.js';

export function buildLimestoneScenario(sim){
  const map=sim.options.map,legacy=map===LEGACY_VALE;
  const settlements=sim.options.valeSettlements===1;
  const point=legacy?(x,z)=>({x,z}):valePoint;
  const starts=legacy?[{x:-VALE_HOME,z:0},{x:VALE_HOME,z:0}]:VALE_STARTS;
  sim.spawnPositions=starts.map(({x,z})=>point(x,z));
  const difficulty=sim.options.difficulty;
  const veteran=difficulty==='hard'||difficulty==='brutal';
  sim.nextAttack=(settlements?{story:460,normal:390,hard:285,brutal:240}:{story:400,normal:335,hard:255,brutal:220})[difficulty];
  for(const [owner,start] of starts.entries()){
    const side=owner===0?-1:1;
    const addBuilding=(type,x,z)=>{
      const p=point(start.x+side*x,start.z+z);
      return sim.addBuilding(type,owner,p.x,p.z,true);
    };
    const addUnit=(type,x,z)=>{
      const p=point(start.x+side*x,start.z+z);
      return sim.addUnit(type,owner,p.x,p.z);
    };
    const player=sim.players[owner];
    Object.assign(player,{start:sim.spawnPositions[owner],age:2,resources:{food:620,wood:560,gold:310,stone:280}});
    if(owner===1){
      player.name='Warden Corvin';
      if(!veteran)player.resources={food:280,wood:360,gold:170,stone:180};
    }

    if(settlements){
      const plan=owner===0?
        [['towncenter',-68,-7],['house',-79,-11],['house',-75,-19],['house',-63,-22],
          ['mill',-78,10],['farm',-83,10],['farm',-87,16],['farm',-80,17],['farm',-74,15],
          ['barracks',-55,3],['range',-60,-12],['camp',-69,24]]:
        [['towncenter',73,-31],['keep',82,-22],['house',81,-35],['house',73,-39],
          ['barracks',66,-14],['stable',66,-33],['range',65,-40],['mill',77,-13],
          ['tower',61,-30],['workshop',80,-9]];
      for(const [type,x,z] of plan){
        const spot=point(x,z),site=sim.addBuilding(type,owner,spot.x,spot.z,true);
        if(type==='keep')site.displayName='Corvin’s stronghold';
      }
      if(owner===1){
        const gateLine=connectCliffPassWall(sim,1,point(55,-48),point(55,-2),null,{withTower:false});
        const gate=gateLine.gates[0];
        if(gate)gate.displayName='Corvin’s ridge gate';
        if(veteran){
          const tower=point(60,-9);
          sim.addBuilding('tower',1,tower.x,tower.z,true);
        }
      }
    }else{
      addBuilding('towncenter',0,-7);
      addBuilding('house',!legacy&&owner===1?8:12,-13);
      addBuilding('house',!legacy&&owner===1?11:14,13);
      addBuilding('barracks',0,14);
      addBuilding('range',-8,-17);
      addBuilding('mill',12,0);
      if(owner===1){
        const keep=addBuilding('keep',-2,7);
        keep.displayName='Corvin’s stronghold';
        addBuilding('tower',legacy?-20:-16,-13);
        if(veteran) {
          addBuilding('tower',legacy?-20:-15,13);
          addBuilding('workshop',4,-19);
        }
      }
    }

    for(let i=0;i<10;i++)addUnit('villager',6+i%5*2,-1-Math.floor(i/5)*2);
    const force=owner===0?['scout','spearman','spearman','archer','archer','swordsman']:
      ['spearman','spearman','spearman','archer','archer','archer','swordsman','knight'];
    force.forEach((type,index)=>addUnit(type,-11+index%4*2,-3+Math.floor(index/4)*5));

    const woodline=(x,z,count)=>{for(let i=0;i<count;i++){
      const wx=start.x+side*(x+i%4*2.7+(sim.rng()-.5)*.65),wz=start.z+z+Math.floor(i/4)*2.6+(sim.rng()-.5)*.65;
      const p=point(wx,wz);
      if(!valeCliffAt(p.x,p.z,1.4,map)&&(!settlements||!sim.entities.some(e=>e.kind==='building'&&Math.hypot(e.x-p.x,e.z-p.z)<e.r+1.8)))sim.addNaturalResource('wood',p.x,p.z,240);
    }};
    woodline(7,20,12);
    woodline(10,-27,12);
    for(const [type,x,z,count,amount] of [['food',20,0,4,300],['gold',3,23,3,760],['stone',-2,-26,3,760]]){
      for(let i=0;i<count;i++){
        const p=point(start.x+side*(legacy?x:owner===1?x-3:x),start.z+z+i*2.8);
        if(legacy||!valeCliffAt(p.x,p.z,1.8,map)&&(!settlements||!sim.entities.some(e=>e.kind==='building'&&Math.hypot(e.x-p.x,e.z-p.z)<e.r+1.8)))sim.addNaturalResource(type,p.x,p.z,amount);
      }
    }
    const groves=legacy?[[47,-57,34],[73,55,36],[91,-70,26],[30,56,22],[76,87,22],[16,-33,18],[17,43,16]]:
      owner===0?[[50,-46,36],[79,61,44],[37,57,37],[97,-58,25],[26,23,18],[48,-79,25],[29,-62,30]]:
      [[47,-70,32],[75,30,38],[92,-77,40],[32,53,26],[89,55,22],[29,-39,14],[27,48,32]];
    for(const [cx,cz,count] of groves){
      for(let i=0;i<count;i++){
        const {x,z}=point(side*(cx+(sim.rng()-.5)*26),cz+(sim.rng()-.5)*27);
        if(!valeCliffAt(x,z,1.5,map)&&!sim.isWater(x,z)&&Math.abs(x)>10&&!sim.entities.some(e=>Math.hypot(e.x-x,e.z-z)<e.r+1.35)){
          sim.addNaturalResource('wood',x,z,220);
        }
      }
    }
    const deposits=legacy?[['gold',26,-38],['stone',59,47],['food',26,39]]:
      owner===0?[['gold',23,-38],['stone',59,53],['food',30,46]]:[['gold',37,-58],['stone',57,23],['food',23,32]];
    for(const [type,x,z] of deposits){
      for(let i=0;i<3;i++){
        const p=point(side*x,z+i*3);
        if(legacy||!sim.isWater(p.x,p.z)&&!valeCliffAt(p.x,p.z,1.8,map))sim.addNaturalResource(type,p.x,p.z,800);
      }
    }
    sim.assignEconomy(owner);
  }
  sim.updateFog();
}
