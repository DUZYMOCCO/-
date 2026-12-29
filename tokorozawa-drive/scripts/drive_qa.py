"""Exercise the actual drive loop in local Chromium. No persistent browser profile."""
from preview import Preview
from http.server import ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from pathlib import Path
import base64, threading, json, subprocess, sys
from imageio_ffmpeg import get_ffmpeg_exe

out=Path('docs/review/drive')
check_only='--check' in sys.argv
if not check_only:out.mkdir(exist_ok=True)
def run(p):
 errors=[]
 report={}
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
 p.on('console',lambda m:errors.append(m.text[:300]) if m.type=='error' else None)
 p.add_init_script("let seed=183;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)")
 p.add_init_script("""{
   const connect=AudioNode.prototype.connect;
   AudioNode.prototype.connect=function(dest,...args){
     if(dest===this.context.destination && this instanceof DynamicsCompressorNode){
       window.mix=this.context.createMediaStreamDestination();
       connect.call(this,window.mix);
     }
     return connect.call(this,dest,...args);
   }
 }""")
 p.goto(f'http://127.0.0.1:{server.server_port}/konbini-3d/preview.html')
 p.locator('#k3-spectate-btn').click(timeout=12000)
 p.evaluate("async()=>{window.ui=(await import('./js/index.js')).default}")
 p.wait_for_function("ui.view.store.miharaTown.isReady()&&ui.view.playerCar&&ui.view.store.miharaTown.getStreamStats().treesReady===2",timeout=18000)
 p.keyboard.press('2')
 p.keyboard.down('w')
 p.wait_for_function("ui.game.player.x>3",timeout=6000)
 p.keyboard.up('w')
 p.evaluate("""()=>{
   cancelAnimationFrame(ui.rafId);
   window.g=ui.game;window.player=g.player;window.v=ui.view;window.t=v.store.miharaTown;
   g.setTimeOfDay('noon');
   window.log=[];
   v.playerCar.traverse(m=>{if(m.material?.name==='Blue')window.body=m.geometry.attributes.position});
   const orig=Array.from({length:body.count},(_,i)=>[body.getX(i),body.getY(i),body.getZ(i)]);
   window.bend=()=>{let fore=0,aft=0;
     orig.forEach(([x,y,z],i)=>{
       const dist=Math.hypot(body.getX(i)-x,body.getY(i)-y,body.getZ(i)-z);
       if(z>0)fore=Math.max(fore,dist);else aft=Math.max(aft,dist);
     });return {fore,aft};};
   window.reset=()=>{if(g.restoreCooldown>0)advance(Math.ceil(g.restoreCooldown*30)+1);
     if(!v.restoreTown(g))throw Error('restore failed');advance(1);};
   window.people=()=>{let a=v.scene.getObjectByName('life_ped_torso').instanceMatrix.array;
     return Array.from({length:56},(_,i)=>[a[16*i+12],a[16*i+14]])};
   const drain=g.drainEvents.bind(g);
   g.drainEvents=()=>{const list=drain();for(const e of list)if(['carImpact','carRamImpact','trafficHorn'].includes(e.type))log.push(e);return list};
   window.pose=(x,z,yaw,speed)=>{Object.assign(player,{x,z,carYaw:yaw,yaw,slip:0,carSpeed:speed,pitch:-.14});v.chaseDist=6.2};
   window.advance=(count=1)=>{for(let i=0;i<count;i++){
     ui.loop(ui.lastTime+1000/30);cancelAnimationFrame(ui.rafId);
   }};
   window.snap=()=>ui.canvas.toDataURL('image/jpeg',.94).split(',')[1];
   window.stats=()=>({deformation:bend(),rubble:t.getColliders().filter(b=>b.kind==='rubble').length,destruction:t.getDestructionStats(),x:player.x,z:player.z,speed:player.carSpeed,damage:{...player.damage,last:undefined},camera:v.chaseDist,
     hit:log.at(-1),count:g.destroyedBuildings,building:t.getPavilion(),life:t.getLifeStats(),
     plate:v.scene.getObjectByName('detached_trim').visible});
 }""")
 def shot(name,cmd):
  result=p.evaluate("()=>{"+cmd+";return [stats(),snap()]}")
  print(name,(result[0]['hit'] or {}).get('kind'),result[0]['life']['fallen'],flush=True)
  report[name]=result[0]
  if not check_only and name!='stop':(out/(name+'.jpg')).write_bytes(base64.b64decode(result[1]))
  return result[0]
 shot('approach','pose(0,13.5,Math.PI,19.444);advance(1)')
 assert shot('stop','advance(15)')['plate']
 if not check_only:p.screenshot(path=out/'hud.jpg',quality=90)
 shot('bonnet','player.yaw=-1.17;player.looking=true;advance(3)')
 p.locator('#k3-restore-btn').click()
 assert not shot('reset','advance(1)')['plate']
 assert report['stop']['deformation']['fore']>.25 and report['stop']['deformation']['aft']==0
 assert report['reset']['deformation']=={'fore':0,'aft':0}
 assert report['stop']['hit']['id']=='shop' and report['stop']['speed']<0 and report['stop']['z']>7.31
 shot('impact','pose(123.5,14,Math.PI,19.44);advance(7)')
 shot('collapse','advance(18)')
 shot('rubble','advance(48)')
 assert report['impact']['count']==1 and report['rubble']['rubble']>0
 assert not p.evaluate("t.getColliders().some(b=>b.bldId==='bld_1698')")
 shot('rebuilt','reset()')
 assert p.evaluate("t.getColliders().some(b=>b.bldId==='bld_1698')")
 assert report['rebuilt']['rubble']==0
 assert report['rebuilt']['destruction']['activeChunks']==0 and report['rebuilt']['count']==0
 shot('tree','const tree=t.fixtures.find(b=>b.kind==="wood"&&b.x>58&&b.x<90&&b.z>20&&b.z<25);pose(tree.x,tree.z-4,0,19.44);advance(10);player.yaw=.92;advance(2)')
 assert report['tree']['hit']['kind']=='wood'
 for name,pose in [('rail','pose(4.5,18.5,0,19.44)'),('pole','pose(5.8,17.3,Math.PI,19.44)'),('vending','pose(-.5,6.43,Math.PI/2,19.44)')]:
  res=shot(name,'reset();log.length=0;'+pose+';advance(9);player.yaw+=.66;advance(3)')
  assert res['hit']['kind']==name,res['hit']
 shot('cars','reset();const c=t.traffic[2];pose(c.x+7,c.z,c.yaw+Math.PI,19.44);advance(8);player.yaw+=.51;advance(1)')
 assert report['cars']['life']['damaged']>0
 p.evaluate('''()=>{reset();const [x,z]=people().find(([x,z])=>x>38&&x<175&&z>23);
   pose(x,z-2.55,0,14);advance(2)}''')
 shot('fall','player.carSpeed=0;advance(11)')
 shot('stand','for(let i=0;i<200 && t.getLifeStats().fallen;i++)advance(1);advance(3)')
 assert report['fall']['life']['fallen']>0 and report['stand']['life']['fallen']==0
 p.evaluate('''()=>{pose(99,13,Math.PI,19.4);advance(8)}''')
 assert p.evaluate("t.getPavilion().phase!=='whole'")
 p.evaluate("()=>{advance(66);reset()}")
 assert p.evaluate("t.getPavilion().phase==='whole'&&t.getLifeStats().damaged===0")
 report['errors']=errors
 if not check_only:
  p.wait_for_timeout(850)
  report['video']=movie(p)
  assert any(e.get('kind')=='traffic' for e in report['video']['log'])
  assert any(e.get('type')=='carRamImpact' for e in report['video']['log'])
  (out/'drive.json').write_text(json.dumps(report,indent=1,ensure_ascii=False),'utf8')
 assert not errors,errors
 p.locator('#k3-back').click()
 p.wait_for_function('ui.destroyed')
