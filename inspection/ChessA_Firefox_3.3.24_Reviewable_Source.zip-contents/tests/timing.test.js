'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const base=path.join(__dirname,'../extension');
function harness(){
 const timers=[],cleared=[];
 let onMessage;
 const browser={
  runtime:{getURL:p=>p,onMessage:{addListener:fn=>onMessage=fn}},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async()=>({id:12,url:'https://example.test/game'}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},
  alarms:{create(){},onAlarm:{addListener(){}}}
 };
 const fakeNow={value:2000};
 class Clock extends Date{static now(){return fakeNow.value;}}
 const context=vm.createContext({browser,Date:Clock,console,URL,Math,Worker:class{},
  setTimeout:(fn,ms)=>{const t={fn,ms};timers.push(t);return t;},
  clearTimeout:t=>{cleared.push(t);},setInterval:()=>0});
 vm.runInContext(fs.readFileSync(path.join(base,'move-check.js'),'utf8')+'\n'+fs.readFileSync(path.join(base,'clock-rules.js'),'utf8')+'\n'+fs.readFileSync(path.join(base,'background.js'),'utf8'),context);
 return {run:code=>vm.runInContext(code,context),timers,cleared,now:fakeNow,onMessage};
}
test('analysis budget and extra randomized wait are additive, not overlapping',()=>{
 const a=harness();
 assert.equal(a.run('analysisRemainingMs(1000,2000,1500)'),1500);
 assert.equal(a.run('analysisRemainingMs(1000,2000,4000)'),0);
 const result=a.run('postAnalysisSchedule(1000,2000,1.5,3.5,1500,()=>0.5)');
 assert.equal(result.analysisRemaining,1500);
 assert.equal(result.extraDelay,2500);
 assert.equal(result.wait,4000);
});
test('slow searches never consume the additional random waiting time',()=>{
 const a=harness();
 const result=a.run('postAnalysisSchedule(1000,1800,3,3,4800,()=>0.5)');
 assert.equal(result.analysisRemaining,0);
 assert.equal(result.extraDelay,3000);
 assert.equal(result.wait,3000);
});
test('finished result waits remaining fixed phase PLUS new random delay',()=>{
 const a=harness();
 a.run("prefs.automove=true;prefs.enabled=true;prefs.side='white';prefs.think=2000;prefs.delayFrom=1.5;prefs.delayTo=1.5;analysisStartedAt=1000;seq=11;state.tabId=12;lastFen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';state.fen=lastFen;");
 a.run("receiveEngineResult({id:11,move:'e2e4',depth:1,requestedDepth:1,skill:1,nodes:20});");
 assert.equal(a.timers.at(-1).ms,2500); // elapsed 1000 of 2000 + added 1500
 assert.match(a.run('state.live'),/extra wait 1\.5 s/);
});
test('manual strength and thinking time are independently passed to UCI',()=>{
 const a=harness();
 const data=a.run("normalizeSettings({think:6250,delayFrom:15,delayTo:19,engineType:'custom',skill:2})");
 assert.equal(data.think,6250);assert.equal(data.delayFrom,15);assert.equal(data.delayTo,19);assert.equal(data.skill,2);
});
test('popup labels random move delay separately from analysis time',()=>{
 const popup=fs.readFileSync(path.join(base,'popup.html'),'utf8');
 assert.match(popup,/Random move delay \(seconds\)/);
 assert.match(popup,/Analysis time/);
 assert.match(popup,/Reduce analysis time and random move delay when the selected clock runs low/);
 assert.doesNotMatch(popup,/Total time includes analysis/);
});
