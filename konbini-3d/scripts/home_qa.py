"""Check shift endings and capture the actual WebGL commute. Run from the game folder."""
import json,sys,base64,threading,subprocess
from pathlib import Path
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from preview import Preview
out=Path('docs/review/home')
out.mkdir(exist_ok=True)
def run(p,url):
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('response',lambda r:errors.append(str(r.url)) if r.status>=400 else None)
 p.on('console',lambda m:errors.append(m.text[:350]) if m.type=='error' or ('mihara-town' in m.text and 'skipped' in m.text) else None)
 p.add_init_script("let seed=557;Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)")
 p.goto(url)
 p.set_default_timeout(12000)
 p.locator('#k3-start-btn').click()
 p.evaluate("""async()=>{
  window.ui=(await import('./js/index.js')).default;
  window.g=ui.game;window.v=ui.view;window.t=v.store.miharaTown;
  window.home=(await import('./js/home-plan.js?v=35')).HOME;
  window.apt=(await import('./js/home-apartment.js?v=35'));
 }""")
 p.wait_for_function("t.isReady()&&t.getStreamStats().treesReady===2&&v.playerCar")
 p.evaluate("""()=>{
  cancelAnimationFrame(ui.rafId);
  window.frame=(ms=40)=>{ui.loop(ui.lastTime+ms);cancelAnimationFrame(ui.rafId)};
  window.snap=()=>{v.renderer.render(v.scene,v.camera);return ui.canvas.toDataURL('image/jpeg',.93).split(',')[1]};
  window.model=v.scene.getObjectByName('mihara_residence');
  if(!model)throw Error('Missing residence');
  window.state=()=>({day:g.day,phase:g.phase,clears:ui.stats.clears,x:g.player.x,z:g.player.z,early:g.commuteEarly});
  g.timeLeft=.01;frame();
 }""")
 assert p.locator('#k3-clear-home').is_visible()
 p.locator('#k3-clear-home').click()
 assert p.evaluate("g.phase==='commute_home' && ui.stats.clears===1")
 def save(name,s):
  (out/(name+'.jpg')).write_bytes(base64.b64decode(s))
 report={'browser':p.context.browser.version,'viewport':p.viewport_size}
 shots={208:'hospital',372:'arrival',383:'court'}
 report['shots']={}
 def capture(i,data):
  if i in shots:
   save(shots[i],data)
   report['shots'][shots[i]]=p.evaluate("({label:v.commuteLabel,calls:v.renderer.info.render.calls,triangles:v.renderer.info.render.triangles})")
 if '--movie' in sys.argv:
  from imageio_ffmpeg import get_ffmpeg_exe
  movie=subprocess.Popen([get_ffmpeg_exe(),'-loglevel','error','-y','-f','image2pipe','-framerate','25','-c:v','mjpeg','-i','pipe:0','-threads','2','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(out/'home.mp4')],stdin=subprocess.PIPE)
  try:
   for i in range(500):
    data=p.evaluate("()=>{frame();return ui.canvas.toDataURL('image/jpeg',.94).split(',')[1]}")
    capture(i+1,data)
    movie.stdin.write(base64.b64decode(data))
    if i%125==0:print('movie',i,flush=True)
  finally:
   movie.stdin.close()
   assert movie.wait()==0
 else:
  for i in shots:
   sec=i/25
   p.evaluate("s=>{g.commuteTimer=s-.04;frame()}",sec)
   p.wait_for_timeout(130)
   capture(i,p.evaluate('snap()'))
  p.evaluate("g.commuteTimer=19.96")
 for _ in range(10):p.evaluate('frame()')
 report['arrived']=p.evaluate('state()')
 assert p.evaluate("g.phase==='commute_done'&&g.player.x===home.x&&g.player.z===home.z")
 assert p.evaluate("t.getRoadMap().home[0]===home.x && t.getRoadMap().home[1]===home.z")
 p.screenshot(path=out/'result.jpg',quality=92)
 assert p.locator('#k3-cm-enter-room').is_visible()
 p.locator('#k3-cm-enter-room').click()
 p.evaluate("g.setTimeOfDay('noon');frame()")
 p.wait_for_function("(()=>{const r=v.scene.getObjectByName('ohana_apartment_704');return r&&r.children.length>30})()")
 p.wait_for_timeout(450)
 p.evaluate("for(let i=0;i<6;i++)frame()")
 assert p.evaluate("g.phase==='spectate'&&g.player.insideHome===true")
 report['room704Enter']=p.evaluate("({hud:ui.timeEl.textContent,calls:v.renderer.info.render.calls,tris:v.renderer.info.render.triangles})")
 save('room_704_living',p.evaluate('snap()'))
 p.evaluate("Object.assign(g.player,apt.APARTMENT_BALCONY_POINT);for(let i=0;i<8;i++)frame()")
 p.wait_for_timeout(200)
 report['room704Balcony']=p.evaluate("({hud:ui.timeEl.textContent,calls:v.renderer.info.render.calls})")
 save('room_704_balcony',p.evaluate('snap()'))
 assert p.locator('#k3-home-enter-btn').is_visible()
 p.locator('#k3-home-enter-btn').click()
 p.evaluate('frame()')
 assert p.evaluate("g.player.insideHome===false&&g.player.x===home.x&&g.player.z===home.z")
 p.evaluate("g.warpToStore();frame()")
 assert p.locator('#k3-warp-home').is_visible()
 p.locator('#k3-warp-home').click()
 p.evaluate('frame()')
 assert p.locator('#k3-home-enter-btn').is_visible()
 p.locator('#k3-home-enter-btn').click()
 p.evaluate('frame()')
 assert p.evaluate("g.player.insideHome===true")
 p.locator('#k3-home-enter-btn').click()
 p.evaluate('frame()')
 assert p.evaluate("g.player.insideHome===false")
 p.evaluate("g.setTimeOfDay('noon');frame()")
 p.wait_for_timeout(160)
 save('gate-day',p.evaluate('snap()'))
 for key,eye,look in [('east',[332.4,3.25,17.6],[332.5,6.55,5.9]),('aerial',[294,79,-147],[351,4,-47]),('front',[352,4,-107],[355,4,-94]),('south',[313,11,-19],[326,10,-44])]:
  save(key,p.evaluate("""([eye,look])=>{
    Object.assign(g.player,{x:eye[0],z:eye[2]});frame();
    v.camera.position.set(...eye);v.camera.lookAt(...look);v.store.syncCamera(eye[0],eye[2],800);
    return snap()
  }""",[eye,look]))
 report['model']=p.evaluate("""()=>{
  const meshes=[];
  model.traverse(o=>{if(o.isMesh)meshes.push([o.name,(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1)])});
  return {meshes,triangles:meshes.reduce((s,m)=>s+m[1],0),bounds:t.getColliders().filter(c=>c.id?.startsWith('residence_')).length};
 }""")
 p.evaluate("""()=>{Object.assign(g.player,home);frame();ui.stickVec.y=1;for(let i=0;i<36;i++)frame();ui.stickVec.y=0}""")
 report['doorStop']=p.evaluate('state()')
 assert p.evaluate('g.player.z>home.z+4 && g.player.z<home.z+6.55')
 p.locator('#k3-mode-drive').click()
 p.evaluate("frame()")
 report['dropoff']=p.evaluate("state()")
 assert p.evaluate("g.player.travelMode==='drive' && g.player.x===367.6 && v.camera.far===1800")
 p.evaluate("ui.stickVec.y=1;for(let i=0;i<34;i++)frame();ui.stickVec.y=0")
 report['departure']=p.evaluate("({...state(),speed:g.player.carSpeed,hits:g.player.damage.serial})")
 assert p.evaluate("g.player.x<357 && g.player.z< -104 && !g.player.damage.serial")
 p.locator('#k3-work-btn').click()
 p.evaluate("Object.assign(g.player,{x:0,z:4.6});frame()")
 p.locator('#k3-end-shift').click()
 p.locator('#k3-skip-commute').click()
 p.evaluate("frame()")
 report['early']=p.evaluate("state()")
 assert p.evaluate("g.commuteEarly&&g.phase==='commute_done'&&g.player.x===home.x&&ui.stats.clears===1")
 p.locator('#k3-cm-next').click()
 assert p.evaluate("g.day===1&&g.phase==='playing'")
 p.evaluate("g.day=10;g.timeLeft=.01;frame()")
 assert p.evaluate("g.phase==='commute_home'")
 p.locator('#k3-skip-commute').click()
 p.evaluate("frame()")
 report['tenth']=p.evaluate("state()")
 assert p.evaluate("g.phase==='commute_done'&&g.player.x===home.x&&ui.stats.clears===2")
 p.set_viewport_size({'width':390,'height':844})
 p.wait_for_timeout(150);p.evaluate("frame()")
 p.screenshot(path=out/'phone-layout.jpg',quality=90)
 p.locator('#k3-cm-next').click()
 assert p.evaluate("g.day===11&&g.phase==='playing'")
 p.locator('#k3-back').click()
 p.wait_for_function('ui.destroyed')
 report['errors']=errors
 print(report,flush=True)
 assert not errors
 (out/'qa.json').write_text(json.dumps(report,ensure_ascii=False,indent=1),'utf8')
with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server,sync_playwright() as pw:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist'])
 try:run(b.new_page(viewport={'width':960,'height':540}),f'http://127.0.0.1:{server.server_port}/konbini-3d/preview.html')
 finally:b.close();server.shutdown()
