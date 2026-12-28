import Fastify from 'fastify';
import staticPlugin from '@fastify/static';
import { Server } from 'socket.io';
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { applyMove, createGame, resign, type GameState, type Seat, type Variant } from '../../../packages/engine/src/index';
import { createSchema, drawResponseSchema, joinSchema, kickSchema, moveSchema, seatRequestSchema, type Ack, type RoomSnapshot } from '../../../packages/protocol/src/index';

type Member={token:string;nickname:string;seat:Seat|null;sockets:Set<string>};
type Room={code:string;variant:Variant;members:Member[];hostToken:string;game:GameState|null;drawVotes:Seat[];lastActive:number;stepSeconds:0|60;deadlineAt:number|null;timer?:NodeJS.Timeout};
const order=(variant:Variant):Seat[]=>variant==='double'?['south','north']:['south','north','east','west'];
const rooms=new Map<string,Room>();
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const token=()=>randomBytes(24).toString('base64url');
const code=()=>{let s='';for(let i=0;i<6;i++)s+=alphabet[randomInt(alphabet.length)];return s};
const app=Fastify({logger:true,bodyLimit:4096});
const io=new Server(app.server,{maxHttpBufferSize:4096});
const webRoot=resolve(process.cwd(),'dist/web');
if(existsSync(webRoot)) {
  await app.register(staticPlugin,{root:webRoot});
  app.setNotFoundHandler((request,reply)=>request.method==='GET' && !request.url.startsWith('/socket.io') ? reply.sendFile('index.html') : reply.code(404).send({error:'Not found'}));
}
app.get('/health',async()=>({ok:true}));

