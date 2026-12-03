// 廃墟の描画専用リファレンス。ローカル座標は +Z が店頭、+Y が上、単位は m。
// 横展開: 棟ごとの builder を BUILDERS に登録する。物理箱、ナビ、物資には書き込まない。
import { applyHeightFog } from './render_profile.mjs?v=40';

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

// 色・形状だけを作る builder と、置き換える旧描画箱。電気・物資・当たり判定の正本は変更しない。
const BUILDERS = new Map([['store', { build: buildStoreFacade, legacy: storeLegacyBox }]]);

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
