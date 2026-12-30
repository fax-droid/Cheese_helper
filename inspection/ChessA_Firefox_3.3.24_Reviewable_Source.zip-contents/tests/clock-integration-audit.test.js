'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.join(__dirname,'../extension');
const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function harness(){
 let now=2000;
 const timers=[];
 const browser={runtime:{onMessage:{addListener(){}},getURL:p=>p},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async()=>({id:3,url:'https://lichess.org/training',autoDiscardable:false}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:2})},alarms:{create(){},onAlarm:{addListener(){}}}};
 class DateClock extends Date{static now(){return now;}}
 const context=vm.createContext({browser,Date:DateClock,URL,console,Math,Worker:class{},
  setTimeout:(fn,ms)=>{const t={fn,ms,cancelled:false};timers.push(t);return t;},
  clearTimeout:t=>{if(t)t.cancelled=true;},setInterval:()=>0});
 for(const f of ['move-check.js','clock-rules.js','background.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),context);
 return {run:code=>vm.runInContext(code,context),timers,advance:ms=>now+=ms,now:()=>now};
}
const snap=(bottom,top='3:00',position=fen)=>({fen:position,orientation:'white',clockBottom:bottom,clockTop:top});
test('running clock accelerates an already waiting move without rerolling, re-waiting, or duplicate submission',async()=>{
 const h=harness();
 h.run(`prefs.enabled=true;prefs.automove=true;prefs.side='white';prefs.halveAtTen=true;
 prefs.clockBoostThreshold=15;prefs.clockBoostDivisor=4;prefs.think=8000;
 prefs.delayFrom=6;prefs.delayTo=6;state.tabId=3;state.tabUrl='https://lichess.org/123456';
 state.fen=${JSON.stringify(fen)};state.suggestion='e2e4';analysisStartedAt=1000;`);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:18'))},3,'https://lichess.org');`);
 h.run(`scheduleAutoMove(3,${JSON.stringify(fen)},'e2e4');`);
 const original=h.timers.at(-1);
 assert.equal(original.ms,13000);
 h.advance(1500);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:14.5'))},3,'https://lichess.org');`);
 const accelerated=h.timers.at(-1);
 assert.notEqual(accelerated,original);
 assert.equal(original.cancelled,true);
 assert.equal(accelerated.ms,1000); // new due at 4.5s after keeping elapsed waiting time
 assert.equal(h.run('state.clockRapid'),true);
 assert.equal(h.run('waitingPlan.rawExtraDelayMs'),6000);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:18'))},3,'https://lichess.org');`);
 assert.equal(h.timers.at(-1),accelerated,'increment does not create a second timer');
 h.run('globalThis.sent=[];tryAutoMove=async (...args)=>{globalThis.sent.push(args)};');
 await accelerated.fn();
 assert.equal(h.run('sent.length'),1);
 assert.equal(h.run('sent[0][2]'),'e2e4');
 assert.equal(h.run('waitingPlan'),null);
});
test('no accelerated moves get dispatched after a game finishes or Automove is disabled',async()=>{
 for(const disabled of ['game','automove']){
  const h=harness();
  h.run(`prefs.enabled=true;prefs.automove=true;prefs.side='white';prefs.halveAtTen=true;
    prefs.clockBoostThreshold=15;prefs.clockBoostDivisor=4;prefs.think=8000;
    prefs.delayFrom=6;prefs.delayTo=6;state.tabId=3;state.tabUrl='https://lichess.org/game';
    state.fen=${JSON.stringify(fen)};state.suggestion='e2e4';analysisStartedAt=1000;`);
  h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:18'))},3,'https://lichess.org');`);
  h.run(`scheduleAutoMove(3,${JSON.stringify(fen)},'e2e4');`);
  const timer=h.timers.at(-1);
  if(disabled==='game')h.run(`stopForTerminal(${JSON.stringify(fen)},'Draw — insufficient material.');`);
  else h.run('prefs.automove=false;');
  h.run('globalThis.sent=[];tryAutoMove=async ()=>{globalThis.sent.push(1)};');
  await timer.fn();
  assert.equal(h.run('sent.length'),0,disabled);
  if(disabled==='game'){
   h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:02'))},3,'https://lichess.org');`);
   assert.equal(h.run('state.clockRapid'),false,'finished game should not display an active boost');
  }
 }
});
test('cross-mode clock and engine budget matrix — all 1,920 configurations',()=>{
 const h=harness();let count=0;
 for(const engine of ['built-in','patricia','custom'])
 for(const side of ['white','black','both','top','bottom'])
 for(const orient of ['white','black'])
 for(const variant of ['standard','chess960'])
 for(const automove of [true,false])
 for(const ended of [true,false])
 for(const threshold of [10,60])
 for(const divisor of [1,2,4,10]){
  h.run(`resetEngine();prefs.engineType=${JSON.stringify(engine)};prefs.side=${JSON.stringify(side)};
   prefs.automove=${automove};prefs.halveAtTen=true;prefs.clockBoostThreshold=${threshold};
   prefs.clockBoostDivisor=${divisor};prefs.think=8000;state.tabUrl='https://lichess.org/abc';
   state.gameFinished=${ended};state.chess960=${variant==='chess960'};`);
  const s={fen,orientation:orient,clockTop:'1:00',clockBottom:'0:08'};
  h.run(`clockModeForSnapshot(${JSON.stringify(s)},3,'https://lichess.org');`);
  let chosen=side;
  if(side==='bottom')chosen=orient;
  if(side==='top')chosen=orient==='white'?'black':'white';
  if(side==='both')chosen='white';
  const bottom=chosen===orient;
  const expected=!ended&&(bottom||threshold===60);
  assert.equal(h.run('state.clockRapid'),expected,`${engine} ${side} ${orient} ${variant} ${automove} ${ended} ${threshold} ${divisor}`);
  assert.equal(h.run('state.effectiveThinkMs'),expected?(bottom?Math.min(Math.floor(8000/divisor),4000):Math.floor(8000/divisor)):8000);
  count++;
 }
 assert.equal(count,1920);
});
test('clock boost resets on puzzle identity transition at same URL',()=>{
 const h=harness();
 h.run(`prefs.halveAtTen=true;prefs.side='white';state.tabUrl='https://lichess.org/training';
  state.tabId=3;activePuzzleIdentity='id:puzzleA';state.fen=${JSON.stringify(fen)};`);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:05'))},3,'https://lichess.org');`);
 assert.equal(h.run('state.clockRapid'),true);
 const transitioned=h.run(`handlePuzzleTransition({puzzleIdentity:'id:puzzleB',gameFinished:false,placement:${JSON.stringify(fen.split(' ')[0])}},3,'/training')`);
 assert.equal(transitioned,true);
 assert.equal(h.run('state.clockRapid'),false);
 assert.equal(h.run('clockRapidGameKey'),'');
});
test('legacy timing defaults, out-of-range limits, and disabled control work together',()=>{
 const h=harness();
 const result=h.run('normalizeSettings({halveAtTen:true,clockBoostDivisor:12,clockBoostThreshold:-9})');
 assert.equal(result.clockBoostDivisor,10);assert.equal(result.clockBoostThreshold,1);
 for(const [divisor,expected] of [[1,8000],[2,4000],[4,2000],[10,800]]){
  assert.equal(h.run(`ChessClockRules.budget(8000,true,${divisor})`),expected);
  assert.equal(h.run(`ChessClockRules.delay(6,true,${divisor})`),6/divisor);
 }
 h.run(`prefs.halveAtTen=false;prefs.clockBoostThreshold=600;prefs.clockBoostDivisor=10;
   prefs.think=8000;state.tabUrl='https://lichess.org/abc';`);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:01'))},3,'https://lichess.org')`);
 assert.equal(h.run('state.effectiveThinkMs'),8000);
});
