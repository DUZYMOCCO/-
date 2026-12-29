// 美原の祝祭装飾。面の陰影を頂点色に焼き、旗と観客の動きだけを頂点シェーダーで加える。
import * as T from '../vendor/r188/three.module.min.js';

export const colors = ['#ff3159', '#ffba24', '#00d9c5', '#fff2ce', '#3784ff', '#ff688f'];
const { PI, sin, cos } = Math;
const ink = '#121c46', white = '#fff6dc', gold = '#ffcc41';

export function makeAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1536;
  canvas.height = 768;
  const c = canvas.getContext('2d');
  function poly(color, ...points) {
    c.fillStyle = color;
    c.beginPath();
    for (const p of points) c.lineTo(...p);
    c.closePath();
    c.fill();
  }
  function checks(x, y, size, cols, rows) {
    c.fillStyle = white;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      if ((i + j) % 2 === 0) c.fillRect(x + size * i, y + size * j, size, size);
    }
  }
  function sun(x, y, radius) {
    c.save();
    c.translate(x, y);
    for (let i = 0; i < 16; i++) {
      c.rotate(PI / 8);
      poly(i % 2 ? gold : white, [-4, -radius * .67], [0, -radius], [4, -radius * .67]);
    }
    c.fillStyle = gold;
    c.beginPath(); c.arc(0, 0, radius * .54, 0, 2 * PI); c.fill();
    c.fillStyle = '#ff573f';
    c.beginPath(); c.arc(0, 0, radius * .38, 0, 2 * PI); c.fill();
    c.restore();
  }
  c.fillStyle = ink;
  c.fillRect(0, 0, 1536, 768);
  for (const flip of [false, true]) {
    c.save();
    if (flip) { c.translate(1536, 0); c.scale(-1, 1); }
    poly('#e82550', [0, 0], [332, 0], [166, 256], [0, 256]);
    poly('#05bcae', [0, 0], [223, 0], [0, 144]);
    poly(gold, [336, 0], [346, 0], [180, 256], [170, 256]);
    checks(0, 152, 34, 4, 3);
    sun(164, 103, 90);
    c.restore();
  }
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.font = '900 126px "Yu Gothic", Meiryo, sans-serif';
  c.lineWidth = 6;
  c.strokeStyle = white;
  c.fillStyle = white;
  c.strokeText('所沢ドライブフェス', 768, 153, 930);
  c.fillText('所沢ドライブフェス', 768, 153, 930);
  c.font = 'bold 36px Arial';
  c.fillStyle = gold;
  c.fillText('T O K O R O Z A W A    •    D R I V E    F E S T A', 768, 219);
  c.fillRect(0, 0, 1536, 9);
  c.fillRect(0, 247, 1536, 9);

  // 下段左は縦長の旗4種、右は沿道幕。文字を入れず逆側からも使える柄にする。
  for (let i = 0; i < 4; i++) {
    const x = 192 * i;
    c.save(); c.translate(x, 256);
    c.beginPath(); c.rect(0, 0, 192, 512); c.clip();
    const base = ['#f7234c', '#00bdb4', '#ff9b19', '#2652cc'][i];
    c.fillStyle = base; c.fillRect(0, 0, 192, 512);
    poly(ink, [0, 0], [192, 0], [192, 60], [0, 133]);
    poly(ink, [0, 347], [192, 300], [192, 512], [0, 512]);
    sun(96, 208, 88);
    for (const y of [316, 349]) poly(white, [0, y], [192, y - 64], [192, y - 46], [0, y + 18]);
    checks(0, 416, 32, 6, 3);
    c.restore();
  }
  for (let row = 0; row < 2; row++) {
    c.save(); c.translate(768, 256 + 256 * row);
    c.fillStyle = row ? '#008b90' : '#d61944';
    c.fillRect(0, 0, 768, 256);
    poly(ink, [0, 0], [416, 0], [240, 256], [0, 256]);
    checks(0, 0, 64, 3, 4);
    for (let j = 0; j < 3; j++) {
      const x = 382 + j * 113;
      poly(j === 2 ? gold : white, [x, 34], [x + 66, 34], [x + 139, 128],
        [x + 66, 222], [x, 222], [x + 72, 128]);
    }
    c.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

// A positive motion value is a waving arm, a negative value is fabric pinned along one edge.
export function festivalMaterial(time, map = null) {
  const mat = new T.MeshBasicMaterial({ map, vertexColors: true, side: T.DoubleSide, toneMapped: false });
  mat.onBeforeCompile = shader => {
    shader.uniforms.festivalTime = time;
    shader.vertexShader = 'uniform float festivalTime; attribute float motion;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float phase = festivalTime * 4.2 + position.x * 1.3 + position.z * 0.8;
        if (motion > 0.) {
          transformed.x += motion * sin(phase);
          transformed.y += motion * 0.44 * cos(phase * 1.7);
        } else if (motion < 0.) {
          transformed.x += motion * sin(phase + position.y * 3.2);
          transformed.z += motion * 0.62 * cos(phase + position.y * 2.5);
        }
      `);
  };
  return mat;
}

export function makeBatch() {
  const xyz = [], rgb = [], index = [], motion = [], uv = [];
  const color = new T.Color();
  function point([x, y, z], tint, shade = 1, wave = 0, u = 0, v = 0) {
    xyz.push(x, y, z);
    color.set(tint).multiplyScalar(shade);
    rgb.push(color.r, color.g, color.b);
    motion.push(wave);
    uv.push(u, v);
    return motion.length - 1;
  }
  function quad(a, b, c, d, tint, wave = 0, rect, waveTop = 0) {
    const [l, t, r, bot] = rect || [0, 0, 0, 0];
    const i = point(a, tint, 1, waveTop, l / 1536, 1 - t / 768);
    point(b, tint, 1, waveTop, r / 1536, 1 - t / 768);
    point(c, tint, 1, wave, r / 1536, 1 - bot / 768);
    point(d, tint, 1, wave, l / 1536, 1 - bot / 768);
    index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  // Stacked elliptic sections [x, y, z, rx, rz, brightness, wave], also used for slanted limbs.
  function rings(sections, tint, n = 7) {
    const start = motion.length;
    for (const [x, y, z, rx, rz, shade = 1, wave = 0] of sections) {
      const row = motion.length;
      for (let j = 0; j < n; j++) {
        const a = j * 2 * PI / n;
        const i = point([x + rx * cos(a), y, z + rz * sin(a)], tint, shade * (.84 + .22 * cos(a + .45)), wave);
        if (row > start) {
          const next = row + (j + 1) % n;
          index.push(i - n, i, next, next, next - n, i - n);
        }
      }
    }
    for (let i = 1; i < n - 1; i++) {
      const end = motion.length - n;
      index.push(start, start + i, start + i + 1, end, end + i + 1, end + i);
    }
  }
  function ball(x, y, z, rx, ry, rz, tint, wave = 0, n = 7) {
    rings([-.92, -.52, .24, .82, .99].map(h => {
      const r = Math.sqrt(1 - h * h);
      return [x, y + h * ry, z, r * rx, r * rz, 1 + h * .38, wave];
    }), tint, n);
  }
  function mesh(mat) {
    const geom = new T.BufferGeometry();
    geom.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
    geom.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    geom.setAttribute('motion', new T.Float32BufferAttribute(motion, 1));
    if (mat.map) geom.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    geom.setIndex(index);
    geom.computeBoundingSphere();
    geom.boundingSphere.radius += .4;
    return new T.Mesh(geom, mat);
  }
  return { quad, rings, ball, mesh };
}

const shirts = ['#ffe13a', '#f22c55', '#2aaae0', '#39478b', '#00c5a4', '#ff8042', '#fff2ce', '#9a77e9', '#fa8fa0'];
const skinTones = ['#ffcd98', '#f6b582', '#ca8256', '#efae80', '#ffdfba'];
const hairTones = ['#261f2c', '#442c28', '#171829', '#673b29', '#8f5a30'];
const jeans = ['#222847', '#43496e', '#12609d', '#705057', '#204964'];

export function spectator(batch, far, { x, y, z, side, h }, random) {
  const pick = arr => arr[Math.floor(random() * arr.length)];
  const shirt = pick(shirts), skin = pick(skinTones), hair = pick(hairTones);
  const pants = pick(jeans), accent = pick(colors);
  const face = -side;
  const section = (u, v, w, rx, rz, shade, wave) =>
    [x + u * h, y + v * h, z + face * w * h, rx * h, rz * h, shade, wave];
  const box = (u, v, w, width, height, tint, wave = 0) => {
    const p = (dx, dy) => [x + (u + dx * width) * h, y + (v + dy * height) * h, z + face * w * h];
    batch.quad(p(-.5,.5), p(.5,.5), p(.5,-.5), p(-.5,-.5), tint, wave, null, wave);
  };
  const cap = random() < .42;
  const both = random() < .32;
  const raised = random() < .5 ? 1 : -1;
  const lean = random() * .11 - .055;
  const width = .19 + random() * .047;
  // The same person's colours and raised hand in the distant crowd, in 14 triangles.
  for (const axis of [0, 1]) {
    function panel(lo, hi, w, tint) {
      const at = (u, v) => [x + u * axis * h, y + v * h, z + u * (1 - axis) * h];
      far.quad(at(-w, hi), at(w, hi), at(w, lo), at(-w, lo), tint);
    }
    panel(.04, .77, .154, pants);
    panel(.75, 1.35, width, shirt);
    panel(1.35, 1.65, .146, cap ? accent : skin);
  }
  far.quad([x + raised * .29, y + 1.9 * h, z - .07], [x + raised * .29, y + 1.9 * h, z + .07],
    [x + raised * .13, y + 1.26 * h, z + .07], [x + raised * .13, y + 1.26 * h, z - .07], skin, 0, null, .14);
  for (const s of [-1, 1]) {
    const u = s * (.119 + random() * .041);
    batch.rings([section(u, .02, .04, .085, .142, .54), section(u, .105, .032, .076, .11, .94)], white, 5);
    batch.rings([section(u, .08, 0, .075, .077, .58), section(s * .094, .82, 0, .105, .117, .94)], pants, 5);
    const up = both || s === raised;
    const ex = lean + (width + .103) * s;
    const ey = up ? 1.485 + random() * .11 : .99;
    const hx = ex + s * (random() * .18 - .08);
    const hy = ey + (up ? .24 : -.19);
    const wave = up ? .13 + random() * .06 : 0;
    batch.rings([section(lean + s * (width - .045), 1.265, 0, .106, .098, 1.15),
      section(ex, ey, .044, .074, .081, .89, wave * .44)], shirt, 5);
    batch.rings([section(ex, ey, .044, .057, .059, .87, wave * .44),
      section(hx, hy, .132, .053, .062, 1.05, wave)], skin, 5);
    batch.rings([section(hx, hy - .038, .132, .073, .071, .8, wave),
      section(hx, hy + .083, .132, .055, .057, 1.16, wave)], skin, 5);
    if (up && random() < .64) {
      const pennant = random() < .53;
      batch.rings([section(hx, hy, .132, .017, .017, 1, wave),
        section(hx, hy + (pennant ? .45 : .31), .132, .027, .026, 1.5, wave)], pennant ? white : accent, 4);
      if (pennant) {
        box(hx + s * .147, hy + .346, .132, .3, .185, accent, wave);
        box(hx + s * .147, hy + .346, .136, .078, .078, white, wave);
      }
    }
  }
  batch.rings([section(0, .72, 0, width, .139, .53), section(lean, 1.29, .014, width, .146, 1.07),
    section(lean, 1.365, .022, .09, .096, 1.2)], shirt);
  box(lean, 1.24, .17, .292, .065, white);
  box(lean - .086, 1.136, .169, .068, .232, accent);
  batch.ball(x + lean * h, y + 1.484 * h, z + face * .054 * h, .154 * h, .183 * h, .153 * h, skin, 0, 8);
  batch.rings([section(lean, 1.47, .015, .163, .128, .65),
    section(lean, 1.592, .043, .171, .17, .85), section(lean, 1.682, .033, .097, .096, 1.18)], hair);
  if (cap) {
    batch.rings([section(lean, 1.592, .036, .179, .178), section(lean, 1.7, .024, .113, .124, 1.3)], accent);
    batch.rings([section(lean, 1.581, .202, .17, .111), section(lean, 1.609, .202, .17, .11)], accent);
  }
  for (const s of [-1, 1]) box(lean + s * .057, 1.497, .205, .026, .036, ink);
  box(lean, 1.418, .202, .073, .043, '#852a3f');
  box(lean, 1.436, .204, .071, .014, white);
}
