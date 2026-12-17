"""Map Room 3's place pictures centred (16 December night, the user's "resource outposts are misplaced (not center),
same for wild tribes, same for main yard - but this is worst"): the game puts a picture's middle on its hex's middle
(MapRoom3CellGraphic.DrawIconLayer), so each picture's solid part (its building, not its soft shadow) is moved to the
middle of the picture, the canvas grown where the shadow would be cut. Run again on its own output it changes nothing.

  python3 center_icons.py [ICONS_DIR]   (default: server/public/assets/worldmap/inferno/icons)

Only the places' own pictures; the defenders' (fortification_*) are left: their parts are drawn on top of each other
and lined up as they are.
"""
import glob, os, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "..", "..", "..", "server", "public", "assets", "worldmap", "inferno", "icons")
NAMES = ["player_base.png", "resource_cell.png", "guard_tower.png"] + [os.path.basename(p) for p in glob.glob(os.path.join(DIR, "wild_monster_base_*.png"))]


def solid_box(a):
    """The building: opaque and not shadow-black."""
    lum = a[:, :, 0] * 0.3 + a[:, :, 1] * 0.59 + a[:, :, 2] * 0.11
    m = (a[:, :, 3] >= 200) & (lum > 25)
    ys, xs = np.where(m)
    return xs.min(), xs.max(), ys.min(), ys.max()


for name in NAMES:
    path = os.path.join(DIR, name)
    if not os.path.exists(path):
        continue
    im = Image.open(path).convert("RGBA")
    a = np.array(im).astype(int)
    h, w = a.shape[:2]
    x0, x1, y0, y1 = solid_box(a)
    # where the building's middle must go: the middle of a canvas that holds everything (even sizes kept even)
    dx = round(w / 2 - (x0 + x1 + 1) / 2)
    dy = round(h / 2 - (y0 + y1 + 1) / 2)
    if dx == 0 and dy == 0:
        print(f"{name}: centred already")
        continue
    nw, nh = w + 2 * abs(dx), h + 2 * abs(dy)
    out = Image.new("RGBA", (nw, nh), (0, 0, 0, 0))
    out.paste(im, (abs(dx) + dx, abs(dy) + dy))
    # trimmed back to what is drawn, kept symmetric about the middle
    b = np.array(out)[:, :, 3] > 0
    ys, xs = np.where(b)
    cx, cy = nw / 2, nh / 2
    hw = max(cx - xs.min(), xs.max() + 1 - cx)
    hh = max(cy - ys.min(), ys.max() + 1 - cy)
    box = (int(round(cx - hw)), int(round(cy - hh)), int(round(cx + hw)), int(round(cy + hh)))
    out = out.crop(box)
    out.save(path)
    a2 = np.array(out).astype(int)
    X0, X1, Y0, Y1 = solid_box(a2)
    print(f"{name}: moved {dx:+d},{dy:+d}; {w}x{h} -> {out.size[0]}x{out.size[1]}; building middle now {(X0 + X1 + 1) / 2 - out.size[0] / 2:+.1f},{(Y0 + Y1 + 1) / 2 - out.size[1] / 2:+.1f}")
