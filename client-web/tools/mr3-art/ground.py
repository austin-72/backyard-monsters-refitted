"""Map Room 3's Inferno ground (`background.jpg`, seamless 1024 x 1024).

16 December, the user's: "The inferno MR3 background needs to be similar to the inferno MR2 background but in original
MR3 style". Its materials are Map Room 2's Inferno ground (the hell-maproom2 tiles, client-web/public/embed/_assets/
hellmap): red netherrack (land1-4: a crimson rock with a fine rough grain, dark pits and a few round knobs) and bone
gravel (sand1-2: pale bone shards on dark grit). Its make-up is the original Map Room 3's meadow: one soft field mottled
light and dark at about a cell and a half (land1's brighter red to land3's darker), with soft-edged clearings here and
there (the original's dirt; here bone gravel), nothing in hard hexes. Lit from the upper left, as the game is. Seeds
are fixed: the same picture comes out again.
    python3 ground.py            (writes $MR3_ART_OUT/background.jpg)"""
import os as _os
OUTDIR = _os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")
import numpy as np, cv2

N = 1024


def wblur(a, sx, sy=None):
    """Gaussian blur that wraps round (the picture tiles)."""
    sy = sx if sy is None else sy
    p = int(max(sx, sy) * 4) + 2
    b = np.pad(a, ((p, p), (p, p)), mode="wrap")
    return cv2.GaussianBlur(b, (0, 0), sigmaX=sx, sigmaY=sy)[p:-p, p:-p]


def pnoise(beta, seed, lo=2, hi=None):
    """Periodic noise with a 1/k^beta spectrum between wave numbers lo and hi (tiles seamlessly)."""
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(N) * N
    fx, fy = np.meshgrid(f, f)
    k = np.sqrt(fx ** 2 + fy ** 2)
    k[0, 0] = 1
    amp = 1 / k ** beta
    amp[k < lo] = 0
    if hi:
        amp[k > hi] = 0
    n = np.real(np.fft.ifft2(amp * np.exp(1j * r.uniform(0, 2 * np.pi, (N, N)))))
    return ((n - n.mean()) / n.std()).astype(np.float32)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


rng = np.random.default_rng(1216)

# --- the field: netherrack red, mottled light and dark (land1 to land3) at about 100-200 px
# (16 December night, the user's "the background is too uniformly red": a duller, browner red that wanders between
# crimson and rust, under the basalt and gravel below)
mott = pnoise(2.2, 11, lo=3) * 0.8 + pnoise(1.8, 12, lo=10, hi=40) * 0.3
dark = np.array([88, 30, 22], np.float32)
light = np.array([146, 52, 36], np.float32)
t = smooth(-1.6, 1.6, mott)[..., None]
img = dark + (light - dark) * t
hue = smooth(-1.2, 1.2, pnoise(2.6, 13, lo=2, hi=12))[..., None]
img = img * (1 - 0.35 * hue) + (img * np.array([0.95, 1.12, 1.05], np.float32)) * 0.35 * hue

# --- netherrack's grain: a fine rough relief, lit from the upper left, with dark pits
g = wblur(rng.normal(0, 1, (N, N)).astype(np.float32), 0.8)
g = g / g.std()
g2 = wblur(rng.normal(0, 1, (N, N)).astype(np.float32), 2.0)
g2 = g2 / g2.std()
hgt = g * 0.6 + g2 * 0.6
# round knobs (land1's lumps), a few hundred, each a little dome
yy, xx = np.mgrid[-9:10, -9:10].astype(np.float32)
for _ in range(520):
    r = rng.uniform(2.5, 6.5)
    dome = np.sqrt(np.clip(1 - (xx ** 2 + yy ** 2) / (r * r), 0, 1)) * rng.uniform(1.6, 2.8)
    x, y = rng.integers(0, N, 2)
    ys = (np.arange(-9, 10) + y) % N
    xs = (np.arange(-9, 10) + x) % N
    hgt[np.ix_(ys, xs)] += dome
