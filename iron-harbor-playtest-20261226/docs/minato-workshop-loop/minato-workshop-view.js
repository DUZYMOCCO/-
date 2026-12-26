// Pure measurements and open/close rules for the small independent workshop
// view. The view is a fixed overlay over the 3D trial (not part of the side
// panel), so its numbers must prove that at the reference widths the vehicle
// diagram and the confirm button are both fully inside one screen, with no
// horizontal overflow and no scrolling.
// No DOM, no clock, no storage, no imports: Node tests check the same numbers.

export const WORKSHOP_VIEW = Object.freeze({
  referenceWidths: Object.freeze([568, 844]),
  referenceHeight: 390,
  sideMinWidth: 520,
  pad: 8,
  gap: 8,
  headerHeight: 44,
  closeWidth: 140,
  minControlWidth: 200,
  maxControlWidth: 240,
  controlShare: 0.34,
  controlInset: 5, // 1px border + 4px padding of the control column (border-box)
  statusHeight: 16,
  buttonHeight: 44,
  confirmHeight: 48,
  buttonGap: 6,
  messageHeight: 16,
  svgAspect: 960 / 552, // existing garageArt viewBox
});

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const round = value => Math.round(value);

function rect(x, y, width, height) {
  return {x, y, width, height};
}

export function rectInside(inner, outer, epsilon = 1e-6) {
  return inner.x >= outer.x - epsilon && inner.y >= outer.y - epsilon &&
    inner.x + inner.width <= outer.x + outer.width + epsilon &&
    inner.y + inner.height <= outer.y + outer.height + epsilon;
}

export function rectOverlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// Overlay geometry for a viewport of width x height (CSS pixels).
// mode 'side': diagram left, control column (receipt line, stage, confirm,
//              unstage, short status) right. Used for 568 and 844 wide.
// mode 'stack': narrow/portrait fallback; diagram above controls. The overlay
//              may scroll vertically there, but never horizontally.
export function computeWorkshopLayout(width, height) {
  const w = Math.max(0, Number(width) || 0);
  const h = Math.max(0, Number(height) || 0);
  const V = WORKSHOP_VIEW;
  const pad = V.pad, gap = V.gap, headerH = V.headerHeight;
  const innerW = Math.max(0, w - pad * 2);
  const bodyY = pad + headerH + gap;
  const bodyH = Math.max(0, h - bodyY - pad);
  const viewport = rect(0, 0, w, h);
  const header = rect(pad, pad, innerW, headerH);
  const closeW = Math.min(V.closeWidth, innerW);
  const close = rect(pad + innerW - closeW, pad, closeW, headerH);
  // receipt line + stage(44) + confirm(48) + unstage(44) + status line + 4 gaps
  const stackH = V.statusHeight + V.buttonHeight + V.confirmHeight + V.buttonHeight +
    V.messageHeight + V.buttonGap * 4;
  const neededH = stackH + V.controlInset * 2;
  const mode = w >= V.sideMinWidth ? 'side' : 'stack';

  if (mode === 'side') {
    const controlW = clamp(round(innerW * V.controlShare), V.minControlWidth, V.maxControlWidth);
    const diagramW = Math.max(0, innerW - gap - controlW);
    const diagram = rect(pad, bodyY, diagramW, bodyH);
    const controls = rect(pad + diagramW + gap, bodyY, controlW, bodyH);
    const inset = V.controlInset;
    const cx = controls.x + inset;
    const cw = Math.max(0, controlW - inset * 2);
    const status = rect(cx, controls.y + inset, cw, V.statusHeight);
    const stage = rect(cx, status.y + V.statusHeight + V.buttonGap, cw, V.buttonHeight);
    const confirm = rect(cx, stage.y + V.buttonHeight + V.buttonGap, cw, V.confirmHeight);
    const unstage = rect(cx, confirm.y + V.confirmHeight + V.buttonGap, cw, V.buttonHeight);
    const message = rect(cx, unstage.y + V.buttonHeight + V.buttonGap, cw, V.messageHeight);
    // Existing garageArt SVG (viewBox 960x552) letterboxed inside the diagram
    // cell with its default preserveAspectRatio="xMidYMid meet".
    const fitH = Math.min(diagram.height, diagram.width / V.svgAspect);
    const fitW = Math.min(diagram.width, diagram.height * V.svgAspect);
    const svg = rect(diagram.x + (diagram.width - fitW) / 2, diagram.y + (diagram.height - fitH) / 2, fitW, fitH);
    const fits = rectInside(header, viewport) && rectInside(close, header) &&
      rectInside(diagram, viewport) && rectInside(svg, diagram) &&
      rectInside(controls, viewport) && rectInside(confirm, viewport) && rectInside(confirm, controls) &&
      rectInside(stage, controls) && rectInside(unstage, controls) && rectInside(message, controls) &&
      !rectOverlaps(diagram, controls) && neededH <= bodyH + 1e-6;
    return {
      mode, width: w, height: h, pad, gap,
      header, close, diagram, controls, svg,
      status, stage, confirm, unstage, message,
      stackHeight: stackH, neededControlsHeight: neededH, bodyHeight: bodyH,
      fits, scroll: false,
    };
  }

  // Narrow / portrait: header, diagram (aspect-fit), then the control column.
  const diagramH = Math.max(0, Math.min(round(innerW / V.svgAspect), Math.max(0, bodyH - gap - neededH)));
  const diagram = rect(pad, bodyY, innerW, diagramH);
  const controls = rect(pad, diagram.y + diagramH + gap, innerW, neededH);
  const inset = V.controlInset;
  const cx = controls.x + inset;
  const cw = Math.max(0, innerW - inset * 2);
  const status = rect(cx, controls.y + inset, cw, V.statusHeight);
  const stage = rect(cx, status.y + V.statusHeight + V.buttonGap, cw, V.buttonHeight);
  const confirm = rect(cx, stage.y + V.buttonHeight + V.buttonGap, cw, V.confirmHeight);
  const unstage = rect(cx, confirm.y + V.confirmHeight + V.buttonGap, cw, V.buttonHeight);
  const message = rect(cx, unstage.y + V.buttonHeight + V.buttonGap, cw, V.messageHeight);
  const fitH = Math.min(diagram.height, diagram.width / V.svgAspect);
  const fitW = Math.min(diagram.width, diagram.height * V.svgAspect);
  const svg = rect(diagram.x + (diagram.width - fitW) / 2, diagram.y + (diagram.height - fitH) / 2, fitW, fitH);
  const noHorizontalOverflow = diagram.x >= 0 && controls.x >= 0 &&
    diagram.x + diagram.width <= w + 1e-6 && controls.x + controls.width <= w + 1e-6;
  const fits = rectInside(header, viewport) && rectInside(close, header) &&
    rectInside(diagram, viewport) && rectInside(controls, viewport) &&
    rectInside(confirm, viewport) && rectInside(confirm, controls) &&
    !rectOverlaps(diagram, controls);
  return {
    mode, width: w, height: h, pad, gap,
    header, close, diagram, controls, svg,
    status, stage, confirm, unstage, message,
    stackHeight: stackH, neededControlsHeight: neededH, bodyHeight: bodyH,
    fits, scroll: !fits, noHorizontalOverflow,
  };
}

