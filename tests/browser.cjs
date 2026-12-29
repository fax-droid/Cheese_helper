'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
async function bgTests(src){
const E='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR',X='rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR',Y='rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR',fen=E+' b KQkq - 0 1',R={};
async function flush(){for(let i=0;i<60;i++)await 0}
class U{constructor(s){let [,a,b,c]=s.match(/^(https?:\/\/[^/]+)([^?#]*)([^#]*)/);Object.assign(this,{href:s,origin:a,pathname:b,search:c})}}
function rig(code=''){
let event=()=>({addListener(fn){this.fire=fn},removeListener(){}}),timers=new Map,n=0;
let t={id:7,url:'https://test.local/game/A',active:true,windowId:1},f={t,b:{url:t.url,placement:E,currentFen:fen,history:{moves:['e4'],complete:true},orientation:'white',bottomColor:'white',documentId:'D'},native:[],keys:[],direct:[],arrows:[],called:[]};
let runtime={onMessage:event(),sendMessage:async()=>{},connectNative(){return f.port={onMessage:event(),onDisconnect:event(),disconnect(){this.onDisconnect.fire?.()},postMessage(m){
f.native.push(m);if(m.type==='startAnalysisSparring'){let p=this;f.base={type:'analysisSparring',running:true,phase:'thinking',gameId:'G'+f.native.length,sessionId:m.sessionId,requestId:m.requestId,engineColor:m.engineColor,fen};Promise.resolve().then(()=>p.onMessage.fire(f.base))}
}}}};
let tabs={query:async()=>[{...t}],get:async()=>({...t}),onRemoved:event(),onUpdated:event(),onActivated:event(),executeScript:async()=>{},sendMessage:async(id,m)=>{
if(m.type==='cheeseProbeBoard'){if(f.wait)await f.wait;return f.b&&{...f.b}}
if(m.type==='cheeseEngineMove'&&m.move){f.arrows.push(m);if(f.fail)throw Error('lost');if(f.noack)return}
if(m.type==='cheeseTryKeyboardMove')f.keys.push(m);return {ok:true,documentId:'D'}
}};
let scripting={executeScript:async a=>{
const pieces=new Map,dests=new Map([['e7',code==='illegal'?[]:['e5']]]);
E.split('/').forEach((row,i)=>{let j=0;for(let p of row){if(+p){j+=+p;continue}pieces.set('abcdefgh'[j++]+(8-i),{color:p===p.toUpperCase()?'white':'black',role:{p:'pawn',r:'rook',q:'queen',k:'king',n:'knight',b:'bishop'}[p.toLowerCase()]})}})
const ctrl={data:{player:{spectator:code==='spectator',color:code==='wrong-player-color'?'white':'black'}},canMove:()=>code!=='turn',replaying:()=>code==='replay',chessground:{state:{pieces,movable:{dests}}},pluginMove(...args){f.called.push(args);return code==='declined'?false:true}};
let w=code==='not-exposed'?{}:{site:{round:{ctrl}}};if(a.world==='MAIN'||a.func)f.direct.push(a);
let result=await new Function('window','location','document','args','return ('+a.func+')(...args)')(w,new U(t.url),{},a.args);return [{result}]}};
new Function('browser','URL','setTimeout','clearTimeout','crypto',src)({tabs,runtime,scripting,storage:{local:{get:async()=>({}),set:async()=>{}}}},U,(fn,ms)=>{timers.set(++n,{fn,ms});return n},i=>timers.delete(i),{randomUUID:()=>String(++n)});
f.tick=async()=>{for(let [i,x] of [...timers])if(x.ms<=4000&&timers.delete(i)){x.fn();await flush()}};
f.send=(type,x={},s={})=>runtime.onMessage.fire({type,...x},s);
f.sender=()=>({frameId:0,tab:{...t},url:t.url,documentId:'D'});
f.start=async(x={})=>{let p=f.send('startAnalysisSparring',{autoDetectColor:true,preferHandler:true,autoKeyboard:true,enginePath:'test.exe',...x});await flush();return p};
f.reply=async()=>{f.port.onMessage.fire({...f.base,phase:'awaiting-engine-copy',engineMove:'e7e5',engineSan:'e5'});await flush()};
return f}
for(let c of ['spectator','turn','wrong-player-color','replay','illegal','not-exposed','declined']){
let f=rig(c);await f.start();await f.reply();R[c]=f.direct.length===1&&f.keys.length===(c==='not-exposed'?1:0)}
for(let c of ['normal','missing','flip','path','document','lost','noack','wrong','right','stopped','animation','flipBack','manual','late','timeout']){
let f=rig();await f.start(c==='manual'?{preferHandler:false,autoKeyboard:false}:{});
if(c==='missing')f.b=null;if(c==='flip')f.b.orientation=f.b.bottomColor='black';if(c==='path')f.b.url=f.t.url+='B';if(c==='document')f.b.documentId='Z';if(c==='lost')f.fail=true;if(c==='noack')f.noack=true;
if(c==='animation'||c==='flipBack'){const copy={...f.b};if(c==='animation')f.b=null;else f.b.bottomColor='black';await f.reply();const clean=f.direct.length===0;f.b=copy;await f.tick();R[c]=clean&&f.called.length===1;continue}
if(c==='late'){let old=f.base;await f.start();f.port.onMessage.fire({...old,phase:'awaiting-engine-copy',engineMove:'e7e5',engineSan:'e5'});await flush();R[c]=!f.called.length;continue}
await f.reply();
if(c==='normal'){await f.reply();R[c]=f.called.length===1;R.off=(await f.send('getState')).live.evaluation.state==='off'}
else if(c==='right'||c==='wrong'){f.b.placement=c==='right'?Y:X;await f.tick();let d=(await f.send('getState')).moveDelivery;R[c]=f.called.length===1&&(/confirm/i.test(d?.reason)&&d?.ok===true)===(c==='right')}
else if(c==='stopped'){await f.send('stopAnalysisSparring');await f.tick();R[c]=f.called.length===1&&!f.keys.length}
else if(c==='timeout'){await f.tick();R[c]=f.called.length===1&&!f.keys.length}
else R[c]=!f.direct.length&&!f.keys.length}
let early=rig();await early.start();early.b.placement=Y;
await early.send('observedBoard',{data:early.b},early.sender());await early.reply();
R.early=early.native.filter(m=>m.type==='observeAnalysisSparring'&&m.placement===Y).length===2&&!early.called.length;
let interrupted=rig('not-exposed');await interrupted.start({strengthValue:7});await interrupted.reply();
await interrupted.send('updateAnalysisSparringSettings',{autoKeyboard:false,moveMs:1000,enginePath:'test.exe',strengthValue:null});
R.keepLevel=interrupted.native.at(-1)?.strengthValue===7;
R.cancelPending=!(await interrupted.send('cheeseRequestNativeKeyboard',{key:interrupted.keys[0].key,uci:'e7e5',san:'e5',placement:E,documentId:'D'},interrupted.sender()))?.ok && /arrow/.test((await interrupted.send('getState')).moveDelivery.reason);
let h=rig(),release;h.wait=new Promise(r=>release=r);let p=h.start();await flush();await h.send('stopAnalysisSparring');release();await flush();R.race=!h.native.some(m=>m.type==='startAnalysisSparring');
let a=rig('not-exposed');await a.start();await a.reply();let key=a.keys[0]?.key;await a.send('stopAnalysisSparring');await a.start();await a.reply();
const use=k=>a.send('cheeseRequestNativeKeyboard',{key:k,uci:'e7e5',san:'e5',placement:E,documentId:'D'},a.sender());
R.replayOld=!!key&&!(await use(key))?.ok;let k=a.keys.at(-1)?.key;R.once=!!k&&(await use(k))?.ok&&!(await use(k))?.ok;
let q=rig();for(let i=0;i<100;i++){await q.start();await q.reply();await q.send('stopAnalysisSparring');await q.tick()}R.restart100=q.called.length===100&&!q.keys.length;
return R}
async function ctTests(src){
let R={};for(let c of ['normal','text','blur','hidden','off','replace','flip','lateFocus','drag','missing','readonly','otherField','pageChanged']){
let messages=[],listener,doc,active,window={addEventListener(){}},drag=false,queue=[];
class Input{constructor(){this.value=c==='text'?'draft':'';this.isConnected=true;this.type='text';this.localName='input';this.readOnly=c==='readonly'}getBoundingClientRect(){return {width:c==='hidden'?0:40,height:20,right:45,bottom:22,left:5,top:2}}closest(){return null}focus(){doc.activeElement=this;if(c==='replace')active=new Input;if(c==='blur')doc.activeElement=doc.body}dispatchEvent(){throw Error('must not erase input')}}
let input=active=new Input();
let pieces=['white','black'].map((col,i)=>({classList:{contains:s=>s===col||s==='king'||(s==='dragging'&&drag)},getBoundingClientRect:()=>({left:400,top:i?0:700,width:100,height:100})}));
let board={isConnected:true,closest:q=>q==='.cg-wrap'?{classList:{contains:()=>false}}:null,querySelectorAll:()=>pieces,querySelector:()=>null,getBoundingClientRect:()=>({width:800,height:800,left:0,top:0}),appendChild(){}};
doc={visibilityState:'visible',body:{},addEventListener(){},querySelector:s=>s==='cg-board'?board:s.includes('keyboard-move')?active:null,querySelectorAll:q=>q==='cg-board'?[board]:q.includes('keyboard-move')&&c!=='missing'?[active]:[],hasFocus:()=>c!=='off',createElementNS:()=>({classList:{add(){}},setAttribute(){},style:{},querySelector:()=>null,appendChild(){}})};doc.activeElement=c==='otherField'?{matches:()=>true}:doc.body;
let runtime={onMessage:{addListener:fn=>listener=fn},sendMessage:async m=>{messages.push(m);return {ok:true}}},n=0;
let x={browser:{runtime},window,document:doc,performance:{timeOrigin:1},location:{href:'https://test.local/game/A',origin:'https://test.local',pathname:'/game/A',search:''},MutationObserver:class{observe(){}disconnect(){}},HTMLInputElement:Input,InputEvent:class{},setTimeout(fn,ms){if(ms===30)queue.push(fn);return 1},clearTimeout(){},setInterval(){},getComputedStyle:()=>({visibility:'visible',display:'block',opacity:'1'}),crypto:{randomUUID:()=> 'D'+ ++n},innerWidth:1000,innerHeight:900};
new Function(...Object.keys(x),src)(...Object.values(x));
let b=await listener({type:'cheeseProbeBoard'}),common={move:'e1d1',san:'Kd1',key:'K',gameKey:'',orientation:c==='flip'?'black':'white',expectedPlacement:b.placement,documentId:b.documentId};
let ack=await listener({type:'cheeseEngineMove',...common});await listener({type:'cheeseTryKeyboardMove',...common});
if(c==='drag')drag=true;if(c==='pageChanged')x.location.pathname='/game/B';
for(let f of queue)f();for(let i=0;i<30;i++)await 0;
const requests=messages.filter(m=>m.type==='cheeseRequestNativeKeyboard');
if(c==='lateFocus')doc.activeElement=doc.body;
const verify=await listener({type:'cheeseVerifyInput',...common});
R[c]=requests.length===(c==='normal'||c==='lateFocus'?1:0)&&(c!=='text'||input.value==='draft')&&verify?.ok===(c==='normal');
if(c==='normal'){R.ack=!!ack?.ok;R.position=b.placement==='4k3/8/8/8/8/8/8/4K3'}
}return R}
async function popTests(src,plus){
const e={},v={manualFen:'stale',enginePath:'test.exe',strengthByEngine:{'test.exe':0},moveMs:200,autoDetectTop:true},sent=[],timers=new Map;let n=0,live={message:'Ready',analysisSparring:null,evaluation:{state:'off'}};
let b={orientation:'white',placement:'4k3/8/8/8/8/8/1P6/4K3',pageToken:'game1'};
const $=id=>e[id]??={value:'',checked:false,classList:{toggle(k,v){this[k]=v}},style:{},setAttribute(k,v){this[k]=v},addEventListener(k,f){this[k]=f}};
let flush=async()=>{for(let i=0;i<32;i++)await 0},runtime={onMessage:{addListener(f){this.run=f}},sendMessage:async m=>{sent.push(m);return m.type==='getState'?{live,observed:b,hasBoard:!!b,sessionTab:true}:{ok:true}}};
let local={get:async()=>({...v}),set:async x=>Object.assign(v,JSON.parse(JSON.stringify(x))),remove:async k=>delete v[k]};
new Function('document','browser','setTimeout','clearTimeout','setInterval',src)({getElementById:$},{runtime,storage:{local}},fn=>{timers.set(++n,fn);return n},i=>timers.delete(i),()=>{});
const refresh=async()=>{runtime.onMessage.run({type:'stateChanged'});await flush()};
await flush();const R={optIn:!$('autoKeyboard').checked&&!$('preferHandler').checked,noStale:!$('manualFen').value,think:+$('think').value===200,top:$('engineColor').value==='white',estimate:$('evalScore').textContent==='≈ +1.00'};
$('autoDetectColor').checked=true;$('autoDetectColor').change();await flush();R.bottom=!$('autoDetectTop').checked&&$('engineColor').value==='black';
live.engineCapabilities={enginePath:'test.exe',strength:{supported:true,label:'Skill',default:10,min:0,max:20}};await refresh();R.zero=+$('strength').value===0&&!$('strength').disabled;
$('manualFen').value='fresh';$('start').click();await flush();$('start').click();await flush();
R.once=sent.filter(m=>m.type==='startAnalysisSparring').map(m=>m.manualFen||'').join(',')==='fresh,';
$('engine').value='unknown';$('engine').input();let unavailable=$('strength').disabled;
$('engine').value='test.exe';$('engine').input();R.restoreEngine=unavailable&&!$('strength').disabled&&+$('strength').value===0;
$('evalEnabled').checked=true;
let pos=b.placement+' w - - 0 1';
live.analysisSparring={running:true,gameId:'G',fen:pos};live.evaluation={state:'ready',whiteCp:-35,gameId:'G',fen:pos,depth:7};await refresh();
R.black=$('evalScore').textContent==='−0.35'&&parseFloat($('whiteFill').style.height)<50;
const cached=b;b=null;await refresh();
R.waiting=$('evalDepth').textContent==='Last readable position'&&$('evalScore').textContent==='−0.35';
b=cached;live.evaluation.fen='old';await refresh();R.stale=$('evalScore').textContent==='≈ +1.00';
live.evaluation.fen=pos;live.evaluation.whiteCp=0;await refresh();R.draw=$('whiteFill').style.height==='50%'&&$('evalScore').textContent==='+0.00';
for(let i of [1,-2,0]){live.evaluation.mate=i;await refresh();R['mate'+i]=parseFloat($('whiteFill').style.height)===(50+50*Math.sign(i))&&$('evalScore').textContent===(i===0?'Mate':i>0?'White M1':'Black M2')}
delete live.evaluation.mate;
live.evaluation.state='analyzing';await refresh();R.calculating=$('evalScore').textContent==='≈ +1.00';
live.evaluation.state='error';await refresh();R.error=$('evalScore').textContent==='≈ +1.00';
live.evaluation.state='ready';live.evaluation.whiteCp=375;await refresh();R.white=$('evalScore').textContent==='+3.75'&&parseFloat($('whiteFill').style.height)>50;
live.analysisSparring.phase='finished';live.analysisSparring.outcome='1/2-1/2';await refresh();R.final=$('evalScore').textContent==='1/2-1/2'&&parseFloat($('whiteFill').style.height)===50;
for(let [time,level] of [[100,0],[750,11],[1050,12],[15000,20]]){
$('think').value=String(time);$('strength').value=String(level);$('think').input();$('strength').input();$('strength').change?.();await flush();await refresh();
const m=sent.filter(x=>x.type==='updateAnalysisSparringSettings').at(-1);R['sliders'+time]=m?.moveMs===time&&m?.strengthValue===level&&v.moveMs===time&&v.strengthByEngine['test.exe']===level&&+$('strength').value===level&&$('thinkValue').textContent===(time>=1000?time/1000+' s':time+' ms')}
if(plus){
for(const name of ["reckless","stockfish","rodent","patricia","zahak"]){
$('profile').value=name;$('profile').change();await flush();let valid=$('strength').min==='1'&&$('strength').max==='21'&&+$('strength').value===11;
for(let l=1;l<=21;l++){$('strength').value=String(l);$('strength').input();$('strength').change();await flush();await refresh();let m=sent.filter(x=>x.type==='updateAnalysisSparringSettings').at(-1);valid=valid&&m?.strengthValue===l&&m.enginePath==='cheese:'+name&&+$('strength').value===l}
$('start').click();await flush();
R[name]=$('engineName').textContent.includes(String({"reckless":3811,"stockfish":3805,"rodent":3544,"patricia":3541,"zahak":3442}[name]))&&valid&&sent.filter(x=>x.type==='startAnalysisSparring').at(-1)?.enginePath==='cheese:'+name;}
$('profile').value='maia';$('profile').change();await flush();
R.maiaDefault=$('strength').max==='9'&&$('strengthValue').textContent==='1500'&&$('engineName').textContent.includes('1900');
for(let l=1;l<=9;l++){
  $('strength').value=String(l);$('strength').input();$('strength').change();await flush();await refresh();
  let m=sent.filter(x=>x.type==='updateAnalysisSparringSettings').at(-1);
  R['maia'+l]=m?.strengthValue===l && m.enginePath==='cheese:maia' && $('strengthValue').textContent===String(1000+100*l);
}
$('profile').value='rodent';$('profile').change();await flush();
R.leaveMaia=$('strength').max==='21'&&$('strengthValue').textContent==='21 / 21';
$('profile').value='maia';$('profile').change();await flush();
R.rememberMaia=$('strengthValue').textContent==='1900';
$('profile').value='uci';$('profile').change();R.restored=+$('strength').value===20;
}
return R}
(async()=>{
for(const plus of [false,true]){
 const dir=plus?'plus':'extension';
 const src=name=>fs.readFileSync(dir+'/'+name+'.js','utf8');
 const result={...await bgTests(src('background')),...await ctTests(src('content')),...await popTests(src('popup'),plus)};
 console.log(dir,Object.keys(result).length,result);
 for(const [name,passed] of Object.entries(result))assert.ok(passed,dir+'/'+name);
}
})().catch(e=>{console.error(e);process.exitCode=1;});
