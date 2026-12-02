import {connectCliffPassWall} from './terrain-barriers.js';
import {VALE_HOME,VALE_STARTS,LEGACY_VALE,valeCliffAt,valePoint} from './limestone-vale.js';

function spawnValeWildlife(sim,point,map){
  const placeSafe=(x,z,pad=2.2)=>{
    if(Math.abs(x)>sim.halfWorld-8||Math.abs(z)>sim.halfWorld-8||sim.isWater(x,z)||valeCliffAt(x,z,pad,map))return false;
    return !sim.entities.some(e=>e.hp>0&&(
      (e.kind==='building'||e.kind==='shrine'||e.kind==='relic')&&Math.hypot(e.x-x,e.z-z)<e.r+3.0||
      e.kind==='resource'&&Math.hypot(e.x-x,e.z-z)<1.65
    ));
  };
  // 1. Flock of 4 herdable sheep right near the player's sunlit western Mill (classic AoE2 opening!)
  const flockCenter=point(-74,3);
  for(let i=0;i<4;i++){
    const ang=(i/4)*Math.PI*2+.4,sx=flockCenter.x+Math.cos(ang)*2.2,sz=flockCenter.z+Math.sin(ang)*2.2;
    if(!placeSafe(sx,sz,1.5))continue;
    const sheep=sim.addResource('food',sx,sz,150);
    sheep.wildlife='sheep';sheep.displayName='Flock sheep';sheep.r=.95;sheep.herdOwner=-1;
    sheep.homeX=flockCenter.x;sheep.homeZ=flockCenter.z;sheep.angle=ang+1.2;
    sheep.grazeTimer=2+i*.9;sheep.wandering=false;sheep.wanderX=sx;sheep.wanderZ=sz;
  }
  // 2. Wild Boars patrolling the sunlit outer valley glades (high-yield classic AoE2 hunts!)
  for(const [bx,bz] of [[-51,24],[18,32]]){
    const boarPos=point(bx,bz);
    if(!placeSafe(boarPos.x,boarPos.z,2.0))continue;
    const boar=sim.addResource('food',boarPos.x,boarPos.z,340);
    boar.wildlife='boar';boar.displayName='Wild boar';boar.r=1.15;
    boar.homeX=boarPos.x;boar.homeZ=boarPos.z;boar.angle=.9;
    boar.grazeTimer=3.5;boar.wandering=false;boar.wanderX=boarPos.x;boar.wanderZ=boarPos.z;
  }
  // 3. Four roaming Wild Deer herds across the grand 400x400 valley meadows
  const deerGlades=[[-48,-40],[-42,48],[38,52],[-54,-82]];
  deerGlades.forEach(([gx,gz],herdIdx)=>{
    const center=point(gx,gz);
    for(let i=0;i<3;i++){
      const ang=(i/3)*Math.PI*2+.5,dx=center.x+Math.cos(ang)*2.5,dz=center.z+Math.sin(ang)*2.5;
      if(!placeSafe(dx,dz,1.8))continue;
      const deer=sim.addResource('food',dx,dz,280);
      deer.wildlife=i===0?'deer':'doe';deer.displayName=i===0?'Wild stag':'Wild deer';deer.r=1.2;
      deer.herdId=herdIdx+1;deer.homeX=center.x;deer.homeZ=center.z;deer.angle=ang;
      deer.grazeTimer=1.8+i*1.1;deer.wandering=false;deer.wanderX=dx;deer.wanderZ=dz;
    }
  });
  // 4. River Fish Shoals glistening along the winding turquoise river north & south of both fords
  for(const z of [-168,-142,-116,-88,-60,-32,32,58,82,132,158,178]){
    const riverMid=Math.sin(z*.028)*11;
    const fx=riverMid+(sim.rng()-.5)*4.2;
    if(!sim.isWater(fx,z))continue;
    const fish=sim.addNaturalResource('food',fx,z,1500);
    fish.water=true;fish.r=2.0;
  }
}

