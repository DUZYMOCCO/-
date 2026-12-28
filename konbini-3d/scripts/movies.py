"""Capture real WebGL frames at fixed simulation steps, no frame files."""
import subprocess,base64,json
from imageio_ffmpeg import get_ffmpeg_exe
fps=24
def record(p,out):
 p.evaluate("""async()=>{
   window.FR=24;
   const {streetZ}=await import('/konbini-3d/js/avenue.js?v=23');
   // Hide only the targeting preview for the camera pass.
   v.store.setBlastPreview=(...args)=>t.setBlastPreview(0,0,0,1,0,false);
   const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
   window.imageFrame=([movie,i])=>{
    let time=i/FR,dt=1/FR;
    if(movie==='street'){
      if(time<3.25){
        const f=ease(time/3.25);
        pose(-2.7+2.7*f,14.8+2.2*f,2.97*(1-f),.01+.06*f);
      }else if(time<5.2){
        const f=ease((time-3.25)/1.95);
        pose(0,17+8.24*f,1.57*ease((time-3.6)/1.5),.066);
      }else if(time<12.5){
        const f=(time-5.2)/7.3;
        const x=103*f;
        pose(x,streetZ(x)+7.4,1.57+.20*Math.sin(f*8)-.26*Math.sin(f*11),
          .066+.52*Math.exp(-(((x-78)/8)**2)));
      }else{
        if(i===300){
          pose(104,16.8,Math.PI/2,-.1);g.setTravelMode('drive');g.player.carSpeed=18;
        }
        g.movePlayer(1,0,dt);
      }
    }else{
      const f=ease((time-6.1)/3.3)-ease((time-10.15)/3.3);
      if(f>0){
        g.player.travelMode='fly';g.player.alt=4+Math.min(1,f*7)*42;
        pose(99+228*f,18.7+12*Math.sin(f*3.14),Math.PI+1.24*Math.min(1,f*6),-.21-.68*Math.min(1,f*6));
      }else{
        g.player.travelMode='walk';g.player.alt=0;
        pose(99,18.7,Math.PI,.12);
      }
      if(i===36){
        const r=v.triggerSpectateDestruction(g);
        if(r?.collapsed?.length!==1||r.collapsed[0].id!=='pavilion')throw Error('target');
      }
      if(i===360&&!v.restoreTown(g))throw Error('restore');
    }
    g.step(dt);g.drainEvents();draw(dt);
    const state=t.getPavilion();
    return {frame:c.toDataURL('image/jpeg',.935).split(',')[1],sounds:t.drainImpacts(),
       phase:state.phase,cells:t.getStreamStats().resident,x:g.player.x};
   }
   pose(0,16,0,0);for(let i=0;i<18;i++){draw();await tick()}
 }""")
 for movie,seconds in [('street',21),('restore',17)]:
  if movie=='restore':
   p.evaluate("""async()=>{g.startSpectate();g.setTimeOfDay('noon');pose(99,18.7,Math.PI,.12);
     for(let i=0;i<24;i++){draw();await tick()}}""")
  args=[get_ffmpeg_exe(),'-nostdin','-v','error','-y','-f','image2pipe','-framerate',str(fps),'-c:v','mjpeg','-i','pipe:0']
  audio=[]
  if movie=='restore':
   for name in ('glass_fall','panel_land'):args+=['-i','assets/sfx/'+name+'.wav']
   audio=['-filter_complex','[1:a]adelay=1500[g];[2:a]asplit=3[a][b][c];[a]adelay=2292[a1];[b]adelay=2917[b1];[c]adelay=3417[c1];[g][a1][b1][c1]amix=inputs=4:normalize=0,alimiter=limit=0.92,apad[aout]','-map','0:v','-map','[aout]','-c:a','aac','-b:a','112k','-shortest']
  args+=audio+['-threads','3','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','20','-movflags','+faststart',str(out/(movie+'.mp4'))]
  cues=[]
  with subprocess.Popen(args,stdin=subprocess.PIPE) as ff:
   try:
    for i in range(seconds*fps):
     r=p.evaluate('imageFrame', [movie,i])
     ff.stdin.write(base64.b64decode(r.pop('frame')))
     if i%24==0 or r['sounds']:
      cues.append(dict(frame=i,**r))
     if i%120==0:print(movie,i,r,flush=True)
   finally:ff.stdin.close()
  assert ff.returncode==0
  if movie=='restore':
   assert any(c['phase']=='settled' and 'a1' not in c['cells'] for c in cues)
   assert any(c['phase']=='settled' and 'a1' in c['cells'] and c['frame']>=324 for c in cues)
   assert cues[-1]['phase']=='whole'
  else:assert cues[-1]['x']>270
  (out/(movie+'-cues.json')).write_text(json.dumps(cues,indent=1),'utf8')
