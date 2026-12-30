"""Real-browser Playwright Chromium A/B benchmark & visual QA for v1.12.0 facade-interior-mapping.
Compares flat vs depth on the EXACT same driving route along Mihara-dori (houses, shops, apartments,
school, hospital) at noon & night, plus evening beauty shot & 5km Shimotomi farmhouse night shot.
Run from D:\\Konbini_Astra_430\\tokorozawa-drive:
  python -B -X utf8 scripts/facade_interior_qa.py
"""
import base64
import functools
import http.server
import json
import threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = Path(__file__).resolve().parents[1] / 'docs' / 'review' / 'interior-mapping'
OUT.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f'http://127.0.0.1:{srv.server_address[1]}'


def percentile(vals, p):
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(len(s) - 1, int(round((len(s) - 1) * p)))
    return round(s[idx], 2)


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
            page.set_default_timeout(120000)
            page.on('pageerror', lambda e: page_errors.append(str(e)))
            page.on('console', lambda m: console_errors.append(m.text) if m.type in ('error', 'warning') and ('shader' in m.text.lower() or 'webgl' in m.text.lower() or m.type == 'error') else None)

            page.goto(url + '/tokorozawa-drive/assets/CREDITS.md', wait_until='domcontentloaded')
            page.set_content('<!doctype html><body style="margin:0;overflow:hidden"><canvas id="c" style="width:100vw;height:100vh;display:block"></canvas></body>')

            boot = page.evaluate("""async () => {
                const [{ Konbini3DView }, { KonbiniActionGame }, { streetZ }, { RURAL_START }] = await Promise.all([
                    import('/tokorozawa-drive/js/scene-controller.js?v=50'),
                    import('/tokorozawa-drive/js/engine.js?v=50'),
                    import('/tokorozawa-drive/js/avenue.js?v=40'),
                    import('/tokorozawa-drive/js/rural-site.js?v=41'),
                ]);
                const g = new KonbiniActionGame();
                g.startSpectate(false);
                g.setTimeOfDay('noon');
                g.setTravelMode('drive');
                const v = new Konbini3DView(document.getElementById('c'));
                v.resize(innerWidth, innerHeight);
                g.getGroundY = (x, z) => v.store.getGroundY(x, z);
                const t = v.store.miharaTown;
                window.__g = g; window.__v = v; window.__t = t; window.__streetZ = streetZ; window.__RURAL = RURAL_START;
                window.__tick = () => new Promise(r => {
                    let done = false;
                    const fin = () => { if (!done) { done = true; r(); } };
                    requestAnimationFrame(fin);
                    setTimeout(fin, 40);
                });
                const t0 = performance.now();
                for (let i = 0; i < 400 && (!t.isReady() || !t.isOuterReady() || !t.getCityRoads()?.isReady() || !t.getTerrain5m()?.getStats?.().coreLoaded || !t.getPlaceholderHouses()); i++) {
                    v.render(g, 0.016);
                    await window.__tick();
                }
                const loadMs = +(performance.now() - t0).toFixed(1);
                return {
                    loadMs,
                    ready: t.isReady(),
                    outerReady: t.isOuterReady(),
                    phCount: t.getPlaceholderHouses()?.count || 0,
                    t5Count: t.getTerrain5m()?.getStats?.().cellCount || 0,
                };
            }""")
            print('BOOT:', json.dumps(boot, ensure_ascii=False), flush=True)

            def bench_mode(tod, enabled):
                return page.evaluate(f"""async () => {{
                    const g = window.__g, v = window.__v, t = window.__t, streetZ = window.__streetZ;
                    g.setTimeOfDay('{tod}');
                    t.setFacadeInteriorEnabled({ 'true' if enabled else 'false' });
                    // Warm up shader compilation (separate from steady driving metrics)
                    g.teleportDrive(92, streetZ(92) - 1.6, Math.PI * 0.5 - 0.34);
                    for (let i = 0; i < 8; i++) {{
                        v.render(g, 0.016);
                        await window.__tick();
                    }}
                    // Steady 20-frame oblique drive cruise along Mihara-dori (houses, school, hospital, apartments)
                    const times = [];
                    let calls = 0, tris = 0;
                    for (let i = 0; i < 20; i++) {{
                        const x = 68 + i * 5.2;
                        g.teleportDrive(x, streetZ(x) - 1.6, Math.PI * 0.5 - 0.32);
                        const s = performance.now();
                        v.render(g, 0.016);
                        times.push(performance.now() - s);
                        if (i === 10) {{
                            calls = v.renderer.info.render.calls;
                            tris = v.renderer.info.render.triangles;
                        }}
                    }}
                    // Snap exact hero comparison frame (oblique close view of houses + tall apartment building)
                    g.teleportDrive(148, streetZ(148) - 1.7, Math.PI * 0.5 - 0.44);
                    v.render(g, 0.016);
                    v.render(g, 0.016);
                    const dataUrl = v.renderer.domElement.toDataURL('image/png');
                    return {{ tod: '{tod}', enabled: { 'true' if enabled else 'false' }, calls, tris, times, dataUrl }};
                }}""")

            def save_split(out_name, left_b64, right_b64, left_lbl, right_lbl):
                merged = page.evaluate("""async ([lSrc, rSrc, lLbl, rLbl]) => {
                    const load = s => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.src = s; });
                    const [l, r] = await Promise.all([load(lSrc), load(rSrc)]);
                    const cv = document.createElement('canvas');
                    cv.width = 1280; cv.height = 720;
                    const ctx = cv.getContext('2d');
                    ctx.drawImage(l, 220, 0, 640, 720, 0, 0, 640, 720);
                    ctx.drawImage(r, 220, 0, 640, 720, 640, 0, 640, 720);
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(639, 0, 2, 720);
                    for (const [lbl, x] of [[lLbl, 16], [rLbl, 656]]) {
                        ctx.fillStyle = 'rgba(10,14,22,0.72)';
                        ctx.fillRect(x, 16, 220, 34);
                        ctx.fillStyle = '#ffffff';
                        ctx.font = 'bold 17px sans-serif';
                        ctx.fillText(lbl, x + 12, 39);
                    }
                    return cv.toDataURL('image/png').split(',')[1];
                }""", [left_b64, right_b64, left_lbl, right_lbl])
                (OUT / out_name).write_bytes(base64.b64decode(merged))

            metrics = {}
            for tod, lbl_l, lbl_r, fname in [
                ('noon', 'FLAT (昼・通常窓)', 'DEPTH (昼・疑似室内)', '01_day_flat_vs_depth.png'),
                ('night', 'FLAT (夜・通常窓)', 'DEPTH (夜・疑似室内)', '02_night_flat_vs_depth.png'),
            ]:
                fl = bench_mode(tod, False)
                dp = bench_mode(tod, True)
                save_split(fname, fl['dataUrl'], dp['dataUrl'], lbl_l, lbl_r)
                for key, rec in [(f'{tod}_flat', fl), (f'{tod}_depth', dp)]:
                    ts = rec['times']
                    metrics[key] = {
                        'calls': rec['calls'],
                        'tris': rec['tris'],
                        'medianMs': percentile(ts, 0.50),
                        'p95Ms': percentile(ts, 0.95),
                        'hitchesOver50Ms': sum(1 for x in ts if x > 50.0),
                        'samples': len(ts),
                    }
                print(f'AB {tod}: flat={metrics[tod+"_flat"]} | depth={metrics[tod+"_depth"]}', flush=True)

            # Shot 3: Evening living street hero shot along Mihara-dori
            page.evaluate("""async () => {
                const g = window.__g, v = window.__v, t = window.__t, streetZ = window.__streetZ;
                g.setTimeOfDay('evening');
                t.setFacadeInteriorEnabled(true);
                g.teleportDrive(152, streetZ(152) - 1.6, Math.PI * 0.5 - 0.36);
                for (let i = 0; i < 6; i++) { v.render(g, 0.016); await window.__tick(); }
            }""")
            page.screenshot(path=str(OUT / '03_evening_living_street.png'))

            # Shot 4: Outer 5km Shimotomi rural farmhouse night shot (with parallax windows)
            outer_info = page.evaluate("""async () => {
                const g = window.__g, v = window.__v, t = window.__t, R = window.__RURAL;
                g.setTimeOfDay('night');
                t.setFacadeInteriorEnabled(true);
                g.teleportDrive(R.x, R.z, R.yaw);
                for (let i = 0; i < 90 && !t.getTerrain5m()?.getStats?.().resident?.includes('2_-1'); i++) {
                    t.update(0.016, 0, g.player);
                    await window.__tick();
                }
                for (let i = 0; i < 8; i++) {
                    t.update(0.016, 0, g.player);
                    v.render(g, 0.016);
                    await window.__tick();
                }
                return {
                    ws: v.worldScenery?.getStats?.() || null,
                    calls: v.renderer.info.render.calls,
                    tris: v.renderer.info.render.triangles,
                };
            }""")
            page.screenshot(path=str(OUT / '04_outer_5km_night.png'))
            print('OUTER_NIGHT:', json.dumps(outer_info, ensure_ascii=False), flush=True)

            report = {
                'environment': 'PC Chromium Headless (SwiftShader ANGLE, 1280x720) — iPhone real device unmeasured',
                'boot': boot,
                'metrics': metrics,
                'outerNight': outer_info,
                'pageErrors': page_errors,
                'consoleErrors': console_errors,
            }
            (OUT / 'qa.json').write_text(json.dumps(report, indent=2, ensure_ascii=False), 'utf8')
            print('PAGE_ERRORS:', page_errors)
            print('CONSOLE_ERRORS:', console_errors)
            browser.close()
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()
