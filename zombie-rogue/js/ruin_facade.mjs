// 廃墟の描画専用リファレンス。ローカル座標は +Z が店頭、+Y が上、単位は m。
// 横展開: 棟ごとの builder を BUILDERS に登録する。物理箱、ナビ、物資には書き込まない。
import { applyHeightFog } from './render_profile.mjs?v=113';

const FONT = "'Yu Gothic', Meiryo, sans-serif";
const ATLAS = 1024;
const rng = (initial) => {
  let seed = initial >>> 0;
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
};

/** 同一アトラス内で退色地・文字・腐食を描く。スロット間はミップ用に余白を空ける。 */
export function makeWeatheredSignAtlas(T, panels, createCanvas = () => document.createElement('canvas')) {
  const canvas = createCanvas();
  canvas.width = canvas.height = ATLAS;
  const ctx = canvas.getContext('2d');
  const random = rng(0x3274a);
  const rect = (x, y, w, h, color) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  const slots = Object.create(null);
  for (const { id, bounds: [x, y, w, h], color, damage = 1, paint } of panels) {
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    rect(0, 0, w, h, color);
    const fade = ctx.createLinearGradient(0, 0, w * .27, h);
    fade.addColorStop(0, '#e5d5ac45'); fade.addColorStop(.55, '#a08e6212'); fade.addColorStop(1, '#251f1b5c');
    rect(0, 0, w, h, fade);
    paint({ ctx, w, h, rect, text(value, x, baseline, size, color, weight = 700, maxWidth = w - x) {
      ctx.font = `${weight} ${size}px ${FONT}`;
      ctx.fillStyle = color; ctx.fillText(value, x, baseline, maxWidth);
    } });
    // Oxide runs begin at the fasteners/top lip, with short scratches across the paint.
    for (let i = 0; i < w * .18 * damage; i++) {
      const sx = random() * w, sy = random() < .65 ? random() * h * .12 : random() * h;
      const length = (random() ** 2 * .55 + .015) * h;
      const drip = ctx.createLinearGradient(0, sy, 0, sy + length);
      drip.addColorStop(0, i % 3 ? '#4725188a' : '#a05b358f'); drip.addColorStop(1, '#57372a00');
      rect(sx, sy, .6 + random() ** 2 * 8, length, drip);
    }
    for (let i = 0; i < w * h * .009 * damage; i++) {
      rect(random() * w, random() * h, .6 + random() ** 3 * 16, .6 + random() * 2.1,
        i % 3 ? '#38291d39' : '#ece0b758');
    }
    for (let i = 0; i < w * .045 * damage; i++) {
      const sx = random() * w, sy = (i % 3 ? random() * .12 : .88 + random() * .12) * h;
      ctx.fillStyle = i % 2 ? '#584235' : '#a0785a';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 2 + random() * 13, sy - 2);
      ctx.lineTo(sx + random() * 9, sy + random() * h * .09); ctx.lineTo(sx - 1, sy + 3); ctx.fill();
    }
    ctx.restore();
    slots[id] = [(x + .5) / ATLAS, 1 - (y + h - .5) / ATLAS, (w - 1) / ATLAS, (h - 1) / ATLAS];
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, slots };
}

/** 局所パーツを面属性付きの indexed geometry に結合。材質あたり 1 draw（影パスなし）。 */
export function createFacadeBatch(T, root) {
  const layers = new Map(), textures = new Set(), owned = [];
  const unitBox = new T.BoxGeometry(1, 1, 1), unitPlane = new T.PlaneGeometry(1, 1);
  const matrix = new T.Matrix4(), normalMatrix = new T.Matrix3();
  const p = new T.Vector3(), n = new T.Vector3(), color = new T.Color();
  const dummy = new T.Object3D(), up = new T.Vector3(0, 1, 0), direction = new T.Vector3();
  const identity = new T.Matrix4(), defaultUV = [0, 0, 1, 1];
  let sealed = false, disposed = false;
  function add(layer, geometry, tint, parent, bounds = defaultUV) {
    if (sealed) throw new Error('Ruin facade batch is sealed');
    const { position, normal, uv } = geometry.attributes;
    const { pos, nor, uvs, rgb, indices } = layer;
    const start = pos.length / 3;
    matrix.multiplyMatrices(parent, dummy.matrix);
    normalMatrix.getNormalMatrix(matrix); color.set(tint);
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(matrix);
      n.fromBufferAttribute(normal, i).applyNormalMatrix(normalMatrix);
      pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z);
      uvs.push(bounds[0] + uv.getX(i) * bounds[2], bounds[1] + uv.getY(i) * bounds[3]);
      const shade = n.y < -.5 ? .78 : 1;
      rgb.push(color.r * shade, color.g * shade, color.b * shade);
    }
    for (let i = 0; i < (geometry.index?.count ?? position.count); i++) indices.push(start + (geometry.index?.getX(i) ?? i));
  }
  function scope(parent) {
    const place = (x, y, z, w, h, d, [rx, ry, rz]) => {
      dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz); dummy.scale.set(w, h, d); dummy.updateMatrix();
    };
    const noRotation = [0, 0, 0];
    return {
      box(key, tint, x, y, z, w, h, d, rotation = noRotation) {
        place(x, y, z, w, h, d, rotation); add(layers.get(key), unitBox, tint, parent);
      },
      plate(key, tint, x, y, z, w, h, slot = defaultUV, rotation = noRotation) {
        place(x, y, z, w, h, 1, rotation); add(layers.get(key), unitPlane, tint, parent, slot);
      },
      triangle(key, tint, points) {
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.Float32BufferAttribute(points.flat(), 3));
        geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1], 2));
        geometry.computeVertexNormals();
        place(0, 0, 0, 1, 1, 1, noRotation); add(layers.get(key), geometry, tint, parent);
        geometry.dispose();
      },
      beam(key, tint, a, b, width, depth = width) {
        direction.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const length = direction.length();
        if (!length) return;
        dummy.position.set((a[0] + b[0]) * .5, (a[1] + b[1]) * .5, (a[2] + b[2]) * .5);
        dummy.quaternion.setFromUnitVectors(up, direction.divideScalar(length));
        dummy.scale.set(width, length, depth); dummy.updateMatrix(); add(layers.get(key), unitBox, tint, parent);
      },
      at(x, y, z, rotation = noRotation) {
        place(x, y, z, 1, 1, 1, rotation);
        return scope(new T.Matrix4().multiplyMatrices(parent, dummy.matrix));
      },
    };
  }
  return {
    ...scope(identity),
    material(key, options) {
      if (sealed || layers.has(key)) throw new Error(`Duplicate or sealed facade material: ${key}`);
      const material = applyHeightFog(new T.MeshStandardMaterial({ vertexColors: true, ...options }));
      layers.set(key, { material, pos: [], nor: [], uvs: [], rgb: [], indices: [] });
      if (material.map) textures.add(material.map); // only pass textures owned by this batch
    },
    finish() {
      if (sealed) return;
      sealed = true; unitBox.dispose(); unitPlane.dispose();
      for (const [key, { material, pos, nor, uvs, rgb, indices }] of layers) {
        if (!indices.length) continue;
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        geometry.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
        geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
        geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
        geometry.setIndex(indices); geometry.computeBoundingSphere();
        const mesh = new T.Mesh(geometry, material);
        mesh.name = `Facade ${key}`; root.add(mesh); owned.push(geometry);
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true; root.removeFromParent();
      if (!sealed) { unitBox.dispose(); unitPlane.dispose(); }
      for (const geometry of owned) geometry.dispose();
      for (const { material } of layers.values()) material.dispose();
      for (const texture of textures) texture.dispose();
      root.clear(); layers.clear(); textures.clear(); owned.length = 0;
    },
  };
}

// Host world batches start with one geometry per map material (24 vertices/36 indices per ordinary box).
// Degenerate only the selected index ranges before surface baking. The map boxes, vertex offsets
// (including vehicle references), other buildings, and host resource ownership stay intact.
function maskLegacyBoxes(world, boxes, hidden) {
  const restores = [];
  for (const key of new Set([...hidden].map(b => b.mat))) {
    const list = boxes.filter(b => b.mat === key);
    const geo = world.meshes.find(m => m.material === world.mats[key])?.geometry;
    const index = geo?.getIndex(), position = geo?.getAttribute('position');
    const picks = list.flatMap((box, i) => hidden.has(box) ? [[box, i]] : []);
    // Fail closed if the host layout ever changes; never erase a neighbouring building's faces.
    const matches = ([b, i]) => {
      const base = i * 24;
      return Math.abs(position.getX(base) - b.maxX) < .0001
        && Math.abs(position.getY(base) - b.maxY) < .0001
        && Math.abs(position.getZ(base) - b.maxZ) < .0001
        && index.getX(i * 36) === base;
    };
    if (index?.count !== list.length * 36 || position?.count !== list.length * 24 || !picks.every(matches)) continue;
    const spans = picks.map(([, i]) => {
      const from = i * 36, before = index.array.slice(from, from + 36);
      index.array.fill(before[0], from, from + 36);
      return { from, before };
    });
    index.needsUpdate = true;
    restores.push(() => {
      for (const { from, before } of spans) index.array.set(before, from);
      index.needsUpdate = true;
    });
  }
  return () => restores.forEach(restore => restore());
}

const paper = '#d4c9aa', ink = '#333e39', fadedRed = '#8c4a3d', fadedTeal = '#4d6761';
const STORE_SIGNS = [
  { id: 'header', bounds: [8, 8, 1008, 138], color: '#5c7368', damage: 1.25, paint({ rect, text }) {
    rect(0, 0, 1008, 10, '#b8af90'); rect(0, 119, 1008, 19, '#844e43'); rect(0, 115, 1008, 3, '#b19870');
    rect(30, 24, 83, 79, '#b6ae91'); text('K', 46, 92, 70, fadedTeal);
    text('境界マート', 145, 102, 82, '#e0d3ad');
    text('KYOUKAI MART', 566, 93, 28, '#d5c7a2', 600);
    rect(856, 26, 121, 76, '#b7a980'); text('24H', 865, 86, 53, '#5f453a');
  } },
  { id: 'side', bounds: [8, 170, 170, 146], color: '#a99e80', paint({ rect, text }) {
    rect(8, 8, 154, 37, '#536e65'); text('境界マート', 18, 36, 26, paper);
    text('営業終了', 18, 104, 34, fadedRed); text('STORE CLOSED', 22, 131, 13, ink);
  } },
  { id: 'sale', bounds: [198, 170, 202, 258], color: '#b2a188', paint({ rect, text }) {
    rect(4, 4, 194, 250, '#b4a489'); rect(12, 18, 178, 40, '#83473a');
    text('週末特売', 25, 48, 31, paper); text('SALE', 24, 125, 53, fadedRed);
    text('おにぎり・惣菜', 18, 160, 22, ink); rect(20, 185, 160, 3, '#7e7361');
    text('在庫限り', 57, 224, 22, ink);
  } },
  { id: 'back', bounds: [420, 170, 238, 84], color: '#707e6d', paint({ rect, text }) {
    rect(4, 4, 230, 76, '#9fa28a'); text('STAFF ONLY', 19, 34, 31, ink); text('関係者以外立入禁止', 19, 64, 22, ink);
  } },
  { id: 'exit', bounds: [420, 274, 180, 70], color: '#4a655a', damage: .55, paint({ rect, text }) {
    rect(6, 6, 168, 58, '#526e60'); text('←', 13, 52, 41, paper); text('非常口', 67, 46, 28, paper);
  } },
  { id: 'vending', bounds: [680, 170, 326, 544], color: '#969086', damage: 1.4, paint({ rect, text }) {
    rect(5, 5, 316, 65, '#744637'); text('境界飲料', 26, 52, 39, paper);
    rect(17, 86, 292, 237, '#303333');
    for (const [j, y] of [111, 179, 247].entries()) {
      for (let i = 0; i < 7; i++) {
        const x = 30 + i * 40;
        if ((j * 7 + i) % 4 === 0) continue;
        rect(x, y, 22, 31, ['#77715c', '#5e6b63', '#70605a', '#553d39'][(i + j) % 4]);
        rect(x + 2, y + 9, 18, 5, '#a09578');
      }
      rect(23, y + 35, 275, 9, '#514c44');
    }
    rect(208, 345, 69, 43, '#393f3c'); rect(225, 353, 33, 6, '#1e2325');
    rect(28, 406, 270, 93, '#4e524b'); rect(46, 421, 234, 44, '#252b2a');
    text('取出口', 190, 486, 18, '#a59c86');
  } },
  { id: 'cladding', bounds: [8, 452, 642, 456], color: '#9b9887', damage: 1.8, paint({ rect, w, h }) {
    const random = rng(117);
    for (let i = 0; i < 94; i++) {
      const x = random() * w, y = random() ** 2 * h;
      rect(x, y, 2 + random() * 38, 10 + random() ** 2 * h * .64, i % 2 ? '#6a5c4740' : '#5d674934');
    }
    for (let x = 25; x < w; x += 105) {
      rect(x, 0, 2, h, '#726e6069'); rect(x + 2, 0, 1, h, '#e5d9b54c');
    }
    rect(0, h - 22, w, 22, '#666956');
  } },
  { id: 'register', bounds: [686, 738, 310, 92], color: '#484b42', damage: .8, paint({ rect, text }) {
    rect(14, 13, 185, 64, '#292f2d'); rect(27, 24, 162, 36, '#373d34');
    text('KYOUKAI', 216, 40, 14, '#ada18a'); text('POS-24', 218, 65, 17, '#ada18a');
  } },
];

