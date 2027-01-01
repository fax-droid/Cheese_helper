// ChessA practice edition. Each Firefox MAIN-world entry point is self-contained.
// Access is limited to training paths. No connection to a game server, account,
// or private move controller is required. Loopback hosts are for browser tests.
function isChessComPractice(url){
 try{
  const location=new URL(url);
  const route=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:play\/computer(?:\/[^/]*)*|analysis(?:\/[^/]*)*|practice(?:\/[^/]*)*|puzzles?(?:\/(?:problem|rated|daily|training|\d+))*|puzzles?\/)\/?$/i;
 const allowed=(location.protocol==='https:'&&/^(www\.)?chess\.com$/i.test(location.hostname))||
  (location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname));
  return allowed&&route.test(location.pathname);
 }catch(_err){return false;}
}
function readChessCom(origin,checkFinished=true,previousChess960=false,forcedChess960=false,settledPuzzle=''){
 const out={fen:'',source:'Chess.com practice',bridge:'Chess.com board',orientation:'white',variant:'standard',error:'',confidence:'estimated',turnSource:'',placement:'',hidden:!!document.hidden,clockTop:'',clockBottom:'',gameFinished:false,postGameResult:'',postGameKey:location.pathname,puzzleIdentity:'',inputBusy:false,openingMove:null};
 const fail=error=>({...out,fen:'',error});
 const route=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:play\/computer(?:\/[^/]*)*|analysis(?:\/[^/]*)*|practice(?:\/[^/]*)*|puzzles?(?:\/(?:problem|rated|daily|training|\d+))*|puzzles?\/)\/?$/i;
 const allowed=(location.protocol==='https:'&&/^(www\.)?chess\.com$/i.test(location.hostname))||
  (location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname));
 if(location.origin!==origin||!allowed||!route.test(location.pathname))return fail('Choose a computer, practice or analysis board.');
 /* inline practiceBoard */
 const {board,black,rect,token:boardToken}=practiceBoard();
 if(!board)return fail('No visible Chess.com board.');
 out.boardToken=boardToken;out.page=location.href;
 out.orientation=black?'black':'white';
 if(!window.__chessAComInputActivity){
  const active=window.__chessAComInputActivity={buttons:0,at:0};
  const up=e=>{if(e.isTrusted&&active.buttons){active.buttons=0;active.at=Date.now();}};
  document.addEventListener('pointerdown',e=>{
   if(e.isTrusted&&e.target?.closest?.('wc-chess-board,chess-board')){
    active.buttons=e.buttons||1;active.at=Date.now();
   }
  },true);
  for(const name of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(name,up,true);
  window.addEventListener('blur',up,true);
 }
 const activity=window.__chessAComInputActivity;
 out.inputBusy=!!activity.buttons||Date.now()-activity.at<400;
 const seen=el=>!!el&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0;
 const puzzle=/\/puzzles?(?:\/|$)/i.test(location.pathname);
 const puzzleId=puzzle?(document.querySelector('[data-puzzle-id]')?.getAttribute('data-puzzle-id')||location.pathname.match(/\/(\d+)\/?$/)?.[1]):'';
 const clocks=[...document.querySelectorAll('.clock-component, .clock-white, .clock-black, [data-player-color].clock')].filter(seen);
 const textClock=el=>{
  const node=el.querySelector('.clock-time-monospace, .clock-time, [data-cy="clock-time"], time')||el;
  return String(node.textContent||'').trim().replace(/\s/g,'').match(/(?:\d+:)?\d{1,2}:\d\d(?:[.,]\d+)?/)?.[0]||'';
 };
 const activeTurns=new Set();
 for(const el of clocks){
  const white=el.classList.contains('clock-white')||el.dataset.playerColor==='white';
  const dark=el.classList.contains('clock-black')||el.dataset.playerColor==='black';
  if(white===dark)continue;
  const slot=dark===black?'clockBottom':'clockTop';
  if(!out[slot])out[slot]=textClock(el);
  if(el.classList.contains('clock-player-turn')||el.classList.contains('running'))activeTurns.add(white?'w':'b');
 }
 const resultOf=el=>{
  const label=(el.getAttribute('data-result')||el.querySelector?.('[data-cy="game-over-header"], .game-over-modal-header-component, [data-result], h1, h2')?.textContent||el.textContent||'').trim().replace(/\s+/g,' ').replace(/[–—]/g,'-');
  if(/(?:^|\s)1\s*-\s*0(?:\s|$)|white (?:wins?|won|is victorious)|weiß (?:gewinnt|hat gewonnen)/i.test(label))return 'white';
  if(/(?:^|\s)0\s*-\s*1(?:\s|$)|black (?:wins?|won|is victorious)|schwarz (?:gewinnt|hat gewonnen)/i.test(label))return 'black';
  if(/draw|stalemate|remis|patt|(?:½|1\/2)\s*-\s*(?:½|1\/2)/i.test(label))return 'draw';
  if(/you (?:win|won)|du hast gewonnen/i.test(label))return black?'black':'white';
  if(/you (?:lose|lost)|du hast verloren/i.test(label))return black?'white':'black';
  return '';
 };
 if(checkFinished){
  const dialog=[...document.querySelectorAll('.game-over-modal-shell-container, .game-over-modal-container, .game-over-modal-content, .modal-game-over-component, [data-cy="game-over-modal-content"], [data-cy="game-over-header"]')].find(seen);
  if(dialog){out.gameFinished=true;out.postGameResult=resultOf(dialog);}
  if(!dialog&&/\/play\/computer(?:\/|$)/i.test(location.pathname)){
   const result=[...document.querySelectorAll('wc-simple-move-list .game-result,wc-move-list .game-result')].find(el=>seen(el)&&resultOf(el));
   if(result){out.gameFinished=true;out.postGameResult=resultOf(result);}
  }
  if(puzzle&&[...document.querySelectorAll('[data-cy="next-puzzle"], [data-cy="puzzle-next"], .puzzle-feedback-complete')].some(seen)){
   out.gameFinished=true;out.postGameResult='puzzle';
  }
 }
 const root=board.querySelector('.piece')?board:board.shadowRoot||board;
 if(root.querySelector('.piece.dragging,.piece.animating,.piece.fading,.promotion-piece'))return fail('Board animating or promotion in progress.');
 const sq=el=>String(el.getAttribute('class')||'').match(/(?:^|\s)square-([1-8])([1-8])(?:\s|$)/);
 const squares=Array(64).fill('');
 for(const el of root.querySelectorAll('.piece')){
  const pair=sq(el),piece=String(el.getAttribute('class')||'').match(/(?:^|\s)([wb])([kqrbnp])(?:\s|$)/);
  if(!pair||!piece)return fail('Board is incomplete during redraw.');
  const i=(8-Number(pair[2]))*8+Number(pair[1])-1;
  if(squares[i])return fail('Board animating a capture.');
  squares[i]=piece[1]==='w'?piece[2].toUpperCase():piece[2];
 }
 if(squares.filter(p=>p==='K').length!==1||squares.filter(p=>p==='k').length!==1)return fail('Board is incomplete. Waiting for both kings.');
 const rows=Array.from({length:8},(_,i)=>squares.slice(i*8,8*(i+1)).map(x=>x||'.').join('').replace(/\.+/g,m=>String(m.length)));
 out.placement=rows.join('/');
 if(puzzle){
  out.puzzleIdentity=puzzleId?'id:'+puzzleId:'board:'+out.placement;
  out.postGameKey+='|puzzle|'+out.puzzleIdentity;
 }
 const home=rows[7],start=rows[1]==='pppppppp'&&rows[6]==='PPPPPPPP'&&rows.slice(2,6).every(x=>x==='8')&&home.toLowerCase()===rows[0]&&[...home].sort().join('')==='BBKNNQRR';
 const standard=start&&home==='RNBQKBNR';
 const frcStart=start&&!standard&&home.indexOf('R')<home.indexOf('K')&&home.lastIndexOf('R')>home.indexOf('K')&&(home.indexOf('B')%2!==home.lastIndexOf('B')%2);
 let exact=null;
 // Trust an exposed FEN only when its placement matches the visible board.
 for(const read of [()=>board.game?.getFEN?.(),()=>board.controller?.getFEN?.(),()=>board.getAttribute('data-fen'),()=>board.getAttribute('fen'),()=>document.querySelector('[data-cy="fen-input"],input[aria-label="FEN"]')?.value]){
  try{
   const f=String(read()||'').trim().split(/\s+/);
   if(f[0]===out.placement&&[4,6].includes(f.length)&&/^[wb]$/.test(f[1])&&/^(?:-|[KQkqA-Ha-h]{1,8})$/.test(f[2])&&/^(?:-|[a-h][36])$/.test(f[3])&&
    (f.length===4||(/^\d{1,5}$/.test(f[4])&&/^[1-9]\d{0,4}$/.test(f[5])))){
    exact=f;break;
   }
  }catch(_ignored){}
 }
 if(forcedChess960||frcStart||/[A-Ha-h]/.test(exact?.[2]||'')||(!standard&&previousChess960)||
    /chess-?960|fischer-?random/i.test(location.pathname+' '+(board.dataset.variant||'')+' '+(board.getAttribute('variant')||''))||
    document.querySelector('[data-variant="chess960"],[data-variant="chess-960"]'))out.variant='chess960';
 const list=document.querySelector('wc-simple-move-list,wc-move-list,.move-list,.vertical-move-list')||document.getElementById('board-layout-sidebar');
 let nodes=list?[...list.querySelectorAll('.main-line-ply')]:[];
 if(!nodes.length&&list)nodes=[...list.querySelectorAll('.node')].filter(n=>!n.querySelector('.node')&&!n.closest('.variation,.variation-line'));
 const current=nodes.findIndex(n=>n.matches('.selected,.current,.active,[aria-current="true"]'));
 const history=current<0?nodes:nodes.slice(0,current+1);
 if(history.length>0&&history.length<=400){
  const san=node=>{
   if(node.nodeType===3)return node.nodeValue;
   if(node.dataset?.figurine)return node.dataset.figurine;
   if(node.matches?.('.move-number,.move-time,.timestamp,.annotation'))return '';
   return [...node.childNodes].map(san).join('');
  };
  const clean=n=>san(n).replace(/\s+/g,'').replace(/^\d+\.+/,'').replace(/[!?]+$/,'')
    .replace(/[♔♕♖♗♘♚♛♜♝♞]/g,p=>'KQRBNKQRBN'['♔♕♖♗♘♚♛♜♝♞'.indexOf(p)]).slice(0,20);
  if(!exact||history.length<=6)out.moves=history.map(clean);
  if(history.length<=6)out.openingLine=out.moves;
 }
 if(exact){
  out.confidence='exact';out.turnSource='board FEN';
  out.openingMove=exact[5]?Number(exact[5]):standard||frcStart?1:null;
  out.fen=exact.slice(0,4).join(' ')+' '+(exact[4]||0)+' '+(exact[5]||1);
  return out;
 }
 let turn='',ep='-',rights='';
 try{
  const value=board.game?.getTurn?.()??board.dataset.turn;
  const side=value===1?'w':value===2||value===-1?'b':String(value||'').toLowerCase();
  if(['white','black','w','b'].includes(side)){turn=side[0];out.turnSource='board turn';}
 }catch(_ignored){}
 if(!turn&&activeTurns.size===1){turn=[...activeTurns][0];out.turnSource='active clock';}
 const highlights=[...root.querySelectorAll('.highlight')].map(sq).filter(Boolean).map(m=>(8-Number(m[2]))*8+Number(m[1])-1);
 if(highlights.length===2){
  const occupied=highlights.filter(i=>squares[i]);
  if(occupied.length===1){
   const dest=occupied[0],p=squares[dest],next=p===p.toUpperCase()?'b':'w';
   if(!turn){turn=next;out.turnSource='last move';}
   if(next===turn&&Math.abs(highlights[0]-highlights[1])===16&&((p==='P'&&dest>>3===4)||(p==='p'&&dest>>3===3)))ep='abcdefgh'[dest%8]+(p==='P'?'3':'6');
  }
 }
 if(!turn&&(standard||frcStart)){turn='w';out.turnSource='starting position';}
 if(!turn&&puzzle&&settledPuzzle&&settledPuzzle===out.puzzleIdentity){
  turn=out.orientation[0];out.turnSource='settled puzzle';
 }
 if(!turn)return fail('Waiting for reliable side to move from the board, clock or last move.');
 if(standard)rights='KQkq';
 else if(frcStart){
  const letters='ABCDEFGH'[home.lastIndexOf('R')]+'ABCDEFGH'[home.indexOf('R')];
  rights=letters+letters.toLowerCase();
 }
 // Without castling evidence use a conservative fallback. Never grant rights
 // to a king or rook that might have moved earlier in an unknown game.
 out.openingMove=standard||frcStart?1:null;
 out.fen=out.placement+' '+turn+' '+(rights||'-')+' '+ep+' 0 1';
 return out;
}

