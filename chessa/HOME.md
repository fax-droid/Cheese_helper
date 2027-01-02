# ChessA Home

ChessCom 3.5.6 · Lichess 3.5.6

Use the Lichess ZIP for `lichess.org` or `www.lichess.org` and the ChessCom ZIP for `chess.com` or `www.chess.com`. Each works on HTTP and HTTPS and uses a separate add-on ID. Both include the engines and models from the compact 3.5.1 build.

Use a Firefox profile connected to your isolated home system. Disable any other ChessA editions in that profile so a single extension controls each board. Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select each ZIP. Reload open boards once. These unsigned builds are temporary until Firefox restarts.

**Engine plays** defaults to **Bottom of board**. For suggestions alone, turn off **Automove**. Use **Play suggestion** to submit one move. Inspect **Debug** for the selected board, side, move, clocks and last input result. Voice suggestions use installed local speech voices. Custom UCI requires a separately installed local native host. GG and WP depend on available chat controls.

The extensions match the exact hostname without DNS checks, server probes, registration, or page markers. The same names can also resolve to public sites. Keep the profile isolated and disable the extensions before connecting it to a public service. The add-ons use board events and the site's controls. The site handles its own move and chat traffic.

## Board detection and promotion

Keep the board visible while choosing a game. The add-on checks again as the board loads or resizes. If a board is still loading, wait for both kings and the side to move. A visible promotion menu temporarily pauses further board moves. The ChessCom build selects the requested piece and checks the resulting board. Your own pointer input takes priority.

## Preferred openings

Open **Preferred openings** and check one or more lines. On each eligible standard-chess turn, the add-on has an 80% chance to choose a matching line. The engine can independently choose the same move. If the position leaves every checked line, normal engine play resumes. Debug shows **Opening ·** followed by the name when the preference supplies the move. The evaluation remains the engine's full-strength analysis.

Chess960 skips the standard repertoire. King Walk, an active Bongcloud move and Give Back overrides take priority. A move list can confirm the turn on untimed boards when it replays legally to the visible position. Missing castling history never authorizes a castle.

## Auto New Game

Turn on **Auto New Game** while a game is active. Enable **Automove** separately if you want the engine to play in the next game. On Chess.com, the add-on waits for an explicit New Game or New Opponent control. It skips Rematch, Accept Rematch, Play Again and Retry. If no New Game control appears, the game counter stays unchanged. On Lichess the add-on can accept an incoming rematch or return to an active tournament. The site controls matchmaking and when another game becomes available.

The game limit counts confirmed new boards. A click that leaves the result in place or a pending rematch offer does not use a game. The last allowed game continues with Automove enabled. Turn Auto New Game back on to start a new allowance. Puzzle continuation has its own existing input and counting rules.

## Rebuild

The branch workflow verifies the pinned 3.5.1 compact Universal archive, runs `python3 chessa/home.py` with esbuild 0.27.3 installed, and exercises synthetic boards in Firefox through a loopback fixture server. The server serves local files and never forwards requests. The release archives are the two individually named ZIP artifacts in the successful ChessA Home run. No server credentials or private network configuration are needed.
