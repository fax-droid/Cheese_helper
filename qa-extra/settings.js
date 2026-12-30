// Instrumented extension, real popup, browser storage, synthetic evaluation states.
{
 const check=(x,m)=>{if(!x)throw Error(m)};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const until=async(p,m)=>{for(let i=0;i<100;i++){if(await p())return;await wait(50)}throw Error(m)};
 const stored=async()=>(await browser.storage.local.get('prefs')).prefs;
 let f;
 const el=id=>f.contentDocument.getElementById(id);
 const txt=id=>el(id).textContent;
 const edit=(id,v,ev='change')=>{
  const e=el(id);
  if(e.type==='checkbox'){if(e.checked!==v)e.click();return}
  e.value=v;
  e.dispatchEvent(new f.contentWindow.Event(ev,{bubbles:true}));
 };
 const value=id=>el(id).type==='checkbox'?el(id).checked:el(id).value;
 const same=(o,p)=>Object.keys(o).every(k=>String(o[k])===String(p(k)));
 const open=async expected=>{
  f?.remove(); f=document.createElement('iframe');
  f.style.cssText='width:348px;height:540px;display:block;border:0';
  const loaded=new Promise(done=>f.onload=done);
  f.src=browser.runtime.getURL('popup.html');
  (document.body||document.documentElement).appendChild(f);
  await loaded;await until(()=>same(expected,value),'Settings restoration failed');
 };
 await until(()=>!pollBusy,'poll busy');
 const before={...prefs};
 pollBusy=true;
 try{
  resetEngine();
  prefs={...before,enabled:false,automove:false,autoNewGame:false,halveAtTen:false,autoNewGameLimitEnabled:false,voice:false,engineType:'built-in',skill:17,think:500,clockBoostThreshold:10,clockBoostDivisor:2};
  await save();await open({skill:17,think:500});
  check(el('clockBoostDivisor').disabled&&el('autoNewGameLimit').disabled,'dependent controls active');
  const options={enabled:false,autoNewGame:true,autoNewGameLimitEnabled:true,autoNewGameLimit:13,puzzleFailureFallback:true,ggOnLoss:true,wpOnWin:true,voice:true,bongcloud:true,automove:true,forceChess960:true,side:'top',delayFrom:1.2,delayTo:4.7,halveAtTen:true};
  for(const [k,v] of Object.entries(options))edit(k,v,k==='autoNewGameLimit'?'input':'change');
  const sync=async o=>{await until(async()=>{const p=await stored();return same(o,k=>p[k])&&same(o,k=>prefs[k])},'Failed to save '+JSON.stringify(o));await wait(120)};
  await sync(options);
  check(!el('clockBoostDivisor').disabled&&!el('autoNewGameLimit').disabled,'dependent controls disabled');
  edit('clockBoostThreshold',125,'input');edit('clockBoostDivisor',7,'input');
  await wait(230);
  check(txt('clockBoostThresholdValue')==='2m 05s'&&txt('clockBoostDivisorValue')==='7×','preview');
  check((await stored()).clockBoostThreshold===10&&(await stored()).clockBoostDivisor===2,'clock committed during preview');
  edit('clockBoostThreshold',125);edit('clockBoostDivisor',7);
  Object.assign(options,{clockBoostThreshold:125,clockBoostDivisor:7});
  await sync(options);await open(options);
  for(const side of ['white','black','bottom','both','top']){edit('side',side);await sync({side})}
  for(const shown of [true,false]){
   el('debugToggle').click();
   check(el('debugPanel').hidden===!shown&&el('debugToggle').getAttribute('aria-expanded')===String(shown),'Debug toggle');
  }
  await report({step:'settings',persisted:Object.keys(options),sides:5,debug:true});
  const fen='4k3/8/8/8/8/8/8/Q3K3 w - - 0 1';
  const draw=s=>f.contentWindow.displayState({fen,...s});
  draw({cp:135,whiteChance:70,evalFen:fen,suggestion:'a1b1',resolvedSide:'black',clockRapid:true,effectiveThinkMs:250});
  check(txt('score')==='+1.35'&&el('whitebar').style.width==='70%'&&txt('percentage').includes('Black 30.0%')&&!el('playSelected').disabled&&txt('sideInfo').includes('black')&&txt('clockStatus').includes('ACTIVE'),'current score');
  draw({cp:-80,whiteChance:25,evalFen:'prior',thinking:true});
  check(txt('score')==='≈ +9.00'&&txt('evalTitle')==='Material'&&txt('percentage').includes('-0.80')&&el('playSelected').disabled,'stale score');
  draw({cp:0,whiteChance:50,evalFen:fen});check(txt('score')==='+0.00','zero');
  for(const cp of [30000,-30000]){draw({cp,whiteChance:cp>0?105:-5,evalFen:fen});check(txt('score')===(cp>0?'Mate +':'Mate −')&&el('whitebar').style.width===(cp>0?'100%':'0%'),'mate')}
  draw({fen:'',platform:'android'});
  check(txt('score')==='—'&&el('customEngineOption').disabled&&!el('platformNote').hidden,'no board/Android');
  await report({step:'evaluation',states:6});
  edit('automove',false);f.remove();await wait(650);
  const saved=(await stored()).automove;
  await report({step:'closeImmediately',wanted:false,stored:saved});
  check(!saved,'Automove off lost on immediate popup close');
 }finally{f?.remove();resetEngine();prefs=before;await save();pollBusy=false}
}