"""Named Windows UCI releases and reduced-strength move selection."""
from pathlib import Path
import random
import threading
import re
import chess
import chess.engine

# Reference entries from https://computerchess.org.uk/404/rating_list_all.html
# CCRL Blitz (2+1), 25 December 2026. CPU counts vary. These aren't slider limits.
PROFILES = {
    "maia": ["Maia",null,"CPU","Predicts human moves with nine Maia networks. The response slider sets the delay.","CSSLab/maia-chess","v1.0"],
    "reckless": [
        "Reckless 0.9.0",
        3811,
        "8 CPU · 268 games",
        "A strong second opinion. The 8-CPU rating is provisional.",
        "codedeliveryservice/Reckless",
        "v0.9.0"
    ],
    "stockfish": [
        "Stockfish 19",
        3805,
        "8 CPU",
        "Full-strength reference and independent evaluator.",
        "official-stockfish/Stockfish",
        "sf_19"
    ],
    "rodent": [
        "Rodent V 1.2",
        3544,
        "1 CPU",
        "Personality engine. At reduced levels Cheese occasionally picks a natural developing move.",
        "nescitus/Rodent-V",
        "Rodent_v_1.2"
    ],
    "patricia": [
        "Patricia 5.0",
        3541,
        "1 CPU",
        "Aggressive play with attacks and material sacrifices.",
        "Adam-Kulju/Patricia",
        "5"
    ],
    "zahak": [
        "Zahak 10.0",
        3442,
        "8 CPU",
        "At reduced levels, expect tempting captures and occasional oversights.",
        "amanjpro/zahak",
        "10.0"
    ]
}
ROOT = Path(__file__).resolve().parent / 'engines'
BUILTINS = {'cheese:' + key: key for key in PROFILES}


def resolve(path):
    if not isinstance(path, str) or path not in BUILTINS:
        return path
    key = BUILTINS[path]
    root = ROOT / key
    try:
        exe = (root / (root / 'selected.txt').read_text(encoding='utf-8').strip()).resolve()
        if exe.is_relative_to(root.resolve()) and exe.suffix.lower() == '.exe' and exe.is_file():
            return str(exe)
    except (OSError, ValueError):
        pass
    raise FileNotFoundError('Install ' + PROFILES[key][0] + ' with GET_PLUS_ENGINES.cmd, then test it again.')


def maia_rating(level):
    if level is None:
        level = 5
    if isinstance(level, bool) or not isinstance(level, int) or not 1 <= level <= 9:
        raise ValueError('Maia needs a model level from 1 to 9.')
    return 1000 + 100 * level


def maia_model(level):
    path = ROOT / 'maia' / 'models' / f'maia-{maia_rating(level)}.pb.gz'
    if not path.is_file():
        raise FileNotFoundError(f'Missing {path.name}. Run GET_PLUS_ENGINES.cmd again.')
    return path


def open_engine(path, timeout=8, strength=None):
    exe = resolve(path)
    if not isinstance(exe, str) or not Path(exe).is_absolute() or not Path(exe).is_file():
        raise ValueError('Choose an absolute path to the engine executable.')
    args = {'cwd': str(Path(exe).parent)}
    command = exe
    if path == 'cheese:maia':
        # The CPU-only package keeps its supporting DLLs next to lc0.exe.
        command = [exe, '--weights=' + str(maia_model(strength)), '--threads=1', '--minibatch-size=1']
    engine = chess.engine.SimpleEngine.popen_uci(command, timeout=timeout, **args)
    if path in BUILTINS:
        key = BUILTINS[path]
        name = engine.id.get('name', '').lower()
        if key == 'maia' and ('lc0' in name or 'leela chess zero' in name):
            engine.cheese_cohort = maia_rating(strength)
            return engine
        if key not in name:
            engine.close()
            raise ValueError('The selected engine identified itself as ' + name[:80] + '. Check the release.')
    return engine


def casual_move(board, choice, level):
    # At weaker settings allow an occasional plausible one-ply decision.
    # This never affects the independent evaluation or the top playing level.
    if choice not in ('rodent', 'zahak') or level >= 21:
        return None
    if random.random() >= (21 - level) / 20 * (.40 if choice == 'rodent' else .58):
        return None
    best, pick = -float('inf'), None
    cost = (0, 100, 320, 330, 500, 900, 0)
    us = board.turn
    trial = board.copy(stack=False)
    for move in board.legal_moves:
        dest = move.to_square
        central = 7 - abs(chess.square_file(dest) - 3.5) - abs(chess.square_rank(dest) - 3.5)
        gain = 100 if board.is_en_passant(move) else cost[board.piece_type_at(dest) or 0]
        bonus = 55 * board.is_castling(move) + cost[move.promotion or 0]
        if choice == 'rodent':
            bonus += central * 14 + 35 * (board.piece_type_at(move.from_square) in (2, 3))
        else:
            bonus += 45 * board.gives_check(move) + gain * .35
        trial.push(move)
        if trial.is_checkmate():
            return move
        risk = cost[trial.piece_type_at(dest) or 0] if trial.is_attacked_by(not us, dest) else 0
        if trial.is_attacked_by(us, dest):
            risk *= .45
        trial.pop()
        score = gain + bonus - risk * (.35 + .03 * level) + random.gauss(0, 4 * (21 - level))
        if score > best:
            best, pick = score, move
    return pick


def named_search(engine, board, key, strength, seconds, detect, configure):
    if key == 'maia':
        # Maia predicts the human policy without a search. The host applies the response delay.
        if getattr(engine, 'cheese_cohort', None) != maia_rating(strength):
            raise ValueError('Restart Maia with the selected model.')
        # A node-only python-chess search has no implicit time deadline.
        timer = threading.Timer(15, engine.close)
        timer.daemon = True
        timer.start()
        try:
            return engine.play(board, chess.engine.Limit(nodes=1), game=object()).move
        finally:
            timer.cancel()
    level = max(1, min(21, 11 if strength is None else int(strength)))
    info = detect(engine.options)
    config = {}
    if info.get('supported'):
        target = round(info['min'] + (info['max'] - info['min']) * (level - 1) / 20)
        config, _ = configure(engine.options, target)
    if level == 21:
        for name, option in engine.options.items():
            if re.sub(r'[ _-]', '', name.lower()) == 'ucilimitstrength' and option.type == 'check':
                config[name] = False
    if config:
        engine.configure(config)
    casual = casual_move(board, key, level)
    if casual is not None:
        return casual
    # Limit the search budget even when an engine offers no UCI skill option.
    cap = None if level == 21 else round(120 * 1.65 ** (level - 1))
    budget = seconds if level == 21 else max(.02, seconds * (.12 + .88 * (level / 21) ** 2))
    # Patricia 5 can sleep for days when a node cap and movetime are
    # combined. Rodent ignores nodes and reserves 50 ms for its own overhead.
    if key in ('patricia', 'rodent'):
        budget = max(.07, budget) if key == 'rodent' else budget
        return engine.play(board, chess.engine.Limit(time=budget)).move
    options = dict(time=budget, nodes=cap)
    if level < 21 and not info.get('supported'):
        options['depth'] = max(1, round(1 + .85 * (level - 1)))
    return engine.play(board, chess.engine.Limit(**options)).move
