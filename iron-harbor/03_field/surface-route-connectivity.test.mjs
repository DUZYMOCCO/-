import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  markers, byId, roads, roadDistance, terrainAt, isBlocked, isRollOver, obstacles, zones, xs, zs
} from './world.js';
import {makeState, tick, navigate, pathTo, objective} from './travel.js';
import {ROUTES} from './survey.js';
import {fastTravelStatus} from './fast-travel.js';
import {isMapPinMarker} from './map-surface.js';

const DESTINATIONS = Object.freeze(['overlook', 'salvage', 'timber', 'tide', 'steam', 'tower']);
const TOWNS = Object.freeze(['timber', 'tide', 'steam']);
const HULL = 1.75;
const tankClear = Object.freeze({treads: true, ignoreRails: true});
const skipObstacle = o => o.railRun || o.propId || isRollOver(o);

function roadGraph() {
  const links = new Map(), points = [];
  for (const road of roads) {
    let prev = null;
    for (const [x, z] of road) {
      const key = x + ':' + z;
      let node = links.get(key);
      if (!node) { node = {x, z, next: []}; links.set(key, node); points.push(node); }
      if (prev) { node.next.push(prev); prev.next.push(node); }
      prev = node;
    }
  }
  return {links, points};
}

// Bilinear/triangular lookup matching world.js heightAt() and geometry.js earth().
// The terrain shader paints the road from this interpolated zone, not roadDistance().
function paintedRoadDistance(x, z) {
  const i = xs.findIndex(v => v >= x) - 1, j = zs.findIndex(v => v >= z) - 1;
  assert.ok(i >= 0 && j >= 0 && i < xs.length - 1 && j < zs.length - 1);
  const a = (x - xs[i]) / (xs[i + 1] - xs[i]);
  const b = (z - zs[j]) / (zs[j + 1] - zs[j]);
  const nx = xs.length, q = j * nx + i;
  const p00 = zones[4 * q], p10 = zones[4 * (q + 1)];
  const p01 = zones[4 * (q + nx)], p11 = zones[4 * (q + nx + 1)];
  return a + b <= 1 ? p00 * (1 - a - b) + p10 * a + p01 * b
    : p10 * (1 - b) + p01 * (1 - a) + p11 * (a + b - 1);
}

test('surface markers sit on authored roads while survey/fast-travel keeps its own lists', () => {
  assert.deepEqual([...DESTINATIONS], ['overlook', 'salvage', 'timber', 'tide', 'steam', 'tower']);
  for (const id of ['workshop', ...DESTINATIONS]) {
    const m = byId[id];
    assert.ok(m, id + ' marker exists');
    assert.ok(roadDistance(m.x, m.z) < 1e-9, id + ' marker is on a road vertex');
    assert.equal(terrainAt(m.x, m.z).type, 'road', id + ' marker surface is road');
    assert.equal(isBlocked(m.x, m.z, HULL, tankClear), false, id + ' marker centre is tank-clear');
  }
  // Map pins and survey rows are intentionally a subset; don't conflate them with road markers.
  for (const id of TOWNS) assert.ok(Object.hasOwn(ROUTES, id), id + ' has survey/delivery data');
  assert.equal(Object.hasOwn(ROUTES, 'tower'), false, 'tower is a ruin marker, not a survey town');
  for (const id of ['salvage', 'relay', 'tower']) {
    const s = makeState();
    s.survey = {[id]: 1};
    assert.equal(fastTravelStatus(s, id), 'unsupported', id + ' is not a fast-travel anchor');
  }
  for (const id of ['timber', 'tide', 'steam']) {
    const m = byId[id];
    assert.ok(markers.some(marker => marker.id === id && marker.name === ROUTES[id].name));
  }
});

test('map polylines and painted terrain use the same road geometry as the drivable surface', () => {
  const controls = readFileSync(new URL('./controls.js', import.meta.url), 'utf8');
  assert.match(controls, /const lines=roads\.map\(r=>'<polyline points="'\+r\.map\(point\)/, 'map draws the exported roads');
  assert.match(controls, /if\(!isMapPinMarker\(m\)\)continue/, 'map uses its shared marker policy');
  for(const type of ['town','ruin','salvage','sea-route']) assert.ok(isMapPinMarker({type}),type);
  for(const type of ['giant','workshop','overlook']) assert.equal(isMapPinMarker({type}),false,type);
  const material = readFileSync(new URL('./material.js', import.meta.url), 'utf8');
  assert.match(material, /roadDistance|float road=1\.-smoothstep/, 'painted road corridor stays on the shared road field');
  let worst = 0;
  for (const road of roads) for (let i = 0; i < road.length - 1; i++) {
    const [x1, z1] = road[i], [x2, z2] = road[i + 1];
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.ceil(len / 2);
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = x1 + (x2 - x1) * t, z = z1 + (z2 - z1) * t;
      assert.ok(roadDistance(x, z) < 1e-9, 'sample lies on road centreline');
      assert.equal(terrainAt(x, z).type, 'road', 'sample is classified passable road');
      worst = Math.max(worst, paintedRoadDistance(x, z));
    }
  }
  assert.ok(worst < 3.25, 'painted road corridor covers every route centreline (worst ' + worst.toFixed(2) + ' m)');
});

