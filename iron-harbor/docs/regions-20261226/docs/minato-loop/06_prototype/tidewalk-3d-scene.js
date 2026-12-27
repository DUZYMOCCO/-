// 3D scene assembly for the isolated tide-walk preview (非公開・本編未接続).
// Reads the real terrain height/type (03_field/world.js) and the coordinates
// fixed by the previous prototype (./tidewalk-data.js). It does NOT import the
// shared water material, field.js, startup, the service worker or any network
// asset, and adds no THREE.Light objects: everything is drawn with unlit,
// vertex-coloured MeshBasicMaterial so the existing 光・星・反射 stay as-is.
// Shallow flat, deep spot status (未開通), ferry and quay only.

import * as T from '../../../03_field/vendor/three.module.min.js';
import {heightAt, terrainAt, byId} from '../../../03_field/world.js';
import {
  ENTRY_ROUTE, RETURN_ROUTE, BYPASS_ROUTE, DEEP_SPUR_ROUTE, DEEP_SPOT, FERRY, QUAY,
} from './tidewalk-data.js';
import {SEA_ROUTES} from '../../../03_field/sea-routes.js';
import {buildHarbor3D} from './tidewalk-3d-art.js';
import {buildWorldAnchor} from './minato-world-anchor.js';

// Same map window the 2D preview draws (シオの東の約160m×115m).
// 西端だけは既存の地形関数 (heightAt/terrainAt) が返す実地形の範囲で 280 まで
// 広げ、シオ側の帰還・リセット位置 [325,-315] と追従カメラが既存の地形舞台の
// 外（背景の虚空）へ出ないようにする。新しい地形・高さ・画像は作らず、既存の
// 地形データをそのまま読む（実地形の根拠が無い場所は広げない）。
export const SCENE_GRID = Object.freeze({x0:280, x1:464, z0:-350, z1:-226, step:2, lift:.14});

const SUN = new T.Vector3(-.38, .82, .42).normalize();
const COLORS = {
  entry: 0xf5ebd8, return: 0xf0a05a, bypass: 0x6fd0c4, deepSpur: 0x9fe0d6, gate: 0xf8ce91, rim: 0x9fe0d6,
};

// Flat surface marks (路面の目印) and the turn-back mark (引き返す目印): unlit,
// texture-free overlays on the existing ground so the normal walk and the side
// path to the deep read differently at a glance. Nothing here adds a light,
// a water material, a texture or a new route, and nothing enters the deep core.
const MARK = Object.freeze({
  entry: 0xfff1d2, ret: 0xf3b27d, spur: 0xa8eee2, turnBack: 0xff9a5e, lift: .2,
  spacing: Object.freeze({entry: 12, ret: 14, spur: 4}),
});

// Same palette as the 2D terrain cells, lifted a touch so the 3D surface reads.
export function terrainColorAt(x, z){
  const t = terrainAt(x, z), h = heightAt(x, z);
  if (t.type === 'road') return [138, 128, 106];
  if (t.type === 'shallow') {
    const f = Math.max(0, Math.min(1, (t.shallow - .25) / .75));
    const deep = h < -.25 ? .78 : 1;
    return [Math.round((80 + 90 * f) * deep), Math.round((122 + 44 * f) * deep), Math.round((126 + 40 * f) * deep)];
  }
  if (t.type === 'sand') return [104, 95, 77];
  if (t.type === 'forest') return [52, 68, 55];
  if (t.type === 'snow') return [140, 150, 156];
  return [46, 61, 63];
}

