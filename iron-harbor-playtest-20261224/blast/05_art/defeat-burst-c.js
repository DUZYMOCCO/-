// 非公開試作（架空ゲーム・中型1例だけの最小C案・独立・本編未接続）
//
// 既存A（旧再現）と既存B（B案）のファイルは変更しない。ここは独立した新規ファイル。
// 流れ: 殻割れを一拍（0.30秒） -> 短い爆発（0.45秒） -> 本体を消し、
//       装甲色の静止した破片だけを残す。
// 爆発の見た目は既存Bの createBDefeatBurst をそのまま流用する。
// C自身は爆発形状・光源・音・ゲームロジックを持たない。
// 破片の仮形状は既存の tetra 形状で、本番の新規美術は Astra の担当。
// Node検証は「順序」と「再生・リセットで二重化しないこと」だけを対象にする。
import {finish} from './limpet-art-study.js';
import {createBDefeatBurst, OLD_DEBRIS} from './defeat-burst-compare.js';

const TAU = Math.PI * 2;

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}
function finiteOr(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}
function seedFrom(key) {
  let h = 2166136261;
  const text = String(key);
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    return h / 4294967296;
  };
}

// 中型の1例だけ（カタログ上の中型・カナドコガニ）。複数個体は扱わない。
export const C_EXAMPLE = Object.freeze({
  enemyId: 'anvil',
  label: 'カナドコガニ（中型の1例）',
  size: 'medium',
  x: 0,
  z: 0,
  lift: 0,
  artScale: 1.8,
});

// 一拍 = 殻割れのみ。爆発はまだ出さない。
export const C_CRACK_BEAT = 0.30;
// 短い爆発。この間だけ既存Bの爆発を見せ、本体はまだ残す。
export const C_BURST_BEAT = 0.45;
export const C_TOTAL_BEAT = C_CRACK_BEAT + C_BURST_BEAT;

export const C_STAGES = Object.freeze(['idle', 'crack', 'burst', 'remains']);
export const C_DEBRIS_COUNT = 9;

// 装甲色は既存 finish の値だけを使う（新しい色値は定義しない）。
export const C_DEBRIS_COLORS = Object.freeze([
  finish.hull[0], finish.blue[0], finish.steel[0],
  finish.edge[0], finish.teal[0], finish.oxide[0],
]);

// 静止した装甲色の破片。速度・寿命・重力を持たず、位置と向きは固定。
function buildStaticDebris(example, ground) {
  const rng = seedFrom(`c-static:${example.enemyId}:${example.size}`);
  const out = [];
  for (let i = 0; i < C_DEBRIS_COUNT; i++) {
    const angle = i * 2.399963229728653 + rng() * 0.35;
    const distance = 0.62 + rng() * 0.72;
    const radius = 0.075 + rng() * 0.075;
    out.push(Object.freeze({
      index: i,
      x: example.x + Math.cos(angle) * distance,
      y: ground + radius * 0.42,
      z: example.z + Math.sin(angle) * distance,
      radius,
      rx: (rng() - 0.5) * 0.7,
      ry: rng() * TAU,
      rz: (rng() - 0.5) * 0.7,
      tint: C_DEBRIS_COLORS[i % C_DEBRIS_COLORS.length],
    }));
  }
  return out;
}

