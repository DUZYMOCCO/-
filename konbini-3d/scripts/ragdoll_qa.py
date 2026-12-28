"""Record the game loop at fixed time steps. Only the review camera and initial conditions are staged."""
from preview import Preview
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from pathlib import Path
from imageio_ffmpeg import get_ffmpeg_exe
import base64,threading,json,math,subprocess,sys
out=Path('docs/review/ragdoll')
out.mkdir(exist_ok=True)
def save_report(report):
 # Keep file:// playback self-contained, including after a new take with different timings.
 scenes=[]
 start=0
 for key,title in [('street','学校前の通行人'),('shop','店前の買い物客')]:
  rows=report[key]['frames']
  hit,rest,walk=[next(i for i,f in enumerate(rows) if f['phase']==phase) for phase in ('physics','rising','walking')]
  travel=math.dist(rows[hit]['hip'][::2],rows[rest]['hip'][::2])
  scenes.append(dict(key=key,name=title,start=start,hit=hit,rest=rest,walk=walk,
                     speed=round(report[key]['start'][2]*3.6,1),travel=round(travel,2)))
  start+=len(rows)
 (out/'record.json').write_text(json.dumps(report,separators=(',',':')),'utf8')
 take=json.dumps(dict(scenes=scenes,frames=start),ensure_ascii=False,indent=2)
 (out/'timing.js').write_text('const take='+take+';\n','utf8')
