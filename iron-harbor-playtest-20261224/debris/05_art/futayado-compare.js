// 比較専用（非公開試作）: 無傷→損傷→破壊→再生を同じ角度で見るための切り替えヘルパー。
// 美術・材質・破片の挙動・機材・ゲーム状態には触れない。既存の phase と
// 「新しい破壊イベント（新しい eventId）」の順序、一時停止、視点の固定だけを持つ。
export const COMPARE_EVENT_PREFIX = 'demo-wreck-';

export const COMPARE_STEPS = Object.freeze([
  Object.freeze({
    id: 'intact', label: '無傷', phase: 'intact', burst: false,
    hint: '無傷の殻（閉じた状態）',
  }),
  Object.freeze({
    id: 'damaged', label: '損傷', phase: 'damaged', burst: false,
    hint: '損傷した殻',
  }),
  Object.freeze({
    id: 'wreck', label: '破壊', phase: 'wreck', burst: true,
    hint: '破壊と破片の発生（新しい破壊イベント）',
  }),
  Object.freeze({
    id: 'replay', label: '再生', phase: 'wreck', burst: true,
    hint: '破壊イベントをもう一度再生（新しいイベントID。破片の挙動は既存のまま）',
  }),
]);

export function compareEventId(event) {
  return COMPARE_EVENT_PREFIX + event;
}

function indexForPhase(phase) {
  if (phase === 'damaged') return 1;
  if (phase === 'wreck') return 2;
  return 0;
}

function isStepPhase(phase) {
  return phase === 'intact' || phase === 'damaged' || phase === 'wreck';
}

// Capture the exact camera angle (position / quaternion / fov). Aspect is left
// free so the canvas can still resize; the angle never changes.
export function captureView(camera) {
  if (!camera) return null;
  return Object.freeze({
    position: Object.freeze([camera.position.x, camera.position.y, camera.position.z]),
    quaternion: Object.freeze([
      camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w,
    ]),
    fov: Number.isFinite(camera.fov) ? camera.fov : null,
  });
}

export function applyView(camera, view) {
  if (!camera || !view) return false;
  camera.position.set(view.position[0], view.position[1], view.position[2]);
  camera.quaternion.set(view.quaternion[0], view.quaternion[1], view.quaternion[2], view.quaternion[3]);
  if (view.fov !== null && view.fov !== undefined) camera.fov = view.fov;
  if (typeof camera.updateProjectionMatrix === 'function') camera.updateProjectionMatrix();
  return true;
}

export function createFutayadoComparison({camera = null, phase = 'intact', event = 1} = {}) {
  let active = false;
  let paused = false;
  let lock = null;
  let currentPhase = phase;
  let currentEvent = Math.max(1, Math.floor(Number(event) || 1));
  let index = indexForPhase(currentPhase);

  function enter(given = {}) {
    if (active) return false;
    if (typeof given.phase === 'string') currentPhase = given.phase;
    const nextEvent = Number(given.event);
    if (Number.isFinite(nextEvent) && nextEvent >= 1) currentEvent = Math.floor(nextEvent);
    index = indexForPhase(currentPhase);
    if (!isStepPhase(currentPhase)) currentPhase = COMPARE_STEPS[index].phase;
    active = true;
    paused = true;
    lock = camera ? captureView(camera) : null;
    return true;
  }

  function exit() {
    if (!active) return false;
    active = false;
    paused = false;
    lock = null;
    return true;
  }

  function select(stepId) {
    if (!active) return false;
    const nextIndex = COMPARE_STEPS.findIndex((s) => s.id === stepId);
    if (nextIndex < 0) return false;
    index = nextIndex;
    const step = COMPARE_STEPS[index];
    currentPhase = step.phase;
    if (step.burst) currentEvent += 1;
    return true;
  }

  function next() {
    if (!active) return false;
    return select(COMPARE_STEPS[(index + 1) % COMPARE_STEPS.length].id);
  }

  function setPaused(value) {
    if (!active) return false;
    paused = !!value;
    return paused;
  }

  function togglePause() {
    if (!active) return false;
    paused = !paused;
    return paused;
  }

  // Only the comparison pause stops debris time; normal preview always advances.
  function allowsAdvance() {
    return !(active && paused);
  }

  function enforceView() {
    if (!active || !lock || !camera) return false;
    return applyView(camera, lock);
  }

  function state() {
    const step = COMPARE_STEPS[index];
    return {
      active, paused, viewLocked: !!lock, index, step: step.id, label: step.label,
      hint: step.hint, phase: currentPhase, event: currentEvent,
      eventId: compareEventId(currentEvent), advance: allowsAdvance(),
      lock: lock ? {position: [...lock.position], quaternion: [...lock.quaternion], fov: lock.fov} : null,
    };
  }

  return {enter, exit, select, next, setPaused, togglePause, allowsAdvance, enforceView, state};
}
