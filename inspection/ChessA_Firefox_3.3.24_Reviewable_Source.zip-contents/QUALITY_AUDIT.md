# Chess Pro Firefox 3.3.3 quality audit

This audit covers the user-facing controls and the main edge cases of the 3.3.2 codebase.

## Corrected defects

- GG/WP post-game etiquette now falls back to the game chat composer when no preset button exists.
- Post-game navigation waits briefly for enabled GG/WP before leaving the finished game.
- Standard Lichess draw result markup is parsed reliably.
- Promotion moves now select the requested Queen/Rook/Bishop/Knight in the promotion chooser.
- Estimated FEN castling rights are monotonic: once lost, they cannot be re-granted simply because a piece returned home.
- Patricia native Skill_Level remains the played-move fallback when Bongcloud is enabled but its king move is illegal.
- Popup version text is read from manifest.json instead of being hardcoded.
- Negative mate scores are shown as mate instead of a large centipawn number.

## Regression coverage

Automated coverage includes:
- board scanning and flipped orientation
- exact move-result verification and rollback detection
- castling, en passant and promotion
- built-in, Patricia WASM and custom-UCI engine paths
- full-strength evaluation independence
- Patricia levels 1-21
- fixed analysis time and additive randomized delay
- 10-second clock speed-up
- background tab protection and low-latency board notifications
- White/Black/Both/Top/Bottom engine-side selection
- Bongcloud
- voice suggestion wiring
- manual Play suggestion
- Debug drawer
- GG/WP result-relative actions and chat fallback
- Auto New Game, incoming rematch, tournament continuation and delayed controls
- native-host registration/communication tests

## Known limitations / quality notes

- Automated tests cannot prove compatibility with every modified Lichess DOM or every Firefox runtime state.
- Synthetic board input still depends on the installed page/input bridge remaining compatible with Chessground.
- Custom UCI opponent strength is selected from the full-strength engine's candidate moves; unlike Patricia WASM, it is not a guaranteed use of the custom engine's own native Skill Level option. This keeps the evaluation search full-strength and avoids adding a second full move-search delay.
- A chat message can be submitted successfully even if the page itself has a temporary chat rendering issue; browser/server integration still requires real-world testing.
