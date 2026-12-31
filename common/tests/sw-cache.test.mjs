import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
const home = 'https://example.test/-/';
const id = 'tokorozawa-drive';
const format = (game, version) =>
  "self.GAME_ASSETS['"+game+"'] = {version:'"+version+"',files:['never-prefetch.bin']};";

function harness() {
  const calls = [], handlers = new Map(), storage = new Map(), versions = new Map([[id,'v35']]);
  const absolute = (request) => new URL(request.url || request,home).href;
  let down = false, controller = false, uploadFail = false;
  const network = async (request,options) => {
    const url = absolute(request);
    calls.push({ url, cache: options?.cache || request.cache });
    if (down) throw new TypeError('offline');
    const game = new URL(url).pathname.split('/')[2];
    if (url.endsWith('/sw-assets.js')) return new Response(format(game,versions.get(game) || 'v5'));
    if (url.endsWith('/missing.bin')) return new Response('missing',{status:404});
    return new Response(url);
  };
  const caches = {
    keys: async () => [...storage.keys()],
    delete: async (key) => storage.delete(key),
    async open(name) {
      if (!storage.has(name)) storage.set(name,new Map());
      const cache = storage.get(name);
      return {
        keys: async () => [...cache.keys()].map(url=>new Request(url)),
        async add(request) { await this.put(request,await network(request)); },
        async put(request,response) {
          if(uploadFail) throw new Error('quota');
          cache.set(absolute(request),response.clone());
        },
        async match(request,{ignoreSearch=false}={}) {
          const url = absolute(request);
          if (!ignoreSearch) return cache.get(url)?.clone();
          for (const [key, response] of cache) if (key.split('?')[0]===url.split('?')[0]) return response.clone();
        },
      };
    },
  };
  const self = {
    addEventListener: (type,fn) => handlers.set(type,fn),
    location:{href:home+'sw.js',origin:new URL(home).origin},
    skipWaiting: async () => {},
    clients:{claim: async () => { controller = true; }},
  };
  function loadWorker() {
    handlers.clear();
    runInNewContext(source,{ URL, Request, Response, Date, console, caches, self,fetch:network });
  }
  loadWorker();
  async function dispatch(type,request) {
    const waits = [];
    let response;
    handlers.get(type)?.({
      request,
      waitUntil: (promise)=>waits.push(promise),
      respondWith: (promise)=>{response=promise;},
      data:{type:'refresh-games'},
    });
    const result = await response;
    await Promise.all(waits);
    return result;
  }
  return { calls, storage, versions, caches, dispatch, loadWorker,
    fetch:(path)=>dispatch('fetch',new Request(new URL(path,home))),
    install:async()=>{await dispatch('install');await dispatch('activate');assert.equal(controller,true);},
    down:()=>{down=true;}, up:()=>{down=false;},
    quota:()=>{uploadFail=true;},
  };
}

test('cold shell and all badge queries do not fetch or cache any game assets',async()=>{
  const h=harness();
  await h.install();
  const shell=await h.caches.keys();
  assert.deepEqual(shell,['studio-shell-v246']);
  assert.ok(h.calls.every(({url})=>/^https:\/\/example.test\/-\/(?:$|index.html|manifest.json|common\/)/.test(url)));
  assert.ok(h.calls.every(({url})=>!url.endsWith('.wav')));
  h.calls.length=0;
  for(const game of [id,'sudoku','iron-harbor','dada-survivor','iron-journey']) {
    const response=await h.fetch(game+'/sw-assets.js');
    assert.equal(response.status,200);
  }
  await h.dispatch('message');
  assert.equal(h.calls.length,5);
  assert.ok(h.calls.every(({url})=>url.endsWith('/sw-assets.js')));
  assert.deepEqual(await h.caches.keys(),shell);
});

