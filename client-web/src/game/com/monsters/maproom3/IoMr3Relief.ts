import { ASObject, int } from "as3";
import { BitmapData, Graphics } from "flash/display";
import { Matrix, Rectangle } from "flash/geom";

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
    // (18 December, night, the user's "work on improving MR3 performance (fps + loading times...)": the wrapped
    // positions looked up from tables made once, not two remainders a pixel (most of the blur's time, the map opening))
    private static blur(f: Float32Array, w: int, h: int, r: int, passes: int): void {
        let tmp: Float32Array = new Float32Array(w * h);
        let inv: number = 1 / (2 * r + 1);
        let addX: Int32Array = new Int32Array(w);
        let subX: Int32Array = new Int32Array(w);
        for (let x: int = 0; x < w; x++) {
            addX[x] = (x + r + 1) % w;
            subX[x] = (((x - r) % w) + w) % w;
        }
        let addY: Int32Array = new Int32Array(h);
        let subY: Int32Array = new Int32Array(h);
        for (let y: int = 0; y < h; y++) {
            addY[y] = ((y + r + 1) % h) * w;
            subY[y] = ((((y - r) % h) + h) % h) * w;
        }
        for (let p: int = 0; p < passes; p++) {
            for (let y: int = 0; y < h; y++) {
                let row: int = y * w;
                let s: number = 0;
                for (let k: int = -r; k <= r; k++) {
                    s += f[row + (((k % w) + w) % w)];
                }
                for (let x: int = 0; x < w; x++) {
                    tmp[row + x] = s * inv;
                    s += f[row + addX[x]] - f[row + subX[x]];
                }
            }
            for (let x: int = 0; x < w; x++) {
                let s: number = 0;
                for (let k: int = -r; k <= r; k++) {
                    s += tmp[(((k % h) + h) % h) * w + x];
                }
                for (let y: int = 0; y < h; y++) {
                    f[y * w + x] = s * inv;
                    s += tmp[addY[y] + x] - tmp[subY[y] + x];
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
        // (17 December, the user's "Bone background should be low depth (near lava), and the higher depth should be the
        // black background looking stuff": the ground's own heights are in its picture now (background.jpg: the bone
        // gravel low, the black basalt high, the slopes between them shaded), so no rolling waves here: only the pools'
        // hollows and the walls' ridges)
        let f: Float32Array = new Float32Array(W * H);
        for (let k: int = 0; k < W * H; k++) {
            f[k] = dead[k];
        }
        IoMr3Relief.blur(f, W, H, P, 2);
        IoMr3Relief.s_w = W;
        IoMr3Relief.s_h = H;
        // shading: the slope towards the light (from the upper left: -x, -y), the height itself a little
        let bmd: BitmapData = new BitmapData(W, H, true, 0);
        // (17 December, admintester's #158, "mr3 takes too long to open up": the pixels set in one go at the end, not
        // one by one: most of the second the map took to open)
        let out: Uint32Array = new Uint32Array(W * H);
        // (18 December, night: the neighbours' positions without remainders: a row's up and down, a pixel's left and right)
        for (let y: int = 0; y < H; y++) {
            let row: int = y * W;
            let up: int = (y == 0 ? H - 1 : y - 1) * W;
            let dn: int = (y == H - 1 ? 0 : y + 1) * W;
            for (let x: int = 0; x < W; x++) {
                if (lava[row + x]) {
                    // (the lava has its own light: not shaded)
                    continue;
                }
                let xl: int = x == 0 ? W - 1 : x - 1;
                let xr: int = x == W - 1 ? 0 : x + 1;
                let gx: number = f[row + xl] - f[row + xr];
                let gy: number = f[up + x] - f[dn + x];
                // (rows are half as tall as columns are wide on screen: the slope down the screen counts double)
                let lit: number = (gx * 1.0 + gy * 2.0) * 5.0 + f[row + x] * 0.16;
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
                    out[y * W + x] = ((A << 24) | col) >>> 0;
                }
            }
        }
        bmd.setVector(new Rectangle(0, 0, W, H), out);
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
