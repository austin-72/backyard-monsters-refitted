"""Fits the scenery renders (scenery.py, 4x) into Map Room 3's tile pictures: each into its picture's size, inside the
box the earlier flat picture filled (so every tile sits on the map where it did), centred across, its foot on the
box's bottom.   python3 finish_scenery.py <render folder> <out folder (worldmap/inferno layout)>"""
import sys, os
from PIL import Image, ImageFilter, ImageChops
R,O=sys.argv[1],sys.argv[2]; os.makedirs(os.path.join(O,'tiles'),exist_ok=True)
# name: (picture w, h, box x0, y0, x1, y1)
TILES={
 'ember01':(84,46,5,8,83,46),'ember02':(92,50,7,5,91,50),'ember03':(104,56,6,5,103,56),'ember04':(112,60,2,8,110,60),'ember05':(118,62,5,6,116,62),'ember06':(124,66,1,11,122,66),
 'obsidian01':(60,42,10,9,60,42),'obsidian02':(70,52,11,10,69,51),'obsidian03':(80,62,11,6,79,60),'obsidian04':(92,74,12,7,90,71),'obsidian05':(102,86,10,13,99,82),'obsidian06':(112,96,6,0,108,91),'obsidian07':(120,104,15,0,115,99),
 'rocks01':(88,66,18,24,88,66),'rocks02':(96,72,26,26,96,71),'rocks03':(106,80,4,32,106,80),'rocks04':(114,88,5,24,113,87),'rocks05':(124,96,9,34,124,95),
 'lava01':(150,92,8,6,142,86),'lava02':(150,92,8,6,142,86),'lava03':(280,150,10,8,270,142),'lava04':(280,150,10,8,270,142),
 'lava05':(430,130,12,8,418,122),'lava06':(430,130,12,8,418,122),'lava07':(420,230,12,10,408,220),'lava08':(420,230,12,10,408,220),
 'spires01':(130,136,5,6,125,133),'spires02':(160,150,7,0,153,147),'spires03':(130,136,3,0,125,133),'spires04':(160,150,7,0,153,147),'spires05':(134,100,6,2,128,98),
}
def sharpen(im):
    r,g,b,a=im.split(); rgb=Image.merge('RGB',(r,g,b)).filter(ImageFilter.UnsharpMask(0.8,40,1)); return Image.merge('RGBA',(*rgb.split(),a))
for name,(w,h,x0,y0,x1,y1) in TILES.items():
    src=os.path.join(R,name+'_raw.png')
    if not os.path.exists(src): continue
    im=Image.open(src).convert('RGBA')
    # (a shadow that runs off the render would end in a hard edge: fade everything out near the render's sides)
    fx,fy=max(2,im.width//14),max(2,im.height//14)
    m=Image.new('L',im.size,255); px=m.load()
    for x in range(im.width):
        for y in range(im.height):
            k=min(1,x/fx,(im.width-1-x)/fx,y/fy,(im.height-1-y)/fy)
            if k<1: px[x,y]=int(255*max(0,k))
    r_,g_,b_,a_=im.split(); im=Image.merge('RGBA',(r_,g_,b_,Image.composite(a_,Image.new('L',im.size,0),m)))
    im=im.crop(im.point(lambda v:255 if v>6 else 0).split()[3].getbbox() or (0,0,im.width,im.height))
    bw,bh=x1-x0,y1-y0; s=min(bw/im.width,bh/im.height)
    im=im.resize((max(1,round(im.width*s)),max(1,round(im.height*s))),Image.LANCZOS)
    out=Image.new('RGBA',(w,h),(0,0,0,0))
    if name.startswith('lava'):
        # a lava lake: centred in its box (drawn centred on its cell), over a soft orange glow the lava casts round it
        at=(x0+(bw-im.width)//2,y0+(bh-im.height)//2)
        r_,g_,b_,a_=im.split()
        hot=ImageChops.multiply(r_.point(lambda v:255 if v>200 else 0),g_.point(lambda v:255 if v>60 else 0))
        m=Image.new('L',(w,h),0); m.paste(hot,at)
        m=m.filter(ImageFilter.GaussianBlur(max(6,min(w,h)//10))); m=m.point(lambda v:min(64,int(v*0.9)))
        glow=Image.new('RGBA',(w,h),(255,110,30,0)); glow.putalpha(m)
        out.alpha_composite(glow); out.alpha_composite(sharpen(im),at)
    else:
        out.alpha_composite(sharpen(im),(x0+(bw-im.width)//2,y1-im.height))
    out.save(os.path.join(O,'tiles',name+'.png'))
print('ok')
