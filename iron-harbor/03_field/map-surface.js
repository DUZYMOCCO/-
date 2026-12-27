// Isolated map-surface rules for the Muse trial candidate.
// Presentation only: no routes, terrain data, save keys or fast-travel rules live here.

// Only real map pins can be chosen as a trip. The story overlook (カザキ),
// giant and garage are deliberately not map-selectable places.
export const MAP_PIN_TYPES = Object.freeze(['town', 'ruin', 'salvage', 'sea-route']);

export function isMapPinMarker(marker) {
  return Boolean(marker) && MAP_PIN_TYPES.includes(marker.type);
}

// One displayed place-name source for the map pin, route heading and field
// HUD. The stockyard keeps its short role name while the proper name stays in
// selection text and dialogue.
export function mapPlaceName(marker) {
  return marker?.type === 'salvage' ? '積み場' : (marker?.name ?? '');
}

// A destination is shown only when the player (or an existing save) really set
// one to a marker that this map can offer. No objective/story fallback is used.
export function mapDestinationId(state, byId) {
  const raw = state?.destination;
  if (typeof raw !== 'string' || !raw) return null;
  const id = raw === 'workshop' ? 'home' : raw;
  return isMapPinMarker(byId?.[id]) ? id : null;
}

// Read-only map pin for an auto-driven existing round-trip leg. It never
// replaces the player's own destination; an explicit destination always wins.
export function mapAutoId(state, autoGoal, byId) {
  if (state?.destination) return null;
  if (typeof autoGoal !== 'string' || !autoGoal) return null;
  if (!byId?.[autoGoal]) return null;
  return mapDestinationId({ destination: autoGoal }, byId);
}

export function mapRouteHeading(state, arrival, byId, autoGoal = null) {
  if (arrival?.name) return '到着：' + arrival.name;
  const id = mapDestinationId(state, byId) ?? mapAutoId(state, autoGoal, byId);
  return id ? '案内中：' + mapPlaceName(byId[id]) : '行き先：未設定';
}

export const MAP_NO_SELECTION = Object.freeze({
  title: '行き先を選ぶ',
  text: '地図の地点をタップすると、距離と説明が出ます。',
  pinLabel: '地点を選ぶ',
});

// Selection is only a candidate. It never mutates state.destination.
export function mapSelectionState(state, selectedId, byId, autoGoal = null) {
  const activeId = mapDestinationId(state, byId) ?? mapAutoId(state, autoGoal, byId);
  const marker = typeof selectedId === 'string' ? byId?.[selectedId] : null;
  if (!isMapPinMarker(marker)) {
    return { id: null, activeId, ...MAP_NO_SELECTION, pinDisabled: true, sameAsDestination: false };
  }
  const sameAsDestination = activeId === marker.id;
  return {
    id: marker.id,
    activeId,
    title: marker.name + '　' + Math.round(Math.hypot(marker.x - state.x, marker.z - state.z)) + ' m',
    text: marker.trade,
    pinLabel: sameAsDestination ? '案内中' : 'ここへ',
    pinDisabled: sameAsDestination,
    sameAsDestination,
  };
}

export function mapFollowState(state, arrival, byId, autoGoal = null) {
  const activeId = mapDestinationId(state, byId);
  const autoId = activeId || arrival ? null : mapAutoId(state, autoGoal, byId);
  const roundTrip = autoId ? (autoGoal === 'workshop' ? '工房' : mapPlaceName(byId[autoId])) : null;
  return {
    activeId,
    autoId,
    disabled: !activeId && !arrival,
    text: activeId ? '目的地を解除' : arrival ? '到着表示を消す'
      : autoId ? 'PONCO：' + roundTrip + 'へ往復中' : '目的地なし',
  };
}

// Short, action-side condition. The complete explanation stays in the
// secondary panel via the existing fastTravelNote() text.
export const FAST_TRAVEL_SHORT = Object.freeze({
  available: '高速移動：停車中・訪問済みの町どうし',
  unsupported: '高速移動：この地点は対象外',
  unvisited: '高速移動：未訪問（訪問で解放）',
  origin: '高速移動：町の外では不可',
  same: '高速移動：現在地のため不要',
  moving: '高速移動：完全に停車してから',
  disabled: '高速移動：故障中のため不可',
  overload: '高速移動：過積載のため不可',
  townCargo: '高速移動：町の積荷を搬送中',
  mission: '高速移動：搬送任務中のため不可',
  rescue: '高速移動：救助者を乗車中',
  blocked: '高速移動：到着地がふさがっている',
  unavailable: '高速移動：地図を開き直してから',
  evacuation: '高速移動：車体大破中のため不可',
});

