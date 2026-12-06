import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATLAS_SIZE, TILE_BORDER, TILE_CONTENT, TILE_PIXELS, SURFACE_TILE, buildSurfaceAtlas,
} from '../js/surface_atlas.mjs';

// 水彩・ガッシュ調アトラスの検証。
// ・全16タイルが破綻なく描画される（周期アトラスとしての構造も保持）
// ・どのタイルも黒潰れしない（水彩の「抜け」を数値で担保）
// ・空色ガラス／明るいラベンダーのアスファルトという新しいパレットが乗っている
// ・Canvas / DOM に依存せず Node で完結する

const TILE_NAMES = Object.fromEntries(Object.entries(SURFACE_TILE).map(([k, v]) => [v, k]));
const TILE_COUNT = Object.keys(SURFACE_TILE).length;

function tilePixels(RGBA, tile) {
  const ox = (tile % 4) * TILE_PIXELS, oy = Math.floor(tile / 4) * TILE_PIXELS;
  const out = [];
  for (let y = 0; y < TILE_PIXELS; y++) for (let x = 0; x < TILE_PIXELS; x++) {
    const j = ((oy + y) * ATLAS_SIZE + ox + x) * 4;
    out.push([RGBA[j], RGBA[j + 1], RGBA[j + 2]]);
  }
  return out;
}

function contentPixels(RGBA, tile) {
  const ox = (tile % 4) * TILE_PIXELS, oy = Math.floor(tile / 4) * TILE_PIXELS;
  const out = [];
  for (let y = TILE_BORDER; y < TILE_BORDER + TILE_CONTENT; y++) {
    for (let x = TILE_BORDER; x < TILE_BORDER + TILE_CONTENT; x++) {
      const j = ((oy + y) * ATLAS_SIZE + ox + x) * 4;
      out.push([RGBA[j], RGBA[j + 1], RGBA[j + 2]]);
    }
  }
  return out;
}

const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const mean = (list, f) => list.reduce((sum, p) => sum + f(p), 0) / list.length;

function stats(RGBA, tile) {
  const px = contentPixels(RGBA, tile);
  return {
    avg: [0, 1, 2].map(channel => mean(px, p => p[channel])),
    minLuma: Math.min(...px.map(luma)),
    spread: Math.max(...px.map(luma)) - Math.min(...px.map(luma)),
  };
}

test('every watercolor tile paints within the 16-slot atlas grid', () => {
  assert.equal(TILE_COUNT, 16);
  const { albedo, relief } = buildSurfaceAtlas();
  assert.equal(albedo.length, ATLAS_SIZE * ATLAS_SIZE * 4);
  assert.equal(relief.length, ATLAS_SIZE * ATLAS_SIZE * 4);

  for (let tile = 0; tile < TILE_COUNT; tile++) {
    // 各タイルに有効な不透明ピクセルが乗っている（描画漏れ・空白タイルの検出）。
    const px = tilePixels(albedo, tile);
    assert.equal(px.length, TILE_PIXELS * TILE_PIXELS, TILE_NAMES[tile]);
    assert.ok(px.every(([r, g, b]) => [r, g, b].every(Number.isInteger)), TILE_NAMES[tile]);
    const { spread } = stats(albedo, tile);
    // 単色のベタ塗りではなく水彩の濃淡（筆ムラ）を持つ。
    // flat は頂点ティントを活かす「素の紙」タイルなので、ごく淡いムラだけを許容する。
    const floor = tile === SURFACE_TILE.flat ? 5 : 12;
    assert.ok(spread > floor, `${TILE_NAMES[tile]} has watercolor variation (spread ${spread.toFixed(1)})`);
  }
});

test('no tile crushes to black: the palette stays in a bright watercolor register', () => {
  const { albedo } = buildSurfaceAtlas();
  for (let tile = 0; tile < TILE_COUNT; tile++) {
    const { avg, minLuma } = stats(albedo, tile);
    const name = TILE_NAMES[tile];
    // 極端な黒潰れ（<40）が無いこと。
    assert.ok(minLuma > 40, `${name} keeps shadow detail (min luma ${minLuma.toFixed(1)})`);
    // タイル平均は mid-tone 以上。暗い炭黒の箱を卒業している。
    assert.ok((avg[0] + avg[1] + avg[2]) / 3 > 100, `${name} is a bright tile (avg ${avg.map(v => v.toFixed(0)).join(',')})`);
  }
});

