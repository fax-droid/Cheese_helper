'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../extension/move-check.js'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'../extension/background.js'),'utf8');
const startFen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
function makeContext(placement=startFen, opts={}){
 const boardRect={left:10,top:20,width:800,height:800};
 const black=!!opts.black;
 const classes=names=>({contains:name=>names.includes(name)});
 const letters={p:'pawn',n:'knight',b:'bishop',r:'rook',q:'queen',k:'king'};
 const pieces=[];
 placement.split('/').forEach((row,rank)=>{
  let file=0;for(const p of row){if(/[1-8]/.test(p)){file+=Number(p);continue;}
   const x=black?7-file:file,y=black?7-rank:rank;
   const r={left:boardRect.left+x*100,top:boardRect.top+y*100,width:100,height:100};
   pieces.push({classList:classes([letters[p.toLowerCase()],p===p.toUpperCase()?'white':'black']),getBoundingClientRect:()=>r});file++;
  }
 });
 const squares=[];
 for(const q of opts.last||[]){const file='abcdefgh'.indexOf(q[0]),rank=8-Number(q[1]),x=black?7-file:file,y=black?7-rank:rank;squares.push({getBoundingClientRect:()=>({left:10+100*x,top:20+100*y,width:100,height:100})});}
 const events=[];
 const board={querySelectorAll:selector=>selector==='piece'?pieces:selector==='square.last-move'?squares:[],querySelector:selector=>selector==='piece'?pieces[0]:null,getBoundingClientRect:()=>boardRect,closest:sel=>sel==='.cg-wrap'?{classList:classes(black?['orientation-black']:['orientation-white'])}:null,dispatchEvent:e=>(events.push(e),true)};
 const makeClock=(kind)=>{
  const names=['rclock','running','rclock-'+kind,...(opts.emerg?['emerg']:[])];
  return {classList:classes(names),querySelector:()=>null};
 };
 const activeClocks=(Array.isArray(opts.activeClock)?opts.activeClock:opts.activeClock?[opts.activeClock]:[]).map(makeClock);
 const badges=opts.turnBadge?[{classList:classes(['rclock-turn','rclock-'+opts.turnBadge]),querySelector:()=>({textContent:'Your turn'})}]:[];
 const history=Array.from({length:opts.movesCount||0},(_,i)=>({classList:classes(opts.historyActive===i?['active']:[])}));
 const moveList=history.length?{querySelectorAll:sel=>sel==='move'?history:[]}:null;
 const input=opts.fen?{value:opts.fen,getAttribute:()=>null}:null;
 const result=opts.result?{textContent:opts.result,getAttribute:()=>null,getBoundingClientRect:()=>({width:180,height:40})}:null;
 const resultSelectors=new Set(['.result-wrap .result','.result-wrap p.result','.result-wrap','.game__status','.game__meta .result','.game__meta__infos .result','.round__app .result','.round__app .game__result','.round__underboard .result','.round__app [data-game-result]','.game__meta [data-result]']);
 const puzzleControl=opts.puzzleButton?{textContent:opts.puzzleButton,disabled:false,getBoundingClientRect:()=>({width:200,height:35}),getAttribute:()=>null}:null;
 const document={querySelectorAll:selector=>puzzleControl&&selector.startsWith('.puzzle__controls button')?[puzzleControl]:selector==='cg-board'?[board]:selector==='input, textarea, [data-fen]'?(input?[input]:[]):selector==='.rclock.running'?activeClocks:selector==='.rclock-turn'?badges:result&&resultSelectors.has(selector)?[result]:[],querySelector:selector=>selector==='.round__moves'?moveList:selector==='.rclock-bottom .time, .rclock-bottom time'&&opts.clockBottom?{textContent:opts.clockBottom}:selector==='.rclock-top .time, .rclock-top time'&&opts.clockTop?{textContent:opts.clockTop}:null,dispatchEvent:e=>(events.push(e),true)};
 const url='https://mychess.example/play';
 const active={id:8,url,active:true};
 const browser={storage:{local:{get:async()=>({}),set:async()=>{}}},windows:{getLastFocused:async()=>({id:1})},tabs:{query:async()=>[active],get:async()=>active,onRemoved:{addListener(){}},onUpdated:{addListener(){}}},runtime:{onMessage:{addListener(){}},getURL:v=>v},scripting:{executeScript:async({func,args=[]})=>[{result:await func(...args)}]}};
 const env={document,location:{origin:new URL(url).origin,pathname:opts.path||'/play'},window:{},URL,console,Date,Math,Promise,Number,String,Error,MouseEvent:class{constructor(type,init){this.type=type;Object.assign(this,init);this.isTrusted=false;}},setInterval:()=>{},setTimeout,clearTimeout,browser,Worker:class{}};
 env.window=env;
 vm.createContext(env);vm.runInContext(source,env);
 return {env,board,events,run:code=>vm.runInContext(code,env)};
}
test('starting position is recognized from rendered 32 pieces without controllers',()=>{
 const f=makeContext(),snap=f.run('inspectLocalPage(location.origin)');
 assert.equal(snap.fen,startFen+' w KQkq - 0 1');
 assert.equal(snap.bridge,'DOM Chessground');
 assert.equal(snap.confidence,'estimated');
 assert.equal(snap.orientation,'white');
});
test('flipped board coordinate projection matches unchanged starting FEN',()=>{
 const f=makeContext(startFen,{black:true});
 assert.equal(f.run('inspectLocalPage(location.origin)').fen,startFen+' w KQkq - 0 1');
 assert.equal(f.run('inspectLocalPage(location.origin)').orientation,'black');
});
test('last move e2e4 infers Black to move and en passant e3',()=>{
 const placement='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
 const f=makeContext(placement,{last:['e2','e4']});
 assert.equal(f.run('inspectLocalPage(location.origin)').fen,placement+' b KQkq e3 0 1');
});
test('Chess960 after idle recovers black to move from the running clock without last-move highlights',()=>{
 const placement='rkrbbnnq/pppppppp/8/8/4P3/8/PPPP1PPP/RKRBBNNQ';
 const f=makeContext(placement,{activeClock:'black'});
 const snap=f.run('inspectLocalPage(location.origin,false,true)');
 assert.equal(snap.fen.split(' ')[1],'b');
 assert.equal(snap.variant,'chess960');
 assert.equal(snap.turnSource,'active clock');
 assert.equal(snap.error,'');
});
test('Lichess red emergency clock remains an active game with turn and tenth-second time',()=>{
 const placement='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
 const f=makeContext(placement,{activeClock:'black',emerg:true,clockTop:'00:09.8',clockBottom:'00:45'});
 const snap=f.run('inspectLocalPage(location.origin,true)');
 assert.equal(snap.fen.split(' ')[1],'b');
 assert.equal(snap.turnSource,'active clock');
 assert.equal(snap.clockTop,'00:09.8');
 assert.equal(snap.gameFinished,false);
 assert.equal(snap.postGameResult,'');
});
test('running clock turn detection survives board flip and missing last move',()=>{
 const placement='rkrbbnnq/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RKRBBNNQ';
 const f=makeContext(placement,{activeClock:'top',black:true});
 const snap=f.run('inspectLocalPage(location.origin,false,true)');
 assert.equal(snap.fen.split(' ')[1],'w');
 assert.equal(snap.turnSource,'active clock');
});
test('turn badge identifies side to move when there are no clocks or highlights',()=>{
 const placement='rkrbbnnq/pppppppp/8/8/4P3/8/PPPP1PPP/RKRBBNNQ';
 const f=makeContext(placement,{turnBadge:'top'});
 assert.equal(f.run('inspectLocalPage(location.origin,false,true)').fen.split(' ')[1],'b');
});
test('explicit clock overrides stale last-move highlight and removes stale en passant estimate',()=>{
 const placement='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
 const f=makeContext(placement,{activeClock:'white',last:['e2','e4']});
 const snap=f.run('inspectLocalPage(location.origin)');
 assert.equal(snap.fen.split(' ')[1],'w');
 assert.equal(snap.fen.split(' ')[3],'-');
});
test('move-list parity is a fallback for a game without clocks or last-move squares',()=>{
 const placement='rkrbbnnq/pppppppp/8/8/4P3/8/PPPP1PPP/RKRBBNNQ';
 const f=makeContext(placement,{movesCount:1});
 const snap=f.run('inspectLocalPage(location.origin,false,true)');
 assert.equal(snap.turnSource,'complete move list');
 assert.equal(snap.fen.split(' ')[1],'b');
});
test('turn detector fails safely when all reliable indicators are absent or clocks conflict',()=>{
 const placement='rkrbbnnq/pppppppp/8/8/4P3/8/PPPP1PPP/RKRBBNNQ';
 for(const opts of [{},{activeClock:['black','white']}]){
  const snap=makeContext(placement,opts).run('inspectLocalPage(location.origin,false,true)');
  assert.equal(snap.fen,'');assert.match(snap.error,/side to move/);
 }
});
test('exact FEN takes priority over clock and board highlights',()=>{
 const placement='rkrbbnnq/pppppppp/8/8/4P3/8/PPPP1PPP/RKRBBNNQ';
 const f=makeContext(placement,{activeClock:'white',fen:placement+' b CAca - 0 2'});
 const snap=f.run('inspectLocalPage(location.origin)');
 assert.equal(snap.turnSource,'exact FEN');assert.equal(snap.fen.split(' ')[1],'b');
});
test('visible complete FEN overrides estimated castling rights',()=>{
 const placement='r3k2r/8/8/8/8/8/8/R3K2R',fen=placement+' b - - 17 40';
 const f=makeContext(placement,{fen});
 const snap=f.run('inspectLocalPage(location.origin)');
 assert.equal(snap.fen,fen);assert.equal(snap.confidence,'exact');
});

