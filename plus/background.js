'use strict';
// A single session owns a single game document. A command epoch also covers
// the async work that happens before a native session has been created.
let epoch=0, port=null, session=null, attempt=null, moveDelivery=null;
let evalSettings=null, evalVersion=0, testPath='', evalPath='', legacy=false;
const live={connected:false,analysisSparring:null,evaluation:{state:'off'},
  engineCapabilities:null,evaluationTest:null,message:'Choose an engine and open a chessboard.'};
const ok={ok:true}, fail=error=>({ok:false,error});
const color=c=>c==='white'||c==='black';
const flip=c=>c==='white'?'black':'white';
const bottom=b=>b?.bottomColor||b?.orientation;
const pending=s=>s && s===session && s.epoch===epoch;
const current=a=>a && a===attempt && pending(a.session);
const err=e=>String(e?.message||e);
const say=()=>browser.runtime.sendMessage({type:'stateChanged'}).catch(()=>{});
function result(a,success,reason){
  if(current(a)){moveDelivery={ok:success,reason,key:a.key};say();}
}
function route(url){
  try{const u=new URL(url);return u.origin+u.pathname+u.search;}catch{return null;}
}
function send(tabId,data){return browser.tabs.sendMessage(tabId,data,{frameId:0});}
async function tab(){return (await browser.tabs.query({active:true,currentWindow:true}))[0];}
async function attach(t){
  if(!t?.id)return false;
  try {await browser.tabs.executeScript(t.id,{file:'content.js',frameId:0});return true;}
  catch{return false;}
}
async function probe(id){
  try{
    const b=await send(id,{type:'cheeseProbeBoard'});
    return b?.placement && b.documentId && route(b.url) ? b : null;
  }catch{return null;}
}
const same=(s,b)=>b && s.doc===b.documentId && s.route===route(b.url) && s.game===(b.gameKey||'');
const flipped=(s,b)=>s.auto && bottom(b)!==s.side;
function clearArrow(s){
  if(s)send(s.tab,{type:'cheeseEngineMove',move:null,documentId:s.doc}).catch(()=>{});
}
function finish(message,stop=true,isError=false){
  const old=session;
  epoch++;session=null;attempt=null;moveDelivery=null;
  if(old){clearTimeout(old.timer);clearTimeout(old.watch);clearArrow(old);}
  live.analysisSparring=null;live.evaluation={state:evalSettings?.enabled?'idle':'off'};
  live.message=message;live.sessionError=isError?message:null;
  if(stop && old && port)try{port.postMessage({type:'stopAnalysisSparring',sessionId:old.id});}catch{}
  say();return ok;
}
function transitioned(s,b){
  if(!pending(s))return true;
  if(!same(s,b)){finish('Game or document changed. Press Start to join this board.');return true;}
  return false;
}
function observe(s,b){
  if(transitioned(s,b))return;
  const paused=flipped(s,b);
  if(s.paused!==paused){s.paused=paused;say();}
  if(paused)return;
  const a=attempt;
  if(a && b.placement!==a.before){
    if(!a.changed){
      a.changed=true;
      result(a,b.placement===a.after,b.placement===a.after?'Engine move confirmed on the board.':
        'Board differs from the pending move. Checking the game history.');
      clearArrow(s);
    }
  }
  if(!s.ready)return;
  const stamp=JSON.stringify([b.placement,b.history,b.currentFen]);
  if(s.last!==stamp){
    s.last=stamp;
    post({type:'observeAnalysisSparring',placement:b.placement,history:b.history||null,
      currentFen:b.currentFen||null,sessionId:s.id});
  }
  if(current(a)&&!a.busy&&!a.issued&&!a.changed)void deliver(a);
}
async function watch(s){
  if(!pending(s))return;
  const b=await probe(s.tab);
  if(b&&pending(s))observe(s,b);
  if(pending(s))s.watch=setTimeout(()=>watch(s),1050);
}
// Used only to verify the visual successor. The companion validates the
// legality of the move and confirms lines containing several new plies.
function successor(placement,move){
  if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))return null;
  const rows=placement.split('/').map(r=>[...r.replace(/[1-8]/g,n=>'.'.repeat(+n))]);
  if(rows.length!==8||rows.some(r=>r.length!==8))return null;
  const x=move.charCodeAt(0)-97,y=8-Number(move[1]),u=move.charCodeAt(2)-97,v=8-Number(move[3]);
  const p=rows[y][x];
  if(p==='.')return null;
  if(p.toLowerCase()==='p'&&x!==u&&rows[v][u]==='.')rows[y][u]='.';
  if(p.toLowerCase()==='k'&&Math.abs(u-x)===2){
    const rook=u>x?7:0;
    rows[y][(x+u)/2]=rows[y][rook];rows[y][rook]='.';
  }
  rows[y][x]='.';rows[v][u]=move[4]?(p==='P'?move[4].toUpperCase():move[4]):p;
  return rows.map(r=>r.join('').replace(/\.+/g,m=>String(m.length))).join('/');
}
function submitThroughExposedHandler(a) {
  if(!browser.scripting?.executeScript) return Promise.resolve({ok:false,code:'unsupported',reason:'Firefox MAIN-world scripting is unavailable.'});
  return browser.scripting.executeScript({target:{tabId:a.session.tab},world:'MAIN',
    func: async (move,url,stamp,placement) => {
      const fail=(code,reason)=>({ok:false,code,reason});
      if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))return fail('invalid','Invalid engine move.');
      if(location.href!==url || (stamp && performance.timeOrigin!==stamp))
        return fail('navigation','The target document changed.');
      const candidates=[window.site?.round?.ctrl,window.lichess?.round?.ctrl,
        window.lichess?.round?.controller,window.lichess?.round,
        window.site?.round?.controller,window.cheese?.roundController];
      const ctrl=candidates.find(c=>c&&typeof c.pluginMove==='function');
      if(!ctrl)return fail('not-exposed','The site does not expose a Lila RoundController.pluginMove() handler to the page.');
      if(ctrl.data?.player?.spectator)return fail('spectator','This tab is a spectator, not an authorized player.');
      if(typeof ctrl.replaying==='function'&&ctrl.replaying())return fail('replay','Return to the latest live position.');
      if(typeof ctrl.canMove==='function'&&!ctrl.canMove())return fail('turn','This account cannot move in the current position.');
      const from=move.slice(0,2), to=move.slice(2,4);
      // The authenticated live-game player can only submit their own color.
      // Analysis boards may not expose player.color; leave those unchanged.
      const pieces=ctrl.chessground?.state?.pieces;
      if(pieces?.get){
        const chars={pawn:'p',knight:'n',bishop:'b',rook:'r',queen:'q',king:'k'};
        const rows=[];
        for(let rank=8;rank>0;rank--){
          let row='';
          for(const file of 'abcdefgh'){
            const p=pieces.get(file+rank),c=chars[p?.role];
            row+=c?(p.color==='white'?c.toUpperCase():c):'.';
          }
          rows.push(row.replace(/\.+/g,v=>v.length));
        }
        if(rows.join('/')!==placement)return fail('changed','Controller position has changed.');
      }
      const pieceColor=ctrl.chessground?.state?.pieces?.get?.(from)?.color;
      const playerColor=ctrl.data?.player?.color;
      if(pieceColor && (playerColor==='white'||playerColor==='black') && playerColor!==pieceColor)
        return fail('wrong-player-color',
          'This live-game tab belongs to '+playerColor+', but the engine move is '+pieceColor+'. Open the engine-side player session to submit its moves.');
      const dests=ctrl.chessground?.state?.movable?.dests;
      if(dests instanceof Map && !dests.get(from)?.includes(to))return fail('illegal','The destination is not legal according to the live controller.');
      const roles={q:'queen',r:'rook',b:'bishop',n:'knight'};
      try{const accepted=await ctrl.pluginMove(from,to,roles[move[4]],true);
        if(accepted===false||accepted?.ok===false)return fail("refused","The controller refused the move.");
        return {ok:true,reason:'Lila handler accepted the move call; awaiting board confirmation.'};}
      catch(e){return fail('handler-error',String(e?.message||e));}
    },args:[a.move,a.url,a.session.stamp,a.before]})
    .then(results=>results?.[0]?.result||{ok:false,code:'no-result',reason:'No response from the page controller.'})
    .catch(e=>({ok:false,code:'injection-failed',reason:'MAIN-world controller access failed: '+e.message}));
}

