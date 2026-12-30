# ChessA 3.3.11 — Chess960 Implementation & Validation

## Changes

- Chess960 detection from exact FEN with castling-rook file letters, X-FEN nonstandard castling layouts, and visible starting pieces.
- The popup Force Chess960 setting can override ambiguous cases (notably traditional arrangement #518).
- `ChessMoveCheck` and built-in engine use rook identity/file castling rights and validate full king/rook paths and destination safety.
- Chess960 UCI notation is king source -> rook source, which also matches Lichess's special castling input.
- Patricia WASM receives `setoption name UCI_Chess960 value true` before Chess960 searches, and resets to false before later standard searches.
- Desktop custom UCI helper requires UCI_Chess960 support for Chess960. Android remains bundled-only.
- A new game/navigation in the same browser tab resets variant history, and the normal standard starting board does not silently inherit Chess960 state.

## Automated validation

- Full JS suite: see TEST_RESULTS_3.3.11.md.
- Patricia engine and built-in move rules: 112 sparse Chess960 castling layouts cross-checked by legal move totals.
- Four edge-case positions: Patricia WASM searched and returned moves accepted by ChessMoveCheck.
- The original standard Chess960-excluded start-position perft(4) remains 197281; the WASM file is not rebuilt.
- Dedicated UCI/native tests verify unsupported engines fail safely and variant option reset.

## Limitations

- No real signed Firefox AMO review or real Firefox Android/ADB/physical-device test was performed.
- A complete FEN is the most reliable source. Render-only board snapshots cannot reconstruct all historical castling rights when a page is opened midgame.
- The add-on preserves a manually selected Chess960 override until turned off. Turn it off for normal chess; an ordinary start normally resets automatically detected Chess960 state.
