from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
 p=b.new_page(viewport={'width':402,'height':874},has_touch=True)
 p.on('pageerror',lambda e:print('ERROR',e))
 p.on('console',lambda m:print(m.text[:750]) if m.type=='error' else None)
 p.goto('http://127.0.0.1:8173/iron-journey/')
 p.locator('[data-act="depart"]').tap()
 p.wait_for_timeout(1800)
 p.screenshot(path='iron-journey/docs/morning.png')
 p.set_viewport_size({'width':874,'height':402})
 p.wait_for_timeout(700)
 p.screenshot(path='iron-journey/docs/trail.png')
 b.close()
