from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':390,'height':844},has_touch=True)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.set_default_timeout(10000)
 def tap(k):p.locator('[data-act="'+k+'"]:visible').last.tap()
 p.goto('http://127.0.0.1:8173/iron-journey/')
 p.evaluate("""async()=>{
  const {newJourney,tick}=await import('./js/travel.mjs?v=8')
  const s=newJourney()
  for(let i=0;i<9000&&s.visits<3;i++)tick(s,.05)
  sessionStorage.test=JSON.stringify(s)
 }""")
 p.add_init_script("if(sessionStorage.test){localStorage.setItem('iron-journey-1',sessionStorage.test);sessionStorage.removeItem('test')}")
 p.reload()
 tap('party');tap('v-inn')
 p.screenshot(path='iron-journey/docs/inn.png')
 tap('v-invite:0');tap('v-plan')
 assert '空席' in p.locator('section').inner_text()
 tap('close');tap('party');tap('v-letter')
 p.screenshot(path='iron-journey/docs/letter.png')
 tap('later');p.reload();tap('party');tap('v-letter');tap('v-enlist');tap('v-hire')
 assert '雇用所' in p.locator('section').inner_text()
 assert not errors,errors
 b.close()
