"""The resource cell: a soul-pod well. Inspired by the Soul Crucible (a dark stone dais, a golden ring of runes, a
golden cradle, fire) and the Resource Pod (a sac of glowing orange nodules on a brown, veined membrane, stone spikes)."""
import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

import sys; sys.path.insert(0,_os.path.dirname(_os.path.abspath(__file__)))
from drawlib import *
W,H=92,96
def draw(seed=7):
    rnd=random.Random(seed)
    s,c=canvas(W,H); c.scale(SS,SS)
    cx,cy=46,74            # the dais' centre
    # cast shadow and ember light on the ground
    soft_ellipse(c,cx+6,cy+8,44,15,0x000000,0.55,0.35)
    soft_ellipse(c,cx,cy,46,18,0xFF6A10,0.25,0.1)
    # the dais: a thick stone disc
    c.save()
    c.move_to(cx-38,cy); c.curve_to(cx-38,cy+9,cx-20,cy+15,cx,cy+15); c.curve_to(cx+20,cy+15,cx+38,cy+9,cx+38,cy)
    c.line_to(cx+38,cy-5); c.curve_to(cx+38,cy+3,cx+20,cy+9,cx,cy+9); c.curve_to(cx-20,cy+9,cx-38,cy+3,cx-38,cy-5); c.close_path()
    c.set_source(noise_tex(64,64,seed,base=(58,44,40),var=14)); c.fill_preserve()
    g=cairo.LinearGradient(cx-38,0,cx+38,0); stop(g,0,0x000000,0.15); stop(g,0.4,0x000000,0.0); stop(g,1,0x000000,0.6); c.set_source(g); c.fill()
    c.restore()
    # glowing seam between top and side
    c.save(); c.translate(cx,cy-5); c.scale(38,14); c.arc(0,0,1,0.05*math.pi,0.95*math.pi); c.restore()
    rgb(c,0xFF7A20,0.55); c.set_line_width(0.8); c.stroke()
    # top face
    ellipse(c,cx,cy-5,38,14); c.save(); c.clip()
    c.set_source(noise_tex(64,64,seed+1,base=(104,80,70),var=20)); c.paint()
    g=cairo.LinearGradient(cx-30,cy-18,cx+30,cy+8); stop(g,0,0xFFE0C0,0.3); stop(g,0.5,0x000000,0.0); stop(g,1,0x000000,0.5); c.set_source(g); c.paint()
    # cracks with ember light
    for k in range(7):
        a=rnd.uniform(0,2*math.pi); r0=rnd.uniform(13,18); x,y=cx+math.cos(a)*r0,cy-5+math.sin(a)*r0*0.37
        c.move_to(x,y)
        for j in range(4):
            a+=rnd.uniform(-0.5,0.5); r0+=rnd.uniform(3,6); c.line_to(cx+math.cos(a)*r0,cy-5+math.sin(a)*r0*0.37)
        rgb(c,0x1a0c08,0.9); c.set_line_width(0.9); c.stroke_preserve(); rgb(c,0xFF8A2A,0.5); c.set_line_width(0.35); c.stroke()
    c.restore()
    # golden rune ring
    c.save(); c.translate(cx,cy-5); c.scale(31,11.3); c.arc(0,0,1,0,2*math.pi); c.restore()
    gold_stroke(c,1.7)
    for k in range(14):
        a=2*math.pi*k/14+0.1; x,y=cx+math.cos(a)*31,cy-5+math.sin(a)*11.3
        soft_ellipse(c,x,y,1.6,1.0,0xFFB040,0.95,0.3)
    # inner pit glowing
    soft_ellipse(c,cx,cy-6,22,8,0xFF9A30,0.9,0.15); soft_ellipse(c,cx,cy-6,12,4.5,0xFFE79A,0.9,0.2)
    # stone spikes at the back (the pod's), curving out
    for sx,side in ((-25,-1),(25,1)):
        bx,by=cx+sx,cy-12
        tip=(bx+side*7,by-33)
        L=[(bx-side*4.5,by+2),(bx-side*2.2+side*2,by-12),(tip[0]-side*0.6,tip[1]+1)]
        R=[(tip[0]+side*0.4,tip[1]+0.5),(bx+side*4.6,by-11),(bx+side*5,by+2)]
        pts=L+R
        smooth_path(c,pts); c.save(); c.clip()
        c.set_source(noise_tex(32,32,seed+5,base=(96,92,98),var=24,warm=(1,1,1.05))); c.paint()
        g=cairo.LinearGradient(bx-6*side,0,bx+6*side,0); stop(g,0,0xFFFFFF,0.28); stop(g,0.5,0x000000,0.05); stop(g,1,0x000000,0.7); c.set_source(g); c.paint()
        g=cairo.LinearGradient(0,by+2,0,by-14); stop(g,0,0xFF6A10,0.5); stop(g,1,0xFF6A10,0); c.set_source(g); c.paint()
        c.restore()
        c.move_to(bx,by); c.curve_to(bx+side*1,by-12,tip[0]-side*2,tip[1]+12,tip[0],tip[1]); rgb(c,0xFFFFFF,0.25); c.set_line_width(0.5); c.stroke()
        smooth_path(c,pts); rgb(c,0x15100f); c.set_line_width(0.6); c.stroke()
    # the pod's frame
    px,py,rx,ry=cx,cy-29,16.5,21.5
    def rib(t,front,w):
        # from the ring up the pod's side, hugging it, to its crown
        side=1 if t>0 else -1
        x0=cx+t*22; y0=cy-5+(7.5 if front else -7.5)*math.sqrt(max(0,1-(t*22/31)**2))
        xm=px+t*rx*1.08; ym=py+ry*0.35
        c.move_to(x0,y0); c.curve_to(x0+side*1.5,y0-6,xm+side*1.5,ym+5,xm,ym)
        c.curve_to(xm-side*0.5,py-ry*0.45,px+t*rx*0.55,py-ry*0.95,px+t*rx*0.2,py-ry*1.08)
        gold_stroke(c,w)
    for t in (-0.7,0.7): rib(t,False,1.0)
    soft_ellipse(c,px,py+2,rx*1.6,ry*1.45,0xFF7A18,0.55,0.15)
    # the pod: a veined membrane bulging with glowing nodules
    egg=[]
    for k in range(36):
        a=2*math.pi*k/36; sa=math.sin(a)
        x=px+math.cos(a)*rx*(0.86+0.14*max(0,sa))*(1+0.04*math.sin(4*a))
        y=py+sa*ry
        egg.append((x,y))
    smooth_path(c,egg); c.save(); c.clip()
    g=cairo.RadialGradient(px-5,py-7,1,px,py,ry*1.2); stop(g,0,0x8a5428); stop(g,0.6,0x5a3216); stop(g,1,0x24110a); c.set_source(g); c.paint()
    # nodules spread over the egg's front, kept apart, drawn back to front
    pts=[]
    tries=0
    while len(pts)<34 and tries<4000:
        tries+=1
        u=rnd.uniform(-1,1); v=rnd.uniform(-1,1)
        if u*u+v*v>1: continue
        z=math.sqrt(1-u*u-v*v)
        r=rnd.uniform(3.2,5.4)*(0.75+0.35*z)*(1.08 if v>0 else 0.92)
        x=px+u*rx*0.95; y=py+v*ry*0.97
        if all(math.hypot(x-q[1],y-q[2])>(r+q[3])*0.78 for q in pts): pts.append((z,x,y,r))
    pts.sort()
    for z,x,y,r in pts:
        rot=rnd.uniform(-0.6,0.6); sx=rnd.uniform(1.0,1.3); sy=rnd.uniform(0.75,0.95)
        c.save(); c.translate(x,y); c.rotate(rot); c.scale(sx,sy)
        # the membrane's lip around the lump
        c.arc(0,0.25,r+0.9,0,2*math.pi); rgb(c,0x2c1408,0.95); c.fill()
        # the lump: a glow from inside, hottest a little up and left
        g=cairo.RadialGradient(-r*0.25,-r*0.3,r*0.05,0,0,r)
        stop(g,0,0xFFF6C0); stop(g,0.35,0xFFC040); stop(g,0.75,0xF07812); stop(g,1,0x8C2C06)
        c.arc(0,0,r,0,2*math.pi); c.set_source(g); c.fill()
        if z>0.45:
            g=cairo.RadialGradient(-r*0.35,-r*0.45,0,-r*0.35,-r*0.45,r*0.38); g.add_color_stop_rgba(0,1,1,0.95,0.55*z); g.add_color_stop_rgba(1,1,1,0.9,0)
            c.arc(0,0,r,0,2*math.pi); c.set_source(g); c.fill()
        c.restore()
    # veins between the lumps
    for k in range(10):
        a=rnd.uniform(0,2*math.pi); x,y=px+math.cos(a)*rx*0.4,py+math.sin(a)*ry*0.4
        c.move_to(x,y)
        for j in range(4):
            a+=rnd.uniform(-0.7,0.7); x+=math.cos(a)*3.5; y+=math.sin(a)*3.5; c.line_to(x,y)
        rgb(c,0x3a1c0a,0.55); c.set_line_width(0.45); c.stroke()
    g=cairo.RadialGradient(px-5,py-6,rx*0.5,px,py,ry*1.15); stop(g,0,0x000000,0); stop(g,0.72,0x000000,0.12); stop(g,1,0x000000,0.62); c.set_source(g); c.paint()
    c.restore()
    smooth_path(c,egg); rgb(c,0x1e0d06); c.set_line_width(0.7); c.stroke()
    # the knotted stalk on its crown
    c.set_line_cap(cairo.LINE_CAP_ROUND)
    c.move_to(px+1,py-ry*0.98); c.curve_to(px+4,py-ry*1.3,px+9,py-ry*1.22,px+7.5,py-ry*1.48)
    rgb(c,0x2a160a); c.set_line_width(4.6); c.stroke_preserve(); rgb(c,0x8a5a30); c.set_line_width(3.2); c.stroke_preserve(); rgb(c,0xC89060,0.6); c.set_line_width(0.8); c.stroke()
    sphere(c,px+7.5,py-ry*1.52,2.0,(0xC89060,0x8a5a30,0x3a200e),spec=0.5)
    # front frame: two ribs and a band
    for t in (-0.95,0.0,0.95): rib(t,True,1.25)
    c.save(); c.translate(px,py+ry*0.42); c.scale(rx*1.0,rx*0.3); c.arc(0,0,1,0.03*math.pi,0.97*math.pi); c.restore(); gold_stroke(c,1.3)
    # glowing studs where the frame meets the ring
    for t in (-0.95,0.0,0.95):
        x0=cx+t*22; y0=cy-5+7.5*math.sqrt(max(0,1-(t*22/31)**2)); sphere(c,x0,y0,1.5,(0xFFF0C0,0xE0A030,0x5a3008),spec=0.8)
    # a few rising embers
    for k in range(6):
        x=px+rnd.uniform(-16,16); y=py-ry*1.1-rnd.uniform(0,10); soft_ellipse(c,x,y,1.4,1.4,0xFFB040,0.9,0.3)
    return finish(s,W,H)
if __name__=='__main__':
    _os.makedirs(OUTDIR+'/icons',exist_ok=True); _os.makedirs(OUTDIR+'/hud',exist_ok=True)
    im=draw(); im.save(OUTDIR+'/icons/resource_cell.png')
    # its bookmark thumbnail (40 x 32)
    from PIL import ImageDraw
    t=im.crop(im.getbbox()); t.thumbnail((38,30),Image.LANCZOS)
    th=Image.new('RGBA',(40,32),(36,16,10,255)); d=ImageDraw.Draw(th)
    for yy in range(32):
        k=yy/31; d.line((0,yy,39,yy),fill=(int(60-30*k),int(24-12*k),int(14-8*k),255))
    th.alpha_composite(t,((40-t.width)//2,(32-t.height)//2+1)); d.rectangle((0,0,39,31),outline=(150,70,30,255))
    th.save(OUTDIR+'/hud/bookmark_thumbnail_resource.png')
    pass
