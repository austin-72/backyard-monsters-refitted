import { ASObject, int, uint } from "as3";
import { Bitmap, BitmapData, Graphics, Shape, Sprite } from "flash/display";
import { Matrix, Rectangle } from "flash/geom";
import { IoMr3Wrap, MapRoom3AssetCache } from "@game";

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
    /** The shore's levels (of its broad blobs' sum) and how much of the bone each lays on: outermost first. */
    public static readonly SHORE: any[] = [[0.3, 0.35], [0.55, 0.45], [0.85, 0.6]];

    /** The scenery set along the shores (the tiles: spires small, boulders, obsidian), with the scale each is drawn at. */
    public static readonly PROPS: any[] = [
        ["worldmap/inferno/tiles/spires01.png", 0.55], ["worldmap/inferno/tiles/spires03.png", 0.55], ["worldmap/inferno/tiles/spires05.png", 0.6],
        ["worldmap/inferno/tiles/rocks02.png", 0.8], ["worldmap/inferno/tiles/rocks03.png", 0.75], ["worldmap/inferno/tiles/rocks05.png", 0.7],
        ["worldmap/inferno/tiles/obsidian03.png", 0.8], ["worldmap/inferno/tiles/obsidian05.png", 0.75],
    ];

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
    public static setCodes(raw: string, w: int, h: int): void {
        let cells: int[] = [];
        let n: int = Math.min(raw.length, w * h) | 0;
        for (let i: int = 0; i < n; i++) {
            if (raw.charCodeAt(i) == 8) {
                cells.push(i);
            }
        }
        let key: string = w + "x" + h + ":" + cells.length + ":" + (cells.length ? cells[0] + "," + cells[cells.length - 1] + "," + cells[cells.length >> 1] : "");
        if (key == IoMr3Lava.s_key) {
            return;
        }
        IoMr3Lava.s_key = key;
        let set: Set<int> = new Set(cells);
        let seen: Set<int> = new Set();
        let pools: any[] = [];
        for (let start of cells) {
            if (seen.has(start)) {
                continue;
            }
            seen.add(start);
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
                let ns: any[] = odd ? [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]] : [[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]];
                for (let d of ns) {
                    let nx: int = (ux + d[0]) | 0;
                    let ny: int = (uy + d[1]) | 0;
                    let k: int = ((((ny % h) + h) % h) * w + (((nx % w) + w) % w)) | 0;
                    if (set.has(k) && !seen.has(k)) {
                        seen.add(k);
                        list.push([nx, ny]);
                        stack.push([nx, ny]);
                    }
                }
            }
            // (the cells round it that are not the pool's: the outline kept off them, 17 December, the user's "floating"
            // and "sticking out over lava" reports: the scenery and the places on them stood on the pool's cliff)
            let around: any[] = [];
            let aseen: Set<int> = new Set();
            for (let c of list) {
                let odd: boolean = (c[1] & 1) == 1;
                let ns: any[] = odd ? [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]] : [[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]];
                for (let d of ns) {
                    let nx: int = (c[0] + d[0]) | 0;
                    let ny: int = (c[1] + d[1]) | 0;
                    let k: int = ((((ny % h) + h) % h) * w + (((nx % w) + w) % w)) | 0;
                    if (!set.has(k) && !aseen.has(k)) {
                        aseen.add(k);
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
        let add = (m: any[], wgt: number): void => {
            let cx: int = Math.round((m[0] - x0) / G) | 0;
            let cy: int = Math.round((m[1] - y0) / G) | 0;
            for (let j: int = Math.max(0, cy - ry) | 0; j <= Math.min(gh - 1, cy + ry); j++) {
                let dy: number = (y0 + j * G - m[1]) / SY;
                for (let i: int = Math.max(0, cx - rx) | 0; i <= Math.min(gw - 1, cx + rx); i++) {
                    let dx: number = (x0 + i * G - m[0]) / SX;
                    f[j * gw + i] += wgt * Math.exp(-(dx * dx + dy * dy));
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
        let v = (i: int, j: int): number => (i < 0 || j < 0 || i >= w || j >= h ? 0 : f[j * w + i]);
        let lerp = (a: number, b: number): number => (level - a) / (b - a);
        let next: Map<string, string> = new Map();
        let pts: Map<string, any[]> = new Map();
        let edgePt = (i: int, j: int, side: int): string => {
            let key: string;
            let p: any[];
            if (side == 0) {
                key = "h" + i + "," + j;
                p = [i + lerp(v(i, j), v(i + 1, j)), j];
            } else if (side == 2) {
                key = "h" + i + "," + (j + 1);
                p = [i + lerp(v(i, j + 1), v(i + 1, j + 1)), j + 1];
            } else if (side == 3) {
                key = "v" + i + "," + j;
                p = [i, j + lerp(v(i, j), v(i, j + 1))];
            } else {
                key = "v" + (i + 1) + "," + j;
                p = [i + 1, j + lerp(v(i + 1, j), v(i + 1, j + 1))];
            }
            pts.set(key, p);
            return key;
        };
        let table: any = { 1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[1, 0]], 5: [[3, 0], [1, 2]], 6: [[2, 0]], 7: [[3, 0]], 8: [[0, 3]], 9: [[0, 2]], 10: [[0, 1], [2, 3]], 11: [[0, 1]], 12: [[1, 3]], 13: [[1, 2]], 14: [[2, 3]] };
        for (let j: int = -1; j < h; j++) {
            for (let i: int = -1; i < w; i++) {
                let c: int = (v(i, j) > level ? 8 : 0) | (v(i + 1, j) > level ? 4 : 0) | (v(i + 1, j + 1) > level ? 2 : 0) | (v(i, j + 1) > level ? 1 : 0);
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
        let used: Set<string> = new Set();
        for (let start of next.keys()) {
            if (used.has(start)) {
                continue;
            }
            let ring: any[] = [];
            let k: string = start;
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
            g.moveTo(r[0][0], r[0][1]);
            for (let i: int = 1; i < r.length; i++) {
                g.lineTo(r[i][0], r[i][1]);
            }
            g.lineTo(r[0][0], r[0][1]);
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

    /** A pool drawn: the glow round it, the lava, its shore, the scenery along it. */
    private static draw(pool: any): Sprite {
        let sp: Sprite = new Sprite();
        sp.mouseEnabled = false;
        sp.mouseChildren = false;
        if (pool.r == null) {
            // (the outline kept off the cells round the pool: what stands on them stands on its shore, not on its cliff)
            pool.r = IoMr3Lava.trace(pool, 70, 42, 0.9, [1.0])[0];
            // (17 December, the user's "Bone background should be low depth (near lava)": the low ground round the pool
            // bone gravel, fading out over a cell or so: broader blobs, traced at a few levels, each laid on the last)
            pool.s = IoMr3Lava.trace(pool, 96, 58, 0, IoMr3Lava.SHORE.map((l: any[]): number => l[0]));
        }
        let rings: any[] = pool.r;
        let bone: BitmapData = MapRoom3AssetCache.instance.GetAsset(IoMr3Lava.SHORE_TEX);
        for (let i: int = 0; i < pool.s.length; i++) {
            let sh: Shape = new Shape();
            if (bone) {
                sh.graphics.beginBitmapFill(bone, null, true, true);
            } else {
                sh.graphics.beginFill(0x6E655A, 1);
            }
            IoMr3Lava.path(sh.graphics, pool.s[i]);
            sh.graphics.endFill();
            sh.alpha = IoMr3Lava.SHORE[i][1];
            sp.addChild(sh);
        }
        // the ground right by it warmed by the lava
        let warm: Shape = new Shape();
        warm.graphics.lineStyle(24, 0xFF5A12, 0.14);
        IoMr3Lava.path(warm.graphics, rings);
        sp.addChild(warm);
        // (17 December, the user's "make the lava pools look better like how they look good in MR2, but not the exact
        // same" and "it must have depth": sunk well into the ground, as Map Room 2's lava sits below its land: the
        // pool's far side a basalt cliff going down to the lava (the outline drawn again lower and lower, lighter at
        // the lip, darker down it, warmed by the lava at its foot, with the columns' clefts down it), the lava DEPTH
        // below the lip; all of it inside the pool's outline (the near shore's lip hides the lava's near edge)
        // (17 December, the user's "a pool of lava - not sparse lava in a shallow pool": deeper)
        const DEPTH: number = 58;
        const STEP: number = 3;
        let pit: Sprite = new Sprite();
        let pg: Graphics = pit.graphics;
        let lerp = (a: uint, b: uint, t: number): uint => {
            t = Math.max(0, Math.min(1, t));
            let r: number = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
            let gg: number = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
            let bb: number = (a & 255) + ((b & 255) - (a & 255)) * t;
            return ((Math.round(r) << 16) | (Math.round(gg) << 8) | Math.round(bb)) >>> 0;
        };
        for (let k: number = 0; k < DEPTH; k += STEP) {
            let t: number = k / DEPTH;
            let c: uint = t < 0.1 ? lerp(0x6A4A38, 0x3E2A20, t / 0.1) : t < 0.7 ? lerp(0x3E2A20, 0x170C08, (t - 0.1) / 0.6) : lerp(0x170C08, 0x8A2E0C, (t - 0.7) / 0.3);
            pg.beginFill(c, 1);
            IoMr3Lava.path(pg, rings.map((r: any[]): any[] => r.map((p: any[]): any[] => [p[0], p[1] + k])));
            pg.endFill();
        }
        // the clefts between the cliff's columns: dark lines down it from the lip, along the far shore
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
        for (let r of rings) {
            let walked: number = 0;
            let next: number = 0;
            for (let i: int = 0; i < r.length; i++) {
                let a0: any[] = r[i];
                let b0: any[] = r[(i + 1) % r.length];
                let seg: number = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
                while (walked + seg >= next) {
                    let t: number = (next - walked) / Math.max(0.001, seg);
                    let px: number = a0[0] + (b0[0] - a0[0]) * t;
                    let py: number = a0[1] + (b0[1] - a0[1]) * t;
                    let h: int = IoMr3Lava.hash(px * 3, py * 7);
                    next += 6 + (h % 9);
                    // (a far shore: the pool is below this point of the outline)
                    if (!inside(px, py + 3) || inside(px, py - 3)) {
                        continue;
                    }
                    let len: number = DEPTH * (0.55 + (h % 40) / 100);
                    pg.lineStyle(1 + (h % 3) * 0.6, 0x0C0604, 0.35 + ((h >> 5) % 30) / 100);
                    pg.moveTo(px, py + 3);
                    pg.lineTo(px + ((h >> 9) % 5) - 2, py + len);
                    if ((h >> 3) % 3 == 0) {
                        pg.lineStyle(1, 0x8A6A52, 0.35);
                        pg.moveTo(px + 1.5, py + 2);
                        pg.lineTo(px + 1.5, py + len * 0.5);
                    }
                }
                walked += seg;
            }
        }
        pg.lineStyle();
        // the lava, DEPTH down, lighting the cliff's foot
        let tex: BitmapData = MapRoom3AssetCache.instance.GetAsset(IoMr3Lava.TEX);
        let sunk: any[] = rings.map((r: any[]): any[] => r.map((p: any[]): any[] => [p[0], p[1] + DEPTH]));
        if (tex) {
            // (at two thirds: its crust about half a cell, as the lakes' are)
            let tm: Matrix = new Matrix();
            tm.scale(0.65, 0.65);
            pg.beginBitmapFill(tex, tm, true, true);
        } else {
            pg.beginFill(0xD8480E, 1);
        }
        IoMr3Lava.path(pg, sunk);
        pg.endFill();
        pg.lineStyle(26, 0xFF6A12, 0.22);
        IoMr3Lava.path(pg, sunk);
        pg.lineStyle(10, 0xFF8A2A, 0.35);
        IoMr3Lava.path(pg, sunk);
        pg.lineStyle(3, 0xFFC060, 0.5);
        IoMr3Lava.path(pg, sunk);
        pg.lineStyle();
        let mask: Sprite = new Sprite();
        mask.graphics.beginFill(0, 1);
        IoMr3Lava.path(mask.graphics, rings);
        mask.graphics.endFill();
        sp.addChild(pit);
        sp.addChild(mask);
        pit.mask = mask;
        // the shore's lip: dark basalt, its top caught by the light
        let rim: Sprite = new Sprite();
        let rg: Graphics = rim.graphics;
        rg.lineStyle(7, 0x120806, 1);
        IoMr3Lava.path(rg, rings);
        rg.lineStyle(2.5, 0x5A3A2A, 0.9);
        IoMr3Lava.path(rg, rings);
        rg.lineStyle();
        sp.addChild(rim);
        // the scenery along the shore: every 150-260 px, now and then, a spire, a boulder or a heap of obsidian
        let props: any[] = [];
        for (let r of rings) {
            let walked: number = 0;
            let nextAt: number = 60;
            for (let i: int = 0; i < r.length; i++) {
                let a: any[] = r[i];
                let b: any[] = r[(i + 1) % r.length];
                let seg: number = Math.hypot(b[0] - a[0], b[1] - a[1]);
                while (walked + seg >= nextAt) {
                    let t: number = (nextAt - walked) / seg;
                    let px: number = a[0] + (b[0] - a[0]) * t;
                    let py: number = a[1] + (b[1] - a[1]) * t;
                    let hsh: int = IoMr3Lava.hash(px, py);
                    nextAt += 150 + (hsh % 110);
                    if (hsh % 7 < 2) {
                        continue;
                    }
                    // (17 December, the user's "floating" reports: only on the far shore, the pool below, a little back from
                    // the lip, so what stands there stands on ground; on the near shore a spire stood up over the lava)
                    if (!inside(px, py + 8) || inside(px, py - 8)) {
                        continue;
                    }
                    py -= 10;
                    let pick: any[] = IoMr3Lava.PROPS[(hsh >> 4) % IoMr3Lava.PROPS.length];
                    let bmd: BitmapData = MapRoom3AssetCache.instance.GetAsset(pick[0]);
                    if (bmd) {
                        props.push([px, py, bmd, pick[1] * (0.85 + ((hsh >> 9) % 30) / 100), ((hsh >> 14) & 1) == 1]);
                    }
                }
                walked += seg;
            }
        }
        props.sort((p: any[], q: any[]): number => p[1] - q[1]);
        for (let p of props) {
            let bm: Bitmap = new Bitmap(p[2]);
            bm.smoothing = true;
            let k: number = p[3];
            bm.scaleX = p[4] ? -k : k;
            bm.scaleY = k;
            bm.x = p[0] - (p[4] ? -1 : 1) * p[2].width * k * 0.5;
            bm.y = p[1] - p[2].height * k * 0.8;
            sp.addChild(bm);
        }
        return sp;
    }

    /**
     * The pools near the view drawn into `layer` (the map's own pixels at zoom 1; `view` the part of them in sight), at
     * each copy of the map there: those come and go as the view moves.
     */
    public static update(layer: Sprite, view: Rectangle): void {
        if (!layer || !view) {
            return;
        }
        let have: Map<string, Sprite> = (layer as any).ioPools;
        if (have == null) {
            have = (layer as any).ioPools = new Map();
        }
        let PW: number = IoMr3Wrap.W * IoMr3Lava.CW;
        let PH: number = IoMr3Wrap.H * IoMr3Lava.RH;
        let want: Set<string> = new Set();
        let vx0: number = view.x - 300;
        let vy0: number = view.y - 300;
        let vx1: number = view.x + view.width + 300;
        let vy1: number = view.y + view.height + 300;
        for (let pool of IoMr3Lava.s_pools) {
            let b: any[] = pool.b;
            let kx0: int = Math.floor((vx0 - b[2]) / PW) | 0;
            let kx1: int = Math.ceil((vx1 - b[0]) / PW) | 0;
            let ky0: int = Math.floor((vy0 - b[3]) / PH) | 0;
            let ky1: int = Math.ceil((vy1 - b[1]) / PH) | 0;
            for (let ky: int = ky0; ky <= ky1; ky++) {
                for (let kx: int = kx0; kx <= kx1; kx++) {
                    let ox: number = kx * PW;
                    let oy: number = ky * PH;
                    if (b[2] + ox < vx0 || b[0] + ox > vx1 || b[3] + oy < vy0 || b[1] + oy > vy1) {
                        continue;
                    }
                    let key: string = pool.id + ":" + kx + ":" + ky;
                    want.add(key);
                    if (!have.has(key)) {
                        let sp: Sprite = IoMr3Lava.draw(pool);
                        sp.x = ox;
                        sp.y = oy;
                        layer.addChild(sp);
                        have.set(key, sp);
                    }
                }
            }
        }
        for (let [key, sp] of [...have]) {
            if (!want.has(key)) {
                if (sp.parent) {
                    sp.parent.removeChild(sp);
                }
                have.delete(key);
            }
        }
    }

    /** Everything drawn taken away (the art came: drawn again with it). */
    public static clear(layer: Sprite): void {
        let have: Map<string, Sprite> = layer ? (layer as any).ioPools : null;
        if (have) {
            for (let sp of have.values()) {
                if (sp.parent) {
                    sp.parent.removeChild(sp);
                }
            }
            have.clear();
        }
    }
}
