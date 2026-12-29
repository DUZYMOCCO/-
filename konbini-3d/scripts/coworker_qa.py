"""Visual QA for coworker AI clerks (v4.16.0 / v37). Run from konbini-3d/."""
import json, threading
from pathlib import Path
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from preview import Preview

out = Path('docs/review/coworker')
out.mkdir(parents=True, exist_ok=True)


def run():
    srv = ThreadingHTTPServer(('127.0.0.1', 0), Preview)
    port = srv.server_address[1]
    url = f'http://127.0.0.1:{port}/konbini-3d/preview.html'
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    errors = []
    report = {}
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel='chromium', args=['--ignore-gpu-blocklist'])
            page = browser.new_page(viewport={'width': 960, 'height': 540})
            page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
            page.on('response', lambda r: errors.append(f'http {r.status}: {r.url}') if r.status >= 400 else None)
            page.on('console', lambda m: errors.append(f'console: {m.text[:350]} @ {m.location.get("url","")}') if m.type == 'error' else None)

            page.goto(url)
            page.set_default_timeout(30000)
            page.wait_for_selector('#k3-coworker-btn')
            page.wait_for_timeout(150)

            # 1. Title coworker selector button
            page.screenshot(path=out / '01_title_coworker.png')
            report['titleBtn'] = page.locator('#k3-coworker-btn').text_content()

            page.locator('#k3-start-btn').click()
            page.evaluate("""async () => {
              window.ui = (await import('./js/index.js')).default;
              window.g = ui.game; window.v = ui.view; window.t = v.store.miharaTown;
            }""")
            page.wait_for_function('t.isReady()')
            page.evaluate("""() => {
              cancelAnimationFrame(ui.rafId);
              window.frame = (ms = 40) => { ui.loop(ui.lastTime + ms); cancelAnimationFrame(ui.rafId); };
            }""")

            # 2. Minami (cashier: female, ponytail, metal bat, behind register)
            page.evaluate("""() => {
              g.setCoworker('minami');
              g.start(false);
              g.spawnTimer = 999; g.nuisanceTimer = 999;
              g.player.x = -2.2; g.player.z = -1.6; g.player.yaw = -Math.PI * 0.72; g.player.pitch = -0.08;
              g.aiClerk.x = -3.75; g.aiClerk.z = -3.75; g.aiClerk.yaw = 0.9;
              frame();
            }""")
            page.wait_for_timeout(120)
            page.screenshot(path=out / '02_minami_register.png')
            report['minami'] = page.evaluate("""() => ({
              id: g.aiClerk.coworkerId, name: g.aiClerk.name, weapon: g.aiClerk.weapon,
              markers: Array.from(document.querySelectorAll('.k3-marker')).map(e => e.textContent),
            })""")

            # 2b. Minami swinging metal bat horizontally at indoor nuisance
            page.evaluate("""() => {
              g.setCoworker('minami');
              g.start(false);
              g.spawnTimer = 999; g.nuisanceTimer = 999;
              const n = g.spawnNuisance('smoker');
              n.x = 0.0; n.z = 0.7; n.state = 'acting';
              g.aiClerk.x = -0.2; g.aiClerk.z = 1.95; g.aiClerk.yaw = Math.PI - 0.16;
              g.aiClerk.state = 'chase_nuisance';
              g.aiClerk.swingTimer = 0.18;
              g.player.x = 1.65; g.player.z = 2.6; g.player.yaw = -Math.PI * 0.74; g.player.pitch = -0.06;
              frame();
            }""")
            page.wait_for_timeout(120)
            page.screenshot(path=out / '06_minami_bat_swing.png')
            report['minamiBatSwing'] = page.evaluate("""() => ({
              weapon: g.aiClerk.weapon, state: g.aiClerk.state, swingTimer: g.aiClerk.swingTimer,
              markers: Array.from(document.querySelectorAll('.k3-marker')).map(e => e.textContent),
            })""")

            # 3. Genta (bouncer: pompadour, red headband, hammer, chasing nuisance)
            page.evaluate("""() => {
              g.setCoworker('genta');
              g.start(false);
              g.spawnTimer = 999; g.nuisanceTimer = 999;
              const n = g.spawnNuisance('smoker');
              n.x = 0.2; n.z = 0.6; n.state = 'acting';
              g.aiClerk.x = 0.0; g.aiClerk.z = 2.6; g.aiClerk.yaw = Math.PI;
              g.player.x = -0.4; g.player.z = 4.2; g.player.yaw = Math.PI - 0.12; g.player.pitch = -0.06;
              frame();
            }""")
            page.wait_for_timeout(120)
            page.screenshot(path=out / '03_genta_bouncer.png')
            report['genta'] = page.evaluate("""() => ({
              id: g.aiClerk.coworkerId, state: g.aiClerk.state, hasHammer: g.aiClerk.hasHammer,
              markers: Array.from(document.querySelectorAll('.k3-marker')).map(e => e.textContent),
            })""")

            # 4. Haruka (restocker: bob, carrying box toward depleted shelf)
            page.evaluate("""() => {
              g.setCoworker('haruka');
              g.start(false);
              g.spawnTimer = 999; g.nuisanceTimer = 999;
              g.getShelf('gondola_right').stock = 3;
              g.aiClerk.carryingBox = true;
              g.aiClerk.restockShelfId = 'gondola_right';
              g.aiClerk.state = 'to_restock';
              g.aiClerk.x = 0.15; g.aiClerk.z = -0.35; g.aiClerk.yaw = 0.1;
              g.player.x = 0.0; g.player.z = 2.8; g.player.yaw = Math.PI; g.player.pitch = -0.06;
              frame();
            }""")
            page.wait_for_timeout(120)
            page.screenshot(path=out / '04_haruka_restock.png')
            report['haruka'] = page.evaluate("""() => ({
              id: g.aiClerk.coworkerId, state: g.aiClerk.state, carryingBox: g.aiClerk.carryingBox,
              markers: Array.from(document.querySelectorAll('.k3-marker')).map(e => e.textContent),
            })""")

            # 5. Phone portrait layout check on title screen
            page.set_viewport_size({'width': 390, 'height': 844})
            page.evaluate("""() => {
              ui.handleResize();
              ui.returnToTitle();
              ui.game.cycleCoworker();
              ui.updateTitleMeta();
            }""")
            page.wait_for_timeout(150)
            page.screenshot(path=out / '05_phone_layout.png')
            report['phoneTitleBtn'] = page.locator('#k3-coworker-btn').text_content()

            browser.close()
    finally:
        srv.shutdown()

    report['errors'] = errors
    (out / 'qa.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), 'utf8')
    print(json.dumps(report, ensure_ascii=False, indent=2))
    assert not errors, f'Browser errors detected: {errors}'


if __name__ == '__main__':
    run()