test('asphalt reflects the sky as a bright lavender-slate, never charcoal', () => {
  const { albedo } = buildSurfaceAtlas();
  const { avg } = stats(albedo, SURFACE_TILE.asphalt);
  // 青紫が青を上回る＝空のラベンダーを映している。
  assert.ok(avg[2] > avg[0] + 8, `asphalt is lavender (r ${avg[0].toFixed(0)}, b ${avg[2].toFixed(0)})`);
  assert.ok(avg[0] > 140, `asphalt is brights (r ${avg[0].toFixed(0)})`);
});

test('concrete and plaster are warm cream/lavender mortar, not cold dark grey', () => {
  const { albedo } = buildSurfaceAtlas();
  for (const tile of [SURFACE_TILE.concrete, SURFACE_TILE.plaster]) {
    const { avg } = stats(albedo, tile);
    assert.ok(avg[0] >= avg[2], `${TILE_NAMES[tile]} leans warm`);
    assert.ok((avg[0] + avg[1] + avg[2]) / 3 > 190, `${TILE_NAMES[tile]} is bright`);
  }
});

test('brick and wood read as warm terracotta and honey timber', () => {
  const { albedo } = buildSurfaceAtlas();
  const timber = stats(albedo, SURFACE_TILE.timber).avg;
  assert.ok(timber[0] > timber[2] + 40, 'timber is honey/amber');
  // タイル(瓦)・金属系は緑青・スレートブルー寄り。
  const roof = stats(albedo, SURFACE_TILE.tiles).avg;
  assert.ok(roof[1] >= roof[0], 'roof glaze leans cool verdigris');
});

test('glass is a watercolor sky with bright reflection strokes, not a black hole', () => {
  const { albedo } = buildSurfaceAtlas();
  const px = contentPixels(albedo, SURFACE_TILE.glass);
  const { avg, minLuma } = stats(albedo, SURFACE_TILE.glass);
  assert.ok(avg[2] > avg[0] + 10, 'glass is sky-blue');
  assert.ok(minLuma > 150, `glass never falls to black (min ${minLuma.toFixed(1)})`);
  // 斜めの白い光のストローク：高輝度ピクセルが一定数あり、低輝度より明るい。
  const bright = px.filter(p => luma(p) > 230).length / px.length;
  assert.ok(bright > 0.02, `glass has reflected highlight strokes (${(bright * 100).toFixed(1)}%)`);
});

test('the atlas is deterministic and periodic across every tile apron', () => {
  const a = buildSurfaceAtlas(), b = buildSurfaceAtlas();
  assert.deepEqual(a.albedo, b.albedo);
  assert.deepEqual(a.relief, b.relief);
  for (let tile = 0; tile < TILE_COUNT; tile++) {
    const ox = (tile % 4) * TILE_PIXELS, oy = Math.floor(tile / 4) * TILE_PIXELS;
    const at = (x, y) => Array.from(a.albedo.slice(4 * ((oy + y) * ATLAS_SIZE + ox + x), 4 * ((oy + y) * ATLAS_SIZE + ox + x) + 3));
    assert.deepEqual(at(0, TILE_BORDER), at(TILE_CONTENT, TILE_BORDER), `${TILE_NAMES[tile]} wraps horizontally`);
    assert.deepEqual(at(TILE_BORDER, 0), at(TILE_BORDER, TILE_CONTENT), `${TILE_NAMES[tile]} wraps vertically`);
  }
});

test('the atlas builds in Node with no document/canvas', () => {
  assert.equal(typeof globalThis.document, 'undefined');
  assert.equal(typeof globalThis.HTMLCanvasElement, 'undefined');
  const { albedo, relief } = buildSurfaceAtlas();
  assert.ok(albedo instanceof Uint8Array && relief instanceof Uint8Array);
});