function spawnValeLandmarks(sim,point,map){
  // 1. Emerald Ford Shrine in the lush southern valley glade (passive Gold while controlled!)
  const shrinePos=point(-16,42);
  if(!sim.isWater(shrinePos.x,shrinePos.z)&&!valeCliffAt(shrinePos.x,shrinePos.z,3.5,map)){
    const shrine=sim.addShrine(shrinePos.x,shrinePos.z);
    shrine.displayName='Emerald Vale Shrine';
  }
  // 2. Three Sacred Relics tucked in picturesque valley clearings (for Monastery Relic passive gold!)
  const relicSpots=[[-44,-62],[19,48],[56,36]];
  for(const [rx,rz] of relicSpots){
    const p=point(rx,rz);
    if(sim.isWater(p.x,p.z)||valeCliffAt(p.x,p.z,2.4,map))continue;
    if(sim.entities.some(e=>e.hp>0&&e.kind==='building'&&Math.hypot(e.x-p.x,e.z-p.z)<e.r+4))continue;
    sim.addRelic(p.x,p.z);
  }
  // 3. Warden Corvin's Outer Valley Watchposts (North-East River Toll & South-East Quarry Camp)
  //    Both sit cleanly clear of VALE_MUSTER so crossing to muster is fair, while raiding them
  //    yields rich contested gold & stone mines to fuel an Imperial Castle & Trebuchet boom!
  for(const [ox,oz,title,mineType] of [[20,-24,'Corvin’s toll watchpost','gold'],[44,68,'Corvin’s southern quarry post','stone']]){
    const outpost=point(ox,oz);
    if(sim.isWater(outpost.x,outpost.z)||valeCliffAt(outpost.x,outpost.z,3.4,map))continue;
    const watch=sim.addBuilding('tower',1,outpost.x,outpost.z,true);
    watch.displayName=title;
    for(const [type,dx,dz] of [['spearman',-3.4,2.6],['spearman',3.2,2.8],['archer',-2.4,-3.2],['archer',3.0,-2.6]]){
      const ux=outpost.x+dx,uz=outpost.z+dz;
      if(!sim.isWater(ux,uz)&&!valeCliffAt(ux,uz,.5,map))sim.addUnit(type,1,ux,uz);
    }
    for(let i=0;i<3;i++){
      const gx=outpost.x+6.5+i*2.8,gz=outpost.z-4.5+(i%2)*2.6;
      if(!sim.isWater(gx,gz)&&!valeCliffAt(gx,gz,1.8,map))sim.addNaturalResource(mineType,gx,gz,920);
    }
  }
  // 4. Atmospheric Medieval Battlefield Props (campfires, tents, glowing braziers, stakes, crates, mossy ruins)
  const addProp=(kind,dx,dz,rot=0,scale=1)=>{
    const p=point(dx,dz);
    if(Math.abs(p.x)>sim.halfWorld-6||Math.abs(p.z)>sim.halfWorld-6||sim.isWater(p.x,p.z)||valeCliffAt(p.x,p.z,1.5,map))return;
    if(sim.entities.some(e=>e.hp>0&&e.kind==='building'&&Math.hypot(e.x-p.x,e.z-p.z)<e.r+2.2))return;
    sim.battlefieldProps.push({kind,x:p.x,z:p.z,rot,scale});
  };
  // Ford bank braziers & defensive stakes framing both river crossings (strictly clear of the road!)
  addProp('brazier',-12,-9,0,1.05);
  addProp('brazier',-12,9,0,1.05);
  addProp('brazier',12,-9,0,1.05);
  addProp('brazier',12,9,0,1.05);
  addProp('stakes',-15,-11,-.4,1.0);
  addProp('stakes',15,11,2.7,1.0);
  // Southern Valley Ford approach markers
  addProp('brazier',-12,58,0,1.0);
  addProp('brazier',12,72,0,1.0);
  // Western village war-camp atmosphere
  addProp('tent',-52,-11,.35,1.0);
  addProp('campfire',-58,-4,0,1.0);
  addProp('crates',-75,24,.6,1.0);
  // Corvin's River Watchpost & Southern Quarry encampments
  addProp('tent',17,-29,.55,1.0);
  addProp('campfire',23,-21,0,1.0);
  addProp('stakes',15,-22,-1.1,1.0);
  addProp('crates',23,-28,-.3,1.0);
  addProp('tent',41,63,.4,1.0);
  addProp('campfire',47,71,0,1.0);
  addProp('crates',48,65,-.4,1.0);
  // Scenic mossy stone ruins in the northern valley glade
  addProp('ruin',-18,-74,.3,1.15);
  // Eastern Citadel gatehouse braziers & siege courtyard tents
  addProp('brazier',52,-14,0,1.1);
  addProp('brazier',52,-28,0,1.1);
  addProp('tent',74,-45,-.4,1.05);
  addProp('crates',84,-14,.4,1.0);
}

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
    Object.assign(player,{
      start:sim.spawnPositions[owner],
      age:2,
      resources:settlements
        ? {food:720,wood:680,gold:400,stone:360}
        : {food:620,wood:560,gold:310,stone:280},
    });
    if(owner===1){
      player.name='Warden Corvin';
      if(!veteran)player.resources={food:320,wood:400,gold:190,stone:200};
    }

    if(settlements){
      const plan=owner===0?
        [['towncenter',-68,-7],['house',-79,-11],['house',-75,-19],['house',-63,-22],
          ['mill',-78,10],['farm',-83,10],['farm',-87,16],['farm',-80,17],['farm',-74,15],
          ['barracks',-55,3],['range',-60,-12],['blacksmith',-66,12],['camp',-69,24]]:
        [['towncenter',73,-31],['keep',82,-22],['house',81,-35],['house',73,-39],['house',86,-29],
          ['barracks',66,-14],['stable',66,-33],['range',65,-40],['blacksmith',73,-21],['mill',77,-13],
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
        if(veteran){
          addBuilding('tower',legacy?-20:-15,13);
          addBuilding('workshop',4,-19);
        }
      }
    }

    for(let i=0;i<10;i++)addUnit('villager',6+i%5*2,-1-Math.floor(i/5)*2);
    const force=owner===0
      ? (settlements?['scout','spearman','spearman','spearman','archer','archer','archer','swordsman','swordsman','knight']:['scout','spearman','spearman','archer','archer','swordsman'])
      : (settlements?['spearman','spearman','spearman','archer','archer','archer','swordsman','swordsman','knight','knight']:['spearman','spearman','spearman','archer','archer','archer','swordsman','knight']);
    force.forEach((type,index)=>addUnit(type,-11+index%4*2,-4+Math.floor(index/4)*4));
    if(settlements){
      // Hero Generals lead the climactic finale on both sides!
      if(owner===0){
        const heroType=`hero_${player.faction||'alder'}`;
        addUnit(heroType,-7,4);
      }else{
        const bossPos=point(76,-25);
        const boss=sim.addUnit('hero_raven',1,bossPos.x,bossPos.z);
        boss.displayName='Warden Corvin';
      }
    }

    const woodline=(x,z,count)=>{for(let i=0;i<count;i++){
      const wx=start.x+side*(x+i%4*2.7+(sim.rng()-.5)*.65),wz=start.z+z+Math.floor(i/4)*2.6+(sim.rng()-.5)*.65;
      const p=point(wx,wz);
      if(!valeCliffAt(p.x,p.z,1.4,map)&&(!settlements||!sim.entities.some(e=>e.kind==='building'&&Math.hypot(e.x-p.x,e.z-p.z)<e.r+1.8)))sim.addNaturalResource('wood',p.x,p.z,260);
    }};
    woodline(7,20,12);
    woodline(10,-27,12);
    for(const [type,x,z,count,amount] of [['food',20,0,4,320],['gold',3,23,4,820],['stone',-2,-26,4,820]]){
      for(let i=0;i<count;i++){
        const p=point(start.x+side*(legacy?x:owner===1?x-3:x),start.z+z+i*2.8);
        if(legacy||!valeCliffAt(p.x,p.z,1.8,map)&&(!settlements||!sim.entities.some(e=>e.kind==='building'&&Math.hypot(e.x-p.x,e.z-p.z)<e.r+1.8)))sim.addNaturalResource(type,p.x,p.z,amount);
      }
    }
    const groves=legacy?[[47,-57,34],[73,55,36],[91,-70,26],[30,56,22],[76,87,22],[16,-33,18],[17,43,16]]:
      owner===0?[[50,-46,42],[79,61,50],[37,57,42],[97,-58,32],[26,23,20],[48,-79,32],[29,-62,36],[92,16,30]]:
      [[47,-70,38],[75,30,44],[92,-77,44],[32,53,32],[89,55,28],[29,-41,16],[27,48,36],[96,8,28]];
    for(const [cx,cz,count] of groves){
      for(let i=0;i<count;i++){
        const {x,z}=point(side*(cx+(sim.rng()-.5)*26),cz+(sim.rng()-.5)*27);
        if(!valeCliffAt(x,z,1.5,map)&&!sim.isWater(x,z)&&Math.abs(x)>12&&!sim.entities.some(e=>Math.hypot(e.x-x,e.z-z)<e.r+1.5)){
          sim.addNaturalResource('wood',x,z,240);
        }
      }
    }
    const deposits=legacy?[['gold',26,-38],['stone',59,47],['food',26,39]]:
      owner===0?[['gold',23,-38],['stone',59,53],['food',30,46],['gold',52,32]]:[['gold',37,-58],['stone',57,23],['food',23,32],['stone',42,46]];
    for(const [type,x,z] of deposits){
      for(let i=0;i<3;i++){
        const p=point(side*x,z+i*3);
        if(legacy||!sim.isWater(p.x,p.z)&&!valeCliffAt(p.x,p.z,1.8,map)&&!sim.entities.some(e=>e.kind==='building'&&Math.hypot(e.x-p.x,e.z-p.z)<e.r+2.2))sim.addNaturalResource(type,p.x,p.z,880);
      }
    }
    sim.assignEconomy(owner);
  }
  if(settlements&&!legacy){
    spawnValeLandmarks(sim,point,map);
    spawnValeWildlife(sim,point,map);
  }
  sim.updateFog();
}
