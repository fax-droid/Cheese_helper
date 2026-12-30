'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const e=path.resolve(__dirname,'../extension');
const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
test('the real background polling path selects packaged Patricia for engine analysis',async()=>{
 const instances=[];let handler;
 class W{
  constructor(url){this.url=url;this.posts=[];instances.push(this);}
  postMessage(m){this.posts.push(m);}
  emit(line){this.onmessage({data:line});}
  terminate(){this.dead=true;}
 }
 const browser={
  runtime:{getURL:s=>'moz-extension://unit/'+s,onMessage:{addListener:f=>handler=f}},
  tabs:{get:async id=>({id,url:'https://example.org/game',discarded:false,autoDiscardable:false}),update:async()=>{},query:async()=>[{id:6,url:'https://example.org/game'}],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},
  scripting:{executeScript:async()=>[{result:{}}]},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  alarms:{create(){},onAlarm:{addListener(){}}}
 };
 const c=vm.createContext({browser,Worker:W,Date,URL,console,Math,Promise,setTimeout:()=>0,clearTimeout:()=>{},setInterval:()=>0});
 for(const f of ['move-check.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(e,f),'utf8'),c);
 const code=`prefs.engineType='patricia';prefs.automove=false;prefs.side='white';state.tabId=6;observedFen=${JSON.stringify(fen)};observedCount=4;observedAt=Date.now()-1000;snapshot=async()=>({fen:${JSON.stringify(fen)},orientation:'white',source:'test',bridge:'DOM',hidden:false});poll()`;
 await vm.runInContext(code,c);
 assert.equal(instances.length,2);
 assert.match(instances[0].url,/patricia-worker\.js$/);
 assert.equal(instances[0].posts[0],'uci');
 instances[0].emit('readyok');instances[1].emit('readyok');
 assert(instances[0].posts.includes('setoption name Skill_Level value 21'));
 assert(instances[1].posts.includes('setoption name Skill_Level value 20'));
 assert(instances[0].posts.some(x=>x==='position fen '+fen));
 instances[0].emit('info multipv 1 depth 5 score cp 43 nodes 2500 pv e2e4 e7e5');
 instances[0].emit('bestmove e2e4');
 assert.equal(vm.runInContext('state.bestMove',c),'e2e4');
 assert.equal(vm.runInContext('state.cp',c),43);
 assert.equal(vm.runInContext('state.engineName',c),'Patricia 5.1 (WASM)');
 assert.equal(vm.runInContext('state.suggestion',c),'','Wait for native-strength move.');
 instances[1].emit('info multipv 1 depth 4 score cp 10 nodes 2100 pv d2d4 d7d5');
 instances[1].emit('bestmove d2d4');
 assert.equal(vm.runInContext('state.suggestion',c),'d2d4');
 await vm.runInContext('prefs.skill=1;restartPatriciaMoveAtCurrentPosition();updatePlayedMove()',c);
 assert.equal(vm.runInContext('state.suggestion',c),'');
 assert.equal(instances.length,2,'slider change must reuse already loaded Patricia worker');
 assert(instances[1].posts.includes('setoption name Skill_Level value 1'));
 instances[1].emit('info multipv 1 depth 4 score cp -20 nodes 1200 pv g1f3');
 instances[1].emit('bestmove g1f3');
 assert.equal(vm.runInContext('state.suggestion',c),'g1f3');
 assert.equal(vm.runInContext('state.cp',c),43);
 assert.equal(instances.length,2);
});
