"""Cheese human-vs-engine game assistant. No Lichess API or OS mouse injection.
Native messaging uses framed JSON. Local UCI engines provide moves and evaluations.
"""
from __future__ import annotations

import json
import uuid
import os
import urllib.error
import re
import struct
import sys
import threading
import time

from keyboard_input import type_engine_san

try:
    import chess
    import chess.engine
except ImportError:
    print('Missing python-chess. Run: python -m pip install -r requirements.txt', file=sys.stderr)
    sys.exit(2)

from cheese_players import BUILTINS, PROFILES, named_search, resolve, open_engine, maia_rating

MAX_MESSAGE_SIZE = 1024 * 1024
_stdout_lock = threading.Lock()
_pipe_closed = threading.Event()


def emit(message: dict):
    data = json.dumps(message, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    if len(data) > MAX_MESSAGE_SIZE:
        return
    with _stdout_lock:
        if _pipe_closed.is_set():
            return
        try:
            sys.stdout.buffer.write(struct.pack('<I', len(data)) + data)
            sys.stdout.buffer.flush()
        except (BrokenPipeError, OSError, ValueError):
            _pipe_closed.set()


def get_message():
    length_bytes = sys.stdin.buffer.read(4)
    if len(length_bytes) != 4:
        return None
    length, = struct.unpack('<I', length_bytes)
    if length == 0 or length > MAX_MESSAGE_SIZE:
        return None
    buf = sys.stdin.buffer.read(length)
    if len(buf) != length:
        return None
    return json.loads(buf.decode('utf-8'))


def report_exception(exc: Exception, context: str):
    if isinstance(exc, urllib.error.HTTPError):
        msg = f'{context}: HTTP {exc.code} ({exc.reason})'
    else:
        msg = f'{context}: {type(exc).__name__}: {str(exc)[:160]}'
    emit({'type': 'error', 'message': msg})



def detect_strength(options):
    """Inspect a UCI engine's actual advertised options (not its filename).

    Engines without a supported strength option are reported as unsupported;
    we never fake engine weakness by deliberately making illegal moves.
    """
    # Normalize spaces, underscores, and case: Patricia 5.1 advertises
    # 'Skill_Level', whereas Stockfish advertises 'Skill Level'. Preserve the
    # engine's exact advertised name when sending the UCI configuration.
    normalize = lambda name: ''.join(ch for ch in name.casefold() if ch not in ' _-')
    lowered = {normalize(name): (name, opt) for name, opt in options.items()}
    for wanted in ('Skill Level', 'Skill', 'Strength'):
        match = lowered.get(normalize(wanted))
        if match:
            name, option = match
            if option.type == 'spin' and option.min is not None and option.max is not None:
                return {'supported': True, 'mode': 'spin', 'option': name,
                        'label': name, 'min': int(option.min), 'max': int(option.max),
                        'default': int(option.default if option.default is not None else option.max)}
    elo = lowered.get(normalize('uci_elo'))
    limit = lowered.get(normalize('uci_limitstrength'))
    if elo and limit and elo[1].type == 'spin' and limit[1].type == 'check':
        option = elo[1]
        if option.min is not None and option.max is not None:
            return {'supported': True, 'mode': 'elo', 'option': elo[0],
                    'label': 'Target Elo (approx.)', 'min': int(option.min),
                    'max': int(option.max),
                    'default': int(option.default if option.default is not None else option.min)}
    return {'supported': False, 'mode': 'none', 'label': 'No compatible UCI strength control'}


def strength_configuration(options, value):
    """Return checked UCI settings or {} if the option is unsupported."""
    info = detect_strength(options)
    if not info['supported'] or value is None:
        return {}, info
    # Reject booleans and malformed/out-of-range client input.
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError('Strength must be an integer.')
    if not info['min'] <= value <= info['max']:
        raise ValueError(f'Strength must be between {info["min"]} and {info["max"]}.')
    setting = {}
    for name, option in options.items():
        if re.sub(r'[ _-]', '', name.casefold()) == 'ucilimitstrength' and option.type == 'check':
            patricia_skill = (info['option'] == 'Skill_Level' and info['max'] == 21
                              and info['min'] == 1)
            setting[name] = info['mode'] == 'elo' or (patricia_skill and value < info['max'])
            break
    setting[info['option']] = value
    return setting, info



def verify_evaluation_engine_name(name):
    """Any functioning UCI engine is eligible for the evaluation-only slot.

    This engine is launched in its own process and never plays game moves.
    """
    if not isinstance(name, str) or not name.strip():
        raise ValueError('Evaluation executable did not identify itself as a UCI engine.')
    return name.strip()


def evaluator_options(options):
    """Disable any advertised skill limiter and choose safe resource settings."""
    result = {}
    for name, option in options.items():
        normal = ''.join(c for c in name.casefold() if c not in ' _-')
        if option.type == 'spin' and (option.max is None or option.min is None):
            continue
        if normal == 'ucilimitstrength' and option.type == 'check':
            result[name] = False
        elif normal in ('skilllevel', 'skill', 'strength') and option.type == 'spin':
            result[name] = int(option.max)
        elif normal == 'threads' and option.type == 'spin':
            result[name] = max(int(option.min), min(2, int(option.max)))
        elif normal == 'hash' and option.type == 'spin':
            result[name] = max(int(option.min), min(64, int(option.max)))
    return result


def get_white_evaluation(info):
    """Return white-side centipawns or mate score, retaining the actual search depth."""
    score = info.get('score')
    if score is None:
        raise ValueError('Evaluation engine did not return a score.')
    white = score.white()  # UCI scores arrive from side-to-move perspective.
    mate = white.mate()
    cp = None if mate is not None else white.score()
    if mate is None and cp is None:
        raise ValueError('Evaluation engine score was unavailable.')
    return {'whiteCp': cp, 'mate': mate, 'depth': int(info.get('depth', 0))}


class StockfishEvaluation:
    """Dedicated evaluator: owns its *own* UCI engine process and latest-only queue.

    It gets fully legal positions reconstructed from observed chessboard moves.
    It never chooses or submits moves. Stale calculations are discarded.
    """
    def __init__(self):
        self.cv = threading.Condition()
        self.path = ''
        self.enabled = False
        self.generation = 0
        self.latest = None  # (session ID, exact legal chess.Board)
        self.pending = None
        self.thread = None
        self.stopping = False
        self.revision = 0
        self.failed = False
        self.engine = None

    def configure(self, enabled, path, revision=0):
        if not isinstance(enabled, bool):
            emit({'type': 'evaluation', 'revision': self.revision, 'state': 'error', 'message': 'Invalid evaluation switch.'})
            return
        if not isinstance(path, str) or len(path) > 2048:
            emit({'type': 'evaluation', 'revision': self.revision, 'state': 'error', 'message': 'Invalid evaluation-engine path.'})
            return
        path = path.strip()
        with self.cv:
            changed = enabled != self.enabled or path != self.path or self.failed or revision != self.revision
            self.failed = False
            self.revision = revision
            self.enabled, self.path = enabled, path
            if changed:
                self.generation += 1
                if enabled and path and self.latest is not None:
                    game_id, board = self.latest
                    self.pending = (game_id, board.copy(stack=False), self.generation)
                else:
                    self.pending = None
                if self.thread is None or not self.thread.is_alive():
                    if enabled:
                        self.thread = threading.Thread(target=self._loop, daemon=True,
                                                       name='cheese-evaluator')
                        self.thread.start()
                self.cv.notify_all()
            latest = self.latest
            if not enabled:
                emit({'type': 'evaluation', 'revision': self.revision, 'state': 'off', 'message': 'Evaluation disabled.'})
            elif not path:
                emit({'type': 'evaluation', 'revision': self.revision, 'state': 'error', 'message': 'Select a UCI executable for evaluation.'})
            elif latest is None:
                emit({'type': 'evaluation', 'revision': self.revision, 'state': 'idle', 'message': 'Waiting for a chessboard.'})
            elif changed:
                emit({'type': 'evaluation', 'revision': self.revision, 'state': 'analyzing', 'gameId': latest[0],
                      'fen': latest[1].fen(), 'message': 'Analyzing with the selected evaluation engine…'})

    def submit(self, game_id, board):
        if not isinstance(game_id, str):
            return
        fen = board.fen()
        with self.cv:
            if self.latest is not None and self.latest[0] == game_id and self.latest[1].fen() == fen:
                return  # duplicated stream event; don't waste analysis CPU
            copy = board.copy(stack=False)
            self.latest = (game_id, copy)
            self.generation += 1
            if self.enabled and self.path:
                self.pending = (game_id, copy, self.generation)
            self.cv.notify_all()
            enabled = self.enabled and self.path
            if enabled:
                emit({'type': 'evaluation', 'revision': self.revision, 'state': 'analyzing',
                      'gameId': game_id, 'fen': fen, 'message': 'Evaluation engine is analyzing…'})

    def clear(self):
        with self.cv:
            self.latest = self.pending = None
            self.generation += 1
            self.cv.notify_all()
        if self.enabled and not self.path:
            emit({'type': 'evaluation', 'revision': self.revision, 'state': 'error', 'message': 'Select an evaluation executable.'})
        else:
            emit({'type': 'evaluation', 'revision': self.revision, 'state': 'idle' if self.enabled else 'off', 'message': 'No active game.'})

    def shutdown(self):
        with self.cv:
            self.stopping = True
            self.pending = self.latest = None
            self.cv.notify_all()
            engine = self.engine
        if self.thread and self.thread is not threading.current_thread():
            self.thread.join(timeout=1.5)
            if self.thread.is_alive() and engine is not None:
                try: engine.close()
                except Exception: pass
                self.thread.join(timeout=.5)

    def _send_score(self, engine, game_id, board, values):
        # Caller holds the condition lock and checked the job generation.
        self.failed = False
        emit({'type': 'evaluation', 'revision': self.revision, 'state': 'ready',
              'gameId': game_id, 'fen': board.fen(),
              'engine': engine.id.get('name', 'UCI engine'), **values})

    def _loop(self):
        engine = None
        engine_path = None
        try:
            while True:
                with self.cv:
                    while (not self.stopping and self.enabled and self.path and self.pending is None
                           and (engine is None or engine_path == self.path)):
                        self.cv.wait()
                    if self.stopping:
                        return
                    active = self.enabled and bool(self.path)
                    requested = self.path if active else None
                    job = self.pending if active else None
                    self.pending = None
                # Release engine promptly on disable/path replacement.
                if engine is not None and engine_path != requested:
                    try: engine.close()
                    except Exception: pass
                    engine = None
                    engine_path = None
                if not active:
                    with self.cv:
                        if not self.stopping and (not self.enabled or not self.path):
                            self.cv.wait()
                    continue
                if job is None:
                    continue
                game_id, board, revision = job
                try:
                    if engine is None:
                        if not os.path.isfile(resolve(requested)):
                            raise FileNotFoundError('Evaluation engine executable does not exist.')
                        engine = open_engine(requested, timeout=10, strength=9 if requested == 'cheese:maia' else None)
                        with self.cv:
                            self.engine = engine
                            if self.stopping:
                                engine.close()
                                return
                        name = verify_evaluation_engine_name(engine.id.get('name', ''))
                        # Independent analysis process, configured at its maximum
                        # advertised strength. Never use the playing engine's skill slider.
                        config = evaluator_options(engine.options)
                        if config: engine.configure(config)
                        engine_path = requested
                    with self.cv:
                        if self.stopping or not self.enabled or self.path != requested or self.generation != revision:
                            continue
                        emit({'type': 'evaluationEngine', 'revision': self.revision, 'engineName': name,
                              'message': name + ' ready (separate analysis process).'})
                    # Publish the first score, then improve it at a limited rate.
                    # Never leave the iterator blocked on a non-responsive UCI.
                    watchdog = threading.Timer(5.0, engine.close)
                    watchdog.daemon = True
                    watchdog.start()
                    try:
                        with engine.analysis(board, chess.engine.Limit(time=.8),
                                             info=chess.engine.INFO_BASIC | chess.engine.INFO_SCORE) as stream:
                            latest = sent = None
                            next_update = 0
                            for info in stream:
                                with self.cv:
                                    if self.stopping or self.generation != revision:
                                        break
                                    if (info.get('score') is None or info.get('multipv', 1) != 1
                                            or info.get('lowerbound') or info.get('upperbound')):
                                        continue
                                    latest = get_white_evaluation(info)
                                    now = time.monotonic()
                                    if now >= next_update and latest != sent:
                                        self._send_score(engine, game_id, board, latest)
                                        sent, next_update = latest, now + .15
                            # Finish the UCI stop/bestmove exchange before closing or
                            # reusing this process. No lock is held while waiting.
                            stream.stop()
                            stream.wait()
                            with self.cv:
                                if self.stopping or self.generation != revision:
                                    continue
                                if latest is None:
                                    raise ValueError('Evaluation engine did not return a score.')
                                if latest != sent:
                                    self._send_score(engine, game_id, board, latest)
                    finally:
                        watchdog.cancel()
                except Exception as exc:
                    # A failed engine is closed; do not retry endlessly without a new position/settings change.
                    if engine is not None:
                        try: engine.close()
                        except Exception: pass
                    engine = None
                    engine_path = None
                    with self.cv:
                        valid = self.enabled and self.generation == revision and not self.stopping
                        self.failed = valid
                        if valid:
                            emit({'type': 'evaluation', 'revision': self.revision, 'state': 'error', 'gameId': game_id,
                              'fen': board.fen(),
                              'message': 'Independent evaluation failed: ' + str(exc)[:150]})
        finally:
            if engine is not None:
                try: engine.close()
                except Exception: pass


def test_stockfish(path):
    engine = None
    try:
        engine = open_engine(path, timeout=10, strength=9 if path == 'cheese:maia' else None)
        name = verify_evaluation_engine_name(engine.id.get('name', ''))
        options = evaluator_options(engine.options)
        if options:
            engine.configure(options)
        result = get_white_evaluation(engine.analyse(chess.Board(), chess.engine.Limit(time=.35)))
        emit({'type': 'evaluationTest', 'stockfishPath': path, 'ok': True, 'engineName': name, **result,
              'message': name + ' ready for independent evaluation.'})
    except Exception as exc:
        emit({'type': 'evaluationTest', 'stockfishPath': path, 'ok': False, 'message': str(exc)[:160]})
    finally:
        if engine is not None:
            try: engine.quit()
            except Exception: pass


evaluation = StockfishEvaluation()

def max_target(options):
    for name, opt in options.items():
        if re.sub(r'[ _-]', '', name.casefold()) == 'ucielo' and opt.type == 'spin' and opt.max is not None:
            return int(opt.max)
    return None


def test_engine(path, strength=None):
    engine = None
    try:
        engine = open_engine(path, timeout=10, strength=strength)
        name = engine.id.get('name', os.path.basename(path))
        details = {'engineName': name, 'maxElo': max_target(engine.options), 'strength': detect_strength(engine.options)}
        normalized = re.sub('[^a-z0-9.]', '', name.lower())
        for key, entry in PROFILES.items():
            label = re.sub('[^a-z0-9.]', '', entry[0].lower())
            if normalized == label or normalized == label.removesuffix('.0'):
                details.update(reference=entry[1], cpu=entry[2])
                break
        if path in BUILTINS:
            name, rating, cpu = PROFILES[BUILTINS[path]][:3]
            details = {'engineName': name, 'reference': rating, 'cpu': cpu,
                       'strength': {'supported': True, 'mode': 'spin', 'min': 1, 'max': 21, 'default': 11, 'label': 'Level'}}
        if path == 'cheese:maia':
            board = chess.Board()
            move = named_search(engine, board, 'maia', strength, 0, detect_strength, strength_configuration)
            if move not in board.legal_moves:
                raise ValueError('The selected Maia model did not return a legal move.')
            name = 'Maia ' + str(maia_rating(strength))
            details = {'engineName': 'Maia', 'strength': {'supported': True, 'mode': 'maia',
                       'min': 1, 'max': 9, 'default': 5, 'label': 'Training group'}}
        emit({'type': 'engineCapabilities', 'enginePath': path, **details})
        emit({'type': 'status', 'message': 'UCI engine OK: ' + name,
              'running': sparring.running, 'engine': name})
    except Exception as exc:
        report_exception(exc, 'UCI handshake failed')
    finally:
        if engine is not None:
            try:
                engine.quit()
            except Exception:
                pass



class AnalysisSparring:
    """One human vs one local UCI engine using a Chessground board.

    We observe user-entered board moves and announce engine replies, never
    control the operating-system mouse. The human enters engine replies
    manually into the game board to advance the game.
    """
    ID = 'analysis-sparring'

    def __init__(self):
        self.lock = threading.RLock()
        self.running = False
        self.board = None
        self.engine_path = ''
        self.engine_color = chess.BLACK
        self.move_ms = 750
        self.strength_value = None
        self.generation = 0
        self.pending = None
        self.phase = 'off'
        self.message = 'Open a game or analysis chessboard to begin.'
        self.worker = None
        self.last_move = None
        self.last_typed_generation_key = None
        self.source_page = None
        self.search_lock = threading.Lock()
        self.active_engine = None
        self.session_id = None
        self.attempt_id = None
        self.accepted = None

    def _report(self):
        with self.lock:
            board = self.board
            pending = self.pending
            output = dict(type='analysisSparring', running=self.running,
                          sessionId=self.session_id, gameId=self.ID,
                          attemptId=self.attempt_id, acceptedMove=self.accepted, fen=board.fen() if board else '',
                          phase=self.phase, message=self.message,
                          outcome=board.result(claim_draw=False) if board and self.phase == 'finished' else None,
                          engineColor='white' if self.engine_color else 'black',
                          engineMove=pending.uci() if pending else None,
                          engineSan=board.san(pending) if pending and board else None,
                          lastMove=self.last_move,
                          ply=board.ply() if board else 0)
            emit(output)

    @staticmethod
    def _validate(move_ms, strength):
        if isinstance(move_ms, bool) or not isinstance(move_ms, int) or not 100 <= move_ms <= 15000:
            raise ValueError('Response time must be 100–15000 ms.')
        if strength is not None and (isinstance(strength, bool) or not isinstance(strength, int)):
            raise ValueError('Invalid engine strength.')

    @staticmethod
    def _recover(placement, history=None, current_fen=None, manual_fen=None, resume_board=None):
        """Reconstruct the exact position from notation or a full six-field FEN.

        Piece placement alone does not encode the side to move, castling rights,
        or en-passant square. Never silently invent those attributes.
        """
        if not isinstance(placement, str) or not placement:
            raise ValueError('No visible chessboard position received.')

        history_error = None
        if isinstance(history, dict) and history.get('source') == 'notation' and history.get('complete'):
            lines = [history.get('moves')]
            if isinstance(history.get('alternatives'), list):
                lines += history['alternatives'][:7]
            for index, tokens in enumerate(lines):
                if (not isinstance(tokens, list) or len(tokens) > 1000 or
                        not all(isinstance(x, str) and 1 <= len(x) <= 20 for x in tokens)):
                    history_error = 'Invalid move-history data.'
                    continue
                board = chess.Board()
                selected = history.get('selectedPly') if index == 0 else None
                # Allow joining at any visible point in the principal line,
                # not only after the last move in the notation panel. The
                # full replay still determines castling / en passant rights.
                candidates = [(0, board.copy())] if board.board_fen() == placement else []
                broken = False
                for ply, token in enumerate(tokens, 1):
                    try:
                        move = board.parse_san(token)
                        if not move or move not in board.legal_moves:
                            raise ValueError('Illegal history move.')
                    except (ValueError, AssertionError):
                        history_error = f'Move history cannot be replayed at ply {ply}: {token[:16]}.'
                        broken = True
                        break
                    board.push(move)
                    if board.board_fen() == placement:
                        candidates.append((ply,board.copy()))
                if not broken and candidates:
                    if isinstance(selected, int) and not isinstance(selected, bool):
                        matching = [b for ply,b in candidates if ply == selected]
                        if matching:
                            return matching[0]
                    # In a live game, without a selected-ply marker, only the
                    # latest notation position is safe. A stale visual board
                    # must not silently attach to an earlier notation prefix.
                    if len(candidates) == 1 and candidates[0][0] == len(tokens):
                        return candidates[0][1]
                    if len(candidates) > 1:
                        history_error = ('The piece layout occurred at multiple plies; '
                                         'a current full FEN is required to identify the exact position.')
            # When a customized site renders multiple move lists, try each
            # verified mainline rather than blindly trusting the longest one.
            # A valid page FEN/manual FEN can also repair stale HTML notation.

        for candidate, label in ((current_fen, 'Page FEN'), (manual_fen, 'Manual FEN')):
            if not isinstance(candidate, str) or not candidate.strip():
                continue
            if len(candidate) > 160:
                raise ValueError(label + ' is too long.')
            try:
                board = chess.Board(candidate.strip())
            except (ValueError, AssertionError) as exc:
                raise ValueError(label + ' is not a valid six-field FEN.') from exc
            if len(candidate.split()) != 6 or not board.is_valid() or board.board_fen() != placement:
                raise ValueError(label + ' does not describe the visible board or is illegal.')
            return board

        # Pause / resume on the same game page: preserve the *complete* last
        # position rather than trying to infer turn/castling from placement.
        if resume_board is not None:
            prior = resume_board.copy()
            if prior.board_fen() == placement:
                return prior
            if isinstance(history, dict) and history.get('source') == 'notation-incomplete':
                partial = history.get('partialMoves')
                start_ply = history.get('startPly')
                if (isinstance(start_ply, int) and not isinstance(start_ply, bool)
                        and start_ply == prior.ply() and isinstance(partial, list)
                        and len(partial) <= 1000):
                    try:
                        for token in partial:
                            if not isinstance(token, str):
                                raise ValueError('Invalid partial notation.')
                            move = prior.parse_san(token)
                            if not move or move not in prior.legal_moves:
                                raise ValueError('Illegal history move.')
                            prior.push(move)
                    except (ValueError, AssertionError):
                        pass
                    else:
                        if prior.board_fen() == placement:
                            return prior

        initial = chess.Board()
        if placement == initial.board_fen() and not (isinstance(history,dict) and history.get('moves')):
            return initial
        if history_error:
            raise ValueError(history_error + ' Paste the current full FEN in Settings if available.')
        if isinstance(history,dict) and history.get('source') == 'notation' and history.get('complete'):
            raise ValueError('The notation mainline differs from the visible board. Return to the latest move, or enter its full FEN in Settings.')
        reason = history.get('reason') if isinstance(history, dict) else None
        raise ValueError('Cannot recover the exact current position. ' +
                         (reason or 'The complete notation is not available.') +
                         ' Enable move notation, provide its full FEN, or resume an unchanged paused session on the same page.')

    def _cancel(self):
        with self.lock:
            self.generation += 1
            self.running = False
            self.pending = self.attempt_id = self.accepted = None
            self.phase = 'off'
            old = self.active_engine
            self.active_engine = None
        if old is not None:
            try: old.close()
            except Exception: pass

    def _terminal(self):
        if not self.board.is_game_over(claim_draw=False):
            return False
        self.phase = 'finished'
        self.message = 'Game finished: ' + self.board.result(claim_draw=False)
        return True

    def start(self, engine_path, color, move_ms, strength, placement, history=None, current_fen=None, manual_fen=None, source_page=None, session_id=None):
        self._cancel()
        self.session_id = session_id or uuid.uuid4().hex
        self.ID = self.session_id
        evaluation.clear()
        try:
            self._validate(move_ms, strength)
            if color not in ('white', 'black'):
                raise ValueError('Choose the engine color.')
            if not isinstance(engine_path, str) or not os.path.isfile(resolve(engine_path)):
                raise ValueError('Select a valid UCI engine executable.')
            # The previous board may be reused only for the exact same document and page token.
            # A different game with an identical piece arrangement must not
            # inherit move rights or the previous game's turn.
            with self.lock:
                previous = (self.board.copy() if self.board is not None and
                            isinstance(source_page, str) and source_page and
                            source_page == self.source_page else None)
            position = self._recover(placement, history, current_fen, manual_fen, previous)
            with self.lock:
                self.generation += 1
                self.running = True
                self.board = position
                self.engine_path = engine_path
                self.source_page = source_page if isinstance(source_page, str) else None
                self.engine_color = chess.WHITE if color == 'white' else chess.BLACK
                self.move_ms = move_ms
                self.strength_value = strength
                self.pending = None
                self.last_move = None
                self.last_typed_generation_key = None
                self.phase = 'human-turn' if self.board.turn != self.engine_color else 'thinking'
                self.message = ('Joined at move ' + str(self.board.fullmove_number) + '. Your turn.'
                                if self.phase == 'human-turn' else
                                'Joined at move ' + str(self.board.fullmove_number) + '. Engine is calculating its reply.')
                gen = self.generation
                position = self.board.copy()
                finished = self._terminal()
            self._report()
            if not finished:
                evaluation.submit(self.ID, position)
            if self.phase == 'thinking': self._launch(gen)
        except Exception as exc:
            self._cancel()
            emit({'type': 'analysisSparringError', 'sessionId': self.session_id, 'message': str(exc)[:220]})

    def stop(self):
        self._cancel()
        with self.lock:
            self.running = False
            self.phase = 'off'
            self.pending = None
            self.last_typed_generation_key = None
            self.message = 'Training session stopped.'
        evaluation.clear()
        self._report()

    def keyboard_submit(self, msg):
        """Only authorize native typing for the currently pending legal engine move.

        Never execute arbitrary strings provided by a website or a stale tab.
        """
        key = msg.get('key')
        with self.lock:
            board = self.board
            pending = self.pending
            expected_san = board.san(pending) if board and pending else None
            if not self.running or self.phase != 'awaiting-engine-copy' or not pending or not board:
                result = {'ok': False, 'reason': 'No engine reply is currently awaiting submission.'}
            elif (msg.get('sessionId') != self.session_id or not self.attempt_id or
                  key != self.attempt_id):
                result = {'ok': False, 'reason': 'Expired move or session.'}
            elif msg.get('uci') != pending.uci() or msg.get('san') != expected_san:
                result = {'ok': False, 'reason': 'The requested move differs from the engine reply.'}
            elif msg.get('placement') != board.board_fen():
                result = {'ok': False, 'reason': 'The board has changed; canceled stale keyboard entry.'}
            elif not isinstance(key, str) or not 1 <= len(key) <= 250:
                result = {'ok': False, 'reason': 'Invalid keyboard attempt ID.'}
            elif self.last_typed_generation_key == (self.generation, board.fen(), pending.uci()):
                result = {'ok': False, 'reason': 'This engine move was already typed. Waiting for board confirmation.'}
            else:
                # Keep the native-send operation inside this lock, preventing
                # concurrent observe/restart from invalidating its move.
                self.last_typed_generation_key = (self.generation, board.fen(), pending.uci())
                result = type_engine_san(expected_san)
        emit({'type': 'cheeseNativeInputResult', 'sessionId': self.session_id, 'key': key, **result})

    def update(self, move_ms, strength):
        try:
            self._validate(move_ms, strength)
            with self.lock:
                self.move_ms = move_ms
                self.strength_value = strength
            self._report()
        except ValueError as exc:
            emit({'type': 'analysisSparringError', 'message': str(exc)})

    def _catchup(self, placement, history):
        """Accept only a verified main line continuing the exact known game."""
        if not isinstance(history, dict) or history.get('source') != 'notation' or not history.get('complete'):
            return None
        tokens = history.get('moves')
        ply = self.board.ply()
        if not isinstance(tokens, list) or not ply + 1 <= len(tokens) <= min(1000, ply + 2):
            return None
        if history.get('selectedPly') not in (None, len(tokens)):
            return None
        trial = chess.Board()
        target = self.board.fen()
        known = self.board.move_stack
        if not ply and trial.fen() != target:
            return None
        played = []
        try:
            for i, token in enumerate(tokens):
                if not isinstance(token, str) or not 1 <= len(token) <= 20:
                    return None
                if i >= ply and trial.is_game_over(claim_draw=False):
                    return None
                move = trial.parse_san(token)
                if not move or move not in trial.legal_moves:
                    return None
                if i < ply:
                    offset = i - (ply - len(known))
                    if offset >= 0 and move != known[offset]:
                        return None
                else:
                    if trial.turn == self.engine_color and (i != ply or move != self.pending):
                        return None
                    played.append(trial.san(move))
                trial.push(move)
                if i + 1 == ply and trial.fen() != target:
                    return None
        except (ValueError, AssertionError, IndexError):
            return None
        if trial.board_fen() != placement:
            return None
        return trial, played[-1]

    def observe(self, placement, history=None, current_fen=None):
        if not isinstance(placement, str) or len(placement) > 100:
            return
        with self.lock:
            if not self.running or self.board is None or self.phase not in ('human-turn','awaiting-engine-copy'):
                return
            if placement == self.board.board_fen():
                return
            pending = self.pending
            moves = [pending] if pending is not None else self.board.legal_moves
            matches = []
            for move in moves:
                trial = self.board.copy(stack=False)
                trial.push(move)
                if trial.board_fen() == placement:
                    matches.append(move)
            if len(matches) == 1:
                position = self.board.copy()
                last = position.san(matches[0])
                position.push(matches[0])
            else:
                recovered = self._catchup(placement, history)
                if not recovered:
                    self.message = ('The board differs from the engine reply. Check the highlighted move.'
                                    if pending else 'Waiting for notation that matches the current game.')
                    self._report()
                    return
                position, last = recovered
            if current_fen:
                try:
                    visible = chess.Board(current_fen)
                except (ValueError, AssertionError):
                    visible = None
                if visible and visible.board_fen() == placement and visible.fen().split()[:4] != position.fen().split()[:4]:
                    self.message = 'The page and the legal position disagree. Waiting for the current FEN.'
                    self._report()
                    return
            self.board = position
            self.last_move = last
            self.accepted = pending.uci() if pending else None
            self.pending = self.attempt_id = None
            gen = self.generation
            finished = self._terminal()
            if not finished:
                if self.board.turn == self.engine_color:
                    self.phase = 'thinking'
                    self.message = 'Your move ' + last + ' registered. The engine is thinking…'
                else:
                    self.phase = 'human-turn'
                    self.message = 'Engine reply recognized. Your turn.'
            self._report()
            if finished:
                evaluation.clear()
                return
            evaluation.submit(self.ID, self.board)
            launch = self.phase == 'thinking'
        if launch:
            self._launch(gen)

    def _launch(self, generation):
        with self.lock:
            if generation != self.generation or not self.running or self.phase != 'thinking' or self.pending is not None:
                return
            board = self.board.copy()
            path = self.engine_path
        self.worker = threading.Thread(target=self._calculate,
                                       args=(generation, board, path), daemon=True,
                                       name='human-vs-uci-engine')
        self.worker.start()

    def _calculate(self, generation, position, path):
        with self.search_lock:
            with self.lock:
                if not self.running or generation != self.generation:
                    return
            self._search(generation, position, path)

    def _search(self, generation, position, path):
        engine = None
        try:
            started = time.monotonic()
            with self.lock:
                strength = self.strength_value
                limit_ms = self.move_ms
            engine = open_engine(path, timeout=6, strength=strength)
            with self.lock:
                if not self.running or generation != self.generation:
                    return
                self.active_engine = engine
            remaining = max(.05, limit_ms / 1000 - (time.monotonic() - started) - .015)
            if path in BUILTINS:
                move = named_search(engine, position, BUILTINS[path], strength, remaining,
                                    detect_strength, strength_configuration)
            else:
                configuration, _ = strength_configuration(engine.options, strength)
                if configuration:
                    engine.configure(configuration)
                move = engine.play(position, chess.engine.Limit(time=remaining)).move
            if move is None or move not in position.legal_moves:
                raise ValueError('The selected engine did not provide a legal move.')
            while True:
                with self.lock:
                    if not self.running or generation != self.generation:
                        return
                    remaining = limit_ms / 1000 - (time.monotonic() - started)
                if remaining <= 0: break
                time.sleep(min(.08, remaining))
            with self.lock:
                if (not self.running or generation != self.generation or self.phase != 'thinking'
                        or position.fen() != self.board.fen()):
                    return
                self.pending = move
                self.accepted = None
                self.attempt_id = uuid.uuid4().hex
                self.phase = 'awaiting-engine-copy'
                self.message = 'Engine plays ' + position.san(move) + '. Follow the move arrow if automatic entry is unavailable.'
                self._report()
        except Exception as exc:
            with self.lock:
                if not self.running or generation != self.generation:
                    return
                self.phase = 'error'
                self.message = 'Engine calculation failed: ' + str(exc)[:160]
                self._report()
        finally:
            with self.lock:
                if self.active_engine is engine:
                    self.active_engine = None
            if engine is not None:
                try: engine.close()
                except Exception: pass


sparring = AnalysisSparring()

def run_messages():
    while not _pipe_closed.is_set():
        try:
            msg = get_message()
            if msg is None:
                break
            if not isinstance(msg, dict): continue
            kind = msg.get('type')
            if (kind in ('stopAnalysisSparring', 'observeAnalysisSparring', 'updateAnalysisSparringSettings')
                    and msg.get('sessionId') and msg.get('sessionId') != sparring.session_id):
                continue
            if kind == 'testEngine':
                threading.Thread(target=test_engine, args=(msg.get('enginePath'), msg.get('strengthValue')), daemon=True).start()
            elif kind == 'testStockfish':
                threading.Thread(target=test_stockfish, args=(msg.get('stockfishPath'),), daemon=True).start()
            elif kind == 'updateEvaluationSettings':
                evaluation.configure(msg.get('enabled'), msg.get('stockfishPath'), msg.get('revision', 0))
            elif kind == 'startAnalysisSparring':
                sparring.start(msg.get('enginePath'), msg.get('engineColor'),
                               msg.get('moveMs'), msg.get('strengthValue'), msg.get('initialPlacement'),
                               msg.get('history'), msg.get('currentFen'), msg.get('manualFen'),
                               msg.get('sourcePage'), msg.get('sessionId'))
            elif kind == 'stopAnalysisSparring':
                sparring.stop()
            elif kind == 'updateAnalysisSparringSettings':
                sparring.update(msg.get('moveMs'), msg.get('strengthValue'))
            elif kind == 'observeAnalysisSparring':
                sparring.observe(msg.get('placement'), msg.get('history'), msg.get('currentFen'))
            elif kind == 'typePendingEngineMove':
                sparring.keyboard_submit(msg)
            else:
                emit({'type': 'error', 'message': 'Unsupported native command.'})
        except Exception as exc:
            report_exception(exc, 'Native protocol error')

def main():
    try:
        run_messages()
    finally:
        try:
            sparring._cancel()
        finally:
            evaluation.shutdown()

if __name__ == '__main__':
    main()