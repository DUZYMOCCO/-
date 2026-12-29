"""Run from konbini-3d. Measure actual game frames and check the loaded tree colliders."""
import base64, json, sys, threading
from http.server import ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright
from preview import Preview

out=Path('docs/review/drive-fixes')
out.mkdir(exist_ok=True)
measurement="""async () => {
  const ui=(await import('./js/index.js')).default;
  const g=ui.game,v=ui.view,t=v.store.miharaTown;
  Object.assign(window,{ui,g,v,t});
  const now=()=>Math.round(performance.now()*10)/10, tick=()=>new Promise(requestAnimationFrame);
  const result={title:now(),frames:[],tasks:[]};
  const rend=v.render.bind(v);
  let stage='spectate';
  v.render=(...args)=>{const a=now();rend(...args);if(now()-a>45)result.tasks.push([stage,a,now()-a]);};
  document.querySelector('#k3-spectate-btn').click();
  result.spectate=now();const car=window.car=g.player;
  for(let i=0;i<5000;i++){
    await tick();
    if(t.isReady())result.inner??=now();
    if(t.isOuterReady())result.outer??=now();
    if(v.playerCar)result.model??=now();
    if(t.getStreamStats().treesReady===2)result.trees??=now();
    if(result.inner&&result.outer&&result.model&&result.trees)break;
    if(now()>45000)throw Error('town timeout');
  }
  async function launch(label,noon){
    stage=label;
    const start=now();
    if(noon)g.setTimeOfDay('noon');
    document.querySelector('#k3-mode-drive').click();
    const pressed=now(),x=car.x;
    ui.stickVec.y=1;
    let last=start,moved,first,intervals=[];
    for(let i=0;i<64;i++){
      await tick();
      const tm=now();
      if(i===0)first=tm;
      if(car.x>x+.05)moved??=tm;
      intervals.push(tm-last);
      last=tm;
    }
    ui.stickVec.y=0;
    if(!moved)throw Error([label,car.x,car.z,car.travelMode,g.phase]);
    result.frames.push({label,start,click:pressed-start,first:first-start,moved:moved-start,
      intervals,drawCalls:v.renderer.info.render.calls,triangles:v.renderer.info.render.triangles});
    document.querySelector('#k3-mode-walk').click();
    Object.assign(car,{x:0,z:7.4,yaw:Math.PI});
    for(let i=0;i<10;i++)await tick();
  }
  await launch('evening',false);
  await launch('noon',true);
  await launch('repeat',false);
  v.render=rend;
  cancelAnimationFrame(ui.rafId);
  const net=t.getRoadNetwork();
  const all=t.fixtures.filter(f=>f.kind==='wood');
  result.treesTotal=all.length;
  result.rootContacts=v.scene.getObjectByName('root_contact').count;
  result.trunks=['spreading_0','spreading_1','upright_0','upright_1'].reduce((sum,n)=>sum+v.scene.getObjectByName(n).count,0);
  result.lamps=0;
  v.scene.traverseVisible(o=>{if(o.material?.name==='security_light')result.lamps++});
  const props=new Set(t.fixtures);
  for(const x of [-14,0,14])for(const b of v.store.roadBodies(x,18))props.add(b);
  result.roadObstacles=[];
  for(const f of props){
    if(!['wood','pole','rail'].includes(f.kind))continue;
    for(const dx of [-f.w,0,f.w])for(const dz of [-f.l,0,f.l]){
      if(net.covers(f.x+dx,f.z+dz))result.roadObstacles.push([f.kind,f.x,f.z,dx,dz]);
    }
  }
  result.unsafePlanting=net.canPlant?all.filter(f=>!net.canPlant(f.x,f.z)).length:null;
  result.onRoad=all.filter(f=>net.covers(f.x,f.z)).map(({x,z})=>[x,z]);
  result.tight=all.filter(f=>net.covers(f.x,f.z,.6)).map(({x,z})=>[x,z]);
  result.corners=all.filter(({x,z})=>{
    const r=net.nearest(x,z,Math.PI/2);
    return r&&net.branch(x,z,Math.sin(r.heading),Math.cos(r.heading),3);
  }).map(({x,z})=>[x,z]);
  return result;
}"""
def capture(p,key):
 p.evaluate("""()=>{
  cancelAnimationFrame(ui.rafId);
  g.setTimeOfDay('evening');
  g.setTravelMode('drive');
  window.advance=()=>{ui.loop(ui.lastTime+1000/30);cancelAnimationFrame(ui.rafId)};
 }""")
 for name,x,z,yaw in [('junction',-4,18.0,-1.638),('shop',11.85,-1,-.024)]:
  p.evaluate("""([x,z,yaw])=>{
   Object.assign(car,{x,z,yaw,carYaw:yaw,pitch:-.14,carSpeed:0});
   v.chaseDist=6.2;advance();
  }""",[x,z,yaw])
  for _ in range(5):
   p.wait_for_timeout(65);p.evaluate('advance()')
  jpg=p.evaluate("()=>{v.renderer.render(v.scene,v.camera);return ui.canvas.toDataURL('image/jpeg',.91).split(',')[1]}")
  (out/(key+'-'+name+'.jpg')).write_bytes(base64.b64decode(jpg))
