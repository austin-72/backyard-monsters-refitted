"""Map Room 3's ground props made to sit on any ground (17 December, the user's: "make it so that any prop that is on the
ground for looks makes sense with its background and either blends or sits right"): the soft shadow round a boulder,
an obsidian cluster or a bone field faded out in an oval inside its picture, so no edge of the picture shows as a faint
box on the map's ground (its own red, basalt or bone gravel). Only the faint shadow is touched (alpha under SOFT): the
prop itself is as rendered.
   python3 props_blend.py <tiles folder> [names...]     (default: rocks01-05, obsidian01-07, bones01-05)
Run once on freshly made tiles (blender/finish.py, finish_scenery.py): run again, it fades the shadow further."""
import os, sys
import numpy as np
from PIL import Image

SOFT = 90
D = sys.argv[1]
names = sys.argv[2:] or [f"rocks{i:02d}" for i in range(1, 6)] + [f"obsidian{i:02d}" for i in range(1, 8)] + [f"bones{i:02d}" for i in range(1, 6)]
for n in names:
    p = os.path.join(D, n + ".png")
    if not os.path.exists(p):
        continue
    a = np.array(Image.open(p).convert("RGBA")).astype(np.float32)
    h, w = a.shape[:2]
    al = a[..., 3]
    solid = al >= SOFT
    if not solid.any():
        continue
    ys, xs = np.nonzero(solid)
    # the oval: round the prop, reaching most of the way to the picture's sides, a little more to the right and down
    # (where the light throws the shadow)
    cx, cy = (xs.min() + xs.max()) / 2 + w * 0.04, (ys.min() + ys.max()) / 2 + h * 0.04
    rx, ry = w * 0.5, h * 0.5
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    fade = np.clip((1.0 - d) / 0.35, 0, 1) ** 1.5
    soft = ~solid
    al[soft] = al[soft] * fade[soft]
    a[..., 3] = al
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), "RGBA").save(p)
    print(n, "ok")
