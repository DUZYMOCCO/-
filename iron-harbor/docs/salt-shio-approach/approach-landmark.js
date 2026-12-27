// 非公開・独立試作「シオ道路→塩湖入口B：約57mの見える支道」の入口手前に置く、
// 視覚だけの目印。既存ゲームの中にある道路標（峠の手描き案内板）と門灯
// （北門の側灯）の geometry / material をそのまま流用し、新しい画像・
// テクスチャ・マテリアル・当たり判定は一切作らない。
//
// - 既定では無効。installApproachLandmark(host) は何もしない。
//   field-bridge.js が enabled:true の明示時だけ呼ぶ。
// - 置く場所は、既存候補の地上経路（シオ道路終点 414,-312 → 入口B 470,-304）を
//   入口Bの手前 10m に戻った地点。座標は既存候補から複製・補間するだけで、
//   新しい道路・目的地・地図座標は作らない。
// - 目印は当たり判定を持たない。world.js の obstacles や isBlocked、既存の
//   停車進入・復帰・地図の通常入口には触れない。
// - 新規美術が必要な部分は Astra に任せる。
import * as T from '../../03_field/vendor/three.module.min.js';
import {Batch} from '../../03_field/geometry.js';
import {bounds, heightAt, isBlocked, terrainAt} from '../../03_field/world.js';
import {ENTRANCE_B, POLICY, inspectApproach, measureClearRadius} from './approach-model.js';

const finite = value => typeof value === 'number' && Number.isFinite(value);
const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

// 流用元の既存オブジェクト名。03_field/weather.js の addSigns が作る案内板と、
// 03_field/hearth-repair-art.js の gateLamps が作る北門の側灯。
export const SOURCE = deepFreeze({
  signAtlas: '峠の手描き案内板',
  signCell: 6,
  signLabel: '潮　敷',
  lampRoot: '北門の側灯・状態',
  lampFrame: 'gate-lamps-intact',
  lampGlow: 'gate-lamps-glow',
  paintPrefix: '集落・廃構 ',
});

// 既存の北門の側灯（03_field/hearth-repair-art.js）の寸法。この値をコピーして
// 目印の支柱位置と高さを決める。灯り自体は既存 geometry を拡大率だけで配置する。
export const LAMP_SOURCE = deepFreeze({
  scale: 0.55,
  armX: 6.36,
  armY: 6.23,
  lampX: 5.77,
  lampY: 5.91,
});

export const LANDMARK_DESIGN = deepFreeze({
  id: 'salt-entrance-b-approach-landmark',
  kind: 'visual-only-landmark',
  label: '塩湖入口B 入口手前の目印（既存の道路標と灯り）',
  enabledByDefault: false,
  addsCollider: false,
  // 既存候補の入口B (470,-304) から、既存の地上経路に沿って手前へ戻る距離。
  beforeEntrance: 10,
  lampScale: LAMP_SOURCE.scale,
  // 入口Bの停車半径（2.3m）より十分手前。経路の幅（片側 2.3m）の外に支柱を置く。
  postOffset: LAMP_SOURCE.armX * LAMP_SOURCE.scale,
  postSize: 0.12,
  postBurial: 0.12,
  footSize: 0.30,
  footHeight: 0.10,
  armY: LAMP_SOURCE.armY * LAMP_SOURCE.scale,
  boardCenterY: 2.55,
  boardBackingGap: 0.04,
  boardBackingDepth: 0.05,
  boardHangerOffset: 1.0,
  boardFrontGap: 0.04,
  minFootClearRadius: 0.5,
});

const insideBounds = p => !!p && finite(p.x) && finite(p.z)
  && p.x > bounds.x0 && p.x < bounds.x1 && p.z > bounds.z0 && p.z < bounds.z1;

function failed(reason, values = {}) {
  return deepFreeze({
    ok: false, reason, center: null, yaw: 0, groundY: null, ux: 0, uz: 0,
    localX: null, entranceDistance: 0, posts: [], checks: {},
    collider: null, addsCollider: false, enabledByDefault: false,
    ...values,
  });
}

