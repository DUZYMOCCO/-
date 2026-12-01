"""Capture visual comparisons from a local run of the normal game entry point.

Requirements: Python, Playwright and Playwright Chromium (or --browser PATH).
Use --baseline REF and --output DIR to capture a Git revision under the same camera.
"""

import argparse
from base64 import b64encode
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import subprocess
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


TOOLS = Path(__file__).resolve().parent
REPO = TOOLS.parents[1]
DEFAULT_OUTPUT = TOOLS.parent / 'docs' / 'previews' / 'sol9'
ENTRY = 'zombie-rogue/js/index.js'
MOBILE = {'viewport': {'width': 852, 'height': 393}, 'device_scale_factor': 3, 'has_touch': True, 'is_mobile': True}
FIXTURE = """<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/common/css/game-ui.css">
<style>html,body,#mount{background:#17202a;margin:0;width:100%;height:100%;overflow:hidden}</style>
<div id="mount"></div><script type="module">
  import game, { previewApp } from '/zombie-rogue/js/index.js';
  import { Vector3 } from '/zombie-tps/vendor/three.module.min.js';
  await game.prepare();
  game.init(document.querySelector('#mount'), () => { window.previewReturned = true; });
  window.preview = { app: previewApp, Vector3, remove: () => game.destroy() };
</script></html>"""


class LocalHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript', '.glb': 'model/gltf-binary'}

    def log_message(self, *_args):
        pass


@contextmanager
def local_server():
    handler = partial(LocalHandler, directory=str(REPO))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()


def install_fixture(context, origin, baseline):
    cached = {}
    context.add_init_script('''() => {
      let seed = 527121;
      Math.random = () => {
        seed = (1664525 * seed + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    }''')

    def fixture(route):
        route.fulfill(status=200, content_type='text/html; charset=utf-8', body=FIXTURE)

    def sources(route):
        path = urlsplit(route.request.url).path.lstrip('/')
        if path in cached:
            body = cached[path]
        elif baseline:
            process = subprocess.run(['git', 'show', f'{baseline}:{path}'], cwd=REPO, capture_output=True)
            if process.returncode:
                route.fulfill(status=404)
                return
            body = cached[path] = process.stdout
        else:
            body = (REPO / path).read_bytes()
        if path == ENTRY:
            body += b'\nexport const previewApp = () => active;\n'
        content_type = 'text/javascript' if path.endswith(('.js', '.mjs')) else 'text/css' if path.endswith('.css') else 'model/gltf-binary' if path.endswith('.glb') else 'audio/mp4'
        route.fulfill(status=200, content_type=content_type, body=body)

    context.route(origin + '/sol9-fixture', fixture)
    context.route(re.compile(re.escape(origin) + (r'/zombie-rogue/.*' if baseline else r'/' + ENTRY + r'(?:\?.*)?$')), sources)


def attach_checks(page, ignored=None):
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def console(message):
        url = message.location.get('url', '')
        if message.type == 'error' and not (ignored and ignored(url, message.text)):
            errors.append(f'{message.text} {url}'.strip())

    def response(response):
        if response.status >= 400 and not (ignored and ignored(response.url, str(response.status))):
            errors.append(f'{response.status} {response.url}')

    page.on('console', console)
    page.on('response', response)
    return errors


def fixture_start(page, origin):
    page.goto(origin + '/sol9-fixture')
    page.wait_for_function('window.preview?.app()?.game', timeout=30000)
    page.locator('[data-field=start]').click()
    page.wait_for_function("window.preview.app().game.state === 'play'")


METRICS = '''() => {
  const g = preview.app().game;
  const gl = g.renderer.getContext();
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  const { calls, triangles, lines, points } = g.renderer.info.render;
  const { geometries, textures } = g.renderer.info.memory;
  return { calls, triangles, lines, points, geometries, textures,
    gpu: d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    drawBuffer: [gl.drawingBufferWidth, gl.drawingBufferHeight] };
}'''


