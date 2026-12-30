'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const rules=require('../extension/postgame.js');
const bg=fs.readFileSync(path.join(__dirname,'../extension/background.js'),'utf8');
const injection=bg.slice(bg.indexOf('async function pressPostGameAction'),bg.indexOf('const MAX_ANALYSIS_DEPTH='));
function page({score='1-0',buttons=['GG','WP','New game'],board=true,contextText='',chat=false}={}){
  const clicked=[],sent=[];
  const rect=()=>({width:200,height:120});
  const elements=buttons.map(item=>{
    const data=typeof item==='string'?{text:item}:{...item};
    return {textContent:data.text||'',disabled:false,getBoundingClientRect:rect,
      getAttribute(name){if(name==='href')return data.href||null;if(name==='aria-label')return data.aria||null;if(name==='title')return data.title||null;return null},
      click(){clicked.push(data.text||data.aria||data.title||data.href||'');}};
  });
  const result=score?{textContent:score,getAttribute(){return null},getBoundingClientRect:rect}:null;
  const contextEl={textContent:contextText,getBoundingClientRect:rect,getAttribute(){return null}};
  class FakeInput {}
  Object.defineProperty(FakeInput.prototype,'value',{configurable:true,get(){return this._value||''},set(v){this._value=String(v)}});
  const form={requestSubmit(){sent.push(input.value);input.value='';}};
  const input=Object.assign(new FakeInput(),{tagName:'INPUT',_value:'',disabled:false,readOnly:false,isContentEditable:false,className:'mchat__say',
    getBoundingClientRect:rect,getAttribute(name){if(name==='name')return 'message';if(name==='placeholder')return 'Chat';return null},
    focus(){},dispatchEvent(){return true},closest(sel){return sel==='form'?form:null}});
  const chatScope={className:'mchat',getBoundingClientRect:rect,
    querySelectorAll(sel){if(sel.includes('textarea')||sel.includes('input[type="text"]'))return [input];return [];},
    querySelector(){return null}};
  const document={
    querySelector(sel){if(sel==='cg-board')return board?{}:null;if(sel==='.round__app')return null;return null;},
    querySelectorAll(sel){
      if(sel==='button,a,[role="button"]')return elements;
      if(result&&['.result-wrap .result','.result-wrap p.result','.result-wrap'].includes(sel))return [result];
      if(contextText&&['.rcontrols','.round__app__actions','.offer','.game__status','.round__app'].includes(sel))return [contextEl];
      if(chat&&sel==='.mchat')return [chatScope];
      return [];
    }
  };
  class FakeEvent{constructor(type,opts){this.type=type;Object.assign(this,opts)}}
  class FakeKeyboardEvent extends FakeEvent{}
  const context={location:{origin:'https://game.example',pathname:'/round/A1'},document,
    Event:FakeEvent,KeyboardEvent:FakeKeyboardEvent,HTMLInputElement:FakeInput,HTMLTextAreaElement:FakeInput,
    setTimeout,clearTimeout,Promise};
  vm.runInNewContext(injection+'\nthis.press=pressPostGameAction;',context);
  return {...context,clicked,sent,input};
}
test('postgame result parser handles wins, losses and draws including wrapper text',()=>{
 assert.equal(rules.score('1–0'),'white');
 assert.equal(rules.score('0-1'),'black');
 assert.equal(rules.score('½-½'),'draw');
 assert.equal(rules.score('½-½ Draw by agreement'),'draw');
 assert.equal(rules.score('white'),'white');
 assert.equal(rules.score('Black is victorious'),'black');
 assert.equal(rules.score(''),'');
});
test('result-relative postgame choices and order',()=>{
 const prefs={ggOnLoss:true,wpOnWin:true,autoNewGame:true};
 assert.deepEqual(rules.decide('black','white',prefs),['gg','newgame']);
 assert.deepEqual(rules.decide('white','white',prefs),['wp','newgame']);
 assert.deepEqual(rules.decide('draw','white',prefs),['newgame']);
 assert.deepEqual(rules.decide('white','both',prefs),['newgame']);
 assert.deepEqual(rules.decide('white','white',{}),[]);
});
test('postgame injection presses only requested matching preset button',async()=>{
 const p=page();
 assert.equal((await p.press('https://game.example','wp','/round/A1','white')).ok,true);
 assert.deepEqual(p.clicked,['WP']);
 assert.equal((await p.press('https://game.example','newgame','/round/A1','white')).ok,true);
 assert.deepEqual(p.clicked,['WP','New game']);
 assert.equal((await p.press('https://game.example','gg','/round/A1','black')).ok,false);
 assert.deepEqual(p.clicked,['WP','New game']);
});
test('GG/WP falls back to the chat composer when no preset button exists',async()=>{
 const loss=page({score:'0-1',buttons:['New game'],chat:true});
 const gg=await loss.press('https://game.example','gg','/round/A1','black');
 assert.equal(gg.ok,true);assert.equal(gg.mode,'chat-text');assert.deepEqual(loss.sent,['GG']);
 const win=page({score:'1-0',buttons:['New game'],chat:true});
 const wp=await win.press('https://game.example','wp','/round/A1','white');
 assert.equal(wp.ok,true);assert.equal(wp.mode,'chat-text');assert.deepEqual(win.sent,['WP']);
});
test('postgame injection refuses stale navigation and missing result',async()=>{
 const p=page({score:'',buttons:['New game']});
 assert.equal((await p.press('https://game.example','newgame','/round/A1','white')).ok,false);
 assert.equal((await p.press('https://game.example','newgame','/round/OLD','white')).ok,false);
 assert.equal(p.clicked.length,0);
});
test('auto new game prioritizes an incoming rematch over ordinary new game',async()=>{
 const p=page({buttons:['New game','Join the game'],contextText:'Your opponent wants to play a new game with you'});
 const r=await p.press('https://game.example','newgame','/round/A1','white');
 assert.equal(r.ok,true);assert.equal(r.mode,'accept-rematch');assert.deepEqual(p.clicked,['Join the game']);
});
test('auto new game accepts a generic Accept button only with rematch context',async()=>{
 const p=page({buttons:['New game','Accept'],contextText:'Rematch offer from opponent'});
 const r=await p.press('https://game.example','newgame','/round/A1','white');
 assert.equal(r.ok,true);assert.equal(r.mode,'accept-rematch');assert.deepEqual(p.clicked,['Accept']);
 const q=page({buttons:['New game','Accept'],contextText:'Finished'});
 const r2=await q.press('https://game.example','newgame','/round/A1','white');
 assert.equal(r2.ok,true);assert.equal(r2.mode,'new-game');assert.deepEqual(q.clicked,['New game']);
});
test('auto new game prioritizes tournament continuation',async()=>{
 const p=page({buttons:['New game',{text:'Back to tournament',href:'/tournament/abc123'}]});
 const r=await p.press('https://game.example','newgame','/round/A1','white');
 assert.equal(r.ok,true);assert.equal(r.mode,'tournament');assert.deepEqual(p.clicked,['Back to tournament']);
});
test('auto new game can fall back to Rematch when it is the only continuation',async()=>{
 const p=page({buttons:['Rematch']});
 const r=await p.press('https://game.example','newgame','/round/A1','white');
 assert.equal(r.ok,true);assert.equal(r.mode,'rematch');assert.deepEqual(p.clicked,['Rematch']);
});
test('postgame controller retries delayed continuation controls and gives chat a grace window',()=>{
 assert.match(bg,/const POST_GAME_RETRY_MS=20000/);
 assert.match(bg,/const POST_GAME_CHAT_GRACE_MS=2500/);
 assert.match(bg,/requestFastPoll\(200\)/);
 assert.match(bg,/postGameDoneActions\.has\(action\)/);
 assert.match(bg,/Waiting for .*continuation control/);
});
test('postgame defaults disabled and native host test button exists',()=>{
 assert.match(bg,/autoNewGame:false,autoNewGameLimitEnabled:false,autoNewGameLimit:5,puzzleFailureFallback:false,ggOnLoss:false,wpOnWin:false/);
 assert.match(bg,/activeGameKey!==runningKey/);
 const popup=fs.readFileSync(path.join(__dirname,'../extension/popup.html'),'utf8');
 for(const id of ['autoNewGame','ggOnLoss','wpOnWin','testNative']) assert.match(popup,new RegExp(`id="${id}"`));
 assert.match(bg,/m\?\.type==='TEST_NATIVE'/);
});