// 既存候補の地上経路（route[0]=シオ道路終点, route[1]=入口B）から、入口手前の
// 目印位置・向き・支柱位置を求める。地形・障害物は既存の heightAt / isBlocked を
// 読むだけで、新しい座標や地形は作らない。条件を満たさなければ ok:false。
export function planLandmark({
  inspection = inspectApproach(), design = LANDMARK_DESIGN,
  blocked = isBlocked, ground = heightAt, surface = terrainAt, measure = measureClearRadius,
} = {}) {
  if (!inspection || inspection.connected !== true || inspection.status !== 'available') {
    return failed('inspection-not-connected');
  }
  const route = inspection.groundRoute ?? inspection.route;
  if (!Array.isArray(route) || route.length < 2) return failed('route-missing');
  const start = route[0];
  const entrance = route.at(-1) ?? ENTRANCE_B;
  if (!insideBounds(start) || !insideBounds(entrance)) return failed('route-outside-bounds');
  const dx = entrance.x - start.x;
  const dz = entrance.z - start.z;
  const length = Math.hypot(dx, dz);
  if (!(length > 0)) return failed('route-zero-length');
  const before = design?.beforeEntrance;
  if (!finite(before) || !(before > 0) || !(before < length)) return failed('entrance-distance-invalid');
  const ux = dx / length;
  const uz = dz / length;
  const t = 1 - before / length;
  const center = Object.freeze({x: start.x + dx * t, z: start.z + dz * t});
  if (!insideBounds(center)) return failed('center-outside-bounds');
  const entranceDistance = Math.hypot(center.x - entrance.x, center.z - entrance.z);
  if (!(entranceDistance > POLICY.stopRadius + design.boardBackingGap)) {
    return failed('too-close-to-stop-radius', {center, entranceDistance});
  }
  // 既存の sign(i,...,yaw,...) と同じ式で、正面 (+Z) が進入側を向くようにする。
  const yaw = Math.atan2(-ux, -uz);
  const localX = Object.freeze({x: -uz, z: ux});
  const groundY = ground(center.x, center.z);
  const centerTerrain = surface(center.x, center.z)?.type ?? null;
  if (!finite(groundY) || !centerTerrain) return failed('center-terrain-missing', {center, yaw});

  const centerSafe = !blocked(center.x, center.z, POLICY.requiredHalfWidth, {treads: true});
  const centerClear = measure(center.x, center.z, {blocked});
  const posts = [-1, 1].map((side, index) => {
    const x = center.x + localX.x * design.postOffset * side;
    const z = center.z + localX.z * design.postOffset * side;
    const postGround = ground(x, z);
    const terrain = surface(x, z)?.type ?? null;
    const clear = finite(postGround) && terrain ? measure(x, z, {blocked}) : 0;
    const clearOfObstacles = finite(postGround) && terrain
      && !blocked(x, z, 0, {treads: true});
    const safe = insideBounds({x, z}) && finite(postGround) && !!terrain
      && clearOfObstacles && clear >= design.minFootClearRadius;
    return Object.freeze({
      id: index === 0 ? 'post-left' : 'post-right', side,
      x, z, groundY: postGround, terrain, clearRadius: clear, clearOfObstacles, safe,
    });
  });
  const anchors = [center,
    ...posts.map(post => ({x: post.x, z: post.z})),
    ...[-1, 1].map(side => ({
      x: center.x + localX.x * LAMP_SOURCE.lampX * LAMP_SOURCE.scale * side,
      z: center.z + localX.z * LAMP_SOURCE.lampX * LAMP_SOURCE.scale * side,
    }))];
  const allInsideBounds = anchors.every(insideBounds);
  const boardCenter = Object.freeze({x: center.x, y: groundY + design.boardCenterY, z: center.z});
  const checks = Object.freeze({
    centerSafe, allInsideBounds,
    postsSafe: posts.every(post => post.safe),
  });
  const ok = centerSafe && allInsideBounds && checks.postsSafe
    && centerClear >= POLICY.requiredHalfWidth;
  if (!ok) {
    const reason = !centerSafe ? 'center-blocked'
      : !allInsideBounds ? 'anchor-outside-bounds'
        : !checks.postsSafe ? 'post-not-safe' : 'center-too-narrow';
    return failed(reason, {
      center, yaw, groundY, ux, uz, localX, entranceDistance, posts, checks,
    });
  }
  return deepFreeze({
    ok: true, reason: null, id: design.id,
    route: Object.freeze([{x: start.x, z: start.z}, {x: entrance.x, z: entrance.z}]),
    routeLength: length, beforeEntrance: before,
    center, yaw, groundY, centerTerrain, centerClearRadius: centerClear,
    ux, uz, localX, entranceDistance,
    // 正面 (+Z) の世界方向。進入側（道路の来た方向）を向く。
    front: {x: -ux, z: -uz},
    posts: Object.freeze(posts),
    boardCenter,
    lampScale: LAMP_SOURCE.scale,
    lampPoints: Object.freeze([-1, 1].map(side => Object.freeze({
      x: center.x + localX.x * LAMP_SOURCE.lampX * LAMP_SOURCE.scale * side,
      y: groundY + LAMP_SOURCE.lampY * LAMP_SOURCE.scale,
      z: center.z + localX.z * LAMP_SOURCE.lampX * LAMP_SOURCE.scale * side,
    }))),
    armY: groundY + design.armY,
    checks,
    collider: null,
    addsCollider: false,
    enabledByDefault: false,
  });
}

