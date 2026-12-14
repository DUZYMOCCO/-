from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':390,'height':844},has_touch=True,service_workers='block')
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)[:180]))
 p.on('console',lambda m:errors.append(m.text[:160]) if m.type=='error' else None)
 p.set_default_timeout(17000)
 def tap(k):p.locator('[data-act="'+k+'"]:visible').last.tap()
 url=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:8173/iron-journey/'
 p.goto(url)
 p.evaluate("""async()=>{
 const {fresh,tick}=await import('./js/travel.mjs?v=7')
 const {equip}=await import('./js/company.mjs?v=5')
 const s=fresh();equip(s,s.party[2],0)
 Object.assign(s.party[2],{hp:0,bleed:.01});tick(s,.05);equip(s,s.party[1],0,true)
 sessionStorage.test=JSON.stringify(s)
 }""")
 p.add_init_script("localStorage.setItem('iron-journey-1',sessionStorage.test)")
 p.reload();tap('party');tap('v-home');tap('v-see:-2')
 p.wait_for_timeout(900)
 if len(sys.argv)==1:p.screenshot(path='iron-journey/docs/memorial.png')
 p.locator('canvas').tap(position={'x':195,'y':422})
 tap('member-2')
 assert '形見の行方' in p.locator('section').inner_text()
 if len(sys.argv)==1:p.screenshot(path='iron-journey/docs/remembrance.png')
 tap('member-1')
 assert '治療師' in p.locator('section').inner_text()
 tap('close');tap('v-back')
 assert '湖畔' in p.locator('h1').inner_text()
 print('Memorial and heirloom link:',errors)
 assert not errors
 b.close()