const STEEL = 0x555b53, EDGE = 0x77776b, RUST = 0x77513c, RED = 0x824c42, TEAL = 0x596f63;
const DARK = 0x343833, DUST = 0x96907d, CEMENT = 0x878375;
const PLAIN = 'paint', METAL = 'metal', INSIDE = 'interior', SIGNS = 'signs', GLASS = 'glass';

function brokenWindow(frame, span, height, pattern) {
  // 窓は面で塞がない。残存片だけを貼り、白い破断面・短い亀裂は受光で出す。
  const cuts = [
    [[-1, 0], [-.63, .17], [-.79, .26], [-1, .63]],
    [[.55, 1], [.83, .88], [.66, .78], [1, .66], [1, 1]],
    [[-1, 1], [-1, .49], [-.84, .59], [-.64, .56], [-.43, 1]],
    [[.19, 0], [.7, .28], [.82, .16], [1, .51], [1, 0]],
  ];
  for (const i of pattern) {
    const points = cuts[i].map(([x, y]) => [x * span / 2, y * height, 0]);
    // 此処で使う輪郭は端からの扇形分割で、抜け側に面を渡さない。
    for (let k = 1; k < points.length - 1; k++) frame.triangle(GLASS, i % 2 ? 0x78988e : 0x728980, [points[0], points[k], points[k + 1]]);
    const first = i === 1 ? 0 : 1, last = i === 1 ? 3 : points.length - 2;
    for (let k = first; k < last; k++) frame.beam(METAL, 0x839b92, points[k], points[k + 1], .007, .009);
  }
}

function coolingUnit(p, x, y, z, ry, indoor = false) {
  const f = p.at(x, y, z, [0, ry, 0]);
  const layer = indoor ? INSIDE : METAL;
  f.box(layer, RUST, 0, .045, 0, 1.15, .09, .67);
  f.box(layer, 0x777a6f, 0, .39, 0, 1.18, .62, .63);
  f.box(layer, 0x9a9280, 0, .715, 0, 1.22, .05, .66);
  f.box(layer, DARK, -.12, .39, .324, .78, .49, .018);
  for (let i = 0; i < 9; i++) f.box(layer, i % 4 ? STEEL : RUST, -.12, .18 + i * .052, .342, .78, .019, .021);
  for (const sx of [-.48, .26]) f.box(layer, EDGE, sx, .39, .36, .035, .5, .022);
  f.box(layer, RUST, .43, .35, .328, .11, .25, .02);
}

