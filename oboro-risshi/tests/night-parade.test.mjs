import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { STAGES, ENEMY_TYPES } from '../js/data.js?v=13';
import { BattleWorld } from '../js/world.js?v=51';
import { createInitialSave } from '../js/rules.js?v=44';
import { spriteBank } from '../js/sprites.js?v=32';
import { captureBattleView } from '../js/battle-replay.js?v=36';
import { nightParadeGroups, nightParadeSpirits, MAX_PARADE_SPIRITS, PARADE_ENEMIES } from '../js/yokai-night.js?v=1';

const final = STAGES.at(-1);
const types = groups => groups.flatMap(({ type, count }) => Array(count).fill(type));
const battle = (stage = final) => new BattleWorld(stage, createInitialSave('soldier'));

test('only final-night gaki slots are swapped; wave totals, budget, and bosses are invariant', () => {
  for (const stage of STAGES) stage.waves.forEach((wave, i) => {
    const authored = wave.spawns;
    const actual = nightParadeGroups(stage, i, authored);
    if (stage !== final) {
      assert.equal(actual, authored);
      return;
    }
    const base = types(authored), updated = types(actual);
    assert.equal(updated.length, base.length);
    assert.ok(updated.includes('karakasa') && updated.includes('kappa'));
    const withoutSmall = (list) => list.filter(id => !['gaki','kappa','karakasa'].includes(id));
    assert.deepEqual(withoutSmall(updated), withoutSmall(base));
    for (const key of ['hp', 'atk', 'maxWard', 'merit']) {
      const total = list => list.reduce((t, kind) => t + (ENEMY_TYPES[kind] || PARADE_ENEMIES[kind])[key], 0);
      assert.equal(total(updated), total(base), key);
    }
  });
});

test('normal start of final battle places the six different hostile types without adding to battle count', () => {
  const w = battle();
  w.startPlaying();
  assert.equal(w.enemies.length, 82);
  assert.deepEqual(new Set(w.enemies.map(e => e.typeId)), new Set(['gaki','karakasa','kappa','kitsune','ghost_samurai','oni_minor']));
  assert.ok(w.enemies.every(e => e.isYokai));
  assert.equal(battle(STAGES[0]).spawnEnemy('kappa', 500, 500), null);
  assert.equal(battle(STAGES[1]).spawnEnemy('karakasa', 500, 500), null);
});

test('neutral ghost-fire stream has its own cap, no collision, rewards or save fields, and freezes when paused', () => {
  const soft = nightParadeSpirits(5);
  assert.equal(soft.length, MAX_PARADE_SPIRITS);
  assert.ok(soft[0].x > nightParadeSpirits(6)[0].x);
  assert.equal(nightParadeSpirits(30).length, 0);
  for (let t = 0; t < 30; t += .13) assert.ok(nightParadeSpirits(t).length <= MAX_PARADE_SPIRITS);
  const w = battle();
  w.enemies = [];
  w.spawnQueue = [];
  w.waveIndex = final.waves.length - 1;
  w.state = 'playing';
  w.paradeTime = 5;
  w.togglePause();
  const before = JSON.stringify(w.save);
  w.update(.05);
  assert.equal(w.paradeTime, 5);
  assert.equal(w.getRemainingEnemies(), 0);
  assert.ok(!w.enemies.some(e => e.typeId === 'onibi'));
  assert.equal(captureBattleView(w).paradeTime, 5);
  w.togglePause();
  for (let i = 0; i < 20; i++) w.update(.05);
  assert.equal(w.state, 'victory'); // passersby must not hold up the last wave
  assert.equal(w.yokaiKills, 0);
  assert.equal(JSON.stringify(w.save), before);
});

function prepare(kind) {
  const w = battle();
  w.state = 'playing';
  w.allies = [];
  w.enemies = [];
  const p = w.player;
  const enemy = w.spawnEnemy(kind, p.x + 20, p.y);
  assert.ok(enemy);
  enemy.atkTimer = 0;
  return {w,p,enemy};
}

test('umbrella and kappa announce different timings, strike once, and leave no wandering hit on a miss', () => {
  const a = prepare('karakasa'), b = prepare('kappa');
  for (const {w,p,enemy} of [a,b]) {
    const before = p.hp;
    w.updateEnemies(.01, new Map());
    assert.equal(p.hp, before);
    assert.ok(enemy.paradeAttack);
    const snap = captureBattleView(w).enemies[0];
    assert.notEqual(snap.paradeAttack, enemy.paradeAttack);
    assert.deepEqual(snap.paradeAttack, enemy.paradeAttack);
  }
  assert.ok(a.enemy.paradeAttack.duration > b.enemy.paradeAttack.duration);
  a.p.x -= 70;
  const hp = a.p.hp, bHp = b.p.hp;
  for (let i = 0; i < 13; i++) {
    a.w.updateEnemies(.05, new Map());
    b.w.updateEnemies(.05, new Map());
  }
  assert.equal(a.p.hp, hp);
  assert.ok(b.p.hp < bHp);
  assert.equal(a.enemy.paradeAttack, null);
  assert.equal(b.enemy.paradeAttack, null);
  assert.equal(b.p.hp, bHp - Math.round(b.enemy.atk * .5));
});

test('spirit-ward break and disruption cancel a pending strike', () => {
  for (const field of ['brokenTimer', 'disruptedTimer']) {
    const {w,p,enemy} = prepare('karakasa');
    w.updateEnemies(.01, new Map());
    enemy[field] = .55;
    const hp = p.hp;
    for (let i = 0; i < 12; i++) w.updateEnemies(.05, new Map());
    assert.equal(p.hp, hp);
    assert.equal(enemy.paradeAttack, null);
  }
});

test('night art carries separate atlased silhouette assets and caches offline', () => {
  const sandbox = { self: {} };
  runInNewContext(readFileSync(new URL('../sw-assets.js', import.meta.url), 'utf8'), sandbox);
  const meta = sandbox.self.GAME_ASSETS['oboro-risshi'];
  for (const name of ['karakasa','kappa','onibi','kitsune_spirit','spider_fiend']) {
    const asset = 'assets/sprites/yokai_' + name + '.webp';
    assert.ok(meta.files.includes(asset), asset);
    const webp = readFileSync(new URL('../' + asset, import.meta.url));
    assert.equal(webp.subarray(8, 12).toString(), 'WEBP');
  }
  for (const name of ['karakasa','kappa']) assert.equal(spriteBank.keyForEnemy({typeId:name}), 'yokai_' + name);
  assert.ok(meta.files.includes('js/yokai-night.js'));
});
