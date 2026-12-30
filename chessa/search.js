// ChessA local search. Load ChessAPosition and ChessAPlayer before the first run.
// Use separate instances for play and analysis. Cancel on puzzle or tab changes.
(() => {
  'use strict';
  const aborted=()=>new DOMException('Search superseded or cancelled','AbortError');
  const limits={maia:9,patricia:21,stockfish:21,reckless:21,rodent:21,zahak:21};
  const bound=(v,lo,hi,fallback)=>v==null||!Number.isFinite(+v)?fallback:Math.max(lo,Math.min(hi,Math.round(+v)));
  class ChessASearch {
    constructor(){
      this.player=null;
      this.active=null;
      this.closed=false;
      this.key=null;
    }
    cancel(){
      const job=this.active;
      this.active=null;
      if(job)job.abort(aborted());
      const player=this.player;
      this.player=null;
      this.key=null;
      if(player)player.close();
    }
    close(){this.closed=true;this.cancel();}
    async run({key,fen='startpos',moves=[],level,ms,score,history,frcMoves}={}){
      if(this.closed)throw aborted();
      const frc=frcMoves!==undefined;
      if(this.active||frc!==this.frc||key!==this.key||(key==='zahak'&&level!==this.lastLevel))this.cancel();
      this.lastLevel=level;
      this.frc=frc;
      if(typeof key!=='string'||!Object.prototype.hasOwnProperty.call(limits,key))throw Error('Unknown local engine');
      if(typeof fen!=='string'||!fen.trim())throw Error('Expected startpos or FEN');
      const start=fen.trim();
      let board;
      if(frc){
        // ChessMoveCheck supplies legal king-to-rook castle coordinates. Preserve Shredder-FEN for UCI.
        if(key!=='stockfish'||!Array.isArray(frcMoves)||moves.length)throw Error('Unsupported variant request');
        if(!frcMoves.length)return '0000';
        const allowed=frcMoves.map(m=>({from:m.slice(0,2),to:m.slice(2,4),promotion:m.slice(4)}));
        board={chess960:true,fen:()=>start,history:()=>[],turn:()=>start.split(' ')[1],moves:()=>allowed};
      }else{
        board=start==='startpos'?new globalThis.ChessAPosition():new globalThis.ChessAPosition(start);
        const list=typeof moves==='string'?moves.trim().split(/\s+/).filter(Boolean):moves;
        if(!Array.isArray(list))throw Error('Expected an array or string of moves');
        for(const token of list){
          if(!board.move(token))throw Error('Invalid move in position history');
        }
        if(board.isCheckmate()||board.isStalemate()||board.isInsufficientMaterial())return '0000';
      }
      const strength=bound(level,1,limits[key],key==='maia'?5:21);
      const duration=bound(ms,0,60000,750);
      if(!this.player){
        this.player=new globalThis.ChessAPlayer(key);
        this.key=key;
      }
      const job={};
      const abort=new Promise((_,reject)=>{job.abort=reject;});
      this.active=job;
      const emit=typeof score==='function'?value=>{
        if(this.active===job)score(value);
      }:undefined;
      try{
        const search=this.player.play(board,strength,duration,emit,history);
        const move=await Promise.race([abort,search]);
        if(this.active!==job)throw aborted();
        return move;
      }catch(error){
        if(this.active!==job)throw aborted();
        this.active=null;
        this.cancel();
        throw error;
      }finally{
        if(this.active===job)this.active=null;
      }
    }
  }
  globalThis.ChessASearch=ChessASearch;
})();
