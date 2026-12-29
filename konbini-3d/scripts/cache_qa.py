"""Verify unmodified root SW with legacy cache and a cold offline module graph."""
import subprocess,base64,json
def check(p,url,out,ver):
 p.goto(url+'/qa')
 legacy=subprocess.check_output(['git','show','622224ff:konbini-3d/vendor/three.module.min.js'])
 keys=p.evaluate("""async bytes=>{
 let old=await caches.open('game-konbini-3d-v21');
 await old.put('/konbini-3d/vendor/three.module.min.js',new Response(Uint8Array.from(atob(bytes),c=>c.charCodeAt(0)),{headers:{'Content-Type':'text/javascript'}}));
 await old.put('/konbini-3d/js/index.js',new Response('legacy'));
 for (const version of ['v26','v27','v28','v29','v30','v31','v32','v33','v34','v35','v36','v37']){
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
 const plan=async file=>(await fetch(prefix+'assets/map/plan/'+file+'.json?v='+ver.slice(1))).json();
 const towns=(await plan('city')).areas.length,near=(await plan('local')).length;
 const cityRoads=await (await fetch(prefix+'assets/map/city-roads/index.json?v='+ver.slice(1))).json();
 const phNear=await (await fetch(prefix+'assets/map/placeholder-houses-near.json?v='+ver.slice(1))).json();
 const railTex=await fetch(prefix+'assets/textures/rail/train_yellow_albedo.webp?v='+ver.slice(1));
 const balTex=await fetch(prefix+'assets/textures/rail/track_ballast_albedo.webp?v='+ver.slice(1));
 const aptMod=await import(prefix+'js/home-apartment.js?v='+ver.slice(1));
 const aptGlb=await fetch(prefix+'assets/models/apartment_furniture_bob.glb?v='+ver.slice(1));
 const lazy=!(await cache.match(prefix+'assets/map/plan/outer.json',{ignoreSearch:true}));
 return {towns,near,cityMajor:cityRoads.major.length,cityCells:cityRoads.cells.length,phNear:phNear.count,railOk:railTex.ok&&balTex.ok,aptOk:aptGlb.ok&&typeof aptMod.getApartmentRoomLabel==='function',lazy,gameVersion:GAME_VERSION,revision:three.REVISION,loader:new GLTFLoader() instanceof three.Loader,init:typeof entry.default.init,files:(await cache.keys()).length}
 }""",ver)
 assert (result['towns'],result['near'],result['lazy'])==(165,1162,True)
 assert result['cityMajor']>1000 and result['cityCells']>50 and result['phNear']>=500 and result['railOk'] and result['aptOk']
 p.context.set_offline(False)
 p.evaluate("""async ver=>{
   const url='/konbini-3d/assets/map/plan/outer.json?v='+ver.slice(1);
   const cache=await caches.open('game-konbini-3d-'+ver);
   await (await fetch(url)).json();
   for(let i=0;i<80;i++){
     if(await cache.match(url))return;
     await new Promise(r=>setTimeout(r,50));
   }
   throw Error('outer did not enter game cache');
 }""",ver)
 p.context.set_offline(True)
 result['outerAfterFirstZoom']=p.evaluate("async ver=>(await (await fetch('/konbini-3d/assets/map/plan/outer.json?v='+ver.slice(1))).json()).length",ver)
 assert result['outerAfterFirstZoom']==2474
 result['keys']=keys
 assert 'game-konbini-3d-v37' not in keys and 'game-konbini-3d-v36' not in keys and 'game-konbini-3d-v35' not in keys and 'game-konbini-3d-v34' not in keys and 'game-konbini-3d-v33' not in keys and 'game-konbini-3d-v32' not in keys and 'game-konbini-3d-v31' not in keys and 'game-konbini-3d-v30' not in keys and 'game-konbini-3d-v29' not in keys and 'game-konbini-3d-v28' not in keys and 'game-konbini-3d-v27' not in keys and 'game-konbini-3d-v26' not in keys and ('game-konbini-3d-'+ver) in keys
 assert 'game-konbini-3d-v21' not in keys and result['revision']=='188' and result['loader'] and result['init']=='function'
 print(result)
 (out/f'{ver}-cache.json').write_text(json.dumps(result,indent=2),'utf8')
