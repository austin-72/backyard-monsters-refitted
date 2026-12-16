"""Scales the Blender renders (4x) down into Map Room 3's pictures: the resource cell (92 x 96, its foot near the
bottom, and its bookmark thumbnail) and the five bone fields (their own sizes).
   python3 finish.py <render folder> <out folder (worldmap/inferno layout)>"""
import sys, os
from PIL import Image, ImageDraw, ImageFilter
sys.path.insert(0,os.path.join(os.path.dirname(os.path.abspath(__file__)),'..'))
from compose import place
R,O=sys.argv[1],sys.argv[2]
for d in ('icons','tiles','hud'): os.makedirs(os.path.join(O,d),exist_ok=True)
def sharpen(im):
    r,g,b,a=im.split(); rgb=Image.merge('RGB',(r,g,b)).filter(ImageFilter.UnsharpMask(0.8,40,1)); return Image.merge('RGBA',(*rgb.split(),a))
rc,_=place(Image.open(os.path.join(R,'resource_cell_raw.png')).convert('RGBA'),92,96,0.92,0.9)
rc.save(os.path.join(O,'icons/resource_cell.png'))
t=rc.crop(rc.getbbox()); t.thumbnail((38,30),Image.LANCZOS)
th=Image.new('RGBA',(40,32),(36,16,10,255)); d=ImageDraw.Draw(th)
for yy in range(32):
    k=yy/31; d.line((0,yy,39,yy),fill=(int(60-30*k),int(24-12*k),int(14-8*k),255))
th.alpha_composite(t,((40-t.width)//2,(32-t.height)//2+1)); d.rectangle((0,0,39,31),outline=(150,70,30,255))
th.save(os.path.join(O,'hud/bookmark_thumbnail_resource.png'))
for i,(w,h) in enumerate([(86,62),(96,70),(106,78),(112,84),(120,92)],1):
    sharpen(Image.open(os.path.join(R,'bones%02d_raw.png'%i)).convert('RGBA').resize((w,h),Image.LANCZOS)).save(os.path.join(O,'tiles/bones%02d.png'%i))
print('ok')
