# Validation — 1 November 2026

Build: Emscripten 4.0.23; upstream commit 67d83d7056801cfab868872d27b99d192488a316.

Passed in Node using the actual compiled WASM:
- UCI handshake and ready response.
- Starting-position perft depth 4: **197281** nodes.
- Depth-limited search and legal-coordinate bestmove output.
- Position with a move sequence and timed search.
- MultiPV=3 output.
- Infinite search interrupted cooperatively, followed by another successful search.
- Checkmate returns `bestmove 0000`.

Passed with the packaged worker in **Firefox 153.0**, served locally under `script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; worker-src 'self'`:
- Worker import, WASM fetch/instantiation, UCI handshake.
- Perft depth 4: **197281** nodes.
- Depth-5 search.
- Infinite search followed by a real worker `stop` message; observed completion in **31 ms** in the final run (not a guaranteed latency bound).
- New game, a move sequence and a timed search after interruption.
- No worker errors in those tests.

The Firefox test used a local HTTP page with the extension's CSP, not an installed `moz-extension:` origin. The sample extension has not been manually tested as an installed Firefox add-on, signed, or submitted to Mozilla. This does not establish AMO approval, exact performance equivalence with the Windows binary, full Chess960/skill-level coverage, or identical move selection to every native build.

All three upstream NNUE blobs match bytes in the supplied executable. No uploaded Windows executable was executed. The source commit is pinned; the original executable's exact build provenance is unknown.

Raw test output and test scripts are included in `tests/`.

Mozilla addons-linter: **0 errors, 0 warnings, 0 notices** on the final sample extension. This static check does not constitute Mozilla approval.
