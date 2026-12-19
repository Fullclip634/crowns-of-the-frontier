// Transport-neutral multiplayer room authority.
//
// The hosted Node server wraps this core with `ws` WebSockets, and the offline
// "Nearby" mode runs the very same core inside the host's browser (normally in
// a dedicated Worker) with WebRTC data channels. Keeping a single authority
// means validation, fog of war, reconnect windows and room lifecycle rules are
// identical whether a match is played through the server or on a local network.
//
// A connection only needs the small WebSocket-like surface used below:
// `readyState` (1 = open), `bufferedAmount`, `send(text)`, `close(code,reason)`
// and `terminate()`. The transport reports inbound text through the returned
// `message(raw)` handler and a closed link through `close()`.
import {Simulation} from './simulation.js';
import {FACTIONS,MAPS} from './data.js';
import {AI_HEALTH_LEVELS,BATTLE_SIZES,normalizeBattle,visibilityFor} from './custom-battle.js';
import {BattleChat} from '../server/battle-chat.js';
import {entityPerspective} from '../server/entity-perspective.js';
import {projectileVisualEvents} from './projectile-combat.js';
import {combatPerspective} from '../server/combat-perspective.js';
import {createVisibilityDelta} from './network-visibility.js';
import {kingdomScore} from './hud-macro.js';

