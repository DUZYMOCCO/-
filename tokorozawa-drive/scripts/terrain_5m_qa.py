"""Real-browser QA for tokorozawa-drive v1.1.0:
1. Verify Studio Hub shows the new standalone card '所沢ドライブシミュレータ 3D'
2. Launch into 西武球場前の急坂 (5m real terrain), drive forward, capture screenshot & telemetry
3. Switch to 美原町 drive mode, capture screenshot & verify free unlimited blast button (no ¥ cost)
4. Reuse active tab to verify outer 4km zone (x≈580, z≈12 inside cell (0,0) — user screenshot spot!)
   road/terrain vertices deformed to live 5m DEM and capture 04_outer_4km_5m_seam.png
Run from D:\\Konbini_Astra_430\\tokorozawa-drive:
  python -B -X utf8 scripts/terrain_5m_qa.py
"""
import functools
import http.server
import json
import threading
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]  # D:\Konbini_Astra_430
OUT = Path(__file__).resolve().parents[1] / 'docs' / 'review' / 'v1-0'
OUT.mkdir(parents=True, exist_ok=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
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
            page.on('pageerror', lambda e: page_errors.append(str(e)))
            page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)

            # 1. Verify Hub card
            page.goto(url + '/', wait_until='domcontentloaded', timeout=30000)
            page.wait_for_selector('[data-game-id="tokorozawa-drive"], .game-card', timeout=15000)
            page.wait_for_timeout(800)
            card_text = page.locator('text=所沢ドライブシミュレータ 3D').first
            assert card_text.is_visible(), 'New Hub card not visible!'
            page.screenshot(path=str(OUT / '01_hub_new_card.png'))
            print('[QA] 01_hub_new_card.png saved', flush=True)

            # 2. Click new game card -> title modal -> 西武球場前の急坂
            card_text.click()
            page.wait_for_selector('#k3-kyujo-btn', timeout=25000)
            page.wait_for_timeout(1500)
            page.click('#k3-kyujo-btn')

            # Wait for mihara-town, city-roads, and 5m terrain near Seibu-Kyujo to load
            page.wait_for_timeout(8000)
            for _ in range(20):
                st = page.evaluate("""() => {
                    const txt = document.getElementById('k3-time')?.textContent || '';
                    return { txt };
                }""")
                if 'km/h' in st['txt']:
                    break
                page.wait_for_timeout(500)

            # Drive forward up/down the slope for 2.5s while sampling elevation text
            samples = []
            page.keyboard.down('w')
            for i in range(10):
                page.wait_for_timeout(300)
                samples.append(page.evaluate("() => document.getElementById('k3-time')?.textContent || ''"))
            page.keyboard.up('w')
            page.wait_for_timeout(400)
            page.screenshot(path=str(OUT / '02_seibu_kyujo_hill_day.png'))
            print('[QA] 02_seibu_kyujo_hill_day.png saved | HUD samples:', samples[-3:], flush=True)

            # 3. Warp back to 美原町 store & drive a moment
            page.evaluate("""() => {
                const btn = document.getElementById('k3-warp-store');
                if (btn) btn.click();
            }""")
            page.wait_for_timeout(2500)
            page.keyboard.down('w')
            page.wait_for_timeout(900)
            page.keyboard.up('w')
            page.wait_for_timeout(400)
            page.screenshot(path=str(OUT / '03_mihara_drive_day.png'))
            hud_mihara = page.evaluate("() => document.getElementById('k3-time')?.textContent || ''")
            blast_info = page.evaluate("""() => {
              const btn = document.getElementById('k3-blast-btn');
              return { text: btn?.textContent || '', disabled: !!btn?.disabled };
            }""")
            assert '¥' not in blast_info['text'] and not blast_info['disabled'], f'blast button still restricted: {blast_info}'
            hud_clean = page.evaluate("""() => {
              const shout = document.getElementById('k3-shout');
              const notice = document.getElementById('k3-notice');
              const rating = document.getElementById('k3-rating');
              const sales = document.getElementById('k3-sales');
              return {
                shoutHidden: !shout || shout.classList.contains('hidden'),
                noticeText: notice?.textContent || '',
                ratingHidden: !rating || rating.classList.contains('hidden'),
                salesHidden: !sales || sales.classList.contains('hidden'),
              };
            }""")
            assert hud_clean['shoutHidden'], f'shout telop visible in drive mode: {hud_clean}'
            for bad in ('店員', '撃退', '侵入', '会計', 'お客様'):
                assert bad not in hud_clean['noticeText'], f'leftover store notice visible: {hud_clean}'
            assert hud_clean['ratingHidden'] and hud_clean['salesHidden'], f'store HUD pills still visible: {hud_clean}'
            print('[QA] 03_mihara_drive_day.png saved | HUD:', hud_mihara, '| blast:', blast_info, '| clean:', hud_clean, flush=True)

            # 4. Reuse active page (avoids background-tab rAF throttling!) to verify outer 4km road/terrain deformation
            # directly at the user's screenshot spot (x≈580, z≈12 inside cell (0,0)).
            page.goto(url + '/tokorozawa-drive/assets/CREDITS.md', wait_until='domcontentloaded')
            page.set_content('<!doctype html><body style="margin:0;overflow:hidden"><canvas id="c" style="width:100vw;height:100vh;display:block"></canvas></body>')
            seam_check = page.evaluate("""async () => {
              const [{ Konbini3DView }, { KonbiniActionGame }] = await Promise.all([
                import('/tokorozawa-drive/js/scene-controller.js?v=35'),
                import('/tokorozawa-drive/js/engine.js?v=35'),
              ]);
              const g = new KonbiniActionGame();
              g.startSpectate(false);
              g.setTimeOfDay('noon');
              g.setTravelMode('drive');
              const c = document.getElementById('c');
              const v = new Konbini3DView(c);
              v.resize(innerWidth, innerHeight);
              g.getGroundY = (x, z) => v.store.getGroundY(x, z);
              const t = v.store.miharaTown;
              const tick = () => new Promise(r => {
                let done = false;
                const fin = () => { if (!done) { done = true; r(); } };
                requestAnimationFrame(fin);
                setTimeout(fin, 50);
              });
              for (let i = 0; i < 240 && (!t.isReady() || !t.isOuterReady()); i++) {
                v.render(g, 0.016);
                await tick();
              }

              // Place car on the hero road past x=500 inside cell (0,0) (same area as user screenshot!)
              const pose = t.findNearestDrivePose(580, 12);
              const tx = pose ? pose.x : 580;
              const tz = pose ? pose.z : 12;
              const tyaw = pose ? pose.yaw : -Math.PI * 0.5;
              g.teleportDrive(tx, tz, tyaw);
              // Wait for terrain-5m cell 0_0 & 0_-1 to finish loading & syncing outer meshes
              const t5 = t.getTerrain5m();
              for (let i = 0; i < 180; i++) {
                v.render(g, 0.05);
                g.step(0.05);
                if (t5.hasCell(0, 0) && t5.hasCell(0, -1)) break;
                await tick();
              }
              for (let i = 0; i < 12; i++) { v.render(g, 0.016); g.step(0.016); await tick(); }

              // Check road vs ground vertex Y near (tx, tz)
              const gy = t.getGroundY(tx, tz);
              const roadMesh = v.scene.getObjectByName('mihara_outer_roads');
              const terrMesh = v.scene.getObjectByName('mihara_outer_ortho_terrain');
              const nearVertY = (mesh, x, z, r) => {
                const pos = mesh?.geometry?.attributes?.position;
                if (!pos) return null;
                let bestD = Infinity, bestY = null;
                for (let i = 0; i < pos.count; i++) {
                  const dx = pos.getX(i) - x, dz = pos.getZ(i) - z;
                  const d = dx * dx + dz * dz;
                  if (d < r * r && d < bestD) { bestD = d; bestY = pos.getY(i); }
                }
                return bestY;
              };
              const roadY = nearVertY(roadMesh, tx, tz, 18);
              const terrY = nearVertY(terrMesh, tx, tz, 30);
              const carY = v.playerCar ? v.playerCar.position.y - v.playerCarBaseY : null;
              const greenDup = v.scene.getObjectByName('terrain_5m_mesh_0_0') !== undefined
                || v.scene.getObjectByName('terrain_5m_mesh_-2_0') !== undefined;
              return {
                tx, tz, gy, roadY, terrY, carY,
                roadMinusGround: roadY !== null ? +(roadY - gy).toFixed(3) : null,
                roadMinusTerr: (roadY !== null && terrY !== null) ? +(roadY - terrY).toFixed(3) : null,
                absElevM: +(71.58 + gy).toFixed(2),
                t5Resident: t5.getStats().resident,
                greenDup,
              };
            }""")
            page.screenshot(path=str(OUT / '04_outer_4km_5m_seam.png'))
            print('[QA] 04_outer_4km_5m_seam.png saved | seam:', seam_check, flush=True)
            assert seam_check['roadY'] is not None, 'outer road mesh missing'
            assert abs(seam_check['roadMinusGround'] - 0.045) < 0.14, f'road out of sync with ground: {seam_check}'
            assert seam_check['roadMinusTerr'] is None or seam_check['roadMinusTerr'] >= 0.10, f'terrain poking near road: {seam_check}'
            assert not seam_check['greenDup'], f'duplicate green terrain mesh inside 4km ortho: {seam_check}'

            report = {
                'pageErrors': page_errors,
                'consoleErrors': console_errors,
                'kyujoSamples': samples,
                'miharaHud': hud_mihara,
                'blastInfo': blast_info,
                'outerSeamCheck': seam_check,
            }
            (OUT / 'qa_report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), 'utf8')
            assert len(page_errors) == 0, f'Page errors: {page_errors}'
            browser.close()
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()