STAGE = '''async (shot) => {
  const { app: activeApp, Vector3 } = preview;
  const a = activeApp(), g = a.game, f = a.field;
  if (a.actors && !(await a.actors.ready)) throw Error('survivor.glb did not finish loading');
  // Fix the simulation step and camera only in the fixture. The scene, materials,
  // animation, game objects and renderer are created by the normal game modules.
  if (!window.advancePreview) {
    cancelAnimationFrame(a.raf);
    a.last = 0;
    g.adaptQuality = () => {};
    const originalUpdate = g.updateCamera;
    window.advancePreview = (n) => {
      for (let i = 0; i < n; i++) {
        a.loop(a.last + 1000 / 60);
        cancelAnimationFrame(a.raf);
      }
    };
    g.updateWaves = () => {};
    g.updateCamera = function (...args) {
      originalUpdate.apply(this, args);
      const frame = window.previewFrame;
      if (!frame) return;
      g.camera.fov = frame.fov;
      g.camera.position.set(...frame.camera);
      g.camera.lookAt(...frame.target);
      g.camera.updateProjectionMatrix();
    };
    window.clearPreviewActors = () => {
      for (const enemy of g.zombies) g.releaseZombie(enemy);
      g.zombies.length = 0;
      f.encounters.active.length = 0;
      f.encounters.cooldown = Number.MAX_SAFE_INTEGER;
    };
    // Let the actual runtime build the house and finish decoding its existing GLB.
    window.findGirl = () => {
      let found;
      g.scene.traverse(o => { if (o.userData.glbGirl) found = o.userData.glbGirl.group; });
      return found;
    };
    document.querySelectorAll('.zr-strip,.zr-dock,.zr-bubbles,.zt-hud,.zt-touch,.zt-veil').forEach(e => e.style.setProperty('visibility', 'hidden', 'important'));
  }

  const home = f.houses.items.find(h => h.kind === 'friendly');
  const frames = {
    porch:  { camera:[0.9, 2.36, 8.3], target:[-3.2, 1.77, 0.4], fov:44, home:[-5.75, -0.2, 0.22], avatar:[-2.4, 3.25, -2.81] },
    swing:  { camera:[0.45, 1.58, 7.25], target:[-2.52, 1.04, 2.9], fov:35, home:[-5.75, -0.2, 0.22], avatar:[-2.3, 3, -2.32] },
    encounter: { camera:[4.7, 1.85, 12.1], target:[1.28, 1.12, 5.58], fov:45, home:[-5.75, -0.2, 0.22], avatar:[0.65, 8.1, 0.1] },
    defense: { camera:[1.9, 2.74, 12.7], target:[.1, 1.28, 4.0], fov:56, home:[-5.75, -0.2, 0.22], avatar:[0.65, 8.1, 0.1] },
  };
  const frame = frames[shot];
  window.previewFrame = frame;
  if (g.perchG) g.perchG.visible = false;
  [home.x, home.z, home.yaw] = frame.home;
  const otherHouseSpots = [[-35,-7], [17,-13], [-28,23], [22,22]];
  let spot = 0;
  for (const other of f.houses.items) {
    if (other === home) continue;
    [other.x, other.z] = otherHouseSpots[spot++];
    other.yaw = Math.atan2(-other.x, -other.z);
  }
  g.pos.set(frame.avatar[0], 0, frame.avatar[1]);
  g.yaw = g.yawT = frame.avatar[2];
  g.pitch = g.pitchT = 0;
  g.vy = 0;
  g.moveAmt = 0;
  a.input.reset();
  window.clearPreviewActors();

  if (shot === 'encounter' || shot === 'defense') {
    a.restore.spawnCustom('bandit', 'human', 'iron_fang', -0.93, 4.07, 2.97, true);
    a.restore.spawnCustom('walker', 'zombie', null, 2.35, 4.21, -2.98, true);
    if (shot === 'defense') {
      a.restore.spawnCustom('thief', 'human', 'night_crow', -2.39, -1.44, 0, true);
      a.restore.spawnCustom('walker', 'zombie', null, -0.28, 1.84, 0, true);
      a.restore.spawnCustom('walker', 'zombie', null, 3.21, -1.73, 0, true);
    }
    for (const actor of g.zombies) { actor.speed = 0; actor.yaw = Math.atan2(actor.x - g.pos.x, actor.z - g.pos.z); }
  }
  window.advancePreview(3);
  let spins = 0;
  while (!window.findGirl() && ++spins <= 125) {
    await new Promise(resolve => setTimeout(resolve, 40));
    window.advancePreview(1);
  }
  if (!window.findGirl()) throw Error('friendly_girl.glb did not finish loading');
  if (shot === 'swing') {
    a.input.meleeTap = true;
    window.advancePreview(11);
    if (!f.meleeCombo.activeMove || !(f.meleeCombo.swingT > 0)) throw Error('Normal input failed to trigger the combo');
  }
  // Return scene-space landmarks to make framing checks repeatable.
  const rig = a.actors?.player;
  const weapon = rig?.meleeSocket.children.find(part => part.visible) ?? g.mHold;
  const socketError = rig?.meleeSocket?.getWorldPosition(new Vector3()).distanceTo(weapon.getWorldPosition(new Vector3())) ?? null;
  if (rig && (weapon.parent !== rig.meleeSocket || socketError > 1e-6)) throw Error('Equipped weapon is detached from the right palm');
  const enemySkins = g.zombies.map(enemy => {
    let mesh = 0, detail = null;
    enemy.model.root.traverseVisible(object => {
      if (!object.isSkinnedMesh) return;
      mesh++;
      if (object.name === 'SurvivorNear') detail = 'near';
      if (object.name === 'SurvivorFar') detail = 'far';
    });
    return { faction: enemy.faction, mesh, detail };
  });
  if (rig && (shot === 'encounter' || shot === 'defense') && enemySkins.some(enemy => !enemy.mesh)) throw Error('Close encounter rendered fallback meshes');
  return { player: g.pos.toArray(), facing: g.p.root.rotation.y, girl: window.findGirl().getWorldPosition(new Vector3()).toArray(),
    gripParent: weapon.parent?.name || null, socketError,
    weaponPosition: weapon.getWorldPosition(new Vector3()).toArray(), enemies: enemySkins,
    swing: f.meleeCombo.swingT };
}'''


