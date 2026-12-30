"""Real-browser Playwright Chromium QA for tokorozawa-drive v1.9.0 wide-area scenery:
1. Outer arterial festival corridor (w=15m wide highway with gates, banners, waving crowd)
2. Outer rural tea+paddy valley (new valley with sky-reflecting paddies & rotating windmill)
3. Outer Sayama forest hillside corridor (no water RT, groves + tea hedges + wildflowers + farmhouses)
4. 所沢温泉 湯楽の里 (2079.7, 598.3) reserved zone verification (ZERO active festival/rural!)
5. Shimotomi flagship regression check (Astra's original template untouched!)
Run from D:\\Konbini_Astra_430\\tokorozawa-drive:
  python -B -X utf8 scripts/world_scenery_qa.py
"""
import functools
import http.server
import json
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parents[1] / 'docs' / 'review' / 'world-scenery'
OUT.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}'


def main():
    srv, url = start_server()
    page_errors = []
    console_errors = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(
                headless=True,
                args=[
                    '--use-gl=angle',
                    '--use-angle=swiftshader',
                    '--enable-unsafe-swiftshader',
                    '--ignore-gpu-blocklist',
                ],
            )
            page = browser.new_page(viewport={'width': 1280, 'height': 720})
            page.set_default_timeout(90000)
            page.on('pageerror', lambda e: page_errors.append(str(e)))
            page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)

            page.goto(url + '/tokorozawa-drive/assets/CREDITS.md', wait_until='domcontentloaded')
            page.set_content('<!doctype html><body style="margin:0;overflow:hidden"><canvas id="c" style="width:100vw;height:100vh;display:block"></canvas></body>')

            boot = page.evaluate("""async () => {
                const [{ Konbini3DView }, { KonbiniActionGame }, sites] = await Promise.all([
                    import('/tokorozawa-drive/js/scene-controller.js?v=45'),
                    import('/tokorozawa-drive/js/engine.js?v=45'),
                    import('/tokorozawa-drive/js/world-scenery-sites.js?v=45'),
                ]);
                const g = new KonbiniActionGame();
                g.startSpectate(false);
                g.setTimeOfDay('noon');
                g.setTravelMode('drive');
                const v = new Konbini3DView(document.getElementById('c'));
                v.resize(innerWidth, innerHeight);
                g.getGroundY = (x, z) => v.store.getGroundY(x, z);
                const t = v.store.miharaTown;
                window.__g = g; window.__v = v; window.__t = t; window.__sites = sites;
                window.__tick = () => new Promise(r => {
                    let done = false;
                    const fin = () => { if (!done) { done = true; r(); } };
                    requestAnimationFrame(fin);
                    setTimeout(fin, 40);
                });
                for (let i = 0; i < 360 && (!t.isReady() || !t.isOuterReady() || !t.getCityRoads()?.isReady() || !t.getTerrain5m()?.getStats?.().coreLoaded); i++) {
                    v.render(g, 0.016);
                    await window.__tick();
                }
                return {
                    stats: v.worldScenery.getStats(),
                    festCount: sites.ARTERIAL_FESTIVAL_SITES.length,
                    ruralCount: sites.RURAL_SCENERY_SITES.length,
                };
            }""")
            print('BOOT:', json.dumps(boot, ensure_ascii=False), flush=True)
            result = {'boot': boot}

            def shoot_site(file_name, js_setup, frames=8, need_cell=None):
                wait_cell_js = (
                    f"for (let i = 0; i < 90 && !t.getTerrain5m()?.getStats?.().resident?.includes('{need_cell}'); i++) {{ t.update(0.016, 0, g.player); await window.__tick(); }}"
                    if need_cell else ""
                )
                info = page.evaluate(f"""async () => {{
                    const g = window.__g, v = window.__v, t = window.__t, sites = window.__sites;
                    {js_setup}
                    {wait_cell_js}
                    for (let i = 0; i < {frames}; i++) {{
                        t.update(0.016, 0, g.player);
                        g.step(0.016);
                        v.render(g, 0.016);
                        if (i % 4 === 0) await window.__tick();
                    }}
                    await new Promise(r => setTimeout(r, 700));
                    t.update(0.016, 0, g.player);
                    v.render(g, 0.016);
                    await window.__tick();
                    return {{
                        ws: v.worldScenery.getStats(),
                        t5Count: t.getTerrain5m().getStats().cellCount,
                        t5HasNeed: {f"t.getTerrain5m().getStats().resident.includes('{need_cell}')" if need_cell else "true"},
                        calls: v.renderer.info.render.calls,
                        tris: v.renderer.info.render.triangles,
                    }};
                }}""")
                page.screenshot(path=OUT / file_name, scale='css')
                print(f'SHOT {file_name}:', json.dumps(info, ensure_ascii=False), flush=True)
                result[file_name] = info

            # 1. 5km arterial festival corridor on REAL 5m DEM (fest_01: cell 1_1)
            shoot_site(
                '01_outer_festival_arterial.png',
                """
                g.setTimeOfDay('noon');
                const f = sites.ARTERIAL_FESTIVAL_SITES[1];
                const sx = f.x - Math.sin(f.yaw) * 48, sz = f.z - Math.cos(f.yaw) * 48;
                g.teleportDrive(sx, sz, f.yaw);
                """,
                frames=10,
                need_cell='1_1',
            )

            # 2. 5km tea+paddy valley on REAL 5m DEM (rural_05: cell 0_2, windmill!)
            shoot_site(
                '02_outer_rural_valley.png',
                """
                g.setTimeOfDay('evening');
                const r = sites.RURAL_SCENERY_SITES.find(x => x.id === 'rural_05') || sites.RURAL_SCENERY_SITES.find(x => x.mode === 'tea+paddy');
                const sx = r.x - Math.sin(r.yaw) * (r.first * -0.78);
                const sz = r.z - Math.cos(r.yaw) * (r.first * -0.78);
                g.teleportDrive(sx, sz, r.yaw);
                """,
                frames=10,
                need_cell='0_2',
            )

            # 3. 5km Sayama forest hillside corridor on REAL 5m DEM (no water RT)
            shoot_site(
                '03_outer_forest_hill.png',
                """
                g.setTimeOfDay('noon');
                const fo = sites.RURAL_SCENERY_SITES.find(x => x.mode === 'forest' && Math.hypot(x.x, x.z) < 4800);
                const sx = fo.x - Math.sin(fo.yaw) * 85;
                const sz = fo.z - Math.cos(fo.yaw) * 85;
                g.teleportDrive(sx, sz, fo.yaw);
                """,
                frames=10,
                need_cell='2_-3',
            )

            # 4. 所沢温泉 湯楽の里 (2079.7, 598.3) with REAL 5m cell t2_0.bin loaded — ZERO active scenery!
            shoot_site(
                '04_yuraku_reserved_untouched.png',
                """
                g.setTimeOfDay('noon');
                g.teleportDrive(2040.0, 580.0, 0.25);
                """,
                frames=10,
                need_cell='2_0',
            )
            assert result['04_yuraku_reserved_untouched.png']['ws']['activeRuralId'] is None, result['04_yuraku_reserved_untouched.png']
            assert len(result['04_yuraku_reserved_untouched.png']['ws']['activeFestivalIds']) == 0, result['04_yuraku_reserved_untouched.png']

            # 5. Shimotomi flagship on REAL 5m cells t2_-1.bin & t3_-1.bin!
            shoot_site(
                '05_shimotomi_regression.png',
                """
                g.setTimeOfDay('noon');
                const { RURAL_START } = await import('/tokorozawa-drive/js/rural-site.js?v=41');
                g.teleportDrive(RURAL_START.x, RURAL_START.z, RURAL_START.yaw);
                """,
                frames=10,
                need_cell='2_-1',
            )

            result['pageErrors'] = page_errors
            result['consoleErrors'] = console_errors
            (OUT / 'qa.json').write_text(json.dumps(result, indent=2, ensure_ascii=False), 'utf8')
            assert not page_errors, f'page errors: {page_errors}'
            browser.close()
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()