function buildStoreFacade(T, p, ruin) {
  const Z = ruin.d / 2, X = ruin.w / 2, H = ruin.height - 1.6;
  const floor = .06, random = rng(0x320246);
  const { texture, slots } = makeWeatheredSignAtlas(T, STORE_SIGNS);
  p.material(PLAIN, { roughness: .92, envMapIntensity: .27 });
  p.material(METAL, { roughness: .75, metalness: .23, envMapIntensity: .32 });
  p.material(INSIDE, { roughness: .88, metalness: .05, envMapIntensity: .12 });
  p.material(SIGNS, { map: texture, roughness: .91, envMapIntensity: .19 });
  p.material(GLASS, { transparent: true, side: T.DoubleSide, forceSinglePass: true, depthWrite: false,
    opacity: .35, roughness: .38, metalness: .16, envMapIntensity: .27 });

  // 錆びた袖壁・腰帯。目地と凹凸はテクスチャと分割した金具を併用。
  for (const side of [-1, 1]) {
    const x = side * (X - 1.49);
    p.plate(SIGNS, 0xcdc6b4, x, 1.49, Z + .016, 2.96, 2.94, slots.cladding);
    p.box(PLAIN, CEMENT, x, .16, Z + .044, 2.94, .30, .09);
    p.box(PLAIN, TEAL, x, .428, Z + .037, 2.96, .194, .054);
    p.box(PLAIN, RED, x, .54, Z + .035, 2.95, .051, .052);
    p.box(METAL, EDGE, side * 3.065, 1.49, Z + .054, .099, 2.98, .119);
    for (const y of [.23, 1.04, 2.3, 2.83]) p.box(METAL, RUST, side * 3.056, y, Z + .121, .032, .027, .017);
  }
  for (const side of [-1, 1]) p.plate(SIGNS, 0xb8b39f, side * (X + .013), 1.36, -.25, 8.38, 2.68,
    slots.cladding, [0, side * Math.PI / 2, 0]);

  // 取り付けレールに残った琺瑯帯看板。右端のパネルだけ浮き、赤い縁が剥がれる。
  const sign = p.at(-.11, 3.49, Z + .123, [-.013, 0, -.014]);
  sign.box(METAL, DARK, 0, 0, 0, 11.54, .94, .16);
  sign.plate(SIGNS, 0xe1d9c6, -.075, .005, .087, 11.31, .815, slots.header);
  for (const y of [-.443, .445]) sign.box(METAL, RUST, -.18, y, .087, 11.04, .047, .098);
  for (const x of [-5.76, -3.91, -.98, 2.95, 5.67]) for (const y of [-.366, .375]) {
    sign.box(METAL, x > 0 ? EDGE : RUST, x, y, .102, .041, .031, .025);
  }
  sign.box(METAL, 0x8d6951, 5.61, -.207, .143, .34, .39, .034, [-.29, .24, -.16]);
  sign.triangle(METAL, RUST, [[4.35, -.402, .092], [4.84, -.404, .096], [4.63, -.29, .105]]);
  sign.box(METAL, STEEL, 1.35, .005, .091, .013, .812, .012);

  // 波板の庇。片側が垂れ、端の破れから受け金物が見える。
  const awning = p.at(-.07, 2.96, Z + .62, [.09, 0, -.011]);
  awning.box(METAL, STEEL, 0, .010, -.515, 7.25, .13, .20);
  for (let i = 0; i < 32; i++) {
    const x = (i - 15.5) * .226;
    const d = i === 25 ? .55 : i === 26 ? .73 : i === 27 ? .93 : 1.24;
    const z = (d - 1.24) / 2;
    awning.box(PLAIN, [0x65736a, 0x6a756b, 0x606a61, 0x796a59][i % 4], x, .022, z, .229, .066, d);
    awning.box(METAL, i % 5 ? EDGE : RUST, x - .083, .061, z, .028, .027, d);
    if (d > 1.1) awning.box(PLAIN, i % 6 === 1 ? RUST : RED, x, -.041, .594, .226, .13, .065);
  }
  awning.box(METAL, RUST, 2.23, -.125, .617, .68, .142, .041, [.32, .12, -.22]);
  for (const x of [-3.38, 3.38]) {
    p.box(METAL, RUST, x, 2.62, Z + .073, .16, .52, .09);
    p.beam(METAL, STEEL, [x, 2.46, Z + .096], [x, 2.86, Z + .955], .08, .095);
  }

  // 全幅 6m の元の開口。両翼にだけ割れたサッシ、中央 ±1.4m は戸・荷物を置かない。
  const F = Z + .009;
  p.box(METAL, STEEL, 0, 2.722, F, 6.08, .144, .145);
  p.box(METAL, DARK, 0, 2.643, F + .017, 3.02, .057, .148);
  p.box(METAL, EDGE, 0, 2.611, F + .057, 3.02, .018, .047);
  p.box(METAL, EDGE, 0, .052, F, 5.99, .047, .15);
  for (const z of [F - .041, F + .044]) p.box(METAL, DARK, 0, .079, z, 5.97, .012, .017);
  for (const side of [-1, 1]) {
    const x = side * 2.25;
    for (const rail of [1.48, 2.33, 2.965]) p.box(METAL, rail === 1.48 ? EDGE : STEEL, side * rail, 1.42, F, .072, 2.55, .085);
    for (const y of [.24, .83]) p.box(METAL, y === .24 ? RUST : STEEL, x, y, F, 1.52, .063, .073);
    brokenWindow(p.at(side * 2.653, .865, F), .57, 1.76, side < 0 ? [0, 1] : [1, 3]);
    brokenWindow(p.at(side * 1.906, .865, F), .76, 1.76, side < 0 ? [2, 3] : [0, 2]);
    brokenWindow(p.at(x, .275, F), 1.42, .52, [0, 3]);
    p.box(METAL, 0x8e8968, side * 1.478, 1.02, F + .049, .041, .24, .011);
  }
  const door = p.at(1.98, .094, F - .18, [-.027, -.17, -.087]);
  for (const x of [-.43, .43]) door.box(METAL, EDGE, x, 1.244, 0, .061, 2.48, .060);
  for (const y of [.055, .83, 2.464]) door.box(METAL, y === .83 ? RUST : STEEL, 0, y, 0, .89, .061, .063);
  door.box(METAL, 0x969283, -.355, 1.109, .044, .045, .187, .05);
  brokenWindow(door.at(0, .866, .006), .80, 1.54, [0, 1]);

  // 軒先。自販機は折れた台座から数度傾く。サイン・商品見本・表示窓は全て受動面。
  const machine = p.at(-4.38, .082, Z + .494, [-.035, .09, -.085]);
  p.box(PLAIN, 0x777568, -4.38, .048, Z + .488, 1.26, .096, .95);
  machine.box(METAL, 0x7e6253, 0, 1.014, 0, 1.04, 2.02, .68);
  machine.box(METAL, RED, -.512, 1.045, .01, .105, 1.94, .707);
  machine.box(METAL, STEEL, 0, .076, .018, 1.085, .155, .709);
  machine.plate(SIGNS, 0xc5baa9, .006, 1.062, .349, .934, 1.844, slots.vending);
  for (const y of [.19, 1.95]) machine.box(METAL, RUST, 0, y, .36, .98, .042, .033);
  p.beam(METAL, DARK, [-4.8, .23, Z + .29], [-5.03, .064, Z + .76], .026);
  p.beam(METAL, DARK, [-5.03, .064, Z + .76], [-5.35, .026, Z + .57], .026);
  coolingUnit(p, 4.48, .045, Z + .39, -.029);
  p.box(PLAIN, CEMENT, 4.48, .025, Z + .39, 1.44, .05, .83);
  p.beam(METAL, RUST, [5.07, .33, Z + .42], [5.35, .33, Z + .13], .044);
  p.beam(METAL, RUST, [5.35, .33, Z + .13], [5.35, 1.87, Z + .13], .044);
  p.beam(METAL, EDGE, [5.35, 1.87, Z + .13], [5.35, 2.09, Z + .028], .044);
  for (const y of [.63, 1.39]) p.box(METAL, EDGE, 5.35, y, Z + .093, .107, .036, .107);
  const fallen = p.at(3.34, .018, Z + 1.12, [-.30, -.36, .19]);
  fallen.box(METAL, STEEL, 0, .434, 0, .63, .819, .045);
  fallen.plate(SIGNS, 0xb6aa92, 0, .47, .028, .576, .531, slots.side);
  fallen.beam(METAL, RUST, [0, .79, -.03], [0, -.02, -.27], .044);
  const bin = p.at(-5.46, .012, Z + .871, [.065, -.17, .058]);
  bin.box(METAL, STEEL, 0, .376, 0, .61, .72, .50);
  bin.box(METAL, EDGE, 0, .742, 0, .662, .07, .557);
  bin.box(METAL, DARK, 0, .575, .253, .406, .13, .024);
  bin.box(METAL, RUST, 0, .099, .255, .599, .078, .019);
  for (let i = 0; i < 12; i++) {
    const x = (i - 5.5) * .35, h = .044 + random() * .017;
    p.box(PLAIN, [CEMENT, 0x92907e, 0x7d796b][i % 3], x, h / 2, Z + .275, .336, h, .47);
    if (i % 4 !== 2) p.box(PLAIN, CEMENT, x + .025, .018, Z + .715, .29, .036, .286, [0, (random() - .5) * .09, 0]);
  }

  // 既存のレジ台コライダーに同じ寸法で納める。天板に dust ridge、引出しにはこじ開け跡。
  const counter = p.at(2.50, floor, 1.15);
  counter.box(INSIDE, 0x6e6757, 0, .427, 0, 2.20, .854, 1.10);
  counter.box(INSIDE, DUST, 0, .867, 0, 2.25, .047, 1.13);
  counter.box(INSIDE, DARK, 0, .09, .554, 2.17, .166, .023);
  counter.box(INSIDE, TEAL, 0, .591, .556, 2.17, .108, .021);
  for (const x of [-.69, 0, .69]) {
    counter.box(INSIDE, 0x7c7160, x, .352, .56, .656, .438, .022);
    counter.plate(SIGNS, 0x8f8068, x, .35, .573, .632, .412, slots.cladding);
    counter.box(INSIDE, STEEL, x, .478, .579, .16, .033, .024);
  }
  counter.box(INSIDE, 0x777465, -.89, .897, -.02, .328, .021, .749);
  counter.box(INSIDE, DARK, -.76, .912, -.022, .028, .014, .703);
  const pos = counter.at(.013, .894, .01, [0, -.171, 0]);
  pos.box(INSIDE, 0x807a68, 0, .08, 0, .66, .16, .534);
  pos.box(INSIDE, DARK, 0, .089, .271, .56, .086, .024);
  pos.box(INSIDE, 0x8c7e64, -.043, .07, .346, .548, .042, .147, [0, -.134, -.07]);
  pos.box(INSIDE, 0x98907d, .015, .193, -.035, .633, .113, .451, [.16, 0, -.04]);
  pos.box(INSIDE, STEEL, -.039, .306, -.102, .584, .142, .132, [-.26, 0, -.04]);
  pos.plate(SIGNS, 0xd0c3aa, -.043, .307, -.034, .556, .128, slots.register, [-.257, 0, -.04]);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
    if ((i + j * 6) % 7 === 0) continue;
    pos.box(INSIDE, i < 4 ? 0x534e44 : 0x827967, -.209 + i * .079, .246 - j * .011, .015 + .064 * j, .058, .018, .044, [.16, 0, 0]);
  }
  counter.plate(SIGNS, 0xa49b88, .82, .897, -.10, .244, .35, slots.sale, [-Math.PI / 2, 0, .21]);

  // 傾きは土台より上だけ。通路と loot 周囲を空け、各棚は壁寄り・売場奥に置く。
  function shelf(x, z, yaw, lean, w) {
    const base = p.at(x, floor, z, [0, yaw, 0]);
    base.box(INSIDE, DARK, 0, .063, 0, w + .118, .126, .59);
    const rack = base.at(0, .117, -.007, [.04, 0, lean]);
    rack.box(INSIDE, 0x655f50, 0, .841, -.227, w, 1.58, .059);
    rack.plate(SIGNS, 0x676258, 0, .841, -.196, w - .02, 1.55, slots.cladding);
    for (const dx of [-w / 2, w / 2]) rack.box(INSIDE, RUST, dx, .815, -.176, .059, 1.70, .124);
    for (const [i, y] of [.10, .49, .88, 1.24, 1.58].entries()) {
      if (lean && i === 3) continue;
      rack.box(INSIDE, i % 2 ? 0x807965 : 0x918673, 0, y, -.01, w, .051, .47);
      rack.box(INSIDE, i % 2 ? TEAL : RED, 0, y + .004, .234, w, .059, .028);
      for (let j = 0; j < 4; j++) {
        if ((i * 3 + j) % 5 > 2) continue;
        rack.box(INSIDE, j % 2 ? DUST : 0xaaa189, (j / 4 - .37) * w, y + .001, .251, .103, .025, .009);
      }
    }
    if (lean) base.box(INSIDE, RUST, .12, .155, .268, w * .86, .042, .274, [.16, .055, -.03]);
  }
  shelf(-4.63, -.75, .39, -.12, 1.43);
  shelf(-2.31, -2.31, -.09, .085, 2.12);
  shelf(-.64, -3.69, .018, 0, 1.36);
  const trim = p.at(0, floor, -4.086);
  trim.box(INSIDE, 0x635f51, 0, .19, 0, 4.69, .23, .022);
  trim.box(INSIDE, 0x655d49, -1.97, 1.00, 0, 4.67, .053, .025);
  for (let i = 0; i < 19; i++) {
    const x = -5.36 + random() * 7.5, top = 3.62 - random() * .17;
    trim.triangle(INSIDE, i % 3 ? 0x726d60 : 0x7e7463,
      [[x - .04, top, -.006], [x + .01, top - .17 - random() ** 2 * .87, -.006], [x + .015, top - .01, -.006]]);
  }
  p.plate(SIGNS, 0xb9aa8d, -3.89, 2.01, -4.082, .78, 1.0, slots.sale, [0, 0, -.079]);
  p.plate(SIGNS, 0xb0a68c, -5.573, 1.74, 1.47, .79, 1.01, slots.sale, [0, Math.PI / 2, .038]);
  p.box(METAL, DARK, -.79, 2.55, F - .073, .536, .198, .044);
  p.plate(SIGNS, 0x998f7e, -.79, 2.55, F - .101, .51, .177, slots.exit, [0, Math.PI, -.021]);
  const stock = p.at(4.13, floor, -3.47);
  for (const x of [-1.24, 1.36]) stock.box(INSIDE, STEEL, x, 1.073, 0, .102, 2.146, .122);
  stock.box(INSIDE, STEEL, .06, 2.139, 0, 2.70, .138, .126);
  stock.plate(SIGNS, 0xb4a890, .055, 2.29, .066, .86, .31, slots.back);
  stock.beam(INSIDE, RUST, [-1.265, 1.87, .01], [-.99, 2.09, .037], .037);
  // ケーシングだけ残った破損灯具。旧発光面は mask し、フィラメントや発光面は作らない。
  for (const x of [-3.2, 0, 3.2]) for (const z of [1.6, -2.2]) {
    p.box(INSIDE, STEEL, x, H - .266, z, 1.36, .197, .373);
    p.box(INSIDE, DARK, x, H - .369, z, 1.192, .018, .223);
    for (const dx of [-.55, .55]) p.box(INSIDE, 0x69685e, x + dx, H - .381, z, .066, .038, .218);
  }
  const carton = (x, z, yaw, crushed) => {
    const c = p.at(x, floor, z, [0, yaw, 0]);
    c.box(INSIDE, 0x7e6b50, 0, .021, 0, .51, .042, .38);
    for (const side of [-1, 1]) {
      c.box(INSIDE, 0x89765b, side * .239, crushed ? .05 : .104, 0, .023, crushed ? .085 : .193, .37);
      c.box(INSIDE, 0x927c5e, 0, .052, side * .17, .47, .103, .019, [side * .23, 0, 0]);
    }
    c.box(INSIDE, 0xa28d70, -.17, crushed ? .086 : .20, -.109, .3, .024, .17, [.26, -.22, .11]);
  };
  carton(-4.76, 2.65, -.29, false); carton(-4.26, 2.45, .86, true); carton(3.79, -1.14, .44, true);
  carton(-2.48, 2.78, .52, true);
  for (let i = 0; i < 18; i++) {
    const x = -2.77 + random() * 1.16, z = 2.51 + random() * .74;
    const f = p.at(x, floor + .004, z, [0, random() * Math.PI * 2, 0]);
    f.triangle(INSIDE, i % 2 ? 0x796c59 : 0x8a8171, [[-.076, 0, -.035], [.08, .009, .064], [.056, random() * .05, -.037]]);
  }
  for (let i = 0; i < 47; i++) {
    const side = i % 2 ? -1 : 1;
    const x = side * (1.46 + 1.36 * random()), z = i < 14 ? 2.13 + .7 * random() : Z - .77 + 1.04 * random();
    const a = .022 + random() * .089, b = .02 + random() * .11;
    const y = z <= Z - .4 ? floor + .004 : .007;
    const shard = p.at(x, y, z, [0, random() * 6.28, 0]);
    shard.triangle(GLASS, i % 6 ? 0x829f91 : 0xafb9a8, [[0, 0, 0], [a, .012, b], [a * .9, 0, -.018]]);
    if (i < 14) shard.triangle(METAL, 0x738f85, [[0, 0, 0], [a, .012, b], [a * .87, .01, b * .93]]);
  }
  // 店内の床目地は薄く。敷居・通路・物資点に立体の障害物を置かない。
  for (let i = 0; i < 13; i++) {
    const x = -5.28 + i * .88;
    p.box(INSIDE, 0x77746a, x, floor + .002, -.04, .013, .002, 8.04);
  }
  for (let i = 0; i < 9; i++) p.box(INSIDE, 0x77746a, 0, floor + .003, -3.56 + i * .88, 11.12, .002, .013);

  // 屋上の作業帯はパラペット際だけ。右の踊り場と (1,-2.2) への横断には何も置かない。
  coolingUnit(p, -4.15, H, -2.7, .23);
  p.beam(METAL, RUST, [-4.7, H + .23, -2.86], [-5.35, H + .105, -3.28], .055);
  p.beam(METAL, RUST, [-5.35, H + .105, -3.28], [-5.35, H + .105, -4.22], .055);
  const steelwork = p.at(-.18, H, Z - .49);
  for (const x of [-2.20, -.71, 2.18]) {
    steelwork.box(METAL, RUST, x, .041, -.13, .34, .082, .315);
    steelwork.beam(METAL, STEEL, [x, .075, -.13], [x + .06, 1.55, .08], .107);
    steelwork.beam(METAL, RUST, [x, .083, -.49], [x + .04, 1.14, .061], .068);
  }
  steelwork.beam(METAL, EDGE, [-2.33, 1.29, .08], [2.41, 1.38, .1], .09);
  steelwork.beam(METAL, RUST, [-2.32, .963, .04], [1.89, 1.011, .094], .076);
  steelwork.box(METAL, RUST, -1.38, 1.182, .126, 1.77, .414, .061, [-.07, -.02, .019]);
  steelwork.box(METAL, 0x5e6358, .6, 1.224, .143, 1.84, .37, .051, [.17, -.028, -.025]);
  for (let i = 0; i < 9; i++) {
    if (i === 5) continue;
    const x = -5.32 + i * 1.32;
    p.box(METAL, i % 3 ? 0x6e6659 : RUST, x, H + .808, Z - .152, 1.308 - random() * .075, .022, .322,
      [0, 0, (random() - .5) * .011]);
  }
  for (const [start, count] of [[-5.48, 8], [-2.51, 6], [1.19, 9], [3.94, 10]]) {
    for (let i = 0; i < count; i++) {
      const x = start + random() * 1.64, w = .028 + random() * .064, h = .027 + random() ** 2 * .29;
      const y = H + .797, z = Z + .007 + i * .0002;
      p.triangle(PLAIN, i % 3 ? 0x7d7362 : RUST, [[x - w, y, z], [x - w * .17, y - h, z], [x + w, y, z]]);
    }
  }
}

