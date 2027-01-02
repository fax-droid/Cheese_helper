"""Read the installed popup, compare every displayed value with the audit files."""
import json, time
from pathlib import Path
from selenium.webdriver.support.ui import WebDriverWait
def check(d):
    root=Path('chessa/matches')
    matches=json.loads((root/'matches.json').read_text())
    rapid=json.loads((root/'move-quality.json').read_text())
    result=d.execute_script("""
    const [matches,rapid]=arguments,$=id=>document.getElementById(id);
    const fire=(id,ev)=>$(id).dispatchEvent(new Event(ev,{bubbles:true}));
    const label=row=>(row[1]<0?'≤ ':row[1]>0?'≥ ':'≈ ')+row[0];
    const verify=(condition,msg)=>{if(!condition)throw Error(msg)};
    const fit=node=>node.scrollWidth<=node.clientWidth+1&&node.clientWidth>0;
    let count=0;
    for(const key of Object.keys(matches)){
      $('engineType').value=key;fire('engineType','change');
      verify($('engineType').selectedOptions[0].textContent.includes(label(matches[key][0][20])),key+' max');
      for(const mode of [0,1]){
        $('rapidScale').checked=!!mode;fire('rapidScale','change');
        for(const [metric,rows] of [['Match',matches[key][mode]],['Rapid',rapid[key][mode]]]){
          $('show'+metric).click();
          const buttons=Array.from($('levelsTable').children);
          verify(buttons.length===21&&$('ratingsPanel').open,key+' grid');
          for(const [i,row] of rows.entries()){
            const prefix=[key,mode,metric,i+1].join(' ');
            verify(buttons[i].textContent===((i+1)+' · '+label(row))&&fit(buttons[i]),prefix+' grid value or layout');
            buttons[i].click();
            verify($('skill').value===String(i+1)&&buttons[i].getAttribute('aria-pressed')==='true',prefix+' skill');
            verify($('matchRating').textContent===label(matches[key][mode][i]),prefix+' Elo');
            verify($('practiceRating').textContent===label(rapid[key][mode][i]),prefix+' Rapid');
            if(metric==='Match'){
              const games=row[4]+row[5]+row[6];
              verify($('gameRecord').textContent===games+' games · '+row[4]+' W / '+row[5]+' D / '+row[6]+' L',prefix+' results');
            }else verify($('evidence').textContent.includes(row[4].toFixed(2)),prefix+' loss');
            verify($('evidence').textContent.includes('90%')&&fit($('showMatch'))&&fit($('showRapid')),prefix+' interval or layout');
            count++;
          }
        }
      }
    }
    $('engineType').value='human';fire('engineType','change');
    $('showMatch').click();$('levelsTable').children[13].click();
    return [count,$('matchRating').textContent,$('practiceRating').textContent];
    """,matches,rapid)
    assert result[0]==672
    print('PASS 672 metric and level checks, including intervals, WDL, layout and button input',result)
    wait=WebDriverWait(d,12,.2)
    wait.until(lambda _ : d.execute_async_script("""
        const done=arguments[0];
        browser.storage.local.get('prefs').then(({prefs:p})=>done(p.engineType==='human'&&p.skill===14&&p.rapidScale));
    """))
    d.refresh()
    wait.until(lambda _ : d.execute_script("return document.getElementById('engineType').value==='human'&&document.getElementById('skill').value==='14'&&document.getElementById('rapidScale').checked"))
    assert d.execute_script("return ['matchRating','practiceRating'].map(id=>document.getElementById(id).textContent)")==result[1:]
    print('PASS persisted level, mode and both estimates')
    result=d.execute_script("""
        const $=id=>document.getElementById(id);
        $('kingWalk').click();
        const off=$('rapidScale').disabled&&$('ratingScope').textContent.includes('Native');
        $('kingWalk').click();
        document.documentElement.classList.add('android-popup');
        document.documentElement.style.width='320px';
        $('showRapid').click();
        const all=[...$('levelsTable').children,$('showRapid'),$('showMatch')];
        return [off,all.every(el=>el.clientWidth>0&&el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=320)];
    """)
    assert result==[True,True],result
    print('PASS King walk scale bypass and simulated 320 px mobile layout')
