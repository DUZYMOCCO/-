"""Verify Tokorozawa citywide roads, 4km boundary crossing, '車で行く' jump, and capture views.
Run from D:\\Konbini_Astra_430\\konbini-3d:
  python -B -X utf8 scripts/city_roads_qa.py
"""
from road_qa import open_game, Preview, ThreadingHTTPServer, threading, sync_playwright, Path, json, base64

out = Path('docs/review/city-roads')
out.mkdir(parents=True, exist_ok=True)


def run(p, server):
    errors = []
    open_game(p, server, errors)
    p.set_default_timeout(12000)

    # Wait until cityRoads index.json is loaded
    p.wait_for_function("t.getCityRoads() && t.getCityRoads().isReady()", timeout=15000)
    init_stats = p.evaluate("t.getCityRoads().getStats()")
    print('CITY ROADS READY:', init_stats, flush=True)

    result = {'init': init_stats}

    def wait_cells(frames=30):
        p.evaluate(f"""async () => {{
            for (let i = 0; i < {frames}; i++) {{
                step();
                await new Promise(r => requestAnimationFrame(r));
            }}
        }}""")

    # 1. Verify driving continuously across the 4km boundary (Z > 2000)
    seam_test = p.evaluate("""async () => {
        g.setTimeOfDay('noon');
        const pose = t.findNearestDrivePose(-1000, 1990);
        g.teleportDrive(pose.x, pose.z, pose.yaw, '4km境界テスト');
        // Force heading southward (+Z) or pick nearest south-heading road crossing ±2000m
        let best = null;
        for (const rd of t.getCityRoads().getMajorRoads()) {
            const pts = rd.points;
            for (let i = 0; i < pts.length - 1; i++) {
                const [ax, az] = pts[i], [bx, bz] = pts[i+1];
                const minZ = Math.min(az, bz), maxZ = Math.max(az, bz);
                if (minZ <= 1982 && maxZ >= 2015) {
                    const ux = bx - ax, uz = bz - az;
                    const sgn = uz >= 0 ? 1 : -1;
                    best = { x: ax, z: az, yaw: Math.atan2(ux * sgn, uz * sgn) };
                    break;
                }
            }
            if (best) break;
        }
        if (best) {
            // Start 20m inside the 4km boundary and drive straight across Z=2000!
            g.teleportDrive(best.x - Math.sin(best.yaw) * 20, best.z - Math.cos(best.yaw) * 20, best.yaw, '4km境界');
        }
        for (let i = 0; i < 40; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
        const heights = [];
        const startZ = g.player.z;
        let stuck = 0;
        for (let i = 0; i < 80; i++) {
            const pz = g.player.z, px = g.player.x;
            g.movePlayer(1, 0, 0.05);
            g.step(0.05);
            heights.push(t.getGroundY(g.player.x, g.player.z));
            if (Math.hypot(g.player.x - px, g.player.z - pz) < 0.005) stuck++;
            if (i % 8 === 0) { step(); await new Promise(r => requestAnimationFrame(r)); }
        }
        let maxStep = 0;
        for (let i = 1; i < heights.length; i++) maxStep = Math.max(maxStep, Math.abs(heights[i] - heights[i-1]));
        return { foundCrossing: !!best, startZ, endZ: g.player.z, endX: g.player.x, maxStep, stuck };
    }""")
    print('SEAM:', seam_test, flush=True)
    result['seam'] = seam_test
    assert seam_test['stuck'] < 10 and seam_test['maxStep'] < 0.6, seam_test

    def capture_drive(file_name, x, z, label, drive_ticks=35):
        info = p.evaluate("""async ([x, z, label, ticks]) => {
            g.setTimeOfDay('noon');
            const pose = t.findNearestDrivePose(x, z);
            if (!pose) throw new Error('No road near ' + label);
            g.teleportDrive(pose.x, pose.z, pose.yaw, label);
            for (let i = 0; i < 20; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
            const t0 = performance.now();
            while (performance.now() - t0 < 2500) {
                step();
                await new Promise(r => requestAnimationFrame(r));
                if (t.getCityRoads().getStats().resident.length > 0) break;
            }
            const sx = g.player.x, sz = g.player.z;
            for (let i = 0; i < ticks; i++) {
                g.movePlayer(1, 0, 0.04);
                g.step(0.04);
                step();
                if (i % 4 === 0) await new Promise(r => requestAnimationFrame(r));
            }
            const drawInfo = v.renderer.info.render;
            return {
                label,
                snapDist: Number(pose.dist.toFixed(1)),
                traveled: Number(Math.hypot(g.player.x - sx, g.player.z - sz).toFixed(1)),
                pos: [Number(g.player.x.toFixed(1)), Number(g.player.z.toFixed(1))],
                groundY: Number(t.getGroundY(g.player.x, g.player.z).toFixed(2)),
                calls: drawInfo.calls,
                triangles: drawInfo.triangles,
                cityStats: t.getCityRoads().getStats(),
                mapRoads: (t.getRoadMap()?.roads || []).length,
            };
        }""", [x, z, label, drive_ticks])
        p.wait_for_timeout(200)
        p.screenshot(path=out / file_name, quality=92, scale='css')
        print(f'SHOT {file_name}:', info, flush=True)
        result[file_name] = info
        assert info['traveled'] > 3.0, info

    # 2. Tokorozawa Station drive
    capture_drive('tokorozawa_station_drive.jpg', -2321.5, 1151.2, '所沢駅')

    # 3. Higashi-Tokorozawa drive via the REAL City Plan dialog '車で行く' button!
    p.locator('#k3-plan-btn').click()
    p.wait_for_function("document.querySelector('.k3-plan select').options.length===166")
    p.locator('.k3-plan select').select_option(label='東所沢一丁目')
    p.wait_for_timeout(250)
    p.locator('.k3-plan [data-do="drive"]').click()
    p.wait_for_timeout(450)
    higashi_info = p.evaluate("""async () => {
        for (let i = 0; i < 20; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
        const t0 = performance.now();
        while (performance.now() - t0 < 2500) {
            step();
            await new Promise(r => requestAnimationFrame(r));
            const res = t.getCityRoads().getStats().resident;
            if (res.length > 0 && res.some(k => k.includes('-1_4') || k.includes('0_4') || k.includes('-1_3'))) break;
        }
        const sx = g.player.x, sz = g.player.z;
        for (let i = 0; i < 36; i++) {
            g.movePlayer(1, 0, 0.04);
            g.step(0.04);
            step();
            if (i % 4 === 0) await new Promise(r => requestAnimationFrame(r));
        }
        const d = v.renderer.info.render;
        return {
            pos: [Number(g.player.x.toFixed(1)), Number(g.player.z.toFixed(1))],
            traveled: Number(Math.hypot(g.player.x - sx, g.player.z - sz).toFixed(1)),
            calls: d.calls,
            cityStats: t.getCityRoads().getStats(),
            mapRoads: (t.getRoadMap()?.roads || []).length,
        };
    }""")
    p.wait_for_timeout(200)
    p.screenshot(path=out / 'higashitokorozawa_drive.jpg', quality=92, scale='css')
    print('SHOT higashitokorozawa_drive.jpg:', higashi_info, flush=True)
    result['higashitokorozawa_drive.jpg'] = higashi_info
    assert higashi_info['pos'][1] > 2800 and higashi_info['traveled'] > 3.0, higashi_info

    # 4. Sayamagaoka / Kotesashi west drive
    capture_drive('sayamagaoka_drive.jpg', -154.5, -4013.3, '狭山ヶ丘駅')

    # 5. High-altitude citywide overview
    sky_info = p.evaluate("""async () => {
        g.setTimeOfDay('noon');
        g.setTravelMode('fly');
        Object.assign(g.player, { x: -1600, z: -1800, alt: 400, yaw: 0.45, pitch: -0.52 });
        for (let i = 0; i < 20; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
        const d = v.renderer.info.render;
        return { pos: [g.player.x, g.player.z, g.player.alt], calls: d.calls, triangles: d.triangles, cityStats: t.getCityRoads().getStats() };
    }""")
    p.wait_for_timeout(200)
    p.screenshot(path=out / 'city_roads_sky.jpg', quality=92, scale='css')
    print('SHOT city_roads_sky.jpg:', sky_info, flush=True)
    result['city_roads_sky.jpg'] = sky_info

    assert not errors, errors
    result['errors'] = errors
    (out / 'qa.json').write_text(json.dumps(result, indent=2, ensure_ascii=False), 'utf8')


with ThreadingHTTPServer(('127.0.0.1', 0), Preview) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    b = pw.chromium.launch(channel='chromium', args=['--ignore-gpu-blocklist'])
    try:
        run(b.new_page(viewport={'width': 1080, 'height': 660}, has_touch=True, device_scale_factor=1.25), server)
    finally:
        b.close()
        server.shutdown()
