"""Regression cases for published ChessA, using the same loopback round fixture."""
import time,sys
from selenium.webdriver.support.ui import WebDriverWait

def run(env,suite):
    d,configure,setup,accepted,audit,status,end,diag,position,game,popup,w=[env[x] for x in
        ('d','configure','setup','accepted','audit','get_status','end','diag','position','game','popup','w')]
    errors=[]
    def expect(cond,msg):
        print('PASS' if cond else 'FAIL',msg,flush=True)
        if not cond: errors.append(msg)
    def switch(tab):
        d.switch_to.window(tab)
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
    def ready(placement):
        def current(_):
            s=status()['state']
            return s if s.get('fen','').split(' ')[0]==placement and not s.get('thinking') and s.get('evalFen')==s['fen'] and s.get('suggestion') else False
        try:return WebDriverWait(d,10,.15).until(current)
        except Exception:raise AssertionError((placement,diag(d)))
    if suite=='anonymous':
        configure(d,'built-in','white',auto=False,level=20)
        edit(wpOnWin=True)
        edit(ggOnWin=True)
        expect(not status()['prefs']['wpOnWin'],'one greeting per win')
        for mode,want in [('anonymous',['Good game']),('disabled',[]),('unavailable',[]),('draft',[])]:
            tab=setup(w,'white')
            time.sleep(1.65)
            d.execute_script("""
              const mode=arguments[0],app=document.querySelector('.round__app');
              window.hits=[];
              const side=document.createElement('div');
              side.className='round__side';
              side.innerHTML='<div class="mchat"><input type="text" class="mchat__say" placeholder="Log in to chat" disabled><div class="mchat__presets"></div></div>';
              document.body.prepend(side);
              if(mode==='anonymous'||mode==='disabled'){
                for(const [key,title] of [['gg','Good game'],['wp','Well played']]){
                  const control=document.createElement('span');
                  control.textContent=key;
                  control.title=title;
                  if(mode==='disabled')control.className='disabled';
                  control.onclick=()=>{hits.push(title);control.className='disabled'};
                  side.querySelector('.mchat__presets').append(control);
                }
              }
              if(mode==='draft'){
                const box=side.querySelector('input');box.disabled=false;box.value='unsent draft';
              }
              app.insertAdjacentHTML('beforeend','<div class="result-wrap"><p class="result">1-0</p></div>');
            """,mode)
            time.sleep(3)
            hits=d.execute_script('return hits')
            expect(hits==want,('anonymous controls',mode,hits,want))
            if mode=='draft':expect(d.execute_script("return document.querySelector('.mchat__say').value")=='unsent draft','preserve unsent draft')
            switch(popup);s=status()['state'];print('CHAT',mode,s.get('chatStatus'),flush=True)
            switch(tab);end()
        edit(wpOnWin=True)
        expect(not status()['prefs']['ggOnWin'],'switch back to WP')
    elif suite=='range':
        configure(d,'built-in','white',bong=False,auto=False,delay=5,level=20)
        d.execute_script("let e=document.getElementById('delayTo');e.value='2';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))")
        time.sleep(.65)
        p=status()['prefs'];expect(p['delayTo']==2 and p['delayFrom']==2,('lower upper endpoint',p['delayFrom'],p['delayTo']))
        d.execute_script("let e=document.getElementById('delayFrom');e.value='0.5';e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));let f=document.getElementById('delayTo');f.value='2.7';f.dispatchEvent(new Event('input',{bubbles:true}))")
        time.sleep(.65)
        value=d.execute_script("return document.getElementById('delayTo').value")
        expect(value=='2.7',('second endpoint draft survived async update',value))
        d.execute_script("document.getElementById('delayTo').dispatchEvent(new Event('change',{bubbles:true}))")
        time.sleep(.6)
        p=status()['prefs'];expect(p['delayFrom']==.5 and p['delayTo']==2.7,('both endpoints saved',p['delayFrom'],p['delayTo']))
    elif suite=='giveback':
        import chess
        configure(d,'built-in','white',auto=False,level=5)
        edit(giveBack=True)
        expect(not status()['prefs']['bongcloud'],'Give back cancels Bongcloud')
        WebDriverWait(d,23,.1).until(lambda _:status()['state'].get('walkReady'))
        edit(kingWalk=True)
        expect(not status()['prefs']['giveBack'],'King walk cancels give back')
        edit(giveBack=True)
        expect(not status()['prefs']['kingWalk'],'Return mode cancels king walk')
        d.refresh()
        WebDriverWait(d,6,.1).until(lambda _:d.execute_script("return document.getElementById('giveBack')?.checked"))
        for side,fen,want in [
            ('white','k7/1RK5/8/8/8/8/8/8 w - - 0 1','b7a7'),
            ('black','8/8/8/8/8/8/1rk5/K7 b - - 0 1','b2a2'),
            ('white','7k/8/8/8/8/8/4PPP1/1Q3RK1 w - - 0 1','b1h7'),
            ('white','k7/1RK5/8/8/8/8/7p/8 w - - 0 1',None)]:
            configure(d,'built-in',side,bong=False,auto=False,level=5)
            edit(think=3000)
            line=chess.Board(fen)
            tab=setup(line,side,exact=True)
            time.sleep(.5)
            switch(popup)
            state=ready(line.board_fen())
            print('GIVE BACK',fen,state['suggestion'],state.get('strengthMethod'),state.get('walkStatus'),state.get('cp'),flush=True)
            if want:
                expect(state['suggestion']==want,('verified choice',side,want,state['suggestion']))
                expect(state['strengthMethod'].startswith('Give back'),'playing policy used')
                edit(automove=True)
                switch(tab)
                move=accepted()
                expect(move==want,('actual material offer',move))
                line.push_uci(move)
                captures=[m for m in line.legal_moves if line.is_capture(m)]
                expect(len(captures)==1,'offer can be accepted')
                if captures:
                    line.push(captures[0])
                    expect(line.is_insufficient_material() if want!='b1h7' else line.piece_at(chess.F1)==chess.Piece(chess.ROOK,chess.WHITE),'verified result')
            else:
                expect('Offering' not in state['strengthMethod'] and state['suggestion']==state['bestMove'],'refuse unsafe pawn promotion')
                switch(tab)
            end()
        edit(giveBack=False)
    elif suite=='walk':
        import chess
        configure(d,'built-in','white',auto=False,level=20)
        edit(kingTarget='a3',kingWalk=True,kingRelative=True)
        expect(not status()['prefs']['bongcloud'],'King walk cancels ordinary Bongcloud')
        start_ready=time.monotonic()
        WebDriverWait(d,18,.1).until(lambda _:status()['state'].get('walkReady'))
        print('Safety worker warmed in',round(time.monotonic()-start_ready,2),'seconds after selection',flush=True)
        expect(d.execute_script("return document.getElementById('kingTarget').options.length")==64,'64 target squares')
        for side,fen,want,reply,finish,back,target,key in [
            ('white','7k/8/8/8/8/8/7P/2K5 w - - 0 34','c1b2','h8g8','b2a3','g8h8','a3','built-in'),
            ('black','5k2/p7/8/8/8/8/8/K7 b - - 0 34','f8g7','a1b1','g7h6','b1a1','h6','patricia')]:
            configure(d,key,side,bong=False,auto=True,level=13)
            edit(think=2200)
            line=chess.Board(fen)
            tab=setup(line,side,exact=True)
            for i,(wanted,other) in enumerate([(want,reply),(finish,back)]):
                first=accepted(i+1)
                expect(first==wanted,('automove toward '+target,first,wanted))
                if first!=wanted:
                    switch(popup);print('WALK failure',status()['state'].get('walkStatus'),diag(d),flush=True)
                    raise AssertionError((first,wanted))
                line.push_uci(first)
                d.execute_script('window.updateRound(arguments[0],arguments[1])',*position(line))
                time.sleep(1.15)
                if i==1:
                    switch(popup);edit(automove=False);switch(tab)
                line.push_uci(other)
                d.execute_script('window.updateRound(arguments[0],arguments[1])',*position(line))
            time.sleep(1.35);switch(popup)
            s=ready(line.board_fen())
            expect(s.get('walkStatus')=='Reached '+target and 'King walk' not in s['strengthMethod'],('normal play on arrival',s.get('walkStatus'),s['strengthMethod']))
            if side=='black':
                edit(kingRelative=False)
                s=ready(line.board_fen())
                WebDriverWait(d,4).until(lambda _:d.execute_script("return document.getElementById('walkInfo').textContent.startsWith('Target a3')"))
                expect(s.get('walkStatus')!='Reached h6','absolute a3 while Black at bottom')
                edit(kingRelative=True)
                expect(ready(line.board_fen()).get('walkStatus')=='Reached h6','restore rotated square on same position')
            switch(tab);end()
        for side,fen,unsafe in [('white','8/2N5/8/1q6/2k5/1R6/1K6/8 w - - 0 25','b2a3'),
                                ('black','8/6k1/6r1/5K2/6Q1/8/5n2/8 b - - 0 25','g7h6'),
                                ('white','7k/8/8/8/8/8/1P6/2K5 w - - 0 1','')]:
            configure(d,'stockfish',side,bong=False,auto=False,level=21)
            edit(think=2200)
            line=chess.Board(fen)
            tab=setup(line,side,exact=True)
            time.sleep(1.5);switch(popup);s=ready(line.board_fen())
            diagWalk=(side,s['suggestion'],s.get('walkStatus'),s['strengthMethod'])
            if unsafe:
                expect(s['suggestion']!=unsafe and s['suggestion']==s['bestMove'] and 'Risk' in s.get('walkStatus',''),('avoid mate in one',diagWalk))
            else:
                expect(s['suggestion'] in ('b2b3','b2b4') and 'Clearing' in s.get('walkStatus',''),('prepare route',diagWalk))
            switch(tab);end()
        edit(bongcloud=True)
        expect(not status()['prefs']['kingWalk'],'ordinary Bongcloud cancels King walk')
        expect(d.execute_script("return getComputedStyle(document.getElementById('walkInfo')).display")== 'none','hide inactive walk status')
        configure(d,'built-in','white',bong=False,auto=True,level=20)
        edit(kingWalk=True,think=0)
        tab=setup(w,'white',exact=True)
        expect(bool(accepted()),'zero budget never blocks normal automove')
        switch(tab);end()
    elif suite=='once':
        for auto in [True,False]:
            configure(d,'stockfish','both',auto=auto,level=21)
            line=game(w)
            tab=setup(line,'white',exact=not auto)
            if not auto:
                time.sleep(1.7)
                switch(popup)
                s=ready(line.board_fen())
                expect('Bongcloud' in s['strengthMethod'] and s['suggestion']=='e1e2','manual offer before click')
                edit(bongcloud=False)
                s=ready(line.board_fen())
                expect(s['suggestion']==s['bestMove'] and 'Bongcloud' not in s['strengthMethod'],'cancel unused offer')
                edit(bongcloud=True)
                s=ready(line.board_fen())
                expect(s['suggestion']=='e1e2' and 'Bongcloud' in s['strengthMethod'],'rearmed unplayed offer')
                # Click the popup control after the board has focus.
                d.execute_script("setTimeout(()=>document.getElementById('playSelected').click(),550)")
                switch(tab)
            first=accepted()
            expect(first=='e1e2',('first confirmed move',auto,first))
            time.sleep(1.1)
            line.push_uci(first)
            if auto:
                switch(popup);edit(automove=False);switch(tab)
            d.execute_script('window.updateRound(arguments[0],arguments[1])',*position(line))
            time.sleep(1.3)
            switch(popup)
            for phase in ['opposite','refresh','engine-change','toggle']:
                if phase=='refresh':d.execute_script("document.getElementById('refresh').click()")
                if phase=='engine-change':configure(d,'built-in','both',auto=False,level=21)
                if phase=='toggle':
                    edit(bongcloud=False)
                    edit(bongcloud=True)
                time.sleep(.65)
                s=ready(line.board_fen())
                expect('Bongcloud' not in s['strengthMethod'] and s['suggestion']==s['bestMove'],
                     ('one per game',phase,auto,s['strengthMethod'],s['suggestion'],s['bestMove']))
            # Same board tab, same game, king returns home. Rewind to an earlier opening position.
            switch(tab)
            for u in ['b8c6','e2e1','g8f6']:line.push_uci(u)
            d.execute_script('window.updateRound(arguments[0],arguments[1])',*position(line))
            time.sleep(1)
            switch(popup)
            s=ready(line.board_fen())
            expect('Bongcloud' not in s['strengthMethod'],('returned king',s['strengthMethod']))
            switch(tab)
            d.execute_script('window.updateRound(arguments[0],arguments[1])',*position(game(w)))
            time.sleep(1.3);switch(popup)
            s=ready(game(w).board_fen())
            expect('Bongcloud' not in s['strengthMethod'],('same game revisited',s['strengthMethod']))
            switch(tab)
            d.execute_script("history.pushState(null,'','/game/newround' + arguments[0])",str(int(auto)))
            time.sleep(1.8);switch(popup)
            s=ready(game(w).board_fen())
            expect('Bongcloud' in s['strengthMethod'] and s['suggestion']=='e1e2',('fresh game',s['strengthMethod']))
            switch(tab);end()
    elif suite=='clock':
        configure(d,'built-in','bottom',auto=False,level=20)
        edit(halveAtTen=True,clockBoostThreshold=10,clockBoostDivisor=4)
        tab=setup(w,'white')
        time.sleep(1.7)
        for secs,rapid in [(11,False),(10,True),(20,True)]:
            d.execute_script("document.querySelector('.rclock-bottom .time').textContent=arguments[0]",'00:'+str(secs))
            time.sleep(.8)
            switch(popup)
            WebDriverWait(d,4,.1).until(lambda _:status()['state'].get('clockSeconds')==secs)
            s=ready(game(w).board_fen())
            expect(s.get('clockRapid')==rapid and s.get('clockSeconds')==secs and s.get('effectiveThinkMs')==(50 if rapid else 200),
                ('clock',secs,s.get('clockSeconds'),s.get('clockRapid'),s.get('effectiveThinkMs')))
            switch(tab)
        end()
        configure(d,'built-in','top',auto=False,level=20)
        tab=setup(w,'black')
        time.sleep(1.7);switch(popup)
        s=ready(game(w).board_fen())
        expect(s['resolvedSide']=='white' and not s['clockRapid'],('top after flip, reset',s['resolvedSide'],s['clockRapid']))
        edit(forceChess960=True)
        time.sleep(1)
        expect(ready(game(w).board_fen())['chess960'],'force Chess960')
        edit(forceChess960=False)
        time.sleep(1)
        expect(not ready(game(w).board_fen())['chess960'],'resume automatic variant')
        edit(enabled=False)
        switch(tab)
        time.sleep(.8)
        expect(not audit(),'master switch suspended play')
        switch(popup);edit(enabled=True)
        time.sleep(.9)
        expect(bool(ready(game(w).board_fen())['suggestion']),'master switch restored analysis')
        switch(tab);end()
    elif suite=='results':
        configure(d,'built-in','white',auto=False,level=20)
        for result,labels,want in [('1-0',['New game','WP','GG'],['WP','New game']),
                                   ('0-1',['New game','Accept rematch','WP','GG'],['GG','Accept rematch']),
                                   ('1/2-1/2',['New game','Back to tournament','WP','GG'],['Back to tournament']),
                                   ('1-0',['span:wp'],['wp']),('0-1',['span:gg'],['gg']),
                                   ('1/2-1/2',['Revanche','Neuer Gegner'],['Revanche'])]:
            chatOnly=labels[0].startswith('span:')
            edit(autoNewGame=not chatOnly,autoNewGameLimitEnabled=True,ggOnLoss=True,wpOnWin=True,autoNewGameLimit=1)
            tab=setup(w,'white');time.sleep(1.7)
            d.execute_script("""
             window.hits=[];
             const app=document.querySelector('.round__app');
             app.insertAdjacentHTML('beforeend','<div class="result-wrap"><p class="result"></p></div><div class="follow-up"></div><div class="mchat__presets"></div>');
             app.querySelector('.result').textContent=arguments[0];
             for(let l of arguments[1]){
                const span=l.startsWith('span:');
                const b=document.createElement(span?'span':'button');
                if(span){l=l.slice(5);b.title=l==='wp'?'Well played':'Good game'}
                if(l==='Revanche'){b.className='fbt rematch white glowing';b.title='Dein Gegner möchte eine neue Partie mit dir spielen'}
                b.textContent=l;b.onclick=()=>hits.push(l);
                app.querySelector(span?'.mchat__presets':'.follow-up').append(b);
             }
            """,result,labels)
            time.sleep(3.6)
            hits=d.execute_script('return hits')
            expect(hits==want,('postgame',result,hits,want))
            switch(popup);r=status();s=r['state']
            if not chatOnly:expect(r['prefs']['autoNewGame'] and s['autoNewGameCount']==0,('inert control consumed quota',s['autoNewGameCount']))
            time.sleep(.85)
            display=d.execute_script("return ['evalTitle','percentage','score'].map(i=>document.getElementById(i).textContent)")
            expect(s['gameFinished'] and not s['suggestion'] and (result=='1/2-1/2' or display[2]!='+0.00'),('result display',result,display))
            switch(tab);end()
    elif suite in ('timing-on','timing-off','drag','hold'):
        import statistics
        from selenium.webdriver.common.action_chains import ActionChains
        on=suite!='timing-off'
        drag=suite=='drag'
        configure(d,'built-in','white',bong=on,auto=True,level=20)
        tracked=suite in ('timing-on','timing-off')
        think=800 if tracked else 100
        edit(delayFrom=.1,delayTo=.9,think=think,halveAtTen=False,includeBoardTime=True)
        line=game('e2e4')
        tab=setup(line,'white',mode='Drag' if drag else 'ClickOrDrag',player='white',exact=True)
        time.sleep(1.4)
        start=[];observed=[]
        def update():
            return d.execute_script("""
              const t=Date.now();
              window.updateRound(arguments[0],arguments[1]);
              if(document.querySelector('.rclock-bottom.running')){
                clearInterval(window.testWatch);
                const clock=document.querySelector('.rclock-bottom .time');
                window.testWatch=setInterval(()=>{
                  if(window.audit?.ms>=t){clearInterval(window.testWatch);return;}
                  clock.textContent='00:'+(58-(Date.now()-t)/1000).toFixed(2);
                },25);
              }
              return t;
            """,*position(line))
        for n in range(1, (4 if drag or suite=='hold' else 13)):
            u=['e7e5','b8c6','g8f6','f8c5','d7d6','c8g4','h7h6','a7a6','b7b6','a6a5','b6b5','c6b4'][n-1]
            if u not in [m.uci() for m in line.legal_moves]:
                u=sorted(m.uci() for m in line.legal_moves if not m.promotion)[0]
            line.push_uci(u)
            start.append(update())
            if suite=='hold':
                board=d.find_element('css selector','cg-board')
                ActionChains(d).move_to_element_with_offset(board,-210,150).click_and_hold().perform()
                time.sleep(1.7)
                expect(len((audit() or {}).get('moves',[]))==n-1,'No move while holding a piece')
                ActionChains(d).release().perform()
            WebDriverWait(d,12,.06).until(lambda _:len((audit() or {}).get('moves',[]))>=n)
            r=audit()
            assert r['legal'] and r['observed']==r['expected'] and len(r['moves'])==n,r
            observed.append(r['ms'])
            print('TURN',n,u,r['move'],r['ms']-start[-1],flush=True)
            line.push_uci(r['move'])
            update()
            time.sleep(.16 if n%2 else 1.15)
            assert len(audit()['moves'])==n
        time.sleep(.9)
        switch(popup)
        rows=status()['state']['testTimings']
        print('TIMERS',rows,flush=True)
        expect(len(rows)==len(observed),('timer count',len(rows),len(observed)))
        if len(rows)==len(observed):
            for name,values in {
              'chosen_ms':[r['extra'] for r in rows],
              'search_ms':[r['queued']-r['analysis'] for r in rows],
              'wakeup_ms':[r['attempts'][0]-r['due'] for r in rows],
              'vs_clock_ms':[t-a-r['extra']-think for t,a,r in zip(observed,start,rows)],
              'turn_to_search_ms':[r['analysis']-t for r,t in zip(rows,start)],
              'time_after_due_ms':[t-r['due'] for r,t in zip(rows,observed)],
              'total_ms':[t-a for t,a in zip(observed,start)]}.items():
                print(name,'median',statistics.median(values),'samples',values,flush=True)
            expect(all(100<=r['extra']<=900 for r in rows),'all random waits bounded')
            expect(all(r['due']>=r['queued']+r['extra']-2 for r in rows),'sampled pause independent of search and detection')
            if tracked:
                drift=[t-a-r['extra']-think for t,a,r in zip(observed,start,rows)]
                expect(statistics.median(abs(e) for e in drift)<85,'median clock error below 85 ms')
                timing=status()['state'].get('lastTiming',{})
                print('LAST TIMING',timing,flush=True)
                expect(timing.get('delay')==rows[-1]['extra'] and timing.get('verify',0)>0,'popup records correct sample with separate verification')
            expect(all(len(r['attempts'])==1 for r in rows) or suite=='hold','one attempt per turn')
        switch(tab);end()
    else: raise ValueError(suite)
    assert not errors,errors
