"""Bake periodic bridge material maps. One repeat represents 2.5 metres."""
from pathlib import Path
import numpy as np
from PIL import Image

out = Path(__file__).resolve().parents[1] / 'assets/textures/rail'
rng = np.random.default_rng(379)
N = 512
y,x = np.mgrid[0:N,0:N]

def noise(w,h):
    v = rng.standard_normal((h,w))
    u,t = x*w/N,y*h/N
    i,j = u.astype(int),t.astype(int)
    def row(j):
        return v[j,i]*(1-u+i)+v[j,(i+1)%w]*(u-i)
    return row(j)*(1-t+j)+row((j+1)%h)*(t-j)

def save(name,base,tint):
    data = np.clip(base[...,None]+tint,0,255).astype(np.uint8)
    Image.fromarray(data).save(out/('bridge_'+name+'.webp'),quality=85)

grain = rng.standard_normal((N,N))
cloud = noise(5,5)*6+noise(23,23)*4+noise(90,90)*4
runoff = np.maximum(noise(52,3)+noise(210,5)*.55,0)
concrete = 213 + grain*10 + cloud - runoff*12 + noise(5,48)*2
# Form plywood edges, shadow and exposed lip. Recessed circular tie sockets.
for a in [x,y]:
    d = a%256
    concrete -= 58*(d<2)+12*np.exp(-np.minimum(d,256-d)/6)
    concrete += 25*(d==2)
u,v=x%128-64,y%128-64
r=np.hypot(u,v)
concrete -= 77*(r<5)+34*(r<2)+18*((r>=5)&(r<7))
concrete += 46*((r>=5)&(r<7)&(v>0))
concrete -= np.exp(-abs(u)/6)*np.exp(-v/22)*(v>0)*36
save('concrete',concrete,[3,1,-3])
# Painted steel splice plates with paired rivet rows and oxide trails.
steel = 224+cloud*.7+grain*5-runoff*5
edge = np.minimum(x,N-x)
steel -= 52*(edge<2)+32*((edge>=22)&(edge<25))+32*np.exp(-abs(edge-24)/6)
steel += 22*(edge==21)
u,v=edge-11,y%56-28
r=np.hypot(u,v)
steel += (r<5)*(-13*v-10)-(r<6)*27
rust=np.clip((runoff+.4)*np.exp(-abs(u)/6-v.clip(0)/25)*(v>0),0,1)
save('steel',steel,rust[...,None]*[-35,-112,-149])
