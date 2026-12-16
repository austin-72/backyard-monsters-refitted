import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

from PIL import Image, ImageDraw, ImageFilter
import numpy as np
rng=np.random.default_rng(7)
def panel(w,h,path,r=6):
    a=np.zeros((h,w,4),np.float32)
    yy=np.linspace(0,1,h)[:,None]
    top=np.array([58,26,17]); bot=np.array([24,11,8])
    col=top*(1-yy[...,None])+bot*yy[...,None]
    col=np.broadcast_to(col,(h,w,3)).copy()
    n=rng.normal(0,1,(h,w)).astype(np.float32); n=np.asarray(Image.fromarray(((n*20)+128).clip(0,255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32)-128
    col+=n[...,None]*0.35
    a[...,:3]=col; a[...,3]=255
    im=Image.fromarray(a.clip(0,255).astype(np.uint8),'RGBA')
    m=Image.new('L',(w,h),0); ImageDraw.Draw(m).rounded_rectangle((0,0,w-1,h-1),r,fill=255)
    im.putalpha(m)
    d=ImageDraw.Draw(im)
    d.rounded_rectangle((0,0,w-1,h-1),r,outline=(20,8,5,255),width=1)
    d.rounded_rectangle((1,1,w-2,h-2),r-1,outline=(150,72,30,255),width=1)
    d.rounded_rectangle((2,2,w-3,h-3),r-2,outline=(70,32,16,255),width=1)
    # ember glow along the bottom edge
    g=Image.new('RGBA',(w,h),(0,0,0,0)); gd=ImageDraw.Draw(g); gd.line((r,h-3,w-r,h-3),fill=(255,110,30,120),width=2)
    im.alpha_composite(g.filter(ImageFilter.GaussianBlur(2)))
    im.save(path)
import os
for d in ('rollover','hud'): os.makedirs(OUTDIR+'/'+d,exist_ok=True)
panel(200,55,OUTDIR+'/rollover/background.png')
panel(276,54,OUTDIR+'/hud/buttons_background.png')
print('ok')
