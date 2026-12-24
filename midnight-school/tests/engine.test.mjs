import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ROOMS,
  ROOM_IDS,
  TOTAL_KEYS,
  SEARCH_SLOTS,
  DIFFICULTIES,
  GHOST_TYPES,
  buildRunLayout,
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
  assert.equal(seen.size, ROOM_IDS.length);
});

test('buildRunLayout randomizes 3 keys, 1 bulb, and 1 nametag across 5 side rooms', () => {
  assert.equal(SEARCH_SLOTS.length, 5);
  const keySignatures = new Set();

  for (let seed = 1; seed <= 30; seed++) {
    const layout = buildRunLayout(createRng(seed * 733));
    const entries = Object.entries(layout);
    assert.equal(entries.length, 5);
    const keys = entries.filter(([, h]) => h.kind === 'key').map(([r]) => r).sort();
    const bulbs = entries.filter(([, h]) => h.kind === 'bulb');
    const nametags = entries.filter(([, h]) => h.kind === 'nametag');
    assert.equal(keys.length, TOTAL_KEYS);
    assert.equal(bulbs.length, 1);
    assert.equal(nametags.length, 1);
    keySignatures.add(keys.join(','));
  }
  assert.ok(keySignatures.size >= 4, 'key room layouts should vary across seeds');
});

test('isRoomCleared is never true while an uncollected collectible remains in that room', () => {
  const game = new SchoolHorrorGame('normal', createRng(42));
  game.start();

  for (const slot of SEARCH_SLOTS) {
    assert.equal(isRoomCleared(slot.roomId, game), false, `${slot.roomId} must not be cleared before pickup`);
  }

  // 各部屋に移動してスロットを回収すると true になる
  for (const [roomId, item] of Object.entries(game.layout)) {
    game.roomId = roomId;
    assert.equal(isRoomCleared(roomId, game), false);
    assert.equal(game.inspectHotspot(item.id), true);
    assert.equal(isRoomCleared(roomId, game), true, `${roomId} must be cleared after collecting ${item.kind}`);
  }
  assert.equal(game.keys.size, TOTAL_KEYS);
  assert.equal(game.wideBeam, true);
  assert.equal(game.hasNameTag, true);
});

test('moveTo provides doorway transition grace buffer during patrol hunt', () => {
  const game = new SchoolHorrorGame('normal', createRng(7));
  game.start();
  game.moveTo('hall_west');
  game.spawnGhost('patrol');
  game.stalkerState = 'hunt';
  game.stalkerTimer = 0.25;
  game.stalkerMaxTimer = 4.4;

  assert.equal(game.moveTo('classroom'), true);
  assert.ok(game.stalkerTimer >= 2.2, 'must grant fair doorway buffer');
  assert.equal(game.phase, 'playing');
  assert.equal(game.notice, null);
});

test('patrol ghost: hide + light off survives; light on fails; not hiding fails', () => {
  const g1 = new SchoolHorrorGame('normal', createRng(2));
  g1.start();
  g1.moveTo('hall_west');
  g1.spawnGhost('patrol');
  g1.stalkerState = 'hunt';
  g1.stalkerTimer = 2.5;
  g1.stalkerMaxTimer = 4.4;
  assert.equal(g1.toggleHide(), true);
  assert.equal(g1.stalkerState, 'passing');
  assert.equal(g1.toggleHide(), false); // 通過中は出られない
  g1.toggleLight();
  stepFor(g1, DIFFICULTIES.normal.passDuration + 0.3);
  assert.equal(g1.phase, 'playing');
  assert.equal(g1.hideCount, 1);
  assert.equal(g1.getStalkerBanner().level, 'safe');

  const g2 = new SchoolHorrorGame('normal', createRng(3));
  g2.start();
  g2.moveTo('hall_west');
  g2.spawnGhost('patrol');
  g2.stalkerState = 'hunt';
  g2.stalkerTimer = 2.5;
  g2.toggleHide();
  stepFor(g2, DIFFICULTIES.normal.lightGrace + 0.3);
  assert.equal(g2.phase, 'gameover');
  assert.equal(g2.gameOverGhost, 'patrol');
});

test('shadow_glare ghost: shining flashlight banishes it; failing causes gameover', () => {
  assert.ok(GHOST_TYPES.shadow_glare);
  const g1 = new SchoolHorrorGame('normal', createRng(11));
  g1.start();
  g1.moveTo('hall_west');
  g1.spawnGhost('shadow_glare');
  g1.stalkerState = 'hunt';
  g1.stalkerTimer = DIFFICULTIES.normal.shadowHunt;
  g1.stalkerMaxTimer = DIFFICULTIES.normal.shadowHunt;
  g1.updateBeam(g1.ghostX, g1.ghostY);
  stepFor(g1, DIFFICULTIES.normal.shadowBurnTime + 0.3);
  assert.equal(g1.phase, 'playing');
  assert.equal(g1.banishCount, 1);
  assert.equal(g1.getStalkerBanner().level, 'safe');

  const g2 = new SchoolHorrorGame('normal', createRng(12));
  g2.start();
  g2.moveTo('hall_west');
  g2.spawnGhost('shadow_glare');
  g2.stalkerState = 'hunt';
  g2.stalkerTimer = 0.5;
  g2.stalkerMaxTimer = 5.8;
  g2.updateBeam(0.05, 0.05);
  stepFor(g2, 0.8);
  assert.equal(g2.phase, 'gameover');
  assert.equal(g2.gameOverGhost, 'shadow_glare');
});

