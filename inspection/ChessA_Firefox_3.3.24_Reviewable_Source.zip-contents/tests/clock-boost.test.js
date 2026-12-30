'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../extension');
const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function harness(){
 const timers=[];
 const browser={
  runtime:{onMessage:{addListener(){}},getURL:p=>p},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async()=>({id:3,url:'https://test.invalid/game/ABC',autoDiscardable:false}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:2})},
  alarms:{create(){},onAlarm:{addListener(){}}}
 };
 const ctx=vm.createContext({browser,Date,URL,console,Math,Worker:class{},
  setTimeout:(fn,ms)=>{const t={fn,ms};timers.push(t);return t;},clearTimeout:()=>{},setInterval:()=>0});
 for(const f of ['move-check.js','clock-rules.js','background.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),ctx);
 return {run:s=>vm.runInContext(s,ctx),timers};
}
test('clock text handles Lichess seconds, tenths, minutes and rejects ambiguous values',()=>{
 const h=harness();
 for(const [s,v] of [['0:10',10],['0:09.9',9.9],['0:10.0',10],['00:09,5',9.5],['1:00',60],['00:01:02',62],['  0:09.9 ',9.9]])
  assert.equal(h.run('ChessClockRules.parse('+JSON.stringify(s)+')'),v,s);
 for(const s of ['--:--','10', '59:80','1:80.0','0:10.123','',null])assert.equal(h.run('ChessClockRules.parse('+JSON.stringify(s)+')'),null);
});
test('white bottom and black bottom orientation resolve physical clock correctly',()=>{
 const h=harness();
 for(const [orientation,side,expected] of [
  ['white','white',8.4],['white','black',32],['white','bottom',8.4],['white','top',32],
  ['black','white',32],['black','black',8.4],['black','bottom',8.4],['black','top',32],
  ['black','both',32]]){
  h.run(`var snap={orientation:${JSON.stringify(orientation)},clockTop:'0:32',clockBottom:'0:08.4'}`);
  assert.equal(h.run('ChessClockRules.selectedSeconds(snap,'+JSON.stringify(side)+','+JSON.stringify(fen)+')'),expected);
 }
});
test('critical clock latches across increments and resets after game identity changes',()=>{
 const h=harness();
 h.run(`prefs.halveAtTen=true;prefs.think=1800;prefs.side='white';state.tabUrl='https://test.invalid/game/ABC';`);
 const snap=(time)=>JSON.stringify({fen,orientation:'white',clockTop:'1:30',clockBottom:time});
 h.run(`clockModeForSnapshot(${snap('0:12')},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),false);assert.equal(h.run('state.effectiveThinkMs'),1800);
 h.run(`clockModeForSnapshot(${snap('0:10')},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),true);assert.equal(h.run('state.effectiveThinkMs'),900);
 h.run(`clockModeForSnapshot(${snap('0:12')},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),true,'increment should not remove critical-clock mode');
 h.run(`state.tabUrl='https://test.invalid/game/XYZ';clockModeForSnapshot(${snap('2:10')},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),false);
});
test('critical clock halves analysis and independent randomized delay',()=>{
 const h=harness();
 h.run(`prefs.halveAtTen=true;prefs.think=6000;prefs.delayFrom=2;prefs.delayTo=4;prefs.side='white';state.tabUrl='https://test.invalid/game/ABC';state.tabId=3;seq=6;state.fen=${JSON.stringify(fen)};analysisStartedAt=1000;`);
 h.run(`clockModeForSnapshot({fen:${JSON.stringify(fen)},orientation:'white',clockTop:'0:45',clockBottom:'0:09.9'},3,'https://test.invalid')`);
 assert.equal(h.run('state.effectiveThinkMs'),3000);
 const x=h.run('postAnalysisSchedule(1000,effectiveThinkForPosition,ChessClockRules.delay(prefs.delayFrom,clockRapidActive),ChessClockRules.delay(prefs.delayTo,clockRapidActive),1500,()=>0.5)');
 // Effective think for the position is copied when analysis actually starts.
 h.run('effectiveThinkForPosition=state.effectiveThinkMs');
 const y=h.run('postAnalysisSchedule(1000,effectiveThinkForPosition,ChessClockRules.delay(prefs.delayFrom,clockRapidActive),ChessClockRules.delay(prefs.delayTo,clockRapidActive),1500,()=>0.5)');
 assert.equal(y.analysisRemaining,2500);
 assert.equal(y.extraDelay,1500);
 assert.equal(y.wait,4000);
});
test('Patricia slider includes 21, restores saved level 21 and removes bottom disclaimer',()=>{
 const html=fs.readFileSync(path.join(root,'popup.html'),'utf8');
 const js=fs.readFileSync(path.join(root,'popup.js'),'utf8');
 assert.match(html,/id="skill" min="1" max="21"/);
 assert.match(html,/id="halveAtTen"/);
 assert.doesNotMatch(html,/class="disclaimer"|Custom UCI requires a/i);
 assert.match(js,/\$\('engineType'\)\.value=p\.engineType/);
 assert.match(js,/\$\('skill'\)\.max=\$\('engineType'\)\.value==='patricia'\?'21':'20'/);
 const m=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
 assert(m.background.scripts.indexOf('clock-rules.js')<m.background.scripts.indexOf('background.js'));
});
test('missing clocks do not activate threshold and disabled option does not change times',()=>{
 const h=harness();h.run(`prefs.think=1000;prefs.side='white';prefs.halveAtTen=true;state.tabUrl='https://test.invalid/game/ABC';`);
 h.run(`clockModeForSnapshot({fen:${JSON.stringify(fen)},orientation:'white',clockTop:'',clockBottom:''},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),false);
 h.run('prefs.halveAtTen=false;');
 h.run(`clockModeForSnapshot({fen:${JSON.stringify(fen)},orientation:'white',clockTop:'0:45',clockBottom:'0:05'},3,'https://test.invalid')`);
 assert.equal(h.run('state.effectiveThinkMs'),1000);
});
test('clock mode does not add a second per-poll post-game scripting call',async()=>{
 const h=harness();
 h.run('prefs.halveAtTen=true;prefs.autoNewGame=false;prefs.ggOnLoss=false;prefs.wpOnWin=false;');
 assert.equal(await h.run("checkPostGame(3,'https://test.invalid')"),false);
});

test('custom clock threshold activates at chosen time and remains latched across increments',()=>{
 const h=harness();
 h.run(`prefs.halveAtTen=true;prefs.clockBoostThreshold=45;prefs.clockBoostDivisor=3;prefs.think=6000;prefs.side='white';state.tabUrl='https://test.invalid/game/ABC';`);
 const snap=time=>JSON.stringify({fen,orientation:'white',clockTop:'3:00',clockBottom:time});
 h.run(`clockModeForSnapshot(${snap('0:46')},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),false);
 assert.equal(h.run('state.effectiveThinkMs'),6000);
 h.run(`clockModeForSnapshot(${snap('0:45')},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),true);
 assert.equal(h.run('state.effectiveThinkMs'),2000);
 h.run(`clockModeForSnapshot(${snap('0:46')},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),true,'time increment must not undo activation');
 h.run(`state.tabUrl='https://test.invalid/game/XYZ';clockModeForSnapshot(${snap('2:00')},3,'https://test.invalid')`);
 assert.equal(h.run('state.clockRapid'),false,'next game must start with the speed-up off');
});

test('custom divisor divides both analysis budget and independent random wait',()=>{
 const h=harness();
 h.run(`prefs.halveAtTen=true;prefs.clockBoostThreshold=60;prefs.clockBoostDivisor=4;
  prefs.think=8000;prefs.delayFrom=4;prefs.delayTo=8;prefs.side='white';
  state.tabUrl='https://test.invalid/game/ABC';state.tabId=3;state.fen=${JSON.stringify(fen)};analysisStartedAt=1000;seq=1;`);
 h.run(`clockModeForSnapshot({fen:${JSON.stringify(fen)},orientation:'white',clockTop:'8:00',clockBottom:'0:30'},3,'https://test.invalid')`);
 assert.equal(h.run('state.effectiveThinkMs'),2000);
 h.run('effectiveThinkForPosition=state.effectiveThinkMs');
 const times=h.run('postAnalysisSchedule(1000,effectiveThinkForPosition,ChessClockRules.delay(prefs.delayFrom,clockRapidActive,prefs.clockBoostDivisor),ChessClockRules.delay(prefs.delayTo,clockRapidActive,prefs.clockBoostDivisor),1500,()=>0.5)');
 assert.equal(times.analysisRemaining,1500);
 assert.equal(times.extraDelay,1500);
 assert.equal(times.wait,3000);
 // Scheduling the actual pending move must respect the same values.
 h.run('prefs.delayFrom=6;prefs.delayTo=6');
 h.run(`scheduleAutoMove(3,${JSON.stringify(fen)},'e2e4')`);
 assert.ok(h.timers.at(-1).ms>=1490,'10ms tolerance for Date.now() between scheduling calls');
});

test('previous saved settings retain 10 seconds / 2x, new settings clamp safely',()=>{
 const h=harness();
 const old=h.run('normalizeSettings({halveAtTen:true})');
 assert.equal(old.clockBoostThreshold,10);
 assert.equal(old.clockBoostDivisor,2);
 let prefs=h.run('normalizeSettings({clockBoostThreshold:45.8,clockBoostDivisor:3.7})');
 assert.equal(prefs.clockBoostThreshold,46);assert.equal(prefs.clockBoostDivisor,4);
 prefs=h.run('normalizeSettings({clockBoostThreshold:-12,clockBoostDivisor:1000})');
 assert.equal(prefs.clockBoostThreshold,1);assert.equal(prefs.clockBoostDivisor,10);
 prefs=h.run('normalizeSettings({clockBoostThreshold:10000,clockBoostDivisor:-5})');
 assert.equal(prefs.clockBoostThreshold,600);assert.equal(prefs.clockBoostDivisor,1);
});

test('clock checkbox OFF leaves configured divisor and threshold inert even with 1 second left',()=>{
 const h=harness();
 h.run(`prefs.halveAtTen=false;prefs.clockBoostThreshold=300;prefs.clockBoostDivisor=10;prefs.think=10000;prefs.side='white';state.tabUrl='https://test.invalid/game/ABC';`);
 h.run(`clockModeForSnapshot({fen:${JSON.stringify(fen)},orientation:'white',clockTop:'2:00',clockBottom:'0:01'},3,'https://test.invalid')`);
 assert.equal(h.run('state.effectiveThinkMs'),10000);
 assert.equal(h.run('state.clockRapid'),false);
 assert.equal(h.run('ChessClockRules.delay(8,clockRapidActive,prefs.clockBoostDivisor)'),8);
});

test('both sliders are under the clock toggle and popup binds input, output and settings',()=>{
 const html=fs.readFileSync(path.join(root,'popup.html'),'utf8');
 const popup=fs.readFileSync(path.join(root,'popup.js'),'utf8');
 assert.match(html,/id="halveAtTen"[\s\S]*id="clockBoostThreshold"[\s\S]*id="clockBoostDivisor"/);
 for(const name of ['clockBoostThreshold','clockBoostDivisor']){
  assert.match(popup,new RegExp("'"+name+"'"));
  assert.match(html,new RegExp('id="'+name+'Value"'));
 }
 assert.match(popup,/el\.addEventListener\('input',showValues\)/);
 assert.match(popup,/el\.addEventListener\('change',saveChange\)/);
 assert.match(popup,/\$\(key\)\.disabled=!speedUp/);
});