test('normal board snapshot also carries verified finished-game result',()=>{
 const win=makeContext(startFen,{result:'1-0'}).run('inspectLocalPage(location.origin,true)');
 assert.equal(win.postGameResult,'white');assert.equal(win.gameFinished,true);
 const draw=makeContext(startFen,{result:'½-½ Draw by agreement'}).run('inspectLocalPage(location.origin,true)');
 assert.equal(draw.postGameResult,'draw');assert.equal(draw.gameFinished,true);
});
test('analysis does not depend on round, game or analysis controller globals',async()=>{
 const f=makeContext();const snap=await f.run('snapshot(8)');
 assert.equal(snap.placement,startFen);assert.equal(snap.bridge,'DOM Chessground');
});
test('move function uses DOM mouse events with isTrusted false; does not claim acceptance',async()=>{
 const f=makeContext();const result=await f.run('putLocalMove("e2e4","DOM drag",location.origin)');
 assert.equal(result.dispatched,true);assert.equal(result.verified,undefined);
 assert.deepEqual(f.events.map(e=>e.type),['mousedown','mousemove','mousemove','mouseup']);
 assert.equal(f.events.every(e=>e.isTrusted===false),true);
});
test('when DOM rejects synthetic input, commit reports trust limitation',async()=>{
 const f=makeContext();const r=await f.run('commitLocal(8,'+JSON.stringify(startFen+' w KQkq - 0 1')+',"e2e4")');
 assert.equal(r.ok,false);assert.match(r.error,/No input method produced the expected stable position/);assert.equal(r.attempts.length,2);
});
test('no need for public/private hostname classification',()=>{
 const f=makeContext();assert.equal(f.run('classifyGameTab("https://lichess.org/abc123").ok'),true);
 assert.equal(f.run('classifyGameTab("https://random.invalid/analysis").ok'),true);
});

