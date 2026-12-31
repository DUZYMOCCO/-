// 美原小学校前の一街区のみ。実在の道路・建物・交通判定と独立した着脱式の装飾。
import * as T from '../vendor/r188/three.module.min.js';
import { streetZ } from './avenue.js?v=74';
import { colors, makeAtlas, makeBatch, festivalMaterial, spectator } from './festival-art.js?v=67';

export const MIHARA = {
  // +X is the initial driving direction. Z follows the existing 7.8 m wide school avenue.
  stands: [[16, 26], [28.5, 41.5], [43, 54], [55.5, 60], [68.5, 79], [80, 92], [93.5, 104]],
  gates: [17.7, 74.3],
  strings: [35.2, 46.8, 86.5, 97.2],
  flags: [21.8, 26.6, 32.4, 39.8, 44.4, 52.5, 57.5, 71.4, 76.3, 82.3, 93.8, 100.6],
  salutes: [17.7, 46.8, 74.3, 97.2],
};

// Derive cutoffs and batches from the first and last spectator areas.
const startX = MIHARA.stands[0][0], endX = MIHARA.stands.at(-1)[1];
const length = endX - startX;
const midX = (startX + endX) * .5, midZ = streetZ(midX);
const sectionCount = Math.ceil(length / 22);
const sectionWidth = length / sectionCount;

// Transition smoothly onto the free strip behind the crowd, including for westbound walkers.
export function walkingOffset(x, offset) {
  const enter = Math.max(0, Math.min(1, 1 + (x - startX) / 4, 1 + (endX - x) / 4));
  // On the school side the wall starts at z=26.425. Keep the walker clear of it.
  return offset + enter * (Math.sign(offset) * 6.9 + offset * .04 - offset);
}

