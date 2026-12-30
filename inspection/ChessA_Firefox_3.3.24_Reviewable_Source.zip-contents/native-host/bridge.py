#!/usr/bin/env python3
"""Minimal Firefox Native Messaging ↔ UCI subprocess bridge.

Launches only a user-selected executable. No shell or network activity.
One native messaging request launches one UCI search, then exits cleanly.
"""
import json
from contextlib import nullcontext
import os
import queue
import re
import struct
import subprocess
import sys
import threading
import time

HOST_MAX = 1024 * 1024
MOVE = re.compile(r'^[a-h][1-8][a-h][1-8][qrbn]?$')


def read_message(inp):
    header = inp.read(4)
    if len(header) != 4:
        raise ValueError('Missing message header')
    length, = struct.unpack('<I', header)
    if length < 1 or length > HOST_MAX:
        raise ValueError('Invalid message length')
    data = inp.read(length)
    if len(data) != length:
        raise ValueError('Incomplete message')
    return json.loads(data.decode('utf-8'))


def write_message(out, obj):
    body = json.dumps(obj, separators=(',', ':'), ensure_ascii=False).encode('utf-8')
    out.write(struct.pack('<I', len(body)))
    out.write(body)
    out.flush()


class UCISession:
    def __init__(self, path):
        self.path = path
        self.p = None
        self.queue = queue.Queue()
        self.options = {}
        self.name = os.path.basename(path)

    def __enter__(self):
        self.p = subprocess.Popen([self.path], cwd=os.path.dirname(self.path) or None,
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=subprocess.DEVNULL, text=True,
                                  encoding='utf-8', errors='replace', bufsize=1,
                                  creationflags=(subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0))
        def read_lines():
            try:
                for line in self.p.stdout:
                    self.queue.put(line.strip())
            finally:
                self.queue.put(None)
        threading.Thread(target=read_lines, daemon=True).start()
        return self

    def __exit__(self, *_):
        if self.p:
            try:
                self.send('quit')
                self.p.wait(timeout=0.5)
            except (OSError, subprocess.TimeoutExpired):
                self.p.kill()
                self.p.wait(timeout=2)
            finally:
                for stream in (self.p.stdin, self.p.stdout):
                    try:
                        stream.close()
                    except Exception:
                        pass

    def send(self, line):
        self.p.stdin.write(line + '\n')
        self.p.stdin.flush()

    def get(self, timeout):
        try:
            item = self.queue.get(timeout=max(0.01, timeout))
        except queue.Empty as exc:
            raise TimeoutError('UCI engine response timed out') from exc
        if item is None:
            raise RuntimeError('UCI engine exited unexpectedly')
        return item

    def until(self, marker, seconds):
        until = time.monotonic() + seconds
        lines = []
        while True:
            line = self.get(until-time.monotonic())
            lines.append(line)
            if line == marker:
                return lines

    def initialize(self):
        self.send('uci')
        output = self.until('uciok', 5)
        for line in output:
            if line.startswith('id name '):
                self.name = line[8:][:128]
            if line.startswith('option name '):
                match = re.match(r'option name (.+?) type (\w+)(.*)', line)
                if match:
                    self.options[match.group(1).lower()] = {'name': match.group(1), 'type': match.group(2), 'extra': match.group(3)}
        self.send('isready')
        self.until('readyok', 5)

    def option(self, name, value):
        o = self.options.get(name.lower())
        if o:
            self.send('setoption name ' + o['name'] + ' value ' + str(value))
            return True
        return False


def set_native_skill_level(eng, strength):
    """Use a UCI engine's native Skill Level / Skill_Level spin option.

    UCI option spellings and ranges vary: Stockfish typically uses 0..20,
    whereas Patricia 5.1 exposes Skill_Level 1..21 (21 = full strength).
    """
    for key, setting in eng.options.items():
        if re.sub(r'[\s_-]+', '', key).lower() != 'skilllevel':
            continue
        if setting.get('type') != 'spin':
            continue
        extra = setting.get('extra', '')
        low_match = re.search(r'\bmin (-?\d+)', extra)
        high_match = re.search(r'\bmax (-?\d+)', extra)
        if not low_match or not high_match:
            continue  # Do not assume a range the engine hasn't advertised.
        low, high = int(low_match.group(1)), int(high_match.group(1))
        if high < low:
            continue
        value = min(high, max(low, round(low + (high - low) * (strength - 1) / 19)))
        if eng.option(setting['name'], value):
            return setting['name']
    return None


