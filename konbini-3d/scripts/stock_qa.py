"""Visual QA for shelf stock depletion and restocking (v4.15.0). Run from konbini-3d/."""
import json, threading
from pathlib import Path
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from preview import Preview

out = Path('docs/review/stock')
out.mkdir(parents=True, exist_ok=True)


def run():
    srv = ThreadingHTTPServer(('127.0.0.1', 0), Preview)
    port = srv.server_address[1]
    url = f'http://127.0.0.1:{port}/konbini-3d/preview.html'
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    errors = []
    report = {}
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chromium', args=['--ignore-gpu-blocklist'])
            page = browser.new_page(viewport={'width': 960, 'height': 540})
            page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
            page.on('response', lambda r: errors.append(f'http {r.status}: {r.url}') if r.status >= 400 else None)
            page.on('console', lambda m: errors.append(f'console: {m.text[:350]}') if m.type == 'error' else None)

            page.goto(url)
            page.set_default_timeout(30000)
            page.locator('#k3-start-btn').click()
            page.evaluate("""async () => {
              window.ui = (await import('./js/index.js')).default;
              window.g = ui.game; window.v = ui.view; window.t = v.store.miharaTown;
            }""")
            page.wait_for_function('t.isReady()')
            page.evaluate("""() => {
              cancelAnimationFrame(ui.rafId);
              window.frame = (ms = 40) => { ui.loop(ui.lastTime + ms); cancelAnimationFrame(ui.rafId); };
              g.spawnTimer = 999; g.nuisanceTimer = 999;
              g.getShelf('gondola_left').stock = 2;
              g.getShelf('gondola_right').stock = 0;
              g.getShelf('drink_cooler').stock = 3;
              g.getShelf('bento_case').stock = 1;
              g.player.x = 0.0; g.player.z = 3.8; g.player.yaw = Math.PI; g.player.pitch = -0.06;
              frame();
            }""")
            page.wait_for_timeout(120)
            page.screenshot(path=out / '01_depleted_shelves.png')
            report['depleted'] = page.evaluate("""() => ({
              shelves: g.shelves.map(s => [s.id, s.stock, s.maxStock]),
              calls: v.renderer.info.render.calls,
              tris: v.renderer.info.render.triangles,
              supplyVisible: Boolean(v.scene.getObjectByName('restock_supply_stack')),
              markers: Array.from(document.querySelectorAll('.k3-marker')).map(el => el.textContent),
            })""")

            # 2. Supply box stack at left-back staff door
            page.evaluate("""() => {
              g.player.x = -4.25; g.player.z = -3.95; g.player.yaw = -Math.PI * 0.5; g.player.pitch = -0.22;
              frame();
            }""")
            page.wait_for_timeout(100)
            page.screenshot(path=out / '02_supply_box.png')
            report['supplyBox'] = page.evaluate("""() => ({
              hint: g.getContextHint(),
              ctxText: document.getElementById('k3-ctx-btn').textContent,
              ctxDisabled: document.getElementById('k3-ctx-btn').disabled,
            })""")
            assert report['supplyBox']['hint']['action'] == 'pickup_box'

            # 3. Pick up box and walk to depleted gondola_left
            page.evaluate("""() => {
              g.interact();
              g.player.x = -0.35; g.player.z = 1.2; g.player.yaw = -Math.PI * 0.5; g.player.pitch = -0.08;
              frame();
            }""")
            page.wait_for_timeout(100)
            page.screenshot(path=out / '03_carrying_box.png')
            report['carrying'] = page.evaluate("""() => ({
              carryingBox: g.player.carryingBox,
              fpBoxVisible: Boolean(v.carryBoxPivot && v.carryBoxPivot.visible),
              hint: g.getContextHint(),
              ctxText: document.getElementById('k3-ctx-btn').textContent,
            })""")
            assert report['carrying']['carryingBox'] is True
            assert report['carrying']['fpBoxVisible'] is True
            assert report['carrying']['hint']['action'] == 'restock'

            # 4. Restock shelf and inspect full products + burst
            page.evaluate("""() => {
              g.interact();
              frame(30);
            }""")
            page.wait_for_timeout(80)
            page.screenshot(path=out / '04_restocked_full.png')
            report['restocked'] = page.evaluate("""() => ({
              carryingBox: g.player.carryingBox,
              restockedCount: g.restockedCount,
              sales: g.sales,
              shelfStock: g.getShelf('gondola_left').stock,
              notice: document.getElementById('k3-notice').textContent,
            })""")
            assert report['restocked']['shelfStock'] == 8
            assert report['restocked']['carryingBox'] is False

            # 5. Phone portrait layout check
            page.set_viewport_size({'width': 390, 'height': 844})
            page.evaluate("""() => {
              g.getShelf('gondola_left').stock = 1;
              g.player.carryingBox = true;
              g.player.x = -0.35; g.player.z = 1.2; g.player.yaw = -Math.PI * 0.5; g.player.pitch = -0.08;
              ui.handleResize();
              frame();
            }""")
            page.wait_for_timeout(120)
            page.screenshot(path=out / '05_phone_layout.png')

            browser.close()
    finally:
        srv.shutdown()

    report['errors'] = errors
    (out / 'qa.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), 'utf8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    assert not errors, f'Browser errors detected: {errors}'


if __name__ == '__main__':
    run()
