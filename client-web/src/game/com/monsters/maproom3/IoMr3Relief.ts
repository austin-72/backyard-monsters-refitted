import { ASObject, int } from "as3";
import { BitmapData, Graphics } from "flash/display";
import { Matrix } from "flash/geom";

/**
 * Inferno-only (17 December, the user's: "Add depth for the different terrains like in MR2, but smooth depth"): Map
 * Room 3's ground given height, as Map Room 2's map has (its hexes stand at their terrain's height: lava low, sand,
 * land higher), but smooth: one height over the whole map, rolling ground, the lava pools in hollows, the spire walls on
 * ridges, with slopes between, shaded as if lit from the upper left (the game's light): slopes facing it lighter, those
 * facing away darker, the hollows a little darker and redder, the heights a little lighter.
 *
 * The heights come from the minimap's cells (code 8 a pool's, 9 a wall's, 5 a lake's: IoMr3Minimap.onData calls
 * setCodes) and a rolling ground of waves that fit the map a whole number of times (so it goes on round the map's sides
 * with no seam), all smoothed. The shading is one picture of the whole map, two pixels a cell, laid smoothly over the
 * ground under the places (MapRoom3Window's relief layer) and over the low-detail map (IoMr3Lod).
 */
export class IoMr3Relief extends ASObject {
    /** Pixels of the shading picture a cell, across and down. */
    public static readonly PX: int = 2;

    /** The shading picture (null until the minimap's cells have come). */
    public static bmd: BitmapData = null;
    /** Goes up each time the picture is made again. */
    public static version: int = 0;
    private static s_key: string = "";
    private static s_w: int = 0;
    private static s_h: int = 0;

    public $ctor(): void {
        super.$ctor();
    }

    /** Box blur that wraps round (the map is a torus), in place, `passes` times. */
    private static blur(f: Float32Array, w: int, h: int, r: int, passes: int): void {
        let tmp: Float32Array = new Float32Array(w * h);
        let n: number = 2 * r + 1;
        for (let p: int = 0; p < passes; p++) {
            for (let y: int = 0; y < h; y++) {
                let row: int = y * w;
                let s: number = 0;
                for (let k: int = -r; k <= r; k++) {
                    s += f[row + (((k % w) + w) % w)];
                }
                for (let x: int = 0; x < w; x++) {
                    tmp[row + x] = s / n;
                    s += f[row + ((x + r + 1) % w)] - f[row + (((x - r) % w + w) % w)];
                }
            }
            for (let x: int = 0; x < w; x++) {
                let s: number = 0;
                for (let k: int = -r; k <= r; k++) {
                    s += tmp[(((k % h) + h) % h) * w + x];
                }
                for (let y: int = 0; y < h; y++) {
                    f[y * w + x] = s / n;
                    s += tmp[((y + r + 1) % h) * w + x] - tmp[(((y - r) % h + h) % h) * w + x];
                }
            }
        }
    }

