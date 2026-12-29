"""Visual & functional QA for v4.13.0: 3D railway tracks & Poly Haven-grade PBR commuter trains.
Run from D:\\Konbini_Astra_430\\konbini-3d:
  python -B -X utf8 scripts/railways_qa.py
"""
from road_qa import open_game, Preview, ThreadingHTTPServer, threading, sync_playwright, Path, json

out = Path('docs/review/v4-13')
out.mkdir(parents=True, exist_ok=True)


def run(p, server):
    errors = []
    open_game(p, server, errors)
    p.set_default_timeout(15000)

    # Wait for core, outer, cityRoads, and railways
    p.wait_for_function("t.isReady() && t.isOuterReady() && t.getCityRoads() && t.getCityRoads().isReady() && t.getRailways()", timeout=20000)

    # Confirm trains are spawned and actually advancing smoothly along the tracks
    motion = p.evaluate("""async () => {
        const t0 = t.getRailways().getTrains();
        for (let i = 0; i < 40; i++) {
            g.step(0.04);
            step();
            if (i % 8 === 0) await new Promise(r => requestAnimationFrame(r));
        }
        const t1 = t.getRailways().getTrains();
        const stats = t.getRailways().getStats();
        return {
            stats,
            moved: t0.map((a, i) => Number(Math.hypot(t1[i].headX - a.headX, t1[i].headZ - a.headZ).toFixed(2))),
        };
    }""")
    print('RAILWAYS MOTION:', motion, flush=True)
    assert motion['stats']['trainCars'] >= 12 and motion['moved'][0] > 5.0, motion
    result = {'motion': motion}

    def shoot_train(file_name, livery, preset, dist_ahead=26.0, lat=13.5, alt=5.5):
        info = p.evaluate("""async ([livery, preset, distAhead, lat, alt]) => {
            g.setTimeOfDay(preset);
            g.setTravelMode('fly');
            const list = t.getRailways().getTrains();
            const tr = list.find(x => x.livery === livery) || list[0];
            // Position camera ahead & to the side of the lead car looking back at a crisp 3/4 angle
            const ux = Math.sin(tr.headYaw), uz = Math.cos(tr.headYaw);
            const lx = uz, lz = -ux;
            const cx = tr.headX + ux * distAhead + lx * lat;
            const cz = tr.headZ + uz * distAhead + lz * lat;
            const gy = t.getGroundY(tr.headX, tr.headZ);
            // Aim slightly back along the 6-car train (toward car #2)
            const tx = tr.headX - ux * 8.0;
            const tz = tr.headZ - uz * 8.0;
            const ty = gy + 2.1;
            const camY = gy + alt;
            const dx = tx - cx, dz = tz - cz;
            const hDist = Math.hypot(dx, dz);
            Object.assign(g.player, {
                x: cx,
                z: cz,
                alt: Math.max(2, camY - t.getGroundY(cx, cz)),
                yaw: Math.atan2(dx, dz),
                pitch: Math.atan2(ty - camY, hDist),
            });
            for (let i = 0; i < 20; i++) { step(); await new Promise(r => requestAnimationFrame(r)); }
            const d = v.renderer.info.render;
            return {
                livery: tr.livery,
                preset,
                trainHead: [Number(tr.headX.toFixed(1)), Number(tr.headZ.toFixed(1))],
                calls: d.calls,
                triangles: d.triangles,
            };
        }""", [livery, preset, dist_ahead, lat, alt])
        p.wait_for_timeout(200)
        p.screenshot(path=out / file_name, scale='css')
        print(f'SHOT {file_name}:', info, flush=True)
        result[file_name] = info

    # 1. Classic Seibu Yellow 2000-series close-up (day)
    shoot_train('01_train_yellow_day.png', 'yellow', 'noon', dist_ahead=21.0, lat=10.5, alt=3.8)
    # 2. Modern Seibu Smile Train Stainless close-up (day)
    shoot_train('02_train_smile_day.png', 'smile', 'noon', dist_ahead=21.0, lat=10.5, alt=3.8)
    # 3. Night glowing windows + LED headsign + headlight rail beam
    shoot_train('03_train_night.png', 'yellow', 'night', dist_ahead=22.0, lat=11.0, alt=4.0)
    # 4. Mid-altitude corridor overview showing ballast, sleepers, 4 steel rails, catenary gantries & train
    shoot_train('04_rail_corridor_overview.png', 'yellow', 'noon', dist_ahead=52.0, lat=28.0, alt=26.0)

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
