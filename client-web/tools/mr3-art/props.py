"""Map Room 3's Inferno scenery (what grows on its cells by height, in place of the original's plants), drawn with
cairo and textured with the Map Room 2 hell tiles' own surfaces."""
import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

import cairocffi as cairo, numpy as np, math, random
from PIL import Image
H=ROOT+'/client-web/public/embed/_assets/hellmap/'
OUT=OUTDIR+'/tiles/'
import os; os.makedirs(OUT,exist_ok=True)

def tex(name, crop=(30,12,120,62), scale=1.0):
    im=Image.open(H+name).convert('RGBA').crop(crop)
    if scale!=1: im=im.resize((int(im.width*scale),int(im.height*scale)),Image.LANCZOS)
    a=np.asarray(im).copy()
    a[...,3]=255
    bgra=bytearray(np.ascontiguousarray(a[...,[2,1,0,3]]).tobytes())
    surf=cairo.ImageSurface.create_for_data(bgra,cairo.FORMAT_ARGB32,im.width,im.height,im.width*4)
    surf._keep=bgra
    pat=cairo.SurfacePattern(surf); pat.set_extend(cairo.EXTEND_REFLECT)
    return pat

def new(w,h):
    s=cairo.ImageSurface(cairo.FORMAT_ARGB32,w,h); return s,cairo.Context(s)

def save(s,name):
    s.flush(); s.write_to_png(OUT+name)

def blob(cx,cy,rx,ry,rng,n=28,j=0.22):
    pts=[]
    ph=[rng.uniform(0,6.3) for _ in range(3)]
    for i in range(n):
        a=2*math.pi*i/n
        r=1+j*(0.6*math.sin(3*a+ph[0])+0.3*math.sin(5*a+ph[1])+0.2*math.sin(7*a+ph[2]))
        pts.append((cx+rx*r*math.cos(a),cy+ry*r*math.sin(a)))
    return pts

def path(c,pts,close=True):
    c.move_to(*pts[0])
    # smooth closed curve through points (Catmull-Rom)
    n=len(pts)
    for i in range(n if close else n-1):
        p0=pts[(i-1)%n]; p1=pts[i]; p2=pts[(i+1)%n]; p3=pts[(i+2)%n]
        c.curve_to(p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6,p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6,p2[0],p2[1])
    if close: c.close_path()

def poly(c,pts):
    c.move_to(*pts[0])
    for p in pts[1:]: c.line_to(*p)
    c.close_path()

def shadow(c,cx,cy,rx,ry,a=0.45):
    c.save(); c.translate(cx,cy); c.scale(rx,ry)
    g=cairo.RadialGradient(0,0,0,0,0,1); g.add_color_stop_rgba(0,0,0,0,a); g.add_color_stop_rgba(0.6,0,0,0,a*0.6); g.add_color_stop_rgba(1,0,0,0,0)
    c.set_source(g); c.arc(0,0,1,0,2*math.pi); c.fill(); c.restore()

def shade(c,x0,y0,x1,y1,light=0.28,dark=0.55):
    g=cairo.LinearGradient(x0,y0,x1,y1)
    g.add_color_stop_rgba(0,1,0.85,0.7,light); g.add_color_stop_rgba(0.45,0,0,0,0); g.add_color_stop_rgba(1,0,0,0,dark)
    c.set_source(g); c.paint()

