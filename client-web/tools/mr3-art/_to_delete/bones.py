"""Bone fields: a low heap of ash and grave dirt with real bones on it: long bones with knuckled ends, rib arcs,
horns and a skull, each round and lit from the upper left, with contact shadows on the heap."""
import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

import sys; sys.path.insert(0,_os.path.dirname(_os.path.abspath(__file__)))
from drawlib import *
BONE=(0xFBF4E2,0xD6C29C,0x6a5236)
def heap(c,cx,cy,rx,ry,rnd,seed):
    soft_ellipse(c,cx+rx*0.12,cy+ry*0.45,rx*1.15,ry*0.85,0x000000,0.55,0.3)
    pts=[]
    for k in range(32):
        a=2*math.pi*k/32; j=1+0.12*math.sin(3*a+seed)+0.07*math.sin(5*a+seed*2)
        pts.append((cx+math.cos(a)*rx*j, cy+math.sin(a)*ry*j*(0.85 if math.sin(a)<0 else 1.0)))
    smooth_path(c,pts); c.save(); c.clip()
    c.set_source(noise_tex(48,48,seed,base=(96,80,70),var=22,warm=(1,0.95,0.9))); c.paint()
    # a dome: lit top-left, dark rim
    g=cairo.RadialGradient(cx-rx*0.3,cy-ry*0.5,rx*0.05,cx,cy,rx*1.1); stop(g,0,0xFFE8D0,0.32); stop(g,0.45,0x000000,0.0); stop(g,0.85,0x000000,0.45); stop(g,1,0x000000,0.75)
    c.set_source(g); c.paint()
    # clumps of dirt, so the heap has a lumpy surface
    for k in range(int(rx*ry/9)):
        a=rnd.uniform(0,2*math.pi); d=math.sqrt(rnd.uniform(0,1))
        x,y=cx+math.cos(a)*rx*d*0.92,cy+math.sin(a)*ry*d*0.9
        r=rnd.uniform(1.4,3.2)*(1-d*0.4)
        soft_ellipse(c,x+r*0.4,y+r*0.5,r*1.2,r*0.6,0x000000,0.35,0.3)
        sphere(c,x,y,r,(0xA8907E,0x6a564c,0x241a16),spec=0.12)
    g=cairo.RadialGradient(cx-rx*0.3,cy-ry*0.5,rx*0.05,cx,cy,rx*1.1); stop(g,0,0xFFE8D0,0.15); stop(g,0.5,0x000000,0.0); stop(g,0.9,0x000000,0.4); stop(g,1,0x000000,0.7)
    c.set_source(g); c.paint()
    # its lower half falls away from the light (a mound, not a slab)
    g=cairo.LinearGradient(0,cy-ry*0.1,0,cy+ry*1.05); stop(g,0,0x000000,0.0); stop(g,1,0x000000,0.6); c.set_source(g); c.paint()
    # pebbles and bone chips
    for k in range(int(rx*ry/12)):
        a=rnd.uniform(0,2*math.pi); d=math.sqrt(rnd.uniform(0,1))
        x,y=cx+math.cos(a)*rx*d*0.9,cy+math.sin(a)*ry*d*0.9
        r=rnd.uniform(0.5,1.2)
        if rnd.random()<0.4: sphere(c,x,y,r,BONE,spec=0.3)
        else: sphere(c,x,y,r,(0x9a8a80,0x5a4a44,0x1e1614),spec=0.2)
    c.restore()
    smooth_path(c,pts); rgb(c,0x140c08,0.45); c.set_line_width(0.5); c.stroke()
    # light catching its crest
    c.save(); c.translate(cx-rx*0.05,cy-ry*0.12); c.scale(rx*0.82,ry*0.72); c.arc(0,0,1,1.1*math.pi,1.75*math.pi); c.restore()
    rgb(c,0xFFE0C0,0.22); c.set_line_width(1.2); c.stroke()
def long_bone(c,x,y,L,ang,r,rnd):
    dx,dy=math.cos(ang)*L/2,math.sin(ang)*L/2
    a,b=(x-dx,y-dy),(x+dx,y+dy)
    mid=bezier_pts(a,(a[0]+dx*0.6,a[1]+dy*0.6-r*0.3),(b[0]-dx*0.6,b[1]-dy*0.6-r*0.3),b,16)
    contact_shadow(c,[(p[0]+r*0.5,p[1]+r*0.9) for p in mid],r*1.3)
    tube(c,mid,r*0.7,r*0.7,BONE)
    # knuckled ends: two lobes each
    for (ex,ey),s in ((a,-1),(b,1)):
        nx,ny=-math.sin(ang),math.cos(ang)
        for k in (-1,1):
            sphere(c,ex+nx*k*r*0.55+math.cos(ang)*s*r*0.2,ey+ny*k*r*0.55+math.sin(ang)*s*r*0.2,r*1.0,BONE,spec=0.45)
