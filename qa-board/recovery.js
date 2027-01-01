{
 await initialized;
 pollBusy=true;
 const check=(v,m)=>{if(!v)throw Error(m)};
 const before=prefs;
 try{
  resetEngine();
  prefs={...prefs,enabled:true,automove:true,engineType:'patricia',skill:13,side:'white',bongcloud:false,kingWalk:false};
  const fen='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  lastFen=state.fen=lastCompleted=fen;
  const old=seq;
  analysisStartedAt=1000;effectiveThinkForPosition=500;state.suggestion='';
  lastAnalysisResult={id:seq,move:'e2e4',cp:20};
  let stopped=0;
  patriciaSession={destroy(){stopped++;}};
  patriciaMoveSession={destroy(){stopped++;}};
  updatePlayedMove();
  check(!state.suggestion,'missing level worker should withhold play');
  check(!recoverStalledSearch(1501),'premature restart');
  movePending=true;
  check(!recoverStalledSearch(10000),'interrupted pending input');
  movePending=false;
  check(recoverStalledSearch(10000)&&seq!==old&&stopped===2&&!lastCompleted&&!queued,'level worker not reset');
  receivePatriciaMove({id:old,move:'d2d4'});
  check(!state.suggestion&&!patriciaMoveResult,'accepted stale level result');
  queued=true;
  check(!recoverStalledSearch(50000),'repeated retry');
  prefs.automove=false;
  receiveEngineResult({id:seq,move:'e2e4',cp:20,depth:5});
  receivePatriciaMove({id:seq,move:'g1f3'});
  check(state.suggestion==='g1f3'&&state.bestMove==='e2e4','normal choice did not resume');
  const restartReport={step:'restart',stopped,original:old,newSearch:seq,choice:state.suggestion};
  lastFen=state.fen=fen;analysisStartedAt=1000;effectiveThinkForPosition=500;
  seq++;state.suggestion='';queued=true;lastCompleted='';
  prefs.engineType='stockfish';
  check(!recoverStalledSearch(4000),'restarted a cold worker');
  check(recoverStalledSearch(16000),'unresponsive packed worker not reset');
  seq++;queued=true;prefs.engineType='custom';
  check(!recoverStalledSearch(50000),'restarted external program');
  await report(restartReport);
  await report({step:'watchdog',restarts:state.searchRestarts});
 }finally{movePending=false;resetEngine();prefs=before;pollBusy=false;}
}
