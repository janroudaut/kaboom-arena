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
- Anti-cheat: the score is recomputed by replaying the submitted inputs with `sim.js` on the server. The image has no
  Node today: either add a small Node step to the Docker image (run `replay.js` + `sim.js` under node, a few ms per
  run), or accept unverified scores. Decide before implementing.
- Relay guards apply: size cap on the replay text, rate limit per IP (logged with `Connection.refuse`-style lines),
  one entry per initials per day (best kept).
- Off switch: `FAME=0` hides the button for "simple" deployers.
