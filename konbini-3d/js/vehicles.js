/** 所沢の車両。単位 m、+Z が前。断面から面を張り、同一材質を一つにまとめる。 */
import * as THREE from '../vendor/r188/three.module.min.js';

export const CARS = [
  // 半幅・半長・車高・車輪半径・車軸位置・窓下端・後窓下/上・前窓上/下
  {
    id: 'gt',
    label: 'クーペ',
    color: 0xe32636,
    w: 0.934,
    l: 2.28,
    h: 1.34,
    r: 0.34,
    axle: 1.38,
    belt: 0.89,
    cabin: [-1.81, -0.83, 0.12, 1.09],
    plate: '86-04',
  },
  {
    id: 'trail',
    label: 'SUV',
    color: 0x16769c,
    w: 0.923,
    l: 2.24,
    h: 1.69,
    r: 0.366,
    axle: 1.36,
    belt: 1.01,
    cabin: [-2.015, -1.68, 0.41, 1.26],
    plate: '35-81',
  },
  {
    id: 'box',
    label: '軽ワゴン',
    color: 0xeab057,
    w: 0.74,
    l: 1.69,
    h: 1.79,
    r: 0.286,
    axle: 1.066,
    belt: 0.93,
    cabin: [-1.487, -1.38, 0.77, 1.31],
    plate: '29-12',
  },
];
const mix = (a, b, t) => a + (b - a) * t;
const seq = (n, lo = 0, hi = 1) => Array.from({ length: n + 1 }, (_, i) => mix(lo, hi, i / n));
const sides = [-1, 1];
const { sin, cos, abs, pow, PI } = Math;

// Each patch has its own smoothing boundary. Wind the grid toward its outside normal.
class Panels {
  constructor() {
    this.xyz = [];
    this.uv = [];
    this.indices = [];
  }
  patch(us, vs, point, out) {
    const start = this.xyz.length / 3,
      stride = us.length;
    for (const [j, v] of vs.entries())
      for (const [i, u] of us.entries()) {
        this.xyz.push(...point(u, v));
        this.uv.push(i / (stride - 1), j / (vs.length - 1));
      }
    const a = new THREE.Vector3().fromArray(this.xyz, 3 * start);
    const du = new THREE.Vector3().fromArray(this.xyz, 3 * (start + 1)).sub(a);
    const dv = new THREE.Vector3().fromArray(this.xyz, 3 * (start + stride)).sub(a);
    const flip = du.cross(dv).dot(new THREE.Vector3(...out)) < 0;
    for (let j = 1; j < vs.length; j++)
      for (let i = 1; i < stride; i++) {
        const p = start + (j - 1) * stride + i - 1,
          q = p + stride;
        if (flip) this.indices.push(p, q, p + 1, q, q + 1, p + 1);
        else this.indices.push(p, p + 1, q, q, p + 1, q + 1);
      }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.indices);
    g.computeVertexNormals();
    return g;
  }
}

