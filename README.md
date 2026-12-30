# Cheese Plus for Firefox

For the separate **ChessA** add-on, see [ChessA downloads and installation](docs/ChessA.md). Version 3.3.25 keeps the original engines. Version 3.3.26 comes in Compact (47 MB) and Full (140 MB) editions.

**[Cheese_Plus_1.7.1_Firefox.zip](https://github.com/fax-droid/Cheese_helper/releases/download/v1.7.1/Cheese_Plus_1.7.1_Firefox.zip)** contains the engines and models. Keep this ZIP intact. For built-in play and evaluation, Firefox needs no Python installation, native companion or additional engine download.

The popup is 520 × 592 CSS pixels. This release keeps all six engines and nine Maia networks, using lossless compression and startup integrity checks for Stockfish and Reckless. The ZIP is unsigned. For an unlisted Mozilla signature, choose **On your own** in the [Mozilla developer portal](https://addons.mozilla.org/en-US/developers/addon/submit/distribution) and provide the matching Sources ZIP when prompted.

1. Open `about:debugging#/runtime/this-firefox` in Firefox 140 or newer. Choose **Load Temporary Add-on** and select the ZIP. A temporary install expires when you restart Firefox.
2. Open a local Chessground practice board and click Cheese. A clean profile starts with Maia 1500 and independent Stockfish 19 evaluation. In **Settings → Opponent**, choose Maia, Patricia, Rodent, Zahak, Reckless or Stockfish.
3. Pick your side. Return to the game and press **Start vs engine**. Follow the arrow on your practice board. If you have an older profile set up for an external engine, select a built-in opponent, choose **Use Stockfish 19**, and leave **Windows keyboard entry** off for browser-only play.
4. The strength slider selects a different human training group for Maia in increments of 100, from 1100 through 1900. Its response slider sets a target delay. Other engines have 21 levels. Cold starts on slower devices can take longer. Analysis streams scores from a separate Stockfish worker.

The release runs unmodified Stockfish 19 single-thread WebAssembly, ports of Patricia 5, Reckless 0.9.0, Rodent V 1.2 and Zahak 10.0, and a local inference engine for all nine original Maia-1 networks. Published native ratings and the earlier Windows benchmark do not measure browser strength. Maia is trained on human moves and has no single calibrated maximum rating.

The browser version uses no native messaging for built-in opponents, arrows, independent evaluation or an exposed, authorized move handler. An external UCI executable, a custom evaluation program or Windows keyboard entry uses the optional Windows path below. Only use automated move entry where permitted.

[Verified Firefox run](https://github.com/fax-droid/Cheese_helper/actions/runs/52639743036) · [SHA-256 checksum](https://github.com/fax-droid/Cheese_helper/releases/download/v1.7.1/Cheese_Plus_1.7.1_Firefox.sha256)

The [release](https://github.com/fax-droid/Cheese_helper/releases/tag/v1.7.1) includes the matching source, notices and checksum. See the [build workflow](.github/workflows/embedded.yml) and [browser test](webbuild/firefox_test.py). The test installs the complete package, then exercises it on a local board using a copy with native messaging permission removed.

## Original edition and optional Windows companion

Two unsigned Firefox editions for a local Windows chess practice setup. Both use the same add-on ID and native host, so install one at a time. The existing engine settings survive a switch.

[Download Cheese](https://github.com/fax-droid/Cheese_helper/raw/refs/heads/main/dist/Cheese_1.6.7_Firefox.zip) · [Download Cheese Plus](https://github.com/fax-droid/Cheese_helper/raw/refs/heads/main/dist/Cheese_Plus_1.6.8_Firefox.zip) · [Windows companion for both](https://github.com/fax-droid/Cheese_helper/raw/refs/heads/main/dist/Cheese_Windows_Companion_1.6.8.zip)

### Windows companion bundle with earlier editions

[Cheese_1.6.8_Windows_Firefox.zip](https://github.com/fax-droid/Cheese_helper/raw/refs/heads/main/dist/Cheese_1.6.8_Windows_Firefox.zip) includes the companion, both Firefox ZIPs and [setup instructions](START_HERE.txt). Extract the outer ZIP and run `SETUP_PLUS.cmd` to install all six engines. To use only your own engine, run `SETUP.cmd`. Complete step 3 below in Firefox 140 or newer.

### Windows 11 setup with separate downloads

1. Download and extract [the companion](dist/Cheese_Windows_Companion_1.6.8.zip) to a permanent folder. Run `SETUP.cmd` with Python 3.11 or newer installed. This creates a virtual environment, installs python-chess, checks the rules and registers the companion for this Windows user. No administrator account is required. To revert the registration, use `RESTORE_REGISTRATION.cmd` before moving the folder.
2. Choose [Cheese 1.6.7](dist/Cheese_1.6.7_Firefox.zip) for the existing UCI workflow or [Cheese Plus 1.6.8](dist/Cheese_Plus_1.6.8_Firefox.zip) for six engine presets. Plus users should run `GET_PLUS_ENGINES.cmd` in the companion folder. This downloads about 242 MB from the publishers’ GitHub releases for Windows x64 with AVX2. The six engine packages and nine Maia models are checked for length and SHA-256. Five executable package hashes come from release metadata. The Zahak hash matched on three separate downloads of the official release.
3. Restart Firefox, open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on**, and select one Firefox ZIP. Reload any page that was running an older content script. Temporary installations expire on browser restart. See [Mozilla’s instructions](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).
4. Open a Chessground game or analysis board. In **Settings**, choose an opponent or provide a trusted local UCI executable and use **Detect / test engine**. Confirm which side you play. A change of opponent or side takes effect at the next Start. Only use automated entry on boards where it is authorized.
5. For a live independent evaluation, set the path to a separate UCI evaluator and enable it. Plus defaults to Stockfish 19 on a new profile. The evaluation process ignores the playing level. It reports the first available score and updates it as the search deepens. A newer position cancels the previous search. Scores favor White when positive. White fills the bottom of the bar. While waiting, the display uses a labeled material balance in pawns, or labels the last readable position during an animation. It cannot evaluate an absent board.

### Maia in the optional native edition

Go to **Settings → Opponent → Maia**. The slider picks one of nine [CSSLab Maia models](https://github.com/CSSLab/maia-chess/tree/749204cf5979ce7f8b0412e804a4ee7c83c49ff8/maia_weights) in steps of 100 from 1100 through 1900. It starts at 1500. These numbers indicate human training groups on Lichess. Actual playing strength can be higher or lower. The setting is saved separately and takes effect on the next search.

The companion runs [Leela Chess Zero 0.32.1 for Windows CPU](https://github.com/LeelaChessZero/lc0/releases/tag/v0.32.1) with the selected model and `go nodes 1` as [recommended by the authors](https://github.com/CSSLab/maia-chess#readme). The time slider adjusts the response delay. Engine startup can exceed the shortest delay. Stockfish remains the default independent evaluator. To repair missing model files run `GET_PLUS_ENGINES.cmd` again. The installer downloads third-party files directly from upstream. See the [Maia license](https://github.com/CSSLab/maia-chess/blob/master/LICENSE) and [LC0 license](https://github.com/LeelaChessZero/lc0/blob/v0.32.1/COPYING).

## Reading the evaluation

![Cheese Plus in Firefox with a positive sample score and the bottom white portion above halfway](docs/firefox-plus.png)

This Firefox test uses a fixed +1.22 example. The score is in pawns from White's perspective. At zero the fill is halfway up the bar. A minus sign indicates Black is ahead. A leading ≈ identifies the material estimate. During an unreadable animation, **Last readable position** identifies a retained value. Forced mates use M followed by the move count. A finished game shows its result.

## Engine references

Ratings come from the [CCRL Blitz full list](https://computerchess.org.uk/404/rating_list_all.html) and [best versions](https://computerchess.org.uk/404/) on 25 December 2026, equivalent to 2 minutes + 1 second per move. These are published results at full strength on the stated hardware. They do not predict a rating on any human platform or guarantee a particular strength at your chosen time.

| Windows release | CCRL Blitz Elo | CPUs | Games |
| --- | ---: | ---: | ---: |
| [Reckless 0.9.0](https://github.com/codedeliveryservice/Reckless/releases/tag/v0.9.0) | 3811 ±29 | 8 | 268 (provisional) |
| [Stockfish 19](https://github.com/official-stockfish/Stockfish/releases/tag/sf_19) | 3805 ±21 | 8 | 629 |
| [Rodent V 1.2](https://github.com/nescitus/Rodent-V/releases/tag/Rodent_v_1.2) | 3544 ±13 | 1 | 1464 |
| [Patricia 5.0](https://github.com/Adam-Kulju/Patricia/releases/tag/5) | 3541 ±11 | 1 | 2509 |
| [Zahak 10.0](https://github.com/amanjpro/zahak/releases/tag/10.0) | 3442 ±19 | 8 | 804 |

The five engines in this table use 21 steps. Lower levels reduce search resources and use the engine's own limiter when available. Rodent and Zahak also occasionally select plausible developing moves or tempting captures at lower levels. Patricia uses its built-in human mode below 21. At level 21 the wrapper applies no extra mistakes or search cap apart from the time budget. Custom UCI engines retain their advertised skill or Elo range. A target time is measured from the beginning of a search, so slow engine startup or a delayed board update can exceed it.

## Move entry and privacy

Both delivery options default to off on a clean profile. Arrows work independently. Native entry requires an exposed, consenting game controller. Explicit refusals and unconfirmed submissions do not trigger duplicate typing. Keyboard entry requires Firefox in the foreground with a single, visible, empty move input. It never clears a draft. Windows can still change focus after Firefox's last check, so leave keyboard entry off if you switch between windows frequently. Restore board orientation after flipping to resume. Stop cancels outstanding work. Manual FEN is single-use.

Analysis and play run locally. Only the native mode sends observed pieces, move history, FEN and an opaque page token to the local Python program. Preferences and engine paths are stored in the Firefox profile. Setup, optional downloads and compilation need network access. The older Windows bundle downloads engines separately. The offline 1.7.1 ZIP includes the WebAssembly engines. Release licenses are available via the links above.

## Native edition verification

Run `node tests/browser.cjs` for the controller, focus, popup, slider and score fixtures. With the companion environment active, run `python native/test_native.py` for the game-state checks, and `python tests/smoke.py` after installing the engines. These scripts do not send Windows keystrokes. The Windows workflow checks the exact ZIP contents and installs both unsigned packages in headless Firefox. A deterministic fixture measures the score and fill at negative, equal and positive values. A separate disposable-runner test adds a localhost-only permission and a test driver to a copy of each add-on. It exercises the original popup, background script, board observer, native messaging and two UCI processes together.

## Compilation comparison

[Read the results for 15 builds and 180 games](bench/RESULTS.md) or inspect [the individual results](bench/results.json).

Run from the repository root with Git, Python and the companion dependencies, Go 1.25+, current stable Rust with Cargo, GNU Make, GCC/G++ with C++20, curl and a POSIX shell. On Windows use the UCRT64 MSYS2 toolchain, plus Windows Python. Use x64 hardware with AVX2 and BMI2. A source build fetches the tagged releases and verifies their pinned commits. No installed engine is replaced.

```text
python bench/build_variants.py
python bench/arena.py all --pairs 6 --ms 100
```

For a single engine pass its lowercase key instead of building all and replace `all` in the second command with the same key. Each of the five conventional engines plays a three-way round robin with colors reversed for every opening. Each game uses a fixed per-move budget, 1 thread and 32 MiB hash when supported. Games reaching 160 further plies count as draws. The output under `work/reports` includes build hashes, results, capped-game counts, NPS samples and PGNs. A short run can reveal broken compiles and large speed differences. Close scores need more games. Compilations can rank differently on other CPUs.
