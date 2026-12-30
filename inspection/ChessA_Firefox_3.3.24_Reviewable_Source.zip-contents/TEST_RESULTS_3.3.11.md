# ChessA 3.3.11 — Regression Summary

- JavaScript: 188/188 passed (`node --test tests/*.test.js`).
- Native bridge/installer tests: 11/11 passed.
- Arithmetic/recompile-review checks (excluding build-profile fixture): 3/3 passed.
- The older `test_profiles` build-profile fake-toolchain test stalled in this runtime and is **not claimed passed**; no Emscripten recompilation was performed.
- Patricia WASM standard smoke: passed, including `perft(4) = 197281` and stop handling.
- Patricia Chess960 smoke: passed 4 representative positions, engine bestmove legal.
- Patricia Chess960 matrix: passed 112/112 castling layouts vs extension move-check legal counts.
- Firefox interactive Lichess and physical Android device runs: not performed.
- Patricia binary remains identical to 3.3.10.
