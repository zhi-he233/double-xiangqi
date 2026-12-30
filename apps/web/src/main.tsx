import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyMove, createGame, generalStatus, isAttacked, legalMoves, resign, type GameState, type Kind, type Piece, type Point, type Seat, type Variant } from '../../../packages/engine/src/index';
import { useRoom } from './use-room';
import { RoomPanel } from './RoomPanel';
import './style.css';
import './mobile.css';

const labels: Record<Seat,string>={north:'北方',east:'东方',south:'南方',west:'西方'};
const colors: Record<Seat,string>={north:'#3f515b',east:'#33705e',south:'#b84736',west:'#875994'};
const names: Record<Kind,string>={rook:'车',horse:'马',elephant:'象',advisor:'士',general:'将',cannon:'炮',pawn:'卒'};
const southNames: Record<Kind,string>={rook:'车',horse:'马',elephant:'相',advisor:'仕',general:'帅',cannon:'炮',pawn:'兵'};
const variants: {id: Variant; label: string; detail: string}[]=[{id:'double',label:'两倍象棋',detail:'双将对决 · 2 人'}, {id:'four-team',label:'四国组队',detail:'对座同盟 · 4 人'}, {id:'four-free',label:'四国混战',detail:'各自为战 · 4 人'}];
const text=(p: Piece)=>p.owner==='south'?southNames[p.kind]:names[p.kind];
const same=(a: Point,b: Point)=>a.x===b.x&&a.y===b.y;
const coord=(p: Point)=>`${p.x+1},${p.y+1}`;