// Web Crypto is available in Node 19+ and every browser that can run the game.
export function randomHex(bytes){const values=new Uint8Array(bytes);globalThis.crypto.getRandomValues(values);return Array.from(values,value=>value.toString(16).padStart(2,'0')).join('');}
const code=()=>randomHex(4).slice(0,6).toUpperCase();
const emptyStats=()=>({gathered:0,kills:0,lost:0,built:0,trained:0});
const snapshotCommit=Symbol('snapshotCommit');
export function createRoomCore({maxRooms=8,tickInterval=100}={}){
  const rooms=new Map();
  const canSend=(ws,type)=>{if(ws?.readyState!==1)return false;if(ws.bufferedAmount>=4000000){ws.terminate();return false;}return type!=='state'||ws.bufferedAmount<1000000;};
  const send=(ws,message)=>{if(!canSend(ws,message.type))return false;ws.send(JSON.stringify(message));return true;};
  const commitSnapshot=(room,side,state)=>{const commit=state?.[snapshotCommit];if(!commit)return;if(commit.visibility)room.visibility[side]=commit.visibility;for(const [id,value]of commit.resources)room.resources[side].set(id,value);};
  const custom=room=>room.options.mode==='custom';
  const watching=(room,side)=>room.options.hostSpectator===true&&side===room.options.slots.length;
  const observing=(room,side)=>watching(room,side)||custom(room)&&room.sim.players.filter(p=>p.team===room.sim.players[side].team).every(p=>p.defeated);
  const humanSlots=room=>custom(room)?room.options.slots.map((slot,i)=>slot.controller==='human'?i:-1).filter(i=>i>=0):[0,1];
  const connected=player=>player.ws?.readyState===1;
  const releaseVacantRoom=room=>{if(rooms.get(room.code)!==room||!room.players.length||room.players.some(player=>connected(player)||!player.conceded))return false;rooms.delete(room.code);return true;};
  const requiredPlayers=room=>room.players.filter(player=>!watching(room,player.side)&&!player.conceded&&!room.sim?.players[player.side]?.defeated);
  const waiting=room=>requiredPlayers(room).some(player=>!connected(player));
  const canStart=room=>humanSlots(room).every(side=>room.players.some(player=>player.side===side&&connected(player)&&player.ready));
  function restoreLobbySlot(room,side){
    const saved=room.slotDefaults?.[side],slot=room.options.slots?.[side];if(!room.sim&&saved&&slot){slot.name=saved.name;slot.faction=saved.faction;}
  }
  function lobby(room){
    const slots=custom(room)?room.options.slots.map((slot,side)=>({...slot,side,participant:room.players.find(p=>p.side===side)?.name||null,ready:room.players.find(p=>p.side===side)?.ready||false})):[];
    for(const player of room.players)send(player.ws,{type:'lobby',code:room.code,host:player.host,selfSide:player.side,spectator:watching(room,player.side),selfReady:player.ready,canStart:canStart(room),slots,players:room.players.map(p=>({side:p.side,name:p.name,faction:p.faction,ready:p.ready,connected:connected(p)})),options:room.options});
  }
  function closeLobby(room,message,leaving=null){
    if(rooms.get(room.code)!==room)return;rooms.delete(room.code);
    for(const player of room.players)if(player!==leaving){send(player.ws,{type:'closed',message});player.ws?.close(1000,'Room closed');}
  }
  const orderFor=(room,side)=>{const sides=room.sim.players.map((_,i)=>i);return watching(room,side)?sides:[side,...sides.filter(i=>i!==side)];};
  function frameVisibility(room,side,observer,cache){
    const key=observer?'observer':custom(room)&&room.sim.options.shareVision?`team:${room.sim.players[side].team}`:`side:${side}`,explored=room.explored[side];
    let visible=cache.get(key);
    if(!visible){visible=visibilityFor(room.sim,side,explored,observer);cache.set(key,visible);}
    else if(observer)explored.fill(1);
    else for(let cell=0;cell<visible.length;cell++)if(visible[cell])explored[cell]=1;
    return visible;
  }
  function rememberBuilding(room,side,entity,object=null,cache=null){
    const known=room.known[side];
    // Detached observations are read-only and can be shared within this frame.
    // Each commander's map retains its own older observation when vision ends.
    if(entity.hp>0){let memory=cache?.get(entity.id);if(!memory){memory=JSON.parse(JSON.stringify(object||entityPerspective(room.sim,side,entity)));cache?.set(entity.id,memory);}known.set(entity.id,memory);}
    else known.delete(entity.id);
  }
  function observeHeldState(room,side,visible,observer,memoryCache){
    const sim=room.sim,known=room.known[side],alive=new Set(),shown=e=>{const cell=sim.cell(e.x,e.z);return !!visible[cell.z*sim.gridSize+cell.x];};
    for(const entity of sim.entities){
      if(entity.kind!=='building')continue;
      if(entity.hp>0)alive.add(entity.id);
      if(entity.owner!==side&&(observer||shown(entity)))rememberBuilding(room,side,entity,null,memoryCache);
    }
    // Seeing empty ground must also clear an older remembered building.
    for(const [id,entity]of known)if(shown(entity)&&!alive.has(id))known.delete(id);
  }
  function perspective(room,side,compact=false,deltaVisibility=false,forceVisibility=false,frameVisible=null,memoryCache=null){
    const sim=room.sim,spectator=watching(room,side),order=orderFor(room,side),mapOwner=owner=>owner<0?owner:order.indexOf(owner),observer=observing(room,side);
    const explored=room.explored[side],visible=frameVisible||visibilityFor(sim,side,explored,observer),shown=e=>{const cell=sim.cell(e.x,e.z);return !!visible[cell.z*sim.gridSize+cell.x];};
    const data=compact?{time:sim.time,wave:sim.wave,nextWave:sim.nextWave,hold:sim.hold,enemyHold:sim.enemyHold,wonderTime:sim.wonderTime}:sim.serialize({omitProjectiles:true}),known=room.known[side],entities=[];
    if(compact&&sim.options.victory==='relic'){
      data.customRelicGoal=sim.customRelicGoal;
      data.customRelicHold=sim.customRelicHold;
    }
    if(!compact&&spectator)data.options={...data.options,spectator:true};
    data.projectiles=[];data.nextProjectileId=0;
    data.visualProjectiles=projectileVisualEvents(sim.projectiles,sim.time).map(event=>combatPerspective(sim,side,event,{observer})).filter(Boolean).map(event=>({...event,entity:{...event.entity,owner:mapOwner(event.entity.owner)},target:{...event.target,owner:mapOwner(event.target.owner)}}));
    for(const e of sim.entities){
      if(e.kind==='resource'){if(!compact)entities.push({...e});continue;}
      // Actor snapshots are complete lists. Missing units are removed by the
      // client; death effects and accumulated battle statistics travel separately.
      if(e.kind==='unit'&&e.hp<=0)continue;
      if(e.embarked&&e.owner!==side&&!observer)continue;
      if(e.owner===side||e.kind==='shrine'||shown(e)||observer){
        const object=entityPerspective(sim,side,e);
        if(e.kind==='building'&&e.owner!==side)rememberBuilding(room,side,e,object,memoryCache);
        object.owner=mapOwner(object.owner);
        entities.push(object);
      }
    }
    const shownIds=new Set(entities.map(entity=>entity.id));
    for(const [id,e]of known){if(shown(e)){if(!sim.get(id))known.delete(id);continue;}if(!shownIds.has(id))entities.push({...e,owner:mapOwner(e.owner)});}
    data.entities=entities;
    data.players=order.map(owner=>{const p=sim.players[owner],publicScore=p.defeated?0:kingdomScore(sim,owner);return owner===side?{...p,publicScore}:{...p,publicScore,resources:custom(room)&&sim.allied(side,owner)?{...p.resources}:{food:0,wood:0,gold:0,stone:0},tech:Object.fromEntries(Object.keys(p.tech).map(key=>[key,0])),battleStats:sim.ended?p.battleStats:emptyStats()};});
    data.aiStates=null;data.commanderAI=null;data.teamAlarms={};data.intel={};data.stats=spectator?emptyStats():custom(room)?sim.players[side].battleStats:room.stats[side];data.revealedOwners=(sim.revealedOwners||[]).map(mapOwner);
    data.ended=sim.ended?{...sim.ended,won:spectator?false:custom(room)?sim.ended.winningTeam===sim.players[side].team:side?!sim.ended.won:sim.ended.won,...(spectator?{spectator:true}:{})}:null;
    if(!custom(room)&&side){[data.hold,data.enemyHold]=[data.enemyHold,data.hold];data.wonderTime=[...data.wonderTime].reverse();}
    if(data.ended&&!spectator)data.ended.reason=custom(room)?(data.ended.won?'Your alliance controls the battlefield.':'Another alliance won the battle.'):`${data.ended.won?'Your kingdom won':'Your rival won'} the ${{skirmish:'conquest',tides:'naval conquest',regicide:'regicide',dominion:'dominion',wonder:'wonder race',koth:'king of the hill',deathmatch:'grand war',siege:'castle siege'}[room.options.mode]||room.options.mode} match.`;
    const resourceChanges=[];
    if(compact){data.compactResources=true;data.resourceUpdates=[];const cache=room.resources[side];for(const e of sim.entities){if(e.kind!=='resource'||!observer&&!shown(e))continue;const amount=Math.ceil(e.amount),value=`${amount}:${e.hp}`;if(forceVisibility||cache.get(e.id)!==value){resourceChanges.push([e.id,value]);data.resourceUpdates.push({id:e.id,amount,hp:e.hp});}}}
    const previous=compact&&deltaVisibility&&!forceVisibility?room.visibility[side]:null,sequence=previous?previous.sequence+1:0;
    const delta=previous?createVisibilityDelta(previous.visible,previous.explored,visible,explored,sequence):null;
    // Large reveals (for example observer mode) can be cheaper as full grids.
    if(delta&&JSON.stringify(delta).length<visible.length*4+32)data.visibilityDelta=delta;
    else{data.visible=Array.from(visible);data.explored=Array.from(explored);if(deltaVisibility)data.visibilitySequence=sequence;}
    const state=compact?{}:data;
    if(compact)for(const key of ['entities','players','time','wave','nextWave','hold','enemyHold','wonderTime','customRelicGoal','customRelicHold','stats','ended','revealedOwners','visualProjectiles','projectiles','nextProjectileId','visible','explored','visibilitySequence','visibilityDelta','compactResources','resourceUpdates','aiStates','commanderAI','teamAlarms','intel'])if(key in data)state[key]=data[key];
    // send() serializes synchronously before the simulation can advance.
    // Only fog memory and committed baselines outlive this outgoing object.
    Object.defineProperty(state,snapshotCommit,{value:{visibility:deltaVisibility?{visible:visible.slice(),explored:explored.slice(),sequence}:null,resources:resourceChanges}});
    return state;
  }
  function start(room){
    room.chat=new BattleChat();
    room.sim=new Simulation({...room.options,multiplayer:true,faction:room.players[0].faction});
    if(!custom(room)){
      room.sim.players[1].faction=room.players[1].faction;
      for(const type of ['towncenter','house','mill','barracks','range','stable','workshop','blacksmith','dock','keep']){const a=room.sim.owned(0,'building',type),b=room.sim.owned(1,'building',type);for(let i=0;i<Math.min(a.length,b.length);i++){b[i].x=-a[i].x;b[i].z=-a[i].z;}}
      for(const tower of room.sim.owned(1,'building','tower')){
        const overlaps=(x,z)=>room.sim.entities.some(other=>other.hp>0&&other.id!==tower.id&&other.kind==='building'&&Math.hypot(other.x-x,other.z-z)<other.r+tower.r+.15)||room.sim.barriers?.some(b=>Math.hypot(b.x-x,b.z-z)<b.r+tower.r+.2)||room.sim.isWater(x,z);
        if(!overlaps(tower.x,tower.z))continue;
        const limit=room.sim.halfWorld-tower.r-3;
        let moved=false;
        for(let r=3;r<=12&&!moved;r+=1.5)for(let i=0;i<16;i++){
          const ang=(i/16)*Math.PI*2,nx=tower.x+Math.cos(ang)*r,nz=tower.z+Math.sin(ang)*r;
          if(Math.abs(nx)<=limit&&Math.abs(nz)<=limit&&!overlaps(nx,nz)){tower.x=nx;tower.z=nz;moved=true;break;}
        }
      }
      for(const unit of room.sim.owned(1,'unit'))unit.hp=0;for(const unit of room.sim.owned(0,'unit')){const mirror=room.sim.addUnit(unit.type,1,-unit.x,-unit.z);if(unit.type==='fishingboat')room.sim.assignWorker(mirror);}room.sim.assignEconomy(1);room.sim.revision++;
      for(const e of room.sim.owned(1).filter(e=>e.kind==='unit'||e.kind==='building')){e.maxHp=room.sim.maxHP(e);e.hp=e.maxHp;}
    }
    room.explored=room.sim.players.map(()=>new Uint8Array(room.sim.gridSize**2));room.visibility=room.sim.players.map(()=>null);room.stats=room.sim.players.map(emptyStats);room.known=room.sim.players.map(()=>new Map());room.resources=room.sim.players.map(()=>new Map());room.effects=[];
    if(room.options.hostSpectator){room.explored.push(new Uint8Array(room.sim.gridSize**2));room.visibility.push(null);room.known.push(new Map());room.resources.push(new Map());}
    room.sim.on(event=>{
      if(event.type==='gathered')room.stats[event.owner].gathered+=event.amount;
      if(event.type==='trained'||event.type==='stat-trained')room.stats[event.entity.owner].trained++;
      if(event.type==='complete'||event.type==='stat-complete')room.stats[event.entity.owner].built++;
      if(event.type==='notice')send(room.players.find(p=>p.side===event.owner)?.ws,{type:'error',message:event.message});
      if(event.type==='donation')for(const side of [event.from,event.to])send(room.players.find(p=>p.side===side)?.ws,{type:'donation',from:room.sim.players[event.from].name,to:room.sim.players[event.to].name,resource:event.resource,amount:event.amount});
      if(event.type==='death'&&event.entity.owner>=0&&!event.entity.demolished){room.stats[event.entity.owner].lost++;if(event.entity.lastAttacker>=0&&event.entity.lastAttacker!==event.entity.owner)room.stats[event.entity.lastAttacker].kills++;}
      if(['attack','projectile-impact','death','heal','research','complete','trained','capture','unload','kingdom-defeated','remnants-revealed','ally-support','hero-skill','hero-levelup','wonder-started','wonder-completed','boiling-oil','veteran','spoils','gate-lock'].includes(event.type))room.effects.push(event);
    });
    for(const player of room.players){const state=perspective(room,player.side,false,custom(room)&&player.protocol>=2);if(send(player.ws,{type:'begin',state,code:room.code,waiting:waiting(room),chat:watching(room,player.side)?null:room.chat.session(room,player)}))commitSnapshot(room,player.side,state);}
  }
  function action(player,room,message){
    const s=room.sim;if(!s||s.ended||watching(room,player.side)||s.players[player.side]?.defeated||waiting(room))return;
    const owner=player.side,args=message.args||[],owns=id=>s.get(id)?.owner===owner,ids=list=>Array.isArray(list)?list.filter(owns).slice(0,160):[];
    switch(message.method){
      case 'smartCommand':{const target=s.get(args[1]);if(target&&target.owner!==owner&&!s.canSee(owner,target)){const cell=(target.kind==='resource'||target.kind==='relic')?s.cell(target.x,target.z):null;if(!cell||!room.explored[owner]?.[cell.z*s.gridSize+cell.x])return;}s.smartCommand(ids(args[0]),target,args[2],args[3],!!args[4],!!args[5],owner);break;}
      case 'build':{if(!s.canSee(owner,{x:args[1],z:args[2],r:0})){send(player.ws,{type:'error',message:'Construct buildings within your visible territory.'});break;}const layout=args[0]==='gate'&&args[6]&&Number.isFinite(args[6].angle)?{angle:args[6].angle}:undefined;s.build(args[0],args[1],args[2],ids(args[3]),owner,!!args[5],layout);break;}
      case 'buildWallLine':s.buildWallLine({x:args[0],z:args[1]},{x:args[2],z:args[3]},ids(args[4]),owner,true);break;
      case 'buildWallDraft':{const opts=args[5]&&typeof args[5]==='object'?{corner:!!args[5].corner,axisFirst:args[5].axisFirst==='z'?'z':'x'}:null;if(!s.buildWallDraft({x:args[0],z:args[1]},{x:args[2],z:args[3]},ids(args[4]),owner,true,opts).length)send(player.ws,{type:'error',message:'No sections can be built there now. Check the wall preview.'});break;}
      case 'convertWallToGate':if(owns(args[0])&&!s.convertWallToGate(args[0],owner))send(player.ws,{type:'error',message:'This wall cannot be converted. Check the site and your resources.'});break;
      case 'toggleGateLock':if(owns(args[0]))s.toggleGateLock(args[0],owner);break;
      case 'setGateLock':if(owns(args[0]))s.setGateLock(args[0],!!args[1],owner);break;
      case 'train':if(owns(args[0]))s.train(args[0],args[1]);break;
      case 'research':if(owns(args[0]))s.research(args[0],args[1]);break;
      case 'stop':s.stop(ids(args[0]));break;
      case 'patrol':s.patrol(ids(args[0]),args[1],args[2],!!args[3],owner);break;
      case 'guard':s.guard(ids(args[0]),args[1],!!args[2],owner);break;
      case 'setStance':s.setStance(ids(args[0]),args[1],owner);break;
      case 'unload':s.unload(args[0],args[1],args[2],owner);break;
      case 'townBell':s.townBell(args[0],owner);break;
      case 'returnToWork':s.returnToWork(args[0],owner);break;
      case 'seekShelter':s.seekShelter(ids(args[0]),args[1]??null,owner);break;
      case 'garrisonUnits':s.garrisonUnits(ids(args[0]),args[1]??null,owner);break;
      case 'assignWorker':if(owns(args[0])){const worker=s.get(args[0]);worker.order=null;s.assignWorker(worker);}break;
      case 'formation':if(['square','line','column'].includes(args[0]))s.players[owner].formation=args[0];break;
      case 'stance':s.setStance(ids(args[0]),['hold','defensive','aggressive'].includes(args[1])?args[1]:'aggressive',owner);break;
      case 'trade':if(['food','wood','stone'].includes(args[0]))s.trade(args[0],!!args[1],owner);break;
      case 'donateResources':if(custom(room)&&Number.isInteger(args[1])&&args[1]>=0&&args[1]<s.players.length){const recipient=orderFor(room,owner)[args[1]];if(!s.donateResources(owner,recipient,args[2],args[3]))send(player.ws,{type:'error',message:'Resource gift could not be sent. Check your balance and ally.'});}break;
      case 'demolish':if(owns(args[0]))s.demolish(args[0],owner);break;
      case 'cancelQueue':if(owns(args[0])&&Number.isInteger(args[1])&&args[1]>=0&&args[1]<s.get(args[0]).queue.length)s.cancelQueue(args[0],args[1],owner);break;
      case 'toggleHeroAutoCast':if(owns(args[0]))s.toggleHeroAutoCast(args[0],owner);break;
      case 'castHeroSkill':if(owns(args[0])&&(args[1]===0||args[1]===1))s.castHeroSkill(args[0],args[1],owner);break;
      case 'resign':if(custom(room)){s.resign(owner);player.conceded=true;}break;
    }
  }
  function concede(room,player,reason){
    player.conceded=true;delete player.disconnected;
    if(room.sim&&!room.sim.ended&&!watching(room,player.side)){if(custom(room)){room.sim.eliminateKingdom(player.side,reason);room.sim.checkVictory();}else room.sim.end(player.side!==0,reason);}
  }
  // Attach one transport connection. Returns the handlers the transport calls
  // for inbound text and for a closed link.
  function connect(ws){let player=null,room=null,count=0,windowTime=Date.now();ws.alive=true;
    function message(raw){try{
      const now=Date.now();if(now-windowTime>1000){windowTime=now;count=0;}if(++count>80)return;const message=JSON.parse(raw);if(!message||typeof message!=='object')return;
      ws.alive=true; // Valid application traffic also proves this link is alive.
      if(message.type==='ping'){send(ws,{type:'pong',stamp:message.stamp});return;}
      if(message.type==='create'&&!player){
        if(rooms.size>=maxRooms)return send(ws,{type:'error',message:'All match slots are busy. Try again after a match finishes.'});
        const input=message.options||{},base={map:MAPS[input.map]?input.map:'highlands',seed:Number.isFinite(input.seed)?input.seed:2026};let options;
        if(input.mode==='custom'){options=normalizeBattle({...input,...base,multiplayer:true});if(options.slots.filter(slot=>slot.controller==='human').length<(options.hostSpectator?1:2))return send(ws,{type:'error',message:options.hostSpectator?'Open at least one Human slot for a friend.':'Choose at least two human slots for a multiplayer room.'});}
        else options={...base,mode:['skirmish','regicide','dominion','wonder','tides','koth','deathmatch','siege'].includes(input.mode)?input.mode:'skirmish',difficulty:'normal',...(BATTLE_SIZES[input.mapSize]?{mapSize:input.mapSize}:{})};
        room={code:code(),options,players:[],created:now,slotDefaults:options.mode==='custom'?options.slots.map(({name,faction})=>({name,faction})):null};while(rooms.has(room.code))room.code=code();rooms.set(room.code,room);
        player={side:options.hostSpectator?options.slots.length:0,host:true,ready:true,protocol:Number(message.protocol)>=2?2:1,name:String(message.name||'Commander').slice(0,24),faction:FACTIONS[message.faction]?message.faction:'alder',token:randomHex(16),ws};room.players.push(player);
        if(custom(room)&&!options.hostSpectator){options.slots[0].name=player.name;options.slots[0].faction=player.faction;}
        send(ws,{type:'session',code:room.code,token:player.token});lobby(room);return;
      }
      if(message.type==='join'&&!player){
        room=rooms.get(String(message.code||'').toUpperCase());if(!room||room.sim)return send(ws,{type:'error',message:'That room is unavailable. Check its code.'});
        const free=humanSlots(room).filter(side=>!room.players.some(p=>p.side===side)),requested=custom(room)?room.options.slots.findIndex(slot=>slot.slotNumber===Number(message.slot)):-1,side=requested>=0?requested:free[0];
        if(!free.includes(side))return send(ws,{type:'error',message:'That human slot is unavailable. Choose another slot or use automatic assignment.'});
        player={side,host:false,ready:!custom(room),protocol:Number(message.protocol)>=2?2:1,name:String(message.name||'Commander').slice(0,24),faction:FACTIONS[message.faction]?message.faction:'raven',token:randomHex(16),ws};room.players.push(player);
        if(custom(room)){room.options.slots[side].name=player.name;room.options.slots[side].faction=player.faction;}
        send(ws,{type:'session',code:room.code,token:player.token});lobby(room);return;
      }
      if(message.type==='resume'&&!player){
        room=rooms.get(String(message.code||'').toUpperCase());player=room?.players.find(p=>p.token===message.token&&!p.conceded);if(!player)return send(ws,{type:'error',code:'session-ended',message:'That network session has ended.'});
        player.ws?.close();player.ws=ws;player.protocol=Number(message.protocol)>=2?2:1;delete player.disconnected;if(room.sim){const state=perspective(room,player.side,false,custom(room)&&player.protocol>=2);if(send(ws,{type:'begin',state,code:room.code,waiting:waiting(room),chat:watching(room,player.side)?null:room.chat.session(room,player)}))commitSnapshot(room,player.side,state);}else lobby(room);return;
      }
      if(!player||!room||player.ws!==ws||rooms.get(room.code)!==room)return;
      if(message.type==='visibility-resync'){if(player.ws===ws&&room.sim&&custom(room)&&player.protocol>=2)player.visibilityResync=true;return;}
      if(message.type==='chat'){
        if(!room.sim||watching(room,player.side)||player.ws!==ws||!rooms.has(room.code))return;
        const result=room.chat.accept(room,player,message);
        if(result.error)send(ws,{type:'chat-error',message:result.error});
        else for(const recipient of room.players)if(!watching(room,recipient.side)&&(!result.duplicate||recipient===player)&&room.chat.allowed(room,recipient.side,result.message))send(recipient.ws,{type:'chat',message:room.chat.packet(result.message)});
        return;
      }
      if(message.type==='ai-health'&&player.host&&!room.sim&&custom(room)){
        const slot=room.options.slots.find(slot=>slot.slotNumber===message.slot&&slot.controller==='ai');
        if(slot&&AI_HEALTH_LEVELS.includes(message.health)&&slot.aiHealth!==message.health){
          slot.aiHealth=message.health;
          for(const commander of room.players)if(!commander.host)commander.ready=false;
          lobby(room);
        }
        return;
      }
      if(message.type==='ready'&&!room.sim){player.ready=!!message.ready;lobby(room);}
      if(message.type==='slot'&&!room.sim&&custom(room)&&!player.host){const side=room.options.slots.findIndex(slot=>slot.slotNumber===Number(message.slot));if(humanSlots(room).includes(side)&&!room.players.some(p=>p!==player&&p.side===side)){restoreLobbySlot(room,player.side);player.side=side;player.ready=false;room.options.slots[side].name=player.name;room.options.slots[side].faction=player.faction;lobby(room);}}
      if(message.type==='start'&&player.host&&!room.sim){if(canStart(room))start(room);else send(ws,{type:'error',message:'Every human slot must be connected and ready before starting.'});}
      if(message.type==='action'){
        const args=message.args;
        const valid=(value,depth=0)=>{
          if(depth>3)return false;
          if(typeof value==='number')return Number.isFinite(value)&&Math.abs(value)<1e9;
          if(value==null||['string','boolean'].includes(typeof value))return true;
          if(Array.isArray(value))return value.length<=180&&value.every(v=>valid(v,depth+1));
          if(typeof value==='object'&&Object.getPrototypeOf(value)===Object.prototype){
            const keys=Object.keys(value);
            return keys.length<=8&&keys.every(k=>k!=='__proto__'&&k!=='constructor'&&k!=='prototype'&&valid(value[k],depth+1));
          }
          return false;
        };
        if(Array.isArray(args)&&args.every(v=>valid(v,0)))action(player,room,message);
      }
      if(message.type==='leave'){
        if(room.sim){concede(room,player,'Commander left the battle.');player.ws=null;releaseVacantRoom(room);}
        else if(player.host)closeLobby(room,'The host closed this room.',player);
        else{restoreLobbySlot(room,player.side);room.players=room.players.filter(p=>p!==player);lobby(room);}
        player=null;room=null;
      }
    }catch{send(ws,{type:'error',message:'The command could not be processed. Check the battle settings and try again.'});}}
    function close(){if(player&&player.ws===ws){player.ws=null;if(!player.conceded)player.disconnected=Date.now();if(!room.sim)player.ready=false;if(rooms.get(room.code)===room&&!releaseVacantRoom(room))lobby(room);}}
    return {message,close};
  }
  // A single throwing room used to escape the interval callback as an uncaught
  // exception, which terminates the process and drops every live match. Isolate
  // the failure to the room that caused it.
  function failRoom(room,error){
    console.error(`Room ${room?.code||'unknown'} tick failed; closing that room:`,error);
    try{closeLobby(room,'The battle could not continue. Create or join another room.');}
    catch(closeError){try{rooms.delete(room.code);}catch{}console.error('Room could not be closed cleanly:',closeError);}
  }
  let snapshotClock=0;const timer=setInterval(()=>{snapshotClock++;for(const room of rooms.values()){try{
    let lobbyChanged=false;
    for(const player of room.players)if(!player.ws&&player.disconnected&&Date.now()-player.disconnected>120000){concede(room,player,'Commander did not reconnect.');if(!room.sim&&!player.host){restoreLobbySlot(room,player.side);room.players=room.players.filter(other=>other!==player);lobbyChanged=true;}}
    if(!room.sim&&room.players.some(player=>player.host&&player.conceded)){closeLobby(room,'The host did not reconnect. Create or join another room.');continue;}
    if(lobbyChanged)lobby(room);
    if(releaseVacantRoom(room))continue;
    if(room.sim&&!waiting(room))room.sim.tick(.1);
    if(room.sim&&snapshotClock%2===0){const visionCache=new Map(),memoryCache=new Map();for(const player of room.players){
      if(!connected(player))continue;const observer=observing(room,player.side),visible=frameVisibility(room,player.side,observer,visionCache);
      // Preserve scouting during congestion without preparing discarded actor,
      // resource, effect and fog-delta packets for this connection.
      if(!canSend(player.ws,'state')){observeHeldState(room,player.side,visible,observer,memoryCache);continue;}
      const map=orderFor(room,player.side),mapOwner=owner=>owner<0?owner:map.indexOf(owner);
      const effects=room.effects.map(e=>combatPerspective(room.sim,player.side,e,{observer})).filter(Boolean).filter(e=>!e.entity?.embarked||e.entity.owner===player.side||observer).filter(e=>e.type==='ally-support'?(watching(room,player.side)||room.sim.allied(player.side,e.ally)):['hero-levelup','veteran','spoils'].includes(e.type)?(observer||e.owner===player.side):observer||e.owner===player.side||['kingdom-defeated','remnants-revealed','wonder-started','wonder-completed'].includes(e.type)||e.entity?.owner===player.side||e.target?.owner===player.side||(e.entity&&room.sim.canSee(player.side,e.entity))||(Number.isFinite(e.x)&&Number.isFinite(e.z)&&room.sim.canSee(player.side,{x:e.x,z:e.z,r:2}))).slice(-60).map(e=>JSON.parse(JSON.stringify(e,(key,value)=>key==='path'||key==='orders'?undefined:value))).map(e=>{if(e.owner>=0)e.owner=mapOwner(e.owner);if(e.ally>=0)e.ally=mapOwner(e.ally);if(e.visualTargets)for(const target of e.visualTargets)target.owner=mapOwner(target.owner);for(const key of ['entity','target'])if(e[key]){e[key]=entityPerspective(room.sim,player.side,e[key]);if(e[key].owner>=0)e[key].owner=mapOwner(e[key].owner);}return e;});
      const state=perspective(room,player.side,custom(room),custom(room)&&player.protocol>=2,player.visibilityResync,visible,memoryCache);
      if(send(player.ws,{type:'state',state,effects,waiting:waiting(room)})){commitSnapshot(room,player.side,state);player.visibilityResync=false;}
    }room.effects=[];}
    if(room.players.every(p=>!p.ws)&&Date.now()-Math.max(room.created,...room.players.map(p=>p.disconnected||0))>150000)rooms.delete(room.code);
  }catch(error){failRoom(room,error);}}},tickInterval);
  return {rooms,connect,close(){clearInterval(timer);}};
}
