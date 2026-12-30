
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const bg=fs.readFileSync(path.join(__dirname,'../extension/background.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'../extension/popup.html'),'utf8');
const popup=fs.readFileSync(path.join(__dirname,'../extension/popup.js'),'utf8');

test('auto new game limit controls are user-configurable and default off',()=>{
  assert.match(html,/id="autoNewGameLimitEnabled"/);
  assert.match(html,/id="autoNewGameLimit"[^>]*min="1"[^>]*max="999"/);
  assert.match(bg,/autoNewGameLimitEnabled:false,autoNewGameLimit:5/);
  assert.match(popup,/autoNewGameLimitEnabled/);
  assert.match(popup,/autoNewGameLimit/);
});

test('only successful automatic continuation increments the persistent counter',()=>{
  assert.match(bg,/if\(result\.ok\)\{[\s\S]*if\(action==='newgame'\)\{[\s\S]*autoNewGameCount\+\+/);
  assert.doesNotMatch(bg,/else pending\.push\(action\);[\s\S]{0,120}autoNewGameCount\+\+/);
  assert.match(bg,/browser\.storage\.local\.set\(\{prefs,autoNewGameCount\}\)/);
});

test('reaching the configured limit disables auto new game and persists it',()=>{
  assert.match(bg,/prefs\.autoNewGameLimitEnabled&&autoNewGameCount>=prefs\.autoNewGameLimit/);
  assert.match(bg,/prefs\.autoNewGame=false;state\.autoNewGameLimitReached=true;await save\(\)/);
  assert.match(bg,/Auto New Game disabled at its limit/);
});

test('manual reactivation resets the continuation counter',()=>{
  assert.match(bg,/changedKeys\.has\('autoNewGame'\).*?!old\.autoNewGame&&prefs\.autoNewGame/);
  assert.match(bg,/autoNewGameCount=0;state\.autoNewGameCount=0;state\.autoNewGameLimitReached=false/);
  assert.match(popup,/if\(s\.autoNewGameLimitReached[^;]+\)\$\('autoNewGame'\)\.checked=false/);
  assert.match(popup,/changedKeys,tabId/);
});
