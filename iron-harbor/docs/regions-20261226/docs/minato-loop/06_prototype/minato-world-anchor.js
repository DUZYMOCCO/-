// Minato-loop prototype (private copy only): one world-fixed route-side
// landmark, 「折れた吊り橋の門」. It is visible from Shio / along the entry
// route and from the return road without any snapshot switch, text, HUD,
// control, timer, collision, save, collection or progress change.
//
// Reuse only: every mesh shares geometry/material instances that already
// exist in this preview (the harbor quay showpiece and the quay arrival gate).
// No new geometry, texture, light, colour, sprite or arrow is authored here;
// final new art is left to Astra. The position and opening direction are
// derived from the existing entry route next to the quay, so the gate is
// world-fixed and aligned with the real route/arrival direction.
import * as T from '../../../03_field/vendor/three.module.min.js';
import {heightAt} from '../../../03_field/world.js';
import {ENTRY_ROUTE, QUAY} from './tidewalk-data.js';

export const WORLD_ANCHOR = Object.freeze({
  id: 'broken-suspension-gate',
  name: '折れた吊り橋の門',
  x: 375.5,
  z: -293.5,
  // Centre line of the entry route runs about 8 m west-south of the gate.
  offsetM: 8.0,
  note: '深い浅瀬ルートの桟橋手前、東側の路肩に立つワールド固定の門。既存の桟橋と到着門の形を再構成し、往路・復路・寄り道で同じ位置・同じ向きのまま見える。',
});

// Same reference check points used by the Node inspection. Distances are
// along the existing route data, not camera-following markers.
export const WORLD_ANCHOR_CHECKS = Object.freeze([
  Object.freeze({id: 'entry-start', route: 'entry', d: 0}),
  Object.freeze({id: 'entry-shore', route: 'entry', d: 34.5}),
  Object.freeze({id: 'entry-deep-fork', route: 'entry', d: 48.6}),
  Object.freeze({id: 'entry-quay-before', route: 'entry', d: 56}),
  Object.freeze({id: 'entry-quay', route: 'entry', d: 72}),
  Object.freeze({id: 'entry-ship-west', route: 'entry', d: 80}),
  Object.freeze({id: 'return-shio-before', route: 'return', d: 80}),
  Object.freeze({id: 'return-shio', route: 'return', d: 101.6}),
]);

// `?anchor=off` (and its aliases) keeps the previous scene for A/B viewing.
// Default is the new world-fixed landmark. No DOM, storage or network here.
export function worldAnchorEnabled(search = '') {
  const text = String(search || '');
  if (!text || text === '?') return true;
  let value = '';
  try {
    const query = new URLSearchParams(text[0] === '?' ? text.slice(1) : text);
    value = String(query.get('anchor') ?? query.get('world-anchor') ?? '').toLowerCase();
  } catch {
    return true;
  }
  return !['off', '0', 'false', 'old', 'none', 'no'].includes(value);
}

// World-fixed placement and orientation. The gate stands beside the entry
// route segment from the deep fork to the quay, 8 m off the centre line. Its
// tower line (local +Z, the crossbar) is parallel to that real route/arrival
// segment, and its opening (local +X) faces the route center line, so the
// portal is face-on to Shio traffic and never cuts across the drive lane.
export function worldAnchorFrame() {
  const points = ENTRY_ROUTE.points;
  const i = ENTRY_ROUTE.anchors.deepFork; // [366,-296] -> [369,-288]
  const a = points[i], b = points[i + 1];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len = Math.hypot(dx, dz) || 1;
  const fx = dx / len, fz = dz / len;
  const vx = WORLD_ANCHOR.x - a[0], vz = WORLD_ANCHOR.z - a[1];
  const t = Math.max(0, Math.min(1, (vx * dx + vz * dz) / (dx * dx + dz * dz)));
  const bx = a[0] + dx * t, bz = a[1] + dz * t;
  const ox = WORLD_ANCHOR.x - bx, oz = WORLD_ANCHOR.z - bz;
  const offsetM = Math.hypot(ox, oz);
  // Unit normal pointing from the nearest route point to the gate (east-north).
  const ax = ox / (offsetM || 1), az = oz / (offsetM || 1);
  // The opening faces the route (opposite the offset).
  const faceX = -ax, faceZ = -az;
  return Object.freeze({
    x: WORLD_ANCHOR.x, z: WORLD_ANCHOR.z,
    ground: heightAt(WORLD_ANCHOR.x, WORLD_ANCHOR.z),
    forward: Object.freeze([fx, fz]),
    across: Object.freeze([ax, az]),
    opening: Object.freeze([faceX, faceZ]),
    base: Object.freeze([bx, bz]),
    offset: Object.freeze([ox, oz]),
    offsetM,
    alongM: t * len,
    // Y rotation mapping local +X to `opening` and local +Z parallel to the route.
    yaw: Math.atan2(-faceZ, faceX),
  });
}

