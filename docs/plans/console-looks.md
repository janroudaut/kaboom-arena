# Console-era looks (plan)

Two more graphics modes next to Classic / 3D / DLSS 6 / Bomberstein 3D, over the same game state (solo, local, story,
host, guest, replays). Pure render: no sim change, no `SIM_VERSION` bump. Era parody, labels "Fony PS2" and "PS3" (subtitle "Pain Station") by request; no logo, controller glyphs, console
fonts, real boot sound or start-up screen copy; text-only nods with a "Parody. Not affiliated with Sony." line, like
DLSS 6. Each look has its own short original boot splash (once per session, after a click).

## "Fony PS2" (early-2000s 3D, third person; gfx key `ps2`)

- Chase camera behind the first human (smoothed, turns with the walk direction), shoulder height, short draw distance.
  Reuses `fpsinput.js` so controls are relative to the camera like first person (left/right turn, up/down walk,
  strafe keys); P2 in local keeps classic controls.
- Look: render at 320x240-ish then upscale nearest; vertex snapping (onBeforeCompile, snap clip-space to the low-res
  grid), affine texture warp, 15-bit colour + ordered dither, distance fog hiding the far walls, no shadows,
  low-poly players (reuse the 3D meshes with flat shading).
- Gags (on game time, gated by reduce motion like DLSS): "Memory card slot 1: Kaboom saved" toast after a win,
  a polygon that pops in late, a loading-screen tip between rounds.

## "PS3 (Pain Station)" (late-2000s parody, its own button; gfx key `ps3`)

- Same chase camera; brown-green colour grade, bloom far too strong, depth of field on everything but the player,
  motion-blur smear, film grain, a "cinematic" letterbox in the intro freeze, quick-time prompt gag ("Press [Bomb] to
  pay respects") on a death, an overlay for a "trophy" unlocked (text only).
- Desktop-only heavy passes, governor like DLSS 6 (drop DOF, then blur, then bloom).

## Where it plugs in

- `main.js` `GFX` allow-list + `#gfx` buttons (the group becomes 2 rows on phones), input transform as first person.
- New `renderretro.js` wrapping `render3d.js` (camera + passes) rather than a third renderer; post passes in
  `retrofx.js` (pure numbers tested: dither matrix, snap grid, grade curve, governor).
- `sw.js` FILES + cache bump; help lines; tour "Looks" figure for each; README.
- Log stats count `/game/render3d.js` loads; the new file loads it too, so it shows as 3D unless the hetzner-server session adds a path.

## Risks

- Chase camera readability in a tight maze (walls hide bombs): camera pitch high enough, walls near the camera
  faded.
- Phone CPU: low internal resolution helps Fony PS2; the PS3 heavy passes are desktop-only.
