'use strict';
/* Notify the extension when Chessground's pieces / highlights change.
 * Observe only <cg-board>, not clocks or the rest of the page. No position
 * data is sent; background performs a stable, authoritative board scan. */
(() => {
  if (window.__chessProBoardWatch31) return;
  window.__chessProBoardWatch31 = true;
  const attached = new WeakSet();
  let pending = null;
  let lastSent = 0;
  function notify() {
    // Throttle with a fixed upper bound, rather than restarting the timer
    // on each animation frame. Otherwise a long animation can postpone all
    // notifications until it stops, delaying the engine response.
    if (pending !== null) return;
    pending = setTimeout(() => {
      pending = null;
      lastSent = Date.now();
      browser.runtime.sendMessage({type:'BOARD_CHANGED'}).catch(() => {});
    }, Math.max(12, lastSent + 45 - Date.now()));
  }
  function attach(board) {
    if (attached.has(board)) return;
    attached.add(board);
    new MutationObserver(changes => {
      if (changes.some(x => x.type==='childList' ||
        (x.target?.matches?.('piece,square') &&
        (x.attributeName==='style'||x.attributeName==='class')))) notify();
    }).observe(board,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style']});
    // Chessground flips by changing the wrapper class, not the piece DOM.
    // Notify immediately so top/bottom selection follows a user board flip.
    const wrapper=board.closest('.cg-wrap');
    if(wrapper)new MutationObserver(changes=>{
      if(changes.some(c=>c.attributeName==='class'))notify();
    }).observe(wrapper,{attributes:true,attributeFilter:['class']});
    notify();
  }
  function discover() { document.querySelectorAll('cg-board').forEach(attach); }
  discover();
  // Only use this broader observer to find newly mounted boards. The expensive
  // board reads are never performed inside mutation callbacks.
  new MutationObserver(changes => {
    if (changes.some(x=>[...x.addedNodes].some(n =>
      n.nodeType===1 && (n.matches?.('cg-board')||n.querySelector?.('cg-board'))))) discover();
  }).observe(document.documentElement,{childList:true,subtree:true});
  window.addEventListener('pageshow', notify);
  // Android can resume an unchanged board without a DOM mutation.
  document.addEventListener('visibilitychange', () => {
    if(!document.hidden&&document.querySelector('cg-board'))notify();
  });
})();
