"""Real-browser Playwright Chromium QA for tokorozawa-drive v1.8.0 Stage 6:
1. 新所沢駅南ガード（地下道・鋼製プレートガーダー橋・西武電車通過）
2. 航空公園駅南・国道463号ガード（地下道）
3. 新所沢北幹線踏切（列車接近で遮断機降下＆赤色警報灯交互点滅）
4. JR武蔵野線・東所沢高架橋（連続コンクリート高架橋・防音壁・道路クリアランスT型橋脚）
Run from D:\\Konbini_Astra_430\\tokorozawa-drive:
  python -B -X utf8 scripts/stage6_qa.py
"""
import functools
import http.server
import json
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parents[1] / 'docs' / 'review' / 'stage6'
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

            stats = page.evaluate("""async () => {
                const [{ Konbini3DView }, { KonbiniActionGame }] = await Promise.all([
                    import('/tokorozawa-drive/js/scene-controller.js?v=49'),
                    import('/tokorozawa-drive/js/engine.js?v=49'),
                ]);
                const g = new KonbiniActionGame();
                g.startSpectate(false);
                g.setTimeOfDay('noon');
                g.setTravelMode('drive');
                const v = new Konbini3DView(document.getElementById('c'));
                v.resize(innerWidth, innerHeight);
                g.getGroundY = (x, z) => v.store.getGroundY(x, z);
                const t = v.store.miharaTown;
                window.__g = g; window.__v = v; window.__t = t;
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
                for (let i = 0; i < 8; i++) {
                    v.render(g, 0.016);
                    await window.__tick();
                }
                return {
                    ready: t.isReady(),
                    outerReady: t.isOuterReady(),
                    cityReady: !!t.getCityRoads()?.isReady(),
                    coreLoaded: !!t.getTerrain5m()?.getStats?.().coreLoaded,
                    grade: t.getRailways().getGradeStats(),
                    rail: t.getRailways().getStats(),
                };
            }""")
            print('STAGE6 STATS:', json.dumps(stats, ensure_ascii=False), flush=True)
            assert stats['ready'] and stats['outerReady'] and stats['cityReady'] and stats['coreLoaded'], stats
            result = {'stats': stats}

            # 1. 新所沢駅南ガード（地下道・鋼製プレートガーダー橋・西武2000系通過中）
            info1 = page.evaluate("""async () => {
                const g = window.__g, v = window.__v, t = window.__t;
                g.setTimeOfDay('noon');
                g.teleportDrive(-491.0, -175.8, 66.9 * Math.PI / 180);
                t.getRailways().setTrainDistance('shinjuku_yellow', 2310);
                for (let i = 0; i < 6; i++) {
                    t.getRailways().setTrainDistance('shinjuku_yellow', 2310);
                    g.step(0.016);
                    v.render(g, 0.016);
                }
                await window.__tick();
                return {
                    pos: [Number(g.player.x.toFixed(1)), Number(g.player.z.toFixed(1))],
                    roadAtCarY: Number(t.getGroundY(g.player.x, g.player.z).toFixed(2)),
                    roadAtBridgeY: Number(t.getGroundY(-472.4, -167.9).toFixed(2)),
                    railAtBridgeY: Number(t.getRailways().getRailGroundY(-472.4, -167.9).toFixed(2)),
                    calls: v.renderer.info.render.calls,
                    tris: v.renderer.info.render.triangles,
                };
            }""")
            page.screenshot(path=OUT / '01_underpass_shintokorozawa.png', scale='css')
            print('SHOT 01_underpass_shintokorozawa.png:', info1, flush=True)
            result['01'] = info1

            # 2. 航空公園駅南・国道463号ガード（地下道・西武スマイルトレイン通過）
            info2 = page.evaluate("""async () => {
                const g = window.__g, v = window.__v, t = window.__t;
                g.setTimeOfDay('noon');
                g.setTravelMode('drive');
                const tx = -1455.1, tz = 943.8;
                const ryaw = -157.9 * Math.PI / 180;
                const cx = tx - Math.sin(ryaw) * 26;
                const cz = tz - Math.cos(ryaw) * 26;
                g.teleportDrive(cx, cz, ryaw);
                for (let i = 0; i < 60 && !t.getTerrain5m()?.getStats?.().resident?.includes('-2_0'); i++) {
                    t.update(0.016, 0, g.player);
                    await window.__tick();
                }
                t.getRailways().setTrainDistance('shinjuku_smile', 3775);
                for (let i = 0; i < 6; i++) {
                    t.getRailways().setTrainDistance('shinjuku_smile', 3775);
                    g.step(0.016);
                    v.render(g, 0.016);
                }
                await window.__tick();
                return {
                    roadY: Number(t.getGroundY(tx, tz).toFixed(2)),
                    railY: Number(t.getRailways().getRailGroundY(tx, tz).toFixed(2)),
                    clearance: Number((t.getRailways().getRailGroundY(tx, tz) - t.getGroundY(tx, tz)).toFixed(2)),
                };
            }""")
            page.screenshot(path=OUT / '02_underpass_kokukoen_r463.png', scale='css')
            print('SHOT 02_underpass_kokukoen_r463.png:', info2, flush=True)
            result['02'] = info2

            # 3. 稼働踏切（新所沢北幹線踏切 -30.3, -673.7・遮断機降下＋赤色警報灯交互点滅！）
            info3 = page.evaluate("""async () => {
                const g = window.__g, v = window.__v, t = window.__t;
                g.setTimeOfDay('evening');
                const tx = -30.3, tz = -673.7;
                const ryaw = 48.4 * Math.PI / 180;
                const sx = tx - Math.sin(ryaw) * 18.0;
                const sz = tz - Math.cos(ryaw) * 18.0;
                g.teleportDrive(sx, sz, ryaw);
                for (let i = 0; i < 40; i++) {
                    t.getRailways().setTrainDistance('shinjuku_yellow', 1620);
                    t.getRailways().update(0.03, i * 0.03);
                    g.step(0.03);
                }
                v.render(g, 0.016);
                await window.__tick();
                return {
                    activeCrossings: t.getRailways().getGradeStats().activeCrossingIds,
                    yellowHead: t.getRailways().getTrains().find(x => x.id === 'shinjuku_yellow'),
                };
            }""")
            page.screenshot(path=OUT / '03_level_crossing_active.png', scale='css')
            print('SHOT 03_level_crossing_active.png:', info3, flush=True)
            result['03'] = info3

            # 4. JR武蔵野線・東所沢高架橋（連続コンクリート高架橋・防音壁・T型橋脚）
            info4 = page.evaluate("""async () => {
                const g = window.__g, v = window.__v, t = window.__t;
                g.setTimeOfDay('noon');
                g.setTravelMode('fly');
                const tx = -1040.8, tz = 4854.1;
                Object.assign(g.player, {
                    x: tx + 42, z: tz + 36, alt: 11.5,
                    yaw: Math.atan2(-42, -36), pitch: -0.10,
                });
                for (let i = 0; i < 16; i++) {
                    v.render(g, 0.03);
                    if (i % 4 === 0) await window.__tick();
                }
                await window.__tick();
                const lift = t.getRailways().getRailGroundY(tx, tz) - t.getGroundY(tx, tz);
                return {
                    groundY: Number(t.getGroundY(tx, tz).toFixed(2)),
                    railY: Number(t.getRailways().getRailGroundY(tx, tz).toFixed(2)),
                    lift: Number(lift.toFixed(2)),
                    layers: t.getRailways().getStats().layers,
                };
            }""")
            page.screenshot(path=OUT / '04_viaduct_musashino.png', scale='css')
            print('SHOT 04_viaduct_musashino.png:', info4, flush=True)
            result['04'] = info4

            result['pageErrors'] = page_errors
            result['consoleErrors'] = console_errors
            (OUT / 'qa.json').write_text(json.dumps(result, indent=2, ensure_ascii=False), 'utf8')
            assert not page_errors, f'page errors: {page_errors}'
            browser.close()
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()
