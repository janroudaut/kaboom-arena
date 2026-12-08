# 💣 Kaboom Arena

Drop bombs. Blast walls. Grab power-ups. Be the last one standing.

A free retro arena game that runs in your browser, on desktop, phone and tablet.
Play solo against bots, with friends on one screen, online with a room code,
or in a story mode about a very dysfunctional family of pyromaniacs.

**💣 Play now: https://kaboom.philament.club/play/**
**🖼️ Take the visual tour: https://kaboom.philament.club/**

No account, no ads, no download. Install it as an app if you like, and it even works offline.

<p align="center">
  <img src="docs/screenshots/menu.webp" width="49%" alt="Home screen with a live bot match behind the menu">
  <img src="docs/screenshots/gameplay-classic.webp" width="49%" alt="Classic pixel-art mode with ice, conveyors, teleporters and spikes">
</p>

## 🎮 Ways to play

| | |
|---|---|
| **Solo** | You against 1-3 bots (easy, normal, hard). |
| **Local** | 2-4 players on one screen, keyboards and gamepads. |
| **Online** | Up to 4 players with a room code, a QR code or **Quick play**. Spectators and emotes welcome. |
| **Story** | Nine fighters, a family tree of grudges, choices, three secret endings, 2-player co-op. |
| **Daily challenge** | Same seed for everybody, once a day. Chase your streak and the world board. |

## 🕹️ Game modes

- **Classic**: last bomber standing wins.
- **King of the Hill**: hold the moving zone.
- **Hot Potato**: pass the fuse before it blows.
- **Survival**: hold out against waves of enemies.
- **Ka-Bank CTF**: crack the central vault, run the loot home.
- **Most Wanted**: grab the cash, raise your wanted level, outrun the cops.

Spice it up with floor tiles (ice, conveyors, teleporters, spikes), chaos events
(bomb rain, quakes, swaps), special bombs (cluster, mine, frost) and one special move per fighter.

<p align="center">
  <img src="public/shots/mode-hill.webp" width="32%" alt="King of the Hill">
  <img src="public/shots/mode-bank.webp" width="32%" alt="Ka-Bank CTF">
  <img src="public/shots/mode-wanted.webp" width="32%" alt="Most Wanted">
</p>

## 📺 Pick a look

Same match, nine ways to see it. Switch any time from the home screen.

| Look | What you get |
|---|---|
| **Classic** | Crisp pixel art. |
| **3D** | The arena in real 3D. |
| **DLSS 6** | Graphics marketing gone too far: bloom, "Neural Faces", fake frame generation, a fake control panel. |
| **Bomberstein 3D** | Early-90s first person: chunky walls, a face in the status bar, a stats card after each round. |
| **Fony PS2** | 240p, wobbly polygons, swimming textures, fog. Your wins go to a memory card. |
| **PS3 (Pain Station)** | Brown-green filter, way too much bloom, trophies, "press Bomb to pay respects". |
| **Arcade** | A coin-op cabinet: INSERT COIN, CONTINUE? countdown, GAME OVER, high scores. Free play, of course. |
| **3615 KABOOM** | The match on a French Minitel, with a modem squeal and a bill that always comes to 0,00 F. |
| **Terminal** | A roguelike over a terminal, reached through a BBS with a real-sounding modem handshake. |

On top of any look: **retro filters** (CGA, EGA or VGA palettes, scanlines, 8-bit sprite flicker),
and replays play back on a **VHS** tape.

<p align="center">
  <img src="public/shots/look-ps2.webp" width="32%" alt="Fony PS2 look">
  <img src="public/shots/look-arcade.webp" width="32%" alt="Arcade look">
  <img src="public/shots/look-minitel.webp" width="32%" alt="3615 KABOOM look">
</p>
<p align="center">
  <img src="public/shots/look-fps.webp" width="32%" alt="Bomberstein 3D look">
  <img src="public/shots/look-ascii.webp" width="32%" alt="Terminal look">
  <img src="public/shots/look-dlss.webp" width="32%" alt="DLSS 6 look">
</p>

## 🏆 And also

- **Replays**: your last 10 matches, in any look, shareable as a link or a file.
- **Hall of fame**: arcade-style tables with three initials, plus a world board for the Daily.
- **Procedural sound**: every effect and tune is synthesised live, no audio files.
- **Game feel**: announcer, slow-mo on the deciding kill, round recap with awards.
- **Accessibility**: colour-blind palette, reduce motion, vibration and rumble settings.

## ⌨️ Controls

