'use strict';
const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const root=path.join(__dirname,'../extension');
const bg=fs.readFileSync(path.join(root,'background.js'),'utf8');
const injection=bg.slice(bg.indexOf('async function pressPostGameAction'),bg.indexOf('const MAX_ANALYSIS_DEPTH='));
const rules=require('../extension/postgame.js');
function page(pathname,controls,{dataId="id1",linkId=""}={}){
 const clicked=[];
 const nodes=controls.map(text=>({textContent:text,disabled:false,getAttribute:()=>null,getBoundingClientRect:()=>({width:200,height:30}),click(){clicked.push(text)}}));
 const board={getBoundingClientRect:()=>({left:0,top:0,width:800,height:800}),closest:()=>null,querySelectorAll:()=>[]};
 const doc={querySelector:sel=>sel==='cg-board'?board:sel.includes('.infos.puzzle a')?(linkId?{getAttribute:()=>'/training/'+linkId}:null):sel.includes('data-puzzle-id')?(dataId?{getAttribute:()=>dataId}:null):null,querySelectorAll:sel=>sel.startsWith('.puzzle__controls button')?nodes:[]};
 const env={document:doc,location:{origin:'https://lichess.org',pathname},Promise,setTimeout,clearTimeout};
 vm.createContext(env);vm.runInContext(injection+'\nthis.press=pressPostGameAction;',env);
 return {press:env.press,clicked};
}
test('puzzle result only requests next puzzle when Auto New Game enabled',()=>{
 assert.deepEqual(rules.decide('puzzle','both',{autoNewGame:true,ggOnLoss:true,wpOnWin:true}),['newgame']);
 assert.deepEqual(rules.decide('puzzle','white',{autoNewGame:false}),[]);
});
test('puzzle Continue button advances exactly once after completion',async()=>{
 const p=page('/training/abc',['Continue training','Show solution']);
 const res=await p.press('https://lichess.org','newgame','/training/abc|puzzle|id:id1','puzzle');
 assert.equal(res.ok,true);assert.equal(res.mode,'puzzle-continue');assert.deepEqual(p.clicked,['Continue training']);
});
test('puzzle buttons never trigger from analysis/other page or wrong path',async()=>{
 const p=page('/analysis/abc',['Continue training']);
 assert.equal((await p.press('https://lichess.org','newgame','/analysis/abc|puzzle|id:id1','puzzle')).ok,false);
 assert.deepEqual(p.clicked,[]);
 const q=page('/training/abc',['Show solution']);
 assert.equal((await q.press('https://lichess.org','newgame','/training/abc|puzzle|id:id1','puzzle')).ok,false);
 assert.equal((await q.press('https://lichess.org','newgame','/training/old|puzzle|id:id1','puzzle')).ok,false);
 assert.deepEqual(q.clicked,[]);
});
function harness(failuresBeforeSuccess=1){
 let calls=0;const delayed=[];
 const browser={runtime:{onMessage:{addListener(){}},getURL:p=>p,sendNativeMessage:async()=>({ok:true})},storage:{local:{get:async()=>({}),set:async()=>{}}},tabs:{query:async()=>[],get:async()=>({id:1,url:'https://lichess.org/training/a'}),onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}},scripting:{executeScript:async()=>[{result:{ok:true}}]}};
 const env={browser,console,Date,URL,Math,Number,String,Error,Promise,Worker:class{postMessage(){}terminate(){}},setInterval:()=>0,setTimeout(fn,delay){delayed.push({fn,delay});return delayed.length},clearTimeout(){}};
 vm.createContext(env);
 for(const f of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(root,f),'utf8'),env,{filename:f});
 const run=x=>vm.runInContext(x,env);
 const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
 run(`prefs.enabled=true;prefs.automove=true;prefs.side='white';state.tabId=1;state.fen=${JSON.stringify(fen)};state.suggestion='e2e4';state.boardOrientation='white';seq=10;`);
 env.commit=async()=>{calls++;return calls<=failuresBeforeSuccess?{ok:false,error:'Board interaction',retryable:true,attempts:[]}:{ok:true,method:'DOM click',attempts:[]}};
 return {env,run,fen,delayed,get calls(){return calls}};
}
test('failed automove schedules retry of identical move; successful retry clears failure',async()=>{
 const h=harness();await h.run(`tryAutoMove(1,${JSON.stringify(h.fen)},'e2e4',10,movePermissionGeneration,0)`);
 assert.equal(h.calls,1);assert.equal(h.delayed.length,1);
 assert.match(h.run('state.live'),/retry 1/i);
 h.delayed.shift().fn();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.calls,2);assert.match(h.run('state.live'),/Played e2e4/);
 assert.equal(h.delayed.length,0);
});
test('retry cancels on disabled automove or stale game ID; no phantom input',async()=>{
 const h=harness();await h.run(`tryAutoMove(1,${JSON.stringify(h.fen)},'e2e4',10,movePermissionGeneration,0)`);
 h.run('prefs.automove=false;movePermissionGeneration++');h.delayed.shift().fn();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(h.calls,1);
 const z=harness();await z.run(`tryAutoMove(1,${JSON.stringify(z.fen)},'e2e4',10,movePermissionGeneration,0)`);
 z.run('seq++;state.tabId=2');z.delayed.shift().fn();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(z.calls,1);
});

