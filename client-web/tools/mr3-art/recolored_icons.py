"""Map Room 3's stronghold and resource outpost pictures from our recoloured Inferno buildings (17 December, the user's
"use our recolored outpost buildings on the map", after admintester's #133/#134 asked for the stronghold and resource
outpost art back): buildings/iguardtower/top.v2.1.png and buildings/iresourceoutpost/top.v2.1.png, scaled to the
original map icons' size (worldmap/icons/guard_tower.png, resource_cell.png: the same buildings, unrecoloured), with
a soft shadow on the ground under them, written over worldmap/inferno/icons/.
  python3 recolored_icons.py ASSETS_DIR   (server/public/assets)"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

A = sys.argv[1] if len(sys.argv) > 1 else "server/public/assets"

def bbox(im, a=40):
    al = np.asarray(im.split()[-1])
    ys, xs = np.where(al > a)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1

def make(building, original, out, body_from_bottom=1.0):
    b = Image.open(f"{A}/{building}").convert("RGBA")
    o = Image.open(f"{A}/{original}").convert("RGBA")
    b = b.crop(bbox(b))
    ox0, oy0, ox1, oy1 = bbox(o)
    # the original's building is as wide as its opaque bottom part (a light beam may stand over it)
    # as wide as the original's picture (a light beam over it is narrow)
    k = (ox1 - ox0) / b.width
    nb = b.resize((max(1, round(b.width * k)), max(1, round(b.height * k))), Image.LANCZOS)
    nb = nb.filter(ImageFilter.UnsharpMask(radius=1, percent=40, threshold=2))
    W = max(o.width, nb.width + 8)
    H = max(o.height, nb.height + 10)
    canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # standing where the original stood: its foot on the original's bottom, centred
    x = (W - nb.width) // 2
    y = min(H - nb.height - 2, oy1 - nb.height + (H - o.height))
    # a soft shadow on the ground under it
    sh = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(sh)
    fw, fh = nb.width * 0.92, nb.height * 0.22
    cx, cy = x + nb.width * 0.55, y + nb.height - fh * 0.42
    d.ellipse([cx - fw / 2, cy - fh / 2, cx + fw / 2, cy + fh / 2], fill=120)
    sh = sh.filter(ImageFilter.GaussianBlur(4))
    shadow = Image.new("RGBA", (W, H), (20, 6, 2, 0))
    shadow.putalpha(sh)
    canvas.alpha_composite(shadow)
    canvas.alpha_composite(nb, (x, y))
    canvas.save(out)
    print(out, canvas.size, "scale", round(k, 3))

make("buildings/iguardtower/top.v2.1.png", "worldmap/icons/guard_tower.png", f"{A}/worldmap/inferno/icons/guard_tower.png")
make("buildings/iresourceoutpost/top.v2.1.png", "worldmap/icons/resource_cell.png", f"{A}/worldmap/inferno/icons/resource_cell.png")
