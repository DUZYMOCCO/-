// 旧国道2号・境界北口。中央の核に固定し、外周を拡張しても動かさない。
import { boxMeshes } from '../../zombie-tps/js/world.js?v=46';
import { applyHeightFog } from './render_profile.mjs?v=124';

const ID = 'ab_bus_shelter';
const X = 9.1, Z = -74;
const YAW = -Math.PI / 2;
const W = 5.24, D = 3.64, FLOOR = 0.12, EAVE = 2.55;
const FRONT = 1.38, LEFT = -1.12, RIGHT = 1.65;
const CACHE_U = 0.35, CACHE_V = -0.43;
const stop = { u: 2.77, v: 2.55, y: 2.45, angle: -0.40 };

// ローカル +v が道路方向（世界 -X）、+u が正面から見て右（世界 +Z）。
const world = (u, v) => ({ x: X - v, z: Z + u });

export function buildAbBusShelter(B) {
  if (B.half < 90) return null;
  const details = [];
  const wall = (mat, u, y, v, w, h, d, tint, extra) => {
    const { x, z } = world(u, v);
    B.add(mat, x, y, z, d, h, w, { landmarkId: ID, tint, ...extra });
  };
  // 意匠だけの部品は局所の材質バッチへ。マップの箱数予算やナビを消費しない。
  const prop = (mat, u, y, v, w, h, d, tint, extra) => {
    const { x, z } = world(u, v);
    details.push({ mat, tint, minX: x - d / 2, maxX: x + d / 2, minY: y, maxY: y + h,
      minZ: z - w / 2, maxZ: z + w / 2, ...extra });
  };
  const cement = 0xc2baa4, foot = 0x888d7c, teal = 0x64a59b, steel = 0x485851, rust = 0x966042;

  wall('concrete', 0, 0, 0.03, 4.98, FLOOR, 3.42, 0xb2ae99, { walk: true });
  // 舗装の外に残る乗車口。道路本体には被せない。
  prop('cobble', 0.27, 0.008, 2.30, 3.20, 0.037, 1.31, 0xa89f86);
  prop('concrete', 0.27, 0.04, 1.88, 2.83, 0.034, 0.28, 0x9f9580);
  for (const u of [-0.87, -0.49, -0.11, 0.27, 0.65, 1.03, 1.41]) {
    prop('concrete', u, 0.044, 2.42, 0.29, 0.015, 0.29, 0xb8a163);
  }

  // 三方の壁。腰壁と上枠の間には景色が抜ける型ガラス跡を残す。
  wall('concrete', 0, FLOOR, -1.52, 4.90, 1.15, 0.23, cement);
  wall('concrete', 0, 2.12, -1.52, 4.90, 0.56, 0.23, cement);
  for (const u of [-2.36, 2.36]) {
    wall('concrete', u, FLOOR, -0.02, 0.18, 1.10, 3.04, cement);
    prop('metal', u, 1.18, -0.01, 0.23, 0.08, 2.96, steel);
    wall('metal', u, 2.04, -0.02, 0.18, 0.64, 3.04, teal);
    wall('glass', u, 1.26, -0.78, 0.036, 0.77, 1.30, 0x9caaa0);
    // 割れた道路側の一枚。上下を枠で囲い、中央には錆びた横桟だけ残す。
    wall('metal', u, 1.56, 0.70, 0.06, 0.075, 1.48, steel);
    wall('metal', u, FLOOR, -0.02, 0.18, 2.54, 0.10, steel);
    prop('concrete', u, 0.15, -0.06, 0.195, 0.21, 2.92, foot);
  }
  for (const u of [-2.30, -0.75, 0.75, 2.30]) wall('metal', u, 1.23, -1.52, 0.10, 0.95, 0.20, steel);
  for (const u of [-1.52, 1.52]) wall('glass', u, 1.28, -1.53, 1.42, 0.82, 0.039, 0x9baaa2);
  for (const y of [1.48, 1.77]) wall('metal', 0, y, -1.52, 1.42, 0.05, 0.046, steel);
  prop('metal', 0, 1.23, -1.52, 4.83, 0.075, 0.26, teal);
  prop('concrete', 0, 0.15, -1.52, 4.84, 0.22, 0.25, foot);

  // 正面は北側が掲示板付きの風よけ、南側が細い袖壁。入口は常時開放。
  for (const [a, b] of [[-2.45, LEFT], [RIGHT, 2.45]]) {
    const u = (a + b) / 2, w = b - a;
    wall('metal', u, FLOOR, FRONT, w, 0.96, 0.13, teal);
    wall('glass', u, 1.08, FRONT, w - 0.08, 1.23, 0.065, 0x9aada5);
    prop('metal', u, 1.05, FRONT, w, 0.075, 0.18, steel);
    prop('metal', u, 0.51, FRONT + 0.071, w - 0.13, 0.075, 0.022, 0xd2b780);
    prop('metal', u, FLOOR, FRONT + 0.068, w, 0.17, 0.022, rust);
  }
  for (const u of [-2.37, LEFT - 0.065, RIGHT + 0.065, 2.37]) {
    wall('metal', u, FLOOR, FRONT, 0.13, 2.44, 0.16, teal);
    prop('metal', u, FLOOR, FRONT, 0.15, 0.16, 0.18, rust);
  }
  wall('metal', 0, 2.32, FRONT, 4.93, 0.29, 0.18, steel);

  // 奥が少し高いトタン屋根。直交AABBは低いほうに合わせている。
  const slope = { axis: 'x', lo: 2.72, hi: 2.85, rise: 0.13, all: true };
  wall('metal', 0, EAVE, 0, W, 0.17, D, 0x77847e, { slope });
  const rib = { ...slope, lo: 2.748, hi: 2.878 };
  for (let i = -11; i <= 11; i++) {
    prop('metal', i * 0.226, 2.72, 0, 0.045, 0.028, D - 0.02, i % 5 === 0 ? rust : 0x939387, { slope: rib });
  }
  prop('metal', 0, 2.39, 1.81, W, 0.36, 0.13, teal);
  prop('metal', 0, 2.375, 1.865, W, 0.038, 0.038, rust);
  prop('metal', 0, 2.74, 1.81, W, 0.054, 0.14, steel);
  for (const u of [-2.58, 2.58]) prop('metal', u, 2.54, 0, 0.08, 0.17, D, steel, { slope: { ...slope, lo: 2.71, hi: 2.84 } });
  prop('metal', -2.37, 0.13, -1.55, 0.11, 2.50, 0.11, rust); // 排水管

  // 長椅子。折れた端の奥行きと一部だけ色が落ちた座板。
  wall('none', -0.20, FLOOR, -1.15, 3.72, 0.37, 0.39);
  for (const u of [-1.68, -0.22, 1.37]) {
    prop('metal', u, FLOOR, -1.15, 0.083, 0.35, 0.35, steel);
    prop('metal', u, 0.44, -1.36, 0.068, 0.45, 0.065, steel);
  }
  for (const v of [-1.29, -1.16, -1.03]) prop('plank', -0.20, 0.44, v, v === -1.03 ? 3.56 : 3.72, 0.063, 0.10, v === -1.16 ? 0xcfbb8c : 0xad926e);
  for (const y of [0.66, 0.81]) prop('plank', -0.23, y, -1.36, y === 0.66 ? 3.66 : 3.53, 0.10, 0.05, 0xb49665);
  prop('metal', 0.07, 2.43, -0.14, 1.22, 0.10, 0.21, 0x89948b); // 電源のない蛍光灯カバー
  prop('metal', -1.78, 1.08, 1.456, 1.06, 0.95, 0.065, steel);
  prop('metal', 1.53, 1.33, -1.482, 1.08, 0.56, 0.044, teal);
  wall('metal', stop.u, 0, stop.v, 0.085, 2.14, 0.085, rust);
  prop('concrete', stop.u, 0, stop.v, 0.29, 0.115, 0.28, foot);

  const entry = world((LEFT + RIGHT) / 2, FRONT);
  const a = world(LEFT, FRONT), b = world(RIGHT, FRONT);
  return {
    id: ID, name: '廃バス待合所', x: X, z: Z, w: W, d: D, yaw: YAW, height: 2.878, details,
    entrance: { ...entry, width: RIGHT - LEFT },
    loot: [{ id: `${ID}_cache`, ...world(CACHE_U, CACHE_V), y: FLOOR, radius: 1.02, label: '備蓄ケース', indoorOnly: true, ready: 0 }],
    // 夜のライト OFF でも軒下がほのかに灯る（findCampLight が既存の campLight を再利用する）。
    porchLight: { x: 7.45, y: 2.35, z: -73.74 },
    // 既存の屋内度ベイクに使う。ランプや廃墟の待ち伏せは登録しない。
    interior: { x0: X - FRONT + 0.06, x1: X + 1.40, z0: Z - 2.22, z1: Z + 2.22 },
    top: EAVE, floors: [FLOOR],
    openings: [{ ax: a.x, az: a.z, bx: b.x, bz: b.z, y0: FLOOR, y1: 2.32, sunShaft: false }],
  };
}

