import type { Variant, Seat } from '../../../packages/engine/src/index';
import { useRoom } from './use-room';

const labels:Record<Seat,string>={north:'北方',east:'东方',south:'南方',west:'西方'};
type RoomControl=ReturnType<typeof useRoom>;
export function RoomPanel({link,variant}:{link:RoomControl;variant:Variant}){
  const {room,nickname,setNickname,code,setCode,error,connected,request,enter,leave,stepSeconds,setStepSeconds,remaining}=link;
  const order:Seat[]=room?.variant==='double'?['south','north']:['south','north','east','west'];
  return <section className="online-panel"><div className="online-head"><div><span className="section-number">ONLINE</span><span className="section-title">和朋友一起下</span></div>{room&&<span className="online-indicator">{connected?'● 已连接':'● 连接中…'}</span>}</div>
    {!room?<div className="online-form"><input aria-label="昵称" maxLength={16} placeholder="输入昵称" value={nickname} onChange={e=>setNickname(e.target.value)}/><button className="primary" onClick={()=>enter('room.create',variant)}>创建房间</button><label className="timer-option"><input type="checkbox" checked={stepSeconds===60} onChange={e=>setStepSeconds(e.target.checked?60:0)}/>每步 60 秒</label><span className="or">或</span><input className="code-input" aria-label="房间码" maxLength={6} placeholder="6 位房间码" value={code} onChange={e=>setCode(e.target.value.toUpperCase())}/><button onClick={()=>enter('room.join',variant)}>加入房间</button><button onClick={()=>enter('room.join',variant,true)}>观战</button></div>:<>
      <div className="room-top"><div><strong>房间 {room.code}</strong><span>{room.host?'房主':room.mySeat?labels[room.mySeat]:'观战中'} · {room.stepSeconds?'每步 60 秒':'不限时'}{remaining!==null?` · 剩余 ${remaining} 秒`:''}</span></div><div><button onClick={()=>{if(!navigator.clipboard){setErrorFallback();return}navigator.clipboard.writeText(`${location.origin}/room/${room.code}`).catch(()=>setErrorFallback())}}>复制邀请链接</button><button onClick={leave}>离开房间</button></div></div>
      <div className="room-seats">{order.map(seat=>{const player=room.players.find(p=>p.seat===seat);return <div className="room-seat" key={seat}><strong>{labels[seat]}</strong><span>{player?`${player.nickname} · ${player.online?'在线':'离线'}`:'等待入座'}</span>{!player&&!room.mySeat&&(!room.game||room.game.alive.includes(seat))&&<button onClick={()=>request('room.seat',{seat})}>入座</button>}{player&&room.host&&seat!==room.mySeat&&<button onClick={()=>{if(confirm(`移除${player.nickname}？`))request('room.kick',{seat})}}>移除</button>}</div>})}</div>
      <div className="room-controls">{!room.started&&room.host&&<button className="primary" onClick={()=>request('room.start')}>开始对局</button>}{!room.started&&!room.host&&<span>等待房主开始对局</span>}{room.started&&room.game&&!room.game.result&&room.mySeat&&room.game.alive.includes(room.mySeat)&&<>{room.drawOffered&&!room.drawVotes.includes(room.mySeat)?<><span>有玩家提议和棋</span><button onClick={()=>request('game.respondDraw',{accept:true})}>同意</button><button onClick={()=>request('game.respondDraw',{accept:false})}>拒绝</button></>:<button disabled={room.drawVotes.includes(room.mySeat)} onClick={()=>request('game.offerDraw')}>{room.drawVotes.includes(room.mySeat)?'已发起或同意求和':'提议和棋'}</button>}</>}</div>
    </>}
    {error&&<p className="room-error" role="alert">{error}</p>}
  </section>
}
function setErrorFallback(){window.alert('复制失败，请从地址栏复制邀请链接。')}
