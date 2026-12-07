import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
import { buildHousePartBlueprint } from './house_parts.mjs?v=33';
import { generateOvergrownCity } from './env_overgrown.mjs?v=26';
import { applyHeightFog } from './render_profile.mjs?v=113';
import { ATLAS_SIZE, TILE_BORDER, TILE_CONTENT, TILE_PIXELS, SURFACE_TILE as Tile, buildSurfaceAtlas } from './surface_atlas.mjs?v=110';
import { bakeInteriorAttributes, ruinLampSources } from './interior_light.mjs?v=1';

// 水彩・ガッシュ調の明るいティント。黒・鈍い茶に沈めず、空の青紫を映したラベンダー／
// 温灰／クリーム／緑青へ持ち上げる（テクスチャは明るい値を保つので、ここで陰影の色味を作る）。
const worldSurface = {
  road: [Tile.asphalt, 0xb3b7cc, 0.29], asphalt: [Tile.asphalt, 0xb3b7cc, 0.29],
  roadLine: [Tile.paint, 0xdcd2bb, 0.8], cobble: [Tile.paving, 0xc3bdb2, 0.57],
  brick: [Tile.concrete, 0xc4bfb2, 0.47], concrete: [Tile.concrete, 0xd6d1c4, 0.44],
  crate: [Tile.timber, 0xd4bb9a, 1], plank: [Tile.timber, 0xc3aa88, 0.83],
  metal: [Tile.metal, 0xc6c2b4, 0.62, 0.22], glass: [Tile.glass, 0x9fbcc6, 0.54, 0.35],
  dark: [Tile.metal, 0xb0b6ad, 0.76, 0.1], log: [Tile.bark, 0xbaab92, 0.72],
  leaves: [Tile.leaf, 0x8fa878, 0.95], sandbag: [Tile.cloth, 0xc0ba9c, 0.79],
  tent: [Tile.cloth, 0xdcd6bc, 0.52], barrel: [Tile.metal, 0xd6b49a, 0.84, 0.22], __ground: [Tile.soil, 0xb0b891, 0.24],
};

const wood = new Set([
  'post', 'plate', 'brace', 'rafter', 'bargeboard', 'fascia', 'ridge', 'door', 'door_frame', 'step',
  'porch_post', 'window', 'window_frame', 'sash', 'shutter', 'shutter_slat', 'flowerbox',
  'bench', 'woodpile', 'crate', 'awning_post', 'counter', 'sign', 'barrel', 'cart', 'board_window',
]);
const plants = new Set(['ivy', 'roof_moss', 'roof_ivy', 'garden_moss']);
const architecture = new Set(['wall', 'patch', 'gable']);
const stone = new Set(['plinth', 'threshold', 'chimney', 'chimney_cap', 'curb', 'sill']);
const roof = new Set(['roof', 'shingle', 'porch_hood', 'roof_patch', 'tin_patch']);
const metal = new Set(['lantern', 'mailbox', 'barricade', 'spike', 'drum', 'gutter', 'downspout']);

export function houseSurface(kind, part) {
  if (part.surface !== undefined) return part.surface;
  if (part.tag === 'glass') return Tile.glass;
  if (architecture.has(part.tag)) return kind === 'friendly' || kind === 'trader' ? Tile.plaster : Tile.concrete;
  if (stone.has(part.tag)) return Tile.concrete;
  if (roof.has(part.tag)) return kind === 'bandit' || part.tag.endsWith('_patch') ? Tile.metal : Tile.tiles;
  if (wood.has(part.tag)) return Tile.timber;
  if (plants.has(part.tag)) return Tile.leaf;
  if (metal.has(part.tag)) return Tile.metal;
  if (part.tag === 'awning' || part.tag.endsWith('flag')) return Tile.cloth;
  return Tile.flat;
}

const texelsPerMetre = {
  [Tile.concrete]: 0.58, [Tile.plaster]: 0.7, [Tile.paving]: 0.62, [Tile.asphalt]: 0.29,
  [Tile.timber]: 1.0, [Tile.tiles]: 0.65, [Tile.metal]: 0.85, [Tile.carPaint]: 0.69, [Tile.cloth]: 1.5,
};