export function buildCoachwork(spec, distant = false) {
  const {
    w,
    l,
    h,
    r,
    axle,
    belt,
    cabin: [back, rear, front, nose],
  } = spec;
  const gt = spec.id === 'gt',
    kei = spec.id === 'box';
  const paint = new Panels(),
    trim = new Panels(),
    glass = new Panels(),
    alloy = new Panels();
  const tail = new Panels(),
    head = new Panels(),
    plate = new Panels();
  const sill = gt ? 0.155 : 0.203,
    end = l - 0.24,
    arch = r + 0.055;
  const across = seq(distant ? 6 : 20, -1, 1);
  const vertical = distant ? [0, 0.55, 0.9, 1] : [0, 0.06, 0.19, 0.42, 0.57, 0.68, 0.73, 0.79, 0.89, 0.955, 1];
  const corners = (z) => pow(abs(z / end), 6);
  const swell = (z) => Math.exp(-(((abs(z) - axle) / 0.55) ** 2));
  const shoulder = (z) => belt - (0.056 * z) / end - 0.045 * corners(z) + 0.017 * swell(z);
  const width = (z) => w * (0.975 + 0.025 * swell(z) - 0.046 * corners(z));
  const inset = (t) => 0.066 * pow(1 - t, 6) + 0.05 * pow(t, 11) + 0.016 * Math.exp(-(((t - 0.62) / 0.11) ** 2));
  const edge = (z, t) => width(z) - inset(t);
  const lip = (z) => {
    const d = abs(abs(z) - axle);
    return d > arch + 0.00001 ? sill : r + Math.sqrt(Math.max(0, arch * arch - d * d));
  };
  const zs = [-end, end, 0];
  for (const s of sides) {
    const center = s * axle;
    zs.push(
      center - arch - 0.002,
      center + arch + 0.002,
      ...seq(distant ? 6 : 22, 0, PI).map((a) => center + arch * cos(a)),
    );
  }
  for (const z of seq(distant ? 6 : 26, -end, end)) zs.push(z);
  const stations = [...new Set(zs)].sort((a, b) => a - b);
  const high = (u, z) => shoulder(z) + 0.044 * (1 - u * u) + 0.032 * (1 - pow(u, 10));
  // Keep the shoulder crease at a constant height across each wheel opening.
  const skin = (z, t) => edge(z, Math.max(t, (lip(z) - sill) / (shoulder(z) - sill)));
  for (const s of sides) {
    const side = (z, t, offset = 0) => [s * (skin(z, t) + offset), Math.max(lip(z), mix(sill, shoulder(z), t)), z];
    paint.patch(stations, vertical, side, [s, 0, 0]);
    // Return into the wheel wells, with a dark liner behind the wheels.
    trim.patch(stations, [0, 1], (z, t) => [s * mix(skin(z, 0), w - 0.3, t), lip(z), z], [0, -1, 0]);
    trim.patch(stations, [0, 1], (z, t) => [s * (w - 0.3), mix(sill, lip(z) + 0.01, t), z], [s, 0, 0]);
    if (!distant) {
      for (const a of sides) {
        const angles = seq(24, 0, PI);
        const arc = (angle, dr) => {
          const z = a * axle + (arch + dr) * cos(angle);
          const y = r + (arch + dr) * sin(angle);
          return [s * (edge(z, (y - sill) / (shoulder(z) - sill)) + 0.019 - 0.39 * dr), y, z];
        };
        const material = gt ? paint : trim;
        material.patch(angles, [0, 0.012, 0.034], arc, [s, 0, 0]);
        trim.patch(
          angles,
          [0, 1],
          (angle, t) => {
            const [x, y, z] = arc(angle, 0);
            return [mix(x, s * (w - 0.26), t), y, z];
          },
          [0, -1, 0],
        );
      }
      const span = axle - arch - 0.03;
      trim.patch([-span, span], [0, 1], (z, t) => [s * (w - 0.045 + 0.026 * t), sill - 0.025 + t * 0.081, z], [
        s,
        0,
        0,
      ]);
      alloy.patch([-span, span], [0, 1], (z, t) => [s * (w - 0.016), sill + 0.025 + t * 0.012, z], [s, 0, 0]);
      for (const loc of gt ? [-0.59, 0.89] : [-0.94, 0, 0.94]) {
        const z = loc * span;
        trim.patch([-0.005, 0.005], vertical, (u, t) => side(z + u + 0.055 * t, t, 0.003), [s, 0, 0]);
      }
      for (const z of gt ? [-0.35] : [-0.65 * span, 0.29 * span]) {
        trim.patch(seq(4, -0.11, 0.11), [0.755, 0.809], (u, t) => side(z + u, t, 0.005), [s, 0, 0]);
        alloy.patch(seq(4, -0.093, 0.093), [0.78, 0.813], (u, t) => side(z + u, t, 0.017), [s, 0, 0]);
      }
    }
  }
  paint.patch(across, stations, (u, z) => [u * edge(z, 1), high(u, z), z], [0, 1, 0]);
  trim.patch([-1, 1], [-end, end], (s, z) => [s * (w - 0.3), sill, z], [0, -1, 0]);

  // Wrapped bumpers, lamp housings and louvres follow the same crown as the sheet metal.
  for (const s of sides) {
    const z = s * end,
      isRear = s < 0,
      top = shoulder(z);
    const face = (u, t, d = 0) => [
      u * edge(z, t),
      mix(sill, high(u, z), t),
      s * (end + (0.24 - 0.078 * pow(2 * t - 1, 4)) * (1 - pow(u, 4)) + d),
    ];
    const patch = (part, lo, hi, bottom, upper, offset, n = distant ? 4 : 12) => {
      part.patch(seq(n, lo, hi), [bottom, upper], (u, t) => face(u, t, offset), [0, 0, s]);
    };
    paint.patch(across, vertical, face, [0, 0, s]);
    paint.patch(
      across,
      [0, 1],
      (u, t) => [u * edge(z, 1), high(u, z), s * end + t * (face(u, 1)[2] - z)],
      [0, 1, 0],
    );
    patch(trim, -0.96, 0.96, 0.008, 0.19, 0.014);
    if (!distant && isRear) {
      // Recess around the plate and the tailgate shut line.
      patch(trim, -0.314, 0.314, 0.55, 0.584, 0.029);
      patch(alloy, -0.298, 0.298, 0.565, 0.578, 0.036);
      for (const side of sides) {
        const split = kei ? 0.69 : 0.79;
        trim.patch([split, split + 0.01], seq(8, 0.28, 0.58), (u, t) => face(u * side, t, 0.018), [0, 0, s]);
      }
      patch(trim, kei ? -0.69 : -0.79, kei ? 0.69 : 0.79, 0.271, 0.282, 0.017);
    }
    if (!isRear) {
      patch(trim, -0.61, 0.61, 0.12, 0.59, 0.014);
      if (!distant)
        for (const t of [0.2, 0.27, 0.34, 0.41, 0.48, 0.55]) patch(alloy, -0.554, 0.554, t, t + 0.009, 0.022);
    }
    if (isRear && gt) patch(trim, -0.953, 0.953, 0.629, 0.807, 0.014, 24);
    const lights = isRear ? tail : head;
    for (const sign of sides) {
      const band = (mat, a, b, y0, y1, delta) => {
        mat.patch(
          seq(distant ? 3 : 10, a, b),
          seq(distant ? 1 : Math.ceil((y1 - y0) * 10), y0, y1),
          (u, t) => face(sign * u, t, delta),
          [0, 0, s],
        );
      };
      if (kei && isRear) {
        band(trim, 0.721, 0.95, 0.224, 0.933, 0.023);
        band(tail, 0.77, 0.824, 0.47, 0.908, 0.033);
        band(tail, 0.863, 0.916, 0.47, 0.908, 0.033);
        band(tail, 0.775, 0.91, 0.876, 0.912, 0.033);
        band(head, 0.771, 0.914, 0.32, 0.372, 0.033);
      } else {
        // Tapered lens, perimeter light guide, three inset projector cells.
        const lo = gt ? 0.355 : 0.434;
        const lens = (part, a, b, v0, v1, d) => {
          part.patch(
            seq(distant ? 4 : 14, a, b),
            [v0, v1],
            (u, v) => {
              const f = (u - lo) / (1 - lo);
              const mid = (isRear ? 0.712 : 0.685) + f * (isRear ? 0.064 : 0.103);
              return face(sign * u, mid + v * (0.069 + 0.055 * f), d);
            },
            [0, 0, s],
          );
        };
        lens(trim, lo, 0.986, -1, 1, 0.021);
        lens(lights, lo + 0.014, 0.953, 0.41, 0.73, 0.037);
        lens(lights, 0.918, 0.953, -0.582, 0.44, 0.037);
        if (!distant) {
          lens(lights, lo + 0.11, 0.927, -0.664, -0.49, 0.039);
          for (let i = 0; i < 3; i++) {
            const u = 0.612 + i * 0.098;
            lens(alloy, u - 0.01, u + 0.067, -0.422, 0.29, 0.038);
            lens(lights, u, u + 0.052, -0.31, 0.188, 0.042);
          }
          lens(alloy, lo + 0.018, 0.93, 0.86, 0.932, 0.034);
        }
      }
      if (!distant) {
        if (isRear) {
          band(tail, 0.703, 0.892, 0.225, 0.25, 0.024);
          // Recessed exhaust surrounds
          if (gt)
            for (const shift of [0.51, 0.68])
              for (const j of [0, 1]) {
                const p = face(sign * shift, 0.104, 0.032 + j * 0.006);
                (j ? trim : alloy).patch(
                  seq(16, 0, 2 * PI),
                  [0.01, 1],
                  (a, t) => [
                    p[0] + (0.058 - j * 0.011) * t * cos(a),
                    p[1] + (0.046 - j * 0.01) * t * sin(a),
                    p[2],
                  ],
                  [0, 0, s],
                );
              }
        } else {
          band(trim, 0.68, 0.905, 0.204, 0.47, 0.021);
          band(head, 0.729, 0.858, 0.31, 0.343, 0.027);
        }
      }
    }
    if (gt && isRear) patch(tail, -0.39, 0.39, 0.744, 0.761, 0.032);
    if (!distant) {
      const y = top * (isRear ? 0.55 : 0.445);
      const depth = abs(face(0, 0.4)[2]) + 0.042;
      for (const [part, dx, dy, d] of [
        [trim, 0.2, 0.105, 0],
        [plate, 0.176, 0.087, 0.006],
      ]) {
        part.patch([-1, 1], [-1, 1], (u, t) => [u * s * dx, y + dy * t, s * (depth + d)], [0, 0, s]);
      }
      alloy.patch(
        [-1, 0, 1],
        [-1, 1],
        (u, t) => [u * 0.072, top * 0.858 + t * 0.012 + 0.027 * abs(u), s * (l + 0.03)],
        [0, 0, s],
      );
      if (isRear && gt) {
        paint.patch(
          across,
          [0, 1],
          (u, t) => [
            u * w * 0.91,
            high(u, z) + 0.005 + 0.04 * t,
            s * (end + 0.07 + 0.14 * t) * (1 - 0.054 * u * u),
          ],
          [0, 1, 0],
        );
      }
    }
  }
  // Curved greenhouse. Pillars, seals and glazing all use the same parametric surfaces.
  const base = belt + 0.098,
    roof = h - 0.048;
  const half = (t) => w * ((kei ? 0.874 : 0.894) - (kei ? 0.065 : 0.156) * t - 0.026 * pow(t, 7));
  const roofY = (u, t) => mix(base, roof, t) + 0.042 * (1 - u * u) * t;
  const bow = (u, t) => (kei ? 0.061 : 0.126) * (1 - u * u) * (1 - 0.43 * t);
  const cabinZ = (s, t) => (s < 0 ? mix(back, rear, t) : mix(nose, front, t));
  const levels = distant ? [0, 1] : [0, 0.1, 0.42, 0.78, 0.94, 1];
  for (const s of sides) {
    const pane = (u, t, d = 0) => [u * half(t), roofY(u, t), cabinZ(s, t) + s * (bow(u, t) + d)];
    const windowSide = (u, t, d = 0) => [
      s * (half(t) + d + 0.026 * sin(PI * u) * sin(PI * t)),
      roofY(1, t),
      mix(cabinZ(-1, t), cabinZ(1, t), u),
    ];
    const wall = (x, t) => {
      const z = cabinZ(s, 0) + s * bow(x, 0);
      const z0 = s * Math.min(end, abs(cabinZ(s, 0)) + 0.12);
      return [x * mix(edge(z0, 1), half(0), t), mix(high(x, z0) - 0.012, base, t), mix(z0, z, t)];
    };
    paint.patch(across, [0, 1], wall, [0, 0, s]);
    paint.patch(
      seq(distant ? 4 : 20),
      [0, 1],
      (u, t) => {
        const z = mix(Math.max(-end, back - 0.12), Math.min(end, nose + 0.12), u);
        return [s * mix(edge(z, 1), half(0), t), mix(shoulder(z) - 0.012, base, t), mix(z, mix(back, nose, u), t)];
      },
      [s, 0, 0],
    );
    paint.patch(across, levels, pane, [0, 0, s]);
    paint.patch(seq(6), levels, windowSide, [s, 0, 0]);
    const windows = gt
      ? [
          [0.105, 0.344],
          [0.365, 0.966],
        ]
      : [
          [0.064, 0.286],
          [0.309, 0.557],
          [0.59, 0.965],
        ];
    if (!distant)
      trim.patch(seq(20, 0.135, 0.96), levels, (u, t) => windowSide(u, 0.085 + 0.85 * t, 0.006), [s, 0, 0]);
    for (const [part, pad, d] of distant
      ? [[glass, 0, 0.012]]
      : [
          [trim, 0, 0.009],
          [glass, 0.018, 0.014],
        ]) {
      part.patch(
        seq(distant ? 4 : 16, -0.946 + pad, 0.946 - pad),
        levels,
        (u, t) => pane(u, mix(0.074 + pad, 0.947 - pad, t), d),
        [0, 0, s],
      );
      for (const [a, b] of windows) {
        part.patch(
          seq(distant ? 2 : 8, a + pad * 0.39, b - pad * 0.39),
          levels,
          (u, v) => {
            const t = mix(0.09 + pad, 0.94 - pad, v);
            return windowSide(u + (a < 0.2 ? (0.046 * (1 - v) * (b - u)) / (b - a) : 0), t, d);
          },
          [s, 0, 0],
        );
      }
    }
    if (!distant) {
      alloy.patch(seq(16, 0.14, 0.964), [0.057, 0.08], (u, t) => windowSide(u, t, 0.016), [s, 0, 0]);
      // Wing mirrors on short black stalks, with a separate reflective insert
      const mz = nose - 0.39;
      trim.patch(
        [0, 1],
        [0, 1],
        (u, t) => [s * (0.77 * w + 0.31 * u), base + 0.035 + 0.064 * u + t * 0.066, mz + 0.056 * t],
        [0, 1, 0],
      );
      paint.patch(
        seq(16, 0, PI * 2),
        seq(8, -1.54, 1.54),
        (a, b) => [
          s * (w + 0.07 + 0.128 * cos(a) * cos(b)),
          base + 0.13 + 0.062 * sin(b),
          mz + 0.086 * sin(a) * cos(b),
        ],
        [s, 0, 0],
      );
      alloy.patch(
        seq(14, 0, 2 * PI),
        [0.01, 1],
        (a, t) => [s * (w + 0.07 + 0.111 * cos(a) * t), base + 0.13 + 0.049 * sin(a) * t, mz - 0.088],
        [0, 0, -1],
      );
      if (s < 0 && !gt) {
        trim.patch(seq(8, -0.51, 0.53), [0.134, 0.16], (u, t) => pane(u, t + 0.033 * u, 0.03), [0, 0, -1]);
        trim.patch([-0.04, 0.045], [0.063, 0.15], (u, t) => pane(u, t, 0.035), [0, 0, -1]);
      }
      if (!gt) {
        const rack = (z, t) => [s * w * 0.65, roof + 0.004 + 0.043 * t, z];
        alloy.patch([rear + 0.05, front - 0.06], [0, 1], rack, [s, 0, 0]);
      }
    }
  }
  (kei && !distant ? alloy : paint).patch(
    across,
    seq(distant ? 1 : 6),
    (u, t) => [u * half(1), roofY(u, 1) + 0.018 * sin(PI * t), mix(rear - bow(u, 1), front + bow(u, 1), t)],
    [0, 1, 0],
  );
  if (!distant) {
    tail.patch(
      seq(10, -0.255, 0.255),
      [0.864, 0.893],
      (u, t) => [u * half(t), roofY(u, t), cabinZ(-1, t) - bow(u, t) - 0.024],
      [0, 0, -1],
    );
    if (!gt)
      trim.patch(
        across,
        [0, 1],
        (u, t) => [u * half(1), roofY(u, 1) - 0.018 * t, rear - bow(u, 1) - t * 0.112],
        [0, 1, 0],
      );
  }
  const parts = { paint, trim, glass, tail, head };
  if (!distant) Object.assign(parts, { alloy, plate });
  return Object.fromEntries(Object.entries(parts).map(([key, p]) => [key, p.geometry()]));
}

