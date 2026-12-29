"""Capture the street at matching cameras, then drive from the school to the field."""
from road_qa import open_game, Preview, sync_playwright, ThreadingHTTPServer, threading, Path, json, base64
import sys

out=Path('docs/review/kita')
out.mkdir(exist_ok=True)
def run(p,server):
 errors=[]
 open_game(p,server,errors)
 before='--baseline' in sys.argv
 tag='before' if before else 'after'
 p.evaluate("g.setTravelMode('walk');step()")
 shots=[('gate',[316,1.65,21.3],[315,3.1,40]),('sky',[258,80,-12],[340,1.8,79])]
 if not before:
  shots.extend([('across',[317,1.68,10],[316,3.2,39]),('stairs',[311.2,1.65,39.4],[308.2,5.65,49]),('field',[392.4,6.8,41.3],[438,1,81]),
                ('bikes',[295,1.65,23.6],[277,1.6,29]),('evening',[321,1.7,22],[310,3.3,39])])
 for key,eye,target in shots:
  data=p.evaluate("""([eye,target,dusk])=>{
    g.setTimeOfDay(dusk?'evening':'noon');
    Object.assign(car,{x:eye[0],z:eye[2]});step();
    v.store.setBlastPreview(0,0,0,1,0,false);
    v.camera.position.set(eye[0],t.getGroundY(eye[0],eye[2])+eye[1],eye[2]);
    v.camera.lookAt(target[0],t.getGroundY(target[0],target[2])+target[1],target[2]);
    v.store.syncCamera(eye[0],eye[2],765);
    return snap()
  }""",[eye,target,key=='evening'])
  (out/(tag+'-'+key+'.jpg')).write_bytes(base64.b64decode(data))
 if not before:
  result=p.evaluate("""()=>{
   const school=v.scene.getObjectByName('tokorozawa_kita');
   let triangles=0,meshes=0;
   school.traverse(o=>{
    if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;}
   });
   const bounds=()=>t.getColliders().filter(c=>c.id?.startsWith('kita_')).length;
   const before=bounds(); t.restoreAllBuildings();
   return {triangles,meshes,before,after:bounds(),pin:t.getRoadMap().kita}
  }""")
  assert result['before']==result['after']>0 and result['pin']==[329.1,80]
  result['walk']=p.evaluate("""()=>{
   Object.assign(car,{x:316,z:21.4,yaw:0,pitch:0});
   ui.stickVec.y=1;
   for(let i=0;i<63;i++)step();
   const inside=car.z;
   for(let i=0;i<40;i++)step();
   const atBed=car.z;
   Object.assign(car,{x:308,z:21.4,yaw:0,pitch:0});
   for(let i=0;i<48;i++)step();
   ui.stickVec.y=0;
   return {inside,atBed,atWall:car.z};
  }""")
  print(result['walk'],flush=True)
  assert 26<result['walk']['inside']<33 and 32<result['walk']['atBed']<33 and 24<result['walk']['atWall']<25.5
  p.evaluate("""()=>{
   g.setTimeOfDay('noon');g.setTravelMode('drive');
   Object.assign(car,{x:217,z:16.32,yaw:1.584,carYaw:1.584,carSpeed:0});
   window.cruise=()=>{for(let i=0;i<6;i++){
     ui.stickVec.y=car.carSpeed<9.2 ? .36 : 0;
     step();
   }};cruise()
  }""")
  p.wait_for_timeout(200)
  for i in range(130):
   p.evaluate('cruise()')
   if i==48:p.screenshot(path=out/'drive.jpg',quality=91)
  result['drive']=p.evaluate("""()=>{
   ui.stickVec.y=0;return {x:car.x,z:car.z,damage:car.damage.serial,broken:g.destroyedBuildings}
  }""")
  result['sky']=p.evaluate("""()=>{
   g.setTravelMode('fly');
   Object.assign(car,{x:252,z:-30,yaw:.61,pitch:-.61,alt:106});
   step();step();
   return v.getProjectedMarkers(g).map(m=>m.label);
  }""")
  assert any('所沢北高校' in label for label in result['sky'])
  p.locator('#k3-work-btn').click()
  p.evaluate("g.timeLeft=.01;step()")
  p.locator('#k3-clear-home').click()
  p.evaluate("g.commuteTimer=8.1;step()")
  p.locator('#k3-skip-commute').click()
  p.evaluate("step()")
  result['return']=p.evaluate("g.phase==='commute_done' && Math.hypot(g.player.x-355,g.player.z+101)<1")
  assert result['return']
  p.locator('#k3-cm-spectate').click()
  p.evaluate("step()")
  assert p.evaluate("g.phase==='spectate' && Math.hypot(g.player.x-355,g.player.z+101)<1")
  result['errors']=errors
  print(result)
  assert result['drive']['x']>440 and result['drive']['damage']==result['drive']['broken']==0
  (out/'qa.json').write_text(json.dumps(result,indent=2),'utf8')
 p.locator('#k3-back').click()
 p.wait_for_function('ui.destroyed')
 assert not errors,errors

with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server,sync_playwright() as pw:
 threading.Thread(target=server.serve_forever,daemon=True).start()
 b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist'])
 try:run(b.new_page(viewport={'width':960,'height':540}),server)
 finally:b.close();server.shutdown()