test('statue_girl ghost: light off and staying still survives; moving or light on fails', () => {
  assert.ok(GHOST_TYPES.statue_girl);
  const g1 = new SchoolHorrorGame('normal', createRng(13));
  g1.start();
  g1.moveTo('hall_west');
  g1.spawnGhost('statue_girl');
  g1.stalkerState = 'hunt';
  g1.stalkerTimer = DIFFICULTIES.normal.girlHunt;
  g1.stalkerMaxTimer = DIFFICULTIES.normal.girlHunt;
  g1.toggleLight(); // 消灯して動かない
  stepFor(g1, DIFFICULTIES.normal.girlHunt + 0.3);
  assert.equal(g1.phase, 'playing');
  assert.equal(g1.getStalkerBanner().level, 'safe');

  // 出現中に部屋を移動すると捕まる
  const g2 = new SchoolHorrorGame('normal', createRng(14));
  g2.start();
  g2.moveTo('hall_west');
  g2.spawnGhost('statue_girl');
  g2.stalkerState = 'hunt';
  g2.stalkerTimer = 2.5;
  g2.toggleLight();
  assert.equal(g2.moveTo('classroom'), false);
  assert.equal(g2.phase, 'gameover');
  assert.equal(g2.gameOverGhost, 'statue_girl');
});

test('setPaused freezes elapsed time and ghost timers; endings distinguish normal vs true', () => {
  const g = new SchoolHorrorGame('normal', createRng(15));
  g.start();
  g.moveTo('hall_west');
  g.spawnGhost('patrol');
  g.stalkerState = 'hunt';
  g.stalkerTimer = 2.0;
  g.setPaused(true);
  stepFor(g, 5.0);
  assert.equal(g.elapsedSec, 0);
  assert.equal(g.stalkerTimer, 2.0);
  g.setPaused(false);

  g.roomId = 'entrance';
  g.keys.add('key_1');
  g.keys.add('key_2');
  g.keys.add('key_3');
  g.inspectHotspot('exit_shutter');
  assert.equal(g.phase, 'clear');
  assert.equal(g.ending, 'normal');

  const gt = new SchoolHorrorGame('hard', createRng(16));
  gt.start();
  gt.keys.add('key_1');
  gt.keys.add('key_2');
  gt.keys.add('key_3');
  gt.hasNameTag = true;
  gt.inspectHotspot('exit_shutter');
  assert.equal(gt.ending, 'true');
});

test('key pickup text uses dynamic count, corridors stay cleared, and ghosts give upfront instructions', () => {
  const g = new SchoolHorrorGame('normal', createRng(21));
  g.start();
  g.moveTo('hall_west');
  assert.equal(isRoomCleared('hall_west', g), true, 'visited corridor must not look uncollected');
  g.moveTo('hall_east');
  assert.equal(isRoomCleared('hall_east', g), true);

  // カギを3つ拾った順で 1/3, 2/3, 3/3 と表示される
  const keyRooms = Object.entries(g.layout).filter(([, h]) => h.kind === 'key');
  const firstRoom = keyRooms[0];
  g.roomId = firstRoom[0];
  g.inspectHotspot(firstRoom[1].id);
  assert.ok(g.notice.text.includes('1/3'));
  assert.ok(!g.notice.text.includes('（1）'));

  // 部屋移動で notice と safeNoticeTimer の両方が消える
  g.safeNoticeTimer = 2.0;
  g.roomId = 'hall_west';
  g.moveTo('hall_east');
  assert.equal(g.notice, null);
  assert.equal(g.safeNoticeTimer, 0);

  // 3種とも初動(near)バナーに対処法が明示される
  g.spawnGhost('patrol');
  assert.ok(g.getStalkerBanner().text.includes('消灯'));

  g.spawnGhost('statue_girl');
  assert.ok(g.getStalkerBanner().text.includes('消灯'));
  assert.ok(g.getStalkerBanner().text.includes('動くな'));

  for (let s = 1; s <= 15; s++) {
    const gs = new SchoolHorrorGame('normal', createRng(s * 97));
    gs.start();
    gs.spawnGhost('shadow_glare');
    assert.ok(Math.abs(gs.ghostX - 0.5) >= 0.16, `shadow_glare ghostX=${gs.ghostX} too close to center`);
    assert.ok(gs.getStalkerBanner().text.includes('ライト'));
  }
});

test('entrance is always a safe zone even with all 3 keys and calms patrol hunt on entry', () => {
  const g = new SchoolHorrorGame('hard', createRng(31));
  g.start();
  g.keys.add('key_1');
  g.keys.add('key_2');
  g.keys.add('key_3');
  g.threatMeter = 120;
  stepFor(g, 2.0);
  assert.equal(g.stalkerState, 'calm', 'entrance must not spawn ghosts even after 3 keys');
  assert.equal(g.encounterCount, 0);

  // 廊下で見回りの追跡中になっても、昇降口に入れば振り切れる
  g.moveTo('hall_west');
  g.spawnGhost('patrol');
  g.stalkerState = 'hunt';
  g.stalkerTimer = 1.2;
  assert.equal(g.moveTo('entrance'), true);
  assert.equal(g.stalkerState, 'calm');
  assert.equal(g.stalkerTimer, 0);
  assert.equal(g.threatMeter, 40);

  // 回収済み部屋に入ると「アイテム回収済み（✓）」と表示される
  const firstEntry = Object.entries(g.layout)[0];
  g.roomId = firstEntry[0];
  g.inspectHotspot(firstEntry[1].id);
  const backExit = ROOMS[firstEntry[0]].exits[0].to;
  g.moveTo(backExit);
  g.moveTo(firstEntry[0]);
  assert.equal(g.notice.text, 'アイテム回収済み（✓）');
});
