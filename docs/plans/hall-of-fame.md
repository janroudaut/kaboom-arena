# Hall of fame (plan)

## Local (every mode)

- Arcade-style table per mode family, kept on the device (localStorage `fame`, capped): Survival waves, Most Wanted
  cash, Ka-Bank deliveries, Hill points, Story clear time (and co-op), Daily score, solo wins streak.
- Three initials entered with the arrows or a pad, the classic way (A-Z, digits, `.`), last initials remembered.
- Screen reachable from the menu and shown after a qualifying result; static, no CSS animation. Arcade look adds
  the blinking cursor.

## World (Daily only)

- A "Submit" button after a Daily run sends `{date, initials, score, replay}` to the server. Only the Daily: same seed
  for everyone, so the replay can be checked.
- The server stores the top 100 per day (SQLite, same database as `/stats` when `STATS_DB` is set) and serves
  `/fame.json?date=`. Initials are the only personal data: 3 characters `[A-Z0-9.]`, no IP stored, no
  initials filter (the user's call: rude initials are part of the arcade tradition).
- Anti-cheat (decided: verify): the server recomputes the score by replaying the submitted inputs with the same
  `replay.js` + `sim.js` under Node, and stores its own score, never the client's.
  - Node: the current Active LTS at implementation time (check nodejs.org's release schedule, never an EOL or odd
    release), copied from the official image pinned by digest in a multi-stage Dockerfile, bumped with the gems.
  - Hardening: one short-lived `node` process per submission (or a small pool), stdin in / JSON out, no network
    (`--experimental-permission` / `--permission` with no fs-write, no child processes), hard timeout (~2 s), memory
    cap (`--max-old-space-size`), non-root, read-only rootfs as today; the replay text is size-capped and decoded by
    `decode`/`unpack` (never throw, strict allow-lists) before any simulation; the seed and rules must match the day's
    Daily, never what the client claims.
  - Queue: at most one verification at a time; a burst is refused (`Connection.refuse`-style log line), not queued
    forever.
- Relay guards apply: size cap on the replay text, rate limit per IP (logged with `Connection.refuse`-style lines),
  one entry per initials per day (best kept).
- Off switch: `FAME=0` hides the button for "simple" deployers.
