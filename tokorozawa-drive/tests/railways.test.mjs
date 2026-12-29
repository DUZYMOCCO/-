import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  TRACK_GAUGE,
  TRACK_CENTER_OFFSET,
  RAIL_OFFSETS,
  buildRailwayRoutes,
} from '../js/railways.js';
import { SEIBU_SHINJUKU_ROUTE } from '../js/town-life.js';

const EXPECTED_TEX = [
  'track_ballast_albedo.webp',
  'track_ballast_normal.webp',
  'track_ballast_orm.webp',
  'train_yellow_albedo.webp',
  'train_yellow_normal.webp',
  'train_yellow_orm.webp',
  'train_smile_albedo.webp',
  'train_smile_normal.webp',
  'train_smile_orm.webp',
  'train_side_emissive.webp',
  'train_front_albedo.webp',
  'train_front_normal.webp',
  'train_front_orm.webp',
  'train_front_emissive.webp',
  'train_roof_albedo.webp',
  'train_roof_normal.webp',
  'train_roof_orm.webp',
];

test('all 17 procedural PBR railway textures exist and are non-empty WebP files', () => {
  const dir = new URL('../assets/textures/rail/', import.meta.url);
  for (const name of EXPECTED_TEX) {
    const p = new URL(name, dir);
    const stat = fs.statSync(p);
    assert.ok(stat.size > 800, `${name} too small: ${stat.size}`);
  }
});

test('narrow-gauge double-track rail offsets match 1,067mm gauge and center offset', () => {
  assert.ok(Math.abs(TRACK_GAUGE - 1.07) < 0.01);
  assert.ok(Math.abs(TRACK_CENTER_OFFSET - 1.815) < 0.01);
  assert.equal(RAIL_OFFSETS.length, 4);
  const want = [-2.35, -1.28, 1.28, 2.35];
  RAIL_OFFSETS.forEach((v, i) => {
    assert.ok(Math.abs(v - want[i]) < 0.01, `rail[${i}]=${v} vs ${want[i]}`);
  });
});

test('buildRailwayRoutes chains citywide GSI rail lines cleanly without duplicating Seibu Shinjuku core', () => {
  const cr = JSON.parse(fs.readFileSync(new URL('../assets/map/city-roads/index.json', import.meta.url), 'utf8'));
  const ar = JSON.parse(fs.readFileSync(new URL('../assets/avenue/arteries.json', import.meta.url), 'utf8'));
  const lines = [];
  for (const src of [ar.rail, cr.rail]) {
    for (const r of src || []) {
      const pts = [];
      for (let i = 0; i < r.length; i += 2) pts.push([r[i], r[i + 1]]);
      if (pts.length >= 2) lines.push(pts);
    }
  }
  const routes = buildRailwayRoutes(lines, SEIBU_SHINJUKU_ROUTE);
  assert.ok(routes.length >= 3, `expected >=3 routes, got ${routes.length}`);
  assert.equal(routes[0].id, 'seibu_shinjuku');
  assert.ok(routes[0].len > 3800);
  for (const r of routes) {
    assert.ok(Number.isFinite(r.len) && r.len > 1200);
    for (const [x, z] of r.pts) {
      assert.ok(Number.isFinite(x) && Number.isFinite(z));
    }
  }
});