// 既存 scene の子を名前で探す（THREE.Scene#getObjectByName に依存しない）。
export function findSceneObject(scene, name) {
  if (!scene || typeof scene !== 'object' || typeof name !== 'string') return null;
  const stack = Array.isArray(scene.children) ? [...scene.children] : [];
  while (stack.length) {
    const node = stack.pop();
    if (!node) continue;
    if (node.name === name) return node;
    if (Array.isArray(node.children)) stack.push(...node.children);
  }
  return null;
}

// 既存の案内板 atlas から、塩の町の案内セル（i=6「潮　敷」）の四角形だけを複製する。
// UV と material は既存のものをそのまま使い、画像は作らない。
export function buildSignBoardGeometry(atlasGeometry, cell = SOURCE.signCell) {
  const index = atlasGeometry?.index?.array;
  const position = atlasGeometry?.attributes?.position;
  const uv = atlasGeometry?.attributes?.uv;
  if (!index || !position || !uv || index.length < 6) return null;
  for (let g = 0; g + 5 < index.length; g += 6) {
    const ids = [index[g], index[g + 1], index[g + 2], index[g + 4], index[g + 5], index[g + 3]];
    const unique = [...new Set(ids)];
    if (unique.length !== 4) continue;
    const corners = unique.map(i => ({
      x: position.getX(i), y: position.getY(i), z: position.getZ(i),
      u: uv.getX(i), v: uv.getY(i),
    }));
    // addSigns の uv 式: 1-(i+1-v*.964-.018)/8。セル i の v 範囲で照合する。
    const low = 1 - (cell + 1 - .018) / 8;
    const high = 1 - (cell + 1 - .964 - .018) / 8;
    const inCell = corners.every(corner => corner.u >= 0 && corner.u <= 1
      && corner.v > low - 1e-4 && corner.v < high + 1e-4);
    if (!inCell) continue;
    const width = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y,
      corners[1].z - corners[0].z);
    const height = Math.hypot(corners[2].x - corners[0].x, corners[2].y - corners[0].y,
      corners[2].z - corners[0].z);
    if (!(width > 0) || !(height > 0)) return null;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute([
      -width / 2, -height / 2, 0, width / 2, -height / 2, 0,
      -width / 2, height / 2, 0, width / 2, height / 2, 0,
    ], 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(
      corners.flatMap(corner => [corner.u, corner.v]), 2));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    geometry.computeBoundingSphere();
    geometry.userData = Object.freeze({
      sourceName: SOURCE.signAtlas, cell, label: SOURCE.signLabel,
      width, height, sourceVertexIds: Object.freeze(unique), copiedFromExistingAtlas: true,
    });
    return geometry;
  }
  return null;
}

