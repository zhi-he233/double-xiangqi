// Integration check for the real 60-second deadline; start `pnpm dev` first.
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
const host=io('http://127.0.0.1:3001',{transports:['websocket']});
const guest=io('http://127.0.0.1:3001',{transports:['websocket']});
const call=(socket,event,data={})=>new Promise((resolve,reject)=>socket.timeout(5000).emit(event,data,(error,ack)=>error?reject(error):resolve(ack)));
try {
  const room=await call(host,'room.create',{nickname:'房主',variant:'double',stepSeconds:60});
  assert.equal(room.ok,true);
  assert.equal((await call(guest,'room.join',{nickname:'棋友',code:room.code})).ok,true);
  const finished=new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('deadline did not expire')),68000);
    host.on('room.state',state=>{if(state.game?.result){clearTimeout(timeout);resolve(state)}});
  });
  assert.equal((await call(host,'room.start')).ok,true);
  const state=await finished;
  assert.deepEqual(state.game.result,{type:'win',winners:['north'],reason:'timeout'});
  assert.equal(state.deadlineAt,null);
  console.log('Timer smoke test passed: 60-second timeout is enforced by the server.');
} finally {host.disconnect();guest.disconnect()}