def gallery(browser, origin, args):
    context = browser.new_context(viewport={'width': 1440, 'height': 810}, device_scale_factor=1, service_workers='block')
    install_fixture(context, origin, args.baseline)
    frames = {}
    for shot in args.shots:
        page = context.new_page()
        errors = attach_checks(page)
        fixture_start(page, origin)
        stage = page.evaluate(STAGE, shot)
        page.locator('canvas').first.screenshot(path=str(args.output / f'{shot}.png'), timeout=30000)
        frames[shot] = {'render': page.evaluate(METRICS), 'stage': stage, 'errors': errors}
        page.close()
    context.close()
    return frames


def defense_budget(browser, origin, baseline):
    context = browser.new_context(**MOBILE, service_workers='block')
    install_fixture(context, origin, baseline)
    page = context.new_page()
    errors = attach_checks(page)
    fixture_start(page, origin)
    stage = page.evaluate(STAGE, 'defense')
    render = page.evaluate(METRICS)
    context.close()
    if render['calls'] > 100 or render['triangles'] > 250000:
        errors.append('Five-actor defense fixture exceeds the render budget')
    if not baseline and sum(actor['detail'] == 'near' for actor in stage['enemies']) != 2:
        errors.append('Compact camera did not retain two high-detail enemies')
    return {'stage': stage, 'render': render, 'errors': errors}


def compare_porch(browser, output):
    page = browser.new_page(viewport={'width': 1808, 'height': 576})
    original, updated = (b64encode(path.read_bytes()).decode() for path in [output / 'baseline' / 'porch.png', output / 'porch.png'])
    page.set_content(f'''<!doctype html><html lang="ja"><meta charset="utf-8"><style>
      * {{ box-sizing: border-box }}
      body {{ background: #171e22; color: #e9eee9; font: 600 17px system-ui; margin: 0; padding: 16px }}
      main {{ display: grid; grid-template-columns: 1fr 1fr; gap: 16px }}
      figure {{ margin: 0 }} figcaption {{ margin: 0 0 8px 2px }}
      img {{ display: block; width: 100%; border-radius: 2px }}
    </style><main>
      <figure><figcaption>刷新前</figcaption><img alt="第8弾の親切な家と主人公" src="data:image/png;base64,{original}"></figure>
      <figure><figcaption>第9弾</figcaption><img alt="第9弾の親切な家と主人公" src="data:image/png;base64,{updated}"></figure>
    </main></html>''')
    page.screenshot(path=str(output / 'porch-comparison.png'))
    page.close()