async function check(a){
  const s=a.session,b=await probe(s.tab);
  if(!current(a)||a.changed||a.cancelled)return false;
  if(!b){result(a,false,'Waiting for a stable chessboard.');return false;}
  if(transitioned(s,b))return false;
  if(flipped(s,b)){s.paused=true;result(a,false,'Restore the original board orientation.');return false;}
  s.paused=false;
  if(b.placement!==a.before){observe(s,b);return false;}
  if(b.currentFen && b.currentFen.split(' ')[0]===a.before &&
    b.currentFen.split(' ').slice(1,3).join(' ')!==a.fen.split(' ').slice(1,3).join(' ')){
    result(a,false,'Turn or castling rights changed. Waiting for the current position.');return false;
  }
  a.url=b.url;
  return true;
}
async function deliver(a){
  if(!current(a)||a.busy||a.issued||a.changed||a.cancelled)return;
  if(a.manual && !a.session.direct && !a.session.keyboard)return;
  a.busy=true;
  const s=a.session;
  try{
    if(!await check(a)||!current(a))return;
    if(!a.arrow){
      const ack=await send(s.tab,{type:'cheeseEngineMove',documentId:s.doc,move:a.move,
        key:a.key,expectedPlacement:a.before,orientation:s.auto?s.side:null,gameKey:s.game});
      if(!current(a))return;
      if(!ack?.ok||ack.documentId!==s.doc){result(a,false,'Waiting for the chess tab to acknowledge the arrow.');return;}
      a.arrow=true;
    }
    if(!s.direct&&!s.keyboard){a.manual=true;result(a,true,'Follow the arrow to play the engine reply.');return;}
    if(!await check(a)||!current(a))return;
    if(s.direct&&!a.noHandler){
      a.issued=true;
      const r=await submitThroughExposedHandler(a);
      if(!current(a)||a.changed)return;
      if(r.ok){result(a,true,'Controller called. Waiting for the expected position.');
        setTimeout(async()=>{
          if(!current(a)||a.changed)return;
          const b=await probe(s.tab);
          if(!current(a)||a.changed)return;
          if(b)observe(s,b);
          if(current(a)&&!a.changed)result(a,false,'Move still unconfirmed. Verify the board before entering it manually.');
        },3000);
        return;
      }
      if(!['unsupported','not-exposed'].includes(r.code)||!s.keyboard){
        result(a,false,r.reason||'Controller declined. No keyboard retry.');return;
      }
      a.issued=false;a.noHandler=true;
    }
    if(!s.keyboard||!await check(a)||!current(a)||!s.keyboard)return;
    a.issued=true;a.keyboard=true;
    result(a,true,'Waiting for the focused keyboard move field.');
    const reply=await send(s.tab,{type:'cheeseTryKeyboardMove',move:a.move,san:a.san,
      key:a.key,expectedPlacement:a.before,documentId:s.doc});
    if(!reply?.ok){a.keyboard=false;result(a,false,reply?.reason||'Keyboard entry was declined.');}
  } catch(e){result(a,false,err(e));}
  finally{a.busy=false;}
}
async function keyboard(msg,sender){
  const a=attempt,s=session;
  const invalid=fail('Expired, invalid or already used keyboard request.');
  if(!current(a)||!a.keyboard||a.used||a.changed||!s.keyboard||sender.tab?.id!==s.tab||
    sender.frameId!==0||msg.documentId!==s.doc||route(sender.tab.url)!==s.route||
    msg.key!==a.key||a.move!==msg.uci||msg.san!==a.san||a.before!==msg.placement)return invalid;
  a.used=true;
  try{
    const t=await browser.tabs.get(s.tab);
    if(!t.active||route(t.url)!==s.route||!await check(a)||!current(a))return invalid;
    const ack=await send(s.tab,{type:'cheeseVerifyInput',key:a.key,documentId:s.doc});
    if(!current(a)||a.changed||!s.keyboard||!ack?.ok||ack.documentId!==s.doc)return invalid;
    return post({type:'typePendingEngineMove',sessionId:s.id,key:a.key,
      placement:a.before,uci:a.move,san:a.san});
  }catch(e){return fail(err(e));}
}
function report(s,m){
  if(!pending(s)||m.sessionId&&m.sessionId!==s.id)return;
  if(!s.ready){
    if(!m.running||!m.fen||m.fen.split(' ')[0]!==s.initial||m.engineColor!==s.engineColor)return;
    s.ready=true;legacy=!m.sessionId;s.gameId=m.gameId;clearTimeout(s.timer);
    s.watch=setTimeout(()=>watch(s),800);
  }
  if(m.gameId!==s.gameId)return;
  live.analysisSparring=m;live.message=m.message;live.sessionError=null;
  if(live.evaluation.fen && live.evaluation.fen!==m.fen && live.evaluation.state!=='error')
    live.evaluation={state:evalSettings?.enabled?'idle':'off'};
  const a=attempt;
  if(a && a.fen!==m.fen && m.acceptedMove===a.move)result(a,true,'Engine move confirmed by the companion.');
  if(m.running && m.phase==='awaiting-engine-copy' && m.engineMove && m.fen){
    const before=m.fen.split(' ')[0],after=successor(before,m.engineMove);
    if(!after){live.sessionError='Invalid engine reply.';return;}
    const key=m.attemptId||s.id+'|'+m.fen+'|'+m.engineMove;
    if(a?.key!==key){
      // A board change during thinking is ignored by the companion. Recheck
      // the first observed position once the reply can be acknowledged.
      s.last=null;
      moveDelivery=null;
      attempt={key,session:s,fen:m.fen,before,after,move:m.engineMove,san:m.engineSan};
    }
    void deliver(attempt);
  }else{
    attempt=null;clearArrow(s);
    if(!m.running||m.phase==='finished')clearTimeout(s.watch);
  }
}
function receive(m){
  const s=session;
  if(m.sessionId&&m.sessionId!==s?.id)return;
  switch(m.type){
    case 'analysisSparring':report(s,m);break;
    case 'analysisSparringError':
      if(s&&!s.ready){finish(m.message,true,true);return;}
      live.sessionError=m.message;live.message=m.message;break;
    case 'error':live.message=m.message;break;
    case 'status':if(m.message)live.message=m.message;break;
    case 'evaluation':
      if(m.revision!=null&&m.revision!==evalSettings?.revision)return;
      if(!evalSettings?.enabled&&m.state!=='off')return;
      if(m.gameId && s?.ready && m.gameId!==s.gameId)return;
      if(m.state==='ready' && m.fen!==live.analysisSparring?.fen)return;
      live.evaluation=m;break;
    case 'engineCapabilities':if(!testPath||m.enginePath===testPath)live.engineCapabilities=m;break;
    case 'evaluationTest':if(!m.stockfishPath||m.stockfishPath===evalPath)live.evaluationTest=m;break;
    case 'evaluationEngine':
      if(m.revision!=null&&m.revision!==evalSettings?.revision)return;
      if(evalSettings?.enabled)live.evaluationEngine=m;
      break;
    case 'cheeseNativeInputResult':{
      const a=attempt;
      if(!current(a)||!a.used||m.key!==a.key||a.changed)return;
      result(a,m.ok,m.reason);
      send(s.tab,{...m,documentId:s.doc}).catch(()=>{});break;
    }
    default:return;
  }
  say();
}
function disconnect(){
  const old=port;port=null;live.connected=false;
  if(old)try{old.disconnect();}catch{}
}
function post(m){
  try{
    if(!port){
      const p=browser.runtime.connectNative('local.lichess_engine_bot');
      port=p;live.connected=true;
      p.onMessage.addListener(data=>{if(port===p)receive(data);});
      p.onDisconnect.addListener(()=>{
        if(port!==p)return;
        port=null;live.connected=false;
        finish(p.error?.message||browser.runtime.lastError?.message||'Windows companion disconnected. Start again to reconnect.',false,true);
      });
      if(evalSettings && m.type!=='updateEvaluationSettings')p.postMessage(evalSettings);
    }
    port.postMessage(m);return ok;
  }catch(e){
    disconnect();finish('Windows companion unavailable. '+err(e),false,true);return fail(live.message);
  }
}
async function start(m){
  // Invalidate every continuation before querying the active tab.
  const unconfirmed=session&&!session.ready;
  finish('Checking chessboard…');
  if(legacy||unconfirmed)disconnect();
  const ticket=epoch,stale=()=>ticket!==epoch,cancelled=fail('Start cancelled.');
  const t=await tab();
  if(stale())return cancelled;
  if(!t?.id||!await attach(t))return fail('Open the game tab and allow Cheese to read this page.');
  if(stale())return cancelled;
  let b=await probe(t.id);
  if(!b&&!stale()){await new Promise(r=>setTimeout(r,450));b=await probe(t.id);}
  if(stale())return cancelled;
  if(!b||route(t.url)!==route(b.url))return fail('No stable game board found. Check the game tab.');
  const auto=m.autoDetectColor===true||m.autoDetectTop===true,top=m.autoDetectTop===true;
  if(top&&m.autoDetectColor)return fail('Choose top or bottom, not both.');
  const side=bottom(b),engineColor=auto?(top?side:flip(side)):m.engineColor;
  if((auto&&!color(side))||!color(engineColor))return fail('Select a color or check the board orientation.');
  const active=await tab();
  if(stale())return cancelled;
  if(active?.id!==t.id||route(active.url)!==route(t.url))return fail('The active game changed during Start.');
  const s=session={id:crypto.randomUUID(),epoch:ticket,tab:t.id,route:route(b.url),
    doc:b.documentId,game:b.gameKey||'',stamp:b.timeOrigin,initial:b.placement,
    top,auto,side,engineColor,keyboard:m.autoKeyboard===true,direct:m.preferHandler===true,
    path:m.enginePath,strength:m.strengthValue,ready:false,paused:false};
  s.timer=setTimeout(()=>{
    if(pending(s)&&!s.ready){finish('The companion did not acknowledge Start. Check the installation.',true,true);disconnect();}
  },16000);
  const out=post({...m,engineColor,initialPlacement:b.placement,sessionId:s.id,
    currentFen:b.currentFen||null,history:b.history||null,manualFen:m.manualFen||null,
    sourcePage:b.pageToken||s.doc});
  return {...out,engineColor,humanColor:flip(engineColor)};
}
async function handle(m,sender){
  const s=session;
  if(m.type==='cheeseRequestNativeKeyboard')return keyboard(m,sender);
  if(m.type==='observedBoard'||m.type==='cheeseKeyboardResult'||m.type==='cheeseGone'){
    if(!s||sender.tab?.id!==s.tab||sender.frameId!==0)return fail('No matching session');
    if(m.type==='cheeseGone'){
      if(m.documentId===s.doc)finish('The chess tab navigated away.');return ok;
    }
    if(m.type==='observedBoard'){
      if(m.data?.placement&&route(sender.tab.url)===route(m.data.url))observe(s,m.data);
    }else if(attempt && !attempt.changed && m.key===attempt.key && m.documentId===s.doc)
      result(attempt,m.result.ok,m.result.reason);
    return ok;
  }
  if(sender.tab)return fail('Open Cheese to manage the engine.');
  switch(m.type){
    case 'attachBoard':return {ok:await attach(await tab())};
    case 'getState':{
      const t=await tab(),b=t?.id?await probe(t.id):null;
      const isHere=!!(s?.ready&&s===session&&t?.id===s.tab&&route(t.url)===s.route&&(!b||same(s,b)));
      return {live,observed:b,hasBoard:!!b,sessionTab:isHere,moveDelivery,
        pageContext:[t?.id,route(t?.url),isHere?s.doc:''].join('|'),
        sessionAutoColor:s?.auto||false,sessionAutoTop:s?.top||false,
        orientationWarning:isHere&&(b?flipped(s,b):s.paused)};
    }
    case 'startAnalysisSparring':return start(m);
    case 'stopAnalysisSparring':return finish('Training session stopped.');
    case 'testEngine':testPath=m.enginePath;live.engineCapabilities=null;return post(m);
    case 'testStockfish':evalPath=m.stockfishPath;live.evaluationTest=null;return post(m);
    case 'updateEvaluationSettings':{
      const sameConfig=evalSettings && evalSettings.enabled===m.enabled && evalSettings.stockfishPath===m.stockfishPath;
      if(sameConfig&&port&&live.evaluation.state!=='error')return ok;
      evalSettings={...m,revision:++evalVersion};
      live.evaluationEngine=null;
      live.evaluation={state:m.enabled?'idle':'off'};say();
      return post(evalSettings);
    }
    case 'updateAnalysisSparringSettings':
      if(!s)return ok;
      if(typeof m.preferHandler==='boolean')s.direct=m.preferHandler;
      if(typeof m.autoKeyboard==='boolean')s.keyboard=m.autoKeyboard;
      if(attempt){
        if(!s.keyboard&&attempt.keyboard&&!attempt.used){
          const a=attempt;
          a.keyboard=false;a.cancelled=true;
          send(s.tab,{type:'cheeseCancelInput',key:a.key,documentId:s.doc}).catch(()=>{});
          result(a,true,'Keyboard entry cancelled. Follow the arrow for this move.');
        }
        if(!attempt.cancelled)void deliver(attempt);
      }
      if(s.path===m.enginePath&&Number.isInteger(m.strengthValue))s.strength=m.strengthValue;
      return post({type:m.type,moveMs:m.moveMs,strengthValue:s.strength,sessionId:s.id});
    default:return fail('Unknown extension message.');
  }
}
browser.runtime.onMessage.addListener((m,sender)=>handle(m,sender).catch(e=>fail(err(e))));
browser.tabs.onRemoved.addListener(id=>{if(session?.tab===id)finish('Game tab closed.');});
browser.tabs.onUpdated.addListener((id,change)=>{
  if(session?.tab===id && (change.status==='loading'||(change.url&&route(change.url)!==session.route)))
    finish('Game page changed. Start again on the current board.');
});
