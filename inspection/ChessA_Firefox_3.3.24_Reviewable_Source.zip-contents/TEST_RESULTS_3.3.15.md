# ChessA 3.3.15 automated test report

Date: 2026-11-01.

- JS suite: 232/232 passed, command `node --test --test-force-exit --test-concurrency=4 tests/*.test.js`.
- Native helper and installer tests: 11/11 passed, command `python -m unittest -v tests/test_native_host.py tests/test_install_host.py tests/test_persistent_native.py`.
- Bundled Patricia WASM smoke suite: passed (including `perft(4) = 197281` and `stop` response), command `node tests/smoke-patricia.cjs`.
- Added tests for: puzzle-scoped Continue, rejecting unfinished/non-puzzle/stale pages, respecting Auto New Game limit, deferring mouse-active input, retrying unchanged moves, stopping stale retries, and preserving normal bridge behavior.
- Not tested: interactive, signed Firefox extension loading on Lichess, real Android hardware, arbitrary updated Lichess markup; these require end-user browser verification.
- The slow Patricia build-profile benchmark was not included in these regression commands; no claim is made that it passed.
