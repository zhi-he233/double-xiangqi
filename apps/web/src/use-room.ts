import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { Ack, RoomSnapshot } from '../../../packages/protocol/src/index';
import type { Variant } from '../../../packages/engine/src/index';

const key=(code:string)=>`xiangqi-room-${code}`;
const initialCode=()=>window.location.pathname.match(/^\/room\/([A-Z2-9]{6})\/?$/i)?.[1].toUpperCase()??'';

export function useRoom(){
  const [room,setRoom]=useState<RoomSnapshot|null>(null);
  const [nickname,setNickname]=useState(()=>localStorage.getItem('xiangqi-nickname')??'');
  const [code,setCode]=useState(initialCode);
  const [error,setError]=useState('');
  const [connected,setConnected]=useState(false);
  const [stepSeconds,setStepSeconds]=useState<0|60>(0);
  const [now,setNow]=useState(Date.now());
  const receivedAt=useRef(Date.now());
  const socketRef=useRef<Socket|null>(null);
  const resume=useRef<{code:string;token:string;nickname:string}|null>(null);
  useEffect(()=>{
    const socket=io({autoConnect:false});socketRef.current=socket;
    socket.on('connect',()=>{const r=resume.current;if(!r){setConnected(true);return}socket.emit('room.join',r,(ack:Ack)=>{if(!ack.ok){setError(ack.error);resume.current=null;setRoom(null)}else setConnected(true)})});
    socket.on('disconnect',()=>setConnected(false));
    socket.on('room.state',(state:RoomSnapshot)=>{receivedAt.current=Date.now();setNow(receivedAt.current);setRoom(state)});
    socket.on('room.removed',()=>{if(resume.current)localStorage.removeItem(key(resume.current.code));resume.current=null;setRoom(null);setError('你已被房主移出房间。');socket.disconnect();history.replaceState(null,'','/')});
    const storedCode=initialCode();const storedToken=storedCode&&localStorage.getItem(key(storedCode));
    if(storedCode&&storedToken){resume.current={code:storedCode,token:storedToken,nickname:localStorage.getItem('xiangqi-nickname')||'玩家'};socket.connect()}
    return()=>{socket.disconnect();socketRef.current=null};
  },[]);
  useEffect(()=>{if(!room?.deadlineAt)return;const timer=setInterval(()=>setNow(Date.now()),250);return()=>clearInterval(timer)},[room?.deadlineAt]);
  function request(event:string,data:unknown={},done?:(ack:Extract<Ack,{ok:true}>)=>void){
    const socket=socketRef.current;if(!socket)return;
    if(event!=='room.create'&&event!=='room.join'&&!connected){setError('正在重新连接，请稍后再操作。');return}
    setError('');socket.connect();
    socket.timeout(8000).emit(event,data,(err:Error|null,ack:Ack)=>{
      if(err){setError('连接超时，请检查网络和服务是否启动。');return}
      if(!ack?.ok){setError(ack?.error??'操作失败');return}
      done?.(ack);
    });
  }
  function enter(event:'room.create'|'room.join',variant:Variant,spectate=false){
    const name=nickname.trim();if(!name){setError('请输入昵称');return}
    const upper=code.trim().toUpperCase();
    localStorage.setItem('xiangqi-nickname',name);
    const data=event==='room.create'?{variant,nickname:name,stepSeconds}:{code:upper,nickname:name,spectate,token:localStorage.getItem(key(upper))??undefined};
    request(event,data,ack=>{if(!ack.code||!ack.token)return;localStorage.setItem(key(ack.code),ack.token);resume.current={code:ack.code,token:ack.token,nickname:name};setCode(ack.code);history.replaceState(null,'',`/room/${ack.code}`)});
  }
  function leave(){resume.current=null;socketRef.current?.disconnect();setRoom(null);setError('');history.replaceState(null,'','/')}
  const remaining=room?.deadlineAt?Math.max(0,Math.ceil((room.deadlineAt-room.serverTime-(now-receivedAt.current))/1000)):null;
  return {room,nickname,setNickname,code,setCode,error,connected,request,enter,leave,stepSeconds,setStepSeconds,remaining};
}
