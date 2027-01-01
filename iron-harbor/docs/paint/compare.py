"""Isolated Metal Tank drive comparison. Python -B docs/paint/compare.py check|bench|film|stills"""
import base64, json, os, pathlib, subprocess, sys, threading, io
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
import numpy as np
from PIL import Image
D=pathlib.Path(__file__).resolve().parent
os.chdir(D.parents[1])
task=sys.argv[1]
assert task in ('check','bench','film','stills')
ref='e745d776b77a13fffd1fc32cd67eece2b1c19129'
sources='index.html startup.js 03_field/field.js integration/adventure.js 05_art/art-pack.js 05_art/foundry.js sw-assets.js'.split()
base={f:subprocess.check_output(['git','show',ref+':iron-harbor/'+f]) for f in sources}
class Local(SimpleHTTPRequestHandler):
    protocol_version='HTTP/1.1'
    def log_message(self,*a): pass
    def do_GET(self):
        f=self.path.split('?')[0].lstrip('/') or 'index.html'
        if f not in base: return super().do_GET()
        b=base[f] if self.server.old else pathlib.Path(f).read_bytes()
        if f=='startup.js':
            b=b.replace(b'const host=startField',b'const host=window.H=startField')
            b+=b'\nH.ready.then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>window.loadedAt=performance.now())));'
        if f=='03_field/field.js' and task!='bench':
            b=b.replace(b'raf=requestAnimationFrame(run)',b'window.frameStep=run')
        self.send_response(200)
        self.send_header('Content-Type',self.guess_type(f)+'; charset=utf-8')
        self.send_header('Content-Length',str(len(b)))
        self.end_headers()
        self.wfile.write(b)

def run(browser,server,old,hour):
    server.old=old
    page=browser.new_page(viewport={'width':1280,'height':720},device_scale_factor=1,service_workers='block')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:3000]) if m.type=='error' else None)
    page.add_init_script('let seed=917; Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)')
    try:
        page.goto('http://127.0.0.1:%s/'%server.server_port,wait_until='load')
        page.wait_for_function("window.loadedAt>0",timeout=20000)
        page.wait_for_function("H.scene.children.some(o=>o.material?.uniforms?.nightPaintReady?.value===1)")
        info=page.evaluate("""() => {
          const gl=H.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
          return [gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),loadedAt,H.snapshot().assets,!!H.paintSky,
            gl.drawingBufferWidth,gl.drawingBufferHeight,H.carRoot.children[0].name]
        }""")
        print('current' if old else 'trial',hour,info,flush=True)
        assert info[3]==(not old) and info[4:6]==[1280,720]
        page.evaluate('h=>H.setHour(h)',hour)
        page.keyboard.down('w')
        if task=='bench':return bench(page,old,hour,info)
        page.evaluate("""()=>{
          let i=0;window.step=()=>frameStep(window.nowMs=1000+(i++)*1000/30);
          window.untilZ=z=>{while(H.state.z>z&&i<800)step(); if(i>=800)throw Error(JSON.stringify(H.snapshot()))};
          window.grab=()=>H.renderer.domElement.toDataURL().split(',')[1];
          window.stats=()=>{const s=H.state,r=H.renderer.info.render;
            return [s.x,s.z,s.heading,s.speed,s.hour,s.time,H.camera.matrixWorld.elements,H.camera.projectionMatrix.elements,
              H.carRoot.matrixWorld.elements,r.calls,r.triangles]};
          step();
        }""")
        page.evaluate('untilZ(-94)')
        for i in range(120):
            if i in (8,48):page.keyboard.down('d')
            if i in (18,58):page.keyboard.up('d')
            if i in (24,64):page.keyboard.down('a')
            if i==44:page.keyboard.up('a')
            if i==74:page.keyboard.up('a')
            if i==78:page.keyboard.down('d')
            if i==88:page.keyboard.up('d')
            if task=='stills' and i!=still_at[hour]:
                page.evaluate('step()')
                continue
            if task=='check' and i!=33:
                page.evaluate('step()')
                continue
            if task=='check':
                check(page,old)
                break
            s,raw=page.evaluate("()=>{step();return [stats(),grab()]}")
            take(old,hour,i,s,base64.b64decode(raw))
            if task=='stills':break
    finally:
        page.close()
        if errors:raise RuntimeError(errors)
