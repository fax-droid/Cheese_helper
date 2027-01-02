const promoSelector='.promotion-window,.promotion-piece,[data-promotion]';
// Inlined at package time. Firefox serializes each MAIN-world entry point
// separately, so it cannot close over helpers from the background script.
const boardSelector='wc-chess-board,chess-board,#board-play-computer,#board-single,#board-play,#board-analysis-board';
function practiceBoard(){
 const scores={'board-play-computer':2,'board-single':2,'board-play':2,'board-analysis-board':2};
 if(/\/analysis(?:\/|$)/i.test(location.pathname))scores['board-analysis-board']=3;
 const identity=window.__chessAComBoards??={ids:new WeakMap(),next:0};
 let best;
 function search(tree){
  for(const el of tree.querySelectorAll(boardSelector)){
   if(!el.matches('wc-chess-board,chess-board')&&el.querySelector('wc-chess-board,chess-board'))continue;
   const rect=el.getBoundingClientRect();
   if(rect.width<64||rect.height<64||!shown(el))continue;
   for(const root of [el.shadowRoot,el]){
    if(!root)continue;
    const complete=root.querySelector('.piece.wk[class*="square-"]')&&root.querySelector('.piece.bk[class*="square-"]');
    const onScreen=rect.bottom>0&&rect.right>0&&rect.left<innerWidth&&rect.top<innerHeight;
    const score=(complete?32:0)+(onScreen?8:0)+(scores[el.id]||0)+(el.closest('[aria-hidden=true]')?0:4);
    if(!best||score>best.score||score===best.score&&rect.width>best.rect.width)
     best={board:el,root,rect,score};
    if(complete)break;
   }
  }
 }
 search(document);
 if(identity.nested?.host?.isConnected)search(identity.nested);
 if(!best||best.score<32){
  // Walk open component trees only when normal discovery has no playable board.
  function nested(parent){
   for(const el of parent.querySelectorAll('*'))if(el.shadowRoot){
    search(el.shadowRoot);
    if(best?.score>=32)return;
    nested(el.shadowRoot);
   }
  }
  nested(document);
 }
 if(!best)return {};
 const {board,root,rect}=best;
 identity.nested=board.getRootNode()===document?null:board.getRootNode();
 let black=board.classList.contains('flipped')||board.getAttribute('orientation')==='black'||board.getAttribute('data-orientation')==='black';
 // Some boards flip the children without exposing a .flipped class.
 // Require two independent square centers before relying on geometry.
 let votes=0;
 for(const p of root.querySelectorAll('.piece:not(.dragging):not(.animating):not(.fading)')){
  if(p.closest(promoSelector))continue;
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
 if(!identity.ids.has(board))identity.ids.set(board,++identity.next);
 const token=performance.timeOrigin+'-'+String(identity.ids.get(board))+'-'+String(board.dataset.gameId||'').slice(0,64);
 return {board,root,rect,black,token};
}

function shown(el){
 if(el.closest('[hidden]'))return false;
 const r=el.getBoundingClientRect();
 return !!(r.width&&r.height&&getComputedStyle(el).visibility==='visible'&&
  (!el.checkVisibility||el.checkVisibility({opacityProperty:true})));
}
// Never take an option from a preview board. A detached picker must overlap
// this board, including when its controls live in a portal outside the board.
function promoOptions(board,rect){
 const options=[];
 for(const root of new Set([board.shadowRoot,board.getRootNode(),document])){
  if(!root)continue;
  for(const el of root.querySelectorAll(promoSelector+ ',.promotion-window :is(button,.piece,[data-piece],[data-figure],[data-type],.wq,.wr,.wb,.wn,.bq,.br,.bb,.bn)')){
   if(el.matches('.promotion-window:empty'))continue;
   const owner=el.closest(boardSelector)||el.getRootNode().host;
   if(owner&&owner!==board||!shown(el))continue;
   if(!owner){
    const r=el.getBoundingClientRect();
    if(!el.closest('.promotion-window,.promotion-piece')||r.left>=rect.right||r.top>=rect.bottom||r.right<=rect.left||r.bottom<=rect.top)continue;
   }
   options.push(el);
  }
 }
 return options;
}
