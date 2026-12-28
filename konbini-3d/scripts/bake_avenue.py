"""Offline build. Run from konbini-3d with numpy and Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw
import subprocess,tempfile,random, json, math, io, urllib.request, struct
import numpy as np
from math import sin,cos,pi
dst=Path('assets/avenue')
cells=dst/'cells'
cells.mkdir(parents=True,exist_ok=True)
def save(path,data):
 path.write_text(json.dumps(data,separators=(',',':'),ensure_ascii=False),encoding='utf8')
def maps():
 outer=json.loads(Path('assets/map/mihara_4km_roads.json').read_text('utf8'))
 # Keep the rail network, main roads and DEM at all distances.
 small={}
 for road in outer['r']:
  if road[1]: continue
  for x,z,ex,ez in zip(road[2::2],road[3::2],road[4::2],road[5::2]):
   n=max(1,math.ceil(math.hypot(ex-x,ez-z)/96))
   for k in range(n):
    a,b=x+(ex-x)*k/n,z+(ez-z)*k/n
    c,d=x+(ex-x)*(k+1)/n,z+(ez-z)*(k+1)/n
    # A segment can begin inside the core and end up to 48 m outside it.
    # Keep its original endpoint in the adjacent page to avoid a missing link.
    if max(abs(a),abs(b),abs(c),abs(d))<495:continue
    key=(max(-4,min(3,math.floor((a+c)/1000))),max(-4,min(3,math.floor((b+d)/1000))))
    small.setdefault(key,[]).append([road[0],*[round(q,2) for q in (a,b,c,d)]])
 outer['r']=[r for r in outer['r'] if r[1]]
 outer['pages']=sorted(small)
 save(dst/'arteries.json',outer)
 for (x,z),rows in small.items():save(cells/f'r{x}_{z}.json',rows)
 # Compiled from the main street RdCL. Sidewalk planting and details are estimates.
 data=json.loads(Path('assets/map/mihara_1km.json').read_text('utf8'))
 pts=sorted(set((x/10,z/10) for r in data['r'] if r[1]==1 for x,z in zip(r[2::2],r[3::2]) if -40<=x<=3956 and 155<=z<=195 and x not in (550,745)))
 print('centreline',pts)
 def at(x):
  for (a,b),(c,d) in zip(pts,pts[1:]):
   if a<=x<=c:return round(b+(x-a)*(d-b)/(c-a),3)
  raise ValueError(x)
 rng=random.Random(54)
 for i in range(6):
  hedge=[];fixtures=[]
  for k in range(i*64,(i+1)*64):
   for s in (1,-1):
    if k<5 or (s<0 and k<17) or 196<=k<=218 or 309<=k<=326:continue
    if k%5==0: fixtures.append([k,at(k),s])
    if s>0 and (k<21 or 56<=k<=71):continue
    if s<0 and 224<=k<=247:continue
    if (k+3*s)%23<4:continue
    hedge.append([k+.5,at(k+.5),s,round(rng.uniform(.41,.65),2),rng.randrange(32768)])
  save(cells/f'a{i}.json',dict(hedge=hedge,fixtures=fixtures))
def materials():
 def photo(slug):
  url=f'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/{slug}/{slug}_diff_1k.jpg'
  raw=urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Konbini3D-offline-material-bake/1.0'}),timeout=25).read()
  return Image.open(io.BytesIO(raw)).convert('RGB').resize((512,512),Image.Resampling.LANCZOS)
 def ms(name):
  a=np.asarray(Image.open('assets/textures/matsynth/ms_'+name+'.webp').convert('L'),float)
  return (a-a.mean())/max(a.std(),1)
 def bake(id,im,gain,amount,tone):
  a=np.asarray(im,dtype=float)
  a=(a-a.mean(axis=(0,1)))*gain+tone+amount[:,:,None]
  Image.fromarray(np.uint8(np.clip(a,0,255))).save(dst/(id+'.webp'),quality=82)
 wood=ms('oak_albedo');con=ms('concrete_albedo');r=ms('concrete_rough')
 bake('bark',photo('bark_willow_02'),.94,5*wood.T+3*con,[121,104,85])
 ground=photo('gravelly_sand')
 bake('loam',ground,.98,6*r+8*con,[109,87,62])
 bake('grit',ground,.74,5*con+3*r,[152,144,128])
 bake('curb',Image.open('assets/textures/matsynth/ms_concrete_albedo.webp').convert('RGB'),1,6*r+4*con-12*np.maximum(0,con-1),[180,176,163])
 # Leaf sprays with tapered stems. Bleed leaf colour into transparent texels.
 rng=random.Random(16)
 leaf=Image.new('RGBA',(1024,1024),(116,161,65,0));pen=ImageDraw.Draw(leaf)
 for j in range(-4,5):
  x,y=512,1000-abs(j)*80
  ex,ey=512+106*j,65+abs(j)*55+rng.uniform(-35,35)
  pen.line((512,1024,x,y,ex,ey),fill=(96,99,42,255),width=5)
  for i in range(19):
   t=(i+rng.random())/19
   a=x+(ex-x)*t;b=y+(ey-y)*t
   angle=j*.16+rng.uniform(.35,1.31)*(-1)**i
   l=rng.uniform(60,128);w=l*rng.uniform(.21,.34)
   u,v=sin(angle),-cos(angle)
   poly=[(a+u*l*t-v*w*k,b+v*l*t+u*w*k) for t,k in [(0,0),(.26,.8),(.52,1),(.8,.52),(1,0),(.76,-.58),(.43,-1),(.22,-.74)]]
   shade=rng.uniform(.67,1.25)
   pen.polygon(poly,tuple(int(c*shade) for c in (121,169,64))+(255,))
   pen.line((a,b,a+u*l*.84,b+v*l*.84),fill=(156,192,89,255),width=2)
 leaf.resize((512,512),Image.Resampling.LANCZOS).save(dst/'spray.webp',quality=86)
def tree(tall,seed):
 # BOB uses Z up. Units are metres.
 tubes=[];sheets=[]
 def vec(v):return '(%0.5f,%0.5f,%0.5f)'%(v[0],-v[2],v[1])
 rng=random.Random(seed); R=rng.uniform
 V=lambda *p:np.array(p,dtype=float)
 def unit(v):return v/(np.linalg.norm(v) or 1)
 def ray(a,r,y):return V(cos(a)*r,y,sin(a)*r)
 meshes={}
 def part(name):return meshes.setdefault(name,([],[]))
 def tube(p,rs,sides=6):
  tubes.append('tube(['+','.join(map(vec,p))+'],['+','.join('%.5f'%r for r in rs)+'],segs=%d)'%sides)
 def spray(c,a,l,hue):
  # Folded, curved spray following a terminal branch, Y up.
  slope=R(-.46,1.08);v=ray(a,cos(slope),sin(slope));u=ray(a+pi/2,1,R(-.42,.42))
  for level in ['crown','mid','far']:
   if level=='mid' and hue%3:continue
   if level=='far' and hue%7:continue
   scale=l*dict(crown=1,mid=1.56,far=2.15)[level]
   verts,idx=part(level);first=len(verts)
   for i in (0,1):
    for j in (-1,0,1) if level=='crown' else (-1,1):
     point=c+scale*(v*(i-.32)+u*j*.53+V(0,(1-abs(j))*.18-i*.14,0))
     light=max(.33,min(1.32,(point[1]-2)*.14+.26))*R(.85,1.14)
     verts.append([*point,*unit(V(0,1,0)+ray(a,.38,0)),(j+1)*.5,i,light*.96,light,light*.85])
   if level=='crown':
    row=lambda a:'['+','.join(vec(v[:3]) for v in a)+']'
    sheets.append('sheet(['+row(verts[-6:-3])+','+row(verts[-3:])+'],t=0.003)')
   n=3 if level=='crown' else 2
   for j in range(n-1):
    k=first+j;idx.extend([k,k+n,k+1,k+1,k+n,k+n+1])
 base=V(0,0,0);fork=V(-.08,2.48,.09)
 tube([base,V(.01,.20,0),V(.055,.77,-.06),V(.04,1.66,.02),fork,V(-.16,3.35,.2),V(.1,4.7,.11),V(.25,5.9,0)],[.37,.28,.206,.183,.166,.136,.092,.035],10)
 for j in range(7):
  a=j*2.4;tube([V(0,.36,0),ray(a,.31,.12),ray(a,R(.48,.68),.008)],[.117,.089,.014])
 n=0
 for j in range(13):
  a=j*2.39996+R(-.28,.28);f=j/12
  origin=fork*(1-f)+V(.1,4.95,.11)*f
  reach=(1.48 if tall else 2.75)*R(.72,1.12)*(1-.57*f*f)
  end=ray(a,reach,(5.6+f*2.68 if tall else 4.9+f*1.86)+R(-.4,.45))
  elbow=origin*.56+end*.44+ray(a+.9,.24,.19)
  tube([origin,elbow,end],[.105-.043*f,.067,.023],6)
  for q in range(5):
   t=.18+.19*q;start=elbow*(1-t)+end*t
   b=a+(-1)**q*R(.6,1.72)
   tip=start+ray(b,R(.36,.9)*(.69 if tall else 1),R(.34,1.22))
   tube([start,(start+tip)/2+ray(b,.08,-.08),tip],[.045,.032,.009],4)
   for k in range(9):
    th=b+k*2.4;off=ray(th,R(.04,.57),R(-.36,.46))
    spray(tip+off,th,R(.76,1.46),n);n+=1
 bob=r'D:\Apps\BOB-1.3.3\bob.exe'
 with tempfile.TemporaryDirectory(dir=dst) as work:
  src=Path(work)/'avenue.pipe';glb=Path(work)/'tree.glb'
  src.write_text('wood = join('+',\n'.join(tubes)+') | smooth(angle=64) | mat("wood")\ncrown = join('+',\n'.join(sheets)+') | mat("leaf")\n','utf8')
  subprocess.run([bob,'eval',str(src),'--scene','--out',str(glb)],check=True)
  raw=glb.read_bytes()
 length=struct.unpack_from('<I',raw,12)[0]
 model=json.loads(raw[20:20+length]);baseOffset=28+length
 def read(index):
  a=model['accessors'][index];v=model['bufferViews'][a['bufferView']]
  return np.frombuffer(raw,dtype={5126:'<f4',5123:'<u2',5125:'<u4'}[a['componentType']],count=a['count']*(3 if a['type']=='VEC3' else 1),offset=baseOffset+v.get('byteOffset',0)+a.get('byteOffset',0))
 from scipy.spatial import cKDTree
 for m in model['meshes']:
  pr=m['primitives'][0];p=read(pr['attributes']['POSITION']).reshape(-1,3)
  if m['name']=='wood':
   x,y,z=p.T;normal=read(pr['attributes']['NORMAL']).reshape(-1,3)
   # Cylindrical UVs with split wrap seam; prevent mirrored V patterns.
   u=np.arctan2(normal[:,2],normal[:,0])/(2*pi)+.5
   v=np.column_stack((p,normal,u,y*.61,np.ones((len(p),3)))).tolist()
   idx=read(pr['indices']).astype(int).reshape(-1,3)
   seam={}
   for tri in idx:
    if np.ptp(u[tri])>.5:
     for j,k in enumerate(tri):
      if u[k]>.5:continue
      if k not in seam:
       seam[k]=len(v);copy=v[k][:];copy[6]+=1;v.append(copy)
      tri[j]=seam[k]
   meshes['wood']=(v,idx.ravel().tolist())
  elif m['name']=='crown':
   # Collapse the 3 mm shell pairs into double-sided leaves, retaining folds and UVs.
   v=np.array(meshes['crown'][0])
   dist,ix=cKDTree(p).query(v[:,:3])
   assert dist.max()<.006
   v[:,:3]=p[ix]
   meshes['crown']=(v,meshes['crown'][1])
 assert 'wood' in meshes
 doc=dict(asset=dict(version='2.0',generator='BOB 1.3.3 / Konbini avenue bake 1'),buffers=[],bufferViews=[],accessors=[],meshes=[],nodes=[],scenes=[dict(nodes=[])],scene=0)
 buf=bytearray()
 def access(x,fmt,kind):
  while len(buf)%4:buf.append(0)
  arr=np.asarray(x,dtype=fmt);view=len(doc['bufferViews'])
  doc['bufferViews'].append(dict(buffer=0,byteOffset=len(buf),byteLength=arr.nbytes))
  buf.extend(arr.tobytes());a=dict(bufferView=view,componentType={'<f4':5126,'<u2':5123,'u1':5121}[fmt],count=len(arr),type=kind)
  if fmt=='u1':a['normalized']=True
  if kind=='VEC3':a.update(min=arr.min(0).tolist(),max=arr.max(0).tolist())
  doc['accessors'].append(a);return len(doc['accessors'])-1
 for name,(verts,idx) in meshes.items():
  arr=np.array(verts)
  attrs={key:access(arr[:,i:j],'<f4','VEC'+str(j-i)) for key,i,j in [('POSITION',0,3),('NORMAL',3,6),('TEXCOORD_0',6,8)]}
  if name!='wood':
   colors=np.clip(arr[:,8:11]*255,0,255)
   attrs['COLOR_0']=access(np.column_stack((colors,np.full(len(arr),255))),'u1','VEC4')
  k=len(doc['nodes']);doc['nodes'].append(dict(name=name,mesh=k));doc['scenes'][0]['nodes'].append(k)
  doc['meshes'].append(dict(primitives=[dict(attributes=attrs,indices=access(idx,'<u2','SCALAR'))]))
 while len(buf)%4:buf.append(0)
 doc['buffers']=[dict(byteLength=len(buf))]
 head=json.dumps(doc,separators=(',',':')).encode();head+=b' '*(-len(head)%4)
 (dst/('upright.glb' if tall else 'spreading.glb')).write_bytes(struct.pack('<4sIII4s',b'glTF',2,len(head)+len(buf)+28,len(head),b'JSON')+head+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
if __name__=='__main__':
 maps();materials();tree(False,183);tree(True,821)