// 純粋モデル（Three非依存・Nodeで検証する本体）。
export function createCDefeatModel(options = {}) {
  const example = options.example ?? C_EXAMPLE;
  const heightAt = options.heightAt ?? (() => 0);
  const seen = new Set();

  let stage = 'idle';
  let elapsed = 0;
  let runs = 0;
  let runSerial = 0;
  let debris = [];
  let transitions = [];
  let burstTriggered = 0;

  function enterStage(next) {
    stage = next;
    transitions.push({stage: next, at: elapsed});
    if (next === 'remains') {
      const ground = finiteOr(heightAt(example.x, example.z), 0);
      debris = buildStaticDebris(example, ground);
    }
  }

  // 同じイベントIDの再送・実行中の別イベントは受け付けない（二重化防止）。
  function trigger(spec = {}) {
    const eventId = spec.eventId ?? null;
    if (!eventId) return {triggered: false, reason: 'missing-event'};
    if (seen.has(eventId)) return {triggered: false, reason: 'duplicate'};
    if (stage !== 'idle') return {triggered: false, reason: 'busy'};
    const size = spec.size ?? example.size;
    if (size !== example.size) return {triggered: false, reason: 'not-medium'};

    seen.add(eventId);
    runs += 1;
    runSerial += 1;
    elapsed = 0;
    debris = [];
    transitions = [];
    burstTriggered = 0;
    enterStage('crack');
    return {triggered: true, eventId, serial: runSerial};
  }

  function update(rawDt) {
    if (stage === 'idle' || stage === 'remains') return state();
    const dt = clamp(finiteOr(rawDt, 0), 0, 0.17);
    if (!(dt > 0)) return state();

    elapsed += dt;
    if (stage === 'crack' && elapsed >= C_CRACK_BEAT) {
      enterStage('burst');
      burstTriggered += 1;
    }
    if (stage === 'burst' && elapsed >= C_TOTAL_BEAT) {
      // 残り時間の端数に依らず、残存段階の時刻は固定にする。
      elapsed = C_TOTAL_BEAT;
      enterStage('remains');
    }
    return state();
  }

  function shellOf(stageName) {
    if (stageName === 'idle') return 'intact';
    if (stageName === 'remains') return 'removed';
    return 'cracked';
  }

  function state() {
    return {
      stage,
      shell: shellOf(stage),
      elapsed,
      bodyVisible: stage !== 'remains',
      explosionActive: stage === 'burst',
      burstTriggered,
      debrisVisible: stage === 'remains',
      debris: debris.map((d) => ({...d})),
      debrisCount: debris.length,
      transitions: transitions.map((t) => ({...t})),
      runs,
      runSerial,
      seenEventIds: [...seen],
    };
  }

  // リセットは状態・破片・イベント履歴をすべて消して待機へ戻す。
  // リセット後の同じID再生は1回だけ受け付け、前回の破片は残さない。
  function reset() {
    const cleared = debris.length;
    const from = stage;
    stage = 'idle';
    elapsed = 0;
    debris = [];
    transitions = [];
    burstTriggered = 0;
    seen.clear();
    return {reset: true, from, cleared};
  }

  return {example, trigger, update, state, reset};
}

