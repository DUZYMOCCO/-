import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOMS,
  ROOM_IDS,
  TOTAL_KEYS,
  DIFFICULTIES,
  isRoomCleared,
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

test('room graph is fully connected, bidirectional, and compass-consistent', () => {
  assert.equal(ROOM_IDS.length, 8);
  for (const id of ROOM_IDS) {
    const a = ROOMS[id].grid;
    for (const ex of ROOMS[id].exits) {
      assert.ok(ROOMS[ex.to], `missing target room ${ex.to} from ${id}`);
      const back = ROOMS[ex.to].exits.some((e) => e.to === id);
      assert.ok(back, `edge ${id} -> ${ex.to} must be bidirectional`);

      const b = ROOMS[ex.to].grid;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const expectedDir = dy === -1 ? '↑' : dy === 1 ? '↓' : dx === -1 ? '←' : '→';
      assert.equal(ex.dir, expectedDir, `${id} -> ${ex.to} arrow ${ex.dir} should be ${expectedDir}`);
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

test('all 3 keys, wide bulb, and secret nametag exist and are collectable', () => {
  const keyRooms = [];
  let bulbs = 0;
  let nametags = 0;
  for (const id of ROOM_IDS) {
    for (const hs of ROOMS[id].hotspots) {
      if (hs.kind === 'key') keyRooms.push({ id, hs });
      if (hs.kind === 'bulb') bulbs++;
      if (hs.kind === 'nametag') nametags++;
    }
  }
  assert.equal(keyRooms.length, TOTAL_KEYS);
  assert.equal(bulbs, 1);
  assert.equal(nametags, 1);

  const game = new SchoolHorrorGame('normal', createRng(1));
  game.start();
  assert.equal(game.moveTo('hall_west'), true);
  assert.equal(game.moveTo('classroom'), true);
  assert.equal(isRoomCleared('classroom', game), false);
  assert.equal(game.inspectHotspot('key_classroom'), true);
  assert.equal(game.keys.size, 1);
  assert.equal(isRoomCleared('classroom', game), true);
  assert.equal(game.getActiveHotspots().some((h) => h.id === 'key_classroom'), false);

  // 保健室の強化電球で wideBeam が有効化される
  assert.equal(game.moveTo('hall_west'), true);
  assert.equal(game.moveTo('infirmary'), true);
  assert.equal(game.inspectHotspot('bulb_infirmary'), true);
  assert.equal(game.wideBeam, true);
});

test('moveTo clears stale notices from previous room', () => {
  const game = new SchoolHorrorGame('normal', createRng(9));
  game.start();
  game.moveTo('hall_west');
  game.moveTo('classroom');
  game.inspectHotspot('key_classroom');
  assert.ok(game.notice && game.notice.text.includes('カギ'));
  game.moveTo('hall_west');
  assert.equal(game.notice, null);
});

test('setPaused freezes elapsed time and stalker progression', () => {
  const game = new SchoolHorrorGame('normal', createRng(10));
  game.start();
  game.moveTo('hall_west');
  game.stalkerState = 'hunt';
  game.stalkerTimer = 2.0;
  game.stalkerMaxTimer = 2.0;

  game.setPaused(true);
  stepFor(game, 5.0);
  assert.equal(game.elapsedSec, 0);
  assert.equal(game.stalkerTimer, 2.0);
  assert.equal(game.phase, 'playing');

  game.setPaused(false);
  stepFor(game, 0.5);
  assert.ok(game.elapsedSec > 0);
  assert.ok(game.stalkerTimer < 2.0);
});

test('stalker banner transitions cleanly through near, hunt, light_warn, passing, and safe', () => {
  const game = new SchoolHorrorGame('normal', createRng(2));
  game.start();
  game.moveTo('hall_west');
  assert.equal(game.getStalkerBanner(), null);

  game.stalkerState = 'near';
  game.stalkerTimer = DIFFICULTIES.normal.nearDuration;
  game.stalkerMaxTimer = DIFFICULTIES.normal.nearDuration;
  assert.equal(game.getStalkerBanner().level, 'near');

  game.stalkerState = 'hunt';
  game.stalkerTimer = DIFFICULTIES.normal.huntDuration;
  game.stalkerMaxTimer = DIFFICULTIES.normal.huntDuration;
  assert.equal(game.getStalkerBanner().level, 'hunt');

  assert.equal(game.toggleHide(), true);
  assert.equal(game.stalkerState, 'passing');
  assert.equal(game.getStalkerBanner().level, 'light_warn');
  // 通過中は外に出られない
  assert.equal(game.toggleHide(), false);
  assert.equal(game.hiding, true);

  game.toggleLight();
  assert.equal(game.getStalkerBanner().level, 'passing');

  stepFor(game, DIFFICULTIES.normal.passDuration + 0.3);
  assert.equal(game.phase, 'playing');
  assert.equal(game.stalkerState, 'calm');
  assert.equal(game.hideCount, 1);
  assert.equal(game.getStalkerBanner().level, 'safe');

  // 安全になったら外に出られる
  assert.equal(game.toggleHide(), false);
  assert.equal(game.hiding, false);
});

test('hiding with light ON during passing triggers gameover after grace', () => {
  const game = new SchoolHorrorGame('normal', createRng(3));
  game.start();
  game.moveTo('hall_west');
  game.stalkerState = 'hunt';
  game.stalkerTimer = 2.0;
  game.stalkerMaxTimer = 2.0;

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
  game.stalkerMaxTimer = 4.2;
  stepFor(game, 0.8);
  assert.equal(game.phase, 'gameover');
});

test('exit shutter requires 3 keys and distinguishes normal vs true ending', () => {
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
