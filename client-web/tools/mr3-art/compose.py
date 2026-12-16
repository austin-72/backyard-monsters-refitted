"""Builds Map Room 3's Inferno icons from the game's own Inferno building art (buildings/...), placed as the yard
places them (INFERNOYARDPROPS imageData: shadow, top, first frame of each anim)."""
import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

from PIL import Image, ImageOps, ImageEnhance, ImageFilter
import numpy as np
A=ROOT+'/server/public/assets/buildings/'

def shadow_layer(path):
    im=Image.open(A+path).convert('L')
    a=np.asarray(im).astype(np.float32)
    alpha=np.clip((255-a)*0.75,0,255).astype(np.uint8)
    out=np.zeros((im.height,im.width,4),np.uint8); out[...,3]=alpha
    return Image.fromarray(out,'RGBA')

def anim_frame(path, rect, frames):
    im=Image.open(A+path).convert('RGBA')
    fw=im.width//frames if frames else int(rect[2])
    return im.crop((0,0,fw,im.height))

def building(layers):
    """layers: list of (kind, path, x, y[, rect, frames]) in draw order; returns (image, origin_x, origin_y)."""
    ims=[]
    for L in layers:
        kind,path,x,y=L[:4]
        if kind=='shadow': im=shadow_layer(path)
        elif kind=='anim': im=anim_frame(path,L[4],L[5])
        else: im=Image.open(A+path).convert('RGBA')
        ims.append((im,x,y))
    minx=min(x for _,x,_ in ims); miny=min(y for _,_,y in ims)
    maxx=max(x+im.width for im,x,_ in ims); maxy=max(y+im.height for im,_,y in ims)
    W=int(np.ceil(maxx-minx))+2; H=int(np.ceil(maxy-miny))+2
    c=Image.new('RGBA',(W,H),(0,0,0,0))
    for im,x,y in ims:
        c.alpha_composite(im,(int(round(x-minx)),int(round(y-miny))))
    return c, -minx, -miny

def place(img, w, h, fill=0.92, bottom=0.9):
    """Scales the picture so its solid part (alpha > 140: the building, not its soft shadow) fills `fill` of the box,
    centred across, its foot at `bottom` of the height; the shadow is cut where it leaves the box."""
    a=np.asarray(img)[...,3]
    ys,xs=np.where(a>140)
    x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
    bw,bh=x1-x0,y1-y0
    s=min(w*fill/bw, h*bottom*0.98/bh)
    im=img.resize((max(1,int(round(img.width*s))),max(1,int(round(img.height*s)))),Image.LANCZOS)
    out=Image.new('RGBA',(w,h),(0,0,0,0))
    out.alpha_composite(im,(int(round(w/2-(x0+bw/2)*s)),int(round(h*bottom-y1*s))))
    r,g,b,al=out.split(); rgb=Image.merge('RGB',(r,g,b)).filter(ImageFilter.UnsharpMask(1.0,50,2))
    return Image.merge('RGBA',(*rgb.split(),al)), s

def fit(img, ox, oy, w, h, ground=0.74, scale=None):
    """Scales the building so it fits w x h with its ground point at (w/2, ground*h)."""
    if scale is None:
        # largest scale so every pixel stays inside
        sx1 = (w/2)/max(ox,1); sx2=(w/2)/max(img.width-ox,1)
        sy1 = (ground*h)/max(oy,1); sy2=((1-ground)*h)/max(img.height-oy,1)
        scale=min(sx1,sx2,sy1,sy2)
    im=img.resize((max(1,int(round(img.width*scale))),max(1,int(round(img.height*scale)))),Image.LANCZOS)
    out=Image.new('RGBA',(w,h),(0,0,0,0))
    out.alpha_composite(im,(int(round(w/2-ox*scale)),int(round(ground*h-oy*scale))))
    # a touch of sharpening after the downscale
    r,g,b,a=out.split(); rgb=Image.merge('RGB',(r,g,b)).filter(ImageFilter.UnsharpMask(1.2,60,2))
    out=Image.merge('RGBA',(*rgb.split(),a))
    return out, scale
