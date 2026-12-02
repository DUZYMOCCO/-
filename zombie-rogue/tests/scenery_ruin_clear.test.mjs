import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeRng, buildReservedRects, isInReservedRect, scatterFrontierMeadows,
} from '../js/scenery_flora.mjs';
import { generateOvergrownCity } from '../js/env_overgrown.mjs';

const SAMPLE_HOUSES = [
  { x: -18, z: 14, w: 7.2, d: 7.2 },
  { x: 24, z: -20, w: 7.2, d: 7.2 },
  { x: -32, z: -26, w: 7.2, d: 7.2 },
  { x: 12, z: 28, w: 7.2, d: 7.2 },
];

test('frontier meadow scatter places zero grass/flowers inside ruin footprints (+0.5m) or houses', () => {
  const reserved = buildReservedRects({ houses: SAMPLE_HOUSES, includeDefaultRuins: true, margin: 0.5 });
  assert.equal(reserved.length, 4 + SAMPLE_HOUSES.length);

  const parts = scatterFrontierMeadows(makeRng(0x6f10a3), 108, reserved, 240);
  assert.ok(parts.length > 100, 'should still scatter plenty of outdoor meadow parts');
  for (const p of parts) {
    assert.equal(
      isInReservedRect(p.x, p.z, reserved),
      false,
      `flora part (${p.tag}) leaked inside reserved rect at (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`
    );
  }
});

test('generateOvergrownCity excludes moss, flowers, and vines from ruins and house interiors', () => {
  const map = { half: 108, playerStart: { x: 0, z: 0 }, boxes: [], houses: SAMPLE_HOUSES };
  const reserved = buildReservedRects({ houses: SAMPLE_HOUSES, includeDefaultRuins: true, margin: 0.5 });
  const city = generateOvergrownCity(map, 0x123456);

  const flora = city.parts.filter((p) => p.layer === 'moss' || p.layer === 'flowers' || p.layer === 'vines');
  for (const p of flora) {
    assert.equal(
      isInReservedRect(p.x, p.z, reserved),
      false,
      `overgrown ${p.layer} leaked into reserved rect at (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`
    );
  }
});
