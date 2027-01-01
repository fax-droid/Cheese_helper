// Firefox background fixture. Use after the engine tests, with about:blank selected.
{
  await initialized;
  const check=(v,m)=>{if(!v)throw Error('Bongcloud popup: '+m)};
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const until=async(probe,why)=>{
    for(let i=0;i<120;i++){if(await probe())return;await wait(50);}
    throw Error('Bongcloud popup timeout: '+why+' | '+JSON.stringify({
      live:state.live,method:state.strengthMethod,stored:(await browser.storage.local.get('prefs')).prefs?.bongcloud,
      suggestion:state.suggestion,display:el('lastmove')?.textContent
    }));
  };
  let frame;
  const el=id=>frame?.contentDocument?.getElementById(id);
  const reopen=async(expected,move)=>{
    frame?.remove();
    frame=document.createElement('iframe');
    frame.style.cssText='display:block;width:348px;height:540px;border:none';
    frame.src=browser.runtime.getURL('popup.html');
    (document.body||document.documentElement).appendChild(frame);
    await until(()=>el('engineType')?.value==='maia'&&el('skillValue')?.textContent.trim()==='11'&&
      el('bongcloud')?.checked===expected&&el('lastmove')?.textContent.includes('Play: '+move),
      'restore previous settings and suggested move '+move);
    check(el('bongcloud').type==='checkbox'&&!el('bongcloud').disabled,'missing or disabled checkbox');
  };
  const toggle=async(enabled,move)=>{
    const box=el('bongcloud');
    check(box.checked!==enabled,'wrong starting checkbox state');
    box.scrollIntoView({block:'center'});
    const r=box.getBoundingClientRect();
    check(r.width>0&&r.height>0&&r.left>=0&&r.right<=349&&r.top>=0&&r.bottom<=541,'checkbox outside popup');
    box.click();
    await until(async()=>{
      const p=(await browser.storage.local.get('prefs')).prefs;
      return p?.bongcloud===enabled&&p.engineType==='maia'&&p.skill===11&&prefs.bongcloud===enabled&&
        state.suggestion===move&&el('lastmove')?.textContent.includes('Play: '+move);
    },'persist '+enabled+' and update to '+move);
    check(/^Bongcloud/.test(state.strengthMethod)===enabled,'override method '+state.strengthMethod);
    await reopen(enabled,move);
  };
  await until(()=>!pollBusy,'idle background');
  const before={...prefs};
  pollBusy=true;
  try{
    resetEngine();
    prefs={...before,skill:11,engineType:'maia',enabled:true,voice:false,automove:false,autoNewGame:false,
      bongcloud:false,forceChess960:false,side:'both',think:400};
    await save();
    const board=new ChessAPosition();
    board.move('e4');board.move('e5');
    for(const [color,target] of [['white','e1e2'],['black','e8e7']]){
      if(color==='black')board.move('Nf3');
      const fen=board.fen();
      Object.assign(state,{fen,skill:11,chess960:false,gameFinished:false,thinking:true,evalFen:'',cp:null,
        bestMove:'',suggestion:'',lastError:'',strengthMethod:'',effectiveThinkMs:400});
      lastFen=fen;lastAnalysisResult=null;lastCompleted='';queued=true;
      analysisStartedAt=Date.now();effectiveThinkForPosition=400;
      await runPackedSearch(++seq,fen,400);
      const analysis=lastAnalysisResult;
      const normal=analysis?.packedChoice;
      check(analysis?.packedKey==='maia'&&analysis.packedLevel===11&&normal===state.suggestion&&normal!==target,
        'need distinct legal Maia move for '+color+' '+JSON.stringify(analysis)+' '+state.live);
      const legal=board.moves({verbose:true}).map(m=>m.from+m.to+(m.promotion||''));
      check(legal.includes(normal)&&legal.includes(target),'unexpected moves for '+fen);
      check(state.evalFen===fen&&Number.isFinite(state.cp),'no initial Stockfish score');
      const reference=()=>JSON.stringify([state.evalFen,state.cp,state.whiteChance,state.bestMove,state.depth,state.engineNodes]);
      const initial=reference();
      await reopen(false,normal);
      const score=el('score').textContent;
      await toggle(true,target);
      check(lastAnalysisResult===analysis&&reference()===initial&&el('score').textContent===score,
        'analysis changed on enable');
      await toggle(false,normal);
      check(lastAnalysisResult===analysis&&reference()===initial&&el('score').textContent===score,
        'analysis changed on disable');
      await report({step:'bongcloud-popup',color,engine:'maia',rating:1500,normal,override:target,
        restored:state.suggestion,score,best:state.bestMove,cp:state.cp,reopenOn:true,reopenOff:true});
    }
  }finally{
    frame?.remove();
    resetEngine();
    prefs=before;
    pollBusy=false;
    await save();
  }
}
