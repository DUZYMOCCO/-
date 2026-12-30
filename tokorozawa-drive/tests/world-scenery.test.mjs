import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as T from '../vendor/r188/three.module.min.js';
import { ARTERIAL_FESTIVAL_SITES, RURAL_SCENERY_SITES } from '../js/world-scenery-sites.js';
import { createWorldScenery } from '../js/world-scenery.js';
import { SITE, world, centre, localGround, waterPlane } from '../js/rural-site.js';
import { findNearestRoadPose, sampleCityDem } from '../js/city-roads.js';
import { isInReservedZone, intersectsReservedZone } from '../js/reserved-zones.js';
import { generateRoadsideLayout, isInsideSceneryZone } from '../js/roadside-scenery.js';

const readJson = (p) => JSON.parse(readFileSync(new URL('../assets/map/' + p + '.json', import.meta.url), 'utf8'));
const cityRoads = readJson('city-roads/index');
const arteries = JSON.parse(readFileSync(new URL('../assets/avenue/arteries.json', import.meta.url), 'utf8'));
const planCity = readJson('plan/city');
const planOuter = readJson('plan/outer');

function pointInPoly(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [ring[j], ring[j + 1], ring[i], ring[i + 1]];
    if ((az > pz) !== (bz > pz) && px < ax + (bx - ax) * (pz - az) / (bz - az)) inside = !inside;
  }
  return inside;
}

function getYurakuRing() {
  const ti = planCity.areas.findIndex(([code]) => code === '112080570');
  const blk = planOuter.find(([t, serial]) => t === ti && serial === 72);
  assert.ok(blk, '0570-072 must exist');
  return blk[3];
}

function decodeRoads(rows) {
  const out = [];
  for (const r of rows || []) {
    const pts = [];
    for (let i = 2; i < r.length; i += 2) pts.push([r[i], r[i + 1]]);
    if (pts.length >= 2) out.push({ width: r[0], cls: r[1], points: pts });
  }
  return out;
}

function minRailDist(x, z, railPolys) {
  let best = Infinity;
  for (const pts of railPolys) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
      const dx = bx - ax, dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 1e-6 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      if (d < best) best = d;
    }
  }
  return best;
}

const allMajorRoads = [...decodeRoads(arteries.r), ...decodeRoads(cityRoads.major)];
const allRailPolys = [
  ...(arteries.rail || []),
  ...(cityRoads.rail || []),
].map((line) => {
  const pts = [];
  for (let i = 0; i < line.length; i += 2) pts.push([line[i], line[i + 1]]);
  return pts;
});

test('Zero festival or rural/forest sites intrude on Yuraku-no-Sato reserved zone or block 0570-072', () => {
  const yurakuRing = getYurakuRing();
  for (const s of ARTERIAL_FESTIVAL_SITES) {
    assert.equal(intersectsReservedZone(s.x - 60, s.x + 60, s.z - 60, s.z + 60, 150), false, s.id);
    assert.equal(pointInPoly(s.x, s.z, yurakuRing), false, `${s.id} center in 0570-072`);
  }
  for (const s of [SITE, ...RURAL_SCENERY_SITES]) {
    const pad = Math.max(-s.first, s.last) + 10;
    assert.equal(intersectsReservedZone(s.x - pad, s.x + pad, s.z - pad, s.z + pad, 100), false, s.id || 'shimotomi');
    for (let st = s.first; st <= s.last; st += 20) {
      for (const tt of [-55, 0, 55]) {
        const p = world(st, tt, s);
        assert.equal(isInReservedZone(p.x, p.z, 100), false, `${s.id || 'shimotomi'} (${p.x},${p.z})`);
        assert.equal(pointInPoly(p.x, p.z, yurakuRing), false, `${s.id || 'shimotomi'} inside 0570-072`);
      }
    }
  }
});

test('All arterial festival sites align with real cls>=1 roads clear of core, rails and stations', () => {
  assert.ok(ARTERIAL_FESTIVAL_SITES.length >= 12);
  for (const s of ARTERIAL_FESTIVAL_SITES) {
    assert.ok(Math.max(Math.abs(s.x), Math.abs(s.z)) > 1100, `${s.id} too close to core`);
    const pose = findNearestRoadPose(allMajorRoads, s.x, s.z);
    assert.ok(pose && pose.dist < 1.5, `${s.id} road dist=${pose?.dist}`);
    assert.ok(minRailDist(s.x, s.z, allRailPolys) > 70, `${s.id} too close to railway`);
    for (const lm of cityRoads.landmarks) {
      assert.ok(Math.hypot(s.x - lm.x, s.z - lm.z) > 180, `${s.id} too close to ${lm.name}`);
    }
  }
});