def check(page,old):
    for mode,hour,ir in [('day',15.1,False),('thermal',15.1,True),('late',20.25,False),('night',23,False)]:
        s,raw=page.evaluate("""([hour,ir])=>{
            H.setHour(hour);H.state.thermal=ir;frameStep(nowMs);
            return [stats(),grab()];
        }""",[hour,ir])
        a=np.asarray(Image.open(io.BytesIO(base64.b64decode(raw))),dtype=int)[:,:,:3]
        if old:frames[mode]=s,a
        else:
            pose,b=frames.pop(mode)
            assert s==pose
            diff=np.max(abs(a-b),2)
            body=diff[284:584,460:760]
            print(mode,'body max',body.max(),'over 2',np.sum(body>2),'frame max',diff.max(),flush=True)
            if mode=='day':assert (body>12).sum()>500
            else:assert np.sum(body>2)<10
runs=[]
def bench(page,old,hour,info):
    rows=page.evaluate("""async()=>{
      const rows=[];let last=0;
      while(H.state.z>-215){
        let t=await new Promise(requestAnimationFrame);
        const s=H.state,r=H.renderer.info.render;
        if(s.z<=-70)rows.push([t-last,r.calls,r.triangles,s.z,s.speed,s.hour]);
        last=t;
        if(t-loadedAt>32000)throw Error(JSON.stringify(H.snapshot()));
      }
      return rows;
    }""")
    t,c,tri,z,v,h=np.array(rows).T
    assert max(abs(h-hour))<.0001 and min(v)>0, (min(h),max(h),min(v),z[v.argmin()])
    def pct(a,p): return round(float(np.percentile(a,p)),2)
    result=dict(mode='current' if old else 'trial',hour=hour,initial=round(info[1],1),n=len(rows),
       p50=pct(t,50),p95=pct(t,95),p99=pct(t,99),max=pct(t,100),over25=int(sum(t>25)),over50=int(sum(t>50)),
       calls=pct(c,50),callRange=[int(min(c)),int(max(c))],tri=pct(tri,50),z=[round(z[0],2),round(z[-1],2)],speed=pct(v,50))
    runs.append(result)
    print(result,flush=True)
    (D/'pc.json').write_text(json.dumps(dict(chrome=browser.version,gpu=info[0],runs=runs),indent=2),'utf8')
import imageio_ffmpeg as ff
labels={15.1:('day','昼   15時06分'),18.6:('dusk','夕   18時36分'),23:('night','夜   23時00分')}
# Native render above, a fixed detail view below. Use the same crop and scale for both.
def composite(still=False,hour=None):
    w,h=(1280,720) if still else (960,540)
    bar=60 if still else 40
    zoom=h-bar
    filters=['[0:v]split[a][b]', '[a]crop=1280:720:0:0[l]','[b]crop=1280:720:0:720[r]',
        '[l][r]hstack,split=3[top][dl][dr]', f'[top]scale={w*2}:{h}[scene]',
        '[dl]crop=576:300:320:284[cl]','[dr]crop=576:300:1600:284[cr]',
        f'[cl][cr]hstack,scale={w*2}:{zoom}[details]']
    finish=f'[scene]pad=iw:ih+{bar}:0:{bar}:color=0x10191e[header];[header][details]vstack,drawbox=x={w-1}:y=0:w=2:h=ih:color=0x10191e:t=fill,drawbox=x=0:y={h+bar-1}:w=iw:h=2:color=0x10191e:t=fill'
    def label(x,text,color='f8f4e9',enable=None):
        nonlocal finish
        finish+=f",drawtext=fontfile='C\\:/Windows/Fonts/YuGothB.ttc':text='{text}':fontcolor=0x{color}:fontsize={30 if still else 22}:x={x}:y=({bar}-text_h)/2"
        if enable:finish+=f":enable='{enable}'"
    label(24,'A    現行')
    label(w+24,'B    塗装試作','86e2ca')
    for k,(t,(_,title)) in enumerate(labels.items()):
        if still and t!=hour:continue
        for x in (w,w*2):label(x-(230 if still else 175),title,'f5c47c',None if still else f'between(n,{120*k},{120*k+119})')
    graph=';'.join(filters+[finish])
    return graph.replace('576:300','576:297') if still else graph