const X_AXIS = new T.Vector3(1, 0, 0);

function meshFrom(source, name) {
  const mesh = new T.Mesh(source.geometry, source.material);
  mesh.name = name;
  return mesh;
}

// A box beam that shares an existing mesh's geometry/material. The existing
// arrival beam is 4.72 m long on local X, .22 high and .24 deep; thick/deep
// scale those two small axes. No new geometry is created.
function spannedBeam(source, a, b, thick, deep, name, baseLength) {
  const start = new T.Vector3(a[0], a[1], a[2]);
  const end = new T.Vector3(b[0], b[1], b[2]);
  const dir = end.clone().sub(start);
  const length = dir.length() || 1e-6;
  const mesh = meshFrom(source, name);
  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(X_AXIS, dir.normalize());
  mesh.scale.set(length / baseLength, thick, deep);
  return mesh;
}

export function buildWorldAnchor({harbor, quayArrival} = {}) {
  const frame = worldAnchorFrame();
  const sources = {
    post: quayArrival?.getObjectByName('到着ゲート柱（左）'),
    beam: quayArrival?.getObjectByName('到着ゲート梁'),
    lantern: quayArrival?.getObjectByName('到着ランタン（岸壁）'),
    ring: quayArrival?.getObjectByName('岸壁の到着リング'),
    quay: harbor?.quay,
  };
  for (const [key, source] of Object.entries(sources)) {
    if (!source || !source.geometry || !source.material)
      throw new Error(`world anchor needs the existing harbor source: ${key}`);
  }
  const beamLength = Number(sources.beam.geometry.parameters?.width) || 4.72;
  const postHeight = Number(sources.post.geometry.parameters?.height) || 3.4;

  const group = new T.Group();
  group.name = `${WORLD_ANCHOR.name}（ワールド固定）`;
  group.position.set(frame.x, frame.ground, frame.z);
  // Local +X opens toward the entry route; local +Z is the crossbar line,
  // parallel to the real route/arrival segment leading to the quay.
  group.rotation.y = frame.yaw;

  // Gate crossbar half-span. The two tower lines stand on the existing
  // route's perpendicular, 5.2 m apart, leaving the route lane clear.
  const half = 2.6;
  const deckY = 6.2;
  const tower = (z, height, side) => {
    const postX = 0.38;
    for (const x of [-postX, postX]) {
      const post = meshFrom(sources.post, `吊り橋門・塔${side}柱${x < 0 ? '前' : '奥'}`);
      post.scale.set(2.0, height / postHeight, 2.0);
      post.position.set(x, height * 0.5, z);
      group.add(post);
    }
    // Reused ochre beam as the tower cap and a lower tie.
    group.add(spannedBeam(sources.beam,
      [-postX - 0.16, height - 0.30, z], [postX + 0.16, height - 0.30, z],
      1.25, 1.15, `吊り橋門・塔${side}頂部梁`, beamLength));
    group.add(spannedBeam(sources.beam,
      [-postX - 0.10, height * 0.52, z], [postX + 0.10, height * 0.52, z],
      0.72, 0.82, `吊り橋門・塔${side}中段梁`, beamLength));
    group.add(spannedBeam(sources.beam,
      [-postX, height * 0.26, z], [postX, height * 0.64, z],
      0.55, 0.64, `吊り橋門・塔${side}斜材前`, beamLength));
    group.add(spannedBeam(sources.beam,
      [postX, height * 0.26, z], [-postX, height * 0.64, z],
      0.55, 0.64, `吊り橋門・塔${side}斜材奥`, beamLength));
  };
  const heightA = 14.2, heightB = 13.1;
  tower(half, heightA, 'A');
  tower(-half, heightB, 'B');

  // The broken span is the existing quay showpiece recut (shared geometry)
  // and shrunk to a hanging bridge deck between the two towers. Its existing
  // missing slab and bent rust arm become the break and remaining suspension
  // arm; the original quay mesh stays untouched at its own position.
  const deck = new T.Group();
  deck.name = '折れた吊り橋・残った橋床（既存桟橋）';
  const deckMesh = meshFrom(sources.quay, '折れた橋床・桟橋形状');
  deckMesh.position.set(-QUAY.x, 0, -QUAY.z);
  deck.add(deckMesh);
  deck.position.set(0, deckY, 0);
  deck.rotation.order = 'YXZ';
  deck.rotation.set(0.13, 0, 0.07);
  deck.scale.set(0.32, 0.45, 0.27);
  group.add(deck);

  // Broken crossbeam: the left half still hangs from tower A, the right
  // half has dropped steeply from tower B, leaving a visible centre gap.
  group.add(spannedBeam(sources.beam,
    [0, heightA - 0.55, half - 0.15], [0, heightA - 1.65, 0.62],
    1.55, 1.35, '吊り橋門・折れた上梁（左）', beamLength));
  group.add(spannedBeam(sources.beam,
    [0, heightB - 0.45, -half + 0.15], [0, heightB - 3.45, -0.72],
    1.45, 1.28, '吊り橋門・折れた上梁（右）', beamLength));

  // Suspension cables, also shared arrival-beam geometry, use the existing
  // pale lantern material to read against the ochre towers. Left cable is
  // attached; right cable hangs free past the broken gap.
  const cable = (a, b, name, thick = 0.92, deep = 0.72) => {
    const mesh = spannedBeam(sources.beam, a, b, thick, deep, name, beamLength);
    mesh.material = sources.lantern.material;
    return mesh;
  };
  const sagA = [0, 9.15, 1.18], sagB = [0, 8.70, -1.25];
  group.add(cable([0, heightA - 0.40, half], sagA, '吊り橋門・主索（左・吊り残り）'));
  group.add(cable(sagA, [0, deckY + 0.72, 0.72], '吊り橋門・主索（左・橋床接続）'));
  group.add(cable([0, heightB - 0.40, -half], sagB, '吊り橋門・主索（右・破断手前）'));
  group.add(cable(sagB, [0, deckY + 0.05, -0.30], '吊り橋門・主索（右・破断垂れ下がり）', 0.82, 0.64));
  group.add(cable([0, heightA * 0.72, half], [0, deckY + 0.15, half - 0.20],
    '吊り橋門・垂直吊材（左）', 0.52, 0.50));

  // Existing quay-arrival lantern reused as the surviving top beacon and the
  // lantern left hanging at the snapped cable end.
  const lanternTop = meshFrom(sources.lantern, '吊り橋門・残った頂灯');
  lanternTop.position.set(0, heightA + 0.62, half);
  lanternTop.scale.setScalar(1.15);
  group.add(lanternTop);
  const lanternHang = meshFrom(sources.lantern, '吊り橋門・破断に垂れた灯');
  lanternHang.position.set(0, deckY - 0.42, -0.30);
  lanternHang.scale.setScalar(1.22);
  group.add(lanternHang);

  // Existing arrival ground rings at the tower feet (flat lay/order kept).
  for (const [z, side] of [[half, 'A'], [-half, 'B']]) {
    const ring = meshFrom(sources.ring, `吊り橋門・足元リング${side}`);
    ring.rotation.copy(sources.ring.rotation);
    ring.position.set(0, 0.22, z);
    ring.scale.setScalar(0.85);
    ring.renderOrder = sources.ring.renderOrder;
    group.add(ring);
  }
  group.updateMatrixWorld(true);
  return {group, deck, sources, frame, visible: true};
}
