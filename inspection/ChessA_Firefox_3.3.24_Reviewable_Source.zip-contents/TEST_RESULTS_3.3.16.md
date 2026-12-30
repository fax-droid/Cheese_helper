# ChessA v3.3.16 independent recheck of v3.3.15 additions

Date: 2026-11-01.

- JavaScript: **239/239 passed** with `node --test --test-force-exit --test-concurrency=4 tests/*.test.js`.
- Windows native helper: **11/11 passed** with `python -m unittest -v tests/test_native_host.py tests/test_install_host.py tests/test_persistent_native.py`.
- Patricia WASM smoke: **passed**, including perft(4)=197281 and responsive `stop`.
- Chess960 cross-check: **112 castling layouts** matched bundled Patricia.
- New genuine event-driven tests: missed mouseup, window mouseup, right-drag, hidden-page reset, no-buttons hover, synthetic-event isolation.
- Puzzle continuation: checks link-based puzzle ID and refusal of stale identity.
- Retrying same position: tested **four failures before the fifth successful input**, rather than accepting a two-attempt ceiling.
- Bundled Patricia WASM **unchanged**.

Limitations: no signed real Firefox/Lichess or physical Android session test. Test harness simulates DOM, permission settings, input and delayed callbacks. A button's `.click()` success does not by itself prove the next puzzle finished loading; this remains a possible operational edge case.
