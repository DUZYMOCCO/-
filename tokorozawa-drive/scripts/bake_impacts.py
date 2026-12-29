"""Original modal impacts. Render once, mono PCM."""
import numpy as np, wave
from pathlib import Path
from scipy.signal import butter, sosfilt
sr=22050
rng=np.random.default_rng(114)
def write(name,a):
 with wave.open(str(Path('assets/sfx')/(name+'.wav')),'wb') as w:
  w.setparams((1,2,sr,len(a),'NONE',''))
  w.writeframes((a*(29500/abs(a).max())).astype('<i2').tobytes())
a=np.zeros(sr)
for j in range(34):
 i=int(sr*.63*rng.random()**2)
 t=np.arange(len(a)-i)/sr
 f=rng.uniform(1650,5600)
 a[i:]+=(np.sin(6.283*f*t)+.42*np.sin(6.283*1.61*f*t)+rng.normal(size=len(t))*np.exp(-230*t))*np.exp(-rng.uniform(18,52)*t)/(1+i/4500)
write('glass_fall',a)
t=np.arange(int(.79*sr))/sr
noise=rng.normal(size=len(t))
body=sosfilt(butter(3,290,fs=sr,output='sos'),noise)
a=np.sin(6.283*(64+32*np.exp(-26*t))*t)*np.exp(-12*t)+body*5*np.exp(-7*t)+noise*.27*np.exp(-31*t)
write('panel_land',a)
