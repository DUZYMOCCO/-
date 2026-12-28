"""Local PC drive regression. Run from the game folder. No game state is saved."""
from pathlib import Path
import sys, json, math, threading, base64, subprocess
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from preview import Preview
out=Path('docs/review/roads')
out.mkdir(exist_ok=True)
def open_game(p,server,errors):
 p.on('pageerror',lambda err:errors.append(str(err)))
 p.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
 p.on('console',lambda m:errors.append(m.text[:300]) if m.type=='error' or ('skipped' in m.text and 'mihara-town' in m.text) else None)
 p.add_init_script("let seed=183;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)")
 p.goto(f'http://127.0.0.1:{server.server_port}/konbini-3d/preview.html')
 p.locator('#k3-spectate-btn').click(timeout=18000)
 p.evaluate("async()=>{window.ui=(await import('./js/index.js')).default;window.g=ui.game;window.v=ui.view;window.t=v.store.miharaTown}")
 p.wait_for_function("t.isReady() && t.isOuterReady() && v.playerCar && t.getStreamStats().treesReady===2",timeout=25000)
 if '--timing' in sys.argv:
  p.evaluate("g.setTimeOfDay('noon');window.driveStart=performance.now()")
 p.keyboard.press('2')
 p.wait_for_function("g.player.travelMode==='drive'")
 if '--timing' in sys.argv:
  live=p.evaluate('''async()=>{
   const driver=await import('./scripts/road_driver.mjs');
   const car=g.player,cmd=driver.createDriver(t.getRoadNetwork().loops[0]);
   const intervals=[],tick=()=>new Promise(requestAnimationFrame);
   const inputStart=performance.now();
   ui.stickVec.y=1;
   while(car.x<.05 && performance.now()-inputStart<10000)await tick();
   const moved=performance.now();
   let last;
   for(let i=0;i<271;i++){
     const d=cmd(car);ui.stickVec.x=d.steer;ui.stickVec.y=d.throttle;
     const now=await tick();
     if(last!==undefined)intervals.push(now-last);
     last=now;
   }
   ui.stickVec.x=ui.stickVec.y=0;
   return {fromNavigation:moved,fromMode:moved-driveStart,fromInput:moved-inputStart,
     switched:intervals.slice(0,30),cruise:intervals.slice(30),x:car.x,speed:car.carSpeed,crashes:car.damage.serial,
     drawCalls:v.renderer.info.render.calls,triangles:v.renderer.info.render.triangles};
  }''')
  for key in ('switched','cruise'):
   rows=sorted(live[key])
   live[key+'Stats']={'p95':rows[math.ceil(.95*len(rows))-1],'max':max(rows),'over50':sum(dt>50 for dt in rows)}
  assert live['x']>10
  print({k:v for k,v in live.items() if k not in ('switched','cruise')},flush=True)
  (out/'timing.json').write_text(json.dumps(live,separators=(',',':')),'utf8')
 p.evaluate("""()=>{
   cancelAnimationFrame(ui.rafId);
   g.setTimeOfDay('noon');window.car=g.player;
   window.step=()=>{ui.loop(ui.lastTime+1000/30);cancelAnimationFrame(ui.rafId)};
   window.snap=()=>{v.renderer.render(v.scene,v.camera);return ui.canvas.toDataURL('image/jpeg',.91).split(',')[1]};
 }""")

def compare(p,key):
 for name,x,z,yaw in [('school',169,16.6,1.58),('turn',378,14.1,1.58),('residential',221,-106.7,-1.57),('return',12.2,-12,-.02)]:
  p.evaluate("""([x,z,yaw])=>{
   Object.assign(car,{x,z,yaw,carYaw:yaw,pitch:-.14,carSpeed:0});
   v.chaseDist=6.2;step();
  }""",[x,z,yaw])
  for _ in range(4):
   p.wait_for_timeout(100);p.evaluate('step()')
  data=p.evaluate('snap()')
  (out/(key+'-'+name+'.jpg')).write_bytes(base64.b64decode(data))
  print(name,p.evaluate("[car.x,car.z,v.renderer.info.render.calls,v.renderer.info.render.triangles]"),flush=True)

