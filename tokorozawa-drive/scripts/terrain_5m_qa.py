"""Real-browser QA for tokorozawa-drive v1.0.0:
1. Verify Studio Hub shows the new standalone card '所沢ドライブシミュレータ 3D'
2. Launch into 西武球場前の急坂 (5m real terrain), drive forward, capture screenshot & telemetry
3. Switch to 美原町 drive mode, capture screenshot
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
            print('[QA] 03_mihara_drive_day.png saved | HUD:', hud_mihara, flush=True)

            report = {
                'pageErrors': page_errors,
                'consoleErrors': console_errors,
                'kyujoSamples': samples,
                'miharaHud': hud_mihara,
            }
            (OUT / 'qa_report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), 'utf8')
            assert len(page_errors) == 0, f'Page errors: {page_errors}'
            browser.close()
    finally:
        srv.shutdown()


if __name__ == '__main__':
    main()