    /** The heights and the shading made from the map's cells' codes (the minimap's), when they changed. */
    public static setCodes(raw: string, w: int, h: int): void {
        let n: int = Math.min(raw.length, w * h) | 0;
        let pools: int = 0;
        let walls: int = 0;
        for (let i: int = 0; i < n; i++) {
            let c: int = raw.charCodeAt(i);
            if (c == 8) {
                pools++;
            } else if (c == 9) {
                walls++;
            }
        }
        let key: string = w + "x" + h + ":" + pools + ":" + walls;
        if (key == IoMr3Relief.s_key && IoMr3Relief.bmd) {
            return;
        }
        IoMr3Relief.s_key = key;
        let P: int = IoMr3Relief.PX;
        let W: int = w * P;
        let H: int = h * P;
        // the dead ground's heights: the pools' hollows, the walls' ridges (and the lakes, smaller hollows)
        let dead: Float32Array = new Float32Array(W * H);
        let lava: Uint8Array = new Uint8Array(W * H);
        for (let i: int = 0; i < n; i++) {
            let c: int = raw.charCodeAt(i);
            let v: number = c == 8 ? -1.6 : c == 9 ? 2.2 : c == 5 ? -0.7 : 0;
            if (v == 0) {
                continue;
            }
            let cx: int = (i % w) | 0;
            let cy: int = (i / w) | 0;
            for (let dy: int = 0; dy < P; dy++) {
                for (let dx: int = 0; dx < P; dx++) {
                    let k: int = (cy * P + dy) * W + cx * P + dx;
                    dead[k] = v;
                    if (c == 8 || c == 5) {
                        lava[k] = 1;
                    }
                }
            }
        }
        // (the slopes up to a ridge and down to a hollow: a few cells wide)
        IoMr3Relief.blur(dead, W, H, 3 * P, 3);
        // the rolling ground: waves fitting the map a whole number of times each way (no seam where its sides meet)
        let f: Float32Array = new Float32Array(W * H);
        const waves: any[] = [[3, 2, 0.5, 1.3], [5, -3, 0.35, 0.4], [2, 7, 0.3, 2.1], [8, 5, 0.2, 5.2], [11, -9, 0.12, 0.9], [-6, 13, 0.1, 3.7]];
        for (let y: int = 0; y < H; y++) {
            for (let x: int = 0; x < W; x++) {
                let u: number = (x / W) * Math.PI * 2;
                let v: number = (y / H) * Math.PI * 2;
                let s: number = 0;
                for (let wv of waves) {
                    s += wv[2] * Math.sin(wv[0] * u + wv[1] * v + wv[3]);
                }
                f[y * W + x] = s + dead[y * W + x];
            }
        }
        IoMr3Relief.blur(f, W, H, P, 2);
        IoMr3Relief.s_w = W;
        IoMr3Relief.s_h = H;
        // shading: the slope towards the light (from the upper left: -x, -y), the height itself a little
        let bmd: BitmapData = new BitmapData(W, H, true, 0);
        bmd.lock();
        let at = (x: int, y: int): number => f[(((y % H) + H) % H) * W + (((x % W) + W) % W)];
        for (let y: int = 0; y < H; y++) {
            for (let x: int = 0; x < W; x++) {
                if (lava[y * W + x]) {
                    // (the lava has its own light: not shaded)
                    continue;
                }
                let gx: number = at(x - 1, y) - at(x + 1, y);
                let gy: number = at(x, y - 1) - at(x, y + 1);
                // (rows are half as tall as columns are wide on screen: the slope down the screen counts double)
                let lit: number = (gx * 1.0 + gy * 2.0) * 5.0 + at(x, y) * 0.16;
                lit = Math.max(-1, Math.min(1, lit));
                let a: number;
                let col: number;
                if (lit >= 0) {
                    a = Math.min(0.3, lit * 0.4);
                    col = 0xFFC890;
                } else {
                    a = Math.min(0.62, -lit * 0.7);
                    col = 0x1A0603;
                }
                let A: int = Math.round(a * 255) | 0;
                if (A > 0) {
                    bmd.setPixel32(x, y, ((A << 24) | col) >>> 0);
                }
            }
        }
        bmd.unlock();
        if (IoMr3Relief.bmd) {
            IoMr3Relief.bmd.dispose();
        }
        IoMr3Relief.bmd = bmd;
        IoMr3Relief.version++;
    }

    /**
     * The shading over a part of the map: g filled over the rectangle (x, y, w, h) of the map's own pixels (zoom 1: 104
     * a column, 50 a row), repeated round the map's sides. `scale`: the map's pixels' size where it is drawn (the
     * low-detail map draws a cell a pixel or so: px per cell / 104 across).
     */
    public static fill(g: Graphics, x: number, y: number, w: number, h: number, sx: number = 1, sy: number = 1, ox: number = 0, oy: number = 0): void {
        if (!IoMr3Relief.bmd) {
            return;
        }
        let P: int = IoMr3Relief.PX;
        let m: Matrix = new Matrix();
        // (a pixel of the picture is half a cell: its middle on the cell's half)
        m.scale((104 / P) * sx, (50 / P) * sy);
        m.translate(ox + (104 / P) * 0.5 * sx, oy + (34 - 50 / P * 0.5) * sy);
        g.beginBitmapFill(IoMr3Relief.bmd, m, true, true);
        g.drawRect(x, y, w, h);
        g.endFill();
    }
}
