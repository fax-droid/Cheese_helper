# ChessA v3.3.14 — Turn Recovery Verification

Source baseline: ChessA v3.3.13.

## Reproduced failure and repair

Chess960 position after tab inactivity with no `square.last-move`, and no exact FEN input: v3.3.13 returns an empty FEN and the `side to move cannot be determined` message. v3.3.14 reads the active `.rclock.running` / `.rclock-turn` DOM indicator. This works with flipped boards and preserves last-move en passant handling when not stale. Older `<move>` history is a secondary fallback.

On an unchanged previously confirmed board from the same round, a brief remount can reuse the full previously confirmed FEN. No other board or game can reuse it. A scan that completes after the tracked tab changes is discarded.

## Verification

- JavaScript: `node --test --test-force-exit tests/*.test.js` — **222/222 passed**.
- Python/native helper: `python -m unittest tests.test_native_host tests.test_install_host tests.test_persistent_native -v` — **11/11 passed**.
- Patricia WASM standard smoke: `node tests/smoke-patricia.cjs` — passed, including perft(4) = 197,281 positions and worker stop.
- Chess960 Patricia smoke: `node tests/smoke-patricia-chess960.cjs` — passed.
- Chess960 Patricia cross-check: `node tests/check-patricia-chess960-matrix.cjs` — 112 castling layouts matched.

## Limitations

Browser DOM tests used mocks of the documented Lichess clock classes. No interactive Firefox or physical Android session was performed. The separate slow compiler/recompile build-profile test was not rerun, because engine binaries are unchanged. Any changed board without exact FEN, active clock, turn badge, last-move evidence or a complete move list remains intentionally unresolved rather than guessed.
