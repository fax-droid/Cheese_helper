'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'../extension');
const files=['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'];
function h(){
 let handler,addedTimers=0,received=0;
 const browser={runtime:{onMessage:{addListener:f=>handler=f},getURL:p=>p},storage:{local:{get:async()=>({}),set:async()=>{}}},
 tabs:{get:async id=>({id,url:'https://lichess.org/training',discarded:false,hidden:false}),query:async()=>[],update:async()=>{},onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
 windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}},scripting:{executeScript:async()=>{received++;return [{result:{ok:true,method:'DOM click'}}]}}};
 const ctx=vm.createContext({browser,console,Date,URL,Math,Number,String,Error,Promise,
 Worker:class{postMessage(){}terminate(){}},setInterval:()=>0,setTimeout:()=>++addedTimers,clearTimeout:()=>{}});
 for(const f of files)vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx,{filename:f});
 const run=s=>vm.runInContext(s,ctx);return {ctx,browser,run,get addedTimers(){return addedTimers},get received(){return received},get handler(){return handler}};
}
const normal='r3k2r/8/8/8/8/8/8/R3K2R';
const random960='rkr5/8/8/8/8/8/8/RKR5';
const states=[normal+' w KQkq - 0 1',normal+' b KQkq - 0 1',random960+' w CAca - 0 1',random960+' b CAca - 0 1'];

test('480 side/variant/engine/Automove combinations schedule only selected side',()=>{
 const a=h();let cases=0,scheduled=0;
 for(const engineType of ['built-in','patricia','custom'])
 for(const side of ['white','black','both','top','bottom'])
 for(const orientation of ['white','black'])
 for(const fen of states)
 for(const automove of [false,true])
 for(const finished of [false,true]){
  const chess960=fen.startsWith(random960),before=a.addedTimers;
  a.run(`prefs.enabled=true;prefs.automove=${automove};prefs.side=${JSON.stringify(side)};prefs.engineType=${JSON.stringify(engineType)};
   state.gameFinished=${finished};state.chess960=${chess960};state.boardOrientation=${JSON.stringify(orientation)};state.tabId=1;state.fen=${JSON.stringify(fen)};
   puzzleTransitionPending=null;analysisStartedAt=Date.now()-2000;clockRapidActive=false;prefs.think=0;prefs.delayFrom=0;prefs.delayTo=0;
   scheduleAutoMove(1,${JSON.stringify(fen)},'e1e2')`);
  const actual=a.addedTimers>before,turn=fen.split(' ')[1];
  const allowed=side==='both'||(side==='white'&&turn==='w')||(side==='black'&&turn==='b')||
   (side==='bottom'&&(orientation==='white'?turn==='w':turn==='b'))||
   (side==='top'&&(orientation==='white'?turn==='b':turn==='w'));
  const expected=automove&&!finished&&allowed;
  assert.equal(actual,expected,`${engineType}/${side}/${orientation}/${chess960}/${turn}/automove=${automove}/finished=${finished}`);
  cases++;if(actual)scheduled++;
 }
 assert.equal(cases,480);console.log('matrix',cases,'combinations,',scheduled,'scheduled');
});

test('failed-input retry, terminal guard, and pending puzzle guard (20 variations)',async()=>{
 const a=h(),fen=states[0];
 a.run(`prefs.enabled=true;prefs.automove=true;prefs.side='white';state.tabId=1;state.tabUrl='https://lichess.org/training';
   state.fen=${JSON.stringify(fen)};state.suggestion='a1a2';state.boardOrientation='white';seq=11;movePermissionGeneration=2;`);
 for(const [finished,pending,enabled,automove,side,validSuggestion] of [
  [false,false,true,true,'white',true],[true,false,true,true,'white',true],[false,true,true,true,'white',true],
  [false,false,false,true,'white',true],[false,false,true,false,'white',true],[false,false,true,true,'black',true],
  [false,false,true,true,'both',true],[false,false,true,true,'top',true],[false,false,true,true,'bottom',true],
  [false,false,true,true,'white',false]
 ]){
  a.run(`state.gameFinished=${finished};puzzleTransitionPending=${pending?"{tabId:1,path:'/training'}":'null'};
    prefs.enabled=${enabled};prefs.automove=${automove};prefs.side='${side}';
    state.suggestion=${validSuggestion?"'a1a2'":"'a1a3'"};state.live='TEST NOT RUN';`);
  const before=a.received;
  a.ctx.commit=async()=>({ok:true,method:'DOM click',attempts:[]});
  await a.run(`tryAutoMove(1,${JSON.stringify(fen)},'a1a2',11,2,0)`);
  const expected=!finished&&!pending&&enabled&&automove&&side!=='black'&&side!=='top'&&validSuggestion;
  assert.equal(a.run("state.live==='Played a1a2 via DOM click.'"),expected);
  // The stubbed commit must never call real page scripting.
  assert.equal(a.received,before);
 }
 for(let i=0;i<10;i++){
  a.run('state.gameFinished=false;puzzleTransitionPending=null;prefs.enabled=true;prefs.automove=true;prefs.side="white";state.suggestion="a1a2";');
  let calls=0;
  a.ctx.commit=async()=>{calls++;return {ok:false,error:'pointer input busy',retryable:true,attempts:[]};};
  const before=a.addedTimers;
  await a.run(`tryAutoMove(1,${JSON.stringify(fen)},'a1a2',11,2,${i})`);
  assert.equal(calls,1);assert.equal(a.addedTimers,before+1);
 }
});

