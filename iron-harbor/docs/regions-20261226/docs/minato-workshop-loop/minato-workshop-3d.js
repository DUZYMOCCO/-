// Bridge from the existing single-receipt armor trial to the copied workshop B
// 3D scene. Pure rules only: no DOM, no clock, no storage, no random, no
// network. The trial model remains the only owner of the pickup, handover,
// receipt and confirmed armor state; nothing here can grant a second one.
//
// The B look is kept exactly as selected: lights stay on B (one warm hanging
// lamp, cool entrance rim light, wet floor reflection, ground contact
// shadows) and only the vehicle armor axis follows the existing trial state.
import {STAGE, computeStageLayout, createState, resolveLook} from '../workshop-3d-study/workshop-3d-model.js';
import {
  WORKSHOP_VIEW,
  createWorkshopController,
  workshopEntryState,
} from './minato-workshop-view.js';

export const WORKSHOP3D_LIGHTS = 'B';

// Layout rules for the B viewing door. The copied B model stays untouched; this
// wrapper only reserves a side control column for the shared trial comparison
// and keeps the 1.6 fixed-camera frame (278.4 x 174 at 320px-tall landscape
// viewports) inside the real stage box. Pure numbers only so Node tests can
// prove the same contract without a DOM or WebGL.
export const WORKSHOP3D_VIEW = Object.freeze({
  referenceWidths: Object.freeze([568, 844]),
  sideMinWidth: WORKSHOP_VIEW.sideMinWidth,
  landscapeMinWidth: 400,
  pad: WORKSHOP_VIEW.pad,
  gap: WORKSHOP_VIEW.gap,
  headerHeight: WORKSHOP_VIEW.headerHeight,
  closeWidth: WORKSHOP_VIEW.closeWidth,
  minControlWidth: WORKSHOP_VIEW.minControlWidth,
  maxControlWidth: WORKSHOP_VIEW.maxControlWidth,
  controlShare: WORKSHOP_VIEW.controlShare,
  controlInset: WORKSHOP_VIEW.controlInset,
  originHeight: WORKSHOP_VIEW.statusHeight,
  receiptHeight: WORKSHOP_VIEW.statusHeight,
  statusHeight: WORKSHOP_VIEW.statusHeight,
  messageHeight: WORKSHOP_VIEW.messageHeight,
  buttonHeight: WORKSHOP_VIEW.buttonHeight,
  confirmHeight: WORKSHOP_VIEW.confirmHeight,
  buttonGap: WORKSHOP_VIEW.buttonGap,
  aspect: STAGE.pictureAspect,
});