export function fastTravelShort(reason, { turning = false } = {}) {
  if (reason === null || reason === undefined) return FAST_TRAVEL_SHORT.available;
  if (reason === 'moving' && turning) return '高速移動：切り返し完了後に';
  return FAST_TRAVEL_SHORT[reason] ?? '高速移動：利用できません';
}

// Geometry shared by the browser layout and Node checks. Sizes are CSS pixels
// relative to the map chart; percentages in the map remain unchanged.
export const MAP_LABEL_GAP = 4;
export const MAP_LABEL_EDGE = 2;
export const MAP_HERE_RING = 42;
export const MAP_HERE_TAG = Object.freeze({ width: 46, height: 22, offset: 18 });

export function mapRect(anchor, size) {
  return {
    left: anchor.x - size.w / 2,
    right: anchor.x + size.w / 2,
    top: anchor.y - size.h / 2,
    bottom: anchor.y + size.h / 2,
  };
}

export function rectsOverlap(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export function mapHereTagSide(xPercent) {
  // Keep the tag inside even at the narrower portrait chart widths.
  return xPercent > 72 ? 'left' : 'right';
}

export function mapHereBlockedRect(anchor, side = 'right', {
  ring = MAP_HERE_RING,
  tagWidth = MAP_HERE_TAG.width,
  tagHeight = MAP_HERE_TAG.height,
  tagOffset = MAP_HERE_TAG.offset,
} = {}) {
  const half = ring / 2;
  return {
    left: side === 'left' ? anchor.x - tagOffset - tagWidth : anchor.x - half,
    right: side === 'right' ? anchor.x + tagOffset + tagWidth : anchor.x + half,
    top: anchor.y - Math.max(half, tagHeight / 2),
    bottom: anchor.y + Math.max(half, tagHeight / 2),
  };
}

// Illustrated landmark pins. Only known marker ids get an image; anything not
// listed here keeps the existing text label, so a new illustration can be added
// by dropping its asset and adding one row after the art is ready.
export const MAP_PIN_ART = Object.freeze({
  home: Object.freeze({ src: './03_field/assets/furonokubo.svg', size: 30, button: 36 }),
  salvage: Object.freeze({ src: './03_field/assets/stockyard.svg', size: 30, button: 36 }),
  relay: Object.freeze({ src: './03_field/assets/relay.svg', size: 30, button: 36 }),
  timber: Object.freeze({ src: './03_field/assets/timber.svg', size: 30, button: 36 }),
  tide: Object.freeze({ src: './03_field/assets/tide.svg', size: 30, button: 36 }),
  steam: Object.freeze({ src: './03_field/assets/steam.svg', size: 30, button: 36 }),
  tower: Object.freeze({ src: './03_field/assets/tower.svg', size: 30, button: 36 }),
});

// Kept for the existing ロカ callers/tests; the table above is the source.
export const MAP_HOME_ICON = Object.freeze({ id: 'home', ...MAP_PIN_ART.home });

export function mapPinArt(marker) {
  const id = typeof marker === 'string' ? marker : marker?.id;
  return typeof id === 'string' && Object.hasOwn(MAP_PIN_ART, id) ? MAP_PIN_ART[id] : null;
}

// Conservative fallback when a DOM measurement is unavailable. The live map
// measures its real buttons; Node tests use the same sizes at both target shapes.
export function estimatedPinSize(marker, { subtitle = false } = {}) {
  const art = mapPinArt(marker);
  if (art) return { w: art.button, h: art.button };
  const name = marker.type === 'salvage' ? '積み場' : marker.name;
  const glyph = subtitle ? '✓ ' : marker.type === 'ruin' ? '◇ ' : marker.type === 'town' ? '● ' : '';
  const width = Math.ceil([...glyph + name].length * 12 + 16);
  return { w: Math.max(58, width), h: subtitle ? 50 : 35 };
}

// Leader-line geometry for an illustrated pin that had to retreat from its
// true map point so neighbouring click areas stay separate. Presentation
// only: the anchor, projection and hit box remain where they were.
// Returns null while the moved picture still covers the true point, so no
// guide is drawn when there is nothing to connect.
export function mapAnchorGuide({ anchor, size, dx = 0, dy = 0, minShift = 0.5 } = {}) {
  if (!anchor || !size) return null;
  const shift = Math.hypot(dx, dy);
  if (!(shift >= minShift)) return null;
  const ux = dx / shift, uy = dy / shift;
  const to = { x: anchor.x + dx, y: anchor.y + dy };
  const reachX = Math.abs(ux) > 1e-9 ? (size.w / 2) / Math.abs(ux) : Infinity;
  const reachY = Math.abs(uy) > 1e-9 ? (size.h / 2) / Math.abs(uy) : Infinity;
  const reach = Math.min(reachX, reachY);
  const visible = shift - reach;
  if (!(visible > minShift)) return null;
  return {
    from: { x: anchor.x, y: anchor.y },
    to,
    // Point where the leader meets the near edge of the moved picture.
    end: { x: to.x - ux * reach, y: to.y - uy * reach },
    length: visible,
    shift,
    dx,
    dy,
  };
}

// If a pin box overlaps the here marker (ring + 現在地 tag), move only that
// pin label by returning a pixel offset from its true map anchor. The anchor
// itself, the here marker position and all map projections stay unchanged.
export function mapLabelOffset({ anchor, size, blocked, chart, prefer = null,
  gap = MAP_LABEL_GAP, edge = MAP_LABEL_EDGE, nearest = false } = {}) {
  const blocks = (Array.isArray(blocked) ? blocked : blocked ? [blocked] : []).filter(Boolean);
  if (!blocks.length) return null;
  const base = mapRect(anchor, size);
  if (!blocks.some(box => rectsOverlap(base, box))) return null;

  const inside = rect => rect.left >= edge && rect.right <= chart.w - edge &&
    rect.top >= edge && rect.bottom <= chart.h - edge;
  const moves = new Map();
  const offer = (side, dx, dy) => {
    const rect = mapRect({ x: anchor.x + dx, y: anchor.y + dy }, size);
    if (inside(rect) && !blocks.some(box => rectsOverlap(rect, box)))
      moves.set(side, { side, dx, dy });
  };

  const acrossX = blocks.filter(box => base.left < box.right && base.right > box.left);
  if (acrossX.length) {
    const aboveY = Math.min(...acrossX.map(box => box.top)) - gap - size.h / 2;
    const belowY = Math.max(...acrossX.map(box => box.bottom)) + gap + size.h / 2;
    offer('above', 0, aboveY - anchor.y);
    offer('below', 0, belowY - anchor.y);
  }
  const acrossY = blocks.filter(box => base.top < box.bottom && base.bottom > box.top);
  if (acrossY.length) {
    const leftX = Math.min(...acrossY.map(box => box.left)) - gap - size.w / 2;
    const rightX = Math.max(...acrossY.map(box => box.right)) + gap + size.w / 2;
    offer('left', leftX - anchor.x, 0);
    offer('right', rightX - anchor.x, 0);
  }

  const center = blocks.reduce((acc, box) => ({
    x: acc.x + (box.left + box.right) / 2, y: acc.y + (box.top + box.bottom) / 2,
  }), { x: 0, y: 0 });
  center.x /= blocks.length;
  center.y /= blocks.length;
  const verticalFirst = prefer === 'above' || prefer === 'below' ? prefer
    : anchor.y >= center.y ? 'above' : 'below';
  const horizontalFirst = anchor.x >= center.x ? 'left' : 'right';
  const order = [verticalFirst, verticalFirst === 'above' ? 'below' : 'above',
    horizontalFirst, horizontalFirst === 'left' ? 'right' : 'left'];
  if (nearest) {
    let best = null;
    for (const side of order) {
      const move = moves.get(side);
      if (!move) continue;
      const dist = Math.hypot(move.dx, move.dy);
      if (!best || dist < best.dist - 1e-9) best = { ...move, dist };
    }
    if (best) return { side: best.side, dx: best.dx, dy: best.dy };
  }
  for (const side of order) {
    const move = moves.get(side);
    if (move) return move;
  }
  return null;
}

// Last-resort placement for an illustrated pin when all four cardinal escapes
// are blocked (very narrow charts with several neighbouring pins). It searches
// a small pixel grid for the nearest box that stays inside the chart and clear
// of every blocker. Presentation only; the true anchor never moves.
export function mapFreeOffset({ anchor, size, blocked, chart,
  edge = MAP_LABEL_EDGE, step = 4, gap = 2 } = {}) {
  if (!anchor || !size || !chart) return null;
  const blocks = (Array.isArray(blocked) ? blocked : blocked ? [blocked] : []).filter(Boolean);
  const base = mapRect(anchor, size);
  if (!blocks.some(box => rectsOverlap(base, box))) return null;
  const inside = rect => rect.left >= edge && rect.right <= chart.w - edge &&
    rect.top >= edge && rect.bottom <= chart.h - edge;
  const clear = rect => !blocks.some(box => rectsOverlap({
    left: rect.left - gap, right: rect.right + gap,
    top: rect.top - gap, bottom: rect.bottom + gap,
  }, box));
  let best = null;
  const maxX = Math.ceil((chart.w / 2) / step) * step;
  const maxY = Math.ceil((chart.h / 2) / step) * step;
  for (let dy = -maxY; dy <= maxY; dy += step) {
    for (let dx = -maxX; dx <= maxX; dx += step) {
      if (dx === 0 && dy === 0) continue;
      const dist = Math.hypot(dx, dy);
      if (best && dist >= best.dist - 1e-9) continue;
      const rect = mapRect({ x: anchor.x + dx, y: anchor.y + dy }, size);
      if (!inside(rect) || !clear(rect)) continue;
      best = {
        side: dx === 0 ? (dy < 0 ? 'above' : 'below') : dy === 0 ? (dx < 0 ? 'left' : 'right') : 'free',
        dx, dy, dist,
      };
    }
  }
  return best ? { side: best.side, dx: best.dx, dy: best.dy } : null;
}

// ---------------------------------------------------------------------------
// Short place-name tags paired with illustrated landmark pins. The tag sits
// just outside the picture button so the 36px click area stays unchanged.
// Geometry is shared by the browser layout and Node checks.
export const MAP_PIN_NAME = Object.freeze({
  gap: 2,
  height: 16,
  fontPx: 10,
  padX: 8,
  border: 2,
});
export const MAP_PIN_NAME_COMPACT = Object.freeze({
  gap: 2,
  height: 14,
  fontPx: 9,
  padX: 4,
  border: 2,
});
export const MAP_PIN_NAME_TINY = Object.freeze({
  gap: 2,
  height: 12,
  fontPx: 8,
  padX: 4,
  border: 2,
});

export function mapPinNameSize(name, { compact = false, tiny = false } = {}) {
  const chars = Math.max(1, [...String(name ?? '')].length);
  const spec = tiny ? MAP_PIN_NAME_TINY : compact ? MAP_PIN_NAME_COMPACT : MAP_PIN_NAME;
  return { w: chars * spec.fontPx + spec.padX + spec.border, h: spec.height };
}

// Keep the name tag below its picture unless that would leave the chart.
export function mapPinNameSide(anchor, icon, label, chart, edge = MAP_LABEL_EDGE) {
  if (!anchor || !icon || !label || !chart) return 'below';
  return anchor.y + icon.h / 2 + MAP_PIN_NAME.gap + label.h > chart.h - edge ? 'above' : 'below';
}

// Bounding box of the picture + optional name tag. The picture keeps its true
// anchor at the centre; the tag is centred under (or above) it.
export function mapPinFootprint(anchor, icon, label = null, side = 'below', gap = MAP_PIN_NAME.gap) {
  if (!anchor || !icon) return null;
  if (!label) return mapRect(anchor, icon);
  const width = Math.max(icon.w, label.w);
  const top = side === 'above'
    ? anchor.y - icon.h / 2 - gap - label.h
    : anchor.y - icon.h / 2;
  const bottom = side === 'above'
    ? anchor.y + icon.h / 2
    : anchor.y + icon.h / 2 + gap + label.h;
  return { left: anchor.x - width / 2, right: anchor.x + width / 2, top, bottom };
}

// Place every pin footprint without sharing space with the current-location
// marker or another pin. Illustrated pins go first, then text pins; each pin
// only avoids already-placed footprints, which leaves narrow charts room to
// breathe. When no room exists for a name tag, hideName drops only that tag
// and retries with the bare picture box. A few deterministic orderings are
// tried and the one with the fewest conflicts / hidden tags wins.
export function mapPinPlacements(items, {
  hereBlocked = [], chart, gap = MAP_LABEL_GAP, edge = MAP_LABEL_EDGE,
} = {}) {
  if (!Array.isArray(items) || !items.length || !chart) return [];
  const here = (Array.isArray(hereBlocked) ? hereBlocked : hereBlocked ? [hereBlocked] : [])
    .filter(Boolean);
  const work = items.map((item, index) => {
    const icon = item.icon;
    const label = item.label || null;
    const side = item.side === 'above' ? 'above' : 'below';
    const full = mapPinFootprint(item.anchor, icon, label, side, gap);
    return {
      index, id: item.id ?? null, art: !!item.art, anchor: item.anchor,
      icon, label, side, prefer: item.prefer || null,
      full, bare: mapRect(item.anchor, icon), rect: full, move: null, hideName: false,
    };
  });
  const artFirst = list => [...list.filter(w => w.art), ...list.filter(w => !w.art)];
  const orderings = [
    (list, blocks) => [
      ...list.filter(w => w.art && blocks.some(box => rectsOverlap(w.full, box))),
      ...list.filter(w => w.art && !blocks.some(box => rectsOverlap(w.full, box))),
      ...list.filter(w => !w.art),
    ],
    (list, blocks) => {
      const weight = w => blocks.filter(box => rectsOverlap(w.full, box)).length * 3
        + list.filter(other => other !== w && rectsOverlap(w.full, other.full)).length;
      return [...list.filter(w => w.art)].sort((a, b) => weight(b) - weight(a))
        .concat(list.filter(w => !w.art));
    },
    list => [...list.filter(w => w.art)].sort((a, b) => a.full.top - b.full.top)
      .concat(list.filter(w => !w.art)),
    artFirst,
    (list, blocks) => [
      ...list.filter(w => w.art && !blocks.some(box => rectsOverlap(w.full, box))),
      ...list.filter(w => w.art && blocks.some(box => rectsOverlap(w.full, box))),
      ...list.filter(w => !w.art),
    ],
  ];
  const shiftRect = (rect, move) => ({
    left: rect.left + move.dx, right: rect.right + move.dx,
    top: rect.top + move.dy, bottom: rect.bottom + move.dy,
  });
  const run = order => {
    const placed = [];
    const state = new Map();
    const seek = (rect, prefer) => {
      const blocked = here.concat(placed);
      if (!blocked.some(box => rectsOverlap(rect, box)))
        return { clear: true, dx: 0, dy: 0, side: null };
      const anchor = { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 };
      const size = { w: rect.right - rect.left, h: rect.bottom - rect.top };
      let move = mapLabelOffset({ anchor, size, blocked, chart, prefer, nearest: true, gap, edge });
      if (!move) move = mapFreeOffset({ anchor, size, blocked, chart, edge, gap: 2 });
      return move || null;
    };
    for (const w of order) {
      let rect = w.full;
      let move = null;
      let hideName = false;
      let res = seek(rect, w.prefer);
      if (!res && w.label) {
        hideName = true;
        rect = w.bare;
        res = seek(rect, null);
        if (!res) {
          hideName = false;
          rect = w.full;
          res = { clear: true, dx: 0, dy: 0, side: null };
        }
      } else if (!res) {
        res = { clear: true, dx: 0, dy: 0, side: null };
      }
      if (res && !res.clear) {
        move = { side: res.side, dx: res.dx, dy: res.dy };
        rect = shiftRect(rect, res);
      }
      state.set(w.index, { rect, move, hideName });
      placed.push(rect);
    }
    let artBad = 0, textBad = 0, hidden = 0, cost = 0;
    const values = [...state.entries()].map(([index, value]) => ({ ...value, w: work[index] }));
    for (const a of values) {
      if (a.hideName) hidden++;
      const outside = a.rect.left < edge - 0.01 || a.rect.right > chart.w - edge + 0.01 ||
        a.rect.top < edge - 0.01 || a.rect.bottom > chart.h - edge + 0.01;
      if (outside) { if (a.w.art) artBad++; else textBad++; }
      if (here.some(box => rectsOverlap(a.rect, box))) { if (a.w.art) artBad++; else textBad++; }
      if (a.move) cost += Math.abs(a.move.dx) + Math.abs(a.move.dy);
    }
    for (let i = 0; i < values.length; i++) {
      for (let j = i + 1; j < values.length; j++) {
        if (!rectsOverlap(values[i].rect, values[j].rect)) continue;
        if (values[i].w.art && values[j].w.art) artBad++;
        else textBad++;
      }
    }
    return { state, artBad, textBad, hidden, cost };
  };
  const better = (a, b) => !b || a.artBad < b.artBad ||
    (a.artBad === b.artBad && (a.textBad < b.textBad ||
      (a.textBad === b.textBad && (a.hidden < b.hidden ||
        (a.hidden === b.hidden && a.cost < b.cost)))));
  let best = null;
  for (const order of orderings) {
    const result = run(order(work, here));
    if (better(result, best)) best = result;
    if (best.artBad === 0 && best.textBad === 0 && best.hidden === 0) break;
  }
  return work.map(w => {
    const placed = best.state.get(w.index);
    return {
      id: w.id,
      index: w.index,
      art: w.art,
      rect: placed.rect,
      hideName: placed.hideName,
      move: placed.move,
      side: placed.move?.side ?? null,
      dx: placed.move?.dx ?? 0,
      dy: placed.move?.dy ?? 0,
    };
  });
}
