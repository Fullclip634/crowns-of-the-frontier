import {spawn} from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {attachRooms} from '../server/rooms.js';
const scratch=fs.mkdtempSync(path.join(tmpdir(),'frontier-deployment-'));
const errors=[],reports=[],root=path.join(scratch,'static'),linked=path.join(scratch,'linked');let served=root,browser;
const frontend=http.createServer((req,res)=>{const file=path.resolve(served,'.'+(req.url==='/'?'/index.html':new URL(req.url,'http://localhost').pathname));if(!file.startsWith(served+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}res.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.webmanifest':'application/manifest+json'}[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});fs.createReadStream(file).pipe(res);});
await new Promise(resolve=>frontend.listen(0,'127.0.0.1',resolve));const base=`http://localhost:${frontend.address().port}/`;
const backend=http.createServer(),rooms=attachRooms(backend,{allowedOrigins:[new URL(base).origin]});await new Promise(resolve=>backend.listen(0,'127.0.0.1',resolve));const endpoint=`ws://localhost:${backend.address().port}/socket`;
async function build(directory,url=''){let output='';const child=spawn(process.execPath,['node_modules/vite/bin/vite.js','build','--outDir',directory],{env:{...process.env,VITE_STATIC_HOST:'true',VITE_MULTIPLAYER_URL:url},stdio:['ignore','pipe','pipe']});child.stdout.on('data',c=>output+=c);child.stderr.on('data',c=>output+=c);const code=await new Promise((resolve,reject)=>{child.once('exit',resolve);child.once('error',reject);});assert.equal(code,0,output);const html=fs.readFileSync(path.join(directory,'index.html'),'utf8'),asset=html.match(/src="([^"]+\.js)"/)[1];assert.ok(fs.readFileSync(path.join(directory,'sw.js'),'utf8').includes(asset),'offline cache uses this exact deployment bundle');}
try{
  await build(root);await build(linked,endpoint);browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'msedge'}),headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1280,height:800}});page.on('pageerror',e=>errors.push(e.message));let sockets=0;page.on('websocket',()=>sockets++);await page.addInitScript(()=>localStorage.setItem('crowns-settings',JSON.stringify({quality:'low',music:false,weather:'clear',autoQuality:false})));await page.goto(base,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.frontier?.view);await page.locator('[data-action=lan]').first().click();await page.locator('[data-action=lan-host]:visible').click();await page.waitForFunction(()=>document.querySelector('#modal-root .network-error')?.textContent.includes('Online multiplayer is not configured'));assert.ok(await page.locator('#modal-root .network-error').isVisible());assert.equal(sockets,0);
  await page.locator('#modal-root [data-action=custom-battle]:visible').click();await page.locator('[data-action=custom-host]').click();await page.waitForFunction(()=>document.querySelector('#modal-root .network-error')?.textContent.includes('Online multiplayer is not configured'));assert.ok(await page.locator('#modal-root .network-error').isVisible());assert.equal(sockets,0);
  await page.evaluate(()=>frontier.start({mode:'custom',map:'highlands',mapSize:'huge',seed:512}));assert.equal(await page.evaluate(()=>frontier.sim.worldSize),400);await page.evaluate(()=>navigator.serviceWorker.ready);await page.waitForFunction(()=>!!navigator.serviceWorker.controller);await page.context().setOffline(true);await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.frontier?.view);await page.evaluate(()=>frontier.start({mode:'sandbox',map:'winter',seed:512}));assert.ok(await page.evaluate(()=>frontier.playing));reports.push({staticBuild:true,soloCustomBattle:true,clearMultiplayerNotice:true,customHostNotice:true,noBrokenSocketAttempt:true,offlineReload:true});await page.close();
  served=linked;
  const observed=[];
  async function openLobby(name){
    const client=await browser.newPage({viewport:{width:820,height:360},hasTouch:true});
    client.on('pageerror',e=>errors.push(e.message));
    client.on('websocket',socket=>observed.push(socket.url()));
    await client.addInitScript(()=>localStorage.setItem('crowns-settings',JSON.stringify({quality:'low',music:false,weather:'clear',autoQuality:false})));
    await client.goto(base,{waitUntil:'domcontentloaded'});
    await client.waitForFunction(()=>window.frontier?.view&&!document.querySelector('#landing').inert);
    await client.locator('#landing [data-action=lan]').first().tap();
    await client.locator('#lan-name').fill(name);
    return client;
  }
  const host=await openLobby('Hosted commander');
  await host.locator('[data-action=lan-host]:visible').tap();
  const code=(await host.locator('#room-code').innerText()).trim();
  assert.equal(code.length,6);
  const guest=await openLobby('Guest commander');
  await guest.locator('#lan-code').fill(code);
  await guest.locator('[data-action=lan-join]:visible').tap();
  assert.equal((await guest.locator('#room-code').innerText()).trim(),code);
  assert.deepEqual(observed,[endpoint,endpoint]);
  assert.equal(rooms.rooms.size,1);
  await host.locator('[data-action=lan-start]').tap();
  for(const client of [host,guest]){
    await client.waitForFunction(()=>frontier.playing&&frontier.sim?.time>0);
    assert.equal(await client.evaluate(()=>frontier.sim.players.length),2);
  }
  reports.push({separateFrontendBackend:true,configuredEndpoint:true,allowedOrigin:true,realWebSocketRoomCreated:true,twoClientsStarted:true});
  assert.deepEqual(errors,[]);
  if(process.env.DEPLOYMENT_QA_REPORT)fs.writeFileSync(process.env.DEPLOYMENT_QA_REPORT,JSON.stringify({reports,errors},null,2));
  console.log(JSON.stringify({reports,errors},null,2));
}finally{await browser?.close();for(const room of rooms.rooms.values())for(const player of room.players)player.ws?.terminate();rooms.close();await new Promise(resolve=>backend.close(resolve));await new Promise(resolve=>frontend.close(resolve));fs.rmSync(scratch,{recursive:true,force:true});}
