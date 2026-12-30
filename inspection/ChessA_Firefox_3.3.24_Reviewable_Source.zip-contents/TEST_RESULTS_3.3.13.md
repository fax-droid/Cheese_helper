# ChessA 3.3.13 — Dead-position / terminal-result regression verification

## Cause

- Prior to 3.3.13 the move generator and built-in engine allowed legal king moves in automatically drawn positions, such as king versus king; no terminal dead-position condition existed.
- The background snapshot inspected visible game results only when Auto New Game, GG/WP or the 10-second clock feature was enabled. With those settings disabled, it could keep analyzing and queue further moves on an already ended game.

## Repairs

- The built-in engine and board move validator now detect the narrow set of FIDE dead positions: bare kings, a single minor piece, or bishops confined to one color complex (no pawns, knights, rooks or queens).
- Draws are *not* inferred merely because checkmate cannot be forced. Pawn, rook, queen, bishop-plus-knight, two-knight, opposite-color bishop and mixed minor-piece positions are kept playable unless an actual game result is displayed.
- Website result checks are always active, independently of post-game settings.
- A finished game cancels pending analysis/move timers, rejects manual and automatic submissions, and ignores stale engine results. A changed new-game board can resume operation; the same finished board cannot resume merely because a result badge temporarily disappears.
- Chess960 and existing Firefox popup sizing are unchanged. Patricia WASM is byte-identical to 3.3.12.

## Results

- 209/209 JavaScript unit/integration tests pass, including 18 new dead-position and terminal-result tests, and the corrected Automove-cancel fixture (now uses a nonterminal rook position).
- 8/8 native-helper tests, 2/2 installation tests and 1/1 persistent-helper tests pass.
- 3/3 isolated recompile arithmetic tests pass.
- Legacy fake-toolchain build-profile test timed out; not counted as passing.
- Bundled Patricia standard WASM smoke test passes (perft(4)=197281 and stop handling).
- Patricia/ChessA Chess960 cross-check passes for four special castling layouts.
- No physical desktop Firefox or Android device test in this environment.