const SIGN_SIZE = 1024;
const PANEL = [8, 8, 1008, 96], DISC = [8, 118, 256, 256];
const TIMETABLE = [282, 118, 256, 246], ROUTE = [560, 118, 400, 200];
const cream = '#e5d9b8', ink = '#233b39', mint = '#275c57', ochre = '#cc9a55';
const font = "'Yu Gothic', Meiryo, sans-serif";

function paintSigns(T) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIGN_SIZE;
  const ctx = canvas.getContext('2d');
  let seed = 4734;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const text = (s, x, y, size, color, weight = 700) => {
    ctx.font = `${weight} ${size}px ${font}`; ctx.fillStyle = color; ctx.fillText(s, x, y);
  };
  const rect = (color, ...args) => { ctx.fillStyle = color; ctx.fillRect(...args); };
  const weather = (w, h, n) => {
    for (let i = 0; i < n; i++) {
      rect(i % 2 ? '#402f2453' : '#cfba7f50', random() * w, random() * h, 1 + random() * 13, 0.6 + random() * 2.3);
    }
  };
  const slot = (bounds, paint) => {
    ctx.save(); ctx.translate(bounds[0], bounds[1]); paint(); ctx.restore();
  };
  function bus(color, cutout) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(0, 0, 56, 39, 7); ctx.fill();
    rect(color, 5, 34, 8, 10); rect(color, 43, 34, 8, 10);
    rect(cutout, 7, 9, 42, 14); rect(cutout, 8, 27, 7, 5); rect(cutout, 41, 27, 7, 5);
  }
  slot(PANEL, () => {
    rect(mint, 0, 0, 1008, 96); rect(cream, 5, 5, 998, 2); rect(ochre, 5, 87, 998, 5);
    ctx.save(); ctx.translate(22, 23); ctx.scale(1.18, 1.18); bus(cream, mint); ctx.restore();
    text('境界北口', 111, 67, 66, cream);
    text('K Y O U K A I   N O R T H', 411, 63, 26, cream, 600);
    rect(ochre, 870, 13, 111, 67); text('02', 886, 65, 55, ink);
    weather(1008, 96, 270);
  });
  slot(DISC, () => {
    ctx.beginPath(); ctx.arc(128, 128, 125, 0, Math.PI * 2); ctx.clip();
    rect('#8b583b', 0, 0, 256, 256);
    ctx.beginPath(); ctx.arc(128, 128, 119, 0, Math.PI * 2); ctx.clip();
    rect(cream, 0, 0, 256, 256); rect(mint, 0, 0, 256, 102); rect(ochre, 0, 190, 256, 50);
    ctx.save(); ctx.translate(93, 28); ctx.scale(1.26, 1.26); bus(cream, mint); ctx.restore();
    text('境界北口', 38, 154, 44, ink); text('市営バス', 75, 180, 23, ink);
    text('02', 104, 223, 34, ink); weather(256, 256, 145);
  });
  slot(TIMETABLE, () => {
    rect('#80745b', 0, 0, 256, 246); rect('#d4c49d', 5, 6, 246, 234);
    rect(mint, 13, 14, 230, 35); text('境界北口　時刻表', 22, 39, 22, cream);
    text('02　中央駅・南市場方面', 19, 71, 15, ink);
    for (let i = 0; i < 8; i++) {
      const y = 78 + 17 * i;
      rect(i % 2 ? '#cbbb96' : '#beb491', 15, y, 224, 15);
      text(`${6 + i * 2}     05     23     41     58`, 21, y + 11, 12, ink, 600);
    }
    text('道路状況により遅れることがあります', 16, 230, 11, ink, 600);
    ctx.save(); ctx.translate(157, 166); ctx.rotate(-0.13);
    rect('#b9a685', 0, 0, 75, 41); rect('#d4c8ac', 2, 1, 72, 38); text('運休', 10, 28, 26, '#8c4137');
    ctx.restore(); weather(256, 246, 170);
  });
  slot(ROUTE, () => {
    rect('#897862', 0, 0, 400, 200); rect(cream, 5, 5, 390, 190);
    rect(mint, 12, 12, 376, 41); text('02   旧国道線', 23, 42, 26, cream);
    rect('#9b623a', 40, 106, 310, 6);
    for (const x of [42, 122, 193, 269, 348]) {
      ctx.beginPath(); ctx.arc(x, 109, x === 122 ? 11 : 7, 0, Math.PI * 2);
      ctx.fillStyle = x === 122 ? mint : ink; ctx.fill();
    }
    text('北峠', 26, 95, 16, ink); text('境界北口', 89, 144, 17, ink);
    text('中央駅', 168, 95, 16, ink); text('南市場', 247, 144, 16, ink); text('車庫', 329, 95, 16, ink);
    text('境界市交通局', 265, 179, 15, ink, 600); weather(400, 200, 170);
  });
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function signGeometry(T) {
  const vertex = [], uv = [], indices = [];
  const plate = (u, y, v, w, h, angle, [sx, sy, sw, sh]) => {
    const i = vertex.length / 3, c = Math.cos(angle), s = Math.sin(angle);
    for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const d = (a - 0.5) * w;
      vertex.push(u + d * c, y + (b - 0.5) * h, v - d * s);
      uv.push((sx + 0.5 + a * (sw - 1)) / SIGN_SIZE, 1 - (sy + 0.5 + (1 - b) * (sh - 1)) / SIGN_SIZE);
    }
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  plate(0, 2.58, 1.88, 5.04, 0.283, 0, PANEL);
  plate(-1.78, 1.555, 1.492, 1.00, 0.87, 0, TIMETABLE);
  plate(1.53, 1.61, -1.457, 1.01, 0.49, 0, ROUTE);
  for (const side of [1, -1]) {
    plate(stop.u + side * Math.sin(stop.angle) * 0.028, stop.y,
      stop.v + side * Math.cos(stop.angle) * 0.028, 0.86, 0.86, stop.angle + (side < 0 ? Math.PI : 0), DISC);
  }
  // 古い乗車口の見切りに残った反射帯（標識と同じ薄い反射塗り）。
  for (const u of [LEFT - 0.065, RIGHT + 0.065]) plate(u, 0.96, FRONT + 0.082, 0.065, 0.49, 0, [43, 94, 31, 4]);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(vertex, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}

function makeCache(T) {
  // 物資は一点。胴・蓋・金具は既存の箱形状をインスタンス化して 1 draw。
  const parts = [ // dx, y, dz, w, h, d, color
    [0, .143, 0, .62, .274, .42, 0xa8703c], [0, .277, 0, .654, .06, .454, 0xcb924a],
    [0, .075, 0, .64, .048, .434, 0x635344], [0, .252, .223, .14, .104, .018, 0xceb587],
    [0, .317, -.10, .21, .025, .059, 0x52584f],
    [-.088, .313, -.10, .031, .053, .061, 0x52584f], [.088, .313, -.10, .031, .053, .061, 0x52584f],
    [-.235, .168, .214, .032, .26, .019, 0x867661], [.235, .168, .214, .032, .26, .019, 0x867661],
    [.085, .17, .214, .15, .045, .012, 0xe2c98c],
  ];
  const geo = new T.BoxGeometry(1, 1, 1);
  const mat = applyHeightFog(new T.MeshStandardMaterial({ roughness: .86, metalness: .12 }));
  const cache = new T.InstancedMesh(geo, mat, parts.length);
  const temp = new T.Object3D(), color = new T.Color();
  parts.forEach(([x, y, z, w, h, d, tint], i) => {
    temp.position.set(x, y, z); temp.scale.set(w, h, d); temp.updateMatrix();
    cache.setMatrixAt(i, temp.matrix); cache.setColorAt(i, color.set(tint));
  });
  cache.position.set(CACHE_U, FLOOR, CACHE_V);
  cache.rotation.y = -0.14;
  cache.name = `${ID}_cache`;
  return cache;
}

export function attachAbBusShelter(T, { scene, world: worldMeshes, map }) {
  const shelter = map.roadsideLandmarks?.find((s) => s.id === ID);
  if (!shelter) return null;
  // アトラス処理前に原作の材質バッチを追加する。world がジオメトリの破棄も受け持つ。
  const { meshes } = boxMeshes(scene, shelter.details,
    (key) => worldMeshes.mats[key] ?? worldMeshes.mats.concrete, false);
  worldMeshes.meshes.push(...meshes);
  const root = new T.Group();
  root.name = ID; root.position.set(shelter.x, 0, shelter.z); root.rotation.y = shelter.yaw;
  const mapTex = paintSigns(T);
  // 退色した反射塗装。光源ではなく、月明かりの下でも読める控えめな輝度の下限。
  const mat = applyHeightFog(new T.MeshStandardMaterial({ map: mapTex, roughness: .89,
    emissiveMap: mapTex, emissive: 0xc8ddff, emissiveIntensity: .12, alphaTest: .48 }));
  const signs = new T.Mesh(signGeometry(T), mat), cache = makeCache(T);
  root.add(signs, cache); scene.add(root);
  return {
    sync(field) {
      const loot = field.lootBuildings.find((b) => b.id === ID)?.loot[0];
      cache.visible = !!loot && loot.ready <= field.time;
    },
    dispose() {
      root.removeFromParent(); mapTex.dispose();
      signs.geometry.dispose(); signs.material.dispose();
      cache.dispose(); cache.geometry.dispose(); cache.material.dispose();
    },
  };
}