// 最小のThree表示。爆発は既存Bを流用し、Cは本体の表示切替と静止破片だけを持つ。
export function createCDefeat(T, scene, options = {}) {
  const heightAt = options.heightAt ?? (() => 0);
  const model = createCDefeatModel({heightAt, example: options.example});
  const example = model.example;
  const body = options.body ?? null;
  const onShell = options.onShell ?? null;

  const root = new T.Group();
  root.name = 'defeat-c';
  root.userData.defeatBurst = 'c';
  scene.add(root);

  // 爆発の見た目は既存Bをそのまま利用（独自の爆発形状・追加ライト・音は持たない）。
  // 本体と同じ位置・拡大率（artScale）に合わせ、中型サイズの外へ実際に見えるようにする。
  // Bの粒子は相対座標で動くよう、高さはB内では0（地面）とし、地面の高さはrootで持つ。
  const burst = createBDefeatBurst(T, scene, {heightAt: () => 0});
  const burstScale = finiteOr(example.artScale, 1);
  const burstGround = finiteOr(heightAt(example.x, example.z), 0);
  // 本体は爆発中も表示したままなので、画面の手前（カメラ側）へ
  // 本体の拡大率に比例した距離だけ寄せ、Bの粒子が本体に隠れない位置にする。
  let offsetX = 0;
  let offsetY = 0;
  let offsetZ = 0;
  const camPos = options.camera?.position ?? options.cameraPosition ?? null;
  if (camPos && [camPos.x, camPos.y, camPos.z].every(Number.isFinite)) {
    const dx = camPos.x - example.x;
    const dy = camPos.y - (burstGround + burstScale * 0.5);
    const dz = camPos.z - example.z;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-6) {
      const push = burstScale * 1.25;
      offsetX = (dx / len) * push;
      offsetY = (dy / len) * push;
      offsetZ = (dz / len) * push;
    }
  }
  burst.root.position.set(example.x + offsetX, burstGround + offsetY, example.z + offsetZ);
  burst.root.scale.setScalar(burstScale);

  // 静止した装甲色の破片（仮形状。新規美術はAstra担当）。
  const debrisGeo = new T.TetrahedronGeometry(1, 0);
  const debrisMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: OLD_DEBRIS.material.roughness,
    metalness: OLD_DEBRIS.material.metalness,
    emissive: OLD_DEBRIS.material.emissive,
    emissiveIntensity: OLD_DEBRIS.material.emissiveIntensity,
  });
  const debrisMesh = new T.InstancedMesh(debrisGeo, debrisMat, C_DEBRIS_COUNT);
  debrisMesh.name = 'defeat-c-static-debris';
  debrisMesh.count = 0;
  debrisMesh.visible = false;
  debrisMesh.frustumCulled = false;
  debrisMesh.userData.defeatBurst = 'c';
  root.add(debrisMesh);

  const dummy = new T.Object3D();
  const color = new T.Color();
  let prevStage = 'idle';
  let prevSerial = 0;
  let prevShell = 'intact';

  function syncDebris(state) {
    if (!state.debrisVisible || !state.debris.length) {
      debrisMesh.count = 0;
      debrisMesh.visible = false;
      return;
    }
    for (let i = 0; i < state.debris.length; i++) {
      const d = state.debris[i];
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(d.rx, d.ry, d.rz);
      dummy.scale.set(d.radius * 1.35, d.radius * 0.5, d.radius * 1.05);
      dummy.updateMatrix();
      debrisMesh.setMatrixAt(i, dummy.matrix);
      debrisMesh.setColorAt(i, color.setHex(d.tint));
    }
    debrisMesh.count = state.debris.length;
    debrisMesh.visible = true;
    debrisMesh.instanceMatrix.needsUpdate = true;
    if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
  }

  function sync(state) {
    if (body) body.visible = state.bodyVisible;
    if (state.shell !== prevShell) {
      prevShell = state.shell;
      if (onShell) onShell(state.shell, state);
    }
    syncDebris(state);
    root.visible = state.debrisVisible;
    // 表示接続: Bの視覚オブジェクトは爆発区間（burst）だけ表示する。
    burst.root.visible = state.stage === 'burst';
  }

  function trigger(spec) {
    const result = model.trigger(spec);
    if (result.triggered) {
      const state = model.state();
      prevSerial = state.runSerial;
      burst.clear();
      sync(state);
    }
    return result;
  }

  function update(rawDt) {
    const before = model.state();
    const state = model.update(rawDt);

    // 既存Bの爆発は「爆発の一拍」に入った時だけ1回発生させる。
    const enteredBurst = state.stage === 'burst' && before.stage !== 'burst';
    if (enteredBurst) {
      const eventId = state.seenEventIds[state.seenEventIds.length - 1];
      burst.trigger({
        eventId: `c:${state.runSerial}:${eventId}`,
        enemyId: example.enemyId,
        // 既存Bは小型専用のため、見た目流用時だけ既存側の受付条件を満たす。
        // 中型であることの制限はC側モデルで既に確認済み。
        size: 'small',
        kind: 'anvil',
        // 位置はburst.root側で持つため、B内の粒子は原点基準の相対座標で発生させる。
        x: 0,
        z: 0,
        lift: 0,
      });
    }
    if (state.stage === 'burst') {
      // 時刻更新: 境界を越えたフレームは越えた分だけ進め、爆発は0秒から始める。
      const dt = clamp(finiteOr(rawDt, 0), 0, 0.17);
      const burstDt = enteredBurst ? Math.max(0, Math.min(dt, state.elapsed - C_CRACK_BEAT)) : dt;
      burst.update(burstDt);
    } else if (before.stage === 'burst') {
      burst.clear();
    } else if (before.stage === 'remains' && state.runSerial !== prevSerial) {
      burst.clear();
      prevSerial = state.runSerial;
    }
    sync(state);
    return state;
  }

  function reset() {
    burst.clear();
    prevSerial = 0;
    const result = model.reset();
    const state = model.state();
    sync(state);
    return result;
  }

  function state() {
    const base = model.state();
    return {
      ...base,
      rootName: root.name,
      debrisDrawn: debrisMesh.visible ? debrisMesh.count : 0,
      burstParticles: burst.state().counts.total,
    };
  }

  function dispose() {
    scene.remove(root);
    burst.dispose();
    debrisGeo.dispose();
    debrisMat.dispose();
  }

  // 初期表示も段階に合わせる（待機中はBの爆発を見せない）。
  sync(model.state());

  return {root, debrisMesh, burst, trigger, update, reset, state, dispose};
}
