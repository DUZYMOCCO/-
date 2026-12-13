from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':844,'height':390},has_touch=True)
 p.on('pageerror',lambda e:print('ERROR',e))
 p.on('console',lambda m:print(m.text[:750]) if m.type=='error' else None)
 p.goto('http://127.0.0.1:8173/iron-journey/')
 for name,land,t in [('camp',0,99),('fight',4,33),('snow',2,60),('flowers',3,17),('sunset',1,79)]:
  p.evaluate("""async ([land,t])=>{
   const {fresh,tick}=await import('./js/travel.mjs?v=1')
   const s=fresh();s.land=land
   for(let j=0;j<t*20;j++)tick(s,.05)
   sessionStorage.setItem('test',JSON.stringify(s))
  }""",[land,t])
  p.add_init_script("localStorage.setItem('iron-journey-1',sessionStorage.getItem('test'))")
  p.reload()
  p.wait_for_timeout(1100)
  p.screenshot(path='iron-journey/docs/'+name+'.png')
 b.close()
