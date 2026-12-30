# ChessA v3.3.21 — Cross-feature low-clock speed-up audit

## Scope and baseline

Compared the shipped 3.3.20 source with the 3.3.19 baseline and the new 3.3.21 candidate. The 3.3.20 release had added two popup sliders, two settings keys, and configurable budget/delay division. Existing legacy defaults: the feature is **off**, and, when enabled, triggers at 10 seconds and divides by 2.

Reviewed interaction with Built-in, Patricia WASM and Custom UCI; standard and Chess960 boards; White, Black, Both, Top and Bottom side selection; two board orientations; normal game, puzzle and post-game transitions; enabled/disabled Automove; queued move cancellations; random waiting; and terminal positions.

## Reproduced bugs in 3.3.20 and corrections in 3.3.21

1. **Pending move timer not accelerated by mid-wait threshold crossing.** 3.3.20 updated `state.clockRapid` and `state.effectiveThinkMs`, but did not reschedule a move already queued with a long delay. A new regression test fails against 3.3.20 (0 passed, 1 failed) and passes against 3.3.21. A pending move now retains its single sampled random delay and its original enqueue timestamp, credits elapsed waiting, and replaces—not duplicates—the pending timeout when the clock threshold is crossed. An independently calculated clock budget controls the remaining fixed-analysis padding. Retry backoff remains independent.
2. **Finished game could display active low-clock speed-up.** A terminal position with a still-visible low clock could reactivate `clockRapid` on a later poll. The candidate keeps low-clock mode off once `state.gameFinished` is set. A focused terminal-timer regression covers this.

## Tests executed

- JavaScript per-file runner: **38/39 test files exited cleanly; 261 passing assertions**, zero failed assertions among those 38 files. The prior `dom.test.js` still does not exit after its tests complete, and is **not** counted as a clean test-runner result.
- New audit matrix: **1,920 configurations** of 3 engine choices, 5 player-side choices, 2 board orientations, 2 chess variants, Automove on/off, terminal/active state, 2 clock thresholds, and 4 speed-up divisors. All budget/threshold expectations passed.
- Existing Automove matrix: **480 configurations** of engine, side, orientation, side to move, standard/Chess960, Automove on/off and terminal state, all passed (within the per-file suite).
- Existing post-game/puzzle option matrix: **200 decision combinations** passed (within the per-file suite).
- New tests: pending timer acceleration, no duplicate timer, random draw retained, elapsed delay credited, clock increment, game terminal/Automove cancellation, puzzle identity reset, old settings compatibility, out-of-range settings clamping and disabled speed-up.
- Windows native helper, installer and persistent native UCI tests: **11/11 passed**.
- Patricia WASM smoke: passed, including perft(4)=197281 and UCI stop.
- Patricia Chess960 unusual castling matrix: **112/112** matching positions.

## Change audit

- Runtime edits restricted to `extension/background.js` (pending delay rescheduling, finished-game display guard) and `extension/manifest.json` (version).
- No modifications to Patricia's `.wasm`/NNUE, the built-in engine, Chess960 move verifier, input bridge, popup HTML/CSS/JS, native UCI helper or side-selection rules.
- Added regression suite `tests/clock-integration-audit.test.js`, release notes and version expectation update in branding test.

## Limitations

- **No physical Firefox or Android real gameplay session** in this environment. The model tests execute the real code under simulated browser/board inputs; package integrity is verified separately.
- Chromium graphical popup screenshot attempt timed out: do not treat as browser UI validation.
- The threshold is observed on DOM polls; browser throttling may delay detection, especially for extreme 1-second thresholds. Running engine searches are not forcibly interrupted if the clock becomes critical mid-search; the shorter search budget applies to newly started analysis, and queued post-search waiting is accelerated promptly once detected.
- The existing long experimental Python recompile-profile suite is not part of the 11/11 native-helper tests and was not counted as passing.
