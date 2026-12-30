"""Offline bake. Run from this worktree with python -B docs/kazaki/bake.py."""
import json
import struct
import subprocess
import tempfile
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
FIELD = ROOT / '03_field'
MS = ROOT.parent / 'tokorozawa-drive/assets/textures/matsynth'
PH = Path('D:/制作素材/PolyHaven/メタルタンク_20261227/textures')
BOB = Path('D:/Apps/BOB-1.3.3/bob.exe')


def gray(path):
    im = Image.open(path).convert('L').resize((384,384), Image.Resampling.LANCZOS)
    a = np.asarray(im, dtype=np.float32)
    return np.clip((a-a.mean())/max(a.std(),1e-4),-2.6,2.6)


def material():
    def ph(key):
        return gray(PH/key/(key+'_diff_1k.jpg'))
    def ms(key):
        return gray(MS/('ms_'+key+'.webp'))
    stone = ms('concrete_albedo')
    pores = ms('concrete_rough')
    mill = ms('mill_steel_rough')
    dust = .68*ph('rubble') + .31*stone - .18*pores
    shale = .57*ph('cracked_concrete') + .42*pores + .26*stone.T
    steel = .55*ph('rusty_painted_metal') + .38*ms('mill_steel_albedo') - .29*mill
    rgb = np.stack([dust,shale,steel],axis=-1)
    out = FIELD/'assets/kazaki-grain.webp'
    Image.fromarray(np.clip(128+49*rgb,0,255).astype('uint8')).save(out,quality=89,method=6)
    print(out.name,out.stat().st_size)


# An abandoned bucket conveyor. The upper span has fallen into the basin.
# Z up in Pipe. One static silhouette, no texture coordinates or moving parts.
def trestle():
    parts = []
    def box(x,y,z,w,d,h,angle=0):
        parts.append(f'box({w},{d},{h}) | rot(0,{angle},0) | move({x},{y},{z})')
    def cable(points,r):
        parts.append(f'tube({points}, {[r]*len(points)}, segs=3)')
    for x,h in [(-28,18),(0,40),(39,26)]:
        for side in (-1,1):
            cable([(x+side*6,0,-6),(x+side*3,0,h)],1.35)
        for j in ([1,2,3] if x==0 else [2]):
            box(x,0,h*j/4,11-j,2,.9)
            cable([(x-4,0,h*(j-1)/4),(x+4,0,h*j/4)],.67)
        box(x,0,h,10,6,2)
    box(0,0,44,12,8,7)
    box(1,0,48,15,10,1.1)
    box(-1,1,52,1.1,1.1,10)
    box(-14,0,29,38,4,3,-38)
    box(12,0,38,23,4,2.2,12)
    box(50,0,19,31,4,2.5,31)
    cable([(1,0,47),(11,0,42),(23,0,38)],.5)
    cable([(21,0,35),(24,0,28),(25,0,18)],.46)
    cable([(-4,0,44),(-17,0,29),(-34,0,22),(-52,0,-2)],.54)
    return 'ore_lift = join(\n'+',\n'.join(parts)+'\n) | flat()\n'


def bake_landmark():
    with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as temp:
        src = Path(temp)/'lift.pipe'
        out = Path(temp)/'lift.glb'
        src.write_text(trestle(),encoding='utf8')
        subprocess.run([BOB,'eval',src,'--scene','--out',out], check=True)
        raw = out.read_bytes()
    n, = struct.unpack_from('<I',raw,12)
    doc = json.loads(raw[20:20+n])
    def data(i):
        a = doc['accessors'][i]
        v = doc['bufferViews'][a['bufferView']]
        offset = 28+n+v.get('byteOffset',0)+a.get('byteOffset',0)
        fmt = {5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']]
        return np.frombuffer(raw,fmt,count=a['count']*(3 if a['type']=='VEC3' else 1),offset=offset)
    p, = doc['meshes'][0]['primitives']
    vertices = data(p['attributes']['POSITION']).reshape(-1,3)
    indices = data(p['indices'])
    # BOB's GLB output is Y up. Weld flat-shaded corners and store decimetres.
    assert vertices[:,1].max()>54, vertices.max(axis=0)
    pts, remap = np.unique(np.rint(vertices*10).astype(int),axis=0,return_inverse=True)
    geom = dict(points=pts.tolist(),faces=remap.reshape(-1)[indices].tolist())
    print(len(pts),'points,',len(indices)//3,'triangles')
    (FIELD/'assets/ore-lift.js').write_text(
        '// BOB 1.3.3 | docs/kazaki/bake.py | decimetres, Y up\nexport default '+
        json.dumps(geom,separators=(',',':'))+';\n',encoding='utf8',newline='\n')


if __name__=='__main__':
    material()
    bake_landmark()