test('expected placement is exactly the move result, not just any board change',()=>{
 const f=makeContext(),after=f.run('expectedPlacement('+JSON.stringify(startFen+' w KQkq - 0 1')+',"e2e4")');
 assert.equal(after,'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR');
 assert.notEqual(after,'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR');
});
test('exact predicted placement handles castling, en passant and promotion',()=>{
 const f=makeContext();
 assert.equal(f.run('expectedPlacement("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1","e1g1")'),'r3k2r/8/8/8/8/8/8/R4RK1');
 assert.equal(f.run('expectedPlacement("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1","e5d6")'),'4k3/8/3P4/8/8/8/8/4K3');
 assert.equal(f.run('expectedPlacement("4k3/P7/8/8/8/8/8/4K3 w - - 0 1","a7a8q")'),'Q3k3/8/8/8/8/8/8/4K3');
 assert.throws(()=>f.run('expectedPlacement("4k3/P7/8/8/8/8/8/4K3 w - - 0 1","a7a6")'),/not legal/);
});
function verificationFixture(placements){
 const f=makeContext();
 let time=0,position=0;
 f.env.Date={now:()=>time};
 f.env.setTimeout=(fn,delay)=>{time+=delay;fn();return 1;};
 f.env.verificationSamples=placements;
 f.run('snapshot=async()=>verificationSamples.shift()||{placement:""}');
 return {f,now:()=>time};
}
const initial=startFen;
const target='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR';
test('a wrong placement aborts immediately rather than reporting success',async()=>{
 const v=verificationFixture(Array.from({length:3},()=>({placement:'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR'})));
 const r=await v.f.run('verifyAttempt(8,'+JSON.stringify(initial)+','+JSON.stringify(target)+')');
 assert.equal(r.ok,false);assert.equal(r.abort,true);assert.match(r.reason,/different position/);
});
test('temporary expected move followed by server rollback is rejected',async()=>{
 const v=verificationFixture([{placement:target},{placement:initial}]);
 const r=await v.f.run('verifyAttempt(8,'+JSON.stringify(initial)+','+JSON.stringify(target)+')');
 assert.equal(r.ok,false);assert.equal(r.abort,true);assert.match(r.reason,/reverted/);
});
test('expected move must remain stable across several readings',async()=>{
 const v=verificationFixture([{placement:initial},...Array.from({length:7},()=>({placement:target}))]);
 const r=await v.f.run('verifyAttempt(8,'+JSON.stringify(initial)+','+JSON.stringify(target)+')');
 assert.equal(r.ok,true);assert.ok(v.now()>=800);
});
test('minimized window does not switch the game tab when another window gains focus',async()=>{
 const f=makeContext();
 assert.equal(await f.run('autoSelectTab()'),true);
 f.env.browser.windows.getLastFocused=async()=>({id:2});
 f.env.browser.tabs.query=async()=>[{id:15,url:'https://other.example'}];
 assert.equal(await f.run('autoSelectTab()'),true);
 assert.equal(f.run('state.tabId'),8);
});
test('click-to-move dispatch requires no waiting timer, even on hidden page',async()=>{
 const f=makeContext();f.env.document.hidden=true;
 f.env.setTimeout=()=>{throw Error('No timeouts allowed in hidden page.');};
 const result=await f.run('putLocalMove("e2e4","DOM click",location.origin)');
 assert.equal(result.ok,true);
 assert.deepEqual(f.events.map(e=>e.type),['mousedown','mouseup','mousedown','mouseup']);
});