// 既存 mesh / geometry / material を渡して目印 group を組む。DOM も WebGL も使わない。
export function createApproachLandmark(sources, {
  plan = planLandmark(), design = LANDMARK_DESIGN,
} = {}) {
  if (!plan?.ok) return null;
  const {sign, frame, glow, paint} = sources ?? {};
  if (!sign?.geometry || !sign?.material) return null;
  if (!frame?.geometry || !frame?.material) return null;
  if (!glow?.geometry || !glow?.material) return null;
  if (!paint) return null;
  const boardGeometry = buildSignBoardGeometry(sign.geometry, SOURCE.signCell);
  if (!boardGeometry) return null;
  const meta = boardGeometry.userData;

  const group = new T.Group();
  group.name = '塩湖入口B 入口手前の目印（既存の道路標と灯り）';

  // 1. 既存の道路標（峠の手描き案内板）の material とセル6の UV をそのまま使う。
  const board = new T.Mesh(boardGeometry, sign.material);
  board.name = '目印・既存案内板「潮　敷」';
  board.position.set(plan.center.x, plan.groundY + design.boardCenterY, plan.center.z);
  board.rotation.y = plan.yaw;
  board.userData = Object.freeze({
    sourceName: SOURCE.signAtlas, cell: SOURCE.signCell, label: SOURCE.signLabel,
    width: meta.width, height: meta.height, enabledByDefault: false,
    addsCollider: false, createsNewMaterial: false, createsNewTexture: false,
  });

  // 2. 既存の北門の側灯（枠と光）を、同じ geometry / material のまま複製して置く。
  const s = design.lampScale;
  const lampMatrix = new T.Matrix4().compose(
    new T.Vector3(plan.center.x, plan.groundY, plan.center.z),
    new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), plan.yaw),
    new T.Vector3(s, s, s),
  );
  const frames = new T.InstancedMesh(frame.geometry, frame.material, 1);
  frames.name = '目印・既存の門灯（枠）';
  frames.setMatrixAt(0, lampMatrix);
  frames.instanceMatrix.needsUpdate = true;
  frames.frustumCulled = false;
  frames.computeBoundingSphere?.();
  frames.computeBoundingBox?.();
  frames.userData = Object.freeze({
    sourceName: SOURCE.lampFrame, scale: s, enabledByDefault: false, addsCollider: false,
  });
  const lamps = new T.InstancedMesh(glow.geometry, glow.material, 1);
  lamps.name = '目印・既存の門灯（光）';
  lamps.setMatrixAt(0, lampMatrix);
  lamps.instanceMatrix.needsUpdate = true;
  lamps.frustumCulled = false;
  lamps.computeBoundingSphere?.();
  lamps.computeBoundingBox?.();
  lamps.userData = Object.freeze({
    sourceName: SOURCE.lampGlow, scale: s, enabledByDefault: false, addsCollider: false,
  });

  // 3. 支柱・横木・案内板の裏板と吊り金具。既存の Batch と既存 paint material、
  //    既存の鉄色 0x39413f だけで組む（画像・テクスチャ・新マテリアルなし）。
  const iron = 0x39413f;
  const batch = new Batch();
  const armY = plan.armY;
  for (const post of plan.posts) {
    const footY = post.groundY + design.footHeight / 2;
    batch.box(iron, post.x, footY, post.z, design.footSize, design.footHeight, design.footSize,
      0, plan.yaw, 0, 2);
    const bottom = post.groundY - design.postBurial;
    batch.box(iron, post.x, (bottom + armY) / 2, post.z, design.postSize, armY - bottom,
      design.postSize, 0, plan.yaw, 0, 2);
  }
  const [postA, postB] = plan.posts;
  batch.beam(iron, [postA.x, armY, postA.z], [postB.x, armY, postB.z], 0.10, 0.10, 2);
  const boardCenterY = plan.groundY + design.boardCenterY;
  batch.box(iron,
    plan.center.x + plan.ux * design.boardBackingGap,
    boardCenterY,
    plan.center.z + plan.uz * design.boardBackingGap,
    meta.width + 0.18, meta.height + 0.14, design.boardBackingDepth, 0, plan.yaw, 0, 2);
  for (const side of [-1, 1]) {
    const hx = plan.center.x + plan.localX.x * design.boardHangerOffset * side + plan.front.x * design.boardFrontGap;
    const hz = plan.center.z + plan.localX.z * design.boardHangerOffset * side + plan.front.z * design.boardFrontGap;
    batch.beam(iron, [hx, boardCenterY + meta.height / 2 - 0.02, hz], [hx, armY + 0.02, hz], 0.035, 0.035, 2);
  }
  const postsMesh = batch.mesh(paint, '目印・支柱と横木（既存paint）');
  postsMesh.userData = Object.freeze({
    enabledByDefault: false, addsCollider: false, usesExistingBatch: true,
    usesExistingPaintMaterial: true, createsNewMaterial: false, createsNewTexture: false,
  });

  group.add(board, frames, lamps, postsMesh);
  group.userData = deepFreeze({
    id: design.id, kind: design.kind, enabledByDefault: false, addsCollider: false,
    collider: null, beforeEntrance: design.beforeEntrance,
    sourceSign: SOURCE.signAtlas, sourceSignCell: SOURCE.signCell,
    sourceLamps: [SOURCE.lampFrame, SOURCE.lampGlow],
    plan,
  });
  return {group, board, frames, lamps, posts: postsMesh, sign: meta, plan};
}