// A single wheel mesh. Only the outer face samples the full BOB render.
// The tread uses the black rubber at the edge of that same texture.
function wheelGeometry(n) {
  const p = new Panels(),
    angles = seq(n, 0, PI * 2);
  const profile = [
    [-0.33, 0.94],
    [-0.27, 1],
    [0.26, 1],
    [0.33, 0.94],
  ];
  p.patch(angles, profile, (a, [x, r]) => [x, r * cos(a), r * sin(a)], [0, 1, 0]);
  for (const s of sides) p.patch(angles, [0.001, 0.94], (a, r) => [s * 0.33, r * cos(a), r * sin(a)], [s, 0, 0]);
  for (let i = 0; i < p.xyz.length / 3; i++) {
    const face = i >= 6 * angles.length;
    p.uv[2 * i] = face ? 0.5 + p.xyz[3 * i + 2] * 0.5 : 0.886;
    p.uv[2 * i + 1] = face ? 0.5 + p.xyz[3 * i + 1] * 0.5 : 0.5;
  }
  return p.geometry();
}

function canvasMap(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

function numberPlate(spec) {
  const kei = spec.id === 'box';
  const map = canvasMap(256, 128, (ctx) => {
    ctx.fillStyle = kei ? '#ffd244' : '#fafbf6';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#173c35';
    ctx.textAlign = 'center';
    ctx.font = 'bold 31px sans-serif';
    ctx.fillText(kei ? '所沢 580' : '所沢 330', 128, 38);
    ctx.font = 'bold 33px sans-serif';
    ctx.fillText('み', 29, 98);
    ctx.font = 'bold 68px sans-serif';
    ctx.fillText(spec.plate, 147, 108, 196);
    for (const x of [27, 229]) {
      ctx.beginPath();
      ctx.arc(x, 19, 5, 0, 2 * PI);
      ctx.fill();
    }
  });
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.42,
    emissive: 0x37342d,
    emissiveMap: map,
    side: THREE.DoubleSide,
  });
}

