"""Run from tokorozawa-drive with python -B scripts/shop_qa.py."""
import functools, http.server, threading, base64
from pathlib import Path
from playwright.sync_api import sync_playwright

class Server(http.server.ThreadingHTTPServer):
    request_queue_size=64

class Local(http.server.SimpleHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*args): pass

out=Path('docs/review/shops')
out.mkdir(parents=True,exist_ok=True)
errors=[]
def check(p,url):
    p.on('requestfailed',lambda req:print(req.url,req.failure,flush=True))
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    p.goto(url+'/tokorozawa-drive/preview.html',wait_until='domcontentloaded')
    p.click('#k3-start-btn',timeout=60000)
    p.click('#k3-menu-btn')
    p.click('#k3-warp-shops')
    p.evaluate("""async()=>{
      const app=(await import('/tokorozawa-drive/js/index.js?v=72')).default;
      window.app=app;window.g=app.game;window.v=app.view;window.t=v.store.miharaTown;
      window.draw=(dt=.016)=>v.render(g,dt);
      window.drive=(await import('/tokorozawa-drive/js/drive.js?v=67')).driveStep;
      const {shopPoint,shopPlan}=await import('/tokorozawa-drive/js/shop-plan.js?v=67');
      const rows=(await import('/tokorozawa-drive/assets/map/shop-streets.js?v=67')).default;
      window.lot=shopPlan(rows.find(r=>r[0]===91942&&r[1]===-12392));
      window.pt=(u,z)=>shopPoint(lot,u,z);
      g.setTimeOfDay('noon');
    }""")
    p.wait_for_function("t.isReady()&&t.isOuterReady()&&t.getPlaceholderHouses()&&t.shops.stats().pages>0",timeout=60000)
    p.wait_for_timeout(900)
    print('boot',p.evaluate("""()=>{
      cancelAnimationFrame(app.rafId);
      window.photo=(u,z,aim=0)=>{let a=pt(u,z);
        draw();const y=t.getGroundY(lot.x,lot.z);
        v.camera.position.set(a.x,y+2.05,a.z);
        const b=pt(aim,0);v.camera.lookAt(b.x,y+2.08,b.z);
        v.renderer.render(v.scene,v.camera);
        return v.renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1]};
      return [g.player.x,g.player.z,t.shops.stats()];
    }"""),errors,flush=True)
    p.screenshot(path=str(out/'drive.jpg'),quality=91)
    def photo(name,params):
        data=p.evaluate('photo('+params+')')
        (out/(name+'.jpg')).write_bytes(base64.b64decode(data))
    photo('intact','-3.9,7.5')
    print('drive',p.evaluate('''()=>{
      const times=[];
      for(let i=0;i<40;i++){
        const a=i*.7;g.teleportDrive(922.16+a*Math.sin(.373),-139.73+a*Math.cos(.373),.373);
        const start=performance.now();draw();times.push(performance.now()-start);
      }
      times.sort((a,b)=>a-b);
      return {median:times[19],p95:times[37],slow:times.filter(x=>x>50).length,
        calls:v.renderer.info.render.calls,triangles:v.renderer.info.render.triangles};
    }'''),flush=True)
    print('entry',p.evaluate("""()=>{
      window.hit=(u,speed,n)=>{
        let a=pt(u-1,5.5);
        g.teleportDrive(a.x,a.z,lot.yaw+Math.PI-.17);
        g.player.carSpeed=speed;
        window.advance=n=>{for(let i=0;i<n;i++){
          g.roadBodies=v.store.roadBodies(g.player.x,g.player.z);
          drive(g,1/60);
        } draw();};
        advance(n);
      };
      window.depth=()=> (g.player.x-lot.x)*Math.sin(lot.yaw)+(g.player.z-lot.z)*Math.cos(lot.yaw);
      hit(lot.parts[0].u,12,36);
      const d=depth();g.player.carSpeed=-6;advance(66);
      const back=depth();
      g.teleportDrive(0,16.8,1.57);draw();
      const evicted=t.shops.stats();
      g.teleportDrive(922.16,-139.73,.373);draw();
      const state=t.shops.stats();
      if(JSON.parse(localStorage.getItem('tokorozawa-drive.shop-breaks.1'))[0][1]!==1)throw Error('save');
      if(d>=0||back<5||JSON.stringify(state.damage)!==JSON.stringify([[lot.id,1]]))
        throw Error(JSON.stringify([d,back,state]));
      return {d,back,evicted,state};
    }"""),flush=True)
    p.evaluate('''async()=>{
      const T=await import('/tokorozawa-drive/vendor/r188/three.module.min.js');
      const {createShopStreets}=await import('/tokorozawa-drive/js/shop-streets.js?v=67');
      const fresh=createShopStreets(T,new T.Group(),()=>0,null,null);
      if(JSON.stringify(fresh.stats().damage)!==JSON.stringify([[lot.id,1]]))throw Error('reload');
      fresh.dispose();
      for(let i=0;i<8;i++)draw(.1);
    }''')
    photo('opening','-3.9,7.5')
    print('post',p.evaluate("""()=>{
      hit(0,21,16);
      for(let i=0;i<8;i++)draw(.1);
      if(!(t.shops.stats().damage[0][1]&8))throw Error('post');
      return t.shops.stats();
    }"""),flush=True)
    p.evaluate("g.teleportDrive(922.16,-139.73,.373);draw()")
    photo('broken','-3.9,7.5')
    print('wall',p.evaluate("""()=>{
      hit(lot.parts[0].u,24,30);
      for(let i=0;i<8;i++)draw(.1);
      if(!(t.shops.stats().damage[0][1]&512))throw Error('rear wall');
      g.teleportDrive(922.16,-139.73,.373);draw();
      return t.shops.stats();
    }"""),flush=True)
    photo('wall','-3.1,5,-1.9')
    print('restore',p.evaluate("""()=>{
      g.teleportDrive(922.16,-139.73,.373);
      v.restoreTown(g);draw();
      if(t.shops.damaged||localStorage.getItem('tokorozawa-drive.shop-breaks.1'))throw Error('restore');
      g.setTimeOfDay('night');draw();return t.shops.stats();
    }"""),flush=True)
    photo('night','-9,7.5')
    p.set_viewport_size({'width':390,'height':844})
    p.evaluate('''()=>{
      v.resize(innerWidth,innerHeight);g.setTimeOfDay('evening');
      g.teleportDrive(922.16,-139.73,.373);draw();app.syncHUD();
    }''')
    p.screenshot(path=str(out/'portrait.jpg'),quality=90)
    assert not errors,errors

with Server(('127.0.0.1',0),functools.partial(Local,directory=str(Path.cwd().parent))) as srv:
    threading.Thread(target=srv.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel='chromium',headless=True,args=['--ignore-gpu-blocklist','--no-first-run'])
            try: check(browser.new_page(viewport={'width':1080,'height':608}),f'http://127.0.0.1:{srv.server_port}')
            finally: browser.close()
    finally:
        srv.shutdown()
        print('errors',errors[:4],flush=True)
