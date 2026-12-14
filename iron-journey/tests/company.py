from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':390,'height':844},has_touch=True)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)[:180]))
 p.on('console',lambda m:errors.append(m.text[:160]) if m.type=='error' else None)
 p.goto('http://127.0.0.1:8173/iron-journey/')
 p.locator('[data-act="depart"]').tap()
 p.set_default_timeout(15000)
 def tap(k):p.locator('[data-act="'+k+'"]').tap()
 def state():return p.evaluate("JSON.parse(localStorage.getItem('iron-journey-1'))")
 tap('pause');tap('party');tap('command');tap('order:1')
 tap('member-0');tap('gear:0');tap('equip:0:0');tap('forge:0:0')
 assert state()['party'][0]['gear'][0]['tier']==6
 p.screenshot(path='iron-journey/docs/gear.png')
 tap('member-0');tap('close')
 p.add_init_script("""if(sessionStorage.test)localStorage.setItem('iron-journey-1',sessionStorage.test)""")
 p.evaluate("""async()=>{const {fresh,tick}=await import('./js/travel.mjs?v=6');let s=fresh();for(let j=0;j<1400;j++)tick(s,.05);sessionStorage.test=JSON.stringify(s)}""")
 p.reload();tap('journal');tap('report:0')
 p.screenshot(path='iron-journey/docs/report.png')
 assert '獲得' in p.locator('section').inner_text()
 p.evaluate("""async()=>{const {fresh,tick}=await import('./js/travel.mjs?v=6');let s=fresh();for(let j=0;j<1960;j++)tick(s,.05);sessionStorage.test=JSON.stringify(s)}""")
 p.reload();tap('pause')
 p.screenshot(path='iron-journey/docs/merchant.png')
 p.locator('.ij-alert [data-act="market"]').tap()
 tap('trade-buy');tap('trade-feast')
 assert state()['cargo']==[0] and state()['meal']
 p.screenshot(path='iron-journey/docs/market.png')
 p.evaluate("""async()=>{const {fresh,tick}=await import('./js/travel.mjs?v=6');let s=fresh();for(let j=0;j<305;j++)tick(s,.05);sessionStorage.test=JSON.stringify(s)}""")
 p.reload();tap('pause')
 p.screenshot(path='iron-journey/docs/encounter.png')
 tap('share');assert state()['others'][0]['favor']==1
 tap('route');tap('others')
 assert '水鳥の旅団' in p.locator('section').inner_text()
 p.goto(Path('iron-journey/docs/IRON-SQUAD-3D.html').resolve().as_uri())
 p.locator('[data-act="depart"]').tap()
 tap('party');tap('member-0')
 assert '鍛冶' in p.locator('section').inner_text()
 print(errors)
 assert not errors
 b.close()