function storeLegacyBox(b, r) {
  const x = b.minX - r.x, x1 = b.maxX - r.x, z = b.minZ - r.z, z1 = b.maxZ - r.z;
  const front = r.d / 2, roof = r.height - 1.6;
  if (x < -r.w / 2 - .001 || x1 > r.w / 2 + .001 || z < -front - .001 || z1 > front + 1.101) return false;
  if (b.mat === 'light') return b.maxY < roof && b.minY > roof - .4 && z1 < front;
  if (b.mat === 'glass') return !b.collide;
  if (b.mat === 'concrete') return !b.collide && b.minY === 0 && b.maxY === .18 && x > -3.5 && x1 < .3 && z > 1 && z1 < 4.5;
  if (b.mat === 'dark') return !b.collide && (b.minY >= roof - .23 || z > front - .09 || (b.minY === .95 && z > .8 && z1 < 1.4));
  if (b.mat === 'metal') return (b.minY === 0 && b.maxY === .95 && x > 1.3 && x1 < 3.7 && z > .5 && z1 < 1.8)
    || (!b.collide && ((b.minY > roof + .8 && z > front) || (b.minY === 2.95 && z >= front)));
  return false;
}

const OFFICE_SIGNS = [
  { id: 'header', bounds: [8, 8, 1008, 138], color: '#65685e', damage: 1.4, paint({ rect, text }) {
    rect(0, 0, 1008, 9, '#b4ac95'); rect(0, 120, 1008, 18, '#6f4a3b');
    rect(26, 22, 84, 82, '#b3aa8e'); text('K', 44, 92, 68, '#4f6a60');
    text('境界開発ビル', 138, 102, 82, '#e2d7b6');
    text('KYOUKAI BLDG', 646, 92, 30, '#d6c9a7', 600);
    rect(30, 112, 948, 3, '#a2937a');
  } },
  { id: 'plaque', bounds: [8, 168, 320, 92], color: '#7d7b6c', paint({ rect, text }) {
    rect(5, 5, 310, 82, '#8f8976');
    text('境界開発株式会社', 18, 40, 29, ink); text('KYOUKAI DEVELOPMENT CO.', 19, 68, 15, ink, 600);
  } },
  { id: 'guide', bounds: [344, 168, 200, 248], color: '#8f8672', damage: .85, paint({ rect, text }) {
    rect(6, 6, 188, 236, '#a59c84');
    text('フロア案内', 28, 42, 24, ink); rect(18, 52, 164, 3, '#6d6757');
    text('1F　受付', 22, 96, 23, ink); text('2F　事務室', 22, 138, 23, ink); text('RF　設備', 22, 180, 23, ink);
    text('FLOOR GUIDE', 22, 220, 14, '#5f5949', 600);
  } },
  { id: 'exit', bounds: [560, 168, 186, 72], color: '#4b6156', damage: .5, paint({ rect, text }) {
    rect(5, 5, 176, 62, '#546c60'); text('→', 12, 50, 38, paper); text('非常口', 70, 46, 28, paper);
  } },
  { id: 'closed', bounds: [560, 256, 186, 128], color: '#a3967c', paint({ rect, text }) {
    rect(4, 4, 178, 120, '#a89a7f'); text('立入禁止', 14, 44, 31, fadedRed);
    text('NO ENTRY', 16, 74, 19, ink); text('危険', 16, 108, 24, fadedRed);
  } },
  { id: 'cladding', bounds: [8, 448, 642, 456], color: '#9b9887', damage: 1.8, paint({ rect, w, h }) {
    const random = rng(211);
    for (let i = 0; i < 94; i++) {
      const x = random() * w, y = random() ** 2 * h;
      rect(x, y, 2 + random() * 38, 10 + random() ** 2 * h * .64, i % 2 ? '#6a5c4740' : '#5d674934');
    }
    for (let x = 25; x < w; x += 105) {
      rect(x, 0, 2, h, '#726e6069'); rect(x + 2, 0, 1, h, '#e5d9b54c');
    }
    rect(0, h - 22, w, 22, '#666956');
  } },
  { id: 'panel', bounds: [686, 448, 320, 180], color: '#77796c', damage: 1.1, paint({ rect, text }) {
    rect(6, 6, 308, 168, '#8d8b7a'); text('B1F　機械室', 22, 46, 22, ink); text('1F　受付／応接', 22, 84, 22, ink);
    text('2F　事務室', 22, 122, 22, ink); text('RF　設備', 22, 160, 22, ink);
  } },
];

