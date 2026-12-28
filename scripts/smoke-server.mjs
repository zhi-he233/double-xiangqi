// Start `pnpm dev` first, then run `node scripts/smoke-server.mjs`.
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';

const sockets=[];
function client(){const socket=io(process.env.XIANGQI_SERVER_URL||'http://127.0.0.1:3001',{transports:['websocket']});sockets.push(socket);socket.on('room.state',state=>socket.snapshot=state);return socket}
const call=(socket,event,data={})=>new Promise((resolve,reject)=>socket.timeout(5000).emit(event,data,(error,ack)=>error?reject(error):resolve(ack)));
try {
  const a=client(),b=client(),spectator=client();
  const made=await call(a,'room.create',{variant:'double',nickname:'房主'});assert.equal(made.ok,true);
  assert.equal((await call(b,'room.join',{code:made.code,nickname:'棋友'})).ok,true);
  assert.equal((await call(spectator,'room.join',{code:made.code,nickname:'观战',spectate:true})).ok,true);
  assert.equal((await call(b,'room.start')).ok,false);
  assert.equal((await call(a,'room.start')).ok,true);
  const m={version:0,from:{x:1,y:9},to:{x:0,y:7}};
  assert.equal((await call(b,'game.move',m)).ok,false);
  assert.equal((await call(spectator,'game.move',m)).ok,false);
  assert.equal((await call(a,'game.move',{...m,version:1})).ok,false);
  assert.equal((await call(a,'game.move',m)).ok,true);
  assert.equal(b.snapshot.game.version,1);
  assert.equal(spectator.snapshot.mySeat,null);
  const p=client(),q=client(),r=client(),s=client();
  const team=await call(p,'room.create',{variant:'four-team',nickname:'南'});
  for(const [socket,nickname] of [[q,'北'],[r,'东'],[s,'西']])assert.equal((await call(socket,'room.join',{code:team.code,nickname})).ok,true);
  assert.equal((await call(p,'room.start')).ok,true);
  assert.equal((await call(q,'game.resign')).ok,true);
  assert.equal(p.snapshot.game.result,null);
  assert.equal((await call(p,'game.resign')).ok,true);
  assert.deepEqual(p.snapshot.game.result,{type:'win',winners:['east','west'],reason:'resignation'});
  console.log('Server smoke test passed: permissions, versioning, spectators, and four-player elimination.');
} finally {for(const socket of sockets)socket.disconnect()}
