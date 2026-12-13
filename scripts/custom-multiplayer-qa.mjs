import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {once} from 'node:events';
import http from 'node:http';
import path from 'node:path';
import WebSocket from 'ws';
import {attachRooms} from '../server/rooms.js';

// An isolated server keeps this destructive victory/reconnect check away from
// rooms people may currently be playing on the normal Wi-Fi game server.
const root=path.resolve('dist'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((request,response)=>{
  const file=path.resolve(root,'.'+(new URL(request.url,'http://localhost').pathname==='/'?'/index.html':new URL(request.url,'http://localhost').pathname));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){response.writeHead(404);response.end();return;}
  response.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(file).pipe(response);
});
const service=attachRooms(server);await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'msedge'}),headless:true,args:['--enable-webgl','--ignore-gpu-blocklist']}),errors=[],reports=[];let rival=null,rivalState=null;fs.mkdirSync('test-results',{recursive:true});
async function open(options){const page=await browser.newPage(options);page.setDefaultTimeout(60000);page.on('pageerror',error=>{errors.push(error.message);console.log('Browser error:',error.message);});await page.addInitScript(()=>localStorage.setItem('crowns-settings',JSON.stringify({quality:'low',volume:0,music:false,weather:'clear',autoQuality:false})));await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.frontier?.view);return page;}
async function limitSoftwareRendering(page){
  if(process.env.QA_SOFTWARE_GPU!=='1')return;
  await page.evaluate(()=>{
    const view=frontier.view,render=view.render.bind(view);
    let last=-Infinity;
    view.render=(...args)=>{
      if(performance.now()-last<1500)return;
      last=performance.now();
      return render(...args);
    };
  });
}
async function join(page,code,name,slot=0){await page.evaluate(()=>frontier.action('lan'));await page.locator('#lan-name').fill(name);await page.locator('#lan-code').fill(code);await page.locator('#lan-slot').selectOption(String(slot));await page.locator('[data-action=lan-join]').click();await page.waitForSelector('#room-code');}
try{
  const host=await open({viewport:{width:1440,height:900}});await host.locator('[data-action=custom-battle]').first().click();await host.locator('[data-battle-preset="2v2"]').click();await host.locator('#custom-age').selectOption('1');await host.locator('#custom-type-1').selectOption('human');await host.locator('#custom-type-2').selectOption('human');await host.locator('#custom-difficulty-3').selectOption('hard');await host.locator('[data-action=custom-host]').click();await host.waitForSelector('#room-code');const code=await host.locator('#room-code').textContent();assert.ok(await host.locator('[data-action=lan-start]').isDisabled());
  await host.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});window.requestAnimationFrame=()=>0;resolve();})));console.log('Host room created; checking guest slot selection.');
  const ally=await open({viewport:{width:844,height:390},isMobile:true,hasTouch:true}),phoneBeginnings=[];ally.on('websocket',socket=>socket.on('framereceived',frame=>{const message=JSON.parse(String(frame.payload));if(message.type==='begin')phoneBeginnings.push(message.state);}));await limitSoftwareRendering(ally);await join(ally,code,'Phone ally',2);assert.ok(await ally.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await ally.locator('#lobby-slot').selectOption('3');await ally.waitForFunction(()=>document.querySelector('#lobby-slot')?.value==='3');await ally.locator('#lobby-slot').selectOption('2');await ally.waitForFunction(()=>document.querySelector('#lobby-slot')?.value==='2');
  // Eight rendered clients belong on eight devices. This 4 GB QA machine uses
  // two browser connections (the background host does not render) and a third
  // real WebSocket commander for the mixed-room check.
  rival=new WebSocket(base.replace('http:','ws:')+'socket');await new Promise(resolve=>rival.once('open',resolve));rival.on('message',raw=>{const message=JSON.parse(raw);if(['begin','state'].includes(message.type))rivalState=message.state;});
  const joined=new Promise(resolve=>{const handler=raw=>{if(JSON.parse(raw).type==='session'){rival.off('message',handler);resolve();}};rival.on('message',handler);});rival.send(JSON.stringify({type:'join',name:'Rival commander',faction:'raven',code,slot:3}));await joined;
  if(await host.locator('[data-action=lan-ready]').getAttribute('aria-pressed')!=='true')await host.locator('[data-action=lan-ready]').click();rival.send(JSON.stringify({type:'ready',ready:true}));assert.ok(await host.locator('[data-action=lan-start]').isDisabled());await ally.locator('[data-action=lan-ready]').tap();await host.waitForFunction(()=>!document.querySelector('[data-action=lan-start]').disabled);await host.locator('[data-action=lan-ready]').click();await host.waitForFunction(()=>document.querySelector('[data-action=lan-start]').disabled);await host.locator('[data-action=lan-ready]').click();await host.waitForFunction(()=>!document.querySelector('[data-action=lan-start]').disabled);await host.screenshot({path:'test-results/custom-multiplayer-lobby.png'});await host.locator('[data-action=lan-start]').click();
  for(const page of [host,ally])await page.waitForFunction(()=>frontier.playing&&frontier.sim.options.multiplayer);console.log('Desktop and phone browsers started; checking private economies, training and reconnect.');
  const room=service.rooms.get(code);assert.equal(room.sim.players.length,4);assert.equal(room.sim.players[3].difficulty,'hard');
  for(const [page,name,team]of [[host,room.sim.players[0].name,1],[ally,'Phone ally',1]]){
    const view=await page.evaluate(()=>({name:frontier.sim.players[0].name,team:frontier.sim.players[0].team,size:frontier.sim.worldSize,private:frontier.sim.players.filter(p=>p.team!==frontier.sim.players[0].team).every(player=>Object.values(player.resources).every(value=>value===0)),controller:frontier.sim.players[0].controller,home:frontier.view.target.toArray(),start:frontier.sim.players[0].start}));assert.equal(view.name,name);assert.equal(view.team,team);assert.equal(view.size,480);assert.equal(view.controller,'human');assert.ok(view.private);assert.ok(Math.hypot(view.home[0]-view.start.x,view.home[2]-view.start.z)<1);reports.push(view);
  }
  const homeBarracks=room.sim.owned(0,'building','barracks')[0];rival.send(JSON.stringify({type:'action',method:'train',args:[homeBarracks.id,'spearman']}));await ally.waitForTimeout(350);assert.equal(homeBarracks.queue.length,0);
  const serverProduction=()=>room.sim.owned(1,'unit','villager').length+
    room.sim.owned(1,'building','towncenter')[0].queue.filter(item=>item.type==='villager').length;
  const expected=serverProduction()+1;
  await ally.evaluate(()=>frontier.select([frontier.sim.owned(0,'building','towncenter')[0].id]));
  await ally.locator('[data-train=villager]').tap();
  // A slow renderer may skip the entire training interval between two frames.
  // Require one additional paid villager on the phone, server and reconnect.
  await ally.waitForFunction(count=>{
    const s=frontier.sim;
    const queue=s.owned(0,'building','towncenter')[0].queue;
    return s.owned(0,'unit','villager').length+queue.filter(item=>item.type==='villager').length===count;
  },expected,{polling:100});
  assert.equal(serverProduction(),expected,'server must accept exactly one villager');
  await ally.reload({waitUntil:'domcontentloaded'});
  await ally.waitForFunction(()=>window.frontier?.view);
  await limitSoftwareRendering(ally);
  await host.waitForFunction(()=>document.querySelector('#alert-line')?.textContent.includes('WAITING'));
  await ally.evaluate(()=>frontier.action('lan'));await ally.locator('[data-action=lan-resume]').tap();await ally.waitForFunction(()=>frontier.playing&&frontier.sim.players[0].name==='Phone ally');const resumed=phoneBeginnings.at(-1),restoredQueue=resumed.entities.find(e=>e.owner===0&&e.type==='towncenter').queue.filter(item=>item.type==='villager').length,restoredWorkers=resumed.entities.filter(e=>e.hp>0&&e.owner===0&&e.type==='villager').length;assert.equal(restoredQueue+restoredWorkers,expected,'rejoin preserves paid production, including units that finish before the browser draws');await host.waitForFunction(()=>!document.querySelector('#alert-line').textContent.includes('WAITING'));
  const radar=await ally.locator('#minimap').boundingBox();assert.equal(radar.width,radar.height);await ally.screenshot({path:'test-results/custom-multiplayer-phone.png'});
  console.log('Phone rejoined; checking continued play after the host is defeated.');await host.evaluate(()=>frontier.action('resign'));await host.waitForFunction(()=>frontier.sim.players[0].defeated);assert.equal(room.sim.ended,null);assert.ok(await host.locator('.battle-spectating').isVisible());
  rival.send(JSON.stringify({type:'action',method:'resign',args:[]}));await ally.waitForFunction(()=>frontier.sim.players.find(player=>player.name==='Rival commander')?.defeated);assert.equal(room.sim.ended,null);room.sim.resign(3);
  await host.waitForFunction(()=>frontier.sim.ended?.won===true);
  await ally.waitForFunction(()=>frontier.sim.ended?.won===true);
  // Each connection receives its own snapshot. A win on both allied clients
  // does not mean the rival's final frame has reached its message handler yet.
  const signal=AbortSignal.timeout(10000);
  while(!rivalState?.ended)await once(rival,'message',{signal});
  assert.equal(rivalState.ended.won,false);
  await ally.locator('.summary-standings .standing-row').first().waitFor({state:'visible'});
  reports.push({twoHumanBrowsers:true,backgroundHostRenderingSuspended:true,threeHumanConnections:true,oneIndependentAI:true,guestSlotSelection:true,readyGate:true,ownership:true,phoneProduction:true,phoneReconnect:true,hostDefeatContinues:true,correctTeamResults:true});assert.deepEqual(errors,[]);fs.writeFileSync('test-results/custom-multiplayer-qa.json',JSON.stringify({reports,errors},null,2));console.log(JSON.stringify({reports,errors},null,2));
}catch(error){
  console.log(JSON.stringify({errors,rooms:[...service.rooms.values()].map(room=>({started:!!room.sim,options:room.options,players:room.players.map(player=>({side:player.side,name:player.name,ready:player.ready,connected:player.ws?.readyState}))}))},null,2));
  throw error;
}finally{rival?.terminate();await browser.close();service.close();await new Promise(resolve=>server.close(resolve));}