function buildOfficeFacade(T, p, ruin) {
  const Z = ruin.d / 2, X = ruin.w / 2, F = ruin.floors?.[1] ?? 3.75, TOP = ruin.top ?? F * 2;
  const floor = .06, random = rng(0x33a112);
  const { texture, slots } = makeWeatheredSignAtlas(T, OFFICE_SIGNS);
  p.material(PLAIN, { roughness: .93, envMapIntensity: .26 });
  p.material(METAL, { roughness: .76, metalness: .22, envMapIntensity: .31 });
  p.material(INSIDE, { roughness: .89, metalness: .04, envMapIntensity: .11 });
  p.material(SIGNS, { map: texture, roughness: .92, envMapIntensity: .18 });
  p.material(GLASS, { transparent: true, side: T.DoubleSide, forceSinglePass: true, depthWrite: false,
    opacity: .34, roughness: .39, metalness: .15, envMapIntensity: .26 });

  // 側面の腰壁。正面は窓と入口で細かく割れているので、側面だけ一枚板の褪せた外装に。
  for (const side of [-1, 1]) {
    p.plate(SIGNS, 0xc7c0ae, side * (X + .013), 3.75, 0, 10.4, 7.1, slots.cladding, [0, side * Math.PI / 2, 0]);
    p.box(PLAIN, CEMENT, side * (X + .028), .2, 0, .1, .34, 10.4);
    p.box(PLAIN, TEAL, side * (X + .026), .45, 0, .09, .072, 10.38);
  }

  // エントランス：袖柱・鴨居・少し傾いた企業プレート・取り付けレール看板。
  const FZ = Z + .012;
  for (const side of [-1, 1]) {
    p.box(METAL, EDGE, side * 1.68, 1.31, FZ + .03, .11, 2.62, .07);
    p.box(METAL, RUST, side * 1.68, .28, FZ + .068, .13, .56, .08);
    p.box(METAL, STEEL, side * 1.72, 2.66, FZ + .03, .09, .1, .07);
  }
  p.box(METAL, STEEL, 0, 2.665, FZ + .03, 3.5, .105, .07);
  const plaque = p.at(0, 3.03, FZ + .055, [0, 0, -.012]);
  plaque.box(METAL, DARK, 0, 0, 0, 3.44, .56, .075);
  plaque.plate(SIGNS, 0xd8cfb6, 0, .008, .045, 3.3, .5, slots.plaque);
  const sign = p.at(0, 3.99, FZ + .05, [-.006, 0, -.008]);
  sign.box(METAL, DARK, 0, 0, 0, 6.9, .86, .13);
  sign.plate(SIGNS, 0xddd5bf, 0, .004, .071, 6.7, .74, slots.header);
  for (const y of [-.41, .412]) sign.box(METAL, RUST, 0, y, .072, 6.5, .036, .09);
  for (const x of [-3.1, -1.2, .9, 3.0]) for (const y of [-.33, .34]) sign.box(METAL, EDGE, x, y, .092, .035, .028, .022);
  sign.box(METAL, 0x8b6a52, 3.02, .14, .12, .3, .34, .028, [.32, .18, -.22]);
  sign.triangle(METAL, RUST, [[2.1, -.4, .078], [2.6, -.4, .08], [2.4, -.25, .09]]);

  // 1F・2F の窓サッシと割れガラス。既存の平板ガラスは legacy で抜き、景色が抜ける破断面にする。
  const sash = (cx, y0, w, h, cuts) => {
    const z = Z + .028;
    // 窓の内側は漆黒の見切り板。割れ残りが壁ではなく奥の暗がりに浮かぶ。
    p.plate(INSIDE, 0x14171a, cx, y0 + h / 2, Z + .006, w, h);
    p.box(METAL, EDGE, cx, y0 - .045, z, w + .17, .075, .09);
    p.box(METAL, STEEL, cx, y0 + h + .04, z, w + .17, .07, .09);
    for (const dx of [-w / 2, 0, w / 2]) p.box(METAL, STEEL, cx + dx, y0 + h / 2, z, .055, h, .075);
    p.box(METAL, RUST, cx, y0 + h * .52, z + .032, w, .028, .045);
    for (const [i, cut] of cuts.entries()) {
      brokenWindow(p.at(cx + (i ? 1 : -1) * w * .25, y0, Z + .022), w * .5, h, [cut]);
    }
  };
  sash(-4.6, 1.15, 2.9, 1.4, [0, 2]); sash(4.6, 1.15, 2.9, 1.4, [1, 3]);
  sash(-4.6, F + .95, 3.4, 1.4, [2, 3]); sash(0, F + .95, 3.4, 1.4, [0, 3]); sash(4.6, F + .95, 3.4, 1.4, [1, 2]);

  // 庇の幕板・吊り下げた立入禁止板・軒先の室外機と銅配管。
  const fascia = p.at(0, 2.72, Z + 1.71, [.02, 0, -.014]);
  fascia.box(METAL, STEEL, 0, 0, 0, 5.34, .34, .09);
  fascia.plate(SIGNS, 0xb9b2a0, 0, -.008, .05, 5.2, .29, slots.cladding);
  fascia.box(METAL, RUST, -2.62, .01, .012, .1, .36, .12);
  const notice = p.at(1.36, 2.34, Z + 1.34, [0, .06, .035]);
  notice.box(METAL, DARK, 0, 0, 0, .66, .46, .035);
  notice.plate(SIGNS, 0xb7ab92, 0, .004, .022, .6, .4, slots.closed);
  for (const x of [-.22, .22]) notice.beam(METAL, RUST, [x, .21, 0], [x, .62, -.06], .012);
  coolingUnit(p, 4.86, .075, Z + .58, -.045);
  p.box(PLAIN, CEMENT, 4.86, .032, Z + .58, 1.46, .062, .88);
  p.beam(METAL, RUST, [5.4, .34, Z + .72], [5.4, 1.04, Z + .42], .038);
  p.beam(METAL, RUST, [5.4, 1.04, Z + .42], [6.62, 1.62, Z + .09], .038);
  p.beam(METAL, EDGE, [6.62, 1.62, Z + .06], [6.62, 4.46, Z + .045], .032);
  for (const y of [.62, 1.42, 2.26]) p.box(METAL, EDGE, 6.62, y, Z + .05, .11, .035, .09);
  coolingUnit(p, -5.56, .048, Z + .38, .1);
  p.box(PLAIN, CEMENT, -5.56, .024, Z + .38, 1.32, .048, .8);
  p.beam(METAL, RUST, [-5.56, .6, Z + .2], [-4.95, 1.5, Z + .06], .03);
  const board = p.at(-2.92, .05, Z + 1.16, [-.27, -.21, .15]);
  board.box(METAL, STEEL, 0, .5, 0, .76, .98, .045);
  board.plate(SIGNS, 0xbdb3a0, 0, .53, .028, .66, .76, slots.guide);
  board.beam(METAL, RUST, [-.3, .07, -.05], [-.17, -.01, -.27], .03);
  board.beam(METAL, RUST, [.3, .07, -.05], [.12, -.01, -.3], .03);

  // 屋上：看板の残った鉄骨枠・倒れかけた空調・立て付けの給水管。枠はパラペット際へ寄せ、
  // 屋上の歩行帯（z 3.8〜4.7）と東階段の吹き抜けは空ける。
  const frame = p.at(0, TOP, Z - .42);
  for (const x of [-2.3, -.78, 2.3]) {
    frame.box(METAL, RUST, x, .045, -.12, .32, .09, .3);
    frame.beam(METAL, STEEL, [x, .075, -.12], [x + .04, 1.36, .02], .1);
  }
  frame.beam(METAL, EDGE, [-2.4, 1.18, .03], [2.42, 1.26, .05], .085);
  frame.beam(METAL, RUST, [-2.35, .71, -.02], [2.3, .75, .03], .07);
  frame.box(METAL, RUST, -.6, .98, .075, 2.9, .58, .04, [-.03, .02, .012]);
  frame.box(METAL, 0x5f6359, 1.9, .94, .085, 1.4, .46, .035, [-.12, -.03, 0]);
  coolingUnit(p, 4.45, TOP, -3.35, .19);
  p.box(PLAIN, CEMENT, 4.45, TOP + .02, -3.35, 1.5, .04, .9);
  p.beam(METAL, EDGE, [4.45, TOP + .2, -2.9], [4.45, TOP + .2, -2.0], .16, .16);
  p.beam(METAL, RUST, [-5.85, TOP + .05, 4.75], [-5.85, TOP + 1.3, 4.75], .055);
  p.beam(METAL, RUST, [-5.85, TOP + 1.3, 4.75], [-5.5, TOP + 1.6, 4.42], .055);
  for (const side of [-1, 1]) p.box(METAL, 0x6d6b60, 0, TOP + .876, side * (Z - .18), 13.9, .05, .42);

  // 1F ロビー：受付の前面パネルと天板、壁のフロア案内、消灯した蛍光灯、床のガラス片。
  const counter = p.at(-3.0, floor, 3.85);
  counter.plate(SIGNS, 0xa89d86, 0, .52, .463, 2.36, .84, slots.cladding);
  counter.box(INSIDE, DUST, 0, .996, 0, 2.5, .035, 1.02);
  counter.box(INSIDE, DARK, .45, 1.028, -.1, .5, .06, .42);
  counter.box(INSIDE, 0x8c8271, -.55, 1.058, .12, .32, .02, .44, [0, .22, 0]);
  for (const x of [-.9, 0, .9]) counter.box(INSIDE, 0x776d5c, x, .30, .468, .62, .42, .04);
  const guide = p.at(6.56, 1.62, 1.2, [0, -Math.PI / 2, .02]);
  guide.box(METAL, DARK, 0, 0, 0, .82, 1.06, .06);
  guide.plate(SIGNS, 0xc8bda4, 0, 0, .034, .76, .98, slots.guide);
  p.box(METAL, DARK, -5.62, 2.62, 5.06, .96, .5, .05);
  p.plate(SIGNS, 0xa89d86, -5.62, 2.62, 5.03, .9, .44, slots.panel, [0, Math.PI, 0]);
  // 1F の列は西階段の昇り口を避け、2F の列は屋上階段の吹き抜けを避けた位置に吊る。
  for (const [y, xs] of [[F - .22, [-3.4, .9, 4.5]], [TOP - .22, [-4.2, 0, 4.2]]]) {
    for (const x of xs) for (const z of [2.6, -2.4]) {
      const tilt = x === .9 && z === 2.6 ? [.16, 0, .07] : [0, 0, 0];
      const hang = x === -4.2 && z === -2.4 ? .28 : 0;
      p.box(INSIDE, STEEL, x, y - hang, z, 1.34, .09, .36, tilt);
      p.box(INSIDE, DARK, x, y - hang - .052, z, 1.2, .016, .24, tilt);
      if (hang) for (const dx of [-.55, .55]) p.beam(INSIDE, RUST, [x + dx, y - hang + .045, z], [x + dx, y + .30, z], .016);
    }
  }
  // 2F 事務室：傾いたデスク 2 台と倒れた椅子、壁の非常口プレート。
  function desk(x, y, z, yaw, lean) {
    const d = p.at(x, y, z, [0, yaw, lean]);
    d.box(INSIDE, 0x6f6656, 0, .735, 0, 1.52, .055, .78);
    d.box(INSIDE, 0x7b7261, .02, .70, .03, 1.44, .06, .7, [.05, 0, 0]);
    for (const [dx, dz] of [[-.66, -.3], [.66, -.3], [-.66, .3], [.66, .3]]) d.box(METAL, STEEL, dx, .36, dz, .06, .72, .06);
    d.box(INSIDE, DUST, -.2, .768, -.06, .55, .014, .34, [0, .18, 0]);
    d.box(INSIDE, 0x8d8471, -.18, .778, -.02, .48, .012, .3, [0, -.14, 0]);
    d.box(INSIDE, DARK, .42, .77, -.12, .34, .065, .26, [0, .3, 0]);
    const c = d.at(.1, 0, .66, [0, .52, 1.42]);
    c.box(METAL, STEEL, 0, .28, 0, .44, .05, .44);
    c.box(INSIDE, 0x5b5b52, 0, .52, -.2, .44, .46, .05);
    for (const [dx, dz] of [[-.2, -.2], [.2, -.2]]) c.box(METAL, RUST, dx, .12, dz, .04, .24, .04);
  }
  // 2 台とも 2F 奥の帯（z<-3.9）へ。手前の帯（z=3.8..5.1）は階段間の横断路として空ける。
  desk(-2.6, F + .005, -4.35, .045, .02);
  desk(4.7, F + .005, -4.35, .58, -.035);
  const exit = p.at(3.9, F + 1.78, -5.07, [-.021, 0, 0]);
  exit.box(METAL, DARK, 0, 0, 0, .74, .28, .04);
  exit.plate(SIGNS, 0x9a9584, 0, 0, .022, .68, .24, slots.exit);
  for (let i = 0; i < 9; i++) {
    const x = -5.2 + random() * 10.4, z = -4.2 + random() * 8.6;
    p.box(INSIDE, 0x86806f, x, floor + .002, z, .24, .004, .32, [0, random() * 3, 0]);
  }
  // 床の割れガラス片。受付・2F の物資点から 1.15m 以内には落とさない。
  for (const [y, x0, x1, z0, z1, count] of [[floor + .004, -6, -3.3, 3.55, 4.95, 18],
    [floor + .004, 3.3, 6, 3.55, 4.95, 14], [F + .004, -6, 6, 4.15, 4.95, 16]]) {
    for (let i = 0; i < count; i++) {
      const x = x0 + random() * (x1 - x0), z = z0 + random() * (z1 - z0);
      if ([[-3.4, 4.0], [4.0, 1.4]].some(([kx, kz]) => Math.hypot(x - kx, z - kz) < 1.15)) continue;
      const a = .03 + random() * .11, b = .03 + random() * .13;
      const s = p.at(x, y, z, [0, random() * 6.28, 0]);
      s.triangle(GLASS, i % 5 ? 0x82988e : 0xa9b4a4, [[0, 0, 0], [a, .012, b], [a * .85, 0, -.02]]);
    }
  }
}

function officeLegacyBox(b, r) {
  const x = b.minX - r.x, x1 = b.maxX - r.x, z = b.minZ - r.z, z1 = b.maxZ - r.z;
  const front = r.d / 2;
  // 棟の外へは絶対に触らない。総箱数・当たり判定はそのまま、描画インデックスだけを縮退させる。
  if (x < -r.w / 2 - .001 || x1 > r.w / 2 + .001 || z < -front - .001 || z1 > front + .221) return false;
  if (b.mat === 'light') return b.maxY < (r.height ?? 8.5) + .2;        // 停止した蛍光灯の旧発光面
  if (b.mat === 'glass') return !b.collide;                             // 塞いでいた平板ガラス
  if (b.mat !== 'dark' || b.collide) return false;
  // 窓を囲む旧平板フレーム。新しいサッシと黒い見切りに置き換わる。
  if (z >= front - .09 && z1 <= front + .09 && z1 - z > .1 && z1 - z < .2) return true;
  // 消灯灯具の旧ケーシング（1F/2F 天井の薄い箱）。吊り下げた新しい器具に置き換わる。
  const F = r.floors?.[1] ?? 3.75;
  return Math.abs(z1 - z - .4) < .001 && Math.abs(x1 - x - 1.44) < .001
    && [F - .22, (r.top ?? F * 2) - .22].some(y => Math.abs(b.maxY - y) < .001);
}

const APARTMENT_SIGNS = [
  { id: 'header', bounds: [8, 8, 1008, 138], color: '#717669', damage: 1.35, paint({ rect, text }) {
    rect(0, 0, 1008, 9, '#b6ae96'); rect(0, 120, 1008, 18, '#6d4a3c');
    rect(30, 22, 84, 82, '#b3aa8e'); text('境', 46, 94, 62, '#4f6a60');
    text('境界ハイツ', 140, 102, 80, '#e2d7b6');
    text('KYOUKAI HEIGHTS', 640, 92, 27, '#d6c9a7', 600);
    rect(30, 112, 948, 3, '#a2937a');
  } },
  { id: 'plaque', bounds: [8, 168, 268, 90], color: '#7d7b6c', paint({ rect, text }) {
    rect(5, 5, 258, 80, '#8f8976');
    text('境界ハイツ 1号棟', 16, 38, 26, ink); text('KYOUKAI HEIGHTS', 18, 64, 15, ink, 600);
  } },
  { id: 'post', bounds: [292, 168, 300, 168], color: '#8a8b7d', damage: .9, paint({ rect, text }) {
    rect(6, 6, 288, 156, '#7f8175'); text('集合ポスト', 16, 44, 30, ink); text('MAIL', 206, 42, 24, '#5b5a4d');
    for (let i = 0; i < 12; i++) {
      const x = 12 + (i % 4) * 70, y = 60 + Math.floor(i / 4) * 32;
      rect(x, y, 62, 26, i % 5 === 2 ? '#4b463c' : '#9a988a'); rect(x + 7, y + 7, 48, 3, '#5d5a4c');
      text(String(101 + i), x + 8, y + 23, 15, '#4e4a3f', 600, 46);
    }
  } },
  { id: 'notice', bounds: [8, 352, 300, 168], color: '#a3967c', paint({ rect, text }) {
    rect(4, 4, 292, 160, '#a89a7f'); text('立入禁止', 14, 48, 30, fadedRed); text('NO ENTRY', 16, 78, 18, ink);
    text('管理組合', 16, 116, 20, ink); text('境界ハイツ', 16, 146, 17, ink);
  } },
  { id: 'calendar', bounds: [612, 168, 200, 168], color: '#b3ab96', damage: .7, paint({ rect, text }) {
    rect(8, 8, 184, 46, '#8c5b4a'); text('2021', 20, 42, 30, paper); text('社宅カレンダー', 90, 40, 14, paper);
    for (let w = 0; w < 5; w++) text(['日', '月', '火', '水', '木'][w], 18 + w * 36, 76, 17, ink);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const x = 12 + c * 36, y = 84 + r * 29;
      rect(x, y, 32, 25, (r + c) % 7 === 3 ? '#8c6a55' : '#c9c0ab');
      if ((r * 5 + c) % 5 === 1) rect(x, y, 32, 25, '#8a7f6a55');
    }
  } },
  { id: 'cladding', bounds: [8, 600, 642, 420], color: '#9b9887', damage: 1.8, paint({ rect, w, h }) {
    const random = rng(307);
    for (let i = 0; i < 94; i++) {
      const x = random() * w, y = random() ** 2 * h;
      rect(x, y, 2 + random() * 38, 10 + random() ** 2 * h * .64, i % 2 ? '#6a5c4740' : '#5d674934');
    }
    for (let x = 25; x < w; x += 105) {
      rect(x, 0, 2, h, '#726e6069'); rect(x + 2, 0, 1, h, '#e5d9b54c');
    }
    rect(0, h - 22, w, 22, '#666956');
  } },
  { id: 'r101', bounds: [328, 352, 96, 56], color: '#b9ae93', paint({ text }) { text('101', 8, 42, 38, ink); } },
  { id: 'r102', bounds: [440, 352, 96, 56], color: '#b9ae93', paint({ text }) { text('102', 8, 42, 38, ink); } },
  { id: 'r201', bounds: [552, 352, 96, 56], color: '#b9ae93', paint({ text }) { text('201', 8, 42, 38, ink); } },
  { id: 'r202', bounds: [664, 352, 96, 56], color: '#b9ae93', paint({ text }) { text('202', 8, 42, 38, ink); } },
];

