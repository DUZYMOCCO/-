"""Check shell-only install and a visited Tokorozawa game offline."""
import json
import re
from pathlib import Path


def check(p, url, out, ver):
    p.goto(url + '/qa')
    cold = p.evaluate("""async () => {
      const stale = await caches.open('game-tokorozawa-drive-v16');
      await stale.put('/tokorozawa-drive/js/index.js', new Response("throw Error('stale v16')", { headers: { 'Content-Type': 'text/javascript' } }));
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      while (!navigator.serviceWorker.controller) await new Promise(r => setTimeout(r, 40));
      return await caches.keys();
    }""")
    assert 'game-tokorozawa-drive-v16' in cold, cold
    assert not [key for key in cold if key.startswith('game-') and key != 'game-tokorozawa-drive-v16'], cold
    assert any(key.startswith('studio-shell-v') for key in cold), cold
    expected = re.search(r"gameVersion: '([^']+)'", Path('sw-assets.js').read_text('utf8'))[1]
    engine = re.search(r'engine.js\?v=\d+', Path('js/index.js').read_text('utf8'))[0]
    probe = """async ([ver,engine]) => {
      const prefix = '/tokorozawa-drive/';
      const cache = await caches.open('game-tokorozawa-drive-' + ver);
      const entry = await import(prefix + 'js/index.js?v=' + ver);
      await import(prefix + 'js/shop-streets.js?v=67');
      await import(prefix + 'js/festival-block.js?v=67');
      await import(prefix + 'js/core-terrain-5m.js?v=67');
      await import(prefix + 'js/rural-landscape.js?v=67');
      await import(prefix + 'js/reserved-zones.js?v=67');
      await import(prefix + 'js/railway-grade.js?v=67');
      await import(prefix + 'js/guard-road.js?v=67');
      await import(prefix + 'js/bridge-art.js?v=67');
      const bridgeMaps=await Promise.all(['concrete','steel'].map(async id=>{
        const asset=await fetch(prefix+'assets/textures/rail/bridge_'+id+'.webp?v=33');
        const bmp=await createImageBitmap(await asset.blob());
        const result=[bmp.width,bmp.height];
        bmp.close();
        return result;
      }));
      await import(prefix + 'js/world-scenery.js?v=67');
      await import(prefix + 'js/stream-scan.js?v=67');
      await import(prefix + 'js/yuranosato.js?v=67');
      await import(prefix + 'js/interior-windows.js?v=67');
      await import(prefix + 'js/facade-interior-shader.js?v=67');
      const three = await import(prefix + 'vendor/r188/three.module.min.js');
      const { GAME_VERSION } = await import(prefix + 'js/' + engine);
      const t5 = await (await fetch(prefix + 'assets/map/terrain-5m/index.json?v=2')).json();
      const ruralImages = await Promise.all(['tea','rice','grove','cloud'].map(async name => {
        const asset = await fetch(prefix + 'assets/textures/rural/' + name + '.webp');
        const bitmap = await createImageBitmap(await asset.blob());
        const size = [bitmap.width, bitmap.height];
        bitmap.close();
        return size;
      }));
      const coreBin = await fetch(prefix + 'assets/map/terrain-5m/t-1_-1.bin?v=1');
      const cityRoads = await (await fetch(prefix + 'assets/map/city-roads/index.json?v=31')).json();
      const lazyBin = !(await cache.match(prefix + 'assets/map/terrain-5m/t-5_-4.bin', { ignoreSearch: true }))
        && !(await cache.match(prefix + 'assets/map/terrain-5m/t2_-1.bin', { ignoreSearch: true }));
      return {
        gameVersion: GAME_VERSION,
        revision: three.REVISION,
        init: typeof entry.default.init,
        terrainCells: t5.cells.length,
        coreBinOk: coreBin.ok,
        ruralImages,bridgeMaps,
        cityMajor: cityRoads.major.length,
        lazyBin,
        files: (await cache.keys()).length,
      };
    }"""
    online = p.evaluate(probe, [ver, engine])
    # Drop the page's JS module map so the offline pass really reads Cache Storage.
    p.reload(wait_until='domcontentloaded')
    # The worker saves asynchronously; check requested assets before switching offline.
    p.wait_for_function("""async ver => {
      const c = await caches.open('game-tokorozawa-drive-' + ver);
      return !!await c.match('/tokorozawa-drive/js/index.js?v=' + ver) &&
        !!await c.match('/tokorozawa-drive/assets/textures/rail/bridge_steel.webp?v=33') &&
        !!await c.match('/tokorozawa-drive/assets/map/terrain-5m/t-1_-1.bin?v=1');
    }""", arg=ver, timeout=15000)
    try:
        p.context.set_offline(True)
        result = p.evaluate(probe, [ver, engine])
        badge = p.evaluate("""async () => (await fetch('/tokorozawa-drive/sw-assets.js')).text()""")
        assert expected in badge, badge
        assert result['gameVersion'] == expected, result
        assert online['gameVersion'] == expected, online
    finally:
        p.context.set_offline(False)
    keys = p.evaluate("() => caches.keys()")
    assert result['bridgeMaps']==[[512,512],[512,512]],result
    assert result['ruralImages'] == [[384,384],[1024,512],[1024,1024],[1024,384]], result
    assert result['revision'] == '188' and result['init'] == 'function', result
    assert result['terrainCells'] == 90 and result['coreBinOk'] and result['cityMajor'] > 1000 and result['lazyBin'], result
    assert 'game-tokorozawa-drive-v16' in keys, keys
    assert ('game-tokorozawa-drive-' + ver) in keys, keys
    assert any(key.startswith('studio-shell-v') for key in keys), keys
    assert not [key for key in keys if key.startswith('game-') and
                key not in {'game-tokorozawa-drive-v16', 'game-tokorozawa-drive-' + ver}], keys
    result['coldKeys'] = cold
    result['keys'] = keys
    print(result)
    (out / f'{ver}-cache.json').write_text(json.dumps(result, indent=2), 'utf8')
