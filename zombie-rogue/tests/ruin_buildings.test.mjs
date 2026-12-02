import test from 'node:test';
import assert from 'node:assert/strict';
import { collideCircle, groundHeight } from '../../zombie-tps/js/rules.js';
import { RUIN_KINDS, RUIN_SITES, buildRuin, buildAllRuins } from '../js/ruin_buildings.mjs';
import { FRONTIER } from '../js/frontier_map.mjs';

const inside = (b, x, z, r = 0) => x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ;
const solids = (ruin, y) => ruin.boxes.filter((b) => b.collide && b.minY < y + 1.7 && b.maxY > y + 0.05);

function blocked(ruin, x, z, y, r = 0.45) {
  for (const b of ruin.boxes) {
    if (!b.collide) continue;
    if (b.maxY <= y + 0.3 || b.minY >= y + 1.7) continue; // 段差・頭上は通れる
    const cx = Math.max(b.minX, Math.min(x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
    if ((x - cx) ** 2 + (z - cz) ** 2 < r * r) return b;
  }
  return null;
}

function floorAt(ruin, x, z, from) {
  let best = 0;
  for (const b of ruin.boxes) {
    if (!b.collide) continue;
    if (!inside(b, x, z, -0.2)) continue;
    if (b.maxY <= from + 0.3 && b.maxY > best) best = b.maxY;
  }
  return best;
}

test('four ruin kinds exist and each is a hollow building', () => {
  assert.deepEqual(RUIN_KINDS, ['office', 'store', 'apartment', 'warehouse']);
  for (const kind of RUIN_KINDS) {
    const ruin = buildRuin(kind, { x: 0, z: 0 });
    assert.ok(ruin.boxes.length > 60, kind);
    assert.ok(ruin.stats.colliders > 20);
    assert.ok(ruin.entrance.width >= 2.4, `${kind} entrance`);
    // 中央に中空の空間があり、外壁が四方にある
    const probe = { x: ruin.x, z: ruin.z - 1.5 };
    assert.equal(blocked(ruin, probe.x, probe.z, 0), null, `${kind} interior`);
    const shell = ruin.boxes.filter((b) => b.collide && b.maxY > 2.8);
    assert.ok(shell.some((b) => b.minZ <= ruin.z - ruin.d / 2 + 0.5), `${kind} back wall`);
    assert.ok(shell.some((b) => b.minX <= ruin.x - ruin.w / 2 + 0.5), `${kind} left wall`);
    assert.ok(shell.some((b) => b.maxX >= ruin.x + ruin.w / 2 - 0.5), `${kind} right wall`);
  }
});

test('the entrance is walkable from outside to the interior, with 3.4m+ headroom', () => {
  for (const kind of RUIN_KINDS) {
    const ruin = buildRuin(kind, { x: 0, z: 0 });
    const { x, z } = ruin.entrance;
    for (let dz = 2.6; dz >= -2.4; dz -= 0.4) {
      assert.equal(blocked(ruin, x, z + dz, 0), null, `${kind} entrance blocked at ${dz}`);
    }
    const low = ruin.boxes.filter((b) => b.collide && inside(b, x, z, -1.0) && b.minY < 2.0 && b.maxY > 3.4);
    assert.deepEqual(low, [], `${kind} headroom`);
  }
});

test('stairs climb to the next floor with <=0.3m steps', () => {
  for (const kind of RUIN_KINDS) {
    const ruin = buildRuin(kind, { x: 0, z: 0 });
    const steps = ruin.boxes.filter((b) => b.collide && b.walk && b.minY === 0 && b.maxY > 0.4 && b.maxY < ruin.height - 0.3)
      .sort((a, b) => a.maxY - b.maxY);
    assert.ok(steps.length >= 8, `${kind} steps ${steps.length}`);
    const tops = [...new Set(steps.map((b) => +b.maxY.toFixed(3)))].sort((a, b) => a - b);
    for (let i = 1; i < tops.length; i++) assert.ok(tops[i] - tops[i - 1] <= 0.31, `${kind} rise ${tops[i] - tops[i - 1]}`);
    assert.ok(tops[tops.length - 1] >= 2.4, `${kind} reaches an upper floor`);
  }
});

test('every staircase has an unblocked approach and can be walked up smoothly', () => {
  const routes = [
    { kind: 'office', x: -5.5, zStart: -4.2, zEnd: 4.3, yStart: 0, minTop: 3.5 },
    { kind: 'office', x: 2.5, zStart: -4.2, zEnd: 4.3, yStart: 3.75, minTop: 7.2 },
    { kind: 'store', x: 6.85, zStart: -5.0, zEnd: 3.6, yStart: 0, minTop: 3.6 },
    { kind: 'apartment', x: 4.4, zStart: -4.0, zEnd: 4.1, yStart: 0, minTop: 3.4 },
    { kind: 'warehouse', x: 6.4, zStart: 4.2, zEnd: -2.4, yStart: 0, minTop: 2.5 },
  ];
  const rPlayer = 0.4;
  for (const r of routes) {
    const ruin = buildRuin(r.kind, { x: 0, z: 0 });
    const col = ruin.boxes.filter((b) => b.collide);
    let x = r.x, z = r.zStart, y = r.yStart;
    const dir = Math.sign(r.zEnd - r.zStart);
    for (let i = 0; i < 60; i++) {
      const nextZ = z + dir * 0.2;
      const c = collideCircle(x, nextZ, rPlayer, y, col, 0.3);
      x = c.x;
      z = c.z;
      y = Math.max(r.yStart, groundHeight(x, z, rPlayer, y, col, 0.3));
      if ((dir > 0 && z >= r.zEnd) || (dir < 0 && z <= r.zEnd)) break;
    }
    assert.ok(y >= r.minTop, `${r.kind} stair only reached y=${y.toFixed(2)} at z=${z.toFixed(2)} (expected >=${r.minTop})`);
  }
});

test('loot points sit on real floors inside the building, including upstairs', () => {
  for (const kind of RUIN_KINDS) {
    const ruin = buildRuin(kind, { x: 0, z: 0 });
    assert.ok(ruin.loot.length >= 2, kind);
    let upper = false;
    for (const p of ruin.loot) {
      assert.ok(Math.abs(p.x - ruin.x) <= ruin.w / 2 && Math.abs(p.z - ruin.z) <= ruin.d / 2, `${kind} ${p.id} inside`);
      const floor = floorAt(ruin, p.x, p.z, p.y + 0.05);
      assert.ok(Math.abs(floor - p.y) < 0.31, `${kind} ${p.id} floor ${floor} vs ${p.y}`);
      assert.equal(blocked(ruin, p.x, p.z, p.y), null, `${kind} ${p.id} reachable`);
      if (p.y > 0.5) upper = true;
    }
    assert.ok(upper, `${kind} has an upstairs reward`);
  }
});

test('ruins are deterministic and stay inside the render budget', () => {
  for (const kind of RUIN_KINDS) {
    const a = buildRuin(kind, { x: 10, z: -4 });
    const b = buildRuin(kind, { x: 10, z: -4 });
    assert.deepEqual(a, b);
    assert.ok(a.boxes.length <= 260, `${kind} parts ${a.boxes.length}`);
    assert.ok(a.boxes.filter((x) => x.collide).length <= 180);
    for (const box of a.boxes) {
      for (const v of [box.minX, box.maxX, box.minY, box.maxY, box.minZ, box.maxZ]) assert.ok(Number.isFinite(v));
      assert.ok(box.maxX > box.minX && box.maxY > box.minY && box.maxZ > box.minZ, `${kind} degenerate box`);
    }
  }
});

test('the four ruins are spread across the frontier, clear of landmarks', () => {
  const all = buildAllRuins();
  assert.equal(all.length, 4);
  const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) assert.ok(d(all[i], all[j]) >= 40, `${all[i].id}/${all[j].id}`);
    for (const m of FRONTIER.landmarks) assert.ok(d(all[i], m) >= 34, `${all[i].id}/${m.id}`);
    assert.ok(Math.abs(all[i].x) + all[i].w / 2 <= FRONTIER.half - 6);
    assert.ok(Math.abs(all[i].z) + all[i].d / 2 <= FRONTIER.half - 6);
  }
  assert.deepEqual(RUIN_SITES.map((s) => s.kind), RUIN_KINDS);
});
