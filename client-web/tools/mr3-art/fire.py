"""Map Room 3's fires (17 December, the user's: "Allow some things to either be on fire or just random fires here and there
in mr3, animated and realistic"): looping sprite sheets of flames, made from noise as a fire moves, not drawn by hand.

Each sheet is FRAMES frames side by side. A frame: flames rising from a base, their shape a teardrop envelope eaten by
turbulent noise that moves upward, coloured by temperature (white-yellow at the hot core, orange, deep red, then smoke),
with a few sparks rising and a faint glow and scorch at the base. The noise is periodic in time (an FFT-filtered random
field, wrapping in every direction), so the last frame runs into the first with no jump.

  fire_ground.png   a fire on open ground (a scorched spot, embers round it)          46 x 54 a frame
  fire_prop.png     flames to sit on a burning prop (bones, a boulder): no ground      44 x 52
  fire_big.png      a wrecked place burning: wider, two or three tongues, smoke        70 x 74
  and the variations of each (FIRES below): fire_ground_low/_tall/_spread, fire_prop_tall/_low, fire_big_tall/_wide

   python3 fire.py [OUT]     (OUT: worldmap/inferno layout, default $MR3_ART_OUT or /tmp/mr3-art; writes OUT/fx/)
Needs numpy, Pillow, opencv-python."""
import os, sys, math
import numpy as np
import cv2
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("MR3_ART_OUT", "/tmp/mr3-art")
FRAMES = 16
SS = 3  # made at 3x, then scaled down


def periodic_field(shape, beta, seed):
    """A random field that wraps in every direction: white noise filtered to a 1/f^beta spectrum."""
    rng = np.random.default_rng(seed)
    w = rng.standard_normal(shape)
    F = np.fft.fftn(w)
    freqs = np.meshgrid(*[np.fft.fftfreq(n) * n for n in shape], indexing="ij")
    k = np.sqrt(sum(f * f for f in freqs))
    k[(0,) * len(shape)] = 1
    F *= 1.0 / k ** beta
    f = np.real(np.fft.ifftn(F))
    f -= f.mean()
    return f / (f.std() + 1e-9)


def blackbody(t):
    """Temperature 0..1 to a fire's colour (premultiplied-ish ramp): smoke-dark red, red, orange, yellow, white."""
    stops = [(0.0, (60, 8, 2)), (0.25, (150, 22, 4)), (0.45, (225, 70, 10)), (0.65, (255, 140, 30)),
             (0.82, (255, 205, 90)), (1.0, (255, 250, 220))]
    t = np.clip(t, 0, 1)
    out = np.zeros(t.shape + (3,), np.float32)
    for (a, ca), (b, cb) in zip(stops, stops[1:]):
        m = (t >= a) & (t <= b)
        u = ((t - a) / (b - a))[m][:, None]
        out[m] = np.array(ca) * (1 - u) + np.array(cb) * u
    return out


