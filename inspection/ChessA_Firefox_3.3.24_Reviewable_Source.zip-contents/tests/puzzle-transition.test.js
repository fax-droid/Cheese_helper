'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const folder=path.join(__dirname,'../extension');
function harness(){
 const timers=[];
 const browser={runtime:{onMessage:{addListener(){}},getURL:s=>s},storage:{local:{get:async()=>({}),set:async()=>{}}},
 tabs:{get:async id=>({id,url:'https://lichess.org/training',discarded:false,autoDiscardable:false}),query:async()=>[],update:async()=>{},
 onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
 windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}},
 scripting:{executeScript:async()=>[{result:{}}]}};
 const ctx=vm.createContext({browser,console,Date,URL,Math,Number,String,Error,Promise,
 Worker:class { postMessage(){this.started=true;}terminate(){} },setInterval:()=>0,
 setTimeout:(f,ms)=>{const t=setTimeout(f,ms);t.unref();timers.push(t);return t;},clearTimeout});
 for(const f of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(folder,f),'utf8'),ctx,{filename:f});
 const run=x=>vm.runInContext(x,ctx);
 return {run,ctx,timers};
}
const FEN='r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
const placement=FEN.split(' ')[0];
function snap(id,props={}){return {fen:FEN,placement,puzzleIdentity:id,postGameKey:'/training',gameFinished:false,orientation:'white',variant:'standard',confidence:'exact',...props};}
test('same URL, different puzzle identity cancels old finished/search state even if FEN is identical',()=>{
 const h=harness();h.run(`prefs.enabled=true;state.tabId=1;state.fen=${JSON.stringify(FEN)};state.gameFinished=true;
 state.suggestion='e1g1';lastFen=${JSON.stringify(FEN)};lastCompleted=${JSON.stringify(FEN)};
 activePuzzleIdentity='id:old12';puzzleMoveFailedAttempts={key:'old',count:3};`);
 assert.equal(h.ctx.handlePuzzleTransition(snap('id:new45'),1,'/training'),true);
 assert.equal(h.run('state.gameFinished'),false);assert.equal(h.run('state.fen'),'');
 assert.equal(h.run('state.suggestion'),'');assert.equal(h.run('lastCompleted'),'');
 assert.equal(h.run('activePuzzleIdentity'),'id:new45');assert.equal(h.run('puzzleMoveFailedAttempts.count'),0);
});
test('a successful Continue blocks the old final board until the next puzzle loads',()=>{
 const h=harness();h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};activePuzzleIdentity='id:old12';
 markPuzzleContinuation(1,'/training|puzzle|id:old12')`);
 assert.equal(h.ctx.handlePuzzleTransition(snap('id:old12',{gameFinished:true}),1,'/training'),true);
 assert.equal(h.run('puzzleTransitionPending.id'),'id:old12');
 assert.equal(h.ctx.handlePuzzleTransition(snap('id:new45'),1,'/training'),true);
 assert.equal(h.run('puzzleTransitionPending'),null);
 assert.equal(h.run('activePuzzleIdentity'),'id:new45');
});
test('puzzle without metadata ID changes only after a real Continue and replacement board',()=>{
 const h=harness();const changing=snap('board:'+placement,{placement:'k7/8/8/8/8/8/8/K7',fen:''});
 h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};`);
 assert.equal(h.ctx.handlePuzzleTransition(changing,1,'/training'),false,'ordinary move is not a new puzzle');
 h.run("markPuzzleContinuation(1,'/training|puzzle|board:old')");
 assert.equal(h.ctx.handlePuzzleTransition(changing,1,'/training'),true);
 assert.notEqual(h.run('puzzleTransitionPending'),null,'first board sighting is not enough');
 h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
 assert.equal(h.ctx.handlePuzzleTransition(changing,1,'/training'),true);
 assert.equal(h.run('puzzleTransitionPending'),null);
});
test('recoverConfirmedPosition does not reuse the FEN of a different puzzle on the same URL',()=>{
 const h=harness();h.run(`state.fen=${JSON.stringify(FEN)};activePuzzleIdentity='id:abcde'`);
 const newer=snap('id:fghij',{fen:'',error:'Unknown turn'});
 assert.equal(h.ctx.recoverConfirmedPosition(newer,'/training'),false);
 const same=snap('id:abcde',{fen:'',error:'Unknown turn'});
 assert.equal(h.ctx.recoverConfirmedPosition(same,'/training'),true);
 assert.equal(same.fen,FEN);
});
test('normal chess never gains puzzle-specific recovery state',()=>{
 const h=harness();h.run("activePuzzleIdentity='id:old12';state.tabId=1;");
 assert.equal(h.ctx.handlePuzzleTransition({fen:FEN},1,'/round/one'),false);
 assert.equal(h.run('activePuzzleIdentity'),'');
});
function openingPage(orientation='white',staleHighlight=false){
 const pcs=[['k','black',4,0],['r','black',0,0],['r','black',7,0],['K','white',4,7],['R','white',0,7],['R','white',7,7]];
 const labels={k:'king',r:'rook',K:'king',R:'rook'};
 const pieces=pcs.map(([p,color,file,rank])=>({classList:{contains:v=>v===labels[p]||v===color},getBoundingClientRect(){
 const x=orientation==='black'?7-file:file,y=orientation==='black'?7-rank:rank;
 return {left:x*100,top:y*100,width:100,height:100};}}));
 const board={getBoundingClientRect:()=>({left:0,top:0,width:800,height:800}),closest:s=>s==='.cg-wrap'?wrap:null,
 querySelectorAll:s=>s==='piece'?pieces:s==='square.last-move'&&staleHighlight?
 [{getBoundingClientRect:()=>({left:0,top:700,width:100,height:100})},
  {getBoundingClientRect:()=>({left:100,top:700,width:100,height:100})}]:[],querySelector:()=>null};
 const wrap={classList:{contains:v=>v==='orientation-'+orientation}};
 const document={hidden:false,querySelectorAll(s){if(s==='cg-board')return [board];return [];},
 querySelector(s){if(s.includes('data-puzzle-id'))return {getAttribute:()=> 'abcde'};return null;}};
 const env={document,location:{origin:'https://lichess.org',pathname:'/training'},window:{},Date};vm.createContext(env);
 const src=fs.readFileSync(path.join(folder,'background.js'),'utf8');
 const fn=src.slice(src.indexOf('function inspectLocalPage('),src.indexOf('\nasync function putLocalMove('));
 vm.runInContext(fn+'\nthis.inspect=inspectLocalPage;',env);
 return env.inspect;
}
test('only a new, identified puzzle with absent turn cues can infer puzzle-solving side',()=>{
 const white=openingPage('white');
 assert.equal(white('https://lichess.org',true,false,false).fen,'');
 const start=white('https://lichess.org',true,false,false,'id:abcde');
 assert.equal(start.fen.split(' ')[1],'w');assert.equal(start.turnSource,'new puzzle solver orientation');
 const black=openingPage('black')('https://lichess.org',true,false,false,'id:abcde');
 assert.equal(black.fen.split(' ')[1],'b');
 assert.equal(white('https://lichess.org',true,false,false,'id:wrong').fen,'');
});
test('real poll loop cancels a finished old puzzle and analyzes identical FEN for a different puzzle ID',async()=>{
 const h=harness();const newSnap=snap('id:new45');
 h.ctx.nextSnapshot=newSnap;
 h.run(`prefs.enabled=true;prefs.engineType='built-in';prefs.side='both';state.tabId=1;
 state.tabUrl='https://lichess.org/training';state.fen=${JSON.stringify(FEN)};
 state.gameFinished=true;state.suggestion='e1g1';lastFen=${JSON.stringify(FEN)};
 lastCompleted=${JSON.stringify(FEN)};activePuzzleIdentity='id:old12';
 autoSelectTab=async()=>true;snapshot=async()=>nextSnapshot;`);
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),false);
 assert.equal(h.run('activePuzzleIdentity'),'id:new45');
 assert.equal(h.run('state.fen'),'');
 h.run(`observedFen=${JSON.stringify(FEN)};observedCount=1;observedAt=Date.now()-1000;`);
 await h.run('poll()');
 assert.equal(h.run('lastFen'),FEN);
 assert.equal(h.run('state.thinking'),true,'a new search must run even if the board FEN is identical');
 assert.equal(h.run('queued'),true);
});
test('timed-out continuation does not silently replay old puzzle or block a later new ID',()=>{
 const h=harness();h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};
 activePuzzleIdentity='id:old12';markPuzzleContinuation(1,'/training|puzzle|id:old12');
 puzzleTransitionPending.startedAt=Date.now()-13000;`);
 assert.equal(h.ctx.handlePuzzleTransition(snap('id:old12'),1,'/training'),true);
 assert.equal(h.run('puzzleTransitionPending'),null);
 assert.equal(h.run('state.gameFinished'),true);
 assert.match(h.run('state.live'),/not confirmed/);
 assert.equal(h.ctx.handlePuzzleTransition(snap('id:new45'),1,'/training'),true);
 assert.equal(h.run('state.gameFinished'),false);
});
test('an explicitly continued puzzle without a stable ID obtains a fresh opening marker',()=>{
 const h=harness();h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};
 markPuzzleContinuation(1,'/training|puzzle|board:'+${JSON.stringify(placement)});`);
 const newPlacement='k7/8/8/8/8/8/8/K7';
 const newSnap=snap('board:'+newPlacement,{placement:newPlacement,fen:''});
 assert.equal(h.ctx.handlePuzzleTransition(newSnap,1,'/training'),true);
 h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
 assert.equal(h.ctx.handlePuzzleTransition(newSnap,1,'/training'),true);
 assert.equal(h.run('puzzleOpeningIdentity'),'board:'+newPlacement);
});
test('a puzzle without metadata can later transition to an identified puzzle without retaining the finished flag',()=>{
 const h=harness();h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};state.gameFinished=true;
 lastFen=${JSON.stringify(FEN)};lastCompleted=${JSON.stringify(FEN)};
 markPuzzleContinuation(1,'/training|puzzle|board:'+${JSON.stringify(placement)});`);
 assert.equal(h.ctx.handlePuzzleTransition(snap('id:new45'),1,'/training'),true);
 assert.equal(h.run('state.fen'),'');assert.equal(h.run('state.gameFinished'),false);
});
test('metadata can switch ahead of stale completion controls without prematurely restarting old position',()=>{
 const h=harness();h.run("activePuzzleIdentity='id:old12';state.tabId=1;");
 assert.equal(h.ctx.handlePuzzleTransition(snap('id:new45',{gameFinished:true}),1,'/training'),true);
 assert.equal(h.run('activePuzzleIdentity'),'id:old12');
 assert.equal(h.ctx.handlePuzzleTransition(snap('id:new45'),1,'/training'),true);
 assert.equal(h.run('activePuzzleIdentity'),'id:new45');
});

test('fresh puzzle solver turn takes precedence over stale previous-puzzle highlights',()=>{
 const white=openingPage('white',true);
 const prior=white('https://lichess.org',true,false,false);
 assert.equal(prior.fen.split(' ')[1],'b');
 const fresh=white('https://lichess.org',true,false,false,'id:abcde');
 assert.equal(fresh.fen.split(' ')[1],'w');
 assert.equal(fresh.turnSource,'new puzzle solver orientation');
});

test('a clicked Continue must recover from stale puzzle metadata when a distinct unfinished board replaces the final position',()=>{
 const h=harness();h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};
  state.gameFinished=true;activePuzzleIdentity='id:old12';
  markPuzzleContinuation(1,'/training|puzzle|id:old12');`);
 const next=snap('id:old12',{placement:'k7/8/8/8/8/8/8/K7',fen:'k7/8/8/8/8/8/8/K7 w - - 0 1'});
 assert.equal(h.ctx.handlePuzzleTransition(next,1,'/training'),true);
 assert.equal(h.run('state.gameFinished'),true,'wait for another stable board observation');
 h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
 assert.equal(h.ctx.handlePuzzleTransition(next,1,'/training'),true);
 assert.equal(h.run('state.gameFinished'),false,'new unfinished board must not stay terminal');
 assert.equal(h.run('puzzleTransitionPending'),null);
 assert.equal(h.run('lastCompleted'),'');
});

