/* Chessground DOM-input adapter — no game/round/analysis API is used.
 * Runs before the site binds its Chessground mouse listener. It affects only
 * extension-marked mousedown events on <cg-board>, and passes ordinary
 * human input through unchanged. This cannot alter browser isTrusted flags. */
'use strict';
(() => {
 const marker='__chessProBoardInputV24';
 const original=EventTarget.prototype.addEventListener;
 const originalRemove=EventTarget.prototype.removeEventListener;
 const callbackMaps=new WeakMap();
 if(window.__chessProBoardListenerShimV24)return;
 Object.defineProperty(window,'__chessProBoardListenerShimV24',{value:true,configurable:false});
 // Passive, page-local observation of HUMAN pointer activity. Chessground
 // uses right-drag for arrows and left-drag for piece selection. Delay the
 // extension's own synthetic input while either is happening; never cancel
 // or alter the person's event. The addon-marked events are ignored.
 const humanInput={buttons:0,touch:0,lastInteractionAt:-Infinity};
 Object.defineProperty(window,'__chessAInputActivity',{value:humanInput,configurable:false});
 const onBoard=e=>!!e.target?.closest?.('cg-board,.cg-wrap');
 const changeMouse=e=>{
  if(e?.[marker]||!e.isTrusted)return;
  // Passive hover over the board is NOT an active human interaction. It must
  // not continually postpone a queued move. A pointermove with buttons=0 is
  // relevant only when it resolves a previously observed held button.
  const isMove=e.type==='mousemove'||e.type==='pointermove';
  if(isMove&&!humanInput.buttons&&!(e.buttons&&onBoard(e)))return;
  if(onBoard(e)||humanInput.buttons){
   humanInput.buttons=e.buttons||0;
   humanInput.lastInteractionAt=Date.now();
  }
 };
 const changeTouch=e=>{
  if(!e.isTrusted)return;
  if(onBoard(e)||humanInput.touch){
   humanInput.touch=e.touches?.length||0;
   humanInput.lastInteractionAt=Date.now();
  }
 };
 if(typeof document!=='undefined'){
  for(const type of ['mousedown','mouseup','mousemove','pointerdown','pointerup','pointermove','pointercancel'])
   original.call(document,type,changeMouse,{capture:true,passive:true});
  for(const type of ['touchstart','touchend','touchcancel'])
   original.call(document,type,changeTouch,{capture:true,passive:true});
  // A drag can end outside the document. If the release event is missed,
  // the next trusted pointer movement (buttons === 0) must clear the stale
  // pressed-button state instead of blocking Auto Move indefinitely.
  original.call(document,'visibilitychange',()=>{
   if(document.hidden){humanInput.buttons=0;humanInput.touch=0;humanInput.lastInteractionAt=Date.now();}
  });
 }
 if(typeof window.addEventListener==='function'){
  for(const type of ['mouseup','pointerup','pointercancel','mousemove','pointermove'])
   original.call(window,type,changeMouse,{capture:true,passive:true});
  for(const type of ['touchend','touchcancel'])
   original.call(window,type,changeTouch,{capture:true,passive:true});
  original.call(window,'blur',()=>{humanInput.buttons=0;humanInput.touch=0;humanInput.lastInteractionAt=Date.now();});
 }

 function wrapEvent(event){
   return new Proxy(event,{get(target,key){
     if(key==='isTrusted')return true;
     const value=Reflect.get(target,key,target);
     return typeof value==='function'?value.bind(target):value;
   }});
 }
 function isBoard(target,type,listener){
   return type==='mousedown'&&!!listener&&target?.tagName?.toLowerCase?.()==='cg-board';
 }
 EventTarget.prototype.addEventListener=function(type,listener,options){
   if(!isBoard(this,type,listener))return original.call(this,type,listener,options);
   let map=callbackMaps.get(this);if(!map){map=new WeakMap();callbackMaps.set(this,map);}
   let wrapped=map.get(listener);
   if(!wrapped){
     wrapped=function(event){
       const delivered=event?.[marker]?wrapEvent(event):event;
       return typeof listener==='function'?listener.call(this,delivered):listener.handleEvent.call(listener,delivered);
     };
     map.set(listener,wrapped);
   }
   return original.call(this,type,wrapped,options);
 };
 EventTarget.prototype.removeEventListener=function(type,listener,options){
   const replacement=isBoard(this,type,listener)?callbackMaps.get(this)?.get(listener):undefined;
   return originalRemove.call(this,type,replacement||listener,options);
 };
})();