// Brightness/openability of the workshop entry button (bottom-left of the 3D
// view). It is bright only after the Shio handover succeeded and the trial can
// still stage, unstage or confirm. Before pickup / while moving / with an
// empty load the button is dim and cannot open anything (no forced UI).
export function workshopEntryState(trialSnapshot) {
  const s = trialSnapshot || {};
  const handed = Boolean(s.handover && s.handover.success);
  const usable = handed && Boolean(s.canStage || s.canUnstage || s.canConfirm);
  const confirmed = Boolean(s.stage === 'confirmed' || (Number(s.armorCount) || 0) > 0);
  return {
    openable: usable || confirmed,
    bright: usable,
    reason: usable ? 'usable' : confirmed ? 'confirmed' : 'locked',
  };
}

// Open/close state of the independent workshop view. Opening requires an
// explicit open(snapshot) call with an openable trial state; nothing here
// opens the view on its own, so travel or an empty load cannot interrupt.
// Escape closes the view and leaves the 3D flow/model untouched.
export function createWorkshopController() {
  let open = false;
  return {
    open(trialSnapshot) {
      if (open) return {ok: true, alreadyOpen: true};
      const entry = workshopEntryState(trialSnapshot);
      if (!entry.openable) return {ok: false, reason: entry.reason};
      open = true;
      return {ok: true, alreadyOpen: false};
    },
    close() {
      if (!open) return {ok: false, reason: 'not-open'};
      open = false;
      return {ok: true};
    },
    handleKey(key) {
      if (key !== 'Escape' || !open) return {ok: false, handled: false, closed: false};
      open = false;
      return {ok: true, handled: true, closed: true};
    },
    isOpen: () => open,
    snapshot: () => ({open}),
  };
}
