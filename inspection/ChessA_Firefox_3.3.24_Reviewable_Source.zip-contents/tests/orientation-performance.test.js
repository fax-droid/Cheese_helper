'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const ext=path.join(__dirname,'../extension');
const source=fs.readFileSync(path.join(ext,'move-check.js'),'utf8')+'\n'+fs.readFileSync(path.join(ext,'background.js'),'utf8');
const fenW='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const fenB=fenW.replace(' w ',' b ');
function harness(){
 let count=0;
 const browser={
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async()=>({id:1,url:'https://chess.example/'}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},runtime:{getURL:x=>x,onMessage:{addListener(){}}},
  alarms:{create(){},onAlarm:{addListener(){}}}
 };
 const ctx=vm.createContext({browser,Date,Math,URL,console,Worker:class{terminate(){}},
  setInterval(){},setTimeout(){count++;return count;},clearTimeout(){}});
 vm.runInContext(source,ctx);
 return {run:s=>vm.runInContext(s,ctx),get timerCount(){return count;}};
}
test('normal repeated board reads do not create timers or reset search',()=>{
 const h=harness();
 h.run('prefs.side="top";state.boardOrientation="white";state.resolvedSide="black";queued=true;seq=12;');
 const timers=h.timerCount;
 for(let i=0;i<50000;i++)h.run('updateBoardOrientation("white")');
 assert.equal(h.timerCount,timers);
 assert.equal(h.run('seq'),12);
 assert.equal(h.run('queued'),true);
 assert.equal(h.run('state.resolvedSide'),'black');
});
test('all five engine-side choices work without timers on a stable orientation',()=>{
 const h=harness();
 const timerBefore=h.timerCount;
 for(const [side,orient,fen,expected] of [
  ['white','white',fenW,true],['white','black',fenB,false],
  ['black','black',fenB,true],['both','black',fenW,true],
  ['top','white',fenB,true],['top','black',fenW,true],
  ['bottom','white',fenW,true],['bottom','black',fenB,true],
  ['top','white',fenW,false],['bottom','black',fenW,false]
 ]){
  h.run(`prefs.side=${JSON.stringify(side)};state.boardOrientation=${JSON.stringify(orient)}`);
  assert.equal(h.run(`sideMatches(${JSON.stringify(fen)})`),expected);
 }
 assert.equal(h.timerCount,timerBefore);
});
test('orientation change causes exactly one cancellation, never recurring on stable reads',()=>{
 const h=harness();
 h.run('prefs.side="bottom";state.boardOrientation="white";state.resolvedSide="white";queued=true;seq=24;');
 assert.equal(h.run('updateBoardOrientation("black")'),true);
 assert.equal(h.run('seq'),25);
 assert.equal(h.run('state.resolvedSide'),'black');
 for(let i=0;i<1000;i++)assert.equal(h.run('updateBoardOrientation("black")'),false);
 assert.equal(h.run('seq'),25);
});
test('side resolution has no browser or chessboard DOM API dependencies',()=>{
 const source=fs.readFileSync(path.join(ext,'background.js'),'utf8');
 const resolver=source.slice(source.indexOf('function resolveSelectedSide('),source.indexOf('function chance(cp)'));
 assert.doesNotMatch(resolver,/querySelector|executeScript|getBoundingClientRect|setTimeout|requestFastPoll/);
});