def verify_actors(page, session):
    height = '''() => {
      const { actors, game } = preview.app();
      return actors.player.root.getObjectByName('Head').getWorldPosition(new preview.Vector3()).y - game.pos.y;
    }'''
    heights = {'stand': page.evaluate(height)}
    for stance in ['crouch', 'prone', 'stand']:
        page.locator('[data-field=sneak]').tap()
        page.wait_for_function('stance => preview.app().field.stance === stance', arg=stance)
        page.wait_for_timeout(180)
        heights[stance if stance != 'stand' else 'returned'] = page.evaluate(height)
    if not heights['prone'] + 0.12 < heights['crouch'] < heights['stand'] - 0.10:
        raise RuntimeError(f'Wrong head heights during stance changes: {heights}')

    # Prime the inventory in the fixture, then use normal handbook actions to craft.
    page.evaluate('''() => {
      const f = preview.app().field;
      Object.assign(f.stock, { scrap: 30, cloth: 30, parts: 30 });
      f.arsenal.unlockedTech.push('gunsmith');
    }''')
    page.locator('[data-field=book]').tap()
    page.locator('[data-field="pick:gun:pistol"]').tap()
    page.locator('[data-field="gun:pistol"]').tap()
    page.wait_for_function("preview.app().field.arsenal.equippedGun === 'pistol'")
    page.locator('[data-field="tab:armor"]').tap()
    ids = ['cloth_hood', 'leather_vest', 'rag_cloak', 'cloth_wraps']
    for armor_id in ids:
        choice = page.locator(f'[data-field="pick:armor:{armor_id}"]')
        action = page.locator(f'[data-field="armor:{armor_id}"]')
        if not action.is_visible():
            choice.tap()
        action.tap()
    page.locator('[data-field=resume]').tap()
    page.wait_for_function("preview.app().game.state === 'play'")
    page.locator('[data-act=aim]').tap()
    page.wait_for_function('preview.app().game.aimAmt > 0.25')
    before = page.evaluate('preview.app().game.guns.pistol.ammo')
    fire = page.locator('[data-act=fire]').bounding_box()
    finger = {'x': fire['x'] + fire['width'] / 2, 'y': fire['y'] + fire['height'] / 2, 'id': 2}
    session.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [finger]})
    try:
        page.wait_for_function('before => preview.app().game.guns.pistol.ammo < before', arg=before, timeout=5000)
    finally:
        session.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    result = page.evaluate('''() => {
      const { actors, field, game } = preview.app();
      const grip = actors.player.gunSocket;
      const group = game.weapons.pistol.group;
      return { gun: field.arsenal.equippedGun, ammo: game.guns.pistol.ammo,
        gunAttached: group.parent.parent === grip && group.visible && group.parent.visible,
        armorVisible: actors.player.root.getObjectByName('SurvivorArmor').visible,
        armor: Object.values(field.armor.equipped) };
    }''')
    if result['armor'] != ids or not result['armorVisible'] or not result['gunAttached']:
        raise RuntimeError(f'Weapon or armor visuals did not follow the handbook: {result}')
    return {**result, 'ammoBefore': before, 'stanceHeadY': heights}


def mobile_smoke(browser, origin, baseline):
    context = browser.new_context(**MOBILE, service_workers='block')
    install_fixture(context, origin, baseline)
    page = context.new_page()
    errors = attach_checks(page)
    fixture_start(page, origin)
    if page.evaluate('async () => await preview.app().actors?.ready === false'):
        raise RuntimeError('Mobile fixture did not load the survivor rig')
    page.wait_for_function('preview.app().game.renderer.info.render.frame > 30')
    page.evaluate('''() => {
      const a = preview.app(), g = a.game, render = g.render;
      const frames = window.profileFrames = [];
      let previous;
      g.render = function () {
        const now = performance.now();
        render.call(this);
        const { calls, triangles } = this.renderer.info.render;
        frames.push({ frameMs: previous === undefined ? 0 : now - previous, calls, triangles });
        previous = now;
      };
      window.mobileStart = g.pos.toArray();
    }''')
    session = context.new_cdp_session(page)
    finger = {'x': 120, 'y': 219, 'id': 1}
    session.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [finger]})
    session.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{**finger, 'y': 162}]})
    page.wait_for_timeout(1400)
    session.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    page.locator('[data-act=melee]').tap()
    page.wait_for_function('preview.app().game.mN > 0')
    page.wait_for_timeout(2000)
    sample = page.evaluate('''() => {
      const { game } = preview.app();
      const movement = Math.hypot(game.pos.x - mobileStart[0], game.pos.z - mobileStart[2]);
      const calls = profileFrames.map(f => f.calls);
      const triangles = profileFrames.map(f => f.triangles);
      const frameTimes = profileFrames.map(f => f.frameMs).slice(1).sort((a, b) => a-b);
      return { movement, melee: game.mN, frames: frameTimes.length, callsMax: Math.max(...calls), trianglesMax: Math.max(...triangles),
        intervalMedianMs: frameTimes[Math.floor(frameTimes.length * 0.5)], interval95Ms: frameTimes[Math.floor(frameTimes.length * .95)] };
    }''')
    if sample['movement'] <= 0.3:
        raise RuntimeError(f'Movement did not advance: {sample}')
    page.locator('[data-field=book]').tap()
    page.wait_for_function("preview.app().game.state === 'pause'")
    page.locator('[data-field=resume]').tap()
    page.wait_for_function("preview.app().game.state === 'play'")
    metrics = page.evaluate(METRICS)
    actor_checks = verify_actors(page, session) if not baseline else None
    page.evaluate('preview.remove()')
    page.wait_for_selector('canvas', state='detached')
    context.close()
    return {'sample': sample, 'render': metrics, 'actorChecks': actor_checks, 'errors': errors}


