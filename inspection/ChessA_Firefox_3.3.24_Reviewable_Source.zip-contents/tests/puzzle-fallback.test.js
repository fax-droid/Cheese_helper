'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../extension');
const bg=fs.readFileSync(path.join(root,'background.js'),'utf8');
const fallbackSrc=bg.slice(bg.indexOf('function pressPuzzleFallbackAction('),bg.indexOf('// Called only for explicitly enabled post-game options.'));
const pos='8/8/8/8/8/8/8/8';
const fen=pos+' w - - 0 1';
function page(opts={}){
 const path=opts.path||'/training/abcde';let pid=opts.id===undefined?'abcde':opts.id;
 let placement=opts.placement||pos;
 let view=opts.view!==false, next=opts.next!==false;
 const calls=[];
 const board={getBoundingClientRect:()=>({left:0,top:0,width:800,height:800}),closest:()=>null,querySelectorAll:()=>[]};
 const el=label=>({textContent:label,disabled:false,getBoundingClientRect:()=>({width:50,height:20}),getAttribute:()=>null,click(){calls.push(label);}});
 const document={querySelector(q){if(q==='cg-board')return board;if(q.includes('data-puzzle-id'))return pid?{getAttribute:()=>pid}:null;return null;},querySelectorAll(q){if(q.includes('.puzzle__controls button'))return [...(view?[el('View solution')]:[]),...(next?[el('Continue training')]:[])];return []}};
 const context={location:{origin:'https://lichess.org',pathname:path},document,Promise};
 vm.createContext(context);vm.runInContext(fallbackSrc+'\nthis.action=pressPuzzleFallbackAction;',context);
 const click=(step,key='id:abcde',initial=placement)=>context.action('https://lichess.org',path,key,step,initial);
 return {click,calls,setId(v){pid=v},setView(v){view=v},setNext(v){next=v},setPlacement(v){placement=v}};
}
test('fallback is opt-in, independent of Auto New Game, and wired in popup',()=>{
 const html=fs.readFileSync(path.join(root,'popup.html'),'utf8');
 const popup=fs.readFileSync(path.join(root,'popup.js'),'utf8');
 assert.match(html,/id="puzzleFailureFallback"/);
 assert.match(popup,/'puzzleFailureFallback'/);
 const h=background();assert.equal(h.run('DEFAULTS.puzzleFailureFallback'),false);
 assert.equal(h.run('normalizeSettings({puzzleFailureFallback:true}).puzzleFailureFallback'),true);
});
test('View solution and Continue training are separately validated steps',()=>{
 const p=page();assert.equal(p.click('view').ok,true);
 assert.equal(p.click('next').ok,true);
 assert.deepEqual(p.calls,['View solution','Continue training']);
});
test('never click after puzzle ID/path changes or if View solution is hidden',()=>{
 const p=page({view:false});assert.equal(p.click('view').ok,false);assert.deepEqual(p.calls,[]);
 p.setView(true);p.setId('other');assert.equal(p.click('view').ok,false);assert.deepEqual(p.calls,[]);
 const analysis=page({path:'/analysis/abcde'});assert.equal(analysis.click('view').ok,false);
 assert.deepEqual(analysis.calls,[]);
});
test('without a stable puzzle ID, fallback only acts while original board remains unchanged',()=>{
 const p=page({id:''});assert.equal(p.click('view','board:'+pos).ok,true);
 assert.equal(p.click('next','board:'+pos).ok,true);
 assert.deepEqual(p.calls,['View solution','Continue training']);
 const q=page({id:''});assert.equal(q.click('view','board:different').ok,false);assert.deepEqual(q.calls,[]);
});
function background({autoNew=false,limit=false,limitCount=0,waiting=0,changeId=false}={}){
 const actions=[];let afterView=false, currentId='abcde', snapshots=0;
 const browser={
  runtime:{onMessage:{addListener(){}},getURL:x=>x,sendNativeMessage:async()=>({ok:true})},
  storage:{local:{get:async()=>({}),set:async()=>{}}},
  tabs:{get:async()=>({id:1,url:'https://lichess.org/training/abcde',discarded:false}),query:async()=>[],onRemoved:{addListener(){}},onUpdated:{addListener(){}},onActivated:{addListener(){}}},
  windows:{getLastFocused:async()=>({id:1})},alarms:{create(){},onAlarm:{addListener(){}}},
  scripting:{executeScript:async({func,args})=>{
   if(func.name!=='pressPuzzleFallbackAction')return [{result:{ok:true}}];
   const step=args[3];actions.push(step);
   if(step==='view'){afterView=true;if(changeId)currentId='changed';return [{result:{ok:true,step}}];}
   if(currentId!=='abcde')return [{result:{ok:false,error:'Puzzle identity changed.'}}];
   if(!afterView||actions.filter(x=>x==='next').length<=waiting)return [{result:{ok:false,waiting:true,error:'Still loading'}}];
   return [{result:{ok:true,step}}];
  }}
 };
 const env={browser,console,Date,URL,Math,Number,String,Error,Promise,Worker:class{postMessage(){}terminate(){}},setInterval:()=>0,setTimeout(fn,ms){const t=setTimeout(fn,ms);if(ms!==300&&ms!==180)t.unref();return t;},clearTimeout};
 vm.createContext(env);
 for(const file of ['move-check.js','postgame.js','clock-rules.js','patricia-adapter.js','background.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),env,{filename:file});
 const run=x=>vm.runInContext(x,env);
 run(`prefs.enabled=true;prefs.automove=true;prefs.puzzleFailureFallback=true;prefs.autoNewGame=${autoNew};prefs.autoNewGameLimitEnabled=${limit};prefs.autoNewGameLimit=2;autoNewGameCount=${limitCount};prefs.side='white';state.tabId=1;state.tabUrl='https://lichess.org/training/abcde';state.fen=${JSON.stringify(fen)};state.suggestion='e2e4';state.boardOrientation='white';seq=10;`);
 env.snapshot=async()=>{snapshots++;return {placement:pos,puzzleIdentity:'id:'+currentId,gameFinished:false};};
 return {run,actions,get snapshots(){return snapshots},env};
}
test('fallback works when Auto New Game is OFF and clicks solution then next exactly once',async()=>{
 const h=background();assert.equal(await h.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),true);
 assert.deepEqual(h.actions,['view','next']);
 assert.equal(h.run('state.autoNewGameCount'),0);
 assert.match(h.run('state.puzzleFallbackStatus'),/Next puzzle pressed/);
 assert.equal(await h.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),false);
 assert.deepEqual(h.actions,['view','next']);
});
test('waits for Next button after solution without clicking View solution repeatedly',async()=>{
 const h=background({waiting:2});assert.equal(await h.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),true);
 assert.deepEqual(h.actions,['view','next','next','next']);
});
test('counts fallback continuation under enabled Auto New Game limit; blocks after quota reached',async()=>{
 const h=background({autoNew:true,limit:true,limitCount:1});await h.run('initialized');h.run('autoNewGameCount=1;');
 assert.equal(await h.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),true);
 assert.equal(h.run('autoNewGameCount'),2);assert.equal(h.run('prefs.autoNewGame'),false);
 assert.equal(h.run('state.autoNewGameLimitReached'),true);
 const z=background({autoNew:false,limit:true,limitCount:2});await z.run('initialized');z.run('state.autoNewGameLimitReached=true;autoNewGameCount=2');
 assert.equal(await z.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),true);
 assert.deepEqual(z.actions,['view','next'],'fallback is independent of the Auto New Game limit');
 assert.equal(z.run('autoNewGameCount'),2,'disabled Auto New Game must not consume quota');
});
test('changing the puzzle identity between View and Next stops the fallback',async()=>{
 const h=background({changeId:true});assert.equal(await h.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),true);
 assert.deepEqual(h.actions,['view','next']);assert.match(h.run('state.puzzleFallbackStatus'),/identity changed/);
});
test('disabling the fallback before View script returns prevents Next click',async()=>{
 const h=background();const old=h.env.browser.scripting.executeScript;
 h.env.browser.scripting.executeScript=async o=>{const r=await old(o);if(o.func.name==='pressPuzzleFallbackAction'&&o.args[3]==='view')h.run('prefs.puzzleFailureFallback=false;puzzleFallbackGeneration++;');return r;};
 assert.equal(await h.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),true);
 assert.deepEqual(h.actions,['view']);
});
test('repeated transient failures trigger fallback, but preflight mouse-busy failures do not',async()=>{
 const h=background();let input=0;
 h.env.commit=async()=>{input++;return {ok:false,error:'Dispatch failed',retryable:true,attempts:[{method:'DOM click',ok:false,error:'not accepted'}]};};
 // This test directly exercises 4 consecutive attempts without waiting through
 // the actual production backoff; the backoff itself is already covered elsewhere.
 for(let i=0;i<4;i++)await h.run(`tryAutoMove(1,${JSON.stringify(fen)},'e2e4',10,movePermissionGeneration,${i})`);
 assert.equal(input,4);assert.deepEqual(h.actions,['view','next']);
 const b=background();b.env.commit=async()=>({ok:false,error:'Manual board interaction in progress.',retryable:true,attempts:[]});
 for(let i=0;i<5;i++)await b.run(`tryAutoMove(1,${JSON.stringify(fen)},'e2e4',10,movePermissionGeneration,${i})`);
 assert.deepEqual(b.actions,[]);
 b.env.commit=async()=>({ok:false,error:'An attempted move did not appear on the board.',retryable:true,attempts:[{method:'DOM click',ok:false}]});
 await b.run(`tryAutoMove(1,${JSON.stringify(fen)},'e2e4',10,movePermissionGeneration,5)`);
 assert.deepEqual(b.actions,[],'preflight mouse blocks must not count towards actual failed move attempts');
});

test('a nonretryable rejected puzzle move invokes fallback immediately after one real submission',async()=>{
 const h=background();h.env.commit=async()=>({ok:false,error:'The board reverted the rejected move.',attempts:[{method:'DOM click',ok:false}]});
 await h.run(`tryAutoMove(1,${JSON.stringify(fen)},'e2e4',10,movePermissionGeneration,0)`);
 assert.deepEqual(h.actions,['view','next']);
});
test('non-Lichess sites and live-game paths never receive fallback clicks',async()=>{
 const h=background();h.run("state.tabUrl='https://lichess.org/round/abcde'");
 assert.equal(await h.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),false);
 h.run("state.tabUrl='https://example.org/training/abcde'");
 assert.equal(await h.run(`puzzleFallbackAfterFailure(1,${JSON.stringify(fen)},10,movePermissionGeneration)`),false);
 assert.deepEqual(h.actions,[]);
});