test('stale previous puzzle ID is harmless while the old solved controls are still visible',()=>{
 const h=harness();h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};
  activePuzzleIdentity='id:old12';markPuzzleContinuation(1,'/training|puzzle|id:old12');`);
 const next=snap('id:old12',{placement:'k7/8/8/8/8/8/8/K7',gameFinished:true});
 assert.equal(h.ctx.handlePuzzleTransition(next,1,'/training'),true);
 assert.notEqual(h.run('puzzleTransitionPending'),null);
});

test('a single transient replacement frame cannot clear the continuation guard',()=>{
 const h=harness();h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};
  activePuzzleIdentity='id:old12';markPuzzleContinuation(1,'/training|puzzle|id:old12');`);
 const changed=snap('id:old12',{placement:'k7/8/8/8/8/8/8/K7'});
 assert.equal(h.ctx.handlePuzzleTransition(changed,1,'/training'),true);
 const old=snap('id:old12');
 assert.equal(h.ctx.handlePuzzleTransition(old,1,'/training'),true);
 h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
 assert.equal(h.ctx.handlePuzzleTransition(changed,1,'/training'),true);
 assert.equal(h.run('state.gameFinished'),true);
 assert.notEqual(h.run('puzzleTransitionPending'),null);
});

test('an unrelated board change cannot bypass pending puzzle ownership',()=>{
 const h=harness();h.run(`state.tabId=1;state.fen=${JSON.stringify(FEN)};
  activePuzzleIdentity='id:old12';markPuzzleContinuation(1,'/training|puzzle|id:old12');`);
 const changed=snap('id:old12',{placement:'k7/8/8/8/8/8/8/K7'});
 h.ctx.handlePuzzleTransition(changed,2,'/training');
 assert.notEqual(h.run('puzzleTransitionPending'),null);
 assert.equal(h.run('state.gameFinished'),true);
});