def driving(p):
 result={}
 # Normal HUD, including the real map button in three states.
 p.evaluate('step()')
 p.locator('#k3-road-map').wait_for(state='visible')
 for key in ['whole','collapsed','near']:
  p.locator('#k3-road-map').click()
  p.evaluate('step()')
  if key!='collapsed':p.screenshot(path=out/('hud-'+key+'.jpg'),quality=91)
  else:assert p.locator('#k3-road-map').bounding_box()['width']<56
 p.set_viewport_size({'width':390,'height':844})
 p.wait_for_timeout(150)
 p.evaluate('step()')
 p.screenshot(path=out/'hud-portrait.jpg',quality=88)
 p.set_viewport_size({'width':960,'height':540})
 p.wait_for_timeout(150)
 p.evaluate("""async()=>{
   const driver=await import('./scripts/road_driver.mjs');
   const net=t.getRoadNetwork(),drain=g.drainEvents.bind(g);
   const map=document.querySelector('#k3-road-map canvas');
   const recorder=document.createElement('canvas'); recorder.width=960;recorder.height=540;
   const ctx=recorder.getContext('2d');
   window.capture=()=>{
     ctx.drawImage(ui.canvas,0,0,960,540);
     const w=map.clientWidth,h=map.clientHeight;
     ctx.fillStyle='#101c2b';ctx.fillRect(14,14,w,h);
     ctx.drawImage(map,14,14,w,h);
     return recorder.toDataURL('image/jpeg',.9).split(',')[1];
   };
   window.begin=(which)=>{
     if(which===0)g.warpToStore();
     window.cmd=driver.createDriver(net.loops[which]);
     window.stats={frames:0,meters:0,peakMiss:0,peakKmh:0,maxStepY:0,crashes:[],fallen:0,points:[],
       atStart:[car.x,car.z],width:innerWidth,shrubs:t.fixtures.filter(f=>f.kind==='garden').length,
       signs:t.fixtures.filter(f=>f.id?.startsWith('roadside')).length,initial:t.getStreamStats()};
     window.lastCursor=-1;window.stuck=0;
   };
   g.drainEvents=()=>{const list=drain();for(const e of list)if(['carImpact','carRamImpact'].includes(e.type))stats.crashes.push([stats.frames,e.id,e.kind,car.x,car.z]);return list};
   window.batch=(n,movie)=>{
     let done=false;
     for(let k=0;k<n;k++){
       const d=cmd(car),{x,z}=car;
       if(d.done || d.miss>3 || stuck>55){done=true;stats.success=d.done;break}
       if(d.cursor===lastCursor)stuck++;else stuck=0;
       lastCursor=d.cursor;
       stats.peakMiss=Math.max(stats.peakMiss,d.miss);
       const h=t.getGroundY(x,z);
       ui.stickVec.y=d.throttle;ui.stickVec.x=d.steer;
       ui.loop(ui.lastTime+50);cancelAnimationFrame(ui.rafId);
       if(stats.frames%20===0)stats.points.push([+x.toFixed(2),+z.toFixed(2),+(car.carSpeed*3.6).toFixed(1)]);
       stats.frames++;
       stats.meters+=Math.hypot(car.x-x,car.z-z);
       stats.peakKmh=Math.max(stats.peakKmh,Math.abs(car.carSpeed)*3.6);
       stats.maxStepY=Math.max(stats.maxStepY,Math.abs(t.getGroundY(car.x,car.z)-h));
       if(g.hasRagdoll)stats.fallen++;
     }
     if(done){stats.end=[car.x,car.z];stats.stream=t.getStreamStats();stats.endTime=stats.frames*.05}
     return {done,frames:stats.frames,image:movie&&!done?capture():null};
   };
 }""")
 from imageio_ffmpeg import get_ffmpeg_exe
 for which in (1,0):
  p.evaluate('begin',which)
  movie=None
  if '--movie' in sys.argv and which==1:
   movie=subprocess.Popen([get_ffmpeg_exe(),'-loglevel','error','-y','-f','image2pipe','-framerate','20','-c:v','mjpeg','-i','pipe:0','-threads','2','-c:v','libx264','-crf','19','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',str(out/'circuit.mp4')],stdin=subprocess.PIPE)
  try:
   while True:
    packet=p.evaluate('([n,movie])=>batch(n,movie)',[4 if movie else 8,bool(movie)])
    if packet['image']: movie.stdin.write(base64.b64decode(packet['image']))
    if packet['frames']%400==0:print('loop',which,packet['frames'],flush=True)
    if packet['done'] or packet['frames']>3300:break
  finally:
   if movie:
    movie.stdin.close()
    assert movie.wait()==0
  summary=p.evaluate('stats')
  print(which,{k:v for k,v in summary.items() if k not in ('points','initial')},flush=True)
  result['long' if which else 'short']=summary
  assert summary['success'] and not summary['crashes'] and summary['peakMiss']<.35
  assert summary['stream']['failed']==0
 p.keyboard.press('1')
 p.evaluate('step()')
 assert not p.locator('#k3-road-map').is_visible()
 (out/'laps.json').write_text(json.dumps(result,separators=(',',':')),'utf8')

