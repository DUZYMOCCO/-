import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../js/gadgets.mjs';

test('GADGET_DEFS exposes pebble, smoke and suppressor with costs and limits', () => {
  assert.deepEqual(Object.keys(api.GADGET_DEFS), ['pebble', 'smoke', 'suppressor']);
  for (const [key, def] of Object.entries(api.GADGET_DEFS)) assert.equal(def.id, key);

  assert.equal(api.GADGET_DEFS.pebble.cooldown, 2.5);
  assert.equal(api.GADGET_DEFS.pebble.radius, 10);
  assert.equal(api.GADGET_DEFS.smoke.radius, 5.5);
  assert.equal(api.GADGET_DEFS.smoke.duration, 8);
  assert.deepEqual(api.GADGET_DEFS.smoke.cost, { cloth: 1, scrap: 1 });
  assert.equal(api.GADGET_DEFS.suppressor.shots, 18);
  assert.equal(api.GADGET_DEFS.suppressor.noiseRadius, 5);
  assert.equal(api.GADGET_DEFS.suppressor.normalNoiseRadius, 22);
});

test('createGadgetState starts with nothing deployed', () => {
  assert.deepEqual(api.createGadgetState(), { smokes: [], lures: [], suppressorShots: 0, pebbleCd: 0 });
});

test('craftGadget stocks smoke bombs and stacks suppressor durability', () => {
  const state = api.createGadgetState();
  const stock = { cloth: 3, scrap: 5, parts: 4 };

  assert.equal(api.craftGadget(state, stock, 'smoke'), true);
  assert.equal(stock.smokes, 1);
  assert.deepEqual(stock, { cloth: 2, scrap: 4, parts: 4, smokes: 1 });

  assert.equal(api.craftGadget(state, stock, 'suppressor'), true);
  assert.equal(state.suppressorShots, 18);
  assert.deepEqual(stock, { cloth: 2, scrap: 2, parts: 2, smokes: 1 });

  assert.equal(api.craftGadget(state, stock, 'suppressor'), true);
  assert.equal(state.suppressorShots, 36);
  assert.deepEqual(stock, { cloth: 2, scrap: 0, parts: 0, smokes: 1 });

  const before = { ...stock };
  assert.equal(api.craftGadget(state, stock, 'suppressor'), false);
  assert.equal(api.craftGadget(state, stock, 'smoke'), false);
  assert.equal(api.craftGadget(state, stock, 'pebble'), false, '石ころはクラフト不要');
  assert.equal(api.craftGadget(state, stock, 'drone'), false);
  assert.deepEqual(stock, before);
  assert.equal(state.suppressorShots, 36);
});

test('throwPebble lures enemies and respects the 2.5s cooldown', () => {
  const state = api.createGadgetState();
  assert.deepEqual(api.throwPebble(state, 4, -3), { x: 4, z: -3, radius: 10, duration: 5 });
  assert.equal(state.lures.length, 1);
  assert.equal(state.pebbleCd, 2.5);

  assert.equal(api.throwPebble(state, 6, 6), null);
  assert.equal(state.lures.length, 1);

  api.stepGadgets(state, { x: 0, z: 0 }, 2.4);
  assert.ok(state.pebbleCd > 0);
  assert.equal(api.throwPebble(state, 6, 6), null);

  api.stepGadgets(state, { x: 0, z: 0 }, 0.2);
  assert.equal(state.pebbleCd, 0);
  assert.ok(api.throwPebble(state, 6, 6));
  assert.equal(state.lures.length, 2);
});

test('throwPebble rejects non-finite targets', () => {
  const state = api.createGadgetState();
  assert.equal(api.throwPebble(state, NaN, 0), null);
  assert.equal(api.throwPebble(state, 0, Infinity), null);
  assert.equal(state.pebbleCd, 0);
  assert.equal(state.lures.length, 0);
});

test('deploySmoke spends a stocked bomb first, then raw materials', () => {
  const state = api.createGadgetState();
  const empty = { cloth: 0, scrap: 0 };
  assert.equal(api.deploySmoke(state, empty, 0, 0), false);

  const stock = { smokes: 1, cloth: 1, scrap: 1 };
  const stocked = api.deploySmoke(state, stock, 2, 0);
  assert.ok(stocked);
  assert.equal(stocked.source, 'stock');
  assert.equal(stocked.radius, 5.5);
  assert.equal(stock.smokes, 0);
  assert.deepEqual({ cloth: stock.cloth, scrap: stock.scrap }, { cloth: 1, scrap: 1 });

  const crafted = api.deploySmoke(state, stock, -2, 0);
  assert.equal(crafted.source, 'materials');
  assert.deepEqual({ cloth: stock.cloth, scrap: stock.scrap }, { cloth: 0, scrap: 0 });
  assert.equal(state.smokes.length, 2);

  assert.equal(api.deploySmoke(state, stock, 0, 0), false);
  assert.equal(api.deploySmoke(state, { smokes: 5 }, NaN, 0), false);
  assert.equal(state.smokes.length, 2);
});

test('smoke hides the player for 8 seconds and then clears', () => {
  const state = api.createGadgetState();
  api.deploySmoke(state, { smokes: 1 }, 5, 0);

  assert.equal(api.stepGadgets(state, { x: 5.4, z: 0 }, 0.1).inSmoke, true);
  assert.equal(api.stepGadgets(state, { x: 11, z: 0 }, 0.1).inSmoke, false);

  const lingering = api.stepGadgets(state, { x: 5, z: 0 }, 7.5);
  assert.equal(lingering.inSmoke, true);
  assert.equal(state.smokes.length, 1);

  const gone = api.stepGadgets(state, { x: 5, z: 0 }, 0.6);
  assert.equal(gone.inSmoke, false);
  assert.equal(state.smokes.length, 0);
});

test('stepGadgets expires lures and reports the closest live one', () => {
  const state = api.createGadgetState();
  api.throwPebble(state, 3, 0);
  api.stepGadgets(state, { x: 0, z: 0 }, 3);
  api.throwPebble(state, 20, 0); // CD 明け後の2投目

  const both = api.stepGadgets(state, { x: 15, z: 0 }, 0.1);
  assert.deepEqual(both.activeLure, { x: 20, z: 0, radius: 10 });

  // 3秒地点の誘引は5秒で消える
  const expired = api.stepGadgets(state, { x: 0, z: 0 }, 2);
  assert.equal(state.lures.length, 1);
  assert.deepEqual(expired.activeLure, { x: 20, z: 0, radius: 10 });

  const cleared = api.stepGadgets(state, { x: 0, z: 0 }, 5);
  assert.equal(cleared.activeLure, null);
  assert.equal(state.lures.length, 0);
});

test('consumeSuppressorShot quiets gunfire until the 18 shots run out', () => {
  const state = api.createGadgetState();
  assert.deepEqual(api.consumeSuppressorShot(state), { suppressed: false, noiseRadius: 22 });

  api.craftGadget(state, { scrap: 2, parts: 2 }, 'suppressor');
  let suppressed = 0;
  for (let i = 0; i < api.GADGET_DEFS.suppressor.shots; i++) {
    const shot = api.consumeSuppressorShot(state);
    assert.deepEqual(shot, { suppressed: true, noiseRadius: 5 });
    suppressed++;
  }
  assert.equal(suppressed, 18);
  assert.equal(state.suppressorShots, 0);
  assert.deepEqual(api.consumeSuppressorShot(state), { suppressed: false, noiseRadius: 22 });
});