function atlasTexture(T, bytes, colorSpace) {
  const tex = new T.DataTexture(bytes, ATLAS_SIZE, ATLAS_SIZE);
  tex.colorSpace = colorSpace;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function useAtlas(T, material) {
  material.customProgramCacheKey = () => 'zr-environment-atlas-1:zr-indoor-v1';
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float surfaceTile;
        attribute float aIndoor;
        attribute vec3 aBounce;
        flat varying vec2 zrTileBase;
        varying vec3 zrSurfaceWorld;
        varying float zrIndoor;
        varying vec3 zrBounce;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 tile = vec2(mod(surfaceTile, 4.0), floor(surfaceTile * 0.25));
        zrTileBase = (tile * ${TILE_PIXELS.toFixed(1)} + ${TILE_BORDER.toFixed(1)}) / ${ATLAS_SIZE.toFixed(1)};
        zrSurfaceWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        zrIndoor = aIndoor;
        zrBounce = aBounce;`);
    const bump = T.ShaderChunk.bumpmap_pars_fragment
      .replaceAll(/texture2D\( bumpMap, (.*?) \)/g, 'zrSampleTile(bumpMap, $1, dSTdx, dSTdy)');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        flat varying vec2 zrTileBase;
        varying vec3 zrSurfaceWorld;
        varying float zrIndoor;
        varying vec3 zrBounce;
        vec4 zrSampleTile(sampler2D atlas, vec2 p, vec2 dx, vec2 dy) {
          float tileWidth = ${TILE_CONTENT.toFixed(1)} / ${ATLAS_SIZE.toFixed(1)};
          float cap = min(1.0, 0.105 / max(max(length(dx), length(dy)), 1e-5));
          return textureGrad(atlas, zrTileBase + fract(p) * tileWidth, dx * tileWidth * cap, dy * tileWidth * cap);
        }`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP
          diffuseColor *= zrSampleTile(map, vMapUv, dFdx(vMapUv), dFdy(vMapUv));
          float wear = sin(dot(zrSurfaceWorld, vec3(0.63, -1.2, 0.48))) * sin(dot(zrSurfaceWorld, vec3(-0.47, 0.3, 0.71)));
          diffuseColor.rgb *= 0.96 + 0.075 * wear;
        #endif`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;
        #ifdef USE_ROUGHNESSMAP
          roughnessFactor *= zrSampleTile(roughnessMap, vRoughnessMapUv, dFdx(vRoughnessMapUv), dFdy(vRoughnessMapUv)).g;
        #endif`)
      .replace('#include <bumpmap_pars_fragment>', bump)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        // 屋内：直接光（太陽＋半球）を絞り、灯具の照り返しを拡散光へ足す。
        reflectedLight.directDiffuse *= mix(1.0, 0.03, zrIndoor);
        reflectedLight.directSpecular *= mix(1.0, 0.12, zrIndoor);
        reflectedLight.indirectDiffuse *= mix(1.0, 0.07, zrIndoor);
        reflectedLight.indirectSpecular *= mix(1.0, 0.10, zrIndoor);
        reflectedLight.indirectDiffuse += zrBounce * zrIndoor * diffuseColor.rgb;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        {
          // Concept Art ③準拠（屋外のみ・リニア空間）：建物の影側を澄んだスレート青紫へ、
          // 日向側の縁へ温かなクリーム〜黄金のリムライトを足す。
          float _esOut = 1.0 - clamp(zrIndoor, 0.0, 1.0);
          float _esLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
          float _esShad = 1.0 - smoothstep(0.02, 0.22, _esLum);
          vec3 _esSlate = vec3(0.030, 0.048, 0.125);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * vec3(0.86, 0.90, 1.08) + _esSlate, _esShad * 0.42 * _esOut);
          float _esFres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
          gl_FragColor.rgb += vec3(0.95, 0.80, 0.42) * _esFres * 0.12 * _esOut * smoothstep(0.08, 0.42, _esLum);
        }`);
  };
  applyHeightFog(material);
  return material;
}

function localTexcoords(geo, part, tile) {
  const normal = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const freq = texelsPerMetre[tile];
  if (!freq) return;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i));
    const width = nx > 0.5 ? part.d : part.w;
    const height = ny > 0.5 ? part.d : part.h;
    let u = uv.getX(i) * width, v = uv.getY(i) * height;
    if (tile === Tile.timber && width > height) [u, v] = [v, u];
    uv.setXY(i, (u + part.x * 0.63 + part.z * 0.21) * freq, (v + part.y * 0.47) * freq);
  }
}

function boxBevel(T, part) {
  const samples = part.bevelSegments ?? 3;
  const g = new T.BoxGeometry(1, 1, 1, samples, samples, samples);
  const p = g.getAttribute('position');
  const r = Math.min(part.bevel ?? 0.015, part.w * 0.42, part.h * 0.42, part.d * 0.42);
  const sizes = [part.w, part.h, part.d], a = [0, 0, 0], q = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    for (const [j, value] of [p.getX(i), p.getY(i), p.getZ(i)].entries()) {
      const boundary = Math.abs(value) > 0.49;
      const edge = sizes[j] * 0.5 - r;
      a[j] = Math.sign(value) * edge;
      q[j] = boundary ? Math.sign(value) : 0;
    }
    const k = r / Math.hypot(...q);
    p.setXYZ(i, (a[0] + q[0] * k) / part.w, (a[1] + q[1] * k) / part.h, (a[2] + q[2] * k) / part.d);
  }
  g.computeVertexNormals();
  return g;
}

const tactile = new Set(['plinth', 'door_frame', 'step', 'porch_post', 'window_frame', 'bench', 'barricade']);

function unitGeometry(T, part) {
  switch (part.shape) {
    case 'tank': return new T.CylinderGeometry(0.5, 0.5, 1, 10);
    case 'peak': return new T.ConeGeometry(0.70, 1, 4).rotateY(Math.PI * 0.25);
    case 'leaf': return new T.IcosahedronGeometry(0.59, 0);
    case 'sedanCowl': {
      const g = new T.BoxGeometry(1, 1, 1);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) {
        const x = p.getX(i);
        p.setXYZ(i, x * 0.63 - 0.046, p.getY(i), p.getZ(i) * 0.83);
      }
      g.computeVertexNormals();
      return g;
    }
    default: return part.bevel || tactile.has(part.tag) ? boxBevel(T, part) : new T.BoxGeometry(1, 1, 1);
  }
}

function preparePart(T, p, kind) {
  const region = houseSurface(kind, p);
  const g = unitGeometry(T, p);
  if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  localTexcoords(g, p, region);
  g.scale(p.w, p.h, p.d);
  g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(p.rx || 0, p.ry || 0, p.rz || 0)));
  g.translate(p.x, p.y, p.z);
  const positions = g.getAttribute('position');
  const normals = g.getAttribute('normal');
  const colors = new Float32Array(positions.count * 3);
  const tint = new T.Color(p.color);
  if (kind === 'friendly' && (p.tag === 'roof' || p.tag === 'shingle')) tint.lerp(new T.Color(0x7a8a78), 0.5);
  for (let i = 0; i < positions.count; i++) {
    const y = positions.getY(i);
    const baseShade = kind ? 0.74 + 0.26 * Math.min(1, Math.max(0, y) / 0.9) : 0.94;
    const fixtureShade = normals.getY(i) < -0.5 ? 0.84 : 1;
    const shade = p.emissive ? 1 : baseShade * fixtureShade;
    colors.set([tint.r * shade, tint.g * shade, tint.b * (0.34 + shade * 0.66)], i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(colors, 3));
  g.setAttribute('surfaceTile', new T.BufferAttribute(new Float32Array(positions.count).fill(region), 1));
  return g;
}

function bakedMeshes(T, parts, kind, material, litMaterial = material) {
  const batches = [[], []];
  for (const p of parts) {
    batches[p.emissive ? 1 : 0].push(preparePart(T, p, kind));
  }
  return batches.flatMap((batch, i) => {
    if (!batch.length) return [];
    const geometry = mergeGeometries(batch);
    for (const g of batch) g.dispose();
    geometry.computeBoundingSphere();
    return [new T.Mesh(geometry, i ? litMaterial : material)];
  });
}

function addHouseFinish(parts, kind) {
  const extra = [];
  for (const side of [-1, 1]) {
    extra.push({ shape: 'tank', w: 0.072, h: 4.06, d: 0.072, x: 0, y: 2.665, z: side * 1.72,
      rz: Math.PI * 0.5, color: 0x716657, tag: 'gutter' });
  }
  extra.push({ shape: 'tank', w: 0.064, h: 2.42, d: 0.064, x: -1.83, y: 1.35, z: -1.526,
    color: kind === 'bandit' ? 0x564a3b : 0x817b69, tag: 'downspout' });

  // Leaves and joints remain within the existing house footprint and resident clearance.
  for (const p of parts) if (p.tag === 'ivy') {
    const wallSide = Math.abs(p.x) > 1.77 ? Math.sign(p.x) : 0;
    for (let i = 0; i < 5; i++) {
      const offset = (i - 2) * p.w * 0.12;
      extra.push({ shape: 'leaf', w: p.w * 0.31, h: p.h * 0.49, d: p.d * 0.44,
        x: p.x + (wallSide ? wallSide * 0.055 : offset), y: p.y + Math.sin(i * 2.3) * 0.085,
        z: p.z + (wallSide ? offset : Math.sign(p.z) * 0.072), rz: i * 0.8,
        color: [0x5c7446, 0x789453, 0x77995a, 0x576e40, 0x9bb16c][i], tag: 'ivy' });
    }
  }
  for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
    extra.push({ shape: 'leaf', w: 0.32 + i * 0.07, h: 0.058, d: 0.19, x: side * 1.68,
      y: 0.045, z: -1.29 + i * 0.54, rz: i * 0.1, color: [0x5a703d, 0x77854e][i % 2], tag: 'garden_moss' });
  }
  // Low planted groups follow the weather side of the foundation, away from the entrance path.
  for (let i = 0; i < 14; i++) {
    const axis = i % 7, side = i > 6 ? 1 : -1;
    const large = axis % 3 === 1;
    extra.push({ shape: 'leaf', x: side * (1.9 + Math.sin(i * 3) * .057),
      y: large ? .185 : .102, z: -1.20 + axis * .39, w: large ? .26 : .20, h: large ? .23 : .145, d: .285,
      rz: Math.sin(i * 2) * .7, ry: i * 1.4, color: [0x94a759, 0xa9b778, 0x6d8a52, 0x889b58][i % 4], tag: 'garden_moss' });
  }
  if (kind === 'friendly') {
    for (const side of [-1, 1]) for (let i = 0; i < 8; i++) {
      const y = 2.56 - (side < 0 ? .158 : .111) * i;
      const x = side * (1.62 + Math.cos(i * 1.9 + side) * .115);
      for (let leaf = 0; leaf < 2; leaf++) {
        extra.push({ shape: 'leaf', x: x + (leaf - .5) * .083, y: y - Math.sin(leaf + i * .9) * .08, z: 1.51 + leaf * .035,
          w: .137 - i * .006, h: .155 - i * .008, d: .063, rz: i * .43 + leaf * 1.17, ry: leaf * .53,
          color: [0x819746, 0xa3b566, 0x8ca850, 0x5d7c40][(leaf + i) % 4], tag: 'ivy' });
      }
    }
  }
  if (kind !== 'bandit') {
    // ダイイングライト風セーフゾーン：砂袋バリケード＋鉄パイプ柵＋青白いUVセーフライト（正面中央に幅1.6mのゲート）
    for (const side of [-1, 1]) {
      extra.push({ shape: 'box', w: 1.35, h: 0.62, d: 0.48, x: side * 1.48, y: 0.31, z: 2.86, color: 0xb8a684, tag: 'crate' });
      extra.push({ shape: 'box', w: 0.1, h: 1.55, d: 0.1, x: side * 0.82, y: 0.78, z: 2.86, color: 0x66737d, tag: 'gutter' });
      extra.push({ shape: 'box', w: 0.1, h: 1.45, d: 0.1, x: side * 2.24, y: 0.72, z: 2.86, color: 0x66737d, tag: 'gutter' });
      extra.push({ shape: 'box', w: 0.1, h: 1.45, d: 0.1, x: side * 2.24, y: 0.72, z: 0.85, color: 0x66737d, tag: 'gutter' });
      extra.push({ shape: 'box', w: 1.48, h: 0.08, d: 0.08, x: side * 1.53, y: 1.18, z: 2.86, color: 0x7f8b93, tag: 'gutter' });
      extra.push({ shape: 'box', w: 0.08, h: 0.08, d: 2.1, x: side * 2.24, y: 1.05, z: 1.85, color: 0x7f8b93, tag: 'gutter' });
      // ゲート柱の青白いUVセーフライト（発光バッチ）
      extra.push({ shape: 'box', w: 0.14, h: 0.42, d: 0.14, x: side * 0.82, y: 1.68, z: 2.86, color: 0x9bd6ff, emissive: 0x4a9eff, tag: 'uv_light' });
    }
    extra.push({ shape: 'box', w: 0.9, h: 0.11, d: 0.11, x: 0, y: 2.42, z: 1.88, color: 0xa8deff, emissive: 0x55a8ff, tag: 'uv_light' });
  }
  return parts.concat(extra);
}

function hostAttributes(T, mesh, tile, units, ruins = null) {
  const geometry = mesh.geometry;
  const oldUV = geometry.getAttribute('uv');
  const position = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const oldColor = geometry.getAttribute('color');
  const uv = oldUV.clone();
  // Planar world units make adjacent wall segments and slabs have continuous grains and joints.
  for (let i = 0; i < uv.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const up = Math.abs(normals.getY(i)) > 0.5;
    const side = Math.abs(normals.getX(i)) > 0.5;
    if (tile === Tile.glass) uv.setXY(i, 0.08 + oldUV.getX(i) * units, 0.15 + oldUV.getY(i) * units);
    else uv.setXY(i, ((side ? z : x) + 160) * units, ((up ? z : y) + 160) * units);
  }
  geometry.setAttribute('uv', uv);
  geometry.setAttribute('surfaceTile', new T.BufferAttribute(new Float32Array(uv.count).fill(tile), 1));
  if (!oldColor) geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(uv.count * 3).fill(1), 3));
  return () => {
    geometry.setAttribute('uv', oldUV);
    geometry.deleteAttribute('surfaceTile');
    if (!oldColor) geometry.deleteAttribute('color');
  };
}

// ── 廃墟の箱を細かく割り、屋内度を頂点に焼く ─────────────────────
// map の箱は面あたり 2 三角形しかないため、そのままでは屋内度が角から角へ
// 直線補間されてしまう。廃墟に触れる三角形だけ最長辺 1.35m まで分割する。
const RUIN_EDGE = 2.0;
const RUIN_MAX_DEPTH = 7;
const RUIN_TRI_BUDGET = 32000;

function triangleTouchesRuin(ruins, a, b, c) {
  const minX = Math.min(a[0], b[0], c[0]), maxX = Math.max(a[0], b[0], c[0]);
  const minY = Math.min(a[1], b[1], c[1]), maxY = Math.max(a[1], b[1], c[1]);
  const minZ = Math.min(a[2], b[2], c[2]), maxZ = Math.max(a[2], b[2], c[2]);
  for (const ruin of ruins) {
    const rect = ruin.interior;
    if (!rect) continue;
    if (maxX < rect.x0 - 0.3 || minX > rect.x1 + 0.3) continue;
    if (maxZ < rect.z0 - 0.3 || minZ > rect.z1 + 0.3) continue;
    if (minY >= (ruin.top ?? 0) || maxY <= 0) continue;
    return true;
  }
  return false;
}

function midpoint(a, b) {
  const out = new Array(a.length);
  for (let i = 0; i < a.length; i++) out[i] = (a[i] + b[i]) * 0.5;
  const nx = out[3], ny = out[4], nz = out[5];
  const length = Math.hypot(nx, ny, nz) || 1;
  out[3] = nx / length; out[4] = ny / length; out[5] = nz / length;
  return out;
}

function subdivideRuinGeometry(T, geometry, ruins) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = geometry.getAttribute('uv');
  const color = geometry.getAttribute('color');
  const tile = geometry.getAttribute('surfaceTile');
  if (!position || !normal || !uv || !color || !tile) return null;
  const read = (i) => [
    position.getX(i), position.getY(i), position.getZ(i),
    normal.getX(i), normal.getY(i), normal.getZ(i),
    uv.getX(i), uv.getY(i),
    color.getX(i), color.getY(i), color.getZ(i),
    tile.getX(i),
  ];
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const out = [];
  let budget = RUIN_TRI_BUDGET;
  const push = (a, b, c) => {
    for (const v of [a, b, c]) for (const value of v) out.push(value);
  };
  const split = (a, b, c, depth) => {
    if (budget <= 0) { push(a, b, c); return; }
    const ab = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const bc = Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]);
    const ca = Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    const longest = Math.max(ab, bc, ca);
    if (depth <= 0 || longest <= RUIN_EDGE) { budget--; push(a, b, c); return; }
    if (longest === ab) {
      const m = midpoint(a, b);
      split(a, m, c, depth - 1); split(m, b, c, depth - 1);
    } else if (longest === bc) {
      const m = midpoint(b, c);
      split(a, b, m, depth - 1); split(a, m, c, depth - 1);
    } else {
      const m = midpoint(c, a);
      split(a, b, m, depth - 1); split(m, b, c, depth - 1);
    }
  };
  let touched = false;
  for (let t = 0; t < count; t += 3) {
    const ia = index ? index.getX(t) : t;
    const ib = index ? index.getX(t + 1) : t + 1;
    const ic = index ? index.getX(t + 2) : t + 2;
    const a = read(ia), b = read(ib), c = read(ic);
    if (triangleTouchesRuin(ruins, a, b, c)) { touched = true; split(a, b, c, RUIN_MAX_DEPTH); }
    else { budget--; push(a, b, c); }
  }
  if (!touched) return null;
  const vertices = out.length / 12;
  const positions = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  const uvs = new Float32Array(vertices * 2);
  const colors = new Float32Array(vertices * 3);
  const tiles = new Float32Array(vertices);
  for (let i = 0; i < vertices; i++) {
    const base = i * 12;
    positions[i * 3] = out[base]; positions[i * 3 + 1] = out[base + 1]; positions[i * 3 + 2] = out[base + 2];
    normals[i * 3] = out[base + 3]; normals[i * 3 + 1] = out[base + 4]; normals[i * 3 + 2] = out[base + 5];
    uvs[i * 2] = out[base + 6]; uvs[i * 2 + 1] = out[base + 7];
    colors[i * 3] = out[base + 8]; colors[i * 3 + 1] = out[base + 9]; colors[i * 3 + 2] = out[base + 10];
    tiles[i] = out[base + 11];
  }
  const baked = bakeInteriorAttributes(ruins, positions, normals);
  const grown = new T.BufferGeometry();
  grown.setAttribute('position', new T.BufferAttribute(positions, 3));
  grown.setAttribute('normal', new T.BufferAttribute(normals, 3));
  grown.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  grown.setAttribute('color', new T.BufferAttribute(colors, 3));
  grown.setAttribute('surfaceTile', new T.BufferAttribute(tiles, 1));
  grown.setAttribute('aIndoor', new T.BufferAttribute(baked ? baked.indoor : new Float32Array(vertices), 1));
  grown.setAttribute('aBounce', new T.BufferAttribute(baked ? baked.bounce : new Float32Array(vertices * 3), 3));
  grown.computeBoundingSphere();
  return grown;
}

function propPieces(b) {
  const w = b.maxX - b.minX, h = b.maxY - b.minY, d = b.maxZ - b.minZ;
  const x = (b.minX + b.maxX) * .5, y = (b.minY + b.maxY) * .5, z = (b.minZ + b.maxZ) * .5;
  const pieces = [];
  const add = (dx, dy, dz, width, height, depth, color, surface, extra = {}) => {
    pieces.push({ shape: 'box', x: x + dx, y: y + dy, z: z + dz, w: width, h: height, d: depth, color, surface, tag: '', ...extra });
  };
  if (b.veh != null && b.mat === 'glass') {
    const alongX = w > d;
    add(0, 0, 0, Math.max(w, d), h, Math.min(w, d), 0xbcc9cd, Tile.glass,
      { shape: 'sedanCowl', ry: alongX ? 0 : -Math.PI * .5 });
    for (const s of [-1, 1]) add(alongX ? 0 : s * w * .443, 0, alongX ? s * d * .443 : 0,
      alongX ? .055 : .07, h * .97, alongX ? .07 : .055, 0x97a08e, Tile.flat,
      alongX ? { rx: -s * .18 } : { rz: s * .18 });
    return pieces;
  }
  if (b.veh != null && b.mat === 'metal') {
    const alongX = w > d, clr = b.tint ?? 0x899385;
    if (b.minY > 1.6) {
      add(alongX ? -w * .043 : 0, 0, alongX ? 0 : -d * .043,
        w * (alongX ? .64 : .83), h, d * (alongX ? .83 : .64), clr, Tile.carPaint, { bevel: .031 });
      return pieces;
    }
    const across = Math.min(w, d), length = Math.max(w, d);
    add(0, -h * .05, 0, w * .984, h * .9, d * .984, clr, Tile.carPaint, { bevel: .115 });
    for (const side of [-1, 1]) {
      const end = side * length * .404;
      add(alongX ? end : 0, h * .375, alongX ? 0 : end,
        alongX ? length * .174 : across * .94, h * .29, alongX ? across * .94 : length * .174, clr,
        Tile.carPaint, { bevel: .059 });
      const edge = side * length * .5;
      add(alongX ? edge : 0, -h * .39, alongX ? 0 : edge, alongX ? .097 : across * .89, .105,
        alongX ? across * .89 : .097, 0x93958a, Tile.metal, { bevel: .036, bevelSegments: 2 });
      const door = side * across * .487;
      add(alongX ? 0 : door, h * .13, alongX ? door : 0, alongX ? .91 : .03, .024,
        alongX ? .03 : .91, 0x8b8274, Tile.flat);
    }
    add(alongX ? length * .493 : 0, h * .118, alongX ? 0 : length * .493,
      alongX ? .05 : across * .65, .16, alongX ? across * .65 : .05, 0x6b6d62, Tile.metal);
    return pieces;
  }
  if (b.veh != null && b.mat === 'dark') {
    const alongX = w > d, wheel = Math.max(w, d);
    const orient = { shape: 'tank', rx: alongX ? Math.PI * .5 : 0, rz: alongX ? 0 : Math.PI * .5 };
    add(0, 0, 0, wheel, Math.min(w, d), h, 0x6a6c64, Tile.cloth, orient);
    // Two shallow hub ends remain in the car's original wheel bounding box.
    for (const s of [-1, 1]) {
      const outer = Math.min(w, d) * .5 - .007;
      add(alongX ? 0 : s * outer, 0, alongX ? s * outer : 0, wheel * .56, .034, h * .56, 0xb3a68e, Tile.carPaint, orient);
    }
    return pieces;
  }
  if (b.mat === 'crate') {
    add(0, 0, 0, w - .034, h, d - .034, b.tint ?? 0xcbb195, Tile.timber, { bevel: .018, bevelSegments: 2 });
    for (const s of [-1, 1]) {
      for (const side of [-1, 1]) {
        add(0, s * h * .41, side * d * .482, w, .086, .046, 0xb09679, Tile.timber);
        add(side * w * .482, s * h * .41, 0, .046, .086, d, 0xb09679, Tile.timber);
        add(s * w * .42, 0, side * d * .482, .085, h, .046, 0xc0ab88, Tile.timber);
        add(side * w * .482, 0, s * d * .42, .046, h, .085, 0xc0ab88, Tile.timber);
      }
      add(0, 0, s * d * .478, w * 1.18, .096, .05, 0xbaa385, Tile.timber, { rz: s * .67 });
    }
    return pieces;
  }
  if (b.mat === 'sandbag') {
    const alongX = w >= d;
    const length = Math.max(w, d), breadth = Math.min(w, d);
    const n = Math.max(1, Math.round(length / .83));
    for (let j = 0; j < 4; j++) {
      const stagger = j % 2 * .31;
      const gap = length / n;
      for (let i = 0; i < n + j % 2; i++) {
        const start = Math.max(-length * .5, -length * .5 + gap * (i - stagger));
        const end = Math.min(length * .5, -length * .5 + gap * (i + 1 - stagger));
        const block = end - start;
        const axis = start + block * .5;
        const dy = (j / 4 - 0.375) * h;
        const tint = [0x9b9979, 0xb1aa86, 0x898b70][(i * 3 + j + i % 2) % 3];
        add(alongX ? axis : 0, dy, alongX ? 0 : axis, alongX ? block + .022 : breadth * .96,
          h * .259, alongX ? breadth * .96 : block + .022, tint, Tile.cloth,
          { bevel: .092, bevelSegments: 2, ry: Math.sin(i * 1.4 + j * 2.1) * .058 });
      }
    }
    return pieces;
  }
  return null;
}

// Rebuild only the bundled render geometry. Vehicle offsets are re-assigned so TPS's
// burn/reset path still updates every replacement panel and tyre in its original material batch.
function fitHostProps(T, mesh, map, key) {
  if (map.id !== 'city' || !['metal', 'glass', 'dark', 'crate', 'sandbag', 'log'].includes(key)) return null;
  const before = mesh.geometry;
  const pos = before.getAttribute('position');
  let group;
  if (key === 'crate' || key === 'sandbag' || key === 'log') {
    group = map.boxes.filter(b => b.mat === key).map((b, i) => ({ b, start: i * 24, count: 24 }));
    if (group.length * 24 !== pos.count) return null;
    // Scenery replaces local trees. Lookout posts also use 'log' but are still structural art.
    if (key === 'log') group = group.filter(({ b }) => b.collide && b.minY === 0 && b.maxY > 2 && b.maxX - b.minX < 1);
  } else {
    group = map.boxes.filter(b => b._geo === before).map(b => ({ b, start: b._vr[0], count: b._vr[1] }));
  }
  if (!group.length) return null;

  const indices = [];
  const attributes = Object.entries(before.attributes).map(([attr, buffer]) => ({ attr, buffer, values: [], size: buffer.itemSize }));
  const append = (geometry, start, end) => {
    for (const { attr, values, size } of attributes) {
      const buffer = geometry.getAttribute(attr);
      for (let i = start * size; i < end * size; i++) values.push(buffer.array[i]);
    }
  };
  const pending = [];
  let source = 0, target = 0, atIndex = 0;
  for (const { b, start, count } of group) {
    const length = start - source;
    append(before, source, start);
    while (atIndex < before.index.count && before.index.getX(atIndex) < start) {
      indices.push(before.index.getX(atIndex++) - source + target);
    }
    source = start + count;
    target += length;
    const pieces = key === 'log' ? [] : propPieces(b);
    const addedStart = target;
    for (const piece of pieces) {
      const geo = preparePart(T, piece, null);
      const n = geo.getAttribute('position').count;
      append(geo, 0, n);
      for (let i = 0; i < geo.index.count; i++) indices.push(target + geo.index.getX(i));
      geo.dispose();
      target += n;
    }
    while (atIndex < before.index.count && before.index.getX(atIndex) < source) atIndex++;
    if (b._geo === before) pending.push({ b, originalRange: b._vr, originalSnapshot: b._orig, range: [addedStart, target - addedStart] });
  }
  append(before, source, pos.count);
  while (atIndex < before.index.count) indices.push(before.index.getX(atIndex++) - source + target);
  const merged = new T.BufferGeometry();
  for (const { attr, values, size } of attributes) merged.setAttribute(attr, new T.Float32BufferAttribute(values, size));
  merged.setIndex(indices);
  merged.computeBoundingSphere();
  for (const { b, range } of pending) {
    b._geo = merged;
    b._vr = range;
    delete b._orig;
  }
  mesh.geometry = merged;

  return () => {
    for (const { b, originalRange, originalSnapshot } of pending) {
      b._geo = before;
      b._vr = originalRange;
      if (originalSnapshot) b._orig = originalSnapshot;
      else delete b._orig;
    }
    mesh.geometry = before;
    merged.dispose();
  };
}

// ── 廃墟の光の筋と光だまり（InstancedMesh 2つだけ） ─────────────
// 入口・窓帯から差し込む斜めのカードと、床に落ちる日だまり／天井灯の暖色だまり。
// 夜は日だまりと光の筋をインスタンス色で 0 へ落とし、灯具の光だまりだけ残す。
function gradientTexture(T, radial) {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + .5) / size, v = (y + .5) / size;
    let alpha;
    if (radial) {
      const d = Math.hypot(u * 2 - 1, v * 2 - 1);
      alpha = Math.max(0, 1 - d * d) ** 1.7;
    } else {
      const edge = Math.min(1, Math.min(u, 1 - u) * 3.2);
      alpha = edge ** 1.5 * (0.35 + 0.65 * v);
    }
    const i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = 255;
    data[i + 3] = Math.round(alpha * 255);
  }
  const tex = new T.DataTexture(data, size, size);
  tex.minFilter = tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function ruinLightCards(T, ruins) {
  const sun = new T.Vector3(-15, 12, 11).normalize();
  // DAY_SUN は太陽の位置方向。光はその逆へ進む（入口から室内へ）。
  const travelX = -sun.x / Math.hypot(sun.x, sun.z), travelZ = -sun.z / Math.hypot(sun.x, sun.z);
  const shafts = [], pools = [];
  for (const ruin of ruins) {
    const floors = (ruin.floors ?? [0]).slice().sort((a, b) => a - b);
    const floorAt = (y) => { let best = floors[0] ?? 0; for (const f of floors) if (f <= y + 0.01) best = f; return best; };
    for (const o of ruin.openings ?? []) {
      if (o.y0 > 1.2 || o.sunShaft === false) continue; // 奥行きが浅い開口には強い光の筋を落とさない
      const cx = (o.ax + o.bx) * .5, cz = (o.az + o.bz) * .5;
      const width = Math.hypot(o.bx - o.ax, o.bz - o.az);
      const height = (o.y0 + o.y1) * .5;
      const reach = Math.min(4.2, height / Math.max(.25, Math.abs(sun.y)));
      const floor = floorAt(o.y0);
      const floorY = floor + .06;
      const topY = Math.max(o.y1 - 0.15, floorY + 1.2);
      const bottom = { x: cx + travelX * reach, y: floorY, z: cz + travelZ * reach };
      shafts.push({ x: (o.ax + o.bx) * .5, y: topY, z: (o.az + o.bz) * .5,
        bottomX: bottom.x, bottomY: bottom.y, bottomZ: bottom.z,
        width: width * .92 });
      pools.push({ x: bottom.x, y: floor + .09, z: bottom.z,
        w: width * 1.15, d: width * .78, warm: 0.62, sunlit: true });
    }
    for (const lamp of ruinLampSources(ruin)) {
      const floor = floorAt(lamp.y - .1);
      pools.push({ x: lamp.x, y: floor + .085, z: lamp.z, w: 2.9, d: 2.9, warm: 0.42, sunlit: false });
    }
  }
  if (!shafts.length && !pools.length) return null;

  const strip = gradientTexture(T, false), disc = gradientTexture(T, true);
  const plane = new T.PlaneGeometry(1, 1);
  plane.setAttribute('color', new T.BufferAttribute(new Float32Array(plane.getAttribute('position').count * 3).fill(1), 3));
  const flat = plane.clone().rotateX(-Math.PI / 2);
  flat.setAttribute('color', new T.BufferAttribute(new Float32Array(flat.getAttribute('position').count * 3).fill(1), 3));

  const shaftMat = new T.MeshBasicMaterial({ map: strip, transparent: true, depthWrite: false,
    blending: T.AdditiveBlending, side: T.DoubleSide, vertexColors: true, opacity: .8, forceSinglePass: true });
  const poolMat = new T.MeshBasicMaterial({ map: disc, transparent: true, depthWrite: false,
    blending: T.AdditiveBlending, side: T.DoubleSide, vertexColors: true, opacity: .85, forceSinglePass: true });
  const shaftMesh = new T.InstancedMesh(plane, shaftMat, Math.max(1, shafts.length));
  const poolMesh = new T.InstancedMesh(flat, poolMat, Math.max(1, pools.length));
  for (const mesh of [shaftMesh, poolMesh]) {
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(mesh.count * 3), 3);
  }
  shaftMesh.name = 'Ruin sun shafts';
  poolMesh.name = 'Ruin light pools';

  const dummy = new T.Object3D(), upAxis = new T.Vector3(0, 1, 0), beamDir = new T.Vector3();
  shafts.forEach((s, i) => {
    beamDir.set(s.bottomX - s.x, s.bottomY - s.y, s.bottomZ - s.z);
    const length = beamDir.length();
    beamDir.normalize();
    dummy.position.set((s.x + s.bottomX) * .5, (s.y + s.bottomY) * .5, (s.z + s.bottomZ) * .5);
    dummy.quaternion.setFromUnitVectors(upAxis, beamDir);
    dummy.scale.set(s.width, length, 1);
    dummy.updateMatrix();
    shaftMesh.setMatrixAt(i, dummy.matrix);
  });
  pools.forEach((p, i) => {
    dummy.quaternion.identity();
    dummy.position.set(p.x, p.y, p.z);
    dummy.scale.set(p.w, 1, p.d);
    dummy.updateMatrix();
    poolMesh.setMatrixAt(i, dummy.matrix);
  });
  shaftMesh.count = shafts.length;
  poolMesh.count = pools.length;
  shaftMesh.instanceMatrix.needsUpdate = true;
  poolMesh.instanceMatrix.needsUpdate = true;

  const shaftBase = shafts.map(() => [0.62, 0.55, 0.42]);
  const poolBase = pools.map((p) => p.sunlit ? [1.0, 0.84, 0.58] : [p.warm * 0.85, p.warm * 0.66, p.warm * 0.45]);
  let appliedDay = -1;
  function applyDay(day) {
    if (Math.abs(day - appliedDay) < 0.01) return;
    appliedDay = day;
    const shaftColor = shaftMesh.instanceColor.array;
    for (let i = 0; i < shaftBase.length; i++) {
      shaftColor[i * 3] = shaftBase[i][0] * day;
      shaftColor[i * 3 + 1] = shaftBase[i][1] * day;
      shaftColor[i * 3 + 2] = shaftBase[i][2] * day;
    }
    const poolColor = poolMesh.instanceColor.array;
    for (let i = 0; i < pools.length; i++) {
      const k = pools[i].sunlit ? day : 1;
      poolColor[i * 3] = poolBase[i][0] * k;
      poolColor[i * 3 + 1] = poolBase[i][1] * k;
      poolColor[i * 3 + 2] = poolBase[i][2] * k;
    }
    shaftMesh.instanceColor.needsUpdate = true;
    poolMesh.instanceColor.needsUpdate = true;
    shaftMat.opacity = .8 * (0.15 + 0.85 * day);
  }
  applyDay(1);
  return {
    meshes: [shaftMesh, poolMesh],
    update(day) { applyDay(Math.min(1, Math.max(0, day))); },
    dispose() {
      for (const mesh of [shaftMesh, poolMesh]) { mesh.removeFromParent(); mesh.dispose(); }
      plane.dispose(); flat.dispose(); strip.dispose(); disc.dispose();
      shaftMat.dispose(); poolMat.dispose();
    },
  };
}

function contactDecals(T, contacts) {
  const pos = [], colors = [], indices = [];
  const steps = 18;
  for (const { x, z, w, d, yaw = 0, y = 0.035, dark = 0.27 } of contacts) {
    const start = pos.length / 3;
    const a = Math.cos(yaw), b = Math.sin(yaw);
    pos.push(x, y, z);
    colors.push(0.115, 0.112, 0.105, dark);
    for (const [radius, opacity] of [[0.64, dark], [1, 0]]) for (let i = 0; i < steps; i++) {
      const angle = i / steps * Math.PI * 2;
      const lx = Math.cos(angle) * w * radius, lz = Math.sin(angle) * d * radius;
      pos.push(x + lx * a + lz * b, y, z - lx * b + lz * a);
      colors.push(0.115, 0.112, 0.105, opacity);
    }
    for (let i = 0; i < steps; i++) {
      const a = start + 1 + i, b = start + 1 + (i + 1) % steps;
      indices.push(start, a, b, a, a + steps, b, b, a + steps, b + steps);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4));
  geometry.setIndex(indices);
  const material = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'Static soft contact shadows';
  return mesh;
}

function wreckFinish(parts, contacts, map) {
  const wrecks = generateOvergrownCity(map).parts.filter(p => p.layer === 'cars' && p.w === 1.9);
  for (const p of wrecks) {
    const c = Math.cos(p.ry), s = Math.sin(p.ry);
    const piece = (shape, x, y, z, w, h, d, color, surface, tag = '', rz = 0, rx = 0) => {
      parts.push({ shape, x: p.x + c * x + s * z, y, z: p.z - s * x + c * z,
        w, h, d, ry: p.ry, rx, rz, color, surface, tag });
    };
    piece('box', 0, 0.44, 0, 2.54, 0.43, 1.25, p.color, Tile.carPaint, 'car_body');
    piece('box', 0.91, 0.67, 0, 0.75, 0.16, 1.23, p.color, Tile.carPaint, 'car_edge', -.037);
    piece('box', -1.01, 0.66, 0, 0.52, 0.144, 1.22, p.color, Tile.carPaint, 'car_edge');
    piece('sedanCowl', -0.14, 0.88, 0, 1.43, 0.47, 1.139, 0x6d868f, Tile.glass);
    piece('box', -0.21, 1.131, 0, 0.91, 0.055, 0.95, p.color, Tile.carPaint, 'car_edge');
    piece('box', 1.28, 0.38, 0, 0.07, 0.105, 1.24, 0x64655b, Tile.metal, 'car_edge');
    piece('box', -1.28, 0.38, 0, 0.07, 0.105, 1.21, 0x64655b, Tile.metal, 'car_edge');
    piece('box', 1.28, 0.54, 0, 0.04, 0.13, 0.58, 0x66695e, Tile.metal);
    for (const side of [-1, 1]) {
      const s = side;
      piece('box', 1.291, 0.54, s * 0.43, 0.044, 0.11, 0.22, 0xb6b1a0, Tile.glass);
      piece('box', -1.293, 0.53, s * 0.45, 0.046, 0.105, 0.17, 0x8a4b3a, Tile.glass);
      piece('box', -0.17, 0.9, s * 0.52, 0.047, 0.45, 0.055, p.color, Tile.metal, 'car_edge', 0.04, -s * 0.15);
      piece('box', 0.04, 0.58, s * 0.637, 0.1, 0.031, 0.019, 0x9a9a84, Tile.metal);
      for (const wheelX of [-0.76, 0.76]) {
        piece('tank', wheelX, 0.239, s * 0.58, 0.47, 0.18, 0.47, 0x5a5f57, Tile.cloth, '', 0, Math.PI * .5);
        piece('tank', wheelX, 0.239, s * 0.666, 0.277, 0.033, 0.277, 0x93836f, Tile.metal, '', 0, Math.PI * .5);
      }
    }
    for (let i = 0; i < 5; i++) {
      piece('leaf', 0.38 + i * .09, 0.76 + i * 0.004, Math.sin(i * 1.9) * 0.32, 0.26, 0.054, 0.21,
        [0x59703e, 0x6d8448, 0x819b57][i % 3], Tile.moss);
    }
    contacts.push({ x: p.x, z: p.z, w: 1.62, d: 0.87, yaw: p.ry, dark: 0.53 });
  }
}

function streetDressing(map, { skipWrecks = false } = {}) {
  const parts = [], contacts = [];
  const add = (x, y, z, w, h, d, color, surface, tag = '') => parts.push({ shape: 'box', x, y, z, w, h, d, color, surface, tag });
  for (const b of map.boxes) {
    const w = b.maxX - b.minX, d = b.maxZ - b.minZ, h = b.maxY - b.minY;
    const x = (b.minX + b.maxX) * 0.5, z = (b.minZ + b.maxZ) * 0.5;
    if (b.mat === 'cobble' && b.maxY < 0.21 && Math.max(w, d) > 20) {
      const alongX = w > d;
      const inward = Math.sign((alongX ? z : x) - 24 * Math.round((alongX ? z : x) / 24));
      const offset = inward * -0.71;
      const length = alongX ? w : d;
      for (let i = 0; i < length; i += 1.25) {
        const block = Math.min(1.24, length - i);
        const axis = i - length * 0.5 + block * 0.5;
        // Keep intersections level; aligned strips meet their matching cross streets here.
        if (Math.abs(axis - 24 * Math.round(axis / 24)) < 4.9) continue;
        add(x + (alongX ? axis : offset), b.maxY - 0.020, z + (alongX ? offset : axis),
          alongX ? block : 0.18, 0.081, alongX ? 0.18 : block,
          [0x969282, 0xa8a192, 0xb4aa99][Math.floor(i * 0.8) % 3], Tile.concrete, 'curb');
      }
    }
    const ruin = ['brick', 'cobble'].includes(b.mat) && b.collide && h > 2.65 && Math.min(w, d) < 0.7;
    if (ruin) {
      const alongX = w > d;
      const edge = alongX ? d : w;
      for (const s of [-1, 1]) {
        const face = (edge * 0.5 + 0.024) * s;
        const pane = Math.min(0.91, Math.max(w, d) * 0.62);
        const center = (y, breadth, height, depth, tint, region, tag) => add(x + (alongX ? 0 : face), y,
          z + (alongX ? face : 0), alongX ? breadth : depth, height, alongX ? depth : breadth, tint, region, tag);
        center(1.96, pane, 1.04, 0.027, 0x5c6f78, Tile.concrete);
        center(1.39, pane + 0.17, 0.083, 0.116, 0xb8b1a1, Tile.concrete, 'sill');
        center(2.52, pane + 0.22, 0.14, 0.122, 0xb5ae9f, Tile.concrete, 'sill');
        for (const j of [-1, 1]) {
          const jamb = j * (pane * 0.5 + 0.043);
          add(x + (alongX ? jamb : face), 1.95, z + (alongX ? face : jamb),
            alongX ? 0.085 : 0.093, 1.02, alongX ? 0.093 : 0.085, 0xa7a397, Tile.concrete);
        }
        if ((Math.round(x + z + s) & 3) === 0) {
          center(1.87, pane * 0.64, 0.09, 0.10, 0x9a7f5e, Tile.timber);
        }
      }
      contacts.push({ x, z, w: w * 0.5 + 0.58, d: d * 0.5 + 0.58, dark: 0.29 });
    }
    if (b.veh != null && b.mat === 'metal' && b.minY === 0.35) {
      contacts.push({ x, z, w: w * 0.66, d: d * 0.67, dark: 0.52 });
    }
    if (b.minY === 0 && (b.mat === 'sandbag' || b.mat === 'crate')) {
      contacts.push({ x, z, w: w * .7, d: d * .7, dark: 0.44 });
    }
  }
  for (const l of map.lamps ?? []) {
    add(l.x, l.y0 + 0.19, l.z, 0.36, 0.38, 0.36, 0x8b8a7e, Tile.metal);
    for (const offset of [-0.12, 0.12]) {
      add(l.x + offset, l.h + 0.31, l.z, 0.038, 0.43, 0.038, 0x7d8983, Tile.metal);
    }
    contacts.push({ x: l.x, z: l.z, w: 0.53, d: 0.38, dark: 0.25, y: 0.127 });
  }
  if (!skipWrecks) wreckFinish(parts, contacts, map);
  return { parts, contacts };
}

export function createEnvironmentSurfaces(T) {
  const data = buildSurfaceAtlas();
  const albedo = atlasTexture(T, data.albedo, T.SRGBColorSpace);
  const relief = atlasTexture(T, data.relief, T.NoColorSpace);
  albedo.name = 'Boundary City material colour atlas';
  relief.name = 'Boundary City material relief and roughness atlas';
  const mats = new Set();
  const makeMaterial = options => {
    const m = useAtlas(T, new T.MeshStandardMaterial({ map: albedo, roughnessMap: relief, bumpMap: relief,
      bumpScale: 0.1, roughness: 1, envMapIntensity: 0.74, vertexColors: true, ...options }));
    mats.add(m);
    return m;
  };
  const masonry = makeMaterial({});
  const glazing = makeMaterial({ roughness: 0.62, metalness: 0.12, bumpScale: 0.025,
    emissive: 0xf5a653, emissiveMap: albedo, emissiveIntensity: 0.35, envMapIntensity: 0.92 });
  // Sample window lights through the same atlas, tinting through the glass and its outer frame.
  const windowCompile = glazing.onBeforeCompile;
  glazing.customProgramCacheKey = () => 'zr-environment-glazing-1';
  glazing.onBeforeCompile = (shader, renderer) => {
    windowCompile(shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      vec4 inside = zrSampleTile(emissiveMap, vEmissiveMapUv, dFdx(vEmissiveMapUv), dFdy(vEmissiveMapUv));
      totalEmissiveRadiance *= inside.rgb * max(vColor.rgb, vec3(0.03));`);
  };

  const worldMaterials = new Map();
  const restoreWorlds = new Set();
  let houseContacts = null;
  let flatSurfaces = [];
  let activeTerrain = null;
  let ruinLights = null;

  function surfaceHeightAt(x, z) {
    let height = activeTerrain ? activeTerrain.heightAt(x, z) : 0;
    for (const b of flatSurfaces) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) height = Math.max(height, b.maxY);
    return height;
  }

  function applyWorld(world, map, options = {}) {
    if (!world) return () => {};
    const ruins = Array.isArray(options.ruins) ? options.ruins : [];
    activeTerrain = map?.terrain ?? null;
    flatSurfaces = (map?.boxes ?? []).filter(b => !b.collide && b.maxY < .22 && ['road', 'cobble', 'concrete'].includes(b.mat));
    const restores = [];
    const materialKeys = new Map(Object.entries(world.mats).map(([key, mat]) => [mat, key]));
    for (const mesh of world.meshes) {
      const original = mesh.material;
      const key = materialKeys.get(original);
      const config = worldSurface[key];
      if (!config) continue;
      if ((map?.id === 'city' && key === 'leaves') || (map?.terrain && key === '__ground')) {
        const visible = mesh.visible;
        mesh.visible = false;
        restores.push(() => { mesh.visible = visible; });
        continue;
      }
      const [tile, color, units, metalness = 0] = config;
      if (!worldMaterials.has(key)) worldMaterials.set(key, makeMaterial({ color, metalness, bumpScale: key === 'glass' ? 0.02 : 0.11 }));
      mesh.material = worldMaterials.get(key);
      const restoreAttributes = hostAttributes(T, mesh, tile, units);
      // 廃墟に触れる三角形だけ細分化し、屋内度・照り返しを焼いたジオメトリへ差し替える。
      const grown = ruins.length ? subdivideRuinGeometry(T, mesh.geometry, ruins) : null;
      if (grown) {
        const originalGeometry = mesh.geometry;
        mesh.geometry = grown;
        restores.push(() => { mesh.geometry = originalGeometry; grown.dispose(); });
      }
      const restoreProps = map ? fitHostProps(T, mesh, map, key) : null;
      if (restoreProps) restores.push(restoreProps);
      restores.push(() => { mesh.material = original; restoreAttributes(); });
    }
    const scene = world.meshes[0]?.parent;
    if (scene && map?.id === 'city') {
      const { parts, contacts } = streetDressing(map, { skipWrecks: Boolean(options.useRoadPropsGlb) });
      const extras = bakedMeshes(T, parts, null, masonry);
      const shadows = contactDecals(T, contacts);
      for (const mesh of extras) mesh.name = 'Weathered curbs and ruin façades';
      scene.add(...extras, shadows);
      restores.push(() => {
        for (const mesh of [...extras, shadows]) { mesh.removeFromParent(); mesh.geometry.dispose(); }
        shadows.material.dispose();
      });
    }
    if (scene && ruins.length) {
      ruinLights?.dispose();
      const lights = ruinLightCards(T, ruins);
      ruinLights = lights;
      if (lights) {
        scene.add(...lights.meshes);
        restores.push(() => {
          lights.dispose();
          if (ruinLights === lights) ruinLights = null;
        });
      }
    }
    const restore = () => {
      if (!restoreWorlds.delete(restore)) return;
      for (const undo of restores) undo();
    };
    restoreWorlds.add(restore);
    return restore;
  }

  function removeHouseContacts() {
    if (!houseContacts) return;
    const { mesh } = houseContacts;
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
    houseContacts = null;
  }

  function syncHouses(scene, houses) {
    const key = houses.map(h => `${h.id}/${h.x}/${h.z}/${h.yaw}/${h.kind}`).join(',');
    if (houseContacts?.key === key && houseContacts.mesh.parent === scene) return;
    removeHouseContacts();
    if (!houses.length) return;
    const contacts = [];
    for (const h of houses) {
      const yaw = h.yaw || 0;
      contacts.push({ x: h.x, z: h.z, w: 2.82, d: 2.26, yaw, dark: 0.54, y: surfaceHeightAt(h.x, h.z) + .012 });
      if (h.kind === 'bandit') continue;
      const x = h.x + 1.05 * Math.cos(yaw) + 2.35 * Math.sin(yaw);
      const z = h.z - 1.05 * Math.sin(yaw) + 2.35 * Math.cos(yaw);
      contacts.push({
        x, z, w: 0.42, d: 0.34, yaw, dark: 0.49, y: surfaceHeightAt(x, z) + .003,
      });
    }
    const mesh = contactDecals(T, contacts);
    mesh.name = 'House and resident contact shadows';
    scene.add(mesh);
    houseContacts = { mesh, key };
  }

  return {
    applyWorld,
    syncHouses,
    surfaceHeightAt,
    /** 昼夜（period.night）に合わせて光だまり・光の筋をフェードする。 */
    update(period) {
      ruinLights?.update(1 - (period?.night ?? 0));
    },
    buildHouse(kind, seed = 1) {
      const group = new T.Group();
      const bp = buildHousePartBlueprint(kind, seed);
      group.add(...bakedMeshes(T, addHouseFinish(bp.parts, bp.kind), bp.kind, masonry, glazing));
      group.name = `Weathered ${bp.kind} house`;
      return group;
    },
    dispose() {
      removeHouseContacts();
      ruinLights?.dispose();
      ruinLights = null;
      for (const restore of restoreWorlds) restore();
      for (const mat of mats) mat.dispose();
      albedo.dispose();
      relief.dispose();
      mats.clear();
      worldMaterials.clear();
    },
  };
}