def rib(c,x,y,span,height,side,r,rnd):
    p0=(x,y); p3=(x+side*span,y-height*0.15)
    pts=bezier_pts(p0,(x+side*span*0.1,y-height*1.25),(x+side*span*0.85,y-height*1.15),p3,22)
    contact_shadow(c,[(p[0]+0.6,p[1]+1.2) for p in pts[-6:]],r)
    tube(c,pts,r,r*0.45,BONE,spec=0.4)
def horn_curve(c,x,y,h,lean,r):
    pts=bezier_pts((x,y),(x+lean*h*0.1,y-h*0.5),(x+lean*h*0.6,y-h*0.9),(x+lean*h,y-h),20)
    contact_shadow(c,[(x+r*0.6,y+r*0.6),(x+r*1.2,y+r*0.8)],r*1.2)
    tube(c,pts,r,0.15,(0xFFF8EA,0xDCCAA2,0x5e4a34),spec=0.5)
def skull(c,x,y,s,rnd,face=1):
    soft_ellipse(c,x+s*0.4,y+s*0.9,s*1.4,s*0.55,0x000000,0.6,0.2)
    # jaw and cheeks
    sphere(c,x-s*0.38*face,y+s*0.15,s*0.62,BONE,spec=0.25); sphere(c,x+s*0.38*face,y+s*0.2,s*0.6,BONE,spec=0.2)
    c.save(); c.translate(x+0.1*s*face,y+s*0.45); c.scale(s*0.62,s*0.42); c.arc(0,0,1,0,2*math.pi); c.restore()
    g=cairo.LinearGradient(x-s,y,x+s,y+s); stop(g,0,0xE8D8B4); stop(g,1,0x6a5236); c.set_source(g); c.fill()
    # cranium
    sphere(c,x,y-s*0.35,s*1.0,BONE,spec=0.6)
    # eye sockets: deep, with a lit lower rim
    for ex in (-0.38,0.38):
        cx,cy=x+ex*s*face+0.12*s*face,y-s*0.08
        c.save(); c.translate(cx,cy); c.scale(s*0.27,s*0.24)
        g=cairo.RadialGradient(0,-0.2,0.05,0,0,1); stop(g,0,0x060202); stop(g,0.7,0x1a0e08); stop(g,1,0x6a5236,0.0)
        c.arc(0,0,1.15,0,2*math.pi); c.set_source(g); c.fill(); c.restore()
        soft_ellipse(c,cx,cy+s*0.06,s*0.1,s*0.07,0xFF5A10,0.55,0.2)
    # nose and teeth
    poly(c,[(x+0.12*s*face,y+s*0.12),(x+0.03*s*face,y+s*0.3),(x+0.22*s*face,y+s*0.3)]); rgb(c,0x1a0e08); c.fill()
    for k in range(5):
        tx=x+(k-2)*s*0.16+0.1*s*face; c.rectangle(tx-s*0.06,y+s*0.48,s*0.12,s*0.16); rgb(c,0xF4EAD2); c.fill_preserve(); rgb(c,0x4a3a28,0.8); c.set_line_width(0.2); c.stroke()
def draw(i,w,h,seed):
    rnd=random.Random(seed)
    s,c=canvas(w,h); c.scale(SS,SS)
    cx,cy=w/2,h*0.7
    heap(c,cx,cy,w*0.4,h*0.19,rnd,seed)
    items=[]
    n=2+i//2
    for k in range(n):
        kind=rnd.choice(['bone','bone','rib','horn'])
        items.append((cy+rnd.uniform(-h*0.1,h*0.06),cx+rnd.uniform(-w*0.24,w*0.24),kind))
    if i%2==1 or i>=4: items.append((cy+h*0.06,cx+rnd.uniform(-w*0.12,w*0.12),'skull'))
    items.sort()
    for y,x,kind in items:
        sc=1.45+0.1*i
        if kind=='bone': long_bone(c,x,y,rnd.uniform(14,20)*sc,rnd.uniform(-0.5,0.5),1.7*sc,rnd)
        elif kind=='rib':
            side=rnd.choice((-1,1))
            for k in range(3): rib(c,x+k*side*0.0-k*1.8*side*0,y-k*2.2,rnd.uniform(10,13)*sc,rnd.uniform(9,13)*sc,side,1.1*sc,rnd)
        elif kind=='horn': horn_curve(c,x,y,rnd.uniform(13,20)*sc,rnd.uniform(-0.7,0.7),2.0*sc)
        else: skull(c,x,y,4.3*sc,rnd,rnd.choice((-1,1)))
    return finish(s,w,h)
SIZES=[(86,62),(96,70),(106,78),(112,84),(120,92)]
if __name__=='__main__':
    import os; os.makedirs(OUTDIR+'/tiles',exist_ok=True)
    ims=[]
    for i,(w,h) in enumerate(SIZES,1):
        im=draw(i,w,h,200+i); im.save(OUTDIR+'/tiles/bones%02d.png'%i); ims.append(im)
