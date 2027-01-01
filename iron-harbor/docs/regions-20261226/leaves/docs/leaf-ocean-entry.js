// 赤い楓と黄金イチョウの非公開・独立試作を、同じローカル試遊入口から選び往復する。
// 既存の 2 入口（maple-leaf-ocean.html / ginkgo-leaf-ocean.html）とその美術・車操作・
// 葉の舞い上がりは変更せず、この入口は「いま選ばれている 1 色」だけを iframe で読み込む。
// 別の色へ移る時は、前の iframe の host を dispose して DOM から外してから次の iframe を作る。
// 2 色を同一シーン・同一文書へ同時にロードしない。
export const LEAF_OCEAN_ROUTES = Object.freeze({
  maple: Object.freeze({
    key: 'maple', label: '朱の落ち葉の海', title: '朱の落ち葉の海',
    src: 'maple-leaf-ocean.html',
  }),
  ginkgo: Object.freeze({
    key: 'ginkgo', label: '黄金の落ち葉の海', title: '黄金の落ち葉の海',
    src: 'ginkgo-leaf-ocean.html',
  }),
});
export const LEAF_OCEAN_ORDER = Object.freeze(['maple', 'ginkgo']);
export const LEAF_OCEAN_DEFAULT = 'maple';

export function leafOceanRoute(key) {
  const route = LEAF_OCEAN_ROUTES[String(key || '')];
  if (!route) throw new Error('未知の落ち葉の海です: ' + key);
  return route;
}

export function leafOceanInitialKey(search = '') {
  const params = new URLSearchParams(search || '');
  const key = params.get('leaf');
  return key && Object.prototype.hasOwnProperty.call(LEAF_OCEAN_ROUTES, key) ? key : LEAF_OCEAN_DEFAULT;
}

// 既存の入口が持つ ?baseline=1（同じ視点の旧版）だけを引き継ぐ。?leaf= は入口側の選択なので渡さない。
export function leafOceanFrameSrc(key, search = '') {
  const route = leafOceanRoute(key);
  const params = new URLSearchParams(search || '');
  const query=new URLSearchParams();
  if(params.get('v')==='20270101.07')query.set('v','20270101.07');
  if(params.get('baseline')==='1')query.set('baseline','1');
  if(key==='ginkgo'&&params.get('gold-route')==='1')query.set('wide','1');
  if(key==='maple'&&params.get('maple-route')==='1')query.set('wide','1');
  const armor=params.get('leaf-armor');
  if(armor==='shell'||armor==='patch')query.set('leaf-armor',armor);
  return query.size?route.src+'?'+query.toString():route.src;
}

export function createLeafOceanSwitcher(options = {}) {
  const doc = options.document ?? globalThis.document;
  const mount = options.mount ?? doc?.getElementById?.('leaf-ocean-stage');
  if (!mount || typeof mount.appendChild !== 'function') {
    throw new TypeError('落ち葉の海の表示先（mount）が必要です');
  }
  const buttons = options.buttons ?? {};
  const history = options.history ?? globalThis.history ?? null;
  const location = options.location ?? globalThis.location ?? null;
  const searchOf = () => options.search ?? location?.search ?? '';

  const createFrame = options.createFrame ?? ((route, src) => {
    if (!doc || typeof doc.createElement !== 'function') throw new TypeError('document.createElement が必要です');
    const frame = doc.createElement('iframe');
    frame.className = 'leaf-ocean-frame';
    frame.setAttribute('title', route.title);
    frame.setAttribute('data-leaf-route', route.key);
    frame.src = src;
    if (typeof frame.addEventListener === 'function') {
      frame.addEventListener('load', () => {
        try { frame.contentWindow?.focus?.(); } catch {}
      }, {once: true});
    }
    return frame;
  });

  // 旧ルートの資源を明示的に手放す（既存 host の dispose を呼ぶだけ。ページの機能は変えない）。
  const disposeFrame = options.disposeFrame ?? (frame => {
    try {
      const host = frame?.contentWindow?.__leafOceanHost;
      if (host && typeof host.dispose === 'function') host.dispose();
    } catch {}
  });

  let activeKey = null;
  let activeFrame = null;

  function setButtonState(key) {
    for (const k of LEAF_OCEAN_ORDER) {
      const button = buttons[k];
      if (!button) continue;
      const on = k === key;
      button.setAttribute?.('aria-pressed', on ? 'true' : 'false');
      button.classList?.toggle?.('is-active', on);
    }
  }

  function writeHistory(key) {
    if (!history || typeof history.replaceState !== 'function' || !location) return;
    try {
      const url = new URL(location.href || 'http://localhost/');
      url.searchParams.set('leaf', key);
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch {}
  }

  function detach(frame) {
    try {
      disposeFrame(frame);
    } finally {
      if (frame?.parentNode && typeof frame.parentNode.removeChild === 'function') {
        frame.parentNode.removeChild(frame);
      } else if (typeof frame?.remove === 'function') {
        frame.remove();
      }
    }
  }

  function choose(key, remember) {
    const route = leafOceanRoute(key);
    if (activeKey === route.key && activeFrame) return activeFrame;
    // 1) 先に前の色を片付けて DOM から外す。
    if (activeFrame) {
      const previous = activeFrame;
      activeFrame = null;
      activeKey = null;
      detach(previous);
    }
    // 2) そのあとで、次の 1 つだけを読み込む。
    const src = leafOceanFrameSrc(route.key, searchOf());
    const frame = createFrame(route, src);
    if (!frame) throw new TypeError('フレームを作成できませんでした');
    if (!frame.src) frame.src = src;
    if (typeof frame.setAttribute === 'function') {
      frame.setAttribute('data-leaf-route', route.key);
      if (!frame.getAttribute?.('title')) frame.setAttribute('title', route.title);
    }
    mount.appendChild(frame);
    activeFrame = frame;
    activeKey = route.key;
    setButtonState(route.key);
    if (remember) writeHistory(route.key);
    return frame;
  }

  const initialKey = options.initialKey ?? leafOceanInitialKey(searchOf());
  choose(initialKey, false);

  for (const k of LEAF_OCEAN_ORDER) {
    const button = buttons[k];
    if (!button || typeof button.addEventListener !== 'function') continue;
    button.addEventListener('click', () => {
      if (activeKey === k) return;
      choose(k, true);
    });
  }

  return {
    get activeKey() { return activeKey; },
    get activeFrame() { return activeFrame; },
    select(key) { return choose(key, true); },
    frameSrc(key) { return leafOceanFrameSrc(key, searchOf()); },
  };
}
