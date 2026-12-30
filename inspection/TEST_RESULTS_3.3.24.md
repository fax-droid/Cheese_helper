# ChessA 3.3.24 — Puzzle transition / inactive evaluation diagnosis

## User symptom

After several puzzle continuations, the debug text showed a successful "Pressed newgame" (puzzle Continue) action, but engine evaluation remained inactive and no next move was attempted.

## Reproduced in shipped 3.3.23 controller

`handlePuzzleTransition` only recognized a new puzzle through changed stable puzzle ID, or changed placement when the previous puzzle had no stable ID. If the prior stable ID remained in the page metadata while a new *unfinished* board appeared after a recorded Continue, `puzzleTransitionPending` never cleared, `state.gameFinished` stayed true and analysis never restarted. The new regression test **failed against 3.3.23** before the fix and passed afterward.

## Narrow fix

Accept a changed, unfinished board after a recorded successful Continue even when the old stable ID is stale, after two independent observations separated by >=65 ms. The pending click and tab/path context are required; unrelated board changes, one transient frame, and old completion UI do not unblock evaluation. Updated status text distinguishes a clicked Continue button from a *confirmed* next puzzle. If no new ID or sufficiently distinct board can be identified, the controller still stops instead of guessing and submitting a stale move.

## Verification

- 277 passing JavaScript subtests in 40 independently exiting test files, zero assertion failures.
- `dom.test.js`: 33/33 individual subtests reported passing, but Node runner did not exit within 7 or 30 seconds (pre-existing lingering timer; not counted as clean file).
- Puzzle-transition suite: 18/18 passing, including real `checkPostGame()` "Pressed newgame" -> stale-ID replacement board -> new worker analysis scenario.
- Native-helper/installer Python tests: 11/11 passed.
- Patricia WASM smoke: passed, including 197281 depth-4 perft and stop/resume.
- Chess960 unusual castling cross-check: 112/112 passed.
- Patricia WASM bytes unchanged from 3.3.23; SHA256 `6708135c311511803af8d93e8ba9b26e22d9092a72e4a80105bf9108e7d52f25`.

## Unverified / limitations

No live Firefox/Lichess or Android GUI was operated here. A new puzzle with the same board placement and no changed ID cannot be positively identified from the available evidence. The separate longstanding DOM test-runner timer leak remains unresolved.
