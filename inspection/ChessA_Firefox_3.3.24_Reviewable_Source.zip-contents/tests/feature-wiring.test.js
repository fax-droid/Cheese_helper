'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dir=path.resolve(__dirname,'../extension');
const html=fs.readFileSync(path.join(dir,'popup.html'),'utf8');
const popup=fs.readFileSync(path.join(dir,'popup.js'),'utf8');
const bg=fs.readFileSync(path.join(dir,'background.js'),'utf8');

test('every user-facing setting in the popup is wired into stored settings',()=>{
 const expected=['enabled','skill','think','engineType','enginePath','delayFrom','delayTo','autoNewGame','autoNewGameLimitEnabled','autoNewGameLimit','ggOnLoss','wpOnWin','halveAtTen','side','automove','voice','bongcloud'];
 for(const id of expected){
  assert.match(html,new RegExp(`id="${id}"`),`missing popup control ${id}`);
  assert.match(popup,new RegExp(`['"]${id}['"]`),`popup does not wire ${id}`);
 }
});

test('non-setting controls have live event handlers',()=>{
 for(const id of ['playSelected','refresh','debugToggle','testNative']){
  assert.match(html,new RegExp(`id="${id}"`));
  assert.match(popup,new RegExp(`\\$\\('${id}'\\)\\.addEventListener`));
 }
});

test('voice, automove, bongcloud and post-game toggles reach behavior code',()=>{
 assert.match(bg,/if\(prefs\.voice&&state\.suggestion\)speak/);
 assert.match(bg,/if\(prefs\.automove&&sideMatches/);
 assert.match(bg,/selectPlayedMove\([^\n]+prefs\.bongcloud/);
 assert.match(bg,/PostGameRules\.decide/);
 assert.match(bg,/prefs\.ggOnLoss/);
 assert.match(bg,/prefs\.wpOnWin/);
 assert.match(bg,/prefs\.autoNewGame/);
});

test('manual play and refresh routes are handled by the background controller',()=>{
 assert.match(bg,/m\?\.type==='PLAY_SELECTED'/);
 assert.match(bg,/m\?\.type==='RESET'/);
});