gx = np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)
gy = np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)
lit = np.clip(1 + (-gx - gy) * 0.16, 0.6, 1.4)[..., None]
img *= lit
pits = smooth(1.3, 2.2, -g)[..., None]
img = img * (1 - 0.45 * pits)

# --- dark basalt (Map Room 2's black rock): broad soft fields, about a quarter of the ground, grey-black with a fine
# grain and thin glowing cracks (16 December night, the user's "too uniformly red")
bn = pnoise(3.0, 31, lo=2, hi=9) + 0.12 * pnoise(2.0, 32, lo=8, hi=24)
# (16 December night, the user's "blend over a further distance rather than blending so suddenly between different
# terrains": the edges are wide now, the rock giving way to basalt over a cell or two (it was a few pixels), the blend
# broken up a little by a finer noise so it frays into patches rather than fading flat)
fray = 0.22 * pnoise(1.6, 34, lo=16, hi=70)
bm = smooth(0.05, 1.25, bn + fray)[..., None]
bas = np.array([46, 40, 40], np.float32) * (1 + 0.22 * g[..., None] + 0.18 * g2[..., None])
bas *= lit
cr = np.abs(pnoise(1.6, 33, lo=6, hi=90))
crack = (1 - smooth(0.0, 0.06, cr)) * smooth(0.5, 1.4, bn)
glow = wblur(crack, 2.2)
bas = bas + crack[..., None] * np.array([210, 80, 20], np.float32) * 0.9 + glow[..., None] * np.array([120, 36, 8], np.float32) * 0.8
img = img * (1 - bm) + bas * bm

# --- bone gravel clearings (the original's dirt patches; Map Room 2's sand): about a fifth of the ground (it was 9%),
# soft edges
cl = pnoise(3.0, 21, lo=2, hi=12) + 0.15 * pnoise(1.8, 22, lo=12, hi=40)
cm = (0.92 * smooth(0.2, 1.45, cl + fray) * (1 - smooth(-0.1, 0.9, bn)))[..., None]
grit = np.full((N, N), 0, np.float32)
can = np.zeros((N + 40, N + 40), np.float32)
for _ in range(90000):
    x, y = rng.uniform(0, N + 40, 2)
    a = rng.uniform(0, np.pi)
    l = rng.uniform(1.5, 5)
    cv2.line(can, (int(x), int(y)), (int(x + np.cos(a) * l), int(y + np.sin(a) * l)), float(rng.uniform(0.25, 1.0)), int(rng.choice([1, 1, 2])), cv2.LINE_AA)
can[:, :40] = np.maximum(can[:, :40], can[:, N:N + 40])
can[:40, :] = np.maximum(can[:40, :], can[N:N + 40, :])
grit = wblur(can[:N, :N], 0.5)
grit = np.clip(grit, 0, 1.2)
gravel = np.array([40, 35, 31], np.float32) + grit[..., None] * np.array([120, 114, 100], np.float32)
# lit like the rock: a shard's upper left edge brighter
gr_g = np.roll(grit, 1, 0) + np.roll(grit, 1, 1) - np.roll(grit, -1, 0) - np.roll(grit, -1, 1)
gravel *= np.clip(1 + 0.25 * gr_g, 0.7, 1.3)[..., None]
gravel *= (1 + 0.1 * g2[..., None])
img = img * (1 - cm) + gravel * cm
# a darker, scorched band where the gravel meets the rock
rim = (smooth(0.0, 0.8, cl) - smooth(0.8, 1.6, cl))[..., None] * 0.16
img = img * (1 - rim) + np.array([56, 18, 12], np.float32) * rim

