'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const ext=path.join(__dirname,'../extension');
const bg=fs.readFileSync(path.join(ext,'background.js'),'utf8');
const move=fs.readFileSync(path.join(ext,'move-check.js'),'utf8');
const engine=fs.readFileSync(path.join(ext,'engine.js'),'utf8');
const popup=fs.readFileSync(path.join(ext,'popup.js'),'utf8');
const css=fs.readFileSync(path.join(ext,'popup.css'),'utf8');

test('legacy dead runtime helpers and snapshot fields stay removed',()=>{
 for(const token of ['function gameOrigin(','function isGameTabUrl(','function inspectFinishedGame(','postGameRetryAttempts','state.running','state.lastObserved','canPlay:false','ourTurn:true','gameOver:false','replaying:false']){
  assert.equal(bg.includes(token),false,token);
 }
 assert.equal(move.includes("const STANDARD="),false);
 assert.equal(move.includes("const VAL="),false);
});

test('built-in worker no longer carries obsolete move-strength plumbing',()=>{
 assert.doesNotMatch(engine,/function chooseSkill\(/);
 assert.match(engine,/function analyze\(fen,requestedDepth,ms,chess960=false\)/);
 assert.doesNotMatch(engine,/const \{id,fen,depth,time,bongcloud,skill\}/);
});

test('popup cleanup removes unused cached prefs and dead primary style',()=>{
 assert.doesNotMatch(popup,/\bcurrent\s*=/);
 assert.doesNotMatch(css,/\.actions \.primary/);
});
