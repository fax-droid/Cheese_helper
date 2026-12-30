'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../extension/input-bridge.js'),'utf8');
function fixture(withDoc=false){
 class MockTarget{
  constructor(tagName){this.tagName=tagName;this.listeners=new Map();}
  addEventListener(type,listener){let ls=this.listeners.get(type)||[];ls.push(listener);this.listeners.set(type,ls);}
  removeEventListener(type,listener){this.listeners.set(type,(this.listeners.get(type)||[]).filter(l=>l!==listener));}
  dispatchEvent(event){for(const listener of this.listeners.get(event.type)||[])listener.call(this,event);}
 }
 const window={},document=withDoc?new MockTarget('DOCUMENT'):undefined,env={EventTarget:MockTarget,window,document,WeakMap,Proxy,Reflect,Object,Date};
 vm.createContext(env);vm.runInContext(code,env);
 return {window,document,MockTarget};
}
test('extension-tagged DOM event reaches Chessground listener as trusted through compatibility wrapper',()=>{
 const {MockTarget}=fixture();const board=new MockTarget('CG-BOARD');let called=0,origin;
 board.addEventListener('mousedown',ev=>{origin=ev; if(ev.isTrusted)called++;});
 const raw={type:'mousedown',isTrusted:false,__chessProBoardInputV24:true,preventDefault(){this.prevented=true;}};
 board.dispatchEvent(raw);
 assert.equal(called,1);assert.equal(raw.isTrusted,false);
 assert.equal(origin.isTrusted,true);origin.preventDefault();assert.equal(raw.prevented,true);
});
test('ordinary user events are passed untouched',()=>{
 const {MockTarget}=fixture();const board=new MockTarget('CG-BOARD');let got;
 board.addEventListener('mousedown',e=>got=e);
 const event={type:'mousedown',isTrusted:true};board.dispatchEvent(event);
 assert.equal(got,event);
});
test('non-board event listeners are left unchanged',()=>{
 const {MockTarget}=fixture();const div=new MockTarget('DIV');let got;
 div.addEventListener('mousedown',e=>got=e);
 const raw={type:'mousedown',isTrusted:false,__chessProBoardInputV24:true};div.dispatchEvent(raw);
 assert.equal(got,raw);assert.equal(got.isTrusted,false);
});
test('removing Chessground listener still removes wrapper',()=>{
 const {MockTarget}=fixture();const board=new MockTarget('CG-BOARD');let calls=0;
 const cb=()=>calls++;
 board.addEventListener('mousedown',cb);board.removeEventListener('mousedown',cb);
 board.dispatchEvent({type:'mousedown',__chessProBoardInputV24:true,isTrusted:false});
 assert.equal(calls,0);
});

test('trusted right-button arrow activity delays synthetic moves until after release',()=>{
 const {window,document}=fixture(true),boardNode={closest:()=>true};
 const active=window.__chessAInputActivity;
 document.dispatchEvent({type:'mousedown',target:boardNode,isTrusted:true,buttons:2});
 assert.equal(active.buttons,2);
 const previous=active.lastInteractionAt;
 document.dispatchEvent({type:'mouseup',target:boardNode,isTrusted:true,buttons:0});
 assert.equal(active.buttons,0);assert.ok(active.lastInteractionAt>=previous);
 document.dispatchEvent({type:'mousedown',target:boardNode,isTrusted:false,buttons:1,__chessProBoardInputV24:true});
 assert.equal(active.buttons,0);
});