test('warming one game caches only the used modules; offline reopens them after worker restart',async()=>{
  const h=harness();
  await h.install();
  await h.fetch(id+'/sw-assets.js');
  h.calls.length=0;
  const names=['js/index.js?v=v35','js/core.js?v=68','assets/pad.bin'];
  for(const file of names) await h.fetch(id+'/'+file);
  assert.equal(h.calls.length,names.length);
  assert.deepEqual(await h.caches.keys(),['studio-shell-v246','game-'+id+'-v35']);
  const cache=h.storage.get('game-'+id+'-v35');
  assert.deepEqual([...cache.keys()].sort(),['sw-assets.js',...names].map(p=>home+id+'/'+p).sort());
  h.loadWorker();h.down();
  assert.equal((await h.fetch('index.html')).status,200);
  assert.match(await (await h.fetch(id+'/sw-assets.js')).text(),/v35/);
  for(const file of names) assert.equal(await (await h.fetch(id+'/'+file)).text(),home+id+'/'+file);
  assert.equal((await h.fetch(id+'/assets/unvisited.bin')).status,503);
  assert.equal((await h.fetch('iron-harbor/js/index.js')).status,503);
});

test('migration preserves a played previous build and metadata-only updates do not touch caches',async()=>{
  const h=harness();
  await (await h.caches.open('studio-shell-v245')).put(home+'index.html',new Response('old hub'));
  await (await h.caches.open('game-'+id+'-v34')).put(home+id+'/js/index.js',new Response('legacy module'));
  await (await h.caches.open('game-sudoku-v9')).put(home+'sudoku/js/index.js?v=v9',new Response('sudoku module'));
  await (await h.caches.open('game-abyss-dive-v3')).put(home+'abyss-dive/js/index.js',new Response('retired'));
  await h.install();
  assert.ok(!(await h.caches.keys()).includes('studio-shell-v245'));
  assert.ok(!(await h.caches.keys()).includes('game-abyss-dive-v3'));
  assert.ok((await h.caches.keys()).includes('game-'+id+'-v34'));
  h.down();
  assert.match(await (await h.fetch(id+'/sw-assets.js')).text(),/v34/);
  assert.equal(await (await h.fetch(id+'/js/index.js?v=v34')).text(),'legacy module');
  h.up();
  await h.fetch(id+'/sw-assets.js');
  assert.ok(!(await h.caches.keys()).includes('game-'+id+'-v35'));
  await h.fetch(id+'/js/index.js?v=v35');
  h.versions.set(id,'v36');
  await h.fetch(id+'/sw-assets.js');
  assert.ok(!(await h.caches.keys()).includes('game-'+id+'-v36'));
  h.down();
  assert.match(await (await h.fetch(id+'/sw-assets.js')).text(),/v35/);
  h.up();
  await h.fetch(id+'/js/index.js?v=v36');
  assert.ok(!(await h.caches.keys()).includes('game-'+id+'-v34'));
  assert.ok((await h.caches.keys()).includes('game-'+id+'-v35'));
  assert.ok((await h.caches.keys()).includes('game-sudoku-v9'));
  h.down();
  assert.match(await (await h.fetch(id+'/sw-assets.js')).text(),/v36/);
  assert.equal(await (await h.fetch(id+'/js/index.js?v=v36')).text(),home+id+'/js/index.js?v=v36');
  assert.equal(await (await h.fetch(id+'/js/index.js?v=v35')).text(),home+id+'/js/index.js?v=v35');
});

test('quota failure cannot delay or fail the online asset response',async()=>{
  const h=harness();
  await h.install();
  h.quota();
  assert.equal((await h.fetch(id+'/js/index.js?v=v35')).status,200);
  assert.equal((await h.fetch(id+'/assets/missing.bin')).status,404);
});

test('direct game visits coalesce their own manifest lookup without probing other games',async()=>{
  const h=harness();
  await h.install();
  h.calls.length=0;
  await Promise.all(['js/index.js','js/core.js?v=68','assets/pad.bin'].map(p=>h.fetch(id+'/'+p)));
  assert.equal(h.calls.filter(({url})=>url===home+id+'/sw-assets.js').length,1);
  assert.ok(h.calls.every(({url})=>url.startsWith(home+id+'/')));
  h.down();
  assert.equal((await h.fetch(id+'/js/core.js?v=68')).status,200);
  assert.equal((await h.fetch(id+'/js/index.js')).status,200);
});
