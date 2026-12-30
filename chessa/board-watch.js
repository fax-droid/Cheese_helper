'use strict';
/* Notify the extension when Chessground's pieces / highlights change.
 * Observe only <cg-board>, not clocks or the rest of the page. No position
 * data is sent; background performs a stable, authoritative board scan. */
(() => {
  if (window.__chessProBoardWatch31) return;
  window.__chessProBoardWatch31 = true;
  const attached = new WeakSet();
  let pending = null, changedAt=0;
  let lastSent = 0;
  function notify() {
    // Throttle with a fixed upper bound, rather than restarting the timer
    // on each animation frame. Otherwise a long animation can postpone all
    // notifications until it stops, delaying the engine response.
    if (pending !== null) return;
    changedAt=Date.now();
    pending = setTimeout(() => {
      pending = null;
      lastSent = Date.now();
      browser.runtime.sendMessage({type:'BOARD_CHANGED',changedAt}).catch(() => {});
    }, Math.max(12, lastSent + 45 - Date.now()));
  }
  // A turn boundary is a class change, not a ticking clock digit. Use the
  // same timestamp as the visible change even when a tab timer is throttled.
  const clocks=new WeakSet();
  function trackClock(clock){
    if(clocks.has(clock))return;
    clocks.add(clock);
    let active=clock.classList.contains('running');
    new MutationObserver(()=>{
      const now=clock.classList.contains('running');
      if(now&&!active){
        const running=clock.classList.contains('rclock-white')?'w':clock.classList.contains('rclock-black')?'b':'';
        if(running)browser.runtime.sendMessage({type:'BOARD_CHANGED',running,changedAt:Date.now()}).catch(()=>{});
      }
      active=now;
    }).observe(clock,{attributes:true,attributeFilter:['class']});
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
  function discover() { document.querySelectorAll('cg-board').forEach(attach); document.querySelectorAll('.round__app .rclock').forEach(trackClock); }
  discover();
  // Listen for newly mounted boards, clocks and game results. The expensive
  // board reads are never performed inside mutation callbacks.
  new MutationObserver(changes => {
    if (changes.some(x=>[...x.addedNodes].some(n =>
      n.nodeType===1 && (n.matches?.('cg-board, .rclock')||n.querySelector?.('cg-board, .rclock'))))) discover();
    if(changes.some(x=>[...x.addedNodes].some(n=>n.nodeType===1&&
      (n.matches?.('.result-wrap, .game__result, .round__app .result')||n.querySelector?.('.result-wrap, .game__result')))))notify();
  }).observe(document.documentElement,{childList:true,subtree:true});
  window.addEventListener('pageshow', notify);
  // Android can resume an unchanged board without a DOM mutation.
  document.addEventListener('visibilitychange', () => {
    if(!document.hidden&&document.querySelector('cg-board'))notify();
  });
})();
