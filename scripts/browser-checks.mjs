import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {createGameServer} from '../server/http-app.js';

const {server,rooms,readiness}=createGameServer({root:resolve('dist')});
if(!readiness.ready)throw Error('Build the production game before running browser checks.');
server.listen(0,'127.0.0.1');
await once(server,'listening');
const env={...process.env,QA_URL:`http://127.0.0.1:${server.address().port}/`,QA_SOFTWARE_GPU:'1'};
try{
  for(const [check,...args] of [['campaign'],['local-save'],['custom-multiplayer'],['phone-layout','after'],['offline']]){
    console.log('Running',check);
    const child=spawn(process.execPath,[`scripts/${check}-qa.mjs`,...args],{stdio:'inherit',env});
    const [code,signal]=await once(child,'exit');
    if(code!==0)throw Error(`${check} failed (${signal||code})`);
  }
}finally{
  rooms.close();
  server.closeAllConnections();
  server.close();
}
