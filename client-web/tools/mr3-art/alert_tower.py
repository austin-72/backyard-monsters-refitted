"""The stronghold defenders: the original Map Room 3 alert tower, recoloured for the Inferno (its blue band molten
orange, its iron warmer and darker, its wall spikes bone, the moss on its feet ember red). Its relation lights stay the
original's (copy worldmap/icons/fortification_light_*_v2.png)."""
import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

from PIL import Image
import numpy as np, colorsys, glob, os
V=ROOT+'/server/public/assets/worldmap/icons/'
def recolor(path):
    im=Image.open(path).convert('RGBA'); a=np.asarray(im).astype(np.float32)/255
    rgb=a[...,:3]; al=a[...,3]
    mx=rgb.max(-1); mn=rgb.min(-1); d=mx-mn+1e-6
    r,g,b=rgb[...,0],rgb[...,1],rgb[...,2]
    h=np.where(mx==r,((g-b)/d)%6,np.where(mx==g,(b-r)/d+2,(r-g)/d+4))*60
    s=np.where(mx>0,d/(mx+1e-6),0); v=mx
    blue=(h>165)&(h<255)&(s>0.25)
    # blue glass/lights -> molten orange, a touch brighter
    nh=np.where(blue,18+ (h-200)*0.15,h)
    ns=np.where(blue,np.clip(s*1.15,0,1),s)
    nv=np.where(blue,np.clip(v*1.25+0.05,0,1),v)
    # everything else: a warmer, darker iron
    grey=~blue&(s<0.35)
    nv=np.where(grey,v*0.82,nv)
    nh=np.where(grey,np.where(s<0.08,20,h*0.6+20*0.4),nh)
    ns=np.where(grey,np.clip(s+0.12,0,1),ns)
    # the wall's spikes (pale green-yellow) -> bone; the moss on the feet (dark green) -> ember red
    green=(h>55)&(h<165)&(s>0.15)
    bone=green&(v>0.42)
    moss=green&~bone
    nh=np.where(bone,38,nh); ns=np.where(bone,np.clip(s*0.45,0,0.32),ns); nv=np.where(bone,np.clip(v*1.08,0,1),nv)
    nh=np.where(moss,8,nh); ns=np.where(moss,np.clip(s*1.1,0,1),ns); nv=np.where(moss,v*0.95,nv)
    hh=(nh/60)%6; i=np.floor(hh).astype(int); f=hh-i
    p=nv*(1-ns); q=nv*(1-ns*f); t=nv*(1-ns*(1-f))
    out=np.zeros_like(rgb)
    for k,(R,G,B) in enumerate([(nv,t,p),(q,nv,p),(p,nv,t),(p,q,nv),(t,p,nv),(nv,p,q)]):
        m=i==k; out[...,0][m]=R[m]; out[...,1][m]=G[m]; out[...,2][m]=B[m]
    res=np.dstack([out,al]); return Image.fromarray((res*255).clip(0,255).astype(np.uint8),'RGBA')
os.makedirs(OUTDIR+'/icons',exist_ok=True)
for f in sorted(glob.glob(V+'fortification*_v2.png')):
    if 'light' in f: continue
    recolor(f).save(OUTDIR+'/icons/'+os.path.basename(f))
import shutil
for col in ('blue','green','red','yellow'):
    shutil.copy(V+'fortification_light_%s_v2.png'%col, OUTDIR+'/icons/')
