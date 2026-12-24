// Isolated map-surface rules for the Muse trial candidate.
// Presentation only: no routes, terrain data, save keys or fast-travel rules live here.

// Only real map pins can be chosen as a trip. The story overlook (風切峠),
// giant and garage are deliberately not map-selectable places.
export const MAP_PIN_TYPES = Object.freeze(['town', 'ruin', 'salvage', 'sea-route']);

export function isMapPinMarker(marker) {
  return Boolean(marker) && MAP_PIN_TYPES.includes(marker.type);
}

// A destination is shown only when the player (or an existing save) really set
// one to a marker that this map can offer. No objective/story fallback is used.
export function mapDestinationId(state, byId) {
  const raw = state?.destination;
  if (typeof raw !== 'string' || !raw) return null;
  const id = raw === 'workshop' ? 'home' : raw;
  return isMapPinMarker(byId?.[id]) ? id : null;
}

export function mapRouteHeading(state, arrival, byId) {
  if (arrival?.name) return '到着：' + arrival.name;
  const id = mapDestinationId(state, byId);
  return id ? '案内中：' + byId[id].name : '行き先：未設定';
}

export const MAP_NO_SELECTION = Object.freeze({
  title: '行き先を選ぶ',
  text: '地図の地点をタップすると、距離と説明が出ます。',
  pinLabel: '地点を選ぶ',
});

// Selection is only a candidate. It never mutates state.destination.
export function mapSelectionState(state, selectedId, byId) {
  const activeId = mapDestinationId(state, byId);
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
    pinLabel: sameAsDestination ? '案内中' : 'ここへ向かう',
    pinDisabled: sameAsDestination,
    sameAsDestination,
  };
}

export function mapFollowState(state, arrival, byId) {
  const activeId = mapDestinationId(state, byId);
  return {
    activeId,
    disabled: !activeId && !arrival,
    text: activeId ? '目的地を解除' : arrival ? '到着表示を消す' : '目的地なし',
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

// Kept for the existing 炉ノ窪 callers/tests; the table above is the source.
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
