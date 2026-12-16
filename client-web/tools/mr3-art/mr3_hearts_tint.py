import sys, os, numpy as np
from PIL import Image
# Map Room 3's yard hearts (the Stronghold, the Resource Outpost, the Outpost Defender), Inferno versions (16 December):
# the overworld art with its blues, greens and purples turned to ember reds and oranges, its shading kept. The Inferno
# table points at the i* folders (GLOBAL.ioTuneProps). Run from client-web: python3 tools/mr3-art/mr3_hearts_tint.py
import shutil
SRC=os.path.join(os.path.dirname(os.path.abspath(__file__)),"../../../server/public/assets/buildings")
def tint(path, out):
    im=Image.open(path).convert("RGBA"); a=np.asarray(im).astype(np.float32)/255
    rgb=a[...,:3]; mx=rgb.max(-1); mn=rgb.min(-1); d=mx-mn
    h=np.zeros_like(mx)
    r,g,b=rgb[...,0],rgb[...,1],rgb[...,2]
    m=d>1e-5
    hr=((g-b)/np.where(m,d,1))%6; hg=(b-r)/np.where(m,d,1)+2; hb=(r-g)/np.where(m,d,1)+4
    h=np.where(mx==r,hr,np.where(mx==g,hg,hb))*60; h=np.where(m,h,0)
    s=np.where(mx>0,d/np.where(mx>0,mx,1),0); v=mx
    warm=(h<45)|(h>340)
    # cool and green hues -> ember reds/oranges, keeping their spread; cool greys warm up a little
    nh=np.where(warm,h, 6+((h-45)%295)/295*30)
    ns=np.where(warm,s, np.clip(s*1.05+0.06*(s>0.06),0,1))
    # darken the metal a touch so it sits with the Inferno buildings
    nv=np.where(warm,v, v*0.92)
    c=nv*ns; x=c*(1-np.abs((nh/60)%2-1)); mm=nv-c
    k=(nh//60).astype(int)%6
    R=np.choose(k,[c,x,0*c,0*c,x,c]); G=np.choose(k,[x,c,c,x,0*c,0*c]); B=np.choose(k,[0*c,0*c,x,c,c,x])
    outa=np.dstack([R+mm,G+mm,B+mm,a[...,3]])
    Image.fromarray((np.clip(outa,0,1)*255+0.5).astype(np.uint8)).save(out)
for d,files in [("guardtower",["top.v2.1.png","top.v2.1.damaged.png","top.v2.1.destroyed.png"]),("resourceoutpost",["top.v2.1.png"]),("outpostdefender",["top.1.png","top.1.damaged.png","top.1.destroyed.png"])]:
    os.makedirs(f"{SRC}/i{d}",exist_ok=True)
    for f in os.listdir(f"{SRC}/{d}"):
        if not f.endswith(".light.png"): shutil.copy(f"{SRC}/{d}/{f}", f"{SRC}/i{d}/{f}")
    for f in files: tint(f"{SRC}/{d}/{f}", f"{SRC}/i{d}/{f}")
