import test from 'node:test';
import assert from 'node:assert/strict';
import { mapBuilder } from '../../zombie-tps/js/map.js';
import { collideCircle } from '../../zombie-tps/js/rules.js';
import { FRONTIER, buildFrontierMap, buildFrontierMapAt } from '../js/frontier_map.mjs';
import { planRoadProps, ROAD_PROP_KINDS } from '../js/road_props.mjs';

function segments(route) {
  const { points, closed } = route;
  return points.slice(0, closed ? points.length : -1)
    .map((p, i) => [p, points[(i + 1) % points.length]]);
}

function intersects([[ax, az], [bx, bz]], [[cx, cz], [dx, dz]]) {
  const ux = bx - ax, uz = bz - az, vx = dx - cx, vz = dz - cz;
  const det = ux * vz - uz * vx;
  if (!det) return false;
  const t = ((cx - ax) * vz - (cz - az) * vx) / det;
  const s = ((cx - ax) * uz - (cz - az) * ux) / det;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1;
}

function segmentDistance(x, z, [[ax, az], [bx, bz]]) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

for (const half of [320, 600, 1000]) {
  test(`h=${half}: three 10m highways connect the ring and all four approaches`, () => {
    const map = half === FRONTIER.half ? buildFrontierMap(mapBuilder) : buildFrontierMapAt(mapBuilder, half);
    const { highways } = map;
    assert.ok(highways?.length >= 3);
    if (half === FRONTIER.half) assert.deepEqual(FRONTIER.highways, highways);
    const ring = highways.find((h) => h.closed);
    const ew = highways.find((h) => !h.closed && h.points[0][0] === 18 - half && h.points.at(-1)[0] === half - 18);
    const ns = highways.find((h) => !h.closed && h.points[0][1] === 18 - half && h.points.at(-1)[1] === half - 18);
    assert.ok(ring && ew && ns && ew !== ns);
    for (const h of highways) assert.equal(h.width, 10, h.id);
    const r = Math.round(half * 0.72);
    assert.deepEqual(ring.points, [[-r, -r], [r, -r], [r, r], [-r, r]]);
    for (const route of [ew, ns]) {
      assert.equal(segments(ring).filter((a) => segments(route).some((b) => intersects(a, b))).length, 2, route.id);
    }
    assert.ok(segments(ew).some((a) => segments(ns).some((b) => intersects(a, b))), 'central junction');
    assert.ok(map.boxes.length <= 1500, `boxes: ${map.boxes.length}`);
  });

  test(`h=${half}: real vehicle collision permits full highway traversal`, () => {
    const map = buildFrontierMapAt(mapBuilder, half);
    const colliders = map.boxes.filter((b) => b.collide);
    if (map.terrain) {
      colliders.groundAt = map.terrain.heightAt;
      colliders.terrainCollide = map.terrain.collide;
    }
    const pavement = map.boxes.filter((b) => b.mat === 'road' && !b.collide && b.maxY < 0.1);
    const blocked = [];
    for (const route of map.highways) {
      for (const [[ax, az], [bx, bz]] of segments(route)) {
        const length = Math.hypot(bx - ax, bz - az);
        for (let distance = 0; ; distance += 2) {
          const t = Math.min(1, distance / length);
          const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          const nx = (az - bz) / length, nz = (bx - ax) / length;
          for (const offset of [-4.5, 0, 4.5]) {
            const px = x + offset * nx, pz = z + offset * nz;
            // 中央核は平箱舗装、外周 (r > 96m) は terrain_mesh.mjs の起伏追従ハイウェイリボンで舗装
            const pavedByBox = pavement.some((b) => px >= b.minX - 1e-6 && px <= b.maxX + 1e-6
              && pz >= b.minZ - 1e-6 && pz <= b.maxZ + 1e-6);
            const pavedByRibbon = Boolean(map.terrain) && Math.hypot(px, pz) >= 95
              && map.terrain.roadDistance(px, pz) <= route.width / 2 + 0.05;
            assert.ok(pavedByBox || pavedByRibbon, `${route.id}: missing pavement at (${px}, ${pz})`);
          }
          for (const offset of [-3.2, 0, 3.2]) {
            const px = x + offset * nx, pz = z + offset * nz;
            const py = map.terrain ? map.terrain.heightAt(px, pz) : 0;
            const hit = collideCircle(px, pz, 1.8, py, colliders);
            if (Math.hypot(hit.x - px, hit.z - pz) > 0.15) blocked.push([route.id, px, pz]);
          }
          if (t === 1) break;
        }
      }
    }
    assert.equal(blocked.length, 0, JSON.stringify(blocked.slice(0, 12)));
  });

  test(`h=${half}: all seven road props stay outside the driving corridor and fit the cap`, () => {
    const map = buildFrontierMapAt(mapBuilder, half);
    const props = planRoadProps(map);
    assert.ok(props.length >= 30 && props.length <= 76, `props: ${props.length}`);
    assert.deepEqual([...new Set(props.map((p) => p.kind))].sort(), [...ROAD_PROP_KINDS].sort());
    for (const prop of props) {
      const distance = Math.min(...map.highways.flatMap((h) => segments(h).map((s) => segmentDistance(prop.x, prop.z, s))));
      const footprint = Math.hypot(prop.shadow.w, prop.shadow.d) * prop.scale / 2;
      assert.ok(distance - footprint >= 3.2, `${prop.kind} at (${prop.x}, ${prop.z}) intrudes on the lane`);
    }
    for (const hero of [...map.heroWrecks, ...map.heroSigns]) {
      assert.ok(props.some((p) => p.x === hero.x && p.z === hero.z && p.kind === (hero.kind ?? 'PropPoleSign')),
        `missing model for hero collider at (${hero.x}, ${hero.z})`);
    }
  });
}
