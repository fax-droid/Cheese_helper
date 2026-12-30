"use strict";
// Verified game-result parsing and result-relative post-game actions.
const PostGameRules = (() => {
  const score = value => {
    if (['white','black','draw'].includes(value))return value;
    const s = String(value || '').replace(/[\u2013\u2014\u2212]/g, '-').replace(/\s+/g, ' ').trim();
    if (/(^|\s)1\s*-\s*0(?=$|\s)/.test(s) || /white (?:is victorious|wins|won)/i.test(s)) return 'white';
    if (/(^|\s)0\s*-\s*1(?=$|\s)/.test(s) || /black (?:is victorious|wins|won)/i.test(s)) return 'black';
    if (/(^|\s)(?:½\s*-\s*½|1\/2\s*-\s*1\/2)(?=$|\s)/i.test(s) || /\bdraw\b/i.test(s))return 'draw';
    return '';
  };
  function decide(result,side,prefs){
    const winner=score(result);
    if (result==='puzzle')return prefs.autoNewGame?['newgame']:[];
    if (!winner)return [];
    const actions=[];
    if (side==='white'||side==='black') {
      if (prefs.ggOnLoss && winner!=='draw' && winner!==side)actions.push('gg');
      if (prefs.wpOnWin && winner===side)actions.push('wp');
    }
    if (prefs.autoNewGame)actions.push('newgame');
    return actions;
  }
  return Object.freeze({score,decide});
})();
if (typeof module !== 'undefined' && module.exports) module.exports=PostGameRules;
