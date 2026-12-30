import json, os, pathlib, struct, subprocess, sys, tempfile, textwrap, unittest

ROOT=pathlib.Path(__file__).resolve().parents[1]
HOST=ROOT/'native-host'/'bridge.py'
FEN='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

def packet(obj):
    b=json.dumps(obj).encode('utf-8')
    return struct.pack('<I',len(b))+b

def unpack(data):
    out=[];offset=0
    while offset<len(data):
        n,=struct.unpack('<I',data[offset:offset+4]);offset+=4
        out.append(json.loads(data[offset:offset+n]));offset+=n
    return out

@unittest.skipIf(os.name=='nt','Mock is a Unix script; Windows bridge behavior requires a Windows test.')
class PersistentHostTest(unittest.TestCase):
    def test_multiple_requests_reuse_a_single_uci_process(self):
        with tempfile.TemporaryDirectory() as d:
            d=pathlib.Path(d);marker=d/'starts.txt';engine=d/'mock'
            engine.write_text(textwrap.dedent(f'''\
                #!{sys.executable}
                import pathlib,sys
                with open({str(marker)!r},'a') as f:f.write('start\\n')
                for raw in sys.stdin:
                    x=raw.strip()
                    if x=='uci':
                        print('id name Fast Mock',flush=True)
                        print('uciok',flush=True)
                    elif x=='isready':print('readyok',flush=True)
                    elif x.startswith('go '):
                        print('info depth 1 nodes 20 score cp 25 pv e2e4',flush=True)
                        print('bestmove e2e4',flush=True)
                    elif x=='quit':break
                '''),encoding='utf8')
            engine.chmod(0o755)
            requests=[{'id':i,'action':'analyze','path':str(engine),'fen':FEN,'depth':22,'time':0} for i in [1,2]]
            raw=b''.join(packet(q) for q in requests)
            result=subprocess.run([sys.executable,str(HOST)],input=raw,capture_output=True,timeout=12)
            self.assertEqual(result.returncode,0,result.stderr.decode())
            data=unpack(result.stdout)
            self.assertEqual([r['id'] for r in data],[1,2])
            self.assertTrue(all(x['ok'] and x['move']=='e2e4' for x in data))
            self.assertEqual(marker.read_text().count('start'),1)

if __name__=='__main__':unittest.main()
