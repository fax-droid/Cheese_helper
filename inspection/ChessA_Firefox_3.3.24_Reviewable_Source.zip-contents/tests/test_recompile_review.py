"""Build command routing and arithmetic specification; not compiled WASM tests."""
import itertools,json,os,pathlib,random,shutil,subprocess,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
def clamp(x):return min(32767,max(-32768,x))
class ReviewedBuild(unittest.TestCase):
 def test_profiles(self):
  with tempfile.TemporaryDirectory() as d:
   p=pathlib.Path(d);shutil.copy(ROOT/'build_wasm_profiles.sh',p)
   (p/'embed_nets.py').write_text('pass\n')
   compiler=p/'fake-compiler';compiler.write_text('#!/usr/bin/env python3\nimport json,os,sys\nwith open(os.environ["COMPILER_LOG"],"a") as f:f.write(json.dumps(sys.argv[1:])+"\\n")\n');compiler.chmod(0o755)
   log=p/'calls';env=dict(os.environ,EMCC=str(compiler),EMXX=str(compiler),COMPILER_LOG=str(log))
   for profile in ['baseline','lto','simd','asyncify-lto','stop-2048','stop-4096','fixed-heap']:
    if log.exists():log.unlink()
    subprocess.run(['bash',str(p/'build_wasm_profiles.sh'),profile],env=env,check=True,capture_output=True)
    cc,cxx=[json.loads(x) for x in log.read_text().splitlines()][-2:]
    root='source/engine' if profile in ('baseline','lto') else 'recompile-candidate/engine'
    self.assertEqual(cxx[0],root+'/src/patricia.cpp');self.assertEqual(cc[0],root+'/src/fathom/src/tbprobe.c')
    self.assertNotIn('-ffast-math',cxx)
    for args in (cc,cxx):self.assertEqual('-flto' in args,profile not in ('baseline','simd'))
    self.assertIn('-sALLOW_MEMORY_GROWTH='+('0' if profile=='fixed-heap' else '1'),cxx)
    masks=[x for x in cxx if x.startswith('-DPATRICIA_WASM_STOP_POLL_MASK=')]
    self.assertEqual(masks,{'stop-2048':['-DPATRICIA_WASM_STOP_POLL_MASK=2047u'],'stop-4096':['-DPATRICIA_WASM_STOP_POLL_MASK=4095u']}.get(profile,[]))
   log.unlink();r=subprocess.run(['bash',str(p/'build_wasm_profiles.sh'),'direct'],env=env,capture_output=True)
   self.assertEqual(r.returncode,2);self.assertFalse(log.exists())
 def test_saturation_counterexample(self):
  self.assertEqual(clamp(32760+100-100),32760);self.assertEqual(clamp(clamp(32760+100)-100),32667)
 def test_widened_spec(self):
  rng=random.Random(335)
  for adds,subs in itertools.product(range(3),repeat=2):
   for _ in range(2000):
    source=rng.randint(-32768,32767);a=[rng.randint(-32768,32767) for _ in range(adds)];b=[rng.randint(-32768,32767) for _ in range(subs)]
    exact=source+sum(a)-sum(b);self.assertTrue(-(2**31)<=exact<2**31)
    lane=source
    for v in a:lane+=v
    for v in b:lane-=v
    self.assertEqual(clamp(lane),clamp(exact))
 def test_narrow_product(self):
  narrowed=((255*32767+32768)%65536)-32768
  self.assertNotEqual(narrowed*255,255*255*32767)
if __name__=='__main__':unittest.main()
