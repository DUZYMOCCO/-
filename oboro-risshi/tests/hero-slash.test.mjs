import test from 'node:test';
import assert from 'node:assert/strict';
import { heroSlashCell, SLASH_CONTACT, SLASH_DURATION } from '../js/slash-timing.js?v=8';
import { BattleWorld } from '../js/world.js?v=8';
import { STAGES } from '../js/data.js?v=13';
import { createInitialSave } from '../js/rules.js?v=6';

test('shared timeline renders anticipation, contact, follow-through and guard', () => {
  assert.deepEqual([SLASH_DURATION, .161, SLASH_CONTACT, .12, .1, .05, 0].map(heroSlashCell), [0, 0, 1, 1, 2, 3, -1]);
});

function readyWorld() {
  const world = new BattleWorld(STAGES[0], createInitialSave());
  world.state = 'playing';
  world.enemies = [];
  world.rifts = [];
  return world;
}

test('input starts pose, contact steps once and creates impact at reserved facing', () => {
  const w = readyWorld();
  const p = w.player;
  assert.equal(w.triggerSlash(), true);
  assert.equal(w.triggerSlash(), false);
  w.updatePlayer(.03);
  assert.equal(w.slashes.length, 0);
  assert.equal(p.comboStep, 0);
  w.input.my = -1;
  w.updatePlayer(.031);
  assert.equal(w.slashes.length, 1);
  assert.equal(w.slashes[0].angle, p.slashAngle);
  assert.equal(p.comboStep, 1);
  w.updatePlayer(.04);
  assert.equal(w.slashes.length, 1);
});

test('dash and battle end cancel wind-up without a late strike', () => {
  const w = readyWorld();
  w.triggerSlash();
  assert.equal(w.triggerDash(), true);
  w.updatePlayer(.08);
  assert.equal(w.slashes.length, 0);
  assert.equal(w.player.comboStep, 0);
  assert.equal(w.triggerSlash(), false);
  const ended = readyWorld();
  ended.triggerSlash();
  ended.finishBattle(false);
  ended.update(.05);
  ended.update(.05);
  assert.equal(ended.player.pendingSlash, null);
  assert.equal(ended.slashes.length, 0);
});
