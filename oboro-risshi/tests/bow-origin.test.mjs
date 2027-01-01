import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bowArrowDrawOffset } from '../js/ally-motion.js';

test('release starts at the bow, mirrors left, and settles smoothly at chest level', () => {
  assert.deepEqual(bowArrowDrawOffset(0, 1, true, 1, 0), { x: 27, y: -44 });
  assert.deepEqual(bowArrowDrawOffset(0, -1, true, -1, 0), { x: -27, y: -44 });
  const mid = bowArrowDrawOffset(.085, 1, true, 1, 0);
  assert.ok(mid.x > 0 && mid.x < 27 && mid.y > -44 && mid.y < -20);
  assert.deepEqual(bowArrowDrawOffset(.17, 1, true, 1, 0), { x: 0, y: -20 });
  assert.deepEqual(bowArrowDrawOffset(0, 1, false, 1, 0), { x: 27, y: -40 });
});