test('real polling resumes evaluation after a confirmed replacement board with stale ID',async()=>{
 const h=harness();const newFen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 const newSnap=snap('id:old12',{fen:newFen,placement:newFen.split(' ')[0]});
 h.ctx.nextSnapshot=newSnap;
 h.run(`prefs.enabled=true;prefs.engineType='built-in';prefs.side='both';state.tabId=1;
  state.tabUrl='https://lichess.org/training';state.fen=${JSON.stringify(FEN)};
  state.gameFinished=true;lastFen=${JSON.stringify(FEN)};lastCompleted=${JSON.stringify(FEN)};
  activePuzzleIdentity='id:old12';markPuzzleContinuation(1,'/training|puzzle|id:old12');
  autoSelectTab=async()=>true;snapshot=async()=>nextSnapshot;`);
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),true);
 h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),false);
 h.run(`observedFen=${JSON.stringify(newFen)};observedCount=1;observedAt=Date.now()-1000;`);
 await h.run('poll()');
 assert.equal(h.run('state.thinking'),true,'the engine must start after the new board is confirmed');
 assert.equal(h.run('lastFen'),newFen);
});

test('reported Continue click followed by unchanged ID and new board restarts engine search',async()=>{
 const h=harness();const newFen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 h.run(`prefs.enabled=true;prefs.automove=true;prefs.autoNewGame=true;prefs.side='both';
  state.tabId=1;state.tabUrl='https://lichess.org/training';state.fen=${JSON.stringify(FEN)};
  state.gameFinished=true;lastFen=${JSON.stringify(FEN)};lastCompleted=${JSON.stringify(FEN)};
  activePuzzleIdentity='id:old12';activeGameKey='1|https://lichess.org|/training';
  endCandidate='1|https://lichess.org|/training|puzzle|id:old12|puzzle';endSeenAt=Date.now()-800;
  browser.scripting.executeScript=async()=>[{result:{ok:true,mode:'puzzle-continue'}}];
  autoSelectTab=async()=>true;`);
 await h.run("checkPostGame(1,'https://lichess.org',{result:'puzzle',gameKey:'/training|puzzle|id:old12'})");
 assert.match(h.run('state.postGame'),/awaiting next puzzle confirmation/);
 assert.equal(h.run('state.gameFinished'),true);
 assert.notEqual(h.run('puzzleTransitionPending'),null);
 h.ctx.nextSnapshot=snap('id:old12',{fen:newFen,placement:newFen.split(' ')[0]});
 h.run('snapshot=async()=>nextSnapshot');
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),true,'first glimpse does not release stale move guard');
 h.run('puzzleTransitionPending.candidateSince=Date.now()-100');
 await h.run('poll()');
 assert.equal(h.run('state.gameFinished'),false);
 h.run(`observedFen=${JSON.stringify(newFen)};observedCount=1;observedAt=Date.now()-1000;`);
 await h.run('poll()');
 assert.equal(h.run('state.thinking'),true);
 assert.equal(h.run('lastFen'),newFen);
});
