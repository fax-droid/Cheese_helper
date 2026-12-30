(()=>{'use strict';const uci=m=>m.from+m.to+(m.promotion||'');
class Player {
  constructor(key){
    this.key=key;
    this.uci=['stockfish','patricia'].includes(key);
    const file=({stockfish:'stockfish-worker.js',patricia:'patricia.js',rodent:'go-worker.js',zahak:'go-worker.js'})[key]||'policy-worker.js';
    this.worker=new Worker(browser.runtime.getURL('chessa-pack/engines/'+file));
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
  async play(board,level,ms,score,frames){
    const deadline=Date.now()+ms;
    const key=this.key,fen=board.fen(),moves=board.moves({verbose:true}),legal=moves.map(uci);
    const history=board.history({verbose:true});
    const moveMs=Math.max(25,Math.round(ms*(level===21||['maia','rodent','zahak'].includes(key)?1:.12+.88*(level/21)**2)));
    if(!this.uci){
      const id=crypto.randomUUID();
      const request={engine:key,id,level,moveMs,fen,legal,history:frames||[...history.map(m=>m.before),fen]};
      return this.exchange([request],r=>{
        if(!r||r.id!==id)return;
        if(!r.ok||!legal.includes(r.move))throw Error(r.error||'Invalid reply from '+key);
        return r.move;
      },35000+moveMs);
    }
    if(!this.ready){
      await this.exchange(['uci'],l=>l.trim()==='uciok'?true:undefined);
      const startup=['ucinewgame'];
      if(board.chess960===true)startup.unshift('setoption name UCI_Chess960 value true');
      if(key==='stockfish')startup.push('setoption name Hash value 32');
      await this.exchange([...startup,'isready'],l=>l.trim()==='readyok'?true:undefined);
      this.ready=true;
    }
    const option=key==='stockfish'?'Skill Level value '+(level-1):'Skill_Level value '+level;
    const position=history.length?'position fen '+history[0].before+' moves '+history.map(uci).join(' '):'position fen '+fen;
    const factor=board.turn()==='w'?1:-1;
    // A cold UCI startup is part of the budget. Zero movetime has different
    // meanings across engines, so use a bounded depth if the budget is spent.
    const left=Math.min(moveMs,Math.max(0,deadline-Date.now()));
    return this.exchange(['setoption name '+option,position,left===0?'go depth 1':'go movetime '+left],line=>{
      const match=line.match(/\bbestmove\s+(\S+)/);
      if(match){
        if(!legal.includes(match[1]))throw Error('Illegal engine reply '+match[1]);
        return match[1];
      }
      if(score&&!/upperbound|lowerbound/.test(line)){
        const res=line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
        if(res){
          const n=factor*Number(res[2]);
          score({nodes:Number(line.match(/\bnodes (\d+)/)?.[1]||0),depth:Number(line.match(/\bdepth (\d+)/)?.[1]||0),whiteCp:res[1]==='cp'?n:null,mate:res[1]==='mate'?n:null});
        }
      }
    },12000+moveMs);
  }
}

globalThis.ChessAPlayer=Player;})();
