"""Local rules and protocol tests. No real keystrokes or engine needed."""
from types import SimpleNamespace
import sys
import unittest
from unittest.mock import patch
import chess
import host
import cheese_players as players


class Rules(unittest.TestCase):
    def setUp(self):
        self.p = patch('host.emit')
        self.p.start()
        self.addCleanup(self.p.stop)
        self.s = host.AnalysisSparring()
        self.s._launch = lambda gen: None

    def start(self, b, color='black'):
        self.s.start(sys.executable, color, 750, None, b.board_fen(),
                     current_fen=b.fen(), session_id='game')
        self.assertTrue(self.s.running)

    def test_terminal(self):
        b = chess.Board()
        for m in ['f3','e5','g4','Qh4#']:
            b.push_san(m)
        self.start(b, 'white')
        self.assertEqual(self.s.phase, 'finished')

    def test_optional_draw(self):
        b = chess.Board()
        for m in 'Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1'.split():
            b.push_san(m)
        self.assertTrue(b.can_claim_draw())
        self.s.board = b
        self.assertFalse(self.s._terminal())

    def test_catchup(self):
        b = chess.Board()
        b.push_san('e4')
        self.start(b)
        self.s.pending = b.parse_san('e5')
        self.s.phase = 'awaiting-engine-copy'
        b.push_san('e5')
        b.push_san('Nf3')
        history = dict(source='notation',complete=True,moves=['e4','c5','Nf3'])
        self.s.observe(b.board_fen(), history)
        self.assertEqual(self.s.phase, 'awaiting-engine-copy')
        history['moves'][1] = 'e5'
        self.s.observe(b.board_fen(), history)
        self.assertEqual(self.s.phase, 'thinking')
        self.assertEqual(self.s.board.fen(), b.fen())

    def test_rights(self):
        b = chess.Board()
        b.push_san('h4')
        b.push_san('h5')
        old = b.fen()
        for m in 'Rh3 Rh6 Rh1 Rh8'.split():
            b.push_san(m)
        result = self.s._recover(b.board_fen(), current_fen=b.fen(), manual_fen=old)
        self.assertEqual(result.fen(), b.fen())

    def test_attempt(self):
        b = chess.Board()
        self.start(b, 'white')
        self.s.phase = 'awaiting-engine-copy'
        self.s.pending = b.parse_san('e4')
        self.s.attempt_id = 'now'
        msg = dict(placement=b.board_fen(), sessionId='game', key='old', uci='e2e4', san='e4')
        with patch('host.type_engine_san',return_value={'ok':True}) as output:
            self.s.keyboard_submit(msg)
            output.assert_not_called()
            msg['key']='now'
            self.s.keyboard_submit(msg)
            self.s.keyboard_submit(msg)
            output.assert_called_once_with('e4')
        self.s.start('missing.exe','white',750,11,b.board_fen())
        self.assertFalse(self.s.running)

    def test_options(self):
        check = SimpleNamespace(type='check')
        spin = SimpleNamespace(type='spin', min=1, max=21, default=21)
        elo = {'UCI Elo':spin, 'UCI LimitStrength':check}
        self.assertEqual(host.strength_configuration(elo,7)[0],{'UCI Elo':7,'UCI LimitStrength':True})
        opts = {'Skill_Level':spin,'UCI_LimitStrength':check}
        for level in range(1,22):
            cfg = host.strength_configuration(opts, level)[0]
            self.assertEqual(cfg['Skill_Level'],level)
            self.assertEqual(cfg['UCI_LimitStrength'],level<21)
        self.assertFalse(host.evaluator_options(opts)['UCI_LimitStrength'])

    def test_slider_domains(self):
        for ms in range(100,15001,50):
            self.s._validate(ms, 1)
        for ms in [None,99,15001,True]:
            with self.assertRaises(ValueError):
                self.s._validate(ms, 1)

    def test_maia(self):
        for level in range(1,10):
            self.assertEqual(players.maia_rating(level), 1000 + level * 100)
        self.assertEqual(players.maia_rating(None), 1500)
        for level in (0,10,True,'bad'):
            with self.assertRaises(ValueError):
                players.maia_rating(level)
        board=chess.Board()
        moves=[]
        def play(position,limit,**kwargs):
            moves.append(limit)
            return SimpleNamespace(move=position.parse_san('e4'))
        engine=SimpleNamespace(cheese_cohort=1500,play=play,close=lambda: None)
        for seconds in (.1, 15):
            players.named_search(engine,board,'maia',5,seconds,None,None)
        self.assertEqual([m.nodes for m in moves], [1,1])
        self.assertTrue(all(m.time is None and m.depth is None for m in moves))
        with self.assertRaises(ValueError):
            players.named_search(engine,board,'maia',9,1,None,None)

    def test_score(self):
        val = host.get_white_evaluation(dict(score=chess.engine.PovScore(chess.engine.Cp(35),chess.BLACK)))
        self.assertEqual(val['whiteCp'], -35)


if __name__ == '__main__':
    unittest.main(verbosity=2)
