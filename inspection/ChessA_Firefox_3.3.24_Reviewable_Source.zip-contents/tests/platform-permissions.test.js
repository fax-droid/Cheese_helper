'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../extension/popup.js'),'utf8');
function setup(granted){
 const elements=new Map(),requests=[];
 const el=id=>{
  if(!elements.has(id)) elements.set(id,{
   type:id==='engineType'?'select':'text',value:'',checked:false,disabled:false,
   style:{},classList:{toggle(){},add(){}},
   listeners:{},addEventListener(type,fn){this.listeners[type]=fn;},setAttribute(){},
  });
  return elements.get(id);
 };
 const browser={
  runtime:{getManifest:()=>({version:'3.3.24'}),sendMessage:()=>new Promise(()=>{})},
  permissions:{request:async p=>{requests.push(p.permissions.slice());return granted;}},
 };
 const ctx=vm.createContext({document:{getElementById:el},browser,setInterval(){},
  setTimeout(){},clearTimeout(){},URL,console});
 vm.runInContext(source,ctx);
 return {el,requests,ctx};
}
test('Desktop Custom UCI asks for the optional permission, then saves accepted selection',async()=>{
 const h=setup(true);h.el('engineType').value='custom';await h.el('engineType').listeners.change();
 assert.equal(JSON.stringify(h.requests),JSON.stringify([['nativeMessaging']]));
 assert.equal(h.el('engineType').value,'custom');
 assert.equal(vm.runInContext("pendingKeys.has('engineType')",h.ctx),true);
});
test('Declined Custom UCI permission leaves bundled engine selected',async()=>{
 const h=setup(false);h.el('engineType').value='custom';await h.el('engineType').listeners.change();
 assert.equal(JSON.stringify(h.requests),JSON.stringify([['nativeMessaging']]));
 assert.equal(h.el('engineType').value,'built-in');
 assert.match(h.el('nativeStatus').textContent,/declined/);
});
test('Android never requests Native Messaging when engine selector changes',async()=>{
 const h=setup(true);vm.runInContext("platform='android'",h.ctx);
 h.el('engineType').value='patricia';await h.el('engineType').listeners.change();
 assert.deepEqual(h.requests,[]);
});