def edge_test(p):
 # A separate staged approach to the northern edge. Leave the steering to the
 # regular game from this point onward. Samples of actual animation frame times
 # are taken first, without a forced capture rate.
 live=p.evaluate("""async()=>{
   const times=[];let last;
   ui.stickVec.y=.18;
   ui.lastTime=performance.now();ui.rafId=requestAnimationFrame(ui.loop);
   while(times.length<150){
     const now=await new Promise(requestAnimationFrame);
     if(last)times.push(now-last);
     last=now;
   }
   cancelAnimationFrame(ui.rafId);
   ui.stickVec.y=0;
   return {x:car.x,z:car.z,kmh:car.carSpeed*3.6,intervals:times,
     calls:v.renderer.info.render.calls,triangles:v.renderer.info.render.triangles};
 }""")
 intervals=sorted(live['intervals'])
 live.update(p95=intervals[math.ceil(.95*len(intervals))-1],over50=sum(dt>50 for dt in intervals))
 print('live', {k:v for k,v in live.items() if k!='intervals'},flush=True)
 p.evaluate("""()=>{
    const yaw=Math.atan2(129,-10);
    g.startSpectate();g.setTravelMode('drive');g.setTimeOfDay('noon');window.car=g.player;
    Object.assign(car,{x:457,z:12.9,yaw,carYaw:yaw,carSpeed:12});
    window.samples=[];window.startMap=t.getRoadMap().roads.length;
    window.sample=()=>{
      for(let i=0;i<6;i++){
        ui.stickVec.y=car.carSpeed<12.1?.12:0;
        step();
        samples.push([car.x,car.z,t.getGroundY(car.x,car.z),car.damage.serial]);
      }
      return car.x;
    };
 }""")
 for i in range(65):
  x=p.evaluate('sample()')
  if i in (13,32,51):
   print('edge',x,p.evaluate('t.getStreamStats().resident'),flush=True)
   if i==13:(out/'edge.jpg').write_bytes(base64.b64decode(p.evaluate('snap()')))
  if x>587:break
 data=p.evaluate("()=>({samples,stream:t.getStreamStats(),startMap,endMap:t.getRoadMap().roads.length})")
 rows=data['samples']
 result=dict(start=rows[0],end=rows[-1],maxStepY=max(abs(a[2]-b[2]) for a,b in zip(rows,rows[1:])),stream=data['stream'],startMap=data['startMap'],endMap=data['endMap'])
 print('edge',result,flush=True)
 assert rows[-1][0]>585 and rows[-1][3]==0 and result['maxStepY']<.05
 assert result['stream']['failed']==0 and any(k.startswith('r') for k in result['stream']['resident'])
 (out/'edge.json').write_text(json.dumps({'live':live,'boundary':result},separators=(',',':')),'utf8')

def run():
 with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server,sync_playwright() as pw:
  threading.Thread(target=server.serve_forever,daemon=True).start()
  b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist'])
  errors=[]
  try:
   p=b.new_page(viewport={'width':960,'height':540})
   open_game(p,server,errors)
   if '--edge' in sys.argv:edge_test(p)
   if '--drive' in sys.argv:driving(p)
   if '--compare' in sys.argv:
    key='v46' if "'4.6.0'" in Path('sw-assets.js').read_text('utf8') else 'v47'
    compare(p,key)
   p.locator('#k3-back').click()
   p.wait_for_function('ui.destroyed')
  finally:
   b.close()
   server.shutdown()
   print('errors',errors,flush=True)
  assert not errors
if __name__=='__main__':run()
