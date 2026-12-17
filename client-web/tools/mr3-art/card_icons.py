"""Map Room 3 card buttons in the original's style (17 December, admintester's #126/#127): an eye (look at the place)
and Share, gold with a dark brown outline and a soft shadow (and green for the rollover), 36x36 like
worldmap/rollover/button_*.png.  python3 card_icons.py OUTDIR"""
import sys, math
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

S = 8                      # supersampling
N = 36 * S
OUT = sys.argv[1] if len(sys.argv) > 1 else "."
BROWN = np.array([82, 50, 0], float)
STYLES = {
    "": dict(base=(252, 210, 0), band=(255, 240, 103), low=(252, 212, 16)),
    "_rollover": dict(base=(70, 208, 15), band=(81, 239, 106), low=(70, 211, 29)),
}

def blank():
    return Image.new("L", (N, N), 0)

def eye():
    fill, detail = blank(), blank()
    f, d = ImageDraw.Draw(fill), ImageDraw.Draw(detail)
    # an almond: two arcs, as a polygon
    cx, cy, w, h = 18 * S, 18 * S, 12.2 * S, 7.6 * S
    pts = []
    for i in range(0, 181):
        t = math.pi * i / 180
        x = cx - w * math.cos(t)
        y = cy - h * math.sin(t) ** 0.85
        pts.append((x, y))
    for i in range(0, 181):
        t = math.pi * i / 180
        x = cx + w * math.cos(t)
        y = cy + h * math.sin(t) ** 0.85
        pts.append((x, y))
    f.polygon(pts, fill=255)
    # the iris (a dark ring with gold inside) and the pupil
    r = 5.8 * S
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=255)
    r2 = 3.7 * S
    d.ellipse([cx - r2, cy - r2, cx + r2, cy + r2], fill=0)
    r3 = 2.0 * S
    d.ellipse([cx - r3, cy - r3, cx + r3, cy + r3], fill=255)
    # a glint
    g = blank(); ImageDraw.Draw(g).ellipse([cx + 0.6 * S, cy - 2.6 * S, cx + 2.2 * S, cy - 1.0 * S], fill=255)
    return fill, detail, g

def share():
    fill, detail = blank(), blank()
    f = ImageDraw.Draw(fill)
    nodes = [(11 * S, 18 * S), (25 * S, 10.5 * S), (25 * S, 25.5 * S)]
    for a, b in [(0, 1), (0, 2)]:
        f.line([nodes[a], nodes[b]], fill=255, width=int(3.0 * S))
    for (x, y) in nodes:
        r = 4.6 * S
        f.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return fill, detail, blank()

def render(masks, style):
    fill, detail, glint = [np.asarray(m, float) / 255 for m in masks]
    yy, xx = np.mgrid[0:N, 0:N] / N
    base, band, low = (np.array(style[k], float) for k in ("base", "band", "low"))
    col = np.empty((N, N, 3))
    t = np.clip((yy - 0.25) / 0.5, 0, 1)[..., None]
    col[:] = base * (1 - t) + low * t
    b = np.exp(-((yy - 0.56) / 0.07) ** 2)[..., None]
    col = col * (1 - 0.75 * b) + band * 0.75 * b
    col *= (1.0 - 0.18 * np.clip((xx - 0.45) / 0.4, 0, 1))[..., None]
    # outline: the shapes grown by ~2 px
    solid = Image.fromarray((np.clip(fill + detail, 0, 1) * 255).astype(np.uint8))
    grown = np.asarray(solid.filter(ImageFilter.MaxFilter(4 * S + 1)), float) / 255
    grown = np.asarray(Image.fromarray((grown * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S * 0.4)), float) / 255
    shadow = np.roll(np.roll(grown, int(1.2 * S), 0), int(0.8 * S), 1)
    shadow = np.asarray(Image.fromarray((shadow * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S * 1.2)), float) / 255
    rgb = np.zeros((N, N, 3)); a = np.zeros((N, N))
    # shadow
    sa = shadow * 0.55
    a = sa
    # outline
    oa = grown
    rgb = rgb * (1 - oa[..., None]) + BROWN * oa[..., None]
    a = oa + a * (1 - oa)
    # the gold
    fa = fill * (1 - detail)
    rgb = rgb * (1 - fa[..., None]) + col * fa[..., None]
    # details in brown on top (already brown under them), the glint white-ish
    ga = glint
    rgb = rgb * (1 - ga[..., None]) + np.array([255, 250, 210.0]) * ga[..., None]
    # premultiplied downsample
    pm = np.dstack([rgb / 255 * a[..., None], a])
    im = Image.fromarray(np.clip(pm * 255, 0, 255).astype(np.uint8), "RGBA").resize((36, 36), Image.LANCZOS)
    arr = np.asarray(im, float)
    al = arr[..., 3:4] / 255
    out = np.where(al > 0, arr[..., :3] / np.maximum(al, 1e-6), 0)
    return Image.fromarray(np.dstack([np.clip(out, 0, 255), arr[..., 3]]).astype(np.uint8), "RGBA")

for name, make in [("button_view", eye), ("button_share", share)]:
    masks = make()
    for suffix, style in STYLES.items():
        render(masks, style).save(f"{OUT}/{name}{suffix}.png")
        print(f"{OUT}/{name}{suffix}.png")
