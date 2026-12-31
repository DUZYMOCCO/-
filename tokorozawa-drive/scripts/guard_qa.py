"""Capture the guard and check the actual road and terrain triangles after streaming."""
import base64, json, sys, threading
from http.server import ThreadingHTTPServer
from route_qa import Local, out, sync_playwright, sc, engine

folder=out/'guard'
folder.mkdir(exist_ok=True)
label=sys.argv[1] if len(sys.argv)>1 else 'after'
class Server(ThreadingHTTPServer):
    request_queue_size=64

def check(p,url):
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
    p.goto(url+'/qa')
    p.evaluate("""async ([sc,en])=>{
      const [{Konbini3DView},{KonbiniActionGame}]=await Promise.all([sc,en].map(f=>import('/tokorozawa-drive/js/'+f)));
      const {STAGE6_GUARD_SPAWN:spawn,guardAxis,UNDERPASS_BRIDGES:[b],LEVEL_CROSSINGS}=await import('/tokorozawa-drive/js/railway-grade.js');
      window.g=new KonbiniActionGame();g.startSpectate();g.setTimeOfDay('noon');
      g.teleportDrive(spawn.x,spawn.z,spawn.yaw);
      window.v=new Konbini3DView(document.querySelector('canvas'));v.resize(innerWidth,innerHeight);
      window.t=v.store.miharaTown;g.getGroundY=v.store.getGroundY;
      window.h=g.getGroundY;
      window.pose=(s,d=0,rev=false,cross=false)=>{
        const a=cross?LEVEL_CROSSINGS.find(c=>c.id==='yayoi_local'):b;
        const u=Math.sin(a.roadYaw),w=Math.cos(a.roadYaw);
        if(!cross&&guardAxis)d+=guardAxis(s);
        return [a.x+s*u-d*w,a.z+s*w+d*u,a.roadYaw+(rev?Math.PI:0)];
      };
      window.shot=(s,d,rev,cross)=>{
        g.teleportDrive(...pose(s,d,rev,cross));g.roadBodies=v.store.roadBodies(g.player.x,g.player.z);
        v.chaseDist=6.2;v.render(g,.016);
        return v.renderer.domElement.toDataURL('image/jpeg',.92).split(',')[1];
      };
      v.render(g,.016);
    }""",[sc,engine])
    p.wait_for_function("t.isReady() && t.isOuterReady() && t.getTerrain5m().getStats().coreLoaded && v.playerCar",timeout=75000)
    p.evaluate("for(let i=0;i<5;i++)v.render(g,.016)")
    p.wait_for_timeout(400)
    result=p.evaluate("""async()=>{
      const {roadAttitude}=await import('/tokorozawa-drive/js/road-network.js');
      const bins=new Map(),cell=(x,z)=>Math.floor(x/6)*10000+Math.floor(z/6);
      v.scene.updateMatrixWorld();
      v.scene.traverseVisible(m=>{
        if(!m.isMesh||m.isInstancedMesh)return;
        const name=m.name==='crossing_deck_yayoi_local'||m.parent.name==='crossing_yayoi_local'&&m.geometry.type==='BoxGeometry'&&m.scale.x>4?'slab':m.name;
        if(!/^(mihara_(roads|sidewalks|planting_strips|terrain_ortho|outer_roads|outer_ortho_terrain)|minor_roads|rail_(ballast|steel)_.*|slab)$/.test(name))return;
        const p=m.geometry.attributes.position,idx=m.geometry.index;
        const vertex=i=>new v.camera.position.constructor().fromBufferAttribute(p,idx?idx.getX(i):i).applyMatrix4(m.matrixWorld);
        for(let j=0;j<(idx?.count||p.count);j+=3){
          const a=vertex(j);
          if(Math.abs(a.x+472)>280||Math.abs(a.z+168)>155)continue;
          const b=vertex(j+1),c=vertex(j+2);
          const det=(b.z-c.z)*(a.x-c.x)+(c.x-b.x)*(a.z-c.z);
          if(Math.abs(det)<1e-9)continue;
          for(let i=Math.floor(Math.min(a.x,b.x,c.x)/6);i<=Math.floor(Math.max(a.x,b.x,c.x)/6);i++)
            for(let k=Math.floor(Math.min(a.z,b.z,c.z)/6);k<=Math.floor(Math.max(a.z,b.z,c.z)/6);k++){
              const key=i*10000+k;
              if(!bins.has(key))bins.set(key,[]);
              bins.get(key).push({a,b,c,det,name});
            }
        }
      });
      function surface(x,z,cross){
        let top=-Infinity,name='',terrain=-Infinity;
        for(const f of bins.get(cell(x,z))||[]){
          const {a,b,c,det}=f;
          const u=((b.z-c.z)*(x-c.x)+(c.x-b.x)*(z-c.z))/det;
          const q=((c.z-a.z)*(x-c.x)+(a.x-c.x)*(z-c.z))/det;
          if(Math.min(u,q,1-u-q)<-1e-5)continue;
          const y=a.y*u+b.y*q+c.y*(1-u-q);
          if(f.name.includes('terrain'))terrain=Math.max(terrain,y);
          if(!cross&&f.name.startsWith('rail_'))continue;
          if(y>top){top=y;name=f.name;}
        }
        return {top,name,terrain};
      }
      const audit=(lo,hi,cross)=>{
        const result={sink:-99,lift:-99,terrain:-99,grade:0,roll:0,jolt:0,samples:0};
        for(const d of cross?[-.8,0,.8]:[-1.8,0,1.8]){
          let prev=null;
          for(let s=lo;s<=hi;s+=.5){
            const [x,z,yaw]=pose(s,d,false,cross);
            const r=roadAttitude(x,z,yaw,h);
            const max=(k,v,n='')=>{if(v>result[k]){result[k]=v;result[k+'At']=[s,d,n]}};
            max('roll',Math.abs(Math.tan(r.roll)));
            max('grade',Math.abs(Math.tan(r.pitch)));
            if(prev)max('jolt',Math.abs(r.pitch-prev.pitch));
            prev=r;
            for(const f of [-1.32,1.32])for(const a of [-.76,.76]){
              const [px,pz]=pose(s+f,d-a,false,cross);
              const {top,name,terrain}=surface(px,pz,cross);
              const wheel=r.y+.02-f*Math.tan(r.pitch)+a*Math.tan(r.roll);
              max('sink',top-wheel,name);max('lift',wheel-top,name);max('terrain',terrain-h(px,pz),name);
              result.samples++;
            }
          }
        }
        return result;
      };
      return {guard:audit(-135,145,false),cross:audit(-10,10,true)};
    }""")
    print(json.dumps(result),flush=True)
    for name,args in [('west',[-72,1.5,False,False]),('seam',[-42,0,False,False]),('spawn',[-20.2,0,False,False]),('east',[72,1.6,True,False]),('exit',[27,0,False,False]),('cross',[-6,0,False,True])]:
        (folder/f'{label}-{name}.jpg').write_bytes(base64.b64decode(p.evaluate('a=>shot(...a)',args)))
    if label=='after':
        p.wait_for_function("t.getCityRoads()?.isReady()")
        result['drives']=p.evaluate("""async()=>{
          const {driveStep}=await import('/tokorozawa-drive/js/drive.js?v=74');
          const runs=[];
          for(const cross of [false,true])for(const rev of [false,true]){
            const distance=cross?24:200;
            const [x,z,yaw]=pose((rev?1:-1)*distance/2,0,rev,cross);
            g.teleportDrive(x,z,yaw);
            g.player.carSpeed=13;
            const along=()=>Math.sin(yaw)*(g.player.x-x)+Math.cos(yaw)*(g.player.z-z);
            for(let i=0;i<1200&&along()<distance;i++){
              g.roadBodies=v.store.roadBodies(g.player.x,g.player.z);
              driveStep(g,1/60);
              if(g.player.carSpeed<.1)break;
            }
            runs.push({cross,rev,distance,travel:along(),speed:g.player.carSpeed});
          }
          return runs;
        }""")
        print(result['drives'],flush=True)
        def detail(name,x,z,eye,target):
            raw=p.evaluate("""async ([x,z,a,b])=>{
              g.setTravelMode('fly');
              Object.assign(g.player,{x,z,alt:8});
              for(let i=0;i<12;i++){
                v.render(g,.03);
                if(i%3===0)await new Promise(r=>setTimeout(r,125));
              }
              const y=h(x,z);
              v.camera.position.set(x+a[0],y+a[1],z+a[2]);
              v.camera.lookAt(x+b[0],y+b[1],z+b[2]);
              v.renderer.render(v.scene,v.camera);
              return v.renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
            }""",[x,z,eye,target])
            (folder/f'{label}-{name}.jpg').write_bytes(base64.b64decode(raw))
            if name in ('viaduct','nishi'):
                result[name]=p.evaluate("""async ([x,z,dx,dz])=>{
                  const T=await import('/tokorozawa-drive/vendor/r188/three.module.min.js');
                  const meshes=[],up=new T.Vector3(0,1,0),ray=new T.Raycaster();
                  v.scene.traverseVisible(m=>{
                    if(m.isMesh&&/^(city_major_5m_roads_|city_roads_|terrain_5m_mesh_)/.test(m.name))
                      meshes.push(m);
                  });
                  let max=0,at,hits=0,clearance=100;
                  const decks=[]; v.scene.traverseVisible(m=>{if(m.name==='rail_viaduct_city')decks.push(m);});
                  for(let i=-24;i<=24;i+=2)for(const d of [-1.75,0,1.75]){
                    const a=x+dx*i-dz*d,b=z+dz*i+dx*d,y=h(a,b);
                    ray.set(new T.Vector3(a,y+4,b),up.clone().negate());
                    const hit=ray.intersectObjects(meshes,false)[0];
                    if(hit){
                      hits++;
                      const diff=Math.abs(hit.point.y-y-.02);
                      if(diff>max){max=diff;at=[i,d,hit.object.name]}
                    }
                    if(Math.abs(i)<6){
                      ray.set(new T.Vector3(a,y,b),up);
                      const roof=ray.intersectObjects(decks,false)[0];
                      if(roof)clearance=Math.min(clearance,roof.distance);
                    }
                  }
                  return {hits,max,at,clearance};
                }""",[x,z,.654,-.756] if name=='nishi' else [x,z,.84,-.54])
                print(name,result[name],flush=True)
        detail('soffit',-472.4,-167.9,[-3,1.5,-2],[1.8,4,2])
        detail('viaduct',-1040.8,4854.1,[21,3.1,-14],[-4,4,-19])
        detail('pier',-1040.8,4854.1,[5,2.3,0],[-13,4.3,-17])
        detail('nishi',-2403.7,-853.1,[15,3.3,-16],[-6,4.5,-7])
        print(p.evaluate("""()=>{const o={};v.scene.traverseVisible(m=>{
          if(/rail_(viaduct|underpass|trim|girder)/.test(m.name))o[m.name]=m.geometry.index.count/3
        });return o}"""))
        for key in ('guard','cross'):
            audit=result[key]
            assert max(audit['sink'],audit['lift'])<.015 and audit['jolt']<.006 and audit['terrain']<0,audit
        for key in ('nishi','viaduct'):
            hit=result[key]
            assert hit['hits']==75 and hit['max']<.02 and 4<hit['clearance']<6,hit
        assert all(r['travel']>=r['distance'] for r in result['drives']),result['drives']
    assert not errors,errors
    (folder/f'{label}.json').write_text(json.dumps(result,indent=2),'utf8')
with Server(('127.0.0.1',0),Local) as server,sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(channel='chromium',args=['--ignore-gpu-blocklist','--no-first-run'])
    try:check(browser.new_page(viewport={'width':900,'height':506}),f'http://127.0.0.1:{server.server_port}')
    finally:browser.close();server.shutdown()