test('delayed puzzle Continue refuses to click after its board identity changes',async()=>{
 const p=page('/training/abc',['Continue training']);
 const r=await p.press('https://lichess.org','newgame','/training/abc|puzzle|board:different','puzzle');
 assert.equal(r.ok,false);assert.deepEqual(p.clicked,[]);
});
test('successful puzzle continuation consumes the same Auto New Game limit as a regular game',async()=>{
 const h=harness();await h.run('initialized');
 h.run("prefs.autoNewGame=true;prefs.autoNewGameLimitEnabled=true;prefs.autoNewGameLimit=1;state.tabId=1;activeGameKey='1|https://lichess.org|/training';endCandidate='1|https://lichess.org|/training|puzzle|id:id1|puzzle';endSeenAt=Date.now()-1000;");
 await h.run("checkPostGame(1,'https://lichess.org',{result:'puzzle',gameKey:'/training|puzzle|id:id1'})");
 assert.equal(h.run('autoNewGameCount'),1);assert.equal(h.run('prefs.autoNewGame'),false);
 assert.match(h.run('state.postGame'),/disabled at its limit/);
});

test('Lichess real puzzle-meta link provides a stable ID when no data-puzzle-id attribute exists',async()=>{
 const p=page('/training/abc',['Continue training'],{dataId:'',linkId:'a1b2C'});
 assert.equal((await p.press('https://lichess.org','newgame','/training/abc|puzzle|id:a1b2C','puzzle')).ok,true);
 assert.deepEqual(p.clicked,['Continue training']);
 const q=page('/training/abc',['Continue training'],{dataId:'',linkId:'d3e4F'});
 assert.equal((await q.press('https://lichess.org','newgame','/training/abc|puzzle|id:a1b2C','puzzle')).ok,false);
 assert.deepEqual(q.clicked,[]);
});

test('Automove is not limited to two attempts when repeated mouse interactions block input',async()=>{
 const h=harness(4);
 await h.run(`tryAutoMove(1,${JSON.stringify(h.fen)},'e2e4',10,movePermissionGeneration,0)`);
 for(let i=1;i<=4;i++){
   assert.equal(h.calls,i);assert.equal(h.delayed.length,1);
   h.delayed.shift().fn();await new Promise(resolve=>setImmediate(resolve));
 }
 assert.equal(h.calls,5);assert.equal(h.delayed.length,0);
 assert.match(h.run('state.live'),/Played e2e4/);
});
