import os as _os
ROOT=_os.path.abspath(_os.path.join(_os.path.dirname(__file__),"..","..",".."))
OUTDIR=_os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")

import sys; sys.path.insert(0,_os.path.dirname(_os.path.abspath(__file__)))
from compose import *
from PIL import Image, ImageDraw
import os
cands={}
cands['magma10']=building([('shadow','imagmaproducer/shadow.4.jpg',-47,-3),('top','imagmaproducer/top.4.png',-54,-40),('anim','imagmaproducer/anim.4.png',-54,-68,(0,0,94,120),49)])
cands['sulfur10']=building([('shadow','isulpherproducer/shadow.4.jpg',-31,23),('top','isulpherproducer/top.4.png',-11,-44),('anim','isulpherproducer/anim.4.png',-40,-60,(0,0,71,118),45)])
cands['silo']=building([('shadow','istoragesilo/shadow.1.v2.jpg',-48,17),('top','istoragesilo/top.1.v2.png',-45,-58)])
cands['sniper']=building([('shadow','isnipertower/shadow.1.v2.jpg',-50,12),('top','isnipertower/top.1.v2.png',-35,-5),('anim','isnipertower/anim.1.v2.png',-56,-86,(0,0,85,81),30)])
cands['cannon']=building([('shadow','icannontower/shadow.1.v2.jpg',-48,11),('top','icannontower/top.1.v2.png',-38,11),('anim','icannontower/anim.1.v2.png',-38,-53,(0,0,74,64),30)])
cands['magmatower']=building([('shadow','imagmatower/shadow.1.v2.jpg',-31,10),('top','imagmatower/top.1.v2.png',-34,-9),('anim','imagmatower/anim.1.v2.png',-26,-50,(0,0,54,42),31),('anim','imagmatower/anim.2.v2.png',-17,26,(0,0,38,19),31)])
cands['quake']=building([('shadow','iquaketower/shadow.1.v2.jpg',-37,17),('anim','iquaketower/anim.1.png',-37,-75,(0,0,75,132),33)])
TL={'hellionnaire':((-99,-71),(-84,16)),'kozmodeus':((-86,-79),(-83,16)),'abaddonakki':((-89,-81),(-83,15)),'beelzenaut':((-87,-74),(-86,16)),'moloch':((-105,-96),(-86,14))}
for k,(t,sh) in TL.items():
    cands[k]=building([('shadow','itownhall/%s/shadow.v2.jpg'%k,sh[0],sh[1]),('top','itownhall/%s/top.v2.png'%k,t[0],t[1])])
for w in ['top.1.v2','top.3.v2','top.5.v2','top.6.amethyst.v2']:
    cands['wall_'+w]=building([('top','iwalls/%s.png'%w,0,0)])
if __name__=='__main__':
    print(sorted(os.listdir(ROOT+'/server/public/assets/buildings/iwalls/castle'))[:12])
    W=1400; x=y=0; rowh=0; sheet=Image.new('RGBA',(W,1400),(70,40,30,255)); d=ImageDraw.Draw(sheet)
    for k,(im,ox,oy) in cands.items():
        if x+im.width>W: x=0; y+=rowh+14; rowh=0
        sheet.alpha_composite(im,(x,y)); d.text((x,y+im.height),k,fill=(255,255,0)); d.ellipse((x+ox-2,y+oy-2,x+ox+2,y+oy+2),fill=(0,255,0))
        x+=im.width+8; rowh=max(rowh,im.height)
    sheet.crop((0,0,W,y+rowh+16)).save(OUTDIR+'/cands.png')
