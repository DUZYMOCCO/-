// Short-landscape layout for the actual 3D travel in the private workshop
// trial. Pure measurements only: the existing minato-loop layout stays as it
// is, so portrait/tall windows and the 844x390 reference keep their numbers.
// No DOM, clock, random, storage, network or new art.

import {BUTTON_IDS, controlPlan} from '../minato-loop/06_prototype/minato-loop-input.js';

export const SHORT_TRAVEL = Object.freeze({
  // The two widths QA compares in the short landscape (568 and 844).
  referenceViewports: Object.freeze([[568, 320], [844, 320]]),
  // Only low landscape windows are compact; 844x390 and taller keep the old side view.
  maxHeight: 360,
  minWidth: 520,
  padding: 8,
  gap: 8,
  minSceneWidth: 300,
  minPanelWidth: 220,
  sceneShare: 0.6,
  // The numbers below mirror the compact CSS block in index.html. Tests assert
  // that one screen can hold the stage line, every currently possible action
  // and the one-line feedback without scrolling.
  panelBorder: 2,
  dockPadX: 6,
  dockPadY: 5,
  flexGap: 4,
  rowGap: 4,
  columns: 2,
  button: 44,
  buttonMin: 44,
  stageLine: 16,
  messageLine: 18,
});

// Short visible labels for the compact screen. The full names stay as the
// buttons' accessible names / title, and the portrait and 844x390 views keep
// showing the original long labels.
export const SHORT_LABELS = Object.freeze({
  forkGo: '分岐へ',
  step: '8m',
  stageBtn: '区切り',
  runBtn: '入口へ',
  returnBtn: '帰路へ',
  resetBtn: '初め',
  branchEnter: '寄り道',
  branchRetreat: '本道へ',
  fightMain: '主砲',
  fightSecondary: '副砲',
  collectBtn: '回収',
  collectedLabel: '回収済',
});

const MAIN_IDS = Object.freeze(['forkGo', 'step', 'stageBtn', 'runBtn', 'returnBtn', 'resetBtn']);
const BRANCH_IDS = Object.freeze(['branchEnter', 'branchRetreat', 'fightMain', 'fightSecondary']);

// Wrap the existing computeLayout() result. base is returned untouched unless
// this is a short landscape window; then the same side-column geometry is used
// (or the existing side geometry is annotated) with compact: true.
export function shortTravelLayout(base, width, height) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const S = SHORT_TRAVEL;
  const short = w >= S.minWidth && h <= S.maxHeight && w > h;
  if (!short) return {...base, compact: false};
  if (base && base.mode === 'side') return {...base, compact: true};
  const pad = S.padding, gap = S.gap;
  const innerW = Math.max(0, w - pad * 2);
  const innerH = Math.max(0, h - pad * 2);
  const maxSceneW = Math.max(S.minSceneWidth, innerW - S.minPanelWidth - gap);
  const sceneW = Math.max(S.minSceneWidth, Math.min(maxSceneW, Math.round(innerW * S.sceneShare)));
  const panelW = Math.max(0, innerW - sceneW - gap);
  return {
    mode: 'side', compact: true, padding: pad, gap,
    scene: {x: pad, y: pad, width: sceneW, height: innerH},
    panel: {x: pad + sceneW + gap, y: pad, width: panelW, height: innerH},
  };
}

// Compact controls show only what can be done right now: the base plan's
// visible && enabled buttons. The base controlPlan itself is not changed.
export function compactControlPlan(snapshot) {
  const base = controlPlan(snapshot);
  const buttons = {};
  for (const id of BUTTON_IDS) {
    const b = base.buttons[id];
    buttons[id] = {visible: Boolean(b.visible && b.enabled), enabled: Boolean(b.enabled)};
  }
  const mainVisible = MAIN_IDS.some(id => buttons[id].visible);
  const branchVisible = BRANCH_IDS.some(id => buttons[id].visible) ||
    Boolean(base.collectSlot.visible) || Boolean(base.collectedLabel.visible);
  return {
    buttons,
    mainControls: {visible: mainVisible},
    branchControls: {visible: branchVisible},
    collectSlot: {visible: base.collectSlot.visible, state: base.collectSlot.state},
    collectedLabel: {visible: base.collectedLabel.visible},
    compact: true,
  };
}

function mainItems(plan) {
  return MAIN_IDS.filter(id => plan.buttons[id] && plan.buttons[id].visible)
    .map(id => ({id, full: false}));
}

