// Install the studio shell only. Game files are saved as they are requested in play.
// Reading game metadata for the hub's cards never opens a game's asset cache.

const SHELL_VERSION = 'v247';
const SHELL_CACHE = 'studio-shell-' + SHELL_VERSION;
const GAME_IDS = ['iron-harbor', 'iron-journey', 'iron-squad', 'muscle-detective', 'dada-survivor', 'color-ants', 'sudoku', 'elevator-50f', 'midnight-school', 'midnight-konbini', 'konbini-3d', 'tokorozawa-drive', 'math-runner', 'zombie-tps', 'side-action', 'abyss-depth-lab', 'zombie-rogue', 'oboro-risshi'];
// ハブから外したゲーム。GAME_IDS からは消えたが、端末に残っているキャッシュを消すためだけに残す。
const RETIRED_GAME_IDS = ['kenshi-proto', 'bot-commander', 'kenshi-next', 'abyss-dive'];

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './common/css/style.css',
  './common/css/game-ui.css',
  './common/js/app.js',
  './common/js/audio.js',
  './common/js/audio-engine.js',
  './common/js/storage.js',
  './common/js/kana-mode.js',
  './common/js/kana-text.js',
  './common/js/kana-dict.js',
  './common/js/kanji-grades.js',
  './common/js/games-registry.js',
  './common/assets/audio/manifest.json',
  './common/assets/icons/icon-180.png',
  './common/assets/icons/icon-192.png',
  './common/assets/icons/icon-512.png',
  './common/assets/icons/apple-touch-icon.png'
];

const scope = new URL('./', self.location.href);
const manifestUrl = (id) => new URL(id + '/sw-assets.js', scope).href;
const gamePrefix = (id) => 'game-' + id + '-';
const gameCacheName = (id, version) => gamePrefix(id) + version;
const entryUrl = (id) => new URL(id + '/js/index.js', scope).href;
const metadata = new Map();
const metadataTasks = new Map();
const bootstraps = new Map();
const metadataMaxAge = 60_000;

function gameFor(url) {
  const path = url.pathname.slice(scope.pathname.length);
  const id = path.split('/')[0];
  return GAME_IDS.includes(id) ? id : null;
}

async function readMetadata(id, response) {
  const text = await response.text();
  const version = /["']?version["']?\s*:\s*['"](v\d+)['"]/.exec(text)?.[1];
  if (!version) return null;
  const result = { version, text, time: Date.now() };
  metadata.set(id, result);
  return result;
}

function getMetadata(id) {
  const known = metadata.get(id);
  if (known && Date.now() - known.time < metadataMaxAge) return Promise.resolve(known);
  if (metadataTasks.has(id)) return metadataTasks.get(id);
  const task = fetch(manifestUrl(id), { cache: 'no-store' })
    .then((res) => res.ok ? readMetadata(id, res) : null)
    .catch(() => null)
    .finally(() => metadataTasks.delete(id));
  metadataTasks.set(id, task);
  return task;
}

async function gameCacheNames(id) {
  const prefix = gamePrefix(id);
  return (await caches.keys()).filter((key) =>
    key.startsWith(prefix) && /^(?:v\d+|runtime)$/.test(key.slice(prefix.length))
  ).reverse();
}

// Run only after a game file was successfully requested. Keep a previous
// played version as well, including the old canonical-URL precache layout.
function bootstrapGameCache(id, info, name) {
  if (bootstraps.has(name)) return bootstraps.get(name);
  const task = (async () => {
    const cache = await caches.open(name);
    if (info) {
      await cache.put(manifestUrl(id), new Response(info.text, {
        headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
      }));
    }
    const names = await gameCacheNames(id);
    const keep = new Set([name, names.find((key) => key !== name)]);
    for (const old of names) {
      if (!keep.has(old)) {
        await caches.delete(old);
        bootstraps.delete(old);
      }
    }
    return cache;
  })().catch((err) => {
    bootstraps.delete(name);
    throw err;
  });
  bootstraps.set(name, task);
  return task;
}

