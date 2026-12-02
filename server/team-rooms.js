import {WebSocketServer} from 'ws';
import {originAllowed} from './origins.js';
import {createRoomCore} from '../src/room-core.js';

// Hosted multiplayer: the shared room authority behind `ws` WebSockets. The
// same core also runs in a host's browser for offline "Nearby" matches.
export function attachRooms(server,{allowedOrigins=(process.env.ALLOWED_ORIGINS||'').split(',').map(value=>value.trim()).filter(Boolean),maxRooms=Math.max(1,Math.min(8,Number(process.env.MAX_ROOMS)||8)),heartbeatInterval=20000,maxConnectionsPerIp=Math.max(2,Number(process.env.MAX_WS_PER_IP)||24),maxUpgradesPerMinute=Math.max(4,Number(process.env.MAX_WS_UPGRADES_PER_MIN)||120)}={}){
  const wss=new WebSocketServer({noServer:true,maxPayload:24000,perMessageDeflate:{threshold:1024,serverNoContextTakeover:true,zlibDeflateOptions:{level:1}}});
  const core=createRoomCore({maxRooms});
  const activeByIp=new Map(),upgradesByIp=new Map();
  const rejectUpgrade=(socket,status,body)=>{try{socket.write(`HTTP/1.1 ${status}\r\nRetry-After: 15\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\n${body}`);}catch{}socket.destroy();};
  server.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/socket'||!originAllowed(req.headers.origin,req.headers.host,allowedOrigins)){socket.destroy();return;}
    const ip=req.socket?.remoteAddress||'unknown',now=Date.now();
    let bucket=upgradesByIp.get(ip);
    if(!bucket||now>=bucket.resetAt){bucket={count:0,resetAt:now+60000};upgradesByIp.set(ip,bucket);}
    if(upgradesByIp.size>512){for(const [k,v] of upgradesByIp)if(now>=v.resetAt)upgradesByIp.delete(k);}
    const active=activeByIp.get(ip)||0;
    if(active>=maxConnectionsPerIp||bucket.count>=maxUpgradesPerMinute){rejectUpgrade(socket,'429 Too Many Requests','Too many connections.');return;}
    bucket.count++;
    wss.handleUpgrade(req,socket,head,ws=>{ws._clientIp=ip;activeByIp.set(ip,(activeByIp.get(ip)||0)+1);wss.emit('connection',ws,req);});
  });
  wss.on('connection',ws=>{const ip=ws._clientIp||'unknown';const link=core.connect(ws);ws.on('pong',()=>ws.alive=true);ws.on('message',raw=>link.message(raw));ws.on('close',()=>{const left=(activeByIp.get(ip)||1)-1;if(left<=0)activeByIp.delete(ip);else activeByIp.set(ip,left);link.close();});});
  const heartbeat=setInterval(()=>{for(const ws of wss.clients){try{if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}catch{try{ws.terminate();}catch{}}}},Math.max(50,Number(heartbeatInterval)||20000));
  return {rooms:core.rooms,close(){core.close();clearInterval(heartbeat);activeByIp.clear();upgradesByIp.clear();wss.close();}};
}
