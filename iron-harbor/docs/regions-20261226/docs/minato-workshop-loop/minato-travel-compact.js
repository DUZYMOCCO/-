// Short-landscape layout for the actual 3D travel in the private workshop
// trial. Pure measurements only: the existing minato-loop layout stays as it
// is, so portrait/tall windows and the 844x390 reference keep their numbers.
// No DOM, clock, random, storage, network or new art.

import {BUTTON_IDS, controlPlan} from '../minato-loop/06_prototype/minato-loop-input.js';
import {HANDOVER_MESSAGES, RETURN_GUIDE_TEXT, compactReturnGuide} from './minato-return-guide.js';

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
  step: '8m長押',
  stageBtn: '区切り',
  runBtn: '入口へ',
  returnBtn: '帰路へ',
  resetBtn: '初め',
  branchEnter: '寄り道',
  branchRetreat: '本道へ',
  fightMain: '主砲',
  fightSecondary: '副砲',
  collectBtn: '鉄殻',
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

// ---------------------------------------------------------------------------
// Short-landscape one-line guidance (ported from the .198 PC Edge-passed
// important-text behaviour). The full message stays in #msg / aria-live.
// Only genuinely redundant normal guidance is silent; failure / stopped-reason
// messages keep a fixed short line, and new or unknown messages are shown.
// ---------------------------------------------------------------------------
// Conservative widths used to guarantee every compact visible line fits the
// narrowest compact panel (520px wide -> 182px dock content) without clipping.
export const COMPACT_TEXT = Object.freeze({
  guideFontPx: 11.52,  // .72rem
  lineBudgetPx: 180,   // narrowest compact dock content is 182px
});

// Full guidance sentences that only repeat the next button name and the point
// label. They stay in the DOM / aria; the compact screen does not print them.
// Only genuinely redundant guidance belongs here: failure or stopped-reason
// messages are listed in COMPACT_ALERT_GUIDES below and are never silenced.
export const COMPACT_SILENT_GUIDES = Object.freeze([
  '入口に着いています。最初からやり直してください。',
  '分岐を過ぎています。「最初から」で戻れます。',
  'ミナト跡の東の曲がり（寄り道の分岐）に着いた。',
  '寄り道の途中では「8m 進む」か「本道へ戻る」を使います。',
  '瓦礫の海の入口から帰路へ。シオへ戻ります。',
  '装甲を付けて出発。シオから再出発します。',
  '最初から（この画面の状態だけを初期化）。',
  '本道はそのまま進める。流木置き場（ミナトの寄り道・任意）へ。',
]);

// Collected return / Shio handover guidance keeps the full sentence in #msg
// and aria-live; the compact line shows only the existing 工房の扉 wording
// (or 地図へ戻り...) so the next operation fits the 180px dock budget.
export const COMPACT_WORKSHOP_GUIDES = Object.freeze({
  [HANDOVER_MESSAGES[0]]: RETURN_GUIDE_TEXT.compactWorkshop,
  [HANDOVER_MESSAGES[1]]: RETURN_GUIDE_TEXT.compactMapWorkshop,
});

// Failure / stopped-reason messages (workshop cannot open, 3D workshop cannot
// start, combat blocks progress). The compact screen never hides these: each
// shows a short fixed line that fits the 180px dock budget, while #msg keeps
// the full text and aria-live / aria-label carries the full meaning.
export const COMPACT_ALERT_GUIDES = Object.freeze({
  'いまは工房を開けません（シオに正規帰着して装甲用の鉄殻がある時だけ）。': 'いまは工房を開けません',
  'いまは工房を開けません（シオに着いて装甲用の鉄殻がある時だけ）。': 'いまは工房を開けません',
  'いまは立体工房を開けません（シオに正規帰着して装甲用の鉄殻がある時だけ）。': 'いまは立体工房を開けません',
  '立体工房の表示を開始できませんでした。': '立体工房を開始できません',
  '戦闘中は進めません。本道へ戻るか、倒して回収してください。': '戦闘中は進めません',
});

// Conservative width estimate: full-width glyphs use 1em, ASCII uses 0.6em.
// No DOM, canvas or font measurement is needed.
export function compactTextWidth(text, fontSizePx) {
  let width = 0;
  for (const ch of String(text ?? '')) {
    const code = ch.codePointAt(0);
    width += (code < 0x80 ? 0.6 : 1) * fontSizePx;
  }
  return width;
}

export function compactLineFits(text, fontSizePx, maxWidthPx = COMPACT_TEXT.lineBudgetPx) {
  return compactTextWidth(text, fontSizePx) <= maxWidthPx;
}

// Visible compact guidance. Redundant normal guidance is silent (the current
// stage line + next button name already carry it). Blocking / failure
// messages, pickup feedback and any new or unknown message are shown by
// default: nothing else is ever hidden.
export function compactGuide(message) {
  const text = String(message ?? '');
  if (!text) return '';
  const alert = COMPACT_ALERT_GUIDES[text];
  if (alert) return alert;
  const workshop = compactReturnGuide(text);
  if (workshop) return workshop;
  // Pickup feedback keeps only the existing material name and amount:
  // "鉄殻×2を回収（…）。シオへ…" -> "鉄殻×2".
  const pickup = text.match(/^(.+?×\d+)を回収/);
  if (pickup) return pickup[1];
  if (COMPACT_SILENT_GUIDES.includes(text)) return '';
  return text;
}

