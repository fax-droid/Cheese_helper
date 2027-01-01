"""Instrument the installed Firefox engine worker, reusing the normal test harness."""
from pathlib import Path
import json,sys
job=sys.argv[1]
key,edition,start,stop=job.split('_')
key=key.replace('builtin','built-in')
data=json.load(open('positions.json'))
plan=dict(key=key,levels=list(range(int(start),int(stop)+1)),positions=[data['data'][i][3] for i in data['idx']])
Path('test.js').write_text(Path('chessa/calibration/bench.js').read_text().replace('JOB',json.dumps(plan)))
sys.argv=['probe.py',str(next(Path().glob('ChessA_*_'+edition+'_Universal.zip'))),'test.js']
code=Path('qa3326/probes.py').read_text().replace('time.monotonic()-start<180','time.monotonic()-start<840').replace("print('Popup',item,flush=True)","print('Popup',item.get('step'),item.get('level'),str(item.get('error',''))[:260],flush=True)")
exec(compile(code,'probe','exec'))
batches=[x for x in results if x['step']=='batch']
assert len(batches)==len(plan['levels'])
Path('out').mkdir(exist_ok=True)
Path('out/'+job+'.json').write_text(json.dumps(batches))
