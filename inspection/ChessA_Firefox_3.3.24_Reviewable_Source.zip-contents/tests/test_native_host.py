import io
import json
import os
import pathlib
import struct
import subprocess
import sys
import tempfile
import textwrap
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'native-host'))
import bridge

FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'


class NativeBridgeTests(unittest.TestCase):
    def test_chess960_requires_explicit_uci_engine_support(self):
        class Session:
            options = {}
            def option(self, name, value): return False
        with self.assertRaisesRegex(ValueError, 'UCI_Chess960'):
            bridge.analyze({'path': str(pathlib.Path(__file__).resolve()),
                            'fen': '4k3/8/8/8/8/8/8/RK5R w HA - 0 1',
                            'chess960': True}, session=Session())

    def test_chess960_option_switches_off_for_standard_afterwards(self):
        class Session:
            name = 'Chess960 Mock'
            options = {'uci_chess960': {'name':'UCI_Chess960','type':'check','extra':' default false'}}
            def __init__(self): self.sent=[];self.options_set=[];self.queue=[]
            def option(self,name,value):
                self.options_set.append((name,str(value)))
                return name=='UCI_Chess960'
            def send(self,line):
                self.sent.append(line)
                if line.startswith('go '):
                    uci='b1h1' if any('RK5R' in x for x in self.sent) and self.sent[-2].find('RK5R')>=0 else 'e2e4'
                    self.queue=['info depth 1 nodes 1 score cp 10 pv '+uci,'bestmove '+uci]
            def until(self,*args): return ['readyok']
            def get(self,*args): return self.queue.pop(0)
        s=Session()
        kwargs={'path':str(pathlib.Path(__file__).resolve()),'depth':1,'time':20}
        a=bridge.analyze({**kwargs,'fen':'4k3/8/8/8/8/8/8/RK5R w HA - 0 1','chess960':True},session=s)
        self.assertTrue(a['ok'])
        b=bridge.analyze({**kwargs,'fen':FEN,'chess960':False},session=s)
        self.assertTrue(b['ok'])
        self.assertEqual([x for x in s.options_set if x[0]=='UCI_Chess960'],
                         [('UCI_Chess960','true'),('UCI_Chess960','false')])

    def test_packet_roundtrip(self):
        output = io.BytesIO()
        bridge.write_message(output, {'test': 3, 'path': 'C:\\test.exe'})
        output.seek(0)
        self.assertEqual(bridge.read_message(output)['test'], 3)

    def test_rejects_invalid_path_without_launching(self):
        with self.assertRaises(ValueError):
            bridge.analyze({'path': '../../unknown.exe', 'fen': FEN})

    def test_patricia_51_native_skill_uses_underscore_and_range(self):
        class Engine:
            options = {
                'skill_level': {'name': 'Skill_Level', 'type': 'spin',
                                'extra': ' default 21 min 1 max 21'},
                'multipv': {'name': 'MultiPV', 'type': 'spin',
                            'extra': ' default 1 min 1 max 255'},
            }
            sent = []
            def option(self, name, value):
                self.sent.append((name, value))
                return True
        eng = Engine()
        self.assertEqual(bridge.set_native_skill_level(eng, 1), 'Skill_Level')
        self.assertEqual(eng.sent[-1], ('Skill_Level', 1))
        self.assertEqual(bridge.set_native_skill_level(eng, 10), 'Skill_Level')
        self.assertEqual(eng.sent[-1], ('Skill_Level', 10))
        self.assertEqual(bridge.set_native_skill_level(eng, 20), 'Skill_Level')
        self.assertEqual(eng.sent[-1], ('Skill_Level', 21))

    def test_stockfish_native_skill_uses_space_and_range(self):
        class Engine:
            options = {'skill level': {'name': 'Skill Level', 'type': 'spin',
                                      'extra': ' default 20 min 0 max 20'}}
            def option(self, name, value):
                self.selected = (name, value)
                return True
        eng = Engine()
        self.assertEqual(bridge.set_native_skill_level(eng, 1), 'Skill Level')
        self.assertEqual(eng.selected, ('Skill Level', 0))
        self.assertEqual(bridge.set_native_skill_level(eng, 20), 'Skill Level')
        self.assertEqual(eng.selected, ('Skill Level', 20))

    @unittest.skipIf(os.name == 'nt', 'Mock shell script engine test requires a Unix executable.')
    def test_uci_analysis_always_uses_maximum_skill_and_preserves_best_score(self):
        with tempfile.TemporaryDirectory() as folder:
            mock = pathlib.Path(folder) / 'strong_engine'
            log = pathlib.Path(folder) / 'uci_options.log'
            mock.write_text(textwrap.dedent('''\
                #!/usr/bin/env python3
                import pathlib, sys
                log = pathlib.Path(__file__).with_name('uci_options.log')
                for raw in sys.stdin:
                    line=raw.strip()
                    if line == 'uci':
                        print('id name Full Search Mock', flush=True)
                        print('option name Skill_Level type spin default 21 min 1 max 21', flush=True)
                        print('option name UCI_LimitStrength type check default false', flush=True)
                        print('option name MultiPV type spin default 1 min 1 max 255', flush=True)
                        print('uciok', flush=True)
                    elif line == 'isready':
                        print('readyok', flush=True)
                    elif line.startswith('setoption name'):
                        with log.open('a', encoding='utf8') as f: f.write(line+'\\n')
                    elif line.startswith('go '):
                        print('info depth 6 nodes 100 multipv 1 score cp 55 pv e2e4', flush=True)
                        print('info depth 6 nodes 200 multipv 2 score cp 20 pv d2d4', flush=True)
                        print('bestmove e2e4', flush=True)
                    elif line == 'quit': break
                '''), encoding='utf8')
            mock.chmod(0o755)
            low = bridge.analyze({'path':str(mock), 'fen':FEN, 'depth':22, 'skill':1, 'time':500})
            high = bridge.analyze({'path':str(mock), 'fen':FEN, 'depth':22, 'skill':20, 'time':500})
            self.assertEqual(low['cp'],55)
            self.assertEqual(high['cp'],55)
            self.assertEqual(low['bestMove'],'e2e4')
            self.assertEqual(high['bestMove'],'e2e4')
            self.assertEqual(len(low['candidates']),2)
            self.assertEqual(low['candidates'][1]['move'],'d2d4')
            self.assertEqual(low['analysisSkill'],'maximum')
            settings=log.read_text(encoding='utf8')
            self.assertEqual(settings.count('setoption name Skill_Level value 21'),2)
            self.assertEqual(settings.count('setoption name UCI_LimitStrength value false'),2)
            self.assertEqual(settings.count('setoption name MultiPV value 8'),2)

    @unittest.skipIf(os.name == 'nt', 'Portable fixture only; Windows executable integration is a manual test.')
    def test_fake_uci_engine_search(self):
        with tempfile.TemporaryDirectory() as folder:
            mock = pathlib.Path(folder) / 'mock_engine'
            mock.write_text(textwrap.dedent('''\
                #! /usr/bin/env python3
                import sys
                for raw in sys.stdin:
                    s=raw.strip()
                    if s=='uci':
                        print('id name Mock UCI',flush=True)
                        print('option name Skill Level type spin default 20 min 0 max 20',flush=True)
                        print('uciok',flush=True)
                    elif s=='isready': print('readyok',flush=True)
                    elif s.startswith('go '):
                        print('info depth 1 nodes 20 score cp 31 pv e2e4',flush=True)
                        print('bestmove e2e4',flush=True)
                    elif s=='quit': break
                '''), encoding='utf8')
            mock.chmod(0o755)
            result=bridge.analyze({'path': str(mock), 'fen':FEN, 'depth':1,'skill':3,'time':500})
            self.assertEqual(result['move'],'e2e4')
            self.assertEqual(result['engineName'],'Mock UCI')
            self.assertEqual(result['depth'],1)
            self.assertEqual(result['skillApplied'],'full-strength search')
            self.assertEqual(result['bestMove'], 'e2e4')
            self.assertEqual(result['cp'],31)


if __name__=='__main__':
    unittest.main()