def west_exit(p):
 # Start in the store-side lane heading west and drive over the former trunk.
 # No warp, traffic overrides or object removal during this test.
 trip=p.evaluate("""()=>{
    const yaw=-Math.PI/2-Math.atan2(1.2,18);
    Object.assign(car,{x:-4,z:19.15,yaw,carYaw:yaw,carSpeed:0,slip:0});
    const start=car.damage.serial;
    let distance=Infinity,speed=0;
    ui.stickVec.y=1;
    for(let i=0;i<100 && car.x>-26;i++){
      advance();
      const d=Math.hypot(car.x+16.08,car.z-18.37);
      if(d<distance){distance=d;speed=car.carSpeed*3.6;}
    }
    ui.stickVec.y=0;
    return {distance,speed,end:[car.x,car.z],hits:car.damage.serial-start};
 }""")
 print("west exit",trip,flush=True)
 assert trip['distance']<.5 and trip['hits']==0 and trip['end'][0]<=-26
 (out/'west-exit.json').write_text(json.dumps(trip,indent=2),'utf8')

def legacy_run(p,server):
  from urllib.parse import urlsplit
  import subprocess
  legacy={x:subprocess.check_output(['git','show','443c0cdb:konbini-3d/js/'+x]) for x in subprocess.check_output(['git','ls-tree','--full-tree','--name-only','443c0cdb:konbini-3d/js'],text=True).splitlines() if x.endswith('.js')}
  def intercept(r):
   f=urlsplit(r.request.url).path.split('/')[-1]
   if f in legacy:r.fulfill(body=legacy[f],content_type='application/javascript')
   else:r.continue_()
  p.route('**/konbini-3d/js/*',intercept)
  p.goto(f'http://127.0.0.1:{server.server_port}/konbini-3d/preview.html',wait_until='domcontentloaded')

  p.locator('#k3-spectate-btn').click(timeout=30000)
  p.evaluate("""async()=>{window.ui=(await import('./js/index.js')).default;window.g=ui.game;window.v=ui.view;window.t=v.store.miharaTown;window.car=g.player}""")
  p.wait_for_function("t.isReady() && v.playerCar && t.getStreamStats().treesReady===2")
  assert p.locator('#k3-repair-car').count()==1
  old=p.evaluate("""async()=>{
    cancelAnimationFrame(ui.rafId);
    const {createRoadNetwork}=await import('./js/road-network.js');
    const net=createRoadNetwork(await(await fetch('./assets/map/mihara_1km.json')).json());
    const wood=t.fixtures.filter(f=>f.kind==='wood');
    window.wood=wood;
    return [wood.length,wood.filter(f=>net.covers(f.x,f.z)).map(({x,z})=>[+x.toFixed(2),+z.toFixed(2)])];
  }""")
  print(old,flush=True)
  (out/'v461.json').write_text(json.dumps(dict(treesTotal=old[0],onRoad=old[1]),indent=1),'utf8')
  capture(p,'v461')
def run(key):
 if key!='v461':
  import re
  version=re.search(r"gameVersion: '([0-9.]+)'",Path('sw-assets.js').read_text('utf8'))[1]
  assert key=='v'+version.replace('.',''),version
 with ThreadingHTTPServer(('127.0.0.1',0),Preview) as server,sync_playwright() as pw:
  threading.Thread(target=server.serve_forever,daemon=True).start()
  b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist'])
  errors=[]
  try:
   p=b.new_page(viewport={'width':960,'height':540})
   p.on('pageerror',lambda err:errors.append(str(err)))
   p.on('console',lambda m:errors.append(m.text[:300]) if m.type=='error' else None)
   p.on('response',lambda r:errors.append(r.url) if r.status>=400 else None)
   p.add_init_script("let seed=183;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)")
   if key=='v461':
    legacy_run(p,server)
    assert not errors,errors
    return
   p.goto(f'http://127.0.0.1:{server.server_port}/konbini-3d/preview.html',wait_until='domcontentloaded')
   p.wait_for_function("document.querySelector('#k3-spectate-btn')!=null")
   result=p.evaluate(measurement)
   if key=='v471':
    assert not result['unsafePlanting'] and not result['onRoad'] and not result['tight']
    assert result['treesTotal']>200
    assert result['rootContacts']==result['trunks']==result['treesTotal']
    assert not result['roadObstacles'],result['roadObstacles']
    assert result['lamps']==2
   print({k:v for k,v in result.items() if k!='frames'},flush=True)
   print([{k:v for k,v in row.items() if k!='intervals'}|{'max':max(row['intervals'])} for row in result['frames']],flush=True)
   (out/(key+'.json')).write_text(json.dumps(result,ensure_ascii=False,indent=1),'utf8')
   if key=='v471':
    capture(p,key)
    west_exit(p)
   p.evaluate("document.querySelector('#k3-back').click()")
   p.wait_for_function('ui.destroyed')
  finally:
   b.close()
   server.shutdown()
  assert not errors,errors
if __name__=='__main__':run(sys.argv[1])