// Use ordinary browser input only. Validation and confirmation are handled
// by the shared host before and after each attempt.
async function playChessCom(uci,method,origin,expectedFen='',expectedBoard='',expectedPage='',expectedOrientation='',targetPlacement=''){
 const fail=(error,retryable=false)=>({ok:false,error,method,retryable});
 const route=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:play\/computer(?:\/[^/]*)*|analysis(?:\/[^/]*)*|practice(?:\/[^/]*)*|puzzles?(?:\/(?:problem|rated|daily|training|\d+))*|puzzles?\/)\/?$/i;
 const allowed=(location.protocol==='https:'&&/^(www\.)?chess\.com$/i.test(location.hostname))||
  (location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname));
 if(location.origin!==origin||!allowed||!route.test(location.pathname))return fail('Practice page changed.');
 if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)||!['DOM click','DOM drag'].includes(method))return fail('Invalid practice move.');
 /* inline practiceBoard */
 const {board,black,rect,token:boardToken}=practiceBoard();
 if(!board)return fail('No visible Chess.com board.');
 const active=()=>{const a=window.__chessAComInputActivity;return a&&(a.buttons||Date.now()-a.at<400);};
 if(active())return fail('Manual board interaction in progress.',true);
 const getPlacement=()=>{
  const root=board.querySelector('.piece')?board:board.shadowRoot||board;
  const rows=Array.from({length:8},()=>Array(8).fill('.'));
  for(const el of root.querySelectorAll('.piece')){
   const cls=String(el.getAttribute('class')||''),pos=cls.match(/\bsquare-([1-8])([1-8])\b/),p=cls.match(/\b([wb])([kqrbnp])\b/);
   if(!pos||!p||/\b(dragging|animating|fading)\b/.test(cls))return '';
   const row=rows[8-Number(pos[2])],file=Number(pos[1])-1;
   if(row[file]!=='.')return '';
   row[file]=p[1]==='w'?p[2].toUpperCase():p[2];
  }
  return rows.map(row=>row.join('').replace(/\.+/g,m=>String(m.length))).join('/');
 };
 if(expectedFen&&getPlacement()!==expectedFen.split(' ')[0])return fail('Board changed before input.');
 const xy=s=>{
  const col='abcdefgh'.indexOf(s[0]),row=8-Number(s[1]);
  return {x:rect.left+(black?7.5-col:col+.5)*rect.width/8,y:rect.top+(black?7.5-row:row+.5)*rect.height/8};
 };
 const own=el=>!!el&&(board.contains(el)||el.getRootNode()?.host===board);
 const at=p=>{
  const el=document.elementFromPoint(p.x,p.y);
  return el===board&&board.shadowRoot?.elementFromPoint?.(p.x,p.y)||el;
 };
 const sameBoard=()=>{
  if(active()||!board.isConnected||expectedPage&&location.href!==expectedPage||
     expectedBoard&&expectedBoard!==boardToken||expectedOrientation&&expectedOrientation!==(black?'black':'white'))return false;
  const now=practiceBoard();
  if(now.board!==board||now.token!==boardToken||now.black!==black||
     ['width','height','left','top'].some(k=>Math.abs(now.rect[k]-rect[k])>2))return false;
  if(/\/play\/computer(?:\/|$)/i.test(location.pathname)&&
     [...document.querySelectorAll('wc-simple-move-list .game-result,wc-move-list .game-result')].some(el=>el.getBoundingClientRect().width&&/(?:1|0|½)\s*[-–—]\s*(?:1|0|½)/.test(el.textContent)))return false;
  return ![...document.querySelectorAll('.game-over-modal-shell-container,.game-over-modal-container,.game-over-modal-content,.modal-game-over-component,[data-cy="game-over-header"],[data-cy="game-over-modal-content"]')].some(el=>el.getBoundingClientRect().width);
 };
 if(!sameBoard())return fail('Practice board changed before input.',true);
 const a=xy(uci.slice(0,2)),b=xy(uci.slice(2,4)),from=at(a),to=at(b);
 if(!own(from)||!own(to))return fail('Board covered or outside the visible page.',true);
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const send=(el,type,p,held)=>{
  const opts={bubbles:true,cancelable:true,composed:true,view:window,clientX:p.x,clientY:p.y,
   button:type==='move'?-1:0,buttons:held?1:0,altKey:!!uci[4]&&uci[4]!=='q',
   pointerId:1,isPrimary:true,pointerType:'mouse'};
  if(typeof PointerEvent!=='undefined'&&!el.dispatchEvent(new PointerEvent('pointer'+type,opts)))return;
  if(type!=='cancel'&&el.isConnected)el.dispatchEvent(new MouseEvent('mouse'+type,{...opts,button:0}));
 };
 const begin=p=>{send(at(p),'move',p,false);send(at(p),'down',p,true);};
 const end=p=>send(at(p)||board,'up',p,false);
 const dragValid=()=>{
  if(!sameBoard())return false;
  const [before,turn]=expectedFen.split(' ');
  try{
   const fen=board.game?.getFEN?.()||board.controller?.getFEN?.()||board.dataset.fen||board.getAttribute('fen');
   if(fen){const [position,side]=fen.split(' ');if(position!==before||side!==turn)return false;}
   if(board.dataset.turn&&board.dataset.turn[0]!==turn)return false;
  }catch(_ignored){return false;}
  const actual=getPlacement();
  if(actual)return actual===before;
  // Only the moving piece may leave its original square during a drag.
  const root=board.querySelector('.piece')?board:board.shadowRoot||board;
  const original=before.replaceAll('/','').replace(/[1-8]/g,x=>'.'.repeat(Number(x))).split('');
  const start=(8-Number(uci[1]))*8+'abcdefgh'.indexOf(uci[0]);
  let dragged=false;
  for(const piece of root.querySelectorAll('.piece')){
   const pos=piece.className.match(/\bsquare-([1-8])([1-8])\b/),p=piece.className.match(/\b([wb])([kqrbnp])\b/);
   if(!pos||!p||piece.matches('.animating,.fading'))return false;
   let i=(8-Number(pos[2]))*8+Number(pos[1])-1;
   if(piece.matches('.dragging')){if(dragged)return false;dragged=true;i=start;}
   if(original[i]!== (p[1]==='w'?p[2].toUpperCase():p[2]))return false;
   original[i]='.';
  }
  return dragged&&original.every(x=>x==='.');
 };
 const cancel=()=>{
  if(board.isConnected&&!active()){send(board,'cancel',a,false);send(board,'up',a,false);}
  return fail('Move interrupted before release.',true);
 };
 try{
  if(method==='DOM drag'){
   if(document.hidden)return fail('Drag paused on hidden board.');
   begin(a);
   await pause(28);
   if(!dragValid())return cancel();
   const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
   if(!own(at(mid)))return cancel();
   send(at(mid),'move',mid,true);
   await pause(28);
   if(!dragValid()||!own(at(b)))return cancel();
   send(at(b),'move',b,true);
   await pause(28);
   if(!dragValid()||!own(at(b)))return cancel();
   end(b);
  }else{
   begin(a);end(a);
   if(!sameBoard()||!own(at(b))||getPlacement()!==expectedFen.split(' ')[0])return fail('Destination or position changed.',true);
   begin(b);end(b);
  }
  if(uci[4]){
   const token=(uci[3]==='8'?'w':'b')+uci[4];
   const selector='.promotion-piece.'+token+', .promotion-window .'+token+', [data-promotion="'+uci[4]+'"]';
   const chosen=()=>targetPlacement&&getPlacement()===targetPlacement;
   let selected=false;
   for(let i=0;i<32;i++){
    if(chosen())return {ok:true,method};
    if(!sameBoard())return fail('Practice board changed during promotion.',true);
    const el=board.querySelector(selector)||board.shadowRoot?.querySelector(selector)||document.querySelector('.promotion-window .'+token);
    if(el&&el.getBoundingClientRect().width>0){el.click();selected=true;break;}
    await pause(32);
   }
   if(!selected&&!chosen())return fail('Waiting for the promotion choice or a confirmed promoted piece.',true);
  }
  return {ok:true,method};
 }catch(e){return fail(e.message);}
}
function pressChessCom(origin,action,expectedGameKey,expectedResult){
 const fail=error=>({ok:false,error});
 const route=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:play\/computer(?:\/[^/]*)*|analysis(?:\/[^/]*)*|practice(?:\/[^/]*)*|puzzles?(?:\/(?:problem|rated|daily|training|\d+))*|puzzles?\/)\/?$/i;
 const allowed=(location.protocol==='https:'&&/^(www\.)?chess\.com$/i.test(location.hostname))||
  (location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname));
 if(location.origin!==origin||!allowed||!route.test(location.pathname)||expectedGameKey?.split('|puzzle|')[0]!==location.pathname)return fail('Practice page changed.');
 /* inline practiceBoard */
 const {board,black,rect,token:boardToken}=practiceBoard();
 if(!board)return fail('No visible practice board.');
 const visible=el=>!!el&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0&&!el.disabled&&!el.closest('[hidden],[aria-disabled=true]');
 const puzzle=expectedResult==='puzzle'&&/\/puzzles?(?:\/|$)/i.test(location.pathname);
 const dialog=[...document.querySelectorAll('.game-over-modal-shell-container, .game-over-modal-container, .game-over-modal-content, .modal-game-over-component, [data-cy="game-over-modal-content"], [data-cy="game-over-header"]')].find(visible);
 const resultOf=el=>{
  const label=(el.getAttribute('data-result')||el.querySelector?.('[data-cy="game-over-header"], .game-over-modal-header-component, [data-result], h1, h2')?.textContent||el.textContent||'').trim().replace(/\s+/g,' ').replace(/[–—]/g,'-');
  if(/(?:^|\s)1\s*-\s*0(?:\s|$)|white (?:wins?|won|is victorious)|weiß (?:gewinnt|hat gewonnen)/i.test(label))return 'white';
  if(/(?:^|\s)0\s*-\s*1(?:\s|$)|black (?:wins?|won|is victorious)|schwarz (?:gewinnt|hat gewonnen)/i.test(label))return 'black';
  if(/draw|stalemate|remis|patt|(?:½|1\/2)\s*-\s*(?:½|1\/2)/i.test(label))return 'draw';
  if(/you (?:win|won)|du hast gewonnen/i.test(label))return black?'black':'white';
  if(/you (?:lose|lost)|du hast verloren/i.test(label))return black?'white':'black';
  return '';
 };
 if(!puzzle&&(!dialog||!expectedResult||resultOf(dialog)!==expectedResult))return fail('Result no longer visible.');
 if(action!=='newgame')return fail('No supported chat preset on this practice board.');
 if(!puzzle&&!/\/(?:play\/computer|practice)(?:\/|$)/i.test(location.pathname))return fail('No automatic rematch on analysis boards.');
 if(puzzle){
  const key=expectedGameKey.split('|puzzle|')[1]||'';
  const id=document.querySelector('[data-puzzle-id]')?.getAttribute('data-puzzle-id')||location.pathname.match(/\/(\d+)\/?$/)?.[1];
  const getPlacement=()=>{
  const root=board.querySelector('.piece')?board:board.shadowRoot||board;
  const rows=Array.from({length:8},()=>Array(8).fill('.'));
  for(const el of root.querySelectorAll('.piece')){
   const cls=String(el.getAttribute('class')||''),pos=cls.match(/\bsquare-([1-8])([1-8])\b/),p=cls.match(/\b([wb])([kqrbnp])\b/);
   if(!pos||!p||/\b(dragging|animating|fading)\b/.test(cls))return '';
   const row=rows[8-Number(pos[2])],file=Number(pos[1])-1;
   if(row[file]!=='.')return '';
   row[file]=p[1]==='w'?p[2].toUpperCase():p[2];
  }
  return rows.map(row=>row.join('').replace(/\.+/g,m=>String(m.length))).join('/');
 };
  if(key!==(id?'id:'+id:'board:'+getPlacement()))return fail('Puzzle changed.');
 }
 const scope=puzzle?document:dialog;
 const pattern=puzzle?/^(?:next puzzle|continue|nächste aufgabe|nächstes rätsel|weiter)$/i:/^(?:rematch|play again|retry|new game|neue partie|nochmal spielen|revanche|erneut spielen)$/i;
 const control=[...scope.querySelectorAll('button,[role="button"]')].find(el=>{
  const label=String(el.getAttribute('aria-label')||el.textContent||'').trim();
  return visible(el)&&!el.closest('a[href]')&&(pattern.test(label)||(puzzle?/^(?:next-puzzle|puzzle-next)$/:/^(?:rematch-button|game-over-rematch-button)$/).test(el.dataset.cy||''));
 });
 if(!control)return fail('No available practice continuation button.');
 control.click();return {ok:true,action,label:String(control.textContent||'').trim()};
}
function pressChessComPuzzle(origin,path,puzzleKey,step,initialPlacement){
 const fail=error=>({ok:false,error});
 const route=/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:play\/computer(?:\/[^/]*)*|analysis(?:\/[^/]*)*|practice(?:\/[^/]*)*|puzzles?(?:\/(?:problem|rated|daily|training|\d+))*|puzzles?\/)\/?$/i;
 const allowed=(location.protocol==='https:'&&/^(www\.)?chess\.com$/i.test(location.hostname))||
  (location.protocol==='http:'&&['127.0.0.1','localhost'].includes(location.hostname));
 if(location.origin!==origin||!allowed||location.pathname!==path||!route.test(path)||!(/\/puzzles?(?:\/|$)/i.test(path))||!['view','next'].includes(step))return fail('Puzzle page changed.');
 /* inline practiceBoard */
 const {board,black,rect,token:boardToken}=practiceBoard();
 if(!board)return fail('No visible puzzle board.');
 const getPlacement=()=>{
  const root=board.querySelector('.piece')?board:board.shadowRoot||board;
  const rows=Array.from({length:8},()=>Array(8).fill('.'));
  for(const el of root.querySelectorAll('.piece')){
   const cls=String(el.getAttribute('class')||''),pos=cls.match(/\bsquare-([1-8])([1-8])\b/),p=cls.match(/\b([wb])([kqrbnp])\b/);
   if(!pos||!p||/\b(dragging|animating|fading)\b/.test(cls))return '';
   const row=rows[8-Number(pos[2])],file=Number(pos[1])-1;
   if(row[file]!=='.')return '';
   row[file]=p[1]==='w'?p[2].toUpperCase():p[2];
  }
  return rows.map(row=>row.join('').replace(/\.+/g,m=>String(m.length))).join('/');
 };
 const id=document.querySelector('[data-puzzle-id]')?.getAttribute('data-puzzle-id')||path.match(/\/(\d+)\/?$/)?.[1];
 if(puzzleKey!==(id?'id:'+id:'board:'+initialPlacement))return fail('Puzzle changed.');
 if((step==='view'||!id)&&getPlacement()!==initialPlacement)return fail('Puzzle position changed.');
 const pattern=step==='view'?/^(?:show solution|view solution|see solution|lösung anzeigen|lösung ansehen)$/i:/^(?:next puzzle|continue|nächste aufgabe|nächstes rätsel|weiter)$/i;
 const el=[...document.querySelectorAll('button,[role="button"]')].find(e=>!e.closest('a[href], [hidden], [aria-disabled=true]')&&!e.disabled&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&pattern.test((e.getAttribute('aria-label')||e.textContent||'').trim()));
 if(!el)return fail('No puzzle control available.');
 el.click();return {ok:true,action:step,label:el.textContent.trim()};
}

