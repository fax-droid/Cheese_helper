'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'../extension');
const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function harness(){
 let now=2000;
 const timers=[];
 const browser={runtime:{onMessage:{addListener(){}},getURL:p=>p},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async()=>({id:3,url:'https://lichess.org/abc123'}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:2})},alarms:{create(){},onAlarm:{addListener(){}}}};
 class DateClock extends Date{static now(){return now;}}
 const context=vm.createContext({browser,Date:DateClock,URL,console,Math,Worker:class{},
  setTimeout:(fn,ms)=>{const t={fn,ms,cancelled:false};timers.push(t);return t;},
  clearTimeout:t=>{if(t)t.cancelled=true;},setInterval:()=>0});
 for(const f of ['move-check.js','clock-rules.js','background.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),context);
 return {run:code=>vm.runInContext(code,context),timers,advance:ms=>now+=ms};
}
const snap=seconds=>({fen,orientation:'white',clockTop:'2:00',clockBottom:seconds});
test('red Lichess clock format (tenths) is still parsed and the active side remains identifiable',()=>{
 const h=harness();
 for(const [txt,seconds] of [['00:09.8',9.8],['00:00.9',0.9],['00:09',9],['01:05',65],['00:09.99',9.99]])
  assert.equal(h.run(`ChessClockRules.parse(${JSON.stringify(txt)})`),seconds);
 assert.equal(h.run(`ChessClockRules.selectedSeconds(${JSON.stringify(snap('00:09.8'))},'white',${JSON.stringify(fen)})`),9.8);
});
test('red clock with enabled boost caps only otherwise unsafe search durations',()=>{
 const h=harness();
 h.run(`prefs.halveAtTen=true;prefs.clockBoostThreshold=20;prefs.clockBoostDivisor=1;prefs.think=16000;prefs.side='white';state.tabUrl='https://lichess.org/abc123'`);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:30'))},3,'https://lichess.org')`);
 assert.equal(h.run('state.effectiveThinkMs'),16000);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('00:09.8'))},3,'https://lichess.org')`);
 assert.equal(h.run('state.clockRapid'),true);
 assert.equal(h.run('state.effectiveThinkMs'),4900);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('00:00.8'))},3,'https://lichess.org')`);
 assert.equal(h.run('state.effectiveThinkMs'),400);
});
test('emergency redraw moves an existing wait earlier as the clock approaches zero without duplicate submissions',async()=>{
 const h=harness();
 h.run(`prefs.enabled=true;prefs.automove=true;prefs.halveAtTen=true;
  prefs.clockBoostThreshold=30;prefs.clockBoostDivisor=1;prefs.think=20000;
  prefs.delayFrom=12;prefs.delayTo=12;prefs.side='white';
  state.tabId=3;state.tabUrl='https://lichess.org/abc123';
  state.fen=${JSON.stringify(fen)};state.suggestion='e2e4';analysisStartedAt=1000;seq=4;`);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('0:28'))},3,'https://lichess.org')`);
 h.run(`scheduleAutoMove(3,${JSON.stringify(fen)},'e2e4')`);
 const first=h.timers.at(-1);
 assert.equal(first.ms,31000,'outside last 20s, normal chosen times are retained');
 h.advance(1200);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('00:09.9'))},3,'https://lichess.org')`);
 const second=h.timers.at(-1);
 assert.notEqual(second,first);
 assert.equal(first.cancelled,true);
 assert.equal(second.ms,4950);
 h.advance(1000);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('00:02.0'))},3,'https://lichess.org')`);
 const third=h.timers.at(-1);
 assert.notEqual(third,second);
 assert.equal(second.cancelled,true);
 assert.equal(third.ms,1000);
 h.run('globalThis.sends=[];tryAutoMove=async (...args)=>{globalThis.sends.push(args)};');
 await third.fn();
 assert.equal(h.run('sends.length'),1);
 assert.equal(h.run('sends[0][2]'),'e2e4');
 assert.equal(h.run('waitingPlan'),null);
});
test('emergency override never changes disabled user preference or unknown clock values',()=>{
 const h=harness();
 h.run(`prefs.halveAtTen=false;prefs.clockBoostThreshold=30;prefs.clockBoostDivisor=10;prefs.think=20000;prefs.side='white';state.tabUrl='https://lichess.org/abc123';`);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('00:02.0'))},3,'https://lichess.org')`);
 assert.equal(h.run('state.effectiveThinkMs'),20000);
 assert.equal(h.run('state.clockRapid'),false);
 assert.equal(h.run('clockEmergencyCapMs(20000,null,false)'),20000);
 assert.equal(h.run('clockEmergencyCapMs(20000,0,true)'),20000);
});

test('red clock alone does not stop a scheduled Automove when low-clock speed-up is off',async()=>{
 const h=harness();
 h.run(`prefs.enabled=true;prefs.automove=true;prefs.side='white';prefs.halveAtTen=false;
  prefs.think=1000;prefs.delayFrom=0;prefs.delayTo=0;
  state.tabId=3;state.tabUrl='https://lichess.org/abc123';
  state.fen=${JSON.stringify(fen)};state.suggestion='e2e4';
  analysisStartedAt=1000;seq=5;`);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('00:09.8'))},3,'https://lichess.org')`);
 assert.equal(h.run('state.clockRapid'),false);
 assert.equal(h.run('state.gameFinished'),false);
 h.run(`scheduleAutoMove(3,${JSON.stringify(fen)},'e2e4')`);
 const scheduled=h.timers.at(-1);
 assert.ok(scheduled&&!scheduled.cancelled,'move is still queued in the red-clock phase');
 h.run('globalThis.sends=[];tryAutoMove=async (...args)=>{globalThis.sends.push(args)};');
 await scheduled.fn();
 assert.equal(h.run('sends.length'),1);
 assert.equal(h.run('sends[0][2]'),'e2e4');
});

test('shortening an emergency wait never changes the move or its permission generation',()=>{
 const h=harness();
 h.run(`prefs.enabled=true;prefs.automove=true;prefs.halveAtTen=true;
  prefs.clockBoostThreshold=30;prefs.clockBoostDivisor=2;prefs.think=15000;
  prefs.delayFrom=10;prefs.delayTo=10;prefs.side='white';
  state.tabId=3;state.tabUrl='https://lichess.org/abc123';
  state.fen=${JSON.stringify(fen)};state.suggestion='e2e4';seq=7;movePermissionGeneration=11;
  analysisStartedAt=1000;`);
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('00:25'))},3,'https://lichess.org')`);
 h.run(`scheduleAutoMove(3,${JSON.stringify(fen)},'e2e4')`);
 const move=h.run('waitingPlan.move'),generation=h.run('waitingPlan.permissionGeneration'),random=h.run('waitingPlan.rawExtraDelayMs');
 h.run(`clockModeForSnapshot(${JSON.stringify(snap('00:09.8'))},3,'https://lichess.org')`);
 assert.equal(h.run('waitingPlan.move'),move);
 assert.equal(h.run('waitingPlan.permissionGeneration'),generation);
 assert.equal(h.run('waitingPlan.rawExtraDelayMs'),random);
 assert.equal(generation,11);
});
