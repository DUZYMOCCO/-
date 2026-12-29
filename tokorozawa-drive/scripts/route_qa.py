"""Loopback-only Chromium route capture. Run from tokorozawa-drive."""
from pathlib import Path
import sys,json,re,threading,base64,subprocess,os
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from playwright.sync_api import sync_playwright
root=Path.cwd()
out=root/'docs/review'
out.mkdir(exist_ok=True)
ver=re.search(r"version: '(v\d+)'",Path('sw-assets.js').read_text('utf8'))[1]
sc=re.search(r'scene-controller.js\?v=\d+',Path('js/index.js').read_text('utf8'))[0]
engine=re.search(r'engine.js\?v=\d+',Path('js/index.js').read_text('utf8'))[0]
class Local(SimpleHTTPRequestHandler):
 protocol_version='HTTP/1.1'
 def __init__(self,*a,**kw): super().__init__(*a,directory=root.parent,**kw)
 def log_message(self,*a): pass
 def do_GET(self):
  if self.path in ('/qa','/favicon.ico'):
   self.send_response(200);self.send_header('Connection','close');self.end_headers();self.close_connection=True;self.wfile.write(b'<!doctype html><body style="margin:0"><canvas></canvas>');return
  super().do_GET()
 def end_headers(self):
  if self.path.startswith('/tokorozawa-drive/'): self.send_header('Cache-Control','max-age=120')
  super().end_headers()
def boot(p,url):
 p.goto(url+'/qa')
 return p.evaluate("""async ([sc,en])=>{
 let seed=183; Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 const [{Konbini3DView},{KonbiniActionGame,GAME_VERSION}]=await Promise.all([sc,en].map(f=>import('/tokorozawa-drive/js/'+f)));
 window.g=new KonbiniActionGame();g.startSpectate();g.setTimeOfDay('noon');
 window.c=document.querySelector('canvas');window.v=new Konbini3DView(c);v.resize(innerWidth,innerHeight);
 window.t=v.store.miharaTown; window.tick=()=>new Promise(r=>requestAnimationFrame(r));
 window.pose=(x,z,yaw,pitch)=>Object.assign(g.player,{x,z,yaw,pitch});
 window.draw=(dt=0)=>{v.render(g,dt);return Object.assign({},v.renderer.info.render)};
 window.shot=()=>{draw();return c.toDataURL('image/jpeg',.94).split(',')[1]};
 let gl=v.renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info');
 while(!t.isReady()){await tick();if(performance.now()>20000)throw Error('No town')}
 pose(0,16.8,1.57,0);g.movePlayer(1,0,.016);draw(.016);await tick();await tick();
 const ms=performance.now();
 while(!t.isOuterReady()){await tick();if(performance.now()>25000)break}
 for(let i=0;i<32;i++){draw(.016);await tick()}
 let res=performance.getEntriesByType('resource').filter(r=>r.name.includes('/tokorozawa-drive/'));
 return {ms,version:GAME_VERSION,webgl:gl.getParameter(gl.VERSION),gpu:info&&gl.getParameter(info.UNMASKED_RENDERER_WEBGL),moved:g.player.x,outer:t.isOuterReady(),bytes:res.reduce((a,b)=>a+b.transferSize,0),coldBody:res.reduce((a,b)=>a+b.encodedBodySize,0),resources:res.length,tiles:res.filter(r=>r.name.includes('cells/')).map(r=>r.name.split('/').pop())}
 }""",[sc,engine])
def capture(p):
 data={}
 for time in ['noon','evening']:
  for name,pt in dict(store=[-5.5,14.1,2.76,-.025],gate=[76,25.55,1.42,.12],junction=[197.5,24.2,1.70,-.035]).items():
   key=time+'-'+name
   data[key]=p.evaluate("""async ([time,pt])=>{g.setTimeOfDay(time);pose(...pt);for(let i=0;i<14;i++){draw();await tick()}return {...draw(),pos:v.camera.position.toArray()}}""",[time,pt])
   (out/f'{ver}-{key}.jpg').write_bytes(base64.b64decode(p.evaluate('shot()')))
 return data
def run(p):
 return p.evaluate("""async ()=>{
 g.setTimeOfDay('noon');let result={};
 for(const mode of ['walk','drive','fly']){
  pose(0,mode==='walk'?25:16.8,Math.PI/2,0);g.setTravelMode(mode);
  for(let i=0;i<10;i++){draw(.016);await tick()}
  let ts=[],n=mode==='drive'?320:mode==='walk'?640:70,last=performance.now(),calls=[],faces=[],stuck=0;
  for(let i=0;i<n;i++){
   let prev=g.player.x;g.movePlayer(1,0,.05);g.step(.05);if(g.player.x-prev<.001)stuck++;
   if(mode==='walk'&&i%3)continue;
   const r=draw(.05);calls.push(r.calls);faces.push(r.triangles);
   await tick();let now=performance.now();ts.push(now-last);last=now;
  }
  function pct(a,q=.5){return a.sort((a,b)=>a-b)[Math.floor(q*a.length)]}
  result[mode]={x:g.player.x,z:g.player.z,stuck,p50:pct(ts),p95:pct(ts,.95),peak:Math.max(...ts),over50:ts.filter(x=>x>50).length,frames:ts.length,calls:pct(calls),triangles:pct(faces),stream:t.getStreamStats?.()};
 }
 const before=t.getColliders().length,b=t.getColliders().find(b=>b.bldId&&b.minX>40&&b.maxX<150);
 if(!b)throw Error(JSON.stringify(t.getColliders().slice(0,1)));
 const x=(b.minX+b.maxX)/2,z=(b.minZ+b.maxZ)/2;t.detonateAt(x,t.getGroundY(x,z),z,14,50);
 for(let i=0;i<70;i++)t.update(.05,i/20,g.player);
 const broken=t.getDestructionStats(),after=t.getColliders().length;t.restoreAllBuildings();draw();
 result.restore={before,after,end:t.getColliders().length,broken,restored:t.getDestructionStats()};
 result.routeBody=performance.getEntriesByType('resource').filter(r=>r.name.includes('/tokorozawa-drive/')).reduce((a,b)=>a+b.encodedBodySize,0);return result
 }""")
def main(task):
 with ThreadingHTTPServer(('127.0.0.1',0),Local) as server,sync_playwright() as pw:
  server.request_queue_size=64
  threading.Thread(target=server.serve_forever,daemon=True).start()
  url='http://127.0.0.1:'+str(server.server_port)
  b=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist','--no-first-run'])
  try:
   p=b.new_page(viewport={'width':960,'height':540})
   errors=[]
   p.on("pageerror",lambda x:errors.append(str(x)))
   p.on("console",lambda m: print(m.type,m.text[:260],flush=True) if m.type in ('error','warning') else None)
   p.on("response",lambda r:errors.append(r.url) if r.status>=400 else None)
   if task=='cache':
    from cache_qa import check
    return check(p,url,out,ver)
   data={'browser':b.version,'errors':errors,'first':boot(p,url)}
   print(data,flush=True)
   if task=='walk':
    from walk_qa import check
    return check(p,out)
   if task=='lab':
    from pavilion_qa import check
    return check(p,out)
   if task=='movies':
    from movies import record
    return record(p,out)
   if task=='preview':return capture(p)
   data['cached']=boot(p,url)
   data['points']=capture(p)
   data.update(run(p));print(data,flush=True)
   (out/f'{ver}.json').write_text(json.dumps(data,indent=2),'utf8')
  finally:b.close();server.shutdown()
if __name__=='__main__':main(sys.argv[1] if len(sys.argv)>1 else 'measure')
