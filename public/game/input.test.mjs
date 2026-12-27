import test from "node:test";
import assert from "node:assert/strict";
import { clearBombs, createInput, pads, sources } from "./input.js";

test("reusing a disconnected pad index starts fresh while a held pad stays latched", (t) => {
  const down = { pressed: true };
  const right = (index) => ({ index, connected: true, axes: [1, 0], buttons: { 0: down, 2: down, 9: down } });
  const live = [right(0), right(1)];
  const el = { addEventListener() {} };
  const stub = (key, value) => {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => old ? Object.defineProperty(globalThis, key, old) : delete globalThis[key]);
  };
  stub("addEventListener", el.addEventListener);
  stub("navigator", { getGamepads: () => live });
  pads.act = true;
  t.after(() => { pads.act = false; delete sources.pad0; delete sources.pad1; });

  const presses = [];
  let pauses = 0;
  const { poll } = createInput(el, el, el, (name) => presses.push(name), () => {}, () => pauses++);
  const fresh = { dx: 1, dy: 0, bomb: true, act: true };
  const held = { dx: 1, dy: 0, bomb: false, act: false };
  poll();
  assert.deepEqual(sources.pad0, fresh);
  clearBombs();
  live[0] = null;
  poll();
  assert.equal(sources.pad0, undefined);
  live[0] = right(0);
  poll();
  assert.deepEqual(sources.pad0, fresh);
  assert.deepEqual(sources.pad1, held);
  clearBombs();
  poll();
  assert.deepEqual(sources.pad0, held);
  assert.deepEqual(presses, ["pad0", "pad1", "pad0"]);
  assert.equal(pauses, 3);
});
