import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

import sys; sys.path.insert(0,_os.path.dirname(_os.path.abspath(__file__)))
from compose import *
from cands import cands
from PIL import Image, ImageDraw, ImageFilter
import numpy as np, os, math
O=OUTDIR+'/icons/'; os.makedirs(O,exist_ok=True)
def put(name,key,w,h,ground,fill=0.92):
    im,ox,oy=cands[key] if isinstance(key,str) else key
    out,s=place(im,w,h,fill,ground); out.save(O+name); return out,s

uh=building([('shadow','itownhall/shadow.6.v4.jpg',-86,20),('top','itownhall/top.6.v4.png',-75,-105),('anim','itownhall/anim.6.v4.png',-52,-166,(0,0,105,109),24),('anim','itownhall/anim2.6.v4.png',-66,-219,(0,0,148,156),24)])
op=building([('shadow','ioutpost/shadow.1.jpg',-77,15),('top','ioutpost/top.1.png',-72,-50),('anim','ioutpost/anim.1.png',-22,-42,(0,0,74,49),24)])
put('player_base.png',uh,80,112,0.92,0.9)
# (the resource cell: resource_cell.py)
put('guard_tower.png',op,124,112,0.9,0.95)
for key,tribe in [('hellionnaire','legionnaire'),('kozmodeus','kozu'),('abaddonakki','abunakki'),('beelzenaut','dreadnaut'),('moloch','moloch')]:
    put('wild_monster_base_%s.png'%tribe,key,80,74,0.92,0.86)
Image.open(O+'wild_monster_base_legionnaire.png').save(O+'wild_monster_base_v2.png')

# (the fortifications, the stronghold's alert towers: alert_tower.py)

# ---- bookmark thumbnails (40 x 32) ------------------------------------------------------------------------------
def thumb(name,src):
    im=Image.open(O+src).convert('RGBA'); bb=im.getbbox(); im=im.crop(bb); im.thumbnail((38,30),Image.LANCZOS)
    c=Image.new('RGBA',(40,32),(36,16,10,255)); d=ImageDraw.Draw(c)
    for yy in range(32):
        k=yy/31; d.line((0,yy,39,yy),fill=(int(60-30*k),int(24-12*k),int(14-8*k),255))
    c.alpha_composite(im,((40-im.width)//2,(32-im.height)//2+1))
    d.rectangle((0,0,39,31),outline=(150,70,30,255))
    c.save(O.replace('icons/','hud/')+name)
os.makedirs(OUTDIR+'/hud',exist_ok=True)
thumb('bookmark_thumbnail_stronghold.png','guard_tower.png')
print('ok')