// Content-script watcher, installed in the isolated extension world only.
function installChessComWatch(){
 if(globalThis.__chessAComWatch)return;
 globalThis.__chessAComWatch=true;
 const watched=new WeakSet(),watchedClocks=new WeakSet(),watchedLists=new WeakSet();
 const listSelector='wc-simple-move-list,wc-move-list,.move-list,.vertical-move-list';
 const boardSelector='wc-chess-board,chess-board';
 const clockSelector='.clock-component,.clock-black,.clock-white,[data-player-color].clock';
 const ends='.game-over-modal-shell-container, .game-over-modal-container, .game-over-modal-content, .modal-game-over-component, [data-cy="game-over-modal-content"], [data-cy="game-over-header"],[data-cy="next-puzzle"],[data-cy="puzzle-next"]';
 const send=message=>{if(isChessComPractice(location.href))browser.runtime.sendMessage(message).catch(()=>{});};
 let last=0,timer=null,lastClock='',lastTurn='';
 function notify(){
  if(timer!==null||!isChessComPractice(location.href))return;
  const changedAt=Date.now();
  const post=()=>{timer=null;last=Date.now();send({type:'BOARD_CHANGED',changedAt});};
  if(last+32<=changedAt)post();else timer=setTimeout(post,last+32-changedAt);
 }
 function clocks(){
  if(!isChessComPractice(location.href))return;
  /* inline practiceBoard */
  const {board,black}=practiceBoard();
  if(!board)return;
  const event={type:'CLOCK_UPDATE',orientation:black?'black':'white',clockTop:'',clockBottom:''};
  let turn='';
  for(const el of document.querySelectorAll(clockSelector)){
   if(el.closest('[hidden],[aria-hidden=true]')||!el.getBoundingClientRect().width)continue;
   const dark=el.classList.contains('clock-black')||el.dataset.playerColor==='black';
   const light=el.classList.contains('clock-white')||el.dataset.playerColor==='white';
   if(light===dark)continue;
   const node=el.querySelector('.clock-time-monospace,.clock-time,[data-cy="clock-time"],time')||el;
   const slot=dark===black?'clockBottom':'clockTop';
   const clock=String(node.textContent||'').replace(/\s/g,'').match(/(?:\d+:)?\d{1,2}:\d\d(?:[.,]\d+)?/)?.[0]||'';
   if(!event[slot])event[slot]=clock.replace(',','.');
   if(el.classList.contains('clock-player-turn')||el.classList.contains('running'))turn=light?'w':'b';
  }
  if(turn&&turn!==lastTurn)send({type:'BOARD_CHANGED',changedAt:Date.now(),running:turn});
  lastTurn=turn;
  const key=event.orientation+'|'+event.clockTop+'|'+event.clockBottom;
  if(key!==lastClock){lastClock=key;send(event);}
 }
 function discover(){
  if(!isChessComPractice(location.href))return;
  for(const board of document.querySelectorAll(boardSelector)){
   if(watched.has(board))continue;
   watched.add(board);
   const watcher=new MutationObserver(changes=>{
    if(changes.some(x=>x.target===board))clocks();
    notify();
   });
   const options={childList:true,subtree:true,attributes:true,attributeFilter:['class','fen','data-fen','orientation','data-orientation','data-variant','data-game-id','data-turn']};
   watcher.observe(board,options);
   if(board.shadowRoot)watcher.observe(board.shadowRoot,options);
   notify();
  }
  for(const list of document.querySelectorAll(listSelector)){
   if(watchedLists.has(list))continue;
   watchedLists.add(list);
   new MutationObserver(notify).observe(list,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','aria-current']});
   notify();
  }
  for(const clock of document.querySelectorAll(clockSelector)){
   if(watchedClocks.has(clock))continue;
   watchedClocks.add(clock);
   new MutationObserver(clocks).observe(clock,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','data-player-color']});
  }
  clocks();
 }
 discover();
 new MutationObserver(changes=>{
  if(!isChessComPractice(location.href))return;
  const added=changes.flatMap(x=>[...x.addedNodes]).filter(n=>n.nodeType===1);
  const addedMatch=selector=>added.some(el=>el.matches(selector)||el.querySelector(selector));
  if(addedMatch(boardSelector+','+clockSelector+','+listSelector))discover();
  if(addedMatch(ends))notify();
 }).observe(document.documentElement,{childList:true,subtree:true});
 let url=location.href;
 setInterval(()=>{if(url!==location.href){url=location.href;discover();notify();}},650);
 window.addEventListener('pageshow',discover);
 window.addEventListener('popstate',discover);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){discover();notify();}});
}