def run(p):
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
 p.on('console',lambda m:errors.append(m.text[:300]) if m.type=='error' else None)
 p.add_init_script("let seed=183;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)")
 p.goto(f'http://127.0.0.1:{server.server_port}/konbini-3d/preview.html')
 p.locator('#k3-spectate-btn').click(timeout=15000)
 p.evaluate("async()=>{window.ui=(await import('./js/index.js')).default}")
 p.wait_for_function("ui.view.store.miharaTown.isReady() && ui.view.playerCar && ui.view.store.miharaTown.getStreamStats().treesReady===2",timeout=20000)
 p.keyboard.press('2')
 p.wait_for_function("ui.game.player.travelMode==='drive'")
 p.evaluate("""()=>{
   cancelAnimationFrame(ui.rafId);
   window.g=ui.game;window.v=ui.view;window.r=v.ragdolls;window.t=v.store.miharaTown;
   window.step=()=>{ui.loop(ui.lastTime+1000/30);cancelAnimationFrame(ui.rafId)};
   window.setup=shop=>{
     g.startSpectate();g.setTravelMode('drive');g.setTimeOfDay('noon');
     g.spawnTimer=g.nuisanceTimer=60;r.reset();v.store.restoreAllBuildings();
     const car=g.player;
     if(shop){
       const c=g.spawnNormalCustomer();Object.assign(c,{x:.21,z:9.3,yaw:Math.PI,targetX:0,targetZ:2,heightScale:1});
       window.x=0;window.z=9.3;
       Object.assign(car,{x:0,z:13.3,carYaw:Math.PI,yaw:Math.PI,carSpeed:11.8});
     }else{
       const a=v.scene.getObjectByName('life_ped_torso').instanceMatrix.array;
       // Check the tested car's entire approach against props including the new gate reflectors.
       // During the reset pass the pedestrians have walked on since the first take.
       const p=Array.from({length:56},(_,i)=>[a[16*i+12],a[16*i+14]])
         .filter(([x,z])=>x>28 && x<365 && z>23.7 && z<26.4 &&
            !t.fixtures.some(b=>b.x+b.w>x-5.8 && b.x-b.w<x+1.5 && Math.abs(b.z-z+.29)<b.l+.96))
         .sort(([x],[u])=>Math.abs(x-80)-Math.abs(u-80))[0];
       if(!p)throw Error('No pedestrian with a clear approach');
       [window.x,window.z]=p;
       Object.assign(car,{x:x-3.55,z:z-.29,carYaw:Math.PI/2,yaw:Math.PI/2,carSpeed:11.5});
     }
     window.shop=shop;window.actor=null;window.prev='';window.thuds=0;
     return [x,z,car.carSpeed];
   };
   const drain=g.drainEvents.bind(g);
   g.drainEvents=()=>{const e=drain();thuds+=e.filter(a=>a.type==='ragdollThud').length;return e};
   window.frame=(capture)=>{
     const car=g.player;
     if(!shop && actor)car.carSpeed=Math.max(0,car.carSpeed-26/30);
     step();
     const d=[...r.active.values()].find(o=>o.shop===shop);
     if(d)actor=d.actor;
     const phase=d?.phase||(actor?'walking':'approach');
     const state={phase,...r.stats(),thuds};
     if(d){
       const a=d.parts;
       state.hip=a.hips.origin.toArray();state.head=a.head.origin.toArray();
       state.contacts=d.contacts;
       state.elbow=a.armL.q.angleTo(a.foreL.q);
       state.knee=a.legR.q.angleTo(a.shinR.q);
       state.error=Math.max(0,...d.joints.map(j=>j.bodyA.pointToWorldFrame(j.pivotA).distanceTo(j.bodyB.pointToWorldFrame(j.pivotB))));
     }
     if(shop && actor){
       const rig=v.customerMeshes.get(actor.uid);
       state.rendered=rig?.physical||false;
       if(d&&rig){
         const tip=rig.armR.hand.position.clone();
         rig.armR.hand.getWorldPosition(tip);
         state.handError=tip.distanceTo(d.parts.handR.origin);
       }
     }
     if(capture || prev!==phase){
       const cam=v.camera,gy=v.store.getGroundY(x,z);
       if(shop){cam.position.set(3.82,2.84,7.62);cam.lookAt(.64,.67,6.64);}
       else {cam.position.set(x+2.28,gy+3.44,z-3.3);cam.lookAt(x+1.86,gy+.63,z-.21);}
       v.store.setBlastPreview(0,0,0,1,0,false);
       v.renderer.render(v.scene,cam);
       state.shot=ui.canvas.toDataURL('image/jpeg',.94).split(',')[1];
     }
     prev=phase;
     return state;
   };
 }""")
 report={}
 for name in ['street','shop']:
  start=p.evaluate('setup',name=='shop')
  print(name,start,flush=True)
  rows=[];last='';seen=set();end=185
  for i in range(185):
   state=p.evaluate('frame',bool(movie) or i==12)
   picture=state.pop('shot',None)
   if movie:movie.stdin.write(base64.b64decode(picture))
   phase=state['phase']
   if phase!=last:
    print(i,state,flush=True);last=phase;seen.add(phase)
    if phase=='walking':end=i+18
   if movie and picture and (i==12 or (phase in ('rising','walking') and rows[-1]['phase']!=phase)):
    shot='impact' if i==12 else 'rest' if phase=='rising' else 'return'
    (out/f'{name}-{shot}.jpg').write_bytes(base64.b64decode(picture))
   rows.append(state)
   if i>=end:break
  report[name]={'start':start,'phases':sorted(seen),'frames':rows}
  print(name,len(rows),'error',max(a.get('error',0) for a in rows),'hand',max(a.get('handError',0) for a in rows),flush=True)
 print('errors',errors,flush=True)
 assert not errors
 for shop in (False,True):
  p.evaluate('setup',shop)
  p.evaluate("()=>{for(let i=0;i<10;i++)frame(false)}")
  assert p.evaluate("r.active.size>0 && g.canRestore()")
  p.locator('#k3-restore-btn').click()
  state=p.evaluate("()=>{step();return {...r.stats(),cleared:!r.world,live:g.hasRagdoll}}")
  print('reset',state,flush=True)
  assert not state['active'] and state['cleared'] and not state['live']
  report['shop' if shop else 'street']['reset']=state
 p.locator('#k3-back').click()
 p.wait_for_function('ui.destroyed')
 for row in report.values():
  assert row['phases']==['approach','physics','rising','walking']
  assert max(a.get('handError',0) for a in row['frames'])<.001
  assert max(a['thuds'] for a in row['frames'])>0
  assert all((f['bodies'],f['joints'])==(16,15) for f in row['frames'] if f['phase']=='physics')
  assert all(row['frames'][-1][key]==0 for key in ('bodies','joints','active','surfaces'))
  assert max(f.get('error',0) for f in row['frames'])<.12
 assert not errors
 assert all(f.get('rendered') for f in report['shop']['frames'] if f['phase'] in ('physics','rising'))
 return report
if __name__=='__main__':
 with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server,sync_playwright() as pw:
  threading.Thread(target=server.serve_forever,daemon=True).start()
  b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist'])
  movie=None
  try:
   if '--movie' in sys.argv:
    movie=subprocess.Popen([get_ffmpeg_exe(),'-loglevel','error','-y','-f','image2pipe','-framerate','30','-c:v','mjpeg','-i','pipe:0','-threads','2','-c:v','libx264','-crf','18','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',str(out/'ragdoll.mp4')],stdin=subprocess.PIPE)
   report=run(b.new_page(viewport={'width':960,'height':540}))
  finally:
   b.close();server.shutdown()
   if movie:
    movie.stdin.close()
    assert movie.wait()==0
 if movie:save_report(report)