# ---- A: ember patches (flat cracked black rock with lava veins), low ground -------------------------------------
def ember(i,w,h,seed):
    rng=random.Random(seed); s,c=new(w,h)
    cx,cy=w/2,h/2+2
    pts=blob(cx,cy,w*0.42,h*0.36,rng,j=0.18)
    shadow(c,cx+3,cy+4,w*0.46,h*0.42,0.35)
    path(c,pts); c.save(); c.clip()
    c.set_source(tex(rng.choice(['land5_2.png','land5_3.png','land5_4.png','land6_2.png' if i>3 else 'land5_3.png'])))
    c.paint()
    # darken the rim
    g=cairo.RadialGradient(cx,cy,min(w,h)*0.1,cx,cy,w*0.48)
    g.add_color_stop_rgba(0,0,0,0,0); g.add_color_stop_rgba(0.7,0,0,0,0.25); g.add_color_stop_rgba(1,0,0,0,0.7)
    c.save(); c.scale(1,1); c.set_source(g); c.paint(); c.restore()
    c.restore()
    path(c,pts); c.set_line_width(1.2); c.set_source_rgba(0.08,0.03,0.02,0.85); c.stroke()
    s.flush()
    # cooler than the Map Room 2 tiles: these are on most low cells, and the hot spots shouldn't crowd the map
    a=np.frombuffer(s.get_data(),np.uint8).reshape(h,s.get_stride()//4,4)[:, :w].astype(np.float32)
    k=0.72 if i<6 else 0.85
    a[...,:3]*=k
    out=np.ascontiguousarray(a.clip(0,255).astype(np.uint8))
    s2=cairo.ImageSurface.create_for_data(bytearray(out.tobytes()),cairo.FORMAT_ARGB32,w,h,w*4)
    save(s2,'ember%02d.png'%i)

# ---- B: bone fields (bone gravel mound with ribs and horns) -----------------------------------------------------
def bone(c,x,y,length,ang,thick,rng):
    # a curved tapering bone/horn from (x,y) going up at angle
    pts_l=[];pts_r=[]
    bend=rng.uniform(-0.5,0.5)
    for k in range(13):
        t=k/12
        a=ang+bend*t
        px=x+math.cos(a)*length*t; py=y-math.sin(a)*length*t
        wdt=thick*(1-t)**0.8+0.4
        nx,ny=math.sin(a),math.cos(a)
        pts_l.append((px-nx*wdt,py-ny*wdt)); pts_r.append((px+nx*wdt,py+ny*wdt))
    poly(c,pts_l+pts_r[::-1])
    g=cairo.LinearGradient(x-thick,y,x+thick,y)
    g.add_color_stop_rgb(0,0.93,0.88,0.76); g.add_color_stop_rgb(0.5,0.82,0.74,0.6); g.add_color_stop_rgb(1,0.45,0.36,0.28)
    c.set_source(g); c.fill_preserve(); c.set_line_width(0.9); c.set_source_rgba(0.18,0.1,0.06,0.9); c.stroke()

def bones(i,w,h,seed):
    rng=random.Random(seed); s,c=new(w,h)
    cx,cy=w/2,h*0.66
    shadow(c,cx+4,cy+5,w*0.44,h*0.26,0.45)
    pts=blob(cx,cy,w*0.38,h*0.2,rng,j=0.2)
    path(c,pts); c.save(); c.clip(); c.set_source(tex(rng.choice(['sand1_2.png','sand1_3.png','sand2_2.png']))); c.paint()
    shade(c,cx-w*0.3,cy-h*0.2,cx+w*0.3,cy+h*0.2,0.15,0.5); c.restore()
    path(c,pts); c.set_line_width(1); c.set_source_rgba(0.1,0.05,0.03,0.8); c.stroke()
    n=3+i
    items=sorted([(rng.uniform(-0.3,0.3)*w, rng.uniform(-0.08,0.1)*h) for _ in range(n)], key=lambda p:p[1])
    for dx,dy in items:
        L=rng.uniform(0.25,0.5)*h*(1+0.12*i)
        bone(c,cx+dx,cy+dy,L,math.pi/2+rng.uniform(-0.7,0.7)+(-0.3 if dx>0 else 0.3),rng.uniform(2.2,4.2),rng)
    # a skull now and then
    if i%2==0:
        sx,sy=cx+rng.uniform(-0.15,0.15)*w,cy+h*0.04
        c.arc(sx,sy-6,7.5,0,2*math.pi); g=cairo.RadialGradient(sx-3,sy-9,1,sx,sy-6,9)
        g.add_color_stop_rgb(0,0.96,0.92,0.82); g.add_color_stop_rgb(1,0.55,0.46,0.36); c.set_source(g); c.fill_preserve()
        c.set_source_rgba(0.15,0.08,0.05,0.9); c.set_line_width(1); c.stroke()
        c.rectangle(sx-4.5,sy-2,9,5); c.set_source(g); c.fill()
        for ex in (-3,3):
            c.arc(sx+ex,sy-6,2.1,0,2*math.pi); c.set_source_rgb(0.12,0.04,0.02); c.fill()
    save(s,'bones%02d.png'%i)

# ---- C: netherrack boulders -------------------------------------------------------------------------------------
def boulder(c,x,y,r,rng,texname):
    n=rng.randint(6,9); pts=[]
    for k in range(n):
        a=2*math.pi*k/n+rng.uniform(-0.25,0.25)
        rr=r*rng.uniform(0.75,1.05)
        pts.append((x+math.cos(a)*rr, y+math.sin(a)*rr*0.78 - (r*0.35 if math.sin(a)<0 else 0)))
    shadow(c,x+r*0.4,y+r*0.55,r*1.1,r*0.45,0.5)
    poly(c,pts); c.save(); c.clip(); c.set_source(tex(texname)); c.paint()
    shade(c,x-r,y-r,x+r,y+r*0.8,0.35,0.65)
    # top facet highlight
    g=cairo.RadialGradient(x-r*0.3,y-r*0.6,1,x-r*0.3,y-r*0.5,r*0.8); g.add_color_stop_rgba(0,1,0.7,0.5,0.25); g.add_color_stop_rgba(1,1,0.7,0.5,0)
    c.set_source(g); c.paint(); c.restore()
    poly(c,pts); c.set_line_width(1.1); c.set_source_rgba(0.1,0.03,0.02,0.95); c.stroke()

def rocks(i,w,h,seed):
    rng=random.Random(seed); s,c=new(w,h)
    cx,cy=w/2,h*0.7
    k=3+i
    items=[(rng.uniform(-0.3,0.3)*w,rng.uniform(-0.12,0.08)*h,rng.uniform(0.12,0.2)*w*(1 if j else 1.35)) for j in range(k)]
    items.sort(key=lambda p:p[1])
    for dx,dy,r in items:
        boulder(c,cx+dx,cy+dy,r,rng,rng.choice(['land1_2.png','land2_3.png','land3_4.png','land4_2.png']))
    save(s,'rocks%02d.png'%i)

# ---- D: obsidian shards -----------------------------------------------------------------------------------------
def shard(c,x,y,hgt,wid,lean,rng):
    tip=(x+lean*hgt,y-hgt)
    l=(x-wid,y-hgt*0.12); r=(x+wid,y-hgt*0.08); f=(x+wid*0.15,y+wid*0.35)
    # dark side
    poly(c,[l,tip,f]); g=cairo.LinearGradient(l[0],y,tip[0],tip[1]); g.add_color_stop_rgb(0,0.07,0.05,0.09); g.add_color_stop_rgb(1,0.22,0.16,0.26)
    c.set_source(g); c.fill()
    # lit side
    poly(c,[f,tip,r]); g=cairo.LinearGradient(f[0],f[1],tip[0],tip[1]); g.add_color_stop_rgb(0,0.18,0.1,0.14); g.add_color_stop_rgb(0.7,0.42,0.3,0.42); g.add_color_stop_rgb(1,0.75,0.6,0.7)
    c.set_source(g); c.fill()
    # edges: red rim light from the lava below, a white glint on the ridge
    c.move_to(*f); c.line_to(*tip); c.set_source_rgba(1,0.85,0.9,0.75); c.set_line_width(0.9); c.stroke()
    poly(c,[l,tip,r,f]); c.set_source_rgba(0.03,0.01,0.02,1); c.set_line_width(1); c.stroke()
    c.move_to(*l); c.line_to(*f); c.line_to(*r); c.set_source_rgba(1,0.35,0.1,0.85); c.set_line_width(1.2); c.stroke()

def obsidian(i,w,h,seed):
    rng=random.Random(seed); s,c=new(w,h)
    cx,cy=w/2,h*0.78
    n=3+i
    clusters=1 if i<4 else 2
    # a little lava pool glow under the big ones
    if i>=3:
        c.save(); c.translate(cx,cy); c.scale(w*0.36,h*0.13)
        g=cairo.RadialGradient(0,0,0,0,0,1); g.add_color_stop_rgba(0,1,0.5,0.1,0.65); g.add_color_stop_rgba(1,1,0.3,0.05,0)
        c.set_source(g); c.arc(0,0,1,0,2*math.pi); c.fill(); c.restore()
    shadow(c,cx+5,cy+3,w*0.42,h*0.14,0.5)
    items=[]
    for j in range(n):
        base=(rng.uniform(-0.33,0.33)*w, rng.uniform(-0.1,0.06)*h)
        items.append((base, rng.uniform(0.25,0.62)*h*(0.8+0.07*i), rng.uniform(4,8)*(0.9+0.06*i), rng.uniform(-0.28,0.28)))
    items.sort(key=lambda t:t[0][1])
    for (dx,dy),hh,ww,ln in items:
        shard(c,cx+dx,cy+dy,hh,ww,ln,rng)
    save(s,'obsidian%02d.png'%i)

# ---- E: border spires (map edge) --------------------------------------------------------------------------------
def spires(i,w,h,seed):
    rng=random.Random(seed); s,c=new(w,h)
    cx,cy=w/2,h*0.86
    c.save(); c.translate(cx,cy); c.scale(w*0.46,h*0.12)
    g=cairo.RadialGradient(0,0,0,0,0,1); g.add_color_stop_rgba(0,1,0.45,0.08,0.7); g.add_color_stop_rgba(1,1,0.25,0.05,0)
    c.set_source(g); c.arc(0,0,1,0,2*math.pi); c.fill(); c.restore()
    n=4+i%3
    items=sorted([(rng.uniform(-0.32,0.32)*w, rng.uniform(-0.06,0.04)*h, rng.uniform(0.45,0.9)*h, rng.uniform(0.1,0.17)*w) for _ in range(n)], key=lambda t:t[1])
    for dx,dy,hh,ww in items:
        x,y=cx+dx,cy+dy
        steps=6
        tipx=x+rng.uniform(-ww*0.25,ww*0.25)
        left=[(x-ww,y)]; right=[]
        for k in range(1,steps):
            t=k/steps
            left.append((x-ww*(1-t)**1.15+rng.uniform(-2.5,1.5), y-hh*t))
            right.append((x+ww*(1-t)**1.15+rng.uniform(-1.5,2.5), y-hh*t))
        tip=(tipx,y-hh)
        right=right[::-1]
        ridge=[(x+ww*0.15+(tipx-x)*t+rng.uniform(-1.5,1.5), y+2-(hh+2)*t) for t in [k/steps for k in range(steps+1)]]
        outline=left+[tip]+right+[(x+ww,y)]
        tx=tex(rng.choice(['land5_2.png','land5_4.png','land5_3.png']),scale=0.7)
        # lit face (left of the ridge) and shadowed face (right)
        lit=left+[tip]+ridge[::-1][1:]
        drk=[tip]+right+[(x+ww,y)]+ridge[:-1]
        for face,dark in ((lit,0.05),(drk,0.55)):
            poly(c,face); c.save(); c.clip(); c.set_source(tx); c.paint()
            c.set_source_rgba(0,0,0,dark); c.paint()
            if dark<0.3:
                g=cairo.LinearGradient(x-ww,y-hh,x,y); g.add_color_stop_rgba(0,1,0.8,0.6,0.22); g.add_color_stop_rgba(1,1,0.8,0.6,0)
                c.set_source(g); c.paint()
            c.set_source_rgba(0.16,0.11,0.1,0.45); c.paint()
            g=cairo.LinearGradient(x,y,x,y-hh*0.3); g.add_color_stop_rgba(0,1,0.42,0.06,0.45); g.add_color_stop_rgba(1,1,0.3,0.05,0)
            c.set_source(g); c.paint(); c.restore()
        # crags
        for k in range(3):
            t=rng.uniform(0.25,0.75); yy=y-hh*t
            c.move_to(x-ww*(1-t)*0.8,yy); c.line_to(x-ww*(1-t)*0.2,yy-rng.uniform(2,6)); c.set_source_rgba(0,0,0,0.6); c.set_line_width(1); c.stroke()
        c.move_to(*ridge[0])
        for p in ridge[1:]: c.line_to(*p)
        c.set_source_rgba(1,0.75,0.55,0.35); c.set_line_width(0.8); c.stroke()
        poly(c,outline); c.set_line_width(1.1); c.set_source_rgba(0.05,0.02,0.01,1); c.stroke()
    save(s,'spires%02d.png'%i)

if __name__=='__main__':
    sizes_ember=[(84,46),(92,50),(104,56),(112,60),(118,62),(124,66)]
    for i,(w,h) in enumerate(sizes_ember,1): ember(i,w,h,100+i)
    # (the bone fields: bones.py)
    for i,(w,h) in enumerate([(88,66),(96,72),(106,80),(114,88),(124,96)],1): rocks(i,w,h,300+i)
    for i,(w,h) in enumerate([(60,42),(70,52),(80,62),(92,74),(102,86),(112,96),(120,104)],1): obsidian(i,w,h,400+i)
    for i,(w,h) in enumerate([(130,136),(160,150),(130,136),(160,150),(134,100)],1): spires(i,w,h,500+i)
    print('ok')