function Board({state,selected,onSelect,view,fit}:{state: GameState;selected: Point|null;onSelect:(point: Point)=>void;view: Seat;fit:boolean}) {
  const double=state.variant==='double';
  const scrollRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const media=window.matchMedia('(max-width: 600px)');
    const center=()=>{const scroll=scrollRef.current;if(scroll&&media.matches&&!fit)scroll.scrollLeft=(scroll.scrollWidth-scroll.clientWidth)/2};
    center();
    media.addEventListener('change',center);
    return()=>media.removeEventListener('change',center);
  },[state.variant,view,fit]);
  const w=double?18:19, h=double?10:19;
  const valid=(x:number,y:number)=>double || (x>=5&&x<=13)||(y>=5&&y<=13);
  const rotation=double?(view==='north'?2:0):({south:0,west:3,north:2,east:1} as const)[view];
  const trans=(x:number,y:number):Point=>{
    if (rotation===1) return {x:h-1-y,y:x};
    if (rotation===2) return {x:w-1-x,y:h-1-y};
    if (rotation===3) return {x:y,y:w-1-x};
    return {x,y};
  };
  const cells: Point[]=[]; const lines: React.ReactElement[]=[];
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(valid(x,y)) {
    cells.push({x,y});
    for(const [dx,dy] of [[1,0],[0,1]]) if(x+dx<w && y+dy<h && valid(x+dx,y+dy) && !(double&&dy===1&&y===4)) {
      const a=trans(x,y),b=trans(x+dx,y+dy);
      lines.push(<line key={`${x}-${y}-${dx}-${dy}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}/>);
    }
  }
  const palaceLines: React.ReactElement[]=[];
  const diagonal=(key:string,a:Point,b:Point)=>{const p=trans(a.x,a.y),q=trans(b.x,b.y);palaceLines.push(<line key={key} x1={p.x} y1={p.y} x2={q.x} y2={q.y}/>)};
  if(double) for(const x of [3,12]) for(const y of [0,7]) {diagonal(`${x}-${y}-a`,{x,y},{x:x+2,y:y+2});diagonal(`${x}-${y}-b`,{x:x+2,y},{x,y:y+2});}
  else for(const [x,y] of [[8,0],[8,16],[0,8],[16,8]]) {diagonal(`${x}-${y}-a`,{x,y},{x:x+2,y:y+2});diagonal(`${x}-${y}-b`,{x:x+2,y},{x,y:y+2});}
  const moves=selected?legalMoves(state,selected):[];
  const last=state.history.at(-1)?.move;
  return <div className={`board-scroll ${fit?'fit':''}`} ref={scrollRef} role="region" aria-label="棋盘，可左右滑动" tabIndex={0}><div className={`board-wrap ${double?'wide':'cross'}`}><svg className="board" viewBox={`-0.75 -0.75 ${w+0.5} ${h+0.5}`} role="img" aria-label="象棋棋盘，点击棋子和落点走棋">
    <rect x="-0.65" y="-0.65" width={w+0.3} height={h+0.3} rx=".25" fill="#dfbd85" />
    <g className="grid">{lines}{palaceLines}</g>
    {double&&<g className="river" aria-hidden="true"><text x="4.25" y="4.5">楚 河</text><text x="12.75" y="4.5">漢 界</text></g>}
    {cells.map(p=>{const q=trans(p.x,p.y);const marked=moves.some(m=>same(m.to,p));const recent=last&&(same(last.from,p)||same(last.to,p));return <g key={`${p.x}-${p.y}`}>
      {recent&&<circle cx={q.x} cy={q.y} r=".37" fill="#b8693b" opacity=".18"/>}
      {marked&&<circle cx={q.x} cy={q.y} r=".15" fill="#5a7950" opacity=".85"/>}
      <circle cx={q.x} cy={q.y} r=".49" fill="transparent" onClick={()=>onSelect(p)} className="hit" role="button" tabIndex={marked?0:-1} aria-label={`落点 ${coord(p)}`} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(p)}}} />
    </g>})}
    {state.pieces.map(p=>{const q=trans(p.x,p.y), chosen=selected&&same(p,selected), target=moves.some(m=>same(m.to,p)), king=p.kind==='general'&&generalStatus(state,p.owner)==='single'; return <g key={p.id} className="piece" onClick={()=>onSelect(p)} role="button" tabIndex={0} aria-label={`${labels[p.owner]}${text(p)}，${coord(p)}`} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onSelect(p)}}}>
      <circle cx={q.x+.035} cy={q.y+.05} r=".43" fill="#493522" opacity=".24"/>
      <circle cx={q.x} cy={q.y} r=".43" fill="#f9edcf" stroke={chosen||target?'#527c54':king?'#b8903b':colors[p.owner]} strokeWidth={chosen||target||king?.075:.045}/>
      <circle cx={q.x} cy={q.y} r=".34" fill="none" stroke={colors[p.owner]} strokeWidth=".018" opacity=".7"/>
      <text x={q.x} y={q.y+.016} textAnchor="middle" dominantBaseline="central" fill={colors[p.owner]}>{text(p)}</text>
    </g>})}
  </svg></div></div>
}

function App(){
  const [variant,setVariant]=useState<Variant>('double');
  const [localGame,setGame]=useState(()=>createGame('double'));
  const link=useRoom();
  const room=link.room;
  const game=room?.game??localGame;
  const [selected,setSelected]=useState<Point|null>(null);
  const [boardFit,setBoardFit]=useState(false);
  const [view,setView]=useState<Seat>('south');
  const [notice,setNotice]=useState('点击棋子，选择高亮位置落子。');
  useEffect(()=>{if(room){setVariant(room.variant);if(room.mySeat)setView(room.mySeat);setSelected(null)}},[room?.code,room?.mySeat,room?.variant]);
  useEffect(()=>{setSelected(null)},[game.version]);
  const winner=game.result?.type==='win'?game.result.winners.map(s=>labels[s]).join('、')+'获胜':game.result?'本局和棋':null;
  const checked=useMemo(()=>game.alive.filter(seat=>generalStatus(game,seat)==='single' && game.pieces.some(p=>p.owner===seat&&p.kind==='general'&&isAttacked(game,p,seat))),[game]);
  const threatened=useMemo(()=>game.alive.filter(seat=>generalStatus(game,seat)==='double' && game.pieces.some(p=>p.owner===seat&&p.kind==='general'&&isAttacked(game,p,seat))),[game]);
  function start(v: Variant){setVariant(v);setGame(createGame(v));setSelected(null);setView('south');setNotice('新的一局开始了。');}
  function select(p: Point){
    if(game.result)return;
    if(room&&!link.connected){setNotice('正在重新连接，请稍后再走棋。');return;}
    if(room&&(!room.mySeat||room.mySeat!==game.turn)){setNotice(room.mySeat?'还没轮到你。':'观战中，不能走子。');return;}
    if(selected){
      if(room){if(legalMoves(game,selected).some(m=>same(m.to,p))){link.request('game.move',{version:game.version,from:selected,to:p});setSelected(null);setNotice('已提交走子。');return;}}
      else {const result=applyMove(game,{from:selected,to:p});if(result.ok){setGame(result.state);setSelected(null);const last=result.state.history.at(-1);setNotice(last?.captured?.kind==='general'?`${labels[last.captured.owner]}失去一将，剩余将帅成为王。`:'落子成功。');return;}}
    }
    const piece=game.pieces.find(q=>same(p,q));
    if(piece?.owner===game.turn){setSelected({x:p.x,y:p.y});setNotice(`已选择${labels[piece.owner]}的${text(piece)}。`);} else {setSelected(null);setNotice('请选择当前行棋方的棋子。');}
  }
  function giveUp(){if(room){if(room.mySeat&&confirm('确定认输吗？'))link.request('game.resign');return}const r=resign(game,game.turn);if(r.ok){setGame(r.state);setSelected(null);setNotice(`${labels[game.turn]}已认输。`);}}
  const order: Seat[]=variant==='double'?['south','north']:['north','east','south','west'];
  return <main className="shell">
    <header className="top"><div className="brand"><span className="brand-mark">象</span><div><strong>两倍象棋</strong><small>一盘不一样的棋</small></div></div><div className="top-right"><span className="status-dot"/>{room?'好友对局':'本地试玩版'} <span className="tag">{room?'联机房间':'热座对局'}</span></div></header>
    <section className="intro"><div><div className="eyebrow">XIANGQI, REIMAGINED <span> / </span> 与棋友对弈</div><h1>好棋，<em>成双。</em></h1><p>两副阵容，一盘棋局。叫上朋友，来试试你的新战术。</p></div><div className="intro-stamp">棋<br/>逢<br/>对<br/>手</div></section>
    <section className="mode-bar"><div><span className="section-number">01</span><span className="section-title">选择玩法</span></div><div className="modes">{variants.map(v=><button key={v.id} disabled={!!room} className={`mode ${variant===v.id?'active':''}`} onClick={()=>start(v.id)}><strong>{v.label}</strong><small>{v.detail}</small></button>)}</div></section>
    <RoomPanel link={link} variant={variant}/>
    {(!room||room.game)&&<section className="workspace"><div className="play-area"><div className="board-heading"><div><span className="section-number">02</span><span className="section-title">对弈中</span><span className="game-chip">{variants.find(v=>v.id===variant)?.label}</span></div><label>棋盘视角 <select value={view} onChange={e=>setView(e.target.value as Seat)}>{order.map(s=><option key={s} value={s}>{labels[s]}</option>)}</select></label></div>
      <div className="mobile-board-tools"><span>{boardFit?'已显示完整棋盘':'左右滑动查看棋盘'}</span><button type="button" aria-pressed={boardFit} onClick={()=>setBoardFit(!boardFit)}>{boardFit?'放大棋盘':'缩小看全盘'}</button></div><Board state={game} selected={selected} onSelect={select} view={view} fit={boardFit}/><div className="board-foot"><span>✳ {notice}</span><span>第 {game.history.length+1} 手</span></div></div>
      <aside className="side"><div className="side-block"><div className="aside-title"><span>当前局势</span><span className="tiny">LIVE</span></div><div className="turn-title">{winner??`轮到${labels[game.turn]}`}</div><p className="muted">{winner?'对局已结束，可以重新开局。':checked.includes(game.turn)?'将军！必须解除威胁。':threatened.includes(game.turn)?'将受到攻击，可以选择不理会。':'落子前可以先选择棋子查看合法位置。'}</p><div className="players">{order.map(s=><div className={`player ${game.turn===s&&!game.result?'current':''}`} key={s}><span className="player-icon" style={{color:colors[s]}}>{s==='south'?'帅':'将'}</span><span><strong>{labels[s]}</strong><small>{!game.alive.includes(s)?'已淘汰':generalStatus(game,s)==='double'?'双将':'单将 · 王'}{checked.includes(s)?' · 被将军':threatened.includes(s)?' · 将受攻击':''}</small></span>{game.turn===s&&!game.result&&<i/>}</div>)}</div></div>
      <div className="side-block history"><div className="aside-title"><span>行棋记录</span><span className="tiny">{game.history.length} 手</span></div>{game.history.length===0?<p className="empty">棋局刚刚开始<br/><span>第一步，交给你。</span></p>:<ol>{game.history.map((h,i)=><li key={i}><span>{String(i+1).padStart(2,'0')}</span><strong>{labels[h.seat]}</strong><span>{coord(h.move.from)} → {coord(h.move.to)}{h.captured?` · 吃${text(h.captured)}`:''}</span></li>)}</ol>}</div>
      <div className="actions">{!room&&<button onClick={()=>start(variant)}>重新开局</button>}<button disabled={!!game.result||!!room&&(!room.mySeat||!game.alive.includes(room.mySeat))} onClick={giveUp}>{room?'我认输':'当前方认输'}</button></div><p className="side-note">{room?room.mySeat?'好友对局 · 服务端裁判':'观战中':'本地试玩 · 同一设备轮流操作'}</p></aside></section>}
    <footer><span>两倍象棋 <i>×</i> 四国象棋</span><span>棋盘之上，各有乾坤。</span></footer>
  </main>
}

createRoot(document.getElementById('root')!).render(<App/>);
