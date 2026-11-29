# Bolts vs Blobs

Robots against aliens in a full game of chess. Shiny hover-bots take on slimy space blobs: drones and blobs are the pawns, a Boss Bot and an Alien Emperor are the kings. Play the computer at 5 levels, from "Super easy" to "Boss", or play a friend on the same screen. It runs in any modern browser and plays great on phones and iPads.

**[Play it now: bolts-vs-blobs.fly.dev](https://bolts-vs-blobs.fly.dev)**

[![License: MIT](https://img.shields.io/badge/License-MIT-orange.svg)](LICENSE)
![No dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)
![Platforms](https://img.shields.io/badge/plays%20on-desktop%20%7C%20iPad%20%7C%20phone-blue.svg)
[![Built with Claude Code](https://img.shields.io/badge/built%20with-Claude%20Code-d97757.svg)](https://claude.com/product/claude-code)

![The robot tank is selected: dots show where it can go and a red target shows the capture.](docs/screenshots/gameplay.jpg)

Everything you see and hear is made in code: the 12 piece designs, the board, the lasers and goo, the explosions, every sound effect, and the music. The chess rules and the computer player are written from scratch too. There are no image or audio files, no frameworks, no build step, and zero dependencies. Plain HTML, CSS, and JavaScript modules on a Canvas 2D renderer with Web Audio.

## Built entirely by AI

Every line of this game was written by **[Claude Code](https://claude.com/product/claude-code)**, Anthropic's agentic coding tool, from a one-line request: a full chess game, but in some other style than the usual pieces. Claude Code suggested robots vs aliens, and the human picked it.

From there, Claude Code:

- wrote the complete rules: castling, en passant, promotion with a choice of piece, check, checkmate, stalemate, and all the draws (threefold repetition, the 50-move rule, not enough material)
- proved the move generator against the standard "perft" counts on 7 test positions, 16,574,455 positions in all, with not one wrong
- wrote a computer player with alpha-beta search, a transposition table, quiescence search, null-move pruning, late move reductions, and a tapered evaluation, then tested that it finds mates, takes free pieces, keeps to its time, and wins the king-and-queen and king-and-rook endings
- made 5 levels and tested that they are in the right order of strength
- drew 12 original characters, 6 robots and 6 aliens, whose shapes still read as the classic chess pieces at phone size
- animated every move: robots hover and fire lasers, aliens wobble and spit goo, knights hop, captured robots blow up into bolts and gears, captured aliens burst into goo
- staged every capture so you see it coming: the camera zooms in, the board dims, a target locks on, the attacker charges up, the hit freezes for a moment, and the explosion plays in slow motion
- made every sound with Web Audio oscillators and noise, and wrote the music: a 16-bar space-funk loop played by a small step sequencer, calm on the menus and with drums and a tune in a game
- tested the game with Playwright at desktop, iPad, and phone sizes, with real drags and taps
- deployed it to Fly.io and set up this repository, the README, and the screenshots

The human part was the idea and the choices: the robots vs aliens style, playing the computer by default with 2 players on one device also possible, and where to ship it.

## Screenshots

| Title screen | Pick your team and who you play |
|---|---|
| ![Menu](docs/screenshots/menu.jpg) | ![Setup](docs/screenshots/setup.jpg) |
| **Lock-on: a capture is coming** | **The robot fires its laser** |
| ![Lock-on](docs/screenshots/lockon.jpg) | ![Laser](docs/screenshots/laser.jpg) |
| **An alien spits goo** | **Boom: a robot blows up** |
| ![Goo](docs/screenshots/goo.jpg) | ![Boom](docs/screenshots/boom.jpg) |
| **Promotion: pick the upgrade** | **Checkmate!** |
| ![Promotion](docs/screenshots/promo.jpg) | ![Checkmate](docs/screenshots/checkmate.jpg) |
| **You win** | **2 players: the board turns for each side** |
| ![Win](docs/screenshots/win.jpg) | ![2 players](docs/screenshots/twoplayer.jpg) |
| **Meet the pieces** | **On a phone** |
| ![Guide](docs/screenshots/guide.jpg) | <img src="docs/screenshots/phone.jpg" alt="Phone" width="300"> |

## The pieces

| Chess piece | Robots | Aliens | How it moves |
|---|---|---|---|
| Pawn | Drone | Blob | 1 square forward (2 on its first move), takes 1 square forward on a diagonal |
| Knight | Mech Horse | Sea Dragon | Jumps in an L, over other pieces |
| Bishop | Zapper | Squid Seer | Diagonals, as far as it likes |
| Rook | Tank | Hive Tower | Straight lines, as far as it likes |
| Queen | Robo Queen | Alien Queen | Like a rook and a bishop together |
| King | Boss Bot | Emperor | 1 square in any direction. Keep it safe! |

The robots move first, like white in normal chess. "Meet the pieces" on the title screen shows each piece with a small diagram of its moves, and the special rules in plain words.

## Play the computer

Pick your team, then pick who you play. Each level has its own character from the other team.

| Level | Robots | Aliens | How it plays |
|---|---|---|---|
| 1 Super easy | Beep | Blip | Looks 1 move ahead with a lot of noise, and sometimes plays a random move |
| 2 Easy | Clank | Glorp | Looks 2 moves ahead, with some noise |
| 3 Medium | Gizmo | Squidge | Looks 3 moves ahead, with a little noise |
| 4 Hard | Nova Prime | Queen Zyx | Full search for up to 0.9 seconds |
| 5 Boss | Mega Boss | Emperor Zorg | Full search for up to 2.4 seconds, about depth 10 on a laptop |

All levels finish captures before they judge a position, so even level 1 does not leave pieces hanging every move. A gold star marks each level you have beaten.

The computer thinks in a web worker, so the board keeps moving while it thinks.

## 2 players

Play a friend on the same phone, tablet, or computer. By default the board turns around after each move, so the player to move always sees their own pieces at the bottom. Turn that off in the menu to keep the board still, for example on a tablet that lies flat between you.

## Controls and help

- **Move**: tap a piece, then tap a dot. Or drag the piece to its square.
- **Dots and targets**: blue or green dots show where the piece can go. A red target shows a capture.
- **Undo**: takes back your last move (against the computer, also its reply). It works after the game ends too.
- **Hint**: a gold arrow shows a good move.
- **Turn**: turns the board around.
- **Menu**: new game, give up, and settings (sound effects, music, dots, letters and numbers, zoom in on captures, board turning). The title screen also has music and sound buttons.
- **Keyboard**: `Ctrl+Z` or `Backspace` undoes, `Esc` opens the menu.

Pieces that are under attack look scared, and a king in check glows red. Before the computer moves, its piece crouches and lifts and a dashed path shows where it goes, so you never miss its move. Before any capture, the other pieces turn to watch. The game is saved after every move: close the page and pick it up later with "Continue".

## iPad and phones

- Tap or drag to move, with page zoom and scroll gestures blocked on the board.
- Works in portrait and landscape.
- Add to Home Screen for full-screen play with an app icon.
- A service worker caches the game, so it also loads offline after the first visit.
- Sound starts with your first tap, as iPhone and iPad require.
- With "Reduce motion" on in the system settings, the camera zoom, shake, and slow motion are left out.

## How the chess works

`public/js/chess.js` holds the rules. It has no DOM code, so the tests and the computer player use the same file.

- **Board**: a 0x88 board, so a single bit test tells if a square is off the board.
- **Moves**: pseudo-legal moves are made, then checked: a move that leaves your own king in check is dropped.
- **Positions**: 64-bit Zobrist hashes (two 32-bit halves) find repeated positions for the threefold rule and the search table.
- **Notation**: moves are shown in standard algebraic notation (SAN) with the right disambiguation, `+` and `#`.

`public/js/ai.js` is the computer player: iterative deepening, alpha-beta with principal variation search, a transposition table, quiescence search for captures, null-move pruning, late move reductions, check extensions, MVV-LVA, killer and history move order, and an evaluation with tapered piece-square tables, passed and doubled pawns, the bishop pair, and a mop-up term that drives a lone king to the edge.

## Run locally

Requires Node.js 18 or newer. No install step.

```bash
node server.mjs
```

Then open http://localhost:5190. To share a temporary public link (needs [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)):

```bash
./start.sh
```

## Tests

```bash
npm test
```

| Test | What it checks |
|---|---|
| `test/chess.test.mjs` | Perft counts on 7 standard positions (16.5 million positions), hashes, FEN, SAN, en passant, castling rules, promotion, checkmate, stalemate, the draws, and undo |
| `test/ai.test.mjs` | Mate in 1, a smothered mate in 2 (proved by brute force too), free material, the time limit, legal moves at every level, the king-and-queen and king-and-rook endings, and level 4 against level 1 |

## Deploy

The live site runs on [Fly.io](https://fly.io) as a small nginx container with strict security headers:

```bash
fly deploy --remote-only --ha=false
```

Files: `Dockerfile`, `deploy/nginx.conf`, `fly.toml`.

## Project structure

```
public/
  index.html            page shell and DOM screens
  css/style.css         UI styles
  js/main.js            game flow: screens, modes, moves, undo, hints, game end, saving
  js/chess.js           chess rules: moves, check, mate, draws, FEN, SAN
  js/ai.js              the computer player and its levels
  js/ai-worker.js       runs the computer player off the main thread
  js/board.js           board drawing, input, move animations, lasers, goo, particles
  js/pieces.js          the 12 robot and alien pieces
  js/scene.js           space background, title art, piece portraits, guide diagrams
  js/audio.js           sound effects and music
  js/store.js           saved settings, game, and stars
  js/util.js            small helpers
  dev/pieces.html       check page for the piece art
  sw.js                 offline cache (network first)
server.mjs              zero-dependency static server with no-cache headers
test/                   rules and computer player tests
tools/make-icons.cjs    renders the app icons from the piece art (needs Playwright)
tools/screenshots.cjs   takes the README screenshots (needs Playwright)
docs/screenshots/       README images
```

## License

MIT. See [LICENSE](LICENSE).
