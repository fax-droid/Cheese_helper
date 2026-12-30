# ChessA v3.3.12 — Desktop popup layout fix

This maintenance release fixes a desktop Firefox action popup that can appear as a thin line with a scrollbar.

## Cause and repair

- Removed `max-width:100vw` on the popup `body`. Firefox initially measures the popup using its own viewport; using `100vw` as a maximum is a circular sizing dependency that can collapse the body to 1px or 25px.
- Desktop popup body now has a fixed 348px width and 540px height. The `main` element scrolls vertically inside this sized panel, keeping controls reachable rather than relying on a browser panel-level scrollbar.
- Android popup detection applies a separate responsive full-page layout. No changes to the Gecko extension ID, native-messaging host, engine, Chess960 move logic, or saved settings.

## Validation

- 191/191 JavaScript tests pass (188 previous + 3 new popup sizing regressions).
- 14/14 targeted Python helper/arithmetic tests pass. The separate legacy fake-build-profile test did not finish within the tool timeout and is NOT counted as passing.
- Existing Patricia WASM smoke test passes, including standard-chess perft(4)=197281, stop handling, and UCI behavior.
- Headless Chromium DOM/CSS layout test: desktop body remains 348x540 for initial viewport widths 1, 25, and 348. Main scroll reaches the bottom. Android responsive layout tested at viewport widths 320 and 360.
- Full physical Firefox desktop and Firefox Android user-interaction testing still pending. This is a verified package candidate, not a claim of physical-browser certification.
