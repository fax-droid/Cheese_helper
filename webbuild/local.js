// A browser session owns its playing engine and a separate Stockfish worker.
'use strict';
globalThis.CheeseBrowser = (() => {
const builtin=/^cheese:(maia|rodent|stockfish|patricia|reckless|zahak)$/;
const uci=m=>m.from+m.to+(m.promotion||'');
const pieceLayout=fen=>fen.split(' ')[0];
const fields=fen=>fen.split(' ').slice(0,4).join(' ');
const err=e=>String(e?.message||e);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function resolveBoard(m) {
  const h=m.history,layout=m.initialPlacement;
  const full=m.currentFen||m.manualFen;
  const lines=[h,...(Array.isArray(h?.alternatives)?h.alternatives:[])];
  for(const entry of lines){
    const list=Array.isArray(entry)?entry:entry?.moves;
    if(!h?.complete||!Array.isArray(list)||!list.length||list.length>1000)continue;
    const take=h.selectedPly??list.length;
    try{
      const board=new Chess();
      for(const token of list.slice(0,take))board.move(token);
      if(pieceLayout(board.fen())===layout&&(!full||fields(board.fen())===fields(new Chess(full).fen())))return board;
    }catch{}
  }
  if(full){
    if(full.split(/\s+/).length!==6||pieceLayout(full)!==layout)throw Error('Full FEN must match the visible board.');
    const position=new Chess(full);
    // FEN after White's very first move can unambiguously recover the
    // preceding position. Maia needs that position as one of its input planes.
    if(position.moveNumber()===1&&position.turn()==='b'){
      const origin=new Chess();
      const first=origin.moves({verbose:true}).filter(x=>x.after===position.fen());
      if(first.length===1){origin.move(first[0].san);return origin;}
    }
    return position;
  }
  const board=new Chess();
  if(pieceLayout(board.fen())===layout&&!h?.moves?.length)return board;
  throw Error('Show the complete move list or enter the current full FEN in Settings.');
}
function end(board) {
  if(board.isCheckmate())return board.turn()==='w'?'0-1':'1-0';
  if(board.isStalemate()||board.isInsufficientMaterial()||Number(board.fen().split(' ')[4])>=150)return '1/2-1/2';
  if(board.isThreefoldRepetition()){
    const current=fields(board.fen()),history=board.history({verbose:true});
    if(1+history.filter(x=>fields(x.before)===current).length>=5)return '1/2-1/2';
  }
  return null;
}
class Player {
  constructor(key){
    this.key=key;
    this.uci=['stockfish','patricia'].includes(key);
    const file=({stockfish:'stockfish-19-single.js',patricia:'patricia.js',rodent:'go-worker.js',zahak:'go-worker.js'})[key]||'policy-worker.js';
    this.worker=new Worker(browser.runtime.getURL('engines/'+file));
    this.worker.onerror=e=>{this.failure=key+': '+(e.message||'Failed to start engine.');this.done?.(new Error(this.failure));};
  }
  close(){
    this.done?.(new Error('Search cancelled.'));
    this.worker.terminate();
    this.closed=true;
  }
  exchange(commands,parse,timeout=35000){
    return new Promise((resolve,reject)=>{
      if(this.closed||this.failure)return reject(new Error(this.failure||'Search cancelled.'));
      const timer=setTimeout(()=>{this.done?.(new Error(this.key+' did not respond.'));this.close();},timeout);
      const finish=this.done=(e,v)=>{
        if(this.done!==finish)return;
        this.done=null;clearTimeout(timer);
        if(e)reject(e);else resolve(v);
      };
      this.worker.onmessage=ev=>{
        try{
          const lines=this.uci?String(ev.data).split(/\r?\n/):[ev.data];
          for(const data of lines){
            const result=parse(data);
            if(result!==undefined){finish(null,result);break;}
          }
        }catch(e){finish(e);}
      };
      try{for(const cmd of commands)this.worker.postMessage(cmd);}catch(e){finish(e);}
    });
  }
  async play(board,level,ms,score){
    const key=this.key,fen=board.fen(),moves=board.moves({verbose:true}),legal=moves.map(uci);
    const history=board.history({verbose:true});
    const moveMs=Math.max(25,Math.round(ms*(level===21||key==='maia'?1:.12+.88*(level/21)**2)));
    if(!this.uci){
      const id=crypto.randomUUID();
      const request={engine:key,id,level,moveMs,fen,legal,history:[...history.map(m=>m.before),fen]};
      return this.exchange([request],r=>{
        if(!r||r.id!==id)return;
        if(!r.ok||!legal.includes(r.move))throw Error(r.error||'Invalid reply from '+key);
        return r.move;
      },35000+moveMs);
    }
    if(!this.ready){
      await this.exchange(['uci'],l=>l.trim()==='uciok'?true:undefined);
      const startup=['ucinewgame'];
      if(key==='stockfish')startup.push('setoption name Hash value 32');
      await this.exchange([...startup,'isready'],l=>l.trim()==='readyok'?true:undefined);
      this.ready=true;
    }
    const option=key==='stockfish'?'Skill Level value '+(level-1):'Skill_Level value '+level;
    const position=history.length?'position fen '+history[0].before+' moves '+history.map(uci).join(' '):'position fen '+fen;
    const factor=board.turn()==='w'?1:-1;
    return this.exchange(['setoption name '+option,position,'go movetime '+moveMs],line=>{
      const match=line.match(/\bbestmove\s+(\S+)/);
      if(match){
        if(!legal.includes(match[1]))throw Error('Illegal engine reply '+match[1]);
        return match[1];
      }
      if(score&&!/upperbound|lowerbound/.test(line)){
        const res=line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
        if(res){
          const n=factor*Number(res[2]);
          score({depth:Number(line.match(/\bdepth (\d+)/)?.[1]||0),whiteCp:res[1]==='cp'?n:null,mate:res[1]==='mate'?n:null});
        }
      }
    },12000+moveMs);
  }
}
function connect(){
  let send=()=>{},game=null,settings={},analysis=null,revision=0,ended=false,probe=null,lastBoard=null;
  const emit=msg=>{if(!ended)queueMicrotask(()=>{if(!ended)send(msg);});};
  function stop(){
    revision++;
    game?.player?.close();
    analysis?.close();analysis=null;
    game=null;
  }
  function report(g,message){
    if(g!==game)return;
    const move=g.pending;
    emit({type:'analysisSparring',sessionId:g.id,gameId:g.id,fen:g.b.fen(),running:true,
      engineColor:g.color,phase:g.phase,engineMove:move?uci(move):null,engineSan:move?.san,
      attemptId:g.attempt,acceptedMove:g.accepted,message,outcome:g.outcome});
  }
  async function evaluate(){
    const g=game,ticket=++revision;
    const active=()=>ticket===revision&&g===game;
    if(analysis?.working){analysis.close();analysis=null;}
    if(!g||!settings.enabled||g.outcome){
      analysis?.close();analysis=null;
      return;
    }
    const fen=g.b.fen();
    const update=(state,extra={})=>{
      if(active())emit({type:'evaluation',state,sessionId:g.id,gameId:g.id,fen,revision:settings.revision,engine:'Stockfish 19',...extra});
    };
    update('analyzing');
    try{
      if(settings.stockfishPath!=='cheese:stockfish')throw Error('Select Use Stockfish 19 for local evaluation.');
      const worker=analysis??=new Player('stockfish');
      worker.working=true;
      let next=0,final=null;
      await worker.play(g.b,21,800,value=>{
        final=value;
        if(performance.now()>=next){
          update('ready',value);
          next=performance.now()+120;
        }
      });
      worker.working=false;
      if(!final)throw Error('Stockfish returned no score.');
      update('ready',final);
    }catch(e){
      if(!active())return;
      analysis?.close();analysis=null;update('error',{message:err(e)});
    }
  }
  function advance(g){
    if(game!==g)return;
    const b=g.b,fen=b.fen();
    lastBoard={token:g.token,board:b};
    g.pending=g.attempt=null;
    g.outcome=end(b);
    if(g.outcome){g.phase='finished';report(g,'Game finished. '+g.outcome);void evaluate();return;}
    const ourTurn=b.turn()===g.color[0];
    g.phase=ourTurn?'thinking':'human-turn';
    report(g,ourTurn?'Engine is thinking.':'Your turn.');
    void evaluate();
    if(!ourTurn)return;
    const started=performance.now(),ms=g.ms;
    (async()=>{
      g.player??=new Player(g.key);
      const move=await g.player.play(b,g.level,ms);
      await sleep(Math.max(0,ms-(performance.now()-started)));
      if(game!==g||fen!==g.b.fen())return;
      const chosen=b.moves({verbose:true}).find(m=>uci(m)===move);
      if(!chosen)throw Error('Engine did not choose a legal move.');
      g.phase='awaiting-engine-copy';g.accepted=null;g.pending=chosen;g.attempt=crypto.randomUUID();
      report(g,'Engine plays '+chosen.san+'.');
    })().catch(e=>{if(game===g){g.phase='error';report(g,err(e));}});
  }
  function observe(g,m){
    if(!g||m.sessionId!==g.id||!['human-turn','awaiting-engine-copy'].includes(g.phase)||pieceLayout(g.b.fen())===m.placement)return;
    const legal=g.pending?[g.pending]:g.b.moves({verbose:true});
    let next=legal.find(x=>pieceLayout(x.after)===m.placement);
    let continuation=null;
    if(!next&&g.pending&&m.history?.complete){
      const h=m.history.moves,ply=g.b.moveNumber()*2-(g.b.turn()==='w'?2:1);
      if(Array.isArray(h)&&h.length===ply+2&&h.length<=1000){
        try{
          const trial=new Chess();
          for(const san of h.slice(0,ply))trial.move(san);
          if(fields(trial.fen())!==fields(g.b.fen()))return;
          if(uci(trial.move(h[ply]))!==uci(g.pending))return;
          const human=trial.move(h[ply+1]);
          if(pieceLayout(human.after)===m.placement){next=g.pending;continuation=human;}
        }catch{return;}
      }
    }
    if(!next)return;
    if(m.currentFen&&fields(new Chess(m.currentFen).fen())!==fields(continuation?.after||next.after))return;
    g.accepted=g.pending?uci(g.pending):null;
    g.b.move(uci(next));
    if(continuation)g.b.move(uci(continuation));
    advance(g);
  }
  function chooseLevel(key,l){
    const max=key==='maia'?9:21;
    return Math.max(1,Math.min(max,Number.isInteger(l)?l:key==='maia'?5:11));
  }
  async function test(m){
    probe?.close();
    const playing=m.type==='testEngine',path=playing?m.enginePath:m.stockfishPath;
    const key=path.replace('cheese:','');
    const check=probe=new Player(key);
    try{
      let hasScore=false;
      const move=await check.play(new Chess(),chooseLevel(key,m.strengthValue),220,()=>{hasScore=true;});
      if(check!==probe)return;
      if(playing)emit({type:'status',message:'Local '+key+' test passed with '+move+'.'});
      else emit({type:'evaluationTest',stockfishPath:path,ok:hasScore,message:hasScore?'Stockfish 19 returned a score.':'No engine score.'});
    }catch(e){
      if(check===probe)emit(playing?{type:'status',message:err(e)}:{type:'evaluationTest',stockfishPath:path,ok:false,message:err(e)});
    }finally{check.close();if(check===probe)probe=null;}
  }
  function process(m){
    if(ended)return;
    if(m.type==='updateEvaluationSettings'){
      settings=m;
      void evaluate();
    }else if(m.type==='startAnalysisSparring'){
      stop();
      let b;
      try{b=resolveBoard(m);}catch(e){
        if(!m.manualFen&&!m.currentFen&&m.sourcePage&&m.sourcePage===lastBoard?.token&&pieceLayout(lastBoard.board.fen())===m.initialPlacement)b=lastBoard.board;
        else throw e;
      }
      const key=m.enginePath.slice(7);
      if(!builtin.test(m.enginePath))throw Error('Choose a packaged engine.');
      game={key,id:m.sessionId,b,color:m.engineColor,token:m.sourcePage,level:chooseLevel(key,m.strengthValue),ms:m.moveMs};
      advance(game);
    }else if(m.type==='stopAnalysisSparring'){stop();}
    else if(m.type==='observeAnalysisSparring'){observe(game,m);}
    else if(m.type==='updateAnalysisSparringSettings'&&game&&game.id===m.sessionId){
      game.ms=m.moveMs;game.level=chooseLevel(game.key,m.strengthValue);
    }else if(m.type==='testEngine'||m.type==='testStockfish'){void test(m);}
    else if(m.type==='typePendingEngineMove')emit({type:'cheeseNativeInputResult',sessionId:m.sessionId,key:m.key,ok:false,reason:'Restart with keyboard mode enabled and the Windows companion installed.'});
  }
  return {embedded:true,onMessage:{addListener:fn=>{send=fn;}},onDisconnect:{addListener:()=>{}},
    postMessage(m){try{process(m);}catch(e){emit({type:'analysisSparringError',sessionId:m.sessionId,message:err(e)});}},
    disconnect(){ended=true;stop();probe?.close();}};
}
return {builtin,connect};
})();
