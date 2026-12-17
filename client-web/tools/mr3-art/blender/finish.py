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
if not os.path.exists(os.path.join(R,'resource_cell_raw.png')): rc=None
else: rc,_=place(Image.open(os.path.join(R,'resource_cell_raw.png')).convert('RGBA'),92,96,0.92,0.9)
if rc is not None:
  rc.save(os.path.join(O,'icons/resource_cell.png'))
  t=rc.crop(rc.getbbox()); t.thumbnail((38,30),Image.LANCZOS)
  th=Image.new('RGBA',(40,32),(36,16,10,255)); d=ImageDraw.Draw(th)
  for yy in range(32):
    k=yy/31; d.line((0,yy,39,yy),fill=(int(60-30*k),int(24-12*k),int(14-8*k),255))
  th.alpha_composite(t,((40-t.width)//2,(32-t.height)//2+1)); d.rectangle((0,0,39,31),outline=(150,70,30,255))
  th.save(os.path.join(O,'hud/bookmark_thumbnail_resource.png'))
for i,(w,h) in enumerate([(86,62),(96,70),(106,78),(112,84),(120,92)],1):
    src=os.path.join(R,'bones%02d_raw.png'%i)
    if not os.path.exists(src): continue
    # (17 December: the bones lie on nothing now (bones.py): cropped to them and their shadow, fitted into the tile's
    # size, their foot on its bottom, centred across)
    im=Image.open(src).convert('RGBA')
    im=im.crop(im.split()[3].point(lambda v:255 if v>6 else 0).getbbox() or (0,0,im.width,im.height))
    k=min((w-4)/im.width,(h-2)/im.height); im=im.resize((max(1,round(im.width*k)),max(1,round(im.height*k))),Image.LANCZOS)
    out=Image.new('RGBA',(w,h),(0,0,0,0)); out.alpha_composite(sharpen(im),((w-im.width)//2,h-im.height-1))
    out.save(os.path.join(O,'tiles/bones%02d.png'%i))
print('ok')