def analyze(request, session=None):
    path = request.get('path')
    fen = request.get('fen')
    if not isinstance(path, str) or not path or not os.path.isabs(path) or not os.path.isfile(path):
        raise ValueError('Choose a valid absolute local engine executable path.')
    if os.name == 'nt' and not path.lower().endswith('.exe'):
        raise ValueError('On Windows, custom engines must be .exe executables.')
    if not isinstance(fen, str) or len(fen) > 180 or not re.fullmatch(r'[a-zA-Z0-9/\- ]+', fen):
        raise ValueError('Invalid chess position.')
    fields = fen.split()
    if len(fields) != 6 or fields[1] not in ('w', 'b') or len(fields[0].split('/')) != 8:
        raise ValueError('Invalid FEN format.')
    depth = max(1, min(22, int(request.get('depth', 8))))
    # The engine needs at least 1 ms for a UCI go command, even when the
    # requested analysis budget is zero. Do not silently force 250 ms.
    movetime = max(1, min(15000, int(request.get('time', 1800))))
    with (nullcontext(session) if session is not None else UCISession(path)) as eng:
        if session is None: eng.initialize()
        # The user-controlled 'strength' influences the played move ONLY.
        # It never lowers the UCI engine's search skill or Elo limit.
        native_skill = set_native_skill_level(eng, 20)
        eng.option('UCI_LimitStrength', 'false')
        chess960 = bool(request.get('chess960', False))
        if chess960 and not eng.option('UCI_Chess960', 'true'):
            raise ValueError('This UCI engine does not advertise UCI_Chess960 support.')
        if not chess960:
            # A persistent engine may have just searched a Chess960 position.
            eng.option('UCI_Chess960', 'false')
        # Keep multiple fully-evaluated candidate lines available so the
        # opponent-strength slider can be changed without a weaker search.
        multipv = 1
        option = eng.options.get('multipv')
        if option and option.get('type') == 'spin':
            maximum = re.search(r'\bmax (\d+)', option.get('extra', ''))
            requested = min(8, int(maximum.group(1))) if maximum else 6
            multipv = max(1, requested)
            eng.option('MultiPV', multipv)
        skill_method = 'full-strength search'
        eng.send('isready')
        eng.until('readyok', 5)
        if session is None: eng.send('ucinewgame')
        eng.send('position fen ' + fen)
        eng.send(f'go depth {depth} movetime {movetime}')
        start = time.monotonic()
        until = start + movetime/1000 + 4
        stopped = False
        seen = {}
        candidate_depth = 0
        latest_depth = 0
        latest_nodes = 0
        best = None
        last_cp = None
        while True:
            now = time.monotonic()
            if now >= until and not stopped:
                eng.send('stop')
                stopped = True
                until = now + 2
            if stopped and time.monotonic() >= until:
                raise TimeoutError('UCI engine did not return bestmove after stop')
            try:
                line = eng.get(min(0.5, max(0.03, until-time.monotonic())))
            except TimeoutError:
                continue
            if line.startswith('info '):
                d = re.search(r'\bdepth (\d+)\b', line)
                n = re.search(r'\bnodes (\d+)\b', line)
                cp = re.search(r'\bscore cp (-?\d+)\b', line)
                mate = re.search(r'\bscore mate (-?\d+)\b', line)
                mpv = re.search(r'\bmultipv (\d+)\b', line)
                pv = re.search(r'\bpv ([a-h][1-8][a-h][1-8][qrbn]?)', line)
                if d:
                    latest_depth = max(latest_depth, int(d.group(1)))
                if n:
                    latest_nodes = max(latest_nodes, int(n.group(1)))
                score = int(cp.group(1)) if cp else (30000 if int(mate.group(1))>0 else -30000) if mate else None
                if score is not None and (mpv is None or int(mpv.group(1)) == 1):
                    last_cp = score
                if pv and score is not None and d:
                    rank = int(mpv.group(1)) if mpv else 1
                    line_depth = int(d.group(1))
                    if line_depth > candidate_depth:
                        seen.clear()
                        candidate_depth = line_depth
                    if line_depth == candidate_depth:
                        seen[rank] = (pv.group(1), score)
                continue
            if line.startswith('bestmove '):
                best = line.split()[1]
                break
        if best == '(none)' or best == '0000':
            best = None
        if best is not None and not MOVE.fullmatch(best):
            raise ValueError('The custom engine provided an invalid UCI move.')
        # The best line's score remains the displayed evaluation, even if
        # the game later plays a lower-ranked candidate at a low strength.
        # UCI info scores are relative to the side to move.
        best_cp = seen.get(1, (None, last_cp))[1]
        if best_cp is None:
            best_cp = last_cp
        if best_cp is not None and fields[1] == 'b':
            best_cp = -best_cp
        candidates = [{'move': move, 'score': score}
                      for rank, (move, score) in sorted(seen.items())
                      if MOVE.fullmatch(move)]
        if best and not any(x['move'] == best for x in candidates):
            candidates.insert(0, {'move': best, 'score': None})
        return {'ok': True, 'move': best, 'bestMove': best, 'cp': best_cp,
                'candidates': candidates,
                'depth': latest_depth, 'nodes': latest_nodes,
                'engineName': eng.name, 'skillApplied': skill_method,
                'analysisSkill': 'maximum', 'multiPV': multipv}


def main():
    # connectNative keeps the host and its UCI child process alive between
    # searches. sendNativeMessage remains supported as a single-shot call.
    cached = None
    cached_path = None
    try:
        while True:
            try:
                req = read_message(sys.stdin.buffer)
            except ValueError as exc:
                if str(exc) == 'Missing message header':
                    break  # Browser disconnected or single-shot call ended.
                write_message(sys.stdout.buffer, {'ok': False, 'error': str(exc)[:350]})
                continue
            request_id = req.get('id')
            try:
                if req.get('action') == 'ping':
                    result = {'ok': True, 'bridge': 'chesspro_uci_bridge', 'python': sys.version.split()[0]}
                elif req.get('action') == 'analyze':
                    path = req.get('path')
                    # Validate paths before opening or reusing a subprocess.
                    if not isinstance(path, str) or not os.path.isabs(path) or not os.path.isfile(path):
                        raise ValueError('Choose a valid absolute local engine executable path.')
                    if cached is None or cached_path != path or cached.p.poll() is not None:
                        if cached is not None:
                            cached.__exit__(None, None, None)
                        cached = UCISession(path)
                        cached.__enter__()
                        cached.initialize()
                        cached_path = path
                    result = analyze(req, session=cached)
                else:
                    raise ValueError('Unsupported request.')
            except Exception as exc:
                result = {'ok': False, 'error': str(exc)[:350]}
            if request_id is not None:
                result['id'] = request_id
            write_message(sys.stdout.buffer, result)
    finally:
        if cached is not None:
            cached.__exit__(None, None, None)


if __name__ == '__main__':
    main()
