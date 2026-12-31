"""BOB 1.4 offline fracture. Author in metres, Z up. Export indexed Y-up triangles."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json, math, struct, subprocess, sys

ROOT = Path(__file__).resolve().parents[1]
BOB = sys.argv[1] if len(sys.argv) > 1 else 'D:/Apps/BOB-1.4/bob.exe'
assert subprocess.check_output([BOB,'version'], encoding='utf8').splitlines()[0] == 'bob 1.4'

def slab(points, depth, angles, offset):
    return f'extrude2d({points}, {-depth/2}, {depth/2}) | rot{angles} | move{offset}'

def bake(src):
    with TemporaryDirectory(dir=ROOT/'scripts') as tmp:
        dest = Path(tmp)/'part.stl'
        run = subprocess.run([BOB,'eval','--out',dest,'-'],input=src,encoding="utf8",capture_output=True)
        if run.returncode:
            raise RuntimeError(run.stdout+run.stderr)
        data = dest.read_bytes()
    verts, faces = {}, []
    for values in struct.iter_unpack('<12fH', data[84:]):
        for k in (3,6,9):
            x,y,z = values[k:k+3]
            v = tuple(round(a*1000) for a in (x,z,-y))
            faces.append(verts.setdefault(v,len(verts)))
    return [list(verts),faces]

def fracture(w,d):
    # The same jagged edges bound the stump, the fallen courses and the lintel.
    rows = [[(x*w, h + dy) for x,dy in zip([-.5,-.27,.02,.24,.5], offsets)]
            for h,offsets in [(0,[0]*5),(.33,[.18,-.09,.05,-.14,.06]),
                (1.08,[-.04,.11,-.14,.03,.06]),(1.86,[.12,-.08,.02,.14,-.13]),
                (2.62,[-.12,.12,-.02,.1,-.07]),(3,[0]*5)]]
    parts=[]
    for i in (0,4):
        parts.append(slab(rows[i]+rows[i+1][::-1],d,(90,0,0),(0,0,0)))
    for i in range(1,4):
        for j,(a,b) in enumerate([(0,2),(2,4)]):
            pts = rows[i][a:b+1]+rows[i+1][a:b+1][::-1]
            poly = [(round(x+(.25 if j==0 else -.25)*w,4),round(z-(.71+.76*(i-1)),4)) for x,z in pts]
            side = 1 if j else -1
            # Tilt the top course onto the lower slabs, keeping the low edge supported.
            tilt = side*(19 if w>1 else 27) if i==3 else 0
            low = min(y*math.sin(math.radians(tilt)) for _,y in poly)-d/2*math.cos(math.radians(tilt))
            # Wall panels topple inside the shell, clear of the next frontage.
            offset = [-.84,-1.96,-1.28] if w>1 else [.78,-.83,.61]
            parts.append(slab(poly,d,(tilt,0,side*[17,-12,42][i-1]),
                              (side*(w*.24+.14),offset[i-1]+side*.1,(d*.9 if tilt else 0)-low)))
    # Kinked steel ties sprouting out of the torn lower face.
    ties = [slab([(-.02,.08),(.02,.08),(.02,.52),(.31,.76),(.48,.78),(.47,.83),(.28,.8),(-.02,.55)],
                 .043,(90,0,angle),(x,0,0)) for angle,x in [(32,w*.17),(-144,-w*.26)]]
    return [bake('join('+','.join(items)+')') for items in [parts,ties]]

output = {'post':fracture(.28,.36),'wall':fracture(2.8,.18)}
(ROOT/'assets/models/shop-breaks.js').write_text('// BOB 1.4 | scripts/bake_shop_breaks.py | mm, Y up\nexport default '+json.dumps(output,separators=(',',':'))+';\n',encoding='utf8')
