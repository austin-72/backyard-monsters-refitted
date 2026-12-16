import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

import numpy as np, cv2
def wblur(a,s):
    p=int(s*4)+2
    b=np.pad(a,((p,p),(p,p)),mode='wrap')
    return cv2.GaussianBlur(b,(0,0),s)[p:-p,p:-p]
rng=np.random.default_rng(666)
N=1024
def pnoise(beta, seed, lo=2):
    r=np.random.default_rng(seed)
    f=np.fft.fftfreq(N)*N
    fx,fy=np.meshgrid(f,f)
    k=np.sqrt(fx**2+fy**2); k[0,0]=1
    amp=1/k**beta; amp[k<lo]=0
    ph=r.uniform(0,2*np.pi,(N,N))
    n=np.real(np.fft.ifft2(amp*np.exp(1j*ph)))
    n=(n-n.mean())/n.std()
    return n
base=pnoise(1.6,1)*0.6+pnoise(1.0,2,lo=40)*0.4      # mottled ash, fine grain
large=pnoise(2.2,3)                                 # big patches
# periodic Voronoi cracks
pts=rng.uniform(0,N,(140,2))
tiled=np.concatenate([pts+np.array([dx,dy])*N for dx in (-1,0,1) for dy in (-1,0,1)])
yy,xx=np.mgrid[0:N,0:N].astype(np.float32)
d1=np.full((N,N),1e9,np.float32); d2=np.full((N,N),1e9,np.float32)
for p in tiled:
    d=np.hypot(xx-p[0],yy-p[1])
    m=d<d1
    d2=np.where(m,d1,np.minimum(d2,d))
    d1=np.where(m,d,d1)
edge=d2-d1                                  # 0 on the cracks
# wobble the cracks with noise so they aren't straight
wob=pnoise(1.3,4,lo=6)*4.5
edge=edge+wob
crack=np.clip(1-np.abs(edge)/3.2,0,1)**1.5   # thin dark lines
crackwide=np.clip(1-np.abs(edge)/9,0,1)
# colour
t=np.clip(0.5+0.18*base+0.12*large,0,1)[...,None]
dark=np.array([28,16,13],np.float32); light=np.array([104,56,38],np.float32)
img=dark+(light-dark)*t
# plates slightly raised: lighten near centre of plates, darker at their rims
plate=np.clip(d1/ (d2+1e-3),0,1)[...,None]
img*= (1.06-0.18*plate)
img*= (1-0.55*crack[...,None])
# ember glow in some cracks (where large-scale noise is high), kept rare so things on top read
hot=np.clip((large-0.55)*1.6,0,1)*np.clip((pnoise(1.8,5)-0.1)*1.4,0,1)
glow_core=crack*hot
glow=wblur(glow_core.astype(np.float32),5)
glow=glow/ (glow.max()+1e-6)
ember=np.array([255,110,25],np.float32); core=np.array([255,215,120],np.float32)
img=img*(1-0.55*glow[...,None])+ember*0.55*glow[...,None]
img=img*(1-0.8*glow_core[...,None])+core*0.8*glow_core[...,None]
# fine speckle (ash grains)
sp=rng.normal(0,1,(N,N)).astype(np.float32)
sp=wblur(sp,0.7)
img+=sp[...,None]*5
img=np.clip(img,0,255).astype(np.uint8)
cv2.imwrite(OUTDIR+'/background.jpg',cv2.cvtColor(img,cv2.COLOR_RGB2BGR),[cv2.IMWRITE_JPEG_QUALITY,88])
print(img.reshape(-1,3).mean(0))
# seam check tile 2x2 preview
t2=np.tile(img,(2,2,1))
pass  # cv2.imwrite('/tmp/mr3/bg_tile.png',cv2.cvtColor(cv2.resize(t2,(1024,1024),interpolation=cv2.INTER_AREA),cv2.COLOR_RGB2BGR))
