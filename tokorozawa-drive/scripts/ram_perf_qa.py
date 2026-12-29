"""Measure real-browser frame times when ramming a 1km GSI building and a nearby placeholder house.
Run from D:\\Konbini_Astra_430\\konbini-3d:
  python -B -X utf8 scripts/ram_perf_qa.py
"""
from road_qa import open_game, Preview, ThreadingHTTPServer, threading, sync_playwright, Path, json

out = Path('docs/review/v4-13-1')
out.mkdir(parents=True, exist_ok=True)


def run(p, server):
    errors = []
    open_game(p, server, errors)
    p.set_default_timeout(15000)

    p.wait_for_function("() => t.isReady() && t.isOuterReady() && t.getPlaceholderHouses() !== null && Boolean(v.crashView)", timeout=20000)
    # Warm up several frames after load & precompile
    p.evaluate("""async () => {
        g.setTimeOfDay('noon');
        for (let i = 0; i < 20; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
    }""")

    def test_ram(target_kind):
        return p.evaluate("""async (kind) => {
            let bld = null;
            if (kind === 'gsi') {
                // Find an ordinary small house inside the 1km core (bld_*)
                const hs = t.getColliders().filter(c => c.bldId && c.bldId.startsWith('bld_') && (c.maxX-c.minX) > 6 && (c.maxZ-c.minZ) > 6);
                bld = hs[Math.floor(hs.length / 4)];
            } else {
                const ph = t.getPlaceholderHouses().activeHouses[5];
                bld = { bldId: ph.id, minX: ph.minX, maxX: ph.maxX, minZ: ph.minZ, maxZ: ph.maxZ };
            }
            const cx = (bld.minX + bld.maxX) * 0.5;
            const startZ = bld.minZ - 7.5;
            g.teleportDrive(cx, startZ, 0, '突入テスト');
            Object.assign(g.player, { carSpeed: 21.0, yaw: 0, carYaw: 0 });
            for (let i = 0; i < 4; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }

            const times = [];
            let impactFrame = -1;
            let impactMs = 0;
            const beforeDestroyed = t.getDestructionStats().destroyedBuildings;

            for (let i = 0; i < 48; i++) {
                const t0 = performance.now();
                g.player.lastDriveInput = true;
                if (impactFrame < 0) g.player.carSpeed = 21.0;
                g.step(0.032);
                step();
                const dtMs = performance.now() - t0;
                times.push(dtMs);
                const nowDestroyed = t.getDestructionStats().destroyedBuildings;
                if (impactFrame < 0 && nowDestroyed > beforeDestroyed) {
                    impactFrame = i;
                    impactMs = dtMs;
                }
                await new Promise(r => requestAnimationFrame(r));
            }
            const sorted = [...times].sort((a, b) => a - b);
            return {
                kind,
                targetId: bld.bldId,
                impactFrame,
                impactMs: Number(impactMs.toFixed(1)),
                maxMs: Number(sorted[sorted.length - 1].toFixed(1)),
                p95Ms: Number(sorted[Math.floor(sorted.length * 0.95)].toFixed(1)),
                medianMs: Number(sorted[Math.floor(sorted.length * 0.5)].toFixed(1)),
                destroyedDelta: t.getDestructionStats().destroyedBuildings - beforeDestroyed,
                chunks: t.getDestructionStats().activeChunks + t.getDestructionStats().sleepingChunks,
                calls: v.renderer.info.render.calls,
            };
        }""", target_kind)

    res_gsi = test_ram('gsi')
    print('RAM GSI RESULT:', res_gsi, flush=True)
    p.screenshot(path=out / 'ram_impact.png', scale='css')

    res_ph = test_ram('placeholder')
    print('RAM PLACEHOLDER RESULT:', res_ph, flush=True)

    restored = p.evaluate("""() => {
        t.restoreAllBuildings();
        return { dest: t.getDestructionStats().destroyedBuildings, ph: t.getPlaceholderHouses().getStats().destroyed };
    }""")
    print('RESTORED:', restored, flush=True)

    assert res_gsi['destroyedDelta'] >= 1, res_gsi
    assert res_ph['destroyedDelta'] >= 1, res_ph
    assert restored['dest'] == 0 and restored['ph'] == 0, restored
    assert not errors, errors

    (out / 'qa.json').write_text(
        json.dumps({'gsi': res_gsi, 'placeholder': res_ph, 'restored': restored, 'errors': errors}, indent=2, ensure_ascii=False),
        'utf8'
    )


with ThreadingHTTPServer(('127.0.0.1', 0), Preview) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    b = pw.chromium.launch(channel='chromium', args=['--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    page = ctx.new_page()
    try:
        run(page, server)
    finally:
        b.close()
