import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOMS,
  ROOM_IDS,
  TOTAL_KEYS,
  DIFFICULTIES,
  createRng,
  SchoolHorrorGame,
} from '../js/engine.js';

function stepFor(game, seconds, dt = 0.05) {
  let t = 0;
  while (t < seconds) {
    game.step(dt);
    t += dt;
  }
}

test('room graph is fully connected and bidirectional', () => {
  assert.equal(ROOM_IDS.length, 8);
  for (const id of ROOM_IDS) {
    for (const ex of ROOMS[id].exits) {
      assert.ok(ROOMS[ex.to], `missing target room ${ex.to} from ${id}`);
      const back = ROOMS[ex.to].exits.some((e) => e.to === id);
      assert.ok(back, `edge ${id} -> ${ex.to} must be bidirectional`);
    }
  }
  const seen = new Set(['entrance']);
  const q = ['entrance'];
  while (q.length) {
    const cur = q.shift();
    for (const ex of ROOMS[cur].exits) {
      if (!seen.has(ex.to)) {
        seen.add(ex.to);
        q.push(ex.to);
      }
    }
  }
  assert.equal(seen.size, ROOM_IDS.length, 'all rooms must be reachable from entrance');
});

test('all 3 keys, battery, and secret nametag exist and are collectable', () => {
  const keyRooms = [];
  let batteries = 0;
  let nametags = 0;
  for (const id of ROOM_IDS) {
    for (const hs of ROOMS[id].hotspots) {
      if (hs.kind === 'key') keyRooms.push({ id, hs });
      if (hs.kind === 'battery') batteries++;
      if (hs.kind === 'nametag') nametags++;
    }
  }
  assert.equal(keyRooms.length, TOTAL_KEYS);
  assert.ok(batteries >= 1);
  assert.equal(nametags, 1);

  const game = new SchoolHorrorGame('normal', createRng(1));
  game.start();
  assert.equal(game.moveTo('hall_west'), true);
  assert.equal(game.moveTo('classroom'), true);
  assert.equal(game.inspectHotspot('key_classroom'), true);
  assert.equal(game.keys.size, 1);
  // 取得後は消える
  assert.equal(game.getActiveHotspots().some((h) => h.id === 'key_classroom'), false);
});

test('hiding with light OFF survives passing and increments hideCount', () => {
  const game = new SchoolHorrorGame('normal', createRng(2));
  game.start();
  game.moveTo('hall_west');
  game.stalkerState = 'hunt';
  game.stalkerTimer = 2.0;

  assert.equal(game.toggleHide(), true);
  assert.equal(game.stalkerState, 'passing');
  game.toggleLight(); // 消灯
  assert.equal(game.lightOn, false);

  stepFor(game, DIFFICULTIES.normal.passDuration + 0.3);
  assert.equal(game.phase, 'playing');
  assert.equal(game.stalkerState, 'calm');
  assert.equal(game.hideCount, 1);
});

test('hiding with light ON during passing triggers gameover after grace', () => {
  const game = new SchoolHorrorGame('normal', createRng(3));
  game.start();
  game.moveTo('hall_west');
  game.stalkerState = 'hunt';
  game.stalkerTimer = 2.0;

  game.toggleHide();
  assert.equal(game.lightOn, true);
  stepFor(game, DIFFICULTIES.normal.lightGrace + 0.4);
  assert.equal(game.phase, 'gameover');
  assert.ok(game.gameOverReason.includes('ライト'));
});

test('failing to hide during hunt triggers gameover', () => {
  const game = new SchoolHorrorGame('normal', createRng(4));
  game.start();
  game.moveTo('hall_west');
  game.stalkerState = 'hunt';
  game.stalkerTimer = 0.5;
  stepFor(game, 0.8);
  assert.equal(game.phase, 'gameover');
});

test('exit shutter requires 3 keys and distinguishes normal vs true ending', () => {
  // Normal ending
  const g1 = new SchoolHorrorGame('normal', createRng(5));
  g1.start();
  g1.inspectHotspot('exit_shutter');
  assert.equal(g1.phase, 'playing');

  g1.keys.add('key_1');
  g1.keys.add('key_2');
  g1.keys.add('key_3');
  g1.inspectHotspot('exit_shutter');
  assert.equal(g1.phase, 'clear');
  assert.equal(g1.ending, 'normal');

  // True ending
  const g2 = new SchoolHorrorGame('hard', createRng(6));
  g2.start();
  g2.keys.add('key_1');
  g2.keys.add('key_2');
  g2.keys.add('key_3');
  g2.hasNameTag = true;
  g2.inspectHotspot('exit_shutter');
  assert.equal(g2.phase, 'clear');
  assert.equal(g2.ending, 'true');
});
