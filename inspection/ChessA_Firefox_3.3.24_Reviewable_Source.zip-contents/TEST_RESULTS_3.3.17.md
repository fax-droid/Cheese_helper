# ChessA 3.3.17 — Puzzle failure fallback regression report

## Tests actually run

- 35 JavaScript test files exercised separately. 34 finished normally with
  passing results (219 tests); the DOM test file reported **32 passing
  subtests** but kept its Node process alive past 18 seconds due to a
  lingering timer, so that runner is **not** recorded as a clean exit.
- Focused puzzle fallback tests: **12/12 passed** (included in the JS total).
- Existing post-game tests: **11/11 passed**.
- Windows helper and installer Python tests: **11/11 passed**.
- Patricia browser-WASM smoke test: **passed**, including perft(4) and stop.
- The Patricia WASM binary was copied unchanged from v3.3.16.

## Coverage

Default-off and independent setting; two-stage View solution → Next action;
recheck puzzle identity; missing controls; no stable puzzle ID; disable
mid-action; multiple transient failures; manual-input deferrals not counted;
nonretryable wrong puzzle move; unrelated pages never clicked; Auto New Game
limiter compatibility; standard Chess960 and board DOM regressions.

## Outstanding verification

No interactive live Firefox/Lichess or physical Android browser session.
An actual server-side next-puzzle navigation is not independently confirmed
by the injected click, matching existing Auto New Game behavior.