// At the fork the compact plan hides 分岐へ (forkGo) and shows 寄り道
// (branchEnter). The remaining main actions keep the cells they had before
// the transition, so no other action slides into the cell a press was aimed
// at when it was 分岐へ. The vacated cell simply stays empty (no placeholder
// and no disabled-looking control is added); 寄り道 keeps its own cell below
// and keeps its normal quiet period. Compact layout only: the base
// controlPlan and the tall/portrait/roomy views are unchanged. Mirrors the
// scoped :has() grid placement in the page's short-landscape CSS.
export const FORK_HANDOFF_CELLS = Object.freeze({
  step: Object.freeze({row: 1, col: 2}),
  stageBtn: Object.freeze({row: 2, col: 1}),
  runBtn: Object.freeze({row: 2, col: 2}),
  resetBtn: Object.freeze({row: 3, col: 1}),
});

export function isForkHandoffPlan(plan) {
  if (!plan || !plan.buttons || !plan.mainControls || !plan.mainControls.visible) return false;
  const enter = plan.buttons.branchEnter;
  const fork = plan.buttons.forkGo;
  return Boolean(enter && enter.visible && fork && !fork.visible);
}

// On the branch approach the compact grid shows 本道へ (branchRetreat) alone in
// the branch group below 8m長押 / 入口へ (row 1) and 初め (row 2 of the main
// grid). After one 本道へ戻る press the fork grid puts 初め on the left of row 3
// (the old 本道へ列), so a same-coordinate second tap used to reset the trial
// immediately. Placing 本道へ in the right column while the approach actions
// are shown leaves that cell empty after the return; the right column of that
// row is vacant in the post-return grid. This is layout only: no handler,
// gate time, snapshot, label or new control changes. Compact layout only.
export function isApproachRetreatPlan(plan) {
  if (!plan || !plan.buttons) return false;
  const b = plan.buttons;
  return Boolean(b.branchRetreat && b.branchRetreat.visible &&
    b.step && b.step.visible && b.runBtn && b.runBtn.visible &&
    b.branchEnter && !b.branchEnter.visible);
}

function mainItems(plan) {
  const handoff = isForkHandoffPlan(plan);
  return MAIN_IDS.filter(id => plan.buttons[id] && plan.buttons[id].visible)
    .map(id => {
      const cell = handoff ? FORK_HANDOFF_CELLS[id] : null;
      return cell ? {id, full: false, row: cell.row, col: cell.col} : {id, full: false};
    });
}

function branchItems(plan) {
  const items = [];
  if (plan.buttons.branchEnter && plan.buttons.branchEnter.visible) items.push({id: 'branchEnter', full: true});
  for (const id of ['branchRetreat', 'fightMain', 'fightSecondary']) {
    if (plan.buttons[id] && plan.buttons[id].visible) items.push({id, full: false});
  }
  if (plan.collectSlot && plan.collectSlot.visible) items.push({id: 'collectSlot', full: false});
  // Approach only (branchRetreat alone with 8m長押 + 入口へ): keep 本道へ in the
  // right column so the left cell under it is empty after the return.
  if (items.length === 1 && items[0].id === 'branchRetreat' && isApproachRetreatPlan(plan)) {
    items[0] = {id: 'branchRetreat', full: false, row: 1, col: 2};
  }
  return items;
}

// Two-column auto-placement identical to the compact CSS grids. branchEnter
// spans both columns like the existing side view. A fork-handoff item carries
// its fixed cell (row, col) so the remaining main actions stay where they
// were. Returns the row count.
function navRows(items) {
  if (items.length === 0) return 0;
  const S = SHORT_TRAVEL;
  let row = 0, col = 0, maxRow = 0;
  for (const item of items) {
    if (item.row) {
      maxRow = Math.max(maxRow, item.row - 1);
      row = Math.max(row, item.row);
      col = 0;
      continue;
    }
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
    let row = 0, col = 0, maxRow = 0;
    for (const item of items) {
      if (item.row) {
        out[item.id] = {
          x: left + (item.col - 1) * (colW + S.rowGap),
          y: startY + (item.row - 1) * (S.button + S.rowGap),
          width: colW, height: S.button,
        };
        maxRow = Math.max(maxRow, item.row);
        continue;
      }
      if (item.full) {
        if (col > 0) { row++; col = 0; }
        out[item.id] = {x: left, y: startY + row * (S.button + S.rowGap), width: 2 * colW + S.rowGap, height: S.button};
        maxRow = Math.max(maxRow, row + 1);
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
        maxRow = Math.max(maxRow, row + 1);
        col++;
        if (col >= S.columns) { col = 0; row++; }
      }
    }
    return maxRow;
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