function snapshot(room:Room,member:Member):RoomSnapshot {
  return {code:room.code,variant:room.variant,players:room.members.filter((m):m is Member & {seat:Seat}=>m.seat!==null).map(m=>({seat:m.seat,nickname:m.nickname,online:m.sockets.size>0})),mySeat:member.seat,host:member.token===room.hostToken,started:!!room.game,game:room.game,drawVotes:room.drawVotes,drawOffered:room.drawVotes.length>0,stepSeconds:room.stepSeconds,deadlineAt:room.deadlineAt,serverTime:Date.now()};
}
function broadcast(room:Room){
  room.lastActive=Date.now();
  for(const member of room.members) for(const id of member.sockets) io.to(id).emit('room.state',snapshot(room,member));
}
function scheduleTurn(room:Room){
  if(room.timer)clearTimeout(room.timer);
  room.deadlineAt=null;
  if(!room.stepSeconds||!room.game||room.game.result)return;
  room.deadlineAt=Date.now()+room.stepSeconds*1000;
  room.timer=setTimeout(()=>expireTurn(room),room.stepSeconds*1000);
  room.timer.unref();
}
function expireTurn(room:Room):boolean {
  if(!room.game||room.game.result||!room.deadlineAt||Date.now()<room.deadlineAt)return false;
  room.game=resign(room.game,room.game.turn,'timeout').state;room.drawVotes=[];
  scheduleTurn(room);broadcast(room);return true;
}
function addMember(room:Room,nickname:string,spectate=false):Member {
  const seat=spectate?null:order(room.variant).find(s=>(!room.game||room.game.alive.includes(s))&&!room.members.some(m=>m.seat===s))??null;
  const m={token:token(),nickname,seat,sockets:new Set<string>()};room.members.push(m);return m;
}
io.on('connection',socket=>{
  let active:{room:Room;member:Member}|null=null;
  let windowStart=Date.now(),calls=0;
  const leave=()=>{if(active){const {room,member}=active;member.sockets.delete(socket.id);socket.leave(room.code);active=null;broadcast(room)}};
  const bind=(room:Room,member:Member)=>{leave();active={room,member};member.sockets.add(socket.id);socket.join(room.code)};
  const register=(event:string,fn:(data:unknown)=>Ack)=>socket.on(event,(data:unknown,callback?:unknown)=>{
    const ack=typeof callback==='function'?callback as (reply:Ack)=>void:()=>{};
    if(Date.now()-windowStart>10000){windowStart=Date.now();calls=0}
    if(++calls>70){ack({ok:false,error:'操作太频繁，请稍后再试'});return}
    try { ack(fn(data)); } catch { ack({ok:false,error:'操作失败，请刷新后重试'}); }
  });
  register('room.create',data=>{
    const parsed=createSchema.safeParse(data);if(!parsed.success)return {ok:false,error:'房间信息不正确'};
    let roomCode=code();while(rooms.has(roomCode))roomCode=code();
    const room:Room={code:roomCode,variant:parsed.data.variant,members:[],hostToken:'',game:null,drawVotes:[],lastActive:Date.now(),stepSeconds:parsed.data.stepSeconds,deadlineAt:null};
    const member=addMember(room,parsed.data.nickname);room.hostToken=member.token;rooms.set(roomCode,room);bind(room,member);broadcast(room);
    return {ok:true,code:roomCode,token:member.token};
  });
  register('room.join',data=>{
    const parsed=joinSchema.safeParse(data);if(!parsed.success)return {ok:false,error:'房间码或昵称不正确'};
    const room=rooms.get(parsed.data.code);if(!room)return {ok:false,error:'房间不存在或已关闭'};
    let member=room.members.find(m=>m.token===parsed.data.token);
    if(!member){if(room.members.length>=40)return {ok:false,error:'房间人数已满'};member=addMember(room,parsed.data.nickname,parsed.data.spectate)}
    bind(room,member);broadcast(room);return {ok:true,code:room.code,token:member.token};
  });
  register('room.seat',data=>{
    const p=seatRequestSchema.safeParse(data);if(!active||!p.success)return {ok:false,error:'座位信息不正确'};
    const {room,member}=active;if(member.seat)return {ok:false,error:'你已经入座'};
    if(!order(room.variant).includes(p.data.seat)||room.members.some(m=>m.seat===p.data.seat)||room.game&&!room.game.alive.includes(p.data.seat))return {ok:false,error:'座位不可用'};
    member.seat=p.data.seat;broadcast(room);return {ok:true};
  });
  register('room.kick',data=>{
    const p=kickSchema.safeParse(data);if(!active||!p.success)return {ok:false,error:'座位信息不正确'};
    const {room,member}=active;if(member.token!==room.hostToken)return {ok:false,error:'只有房主可以移除玩家'};
    const victim=room.members.find(m=>m.seat===p.data.seat);if(!victim||victim===member)return {ok:false,error:'不能移除该座位'};
    for(const id of victim.sockets){io.to(id).emit('room.removed');io.sockets.sockets.get(id)?.disconnect(true)}
    room.members=room.members.filter(m=>m!==victim);room.drawVotes=[];broadcast(room);return {ok:true};
  });
  register('room.start',()=>{
    if(!active)return {ok:false,error:'请先进入房间'};const {room,member}=active;
    if(member.token!==room.hostToken)return {ok:false,error:'只有房主可以开始'};
    if(room.game)return {ok:false,error:'对局已经开始'};
    if(order(room.variant).some(seat=>!room.members.some(m=>m.seat===seat&&m.sockets.size)))return {ok:false,error:'请等待所有玩家在线入座'};
    room.game=createGame(room.variant);scheduleTurn(room);broadcast(room);return {ok:true};
  });
  register('game.move',data=>{
    const p=moveSchema.safeParse(data);if(!active||!p.success)return {ok:false,error:'走子信息不正确'};
    const {room,member}=active;if(expireTurn(room))return {ok:false,error:'本回合已超时'};const game=room.game;
    if(!game||!member.seat||game.turn!==member.seat)return {ok:false,error:'还没轮到你'};
    if(p.data.version!==game.version){broadcast(room);return {ok:false,error:'局面已更新，请重试'}}
    const result=applyMove(game,{from:p.data.from,to:p.data.to});if(!result.ok)return {ok:false,error:result.error??'非法着法'};
    room.game=result.state;room.drawVotes=[];scheduleTurn(room);broadcast(room);return {ok:true};
  });
  register('game.resign',()=>{
    if(!active?.room.game||!active.member.seat)return {ok:false,error:'无法认输'};
    if(expireTurn(active.room))return {ok:false,error:'本回合已超时'};
    const turn=active.room.game.turn;const result=resign(active.room.game,active.member.seat);if(!result.ok)return {ok:false,error:result.error??'无法认输'};
    active.room.game=result.state;active.room.drawVotes=[];if(result.state.turn!==turn||result.state.result)scheduleTurn(active.room);broadcast(active.room);return {ok:true};
  });
  register('game.offerDraw',()=>{
    if(!active?.room.game||!active.member.seat||active.room.game.result||!active.room.game.alive.includes(active.member.seat))return {ok:false,error:'无法求和'};
    if(expireTurn(active.room))return {ok:false,error:'本回合已超时'};
    if(active.room.drawVotes.length)return {ok:false,error:'已有求和请求等待响应'};
    active.room.drawVotes=[active.member.seat];broadcast(active.room);return {ok:true};
  });
  register('game.respondDraw',data=>{
    const p=drawResponseSchema.safeParse(data);if(!p.success||!active?.room.game||!active.member.seat)return {ok:false,error:'无法响应求和'};
    const {room,member}=active;if(expireTurn(room))return {ok:false,error:'本回合已超时'};const game=room.game!;const seat=member.seat!;
    if(!room.drawVotes.length||game.result||!game.alive.includes(seat)||room.drawVotes.includes(seat))return {ok:false,error:'当前没有需要你响应的求和'};
    if(!p.data.accept)room.drawVotes=[];else {room.drawVotes.push(seat);if(game.alive.every(s=>room.drawVotes.includes(s))){room.game={...game,version:game.version+1,result:{type:'draw',reason:'agreement'}};room.drawVotes=[];scheduleTurn(room)}}
    broadcast(room);return {ok:true};
  });
  socket.on('disconnect',leave);
});
setInterval(()=>{const now=Date.now();for(const [id,room] of rooms)if(!room.members.some(m=>m.sockets.size)&&now-room.lastActive>3600000){if(room.timer)clearTimeout(room.timer);rooms.delete(id)}},60000).unref();
const port=Number(process.env.PORT??3001);
await app.listen({host:'0.0.0.0',port});