def movie(p):
 # Capture only this game's canvas and Web Audio bus. No system sound, microphone or intermediate files.
 result=p.evaluate("""async()=>{
   const stream=ui.canvas.captureStream(30);
   stream.addTrack(mix.stream.getAudioTracks()[0]);
   const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8,opus',videoBitsPerSecond:4800000});
   const parts=[];recorder.ondataavailable=e=>parts.push(e.data);
   const stopped=new Promise(r=>recorder.onstop=r);
   log.length=0;recorder.start();
   const frame=()=>new Promise(r=>requestAnimationFrame(r));
   async function take(ms,move){
     const start=await frame();let now=start;
     ui.lastTime=start-16;
     do{move(now-start);ui.loop(now);cancelAnimationFrame(ui.rafId);now=await frame()}while(now-start<ms);
   }
   pose(0,14,Math.PI,19.44);player.looking=true;
   await take(3450,t=>{player.yaw=Math.PI+Math.min(1,Math.max(0,(t-640)/1250))*1.97});
   reset();await take(800,()=>{});
   const c=t.traffic.slice(0,5).find(b=>b.x>42&&b.x<310);pose(c.x+11,c.z,c.yaw+Math.PI,19.44);
   await take(2450,t=>{player.yaw=player.carYaw+.55*Math.min(1,t/930)});
   reset();pose(123.5,17,Math.PI,19.44);
   await take(3900,t=>{player.yaw=Math.PI+.34*Math.sin(t/1250)});
   reset();await take(1100,()=>{});
   recorder.stop();await stopped;
   const url=await new Promise(r=>{const reader=new FileReader();reader.onload=()=>r(reader.result);reader.readAsDataURL(new Blob(parts))});
   return {data:url.split(',')[1],log,final:stats()};
 }""")
 data=base64.b64decode(result.pop('data'))
 subprocess.run([get_ffmpeg_exe(),'-loglevel','error','-y','-i','pipe:0','-threads','2','-c:v','libx264','-crf','19','-preset','veryfast','-pix_fmt','yuv420p','-af','volume=-3dB','-c:a','aac','-movflags','+faststart',str(out/'drive.mp4')],input=data,check=True)
 print('video',result['log'],flush=True)
 return result
with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server,sync_playwright() as pw:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist'])
 try:
  run(b.new_page(viewport={'width':960,'height':540}))
 finally:
  b.close();server.shutdown()
