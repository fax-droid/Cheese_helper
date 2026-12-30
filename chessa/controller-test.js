// Append inside the GUI fixture's async report() wrapper, after the shipped
// background scripts. No analysis mock. Keep about:blank out of the scan cycle.
{
  const check=(v,m)=>{if(!v)throw Error(m)};
  const wait=n=>new Promise(resolve=>setTimeout(resolve,n));
  async function bounded(promise,limit=45000){
    let timer;
    try{return await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Packed controller timeout')),limit);
    })]);}finally{clearTimeout(timer);}
  }
  await initialized;
  for(let i=0;i<100&&pollBusy;i++)await wait(20);
  check(!pollBusy,'Startup poll did not settle');
  pollBusy=true;
  const before={...prefs};
  const fenA='rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
  const fenB='rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
  const begin=(key,fen,ms)=>{
    const skill=key==='maia'?5:11;
    prefs={...before,skill,engineType:key,enabled:true,voice:false,automove:false,
      bongcloud:false,forceChess960:false,side:'both',think:ms};
    Object.assign(state,{fen,skill,chess960:false,gameFinished:false,thinking:true,
      evalFen:'',cp:null,whiteChance:null,bestMove:'',suggestion:'',lastError:'',
      strengthMethod:'',engineName:'',depth:0,effectiveThinkMs:ms});
    lastFen=fen;
    lastCompleted='';
    lastAnalysisResult=null;
    queued=true;
    analysisStartedAt=Date.now();
    effectiveThinkForPosition=ms;
    return runPackedSearch(++seq,fen,ms);
  };
  const verify=async(key,fen)=>{
    const legal=ChessMoveCheck.legal(ChessMoveCheck.fenRead(fen,false)).map(ChessMoveCheck.uci);
    const msg=key+' '+[state.lastError,state.live,state.strengthMethod].join(' ');
    check(state.fen===fen&&state.evalFen===fen,'Evaluation position mismatch '+msg);
    check(Number.isFinite(state.cp)&&Number.isFinite(state.whiteChance),'Missing full evaluation '+msg);
    check(legal.includes(state.suggestion),'Invalid played move '+state.suggestion+' '+msg);
    check(legal.includes(state.bestMove)&&state.bestMove===lastAnalysisResult?.bestMove,
      'Best move no longer matches independent evaluation '+msg);
    check(String(state.strengthMethod).toLowerCase().includes(key),'Missing strength label '+msg);
    check(!state.thinking&&!queued,'Controller still busy '+msg);
    await report({step:'controller',key,level:prefs.skill,play:state.suggestion,
      best:state.bestMove,cp:state.cp,depth:state.depth,method:state.strengthMethod});
  };
  try{
    // Cancel long evaluation and move workers before accepting the next board.
    const stale=Promise.resolve(begin('stockfish',fenA,8000)).catch(e=>{
      if(e.name!=='AbortError')throw e;
    });
    await wait(35);
    seq++;
    cancelPackedSearch();
    const fresh=begin('maia',fenB,420);
    await bounded(Promise.all([stale,fresh]));
    await verify('maia',fenB);
    const observed=JSON.stringify([state.evalFen,state.cp,state.suggestion,state.bestMove]);
    await wait(150);
    check(observed===JSON.stringify([state.evalFen,state.cp,state.suggestion,state.bestMove]),
      'Cancelled search altered the replacement position');
    await report({step:'controller-cancel',recovered:true});
    for(const [key,fen] of [['reckless',fenA],['stockfish',fenB],['rodent',fenA],['zahak',fenB]]){
      await bounded(begin(key,fen,420));
      await verify(key,fen);
    }
  }finally{
    seq++;
    cancelPackedSearch();
    prefs=before;
    queued=false;
    pollBusy=false;
  }
}