const clampNumber = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const roundPx = value => Math.round(value);
function layoutRect(x, y, width, height) {
  return {x, y, width, height};
}
function layoutRectInside(inner, outer, epsilon = 1e-6) {
  return inner.x >= outer.x - epsilon && inner.y >= outer.y - epsilon &&
    inner.x + inner.width <= outer.x + outer.width + epsilon &&
    inner.y + inner.height <= outer.y + outer.height + epsilon;
}
function layoutRectOverlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// Geometry for the B viewing door at viewport width x height (CSS pixels).
// mode 'side': fixed B picture on the left and the shared receipt/trial
//              controls on the right. At 568x320 and 844x320 (and 826x320)
//              the 1.6 frame fits inside the real stage without scrolling.
// mode 'stack': narrow/portrait fallback; stage above controls, vertical
//              scrolling allowed only when the viewport is too short, never
//              horizontal overflow.
export function computeWorkshop3dLayout(width, height) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const V = WORKSHOP3D_VIEW;
  const pad = V.pad, gap = V.gap, headerH = V.headerHeight;
  const innerW = Math.max(0, w - pad * 2);
  const bodyY = pad + headerH + gap;
  const bodyH = Math.max(0, h - bodyY - pad);
  const viewport = layoutRect(0, 0, w, h);
  const header = layoutRect(pad, pad, innerW, headerH);
  const closeW = Math.min(V.closeWidth, innerW);
  const close = layoutRect(pad + innerW - closeW, pad, closeW, headerH);
  const neededH = V.originHeight + V.receiptHeight + V.buttonHeight + V.confirmHeight + V.buttonHeight +
    V.messageHeight + V.statusHeight + V.buttonGap * 6 + V.controlInset * 2;
  const mode = (w >= V.sideMinWidth || (w > h && w >= V.landscapeMinWidth)) ? 'side' : 'stack';

  function controlSlots(controls) {
    const inset = V.controlInset;
    const cx = controls.x + inset;
    const cw = Math.max(0, controls.width - inset * 2);
    const origin = layoutRect(cx, controls.y + inset, cw, V.originHeight);
    const receipt = layoutRect(cx, origin.y + V.originHeight + V.buttonGap, cw, V.receiptHeight);
    const stageBtn = layoutRect(cx, receipt.y + V.receiptHeight + V.buttonGap, cw, V.buttonHeight);
    const confirmBtn = layoutRect(cx, stageBtn.y + V.buttonHeight + V.buttonGap, cw, V.confirmHeight);
    const unstageBtn = layoutRect(cx, confirmBtn.y + V.confirmHeight + V.buttonGap, cw, V.buttonHeight);
    const msg = layoutRect(cx, unstageBtn.y + V.buttonHeight + V.buttonGap, cw, V.messageHeight);
    const status = layoutRect(cx, msg.y + V.messageHeight + V.buttonGap, cw, V.statusHeight);
    return {origin, receipt, stageBtn, confirmBtn, unstageBtn, msg, status};
  }

  function pictureIn(stage) {
    const fit = computeStageLayout(Math.max(0, stage.width - 2), Math.max(0, stage.height - 2));
    const picture = layoutRect(
      stage.x + 1 + fit.picture.x,
      stage.y + 1,
      fit.picture.width,
      fit.picture.height,
    );
    return {fit, picture};
  }

  if (mode === 'side') {
    const controlW = clampNumber(roundPx(innerW * V.controlShare), V.minControlWidth, V.maxControlWidth);
    const stageW = Math.max(0, innerW - gap - controlW);
    const stage = layoutRect(pad, bodyY, stageW, bodyH);
    const controls = layoutRect(pad + stageW + gap, bodyY, controlW, bodyH);
    const {fit, picture} = pictureIn(stage);
    const slots = controlSlots(controls);
    const buttons = [slots.stageBtn, slots.confirmBtn, slots.unstageBtn];
    const fits = layoutRectInside(header, viewport) && layoutRectInside(close, header) &&
      layoutRectInside(stage, viewport) && layoutRectInside(controls, viewport) &&
      layoutRectInside(picture, stage) && !layoutRectOverlaps(stage, controls) &&
      Object.values(slots).every(r => layoutRectInside(r, controls) && layoutRectInside(r, viewport)) &&
      buttons.every(r => r.width >= 44 - 1e-6 && r.height >= 44 - 1e-6) &&
      neededH <= bodyH + 1e-6;
    return {
      mode, width: w, height: h, pad, gap, header, close, stage, controls, picture,
      ...slots, stageLayout: fit, aspect: V.aspect, cameraKey: JSON.stringify(STAGE.camera),
      neededControlsHeight: neededH, bodyHeight: bodyH, fits, scroll: false,
      noHorizontalOverflow: stage.x >= 0 && stage.x + stage.width <= w + 1e-6 &&
        controls.x >= 0 && controls.x + controls.width <= w + 1e-6,
    };
  }

  const stageH = Math.max(0, Math.min(roundPx(innerW / V.aspect), Math.max(0, bodyH - gap - neededH)));
  const stage = layoutRect(pad, bodyY, innerW, stageH);
  const controls = layoutRect(pad, stage.y + stageH + gap, innerW, neededH);
  const {fit, picture} = pictureIn(stage);
  const slots = controlSlots(controls);
  const buttons = [slots.stageBtn, slots.confirmBtn, slots.unstageBtn];
  const noHorizontalOverflow = stage.x >= 0 && stage.x + stage.width <= w + 1e-6 &&
    controls.x >= 0 && controls.x + controls.width <= w + 1e-6;
  const fits = layoutRectInside(header, viewport) && layoutRectInside(close, header) &&
    layoutRectInside(stage, viewport) && layoutRectInside(picture, stage) &&
    !layoutRectOverlaps(stage, controls) &&
    Object.values(slots).every(r => layoutRectInside(r, controls)) &&
    buttons.every(r => r.width >= 44 - 1e-6 && r.height >= 44 - 1e-6) &&
    noHorizontalOverflow;
  return {
    mode, width: w, height: h, pad, gap, header, close, stage, controls, picture,
    ...slots, stageLayout: fit, aspect: V.aspect, cameraKey: JSON.stringify(STAGE.camera),
    neededControlsHeight: neededH, bodyHeight: bodyH, fits, scroll: !fits,
    noHorizontalOverflow,
  };
}

