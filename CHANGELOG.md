# Changelog

What changed for players, newest first. Dates are release dates (deployed to https://kaboom.philament.club).

## 2026-12-08: retro looks and hall of fame

### New looks
- **Fony PS2**: third-person chase camera, 240p, wobbly polygons, swimming textures, fog, memory-card toasts.
- **PS3 (Pain Station)**: brown-green grade, too much bloom, depth of field, trophies, "press Bomb to pay respects".
- **Arcade**: the Classic look inside a coin-op cabinet: INSERT COIN, PLAYER 1 READY, CONTINUE? countdown, GAME OVER.
- **3615 KABOOM**: the match as a French Minitel page, with a blue-box and modem splash and a bill from "Farce Telecom".
- **Terminal**: the match as a roguelike over a terminal, reached through a BBS with a synthesised modem handshake.
- **Bomberstein 3D** (formerly Bomber Shooter): reworked toward the early-90s look: flat floors, chunky walls,
  a reacting face in the status bar, a stats tally after each round.

### New features
- **Retro filters** over every look: CGA / EGA / VGA palettes, scanlines, 8-bit sprite flicker.
- **VHS replays**: PLAY / PAUSE / fast-forward labels, camcorder date stamp, tracking band, tape clicks.
- **Hall of fame**: three-initials tables for every mode, kept on your device.
- **World board** for the Daily: the server replays your run and records its own score.

### Changes
- The visual tour describes each look in detail.
- Daily bots now follow a seeded plan so runs can be verified. Daily replays recorded before this release
  can't be submitted to the world board.
- Anonymous per-mode counts (no cookie, nothing stored) help see which modes people enjoy.

### Security
- rack 3.2.9 (five fixes, including a multipart denial of service). Deployed on 2026-12-07.

## 2026-12-02: tour, Ka-Bank and Most Wanted

- The visual tour is now the home page; the game moved to `/play/`.
- **Ka-Bank CTF**: crack the central vault and carry the loot bag to your hideout.
- **Most Wanted**: grab cash, raise your wanted level, outrun the police bots.
- Game mode selector on the home screen.
- Public `/stats` page for online play.
- Sharper tour screenshots.
- Dependency updates (websocket-driver, puma, bootsnap, brakeman).

## 2026-11-19: security updates

- Ruby 3.4.13, puma 8.0.4, msgpack 1.8.7.

## 2026-11-06: security updates

- Rails 8.1.4.1 and the gems flagged by bundler-audit.

## 2026-10-16: first release

- Solo vs bots, local 2-4 players, online rooms with prediction and reconnect.
- Story mode: nine fighters, choices, secret endings, 2-player co-op.
- Power-ups, layouts, themes, 2v2 teams; floor tiles, chaos events; Hill, Hot Potato and Survival modes.
- Special bombs, glove and punch, one ability per fighter.
- 3D and DLSS 6 parody looks, the first-person mode.
- Procedural sound and music, game feel (announcer, slow-mo, recap).
- Replays, share links, Daily challenge, share cards.
- Quick play, public rooms, spectators, emotes.
- Colour-blind palette, reduce motion, haptics; installable PWA with an Offline setting.
