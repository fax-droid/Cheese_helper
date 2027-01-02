{
 const {lanes,starts,ms}=JOB;
 pollBusy=true;
 prefs={...prefs,automove:false,bongcloud:false,kingWalk:false,giveBack:false,enabled:false};
 state.chess960=false;
 const first=new ChessAPosition().fen();
 const ready=l=>l.trim()==='readyok'?true:undefined;
 async function makeAnchor(){
  const p=new ChessAPlayer('stockfish');
  let range;
  await p.exchange(['uci'],l=>{
   if(l.startsWith('option name UCI_Elo '))range=l.match(/min (\d+) max (\d+)/)?.slice(1).map(Number);
   if(l.trim()==='uciok')return true;
  });
  if(!range||range[0]!==1320||range[1]!==3190)throw Error('Unexpected Stockfish range '+JSON.stringify(range));
  await p.exchange(['setoption name Hash value 16','isready'],ready);
  return p;
 }
 function uci(p,position,go){
  let score;
  return p.exchange([position,go],l=>{
   if(l.startsWith('bestmove '))return {move:l.split(' ')[1],score};
   const v=l.match(/\bscore (cp|mate) (-?\d+)/);
   if(v&&!/upperbound|lowerbound/.test(l))score=v[1]==='mate'?Math.sign(+v[2])*30000:+v[2];
  });
 }
 async function lane(batches,laneNo){
  const opponent=await makeAnchor(),judge=await makeAnchor();
  try{
   for(const batch of batches){
    const {key,level,pairs,scaled,initial,offset}=batch;
    const s=new ChessASearch(),aux=new ChessASearch();
    let w,pat,resolve,reject,id=0,seed=31007+level*997+offset*5003+key.charCodeAt(0)*4099+(scaled?71:0);
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    function send(fn){
     return new Promise((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('Timeout '+key+' '+id)),25000);
      resolve=x=>{clearTimeout(timer);ok(x)};
      reject=x=>{clearTimeout(timer);fail(Error(JSON.stringify(x)))};
      fn();
     });
    }
    if(key==='built-in'){
     w=new Worker(browser.runtime.getURL('engine.js'));
     w.onmessage=e=>e.data.error?reject(e.data.error):resolve(e.data);
     w.onerror=e=>reject(e.message);
    }
    if(key==='patricia'){
     pat=new PatriciaWasmAdapter(browser.runtime.getURL('engine/patricia-worker.js'),m=>m.error?reject(m.error):resolve(m.move),err=>reject(err),
       Worker,{skill:level,multiPV:1,hash:8,moveOverhead:0});
     pat.setSkill(level);
    }
    const rate=scaled?ChessAHuman.reading(key,level,true).rate:0;
    async function choose(fen,history){
     ++id;
     let m;
     if(w){
      const a=await send(()=>w.postMessage({id,fen,depth:22,time:ms,chess960:false}));
      m=selectPlayedMove(a,fen,level===20&&random()<.5?19:level,random,false).move;
     }else if(pat)m=await send(()=>pat.search({id,fen,time:ms,chess960:false}));
     else if(key==='human'){
      const [maia,best]=await Promise.all([
       s.run({key:'maia',level:ChessAHuman.maiaLevel(level),fen,history,ms}),
       aux.run({key:'stockfish',level:21,fen,ms})
      ]);
      const legal=new ChessAPosition(fen).moves({verbose:true}).map(x=>x.lan);
      m=ChessAHuman.choose({level,fen,maia,best,legal,random});
     }else m=await s.run({key,fen,history,level:key==='maia'?maiaModel(level,random):level,ms});
     if(!m)throw Error('Missing reply '+key+' '+level+' '+id);
     if(rate>0){
      const board=ChessMoveCheck.fenRead(fen,false);
      const alt=ChessAHuman.adjust(board,ChessMoveCheck.legal(board),rate,random);
      if(alt)m=ChessMoveCheck.uci(alt);
     }
     return m;
    }
    try{
     await choose(first,[first]);
     await report({step:'start',laneNo,key,level,scaled,rate,pairs});
     let target=initial;
     for(let j=0;j<pairs;j++){
      const index=offset+j,start=starts[index],games=[];
      const elo=Math.min(3190,Math.max(1320,Math.round(target+(j===0?0:(j%2?70:-70)))));
      for(const color of ((level+j)%2?['b','w']:['w','b'])){
       const board=new ChessAPosition(start),moves=[],history=[start],scores=[];
       const finish=(white,reason)=>({color,moves,scores,reason,points:color==='w'?white:1-white});
       await opponent.exchange(['setoption name UCI_LimitStrength value true','setoption name UCI_Elo value '+elo,'ucinewgame','isready'],ready);
       await judge.exchange(['ucinewgame','isready'],ready);
       for(const engine of [s,aux])if(engine.player?.uci)await engine.player.exchange(['ucinewgame','isready'],ready);
       let final;
       while(!final){
        const fen=board.fen(),side=board.turn(),ply=moves.length;
        if(board.isGameOver()){
         final=finish(board.isCheckmate()?Number(side==='b'):.5,board.isCheckmate()?'mate':'draw');
         break;
        }
        if(ply>=16&&ply%8===0){
         const q=await uci(judge,'position fen '+fen,'go nodes 5000');
         if(!Number.isFinite(q.score))throw Error('No adjudication score');
         scores.push(q.score*(side==='w'?1:-1));
         const recent=scores.slice(-3);
         if(recent.length===3&&recent.every(x=>x>=1000||x<=-1000)&&recent.every(x=>Math.sign(x)===Math.sign(recent[0])))
          final=finish(Number(recent[0]>0),'decisive');
         else if(ply>=160)final=finish(.5,'cap');
         if(final)break;
        }
        const move=side===color?await choose(fen,history.slice(-8)):
         (await uci(opponent,'position fen '+start+(ply?' moves '+moves.join(' '):''),'go movetime '+ms)).move;
        const actual=board.move(move);
        if(!actual||actual.lan!==move)throw Error('Illegal reply '+key+' '+level+' '+move+' '+fen);
        moves.push(move);history.push(board.fen());
       }
       games.push(final);
      }
      const score=(games[0].points+games[1].points)/2;
      await report({step:'pair',key,level,scaled,rate,index,elo,start,games,score});
      const p=1/(1+10**((elo-target)/400));
      target=Math.min(3190,Math.max(1320,target+(j<4?560:j<9?340:200)*(score-p)));
     }
    }finally{s.close();aux.close();pat?.destroy?.();w?.terminate();}
   }
  }finally{opponent.close();judge.close();}
 }
 await Promise.all(lanes.map(lane));
}