"""Exercise the real spectator UI without writing user saves or using a live server."""
from road_qa import open_game, Preview, ThreadingHTTPServer, threading, sync_playwright, Path, json, base64

out=Path('docs/review/city')
out.mkdir(exist_ok=True)

def run(p,server):
    errors=[];requests=[]
    p.on('request',lambda r:requests.append(r.url.split('/')[-1]) if '/map/plan/' in r.url else None)
    open_game(p,server,errors)
    p.set_default_timeout(7000)
    p.evaluate("step()")
    assert not requests,requests
    panel=p.locator('.k3-plan')
    select=panel.locator('select')
    def click(action): panel.locator('[data-do='+action+']').click()
    def snap(name):
        p.wait_for_timeout(160)
        p.screenshot(path=out/(name+'.jpg'),quality=93,scale='css')
    p.locator('#k3-plan-btn').click()
    p.wait_for_function("document.querySelector('.k3-plan select').options.length===166")
    snap('city')
    result={'overview':sorted(requests)}
    assert not any(r.startswith('outer') for r in requests)
    before=p.evaluate("[car.x,car.z,car.travelMode]")
    p.keyboard.down('w');p.keyboard.press('3')
    p.evaluate("for(let i=0;i<8;i++)step()")
    p.keyboard.up('w')
    assert p.evaluate("[car.x,car.z,car.travelMode]")==before
    click('here')
    p.wait_for_timeout(100)
    result['here']=panel.locator('.kp-readout').inner_text()
    print(result,flush=True)
    assert '美原町' in result['here']
    # The starting car is in a road gap. Pick the shop lot 17 m to the west.
    b=panel.locator('canvas').bounding_box()
    scale=min(1.35,max(.35,min(b['width'],b['height'])/545))
    p.touchscreen.tap(b['x']+b['width']/2-17*scale,b['y']+b['height']/2-2*scale)
    p.wait_for_timeout(100)
    result['picked']=panel.locator('.kp-readout').inner_text()
    print(result['picked'],flush=True)
    assert 'ゲーム内街区' in result['picked']
    snap('mihara')
    # Pan / zoom the canvas. No map interaction should move the driver.
    p.mouse.move(570,330)
    p.mouse.down();p.mouse.move(648,276,steps=6);p.mouse.up()
    p.mouse.wheel(0,-250)
    p.wait_for_timeout(100)
    assert p.evaluate("[car.x,car.z,car.travelMode]")==before
    select.select_option(label='東所沢一丁目')
    p.wait_for_function("performance.getEntriesByType('resource').some(r=>r.name.includes('/plan/outer.json'))")
    p.wait_for_timeout(110)
    result['far']=panel.locator('.kp-readout').inner_text()
    assert '東所沢一丁目' in result['far'] and '広域計画 37' in result['far']
    assert select.locator('option').evaluate_all("options=>new Set(options.map(o=>o.text)).size") == 166
    p.set_viewport_size({'width':390,'height':844})
    p.wait_for_timeout(120)
    click('in')
    snap('east')
    for w,h in [(390,844),(844,390)]:
        p.set_viewport_size({'width':w,'height':h})
        p.wait_for_timeout(120)
        assert panel.evaluate("el=>el.scrollWidth<=el.clientWidth+1 && el.scrollHeight<=el.clientHeight+1")
    p.keyboard.press('m')
    assert not panel.is_visible()
    p.set_viewport_size({'width':1080,'height':660})
    p.evaluate("""()=>{
        window.plan=v.scene.getObjectByName('tokorozawa_plan');
        g.setTravelMode('fly');
        Object.assign(car,{x:-800,z:-735,alt:350,yaw:.15,pitch:-1.34});
        for(let i=0;i<44;i++)step();
    }""")
    result['air']=p.evaluate("({tiles:plan.children.length,pos:[car.x,car.z,car.alt],mode:car.travelMode})")
    print(result,errors,flush=True)
    assert result['air']['tiles']>2
    (out/'ground.jpg').write_bytes(base64.b64decode(p.evaluate('snap()')))
    p.keyboard.press('m')
    panel.locator('input').uncheck()
    click('close')
    p.evaluate("step()")
    assert p.evaluate('plan.children.length===0')
    p.keyboard.press('m')
    panel.locator('input').check()
    p.keyboard.press('Escape')
    p.evaluate("g.setTravelMode('drive');step();step()")
    assert p.evaluate("car.travelMode==='drive' && plan.children.length>0")
    p.locator('#k3-work-btn').click()
    p.evaluate('step()')
    p.keyboard.press('m')
    assert p.evaluate("g.phase==='playing' && !plan.children.length && !ui.cityPlan.open")
    assert not p.locator('#k3-plan-btn').is_visible()
    p.locator('#k3-back').click()
    p.wait_for_function('ui.destroyed')
    assert p.evaluate("!plan.parent && !plan.children.length && !document.querySelector('.k3-plan')")
    assert not errors,errors
    result.update(requests=sorted(requests),errors=errors)
    (out/'qa.json').write_text(json.dumps(result,indent=2,ensure_ascii=False),'utf8')

with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server,sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist'])
    try:run(b.new_page(viewport={'width':1080,'height':660},has_touch=True,device_scale_factor=1.25),server)
    finally:b.close();server.shutdown()
