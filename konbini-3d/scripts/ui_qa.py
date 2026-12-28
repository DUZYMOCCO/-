from preview import Preview
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from pathlib import Path
import threading,json
with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server,sync_playwright() as pw:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 url=f'http://127.0.0.1:{server.server_port}/konbini-3d/preview.html'
 b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist'])
 try:
  p=b.new_page(viewport={'width':960,'height':540})
  errors=[]
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
  p.goto(url)
  p.locator('#k3-spectate-btn').click()
  p.evaluate("""async()=>{window.ui=(await import('./js/index.js')).default}""")
  p.wait_for_function("ui.game.phase==='spectate' && ui.view.store.miharaTown.isReady()")
  p.keyboard.press('2')
  p.keyboard.down('w')
  p.wait_for_function("ui.game.player.x>5",timeout=10000)
  p.keyboard.up('w')
  p.keyboard.press('3')
  p.wait_for_function("ui.game.player.travelMode==='fly'")
  p.keyboard.press('1')
  p.wait_for_function("ui.game.player.travelMode==='walk'")
  p.evaluate("""()=>{ui.game.setTimeOfDay('noon');Object.assign(ui.game.player,{x:99,z:18.7,yaw:Math.PI,pitch:.12})}""")
  p.wait_for_function("ui.view.lastBlastPreview?.hit?.building?.id==='pavilion'")
  p.locator('#k3-blast-btn').click()
  p.wait_for_function("ui.view.store.miharaTown.getPavilion().phase==='settled'")
  p.locator('#k3-restore-btn').click()
  p.wait_for_function("ui.view.store.miharaTown.getPavilion().phase==='whole'")
  result=p.evaluate("""async()=>{
    const s=(await import('./js/sfx.js?v=23')).getSfxDebugState();
    return {phase:ui.game.phase,mode:ui.game.player.travelMode,budget:ui.game.sales,destroyed:ui.game.destroyedBuildings,decoded:s.decodedIds.filter(k=>['glass_fall','panel_land'].includes(k)),audioContext:s.ctxState,stream:ui.view.store.miharaTown.getStreamStats()};
  }""")
  result['errors']=errors
  print(result,flush=True)
  assert not errors and result['destroyed']==0 and len(result['decoded'])==2
  p.locator('#k3-back').click()
  p.wait_for_function('ui.destroyed')
  Path('docs/review/ui.json').write_text(json.dumps(result,indent=2),'utf8')
 finally:b.close();server.shutdown()