def ffargs():
    return [ff.get_ffmpeg_exe(),'-loglevel','error','-y','-filter_complex_threads','2',
            '-f','rawvideo','-pixel_format','rgb24','-video_size','1280x1440','-framerate','30','-i','-']
def render_still(pair,hour):
    subprocess.run(ffargs()+['-filter_complex',composite(True,hour),'-frames:v','1',str(D/(labels[hour][0]+'.png'))],input=pair,check=True)
def capture():
    return subprocess.Popen(ffargs()+['-filter_complex',composite(),'-threads','3','-pix_fmt','yuv420p','-c:v','libx264',
        '-crf','15','-preset','veryfast','-movflags','+faststart',str(D/'drive.mp4')],stdin=subprocess.PIPE)
frames={}
measure=[]
def take(old,hour,i,s,raw):
    if old:
        frames[i]=(s,raw)
        return
    prev,b=frames.pop(i)
    assert prev==s,(i,prev,s)
    a0,a1=[np.asarray(Image.open(io.BytesIO(x)).convert('RGB')) for x in (b,raw)]
    d=a1.astype('int16')-a0
    maxdiff=np.max(abs(d),2)
    body=maxdiff[284:584,460:760]
    outside=int(np.count_nonzero(maxdiff>2)-np.count_nonzero(body>2))
    # Track the turquoise gate just above the bumper separately from the upper turret.
    gate=d[480:525,536:662].mean(2)
    top=d[300:392,565:700].mean(2)
    row=dict(hour=hour,frame=i,x=s[0],z=s[1],heading=s[2],speed=s[3],calls=s[-2],triangles=s[-1],
        maxChannel=int(maxdiff.max()),bodyMax=int(body.max()),outside2=outside,
        gateLit=int((gate>24).sum()),topLit=int((top>24).sum()),lit=int((d.mean(2)>24).sum()))
    measure.append(row)
    if i in (0,30,60,90,119):print(row,flush=True)
    pair=a0.tobytes()+a1.tobytes()
    if i==still_at[hour]:render_still(pair,hour)
    if task=='film':encoder.stdin.write(pair)
still_at={h:10 for h in labels}
with ThreadingHTTPServer(('127.0.0.1',0),Local) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(channel='chrome',headless=True,args=['--enable-gpu','--disable-background-timer-throttling'])
    try:
        print('Chrome',browser.version)
        if task=='bench':
            if len(sys.argv)>2:
                runs.extend(json.loads((D/'pc.json').read_text('utf8'))['runs'])
            for h in ([float(sys.argv[2])] if len(sys.argv)>2 else (15.1,23,18.6)):
                if len(sys.argv)<4:runs[:]=[r for r in runs if r['hour']!=h]
                order=[True,False,False,True,True,False] if h==15.1 else [False,True] if h==23 else [False,True,True,False,False,True]
                if len(sys.argv)>3:order=order[2:]
                for old in order:run(browser,server,old,h)
        elif task=='stills':
            for h in labels:
                for old in [True,False]:run(browser,server,old,h)
            for r in measure:print(r)
        elif task=='film':
            with capture() as encoder:
                for h in labels:
                    for old in [True,False]:run(browser,server,old,h)
                encoder.stdin.close()
                assert encoder.wait()==0
            (D/'frames.json').write_text(json.dumps(measure,separators=(',',':')),'utf8')
        else:
            for old in [True,False]:run(browser,server,old,15.1)
    finally:
        browser.close()
        server.shutdown()
