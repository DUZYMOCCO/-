"""Run python -B docs/kazaki/drive.py compare shots | compare bench | after film.
Only loopback exposes the field host. Disposable Playwright contexts, no player saves."""
import base64, json, os, pathlib, subprocess, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
from statistics import median
D = pathlib.Path(__file__).resolve().parent
os.chdir(D.parents[1])
mode, task = sys.argv[1:]
assert (mode,task) in [('compare','shots'),('compare','bench'),('after','film')]
frames={}
poses={}
base = {f: subprocess.check_output(['git','show','f3a90796:iron-harbor/'+f]) for f in
        ['index.html','startup.js','03_field/material.js','03_field/field.js','03_field/geometry.js','03_field/objects.js','03_field/shadows.js']}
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
        if f=='03_field/field.js' and task in ['film','shots']:
            b=b.replace(b'raf=requestAnimationFrame(run)',b'window.frameStep=run')
        self.send_response(200)
        self.send_header('Content-Type',self.guess_type(f)+'; charset=utf-8')
        self.send_header('Content-Length',str(len(b)))
        self.end_headers()
        self.wfile.write(b)
def run(browser,server,old):
    server.old=old
    page=browser.new_page(viewport={'width':1280,'height':720}, service_workers='block')
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda m:errors.append(m.text[:1400]) if m.type=='error' else None)
    try:
        page.goto('http://127.0.0.1:%s/'%server.server_port,wait_until='load')
        page.wait_for_function("window.loadedAt>0",timeout=15000)
        info=page.evaluate("""() => {
          const gl=H.renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
          return [gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),loadedAt,H.snapshot().assets]
        }""")
        print('before' if old else 'after',info,flush=True)
        page.evaluate('H.setHour(15.1)')
        page.keyboard.down('w')
        if task=='bench':
            data=page.evaluate("""async()=>{
              const rows=[];let last=0;
              while(H.state.z>-215){
                let t=await new Promise(requestAnimationFrame);
                const s=H.state;
                if(s.z<=-70)rows.push([t-last,H.renderer.info.render.calls,H.renderer.info.render.triangles,s.z]);
                last=t;
                if(t-loadedAt>30000)throw Error(JSON.stringify(H.snapshot()));
              }
              return rows;
            }""")
            times=sorted(x[0] for x in data)
            print(json.dumps(dict(n=len(times),p50=median(times),p95=times[int(len(times)*.95)],p99=times[int(len(times)*.99)],worst=max(times),slowAt=[round(abs(a[3])) for a in data if a[0]>25],over25=sum(t>25 for t in times),over50=sum(t>50 for t in times),calls=median(x[1] for x in data),tri=median(x[2] for x in data),start=data[0][-1],end=data[-1][-1])),flush=True)
        else:
            page.evaluate("""()=>{
              let i=0;window.nextFrame=()=>frameStep(window.nowMs=1000+(i++)*1000/30);
              window.untilZ=z=>{while(H.state.z>z&&i<800)nextFrame(); if(i>=800)throw Error(JSON.stringify(H.snapshot()))};
              window.grab=()=>H.renderer.domElement.toDataURL('image/jpeg',.96).split(',')[1];
              nextFrame();
            }""")
            if task=='shots':
                for z in [-105,-133,-159,-184]:
                    page.evaluate('z=>untilZ(z)',z)
                    for h in [15.1,23]:
                        raw,s=page.evaluate("""h=>{H.setHour(h); frameStep(nowMs);
                        return [grab(),H.snapshot()]}""",h)
                        print(z,h,s['z'],s['camera'],s['calls'],s['triangles'],flush=True)
                        pose=[s['x'],s['z'],s['heading'],s['hour'],s['camera']]
                        assert pose==poses.setdefault((z,h),pose)
                        frames[old,z,h]=base64.b64decode(raw)
                    page.evaluate('H.setHour(15.1)')
            if task=='film':
                import imageio_ffmpeg as ff
                page.evaluate('untilZ(-78)')
                with subprocess.Popen([ff.get_ffmpeg_exe(),'-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-','-threads','3','-pix_fmt','yuv420p','-c:v','libx264','-crf','17','-movflags','+faststart',str(D/'drive.mp4')],stdin=subprocess.PIPE) as enc:
                    for i in range(500):
                        raw,z=page.evaluate('()=>{nextFrame();return [grab(),H.state.z]}')
                        enc.stdin.write(base64.b64decode(raw))
                        if z<=-207: break
                    enc.stdin.close()
                    assert enc.wait()==0 and z<=-207
                    print(i+1,z)
    finally:
        page.close()
        if errors: print(errors)
    assert not errors
with ThreadingHTTPServer(('127.0.0.1',0),Local) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(channel='chrome',headless=True,args=['--enable-gpu','--disable-background-timer-throttling'])
    try:
        print('Chrome',browser.version)
        orders={'bench':[True,False,False,True,True,False], 'shots':[True,False], 'film':[False]}
        for old in orders[task]:
            run(browser,server,old)
    finally:
        browser.close()
        server.shutdown()


if task=='shots':
    import imageio_ffmpeg as ff
    for name,h,rows in [('day',15.1,[-105,-133]),('exit',15.1,[-159,-184]),('night',23,[-133,-159])]:
        data=b''.join(frames[b,z,h] for z in rows for b in [True,False])
        subprocess.run([ff.get_ffmpeg_exe(),'-loglevel','error','-y','-f','image2pipe',
            '-vcodec','mjpeg','-i','-','-vf','tile=2x2:padding=4:color=black',
            '-frames:v','1','-q:v','2',str(D/(name+'.jpg'))],input=data,check=True)
