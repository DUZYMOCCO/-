"""Verify unmodified root SW and cold offline module graph for tokorozawa-drive."""
import json


def check(p, url, out, ver):
    p.goto(url + '/qa')
    keys = p.evaluate("""async () => {
      const stale = await caches.open('game-tokorozawa-drive-v16');
      await stale.put('/tokorozawa-drive/js/index.js', new Response("throw Error('stale v16')", { headers: { 'Content-Type': 'text/javascript' } }));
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
      const { GAME_VERSION } = await import(prefix + 'js/engine.js?v=67');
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
    }""", ver)
    assert result['gameVersion'] == '1.15.0', result
    assert result['bridgeMaps']==[[512,512],[512,512]],result
    assert result['ruralImages'] == [[384,384],[1024,512],[1024,1024],[1024,384]], result
    assert result['revision'] == '188' and result['init'] == 'function', result
    assert result['terrainCells'] == 90 and result['coreBinOk'] and result['cityMajor'] > 1000 and result['lazyBin'], result
    assert 'game-tokorozawa-drive-v16' not in keys, keys
    assert ('game-tokorozawa-drive-' + ver) in keys, keys
    assert any(key.startswith('studio-shell-v') for key in keys), keys
    result['keys'] = keys
    print(result)
    (out / f'{ver}-cache.json').write_text(json.dumps(result, indent=2), 'utf8')
