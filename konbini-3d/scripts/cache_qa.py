"""Verify unmodified root SW with legacy cache and a cold offline module graph."""
import subprocess,base64,json
def check(p,url,out,ver):
 p.goto(url+'/qa')
 legacy=subprocess.check_output(['git','show','622224ff:konbini-3d/vendor/three.module.min.js'])
 keys=p.evaluate("""async bytes=>{
 let old=await caches.open('game-konbini-3d-v21');
 await old.put('/konbini-3d/vendor/three.module.min.js',new Response(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)),{headers:{'Content-Type':'text/javascript'}}));
 await old.put('/konbini-3d/js/index.js',new Response('legacy'));
 for (const version of ['v26','v27','v28']){
   const previous=await caches.open('game-konbini-3d-'+version);
   for(const name of ['index','engine','town-life','drive','avenue','mihara-town','scene-controller']){
     await previous.put('/konbini-3d/js/'+name+'.js',new Response("throw Error('stale game module')",{headers:{'Content-Type':'text/javascript'}}));
   }
 }
 await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;
 while(!navigator.serviceWorker.controller)await new Promise(r=>setTimeout(r,40));
 return await caches.keys()
 }""",base64.b64encode(legacy).decode())
 p.context.set_offline(True)
 result=p.evaluate("""async ver=>{
 const prefix='/konbini-3d/',cache=await caches.open('game-konbini-3d-'+ver);
 const entry=await import(prefix+'js/index.js');
 const three=await import(prefix+'vendor/r188/three.module.min.js');
 const {GLTFLoader}=await import(prefix+'vendor/r188/GLTFLoader.js');
 const {GAME_VERSION}=await import(prefix+'js/engine.js?v='+ver.slice(1));
 return {gameVersion:GAME_VERSION,revision:three.REVISION,loader:new GLTFLoader() instanceof three.Loader,init:typeof entry.default.init,files:(await cache.keys()).length}
 }""",ver)
 result['keys']=keys
 assert 'game-konbini-3d-v28' not in keys and 'game-konbini-3d-v27' not in keys and 'game-konbini-3d-v26' not in keys and ('game-konbini-3d-'+ver) in keys
 assert 'game-konbini-3d-v21' not in keys and result['revision']=='188' and result['loader'] and result['init']=='function'
 print(result)
 (out/f'{ver}-cache.json').write_text(json.dumps(result,indent=2),'utf8')