function contactShadow() {
  const map = canvasMap(128, 256, (ctx) => {
    ctx.filter = 'blur(7px)';
    ctx.fillStyle = 'rgba(0,0,0,.73)';
    ctx.fillRect(20, 30, 88, 196);
    ctx.filter = 'blur(3px)';
    for (const x of [15, 97]) for (const y of [56, 180]) ctx.fillRect(x, y, 16, 20);
  });
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}

// Two overlapping headlight pools. Additive decal, no per-fragment scene lights.
function lightPool() {
  const map = canvasMap(128, 256, (ctx) => {
    ctx.globalCompositeOperation = 'lighter';
    for (const x of [46, 82]) {
      const gradient = ctx.createRadialGradient(x, 80, 4, x, 80, 65);
      gradient.addColorStop(0, 'rgba(202,224,255,.76)');
      gradient.addColorStop(0.6, 'rgba(194,213,255,.24)');
      gradient.addColorStop(1, 'rgba(160,200,255,0)');
      ctx.save();
      ctx.translate(64, 134);
      ctx.scale(0.72, 1.84);
      ctx.translate(-64, -80);
      ctx.fillStyle = gradient;
      ctx.fillRect(-32, 0, 192, 160);
      ctx.restore();
    }
  });
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    opacity: 0.32,
  });
}

