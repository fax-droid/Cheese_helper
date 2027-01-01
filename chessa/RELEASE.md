# ChessA 3.5.1

## Chess.com Practice

Use [Play against Computer](https://www.chess.com/play/computer). Dismiss the introductory panel, choose a bot and press **Play**. Set **Engine plays** to **Bottom of board**, turn on **Automove**, and leave the board clear of dialogs. This edition follows the bottom player on a fresh install and preserves your previous choice on update. The status above Settings explains a side mismatch or paused input. A scheduled window or the random delay can postpone a move.

Computer practice, analysis and solo puzzles have separate page checks. The bare `/game` URL has no practice board in a guest session. Live and Daily games against other users are excluded. [Chess.com's fair play policy](https://www.chess.com/legal/fair-play) distinguishes bot games from games against other members.

The practice adapter checks the board, side and page again before submitting. Untimed boards can use a verified move list when a full board position is unavailable. The extension waits when it cannot establish the turn. Changing tabs during a move or covering the board may delay input.

## Use the new options

**Preferred openings → Caro-Kann · Alien Gambit** adds the line with 5.Ng5 h6 6.Nxf7 and the continuation 6...Kxf7 7.Nf3. It recognizes both 3.Nc3 and 3.Nd2. The chooser favors a matching line on 80% of eligible positions. A different reply may leave the line, and Chess960 skips standard books. See the [Chess.com opening reference](https://www.chess.com/openings/Caro-Kann-Defense-Alien-Gambit).

**Give back material** is an optional playing style, off by default. It complements the selected engine with a full-strength Stockfish worker and reconsiders returning material each turn. The evaluation bar continues to show unrestricted analysis. The strength estimate remains the base engine's estimate. Use this on a private practice board or against a computer.

The material test counts pawns as 1, bishops and knights as 3, rooks as 5 and queens as 9. With a material surplus, or a clear positional advantage of at least +2.00 in Stockfish's preliminary search, it looks for a legal move where the opponent can take something. It prefers an exchange near material equality. A forced capture into a dead material draw can be recognized by the rules alone when ahead. Otherwise the worker tests candidate moves and then searches again from the opponent's position, including the option to refuse the offer. Both searches must show at least equality for the giving side and a line with an actual net loss of material. The engine can choose a draw even from a won position.

The opponent may decline. A bounded search cannot prove the true evaluation of an arbitrary position. The mode keeps the unrestricted analysis move when an advantage is detected but an offer cannot be confirmed, including when time is short. At five seconds or less on the selected clock it skips the extra search. Allow a few seconds of analysis for difficult positions. The option is mutually exclusive with King walk and Bongcloud. Verified offers override opening choices and the Rapid scale.

## Full and Compact

Both packages contain the same eight local engines and all nine Maia playing strengths. No model downloads are required. The earlier 47 MB Compact package used a different Stockfish network and reduced precision for Reckless. Version 3.5.1 restores the Full networks, so the Compact download is larger than the earlier reduced-strength edition. Stockfish weight planes are compressed reversibly and the loader checks the reconstructed module hash. The same check applies to Reckless. Compact omits the unused Maia evaluation heads while keeping all tensors consumed by the move predictor. Both versions cache two Maia policies for adjacent-level switching.

The Firefox board tests include untimed turns for both colors, a larger preview next to the game, Shadow DOM input, and positions where only one choice of promotion gives immediate checkmate. A separate rules library verifies those test positions before Firefox tries the moves.

The build compares the unpacked files and the active Maia parameters for all package pairs. The Firefox verification compares all nine Maia policies, four fixed-depth Reckless settings, and Stockfish moves, scores and node counts. Wall-clock time can differ across devices. The [Rapid comparison](CALIBRATION.md) uses the Full tables in both packages.

## Install

Choose one build per site. Universal is for private Chessground use on desktop or Android. Android standalone has a different extension ID. Chess.com Practice is for computer games, analysis and solo practice. Do not install both Android variants on the same board. The packages are unsigned. On desktop Firefox use **about:debugging → This Firefox → Load Temporary Add-on**, then select the ZIP. A temporary install lasts until Firefox restarts.