function terrainMesh(){
  const {x0, x1, z0, z1, step} = SCENE_GRID;
  const nx = Math.round((x1 - x0) / step) + 1, nz = Math.round((z1 - z0) / step) + 1;
  const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * step, z = z0 + j * step, k = (j * nx + i) * 3;
    pos[k] = x; pos[k + 1] = heightAt(x, z); pos[k + 2] = z;
    const dhx = (heightAt(x + 1, z) - heightAt(x - 1, z)) / 2, dhz = (heightAt(x, z + 1) - heightAt(x, z - 1)) / 2;
    const len = Math.hypot(dhx, 1, dhz), dot = ((-dhx) * SUN.x + SUN.y + (-dhz) * SUN.z) / len;
    const shade = .70 + .30 * Math.max(0, dot);
    const c = terrainColorAt(x, z);
    col[k] = Math.min(1, c[0] / 255 * shade); col[k + 1] = Math.min(1, c[1] / 255 * shade); col[k + 2] = Math.min(1, c[2] / 255 * shade);
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingBox();
  const mesh = new T.Mesh(g, new T.MeshBasicMaterial({vertexColors: true, side: T.DoubleSide}));
  mesh.name = '地形（試作区画）';
  return mesh;
}

// A flat ribbon following a route at terrain height. Width is visual only; the
// collision numbers still come from the model's checkRoute (tank radius).
function routeRibbon(route, color, width, name, {lift = SCENE_GRID.lift, opacity = .95} = {}){
  const pts = route.points, n = pts.length, pos = [], idx = [], half = width / 2;
  for (let i = 0; i < n; i++) {
    const p = pts[i], prev = pts[Math.max(0, i - 1)], next = pts[Math.min(n - 1, i + 1)];
    let dx = next[0] - prev[0], dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
    const ox = -dz * half, oz = dx * half;
    for (const s of [-1, 1]) {
      const x = p[0] + s * ox, z = p[1] + s * oz;
      pos.push(x, heightAt(x, z) + lift, z);
    }
    if (i > 0) {
      const a = (i - 1) * 2, b = a + 1, c = i * 2, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new T.Mesh(g, new T.MeshBasicMaterial({color, side: T.DoubleSide, transparent: opacity < 1,
    opacity, depthWrite: false}));
  m.name = name; m.renderOrder = 2;
  return m;
}

function circleLine(x, z, r, color, name, {lift = .22, y = null, dash = null, n = 48} = {}){
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = i / n * Math.PI * 2, px = x + r * Math.cos(a), pz = z + r * Math.sin(a);
    pts.push(new T.Vector3(px, y === null ? heightAt(px, pz) + lift : y, pz));
  }
  const g = new T.BufferGeometry().setFromPoints(pts);
  const mat = dash
    ? new T.LineDashedMaterial({color, dashSize: dash[0], gapSize: dash[1], transparent: true, opacity: .9})
    : new T.LineBasicMaterial({color, transparent: true, opacity: .85});
  const line = new T.Line(g, mat);
  line.computeLineDistances();
  line.name = name; line.renderOrder = 3;
  return line;
}

// ---- 路面の目印 / 引き返す目印 -------------------------------------------
// Small flat polygons (triangles only, no texture, no light) laid at terrain
// height + MARK.lift. routePose gives the point and unit heading at distance d
// along an existing route; the shapes point along that heading.
function polylineLength(route){
  let n = 0;
  for (let i = 1; i < route.points.length; i++)
    n += Math.hypot(route.points[i][0] - route.points[i - 1][0], route.points[i][1] - route.points[i - 1][1]);
  return n;
}

function routePose(route, d){
  const pts = route.points;
  let acc = 0;
  for (let i = 1; i < pts.length; i++){
    const ax = pts[i - 1][0], az = pts[i - 1][1], bx = pts[i][0], bz = pts[i][1];
    const len = Math.hypot(bx - ax, bz - az);
    if (d <= acc + len || i === pts.length - 1){
      const t = len ? Math.max(0, Math.min(1, (d - acc) / len)) : 0;
      return {x: ax + (bx - ax) * t, z: az + (bz - az) * t, fwd: [(bx - ax) / (len || 1), (bz - az) / (len || 1)]};
    }
    acc += len;
  }
  return {x: pts[0][0], z: pts[0][1], fwd: [1, 0]};
}

function chevronTris(x, z, fx, fz, px, pz, {len = .72, width = .52} = {}){
  const P = (u, v) => [x + fx * u + px * v, z + fz * u + pz * v];
  const tip = P(len * .62, 0), back = P(-len * .48, 0);
  return [[tip, P(-len * .48, width), back], [tip, back, P(-len * .48, -width)]];
}

function rectTris(x, z, fx, fz, px, pz, len, half){
  const P = (u, v) => [x + fx * u + px * v, z + fz * u + pz * v];
  const a = P(len * .5, half), b = P(len * .5, -half), c = P(-len * .5, -half), d = P(-len * .5, half);
  return [[a, b, c], [a, c, d]];
}

function diamondTris(x, z, fx, fz, px, pz, r){
  const tip = [x + fx * r, z + fz * r], right = [x + px * r, z + pz * r], back = [x - fx * r, z - fz * r], left = [x - px * r, z - pz * r];
  return [[tip, right, back], [tip, back, left]];
}

function markTrisAlong(route, spacing, shape, {from = 6, to = null} = {}){
  const total = polylineLength(route), end = to === null ? total - 6 : to, out = [];
  for (let d = from + spacing * .5; d < end; d += spacing){
    const p = routePose(route, d), [fx, fz] = p.fwd, px = -fz, pz = fx;
    if (shape === 'chevron') out.push(...chevronTris(p.x, p.z, fx, fz, px, pz));
    else if (shape === 'dash') out.push(...rectTris(p.x, p.z, fx, fz, px, pz, 1.1, .2));
    else out.push(...diamondTris(p.x, p.z, fx, fz, px, pz, .34));
  }
  return out;
}

// Turn-back mark at the rim: a stop bar across the spur plus two chevrons
// pointing back toward the fork. Every vertex stays at or outside the rim, so
// the unopened deep core is never entered or connected from here.
function turnBackTris(){
  const route = DEEP_SPUR_ROUTE, total = polylineLength(route);
  const rim = routePose(route, total), [fx, fz] = rim.fwd;
  const out = [...rectTris(rim.x, rim.z, fx, fz, -fz, fx, .42, 1.35)];
  for (const d of [total - 1.25, total - 2.2]){
    const p = routePose(route, d), [bx, bz] = [-p.fwd[0], -p.fwd[1]];
    out.push(...chevronTris(p.x, p.z, bx, bz, -bz, bx, {len: .8, width: .55}));
  }
  return out;
}

function flatMarkGeometry(tris){
  const pos = new Float32Array(tris.length * 9);
  let k = 0;
  for (const [a, b, c] of tris) for (const [x, z] of [a, b, c]){
    pos[k++] = x; pos[k++] = heightAt(x, z) + MARK.lift; pos[k++] = z;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

function flatMarkMesh(tris, color, name){
  const m = new T.Mesh(flatMarkGeometry(tris), new T.MeshBasicMaterial({color, side: T.DoubleSide, depthWrite: false}));
  m.name = name; m.renderOrder = 4;
  return m;
}

// ---- 港の目印: 遠景の船の輪郭 / 岸壁の到着目印 ------------------------------
// Eight simple, unlit, texture-free shapes (3 for the still-floating passenger
// ship read from afar, 5 for the quay arrival gate). They are visual only: no
// colliders, no route/terrain change and nothing inside the unopened deep.
const PORT = Object.freeze({
  silhouette: 0xbcd6d0, waterline: 0xd7ece6, funnel: 0xd98a55,
  post: 0xf8ce91, beam: 0xe8b06b, lantern: 0xffe7b0, ring: 0xf8ce91,
  waterlineY: FERRY.floatY + .14,
  inset: 2.2, postH: 3.4, postHalf: .16,
});

// World position of a point given in the ferry's local frame (lx across, lz along).
function ferryPoint(lx, ly, lz){
  const c = Math.cos(FERRY.yaw), s = Math.sin(FERRY.yaw);
  return [FERRY.x + lx * c + lz * s, ly, FERRY.z - lx * s + lz * c];
}

// A vertical silhouette panel on the ship's centre plane. It is slightly larger
// than the reference hull and leans its funnel forward, so the pale rim that
// protrudes past the opaque art reads as a "still afloat" outline from afar.
function ferrySilhouetteMesh(){
  const quad = (z0, z1, y0, y1) => [
    [ferryPoint(0, y1, z0), ferryPoint(0, y1, z1), ferryPoint(0, y0, z1)],
    [ferryPoint(0, y1, z0), ferryPoint(0, y0, z1), ferryPoint(0, y0, z0)],
  ];
  const tris = [
    ...quad(-28, 28.5, -1.5, 10.9),          // hull band
    ...quad(-20, 11, 10.9, 12.4),            // cabin deck
    // leaning funnel (trapezoid): base wider at deck, tip shifted forward
    ...[
      [ferryPoint(0, 12.4, 2.2), ferryPoint(0, 12.4, 7.6), ferryPoint(0, 16.9, 6.6)],
      [ferryPoint(0, 12.4, 2.2), ferryPoint(0, 16.9, 6.6), ferryPoint(0, 16.9, 4.4)],
    ],
    // forward mast
    ...[
      [ferryPoint(0, 12.4, -7.9), ferryPoint(0, 12.4, -6.1), ferryPoint(0, 15.6, -6.6)],
    ],
  ];
  const pos = new Float32Array(tris.length * 9);
  let k = 0;
  for (const [a, b, c] of tris) for (const p of [a, b, c]) { pos[k++] = p[0]; pos[k++] = p[1]; pos[k++] = p[2]; }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  const m = new T.Mesh(g, new T.MeshBasicMaterial({color: PORT.silhouette, transparent: true, opacity: .5,
    side: T.DoubleSide, depthWrite: false}));
  m.name = '遠景の輪郭（浮いた旅客船）'; m.renderOrder = 1;
  return m;
}

function waterlineRing(){
  const pts = [], n = 64, y = PORT.waterlineY;
  for (let i = 0; i <= n; i++){
    const a = i / n * Math.PI * 2;
    const [x, , z] = ferryPoint(7.8 * Math.sin(a), y, 26.8 * Math.cos(a));
    pts.push(new T.Vector3(x, y, z));
  }
  const g = new T.BufferGeometry().setFromPoints(pts);
  const line = new T.Line(g, new T.LineBasicMaterial({color: PORT.waterline, transparent: true, opacity: .9}));
  line.name = '浮力の水輪（旅客船の水際）'; line.renderOrder = 3;
  return line;
}

function funnelTipCone(){
  const [x, , z] = ferryPoint(-.36, 0, 3.92);          // reference funnel top
  const h = 2.5, m = new T.Mesh(new T.ConeGeometry(1.15, h, 8, 1, true),
    new T.MeshBasicMaterial({color: PORT.funnel, side: T.DoubleSide}));
  m.position.set(x, 14.75 + h / 2, z);
  m.name = '傾いた煙突の先（旅客船）';
  return m;
}

// Arrival gate across the existing entry route at the quay anchor: two posts,
// a crossbeam, a lantern above it and a flat ring on the ground. The route,
// terrain and quay art are untouched; the shapes are only visual.
function buildQuayArrival(){
  const group = new T.Group(); group.name = '岸壁の到着目印';
  const pts = ENTRY_ROUTE.points, i = ENTRY_ROUTE.anchors.quay;
  const a = pts[i - 1], b = pts[i], c = pts[i + 1];
  let dx = c[0] - a[0], dz = c[1] - a[1];
  const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  const px = -dz, pz = dx;
  const side = s => [b[0] + px * PORT.inset * s, b[1] + pz * PORT.inset * s];
  const [lx, lz] = side(1), [rx, rz] = side(-1);
  const ly = heightAt(lx, lz), ry = heightAt(rx, rz), ground = (ly + ry) / 2;
  const postGeo = new T.BoxGeometry(.32, PORT.postH, .32);
  const postMat = new T.MeshBasicMaterial({color: PORT.post});
  const left = new T.Mesh(postGeo, postMat), right = new T.Mesh(postGeo, postMat);
  left.position.set(lx, ly + PORT.postH / 2, lz); left.name = '到着ゲート柱（左）';
  right.position.set(rx, ry + PORT.postH / 2, rz); right.name = '到着ゲート柱（右）';
  const beam = new T.Mesh(new T.BoxGeometry(PORT.inset * 2 + .32, .22, .24),
    new T.MeshBasicMaterial({color: PORT.beam, side: T.DoubleSide}));
  beam.position.set(b[0], ground + PORT.postH + .11, b[1]);
  beam.rotation.y = Math.atan2(-pz, px);
  beam.name = '到着ゲート梁';
  const lantern = new T.Mesh(new T.OctahedronGeometry(.6, 0),
    new T.MeshBasicMaterial({color: PORT.lantern, side: T.DoubleSide}));
  lantern.position.set(b[0], ground + PORT.postH + 1.15, b[1]);
  lantern.name = '到着ランタン（岸壁）';
  const ring = new T.Mesh(new T.RingGeometry(1.12, 1.5, 24),
    new T.MeshBasicMaterial({color: PORT.ring, side: T.DoubleSide, depthWrite: false}));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(b[0], heightAt(b[0], b[1]) + .22, b[1]);
  ring.name = '岸壁の到着リング'; ring.renderOrder = 4;
  group.add(left, right, beam, lantern, ring);
  return group;
}

// シオ側の帰路目印 (private prototype copy only). Shown only while the
// collected return walk is in progress. It authors no new art: the post,
// lantern and ground ring reuse the exact geometry and material instances of
// the existing quay arrival marker, so the look is identical. No light,
// colour, arrow, text, control, timer or route/judgement change.
export const SHIO_RETURN = Object.freeze({x: 331.5, z: -311.6});

function buildShioReturn(quayArrival){
  const group = new T.Group(); group.name = 'シオ側の帰路目印';
  const postSrc = quayArrival.getObjectByName('到着ゲート柱（左）');
  const lanternSrc = quayArrival.getObjectByName('到着ランタン（岸壁）');
  const ringSrc = quayArrival.getObjectByName('岸壁の到着リング');
  const ground = heightAt(SHIO_RETURN.x, SHIO_RETURN.z);
  const post = new T.Mesh(postSrc.geometry, postSrc.material);
  post.name = 'シオ側の帰路灯り・柱';
  post.position.set(SHIO_RETURN.x, ground + PORT.postH / 2, SHIO_RETURN.z);
  const lantern = new T.Mesh(lanternSrc.geometry, lanternSrc.material);
  lantern.name = 'シオ側の帰路灯り・ランタン';
  lantern.position.set(SHIO_RETURN.x, ground + PORT.postH + 1.15, SHIO_RETURN.z);
  const ring = new T.Mesh(ringSrc.geometry, ringSrc.material);
  ring.name = 'シオ側の帰路道標・リング';
  ring.rotation.copy(ringSrc.rotation);
  ring.position.set(SHIO_RETURN.x, ground + .22, SHIO_RETURN.z);
  ring.renderOrder = ringSrc.renderOrder;
  group.add(post, lantern, ring);
  group.visible = false;
  return {group, post, lantern, ring};
}

export function createTidewalkScene({worldAnchor = true} = {}){
  const scene = new T.Scene();
  scene.background = new T.Color(0x121b1f);
  scene.add(terrainMesh());

  const harbor = buildHarbor3D();
  scene.add(harbor.group);

  // 港の目印: the ship's far silhouette (pale plane, waterline ring, funnel
  // tip) and the quay arrival gate (two posts, beam, lantern, ground ring).
  const ferryOutline = new T.Group(); ferryOutline.name = '浮いた旅客船の輪郭（遠景）';
  ferryOutline.add(ferrySilhouetteMesh(), waterlineRing(), funnelTipCone());
  scene.add(ferryOutline);
  const quayArrival = buildQuayArrival();
  scene.add(quayArrival);

  // 折れた吊り橋の門: one world-fixed route-side landmark. It is built once
  // from the existing harbor/quay-arrival shapes and never switched by the
  // flow snapshot. `?anchor=off` omits it for side-by-side comparison.
  const anchorMark = worldAnchor ? buildWorldAnchor({harbor, quayArrival}) : null;
  if (anchorMark) scene.add(anchorMark.group);

  // シオ側の帰路目印: hidden until the collected return walk is shown by the
  // page. Shares the arrival marker's geometry/materials; nothing else changes.
  const shioReturnMark = buildShioReturn(quayArrival);
  scene.add(shioReturnMark.group);

  const routes = new T.Group(); routes.name = 'ルート';
  const entry = routeRibbon(ENTRY_ROUTE, COLORS.entry, 1.3, '進入ルート');
  const ret = routeRibbon(RETURN_ROUTE, COLORS.return, 1.1, '帰路', {opacity: .9});
  const bypass = routeRibbon(BYPASS_ROUTE, COLORS.bypass, 1.0, '裏側の経路', {opacity: .9});
  const spur = routeRibbon(DEEP_SPUR_ROUTE, COLORS.deepSpur, .8, '深みへの導線', {opacity: .95});
  routes.add(entry, ret, bypass, spur);
  scene.add(routes);

  // 路面の目印: the normal walk gets forward chevrons (進入) and dashes (帰路);
  // the deep side path gets small diamonds. 引き返す目印: the amber stop bar and
  // backward chevrons at the spur's rim tell the walker to turn back there.
  const marks = new T.Group(); marks.name = '路面の目印';
  const spurLength = polylineLength(DEEP_SPUR_ROUTE);
  const entryMarks = flatMarkMesh(markTrisAlong(ENTRY_ROUTE, MARK.spacing.entry, 'chevron'), MARK.entry, '通常進路の路面目印（進入）');
  const returnMarks = flatMarkMesh(markTrisAlong(RETURN_ROUTE, MARK.spacing.ret, 'dash'), MARK.ret, '通常進路の路面目印（帰路）');
  const spurMarks = flatMarkMesh(markTrisAlong(DEEP_SPUR_ROUTE, MARK.spacing.spur, 'diamond', {from: 1.6, to: spurLength - 1.2}), MARK.spur, '深みへの寄り道の路面目印');
  marks.add(entryMarks, returnMarks, spurMarks);
  scene.add(marks);
  const turnBack = flatMarkMesh(turnBackTris(), MARK.turnBack, '引き返す目印（深みの縁）');
  scene.add(turnBack);

  // Tide marker ring (real marker radius) and the sea-gate portal ring (r=7).
  const fromTide = ENTRY_ROUTE.points[0];
  const portal = SEA_ROUTES['wreck-sea'].portal;
  scene.add(circleLine(fromTide[0], fromTide[1], byId.tide.r, COLORS.entry, 'シオリング', {dash: [.9, .8]}));
  const gateRing = circleLine(portal.x, portal.z, portal.r, COLORS.gate, '瓦礫の海の入口リング', {dash: [1.1, .8], lift: .26});
  scene.add(gateRing);

  // 浅瀬の深み: one real dip, drawn as a dark shallow disc with rim/core rings.
  // The spur ends at the rim and the dashed cue toward the centre is 未開通 only.
  const deepGroup = new T.Group(); deepGroup.name = DEEP_SPOT.name;
  const rimSamples = [];
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    rimSamples.push(heightAt(DEEP_SPOT.x + DEEP_SPOT.rimRadius * Math.cos(a), DEEP_SPOT.z + DEEP_SPOT.rimRadius * Math.sin(a)));
  }
  const rimAvg = rimSamples.reduce((s, h) => s + h, 0) / rimSamples.length;
  const disc = new T.Mesh(new T.CircleGeometry(DEEP_SPOT.rimRadius, 40),
    new T.MeshBasicMaterial({color: 0x07182a, transparent: true, opacity: .62, depthWrite: false, side: T.DoubleSide}));
  disc.rotation.x = -Math.PI / 2;
  disc.position.set(DEEP_SPOT.x, rimAvg + .04, DEEP_SPOT.z);
  disc.name = '深みの濃紺ディスク（未開通）'; disc.renderOrder = 1;
  deepGroup.add(disc);
  for (const f of [1, .78, .56, .34]) {
    deepGroup.add(circleLine(DEEP_SPOT.x, DEEP_SPOT.z, DEEP_SPOT.rimRadius * f, COLORS.rim,
      `深みリング ${f}`, {lift: .10, dash: f === 1 ? [.8, .7] : null}));
  }
  const rimPoint = DEEP_SPUR_ROUTE.points[DEEP_SPUR_ROUTE.anchors.rim];
  const descent = new T.Line(new T.BufferGeometry().setFromPoints([
    new T.Vector3(rimPoint[0], heightAt(rimPoint[0], rimPoint[1]) + .24, rimPoint[1]),
    new T.Vector3(DEEP_SPOT.x, heightAt(DEEP_SPOT.x, DEEP_SPOT.z) + .24, DEEP_SPOT.z),
  ]), new T.LineDashedMaterial({color: COLORS.gate, dashSize: .6, gapSize: .5, transparent: true, opacity: .8}));
  descent.computeLineDistances();
  descent.name = '深みへの未開通の降下線';
  deepGroup.add(descent);
  scene.add(deepGroup);

  // Walker marker: a small pin on the ground at the current snapshot position.
  const walker = new T.Group(); walker.name = '現在地';
  const pinMat = new T.MeshBasicMaterial({color: 0xfff4d6});
  const pin = new T.Mesh(new T.ConeGeometry(.85, 2.4, 12), pinMat);
  pin.rotation.x = Math.PI; // point down at the ground point
  pin.position.y = 1.6;
  const base = new T.Mesh(new T.RingGeometry(1.15, 1.6, 24), new T.MeshBasicMaterial({color: 0xfff4d6, side: T.DoubleSide}));
  base.rotation.x = -Math.PI / 2; base.position.y = .12;
  walker.add(pin, base);
  scene.add(walker);

  // The full encounter overlay from the read-only port is not part of this
  // minato-loop prototype copy; the scene itself is the reused terrain/look.

  let bypassVisible = true, portMarksVisible = true, shioReturnVisible = false, last = null;
  function update(snapshot, {onDetour = false, shioReturn = false} = {}) {
    const p = snapshot.position;
    walker.position.set(p.x, heightAt(p.x, p.z) + .05, p.z);
    const c = onDetour ? 0xb8f0e6 : 0xfff4d6;
    pinMat.color.setHex(c); base.material.color.setHex(c);
    shioReturnVisible = Boolean(shioReturn);
    shioReturnMark.group.visible = shioReturnVisible;
    last = {x: p.x, y: heightAt(p.x, p.z), z: p.z, heading: p.heading, onDetour, shioReturnVisible};
  }
  function setBypassVisible(visible){ bypassVisible = !!visible; bypass.visible = bypassVisible; }
  function setPortMarksVisible(visible){ portMarksVisible = !!visible; ferryOutline.visible = quayArrival.visible = portMarksVisible; }
  function lights(){ const out = []; scene.traverse(o => { if (o.isLight) out.push(o); }); return out; }
  update({position: {x: fromTide[0], z: fromTide[1], heading: 0}});
  return {
    version: 1,
    scene, routes, harbor, deep: deepGroup, gate: gateRing, walker,
    marks, turnBack, markColors: MARK,
    ferryOutline, quayArrival, portColors: PORT,
    worldAnchor: anchorMark,
    shioReturnMark, shioReturnAt: [SHIO_RETURN.x, SHIO_RETURN.z],
    grid: SCENE_GRID,
    landmarks: {ferry: [FERRY.x, FERRY.z], quay: [QUAY.x, QUAY.z], portal: [portal.x, portal.z], deep: [DEEP_SPOT.x, DEEP_SPOT.z]},
    update, setBypassVisible, setPortMarksVisible, lights,
    state: () => ({...last, bypassVisible, portMarksVisible}),
  };
}
