from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':390,'height':844},has_touch=True)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)[:180]))
 p.on('console',lambda m:errors.append(m.text[:160]) if m.type=='error' else None)
 p.set_default_timeout(14000)
 def tap(key):
  p.locator('[data-act="'+key+'"]:visible').last.tap()
 def state():return p.evaluate("JSON.parse(localStorage.getItem('iron-journey-1'))")
 p.goto('http://127.0.0.1:8173/iron-journey/')
 p.locator('[data-act="depart"]').tap()
 tap('route');tap('guild');tap('guild-job:kill')
 assert state()['guild']['active']['type']=='kill'
 tap('close');tap('party');tap('v-home');tap('v-hire');tap('v-buy:0')
 assert state()['gold']==120
 p.screenshot(path='iron-journey/docs/hire.png')
 tap('v-plan');tap('v-pick:33');tap('v-swap:33:2')
 assert len(state()['village']['plans'])==1
 tap('v-home');tap('v-build');tap('v-up:0');tap('v-home')
 assert state()['gold']==0
 tap('v-see')
 p.wait_for_timeout(1300)
 p.screenshot(path='iron-journey/docs/farm.png')
 tap('hide');p.set_viewport_size({'width':874,'height':402})
 p.wait_for_timeout(700)
 p.screenshot(path='iron-journey/docs/farm-wide.png')
 p.locator('canvas').tap(position={'x':300,'y':110})
 tap('v-back');tap('pause')
 assert '湖畔' in p.locator('h1').inner_text()
 p.reload();tap('party');tap('v-home');tap('member-33');tap('v-see:33')
 assert len(state()['village']['plans'])==1
 p.screenshot(path='iron-journey/docs/worker.png')
 p.goto(Path('iron-journey/docs/IRON-SQUAD-3D.html').resolve().as_uri())
 p.locator('[data-act="depart"]').tap()
 tap('party');tap('v-home');tap('v-see')
 assert '川辺' in p.locator('h1').inner_text()
 print(errors)
 assert not errors
 b.close()
