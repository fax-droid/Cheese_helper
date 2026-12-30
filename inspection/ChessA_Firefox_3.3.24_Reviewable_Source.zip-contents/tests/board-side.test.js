'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../extension');
function harness(){
 let nextTimer=0;const active=new Set();let cancels=0;
 const browser={
   storage:{local:{get:async()=>({}),set:async()=>{}}},
   tabs:{get:async()=>({id:8,url:'https://chess.example/play'}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
   windows:{getLastFocused:async()=>({id:1})},
   runtime:{getURL:x=>x,onMessage:{addListener(){}}},
   alarms:{create(){},onAlarm:{addListener(){}}}
 };
 const timers={setTimeout(fn,ms){const t={id:++nextTimer,fn,ms};active.add(t);return t;},clearTimeout(t){if(active.delete(t))cancels++;},setInterval(){return 0;}};
 const context=vm.createContext({browser,URL,Math,Date,console,...timers,Worker:class{terminate(){}}});
 vm.runInContext(fs.readFileSync(path.join(root,'move-check.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'clock-rules.js'),'utf8')+'\n'+fs.readFileSync(path.join(root,'background.js'),'utf8'),context);
 return {eval:js=>vm.runInContext(js,context),get cancels(){return cancels;},active};
}
const fenW='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const fenB='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1';
test('fixed-color and both choices keep their original behavior',()=>{
 const h=harness();
 assert.equal(h.eval('resolveSelectedSide("white",null)'),'white');
 assert.equal(h.eval('resolveSelectedSide("black",null)'),'black');
 assert.equal(h.eval('resolveSelectedSide("both",null)'),'both');
 h.eval('prefs.side="both"');assert.equal(h.eval(`sideMatches(${JSON.stringify(fenW)})`),true);
 assert.equal(h.eval(`sideMatches(${JSON.stringify(fenB)})`),true);
});
test('top/bottom map to the physical board edge for either orientation',()=>{
 const h=harness();
 for(const [mode,orientation,color] of [
  ['top','white','black'],['bottom','white','white'],
  ['top','black','white'],['bottom','black','black']]){
   assert.equal(h.eval(`resolveSelectedSide(${JSON.stringify(mode)},${JSON.stringify(orientation)})`),color);
   h.eval(`prefs.side=${JSON.stringify(mode)};state.boardOrientation=${JSON.stringify(orientation)};`);
   assert.equal(h.eval(`sideMatches(${JSON.stringify(color==='white'?fenW:fenB)})`),true);
   assert.equal(h.eval(`sideMatches(${JSON.stringify(color==='white'?fenB:fenW)})`),false);
 }
});
test('missing orientation cannot enable relative-side automatic moves',()=>{
 const h=harness();h.eval('prefs.side="top";state.boardOrientation=null');
 assert.equal(h.eval(`sideMatches(${JSON.stringify(fenW)})`),false);
 assert.equal(h.eval('resolveSelectedSide("bottom",null)'), '');
});
test('new side options persist through validation and unsupported choices are rejected',()=>{
 const h=harness();
 for(const side of ['top','bottom'])assert.equal(h.eval(`normalizeSettings({side:${JSON.stringify(side)}}).side`),side);
 assert.equal(h.eval('normalizeSettings({side:"unknown"}).side'),'black');
});
test('flip clears queued move and old analysis only when side is relative',()=>{
 const h=harness();
 h.eval('prefs.side="bottom";state.boardOrientation="white";state.fen='+JSON.stringify(fenW)+';lastFen='+JSON.stringify(fenW)+';lastCompleted='+JSON.stringify(fenW)+';state.suggestion="e2e4";waitingTimer=setTimeout(()=>{},5000);queued=true;state.thinking=true;');
 const initial=h.eval('seq');
 assert.equal(h.eval('updateBoardOrientation("black")'),true);
 assert.equal(h.eval('seq'),initial+1);
 assert.equal(h.eval('waitingTimer'),null);assert.equal(h.cancels,1);
 assert.equal(h.eval('state.suggestion'),'');assert.equal(h.eval('lastFen'),'');
 assert.equal(h.eval('state.resolvedSide'),'black');
 h.eval('prefs.side="white";state.suggestion="e2e4";waitingTimer=setTimeout(()=>{},5000);');
 assert.equal(h.eval('updateBoardOrientation("white")'),false);
 assert.equal(h.eval('state.suggestion'),'e2e4');assert.equal(h.eval('seq'),initial+1);
});
test('scheduled move checks the current physical engine side when the timer fires',async()=>{
 const h=harness();
 h.eval('prefs.side="top";prefs.enabled=true;prefs.automove=true;prefs.think=0;prefs.delayFrom=0;prefs.delayTo=0;state.boardOrientation="white";state.tabId=8;seq=9;');
 h.eval('scheduleAutoMove(8,'+JSON.stringify(fenB)+',"e7e5")');
 const timer=[...h.active].find(t=>t.ms===0);assert(timer);
 // Emulate a flip immediately before the timeout callback: stale move must not commit.
 h.eval('state.boardOrientation="black";');
 await timer.fn();
 assert.equal(h.eval('movePending'),false);
});
test('popup provides both new choices and updates the resolved label',()=>{
 const html=fs.readFileSync(path.join(root,'popup.html'),'utf8');
 const js=fs.readFileSync(path.join(root,'popup.js'),'utf8');
 const watch=fs.readFileSync(path.join(root,'board-watch.js'),'utf8');
 assert.match(html,/<option value="top">Top of board<\/option>/);
 assert.match(html,/<option value="bottom">Bottom of board<\/option>/);
 assert.match(html,/id="sideInfo"/);
 assert.match(js,/s\.resolvedSide/);
 assert.match(watch,/board\.closest\('\.cg-wrap'\)/);
 assert.match(watch,/observe\(wrapper/);
});
