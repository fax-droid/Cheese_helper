"""Ensure rating changes cannot alter the bundled playing engines or error rates."""
from pathlib import Path
import json,zipfile,subprocess
from tables import scripts
human,prefix=scripts()
with zipfile.ZipFile('base.zip') as base:
    protected=[name for name in base.namelist() if name.startswith(('chessa-pack/','engine/')) or name in ('engine.js','move-check.js')]
    assert len(protected)>15
    for site in ('Lichess','ChessCom'):
        with zipfile.ZipFile('ChessA_Home_3.5.7_'+site+'.zip') as output:
            assert output.testzip() is None
            manifest=json.loads(output.read('manifest.json'))
            assert manifest['version']=='3.5.7'
            assert manifest['browser_specific_settings']['gecko']['id']=='chessa-home-'+site.lower()+'@local.invalid'
            for name in protected:
                assert base.read(name)==output.read(name),name
            assert output.read('human.js')==human.encode()
            assert b'ChessAMatches' in output.read('popup.js')
            subprocess.run(['node','--check'],input=output.read('popup.js'),check=True)
            test="""const vm=require('vm'),input=JSON.parse(require('fs').readFileSync(0,'utf-8'));
            function load(source){const g={};vm.runInNewContext(source,g);return g}
            const a=load(input[0]),b=load(input[1]);
            for(const k of Object.keys(b.ChessAScale))
              for(let i=1;i<=21;i++){
                if(a.ChessAHuman.reading(k,i,true).rate!==b.ChessAHuman.reading(k,i,true).rate)
                   throw Error(k+' '+i+' variation rate changed');
              }
            """
            subprocess.run(['node','-e',test],input=json.dumps([base.read('human.js').decode(),human]),text=True,check=True)
            print('PASS',site,len(protected),'unchanged engine files, 168 unchanged scale rates and valid package')
