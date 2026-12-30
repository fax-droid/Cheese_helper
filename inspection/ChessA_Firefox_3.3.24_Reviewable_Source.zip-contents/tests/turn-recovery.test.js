'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'../extension/background.js'),'utf8');
const start=code.indexOf('function recoverConfirmedPosition(');
const end=code.indexOf('\nasync function poll(){',start);
assert(start>=0&&end>start);
const helper=code.slice(start,end);
const fen='rkrbbnnq/pppppppp/8/8/4P3/8/PPPP1PPP/RKRBBNNQ b CAca e3 0 1';
const placement=fen.split(' ')[0];
function recover(snapshot,opts={}){
 const context={state:{fen:opts.fen===undefined?fen:opts.fen,gameFinished:!!opts.finished}};
 const run=vm.runInNewContext(helper+'\nrecoverConfirmedPosition(snap,path)',{...context,snap:snapshot,path:opts.path||'/round/one'});
 return run;
}
test('restores side to move and original FEN after a brief same-board DOM remount',()=>{
 const snap={fen:'',placement,postGameKey:'/round/one',error:'Cannot determine side to move'};
 assert.equal(recover(snap),true);
 assert.equal(snap.fen,fen);
 assert.equal(snap.confidence,'recovered');
 assert.equal(snap.turnSource,'previous confirmed position');
});
test('never guesses side to move after a different board position',()=>{
 const snap={fen:'',placement:placement.replace('4P3','8'),postGameKey:'/round/one'};
 assert.equal(recover(snap),false);assert.equal(snap.fen,'');
});
test('never reuses a previous game position in another round',()=>{
 const snap={fen:'',placement,postGameKey:'/round/two'};
 assert.equal(recover(snap),false);assert.equal(snap.fen,'');
});
test('terminal boards and blank cache are not recovered',()=>{
 const snap={fen:'',placement,postGameKey:'/round/one'};
 assert.equal(recover(snap,{finished:true}),false);
 assert.equal(recover(snap,{fen:''}),false);
});
test('existing exact FEN is never overwritten by stale cache',()=>{
 const exact=placement+' w - - 0 4';const snap={fen:exact,placement,postGameKey:'/round/one'};
 assert.equal(recover(snap),false);assert.equal(snap.fen,exact);
});
test('late snapshot from an older tab cannot overwrite the newly tracked game',async()=>{
 let release;
 const deferred=new Promise(resolve=>{release=resolve;});
 const browser={
  runtime:{onMessage:{addListener(){}},getURL:p=>p,connectNative:null,sendNativeMessage:async()=>({})},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async id=>({id,url:'https://lichess.org/round/one',discarded:false,autoDiscardable:false}),
   query:async()=>[],update:async()=>{},onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}},
  scripting:{executeScript:async()=>[{result:{}}]}
 };
 const context=vm.createContext({browser,console,URL,Math,Date,Promise,Number,String,Error,
  Worker:class{terminate(){}postMessage(){}},setInterval:()=>0,setTimeout,clearTimeout});
 const ext=path.join(__dirname,'../extension');
 for(const file of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])
  vm.runInContext(fs.readFileSync(path.join(ext,file),'utf8'),context,{filename:file});
 vm.runInContext(`state.tabId=1;state.tabUrl='https://lichess.org/round/one';
  autoSelectTab=async()=>true;snapshot=async()=>await deferredSnapshot;`,context);
 context.deferredSnapshot=deferred;
 const pending=vm.runInContext('poll()',context);
 // Allow the awaiting tab read and snapshot injection to begin.
 await new Promise(resolve=>setImmediate(resolve));
 vm.runInContext(`state.tabId=2;state.tabUrl='https://lichess.org/round/two'`,context);
 release({fen,placement,confidence:'exact',postGameKey:'/round/one',orientation:'white',variant:'chess960'});
 await pending;
 assert.equal(vm.runInContext('state.tabId',context),2);
 assert.equal(vm.runInContext('state.fen',context),'');
});