// Existing trial snapshot -> vehicle armor mesh on the B scene.
// 'bare' before anything is staged; the existing tentative (仮置き) and
// confirmed (確定) armor both draw the existing shell armor, matching the
// existing simple workshop diagram. Never invents a second armor.
export function workshop3dArmorForTrial(trialSnapshot) {
  const s = trialSnapshot && typeof trialSnapshot === 'object' ? trialSnapshot : {};
  const d = s.diagram && typeof s.diagram === 'object' ? s.diagram : null;
  if (d && typeof d.armor === 'string' && d.armor) {
    return d.armor === 'shell' ? 'shell' : 'bare';
  }
  const shell = s.stage === 'staged' || s.stage === 'confirmed' ||
    s.staged === true ||
    Boolean(d && (d.tentative || d.confirmed)) ||
    (Number(s.armorCount) || 0) > 0 ||
    Boolean(s.armor && s.armor.part === 'shell');
  return shell ? 'shell' : 'bare';
}

// Pure B state: lights are always B; armor A/B follows the trial snapshot.
// Passing this through resolveLook() gives the unchanged B camera key,
// warm/cool lights, wet reflection and contact shadows.
export function workshop3dStateForTrial(trialSnapshot) {
  const armor = workshop3dArmorForTrial(trialSnapshot) === 'shell' ? 'B' : 'A';
  return createState({lights: WORKSHOP3D_LIGHTS, armor});
}

export function workshop3dLookForTrial(trialSnapshot) {
  return resolveLook(workshop3dStateForTrial(trialSnapshot));
}

// Opening rule is the existing one (real Shio handover receipt, or reviewing
// the already-confirmed armor). A locked / moving / empty state cannot open.
export function workshop3dEntryState(trialSnapshot) {
  return workshopEntryState(trialSnapshot);
}

export function workshop3dStatusText(trialSnapshot) {
  const s = trialSnapshot && typeof trialSnapshot === 'object' ? trialSnapshot : {};
  const r = s.receipt && typeof s.receipt === 'object' ? s.receipt : {};
  const granted = Number(r.granted) || 0;
  const outstanding = Number(r.outstanding) || 0;
  const consumed = Number(r.consumed) || 0;
  const armor = workshop3dArmorForTrial(s);
  const confirmed = Boolean(
    (s.diagram && s.diagram.confirmed) ||
    s.stage === 'confirmed' ||
    (Number(s.armorCount) || 0) > 0);
  const armorLabel = armor === 'shell'
    ? (confirmed ? '装着（甲殻装甲）' : '仮置き（甲殻装甲）')
    : '素体';
  return `装甲用の鉄殻 ${granted} / 1・未消費 ${outstanding}・消費 ${consumed} ／ 灯り・装甲${armorLabel}`;
}

// Independent open/close controller for the 3D workshop. It reuses the same
// no-auto-open / Esc-returns semantics as the existing simple view and keeps
// a small pure snapshot of the look derived from the existing trial model.
export function createWorkshop3dController() {
  const base = createWorkshopController();
  const initial = createState({lights: WORKSHOP3D_LIGHTS, armor: 'A'});
  let state = initial;
  let look = resolveLook(initial);
  let changes = 0;

  function sync(trialSnapshot) {
    const next = workshop3dStateForTrial(trialSnapshot);
    const nextLook = resolveLook(next);
    const changed = nextLook.signature !== look.signature;
    state = next;
    look = nextLook;
    if (changed) changes += 1;
    return changed;
  }

  return {
    open(trialSnapshot) {
      const r = base.open(trialSnapshot);
      if (!r.ok) return r;
      sync(trialSnapshot);
      return r;
    },
    sync,
    close() {
      return base.close();
    },
    handleKey(key) {
      return base.handleKey(key);
    },
    isOpen: () => base.isOpen(),
    entry: trialSnapshot => workshopEntryState(trialSnapshot),
    snapshot: () => Object.freeze({
      ...base.snapshot(),
      lights: state.lights,
      armor: state.armor,
      armorMesh: look.armorMesh,
      look: look.signature,
      state,
      lookSnapshot: look,
      changes,
    }),
  };
}
