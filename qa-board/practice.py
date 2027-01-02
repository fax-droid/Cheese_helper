"""Offline end-to-end exercises. No connection to a remote chess service."""
import time,shutil,json
from pathlib import Path
import chess
from selenium.webdriver.support.ui import WebDriverWait

def run(env,suite):
    d,configure,setup,accepted,audit,status,end,diag,position,game,popup,root,server,fen=[env[x] for x in
        ('d','configure','setup','accepted','audit','get_status','end','diag','position','game','popup','root','server','report_fen')]
    def switch(tab):d.switch_to.window(tab)
    def edit(**changes):
        d.execute_script("""
         for(const [id,value] of Object.entries(arguments[0])){
           const e=document.getElementById(id);
           if(e.type==='checkbox')e.checked=value;else e.value=value;
           e.dispatchEvent(new Event(['skill','think'].includes(id)?'input':'change',{bubbles:true}));
         }
        """,changes)
        time.sleep(.48)
        assert all(status()['prefs'][k]==v for k,v in changes.items()),(changes,status()['prefs'])
    def wait(fn,secs=12):return WebDriverWait(d,secs,.1).until(lambda _:fn())
    def ready(b):
        def read():
            s=status()['state']
            return s if s.get('suggestion') and s.get('fen','').split(' ')[0]==b.board_fen() and not s['thinking'] else False
        try:return wait(read,18)
        except Exception:raise AssertionError((diag(d),status()['state'].get('fen'),b.fen()))
    def load(b,route='game',query='',orientation=None):
        path=root/route
        path.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(Path(__file__).with_name('com-fixture.html'),path/'index.html')
        d.switch_to.new_window('tab')
        d.get('http://www.chess.com/'+route+('' if route=='game' else '/')+query)
        wait(lambda:d.execute_script('return !!window.loaded'))
        d.execute_script('window.loadPosition(...arguments)',fen(b),orientation or ('white' if b.turn else 'black'),position(b)[1],'chess960' if b.chess960 else 'standard')
        time.sleep(1.35)
        tab=d.current_window_handle;switch(popup)
        return tab
    if suite in ('book','combook','bookengines','combookengines'):
        com=suite.startswith('com')
        configure(d,'built-in','bottom',auto=False,bong=False,level=12)
        def selected():
            return d.execute_script("return [...document.querySelectorAll('#bookList input:checked')].map(e=>e.value)")
        def saved():
            return d.execute_async_script("const done=arguments[0];browser.storage.local.get('prefs').then(r=>done(r.prefs.openings))")
        def select(ids):
            d.execute_script("""
              document.getElementById('bookPanel').open=true;
              const selected=arguments[0];
              if(!selected.length)document.getElementById('clearBook').click();
              else for(const box of document.querySelectorAll('#bookList input'))
               if(box.checked!==selected.includes(box.value))box.click();
            """,ids)
            wait(lambda:sorted(saved())==sorted(ids) and sorted(status()['prefs']['openings'])==sorted(ids))
            assert sorted(selected())==sorted(ids),selected()
            assert d.execute_script("return document.getElementById('bookCount').textContent")==(
                str(len(ids))+' selected' if ids else 'Off')
        assert d.execute_script("return document.querySelectorAll('#bookList input').length")==33
        select(['alien','polish'])
        d.refresh()
        wait(lambda:selected()==['alien','polish'])
        assert saved()==selected()
        select([]);d.refresh()
        wait(lambda:d.execute_script("return document.getElementById('bookCount').textContent")=='Off')
        assert not saved() and not status()['prefs']['openings']
        print('PASS 33 checkboxes, multi-select, persisted state, clear and reopen',flush=True)
        def board(b,source):
            if com:
                tab=load(b,query='?pointer&'+source)
                if source=='history':
                    switch(tab)
                    d.execute_script('for(const san of arguments[0])window.addMove(san)',[step['san'] for step in position(b)[0][1:]])
                    switch(popup)
                return tab
            tab=setup(b,'white' if b.turn else 'black',exact={'exact':True,'estimate':'missing','history':'scoresheet'}[source])
            time.sleep(.8);switch(popup)
            return tab
        def play(b,source,choices,engine='Built-in'):
            select(list(choices))
            labels=d.execute_script("""
              return [...document.querySelectorAll('#bookList input:checked')].map(e=>[e.value,e.parentElement.textContent.trim()])
            """)
            expected={'Opening · '+name:choices[key] for key,name in labels}
            tab=board(b,source)
            # Exercise the unmodified ZIP. A legitimate 20% bypass calls for a
            # fresh analysis. Never accept a coincidental engine move as proof.
            for attempt in range(14):
                if attempt:
                    d.execute_async_script("const done=arguments[0];browser.runtime.sendMessage({type:'RESET'}).then(done)")
                s=ready(b)
                if s['strengthMethod'].startswith('Opening · '):break
            print('BOOK',s['engineName'],source,s['fen'],s['strengthMethod'],s['suggestion'],'attempt',attempt+1,flush=True)
            assert engine in s['engineName'] and s['strengthMethod'] in expected,(engine,expected)
            move=expected[s['strengthMethod']]
            assert s['suggestion']==move
            assert s['evalFen']==s['fen'] and s.get('cp') is not None
            if com and source=='estimate':assert s['fen'].split()[2]=='-',s['fen']
            edit(automove=True);switch(tab)
            assert accepted()==move and move in position(b)[1]
            switch(popup);edit(automove=False);switch(tab);end()
        if suite.endswith('engines'):
            engines={'built-in':'Built-in','patricia':'Patricia','maia':'Maia','human':'Maia Hybrid',
                     'stockfish':'Stockfish','reckless':'Reckless','rodent':'Rodent','zahak':'Zahak'}
            for i,(key,name) in enumerate(engines.items()):
                edit(engineType=key,think=600,skill=15)
                if i%2:play(game('e2e4'),'estimate',{'alien':'c7c6','najdorf':'c7c5'},name)
                else:play(game('e2e4 e7e5 g1f3 b8c6'),'estimate',{'italian':'f1c4','spanish':'f1b5'},name)
            print('PASS all eight engines applied a checked line and played it',flush=True)
            return
        alien=game('e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 g8f6 e4g5 h7h6')
        play(alien,'exact',{'alien':'g5f7'})
        select(['najdorf'])
        other=game('d2d4')
        tab=board(other,'exact');s=ready(other)
        assert not s['strengthMethod'].startswith('Opening') and s['suggestion'] in position(other)[1]
        switch(tab);end()
        print('PASS fallback outside selected lines',flush=True)
        edit(forceChess960=True)
        b=game('e2e4');tab=board(b,'exact');s=ready(b)
        assert s['chess960'] and not s['strengthMethod'].startswith('Opening')
        switch(tab);end();edit(forceChess960=False)
        select(['italian']);edit(bongcloud=True)
        b=game('e2e4 e7e5');tab=board(b,'exact');s=ready(b)
        assert s['isBongcloud'] and s['suggestion']=='e1e2',s['strengthMethod']
        switch(tab);end();edit(bongcloud=False)
        print('PASS Chess960 bypass and Bongcloud precedence',flush=True)
        play(game('e2e4'),'estimate',{'najdorf':'c7c5'})
        transposed=game('e2e4 c7c6 d2d4 d7d5 b1d2 d5e4 d2e4 g8f6 e4g5 h7h6')
        play(transposed,'history',{'alien':'g5f7'})
        print('PASS opening moves accepted for both colors',flush=True)
        # Recreate the add-on background, then reopen its popup from another
        # tab. The checked line must survive more than a page refresh.
        origin=d.current_url
        stamp="return browser.extension.getBackgroundPage().performance.timeOrigin"
        old=d.execute_script(stamp)
        d.switch_to.new_window('tab');spare=d.current_window_handle
        switch(popup)
        d.execute_script("setTimeout(()=>browser.runtime.reload(),150)")
        switch(spare);time.sleep(1.8);d.get(origin)
        wait(lambda:selected()==['alien'])
        assert d.execute_script(stamp)!=old and saved()==['alien']
        print('PASS opening retained across add-on reload',flush=True)
        return
    if suite=='efficiency':
        configure(d,'built-in','white',auto=False,bong=False,level=17)
        edit(halveAtTen=True)
        tab=setup(game('e2e4 e7e5'),'white',exact=True)
        time.sleep(1.6)
        d.execute_script("""
          let secs=600;
          setInterval(()=>{secs--;document.querySelector('.rclock-bottom .time').textContent='00:'+(secs/10).toFixed(1)},100)
        """)
        time.sleep(.7);switch(popup)
        s=ready(game('e2e4 e7e5'))
        start=s['readCount']
        time.sleep(12)
        s=status()['state'];reads=s['readCount']-start
        print('BOARD READS over 12s =',reads,flush=True)
        print('Clock sample',s.get('clockPair'),flush=True)
        Path('reads.txt').write_text(str(reads))
        switch(tab);end();return
    if suite=='tempo':
        configure(d,'human','white',auto=False,bong=False,level=13)
        edit(dynamic=True,think=1600,halveAtTen=False)
        b=game('e2e4 e7e5')
        tab=setup(b,'white',exact=True)
        time.sleep(1.6);switch(popup);s=ready(b)
        print('HUMAN',s['strengthMethod'],s.get('tempo'),flush=True)
        assert s['engineName']=='Maia Hybrid' and s['suggestion'] in [m.uci() for m in b.legal_moves]
        assert s['tempo']['us']==298 and s['tempo']['them']==299
        switch(tab)
        d.execute_script("document.querySelector('.rclock-bottom .time').textContent='00:03.5'; document.querySelector('.rclock-top .time').textContent='01:28'")
        switch(popup)
        wait(lambda:status()['state'].get('clockPair',{}).get('bottom')==3.5,3)
        assert status()['state']['clockPair']['top']==88
        d.execute_script("document.getElementById('refresh').click()")
        time.sleep(.5);s=ready(b)
        assert s['tempo']['budget']<250,s.get('tempo')
        print('DYNAMIC critical clock',s.get('tempo'),flush=True)
        switch(tab);end()
        edit(dynamic=False,think=350)
        d.execute_script("document.getElementById('bookPanel').open=true; document.querySelector('#bookList input').click()")
        time.sleep(.5)
        ids=status()['prefs']['openings'];assert len(ids)==1
        d.refresh();wait(lambda:d.execute_script("return document.querySelector('#bookList input')?.checked"))
        d.execute_script("document.getElementById('clearBook').click()");time.sleep(.4)
        assert not status()['prefs']['openings']
        print('BOOK persisted and cleared',ids,flush=True)
        times=d.execute_script("""
          const now=new Date(), text=offset=>new Date(now.getTime()+offset*60000).toTimeString().slice(0,5);
          return [text(-60),text(-30),text(30)];
        """)
        edit(moveStart=times[0],moveEnd=times[1],gameStart=times[0],gameEnd=times[1],schedule=True)
        edit(automove=True)
        tab=setup(b,'white',exact=True);time.sleep(2)
        assert not audit(),audit()
        switch(popup);assert status()['state']['hours']=={'moves':False,'games':False}
        edit(moveEnd=times[2])
        assert status()['state']['hours']=={'moves':True,'games':False}
        switch(tab)
        d.execute_script('window.updateRound(arguments[0],arguments[1])',*position(b))
        print('HOURS resumed',accepted(),flush=True)
        end();return
    if suite in ('nextgame','comnextgame'):
        com=suite=='comnextgame'
        configure(d,'built-in','white',auto=False,bong=False,level=12)
        edit(autoNewGameLimit=2,autoNewGameLimitEnabled=True,autoNewGame=True)
        b=game('e2e4 c7c5')
        if com:tab=load(b,query='?pointer')
        else:
            tab=setup(b,'white',exact=True)
            time.sleep(1.2);switch(popup)
        ready(b);edit(automove=True);switch(tab)
        assert accepted(1) in position(b)[1]
        d.execute_script(Path(__file__).with_name('next-game.js').read_text())
        def finish(style,b):
            steps,legal=position(b)
            d.execute_script('window.finishRound(...arguments)',style,fen(b) if com else steps,legal)
        def hits():return d.execute_script("return window.hits")
        def quota(n):
            switch(popup)
            s=status()
            print('Starts',s['state']['autoNewGameCount'],'active',s['prefs']['autoNewGame'],s['state'].get('postGame'),flush=True)
            assert s['state']['autoNewGameCount']==n and s['prefs']['autoNewGame']==(n<2)
            assert s['prefs']['automove']
            switch(tab)
        time.sleep(1)
        finish('stale',b)
        wait(lambda:len(hits())>0)
        time.sleep(2.1)
        assert hits()==['stale'],hits()
        quota(0)
        d.execute_script('window.replaceStale()')
        assert accepted(2) in position(b)[1]
        assert hits()==['stale','start'],hits()
        quota(1)
        time.sleep(1)
        finish('score' if com else 'late',b)
        assert accepted(3) in position(b)[1]
        assert hits()==['stale','start','start'],hits()
        quota(2)
        time.sleep(1)
        finish('score',b)
        time.sleep(3)
        assert hits()==['stale','start','start'] and len(audit()['moves'])==3,(hits(),audit())
        print('PASS two starts, three legal moves, third start suppressed',hits(),audit()['moves'],flush=True)
        end();return
    if suite=='comrematch':
        configure(d,'built-in','bottom',auto=False,bong=False,level=12)
        edit(autoNewGame=True,autoNewGameLimitEnabled=True,autoNewGameLimit=1)
        b=game('e2e4 c7c5')
        tab=load(b,query='?pointer')
        ready(b);edit(automove=True);switch(tab)
        assert accepted() in position(b)[1]
        time.sleep(1)
        d.execute_script("window.finishGame('draw')")
        switch(popup)
        wait(lambda:'Waiting for New Game' in d.execute_script("return document.getElementById('practiceStatus').textContent"))
        switch(tab)
        assert audit()['unwanted']==[],audit()
        d.execute_script("""
          window.trapAction('Accept rematch');
          window.trapAction('Play Again');
          window.trapAction('Retry');
          window.trapAction('Revanche annehmen');
          window.trapAction('Rückspiel');
          window.trapAction('New Game',{'aria-label':'Rematch'});
          window.trapAction('New Game',{'data-action':'play-again'});
          window.trapAction('Rematch',{'data-testid':'new-game-button'});
          window.trapAction('New Game',{'class':'rematch'});
          window.trapAction('New Game',{'disabled':''});
        """)
        # Stay on this screen beyond the controller's initial 20-second retry window.
        switch(popup)
        wait(lambda:status()['state'].get('postGame','').startswith('Waiting for the next game control'),30)
        st=status()
        assert st['prefs']['autoNewGame'] and st['state']['autoNewGameCount']==0,st['state']['postGame']
        switch(tab)
        assert audit()['unwanted']==[] and audit()['restarted']==0,audit()
        print('PASS no rematch, replay or quota debit after 20 seconds',flush=True)
        d.execute_script("window.showNewGame()")
        assert accepted(2) in position(b)[1]
        assert audit()['unwanted']==[] and audit()['restarted']==1,audit()
        switch(popup)
        st=status()
        assert not st['prefs']['autoNewGame'] and st['state']['autoNewGameCount']==1
        print('PASS delayed New Game once, next legal move, one quota debit',flush=True)
        switch(tab);end();return
    if suite=='comnavigate':
        configure(d,'built-in','bottom',auto=False,bong=False,level=12)
        edit(autoNewGame=True,autoNewGameLimitEnabled=True,autoNewGameLimit=1)
        b=game('e2e4 c7c5')
        dest=game('d2d4')
        path=root/'game'/'live'/'2'
        path.mkdir(parents=True,exist_ok=True)
        args=json.dumps([fen(dest),'black',position(dest)[1]])
        page=Path(__file__).with_name('com-fixture.html').read_text()
        (path/'index.html').write_text(page.replace('window.loaded=true;',f'window.loadPosition(...{args});window.loaded=true;'))
        tab=load(b,query='?pointer')
        ready(b);edit(automove=True);switch(tab)
        assert accepted() in position(b)[1]
        time.sleep(1)
        d.execute_script("""
          window.finishGame('black');
          window.trapAction('Play again',{'data-cy':'game-over-play-again-button'});
          window.trapAction('Accept Rematch');
          window.trapAction('Rematch',{'data-cy':'game-over-new-game-button'});
          window.trapAction('New Game',{'data-cy':'rematch-button'});
          window.showNewGame('New 5 min').onclick=()=>{
            sessionStorage.traps=JSON.stringify(window.audit.unwanted);
            location.assign('/game/live/2/?pointer');
          };
        """)
        wait(lambda:'/game/live/2/' in d.current_url and d.execute_script('return !!window.loaded'))
        assert d.execute_script('return sessionStorage.traps')=='[]'
        move=accepted()
        assert move in position(dest)[1]
        switch(popup);s=status()
        print('Navigated to game two as Black',move,s['state'].get('postGame'),s['state']['autoNewGameCount'],flush=True)
        assert s['state']['resolvedSide']=='black' and s['prefs']['automove']
        assert not s['prefs']['autoNewGame'] and s['state']['autoNewGameCount']==1
        switch(tab);end();return
    if suite=='comcomputer':
        configure(d,'built-in','bottom',auto=False,bong=False,level=12)
        edit(autoNewGame=True,autoNewGameLimitEnabled=True,autoNewGameLimit=1)
        b=game('e2e4 e7e5')
        tab=load(b,route='play/computer',query='?pointer')
        ready(b);edit(automove=True);switch(tab)
        assert accepted() in position(b)[1]
        time.sleep(1)
        d.execute_script(Path(__file__).with_name('next-game.js').read_text())
        d.execute_script("window.finishRound('late',...arguments)",fen(b),position(b)[1])
        assert accepted(2) in position(b)[1]
        assert d.execute_script('return window.hits')==['start']
        switch(popup)
        assert not status()['prefs']['autoNewGame'] and status()['state']['autoNewGameCount']==1
        print('PASS computer game with late button',flush=True)
        switch(tab);end();return
    if suite=='compromotion':
        configure(d,'stockfish','bottom',auto=False,bong=False,level=21)
        edit(think=450)
        for fen0,expected,query in [
          ('2k5/P7/3K4/8/8/8/8/8 w - - 0 1','a7a8q','?pointer&slow&tap&template&preview&decoy&retry'),
          ('2k5/P7/3K4/8/8/8/8/8 w - - 0 1','a7a8q','?pointer&autoqueen'),
          ('8/4NPBk/5K2/8/8/8/8/8 w - - 0 1','f7f8n','?pointer&later&autoqueen&tap&shadow&attr&async'),
          ('8/8/8/8/8/5k2/4npbK/8 b - - 0 1','f2f1n','?pointer&portal&down&autoqueen&attr'),
          ('8/1P6/k7/8/K7/8/8/8 w - - 0 1','b7b8r','?pointer&shadow&tap&autoqueen'),
          ('1q6/P7/8/8/8/2N5/7K/k7 w - - 0 1','a7b8b','?pointer&autoqueen&down&template')]:
            b=chess.Board(fen0)
            tab=load(b,route='game',query=query)
            choice=ready(b)['suggestion']
            print('Promotion',query,expected,'chosen',choice,flush=True)
            assert choice==expected,(choice,expected)
            edit(automove=True);switch(tab)
            move=accepted()
            result=audit()
            assert move==expected and result['requests']==1 and not result['foreign'],result
            n=2 if 'retry' in query else 0 if query=='?pointer&autoqueen' else 1
            assert result['taps']==[expected[-1]]*n,result
            if expected=='b7b8r':
                b.push_uci(move)
                b.push(next(iter(b.legal_moves)))
                d.execute_script('window.updatePosition(...arguments)',fen(b),position(b)[1])
                print('After underpromotion',accepted(2),flush=True)
            switch(popup);edit(automove=False);switch(tab);end()
        return
    if suite=='comrecovery':
        configure(d,'built-in','white',auto=False,bong=False,level=12)
        b=game('e2e4 e7e5')
        for query in ['?pointer&wrapped&shadow','?pointer&preview&decoy&template','?pointer&small']:
            tab=load(b,route='analysis',query=query)
            ready(b)
            edit(automove=True);switch(tab)
            print('Board found',query,accepted(),flush=True)
            assert not audit()['foreign']
            switch(popup);edit(automove=False);switch(tab);end()
        tab=load(b,query='?pointer')
        ready(b);switch(tab)
        d.execute_script("window.savedKing=document.querySelector('.piece.wk');window.savedKing.remove()")
        switch(popup);edit(automove=True)
        wait(lambda:'incomplete' in status()['state'].get('lastError','').lower())
        switch(tab)
        assert not audit()['moves']
        d.execute_script("document.querySelector('wc-chess-board').append(savedKing)")
        print('Redraw recovered',accepted(),flush=True)
        time.sleep(1)
        assert len(audit()['moves'])==1
        switch(popup);edit(automove=False);switch(tab)
        b.push_uci(audit()['move']);b.push(next(iter(b.legal_moves)))
        d.execute_script('window.updatePosition(...arguments)',fen(b),position(b)[1])
        switch(popup);ready(b);switch(tab)
        # Simulate a missed pointerup. Only a trusted, button-free move with the
        # same pointer id should release the lock, followed by its normal cooldown.
        d.execute_script("""
          window.__chessAComInputActivity.buttons=1;
          window.addEventListener('pointermove',e=>window.__chessAComInputActivity.id=e.pointerId,
            {capture:true,once:true});
        """)
        switch(popup);edit(automove=True)
        wait(lambda:'interaction' in status()['state'].get('lastError','').lower())
        switch(tab)
        assert len(audit()['moves'])==1
        from selenium.webdriver.common.action_chains import ActionChains
        ActionChains(d).move_to_element(d.find_element('css selector','wc-chess-board')).perform()
        print('Lost release recovered',accepted(2),flush=True)
        time.sleep(1)
        d.switch_to.new_window('tab')
        d.get('http://www.chess.com/game?pointer&late')
        wait(lambda:d.execute_script('return !!window.loaded'))
        d.execute_script('window.loadPosition(...arguments)',fen(b),'white',position(b)[1])
        time.sleep(1)
        assert not audit()['moves']
        d.execute_script("document.querySelector('wc-chess-board').style.removeProperty('display')")
        print('Late board adopted',accepted(),flush=True)
        end();switch(tab);end();return
    if suite=='discovery':
        configure(d,'built-in','white',auto=False,bong=False,level=12)
        old=setup(game('e2e4'),'white',exact=True,player='white')
        time.sleep(1.2)
        b=game('e2e4 c7c5')
        tab=setup(b,'white',exact=True)
        d.execute_script("""
          const preview=document.createElement('cg-board');
          preview.style.cssText='display:block;width:710px;height:710px;position:absolute;left:500px;top:15px';
          preview.innerHTML='<piece class="white pawn"></piece>';
          document.body.append(preview);
        """)
        time.sleep(1.4);switch(popup)
        ready(b);edit(automove=True);switch(tab)
        print('Lichess active board over incomplete preview',accepted(),flush=True)
        end();switch(old)
        assert not audit() or not audit()['moves']
        end();return
    if suite=='comsequence':
        assert status()['prefs']['side']=='bottom'
        assert status()['prefs']['automove']
        print('COM default follows the bottom player',flush=True)
        edit(think=250,delayTo=0,automove=False)
        for side in ['white','black']:
            b=game('e2e4 c7c5' if side=='white' else 'g1f3 d7d5 d2d4')
            tab=load(b,query='?pointer&history&preview',orientation=side)
            switch(tab)
            d.execute_script("for(const san of arguments[0])window.addMove(san)",[q['san'] for q in position(b)[0][1:]])
            time.sleep(.5)
            switch(popup)
            state=ready(b)
            assert state['fen']==fen(b),(state['fen'],fen(b))
            assert state['resolvedSide']==side
            edit(automove=True)
            switch(tab)
            for i in range(1,5):
                move=accepted(i)
                b.push_uci(move)
                assert audit()['observed']==b.board_fen()
                print('COM untimed',side,i,move,flush=True)
                reply=next(iter(b.legal_moves))
                san=b.san(reply)
                b.push(reply)
                if i<4:
                    d.execute_script('window.updatePosition(arguments[0],arguments[1]);window.addMove(arguments[2])',fen(b),position(b)[1],san)
            time.sleep(.6)
            assert len(audit()['moves'])==4
            switch(popup);edit(automove=False);switch(tab);end()
        for route,query,b,expected in [
            ('analysis','?pointer&shadow',game('d2d4 d7d5'),None),
            ('practice','?pointer&later',chess.Board('2k5/P7/3K4/8/8/8/8/8 w - - 0 1'),'a7a8q'),
            ('analysis','?pointer&later&autoqueen',chess.Board('8/4NPBk/5K2/8/8/8/8/8 w - - 0 1'),'f7f8n'),
            ('analysis','?pointer&later&autoqueen',chess.Board('8/8/8/8/8/5k2/4npbK/8 b - - 0 1'),'f2f1n')]:
            if expected:
                mates=[]
                for move in b.legal_moves:
                    b.push(move)
                    if b.is_checkmate():mates.append(move.uci())
                    b.pop()
                assert b.is_valid() and mates==[expected],(b.fen(),mates)
            edit(engineType='stockfish',think=450,skill=21)
            tab=load(b,route=route,query=query)
            state=ready(b)
            edit(automove=True);switch(tab)
            m=accepted()
            assert m in position(b)[1] and (not expected or m==expected),(m,expected)
            print('COM',route,query,m,flush=True)
            switch(popup);edit(automove=False);switch(tab);end()
        print('PASS',suite,flush=True)
        return
    if suite=='compuzzle':
        configure(d,'built-in','bottom',auto=False,bong=False,level=12)
        edit(autoNewGame=True,autoNewGameLimitEnabled=True,autoNewGameLimit=1)
        b=game('e2e4 e7e5')
        tab=load(b,route='puzzles/123')
        ready(b);switch(tab)
        d.execute_script("""
          window.continued=0;
          const el=document.createElement('button');
          el.dataset.cy='next-puzzle';el.textContent='Next puzzle';
          el.onclick=()=>window.continued++;
          document.body.append(el);
        """)
        wait(lambda:d.execute_script('return window.continued')==1,8)
        time.sleep(1)
        assert d.execute_script('return window.continued')==1
        switch(popup);assert not status()['prefs']['autoNewGame']
        print('PASS puzzle continue and stop at one',flush=True)
        switch(tab);end();return
    if suite=='comextras':
        configure(d,'human','bottom',auto=False,bong=False,level=12)
        edit(think=550,dynamic=True,rapidScale=True)
        b=game('e2e4 e7e5')
        tab=load(b,route='game/round1')
        state=ready(b)
        assert state['tempo']['us']==298.3 and state['tempo']['them']==300,state['tempo']
        assert d.execute_script("return document.querySelectorAll('#levelsTable button').length===21 && document.getElementById('practiceRating').textContent.length>0")
        edit(voice=True,delayTo=2,dynamic=False)
        edit(delayFrom=2)
        ready(b);edit(automove=True);edit(automove=False)
        switch(tab);time.sleep(2.4)
        assert not audit()['moves']
        switch(popup);edit(voice=False,delayFrom=0,delayTo=0)
        state=ready(b)
        result=d.execute_async_script("""
          const done=arguments[1];
          browser.runtime.sendMessage({type:'PLAY_SELECTED',tabId:arguments[0]}).then(done)
        """,state['tabId'])
        assert result['ok'],result.get('error')
        switch(tab)
        assert accepted()==state['suggestion']
        print('PASS clocks, levels, settings, cancel queued input, manual move',flush=True)
        end();return
    if suite=='comengines':
        for i,key in enumerate(('built-in','stockfish','maia','human','patricia','rodent','reckless','zahak')):
            configure(d,key,'bottom',auto=False,bong=False,level=15)
            edit(think=600)
            b=game('e2e4' if i%2 else 'e2e4 c7c5')
            tab=load(b,query='?pointer')
            state=ready(b)
            assert state['cp'] is not None and state['evalFen']==state['fen']
            edit(automove=True);switch(tab)
            move=accepted()
            assert move==state['suggestion'] and move in position(b)[1]
            print('PASS /game',key,move,flush=True)
            switch(popup);edit(automove=False);switch(tab);end()
        return
    if suite=='com960':
        tests=[('human',chess.Board.from_chess960_pos(29),None),
          ('stockfish',chess.Board('2rkr3/2p1p3/8/8/8/8/8/RK6 w A - 0 1',chess960=True),'b1a1'),
          ('maia',chess.Board('rk6/8/8/8/8/8/2P1P3/2RKR3 b a - 0 1',chess960=True),'b8a8')]
    else:
        tests=[('human',game('e2e4 e7e5'),'e1e2'),('patricia',game('e2e4 e7e5 g1f3'),'e8e7'),
               ('built-in',game('e2e4 c7c5'),None)]
    for key,b,goal in tests:
        configure(d,key,'bottom',auto=False,bong=suite=='com' and bool(goal),level=21 if key=='stockfish' else 12)
        edit(dynamic=True,think=450)
        tab=load(b);s=ready(b)
        assert s['chess960']==b.chess960,(s['fen'],s.get('chess960'))
        print('COM',key,s['suggestion'],s['strengthMethod'],s.get('clockPair'),flush=True)
        assert s['suggestion'] in [m.uci() for m in b.legal_moves] and (not goal or s['suggestion']==goal)
        assert s['clockPair']['top'] is not None and s['clockPair']['bottom'] is not None
        edit(automove=True);switch(tab)
        assert accepted()==s['suggestion']
        time.sleep(.65);switch(popup);edit(automove=False)
        if key=='built-in':
            edit(autoNewGame=True,ggOnWin=True)
            switch(tab);d.execute_script("window.finishGame('white')")
            wait(lambda:audit().get('chat')==['gg'],8)
            time.sleep(1.1)
            assert not audit()['unwanted'] and not audit()['restarted'],audit()
            d.execute_script("window.showNewGame('Neues Spiel')")
            wait(lambda:audit()['restarted']==1,8)
            assert audit().get('chat')==['gg'] and not audit()['unwanted'],audit()
            print('PASS one GG, skipped Rematch and waited for Neues Spiel',flush=True)
        switch(tab);end()
    print('PASS',suite,flush=True)
