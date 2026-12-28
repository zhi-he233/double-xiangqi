/** Pure, serializable rules for double and four-player xiangqi. */
export type Variant = 'double' | 'four-team' | 'four-free';
export type Seat = 'north' | 'east' | 'south' | 'west';
export type Kind = 'rook' | 'horse' | 'elephant' | 'advisor' | 'general' | 'cannon' | 'pawn';
export interface Point { x: number; y: number }
export interface Piece extends Point { id: string; owner: Seat; kind: Kind; palace?: number }
export interface Move { from: Point; to: Point }
export type GameResult = { type: 'draw'; reason: 'no-legal-moves' | 'repetition' | 'no-capture' | 'agreement' } | { type: 'win'; winners: Seat[]; reason: 'elimination' | 'resignation' | 'timeout' };
export interface GameState {
  variant: Variant; pieces: Piece[]; turn: Seat; alive: Seat[]; version: number;
  history: { seat: Seat; move: Move; captured?: Piece }[];
  positions: Record<string, number>; noCapturePlies: number; result: GameResult | null;
}
export interface ApplyResult { ok: boolean; state: GameState; error?: string }

const fourSeats: Seat[] = ['north', 'east', 'south', 'west'];
const dirs: Point[] = [{x:1,y:0},{x:-1,y:0},{x:0,y:1},{x:0,y:-1}];
const back: Kind[] = ['rook','horse','elephant','advisor','general','advisor','elephant','horse','rook'];
const eq = (a: Point,b: Point) => a.x === b.x && a.y === b.y;
const add = (a: Point,b: Point): Point => ({x:a.x+b.x,y:a.y+b.y});
const at = (state: GameState,p: Point) => state.pieces.find(q => eq(q,p));
const seats = (variant: Variant): Seat[] => variant === 'double' ? ['north','south'] : fourSeats;
const team = (variant: Variant, seat: Seat) => variant === 'four-team' ? (seat === 'north' || seat === 'south' ? 'ns' : 'ew') : seat;
const enemy = (state: GameState,a: Seat,b: Seat) => team(state.variant,a) !== team(state.variant,b);
const clone = <T>(value: T): T => structuredClone(value);

/** Local u runs along the back rank; v increases toward the middle. */
function globalPoint(variant: Variant,seat: Seat,u: number,v: number): Point {
  if (variant === 'double') return seat === 'north' ? {x:u,y:v} : {x:u,y:9-v};
  if (seat === 'north') return {x:5+u,y:v};
  if (seat === 'east') return {x:18-v,y:5+u};
  if (seat === 'south') return {x:13-u,y:18-v};
  return {x:v,y:13-u};
}
function localPoint(variant: Variant,seat: Seat,p: Point): Point {
  if (variant === 'double') return {x:p.x,y:seat === 'north' ? p.y : 9-p.y};
  if (seat === 'north') return {x:p.x-5,y:p.y};
  if (seat === 'east') return {x:p.y-5,y:18-p.x};
  if (seat === 'south') return {x:13-p.x,y:18-p.y};
  return {x:13-p.y,y:p.x};
}
function inside(variant: Variant,p: Point): boolean {
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return false;
  if (variant === 'double') return p.x>=0 && p.x<18 && p.y>=0 && p.y<10;
  return p.x>=0 && p.x<19 && p.y>=0 && p.y<19 && ((p.x>=5 && p.x<=13) || (p.y>=5 && p.y<=13));
}
function home(variant: Variant,seat: Seat,p: Point): boolean {
  const l=localPoint(variant,seat,p);
  return l.y>=0 && l.y<=4 && l.x>=0 && l.x<(variant === 'double' ? 18 : 9);
}
function palace(variant: Variant,piece: Piece,p: Point): boolean {
  const l=localPoint(variant,piece.owner,p);
  const base=variant === 'double' ? (piece.palace ?? Math.floor(localPoint(variant,piece.owner,piece).x/9))*9 : 0;
  return l.x>=base+3 && l.x<=base+5 && l.y>=0 && l.y<=2;
}
export function generalStatus(state: GameState,seat: Seat): 'double' | 'single' | 'none' {
  const n=state.pieces.filter(p=>p.owner===seat && p.kind==='general').length;
  return n>=2 ? 'double' : n===1 ? 'single' : 'none';
}
export function createGame(variant: Variant, options: { first?: Seat; random?: () => number } = {}): GameState {
  if (!['double','four-team','four-free'].includes(variant)) throw new Error('Unknown variant');
  const order=seats(variant);
  const first=variant === 'double' ? 'south' : options.first ?? order[Math.min(3, Math.floor((options.random ?? Math.random)()*4))];
  if (!order.includes(first)) throw new Error('Invalid first seat');
  const pieces: Piece[]=[];
  for (const seat of order) for (let board=0;board<(variant==='double'?2:1);board++) {
    const put=(kind: Kind,u: number,v: number) => pieces.push({id:`${seat}-${board}-${kind}-${u}-${v}`,owner:seat,kind,...globalPoint(variant,seat,u+board*9,v),...((kind==='general'||kind==='advisor')?{palace:board}:{})});
    back.forEach((kind,u)=>put(kind,u,0));
    [1,7].forEach(u=>put('cannon',u,2));
    [0,2,4,6,8].forEach(u=>put('pawn',u,3));
  }
  const state: GameState={variant,pieces,turn:first,alive:[...order],version:0,history:[],positions:{},noCapturePlies:0,result:null};
  state.positions[positionKey(state)]=1;
  return state;
}