| | Move | Bomb | Ability |
|---|---|---|---|
| Player 1 | `W A S D` / `Z Q S D` | `Space` | `E` / `Left Shift` |
| Player 2 | Arrow keys | `Enter` | `Right Shift` / `0` |
| Gamepad | D-pad / left stick | any button | `X` (with abilities on) |
| Touch | Joystick | 💣 button | ⚡ button (with abilities on) |

| Key | Action |
|---|---|
| `P` / `Esc` / Start | Pause (offline games) |
| `N` | Mute |
| `1`-`8` | Emotes (online) |
| `T` / `G` | DLSS 6: toggle / fake control panel |
| Arrows, `,` `.`, `M` | First person and PS2/PS3: turn and walk, strafe, minimap |

With the glove or punch, the bomb key throws or knocks a bomb.

---

# 🔧 Under the hood

## Run it locally

**To play, you only need a static file server.** Solo, local, story, bots, replays, the Daily and every look
are plain files in `public/`: no build step, no database.

```sh
python3 -m http.server 8000 -d public   # or: npx serve public, php -S localhost:8000 -t public
```

Open http://localhost:8000 (stay on `localhost`: the service worker and gamepads need a secure origin).

**Online play needs the Rails relay** (Ruby 3.4+, no database):

```sh
bundle install
bin/rails s -b 0.0.0.0   # http://localhost:3117, also serves the game
```

## Tests

```sh
cd public/game && node --test *.test.mjs              # game (Node 20+, no dependencies)
ruby -Itest test/room_registry_test.rb                # relay
bundle exec ruby -Itest test/connection_limits_test.rb
bundle exec ruby -Itest test/stats_test.rb
bundle exec ruby -Itest test/fame_test.rb             # world board (one test runs real Node if on PATH)
bundle exec ruby -Itest test/fame_endpoint_test.rb
```

## How it works

- **One simulation**: `public/game/sim.js` is the whole game, pure and deterministic at 60 Hz.
  Extras (tiles, chaos, modes, special bombs) are opt-in; golden-hash tests pin the classic path.
- **Offline play**: the browser runs the simulation and the bots (`ai.js`).
- **Online play**: the host's browser simulates and broadcasts snapshots; guests send inputs and predict
  their own player (`netcode.js`). Rails/ActionCable is a hardened relay: allow-lists per role, size and
  rate limits, per-IP caps. The host is trusted, by design.
- **Replays** are a seed plus recorded inputs: they replay exactly, in any renderer, with no server.
- **World board**: `POST /fame` re-simulates the submitted Daily run in a sandboxed Node child
  (`bin/verify-daily.mjs`) and stores the server's score, never the client's.
- **Renderers**: `render.js` (2D), `render3d.js` (Three.js, vendored, loaded on demand), `renderfps.js`
  (raycaster), `renderretro.js` (PS2/PS3), `arcade.js`, `minitel.js`, `ascii.js`. Retro filters and VHS
  are post effects that never touch the simulation.
- Contributor notes are in `CLAUDE.md`, the tone guide in `docs/ART_DIRECTION.md`, the history in `CHANGELOG.md`.

## Deploy

- A `Dockerfile` is included: single Puma process, ActionCable `async`, Node for the world board.
- `deploy.sh` is the author's script for one server behind a shared reverse proxy.
- Production needs `SECRET_KEY_BASE`; hosts and origins live in `config/environments/production.rb`.
  The proxy must forward the real client IP (per-IP limits rely on it).
- `/stats` shows online-play counters. Set `STATS_DB` to a writable SQLite path to keep them across restarts
  (the world board uses the same file).
- `FAME=0` turns the world board off. Only initials and scores are stored, never an IP.
  `FAME_TIMEOUT` (seconds, default 4) caps one verification.

## Credits and disclaimers

A fan-made tribute to Konami's Bomberman, not affiliated with or endorsed by Konami.
All graphics and sounds are generated in code, and no original assets are used.

The looks are text-only parodies: no logos, button glyphs, boot screens or copied art.
- **DLSS 6**: not affiliated with NVIDIA.
- **Bomberstein 3D**: not affiliated with id Software.
- **Fony PS2, PS3 (Pain Station)**: not affiliated with Sony.
- **Arcade**: not affiliated with any arcade maker.
- **3615 KABOOM**: not affiliated with any telecom operator.
- **Terminal**: not affiliated with any roguelike or BBS.

## License

[WTFPL](LICENSE): do what the fuck you want to.
Vendored [Three.js](https://threejs.org) is MIT licensed (`public/game/vendor/THREE_LICENSE`).
