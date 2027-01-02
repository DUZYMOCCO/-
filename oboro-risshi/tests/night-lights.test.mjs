import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { collectLights, sampleLights, NIGHTS, hangingLamp, spiritHeight } from '../js/night-lights.js?v=8';
import { STAGES } from '../js/data.js?v=13';

function scene(theme = 'daylight') {
  return {
    stage: STAGES.find(s => s.theme === theme), time: 0, camX: 1300, camY: 850,
    player: { x: 1300, y: 850 }, pillars: [], allies: [], enemies: [], rifts: [],
    ambient: [], projectiles: [], barriers: [],
  };
}
const collect = w => collectLights(w, 400, 500);

test('lighting is opt-in for day stages and shared by all three night stages', () => {
  for (const stage of STAGES) {
    const w = scene(stage.theme);
    assert.equal(Boolean(NIGHTS[stage.theme]), stage.id >= 3);
    assert.equal(collect(w).length > 0, stage.id >= 3);
  }
  const self = {};
  runInNewContext(readFileSync(new URL('../sw-assets.js', import.meta.url), 'utf8'), { self });
  for (const name of ['night-art', 'night-lights']) {
    assert.ok(self.GAME_ASSETS['oboro-risshi'].files.includes('js/' + name + '.js'));
  }
});

test('an unknown object can light any receiver without knowing its sprite or faction', () => {
  const w = scene();
  const emitter = { typeId: 'future', x: 1200, y: 850, facingX: -1,
    light: { color: '#56ffaa', radius: 200, offsetX: 10, height: 60 } };
  w.enemies.push(emitter);
  const snapshot = structuredClone(emitter);
  const lights = collect(w);
  assert.deepEqual(emitter, snapshot);
  assert.equal(lights[0].x, 1190);
  const near = sampleLights(lights, w.player);
  assert.equal(near.first.color, '#56ffaa');
  assert.ok(near.dx < 0 && near.strength > 0);
  assert.equal(sampleLights(lights, emitter).strength, 0);
  assert.equal(sampleLights(lights, { x: 1390, y: 850 }).a, 0);
  emitter.x = 1400;
  assert.ok(sampleLights(collect(w), w.player).dx > 0);
  emitter.alive = false;
  assert.equal(collect(w).length, 0);
  w.stage = { ...w.stage, lights: [{ x: 1300, y: 850, radius: 100 }] };
  w.lights = [{ x: 1250, y: 850, radius: 100 }];
  w.allies.push({ x: 1300, y: 850, light: { power: 0.1 } });
  assert.equal(collect(w).length, 3);
});

test('paper lantern, wandering flame and spells track their owners and expire', () => {
  const w = scene('hyakki_gate');
  const p = w.stage.pillars.find(o => o.kind === 'torii_post');
  const ghost = { kind: 'hitodama', x: 1110, y: 910, phase: 1 };
  const pr = { kind: 'foxfire', x: 1220, y: 850, life: 1 };
  const barrier = { x: 1120, y: 820, radius: 180, life: 0.5, maxLife: 1 };
  w.pillars.push(p); w.ambient.push(ghost); w.projectiles.push(pr); w.barriers.push(barrier);
  const get = owner => collect(w).find(l => l.owner === owner);
  assert.equal(get(p).x, hangingLamp(p, 0).x);
  assert.equal(get(ghost).height, spiritHeight(ghost));
  const x = get(p).x;
  w.time += 0.6;
  assert.notEqual(get(p).x, x);
  pr.x += 40;
  assert.equal(get(pr).x, pr.x);
  const power = get(barrier).power;
  barrier.life *= 0.5;
  assert.equal(get(barrier).power, power / 2);
  pr.life = barrier.life = 0;
  assert.equal(get(pr), undefined);
  assert.equal(get(barrier), undefined);
});

test('off-screen culling accounts for radius and the light budget retains lanterns', () => {
  const w = scene();
  w.lights = [{ x: 820, y: 850, radius: 100 }, { x: 765, y: 850, radius: 100 }];
  assert.equal(collect(w).length, 1);
  const night = scene('night_temple');
  night.pillars = night.stage.pillars;
  night.enemies = Array.from({ length: 130 }, (_, i) => ({ x: i + 1180, y: 855, light: { power: 2 } }));
  const lights = collect(night);
  assert.equal(lights.length, 32);
  assert.ok(lights.some(l => l.fixture === 'stone'));
});
