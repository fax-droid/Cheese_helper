'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function setup(){
  class Target {
    constructor(){this.listeners=new Map();}
    addEventListener(type,cb){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(cb);}
    removeEventListener(type,cb){this.listeners.set(type,(this.listeners.get(type)||[]).filter(f=>f!==cb));}
    fire(type,opts={}){const e={type,isTrusted:true,buttons:0,touches:[],target:{closest:()=>null},...opts};
      for(const cb of this.listeners.get(type)||[])cb.call(this,e);
    }
  }
  const document = new Target(),window = new Target();
  document.hidden = false;
  const context = vm.createContext({EventTarget:Target,document,window,Date,Object,Reflect,WeakMap,Proxy});
  const source=fs.readFileSync(path.join(__dirname,'../extension/input-bridge.js'),'utf8');
  vm.runInContext(source,context);
  const boardTarget={closest:selector=>selector==='cg-board,.cg-wrap'?{}:null};
  return {document,window,activity:window.__chessAInputActivity,boardTarget};
}

test('right-click arrow no longer leaves the user input locked after missed mouseup',()=>{
  const {document,activity,boardTarget}=setup();
  document.fire('pointerdown',{buttons:2,target:boardTarget});
  assert.equal(activity.buttons,2);
  // Pointer leaves page, release is missed, but later mousemove says no buttons held.
  document.fire('mousemove',{buttons:0});
  assert.equal(activity.buttons,0);
});

test('release outside document is caught on window; release inside document works',()=>{
  const {document,window,activity,boardTarget}=setup();
  document.fire('mousedown',{buttons:1,target:boardTarget});
  window.fire('mouseup',{buttons:0});
  assert.equal(activity.buttons,0);
  document.fire('pointerdown',{buttons:2,target:boardTarget});
  document.fire('pointerup',{buttons:0,target:boardTarget});
  assert.equal(activity.buttons,0);
});

test('hidden page clears stale pointer and touch state on visibilitychange',()=>{
  const {document,activity,boardTarget}=setup();
  document.fire('pointerdown',{buttons:1,target:boardTarget});
  document.fire('touchstart',{touches:[{}],target:boardTarget});
  assert.equal(activity.buttons,1);assert.equal(activity.touch,1);
  document.hidden=true;document.fire('visibilitychange');
  assert.equal(activity.buttons,0);assert.equal(activity.touch,0);
});

test('synthetic events cannot change human pointer activity',()=>{
  const {document,activity,boardTarget}=setup();
  document.fire('pointerdown',{buttons:2,target:boardTarget,isTrusted:false});
  assert.equal(activity.buttons,0);
  document.fire('pointerdown',{buttons:2,target:boardTarget,isTrusted:true,__chessProBoardInputV24:true});
  assert.equal(activity.buttons,0);
});

test('ordinary mouse hover over board does not defer Automove',()=>{
 const {document,activity,boardTarget}=setup();
 assert.equal(activity.lastInteractionAt,-Infinity);
 document.fire('mousemove',{buttons:0,target:boardTarget});
 document.fire('pointermove',{buttons:0,target:boardTarget});
 assert.equal(activity.buttons,0);assert.equal(activity.lastInteractionAt,-Infinity);
});
