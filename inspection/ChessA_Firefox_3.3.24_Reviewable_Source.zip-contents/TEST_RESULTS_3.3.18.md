# ChessA 3.3.18 — puzzle transition and Automove recovery

## Verification performed

- 35/36 JavaScript test files exit normally with success: **231 passing tests**, 0 failures. The remaining `dom.test.js` reports **32 passing subtests**, 0 failures, then remains open due to a known lingering timer; the DOM runner is **not** counted as a clean process exit.
- 12/12 dedicated new puzzle-transition tests cover same-URL transitions, same-FEN replacement, initial solver turn when indicators are absent, conflicting old highlights, metadata/control races, id-less transitions, stale FEN recovery and 12-second unconfirmed-click protection.
- 11/11 native helper and installer Python tests pass.
- Patricia WASM smoke test passes, including perft(4) 197281 and UCI stop handling.
- 112/112 Chess960 castling layouts match bundled Patricia WASM.
- Patricia WASM is bit-for-bit identical to v3.3.17.

## Limitations

- Simulated page/DOM/controller and packaged engine tests, not a real logged-in Firefox/Lichess or Android browser session.
- A successful Continue click is not independent proof that Lichess loaded the next puzzle; the transition state waits for identity/board replacement instead of relying solely on click completion.
- A puzzle page with no reliable ID and no distinct replacement board cannot be safely recognized as a new puzzle; in this ambiguous case the addon avoids replaying the old move.
