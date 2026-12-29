/* Board observation plus optional in-page keyboard move entry. Never moves the PC cursor. */
(() => {
  'use strict';
  if (window.__cheeseContentInstalled) return;
  window.__cheeseContentInstalled = true;
  const types = {king: 'k', queen: 'q', rook: 'r', bishop: 'b', knight: 'n', pawn: 'p'};
  const documentId=crypto.randomUUID();
  let pageToken=crypto.randomUUID(),lastPage='',arrowKey='',expected='',requiredSide='',gameKey='';
  function gameBoard(){
    const choices=[...document.querySelectorAll('cg-board')].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.width>=80&&r.height>=80&&el.isConnected&&getComputedStyle(el).visibility==='visible';
    });
    const main=choices.filter(b=>b.closest('.round__app,.analyse__board,.round__app__board,.puzzle__board,main .cg-wrap')&&!b.closest('.mini-board,.mini-game'));
    const pool=main.length?main:choices;
    pool.sort((a,b)=>b.getBoundingClientRect().width-a.getBoundingClientRect().width);
    if(pool.length>1&&pool[0].getBoundingClientRect().width<=pool[1].getBoundingClientRect().width*1.03)return null;
    return pool[0]||null;
  }
  let lastSent = '';
  let timer;
  let activeBoard = null;
  let currentMove = null;
  let autoAttemptKey = null;
  let pendingNativeEntry = null;
  const boardObserver = new MutationObserver(schedule);
  const wrapObserver = new MutationObserver(schedule);

  // Upstream Lila round/replay renders the completed principal line in
  // <app><qzm>1</qzm><z7yx>e4</z7yx><z7yx>e5</z7yx>...</app>.
  // Earlier/forked frontends may use <move> under a dedicated moves container.
  // Never scrape arbitrary page text: variations, chats and engine lines would
  // corrupt the legal move history. A complete history is checked by Python.
  // Read all known Lila mainline containers. The first matching <app> is not
  // necessarily the active/live game's notation panel (especially in forks).
  // Do not silently accept abbreviated, malformed or black-first histories.
  // Accept SAN from real notation elements, and from PGN-style text in a
  // dedicated *move-list* container. Never search the whole page or chat.
  const sanPattern = /^(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|[O0]-[O0](?:-[O0])?)[+#]?$/;
  function cleanSan(raw) {
    let token = String(raw || '').replace(/½\?/g, '').trim()
      .replace(/^[0-9]+\.{1,3}/, '').replace(/[!?]+$/g, '').trim()
      .replace(/^[\u2654-\u265f]/, symbol => ({
        '♔':'K','♕':'Q','♖':'R','♗':'B','♘':'N',
        '♚':'K','♛':'Q','♜':'R','♝':'B','♞':'N'
      })[symbol] || symbol).replace(/0/g, 'O');
    return sanPattern.test(token) ? token : null;
  }
  function parseStructured(root, moveTag, indexTag) {
    let children = Array.from(root.children || []);
    if (!children.some(el => el.localName?.toLowerCase() === moveTag)) {
      // Some forks wrap the move-number and SAN cells in another element.
      if (typeof root.querySelectorAll !== 'function') return null;
      children = Array.from(root.querySelectorAll(moveTag + ',' + indexTag));
    }
    if (!children.some(el => el.localName?.toLowerCase() === moveTag)) return null;
    let moves=[], lastIndex=0, pairCount=0, numbered=false, broken=false, startPly=0, selectedPly=null;
    for (const el of children) {
      const tag=el.localName?.toLowerCase();
      if(el.closest?.('variation,lines,interrupt,.variation,.comment'))continue;
      if (tag===indexTag) {
        const number=Number(String(el.textContent||'').trim().replace(/\D/g,''));
        if (!Number.isInteger(number) || number<1 ||
            (lastIndex && pairCount!==2) || (!lastIndex && moves.length) ||
            (lastIndex && number!==lastIndex+1) || pairCount>2) {broken=true;break;}
        if (!lastIndex)startPly=(number-1)*2;
        lastIndex=number;pairCount=0;numbered=true;
      } else if (tag===moveTag) {
        const raw=String(el.textContent||'').trim();
        if (raw==='…'||raw==='...') {
          if(moves.length || pairCount || !numbered){broken=true;break;}
          startPly++;pairCount++;continue;
        }
        const token=cleanSan(raw);
        if(!token || (numbered && (!lastIndex || pairCount>=2))){broken=true;break;}
        moves.push(token);pairCount++;
        if(el.classList?.contains?.('a1t')||el.classList?.contains?.('active'))selectedPly=startPly+moves.length;
      }
    }
    return {moves, startPly, selectedPly, complete:!broken && moves.length>0 && startPly===0,
      broken, source:'notation'};
  }
  function parseNotationText(text) {
    if (typeof text!=='string' || text.length>12000) return null;
    // Dedicated notation text only: remove PGN comments, variation branches,
    // NAGs and common game-end markers. Require numbered moves from move 1.
    let clean=text.replace(/\{[^}]*\}/g,' ').replace(/\([^()]*\)/g,' ')
      .replace(/\$\d+/g,' ').replace(/(?:1-0|0-1|1\/2-1\/2|½-½|\*)\s*$/g,' ')
      .replace(/\u2026/g,'...').trim();
    const first=clean.match(/(?:^|\s)(\d+)\s*\.(\.\.)?/);
    if(!first)return null;
    const startPly=(Number(first[1])-1)*2+(first[2]?1:0);
    clean=clean.slice(first.index+first[0].length).replace(/(\d+)\s*\.{1,3}/g,' ');
    const tokens=clean.split(/\s+/).filter(Boolean);
    if(!tokens.length || tokens.length>1000)return null;
    const moves=[];
    for (const part of tokens) {
      const move=cleanSan(part);
      if(!move)return null;
      moves.push(move);
    }
    return {moves,startPly,complete:startPly===0,broken:false,source:'notation'};
  }
  function moveHistory() {
    const sources = [
      ['i5d app','z7yx','qzm'],
      ['.round__app app','z7yx','qzm'],
      ['.round__moves app','z7yx','qzm'],
      ['.moves app','z7yx','qzm'],
      ['app','z7yx','qzm'],
      ['.tview2','move','index'],
      ['.moves','move','index'],
      ['.round__moves','move','index'],
      ['.analyse__moves','move','index'],
      ['.game__moves','move','index']
    ];
    const found=[], partial=[];
    const seen=new Set();
    for(const [selector,moveTag,indexTag] of sources) {
      const roots=typeof document.querySelectorAll==='function' ?
        Array.from(document.querySelectorAll(selector)) : [document.querySelector(selector)].filter(Boolean);
      for(const root of roots){
        if(seen.has(root))continue;
        seen.add(root);
        const item=parseStructured(root,moveTag,indexTag);
        if(!item)continue;
        if(item.complete)found.push(item);
        else if(!item.broken && item.moves.length)partial.push(item);
      }
    }
    // Custom Lila forks sometimes render notation as numbered PGN text,
    // without the upstream custom <z7yx> cells.
    if(!found.length){
      for(const selector of ['.round__moves','.round__app','.game__moves','.analyse__moves',
                              '.tview2','[data-move-list]','.moves']){
        const roots=typeof document.querySelectorAll==='function' ?
          Array.from(document.querySelectorAll(selector)) : [document.querySelector(selector)].filter(Boolean);
        for(const root of roots){
          if(!root)continue;
          const candidate=parseNotationText(root.textContent);
          if(candidate?.complete)found.push(candidate);
          else if(candidate?.moves?.length)partial.push(candidate);
        }
      }
    }
    if(found.length){
      found.sort((a,b)=>b.moves.length-a.moves.length);
      const unique=[],fingerprints=new Set();
      for(const entry of found){const fingerprint=entry.moves.join(' ');
        if(!fingerprints.has(fingerprint)){fingerprints.add(fingerprint);unique.push(entry);}}
      return {moves:unique[0].moves,source:'notation',complete:true,
        ...(Number.isInteger(unique[0].selectedPly)?{selectedPly:unique[0].selectedPly}:{}),
        ...(unique.length>1?{alternatives:unique.slice(1,8).map(x=>x.moves)}:{})};
    }
    if(partial.length){
      partial.sort((a,b)=>b.moves.length-a.moves.length);
      const p=partial[0];
      return {moves:[],source:'notation-incomplete',complete:false,
        partialMoves:p.moves,startPly:p.startPly,
        reason:'The displayed move list starts after move 1; only an existing matching saved position can resume from this partial history.'};
    }
    return {moves:[],source:'none',complete:false,
      reason:'No complete move list found. The site may have hidden replay notation.'};
  }

  function fullFen(board,placement) {
    const candidates = [
      board?.dataset?.fen,
      document.querySelector('[data-current-fen]')?.getAttribute?.('data-current-fen'),
      document.querySelector('[data-cheese-fen]')?.getAttribute?.('data-cheese-fen'),
      document.querySelector('input.fen')?.value,
      document.querySelector('input[name="fen"]')?.value
    ];
    // If an element contains a FEN for the opening rather than the current
    // position, Python cross-checks it against the observed piece placement.
    return candidates.find(x=>typeof x==='string' && x.trim().startsWith(placement+' ') &&
      /^[prnbqkPRNBQK1-8]+(?:\/[prnbqkPRNBQK1-8]+){7} [wb] (?:-|[KQkq]{1,4}) (?:-|[a-h][36]) \d+ \d+$/.test(x.trim()))?.trim() || null;
  }

  function sample() {
    const board = gameBoard();
    if (!board) return null;
    const bounds = board.getBoundingClientRect();
    if (bounds.width < 80 || bounds.height < 80) return null;
    const wrap = board.closest('.cg-wrap');
    const blackPov = !!wrap?.classList.contains('orientation-black');
    const grid = Array.from({length: 8}, () => Array(8).fill(''));
    let pieces = 0;
    for (const el of board.querySelectorAll(':scope > piece')) {
      if(el.classList.contains('ghost'))continue;
      if (el.classList.contains('fading') || el.classList.contains('dragging') ||
          el.classList.contains('anim')) return null; // skip intermediate animation frames
      const color = el.classList.contains('white') ? 'white' :
        el.classList.contains('black') ? 'black' : null;
      const role = Object.keys(types).find(r => el.classList.contains(r));
      if (!color || !role) continue;
      const rect = el.getBoundingClientRect();
      const x = Math.floor(((rect.left + rect.width / 2 - bounds.left) / bounds.width) * 8);
      const y = Math.floor(((rect.top + rect.height / 2 - bounds.top) / bounds.height) * 8);
      if (x < 0 || x > 7 || y < 0 || y > 7) return null;
      const file = blackPov ? 7 - x : x;
      const rank = blackPov ? 7 - y : y;
      if (grid[rank][file]) return null;
      const piece = types[role];
      grid[rank][file] = color === 'white' ? piece.toUpperCase() : piece;
      pieces++;
    }
    if (pieces < 2 || pieces>32) return null;
    const kings=grid.flat();
    if(kings.filter(p=>p==='K').length!==1||kings.filter(p=>p==='k').length!==1)return null;
    const placement = grid.map(row => {
      let out = '', empties = 0;
      for (const p of row) {
        if (!p) empties++;
        else {if (empties) out += empties; empties = 0; out += p;}
      }
      return out + (empties || '');
    }).join('/');
    // Piece-placement FEN alone does NOT encode turn, en-passant, or castling rights.
    const gameKey=board.closest('[data-game-id],[data-puzzle-id]')?.dataset;
    const key=String(gameKey?.gameId||gameKey?.puzzleId||'').slice(0,128);
    const page=location.origin+location.pathname+location.search+'|'+key;
    if(lastPage!==page){lastPage=page;pageToken=crypto.randomUUID();}
    return {placement,documentId,gameKey:key,pageToken,timeOrigin:performance.timeOrigin,orientation: blackPov ? 'black' : 'white',
      bottomColor: blackPov ? 'black' : 'white', // Chessground orientation defines the player's home side.
      url: location.href, pieceCount: pieces, history: moveHistory(), currentFen: fullFen(board,placement)};
  }

  function publish() {
    const data = sample();
    if (!data) return;
    if(currentMove&&(data.placement!==expected||data.gameKey!==gameKey))clearMove();
    drawArrow();
    const signature = data.placement + '|' + data.orientation + '|' + data.url + '|' +
      JSON.stringify(data.history) + '|' + data.pageToken + '|' + (data.currentFen || '');
    if (signature === lastSent) return;
    lastSent = signature;
    browser.runtime.sendMessage({type: 'observedBoard', data}).catch(() => {if(lastSent===signature)lastSent='';});
  }
  function schedule() {
    if(!timer)timer=setTimeout(()=>{timer=null;publish();},110);
  }
  function attach() {
    const board = gameBoard();
    if (board === activeBoard) return;
    boardObserver.disconnect();
    wrapObserver.disconnect();
    activeBoard?.querySelector(':scope > svg.cheese-sparring-arrow')?.remove();
    activeBoard = board;
    lastSent='';
    if (board) {
      boardObserver.observe(board, {childList: true, subtree: true, attributes: true,
        attributeFilter: ['style', 'class']});
      const wrap = board.closest('.cg-wrap');
      if (wrap) wrapObserver.observe(wrap, {attributes: true, attributeFilter: ['class']});
    }
    schedule();
  }
  function drawArrow() {
    const board=gameBoard();
    if (!board) return;
    let svg=board.querySelector(':scope > svg.cheese-sparring-arrow');
    if (!currentMove || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(currentMove)) {
      if(svg)svg.remove();
      return;
    }
    if (!svg) {
      svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
      svg.classList.add('cheese-sparring-arrow');
      svg.setAttribute('viewBox','0 0 100 100');
      svg.style.cssText='position:absolute;inset:0;width:100%;height:100%;z-index:20;pointer-events:none;overflow:visible';
      const ns='http://www.w3.org/2000/svg';
      const add=(parent,tag,attrs)=>{
        const el=document.createElementNS(ns,tag);
        for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
        parent.appendChild(el);return el;
      };
      const tip=add(add(svg,'defs',{}),'marker',{id:'cheeseArrowTip',markerWidth:6,markerHeight:6,refX:4,refY:3,orient:'auto'});
      add(tip,'path',{d:'M0,0 L6,3 L0,6 Z',fill:'#23c77b'});
      add(svg,'line',{stroke:'#23c77b','stroke-width':1.8,'stroke-linecap':'round','marker-end':'url(#cheeseArrowTip)',opacity:0.9});
      board.appendChild(svg);
    }
    const black=!!board.closest('.cg-wrap')?.classList.contains('orientation-black');
    function center(square) {
      const file='abcdefgh'.indexOf(square[0]), rank=Number(square[1])-1;
      return [(black?7-file:file)*12.5+6.25,(black?rank:7-rank)*12.5+6.25];
    }
    const [x1,y1]=center(currentMove.slice(0,2));
    const [x2,y2]=center(currentMove.slice(2,4));
    const line=svg.querySelector('line');
    if (line) for(const [name,val] of Object.entries({x1,y1,x2,y2}))line.setAttribute(name,String(val));
  }
  // Typed characters and Enter must be genuine keyboard input. Synthetic
  // KeyboardEvent('Enter') only changes the field; Lila may ignore it because
  // it is untrusted. The existing Windows native companion performs real SAN
  // keypresses through SendInput. The cursor and clipboard are never touched.
  const keyInputSelector = '.keyboard-move input:not([disabled]), input.keyboard-move__input:not([disabled]), input.keyboard-move:not([disabled]), .nvui input[name=move]:not([disabled]), .nvui .move input[type=text]:not([disabled])';
  const validSan = san => typeof san === 'string' && san.length <= 18 &&
    /^(?:O-O(?:-O)?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?$/.test(san) &&
    !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(san);
  function clearMove(){
    currentMove=null;expected='';arrowKey='';pendingNativeEntry=null;autoAttemptKey=null;
  }
  function report(p,ok,reason){
    if(p!==pendingNativeEntry||reason===p.reason)return;
    p.reason=reason;
    browser.runtime.sendMessage({type:'cheeseKeyboardResult',key:p.key,documentId,result:{ok,reason}}).catch(()=>{});
  }
  function field(){
    if(!document.hasFocus()||document.visibilityState!=='visible')return null;
    const inputs=[...document.querySelectorAll(keyInputSelector)].filter(input=>{
      if(!input.isConnected||input.readOnly||input.disabled||input.closest('[inert],[hidden],[aria-hidden=true]'))return false;
      const r=input.getBoundingClientRect(),cs=getComputedStyle(input);
      return input.localName==='input'&&['text','search'].includes(input.type)&&
        r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight&&
        cs.visibility==='visible'&&Number(cs.opacity)>0&&cs.pointerEvents!=='none';
    });
    return inputs.length===1&&inputs[0].value===''?inputs[0]:null;
  }
  function valid(p){
    if(!p||pendingNativeEntry!==p||currentMove!==p.uci||p.key!==arrowKey||!p.input||
       p.input!==field()||document.activeElement!==p.input)return false;
    const b=sample();
    return b?.placement===expected&&b.pageToken===p.page&&(!requiredSide||b.orientation===requiredSide);
  }
  async function tryPendingNativeEntry(){
    const p=pendingNativeEntry;
    if(!p||p.busy||p.sent||p.key===autoAttemptKey)return;
    const input=field();
    if(!input){report(p,false,'Waiting for the focused game tab and an empty, visible move field.');return;}
    const focused=document.activeElement;
    if(focused&&focused!==document.body&&focused!==input&&
       (focused.isContentEditable||focused.matches('input,textarea,select,[role=textbox]')))return;
    const board=sample();
    if(!board||board.pageToken!==p.page||board.placement!==expected||
       (requiredSide&&board.orientation!==requiredSide))return;
    p.busy=true;p.input=input;
    try{
      input.focus({preventScroll:true});
      await new Promise(resolve=>setTimeout(resolve,30));
      if(!valid(p)){report(p,false,'Move field changed. Waiting for focus.');return;}
      p.sent=true;autoAttemptKey=p.key;
      const reply=await browser.runtime.sendMessage({type:'cheeseRequestNativeKeyboard',key:p.key,
        uci:p.uci,san:p.san,placement:expected,documentId});
      if(!reply?.ok)report(p,false,reply?.error||'Keyboard entry cancelled.');
    }catch(e){report(p,false,e.message);}
    finally{p.busy=false;}
  }
  browser.runtime.onMessage.addListener(msg=>{
    if(msg.type==='cheeseProbeBoard')return Promise.resolve(sample());
    if(msg.documentId!==documentId)return;
    const ack=(ok,reason)=>Promise.resolve({ok,reason,documentId});
    if(msg.type==='cheeseEngineMove'){
      if(!msg.move){clearMove();drawArrow();return ack(true);}
      const b=sample();
      if(!b||!msg.key||b.placement!==msg.expectedPlacement||b.gameKey!==msg.gameKey||
         (msg.orientation&&b.orientation!==msg.orientation)||
         !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(msg.move))return ack(false,'Game changed.');
      if(arrowKey!==msg.key)clearMove();
      arrowKey=msg.key;expected=b.placement;currentMove=msg.move;requiredSide=msg.orientation;gameKey=b.gameKey;
      drawArrow();return ack(true);
    }
    if(msg.type==='cheeseCancelInput'){
      if(pendingNativeEntry?.key===msg.key)pendingNativeEntry=null;
      return ack(true);
    }
    if(msg.type==='cheeseTryKeyboardMove'){
      const b=sample();
      if(!b||msg.key!==arrowKey||!arrowKey||autoAttemptKey===msg.key||pendingNativeEntry||
         currentMove!==msg.move||!validSan(msg.san)||expected!==msg.expectedPlacement||
         b.placement!==expected||b.gameKey!==gameKey)return ack(false,'Keyboard request is no longer valid.');
      pendingNativeEntry={key:msg.key,uci:msg.move,san:msg.san,page:b.pageToken};
      void tryPendingNativeEntry();return ack(true);
    }
    if(msg.type==='cheeseVerifyInput'){
      const p=pendingNativeEntry;
      return ack(!!p?.sent&&p.key===msg.key&&valid(p));
    }
    if(msg.type==='cheeseNativeInputResult'&&pendingNativeEntry?.key===msg.key){
      pendingNativeEntry=null;return ack(true);
    }
  });
  window.addEventListener('focus',tryPendingNativeEntry);
  window.addEventListener('resize',schedule);
  window.addEventListener('pagehide',()=>{
    clearMove();drawArrow();lastSent='';
    browser.runtime.sendMessage({type:'cheeseGone',documentId}).catch(()=>{});
  });
  document.addEventListener('visibilitychange',()=>{attach();schedule();});
  setInterval(()=>{attach();schedule();void tryPendingNativeEntry();},850);
  attach();
})();