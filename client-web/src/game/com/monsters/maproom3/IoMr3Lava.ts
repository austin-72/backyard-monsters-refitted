import { ASObject, int, uint } from "as3";
import { Bitmap, BitmapData, Graphics, Shape, Sprite } from "flash/display";
import { Matrix, Rectangle } from "flash/geom";
import { player as flashPlayer } from "flash/display/core";
import { GLOBAL, IoMr3Wrap, MapRoom3AssetCache, MapRoom3TileSetManager } from "@game";

/**
 * Inferno-only (17 December, the user's: "make larger pools of lava ... There should be some small section of map that
 * are basically nothing as they use the wall things or they are large lava pools ... The large clusters of lava and walls
 * should feel natural"): Map Room 3's large lava pools, drawn as one smooth pool each over its cells (the server's
 * generateCells marks them, POOL_ALT; their cells draw nothing themselves, MapRoom3CellGraphic).
 *
 * Which cells are pools comes with the minimap (code 8: IoMr3Minimap.onData calls setCodes). A pool's outline is a soft
 * blob round each of its cells added up (metaballs) and traced where the sum is over a level (marching squares), so it
 * runs round the cells in curves, not in hexes. It is filled with the lava (worldmap/inferno/lava_pool.jpg, rendered in
 * Blender with the lava lakes' own lava so it repeats with no seam: tools/mr3-art/blender/lava_tile.py), with a glow on
 * the ground round it and a dark basalt shore, and the scenery's rock spires, boulders and obsidian (the tiles) set
 * along the shore here and there, so it stands up off the ground as the lakes' rims do. Only the pools near the view are
 * drawn, at each copy of the map the view shows (the map wraps round: IoMr3Wrap).
 */
export class IoMr3Lava extends ASObject {
    public static readonly TEX: string = "worldmap/inferno/lava_pool.jpg";
    /** The bone gravel of the pools' low shores (tools/mr3-art/ground.py). */
    public static readonly SHORE_TEX: string = "worldmap/inferno/bone_shore.jpg";

    /** The pools: { c: [ux, uy] cells (unwrapped round the first), b: [x0, y0, x1, y1] px, r: rings (null: not traced yet) }. */
    private static s_pools: any[] = [];
    private static s_key: string = "";

    /** The cell pitch (MapRoom3CellGraphic): 104 a column, 50 a row, odd rows half a column right; a cell 68 tall. */
    private static readonly CW: number = 104;
    private static readonly RH: number = 50;

    public $ctor(): void {
        super.$ctor();
    }

