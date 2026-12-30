'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const E=require('../extension/engine.js');
function moves(fen){return E.legal(E.fenRead(fen)).map(E.uci);}
function perft(s,n){if(n===0)return 1;let total=0;for(const m of E.legal(s))total+=perft(E.move(s,m),n-1);return total;}
test('standard FEN legal move count for 4 plies (perft)',()=>{
 const results=[20,400,8902,197281];
 for(let d=1;d<=4;d++)assert.equal(perft(E.fenRead(E.STANDARD),d),results[d-1]);
});
test('castling with clear and unattacked transit squares',()=>{
 const ms=moves('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
 assert(ms.includes('e1g1'));assert(ms.includes('e1c1'));
});
test('en passant moves remove the captured pawn',()=>{
 const fen='4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1';
 const s=E.fenRead(fen),m=E.legal(s).find(m=>E.uci(m)==='e5d6');
 assert(m);const r=E.move(s,m);assert.equal(r.b[E.idx('d5')],'.');assert.equal(r.b[E.idx('d6')],'P');
});
test('promotion has four choices',()=>{
 const ms=moves('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
 for(const p of ['q','r','b','n'])assert(ms.includes('a7a8'+p));
});
test('king may not move into check',()=>{
 const ms=moves('4k3/8/8/8/8/4r3/8/4K3 w - - 0 1');assert(!ms.includes('e1e2'));
});
test('engine returns legal moves and explicit white evaluation',()=>{
 const s=E.fenRead(E.STANDARD),result=E.analyze(E.STANDARD,4,900);
 assert(E.legal(s).map(E.uci).includes(result.move));assert(result.depth>=1);
 assert(Number.isFinite(result.cp));
});
test('checkmate has no legal move',()=>{
 const f='7k/6Q1/5K2/8/8/8/8/8 b - - 0 1',s=E.fenRead(f);
 assert.equal(E.legal(s).length,0);assert(E.inCheck(s));assert.equal(E.analyze(f,8,100).move,null);
});
test('bongcloud option cannot override the full-strength analysis result',()=>{
 const f='rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';
 const r=E.analyze(f,3,600,true);assert.equal(r.move,r.bestMove);
 assert(Number.isFinite(r.cp));assert(r.candidates.length>0);
});