def make(name, W, H, seed, tongues, height, width, ground, smoke, sparks):
    w, h = W * SS, H * SS
    # the noise volume: (time, y, x), the y period a whole number of the frame's heights so the rise loops
    T = FRAMES
    ny, nx = 96, 48
    vol = periodic_field((T, ny, nx), 1.15, seed)
    vol2 = periodic_field((T, ny // 2, nx // 2), 0.9, seed + 1)
    ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
    # flame space: u across (-1..1 at the base's width), v up (0 at the base, 1 at the flames' top)
    base_y = h * (0.86 if ground else 0.95)
    v = (base_y - ys) / (h * height)
    u = (xs - w / 2) / (w * width / 2)
    frames = []
    rng = np.random.default_rng(seed + 9)
    spark_seeds = [(rng.uniform(-0.6, 0.6), rng.uniform(0, 1), rng.uniform(0.6, 1.3), rng.uniform(-0.25, 0.25)) for _ in range(sparks)]
    for f in range(T):
        # sample the field moving up: at frame f the flame has risen f/T of the noise's period (it loops)
        def sample(field, scale_x, scale_y, rise, wobble=0.0):
            tn, fny, fnx = field.shape
            fx = ((u * scale_x + wobble) % 1.0) * fnx
            fy = ((-v * scale_y + rise * f / T) % 1.0) * fny
            # bilinear, wrapping
            x0 = np.floor(fx).astype(int) % fnx; y0 = np.floor(fy).astype(int) % fny
            x1 = (x0 + 1) % fnx; y1 = (y0 + 1) % fny
            ax = fx - np.floor(fx); ay = fy - np.floor(fy)
            sl = field[f]
            return (sl[y0, x0] * (1 - ax) * (1 - ay) + sl[y0, x1] * ax * (1 - ay) + sl[y1, x0] * (1 - ax) * ay + sl[y1, x1] * ax * ay)
        n1 = sample(vol, 0.35, 0.55, 1.0)
        n2 = sample(vol2, 0.7, 1.1, 2.0)
        turb = 0.65 * n1 + 0.35 * n2
        # the flames lean and lick: the across position warped by noise, more higher up
        uw = u + 0.22 * np.clip(v, 0, 1.2) * sample(vol, 0.18, 0.3, 1.0, 0.37)
        # tongues: a few columns, each a teardrop
        dens = np.zeros_like(u)
        for (cx, hk, wk) in tongues:
            vv = v / hk
            env_w = wk * np.clip(1.0 - vv, 0, 1) ** 1.25 * (0.45 + 0.55 * np.clip(vv * 4.0, 0, 1))
            d = np.abs(uw - cx) / np.maximum(env_w, 1e-3)
            col = np.clip(1.0 - d * d, 0, 1) ** 1.2 * np.clip(1.0 - vv, 0, 1) ** 0.45 * np.clip((vv + 0.06) * 8, 0, 1)
            dens = np.maximum(dens, col)
        # eaten by the turbulence, more towards the tips: flames break into licks and wisps
        heat = dens * (0.82 + 0.42 * turb) - 0.32 * np.clip(v, 0, 1) ** 1.3
        heat = np.clip(heat * 1.4, 0, 1)
        # a hot core low down
        core = np.exp(-((uw / 0.35) ** 2) - ((v - 0.12) / 0.22) ** 2)
        temp = np.clip(heat * (0.55 + 0.38 * core) + 0.06 * core * dens, 0, 1)
        rgb = blackbody(temp)
        alpha = np.clip(heat * 1.9, 0, 1) ** 1.1
        # smoke above the flames: grey-brown, thin, rising
        if smoke > 0:
            sm = np.clip((v - 0.55) * 1.6, 0, 1) * np.clip(1.4 - v, 0, 1) * np.exp(-(uw / 0.7) ** 2)
            sm = sm * np.clip(0.5 + 0.8 * sample(vol2, 0.5, 0.8, 1.0, 0.61), 0, 1) * smoke
            sa = np.clip(sm, 0, 0.55) * (1 - alpha)
            rgb = rgb * (alpha[..., None] / np.maximum(alpha + sa, 1e-4)[..., None]) + np.array((48, 38, 34), np.float32) * (sa / np.maximum(alpha + sa, 1e-4))[..., None]
            alpha = alpha + sa
        # sparks: small bright points rising and drifting, each looping
        sp = np.zeros_like(u)
        for (sx, ph, spd, drift) in spark_seeds:
            t = (ph + spd * f / T) % 1.0
            py = base_y - t * h * height * 1.25
            px = w / 2 + (sx + drift * t + 0.05 * math.sin(6.28 * (t * 2 + ph))) * w * width / 2
            r = 0.75 * SS
            life = math.sin(math.pi * t) ** 0.7
            sp = np.maximum(sp, life * np.exp(-(((xs - px) ** 2 + (ys - py) ** 2) / (r * r))))
        rgb = rgb * (1 - sp[..., None]) + np.array((255, 190, 90), np.float32) * sp[..., None]
        alpha = np.maximum(alpha, sp * 0.95)
        img = np.dstack([rgb, alpha[..., None] * 255]).astype(np.float32)
        # the ground under it: a soft orange glow and a dark scorch, under the flames
        if ground:
            gy = (ys - base_y) / (h * 0.09); gx = (xs - w / 2) / (w * width * 0.62)
            gd = gx * gx + gy * gy
            scorch = np.clip(1.15 - gd, 0, 1) ** 1.4 * 0.6
            glow = np.exp(-gd * 0.55) * 0.42 * (0.92 + 0.08 * math.sin(6.283 * f / T))
            under = np.zeros_like(img)
            under[..., 0] = 255 * glow / np.maximum(glow + scorch, 1e-4) + 30 * scorch / np.maximum(glow + scorch, 1e-4)
            under[..., 1] = 110 * glow / np.maximum(glow + scorch, 1e-4) + 14 * scorch / np.maximum(glow + scorch, 1e-4)
            under[..., 2] = 30 * glow / np.maximum(glow + scorch, 1e-4) + 8 * scorch / np.maximum(glow + scorch, 1e-4)
            under[..., 3] = np.clip(glow + scorch, 0, 0.8) * 255
            a1 = img[..., 3:4] / 255; a0 = under[..., 3:4] / 255
            ao = a1 + a0 * (1 - a1)
            img[..., :3] = (img[..., :3] * a1 + under[..., :3] * a0 * (1 - a1)) / np.maximum(ao, 1e-4)
            img[..., 3:4] = ao * 255
        img = np.clip(img, 0, 255).astype(np.uint8)
        small = cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA)
        frames.append(small)
    sheet = np.concatenate(frames, axis=1)
    os.makedirs(os.path.join(OUT, "fx"), exist_ok=True)
    Image.fromarray(sheet, "RGBA").save(os.path.join(OUT, "fx", name + ".png"))
    return frames


# (17 December, near midnight, the user's "Make several variations of the fire in size and shape": each kind has a few
# sheets of its own shape, the first the original; MapRoom3AssetCache.IO_FIRES lists them with their frame sizes, and the
# game picks one for each fire by its cell, at a size and a side of its own)
#   name, W, H, seed, tongues [(across, height, width)], height, width, ground, smoke, sparks
FIRES = [
    # 0: a fire on open ground
    ("fire_ground", 46, 54, 11, [(0.0, 1.0, 0.55), (-0.38, 0.66, 0.36), (0.36, 0.58, 0.34), (0.15, 0.8, 0.3)], 0.8, 0.6, True, 0.5, 6),
    ("fire_ground_low", 54, 40, 41, [(-0.1, 0.8, 0.42), (-0.5, 0.55, 0.3), (0.42, 0.7, 0.32), (0.18, 1.0, 0.3), (0.7, 0.45, 0.22), (0.0, 0.38, 0.95)], 0.66, 0.82, True, 0.3, 4),
    ("fire_ground_tall", 40, 66, 53, [(0.0, 1.0, 0.66), (-0.34, 0.62, 0.4), (0.3, 0.74, 0.38)], 0.86, 0.6, True, 0.75, 7),
    ("fire_ground_spread", 66, 46, 67, [(-0.62, 0.7, 0.26), (-0.2, 1.0, 0.32), (0.26, 0.82, 0.3), (0.64, 0.58, 0.24), (0.02, 0.5, 0.24), (0.0, 0.34, 1.0)], 0.74, 0.9, True, 0.45, 7),
    # 1: flames on a burning prop
    ("fire_prop", 44, 52, 23, [(0.0, 1.0, 0.5), (-0.42, 0.7, 0.34), (0.34, 0.78, 0.36), (-0.15, 0.55, 0.3)], 0.86, 0.66, False, 0.6, 5),
    ("fire_prop_tall", 40, 64, 79, [(0.05, 1.0, 0.64), (-0.36, 0.7, 0.4), (0.32, 0.6, 0.36)], 0.9, 0.66, False, 0.7, 6),
    ("fire_prop_low", 52, 40, 83, [(-0.35, 0.85, 0.34), (0.1, 1.0, 0.36), (0.5, 0.66, 0.3), (-0.65, 0.5, 0.22), (0.0, 0.4, 0.95)], 0.8, 0.82, False, 0.35, 4),
    # 2: a wrecked place burning
    ("fire_big", 70, 74, 37, [(0.0, 1.0, 0.45), (-0.45, 0.8, 0.36), (0.48, 0.72, 0.34), (0.2, 0.62, 0.3), (-0.22, 0.9, 0.3)], 0.84, 0.8, True, 0.9, 9),
    ("fire_big_tall", 62, 92, 97, [(0.0, 1.0, 0.55), (-0.38, 0.7, 0.36), (0.36, 0.78, 0.34), (-0.12, 0.55, 0.3)], 0.86, 0.66, True, 1.0, 10),
    ("fire_big_wide", 92, 66, 101, [(-0.62, 0.72, 0.28), (-0.25, 1.0, 0.34), (0.15, 0.86, 0.32), (0.55, 0.95, 0.3), (0.82, 0.5, 0.18), (-0.85, 0.45, 0.16), (0.0, 0.36, 1.0)], 0.8, 0.9, True, 0.8, 11),
]

if __name__ == "__main__":
    for spec in FIRES:
        make(*spec)
    print("ok")
