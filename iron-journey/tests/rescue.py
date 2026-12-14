from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':390,'height':844},has_touch=True)
 p.on('pageerror',lambda e:print('ERROR',e))
 p.on('console',lambda m:print(m.text[:750]) if m.type=='error' else None)
 p.goto('http://127.0.0.1:8173/iron-journey/')
 for name,land,t in [('found',0,19),('escort',0,30),('home',0,43)]:
  p.evaluate("""async ([land,t])=>{
   const {newJourney,tick}=await import('./js/travel.mjs?v=8')
   const s=newJourney();s.land=land
   for(let j=0;j<t*20;j++)tick(s,.05)
   sessionStorage.setItem('test',JSON.stringify(s))
  }""",[land,t])
  p.add_init_script("localStorage.setItem('iron-journey-1',sessionStorage.getItem('test'))")
  p.reload()
  p.wait_for_timeout(1100)
  p.screenshot(path='iron-journey/docs/'+name+'.png')
 b.close()