# --- (17 December, the user's "Add depth for the different terrains like in MR2, but smooth depth ... Bone background
# should be low depth (near lava), and the higher depth should be the black background looking stuff"): each ground
# at a height of its own, as Map Room 2's terrains stand at theirs: the bone gravel low, the netherrack red between, the
# black basalt high; the slopes between them smooth (over a cell or so), lit from the upper left (the game's light),
# the heights casting a soft shadow down to the lower right, the low ground a little darker
H = wblur(bm[..., 0] * 1.0 - cm[..., 0] * 0.9 + mott * 0.12, 9)
gx = np.roll(H, -1, 1) - np.roll(H, 1, 1)
gy = np.roll(H, -1, 0) - np.roll(H, 1, 0)
img *= np.clip(1 + (-gx * 1.0 - gy * 1.3) * 8.0, 0.6, 1.45)[..., None]
cast = wblur(np.clip(np.roll(np.roll(H, 9, 0), 9, 1) - H - 0.04, 0, 1), 4)
img *= (1 - 0.45 * np.clip(cast, 0, 1))[..., None]
img *= (1 + 0.12 * np.clip(H, -1, 1))[..., None]
# --- (17 December, the user's "Bone background should be low depth (near lava)"): the bone gravel alone, the lava
# pools' low shores (IoMr3Lava lays it round each pool, fading out), at the ground's own size (it repeats: the gravel
# is made on the torus)
shore = np.clip(gravel * (0.92 + 0.08 * lit) * 0.95, 0, 255).astype(np.uint8)
_os.makedirs(OUTDIR, exist_ok=True)
cv2.imwrite(OUTDIR + "/bone_shore.jpg", cv2.cvtColor(shore, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
img = np.clip(img, 0, 255).astype(np.uint8)
_os.makedirs(OUTDIR, exist_ok=True)
cv2.imwrite(OUTDIR + "/background.jpg", cv2.cvtColor(img, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])
print("mean", img.reshape(-1, 3).mean(0).round(), "clearings", round(float(cm.mean()), 3), "basalt", round(float(bm.mean()), 3))

# --- (16 December night) the minimap's and the low-detail map's ground (IoMr3Minimap), 400 x 400 (17 December: the map's
# new size), a cell a pixel:
# the same three grounds (netherrack red, basalt, bone gravel) in broad fields across the whole map (the tiled picture
# itself repeats every ten cells or so, a weave seen from that far), a little darker so the places' dots read
MW = 400
def mnoise(beta, seed, lo, hi):
    r = np.random.default_rng(seed)
    f = np.fft.fftfreq(MW) * MW
    fx, fy = np.meshgrid(f, f)
    k = np.sqrt(fx ** 2 + fy ** 2)
    k[0, 0] = 1
    amp = 1 / k ** beta
    amp[(k < lo) | (k > hi)] = 0
    n = np.real(np.fft.ifft2(amp * np.exp(1j * r.uniform(0, 2 * np.pi, (MW, MW)))))
    return ((n - n.mean()) / n.std()).astype(np.float32)
mr = mnoise(2.2, 41, 2, 40)
red = np.array([96, 34, 25], np.float32) + (np.array([140, 50, 34], np.float32) - np.array([96, 34, 25], np.float32)) * smooth(-1.5, 1.5, mr)[..., None]
# (the same wide, frayed edges as the picture's)
mf = 0.2 * mnoise(1.6, 45, 20, 120)
mb = smooth(0.1, 1.3, mnoise(2.6, 42, 4, 45) + mf)[..., None]
mg = (smooth(0.25, 1.5, mnoise(2.6, 43, 4, 45) + mf) * (1 - mb[..., 0]))[..., None]
grain = 1 + 0.08 * np.random.default_rng(44).normal(0, 1, (MW, MW, 1)).astype(np.float32)
mm = red * (1 - mb) + np.array([60, 40, 36], np.float32) * mb
mm = mm * (1 - mg) + np.array([92, 74, 64], np.float32) * mg
mm = np.clip(mm * grain * 0.85, 0, 255).astype(np.uint8)
cv2.imwrite(OUTDIR + "/minimap_ground.png", cv2.cvtColor(mm, cv2.COLOR_RGB2BGR))
print("minimap ground mean", mm.reshape(-1, 3).mean(0).round())