function sequence(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const sides = [-1, 1];
const cream = '#fff1c5', coral = '#ff284f', gold = '#ffc937', navy = '#142455';

export function makeAudience() {
  const people = [];
  const rand = sequence(29121);
  for (const [start, end] of MIHARA.stands) for (const side of sides) {
    for (const row of [0, 1]) {
      let x = start + .36 + .35 * row + rand() * .24;
      while (x < end - .3) {
        const z = streetZ(x) + side * (5.8 + row * .708 + rand() * .11);
        if (row === 0 || rand() < .74) {
          people.push({ x, z, side, h: .83 + .22 * rand() + row * .095 });
        }
        x += .685 + rand() * .19;
      }
    }
  }
  return people;
}

function buildStreet(solid, print, ground, lighting) {
  const rand = sequence(1002);
  function post(x, z, top, r, color, from = ground(x, z) + .13) {
    solid.rings([[x, from, z, r, r, .66], [x, top, z, r, r, 1.1]], color, 8);
  }
  function bulb(x, y, z, r, tint) {
    solid.ball(x, y, z, r, r, r, tint);
    lighting.push([x, y, z, r * 6.5, tint]);
  }
  for (const x of MIHARA.gates) {
    const z = streetZ(x), y = ground(x, z);
    const crown = u => y + 4.54 + .43 * (1 - u * u);
    for (const side of sides) {
      const pz = z + side * 4.32;
      post(x, pz, y + 6, .29, navy);
      post(x, pz, y + 1.28, .36, coral);
      for (const bottom of [1.24, 1.50, 4.25, 5.94]) {
        post(x, pz, y + bottom + .12, .315, gold, y + bottom);
      }
      for (let j = 0; j < 8; j++) bulb(x, y + 1.85 + j * .307, pz - side * .273, .079, cream);
      bulb(x, y + 6.27, pz, .24, gold);
      // Independent fronts keep the lettering readable in both travel directions.
      const p = (u, high) => [x - side * .15, crown(u) + high * 1.41, z + side * u * 4.32];
      for (let j = 0; j < 24; j++) {
        const u = j / 12 - 1, v = (j + 1) / 12 - 1;
        print.quad(p(u, 1), p(v, 1), p(v, 0), p(u, 0), '#ffffff', 0, [j * 64, 2, (j + 1) * 64, 254]);
        for (const top of [0, 1.41]) {
          const a = p(u, 0), b = p(v, 0);
          a[1] += top; b[1] += top;
          solid.quad(a, b, [x, b[1], b[2]], [x, a[1], a[2]], gold);
        }
      }
    }
    for (let i = -11; i <= 11; i++) {
      const u = i / 12;
      bulb(x, crown(u) - .066, z + u * 4.32, .069, i % 2 ? cream : gold);
    }
  }

  // Catenaries: centre is kept well above vans. Two sizes of paper lanterns alternate with pennants.
  for (const x of MIHARA.strings) {
    const y = ground(x, streetZ(x));
    const pos = (t, down = 0) => [x, y + 5.38 + 1.01 * t * t - down, streetZ(x) + t * 4.36];
    for (const side of sides) post(x, pos(side)[2], y + 6.44, .061, navy);
    for (let j = 0; j < 18; j++) {
      const a = j / 9 - 1, b = (j + 1) / 9 - 1, t = (a + b) / 2;
      solid.quad(pos(a), pos(b), pos(b, .03), pos(a, .03), cream);
      if (j % 4 === 0 || j === 17) {
        const [px, py, pz] = pos(t, .303);
        const r = j % 8 ? .177 : .215;
        const tone = j % 8 ? cream : coral;
        solid.ball(px, py, pz, r, .264, r, tone, 0, 10);
        for (const k of sides) {
          const yy = py + k * .245;
          post(px, pz, yy + .039, .091, navy, yy - .039);
        }
        lighting.push([px, py, pz, 1.36, tone]);
      } else {
        solid.quad(pos(a + .006), pos(b - .006), pos(t + .002, .59), pos(t - .002, .59),
          colors[(j + Math.round(x)) % colors.length], -.185);
        bulb(...pos(a, .03), .058, cream);
      }
    }
  }

  for (const [i, x] of MIHARA.flags.entries()) for (const side of sides) {
    const z = streetZ(x) + side * 4.31, y = ground(x, z);
    post(x, z, y + 4.28, .043, navy);
    solid.ball(x, y + 4.32, z, .078, .078, .078, gold);
    const left = (i % 4) * 192;
    const flag = (t, edge) => {
      const width = .91 * (1 - .36 * t ** 7) * edge;
      return [x + width * .68 + .025 * t ** 2, y + 1.61 + t * 2.59, z + side * width * .85];
    };
    for (let j = 0; j < 8; j++) {
      const a = j / 8, b = (j + 1) / 8;
      print.quad(flag(b, 0), flag(b, 1), flag(a, 1), flag(a, 0), '#ffffff', -.067 * a,
        [left + 2, 766 - b * 508, left + 190, 766 - a * 508], -.067 * b);
    }
  }
  for (const [start, end] of MIHARA.stands) for (const side of sides) {
    const count = Math.round((end - start) / 2.15);
    const point = (x, h) => {
      const z = streetZ(x) + side * 5.49;
      return [x, ground(x, z) + h, z];
    };
    for (let i = 0; i <= count; i++) {
      const x = start + i * (end - start) / count;
      const [, top, z] = point(x, .952);
      post(x, z, top, .036, navy);
      if (i === count) break;
      const nx = start + (i + 1) * (end - start) / count;
      const row = 256 + (i % 2) * 256;
      print.quad(point(x, .916), point(nx, .916), point(nx, .224), point(x, .224),
        '#ffffff', 0, [770, row + 2, 1534, row + 254]);
    }
  }
  // Flowers nest in the existing roadside hedges. Leave the school gate and side streets clear.
  for (const [start, end] of MIHARA.stands) for (const side of sides) {
    const steps = Math.ceil((end - start) / .32);
    for (let i = 0; i <= steps; i++) {
      const x = start + i * (end - start) / steps;
      const z = streetZ(x) + side * 4.62;
      const y = ground(x, z), h = .32 + .13 * rand();
      const tint = [coral, gold, cream, '#ff658d'][Math.floor((x - start) / 1.55) % 4];
      for (let j = 0; j < 3; j++) {
        const px = x + .28 * (rand() - .5), pz = z + .64 * (rand() - .5);
        const py = y + h + rand() * .065;
        const w = .045 + rand() * .038;
        solid.quad([px - .15, py - .042, pz], [px, py + .014, pz + .14],
          [px + .15, py - .085, pz], [px, y + .15, pz - .085], j ? '#327836' : '#5e963c');
        solid.quad([px, py + w, pz], [px + w, py + .035, pz + w],
          [px, py - w, pz], [px - w, py + .035, pz - w], tint);
        solid.quad([px, py + w, pz], [px - w, py + .035, pz + w],
          [px, py - w, pz], [px + w, py + .035, pz - w], tint);
        solid.quad([px - w, py, pz], [px, py + .03, pz + w],
          [px + w, py, pz], [px, py + .03, pz - w], tint);
      }
    }
  }
  // Foil left beside the kerb, outside the wheel tracks.
  for (let i = 0; i < 470; i++) {
    const x = startX + rand() * length, z = streetZ(x) + sides[i % 2] * (3.77 - rand() ** 2 * 1.63);
    const y = ground(x, z) + .04;
    const dx = rand() * .14 - .07;
    solid.quad([x, y, z], [x + dx, y, z + .08], [x + dx + .036, y, z + .062],
      [x + .036, y, z - .018], colors[i % colors.length]);
  }
}

// Start before arrival so the burst fills the windscreen even at 90 km/h.
// Hysteresis prevents repeated firing while stopped or manoeuvring at the line.
export function updateSalute(state, info, x) {
  const distance = Math.abs(x - info.x);
  if (!info.drive || distance > 23) {
    state.armed = true;
    return false;
  }
  if (!state.armed || Math.abs(info.z - streetZ(info.x)) > 3.9) return false;
  const speed = Math.abs(info.car.carSpeed);
  if (speed < 1 || distance > Math.min(18, 6 + speed * .53)) return false;
  state.armed = false;
  return true;
}

function makeSalutes(group, ground) {
  const perSite = 160;
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    side: T.DoubleSide, toneMapped: false,
  }), MIHARA.salutes.length * perSite);
  // Near the lens, keep paper from filling the entire view.
  mesh.material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float depth = -(modelViewMatrix * instanceMatrix[3]).z;
      transformed *= smoothstep(.45, 2.75, depth);
    `);
  };
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.name = 'festival-confetti';
  mesh.count = 0;
  group.add(mesh);
  const paper = new T.Object3D();
  const rand = sequence(611);
  const jets = MIHARA.salutes.map(x => ({
    x, z: streetZ(x), y: ground(x, streetZ(x)), armed: true, age: Infinity,
    pieces: Array.from({ length: perSite }, (_, i) => ({
      side: sides[i % 2], along: (rand() - .5) * 8.4,
      lift: 4.7 + rand() * 4.3, across: 1.6 + rand() * 4.25,
      spin: 3 + rand() * 10, delay: rand() * .23, size: .056 + rand() * .072,
    })),
  }));
  for (let i = 0; i < mesh.instanceMatrix.count; i++) mesh.setColorAt(i, new T.Color(colors[i % colors.length]));
  return (dt, info) => {
    let count = 0;
    for (const jet of jets) {
      jet.age += dt;
      if (!info.drive) jet.age = Infinity;
      if (updateSalute(jet, info, jet.x)) jet.age = 0;
      if (jet.age > 3.2) continue;
      for (const p of jet.pieces) {
        const t = jet.age - p.delay;
        if (t < 0) continue;
        // Spread out rapidly, then drift once air resistance dominates.
        const spread = 1 - Math.exp(-1.6 * t);
        const apex = p.lift / 9.8;
        const fall = Math.max(0, t - apex), rising = Math.min(t, apex);
        const y = 1.04 + rising * (p.lift - 4.9 * rising) -
          (fall < .3 ? 4.9 * fall * fall : .441 + 2.94 * (fall - .3));
        if (y <= .07) continue;
        const a = t * p.spin;
        paper.position.set(jet.x + p.along * spread + .18 * Math.cos(a), jet.y + y,
          jet.z + p.side * (4.13 - p.across * spread) + .18 * Math.sin(a));
        paper.rotation.set(a, p.along + a * .42, a * .73);
        const size = p.size * Math.min(1, y * 4);
        paper.scale.set(size * .62, size * 1.53, 1);
        paper.updateMatrix();
        mesh.setMatrixAt(count++, paper.matrix);
      }
    }
    mesh.count = count;
    mesh.visible = count !== 0;
    if (count) mesh.instanceMatrix.needsUpdate = true;
  };
}

function softSpots(spots, glow, flat = !glow) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#fff');
  grad.addColorStop(.42, glow ? '#ffffff52' : '#ffffffbb');
  grad.addColorStop(1, '#ffffff00');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 64);
  const mat = new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas),
    transparent: true, depthWrite: false, opacity: glow ? .52 : .46,
    blending: glow ? T.AdditiveBlending : T.NormalBlending, side: T.DoubleSide });
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), mat, spots.length);
  const obj = new T.Object3D();
  obj.rotation.set(flat ? -Math.PI / 2 : 0, flat ? 0 : Math.PI / 2, 0);
  spots.forEach(([x, y, z, size, color], i) => {
    obj.position.set(x, y, z);
    obj.scale.set(size, glow ? size : size * .73, 1);
    obj.updateMatrix();
    mesh.setMatrixAt(i, obj.matrix);
    mesh.setColorAt(i, new T.Color(color));
  });
  return mesh;
}

export function primeFestivalForFrame(scene) {
  const tex=new T.DataTexture(new Uint8Array([255,255,255,255]),1,1);
  tex.colorSpace=T.SRGBColorSpace;
  tex.needsUpdate=true;
  const time={value:0},batch=makeBatch();
  const p=[0,0,0];
  batch.quad(p,p,p,p,'#ffffff');
  const meshes=[batch.mesh(festivalMaterial(time)),batch.mesh(festivalMaterial(time,tex))];
  for(const mesh of meshes){mesh.frustumCulled=false;scene.add(mesh);}
  return ()=>{
    for(const mesh of meshes){mesh.removeFromParent();mesh.geometry.dispose();mesh.material.dispose();}
    tex.dispose();
  };
}

export function createFestivalSharedAssets() {
  const atlas = makeAtlas();
  const makeSpotTex = (glow) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(.42, glow ? '#ffffff52' : '#ffffffbb');
    grad.addColorStop(1, '#ffffff00');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(canvas);
  };
  const glowTex = makeSpotTex(true);
  const shadeTex = makeSpotTex(false);
  return {
    atlas, glowTex, shadeTex,
    dispose() { atlas.dispose(); glowTex.dispose(); shadeTex.dispose(); },
  };
}

function softSpotsWithTex(spots, map, glow, flat = !glow) {
  const mat = new T.MeshBasicMaterial({ map,
    transparent: true, depthWrite: false, opacity: glow ? .52 : .46,
    blending: glow ? T.AdditiveBlending : T.NormalBlending, side: T.DoubleSide });
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), mat, spots.length);
  const obj = new T.Object3D();
  obj.rotation.set(flat ? -Math.PI / 2 : 0, flat ? 0 : Math.PI / 2, 0);
  spots.forEach(([x, y, z, size, color], i) => {
    obj.position.set(x, y, z);
    obj.scale.set(size, glow ? size : size * .73, 1);
    obj.updateMatrix();
    mesh.setMatrixAt(i, obj.matrix);
    mesh.setColorAt(i, new T.Color(color));
  });
  return mesh;
}

/**
 * 任意の幹線道路（幅 8m / 15m）にローカル座標 (s, t) で祝祭区間を展開する。
 * shared テクスチャを共有し、dispose() では共有アセットを破棄しない。
 */
export function createCorridorFestival(parent, ground, spec, shared, opts = {}) {
  const steps=createCorridorFestivalSteps(parent,ground,spec,shared,opts);
  let step;
  do { step=steps.next(); } while(!step.done);
  return step.value;
}
export function* createCorridorFestivalSteps(parent, ground, spec, shared, opts = {}) {
  const roadLift = Number.isFinite(opts.roadLift) ? opts.roadLift : 0;
  const len = spec.length || 88;
  const halfLen = len * 0.5;
  const halfW = spec.halfW || 4.0;
  const postOff = halfW + 0.48;
  const flowerOff = halfW + 0.78;
  const railOff = halfW + 1.55;
  const rowBase = halfW + 1.88;
  const sinY = Math.sin(spec.yaw), cosY = Math.cos(spec.yaw);
  const localY = (s, t) => ground(spec.x + s * sinY - t * cosY, spec.z + s * cosY + t * sinY);

  const stands = [[-halfLen, -14], [-6, 14], [22, halfLen]];
  const gates = [-halfLen + 3.0, halfLen - 14.0];
  const strings = [-20, 4, 24];
  const flags = [];
  for (let s = -halfLen + 8; s <= halfLen - 6; s += 9.5) flags.push(s);
  const salutes = [-halfLen + 3.0, 4, halfLen - 14.0];

  const group = new T.Group();
  group.name = `festival_${spec.id}`;
  group.position.set(spec.x, 0, spec.z);
  group.rotation.y = spec.yaw - Math.PI * 0.5;

  const time = { value: 0 };
  if(opts.stage)parent.add(group);
  const decor = festivalMaterial(time);
  const art = festivalMaterial(time, shared.atlas);
  const fans = festivalMaterial(time);
  if(opts.stage)group.userData.buildMaterials=[decor,art,fans];
  const solids = makeBatch(), prints = makeBatch(), lights = [];
  const rand = sequence(spec.seed || 29121);

  const post = (s, t, top, r, color, from = localY(s, t) - .25) => {
    solids.rings([[s, from, t, r, r, .66], [s, top, t, r, r, 1.1]], color, 8);
  };
  const bulb = (s, y, t, r, tint) => {
    solids.ball(s, y, t, r, r, r, tint);
    lights.push([s, y, t, r * 6.5, tint]);
  };

  for (const s of gates) {
    yield;
    const y = localY(s, 0);
    const crownH = 5.15 + Math.max(0, halfW - 4.0) * 0.22;
    const crown = u => y + crownH + .48 * (1 - u * u);
    for (const side of sides) {
      const pz = side * postOff;
      post(s, pz, y + crownH + 1.45, .30, navy);
      post(s, pz, y + 1.28, .37, coral);
      for (const bottom of [1.24, 1.50, crownH - 0.30, crownH + 1.38]) {
        post(s, pz, y + bottom + .12, .32, gold, y + bottom);
      }
      for (let j = 0; j < 8; j++) bulb(s, y + 1.85 + j * .34, pz - side * .28, .082, cream);
      bulb(s, y + crownH + 1.72, pz, .25, gold);
      const p = (u, high) => [s - side * .16, crown(u) + high * 1.48, side * u * postOff];
      for (let j = 0; j < 24; j++) {
        const u = j / 12 - 1, v = (j + 1) / 12 - 1;
        prints.quad(p(u, 1), p(v, 1), p(v, 0), p(u, 0), '#ffffff', 0, [j * 64, 2, (j + 1) * 64, 254]);
        for (const top of [0, 1.48]) {
          const a = p(u, 0), b = p(v, 0);
          a[1] += top; b[1] += top;
          solids.quad(a, b, [s, b[1], b[2]], [s, a[1], a[2]], gold);
        }
      }
    }
    for (let i = -11; i <= 11; i++) {
      const u = i / 12;
      bulb(s, crown(u) - .066, u * postOff, .072, i % 2 ? cream : gold);
    }
  }

  for (const s of strings) {
    yield;
    const y = localY(s, 0);
    const strTop = 6.2 + Math.max(0, halfW - 4.0) * 0.25;
    const pos = (t, down = 0) => [s, y + strTop - 0.9 * (1 - t * t) - down, t * postOff];
    for (const side of sides) post(s, pos(side)[2], y + strTop + 0.08, .065, navy);
    for (let j = 0; j < 18; j++) {
      const a = j / 9 - 1, b = (j + 1) / 9 - 1, t = (a + b) / 2;
      solids.quad(pos(a), pos(b), pos(b, .03), pos(a, .03), cream);
      if (j % 4 === 0 || j === 17) {
        const [px, py, pz] = pos(t, .30);
        const r = j % 8 ? .18 : .22;
        const tone = j % 8 ? cream : coral;
        solids.ball(px, py, pz, r, .27, r, tone, 0, 10);
        for (const k of sides) {
          const yy = py + k * .245;
          post(px, pz, yy + .039, .091, navy, yy - .039);
        }
        lights.push([px, py, pz, 1.38, tone]);
      } else {
        solids.quad(pos(a + .006), pos(b - .006), pos(t + .002, .59), pos(t - .002, .59),
          colors[(j + Math.round(Math.abs(s))) % colors.length], -.18);
        bulb(...pos(a, .03), .058, cream);
      }
    }
  }

  for (const [i, s] of flags.entries()) for (const side of sides) {
    const t = side * postOff, y = localY(s, t);
    post(s, t, y + 4.35, .045, navy);
    solids.ball(s, y + 4.38, t, .08, .08, .08, gold);
    const left = (i % 4) * 192;
    const flag = (u, edge) => {
      const width = .94 * (1 - .36 * u ** 7) * edge;
      return [s + width * .68 + .025 * u ** 2, y + 1.62 + u * 2.62, t + side * width * .85];
    };
    for (let j = 0; j < 8; j++) {
      const a = j / 8, b = (j + 1) / 8;
      prints.quad(flag(b, 0), flag(b, 1), flag(a, 1), flag(a, 0), '#ffffff', -.067 * a,
        [left + 2, 766 - b * 508, left + 190, 766 - a * 508], -.067 * b);
    }
  }

  for (const [start, end] of stands) for (const side of sides) {
    const count = Math.round((end - start) / 2.25);
    const point = (s, h) => {
      const t = side * railOff;
      return [s, localY(s, t) + h, t];
    };
    for (let i = 0; i <= count; i++) {
      const s = start + i * (end - start) / count;
      const [, top, t] = point(s, .96);
      post(s, t, top, .036, navy);
      if (i === count) break;
      const ns = start + (i + 1) * (end - start) / count;
      const row = 256 + (i % 2) * 256;
      prints.quad(point(s, .92), point(ns, .92), point(ns, .22), point(s, .22),
        '#ffffff', 0, [770, row + 2, 1534, row + 254]);
    }
    // Roadside flowers nestled along shoulder edge
    const fSteps = Math.ceil((end - start) / .55);
    for (let i = 0; i <= fSteps; i++) {
      if(i%16===0)yield;
      const s = start + i * (end - start) / fSteps;
      const t = side * flowerOff, y = localY(s, t);
      const tint = [coral, gold, cream, '#ff658d'][Math.floor((s - start) / 1.8) % 4];
      for (let j = 0; j < 2; j++) {
        const px = s + .32 * (rand() - .5), pz = t + .50 * (rand() - .5);
        const py = y + .34 + rand() * .11;
        const w = .052 + rand() * .036;
        solids.quad([px - .14, py - .04, pz], [px, py + .02, pz + .14],
          [px + .14, py - .08, pz], [px, y + .12, pz - .08], j ? '#327836' : '#5e963c');
        solids.quad([px, py + w, pz], [px + w, py + .035, pz + w],
          [px, py - w, pz], [px - w, py + .035, pz - w], tint);
        solids.quad([px - w, py, pz], [px, py + .03, pz + w],
          [px + w, py, pz], [px, py + .03, pz - w], tint);
      }
    }
  }

  // Confetti foil near shoulders
  for (let i = 0; i < 240; i++) {
    const s = -halfLen + rand() * len, t = sides[i % 2] * (halfW - 0.15 - rand() ** 2 * 1.1);
    const y = localY(s, t) + .045 + roadLift;
    const ds = rand() * .14 - .07;
    solids.quad([s, y, t], [s + ds, y, t + .08], [s + ds + .038, y, t + .06],
      [s + .038, y, t - .02], colors[i % colors.length]);
  }

  const glow = softSpotsWithTex(lights, shared.glowTex, true);
  const spill = softSpotsWithTex([...gates, ...strings].flatMap(s => sides.map(sd => {
    const t = sd * (halfW * 0.65);
    return [s, localY(s, t) + .06 + roadLift, t, 7.8, '#ffac60'];
  })), shared.glowTex, true, true);
  spill.material.opacity = .24;
  yield;
  group.add(solids.mesh(decor), prints.mesh(art), glow, spill);
  yield;

  const shadows = [];
  const nearB = makeBatch(), farB = makeBatch();
  for (const [start, end] of stands) for (const side of sides) {
    for (const row of [0, 1]) {
      let s = start + .5 + .45 * row + rand() * .25;
      let visited=0;
      while (s < end - .4) {
        if(visited++%9===0)yield;
        const t = side * (rowBase + row * .72 + rand() * .12);
        const y = localY(s, t) + .08;
        if (row === 0 || rand() < .68) {
          spectator(nearB, farB, { x: s, y, z: t, side, h: .84 + .22 * rand() + row * .09 }, rand);
          shadows.push([s, y + .025, t, .85, '#1c102a']);
        }
        s += .92 + rand() * .28;
      }
    }
  }
  yield;
  const closeCrowd=nearB.mesh(fans);
  group.add(closeCrowd);
  yield;
  const farCrowd=farB.mesh(fans);
  group.add(farCrowd, softSpotsWithTex(shadows, shared.shadeTex, false));
  yield;

  // Local confetti bursts
  const perSite = 110;
  const cfMesh = new T.InstancedMesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({
    side: T.DoubleSide, toneMapped: false,
  }), salutes.length * perSite);
  cfMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  cfMesh.frustumCulled = false;
  cfMesh.count = 0;
  for (let i = 0; i < cfMesh.instanceMatrix.count; i++) cfMesh.setColorAt(i, new T.Color(colors[i % colors.length]));
  group.add(cfMesh);
  const cfPaper = new T.Object3D();
  const jets = salutes.map(s => ({
    s, y: localY(s, 0), armed: true, age: Infinity,
    pieces: Array.from({ length: perSite }, (_, i) => ({
      side: sides[i % 2], along: (rand() - .5) * 8.4,
      lift: 4.9 + rand() * 4.2, across: 1.6 + rand() * Math.min(5.2, halfW * 0.9),
      spin: 3 + rand() * 10, delay: rand() * .22, size: .06 + rand() * .072,
    })),
  }));

  if(!opts.stage)parent.add(group);
  delete group.userData.buildMaterials;
  return {
    id: spec.id,
    update(dt, info, day) {
      if (!info) return;
      const dx = info.x - spec.x, dz = info.z - spec.z;
      const ls = dx * sinY + dz * cosY;
      const lt = -dx * cosY + dz * sinY;
      const dist = Math.hypot(dx, dz, info.alt || 0);
      time.value += dt;
      closeCrowd.visible = dist < 52;
      farCrowd.visible = !closeCrowd.visible;
      glow.visible = !day;
      spill.visible = !day;
      decor.color.setScalar(day ? 1 : .84);
      art.color.setScalar(day ? 1 : .8);
      fans.color.setScalar(day ? .94 : .58);

      let count = 0;
      for (const jet of jets) {
        jet.age += dt;
        if (!info.drive) jet.age = Infinity;
        else {
          const dAlong = Math.abs(jet.s - ls);
          if (dAlong > 24) jet.armed = true;
          else if (jet.armed && Math.abs(lt) <= halfW + 0.5) {
            const spd = Math.abs(info.car?.carSpeed || 0);
            if (spd >= 1 && dAlong <= Math.min(18, 6 + spd * .53)) {
              jet.armed = false;
              jet.age = 0;
            }
          }
        }
        if (jet.age > 3.2) continue;
        for (const p of jet.pieces) {
          const age = jet.age - p.delay;
          if (age < 0) continue;
          const spread = 1 - Math.exp(-1.6 * age);
          const apex = p.lift / 9.8;
          const fall = Math.max(0, age - apex), rising = Math.min(age, apex);
          const y = 1.05 + rising * (p.lift - 4.9 * rising) -
            (fall < .3 ? 4.9 * fall * fall : .441 + 2.94 * (fall - .3));
          if (y <= .08) continue;
          const a = age * p.spin;
          cfPaper.position.set(jet.s + p.along * spread + .18 * Math.cos(a), jet.y + y,
            p.side * (postOff - 0.1 - p.across * spread) + .18 * Math.sin(a));
          cfPaper.rotation.set(a, p.along + a * .42, a * .73);
          const size = p.size * Math.min(1, y * 4);
          cfPaper.scale.set(size * .62, size * 1.53, 1);
          cfPaper.updateMatrix();
          cfMesh.setMatrixAt(count++, cfPaper.matrix);
        }
      }
      cfMesh.count = count;
      cfMesh.visible = count !== 0;
      if (count) cfMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      const mats = new Set();
      for (const mesh of group.children) {
        mesh.dispose?.();
        mesh.geometry?.dispose?.();
        if (mesh.material) mats.add(mesh.material);
      }
      for (const m of mats) m.dispose(); // Keep shared textures intact!
      group.clear();
    },
  };
}

export function createFestivalBlock(parent, ground) {
  const group = new T.Group();
  group.name = 'mihara-drive-festa';
  const time = { value: 0 };
  const decor = festivalMaterial(time);
  const art = festivalMaterial(time, makeAtlas());
  const fans = festivalMaterial(time);
  const solids = makeBatch(), prints = makeBatch(), lights = [];
  buildStreet(solids, prints, ground, lights);
  const glow = softSpots(lights, true);
  const spill = softSpots([...MIHARA.gates, ...MIHARA.strings].flatMap(x => sides.map(s => {
    const z = streetZ(x) + s * 2.8;
    return [x, ground(x, z) + .055, z, 7.5, '#ffac60'];
  })), true, true);
  spill.material.opacity = .24;
  group.add(solids.mesh(decor), prints.mesh(art), glow, spill);

  const rand = sequence(417);
  const people = makeAudience(), shadows = [];
  // Cull groups behind the driver without a draw call per person.
  const sections = Array.from({ length: sectionCount }, () => ({ near: makeBatch(), far: makeBatch() }));
  for (const p of people) {
    const y = ground(p.x, p.z) + .149;
    const batch = sections[Math.floor((p.x - startX) / sectionWidth)];
    spectator(batch.near, batch.far, { ...p, y }, rand);
    shadows.push([p.x, y + .025, p.z, .85, '#1c102a']);
  }
  const crowds = sections.map(({ near, far }, i) => {
    const close = near.mesh(fans), distant = far.mesh(fans);
    group.add(close, distant);
    const x = startX + (i + .5) * sectionWidth;
    return { x, z: streetZ(x), close, distant };
  });
  group.add(softSpots(shadows, false));
  const salute = makeSalutes(group, ground);
  parent.add(group);
  return {
    update(dt, info, day) {
      const near = !!info && Math.hypot(info.x - midX, info.z - midZ, info.alt || 0) < 170 + length * .5;
      if (!near && !group.visible) return;
      group.visible = near;
      salute(dt, near ? info : { drive: false });
      if (!near) return;
      time.value += dt;
      for (const crowd of crowds) {
        crowd.close.visible = Math.hypot(info.x - crowd.x, info.z - crowd.z, info.alt || 0) < 39;
        crowd.distant.visible = !crowd.close.visible;
      }
      glow.visible = !day;
      spill.visible = !day;
      decor.color.setScalar(day ? 1 : .84);
      art.color.setScalar(day ? 1 : .8);
      fans.color.setScalar(day ? .94 : .58);
    },
    dispose() {
      group.removeFromParent();
      const materials = new Set();
      for (const mesh of group.children) {
        mesh.dispose?.();
        mesh.geometry.dispose();
        materials.add(mesh.material);
      }
      for (const mat of materials) {
        mat.map?.dispose();
        mat.dispose();
      }
      group.clear();
    },
  };
}