def offline_smoke(browser, origin):
    context = browser.new_context(**MOBILE)
    page = context.new_page()
    offline = False
    metadata = set()

    def optional_metadata(url, message):
        if offline and '/sw-assets.js' in url and '503' in message:
            metadata.add(urlsplit(url).path)
            return True
        return False

    errors = attach_checks(page, ignored=optional_metadata)
    page.goto(origin + '/')
    page.wait_for_function('Boolean(navigator.serviceWorker.controller)', timeout=120000)
    # Check the actual project's manifest declarations as well as the cache contents.
    manifest = (TOOLS.parent / 'sw-assets.js').read_text(encoding='utf-8')
    expected_models = ['/zombie-rogue/' + path for path in sorted(set(re.findall(r"(assets/models/[^'\"]+\.glb)", manifest)))]
    page.locator('[data-game-id=zombie-rogue]').tap()
    page.locator('[data-field=start]').tap()
    page.wait_for_selector('.zr-strip:visible')
    assets = page.evaluate('''async () => {
      const names = (await caches.keys()).filter(k => k.startsWith('game-zombie-rogue-'));
      const cache = await caches.open(names[0]);
      const urls = (await cache.keys()).map(r => new URL(r.url).pathname);
      return { cache: names[0], models: [...new Set(urls.filter(u => u.includes('/assets/models/')))].sort() };
    }''')
    if assets['models'] != expected_models:
        raise RuntimeError(f'Expected {expected_models}; cache contains {assets["models"]}')
    context.set_offline(True)
    offline = True
    try:
        page.goto(origin + '/')
        page.locator('[data-game-id=zombie-rogue]').tap()
        page.locator('[data-field=start]').tap()
        page.wait_for_selector('.zr-strip:visible')
        page.wait_for_function('''paths => paths.every(path => performance.getEntriesByType('resource').some(entry =>
          new URL(entry.name).pathname === path))''', arg=expected_models)
        status = page.evaluate('''async (models) => Promise.all(models.map(async url => {
          const res = await fetch(url);
          return [url, res.status, (await res.arrayBuffer()).byteLength];
        }))''', assets['models'])
    finally:
        context.set_offline(False)
    context.close()
    if not status or any(code != 200 or size <= 0 for _url, code, size in status):
        raise RuntimeError(f'Models failed offline: {status}')
    return {'cache': assets['cache'], 'offlineModels': status, 'offlineVersionBadgesNotCached': sorted(metadata), 'errors': errors}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', type=Path, help='Chromium executable path')
    parser.add_argument('--baseline', help='Git tree reference for baseline game files')
    parser.add_argument('--output', type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument('--shots', nargs='*', choices=['porch', 'swing', 'encounter'], default=['porch', 'swing', 'encounter'])
    parser.add_argument('--angle', choices=['d3d11', 'swiftshader'], help='Select a Chromium ANGLE backend')
    parser.add_argument('--mobile', action='store_true', help='Also test landscape touch controls and record live render counters')
    parser.add_argument('--offline', action='store_true', help='Also verify the real hub and service worker offline')
    parser.add_argument('--compare', action='store_true', help='Pair porch.png with baseline/porch.png')
    parser.add_argument('--defense', action='store_true', help='Measure a landscape view with the defense target of five enemies')
    args = parser.parse_args()
    args.output = args.output.resolve()
    if not args.output.is_relative_to(TOOLS.parent):
        parser.error('Output directory must be under zombie-rogue')
    args.output.mkdir(parents=True, exist_ok=True)
    flags = ['--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio', '--enable-unsafe-swiftshader']
    if args.angle:
        flags.append(f'--use-angle={args.angle}')
    with local_server() as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.browser, args=flags)
        results = gallery(browser, origin, args)
        if args.compare:
            compare_porch(browser, args.output)
        if args.mobile:
            results['mobile'] = mobile_smoke(browser, origin, args.baseline)
        if args.defense:
            results['defense'] = defense_budget(browser, origin, args.baseline)
        if args.offline:
            results['offline'] = offline_smoke(browser, origin)
        browser.close()
    print(json.dumps(results, ensure_ascii=False, indent=2))
    return 1 if any(frame['errors'] for frame in results.values()) else 0


if __name__ == '__main__':
    raise SystemExit(main())
