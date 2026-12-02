# Most Wanted (plan)

City-crime genre parody, sibling of Ka-Bank CTF. Never use a real game's name, logo, characters, music or signature
screens; the death banner is "BUSTED" (cop kill) or "BLOWN UP" (anything else), never "WASTED".

## Rules (decided with the user on 2026-12-02)

- Free-for-all criminals (humans and bots, up to 4) against police bots. Internal mode key `wanted`.
- **Money** comes from two sources:
  - Cash bags drop every ~6 s on a free tile, telegraphed 90 ticks like item rain ($100 each). Bricks may also hide a
    bag, but only in this mode (inside the mode branch: no `roll()` on the classic path).
  - A central vault, reusing the Ka-Bank CTF vault code (3 blast hits): a $500 stash. Generalise `vaultHit` and the
    vault plaza to take a vault object instead of reading `s.bank`.
- **Heat and stars** (per player, 0 to 5 stars):
  - Gaining heat: +1 per bag, +3 for the vault stash, +2 for killing another criminal, +1 for killing a cop.
  - Star thresholds: 1, 3, 6, 10, 15 heat.
  - Lying low: 10 s with no heat gain, then one star lost every 8 s.
- **Police** are dormant player slots on their own team, like Survival enemies (8 slots):
  - Active cops = min(8, ceil(1.5 × highest star count)).
  - Every cop hunts the most wanted player (most stars, then most cash).
  - Cops spawn at least 6 tiles from their target with a 2 s shield. Speed, range and bomb count scale with that
    player's stars.
  - When nobody has stars, cops go dormant again after 3 s.
  - Cop bombs are normal bombs: they break bricks and do not hurt other cops.
- **Busted** (any death):
  - Half the player's cash drops as a bag on the death tile, and their stars and heat reset.
  - They respawn after 3 s at their corner (or at the free spawn spot farthest from cops) with a 2 s shield.
- **Win:** most cash at the 2:30 timer (`WANTED_TIME` 9000 ticks); a tie is a draw. There is no last-standing win, and
  sudden death is off. Rounds-to-win applies as usual.

## Scope (same bar as Ka-Bank CTF)

Solo, local, online host/guest, replays, Classic 2D / 3D / DLSS / first person, HUD (stars and `$` per criminal),
sounds, tests, tour and README.

## Where it plugs in

- **`sim.js`:** `MODES`, `newGame` mode `"wanted"` -> `s.wanted = { cash, heat, stars, calm, resp, bags, next }` only
  when on, plus cop slots (`dormant: true`).
  - Classic stays untouched: `determinism.test.mjs` goldens must pass unchanged.
  - Bump `SIM_VERSION` to 3.
  - Host-only in `step`: bags, vault, heat, police spawn/despawn, respawn.
  - Prediction-relevant timers stay inside `movePlayer`.
- **Respawn is a new mechanic** (no mode has it yet). Audit every observer that assumes "dead stays dead within a
  round": `fx.js` (die/ghost), `director.js` (kills, recap, slow-mo on the deciding kill), `sound.js`, `haptics.js`,
  `replay.js` `settle`, renderers' death animations. A respawn must read as a new spawn, not undo a death animation.
- **Participants:** criminals are `cfg.humans`-style participants; cops are extra slots like Survival. `hudEntries`,
  recap, names and scores skip cops. `teamsOf` returns null in this mode. Check that `teamOf` with more than two team
  ids does not break the team HUD or friendly-fire rules.
- **`ai.js`:**
  - Criminal bots grab bags weighed against cop distance, flee when they have 2+ stars, and avoid pickups (lie low)
    at 4+ stars.
  - Cops reuse the Survival hunter, retargeted to the most wanted player.
  - Keep the strict-escape rule. Think staggered (CPU: up to 12 bots).
- **`look.js`:** `MODE_INFO.wanted = { name: "Most Wanted", banner: "MOST WANTED" }`, `modeText`, and a police look
  via `foeLook` (navy, cap, red/blue light; the light alternates on game time and is static with reduce motion).
- **Renderers:**
  - 2D: stars over heads, bags, cops.
  - 3D: pooled cop lights, a star billboard over the most wanted player.
  - First person: cop and bag sprites, stars in the status bar.
- **`sound.js`/`audio.js`:** siren (new recipe, with `SFX_INFO` and `RECIPES` entries) and a busted stinger. Cash
  pickups reuse `pick`.
- **Online and replays:** `s.wanted` travels in snapshots (pattern of `s.bank`); lobby `rules` and `sanitize`; relay
  `RoomRegistry::MODES` (+ test); `replay.js` `cleanOpts`.

## Tests

Heat gain and decay, star thresholds, cop count and targeting, cop despawn, busted cash drop and respawn, vault stash,
timer win and draw, prediction parity for a respawned guest, determinism goldens unchanged, and a bot-only round that
always ends with at least one pickup.

## Phases

1. Sim: respawn, heat, bags and vault, cops. Tests first.
2. AI and balance from bot-only runs: rounds should end on the timer with a spread of cash, and cops should matter.
3. Renderers, HUD, sounds.
4. Online, lobby and replays.
5. Tour (Modes block plus one capture) and README.

## Risks

- Respawn ripple through the observers.
- More than two team ids.
- CPU with up to 12 thinking bots on phones.
- Balance: the police should not wipe a player in a few seconds.