test('stale puzzle identity blocks an otherwise matching same-FEN move',async()=>{
 const a=h(),fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 a.run(`state.tabId=1;state.tabUrl='https://lichess.org/training';state.fen=${JSON.stringify(fen)};
 prefs.side='white';activePuzzleIdentity='id:abcde';
 snapshot=async()=>({fen:${JSON.stringify(fen)},placement:${JSON.stringify(fen.split(' ')[0])},puzzleIdentity:'id:fghij',gameFinished:false,inputBusy:false,orientation:'white'});
 verifyAttempt=async()=>({ok:true})`);
 const r=await a.run(`commitLocal(1,${JSON.stringify(fen)},'e2e4')`);
 assert.equal(r.ok,false);assert.match(r.error,/Puzzle identity changed/);assert.equal(a.received,0);
});

test('unmodified puzzle identity permits otherwise valid same-FEN move',async()=>{
 const a=h(),fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 a.run(`state.tabId=1;state.tabUrl='https://lichess.org/training';state.fen=${JSON.stringify(fen)};
 prefs.side='white';activePuzzleIdentity='id:abcde';
 snapshot=async()=>({fen:${JSON.stringify(fen)},placement:${JSON.stringify(fen.split(' ')[0])},puzzleIdentity:'id:abcde',gameFinished:false,inputBusy:false,orientation:'white'});
 verifyAttempt=async()=>({ok:true})`);
 const r=await a.run(`commitLocal(1,${JSON.stringify(fen)},'e2e4')`);
 assert.equal(r.ok,true);assert.equal(a.received,1);
});

test('all supported post-game outcomes, side selections and option combinations',()=>{
 const P=require('../extension/postgame.js');let checks=0;
 for(const result of ['white','black','draw','puzzle','unknown'])
 for(const side of ['white','black','both','top','bottom'])
 for(let bits=0;bits<8;bits++){
  const p={autoNewGame:!!(bits&1),ggOnLoss:!!(bits&2),wpOnWin:!!(bits&4)};
  const actions=P.decide(result,side,p);
  const expected=[];
  if(result==='puzzle'){if(p.autoNewGame)expected.push('newgame');}
  else if(result==='white'||result==='black'||result==='draw'){
   if(['white','black'].includes(side)){
    if(result!==side&&result!=='draw'&&p.ggOnLoss)expected.push('gg');
    if(result===side&&p.wpOnWin)expected.push('wp');
   }
   if(p.autoNewGame)expected.push('newgame');
  }
  assert.deepEqual(actions,expected);checks++;
 }
 assert.equal(checks,200);
});

test('same-FEN puzzle that changes identity between preflight snapshots never receives old move',async()=>{
 const a=h(),fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 const common={fen,placement:fen.split(' ')[0],gameFinished:false,inputBusy:false,orientation:'white'};
 let calls=0;
 a.run(`state.tabId=1;state.tabUrl='https://lichess.org/training';state.fen=${JSON.stringify(fen)};prefs.side='white';activePuzzleIdentity='id:abcde';`);
 a.ctx.snapshot=async()=>({...common,puzzleIdentity:++calls===1?'id:abcde':'id:fghij'});
 a.ctx.verifyAttempt=async()=>({ok:true});
 const r=await a.run(`commitLocal(1,${JSON.stringify(fen)},'e2e4')`);
 assert.equal(r.ok,false);assert.match(r.error,/Puzzle identity changed/);assert.equal(a.received,0);assert.equal(calls,2);
});

test('same-FEN input on a different newly loaded round URL is canceled before injection',async()=>{
 const a=h(),fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 a.run(`state.tabId=1;state.tabUrl='https://lichess.org/round/old';state.fen=${JSON.stringify(fen)};prefs.side='white';
   snapshot=async()=>({fen:${JSON.stringify(fen)},placement:${JSON.stringify(fen.split(' ')[0])},gameFinished:false,inputBusy:false,orientation:'white'})`);
 const r=await a.run(`commitLocal(1,${JSON.stringify(fen)},'e2e4')`);
 assert.equal(r.ok,false);assert.match(r.error,/Tracked page changed/);assert.equal(a.received,0);
});

test('80 orientation/turn/clock-selection mappings for speed-up timing are correct',()=>{
 const Clock=vm.runInNewContext(fs.readFileSync(path.join(root,'clock-rules.js'),'utf8')+'\nChessClockRules');let cases=0;
 for(const side of ['white','black','both','top','bottom'])
 for(const orientation of ['white','black'])
 for(const turn of ['w','b'])
 for(const top of ['0:09','0:12'])
 for(const bottom of ['0:09','0:12']){
  const fen=`${normal} ${turn} - - 0 1`,snap={fen,orientation,clockTop:top,clockBottom:bottom};
  const resolved=side==='both'?(turn==='w'?'white':'black'):side==='top'?(orientation==='white'?'black':'white'):side==='bottom'?orientation:side;
  const want=resolved===orientation?Number(bottom.slice(2)):Number(top.slice(2));
  assert.equal(Clock.selectedSeconds(snap,side,fen),want);
  assert.equal(Clock.budget(1200,want<=10),want<=10?600:1200);
  cases++;
 }
 assert.equal(cases,80);
});