// 明示的に enabled:true のときだけ、既存 scene の道路標と門灯を探して 1 グループ足す。
// 流用元が見つからない・座標が安全でない場合は何も足さず null（fail closed）。
export function installApproachLandmark(host, options = {}) {
  if (options?.enabled !== true) return null;
  if (!host || !host.scene || typeof host.scene.add !== 'function') return null;
  const inspection = options.inspection ?? inspectApproach();
  const design = options.design ?? LANDMARK_DESIGN;
  const plan = planLandmark({inspection, design, blocked: options.blocked});
  if (!plan.ok) return null;
  const scene = host.scene;
  const sign = options.sign ?? findSceneObject(scene, SOURCE.signAtlas);
  const frame = options.frame ?? findSceneObject(scene, SOURCE.lampFrame);
  const glow = options.glow ?? findSceneObject(scene, SOURCE.lampGlow);
  const paint = options.paint ?? scene.children?.find?.(object =>
    typeof object?.name === 'string' && object.name.startsWith(SOURCE.paintPrefix))?.material ?? null;
  const built = createApproachLandmark({sign, frame, glow, paint}, {plan, design});
  if (!built) return null;
  scene.add(built.group);
  let installed = true;
  const ownedGeometries = [built.board.geometry, built.posts.geometry];
  return Object.freeze({
    group: built.group, board: built.board, frames: built.frames, lamps: built.lamps,
    posts: built.posts, sign: built.sign, plan,
    get installed() { return installed; },
    remove() {
      if (!installed) return;
      installed = false;
      if (typeof scene.remove === 'function') scene.remove(built.group);
      // 複製した board / posts の geometry だけを解放する。流用元の geometry と
      // material は既存ゲームのものなので、ここでは絶対に dispose しない。
      for (const geometry of ownedGeometries) geometry?.dispose?.();
      built.group.clear?.();
    },
  });
}

export const LANDMARK_POLICY = deepFreeze({
  enabledByDefault: false,
  addsCollider: false,
  rewritesFieldCoordinates: false,
  addsPublicDistrict: false,
  createsNewMaterial: false,
  createsNewTexture: false,
  createsNewImage: false,
  reusesExistingSign: true,
  reusesExistingLamps: true,
  usesExistingBatch: true,
  usesExistingPaintMaterial: true,
});
