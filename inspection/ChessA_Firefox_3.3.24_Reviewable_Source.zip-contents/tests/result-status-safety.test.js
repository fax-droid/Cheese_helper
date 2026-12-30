'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../extension/background.js'),'utf8');
const inspection=source.slice(source.indexOf('function inspectLocalPage('),source.indexOf('\nasync function putLocalMove('));
const postgame=source.slice(source.indexOf('async function pressPostGameAction('),source.indexOf('\nconst MAX_ANALYSIS_DEPTH='));
function setup(status){
 const fen='4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
 const pieces=[['k','black',4,0],['K','white',4,7],['R','white',0,7]].map(([piece,color,x,y])=>({
 classList:{contains:s=>s===(piece.toLowerCase()==='k'?'king':'rook')||s===color},
 getBoundingClientRect:()=>({left:x*100,top:y*100,width:100,height:100})}));
 const statusNode={textContent:status,getBoundingClientRect:()=>({width:300,height:40}),getAttribute:()=>null};
 const button={textContent:'New game',disabled:false,getAttribute:()=>null,getBoundingClientRect:()=>({width:200,height:40}),click(){button.clicked=true}};
 const gameScope={querySelectorAll:s=>s==='.game__status'?[statusNode]:[],querySelector:()=>null};
 const wrap={classList:{contains:()=>false}};
 const board={closest:s=>s==='.round__app'?gameScope:s==='.cg-wrap'?wrap:null,
 getBoundingClientRect:()=>({left:0,top:0,width:800,height:800}),querySelectorAll:s=>s==='piece'?pieces:[],querySelector:()=>null};
 const doc={hidden:false,querySelectorAll:s=>s==='cg-board'?[board]:s==='input, textarea, [data-fen]'?[{value:fen,getAttribute:()=>null}]:
 s==='.game__status'?[statusNode]:s==='button,a,[role="button"]'?[button]:[],querySelector:s=>s==='cg-board'?board:null};
 const env=vm.createContext({window:{},document:doc,location:{origin:'https://lichess.org',pathname:'/round/one'},Date});
 vm.runInContext(inspection+'\nthis.inspect=inspectLocalPage;'+postgame+'\nthis.post=pressPostGameAction;',env);
 return {env,button};
}
for(const text of ['Draw offer sent','White offers a draw','Draw offered','Draw request declined','Offer draw','Claim draw']){
 test(`live status '${text}' is not a final result and cannot trigger post-game continuation`,async()=>{
  const {env,button}=setup(text);const snap=env.inspect('https://lichess.org',true);
  assert.equal(snap.postGameResult,'');assert.equal(snap.gameFinished,false);
  const result=await env.post('https://lichess.org','newgame','/round/one','draw');
  assert.equal(result.ok,false);assert.equal(button.clicked,undefined);
 });
}
for(const text of ['Draw','Draw by agreement','The game is a draw','Game drawn','½-½','1/2-1/2']){
 test(`completed draw '${text}' remains detectable`,async()=>{
  const {env,button}=setup(text);const snap=env.inspect('https://lichess.org',true);
  assert.equal(snap.postGameResult,'draw');assert.equal(snap.gameFinished,true);
  const result=await env.post('https://lichess.org','newgame','/round/one','draw');
  assert.equal(result.ok,true);assert.equal(button.clicked,true);
 });
}