function branchItems(plan) {
  const items = [];
  if (plan.buttons.branchEnter && plan.buttons.branchEnter.visible) items.push({id: 'branchEnter', full: true});
  for (const id of ['branchRetreat', 'fightMain', 'fightSecondary']) {
    if (plan.buttons[id] && plan.buttons[id].visible) items.push({id, full: false});
  }
  if (plan.collectSlot && plan.collectSlot.visible) items.push({id: 'collectSlot', full: false});
  return items;
}

// Two-column auto-placement identical to the compact CSS grids. branchEnter
// spans both columns like the existing side view. Returns the row count.
function navRows(items) {
  if (items.length === 0) return 0;
  const S = SHORT_TRAVEL;
  let row = 0, col = 0, maxRow = 0;
  for (const item of items) {
    if (item.full) {
      if (col > 0) { row++; col = 0; }
      maxRow = Math.max(maxRow, row);
      row++; col = 0;
    } else {
      maxRow = Math.max(maxRow, row);
      col++;
      if (col >= S.columns) { col = 0; row++; }
    }
  }
  return maxRow + 1;
}

// Height used by the compact dock (stage + visible action grids + one-line
// feedback), including the panel border, padding and flex gaps.
export function compactDockHeight(plan) {
  const S = SHORT_TRAVEL;
  const main = mainItems(plan);
  const branch = branchItems(plan);
  const mainRows = navRows(main);
  const branchRows = navRows(branch);
  const mainHeight = mainRows ? mainRows * S.button + (mainRows - 1) * S.rowGap : 0;
  const branchHeight = branchRows ? branchRows * S.button + (branchRows - 1) * S.rowGap : 0;
  const mainOn = Boolean(plan.mainControls && plan.mainControls.visible && mainRows);
  const branchOn = Boolean(plan.branchControls && plan.branchControls.visible && branchRows);
  const children = 2 + (mainOn ? 1 : 0) + (branchOn ? 1 : 0); // hud + main + branch + message
  const height = S.panelBorder + S.dockPadY * 2 + S.stageLine + (mainOn ? mainHeight : 0) +
    (branchOn ? branchHeight : 0) + S.messageLine + S.flexGap * (children - 1);
  return {height, mainRows, branchRows, mainHeight, branchHeight, mainOn, branchOn};
}

// Geometry of every compact button cell in viewport coordinates. Mirrors the
// compact CSS grid (panel border, dock padding, stage line, flex gap, two
// columns, row gap). collectBtn / collectedLabel share the collectSlot cell.
export function compactButtonRects(layout, plan) {
  const out = {};
  if (!layout || layout.mode !== 'side' || !layout.compact || !plan) return out;
  const S = SHORT_TRAVEL;
  const left = layout.panel.x + 1 + S.dockPadX;
  const contentW = layout.panel.width - 2 - S.dockPadX * 2;
  const colW = Math.max(0, (contentW - S.rowGap) / 2);

  function placeNav(items, startY) {
    let row = 0, col = 0;
    for (const item of items) {
      if (item.full) {
        if (col > 0) { row++; col = 0; }
        out[item.id] = {x: left, y: startY + row * (S.button + S.rowGap), width: 2 * colW + S.rowGap, height: S.button};
        row++; col = 0;
      } else {
        const rect = {x: left + col * (colW + S.rowGap), y: startY + row * (S.button + S.rowGap), width: colW, height: S.button};
        if (item.id === 'collectSlot') {
          out.collectSlot = rect;
          if (plan.buttons.collectBtn && plan.buttons.collectBtn.visible) out.collectBtn = rect;
          if (plan.collectedLabel && plan.collectedLabel.visible) out.collectedLabel = rect;
        } else {
          out[item.id] = rect;
        }
        col++;
        if (col >= S.columns) { col = 0; row++; }
      }
    }
    return row + (col > 0 ? 1 : 0);
  }

  let top = layout.panel.y + 1 + S.dockPadY + S.stageLine;
  const main = mainItems(plan);
  if (plan.mainControls && plan.mainControls.visible && main.length) {
    top += S.flexGap;
    const rows = placeNav(main, top);
    top += rows * S.button + Math.max(0, rows - 1) * S.rowGap;
  }
  const branch = branchItems(plan);
  if (plan.branchControls && plan.branchControls.visible && branch.length) {
    top += S.flexGap;
    const rows = placeNav(branch, top);
    top += rows * S.button + Math.max(0, rows - 1) * S.rowGap;
  }
  return out;
}
