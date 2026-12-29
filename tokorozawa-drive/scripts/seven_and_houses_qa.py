"""Visual & functional QA for v4.12.0: 7-Eleven Mihara + nearby destructible placeholder houses.
Run from D:\\Konbini_Astra_430\\konbini-3d:
  python -B -X utf8 scripts/seven_and_houses_qa.py
"""
from road_qa import open_game, Preview, ThreadingHTTPServer, threading, sync_playwright, Path, json

out = Path('docs/review/v4-12')
out.mkdir(parents=True, exist_ok=True)


def run(p, server):
    errors = []
    open_game(p, server, errors)
    p.set_default_timeout(15000)

    # Wait for core town, outer 4km, and placeholder houses to finish loading
    p.wait_for_function("t.isReady() && t.isOuterReady() && t.getPlaceholderHouses() !== null", timeout=20000)
    ph_stats = p.evaluate("t.getPlaceholderHouses().getStats()")
    print('PLACEHOLDER HOUSES READY:', ph_stats, flush=True)
    result = {'placeholderInit': ph_stats}

    def settle(frames=20):
        p.evaluate(f"""async () => {{
            for (let i = 0; i < {frames}; i++) {{
                step();
                await new Promise(r => requestAnimationFrame(r));
            }}
        }}""")

    # 1. Verify driving smoothly from 美原小学校前通り (232, 16) straight into 7-Eleven parking lot (229, 4)
    drive_in = p.evaluate("""async () => {
        g.setTimeOfDay('noon');
        g.teleportDrive(232.0, 16.0, Math.PI, 'セブン入口');
        for (let i = 0; i < 15; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
        const startZ = g.player.z;
        for (let i = 0; i < 48; i++) {
            g.movePlayer(1, 0, 0.04);
            g.step(0.04);
            step();
            if (i % 6 === 0) await new Promise(r => requestAnimationFrame(r));
        }
        return { startZ: Number(startZ.toFixed(2)), endX: Number(g.player.x.toFixed(2)), endZ: Number(g.player.z.toFixed(2)) };
    }""")
    print('SEVEN DRIVE-IN:', drive_in, flush=True)
    result['sevenDriveIn'] = drive_in
    assert drive_in['endZ'] < 8.5, f"Did not drive cleanly into 7-Eleven lot: {drive_in}"

    # 2. Shot 1: 7-Eleven day (3/4 street-level framing fascia + pylon + parking + hospital behind right)
    info_7d = p.evaluate("""async () => {
        g.setTimeOfDay('noon');
        g.setTravelMode('walk');
        Object.assign(g.player, { x: 238.5, z: 18.8, yaw: Math.PI + 0.44, pitch: 0.05 });
        for (let i = 0; i < 35; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
        const d = v.renderer.info.render;
        return { calls: d.calls, triangles: d.triangles, pos: [g.player.x, g.player.z] };
    }""")
    p.wait_for_timeout(450)
    p.screenshot(path=out / '01_seven_day.png', scale='css')
    print('SHOT 01_seven_day.png:', info_7d, flush=True)
    result['sevenDay'] = info_7d

    # 3. Shot 2: 7-Eleven night (same camera angle)
    p.evaluate("""async () => {
        g.setTimeOfDay('night');
        for (let i = 0; i < 16; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
    }""")
    p.wait_for_timeout(200)
    p.screenshot(path=out / '02_seven_night.png', scale='css')
    print('SHOT 02_seven_night.png captured', flush=True)

    # 4. Find a dense cluster of nearby placeholder houses right beside a road for shots 3-5
    cluster = p.evaluate("""() => {
        const hs = t.getPlaceholderHouses().activeHouses;
        // Pick a house near x in [520..820] or z in [520..820] with several neighbors
        let best = null, bestScore = -1;
        for (const h of hs) {
            if (Math.max(Math.abs(h.x), Math.abs(h.z)) > 920) continue;
            let near = 0;
            for (const o of hs) {
                if (o === h) continue;
                if (Math.hypot(o.x - h.x, o.z - h.z) < 42) near++;
            }
            if (near > bestScore) { bestScore = near; best = h; }
        }
        const pose = t.findNearestDrivePose(best.x, best.z);
        return { house: best, nearCount: bestScore, pose };
    }""")
    print('HOUSE CLUSTER:', cluster, flush=True)
    result['houseCluster'] = {
        'id': cluster['house']['id'],
        'x': cluster['house']['x'],
        'z': cluster['house']['z'],
        'nearCount': cluster['nearCount'],
    }

    hx, hz = cluster['house']['x'], cluster['house']['z']
    # View from ~38m away slightly elevated so roof silhouettes + road clearance + glowing windows are unmistakable
    p.evaluate("""async ([hx, hz]) => {
        g.setTimeOfDay('noon');
        g.setTravelMode('fly');
        Object.assign(g.player, { x: hx - 34, z: hz + 34, alt: 16, yaw: Math.atan2(34, -34), pitch: -0.26 });
        for (let i = 0; i < 24; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
    }""", [hx, hz])
    settle(12)
    info_hd = p.evaluate("({ calls: v.renderer.info.render.calls, triangles: v.renderer.info.render.triangles })")
    p.screenshot(path=out / '03_houses_day.png', scale='css')
    print('SHOT 03_houses_day.png:', info_hd, flush=True)
    result['housesDay'] = info_hd

    # 5. Shot 4: Same view at night (warm glowing residential windows!)
    p.evaluate("""async () => {
        g.setTimeOfDay('night');
        for (let i = 0; i < 16; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
    }""")
    p.wait_for_timeout(200)
    p.screenshot(path=out / '04_houses_night.png', scale='css')
    print('SHOT 04_houses_night.png captured', flush=True)

    # 6. Shot 5: Detonate the placeholder house cluster, verify collapse & restore!
    det_res = p.evaluate("""async ([hx, hz]) => {
        g.setTimeOfDay('noon');
        const gy = t.getGroundY(hx, hz);
        const res = t.detonateAt(hx, gy + 2, hz, 28, 28, gy + 90);
        for (let i = 0; i < 36; i++) {
            step();
            await new Promise(r => requestAnimationFrame(r));
        }
        return { collapsed: res.collapsed.length, phStats: t.getPlaceholderHouses().getStats(), destStats: t.getDestructionStats() };
    }""", [hx, hz])
    p.wait_for_timeout(200)
    p.screenshot(path=out / '05_houses_destroyed.png', scale='css')
    print('SHOT 05_houses_destroyed.png:', det_res, flush=True)
    result['destruction'] = det_res
    assert det_res['collapsed'] >= 1 and det_res['phStats']['destroyed'] >= 1, det_res

    # Verify clean restore
    restored = p.evaluate("""() => {
        t.restoreAllBuildings();
        return t.getPlaceholderHouses().getStats();
    }""")
    print('RESTORED STATS:', restored, flush=True)
    result['restored'] = restored
    assert restored['destroyed'] == 0, restored

    assert not errors, errors
    result['errors'] = errors
    (out / 'qa.json').write_text(json.dumps(result, indent=2, ensure_ascii=False), 'utf8')


with ThreadingHTTPServer(('127.0.0.1', 0), Preview) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    b = pw.chromium.launch(channel='chromium', args=['--ignore-gpu-blocklist'])
    ctx = b.new_context(viewport={'width': 1280, 'height': 720}, device_scale_factor=1)
    page = ctx.new_page()
    try:
        run(page, server)
    finally:
        b.close()