test('all four destinations are connected from Hearth via Windcut Pass and salvage yard', () => {
  const {points} = roadGraph();
  const seen = new Set([points[0]]), stack = [points[0]];
  while (stack.length) for (const n of stack.pop().next) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  assert.equal(seen.size, points.length, 'road vertex graph has one component');
  for (const id of ['workshop', ...DESTINATIONS]) {
    assert.ok(seen.has(points.find(p => p.x === byId[id].x && p.z === byId[id].z)), id + ' is a graph vertex');
  }
  for (const id of ['timber', 'tide', 'steam', 'tower']) {
    const s = makeState();
    navigate(s, id);
    const goal = byId[id], path = pathTo(s, goal);
    const has = (cid) => path.some(q => q.x === byId[cid].x && q.z === byId[cid].z);
    assert.ok(has('overlook'), id + ' route passes 風切峠');
    assert.ok(has('salvage'), id + ' route passes 塩溜の積み場');
    let minMargin = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(len / 1));
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        assert.ok(roadDistance(x, z) < 1e-9, id + ' waypoint segment stays on road');
        assert.equal(terrainAt(x, z).type, 'road', id + ' sample is road surface');
        assert.equal(isBlocked(x, z, HULL, tankClear), false, id + ' hull is clear at ' + x + ',' + z);
        for (const o of obstacles) {
          if (skipObstacle(o)) continue;
          minMargin = Math.min(minMargin, Math.hypot(x - o.x, z - o.z) - o.r - HULL);
        }
      }
    }
    assert.ok(minMargin > .5, id + ' route keeps real hull margin (min ' + minMargin.toFixed(2) + ' m)');
    // Return guidance uses the same graph in the other direction.
    const back = Object.assign(makeState(), {x: goal.x, z: goal.z, stage: 'return'});
    assert.ok(pathTo(back, byId.workshop).length > 0, id + ' returns to workshop');
  }
});

test('real travel.tick steering reaches each destination on-road without blocking', () => {
  for (const id of ['timber', 'tide', 'steam', 'tower']) {
    const s = makeState();
    navigate(s, id);
    const goal = byId[id];
    let reached = null, maxOff = 0, impacts = 0, blocked = 0;
    for (let frame = 0; frame < 70 * 60 && reached === null; frame++) {
      const obj = objective(s), path = pathTo(s, obj);
      let target = path[0] || obj;
      for (const q of path) if (Math.hypot(q.x - s.x, q.z - s.z) >= 8) { target = q; break; }
      if (path.length <= 1 || Math.hypot(target.x - s.x, target.z - s.z) < 4) target = obj;
      const desired = Math.atan2(target.x - s.x, s.z - target.z);
      const err = Math.atan2(Math.sin(desired - s.heading), Math.cos(desired - s.heading));
      const steer = Math.max(-1, Math.min(1, err * 2.2));
      const drive = Math.abs(err) > 1.2 ? .25 : Math.abs(err) > .6 ? .45 : .8;
      tick(s, {drive, steer}, 1 / 60, e => { if (e.type === 'impact') impacts++; });
      maxOff = Math.max(maxOff, roadDistance(s.x, s.z));
      if (isBlocked(s.x, s.z, HULL, {...tankClear, destroyedRails: s.crushedRails, destroyedProps: s.crushedProps})) blocked++;
      if (Math.hypot(s.x - goal.x, s.z - goal.z) <= goal.r) reached = s.time;
    }
    assert.ok(reached !== null, id + ' reached by real driving; ended at ' + s.x.toFixed(1) + ',' + s.z.toFixed(1));
    assert.ok(reached < 70, id + ' reached under 70 simulated seconds');
    assert.equal(impacts, 0, id + ' route causes no impact');
    assert.equal(blocked, 0, id + ' hull never overlaps a solid');
    assert.ok(maxOff < 2.5, id + ' steering stays on road (max ' + maxOff.toFixed(2) + ' m)');
  }
});
