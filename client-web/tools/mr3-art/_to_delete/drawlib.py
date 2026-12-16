"""Shared drawing helpers for Map Room 3's Inferno art: supersampled cairo, shaded shapes, noise textures."""
import cairocffi as cairo, numpy as np, math, random
from PIL import Image, ImageFilter
SS=4
def canvas(w,h):
    s=cairo.ImageSurface(cairo.FORMAT_ARGB32,w*SS,h*SS); c=cairo.Context(s); return s,c
def to_pil(s):
    s.flush(); w,h=s.get_width(),s.get_height()
    a=np.frombuffer(s.get_data(),np.uint8).reshape(h,s.get_stride()//4,4)[:, :w].astype(np.float32)
    al=a[...,3:4]; rgb=np.where(al>0,a[...,[2,1,0]]*255/np.maximum(al,1),0)
    return Image.fromarray(np.dstack([rgb,al]).clip(0,255).astype(np.uint8),'RGBA')
def finish(s,w,h,sharpen=True):
    im=to_pil(s).resize((w,h),Image.LANCZOS)
    if sharpen:
        r,g,b,a=im.split(); rgb=Image.merge('RGB',(r,g,b)).filter(ImageFilter.UnsharpMask(0.8,40,1)); im=Image.merge('RGBA',(*rgb.split(),a))
    return im
def noise_tex(w,h,seed,scale=1.0,base=(40,32,30),var=26,warm=(1.0,0.9,0.85),cracks=0.0):
    r=np.random.default_rng(seed)
    acc=np.zeros((h,w),np.float32); amp=1.0
    for k in range(5):
        sz=max(2,int(4*2**k*scale)); n=r.normal(0,1,(sz,sz)).astype(np.float32)
        acc+=np.asarray(Image.fromarray(n).resize((w,h),Image.BICUBIC))*amp; amp*=0.55
    acc=(acc-acc.mean())/(acc.std()+1e-6)
    rgb=np.array(base,np.float32)[None,None,:]+acc[...,None]*var*np.array(warm,np.float32)
    a=np.dstack([rgb.clip(0,255),np.full((h,w),255,np.float32)]).astype(np.uint8)
    bgra=bytearray(np.ascontiguousarray(a[...,[2,1,0,3]]).tobytes())
    surf=cairo.ImageSurface.create_for_data(bgra,cairo.FORMAT_ARGB32,w,h,w*4); surf._k=bgra
    pat=cairo.SurfacePattern(surf); pat.set_extend(cairo.EXTEND_REPEAT); return pat
def rgb(c,hexv,a=1.0):
    c.set_source_rgba(((hexv>>16)&255)/255,((hexv>>8)&255)/255,(hexv&255)/255,a)
def stop(g,t,hexv,a=1.0):
    g.add_color_stop_rgba(t,((hexv>>16)&255)/255,((hexv>>8)&255)/255,(hexv&255)/255,a)
def ellipse(c,cx,cy,rx,ry):
    c.save(); c.translate(cx,cy); c.scale(rx,ry); c.arc(0,0,1,0,2*math.pi); c.restore()
def soft_ellipse(c,cx,cy,rx,ry,hexv,a,inner=0.0):
    c.save(); c.translate(cx,cy); c.scale(rx,ry)
    g=cairo.RadialGradient(0,0,0,0,0,1); stop(g,0,hexv,a); stop(g,max(inner,0.01),hexv,a); stop(g,1,hexv,0)
    c.set_source(g); c.arc(0,0,1,0,2*math.pi); c.fill(); c.restore()
def sphere(c,x,y,r,cols,light=(-0.35,-0.45),spec=0.85):
    """cols: (hot centre, mid, rim) hex."""
    g=cairo.RadialGradient(x+light[0]*r*0.6,y+light[1]*r*0.6,r*0.05,x,y,r)
    stop(g,0,cols[0]); stop(g,0.55,cols[1]); stop(g,1,cols[2])
    c.arc(x,y,r,0,2*math.pi); c.set_source(g); c.fill()
    if spec:
        g=cairo.RadialGradient(x+light[0]*r*0.55,y+light[1]*r*0.6,0,x+light[0]*r*0.55,y+light[1]*r*0.6,r*0.42)
        g.add_color_stop_rgba(0,1,1,0.92,spec); g.add_color_stop_rgba(1,1,1,0.9,0)
        c.arc(x,y,r,0,2*math.pi); c.set_source(g); c.fill()
def smooth_path(c,pts,close=True):
    n=len(pts); c.move_to(*pts[0])
    for i in range(n if close else n-1):
        p0=pts[(i-1)%n]; p1=pts[i]; p2=pts[(i+1)%n]; p3=pts[(i+2)%n]
        if not close:
            p0=pts[max(i-1,0)]; p3=pts[min(i+2,n-1)]
        c.curve_to(p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6,p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6,p2[0],p2[1])
    if close: c.close_path()
def poly(c,pts):
    c.move_to(*pts[0]); [c.line_to(*p) for p in pts[1:]]; c.close_path()
def gold_stroke(c,width,dark=0x4a2a08):
    c.save(); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND)
    rgb(c,dark); c.set_line_width(width+0.9); c.stroke_preserve()
    rgb(c,0xC8901E); c.set_line_width(width); c.stroke_preserve()
    rgb(c,0xFFE08A,0.85); c.set_line_width(width*0.35); c.stroke(); c.restore()

def tube(c,path_pts,r0,r1,cols=(0xF6EEDC,0xD2BE98,0x5e4a34),light=(-0.4,-0.5),steps=None,spec=0.35):
    """A round, lit tube along a polyline: a sweep of shaded spheres, radius r0 -> r1."""
    pts=[]
    for i in range(len(path_pts)-1):
        (x0,y0),(x1,y1)=path_pts[i],path_pts[i+1]
        n=max(2,int(math.hypot(x1-x0,y1-y0)/max(0.25,min(r0,r1)*0.35)))
        for k in range(n): t=k/n; pts.append((x0+(x1-x0)*t,y0+(y1-y0)*t))
    pts.append(path_pts[-1])
    N=len(pts)
    for i,(x,y) in enumerate(pts):
        t=i/max(1,N-1); r=r0+(r1-r0)*t
        if r<=0.05: continue
        sphere(c,x,y,r,cols,light=light,spec=spec)
def bezier_pts(p0,p1,p2,p3,n=24):
    out=[]
    for k in range(n+1):
        t=k/n; u=1-t
        out.append((u**3*p0[0]+3*u*u*t*p1[0]+3*u*t*t*p2[0]+t**3*p3[0], u**3*p0[1]+3*u*u*t*p1[1]+3*u*t*t*p2[1]+t**3*p3[1]))
    return out
def contact_shadow(c,pts,w,a=0.45):
    c.save(); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND)
    for k,(lw,al) in enumerate(((w*2.4,a*0.35),(w*1.5,a*0.6),(w*0.9,a))):
        c.move_to(*pts[0]); [c.line_to(*p) for p in pts[1:]]
        c.set_source_rgba(0,0,0,al); c.set_line_width(lw); c.stroke()
    c.restore()
