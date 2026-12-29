"""Verify unmodified root SW and cold offline module graph for tokorozawa-drive."""
import json


def check(p, url, out, ver):
    p.goto(url + '/qa')
    keys = p.evaluate("""async () => {
      const stale = await caches.open('game-tokorozawa-drive-v9');
      await stale.put('/tokorozawa-drive/js/index.js', new Response("throw Error('stale v9')", { headers: { 'Content-Type': 'text/javascript' } }));
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 40));
      return await caches.keys();
    }""")
    p.context.set_offline(True)
    result = p.evaluate("""async ver => {
      const prefix = '/tokorozawa-drive/';
      const cache = await caches.open('game-tokorozawa-drive-' + ver);
      const entry = await import(prefix + 'js/index.js');
      await import(prefix + 'js/festival-block.js?v=40');
      await import(prefix + 'js/core-terrain-5m.js?v=40');
      await import(prefix + 'js/rural-landscape.js?v=43');
      await import(prefix + 'js/reserved-zones.js?v=43');
      await import(prefix + 'js/railway-grade.js?v=42');
      await import(prefix + 'js/world-scenery.js?v=43');
      const three = await import(prefix + 'vendor/r188/three.module.min.js');
      const { GAME_VERSION } = await import(prefix + 'js/engine.js?v=43');
      const t5 = await (await fetch(prefix + 'assets/map/terrain-5m/index.json?v=1')).json();
      const ruralImages = await Promise.all(['tea','rice','grove','cloud'].map(async name => {
        const asset = await fetch(prefix + 'assets/textures/rural/' + name + '.webp');
        const bitmap = await createImageBitmap(await asset.blob());
        const size = [bitmap.width, bitmap.height];
        bitmap.close();
        return size;
      }));
      const coreBin = await fetch(prefix + 'assets/map/terrain-5m/t-1_-1.bin?v=1');
      const cityRoads = await (await fetch(prefix + 'assets/map/city-roads/index.json?v=31')).json();
      const lazyBin = !(await cache.match(prefix + 'assets/map/terrain-5m/t-5_-4.bin', { ignoreSearch: true }));
      return {
        gameVersion: GAME_VERSION,
        revision: three.REVISION,
        init: typeof entry.default.init,
        terrainCells: t5.cells.length,
        coreBinOk: coreBin.ok,
        ruralImages,
        cityMajor: cityRoads.major.length,
        lazyBin,
        files: (await cache.keys()).length,
      };
    }""", ver)
    assert result['gameVersion'] == '1.9.0', result
    assert result['ruralImages'] == [[384,384],[1024,512],[1024,1024],[1024,384]], result
    assert result['revision'] == '188' and result['init'] == 'function', result
    assert result['terrainCells'] == 16 and result['coreBinOk'] and result['cityMajor'] > 1000 and result['lazyBin'], result
    assert 'game-tokorozawa-drive-v9' not in keys, keys
    assert ('game-tokorozawa-drive-' + ver) in keys, keys
    assert 'studio-shell-v245' in keys, keys
    result['keys'] = keys
    print(result)
    (out / f'{ver}-cache.json').write_text(json.dumps(result, indent=2), 'utf8')