function wheelCenters(spec) {
  const { w, r, axle } = spec;
  return sides.flatMap((s) => sides.map((end) => [s * (w - r * 0.335), r, end * axle]));
}

// Distant traffic uses two draws per vehicle type, including all four wheels.
function distantDetails(parts, spec) {
  const xyz = [],
    colors = [];
  function append(g, color) {
    const c = new THREE.Color(color),
      p = g.attributes.position;
    for (const i of g.index.array) {
      xyz.push(p.getX(i), p.getY(i), p.getZ(i));
      colors.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  append(parts.trim, 0x16191d);
  append(parts.glass, 0x334354);
  append(parts.tail, 0xff3022);
  append(parts.head, 0xfff9dd);
  for (const [x, y, z] of wheelCenters(spec)) {
    const r = spec.r;
    append(new THREE.CylinderGeometry(r, r, 0.65 * r, 10).rotateZ(PI / 2).translate(x, y, z), 0x121316);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function createVehicleLibrary(pbr) {
  const wheelMap = new THREE.TextureLoader().load(new URL('../assets/textures/alloy.png', import.meta.url).href);
  wheelMap.colorSpace = THREE.SRGBColorSpace;
  wheelMap.anisotropy = 4;
  const steel = pbr.sets.ms_brushed_steel;
  const paint = new THREE.MeshPhysicalMaterial({
    metalness: 0.42,
    roughness: 0.33,
    clearcoat: 1,
    clearcoatRoughness: 0.105,
    normalMap: steel.normalMap,
    normalScale: new THREE.Vector2(0.035, 0.035),
    roughnessMap: steel.roughnessMap,
    envMapIntensity: 1.24,
    side: THREE.DoubleSide,
  });
  const materials = {
    paint,
    glass: new THREE.MeshStandardMaterial({
      color: 0x33404b,
      metalness: 0.72,
      roughness: 0.078,
      envMapIntensity: 1.68,
      side: THREE.DoubleSide,
    }),
    trim: new THREE.MeshStandardMaterial({
      color: 0x22272c,
      metalness: 0.3,
      roughness: 0.37,
      side: THREE.DoubleSide,
    }),
    alloy: pbr.makeMat('ms_aluminium', {
      normalScale: 0.18,
      metalness: 0.78,
      roughness: 0.58,
      side: THREE.DoubleSide,
    }),
    head: new THREE.MeshStandardMaterial({ color: 0xdceaff, emissive: 0xe3f4ff, side: THREE.DoubleSide }),
    tail: new THREE.MeshStandardMaterial({ color: 0x900b19, emissive: 0xff0710, side: THREE.DoubleSide }),
    wheel: new THREE.MeshStandardMaterial({
      map: wheelMap,
      roughness: 0.62,
      metalness: 0.16,
      side: THREE.DoubleSide,
    }),
    shadow: contactShadow(),
    pool: lightPool(),
    distant: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    base: new THREE.MeshStandardMaterial({ metalness: 0.25, roughness: 0.35, side: THREE.DoubleSide }),
  };
  const wheel = wheelGeometry(32),
    plane = new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2);
  const models = CARS.map((spec) => {
    const near = buildCoachwork(spec),
      low = buildCoachwork(spec, true);
    const far = { base: low.paint, distant: distantDetails(low, spec) };
    return { spec, near, far, plate: numberPlate(spec), centers: wheelCenters(spec) };
  });
  const brake = materials.tail.clone();
  const playerPaint = paint.clone();
  let night = false;
  const playerGeometries = [];
  function createPlayer() {
    const root = new THREE.Group(),
      cars = [];
    root.name = 'mihara_player';
    root.visible = false;
    for (const { near, spec, plate, centers } of models) {
      const group = new THREE.Group();
      group.name = spec.id;
      const mats = { ...materials, plate, tail: brake, paint: playerPaint };
      const deformable = [];
      for (const [key, geo] of Object.entries(near)) {
        const owned = ['paint', 'trim', 'head', 'tail', 'alloy', 'plate'].includes(key) ? geo.clone() : geo;
        if (owned !== geo) {
          playerGeometries.push(owned);
          deformable.push({ geo: owned, base: geo.attributes.position.array });
        }
        group.add(new THREE.Mesh(owned, mats[key]));
      }
      const wheels = centers.map(([x, y, z]) => {
        const m = new THREE.Mesh(wheel, materials.wheel);
        m.position.set(x, y, z);
        m.scale.setScalar(spec.r);
        group.add(m);
        return m;
      });
      const shadow = new THREE.Mesh(plane, materials.shadow);
      shadow.scale.set(spec.w * 2.97, 1, spec.l * 2.47);
      shadow.position.y = 0.028;
      group.add(shadow);
      root.add(group);
      cars.push({ group, wheels, deformable, appliedDamage: -1 });
    }
    const beam = new THREE.Mesh(plane, materials.pool);
    beam.scale.set(7.8, 1, 12);
    root.add(beam);
    let spin = 0;
    function update(p, dt) {
      const spec = CARS[p.carModel];
      beam.visible = night;
      beam.position.set(0, 0.046, spec.l + 5.4);
      const car = cars[p.carModel];
      const damage = p.damage;
      if (damage && car.appliedDamage !== damage.serial) {
        for (const { geo, base } of car.deformable) {
          const pos = geo.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const x = base[3*i], y = base[3*i+1], z = base[3*i+2];
            const end = (z > 0 ? damage.front : damage.rear) * Math.max(0, Math.abs(z) - spec.l * .46);
            const side = (x > 0 ? damage.left : damage.right) * Math.max(0, Math.abs(x) - spec.w * .46);
            const crease = .5 + .5 * Math.sin(9*x + 7*y + 3*z);
            pos.setXYZ(i, x-Math.sign(x)*side*(.36+.29*crease),
              y+end*(.04+.19*crease)+side*.13, z-Math.sign(z)*end*(.41+.15*crease));
          }
          pos.needsUpdate = true;
          geo.computeVertexNormals();
          geo.computeBoundingSphere();
        }
        car.appliedDamage = damage.serial;
      }
      const wear = damage ? Math.max(damage.front, damage.rear, damage.left, damage.right) : 0;
      playerPaint.color.set(spec.color).multiplyScalar(1 - .32 * wear);
      playerPaint.roughness = .33 + .23 * wear;
      brake.emissiveIntensity = p.braking ? 3.8 : 0.42;
      spin = (spin + (p.carSpeed * dt) / spec.r) % (PI * 2);
      cars.forEach(({ group }, i) => {
        group.visible = i === p.carModel;
      });
      for (const m of cars[p.carModel].wheels) {
        const side = Math.sign(m.position.x);
        m.rotation.set(spin * side, (side < 0 ? PI : 0) + (m.position.z > 0 ? -p.carSteer * 0.38 : 0), 0, 'YXZ');
      }
    }
    return { root, update };
  }

  function createTraffic(parent, colors) {
    const batches = [],
      local = new THREE.Object3D(),
      matrix = new THREE.Matrix4();
    const batch = (geometry, material, key, count = colors.length) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.name = 'life_car_' + key;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      parent.add(mesh);
      batches.push(mesh);
      return mesh;
    };
    const wheels = batch(wheel, materials.wheel, 'wheels', colors.length * 4);
    const shadows = batch(plane, materials.shadow, 'shadow');
    const groups = models.map(({ near, far, spec, plate }) => {
      const pack = (parts) =>
        Object.entries(parts).map(([key, geo]) =>
          batch(geo, key === 'plate' ? plate : materials[key], spec.id + '_' + key),
        );
      return { near: pack(near), far: pack(far) };
    });
    const spins = new Float32Array(colors.length),
      red = new THREE.Color(1, 1, 1);
    const detail = new Uint8Array(colors.length);
    return {
      begin() {
        for (const m of batches) m.count = 0;
      },
      place(i, transform, distance, travel, stopping, behind = false) {
        const k = i % models.length,
          { spec, centers } = models[k];
        spins[i] = (spins[i] + travel / spec.r) % (PI * 2);
        if (distance > 460 || behind) return;
        detail[i] = distance < (detail[i] ? 52 : 43);
        const parts = detail[i] ? groups[k].near : groups[k].far;
        for (const m of parts) {
          if (m.material === materials.paint || m.material === materials.base) m.setColorAt(m.count, colors[i]);
          if (m.material === materials.tail) m.setColorAt(m.count, red.setScalar(stopping ? 4 : 1));
          m.setMatrixAt(m.count++, transform);
        }
        if (!detail[i]) return;
        for (const [x, y, z] of centers) {
          local.position.set(x, y, z);
          local.rotation.set(spins[i] * Math.sign(x), x < 0 ? PI : 0, 0, 'YXZ');
          local.scale.setScalar(spec.r);
          local.updateMatrix();
          wheels.setMatrixAt(wheels.count++, matrix.multiplyMatrices(transform, local.matrix));
        }
        local.position.set(0, 0.024, 0);
        local.rotation.set(0, 0, 0);
        local.scale.set(spec.w * 2.97, 1, spec.l * 2.47);
        local.updateMatrix();
        shadows.setMatrixAt(shadows.count++, matrix.multiplyMatrices(transform, local.matrix));
      },
      end() {
        for (const m of batches) {
          m.visible = m.count > 0;
          if (!m.visible) continue;
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
        }
      },
      dispose() {
        for (const m of batches) {
          parent.remove(m);
          m.dispose();
        }
      },
    };
  }
  return {
    createPlayer,
    createTraffic,
    setNight(dark) {
      night = dark;
      materials.head.emissiveIntensity = dark ? 2.1 : 0.41;
      materials.tail.emissiveIntensity = dark ? 0.77 : 0.29;
    },
    dispose() {
      for (const { near, far, plate } of models) {
        for (const geo of [...Object.values(near), ...Object.values(far)]) geo.dispose();
        plate.map.dispose();
        plate.dispose();
      }
      for (const geo of playerGeometries) geo.dispose();
      wheel.dispose();
      plane.dispose();
      wheelMap.dispose();
      materials.shadow.map.dispose();
      materials.pool.map.dispose();
      for (const mat of [...Object.values(materials), brake, playerPaint]) mat.dispose();
    },
  };
}