    /** The map's cells' codes (the minimap's: a byte a cell, row by row): the pools found again when they changed. */
    /** The pools found anew from the minimap's codes; false if they are the same as before (nothing done). */
    public static setCodes(raw: string, w: int, h: int): boolean {
        let cells: int[] = [];
        let n: int = Math.min(raw.length, w * h) | 0;
        for (let i: int = 0; i < n; i++) {
            if (raw.charCodeAt(i) == 8) {
                cells.push(i);
            }
        }
        let key: string = w + "x" + h + ":" + cells.length + ":" + (cells.length ? cells[0] + "," + cells[cells.length - 1] + "," + cells[cells.length >> 1] : "");
        if (key == IoMr3Lava.s_key) {
            return false;
        }
        IoMr3Lava.s_key = key;
        // (the pictures kept from the last opening are of the old pools)
        IoMr3Lava.dropParked();
        // (18 December, night: flags in typed arrays, not Sets of 40,000 numbers: a fifth of the map opening's lava work)
        let set: Uint8Array = new Uint8Array(w * h);
        for (let c of cells) {
            set[c] = 1;
        }
        let seen: Uint8Array = new Uint8Array(w * h);
        let aseen: Int32Array = new Int32Array(w * h);
        let NS_ODD: any[] = [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]];
        let NS_EVEN: any[] = [[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]];
        let pools: any[] = [];
        for (let start of cells) {
            if (seen[start]) {
                continue;
            }
            seen[start] = 1;
            let sx: int = (start % w) | 0;
            let sy: int = (start / w) | 0;
            let list: any[] = [[sx, sy]];
            let stack: any[] = [[sx, sy]];
            while (stack.length) {
                let p: any[] = stack.pop();
                let ux: int = p[0];
                let uy: int = p[1];
                let odd: boolean = (uy & 1) == 1;
                // (odd rows shifted right: the server's getHexNeighborOffsets)
                let ns: any[] = odd ? NS_ODD : NS_EVEN;
                for (let d of ns) {
                    let nx: int = (ux + d[0]) | 0;
                    let ny: int = (uy + d[1]) | 0;
                    let k: int = ((((ny % h) + h) % h) * w + (((nx % w) + w) % w)) | 0;
                    if (set[k] && !seen[k]) {
                        seen[k] = 1;
                        list.push([nx, ny]);
                        stack.push([nx, ny]);
                    }
                }
            }
            // (the cells round it that are not the pool's: the outline kept off them, 17 December, the user's "floating"
            // and "sticking out over lava" reports: the scenery and the places on them stood on the pool's cliff)
            let around: any[] = [];
            let stamp: int = (pools.length + 1) | 0;
            for (let c of list) {
                let odd: boolean = (c[1] & 1) == 1;
                let ns: any[] = odd ? NS_ODD : NS_EVEN;
                for (let d of ns) {
                    let nx: int = (c[0] + d[0]) | 0;
                    let ny: int = (c[1] + d[1]) | 0;
                    let k: int = ((((ny % h) + h) % h) * w + (((nx % w) + w) % w)) | 0;
                    if (!set[k] && aseen[k] != stamp) {
                        aseen[k] = stamp;
                        around.push([nx, ny]);
                    }
                }
            }
            let x0: number = Infinity;
            let y0: number = Infinity;
            let x1: number = -Infinity;
            let y1: number = -Infinity;
            for (let c of list) {
                let m: any[] = IoMr3Lava.mid(c[0], c[1]);
                x0 = Math.min(x0, m[0]);
                y0 = Math.min(y0, m[1]);
                x1 = Math.max(x1, m[0]);
                y1 = Math.max(y1, m[1]);
            }
            pools.push({ "c": list, "a": around, "b": [x0 - 200, y0 - 200, x1 + 200, y1 + 200], "r": null, "s": null, "id": pools.length });
        }
        IoMr3Lava.s_pools = pools;
        return true;
    }

    /** A cell's middle in the map's pixels at zoom 1. */
    private static mid(x: int, y: int): any[] {
        return [x * IoMr3Lava.CW + ((y & 1) != 0 ? IoMr3Lava.CW * 0.5 : 0) + IoMr3Lava.CW * 0.5, y * IoMr3Lava.RH + 34];
    }

    /**
     * Outlines of a pool: metaballs (SX, SY px) over its cells, less `push` of a ball over each cell round it, traced at
     * each of `levels` and thinned: one list of rings a level.
     */
    private static trace(pool: any, SX: number, SY: number, push: number, levels: number[]): any[] {
        // (broad blobs, so the outline runs in curves past the rows of cells, not in their hexes' steps)
        const G: number = 8;
        let mids: any[] = pool.c.map((c: any[]): any[] => IoMr3Lava.mid(c[0], c[1]));
        let negs: any[] = push > 0 ? pool.a.map((c: any[]): any[] => IoMr3Lava.mid(c[0], c[1])) : [];
        let x0: number = Infinity;
        let y0: number = Infinity;
        let x1: number = -Infinity;
        let y1: number = -Infinity;
        for (let m of mids) {
            x0 = Math.min(x0, m[0]);
            y0 = Math.min(y0, m[1]);
            x1 = Math.max(x1, m[0]);
            y1 = Math.max(y1, m[1]);
        }
        x0 = Math.floor((x0 - 3 * SX) / G) * G;
        y0 = Math.floor((y0 - 3 * SY) / G) * G;
        x1 = Math.ceil((x1 + 3 * SX) / G) * G;
        y1 = Math.ceil((y1 + 3 * SY) / G) * G;
        let gw: int = ((x1 - x0) / G + 1) | 0;
        let gh: int = ((y1 - y0) / G + 1) | 0;
        let f: Float32Array = new Float32Array(gw * gh);
        let rx: int = Math.ceil((3 * SX) / G) | 0;
        let ry: int = Math.ceil((3 * SY) / G) | 0;
        // (18 December, night: exp(-(dx^2 + dy^2)) is exp(-dx^2) times exp(-dy^2): a row's and a column's worked out once
        // a blob, not one exp a grid point (most of tracing a pool, the map opening))
        let ex: Float64Array = new Float64Array(2 * rx + 1);
        let add = (m: any[], wgt: number): void => {
            let cx: int = Math.round((m[0] - x0) / G) | 0;
            let cy: int = Math.round((m[1] - y0) / G) | 0;
            let i0: int = Math.max(0, cx - rx) | 0;
            let i1: int = Math.min(gw - 1, cx + rx) | 0;
            for (let i: int = i0; i <= i1; i++) {
                let dx: number = (x0 + i * G - m[0]) / SX;
                ex[i - i0] = Math.exp(-dx * dx);
            }
            for (let j: int = Math.max(0, cy - ry) | 0; j <= Math.min(gh - 1, cy + ry); j++) {
                let dy: number = (y0 + j * G - m[1]) / SY;
                let ey: number = wgt * Math.exp(-dy * dy);
                let at: int = j * gw + i0;
                let len: int = i1 - i0;
                for (let k: int = 0; k <= len; k++) {
                    f[at + k] += ey * ex[k];
                }
            }
        };
        for (let m of mids) {
            add(m, 1);
        }
        for (let m of negs) {
            add(m, -push);
        }
        let out: any[] = [];
        for (let level of levels) {
            let rings: any[] = [];
            for (let ring of IoMr3Lava.marching(f, gw, gh, level)) {
                let pts: any[] = IoMr3Lava.simplify(ring.map((p: any[]): any[] => [x0 + p[0] * G, y0 + p[1] * G]), 2.0);
                if (pts.length >= 4) {
                    rings.push(pts);
                }
            }
            out.push(rings);
        }
        return out;
    }

    /** Marching squares: the closed outlines where f crosses `level` (grid units), the inside on their left. */
    private static marching(f: Float32Array, w: int, h: int, level: number): any[] {
        // (22 December: an edge's key a number, not a text, and the corners looked up once a square: this was a third of a
        // pool's outline. The same outlines, their points in the same order)
        let v = (i: int, j: int): number => (i < 0 || j < 0 || i >= w || j >= h ? 0 : f[j * w + i]);
        let lerp = (a: number, b: number): number => (level - a) / (b - a);
        let next: Map<int, int> = new Map();
        let pts: Map<int, any[]> = new Map();
        let row: int = (w + 3) * 2;
        let edgePt = (i: int, j: int, side: int): int => {
            let key: int;
            let p: any[];
            if (side == 0) {
                key = (j + 2) * row + (i + 2) * 2;
                p = [i + lerp(v(i, j), v(i + 1, j)), j];
            } else if (side == 2) {
                key = (j + 3) * row + (i + 2) * 2;
                p = [i + lerp(v(i, j + 1), v(i + 1, j + 1)), j + 1];
            } else if (side == 3) {
                key = (j + 2) * row + (i + 2) * 2 + 1;
                p = [i, j + lerp(v(i, j), v(i, j + 1))];
            } else {
                key = (j + 2) * row + (i + 3) * 2 + 1;
                p = [i + 1, j + lerp(v(i + 1, j), v(i + 1, j + 1))];
            }
            pts.set(key, p);
            return key;
        };
        let table: any = { 1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[1, 0]], 5: [[3, 0], [1, 2]], 6: [[2, 0]], 7: [[3, 0]], 8: [[0, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[0, 1]], 12: [[1, 3]], 13: [[1, 2]], 14: [[2, 3]] };
        for (let j: int = -1; j < h; j++) {
            let l0: boolean = v(-1, j) > level;
            let l1: boolean = v(-1, j + 1) > level;
            for (let i: int = -1; i < w; i++) {
                let r0: boolean = v(i + 1, j) > level;
                let r1: boolean = v(i + 1, j + 1) > level;
                let c: int = (l0 ? 8 : 0) | (r0 ? 4 : 0) | (r1 ? 2 : 0) | (l1 ? 1 : 0);
                l0 = r0;
                l1 = r1;
                if (c == 0 || c == 15) {
                    continue;
                }
                let segs: any[] = table[c];
                if (!segs) {
                    continue;
                }
                for (let s of segs) {
                    next.set(edgePt(i, j, s[0]), edgePt(i, j, s[1]));
                }
            }
        }
        let rings: any[] = [];
        let used: Set<int> = new Set();
        for (let start of next.keys()) {
            if (used.has(start)) {
                continue;
            }
            let ring: any[] = [];
            let k: int = start;
            while (k && !used.has(k)) {
                used.add(k);
                ring.push(pts.get(k));
                k = next.get(k);
            }
            if (ring.length >= 4) {
                rings.push(ring);
            }
        }
        return rings;
    }

    /** Douglas-Peucker on a closed ring. */
    private static simplify(ring: any[], tol: number): any[] {
        let n: int = ring.length | 0;
        if (n < 8) {
            return ring;
        }
        let keep: boolean[] = new Array(n + 1).fill(false);
        let at = (i: int): any[] => ring[i % n];
        let dp = (a: int, b: int): void => {
            let pa: any[] = at(a);
            let pb: any[] = at(b);
            let L: number = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
            let best: number = -1;
            let bi: int = -1;
            for (let i: int = (a + 1) | 0; i < b; i++) {
                let p: any[] = at(i);
                let d: number = L > 0 ? Math.abs((pb[0] - pa[0]) * (pa[1] - p[1]) - (pa[0] - p[0]) * (pb[1] - pa[1])) / L : Math.hypot(p[0] - pa[0], p[1] - pa[1]);
                if (d > best) {
                    best = d;
                    bi = i;
                }
            }
            if (best > tol && bi > a) {
                keep[bi] = true;
                dp(a, bi);
                dp(bi, b);
            }
        };
        let far: int = 1;
        for (let i: int = 1; i < n; i++) {
            if (Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]) > Math.hypot(ring[far][0] - ring[0][0], ring[far][1] - ring[0][1])) {
                far = i;
            }
        }
        keep[0] = keep[far] = true;
        dp(0, far);
        dp(far, n);
        return ring.filter((_p: any, i: int): boolean => keep[i]);
    }

    private static path(g: Graphics, rings: any[]): void {
        for (let r of rings) {
            let pts: number[] = [];
            for (let i: int = 0; i < r.length; i++) {
                pts.push(r[i][0], r[i][1]);
            }
            pts.push(r[0][0], r[0][1]);
            g.ioPoly(pts);
        }
    }

    /** A small hash of a point (the same scenery every time). */
    private static hash(a: number, b: number): int {
        let h: int = (Math.imul((a | 0) ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul((b | 0) + 0x632BE5AB, 0xC2B2AE35)) | 0;
        h ^= h >>> 15;
        h = Math.imul(h, 0x2C1B3C6D);
        h ^= h >>> 12;
        return h & 0x7FFFFFFF;
    }

    /** Smooth noise along the shores (a value a few hundred px apart, eased between): 0..1. */
    private static shoreNoise(x: number, y: number): number {
        const S: number = 420;
        let gx: number = x / S;
        let gy: number = y / (S * 0.6);
        let x0: number = Math.floor(gx);
        let y0: number = Math.floor(gy);
        let fx: number = gx - x0;
        let fy: number = gy - y0;
        fx = fx * fx * (3 - 2 * fx);
        fy = fy * fy * (3 - 2 * fy);
        // (22 December: each of the four corners asked for once, not twice for two of them)
        let i0: number = x0 * 7919 + 13;
        let i1: number = (x0 + 1) * 7919 + 13;
        let j0: number = y0 * 104729 + 7;
        let j1: number = (y0 + 1) * 104729 + 7;
        let v00: number = (IoMr3Lava.hash(i0, j0) % 1000) / 1000;
        let v01: number = (IoMr3Lava.hash(i0, j1) % 1000) / 1000;
        let a: number = v00 + ((IoMr3Lava.hash(i1, j0) % 1000) / 1000 - v00) * fx;
        let b: number = v01 + ((IoMr3Lava.hash(i1, j1) % 1000) / 1000 - v01) * fx;
        return a + (b - a) * fy;
    }

    /**
     * A ring made natural: points every 7 px along it, each moved in or out by a broken noise (a few px), so the shore
     * isn't the smooth curve the blobs make. Same for the same ring every time.
     */
    private static roughen(r: any[]): any[] {
        let out: any[] = [];
        let n: int = r.length;
        for (let i: int = 0; i < n; i++) {
            let a: any[] = r[i];
            let b: any[] = r[(i + 1) % n];
            let len: number = Math.hypot(b[0] - a[0], b[1] - a[1]);
            let steps: int = Math.max(1, Math.ceil(len / 7)) | 0;
            for (let k: int = 0; k < steps; k++) {
                let t: number = k / steps;
                out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
            }
        }
        let m: int = out.length;
        let moved: any[] = [];
        for (let i: int = 0; i < m; i++) {
            let p: any[] = out[i];
            let q0: any[] = out[(i - 1 + m) % m];
            let q1: any[] = out[(i + 1) % m];
            let dx: number = q1[0] - q0[0];
            let dy: number = q1[1] - q0[1];
            let len: number = Math.max(0.001, Math.hypot(dx, dy));
            // (three sizes of bump: broad bays and points, then rough, then grit)
            let d: number = (IoMr3Lava.shoreNoise(p[0] * 2.2, p[1] * 2.2) - 0.5) * 16 + (IoMr3Lava.shoreNoise(p[0] * 7 + 50, p[1] * 7) - 0.5) * 7 + ((IoMr3Lava.hash(p[0], p[1]) % 100) / 100 - 0.5) * 2.2;
            moved.push([p[0] + (dy / len) * d, p[1] - (dx / len) * d * 0.6]);
        }
        return moved;
    }

    /**
     * The runs of a ring where `on` holds (as [from, to] point indices, `to` past the end, round the ring's end too).
     */
    private static runs(n: int, on: (i: int) => boolean): any[] {
        let out: any[] = [];
        let start: int = -1;
        for (let i: int = 0; i < n; i++) {
            if (!on(i)) {
                start = i;
                break;
            }
        }
        if (start < 0) {
            return [[0, n, true]];
        }
        let i: int = (start + 1) % n;
        let count: int = 0;
        while (count < n) {
            if (on(i)) {
                let from: int = i;
                let len: int = 0;
                while (len < n && on((from + len) % n)) {
                    len++;
                }
                out.push([from, from + len, false]);
                count += len;
                i = (from + len) % n;
            } else {
                i = (i + 1) % n;
                count++;
            }
        }
        return out;
    }

    /**
     * One filled band along a run of a ring, between offset `a(i)` and `b(i)` from each point (px along `dir(i)`, a
     * unit vector [x, y], y squashed by `sy`): one shape, so no seams.
     */
    private static band(g: Graphics, r: any[], run: any[], a: (i: int) => number, b: (i: int) => number, dir: (i: int) => any[], sy: number): void {
        // (22 December: its points as one command (Graphics.ioPoly), not an object and a call a point: a third of a pool's
        // drawing was making them and clearing them away)
        let pts: number[] = IoMr3Lava.bandPts(r, run, a, b, dir, sy);
        if (pts) {
            g.ioPoly(pts);
        }
    }

    /** band's outline: [x, y, x, y, ...], its first point again at its end; null for less than three. */
    private static bandPts(r: any[], run: any[], a: (i: int) => number, b: (i: int) => number, dir: (i: int) => any[], sy: number): number[] {
        let n: int = r.length;
        let pts: number[] = [];
        for (let k: int = run[0]; k < run[1]; k++) {
            let i: int = k % n;
            let d: any[] = dir(i);
            let o: number = a(i);
            pts.push(r[i][0] + d[0] * o, r[i][1] + d[1] * o * sy);
        }
        if (run[2]) {
            pts.push(pts[0], pts[1]);
        }
        for (let k: int = run[1] - 1; k >= run[0]; k--) {
            let i: int = k % n;
            let d: any[] = dir(i);
            let o: number = b(i);
            pts.push(r[i][0] + d[0] * o, r[i][1] + d[1] * o * sy);
        }
        if (pts.length < 6) {
            return null;
        }
        pts.push(pts[0], pts[1]);
        return pts;
    }

    /**
     * As band, straight down (the cliffs' faces), in pieces along which the shore runs one way across (so a piece
     * never folds over itself, which an even-odd fill would leave as a hole), each its own fill (`fill` starts it).
     */
    private static drop(g: Graphics, r: any[], run: any[], a: (i: int) => number, b: (i: int) => number, ...fills: (() => void)[]): void {
        // (22 December: several fills of the same pieces, one after the other (the rock's three washes), worked out once)
        let pieces: number[][] = IoMr3Lava.dropPts(r, run, a, b);
        for (let fill of fills) {
            for (let pts of pieces) {
                fill();
                if (pts) {
                    g.ioPoly(pts);
                }
                g.endFill();
            }
        }
    }

    private static readonly DOWN: any[] = [0, 1];

    /** drop's pieces' outlines (bandPts). */
    private static dropPts(r: any[], run: any[], a: (i: int) => number, b: (i: int) => number): number[][] {
        let out: number[][] = [];
        let n: int = r.length;
        let from: int = run[0];
        let dir: number = 0;
        let down = (i: int): any[] => IoMr3Lava.DOWN;
        for (let k: int = run[0]; k < run[1]; k++) {
            let i: int = k % n;
            let j: int = (k + 1) % n;
            let dx: number = r[j][0] - r[i][0];
            let d: number = dx > 0.01 ? 1 : dx < -0.01 ? -1 : 0;
            if (d != 0 && dir != 0 && d != dir && k > from) {
                out.push(IoMr3Lava.bandPts(r, [from, k + 1, false], a, b, down, 1));
                from = k;
            }
            if (d != 0) {
                dir = d;
            }
        }
        if (run[1] - from >= 2) {
            out.push(IoMr3Lava.bandPts(r, [from, run[1], false], a, b, down, 1));
        }
        return out;
    }

    /**
     * A pool drawn (17 December, admintester's #147, "it should only look like a cliff if the terrain is not bone, bone
     * should be like the beach on water but lava", #148, "Where there are cliffs, they should look like the terrain they
     * are a part of, and rocky", #149, "things should not stick out over the edge above the lava pool", and the user's
     * "Needs to look natural and make sense", with three rounds of art reviews). Seen from the south and above, as the
     * whole map is, lit from the upper left:
     * - its shore rough, not a smooth curve (roughen);
     * - along the shore, stretches of beach and of cliff (a smooth noise picks which), the cliff dropping to nothing
     *   over a cell or so where a beach begins;
     * - at a cliff the lava lies below the ground, the cliff's height changing along it; where the pool lies south of
     *   the shore its face shows: a thin cut of the ground's top, then rock (the ground's own picture, darker and
     *   greyer, in broken strata), shaded as it turns from the light, cracked, rubble fallen at its foot, the lava
     *   glowing against it. Elsewhere the ground hides the face and only its lip shows;
     * - on a beach the lava comes up to the ground: a broken dark crust of cooling lava along its edge, then a band of
     *   bone gravel fading into the ground;
     * - every band is one shape along its stretch of shore (no pieces laid side by side to show seams), nothing stands
     *   on the shore.
     */
    /** A pool's outline, worked out once (draw; and on its own beforehand, update's `ahead`). */
    private static rings(pool: any): void {
        if (pool.r == null) {
            // (the outline kept off the cells round the pool: what stands on them stands on its shore, not on its cliff)
            pool.r = IoMr3Lava.trace(pool, 70, 42, 0.9, [1.0])[0].map((r: any[]): any[] => IoMr3Lava.roughen(r));
        }
    }

    private static draw(pool: any): Sprite {
        let sp: Sprite = new Sprite();
        sp.mouseEnabled = false;
        sp.mouseChildren = false;
        IoMr3Lava.rings(pool);
        let rings: any[] = pool.r;
        let inside = (x: number, y: number): boolean => {
            let n: int = 0;
            for (let r of rings) {
                for (let i: int = 0, j: int = r.length - 1; i < r.length; j = i++) {
                    let yi: number = r[i][1];
                    let yj: number = r[j][1];
                    if ((yi > y) != (yj > y) && x < ((r[j][0] - r[i][0]) * (y - yi)) / (yj - yi) + r[i][0]) {
                        n++;
                    }
                }
            }
            return (n & 1) == 1;
        };
        let smooth = (v: number[], passes: int): number[] => {
            for (let pass: int = 0; pass < passes; pass++) {
                let next: number[] = v.slice();
                for (let i: int = 0; i < v.length; i++) {
                    next[i] = (v[(i - 1 + v.length) % v.length] + v[i] * 2 + v[(i + 1) % v.length]) / 4;
                }
                v = next;
            }
            return v;
        };
        // per point: beach (0 a cliff .. 1 a beach, eased over a cell or so), the cliff's height (a swell every few cells
        // and a little jitter), the outward direction (from the shore either side, so a rough shore doesn't flip it)
        let beach: any[] = [];
        let high: any[] = [];
        let normals: any[] = [];
        for (let r of rings) {
            let n: int = r.length;
            beach.push(smooth(r.map((p: any[]): number => Math.max(0, Math.min(1, (IoMr3Lava.shoreNoise(p[0], p[1]) - 0.44) / 0.12))), 60));
            // (two sizes: a swell every couple of cells, and a shorter rise and fall on it)
            let swell: number[] = smooth(r.map((p: any[]): number => 10 + 26 * IoMr3Lava.shoreNoise(p[0] * 2.6 + 900, p[1] * 2.6) + 12 * IoMr3Lava.shoreNoise(p[0] * 9 + 1300, p[1] * 9)), 3);
            high.push(swell.map((v: number): number => Math.max(6, v)));
            let out: any[] = [];
            // (18 December, night: which way is out found for the ring as a whole, by asking at up to 24 of its points,
            // not at every point (each ask goes round every ring: most of a pool's drawing, the map opening))
            let votes: int = 0;
            let step: int = Math.max(1, Math.floor(n / 24)) | 0;
            for (let i: int = 0; i < n; i += step) {
                let q0: any[] = r[(i - 4 + n) % n];
                let q1: any[] = r[(i + 4) % n];
                let dx: number = q1[0] - q0[0];
                let dy: number = q1[1] - q0[1];
                let len: number = Math.max(0.001, Math.hypot(dx, dy));
                votes += inside(r[i][0] + (dy / len) * 6, r[i][1] + (-dx / len) * 6) ? 1 : -1;
            }
            let flip: number = votes > 0 ? -1 : 1;
            for (let i: int = 0; i < n; i++) {
                let q0: any[] = r[(i - 4 + n) % n];
                let q1: any[] = r[(i + 4) % n];
                let dx: number = q1[0] - q0[0];
                let dy: number = q1[1] - q0[1];
                let len: number = Math.max(0.001, Math.hypot(dx, dy));
                out.push([(dy / len) * flip, (-dx / len) * flip]);
            }
            normals.push(out);
        }
        let depthAt = (ri: int, i: int): number => high[ri][i] * Math.max(0, 1 - beach[ri][i] * 1.15);
        let sunk: any[] = rings.map((r: any[], ri: int): any[] => r.map((p: any[], i: int): any[] => [p[0], p[1] + depthAt(ri, i)]));
        let down = (i: int): any[] => [0, 1];
        // ---- the beaches: bone gravel out from the shore, widest at the water's edge, fading into the ground
        let bone: BitmapData = MapRoom3AssetCache.instance.GetAsset(IoMr3Lava.SHORE_TEX);
        for (let layer of [[48, 0.22], [34, 0.32], [20, 0.45]]) {
            let sh: Shape = new Shape();
            let g0: Graphics = sh.graphics;
            for (let ri: int = 0; ri < rings.length; ri++) {
                let r: any[] = rings[ri];
                let nr: any[] = normals[ri];
                // (only where it is really a beach: none along a cliff, coming in as the cliff drops away)
                let bw: number[] = r.map((p: any[], i: int): number => {
                    let b: number = Math.max(0, Math.min(1, (beach[ri][i] - 0.45) / 0.4));
                    return layer[0] * b * b * (3 - 2 * b) * (0.7 + 0.6 * IoMr3Lava.shoreNoise(p[0] * 5 + 300, p[1] * 5));
                });
                for (let run of IoMr3Lava.runs(r.length, (i: int): boolean => bw[i] > 1)) {
                    if (bone) {
                        g0.beginBitmapFill(bone, null, true, true);
                    } else {
                        g0.beginFill(0x8A7A62, 1);
                    }
                    IoMr3Lava.band(g0, r, run, (i: int): number => -2, (i: int): number => bw[i], (i: int): any[] => nr[i], 0.6);
                    g0.endFill();
                    // (bone, not grey: a warm pale wash over the gravel)
                    g0.beginFill(0x8A6A54, 0.35);
                    IoMr3Lava.band(g0, r, run, (i: int): number => -2, (i: int): number => bw[i], (i: int): any[] => nr[i], 0.6);
                    g0.endFill();
                }
            }
            sh.alpha = layer[1];
            sp.addChild(sh);
        }
        // ---- the pool, masked by its shore
        let pit: Sprite = new Sprite();
        let pg: Graphics = pit.graphics;
        let ground: BitmapData = MapRoom3TileSetManager.instance.currentBackground;
        // (rock under it all: what shows of the pit's sides between the shore and the lava where no face is drawn)
        pg.beginFill(0x231713, 1);
        IoMr3Lava.path(pg, rings);
        pg.endFill();
        let tex: BitmapData = MapRoom3AssetCache.instance.GetAsset(IoMr3Lava.TEX);
        if (tex) {
            let tm: Matrix = new Matrix();
            tm.scale(0.65, 0.65);
            pg.beginBitmapFill(tex, tm, true, true);
        } else {
            pg.beginFill(0xD8480E, 1);
        }
        IoMr3Lava.path(pg, sunk);
        pg.endFill();
        for (let ri: int = 0; ri < rings.length; ri++) {
            let r: any[] = rings[ri];
            let n: int = r.length;
            let nr: any[] = normals[ri];
            let inward = (i: int): any[] => [-nr[i][0], -nr[i][1]];
            // the beaches' crust: dark cooling lava along the edge, broken (its width wanders, now and then nothing),
            // a glowing seam on its lava side
            let cw: number[] = r.map((p: any[], i: int): number => {
                let w: number = beach[ri][i] * (2 + 9 * IoMr3Lava.shoreNoise(p[0] * 9 + 70, p[1] * 9) + 5 * IoMr3Lava.shoreNoise(p[0] * 26 + 170, p[1] * 26));
                return w < 2.5 ? 0 : w;
            });
            for (let run of IoMr3Lava.runs(n, (i: int): boolean => cw[i] > 0)) {
                pg.beginFill(0xFF7A1E, 0.35);
                IoMr3Lava.band(pg, r, run, (i: int): number => cw[i] * 0.8, (i: int): number => cw[i] + 5, inward, 0.6);
                pg.endFill();
                pg.beginFill(0x2A1A14, 0.92);
                IoMr3Lava.band(pg, r, run, (i: int): number => -1, (i: int): number => cw[i], inward, 0.6);
                pg.endFill();
            }
            // cooled lumps floating off the beaches, and the heat on the gravel by the lava
            for (let i: int = 0; i < n; i += 3) {
                let b: number = beach[ri][i];
                let h: int = IoMr3Lava.hash(r[i][0] * 17, r[i][1] * 3);
                if (b < 0.6 || h % 5 != 0) {
                    continue;
                }
                let o: any[] = inward(i);
                let dist: number = cw[i] + 4 + (h >> 3) % 10;
                let w: number = 3 + (h >> 6) % 5;
                pg.beginFill(0x2A1A14, 0.85);
                pg.drawEllipse(r[i][0] + o[0] * dist - w * 0.5, r[i][1] + o[1] * dist * 0.6 - w * 0.3, w, w * 0.6);
                pg.endFill();
            }
            // the cliffs' faces, where the pool lies south of the shore
            // the face, all along the cliffs (the drop seen from the south: where the shore runs north-south it shows as
            // a sliver by itself, and on the near side the shore's mask hides it)
            let faceH: number[] = r.map((p: any[], i: int): number => depthAt(ri, i));
            let face = (i: int): boolean => faceH[i] > 2;
            // the light: a face turned a little west (towards the upper left) lit, one turned east shaded
            // (a face turned from us, where the shore runs more north-south, darker too)
            let lit: number[] = smooth(nr.map((v: any[]): number => Math.max(0, Math.min(1, 0.6 - v[0] * 0.6 - (1 - Math.abs(v[1])) * 0.25))), 4);
            let soil: number[] = r.map((p: any[], i: int): number => Math.min(depthAt(ri, i), 3 + 4 * IoMr3Lava.shoreNoise(p[0] * 6 + 40, p[1] * 6)));
            for (let run of IoMr3Lava.runs(n, face)) {
                // the ground's top layer, cut through: its own picture, dimmed a little
                IoMr3Lava.drop(pg, r, run, (i: int): number => -0.5, (i: int): number => soil[i] + 0.5, (): void => {
                    if (ground) {
                        pg.beginBitmapFill(ground, null, true, false);
                    } else {
                        pg.beginFill(0x6A2A1C, 1);
                    }
                }, (): void => { pg.beginFill(0x0C0604, 0.3); });
                // the rock: the ground's picture again in strata (each shifted, so its grain doesn't run on from the
                // ground), washed grey-brown, darker down it
                const STRATA: int = 4;
                for (let q: int = 0; q < STRATA; q++) {
                    let t0: number = q / STRATA;
                    let t1: number = (q + 1) / STRATA;
                    // (each stratum's top edge broken a little)
                    let top = (i: int): number => soil[i] + (faceH[i] - soil[i]) * t0 + (q > 0 ? (IoMr3Lava.shoreNoise(r[i][0] * 8 + q * 211, r[i][1] * 8) - 0.5) * 5 + (IoMr3Lava.shoreNoise(r[i][0] * 30 + q * 97, r[i][1] * 30) - 0.5) * 3 : 0);
                    let bot = (i: int): number => soil[i] + (faceH[i] - soil[i]) * t1 + 0.6;
                    let m: Matrix = new Matrix();
                    m.translate((IoMr3Lava.hash(q * 31 + ri, pool.id) % 300) - 150, 41 * q + 7);
                    IoMr3Lava.drop(pg, r, run, top, bot, (): void => {
                        if (ground) {
                            pg.beginBitmapFill(ground, m, true, false);
                        } else {
                            pg.beginFill(0x4A3A34, 1);
                        }
                    },
                    // basalt grey-brown over it, more of it lower down
                    // (the ground's own speckle, only dimmed lower down, a faint tint of rock over it: the same stuff, cut)
                    (): void => { pg.beginFill(0x000000, [0.32, 0.4, 0.48, 0.56][q]); },
                    (): void => { pg.beginFill([0x5A4038, 0x4A3028, 0x3A241E, 0x2A1A16][q], 0.18); });
                }
            }
            // turned from the light: shaded, in a few broad stretches (by how lit, in steps)
            for (let step of [[0.5, 0.14], [0.36, 0.14], [0.22, 0.14], [0.1, 0.12]]) {
                for (let sub of IoMr3Lava.runs(n, (i: int): boolean => face(i) && lit[i] < step[0])) {
                    IoMr3Lava.drop(pg, r, sub, (i: int): number => soil[i], (i: int): number => faceH[i] + 0.5, (): void => { pg.beginFill(0x000000, step[1]); });
                }
            }
            for (let run of IoMr3Lava.runs(n, face)) {
                let lipShadow: any[] = run;
                // the lip's shadow on the top of the face
                IoMr3Lava.drop(pg, r, lipShadow, (i: int): number => soil[i], (i: int): number => Math.min(faceH[i], soil[i] + 4 + 4 * IoMr3Lava.shoreNoise(r[i][0] * 5, r[i][1] * 5)), (): void => { pg.beginFill(0x000000, 0.32); });
                // the lava's glow up the foot of the face
                // (its height on the face wandering, more in some places than others: the lava's light, not a stripe)
                let glowH: number[] = r.map((p: any[], i: int): number => faceH[i] * (0.08 + 0.3 * IoMr3Lava.shoreNoise(p[0] * 6 + 777, p[1] * 6)));
                IoMr3Lava.drop(pg, r, run, (i: int): number => faceH[i] - glowH[i], (i: int): number => faceH[i] + 0.5, (): void => { pg.beginFill(0xC0400E, 0.26); });
                IoMr3Lava.drop(pg, r, run, (i: int): number => faceH[i] - glowH[i] * 0.4, (i: int): number => faceH[i] + 0.5, (): void => { pg.beginFill(0xFF7A20, 0.2); });
                // cracks: jagged, tapering, uneven apart
                let walked: number = 0;
                let nextCrack: number = 8;
                let nextRock: number = 3;
                for (let k: int = run[0]; k < run[1]; k++) {
                    let i: int = k % n;
                    let j: int = (i + 1) % n;
                    walked += Math.hypot(r[j][0] - r[i][0], r[j][1] - r[i][1]);
                    let d: number = faceH[i];
                    let h: int = IoMr3Lava.hash(r[i][0] * 3 + 11, r[i][1] * 7);
                    if (walked >= nextCrack && d > 12) {
                        // (uneven apart, leaning, some from the top and some partway down, wobbling)
                        nextCrack = walked + 10 + (h % 24);
                        let lean: number = (((h >> 4) % 9) - 4) * 0.35;
                        let x: number = r[i][0];
                        let y: number = r[i][1] + soil[i] + ((h >> 9) % 3 == 0 ? (d - soil[i]) * 0.3 : 0);
                        let len: number = (d - soil[i]) * (0.3 + (h % 50) / 100);
                        let parts: int = 4;
                        for (let q: int = 0; q < parts; q++) {
                            let nx: number = x + lean + (((h >> (q * 3 + 2)) % 5) - 2) * 0.9;
                            let ny: number = y + len / parts;
                            pg.lineStyle(Math.max(0.5, 1.3 - q * 0.3), 0x080403, 0.5);
                            pg.moveTo(x, y);
                            pg.lineTo(nx, ny);
                            x = nx;
                            y = ny;
                        }
                        pg.lineStyle();
                    }
                    // rubble fallen at the foot: angular chips, some half in the lava
                    if (walked >= nextRock && d > 8) {
                        // (in heaps: a few chips close together, then a gap)
                        nextRock = walked + ((h >> 12) % 4 == 0 ? 40 + (h % 70) : 4 + (h % 5));
                        let w: number = 3 + (h % 6) + d * 0.06;
                        let x: number = r[i][0] + ((h >> 8) % 7) - 3;
                        let y: number = r[i][1] + d - 1 + ((h >> 5) % 4) - 1;
                        let sides: int = 5;
                        let ptsx: number[] = [];
                        let ptsy: number[] = [];
                        for (let q: int = 0; q < sides; q++) {
                            let ang: number = (q / sides) * Math.PI * 2 + (h % 10) * 0.1;
                            let rad: number = w * (0.6 + ((h >> (q * 2)) % 5) / 10);
                            ptsx.push(x + Math.cos(ang) * rad);
                            ptsy.push(y + Math.sin(ang) * rad * 0.55);
                        }
                        pg.beginFill(0x22160F, 1);
                        pg.moveTo(ptsx[0], ptsy[0]);
                        for (let q: int = 1; q < sides; q++) {
                            pg.lineTo(ptsx[q], ptsy[q]);
                        }
                        pg.endFill();
                        // (lit on its upper left, glowing on its lava side)
                        pg.lineStyle(1, 0x7A5A48, 0.7);
                        pg.moveTo(ptsx[2], ptsy[2]);
                        pg.lineTo(ptsx[3], ptsy[3]);
                        pg.lineStyle(1, 0xFF8A30, 0.45);
                        pg.moveTo(ptsx[0], ptsy[0]);
                        pg.lineTo(ptsx[1], ptsy[1]);
                        pg.lineStyle();
                    }
                }
            }
            // the lava's edge where it meets a cliff: a ragged strip of dark cooled crust against the rock, then a soft
            // glow, their widths wandering
            for (let run of IoMr3Lava.runs(n, (i: int): boolean => depthAt(ri, i) > 4)) {
                let kw: number[] = r.map((p: any[]): number => 1 + 7 * IoMr3Lava.shoreNoise(p[0] * 11 + 640, p[1] * 11));
                let gw: number[] = r.map((p: any[], i: int): number => kw[i] + 8 + 8 * IoMr3Lava.shoreNoise(p[0] * 4 + 500, p[1] * 4));
                pg.beginFill(0x2B1510, 0.85);
                IoMr3Lava.band(pg, sunk[ri], run, (i: int): number => -1, (i: int): number => kw[i], inward, 0.6);
                pg.endFill();
                // (the lava dimmer right against the rock, then glowing a little further out)
                pg.beginFill(0x000000, 0.2);
                IoMr3Lava.band(pg, sunk[ri], run, (i: int): number => kw[i], (i: int): number => kw[i] + 6, inward, 0.6);
                pg.endFill();
                pg.beginFill(0xFF6A12, 0.22);
                IoMr3Lava.band(pg, sunk[ri], run, (i: int): number => kw[i] + 4, (i: int): number => gw[i] + 4, inward, 0.6);
                pg.endFill();
                pg.beginFill(0xFFB040, 0.18);
                IoMr3Lava.band(pg, sunk[ri], run, (i: int): number => kw[i] + 5, (i: int): number => kw[i] + 5 + (gw[i] - kw[i]) * 0.35, inward, 0.6);
                pg.endFill();
            }
        }
        let mask: Sprite = new Sprite();
        mask.graphics.beginFill(0, 1);
        IoMr3Lava.path(mask.graphics, rings);
        mask.graphics.endFill();
        sp.addChild(pit);
        sp.addChild(mask);
        pit.mask = mask;
        // ---- the lip at a cliff: a thin dark edge, its width wandering, lit along the far side's top
        let rim: Shape = new Shape();
        let rg: Graphics = rim.graphics;
        for (let ri: int = 0; ri < rings.length; ri++) {
            let r: any[] = rings[ri];
            let n: int = r.length;
            let nr: any[] = normals[ri];
            let ew: number[] = r.map((p: any[], i: int): number => (1 - beach[ri][i]) * (0.4 + 1.8 * IoMr3Lava.shoreNoise(p[0] * 7 + 90, p[1] * 7)));
            // (the ground darkening a little into the edge where it falls away)
            for (let run of IoMr3Lava.runs(n, (i: int): boolean => beach[ri][i] < 0.5)) {
                rg.beginFill(0x000000, 0.2);
                IoMr3Lava.band(rg, r, run, (i: int): number => 0, (i: int): number => 4 * (1 - beach[ri][i] * 2), (i: int): any[] => nr[i], 0.6);
                rg.endFill();
            }
            for (let run of IoMr3Lava.runs(n, (i: int): boolean => ew[i] > 0.4)) {
                rg.beginFill(0x1A0E0A, 0.7);
                IoMr3Lava.band(rg, r, run, (i: int): number => -ew[i] * 0.5, (i: int): number => ew[i] * 0.5, (i: int): any[] => nr[i], 1);
                rg.endFill();
            }
            // (the lip caught by the light where it faces it: the far side, turned west)
            for (let run of IoMr3Lava.runs(n, (i: int): boolean => nr[i][1] < -0.22 && nr[i][0] < 0.15 && beach[ri][i] < 0.6)) {
                rg.lineStyle(1, 0xC9B7A0, 0.4);
                let first: boolean = true;
                for (let k: int = run[0]; k < run[1]; k++) {
                    let i: int = k % n;
                    if (first) {
                        rg.moveTo(r[i][0], r[i][1] - 1.2);
                        first = false;
                    } else {
                        rg.lineTo(r[i][0], r[i][1] - 1.2);
                    }
                }
            }
            rg.lineStyle();
        }
        sp.addChild(rim);
        return sp;
    }

    /** The lava's tiles (update): their size in the map's own pixels. */
    private static readonly TILE: int = 512;

    /** Tiles made in one call once some are there (the rest the next calls: UpdateMap, TickFast). */
    private static readonly TILES_A_CALL: int = 2;

    /** Tiles kept (out of the view too): on a phone, elsewhere (a tile is a megabyte, or two and a quarter). */
    private static readonly KEEP_PHONE: int = 24;
    private static readonly KEEP: int = 48;

    /** Pools' drawings kept for tiles still to come (the last used). */
    private static readonly KEEP_POOLS: int = 8;

    /** How far past a pool's cells its drawing reaches (its shore's bands, its rim). */
    private static readonly PAD: int = 90;

    /**
     * The tiles' pixels to a map pixel: 1 on a phone (memory: a tile is a megabyte), else the game's drawing density
     * (1.5 at most), so the lava stays sharp with the page's sharp setting.
     */
    private static tileRes(): number {
        if (GLOBAL.ioOnPhone) {
            return 1;
        }
        // (the game's own drawing density: one canvas pixel to a screen point unless the page's sharp setting is on)
        return Math.max(1, Math.min(1.5, Number(flashPlayer.dpr) || 1));
    }

    /**
     * The pools near the view drawn into `layer` (the map's own pixels at zoom 1; `view` the part of them in sight), at
     * each copy of the map there.
     *
     * (17 December, late, the user's "Dragging around in mr3 on mobile lags, improve dragging performance": each pool was
     * a picture of its own, drawn anew every frame while the map moved: its lava and ground filled through its shore's
     * outline, 6 ms a pool a frame on a slow phone, most of a frame. Pools are thousands of pixels across, too big to keep
     * whole as pictures, so they're kept as tiles now: squares of TILE map pixels, each pool's parts in it drawn into it
     * once (BitmapData.draw) when it comes near the view; moving the map only moves the tiles. A pool's drawing is made
     * once for every tile it reaches, and let go when none of the tiles near the view need it.)
     */
    /** Tiles waiting to be made (a later update makes them). */
    public static pending(layer: Sprite): boolean {
        return Boolean(layer && (layer as any).ioPending);
    }

    /**
     * (22 December) The map flying a long way (MapRoom3Window.NavigateToIndex): the tiles of where it is going made on the
     * way, a step a call as those made ahead, not those of the ground rushing past (each new pool there stopped the
     * flight for a tenth of a second and more on a phone, for a picture gone at the next frame).
     */
    public static arrive(layer: Sprite, view: Rectangle): void {
        if (!layer) {
            return;
        }
        (layer as any).ioPending = false;
        (layer as any).ioSpan = null;
        IoMr3Lava.update(layer, view, 1, true);
    }

    /** A pool of more cells than this is drawn over three calls: its outline, its drawing, its tile. */
    private static readonly BIG_POOL: int = 150;

    public static update(layer: Sprite, view: Rectangle, ahead: int = 0, flying: boolean = false): void {
        if (!layer || !view) {
            return;
        }
        let tiles: Map<string, Bitmap> = (layer as any).ioTiles;
        if (tiles == null) {
            tiles = (layer as any).ioTiles = new Map();
        }
        let drawn: Map<string, Sprite> = (layer as any).ioPools;
        if (drawn == null) {
            drawn = (layer as any).ioPools = new Map();
        }
        // (18 December, night: the tiles kept from the map's last opening (park), put back: the map opens with its lava
        // already there, not drawn again a few a frame)
        if (tiles.size == 0 && IoMr3Lava.s_parked) {
            for (let [key, bm] of IoMr3Lava.s_parked) {
                layer.addChild(bm);
                tiles.set(key, bm);
            }
            IoMr3Lava.s_parked = null;
        }
        let T: int = IoMr3Lava.TILE;
        let P: int = IoMr3Lava.PAD;
        let PW: number = IoMr3Wrap.W * IoMr3Lava.CW;
        let PH: number = IoMr3Wrap.H * IoMr3Lava.RH;
        // (18 December, night: `ahead`, the map standing still: tiles further out made beforehand, one a call (MapRoom3Window
        // .TickFast), so a drag finds them made: a pool drawn for a new tile stopped a drag for a tenth of a second)
        let M: number = 300 + ahead;
        let vx0: number = view.x - M;
        let vy0: number = view.y - M;
        let vx1: number = view.x + view.width + M;
        let vy1: number = view.y + view.height + M;
        let tx0: int = Math.floor(vx0 / T) | 0;
        let ty0: int = Math.floor(vy0 / T) | 0;
        let tx1: int = Math.floor(vx1 / T) | 0;
        let ty1: int = Math.floor(vy1 / T) | 0;
        // (the same tiles as last time, all made: nothing to do; most of a drag's moves are so)
        let g: string = MapRoom3TileSetManager.instance.currentBackground ? ":g" : "";
        let R: number = IoMr3Lava.tileRes();
        let span: string = tx0 + "," + ty0 + "," + tx1 + "," + ty1 + g + ":" + R + ":" + IoMr3Lava.s_pools.length;
        if (ahead > 0) {
            // (made ahead: nothing to do once all round are made; the view's own work (below, ioSpan) left as it was)
            if ((layer as any).ioAheadSpan === span || (layer as any).ioPending) {
                return;
            }
        } else if ((layer as any).ioSpan === span && !(layer as any).ioPending) {
            return;
        }
        if (ahead <= 0) {
            (layer as any).ioSpan = span;
            (layer as any).ioPending = false;
            (layer as any).ioAheadSpan = null;
        }
        // (tiles still to make once the view has some: a few a call, nearest the view first, so a drag doesn't stop
        // for a row of them at once)
        // (18 December, night, "improving MR3 performance (... loading times)": the first ones too, not all at once: the
        // map opening stood still half a second (two on a phone) while the view's pools were drawn; now they come in
        // over a few frames, the middle first)
        let budget: int = ahead > 0 ? 1 : IoMr3Lava.TILES_A_CALL;
        let aheadDone: boolean = true;
        // the pools' copies near the view, with their boxes
        let near: any[] = [];
        for (let pool of IoMr3Lava.s_pools) {
            let b: any[] = pool.b;
            let kx0: int = Math.floor((vx0 - b[2] - P) / PW) | 0;
            let kx1: int = Math.ceil((vx1 - b[0] + P) / PW) | 0;
            let ky0: int = Math.floor((vy0 - b[3] - P) / PH) | 0;
            let ky1: int = Math.ceil((vy1 - b[1] + P) / PH) | 0;
            for (let ky: int = ky0; ky <= ky1; ky++) {
                for (let kx: int = kx0; kx <= kx1; kx++) {
                    let ox: number = kx * PW;
                    let oy: number = ky * PH;
                    if (b[2] + ox + P < vx0 || b[0] + ox - P > vx1 || b[3] + oy + P < vy0 || b[1] + oy - P > vy1) {
                        continue;
                    }
                    near.push({ "pool": pool, "key": pool.id + ":" + kx + ":" + ky, "ox": ox, "oy": oy, "x0": b[0] + ox - P, "y0": b[1] + oy - P, "x1": b[2] + ox + P, "y1": b[3] + oy + P });
                }
            }
        }
        // (drawn again once the ground's picture has come: the cliffs are cut in it)
        let want: Set<string> = new Set();
        let used: Set<string> = new Set();
        // (nearest the view's middle first)
        let mx: number = (view.x + view.width * 0.5) / T;
        let my: number = (view.y + view.height * 0.5) / T;
        (layer as any).ioMid = [mx, my];
        let order: any[] = [];
        for (let ty: int = ty0; ty <= ty1; ty++) {
            for (let tx: int = tx0; tx <= tx1; tx++) {
                order.push([tx, ty, (tx + 0.5 - mx) * (tx + 0.5 - mx) + (ty + 0.5 - my) * (ty + 0.5 - my)]);
            }
        }
        order.sort((a: any[], b: any[]): number => a[2] - b[2]);
        for (let o of order) {
            {
                let tx: int = o[0];
                let ty: int = o[1];
                let x0: number = tx * T;
                let y0: number = ty * T;
                let inTile: any[] = near.filter((c: any): boolean => c.x1 > x0 && c.x0 < x0 + T && c.y1 > y0 && c.y0 < y0 + T);
                if (!inTile.length) {
                    continue;
                }
                let key: string = tx + ":" + ty + g + ":" + R;
                want.add(key);
                for (let c of inTile) {
                    used.add(c.key);
                }
                if (tiles.has(key)) {
                    continue;
                }
                if (budget <= 0) {
                    if (ahead > 0) {
                        aheadDone = false;
                    } else {
                        (layer as any).ioPending = true;
                    }
                    continue;
                }
                // (18 December, night: made ahead, a new pool's drawing came with its tile in one go, half a second on a
                // slowed machine: now its outline, its drawing and the tile each in a call of their own)
                if (ahead > 0) {
                    let missing: any = null;
                    for (let c of inTile) {
                        if (!drawn.has(c.key)) {
                            missing = c;
                            break;
                        }
                    }
                    if (missing) {
                        if (missing.pool.r == null) {
                            IoMr3Lava.rings(missing.pool);
                        } else {
                            drawn.set(missing.key, IoMr3Lava.draw(missing.pool));
                        }
                        budget = 0;
                        aheadDone = false;
                        continue;
                    }
                }
                // (22 December: in the view too, for a large pool (up to 2,000 cells, a quarter of a second on a computer):
                // a step a frame, the tile a frame or two later, its place still out of sight as a drag goes)
                if (ahead <= 0) {
                    let big: any = null;
                    for (let c of inTile) {
                        if (c.pool.c.length > IoMr3Lava.BIG_POOL && !drawn.has(c.key)) {
                            big = c;
                            break;
                        }
                    }
                    if (big) {
                        if (big.pool.r == null) {
                            IoMr3Lava.rings(big.pool);
                        } else {
                            drawn.set(big.key, IoMr3Lava.draw(big.pool));
                        }
                        budget = 0;
                        (layer as any).ioPending = true;
                        continue;
                    }
                }
                budget--;
                let bmd: BitmapData = new BitmapData(Math.ceil(T * R), Math.ceil(T * R), true, 0);
                for (let c of inTile) {
                    let sp: Sprite = drawn.get(c.key);
                    if (sp == null) {
                        sp = IoMr3Lava.draw(c.pool);
                        drawn.set(c.key, sp);
                        // (a pool drawn in this call: the rest wait for the next frame, so one call holds at most
                        // one new pool's drawing and isn't a long stop)
                        budget = 0;
                    }
                    bmd.draw(sp, new Matrix(R, 0, 0, R, (c.ox - x0) * R, (c.oy - y0) * R), null, null, null, true);
                }
                let bm: Bitmap = new Bitmap(bmd);
                bm.smoothing = true;
                bm.x = x0;
                bm.y = y0;
                bm.scaleX = bm.scaleY = 1 / R;
                layer.addChild(bm);
                tiles.set(key, bm);
            }
        }
        if (ahead > 0 && aheadDone) {
            (layer as any).ioAheadSpan = span;
        }
        // (tiles out of the view are kept, up to a number, farthest let go first: a drag back and forth over a tile's
        // edge made the same tiles again and again, the dearest part of a drag; off the screen they cost nothing to draw)
        let keep: int = GLOBAL.ioOnPhone ? IoMr3Lava.KEEP_PHONE : IoMr3Lava.KEEP;
        // (tiles drawn before the ground's picture came, or at another sharpness, go at once: they'd lie under the new)
        let suffix: string = g + ":" + R;
        for (let [key, bm] of [...tiles]) {
            if (!want.has(key) && key.slice(-suffix.length) !== suffix || key.split(":").length !== (g ? 4 : 3)) {
                if (bm.parent) {
                    bm.parent.removeChild(bm);
                }
                if (bm.bitmapData) {
                    bm.bitmapData.dispose();
                }
                tiles.delete(key);
            }
        }
        // (22 December: not in a flight: what is still in sight is far from where it goes)
        if (tiles.size > keep && !flying) {
            let out: any[] = [];
            for (let [key, bm] of tiles) {
                if (!want.has(key)) {
                    let dx: number = (bm.x + T * 0.5) / T - mx;
                    let dy: number = (bm.y + T * 0.5) / T - my;
                    out.push([key, dx * dx + dy * dy]);
                }
            }
            out.sort((a: any[], b: any[]): number => b[1] - a[1]);
            for (let i: int = 0; i < out.length && tiles.size > keep; i++) {
                let bm: Bitmap = tiles.get(out[i][0]);
                if (bm.parent) {
                    bm.parent.removeChild(bm);
                }
                if (bm.bitmapData) {
                    bm.bitmapData.dispose();
                }
                tiles.delete(out[i][0]);
            }
        }
        // (pools' drawings: those the tiles near the view need, and a few more, the last used kept)
        for (let key of used) {
            let sp: Sprite = drawn.get(key);
            if (sp) {
                drawn.delete(key);
                drawn.set(key, sp);
            }
        }
        while (drawn.size > Math.max(used.size, IoMr3Lava.KEEP_POOLS)) {
            let first: string = drawn.keys().next().value;
            if (used.has(first)) {
                break;
            }
            drawn.delete(first);
        }
    }

    /** Everything drawn taken away (the art came: drawn again with it). */
    /** The tiles kept while the map is closed (park), and how many: a phone's fewer (a tile is a megabyte or two). */
    private static s_parked: Map<string, Bitmap> = null;
    private static readonly PARK: int = 16;
    private static readonly PARK_PHONE: int = 9;

    /**
     * The map closes (MapRoom3Window's Cleanup): the tiles nearest the view kept for its next opening (update puts them
     * back), the rest let go. Only tiles drawn with the lava's picture (the window says).
     */
    public static park(layer: Sprite): void {
        IoMr3Lava.dropParked();
        let tiles: Map<string, Bitmap> = layer ? (layer as any).ioTiles : null;
        if (!tiles || !tiles.size) {
            IoMr3Lava.clear(layer);
            return;
        }
        let mid: any[] = (layer as any).ioMid || [0, 0];
        let T: int = IoMr3Lava.TILE;
        let all: any[] = [];
        for (let [key, bm] of tiles) {
            let dx: number = (bm.x + T * 0.5) / T - mid[0];
            let dy: number = (bm.y + T * 0.5) / T - mid[1];
            all.push([key, bm, dx * dx + dy * dy]);
        }
        all.sort((a: any[], b: any[]): number => a[2] - b[2]);
        let keep: int = GLOBAL.ioOnPhone ? IoMr3Lava.PARK_PHONE : IoMr3Lava.PARK;
        let parked: Map<string, Bitmap> = new Map();
        for (let i: int = 0; i < all.length; i++) {
            let bm: Bitmap = all[i][1];
            if (bm.parent) {
                bm.parent.removeChild(bm);
            }
            if (i < keep) {
                parked.set(all[i][0], bm);
            } else if (bm.bitmapData) {
                bm.bitmapData.dispose();
            }
        }
        tiles.clear();
        IoMr3Lava.clear(layer);
        IoMr3Lava.s_parked = parked;
    }

    /** The kept tiles let go (the pools changed). */
    public static dropParked(): void {
        if (!IoMr3Lava.s_parked) {
            return;
        }
        for (let bm of IoMr3Lava.s_parked.values()) {
            if (bm.bitmapData) {
                bm.bitmapData.dispose();
            }
        }
        IoMr3Lava.s_parked = null;
    }

    public static clear(layer: Sprite): void {
        let tiles: Map<string, Bitmap> = layer ? (layer as any).ioTiles : null;
        if (tiles) {
            for (let bm of tiles.values()) {
                if (bm.parent) {
                    bm.parent.removeChild(bm);
                }
                if (bm.bitmapData) {
                    bm.bitmapData.dispose();
                }
            }
            tiles.clear();
        }
        let drawn: Map<string, Sprite> = layer ? (layer as any).ioPools : null;
        if (drawn) {
            drawn.clear();
        }
        if (layer) {
            (layer as any).ioSpan = null;
        }
    }
}
