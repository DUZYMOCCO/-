// DOM wiring for the private garage load-out trial. Built only with
// createElement / createElementNS (no innerHTML). No storage, timers, network,
// audio or game integration; the injected document is the only DOM access.
import { DISCOVERY_PHASES, discoverableChassis } from '../02_workshop/chassis-roster.js';
import { createWorkshop } from '../02_workshop/workshop.js';
import {
  PHASE_IDS, PHASE_HINT, STATE_JA, BODY_GUIDE, GLYPHS, PICTOGRAMS,
  previewName, previewBays, driveLabel, createUiState, toggleBay, closeDetail,
  selectSlot, setPhase, applyPreset, discoverNext, openBayLoadout, slotById, slotInfoText,
  isShortViewport, detailPopoverPlacement
} from './garage-loadout-preview.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function mountGarageLoadout(doc, { state = createWorkshop() } = {}) {
  const byId = id => doc.querySelector('#' + id);
  const els = {
    count: byId('stat-count'),
    empty: byId('stat-empty'),
    state: byId('stat-state'),
    save: byId('stat-save'),
    phaseButtons: byId('phase-buttons'),
    phaseNote: byId('phase-note'),
    discover: byId('discover-next'),
    presetStory: byId('preset-story'),
    presetAll: byId('preset-all'),
    presetEmpty: byId('preset-empty'),
    bays: byId('bays'),
    detail: byId('loadout-detail')
  };
  for (const name of Object.keys(els)) {
    if (!els[name]) throw new TypeError('Missing preview element: ' + name);
  }
  const controlFold = byId('control-fold');
  const view = doc.defaultView;
  const viewportNow = () => {
    if (view && Number.isFinite(view.innerWidth) && Number.isFinite(view.innerHeight)) {
      return { width: view.innerWidth, height: view.innerHeight };
    }
    const root = doc.documentElement;
    if (root && Number.isFinite(root.clientWidth) && Number.isFinite(root.clientHeight)
      && root.clientWidth > 0 && root.clientHeight > 0) {
      return { width: root.clientWidth, height: root.clientHeight };
    }
    return null;
  };
  if (controlFold && isShortViewport(viewportNow())) controlFold.open = false;

  let ui = createUiState([]);
  const bayEls = new Map();
  const phaseEls = new Map();
  const pinEls = new Map();
  let closeEl = null;
  let infoEl = null;
  let currentLoadout = null;

  const el = (tag, cls, text) => {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  function svgIcon(shapes, className) {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', className);
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const shape of shapes) {
      const child = doc.createElementNS(SVG_NS, shape.tag);
      for (const [key, value] of Object.entries(shape.attrs)) child.setAttribute(key, value);
      svg.append(child);
    }
    return svg;
  }

  function slotIcon(slot) {
    return slot.icon.kind === 'glyph'
      ? svgIcon(GLYPHS[slot.icon.id], 'glyph')
      : svgIcon(PICTOGRAMS[slot.icon.id], 'glyph accessory');
  }

  function hullSvg() {
    const svg = doc.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'hull');
    svg.setAttribute('viewBox', BODY_GUIDE.viewBox);
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    for (const shape of BODY_GUIDE.shapes) {
      const child = doc.createElementNS(SVG_NS, shape.tag);
      for (const [key, value] of Object.entries(shape.attrs)) child.setAttribute(key, value);
      svg.append(child);
    }
    return svg;
  }

  function focusBay(bayNumber) {
    const node = bayEls.get(bayNumber);
    if (node) node.focus({ preventScroll: true });
  }
  function focusClose() {
    if (closeEl) closeEl.focus({ preventScroll: true });
  }
  function focusPhase(phaseId) {
    const node = phaseEls.get(phaseId);
    if (node) node.focus({ preventScroll: true });
  }
  function focusPin(slotId) {
    const node = pinEls.get(slotId);
    if (node) node.focus({ preventScroll: true });
  }

  // Remember which rebuilt control had focus, so a re-render never drops the
  // keyboard position. focus({preventScroll:true}) keeps the scroll position.
  function activeDescriptor() {
    const active = doc.activeElement;
    if (!active || !active.dataset) return null;
    if (active.dataset.bay) return { kind: 'bay', value: Number(active.dataset.bay) };
    if (active.dataset.phase) return { kind: 'phase', value: active.dataset.phase };
    if (active.dataset.slot) return { kind: 'slot', value: active.dataset.slot };
    if (active.dataset.action === 'close-detail') return { kind: 'close', value: null };
    return null;
  }
  function restoreDescriptor(desc) {
    if (!desc) return;
    if (desc.kind === 'bay') focusBay(desc.value);
    else if (desc.kind === 'phase') focusPhase(desc.value);
    else if (desc.kind === 'slot' && ui.openBay !== null) focusPin(desc.value);
    else if (desc.kind === 'close' && ui.openBay !== null) focusClose();
  }

  function renderStatus() {
    const view = previewBays(ui.discovered);
    els.count.textContent = view.occupied + ' / ' + view.total;
    els.empty.textContent = String(view.empty);
    els.state.textContent = STATE_JA[previewName(ui.discovered)];
    els.save.textContent = '保存なし';
  }

  function renderPhaseButtons() {
    phaseEls.clear();
    const nodes = PHASE_IDS.map(id => {
      const button = el('button');
      button.type = 'button';
      button.dataset.phase = id;
      button.setAttribute('aria-pressed', String(id === ui.phase));
      const remaining = discoverableChassis(ui.discovered, id).length;
      button.append(el('b', null, DISCOVERY_PHASES[id].label), el('small', null, '発見できる: ' + remaining + '体'));
      button.setAttribute('aria-label', DISCOVERY_PHASES[id].label + '（発見できる車台 ' + remaining + '体）');
      button.addEventListener('click', () => onPhase(id));
      phaseEls.set(id, button);
      return button;
    });
    els.phaseButtons.replaceChildren(...nodes);
  }

  function renderDiscover() {
    const options = discoverableChassis(ui.discovered, ui.phase);
    els.phaseNote.textContent = PHASE_HINT[ui.phase]
      + (options.length ? ' この段階で発見できる: ' + options.length + '体。' : ' いまは発見できる車台がない。');
    els.discover.disabled = options.length === 0;
    els.discover.textContent = options.length ? '次の車台を発見' : 'この段階では発見できる車台なし';
  }

  function syncBayButtons() {
    for (const [bayNumber, card] of bayEls) {
      if (card.dataset.occupied !== 'true') continue;
      card.setAttribute('aria-pressed', String(ui.selectedBay === bayNumber));
      card.setAttribute('aria-expanded', String(ui.openBay === bayNumber));
    }
  }

  function renderBays() {
    bayEls.clear();
    const view = previewBays(ui.discovered);
    const nodes = view.bays.map(bay => {
      let card;
      if (!bay.occupied) {
        card = el('div', 'bay');
        card.dataset.bay = String(bay.bayNumber);
        card.dataset.occupied = 'false';
        card.setAttribute('aria-label', '第' + bay.bayNumber + '番 空き区画');
        card.append(el('span', 'bay-no', '第' + bay.bayNumber + '番'), el('span', 'vacant', '空き'));
      } else {
        const bayNumber = bay.bayNumber;
        card = el('button', 'bay');
        card.type = 'button';
        card.dataset.bay = String(bayNumber);
        card.dataset.occupied = 'true';
        card.dataset.chassis = bay.chassisId;
        card.setAttribute('aria-controls', 'loadout-detail');
        card.setAttribute('aria-label', '第' + bayNumber + '番 ' + bay.label + ' 装備スロット');
        card.append(
          el('span', 'bay-no', '第' + bayNumber + '番'),
          el('b', 'bay-name', bay.label),
          el('span', 'bay-meta', driveLabel(bay.chassisId))
        );
        card.addEventListener('click', () => onBayClick(bayNumber));
      }
      bayEls.set(bay.bayNumber, card);
      return card;
    });
    els.bays.replaceChildren(...nodes);
    syncBayButtons();
  }

  function resetDetailPlacement() {
    els.detail.dataset.floating = 'false';
    els.detail.removeAttribute('data-placement');
    for (const key of ['position', 'left', 'top', 'width', 'max-height', 'z-index', '--detail-map-height']) {
      els.detail.style.setProperty(key, '');
    }
  }

  // In short landscape the detail is a fixed panel anchored above (or beside)
  // the pressed bay, so the bay row and the vehicle guide can be read at once
  // and every other bay stays tappable. Taller viewports keep the page flow.
  function applyDetailPlacement() {
    const viewport = viewportNow();
    if (ui.openBay === null || !isShortViewport(viewport)) { resetDetailPlacement(); return; }
    const card = bayEls.get(ui.openBay);
    if (!card || typeof card.getBoundingClientRect !== 'function') { resetDetailPlacement(); return; }
    const rect = card.getBoundingClientRect();
    const placement = detailPopoverPlacement({
      viewport,
      trigger: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
    });
    if (!placement) { resetDetailPlacement(); return; }
    els.detail.dataset.floating = 'true';
    els.detail.dataset.placement = placement.placement;
    els.detail.style.setProperty('position', placement.position);
    els.detail.style.setProperty('left', placement.left + 'px');
    els.detail.style.setProperty('top', placement.top + 'px');
    els.detail.style.setProperty('width', placement.width + 'px');
    els.detail.style.setProperty('max-height', placement.height + 'px');
    els.detail.style.setProperty('z-index', '20');
    els.detail.style.setProperty('--detail-map-height', placement.mapHeight + 'px');
  }

  function hideDetail() {
    currentLoadout = null;
    pinEls.clear();
    closeEl = null;
    infoEl = null;
    els.detail.hidden = true;
    els.detail.replaceChildren();
    resetDetailPlacement();
  }

  function syncPins() {
    if (!currentLoadout || !infoEl) return;
    for (const [slotId, pin] of pinEls) {
      pin.setAttribute('aria-pressed', String(slotId === ui.selectedSlot));
    }
    infoEl.textContent = slotInfoText(slotById(currentLoadout, ui.selectedSlot));
  }

  function renderDetail() {
    const loadout = openBayLoadout(ui, state);
    if (!loadout) { hideDetail(); return; }
    const bay = previewBays(ui.discovered).bays[ui.openBay - 1];
    currentLoadout = loadout;
    pinEls.clear();

    closeEl = el('button', 'detail-close', '閉じる');
    closeEl.type = 'button';
    closeEl.dataset.action = 'close-detail';
    closeEl.setAttribute('aria-label', '装備スロットの詳細を閉じる');
    closeEl.addEventListener('click', onCloseRequest);

    const head = el('div', 'detail-head');
    head.append(el('h3', 'detail-heading', '第' + bay.bayNumber + '番 ' + loadout.label), closeEl);

    const map = el('div', 'body-map');
    map.append(hullSvg());
    for (const slot of loadout.slots) {
      const pin = el('button', 'pin');
      pin.type = 'button';
      pin.dataset.slot = slot.id;
      pin.dataset.state = slot.state;
      pin.setAttribute('aria-pressed', String(slot.id === ui.selectedSlot));
      pin.setAttribute('aria-label', slotInfoText(slot).replace(' ／ ', '：').replace(' ・ ', ' '));
      pin.style.setProperty('--x', slot.position.x + '%');
      pin.style.setProperty('--y', slot.position.y + '%');
      pin.append(slotIcon(slot), el('span', 'pin-label', slot.short));
      pin.addEventListener('click', () => onPinClick(slot.id));
      pinEls.set(slot.id, pin);
      map.append(pin);
    }

    infoEl = el('p', 'slot-info');
    infoEl.setAttribute('role', 'status');
    els.detail.replaceChildren(head, map, infoEl);
    els.detail.hidden = false;
    syncPins();
    applyDetailPlacement();
  }

  function renderAll() {
    renderStatus();
    renderPhaseButtons();
    renderDiscover();
    renderBays();
    renderDetail();
  }

  function onPinClick(slotId) {
    const next = selectSlot(ui, slotId);
    if (next === ui) return;
    ui = next;
    syncPins();
  }

  function onCloseRequest() {
    const next = closeDetail(ui);
    if (next === ui) return;
    ui = next;
    syncBayButtons();
    renderDetail();
    focusBay(ui.selectedBay);
  }

  function onBayClick(bayNumber) {
    const next = toggleBay(ui, bayNumber);
    if (next === ui) return;
    ui = next;
    syncBayButtons();
    renderDetail();
    if (ui.openBay !== null) focusClose();
    else focusBay(ui.selectedBay);
  }

  function commit(next) {
    if (next === ui) return;
    const desc = activeDescriptor();
    ui = next;
    renderAll();
    restoreDescriptor(desc);
  }

  function onPhase(phaseId) { commit(setPhase(ui, phaseId)); }
  function onDiscover() { commit(discoverNext(ui)); }
  function onPreset(kind) { commit(applyPreset(ui, kind)); }

  function onKeyDown(event) {
    if (!event || event.key !== 'Escape' || ui.openBay === null) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    onCloseRequest();
  }

  els.discover.addEventListener('click', onDiscover);
  els.presetStory.addEventListener('click', () => onPreset('story'));
  els.presetAll.addEventListener('click', () => onPreset('all'));
  els.presetEmpty.addEventListener('click', () => onPreset('empty'));
  doc.addEventListener('keydown', onKeyDown);
  if (view && typeof view.addEventListener === 'function') {
    const reposition = () => { if (ui.openBay !== null) applyDetailPlacement(); };
    view.addEventListener('resize', reposition);
    view.addEventListener('scroll', reposition, true);
  }

  renderAll();
  return Object.freeze({ ui: () => ui });
}
