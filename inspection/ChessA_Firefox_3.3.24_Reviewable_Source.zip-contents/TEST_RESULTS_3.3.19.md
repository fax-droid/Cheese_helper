# ChessA v3.3.19 — extensive Automove audit (2026-11-01)

## What was audited

- `background.js` Automove scheduling, retries, manual interaction protection, cancellation, stale-tab/session prevention, orientation/turn checks, and puzzle transition handling.
- Standard chess and Chess960 rules, engine legality agreement and Patricia UCI integration.
- Built-in, bundled Patricia WASM and Windows Custom UCI configurations.
- White, Black, Both, Top and Bottom selections with white/black orientations and both active sides.
- Completed games/draws, draw offers, puzzles, View Solution fallback, normal New Game/rematch/tournament workflows, opt-in quota, and 10-second clock boost.
- Comparison with v3.3.18 to identify unjustified behavior changes.

## Confirmed defects in v3.3.18

1. The text `Draw offered` or `White offers a draw` within `.game__status` was incorrectly recognized as a completed game. Reproduced with real `inspectLocalPage()` under simulated DOM state. The same overly broad draw test existed in the post-game button preflight. Fixed by requiring explicit draw outcomes or draw scores.
2. A queued Automove from puzzle A could be injected into puzzle B when the puzzle ID changed but the FEN and URL remained the same prior to the next background scan. Reproduced using real `commitLocal()` and a simulated new puzzle snapshot: one stale injected move in v3.3.18, zero after the fix. Identity is now checked at initial and per-input-method preflight.
3. A stale move could be prepared for a newly opened page at the same tab ID before the background scan caught a changed URL. Added a simple URL-continuity guard before injection (preventive safeguard).

## Test outcomes

- JavaScript regression runner: 37 of 38 files exited successfully; 251 subtests passed across those files, zero failures. Remaining `dom.test.js` reports 32 passing subtests, no failed assertions, but stays open (reproduced, exit code 124 after external timeout); NOT counted as clean exit.
- Focused cross-mode matrix: 480 combinations of three engines, five side choices, two board orientations, two side-to-move values, two chess modes, Automove enabled/disabled, and finished/active boards.
- Post-game and puzzle-option matrix: 200 decision combinations.
- Clock mapping matrix: 80 orientation/turn/selected-side/clock cases.
- Further retry, cancellation, stable-puzzle-ID and changed-game-URL tests.
- Draw status: six active draw-offer/claim strings correctly rejected as final; six genuine draw result strings correctly recognized, including confirmation before a post-game button click.
- All 960 Chess960 starting arrangements with both sides to move: 1920 legal-move count comparisons agreed across ChessA built-in, ChessA validator and Patricia WASM (depth 1). Additional 112 castling layouts agreed with Patricia.
- Bundled Patricia WASM smoke: passed including standard perft(4) = 197281 and stop handling.
- Windows native-helper, installer and persistent process: 11/11 tests passed.

## Minimal-change audit

Runtime changes are isolated to `extension/background.js`. No change was made to `engine.js`, `move-check.js`, Patricia WASM/JS binary, search strength selection, Chess960 move-generation rules, timings, toolbar popup or native UCI helper. `manifest.json` was changed only to increment the release version. Additional tests and documentation were added.

## Remaining limitations

- A real logged-in Firefox desktop and Android device test was unavailable; the reported page behavior is based on simulated DOM, actual controller code and packaged engines.
- The DOM runner still has an inherited hanging timer despite all subtests completing.
- Puzzle pages without a stable puzzle ID and with visually identical boards cannot always be distinguished; the addon chooses not to guess.
- Continued use of `click()` for a puzzle Continue action does not independently prove the next puzzle loaded; the transition controller waits for verifiable replacement identity.
- The addon deliberately handles standard and Chess960 chess rules. Other Lichess variants (e.g. Atomic, Antichess, Horde) do not have validated variant-specific move generators and must not be described as supported.
