// Inlined at package time. Firefox serializes each MAIN-world entry point
// separately, so it cannot close over helpers from the background script.
function practiceBoard(){
 const wanted=/\/play\/computer(?:\/|$)/i.test(location.pathname)?'board-play-computer':
  /\/analysis(?:\/|$)/i.test(location.pathname)?'board-analysis-board':'';
 const best=[...document.querySelectorAll('wc-chess-board,chess-board')]
  .filter(el=>!el.closest('[hidden],[aria-hidden=true]')&&getComputedStyle(el).visibility!=='hidden')
  .map(el=>({el,rect:el.getBoundingClientRect()}))
  .filter(({rect})=>rect.width>=100&&rect.height>=100)
  .sort((a,b)=>Number(!!wanted&&b.el.id===wanted)-Number(!!wanted&&a.el.id===wanted)||
     b.rect.width*b.rect.height-a.rect.width*a.rect.height)[0];
 if(!best)return {};
 const {el:board,rect}=best;
 const root=board.querySelector('.piece')?board:board.shadowRoot||board;
 let black=board.classList.contains('flipped')||board.getAttribute('orientation')==='black'||board.getAttribute('data-orientation')==='black';
 // Some boards flip the children without exposing a .flipped class.
 // Require two independent square centers before relying on geometry.
 let votes=0;
 for(const p of root.querySelectorAll('.piece:not(.dragging):not(.animating):not(.fading)')){
  const m=String(p.className).match(/\bsquare-([1-8])([1-8])\b/);
  if(!m)continue;
  const r=p.getBoundingClientRect();
  if(!r.width||!r.height)continue;
  const x=(r.left+r.width/2-rect.left)*8/rect.width,y=(r.top+r.height/2-rect.top)*8/rect.height;
  const f=Number(m[1])-.5,t=8.5-Number(m[2]);
  if(Math.abs(x-f)<.23&&Math.abs(y-t)<.23)votes++;
  if(Math.abs(8-x-f)<.23&&Math.abs(8-y-t)<.23)votes--;
  if(Math.abs(votes)>=2){black=votes<0;break;}
 }
 const identity=window.__chessAComBoards??={ids:new WeakMap(),next:0};
 if(!identity.ids.has(board))identity.ids.set(board,++identity.next);
 const token=performance.timeOrigin+'-'+String(identity.ids.get(board))+'-'+String(board.dataset.gameId||'').slice(0,64);
 return {board,root,rect,black,token};
}