function buildApartmentFacade(T, p, ruin) {
  const X = ruin.w / 2, Z = ruin.d / 2, F = ruin.floors?.[1] ?? 3.6, TOP = ruin.top ?? F * 2;
  const wall = Z - .85, rail = Z + .8;    // 正面外壁の外面と、旧ベランダ手すりと同面（ローカル z=6.70）
  const floor = .06, random = rng(0x33b17);
  const { texture, slots } = makeWeatheredSignAtlas(T, APARTMENT_SIGNS);
  p.material(PLAIN, { roughness: .93, envMapIntensity: .26 });
  p.material(METAL, { roughness: .77, metalness: .21, envMapIntensity: .3 });
  p.material(INSIDE, { roughness: .9, metalness: .04, envMapIntensity: .1 });
  p.material(SIGNS, { map: texture, roughness: .92, envMapIntensity: .18 });
  p.material(GLASS, { transparent: true, side: T.DoubleSide, forceSinglePass: true, depthWrite: false,
    opacity: .33, roughness: .4, metalness: .15, envMapIntensity: .25 });

  // 側面は褪せた外装の一枚板。正面は入口両袖の腰壁だけ塗り直した帯にする。
  for (const side of [-1, 1]) {
    p.plate(SIGNS, 0xc7c0ae, side * (X + .013), 3.6, 0, 9.8, 7.1, slots.cladding, [0, side * Math.PI / 2, 0]);
    p.box(PLAIN, CEMENT, side * (X + .026), .18, 0, .09, .3, 9.8);
    p.box(PLAIN, RUST, side * (X + .024), .41, 0, .08, .06, 9.78);
    p.plate(SIGNS, 0xc1b9a6, side * 2.25, 1.28, wall + .004, 1.66, 2.42);
    p.box(METAL, EDGE, side * 1.44, 1.3, wall + .03, .075, 2.6, .055, [0, 0, side * .006]);
  }

  // 入口：鴨居・錆びた館銘板・住居表示板・割れた硝子の無い開口。
  p.box(METAL, STEEL, 0, 2.63, wall + .028, 3.0, .075, .06);
  const plaque = p.at(0, 2.97, wall + .05, [0, 0, -.007]);
  plaque.box(METAL, DARK, 0, 0, 0, 3.24, .62, .06);
  plaque.plate(SIGNS, 0xd8cfb6, 0, .01, .036, 3.1, .55, slots.header);
  for (const x of [-1.32, 1.32]) plaque.box(METAL, RUST, x, 0, .05, .07, .58, .03);
  p.box(METAL, DARK, 1.72, 1.92, wall + .06, .34, .2, .035);
  p.plate(SIGNS, 0xcabfa4, 1.72, 1.92, wall + .082, .3, .16, slots.plaque);
  const notice = p.at(-2.45, 1.5, wall + .01, [0, 0, .014]);
  notice.box(METAL, DARK, 0, 0, 0, .58, .6, .028);
  notice.plate(SIGNS, 0xb7ab92, 0, 0, .02, .53, .55, slots.notice);

  // 錆びた集合ポスト。3 枚の扉が開き、中は空。番号は受動面に描くだけ。
  const post = p.at(2.35, 1.28, wall + .075);
  post.box(METAL, RUST, 0, 0, 0, 1.0, .74, .13);
  post.plate(SIGNS, 0x9c998a, 0, .03, .072, .94, .68, slots.post);
  for (const y of [-.39, .39]) post.box(METAL, EDGE, 0, y, .01, 1.02, .045, .15);
  for (const x of [-.51, .51]) post.box(METAL, RUST, x, 0, .01, .05, .78, .15);
  for (const [x, y, ry] of [[-.36, .18, .5], [.05, -.16, -.62], [.34, .2, .8]]) {
    const door = post.at(x, y, .09, [0, ry, 0]);
    door.box(METAL, 0x8e7f66, 0, 0, 0, .22, .2, .022);
    door.box(METAL, DARK, 0, -.02, -.032, .19, .15, .012);
  }

  // 1F・2F のサッシ。旧平板ガラスは legacy で抜き、割れ残りだけを枠に貼る。
  const sash = (cx, y0, w, h, cuts) => {
    p.plate(INSIDE, 0x14171a, cx, y0 + h / 2, wall + .006, w, h);
    for (const [y, tint] of [[y0 - .05, EDGE], [y0 + h + .05, STEEL]]) p.box(METAL, tint, cx, y, wall + .012, w + .16, .075, .095);
    for (const dx of [-w / 2, 0, w / 2]) p.box(METAL, STEEL, cx + dx, y0 + h / 2, wall + .012, .05, h, .07);
    p.box(METAL, RUST, cx, y0 + h * .55, wall + .042, w, .026, .04);
    for (const [i, cut] of cuts.entries()) brokenWindow(p.at(cx + (i ? 1 : -1) * w * .25, y0, wall + .024), w * .5, h, [cut]);
  };
  sash(-4.2, 1.1, 2.2, 1.2, [2, 3]); sash(4.2, 1.1, 2.2, 1.2, [0, 2]);
  sash(-4.2, F + .9, 2.4, 1.2, [0, 3]); sash(0, F + .9, 2.4, 1.2, [1, 2]); sash(4.2, F + .9, 2.4, 1.2, [1, 3]);

  // 軒先：ひびの入った庇・垂れた幕板・銅管だけ残った室外機。
  const canopy = p.at(0, 2.78, wall + .34, [.035, 0, -.006]);
  canopy.box(PLAIN, CEMENT, 0, 0, 0, 3.1, .1, .66);
  canopy.box(METAL, STEEL, 0, -.062, .31, 3.06, .055, .06);
  for (const x of [-1.35, 1.35]) canopy.beam(METAL, RUST, [x, .02, .3], [x, -.55, -.28], .032);
  canopy.box(METAL, RUST, -.9, -.09, .33, .62, .12, .05, [.2, .07, -.08]);
  coolingUnit(p, -5.35, .05, wall + .44, .05);
  p.box(PLAIN, CEMENT, -5.35, .025, wall + .44, 1.44, .05, .84);
  p.beam(METAL, RUST, [-5.35, .5, wall + .2], [-5.35, 1.42, wall + .04], .03);
  for (const y of [.62, 1.05]) p.box(METAL, EDGE, -5.35, y, wall + .2, .07, .03, .07);

  // 2F 廊下とベランダ：錆びた縦格子・抜け落ちた桟・傾いた物干し竿と干し布。
  for (let i = 0; i <= 30; i++) {
    if (i % 9 === 4) continue;
    p.box(METAL, i % 3 ? RUST : 0x6d5c4a, -6.2 + i * .42, F + .48, rail, .026, .86, .017, [0, 0, i % 7 === 2 ? .13 : 0]);
  }
  for (const y of [F + .2, F + .84, F + .96]) p.box(METAL, y > F + .9 ? 0x74604d : RUST, 0, y, rail, 12.62, y > F + .9 ? .05 : .032, y > F + .9 ? .06 : .018);
  // 手すり天端に立てた物干し受けと、片側へ傾いた物干し竿・干し布。
  for (const x of [-2.0, 2.5]) p.beam(METAL, RUST, [x, F + .84, rail - .02], [x + (x > 0 ? -.26 : .22), F + 1.92, rail + .05], .026);
  p.beam(METAL, 0x8a7a62, [-1.82, F + 1.86, rail - .02], [-.5, F + 1.66, rail + .02], .013);
  p.beam(METAL, 0x8a7a62, [-.5, F + 1.66, rail + .02], [.9, F + 1.72, rail + .02], .013);
  p.beam(METAL, 0x8a7a62, [.9, F + 1.72, rail + .02], [2.28, F + 1.88, rail + .02], .013);
  p.plate(PLAIN, 0x9a9384, .35, F + 1.5, rail + .02, .52, .44);
  coolingUnit(p, 3.2, F + .01, Z + .3, -.07);
  p.beam(METAL, RUST, [3.2, F + .28, Z + .55], [3.7, F + .5, Z + .68], .022);

  // 1F 玄関ホール：内側の框・部屋番号・朽ちたローテーブル・傾いた本棚・段ボール。
  for (const x of [-1.34, 1.34]) {
    p.box(INSIDE, 0x6f6656, x, 1.12, 4.55, .07, 2.24, .08);
    p.box(INSIDE, RUST, x, .3, 4.58, .11, .12, .05);
  }
  p.box(INSIDE, 0x6f6656, 0, 2.26, 4.55, 2.76, .075, .08);
  // 部屋番号は間仕切りの内側面に貼る（101 は -X 向き、102 は +X 向き）。
  for (const [x, z, ry, slot] of [[-1.213, -1.9, -Math.PI / 2, slots.r101], [3.013, .2, Math.PI / 2, slots.r102]]) {
    const plate = p.at(x, 1.52, z, [0, ry, -.02]);
    plate.box(INSIDE, DARK, 0, 0, 0, .3, .17, .026);
    plate.plate(SIGNS, 0xc3b89e, 0, 0, .015, .26, .135, slot);
  }
  const table = p.at(-4.55, floor, 3.15, [0, .22, 0]);
  table.box(INSIDE, 0x6d6252, 0, .37, 0, 1.15, .05, .72, [.02, 0, -.035]);
  for (const [dx, dz] of [[-.48, -.27], [.48, -.27], [-.48, .27]]) table.box(INSIDE, 0x5d5346, dx, .175, dz, .05, .35, .05);
  table.box(INSIDE, 0x7c7161, .5, .08, .3, .05, .16, .05, [.4, 0, .7]);
  table.box(INSIDE, DUST, -.1, .398, -.03, .5, .012, .3, [0, .2, 0]);
  const rack = p.at(-5.92, floor + .04, 1.8, [0, Math.PI / 2, .09]);
  rack.box(INSIDE, 0x5f5646, 0, .9, -.17, 1.22, 1.76, .06);
  for (const [i, y] of [.14, .6, 1.06, 1.5].entries()) {
    rack.box(INSIDE, i % 2 ? 0x8a7d66 : 0x7a6c56, 0, y, 0, 1.16, .045, .33);
    for (let j = 0; j < 5; j++) {
      if ((i * 5 + j) % 4 === 0) continue;
      rack.box(INSIDE, j % 2 ? 0x6b5f4c : 0x83755c, -.43 + j * .21, y + .1, .01, .05, .17, .26, [0, 0, j % 2 ? .18 : -.14]);
    }
  }
  const carton = (x, z, yaw, crushed) => {
    const c = p.at(x, floor, z, [0, yaw, 0]);
    c.box(INSIDE, 0x7e6b50, 0, .021, 0, .5, .042, .37);
    for (const side of [-1, 1]) {
      c.box(INSIDE, 0x89765b, side * .234, crushed ? .05 : .1, 0, .022, crushed ? .08 : .19, .36);
      c.box(INSIDE, 0x927c5e, 0, .05, side * .166, .46, .1, .018, [side * .23, 0, 0]);
    }
    c.box(INSIDE, 0xa28d70, -.16, crushed ? .082 : .19, -.1, .29, .022, .17, [.26, -.22, .11]);
  };
  carton(-5.5, -3.85, -.31, false); carton(-4.9, -4.05, .72, true); carton(3.9, -4.0, .4, true);

  // 消灯したシーリング。旧発光面は legacy で抜き、ケーシングだけ残す。
  for (const [y, xs] of [[F - .24, [-4.0, 1.6]], [TOP - .24, [-4.0, 1.6]]]) {
    for (const x of xs) for (const z of [2.4, -2.6]) {
      p.box(INSIDE, STEEL, x, y + .04, z, 1.32, .05, .38);
      p.box(INSIDE, DARK, x, y - .012, z, 1.1, .022, .22);
      if (x === 1.6 && z === 2.4) p.box(INSIDE, RUST, x, y - .11, z, 1.1, .04, .2, [.28, 0, .12]);
    }
  }

  // 2F：傾いた棚・壁の古カレンダー・部屋番号・床のガラス片。
  const cupboard = p.at(-.55, F, -3.85, [0, .3, 0]);
  cupboard.box(INSIDE, 0x5d5344, 0, .78, 0, 1.0, 1.5, .42, [0, 0, -.12]);
  cupboard.box(INSIDE, 0x7f7160, 0, 1.52, .01, 1.02, .05, .44, [0, 0, -.12]);
  cupboard.box(INSIDE, 0x6a5f4d, -.2, .9, .23, .5, .36, .02, [0, 0, -.1]);
  p.plate(SIGNS, 0xb0a68c, -2.9, F + 1.35, -4.57, .78, .6, slots.calendar, [0, 0, .012]);
  for (const [x, slot] of [[-4.2, slots.r201], [1.6, slots.r202]]) {
    const plate = p.at(x, F + 1.42, -4.565);
    plate.box(INSIDE, DARK, 0, 0, 0, .3, .17, .026);
    plate.plate(SIGNS, 0xc3b89e, 0, 0, .015, .26, .135, slot);
    p.box(INSIDE, 0x6f6656, x, F + .9, -4.575, .06, 1.8, .05);
  }
  for (let i = 0; i < 40; i++) {
    const upper = i >= 18;
    const x = upper ? -5.6 + random() * 7.6 : (i % 2 ? -5.4 + random() * 2.5 : 3.2 + random() * 2.2);
    const z = upper ? -4.2 + random() * 6.6 : 3.35 + random() * .5;
    if (!upper && z > 4.0) continue;
    if (upper && Math.abs(z - 4.2) < .8) continue;
    const a = .026 + random() * .1, b = .024 + random() * .11;
    const shard = p.at(x, (upper ? F : floor) + .004, z, [0, random() * 6.28, 0]);
    shard.triangle(GLASS, i % 6 ? 0x82988e : 0xa9b4a4, [[0, 0, 0], [a, .012, b], [a * .87, 0, -.02]]);
  }
  // 床の目地は薄く。通路・階段・物資点に立体の障害物は置かない。
  for (let i = 0; i < 11; i++) p.box(INSIDE, 0x77746a, -5.4 + i * 1.04, floor + .002, 0, .012, .002, 8.9);
  for (let i = 0; i < 9; i++) p.box(INSIDE, 0x77746a, 0, floor + .003, -4.0 + i * .98, 11.9, .002, .012);
}

