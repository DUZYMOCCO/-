// Two periodic 512px atlases. Albedo is sRGB; relief (R) and roughness (G) are linear.
export const SURFACE_TILE = Object.freeze({
  concrete: 0, asphalt: 1, paving: 2, timber: 3, tiles: 4, metal: 5, cloth: 6, leaf: 7,
  plaster: 8, paint: 9, glass: 10, carPaint: 11, moss: 12, soil: 13, flat: 14, bark: 15,
});
export const ATLAS_SIZE = 512;
export const TILE_PIXELS = 128;
export const TILE_BORDER = 8;
export const TILE_CONTENT = TILE_PIXELS - TILE_BORDER * 2;

const lerp = (a, b, t) => a + (b - a) * t;
const smoothed = t => t * t * (3 - 2 * t);
const fract = n => n - Math.floor(n);
const limit = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const byte = n => Math.round(limit(n, 0, 255));

function hash(x, y, seed) {
  let n = Math.imul(x + seed, 0x45d9f3b) ^ Math.imul(y + seed, 0x27d4eb2d);
  n = Math.imul(n ^ (n >>> 15), 0x7feb352d);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise(u, v, sx, sy, seed) {
  const x = u * sx, y = v * sy;
  const ix = Math.floor(x), iy = Math.floor(y);
  const a = smoothed(x - ix), b = smoothed(y - iy);
  return lerp(
    lerp(hash(ix, iy, seed), hash((ix + 1) % sx, iy, seed), a),
    lerp(hash(ix, (iy + 1) % sy, seed), hash((ix + 1) % sx, (iy + 1) % sy, seed), a), b,
  );
}

function mortar(u, v, across, courses, joint) {
  const row = Math.floor(v * courses);
  const x = fract(u * across + row % 2 * 0.5), y = fract(v * courses);
  const edgeX = Math.min(x, 1 - x), edgeY = Math.min(y, 1 - y);
  return limit(Math.min(edgeX, edgeY) / joint, 0, 1);
}

// Relative to the mesh's vertex tint. Texture highlights stay near white to avoid over-darkening it.
function swatch(tile, u, v, x, y) {
  const seed = 117 + 37 * tile;
  const grit = hash(x, y, seed);
  const broad = noise(u, v, 4, 4, seed);
  const grain = noise(u, v, 27, 27, seed);
  switch (tile) {
    case SURFACE_TILE.concrete: {
      const pits = grit > 0.93 ? 0.32 : 0;
      const striation = noise(u, v, 24, 3, seed + 13);
      const cold = broad < 0.39 ? -4 : 0;
      const light = 195 + broad * 39 + striation * 20 + grain * 11 - pits * 120;
      return [light + cold, light, light - cold, 143 + grain * 26 - pits * 140, 226 + broad * 18];
    }
    case SURFACE_TILE.asphalt: {
      const patch = noise(u, v, 9, 9, seed + 17);
      const fracture = (Math.abs(noise(u, v, 6, 6, seed + 8) - 0.55) < 0.007 && patch > 0.39);
      const light = fracture ? 79 : 158 + broad * 32 + grain * 25 + grit ** 5 * 31;
      return [light + 2, light + 1, light, fracture ? 70 : 103 + grain * 87 + grit * 22, 222 + patch * 31];
    }
    case SURFACE_TILE.paving: {
      const stone = mortar(u, v, 3, 4, 0.055);
      const variation = hash(Math.floor(u * 3 + Math.floor(v * 4) % 2 * 0.5) % 3, Math.floor(v * 4), seed + 1);
      const light = lerp(113, 191 + variation * 44 + grain * 20, stone);
      return [light + 2, light, light - 4, 70 + stone * 99 + grain * 15, 204 + broad * 39];
    }
    case SURFACE_TILE.timber: {
      const rings = noise(u, v, 31, 3, seed + 4);
      const pore = noise(u, v, 48, 7, seed + 2);
      const boardEdge = mortar(u, v, 3, 1, 0.027);
      const light = 205 + rings * 26 - (pore < 0.3 ? (0.3 - pore) * 109 : 0) - 61 * (1 - boardEdge);
      return [light + 5, light + 1, light - 6, 101 + rings * 72 + boardEdge * 22, 196 + rings * 35];
    }
    case SURFACE_TILE.tiles: {
      const row = Math.floor(v * 5), tileX = fract(u * 6 + row % 2 * 0.5);
      const tileY = fract(v * 5);
      const curve = Math.sin(tileX * Math.PI);
      const overlap = tileY < 0.1 ? tileY * 10 : 1;
      const glaze = hash(Math.floor(u * 6 + row % 2 * 0.5) % 6, row, seed + 1);
      const light = 141 + 35 * curve + 31 * overlap + 35 * glaze + grain * 12;
      return [light, light + 2, light + 1, 67 + curve * 99 + overlap * 35, 150 + glaze * 55];
    }
    case SURFACE_TILE.metal: {
      const ridge = (Math.sin(u * Math.PI * 24) + 1) * 0.5;
      const rust = limit((broad + grain * 0.26 - 0.55) * 3.2, 0, 1);
      return [208 + ridge * 23 + rust * 15, 207 + ridge * 22 - rust * 70, 204 + ridge * 20 - rust * 102,
        108 + ridge ** 5 * 38 + rust * 43 + grit * 11, 116 + rust * 119];
    }
    case SURFACE_TILE.cloth: {
      const weave = 0.5 * Math.sin(u * Math.PI * 102) * Math.sin(v * Math.PI * 104);
      const wrinkles = noise(u, v, 16, 3, seed + 17);
      const light = 204 + broad * 24 + wrinkles * 17 + weave * 23;
      return [light + 4, light, light - 2, 137 + wrinkles * 18 + weave * 26, 229 + broad * 18];
    }
    case SURFACE_TILE.leaf:
    case SURFACE_TILE.moss: {
      const foliage = noise(u, v, 15, 15, seed + 19);
      const light = 155 + broad * 25 + foliage * 49 + grit * 15;
      return [light - 4, light + 5, light - 14, 112 + foliage * 71 + grit * 12, 178 + grain * 45];
    }
    case SURFACE_TILE.plaster: {
      const streak = noise(u, v, 17, 4, seed + 12);
      const damp = limit((broad + streak * 0.22 - 0.67) * 2.35, 0, 0.8);
      const flake = grit > 0.986 ? 25 : 0;
      const light = 220 + broad * 27 + grain * 8 - damp * 67 - flake;
      return [light - damp * 8, light + 1, light - damp * 13, 151 + grain * 25 - damp * 37 - flake, 200 + streak * 43];
    }
    case SURFACE_TILE.paint: {
      const chipped = grain * 0.67 + grit * 0.25 + broad * 0.16 > 0.75;
      const light = chipped ? 89 : 206 + broad * 30 + grain * 11;
      return [light + 2, light + 1, light - 1, chipped ? 100 : 173, 224 + grain * 25];
    }
    case SURFACE_TILE.glass: {
      const diagonal = 1 - Math.min(1, Math.abs(fract(u - v * 0.52) - 0.52) * 5.9);
      const light = 117 + v * 60 + diagonal * 45 + broad * 13;
      return [light, light + 1, light + 5, 128, 78 + grain * 19];
    }
    case SURFACE_TILE.carPaint: {
      const oxidized = limit((noise(u, v, 7, 11, seed + 21) + broad * 0.62 - 0.85) * 2.6, 0, 1);
      const chip = grit > 0.96 ? (grit - 0.96) * 500 : 0;
      const light = 225 + broad * 28 - oxidized * 32 + chip;
      return [light + oxidized * 15, light - oxidized * 53, light - oxidized * 95, 140 + oxidized * 17, 96 + oxidized * 134];
    }
    case SURFACE_TILE.soil: {
      const light = 155 + broad * 47 + grain * 29 + grit * 11;
      return [light + 7, light + 3, light - 10, 114 + grain * 38 + grit * 13, 235 + broad * 17];
    }
    case SURFACE_TILE.bark: {
      const bark = noise(u, v, 25, 3, seed + 1);
      const light = 171 + bark * 65 + grit * 16;
      return [light + 7, light + 2, light - 2, 97 + bark * 95, 214 + broad * 30];
    }
    default:
      return [255, 255, 255, 128, 235];
  }
}

export function buildSurfaceAtlas() {
  const albedo = new Uint8Array(ATLAS_SIZE * ATLAS_SIZE * 4);
  const relief = new Uint8Array(albedo.length);
  for (let tile = 0; tile < 16; tile++) {
    const ox = (tile % 4) * TILE_PIXELS, oy = Math.floor(tile / 4) * TILE_PIXELS;
    // Tile content and the apron share the same periodic pixels for filtered repetition.
    const tileBytes = new Uint8Array(TILE_CONTENT * TILE_CONTENT * 5);
    for (let y = 0; y < TILE_CONTENT; y++) for (let x = 0; x < TILE_CONTENT; x++) {
      const values = swatch(tile, (x + 0.5) / TILE_CONTENT, (y + 0.5) / TILE_CONTENT, x, y);
      const i = (y * TILE_CONTENT + x) * 5;
      for (let k = 0; k < 5; k++) tileBytes[i + k] = byte(values[k]);
    }
    for (let y = 0; y < TILE_PIXELS; y++) for (let x = 0; x < TILE_PIXELS; x++) {
      const sx = (x - TILE_BORDER + TILE_CONTENT) % TILE_CONTENT;
      const sy = (y - TILE_BORDER + TILE_CONTENT) % TILE_CONTENT;
      const i = (sy * TILE_CONTENT + sx) * 5;
      const j = ((oy + y) * ATLAS_SIZE + ox + x) * 4;
      albedo.set([tileBytes[i], tileBytes[i + 1], tileBytes[i + 2], 255], j);
      relief.set([tileBytes[i + 3], tileBytes[i + 4], 255, 255], j);
    }
  }
  return { albedo, relief };
}