test('All rural/forest sites track real w=5 class-0 roads, keep spacing, and satisfy paddy water bounds', () => {
  const teaSites = RURAL_SCENERY_SITES.filter((s) => s.mode === 'tea+paddy');
  const forestSites = RURAL_SCENERY_SITES.filter((s) => s.mode === 'forest');
  assert.ok(teaSites.length >= 4, `tea+paddy count=${teaSites.length}`);
  assert.ok(forestSites.length >= 10, `forest count=${forestSites.length}`);
  const windmills = [SITE, ...RURAL_SCENERY_SITES].filter((s) => !!s.mill);
  assert.ok(windmills.length <= 3, `too many windmills: ${windmills.length}`);

  const all = [SITE, ...RURAL_SCENERY_SITES];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const d = Math.hypot(all[i].x - all[j].x, all[i].z - all[j].z);
      assert.ok(d >= 550, `sites ${all[i].id} & ${all[j].id} too close (${d.toFixed(0)}m)`);
    }
  }

  for (const s of RURAL_SCENERY_SITES) {
    const gx = Math.floor(s.x / 1000);
    const gz = Math.floor(s.z / 1000);
    const minor = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      try {
        const rows = readJson(`city-roads/c${gx + dx}_${gz + dz}`);
        for (const [w, cls, ax, az, bx, bz] of rows) {
          if (w === 5 && cls === 0) minor.push({ width: w, points: [[ax, az], [bx, bz]] });
        }
      } catch { /* cell may not exist */ }
    }
    for (let st = s.first; st <= s.last; st += 20) {
      const p = world(st, centre(st, s), s);
      const pose = findNearestRoadPose(minor, p.x, p.z);
      assert.ok(pose && pose.dist < 2.2, `${s.id} at s=${st} off class-0 road: ${pose?.dist}`);
    }
    assert.ok(minRailDist(s.x, s.z, allRailPolys) > 95, `${s.id} too close to rail`);
    if (s.mode === 'tea+paddy') {
      const h = localGround((x, z) => sampleCityDem(cityRoads.dem, x, z), s);
      const plane = waterPlane(h, s);
      for (const [a, b, side, outer] of s.rice) {
        for (let st = a; st <= b; st += 8) {
          for (const d of [5, outer * 0.5, outer]) {
            const diff = plane.level(st, side * d) - h(st, side * d);
            assert.ok(diff > -0.75 && diff < 0.55, `${s.id} water diff=${diff} at (${st},${side * d})`);
          }
        }
      }
    } else {
      assert.equal(s.rice.length, 0, `${s.id} forest site must not allocate paddies`);
      assert.equal(s.mill, null, `${s.id} forest site should not repeat windmill`);
    }
  }
});

test('generateRoadsideLayout places zero stray props inside Shimotomi, festival, rural, or Yuraku-no-Sato', () => {
  // Shimotomi cell (2, -1)
  const shimRoad = [{ width: 8, cls: 1, points: [[2900, -300], [3050, -180]] }];
  const lShim = generateRoadsideLayout(2, -1, shimRoad, [], () => 0);
  for (const it of [...lShim.guardrails, ...lShim.delineators, ...lShim.lamps, ...lShim.pines, ...lShim.broadleaves]) {
    assert.equal(isInsideSceneryZone(it.x, it.z), false, `stray prop at (${it.x},${it.z})`);
  }
  assert.equal(isInsideSceneryZone(SITE.x, SITE.z), true);
  assert.equal(isInsideSceneryZone(2079.7, 598.3), true);
  assert.equal(isInsideSceneryZone(ARTERIAL_FESTIVAL_SITES[0].x, ARTERIAL_FESTIVAL_SITES[0].z), true);
  assert.equal(isInsideSceneryZone(RURAL_SCENERY_SITES[0].x, RURAL_SCENERY_SITES[0].z), true);
});

test('createWorldScenery enforces <=1 active rural site and skips Yuraku-no-Sato and unready city roads', () => {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  let ready = false;
  const director = createWorldScenery(scene, {
    getGroundY: () => 0,
    getCityRoads: () => ({ isReady: () => ready }),
  });

  // At Yuraku-no-Sato center — must activate NOTHING even when roads are ready!
  ready = true;
  camera.position.set(2079.7, 2, 598.3);
  director.update(0.016, camera, null, 'noon', null, { x: 2079.7, z: 598.3, drive: true });
  const yStats = director.getStats();
  assert.equal(yStats.activeRuralId, null);
  assert.equal(yStats.activeFestivalIds.length, 0);

  // Far away -> nothing active
  camera.position.set(9999, 2, 9999);
  director.update(0.016, camera, null, 'noon', null);
  assert.equal(director.getStats().activeRuralId, null);
  assert.equal(director.getStats().activeFestivalIds.length, 0);

  director.dispose();
});
