'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
async function harness(options={}){
 let handler;let storage=options.storage||{};const calls=[],timers=[];
 const browser={runtime:{onMessage:{addListener:f=>handler=f},getURL:x=>x,sendNativeMessage:async()=>({ok:true})},storage:{local:{get:async()=>options.read?options.read.promise:storage,set:async x=>{storage=JSON.parse(JSON.stringify({...storage,...x}));}}},tabs:{query:async()=>[],get:async id=>({id,url:'https://game.example/A'}),update:async()=>{},onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},scripting:{executeScript:async o=>{calls.push(o.args?.[1]);return [{result:{ok:true}}];}},alarms:{create(){},onAlarm:{addListener(){}}}};
 if(options.android){browser.runtime.getPlatformInfo=async()=>({os:'android'});delete browser.runtime.sendNativeMessage;browser.windows={getLastFocused:()=>{throw Error('desktop windows API used');}};}
 const ctx=vm.createContext({browser,console,URL,Date,Promise,setTimeout:(f,ms)=>{timers.push({f,ms});return timers.length;},clearTimeout(){},setInterval(){},Worker:class{terminate(){}postMessage(){}}});
 for(const f of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension',f),'utf8'),ctx);
 const run=x=>vm.runInContext(x,ctx);if(!options.read){for(let i=0;i<12;i++)await Promise.resolve();}
 // Isolate post-game execution from the unrelated polling timer; run real message/settings logic.
 run('poll=async()=>{}');
 const update=(patch,keys=Object.keys(patch))=>handler({type:'UPDATE',prefs:patch,changedKeys:keys},{});
 const arm=()=>run("state.tabId=7;activeGameKey='7|https://game.example|/A';endCandidate='7|https://game.example|/A|white';endSeenAt=Date.now()-1000;endHandled='';");
 const finish=()=>run("checkPostGame(7,'https://game.example',{result:'white',gameKey:'/A'})");
 return {browser,run,update,arm,finish,calls,timers,handler,get storage(){return storage;}};
}
test('stale popup cannot restore capped Auto New Game when only limiter is disabled',async()=>{
 const h=await harness();await h.update({autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:1});h.arm();await h.finish();
 assert.equal(h.run('prefs.autoNewGame'),false);
 await h.update({autoNewGame:true,autoNewGameLimitEnabled:false},['autoNewGameLimitEnabled']);
 assert.equal(h.run('prefs.autoNewGame'),false);assert.equal(h.run('autoNewGameCount'),0);
});
test('turning off Auto New Game during the GG wait cancels queued continuation',async()=>{
 const h=await harness();await h.update({side:'black',ggOnLoss:true,autoNewGame:true});h.arm();const p=h.finish();
 for(let i=0;i<6;i++)await Promise.resolve();assert.deepEqual(h.calls,['gg']);
 await h.update({autoNewGame:false});const wait=h.timers.find(t=>t.ms===120);assert.ok(wait);wait.f();await p;
 assert.deepEqual(h.calls,['gg']);
});
test('old continuation result cannot consume a newly enabled quota',async()=>{
 const h=await harness();await h.update({autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:1});h.arm();
 const pending=deferred();h.browser.scripting.executeScript=()=>pending.promise;const p=h.finish();
 await h.update({autoNewGameLimitEnabled:false});await h.update({autoNewGameLimitEnabled:true});
 pending.resolve([{result:{ok:true}}]);await p;
 assert.equal(h.run('autoNewGameCount'),0);assert.equal(h.run('prefs.autoNewGame'),true);
});
test('old post-game completion cannot modify a newly tracked game',async()=>{
 const h=await harness();await h.update({autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:1});h.arm();
 const pending=deferred();h.browser.scripting.executeScript=()=>pending.promise;const p=h.finish();
 h.run('resetEngine();state.tabId=8');pending.resolve([{result:{ok:true}}]);await p;
 assert.equal(h.run('autoNewGameCount'),0);assert.equal(h.run('prefs.autoNewGame'),true);
 assert.equal(h.run('postGameDoneActions.size'),0);
});
test('GET waits for stored disabled settings on cold background startup',async()=>{
 const read=deferred(),h=await harness({read});let done=false;const response=h.handler({type:'GET'},{}).then(x=>{done=true;return x;});
 for(let i=0;i<6;i++)await Promise.resolve();assert.equal(done,false);
 read.resolve({prefs:{enabled:false,autoNewGame:false}});assert.equal((await response).prefs.enabled,false);
});
test('automatic move canceled while preflight snapshot awaits after Automove disabled',async()=>{
 const h=await harness();h.run("state.tabId=7;prefs.enabled=true;prefs.automove=true;state.fen='R7/8/8/8/8/8/4K3/7k w - - 0 1'");
 const scan=deferred();h.browser.scripting.executeScript=()=>scan.promise;
 const p=h.run("commit(7,state.fen,'e2e3',true)");for(let i=0;i<8;i++)await Promise.resolve();
 await h.update({automove:false});
 scan.resolve([{result:{fen:'R7/8/8/8/8/8/4K3/7k w - - 0 1',placement:'R7/8/8/8/8/8/4K3/7k'}}]);
 // No injected move is allowed after the pending board inspection returns.
 h.browser.scripting.executeScript=async()=>{throw Error('UNEXPECTED MOVE INJECTION');};
 const r=await p;assert.equal(r.ok,false);assert.match(r.error,/canceled/i);
});

test('Android restores native-engine settings to bundled Patricia and reports unsupported helper',async()=>{
 const h=await harness({android:true,storage:{prefs:{enabled:false,engineType:'custom',enginePath:'C:/Chess/engine.exe'}}});
 assert.equal(h.run('prefs.engineType'),'patricia');assert.equal(h.run('state.platform'),'android');
 const r=await h.handler({type:'TEST_NATIVE'},{});assert.equal(r.ok,false);assert.match(r.state.nativeStatus,/desktop Firefox/);
 await assert.rejects(h.run('nativeAnalysis({})'),/desktop Firefox/);
 await h.update({engineType:'custom'});assert.equal(h.run('prefs.engineType'),'patricia');
});
test('Android selects active tab without windows and skips desktop discard protection',async()=>{
 const h=await harness({android:true});let query;
 h.browser.tabs.query=async q=>{query=q;return [{id:42}];};
 h.browser.tabs.update=async()=>{throw Error('desktop discard API used');};
 const t=await h.run('getFocusedGameTab()');assert.equal(t.id,42);assert.equal(query.currentWindow,true);assert.equal(query.lastFocusedWindow,undefined);
 await h.run('protectGameTab(42)');assert.equal(h.run('state.tabProtected'),false);
});
test('desktop retains Custom UCI and native helper functionality',async()=>{
 const h=await harness();await h.update({engineType:'custom'});assert.equal(h.run('prefs.engineType'),'custom');
 assert.equal((await h.handler({type:'TEST_NATIVE'},{})).ok,true);
});
test('Android startup restores disabled limiter without reactivating Auto New Game',async()=>{
 const h=await harness({android:true,storage:{prefs:{autoNewGame:false,autoNewGameLimitEnabled:false},autoNewGameCount:5}});
 assert.equal(h.run('autoNewGameCount'),0);assert.equal(h.run('prefs.autoNewGame'),false);
});
test('visible board resume triggers a coalesced rescan; hidden page does not',()=>{
 const listeners={},timers=[],messages=[];
 const document={hidden:false,documentElement:{},querySelector:()=>({}),querySelectorAll:()=>[],addEventListener:(name,fn)=>listeners[name]=fn};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../extension/board-watch.js'),'utf8'),{window:{addEventListener(){}},document,Date,MutationObserver:class{observe(){}},setTimeout:fn=>{timers.push(fn);return timers.length;},browser:{runtime:{sendMessage:async m=>messages.push(m)}}});
 document.hidden=true;listeners.visibilitychange();assert.equal(timers.length,0);
 document.hidden=false;listeners.visibilitychange();listeners.visibilitychange();assert.equal(timers.length,1);timers[0]();assert.equal(messages[0].type,'BOARD_CHANGED');
});
test('popup limit status does not erase an unsent manual reactivation',()=>{
 const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,{type:'checkbox',checked:false,value:'',style:{},addEventListener(){},setAttribute(){}});return elements.get(id);};
 const ctx=vm.createContext({document:{getElementById:el},browser:{runtime:{getManifest:()=>({version:'test'}),sendMessage:()=>new Promise(()=>{})}},setInterval(){},setTimeout(){},clearTimeout(){},console,URL});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../extension/popup.js'),'utf8'),ctx);
 el('autoNewGame').checked=true;
 vm.runInContext("pendingKeys.add('autoNewGame');displayState({autoNewGameLimitReached:true})",ctx);
 assert.equal(el('autoNewGame').checked,true);
 vm.runInContext("pendingKeys.clear();displayState({autoNewGameLimitReached:true})",ctx);
 assert.equal(el('autoNewGame').checked,false);
});
test('successful continuation still consumes quota when its own navigation resets the board',async()=>{
 const h=await harness();await h.update({autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:1});h.arm();
 const pending=deferred();h.browser.scripting.executeScript=()=>pending.promise;const p=h.finish();
 h.run('resetEngine()'); // tabs.onUpdated may fire before executeScript resolves.
 pending.resolve([{result:{ok:true,mode:'new-game'}}]);await p;
 assert.equal(h.run('autoNewGameCount'),1);assert.equal(h.run('prefs.autoNewGame'),false);
 assert.equal(h.run('postGameDoneActions.size'),0,'old completion must not mark the new game handled');
});