async function saveGameAsset(id, request, response) {
  const info = await getMetadata(id);
  const url = new URL(request.url);
  const tag = url.href.startsWith(entryUrl(id) + '?') ? url.searchParams.get('v') : null;
  // The hub tags game entries with the published version. Honor that during a
  // concurrent update; an unavailable manifest must not overwrite older files.
  const version = /^v\d+$/.test(tag || '') ? tag : info?.version || 'runtime';
  const name = gameCacheName(id, version);
  const cache = await bootstrapGameCache(id, version === info?.version ? info : null, name);
  await cache.put(request, response);
}

async function offline(request, url, id, isMetadata) {
  const bare = new URL(url.href);
  bare.search = '';
  const isEntry = id && bare.href === entryUrl(id);
  if (id) {
    const versions = await gameCacheNames(id);
    // Legacy cache entries were installed at canonical URLs without ?v=.
    // Try exact matches across played versions first, then canonical URLs.
    for (const key of versions) {
      const cache = await caches.open(key);
      if (isMetadata && await cache.match(entryUrl(id), { ignoreSearch: true })) {
        const saved = await cache.match(bare.href);
        if (saved) return saved;
        const version = key.slice(gamePrefix(id).length);
        if (/^v\d+$/.test(version)) {
          // Old installs did not necessarily store sw-assets.js itself.
          return new Response('self.GAME_ASSETS[' + JSON.stringify(id) + '] = ' +
            JSON.stringify({ version }) + ';', {
            headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
          });
        }
      }
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    if (!isMetadata && bare.href !== url.href) {
      for (const key of versions) {
        const cache = await caches.open(key);
        const hit = await cache.match(bare.href);
        if (hit) return hit;
      }
    }
    // The hub's unversioned import fallback can use a previously played entry.
    if (isEntry && !url.search) {
      for (const key of versions) {
        const cache = await caches.open(key);
        const hit = await cache.match(bare.href, { ignoreSearch: true });
        if (hit) return hit;
      }
    }
  } else {
    const shell = await caches.open(SHELL_CACHE);
    const hit = await shell.match(request) || await shell.match(bare.href);
    if (hit) return hit;
  }
  if (request.mode === 'navigate') {
    const shell = await caches.open(SHELL_CACHE);
    const hub = await shell.match(new URL('index.html', scope).href);
    if (hub) return hub;
  }
  return new Response('Network error occurred and no cache available', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    const outcomes = await Promise.allSettled(SHELL_ASSETS.map((path) =>
      cache.add(new Request(new URL(path, scope), { cache: 'reload' }))));
    if (outcomes.some((outcome) => outcome.status === 'rejected')) {
      console.warn('[SW] Some shell resources could not be cached.');
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => {
      const staleShell = key !== SHELL_CACHE &&
        (key.startsWith('studio-shell-') || key.startsWith('mobile-game-studio-'));
      const retired = RETIRED_GAME_IDS.some((id) => key.startsWith(gamePrefix(id)));
      return staleShell || retired ? caches.delete(key) : null;
    }));
    await self.clients.claim();
  })());
});

// Do not handle old hub tabs' refresh-games messages: metadata checks never
// trigger a download of the files listed in an individual game manifest.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const id = gameFor(url);
  const isMetadata = id && url.pathname === new URL(manifestUrl(id)).pathname;
  const revalidate = !url.searchParams.has('v') && request.mode !== 'navigate';
  const fromNetwork = fetch(revalidate ? new Request(request, { cache: 'no-cache' }) : request);
  // Attach cache writes to the event lifetime without delaying the response.
  const handling = fromNetwork.then((response) => {
    let persist = null;
    if (response.status === 200 && !request.headers.has('Range')) {
      const copy = response.clone();
      if (isMetadata) persist = readMetadata(id, copy);
      else if (id) persist = saveGameAsset(id, request, copy);
      else persist = caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
    }
    return { response, persist };
  });
  event.respondWith(handling.then(({ response }) => response).catch(() => offline(request, url, id, isMetadata)));
  event.waitUntil(handling.then(({ persist }) => persist).catch(() => {}));
});