function apartmentLegacyBox(b, r) {
  const x = b.minX - r.x, x1 = b.maxX - r.x, z = b.minZ - r.z, z1 = b.maxZ - r.z;
  // 棟の外へは絶対に触らない。総箱数・当たり判定はそのまま、描画インデックスだけを縮退させる。
  // ベランダ（正面 z 側 1.78m）は建物本体と同じ棟の付属物なので、その分だけ範囲を広げる。
  if (x < -r.w / 2 - .12 || x1 > r.w / 2 + .12 || z < -r.d / 2 - .001 || z1 > r.d / 2 + 1.78) return false;
  const F = r.floors?.[1] ?? 3.6, TOP = r.top ?? F * 2;
  if (b.mat === 'light') return !b.collide && [F - .24, TOP - .24].some(y => Math.abs(b.maxY - y) < .01);
  if (b.mat === 'glass') return !b.collide;                              // 塞いでいた平板ガラス
  if (b.mat === 'metal') {
    // 旧ベランダ手すり（笠木と縦桟）と旧物干し竿は、同じ面に建て直す錆びた格子へ置き換わる。
    const railTop = r.d / 2 + .9;
    if (Math.abs(z1 - railTop) < .06 && z1 - z < .2 && b.minY >= F - .01 && b.maxY <= F + 1.01) return true;
    if (z1 < r.d / 2 + .8 && Math.abs(b.minY - (F + 1.7)) < .02 && b.maxY - b.minY < .06) return true;
    // 旧窓の金属窓台は、新しいサッシの見切りに置き換わる。
    return !b.collide && z1 <= r.d / 2 - .6 && b.maxY - b.minY <= .16;
  }
  if (b.mat !== 'dark' || b.collide) return false;
  // 旧窓枠（正面の平板フレームと方立）は新しいサッシと暗がりに置き換わる。
  if (z1 - z > .09 && z1 <= r.d / 2 - .85 + .1) return true;
  // 消灯灯具の旧笠（発光面のすぐ上の薄板）。
  return [F - .22, TOP - .22].some(y => Math.abs(b.maxY - y) < .001 && b.maxY - b.minY < .03);
}

const WAREHOUSE_SIGNS = [
  { id: 'header', bounds: [8, 8, 1008, 138], color: '#5f6562', damage: 1.5, paint({ rect, text }) {
    rect(0, 0, 1008, 9, '#b0a78c'); rect(0, 120, 1008, 18, '#6c4a38');
    rect(30, 22, 84, 82, '#b4ab8e'); text('倉', 46, 96, 58, '#59685e');
    text('第2整備倉庫', 142, 102, 80, '#ded2ae');
    text('NO.2 DEPOT', 664, 92, 30, '#d3c6a4', 600);
    rect(30, 112, 948, 3, '#9d8f76');
  } },
  { id: 'bay', bounds: [8, 168, 300, 150], color: '#8d8a76', paint({ rect, text }) {
    rect(6, 6, 288, 138, '#9c9681');
    text('BAY-2', 20, 56, 44, '#5d4a3a'); rect(18, 66, 250, 3, '#6f6653');
    text('整備ピット', 20, 112, 30, ink); text('SERVICE PIT', 20, 134, 15, '#5f5949', 600);
  } },
  { id: 'safety', bounds: [320, 168, 240, 220], color: '#a49c84', paint({ rect, text }) {
    rect(4, 4, 232, 212, '#aca286');
    rect(12, 14, 216, 48, '#85503c'); text('安全第一', 27, 50, 35, paper);
    text('ヘルメット', 20, 106, 29, ink); text('着用', 20, 144, 29, ink);
    rect(18, 158, 204, 2, '#6d6757'); text('SAFETY FIRST', 20, 190, 16, '#5f5949', 600);
  } },
  { id: 'restricted', bounds: [576, 168, 250, 170], color: '#a3967c', damage: .9, paint({ rect, text }) {
    rect(4, 4, 242, 162, '#a89a7f'); text('関係者以外', 16, 46, 26, fadedRed);
    text('立入禁止', 16, 84, 30, fadedRed); rect(14, 96, 218, 2, '#7e7361');
    text('NO ADMITTANCE', 16, 124, 16, ink); text('第2整備倉庫', 16, 150, 15, ink);
  } },
  { id: 'stencil', bounds: [840, 168, 176, 176], color: '#8f8977', damage: 1.6, paint({ rect, text }) {
    rect(8, 8, 160, 160, '#b6a97e'); text('02', 30, 118, 92, '#5d4a35');
    text('DEPOT', 34, 150, 22, '#5d4a35', 600);
  } },
  { id: 'cladding', bounds: [8, 368, 642, 456], color: '#9b9887', damage: 1.9, paint({ rect, w, h }) {
    const random = rng(419);
    for (let i = 0; i < 104; i++) {
      const x = random() * w, y = random() ** 2 * h;
      rect(x, y, 2 + random() * 38, 10 + random() ** 2 * h * .64, i % 2 ? '#6a5c4740' : '#5d674934');
    }
    for (let x = 25; x < w; x += 92) {
      rect(x, 0, 2, h, '#726e6069'); rect(x + 2, 0, 1, h, '#e5d9b54c');
    }
    rect(0, h - 22, w, 22, '#666956');
  } },
];

