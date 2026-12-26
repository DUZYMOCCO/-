// 非公開試作: 工房Bの固定カメラで見えている甲殻装甲の「実メッシュ投影」を受け取り、
// 常時の小さい留め点と、押下時だけの実板シルエット輪郭を扱う純粋な表示コントローラ。
// 位置・輪郭・図心は minato-armor-silhouette.js が既存 shellMesh から計算し、ここでは
// その値を CSS 変数と 2D canvas に写すだけ。状態・受領票・回収・装備・音・保存・通信は
// 一切持たない。押しても購入・装着・仮置き・フォーカス移動・再描画は行わない。
//
// import なし・DOM グローバルなし・タイマーは注入した win のみ・乱数なし・外部通信なし。
export const HOTSPOT_FLASH_MS = 600;
export const HOTSPOT_HINT_PX = 8;
export const HOTSPOT_HIT_PX = 44;

// .112 と同じ写像。'car'（車の装甲位置）→ 既存の装甲スロット表示だけを
// 600ms 実板の輪郭で示す。'frame'（枠側）→ 車の留め点だけを短く強調する。
// それ以外は null。返り値は凍結され、状態は持たない。
export function hotspotLink(source) {
  if (source === 'car') {
    return Object.freeze({source: 'car', target: 'armor-slot', solid: true, ms: HOTSPOT_FLASH_MS});
  }
  if (source === 'frame') {
    return Object.freeze({source: 'frame', target: 'armor-hotspot', solid: true, ms: HOTSPOT_FLASH_MS});
  }
  return null;
}

function finitePct(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
}

export function createWorkshopHotspotLink({
  win = null,
  hotspot = null,
  slot = null,
  plate = null,
  project = null,
} = {}) {
  if (!win || typeof win.setTimeout !== 'function') {
    throw new TypeError('win.setTimeout is required');
  }
  let carTimer = 0;
  let slotTimer = 0;
  let active = null;
  let shape = null;
  let plateCanvas = plate;

  function remove(el, name) {
    if (el && el.classList && typeof el.classList.remove === 'function') el.classList.remove(name);
  }

  function add(el, name) {
    if (el && el.classList && typeof el.classList.add === 'function') el.classList.add(name);
  }

  function setVar(el, name, value) {
    if (el && el.style && typeof el.style.setProperty === 'function') el.style.setProperty(name, value);
  }

  function clearTimer(id) {
    if (id && typeof win.clearTimeout === 'function') win.clearTimeout(id);
  }

  function getPlateCanvas() {
    if (!plateCanvas && slot && typeof slot.querySelector === 'function') {
      plateCanvas = slot.querySelector('canvas');
    }
    return plateCanvas;
  }

  // 押下時だけ、実メッシュ由来の輪郭だけを二重線で描く（塗りつぶし・発光なし）。
  // 暗い下線と明るい内線の組み合わせなので、色の見え方だけに頼らない。
  function paintPlate(loops) {
    const canvas = getPlateCanvas();
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const width = Number(canvas.width) || 320;
    const height = Number(canvas.height) || 200;
    if (typeof ctx.clearRect === 'function') ctx.clearRect(0, 0, width, height);
    const list = Array.isArray(loops) ? loops : [];
    if (!list.length) return true;
    if (typeof ctx.beginPath !== 'function' || typeof ctx.stroke !== 'function') return false;
    ctx.beginPath();
    let moved = false;
    for (const loop of list) {
      const points = loop && Array.isArray(loop.points) ? loop.points : [];
      if (!points.length) continue;
      const first = points[0];
      if (typeof ctx.moveTo === 'function') ctx.moveTo(first.xPct / 100 * width, first.yPct / 100 * height);
      for (let i = 1; i < points.length; i += 1) {
        if (typeof ctx.lineTo === 'function') {
          ctx.lineTo(points[i].xPct / 100 * width, points[i].yPct / 100 * height);
        }
      }
      if (typeof ctx.closePath === 'function') ctx.closePath();
      moved = true;
    }
    if (!moved) return true;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0b1012';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = '#ffda9c';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    return true;
  }

  function applyGeometry(geometry) {
    if (!geometry || !geometry.anchor) return false;
    const x = finitePct(geometry.anchor.xPct);
    const y = finitePct(geometry.anchor.yPct);
    if (x === null || y === null) return false;
    shape = geometry;
    setVar(hotspot, '--ws3d-hint-x', `${x.toFixed(4)}%`);
    setVar(hotspot, '--ws3d-hint-y', `${y.toFixed(4)}%`);
    setVar(hotspot, '--ws3d-hit-px', `${HOTSPOT_HIT_PX}px`);
    return true;
  }

  function refresh() {
    if (typeof project === 'function') {
      let next = null;
      try {
        next = project();
      } catch (_) {
        next = null;
      }
      if (next) applyGeometry(next);
    }
    if (active === 'car') paintPlate(shape && shape.loops);
    return Boolean(shape);
  }

  // 双方向キューは同時に両方残さない（新しい押下で直前のキューを消す）。
  function cancel() {
    clearTimer(carTimer);
    clearTimer(slotTimer);
    carTimer = 0;
    slotTimer = 0;
    active = null;
    remove(hotspot, 'is-linked');
    remove(slot, 'is-linked');
    paintPlate([]);
  }

  function flash(source) {
    const link = hotspotLink(source);
    if (!link) return null;
    cancel();
    active = link.source;
    if (link.target === 'armor-slot') {
      // 最新の実メッシュ姿勢で図心と輪郭を取り直し、見えている板だけを実線表示。
      refresh();
      add(slot, 'is-linked');
      slotTimer = win.setTimeout(() => {
        remove(slot, 'is-linked');
        paintPlate([]);
        if (active === 'car') active = null;
        slotTimer = 0;
      }, link.ms);
    } else if (link.target === 'armor-hotspot') {
      // 枠側を押した → 車の同じ位置の留め点だけを短く強める（矩形枠は出さない）。
      add(hotspot, 'is-linked');
      carTimer = win.setTimeout(() => {
        remove(hotspot, 'is-linked');
        if (active === 'frame') active = null;
        carTimer = 0;
      }, link.ms);
    }
    return link;
  }

  function isLinked(source) {
    if (source === 'car') {
      return Boolean(slot && slot.classList && slot.classList.contains('is-linked'));
    }
    if (source === 'frame') {
      return Boolean(hotspot && hotspot.classList && hotspot.classList.contains('is-linked'));
    }
    return false;
  }

  return Object.freeze({
    flash,
    cancel,
    refresh,
    isLinked,
    active: () => active,
    geometry: () => shape,
  });
}
