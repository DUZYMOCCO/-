from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':390,'height':844},has_touch=True)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)[:180]))
 p.on('console',lambda m:errors.append(m.text[:160]) if m.type=='error' else None)
 p.set_default_timeout(16000)
 def tap(key):p.locator('[data-act="'+key+'"]:visible').last.tap()
 def shot(name):
  p.screenshot(path='iron-journey/docs/'+name+'.png')
  assert p.locator('.ij section').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
 p.goto('http://127.0.0.1:8173/iron-journey/')
 p.locator('[data-act="depart"]').tap()
 tap('pause');shot('storybook')
 tap('party');shot('roll')
 first=p.locator('[data-act="member-0"] b').inner_text()
 assert '・' in first
 tap('member-0');shot('profile')
 p.set_viewport_size({'width':320,'height':625})
 tap('gear:0');shot('small')
 tap('close');tap('party');tap('v-home');tap('v-hire');shot('recruit')
 p.reload();tap('party')
 assert first==p.locator('[data-act="member-0"] b').inner_text()
 p.set_viewport_size({'width':844,'height':390})
 tap('close');tap('journal');shot('book')
 p.goto(Path('iron-journey/docs/IRON-SQUAD-3D.html').resolve().as_uri())
 p.locator('[data-act="depart"]').tap()
 tap('party');assert '・' in p.locator('section').inner_text()
 print(errors)
 assert not errors
 b.close()