function buildWarehouseFacade(T, p, ruin) {
  const X = ruin.w / 2, Z = ruin.d / 2, TOP = ruin.top ?? 7.2;
  const floor = .06, random = rng(0x33c41);
  const { texture, slots } = makeWeatheredSignAtlas(T, WAREHOUSE_SIGNS);
  p.material(PLAIN, { roughness: .93, envMapIntensity: .26 });
  p.material(METAL, { roughness: .78, metalness: .21, envMapIntensity: .3 });
  p.material(INSIDE, { roughness: .9, metalness: .04, envMapIntensity: .11 });
  p.material(SIGNS, { map: texture, roughness: .92, envMapIntensity: .18 });
  p.material(GLASS, { transparent: true, side: T.DoubleSide, forceSinglePass: true, depthWrite: false,
    opacity: .33, roughness: .4, metalness: .15, envMapIntensity: .26 });

  // 側面は褪せた波板の一枚板。正面は大開口のまわりだけ金物で割る。
  for (const side of [-1, 1]) {
    p.plate(SIGNS, 0xc4bca8, side * (X + .013), 3.42, 0, 11.7, 6.86, slots.cladding, [0, side * Math.PI / 2, 0]);
    p.box(PLAIN, CEMENT, side * (X + .026), .2, 0, .1, .34, 11.7);
    p.box(PLAIN, RUST, side * (X + .024), .44, 0, .08, .07, 11.68);
  }

  // 剥がれかけたステンシル看板。高窓（4.6〜5.9）の上の帯に架ける。
  const sign = p.at(-.15, 6.44, Z + .075, [-.006, 0, -.008]);
  sign.box(METAL, DARK, 0, 0, 0, 11.3, 1.02, .15);
  sign.plate(SIGNS, 0xdad2bb, 0, .004, .082, 11.1, .9, slots.header);
  for (const y of [-.485, .487]) sign.box(METAL, RUST, 0, y, .085, 10.9, .042, .1);
  for (const x of [-5.2, -2.6, 0, 2.6, 5.2]) for (const y of [-.4, .41]) sign.box(METAL, EDGE, x, y, .1, .038, .03, .024);
  sign.box(METAL, 0x8a6a52, 4.9, .16, .13, .32, .36, .03, [.3, .2, -.2]);

  // 大開口：巻き上げシャッターの収納箱、そこで止まったスラット、警戒帯ボラード。
  const hood = p.at(0, 2.95, Z + .17, [0, 0, .004]);
  hood.box(METAL, STEEL, 0, 0, 0, 6.35, .42, .38);
  hood.box(METAL, EDGE, 0, .232, -.02, 6.5, .06, .43);
  hood.plate(SIGNS, 0x9a927c, 0, .02, .196, 2.3, .3, slots.stencil);
  for (const side of [-1, 1]) {
    p.box(METAL, RUST, side * 2.42, 1.32, Z + .062, .13, 2.72, .13);
    p.box(METAL, EDGE, side * 2.42, 2.74, Z + .062, .17, .09, .16);
  }
  for (let i = 0; i < 9; i++) {
    const x = -2.44 + i * .55;
    p.box(METAL, i % 2 ? 0x8f8563 : 0x403b31, x, 2.66 - i * .068, Z + .055, .56, .19, .045);
  }
  const bent = p.at(1.28, 2.14, Z + .07, [.42, .1, -.24]);
  bent.box(METAL, 0x8f8a80, 0, 0, 0, 1.62, .185, .045);
  bent.box(METAL, DARK, 0, -.14, .008, 1.5, .055, .048);
  for (const side of [-1, 1]) {
    const x = side * 3.12;
    p.box(PLAIN, CEMENT, x, .02, Z + .82, .42, .04, .42);
    for (let i = 0; i < 5; i++) p.box(METAL, i % 2 ? 0x8f8563 : 0x403b31, x, .1 + i * .19, Z + .82, .15, .19, .15);
    p.box(METAL, RUST, x, .945, Z + .82, .19, .05, .19);
  }

  // 壁付きの消火器箱・大型換気フードとダクト配管・室外機。
  const ext = p.at(-3.46, 1.22, Z + .052, [0, 0, .01]);
  ext.box(METAL, RED, 0, 0, 0, .44, .86, .16);
  ext.box(METAL, DARK, 0, .03, .086, .34, .56, .02);
  ext.box(METAL, STEEL, .17, 0, .09, .04, .5, .03);
  coolingUnit(p, 5.9, .05, Z + .48, -.04);
  p.box(PLAIN, CEMENT, 5.9, .025, Z + .48, 1.44, .05, .86);
  // 大開口の真上に吊った換気フード。ダクトは右袖へ抜けて軒下まで立ち上がる。
  const vent = p.at(4.45, 3.95, Z + .16);
  vent.box(METAL, STEEL, 0, 0, 0, 1.34, .92, .28);
  vent.box(METAL, DARK, 0, .02, .15, 1.16, .7, .04);
  for (let i = 0; i < 7; i++) vent.box(METAL, i % 3 ? EDGE : RUST, 0, .29 - i * .099, .173, 1.12, .024, .03);
  p.beam(METAL, STEEL, [5.12, 3.95, Z + .14], [6.4, 3.95, Z + .14], .18, .18);
  p.beam(METAL, RUST, [6.4, 3.95, Z + .14], [6.4, 6.2, Z + .14], .18, .18);
  for (const y of [4.0, 6.16]) p.box(METAL, EDGE, 6.4, y, Z + .14, .1, .055, .24);

  // 室内の貼り紙。ロフト下端（2.52）より低い位置にだけ貼る。
  const notice = (x, y, z, ry, slot, w, h) => {
    const n = p.at(x, y, z, [0, ry, .012]);
    n.box(INSIDE, DARK, 0, 0, 0, w + .08, h + .08, .03);
    n.plate(SIGNS, 0xb7ab90, 0, 0, .018, w, h, slot);
  };
  notice(-7.56, 1.86, -4.5, Math.PI / 2, slots.safety, .86, .78);
  notice(1.05, 1.42, -5.57, Math.PI, slots.bay, .94, .46);
  notice(7.56, 1.52, -.5, -Math.PI / 2, slots.restricted, .78, .54);

  // 壁際の傾いた工具棚と作業台。床の歩行帯（x ±0.4〜）には張り出さない。
  const rack = p.at(-7.05, floor, -3.3, [0, Math.PI / 2, .1]);
  rack.box(INSIDE, 0x5f5646, 0, .92, -.14, 1.3, 1.82, .06);
  for (const [i, y] of [.16, .62, 1.08, 1.5].entries()) {
    rack.box(INSIDE, i % 2 ? 0x8b7e66 : 0x7b6d57, 0, y, 0, 1.24, .05, .34);
    for (let j = 0; j < 4; j++) {
      if ((i * 4 + j) % 5 === 0) continue;
      rack.box(INSIDE, j % 2 ? 0x6b5f4c : 0x83755c, -.42 + j * .27, y + .1, .01, .05, .17, .26, [0, 0, j % 2 ? .2 : -.16]);
    }
  }
  const bench = p.at(-5.5, floor, -5.16, [0, .03, 0]);
  bench.box(INSIDE, 0x6e6757, 0, .78, 0, 2.5, .09, .82);
  bench.box(INSIDE, 0x7b7261, .05, .7, .02, 2.3, .07, .7, [.03, 0, .01]);
  for (const [dx, dz] of [[-1.14, -.32], [1.14, -.32], [-1.14, .32], [1.14, .32]]) bench.box(INSIDE, STEEL, dx, .37, dz, .07, .74, .07);
  bench.box(INSIDE, DARK, -.62, .885, -.06, .58, .12, .38);
  bench.box(INSIDE, RED, .72, .885, .04, .5, .15, .34, [0, .22, 0]);
  bench.box(INSIDE, DUST, .1, .836, .12, .8, .012, .4, [0, .1, 0]);

  // 木製パレットと金属樽は隅だけ。入口中央と階段・物資点の回りは空ける。
  const pallet = (x, z, yaw) => {
    const q = p.at(x, floor, z, [0, yaw, 0]);
    for (const dx of [-.62, 0, .62]) q.box(INSIDE, 0x8a7250, dx, .052, 0, .16, .104, 1.22);
    for (const dz of [-.5, -.17, .17, .5]) q.box(INSIDE, 0x7c6647, 0, .129, dz, 1.4, .05, .17);
    q.box(INSIDE, 0x94795a, -.1, .176, -.2, .8, .09, .56, [.05, .18, .04]);
  };
  pallet(-6.75, 1.9, .22); pallet(-6.55, .62, -.14);
  const drum = (x, z, y, tilt) => {
    const d = p.at(x, y, z, [0, 0, tilt]);
    d.box(INSIDE, 0x5c6570, 0, .44, 0, .58, .88, .58);
    for (const yy of [.18, .53, .76]) d.box(INSIDE, 0x6e7883, 0, yy, 0, .62, .05, .62);
    d.box(INSIDE, RUST, .1, .885, .1, .3, .03, .26, [.2, 0, .12]);
  };
  drum(-6.9, 3.05, floor, 0); drum(-6.42, 3.44, floor, .04); drum(-6.6, 2.68, floor + .06, .03);
  drum(6.62, -4.35, floor, 0); drum(6.05, -4.72, floor, -.05);

  // 消灯した吊り下げ高天井ランプ。ケーシングだけを残し、旧発光面は legacy で抜く。
  for (const x of [-4.6, 0, 4.6]) for (const z of [2.0, -1.0]) {
    p.box(INSIDE, STEEL, x, TOP - .44, z, 1.2, .14, .34);
    p.box(INSIDE, DARK, x, TOP - .53, z, 1.0, .08, .24);
    p.beam(INSIDE, RUST, [x, TOP - .37, z], [x, TOP + .02, z], .028);
  }

  // 高窓：旧平板ガラスは legacy で抜き、桟と割れ残りだけを残す。
  for (const side of [-1, 1]) {
    const zw = side * (Z - .05);
    for (const x of [-6.4, -4.2, -2.0, .2, 2.4, 4.6]) {
      p.box(METAL, EDGE, x, 5.25, zw, .05, 1.3, .05);
      for (let k = 0; k < 2; k++) {
        const a = .02 + random() * .06, b = .05 + random() * .095, px = x - .8 + random() * 1.3;
        const points = side < 0 ? [[px, 4.6, zw], [px + a, 4.6 + b, zw], [px - a, 4.62, zw]]
          : [[px, 4.6, zw], [px - a, 4.6 + b, zw], [px + a, 4.62, zw]];
        p.triangle(GLASS, k % 2 ? 0x82988e : 0xa9b4a4, points);
      }
    }
    p.box(METAL, EDGE, 0, 4.56, zw, 13.4, .06, .07);
    p.box(METAL, EDGE, 0, 5.94, zw, 13.4, .06, .07);
  }

  // 油染み・削り屑。床に薄く敷くだけで、歩行の障害物にはしない。
  for (let i = 0; i < 26; i++) {
    const x = -7.0 + random() * 14, z = -5.0 + random() * 9.6;
    if (Math.hypot(x - 1.4, z - 1.4) < 1.1) continue;
    p.box(INSIDE, i % 3 ? 0x7d7a6e : 0x64615a, x, floor + .002, z,
      .1 + random() * .62, .003, .1 + random() * .5, [0, random() * 3, 0]);
  }
  for (let i = 0; i < 14; i++) {
    const x = -6.2 + random() * 12.4, z = -4.4 + random() * 8.8;
    p.triangle(INSIDE, i % 3 ? 0x7a7365 : RUST,
      [[x, floor + .004, z], [x + .03 + random() * .1, floor + .01, z + .02 + random() * .09], [x + .02, floor + .004, z - .02]]);
  }
}

function warehouseLegacyBox(b, r) {
  const x = b.minX - r.x, x1 = b.maxX - r.x, z = b.minZ - r.z, z1 = b.maxZ - r.z;
  const TOP = r.top ?? 7.2;
  // 棟の外へは絶対に触らない。総箱数・当たり判定はそのまま、描画インデックスだけを縮退させる。
  if (x < -r.w / 2 - .001 || x1 > r.w / 2 + .001 || z < -r.d / 2 - .001 || z1 > r.d / 2 + .001) return false;
  if (b.mat === 'light') return b.maxY < TOP && b.minY > TOP - .45;   // 旧吊り下げランプの旧発光面
  if (b.mat === 'glass') return !b.collide;                            // 高窓を塞いでいた平板ガラス
  return false;
}

// 色・形状だけを作る builder と、置き換える旧描画箱。電気・物資・当たり判定の正本は変更しない。
const BUILDERS = new Map([
  ['store', { build: buildStoreFacade, legacy: storeLegacyBox }],
  ['office', { build: buildOfficeFacade, legacy: officeLegacyBox }],
  ['apartment', { build: buildApartmentFacade, legacy: apartmentLegacyBox }],
  ['warehouse', { build: buildWarehouseFacade, legacy: warehouseLegacyBox }],
]);

export function attachRuinFacades(T, { scene, world, map }) {
  const root = new T.Group(); root.name = 'Ruin facades';
  const batches = [], ids = new Set(), hidden = new Set();
  let restoreLegacy, disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true; root.removeFromParent(); restoreLegacy?.();
    for (const batch of batches) batch.dispose();
    batches.length = 0; ids.clear(); root.clear();
  }
  try {
    for (const ruin of map.ruins ?? []) {
      const spec = BUILDERS.get(ruin.kind);
      if (!spec || ids.has(ruin.id)) continue;
      const local = new T.Group(); local.name = ruin.id; local.position.set(ruin.x, 0, ruin.z);
      const batch = createFacadeBatch(T, local); batches.push(batch);
      spec.build(T, batch, ruin); batch.finish(); root.add(local); ids.add(ruin.id);
      for (const b of map.boxes ?? []) if (spec.legacy(b, ruin)) hidden.add(b);
    }
    if (world && hidden.size) restoreLegacy = maskLegacyBoxes(world, map.boxes, hidden);
    if (batches.length) scene.add(root);
    return { root, includes: (id) => ids.has(id), dispose };
  } catch (error) {
    dispose(); throw error;
  }
}