test('a single intermediate animation frame does not cause a false rejection',async()=>{
 const wrong='rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR';
 const v=verificationFixture([{placement:wrong},{placement:initial},...Array.from({length:7},()=>({placement:target}))]);
 const r=await v.f.run('verifyAttempt(8,'+JSON.stringify(initial)+','+JSON.stringify(target)+')');
 assert.equal(r.ok,true);
});
test('clock boost reads the two clocks in the existing board snapshot',()=>{
 const f=makeContext();
 const original=f.env.document.querySelector;
 f.env.document.querySelector=selector=>{
  if(selector==='.rclock-top .time, .rclock-top time')return {textContent:'0:13.1'};
  if(selector==='.rclock-bottom .time, .rclock-bottom time')return {textContent:'0:09.8'};
  return original(selector);
 };
 const snap=f.run('inspectLocalPage(location.origin,true)');
 assert.equal(snap.clockTop,'0:13.1');
 assert.equal(snap.clockBottom,'0:09.8');
 assert.equal(snap.gameFinished,false);
});

test('Chess960 start is detected from its nonstandard 960 back rank',()=>{
 // This valid Chess960 rank has bishops on opposite colors, rooks enclosing king.
 const initial='nrkbbqrn/pppppppp/8/8/8/8/PPPPPPPP/NRKBBQRN';
 const f=makeContext(initial);
 const snap=f.run('inspectLocalPage(location.origin)');
 assert.equal(snap.variant,'chess960');
 assert.equal(snap.fen,initial+' w GBgb - 0 1');
});
test('Chess960 exact file-letter castling rights survive board inspection',()=>{
 const fen='4k3/8/8/8/8/8/8/RK5R w HA - 4 15';
 const snap=makeContext(fen.split(' ')[0],{fen}).run('inspectLocalPage(location.origin)');
 assert.equal(snap.fen,fen);
 assert.equal(snap.variant,'chess960');
});
test('force Chess960 handles starting position 518 without misreading castling',()=>{
 const f=makeContext(startFen);
 const snap=f.run('inspectLocalPage(location.origin,false,true,true)');
 assert.equal(snap.variant,'chess960');
 assert.equal(snap.fen,startFen+' w HAha - 0 1');
});
test('Chess960 castle board verification uses king-to-rook UCI',()=>{
 const f=makeContext();
 f.run('state.chess960=true');
 const after=f.run('expectedPlacement("4k3/8/8/8/8/8/8/RK5R w HA - 0 1","b1h1")');
 assert.equal(after,'4k3/8/8/8/8/8/8/R4RK1');
});

test('standard restart does not inherit an older Chess960 game flag',()=>{
 const f=makeContext(startFen);
 assert.equal(f.run('inspectLocalPage(location.origin,false,true,false)').variant,'standard');
});

test('completed puzzle Continue is recognized only in puzzle context',()=>{
 const solved=makeContext(startFen,{path:'/training/abc',puzzleButton:'Continue training'}).run('inspectLocalPage(location.origin,true)');
 assert.equal(solved.postGameResult,'puzzle');assert.equal(solved.gameFinished,true);
 assert.match(solved.postGameKey,/\|puzzle\|board:/);
 const notSolved=makeContext(startFen,{path:'/training/abc',puzzleButton:'Show solution'}).run('inspectLocalPage(location.origin,true)');
 assert.equal(notSolved.postGameResult,'');
 const notPuzzle=makeContext(startFen,{path:'/analysis/123',puzzleButton:'Continue training'}).run('inspectLocalPage(location.origin,true)');
 assert.equal(notPuzzle.postGameResult,'');
});
test('human mouse-held board causes retryable input deferral, not an injection',async()=>{
 const f=makeContext();f.env.__chessAInputActivity={buttons:2,touch:0,lastInteractionAt:Date.now()};
 const r=await f.run('putLocalMove("e2e4","DOM click",location.origin)');
 assert.equal(r.ok,false);assert.equal(r.retryable,true);assert.match(r.error,/Manual board interaction/);
 assert.equal(f.events.length,0);
});
