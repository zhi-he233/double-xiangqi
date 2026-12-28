import { describe, expect, it } from 'vitest';
import { allLegalMoves, applyMove, createGame, generalStatus, hasFacingPair, isAttacked, legalMoves, positionKey, resign, type GameState, type Piece, type Seat, type Variant } from './index';

const piece=(id: string,owner: Seat,kind: Piece['kind'],x: number,y: number,palace=0): Piece=>({id,owner,kind,x,y,...(['general','advisor'].includes(kind)?{palace}:{})});
function position(variant: Variant,turn: Seat,pieces: Piece[]): GameState {
  const s=createGame(variant,{first:'north'});
  s.turn=turn; s.pieces=pieces; s.positions={}; s.positions[positionKey(s)]=1;
  return s;
}
const can=(s: GameState,x: number,y: number,tx: number,ty: number) => legalMoves(s,{x,y}).some(m=>m.to.x===tx && m.to.y===ty);
const move=(s: GameState,x: number,y: number,tx: number,ty: number) => applyMove(s,{from:{x,y},to:{x:tx,y:ty}});

describe('initial setup',()=>{
  it('creates both complete 32-piece armies with pawns in standard positions',()=>{
    const s=createGame('double');
    expect(s.pieces).toHaveLength(64);
    expect(s.turn).toBe('south');
    expect(s.pieces.filter(p=>p.kind==='general')).toHaveLength(4);
    expect(s.pieces.filter(p=>p.owner==='north' && p.kind==='pawn').every(p=>p.y===3)).toBe(true);
    expect(s.pieces.filter(p=>p.owner==='south' && p.kind==='pawn').every(p=>p.y===6)).toBe(true);
    expect(can(s,0,6,0,5)).toBe(true);
    expect(can(s,0,6,0,3)).toBe(false);
    expect(hasFacingPair(s)).toBe(false);
  });
  it('rotates four complete armies around the central board',()=>{
    const s=createGame('four-team',{first:'east'});
    expect(s.turn).toBe('east');
    expect(s.pieces).toHaveLength(64);
    for (const seat of s.alive) expect(s.pieces.filter(p=>p.owner===seat)).toHaveLength(16);
    expect(s.pieces.find(p=>p.owner==='east' && p.kind==='general')).toMatchObject({x:18,y:9});
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe('piece movement',()=>{
  it('enforces horse legs, elephant eyes and home territory',()=>{
    const s=position('double','south',[
      piece('g','south','general',4,9),piece('h','south','horse',2,7),piece('block','south','pawn',2,6),
      piece('e','south','elephant',6,9),piece('eye','south','pawn',7,8),
      piece('n','north','general',13,0,1),
    ]);
    expect(can(s,2,7,1,5)).toBe(false);
    expect(can(s,2,7,4,6)).toBe(true);
    expect(can(s,6,9,8,7)).toBe(false);
    expect(can(s,6,9,4,7)).toBe(true);
  });
  it('requires exactly one cannon screen to capture',()=>{
    const s=position('double','south',[
      piece('g','south','general',4,9),piece('c','south','cannon',0,7),piece('screen','south','pawn',0,5),
      piece('victim','north','rook',0,2),piece('behind','north','pawn',0,1),piece('n','north','general',13,0,1),
    ]);
    expect(can(s,0,7,0,6)).toBe(true);
    expect(can(s,0,7,0,3)).toBe(false);
    expect(can(s,0,7,0,2)).toBe(true);
    expect(can(s,0,7,0,1)).toBe(false);
  });
  it('lets a pawn move sideways only after leaving its home, in every orientation',()=>{
    const fixtures: [Seat,number,number,number,number,number,number][]=[
      ['north',9,4,9,5,10,5],['east',14,9,13,9,13,10],
      ['south',9,14,9,13,8,13],['west',4,9,5,9,5,8],
    ];
    for (const [seat,x,y,fx,fy,sx,sy] of fixtures) {
      const s=position('four-free',seat,[piece('p',seat,'pawn',x,y),piece('g',seat,'general',seat==='north'?9:seat==='east'?18:seat==='south'?9:0,seat==='north'?0:seat==='east'?9:seat==='south'?18:9)]);
      expect(can(s,x,y,fx,fy)).toBe(true);
      s.pieces[0].x=fx; s.pieces[0].y=fy;
      expect(can(s,fx,fy,sx,sy)).toBe(true);
    }
  });
});

describe('double generals and royal protection',()=>{
  it('permits ignoring a threatened ordinary general and capturing it changes status immediately',()=>{
    const s=position('double','south',[
      piece('sg1','south','general',4,9),piece('sg2','south','general',13,9,1),
      piece('ng1','north','general',4,0),piece('ng2','north','general',13,0,1),
      piece('sr','south','rook',4,2),piece('nr','north','rook',13,6),
    ]);
    expect(isAttacked(s,{x:13,y:9},'south')).toBe(true);
    expect(can(s,4,2,4,0)).toBe(true);
    const r=move(s,4,2,4,0);
    expect(r.ok).toBe(true);
    expect(generalStatus(r.state,'north')).toBe('single');
    expect(r.state.history[0].captured?.kind).toBe('general');
    expect(isAttacked(r.state,{x:13,y:0},'north')).toBe(true);
    expect(r.state.turn).toBe('north');
    expect(can(r.state,13,6,12,6)).toBe(false);
    expect(generalStatus(s,'north')).toBe('double');
  });
  it('forbids exposing facing generals even while both sides have two',()=>{
    const s=position('double','south',[
      piece('sg1','south','general',4,9),piece('sg2','south','general',13,9,1),
      piece('ng1','north','general',4,0),piece('ng2','north','general',13,0,1),
      piece('block1','south','rook',4,5),piece('block2','north','pawn',13,5),
    ]);
    expect(can(s,4,5,5,5)).toBe(false);
    expect(can(s,4,5,4,4)).toBe(true);
  });
  it('forbids capturing a lone king and requires escaping check',()=>{
    const s=position('double','south',[
      piece('sg','south','general',4,9),piece('ng','north','general',13,0,1),
      piece('threat','north','rook',4,5),piece('sr','south','rook',0,5),
    ]);
    expect(can(s,0,5,0,4)).toBe(false);
    expect(can(s,0,5,4,5)).toBe(true);
    const n=position('double','south',[piece('sg','south','general',4,9),piece('ng','north','general',13,0,1),piece('r','south','rook',13,3)]);
    expect(can(n,13,3,13,0)).toBe(false);
    expect(isAttacked(n,{x:13,y:0},'north')).toBe(true);
  });
  it('ends the game when a checked single general has no safe response',()=>{
    const s=position('double','south',[
      piece('sg1','south','general',4,9),piece('sg2','south','general',13,9,1),
      piece('ng','north','general',4,0),piece('a1','north','pawn',3,0),piece('a2','north','pawn',5,0),
      piece('attacker','south','rook',4,2),piece('defender','south','rook',0,1),
    ]);
    const result=move(s,4,2,4,1);
    expect(result.ok).toBe(true);
    expect(result.state.result).toEqual({type:'win',winners:['south'],reason:'elimination'});
  });
});

describe('four-player relations and end conditions',()=>{
  it('does not allow capturing or being checked by a teammate',()=>{
    const s=position('four-team','north',[piece('ng','north','general',9,0),piece('sg','south','general',9,18),piece('ally','south','rook',9,2),piece('eg','east','general',18,9),piece('wg','west','general',0,9)]);
    expect(isAttacked(s,{x:9,y:0},'north')).toBe(false);
    expect(can(s,9,0,9,2)).toBe(false);
  });
  it('eliminates a resigning player but continues until their entire team is out',()=>{
    const s=createGame('four-team',{first:'north'});
    const first=resign(s,'north').state;
    expect(first.result).toBeNull();
    expect(first.turn).toBe('east');
    expect(first.pieces.some(p=>p.owner==='north')).toBe(false);
    const second=resign(first,'south').state;
    expect(second.result).toEqual({type:'win',winners:['east','west'],reason:'resignation'});
  });
  it('records timeout as the reason when a player loses on time',()=>{
    const result=resign(createGame('double'),'south','timeout');
    expect(result.state.result).toEqual({type:'win',winners:['north'],reason:'timeout'});
  });
  it('awards victory to the whole team even if one teammate was eliminated',()=>{
    let s=createGame('four-team',{first:'north'});
    s=resign(s,'north').state;
    s=resign(s,'east').state;
    s=resign(s,'west').state;
    expect(s.result).toEqual({type:'win',winners:['north','south'],reason:'resignation'});
  });
  it('uses a random first seat and follows the clockwise order',()=>{
    const s=createGame('four-free',{random:()=>0.3});
    expect(s.turn).toBe('east');
    const m=allLegalMoves(s)[0];
    const r=applyMove(s,m);
    expect(r.ok).toBe(true);
    expect(r.state.turn).toBe('south');
  });
  it('does not treat opposite four-player generals as facing or attacking',()=>{
    const s=position('four-free','north',[piece('ng','north','general',9,0),piece('sg','south','general',9,18),piece('eg','east','general',18,9),piece('wg','west','general',0,9)]);
    expect(hasFacingPair(s)).toBe(false);
    expect(isAttacked(s,{x:9,y:0},'north')).toBe(false);
    expect(allLegalMoves(s).length).toBeGreaterThan(0);
  });
});

describe('draws and unusual positions',()=>{
  it('draws if a double-general side has no legal move',()=>{
    // A deliberately artificial packed position tests the rule without claiming
    // that such a position is reachable from the initial setup.
    const pieces: Piece[]=[];
    const blocked=new Set(['3,0','5,0','4,1','12,0','14,0','13,1','1,0','1,1','0,2']);
    for (let y=0;y<10;y++) for (let x=0;x<18;x++) {
      const key=`${x},${y}`;
      if (key==='4,0' || key==='13,0') pieces.push(piece(`n${key}`,'north','general',x,y,x===13?1:0));
      else if (key==='0,0') pieces.push(piece('north-rook','north','rook',x,y));
      else if (key==='4,9' || key==='13,9') pieces.push(piece(`s${key}`,'south','general',x,y,x===13?1:0));
      else pieces.push(piece(`s${key}`,'south',blocked.has(key)?'elephant':'pawn',x,y));
    }
    const s=position('double','north',pieces);
    const r=move(s,0,0,0,1);
    expect(r.ok).toBe(true);
    expect(r.state.result).toEqual({type:'draw',reason:'no-legal-moves'});
  });
  it('draws on the third occurrence or 120th non-capture move',()=>{
    const s=createGame('double');
    const m=allLegalMoves(s)[0];
    const target=applyMove(s,m).state;
    s.positions[positionKey(target)]=2;
    expect(applyMove(s,m).state.result).toEqual({type:'draw',reason:'repetition'});
    delete s.positions[positionKey(target)];
    s.noCapturePlies=119;
    expect(applyMove(s,m).state.result).toEqual({type:'draw',reason:'no-capture'});
  });
  it('forbids the third occurrence in free-for-all',()=>{
    const s=createGame('four-free',{first:'north'});
    const m=allLegalMoves(s)[0];
    const target=applyMove(s,m).state;
    s.positions[positionKey(target)]=2;
    expect(legalMoves(s,m.from)).not.toContainEqual(m);
    expect(applyMove(s,m).ok).toBe(false);
  });
});