/** Position identity intentionally excludes piece ids, move counts and history. */
export function positionKey(state: GameState): string {
  return JSON.stringify([state.variant,state.turn,[...state.alive].sort(),state.pieces.map(p=>[p.owner,p.kind,p.x,p.y,p.kind==='general'?p.palace??0:null]).sort((a,b)=>{const x=JSON.stringify(a),y=JSON.stringify(b);return x<y?-1:x>y?1:0})]);
}
function pseudoMoves(state: GameState,piece: Piece, attacks=false): Point[] {
  const out: Point[]=[];
  const offer=(p: Point) => {
    if (!inside(state.variant,p)) return;
    const target=at(state,p);
    if (target && !enemy(state,piece.owner,target.owner)) return;
    if (!attacks && target?.kind==='general' && generalStatus(state,target.owner)==='single') return;
    out.push(p);
  };
  if (piece.kind==='rook' || piece.kind==='cannon') {
    for (const d of dirs) {
      let p=add(piece,d), screen=false;
      while (inside(state.variant,p)) {
        const target=at(state,p);
        if (piece.kind==='rook') { if (!target) offer(p); else { offer(p); break; } }
        else if (!screen) { if (target) screen=true; else if (!attacks) offer(p); }
        else if (target) { offer(p); break; }
        p=add(p,d);
      }
    }
  } else if (piece.kind==='horse') {
    for (const d of dirs) {
      if (at(state,add(piece,d))) continue;
      for (const side of [-1,1]) offer({x:piece.x+2*d.x+side*d.y,y:piece.y+2*d.y+side*d.x});
    }
  } else if (piece.kind==='elephant') {
    for (const dx of [-1,1]) for (const dy of [-1,1]) {
      const dest={x:piece.x+2*dx,y:piece.y+2*dy};
      if (home(state.variant,piece.owner,dest) && !at(state,{x:piece.x+dx,y:piece.y+dy})) offer(dest);
    }
  } else if (piece.kind==='advisor') {
    for (const dx of [-1,1]) for (const dy of [-1,1]) { const dest={x:piece.x+dx,y:piece.y+dy}; if (palace(state.variant,piece,dest)) offer(dest); }
  } else if (piece.kind==='general') {
    for (const d of dirs) { const dest=add(piece,d); if (palace(state.variant,piece,dest)) offer(dest); }
  } else {
    const l=localPoint(state.variant,piece.owner,piece);
    offer(globalPoint(state.variant,piece.owner,l.x,l.y+1));
    if (!home(state.variant,piece.owner,piece)) for (const dx of [-1,1]) offer(globalPoint(state.variant,piece.owner,l.x+dx,l.y));
  }
  return out;
}
export function isAttacked(state: GameState,point: Point,owner: Seat): boolean {
  return state.pieces.some(p=>enemy(state,p.owner,owner) && pseudoMoves(state,p,true).some(q=>eq(q,point)));
}
export function hasFacingPair(state: GameState): boolean {
  if (state.variant!=='double') return false;
  const generals=state.pieces.filter(p=>p.kind==='general');
  return generals.some(a=>generals.some(b=>enemy(state,a.owner,b.owner) && a.x===b.x && !state.pieces.some(p=>p.x===a.x && p.y>Math.min(a.y,b.y) && p.y<Math.max(a.y,b.y))));
}
function moved(state: GameState,piece: Piece,to: Point): GameState {
  const next=clone(state);
  next.pieces=next.pieces.filter(p=>!eq(p,to));
  const moving=next.pieces.find(p=>p.id===piece.id)!;
  moving.x=to.x; moving.y=to.y;
  return next;
}
function basicMoves(state: GameState,from: Point): Move[] {
  const piece=at(state,from);
  if (!piece || piece.owner!==state.turn || !state.alive.includes(piece.owner) || state.result) return [];
  return pseudoMoves(state,piece).filter(to=>{
    const next=moved(state,piece,to);
    if (hasFacingPair(next)) return false;
    if (generalStatus(next,piece.owner)==='single') {
      const king=next.pieces.find(p=>p.owner===piece.owner && p.kind==='general')!;
      if (isAttacked(next,king,piece.owner)) return false;
    }
    return true;
  }).map(to=>({from:{x:piece.x,y:piece.y},to}));
}
function nextSeat(state: GameState, current: Seat): Seat {
  const order=seats(state.variant); let i=order.indexOf(current);
  do { i=(i+1)%order.length; } while (!state.alive.includes(order[i]));
  return order[i];
}
export function legalMoves(state: GameState,from: Point): Move[] {
  const moves=basicMoves(state,from);
  if (state.variant!=='four-free') return moves;
  const piece=at(state,from)!;
  return moves.filter(move=>{
    const next=moved(state,piece,move.to);
    next.turn=nextSeat(next,state.turn);
    return (state.positions[positionKey(next)]??0)<2;
  });
}
export function allLegalMoves(state: GameState): Move[] {
  return state.pieces.filter(p=>p.owner===state.turn).flatMap(p=>legalMoves(state,p));
}
function finishIfOneSide(state: GameState,reason: 'elimination' | 'resignation' | 'timeout'): void {
  const remaining=new Set(state.alive.map(s=>team(state.variant,s)));
  if (remaining.size===1) {
    const winningTeam=team(state.variant,state.alive[0]);
    const winners=state.variant==='four-team'?seats(state.variant).filter(s=>team(state.variant,s)===winningTeam):[...state.alive];
    state.result={type:'win',winners,reason};
  }
}
function settleTurn(state: GameState): void {
  while (!state.result) {
    if (allLegalMoves(state).length) return;
    if (generalStatus(state,state.turn)==='double') { state.result={type:'draw',reason:'no-legal-moves'}; return; }
    const current=state.turn;
    state.alive=state.alive.filter(s=>s!==current);
    state.pieces=state.pieces.filter(p=>p.owner!==current);
    state.noCapturePlies=0;
    finishIfOneSide(state,'elimination');
    if (!state.result) state.turn=nextSeat(state,current);
  }
}
function advance(state: GameState,after: Seat): void {
  state.turn=nextSeat(state,after);
  settleTurn(state);
}
export function applyMove(state: GameState,move: Move): ApplyResult {
  if (state.result) return {ok:false,state,error:'游戏已经结束'};
  const piece=at(state,move.from);
  if (!piece || !legalMoves(state,move.from).some(m=>eq(m.to,move.to))) return {ok:false,state,error:'非法着法'};
  const captured=at(state,move.to);
  const next=moved(state,piece,move.to);
  next.version++; next.history.push({seat:piece.owner,move:clone(move),...(captured?{captured:clone(captured)}:{})});
  next.noCapturePlies=captured?0:next.noCapturePlies+1;
  advance(next,piece.owner);
  if (!next.result) {
    const key=positionKey(next); next.positions[key]=(next.positions[key]??0)+1;
    if (next.variant!=='four-free' && next.positions[key]>=3) next.result={type:'draw',reason:'repetition'};
    else if (next.variant!=='four-free' && next.noCapturePlies>=120) next.result={type:'draw',reason:'no-capture'};
  }
  return {ok:true,state:next};
}
export function resign(state: GameState,seat: Seat,reason: 'resignation' | 'timeout' = 'resignation'): ApplyResult {
  if (state.result || !state.alive.includes(seat)) return {ok:false,state,error:'无法认输'};
  const next=clone(state); next.version++; next.alive=next.alive.filter(s=>s!==seat); next.pieces=next.pieces.filter(p=>p.owner!==seat); next.noCapturePlies=0;
  finishIfOneSide(next,reason);
  if (!next.result) { if (next.turn===seat) advance(next,seat); else settleTurn(next); }
  return {ok:true,state:next};
}
export function getResult(state: GameState): GameResult | null { return state.result; }
