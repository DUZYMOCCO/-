import test from 'node:test';
import assert from 'node:assert/strict';
import { heroSlashCell } from '../js/sprites.js?v=7';

test('slash starts on impact, settles in order, and exits at the simulation timer', () => {
  assert.equal(heroSlashCell(0.22), 1);
  assert.deepEqual([.21, .17, .15, .08, .06, .001, 0, -.01].map(heroSlashCell),
    [1, 1, 2, 2, 3, 3, -1, -1]);
});
