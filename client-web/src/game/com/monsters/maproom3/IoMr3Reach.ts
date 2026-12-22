import * as as3 from "as3";
import { ASObject, int, uint } from "as3";
import { Graphics } from "flash/display";
import { GLOBAL, IoMr3Wrap } from "@game";

/**
 * Inferno-only (17 December, admintester's #120: "the range circles are not drawing the accurate hexes, fix this and only
 * show the exact outline instead of the overlap too"): the player's reach on the low-detail map (IoMr3Lod) and the
 * minimap (IoMr3Minimap), as the cells it really covers, not a circle round each place: every cell within each place's
 * range by the hex grid's own distance (odd rows shifted: the server's getHexDistance, the map's GetHexCellsInRange),
 * all the places' together, and only the outer edge of that, drawn cell by cell as those maps draw cells (a square a cell).
 */
export class IoMr3Reach extends ASObject {
    private static _key: string = "";

    /** The outline: horizontal runs [y, x0, x1] (an edge along the top of row y) and vertical runs [x, y0, y1]. */
    private static _h: any[] = [];
    private static _v: any[] = [];

    /** The cells inside, as runs along each row: [y, x0, x1]. */
    private static _f: any[] = [];

    /** _f's runs by row. */
    private static _rows: any = {};

    /** (17 December, the user's "light blue with semitransparent fill like in MR2 in low LOD") MR2's own: its low-detail
     * map's reach fill (IoMapFilters.RANGE_ARGB, 0x3887E7 at 40%) and a light blue edge. */
    public static readonly FILL: uint = 0x3887E7;
    public static readonly FILL_ALPHA: number = 0.4;
    public static readonly EDGE: uint = 0x9AD6FF;

    public $ctor(): void {
        super.$ctor();
    }

    /** The hex distance between two cells (odd rows shifted right). */
    public static hexDistance(x1: int, y1: int, x2: int, y2: int): int {
        // (17 December: the map wraps round: the shortest way, IoMr3Wrap)
        if (GLOBAL.INFERNO_ONLY) {
            return IoMr3Wrap.distance(x1, y1, x2, y2);
        }
        let q1: int = (x1 - ((y1 - (y1 & 1)) >> 1)) | 0;
        let q2: int = (x2 - ((y2 - (y2 & 1)) >> 1)) | 0;
        let s1: int = (-q1 - y1) | 0;
        let s2: int = (-q2 - y2) | 0;
        return Math.max(Math.abs(q1 - q2), Math.abs(y1 - y2), Math.abs(s1 - s2)) | 0;
    }

    /** Works the outline out for these places ({cellX, cellY, attackRange}), when they changed. */
    private static make(places: any[], w: int, h: int): void {
        let key: string = w + "x" + h + ":" + places.map((c: any): string => c.cellX + "," + c.cellY + "," + (c.attackRange | 0)).join(";");
        if (key == IoMr3Reach._key) {
            return;
        }
        IoMr3Reach._key = key;
        let inside: Uint8Array = new Uint8Array(w * h);
        for (let c of places) {
            let cx: int = c.cellX | 0;
            let cy: int = c.cellY | 0;
            // (21 December: a defender has no reach (the server's price counts the home, resource outposts and strongholds
            // only): one held drew a cell of reach round it, places there shown in reach and priced as out of it)
            let r: int = c.attackRange | 0;
            if (r <= 0) {
                continue;
            }
            // (17 December, the user's "make the side wrap": a reach over the map's side goes on at the other; the rows'
            // shift lines up across it, the height being even)
            for (let y: int = (cy - r) | 0; y <= cy + r; y++) {
                for (let x: int = (cx - r - 1) | 0; x <= cx + r + 1; x++) {
                    if (IoMr3Wrap.flat(cx, cy, x, y) <= r) {
                        inside[(((y % h) + h) % h) * w + (((x % w) + w) % w)] = 1;
                    }
                }
            }
        }
        // (round the wrap: no edge drawn where the reach goes on over the map's side)
        let at = (x: int, y: int): int => inside[(((y % h) + h) % h) * w + (((x % w) + w) % w)];
        let hs: any[] = [];
        let vs: any[] = [];
        // edges along the top of each row y (between rows y-1 and y), joined into runs
        for (let y: int = 0; y <= h; y++) {
            let start: int = -1;
            for (let x: int = 0; x <= w; x++) {
                let edge: boolean = x < w && at(x, y) != at(x, y - 1);
                if (edge && start < 0) {
                    start = x;
                } else if (!edge && start >= 0) {
                    hs.push([y, start, x]);
                    start = -1;
                }
            }
        }
        // edges along the left of each column x
        for (let x: int = 0; x <= w; x++) {
            let start: int = -1;
            for (let y: int = 0; y <= h; y++) {
                let edge: boolean = y < h && at(x, y) != at(x - 1, y);
                if (edge && start < 0) {
                    start = y;
                } else if (!edge && start >= 0) {
                    vs.push([x, start, y]);
                    start = -1;
                }
            }
        }
        let fs: any[] = [];
        for (let y: int = 0; y < h; y++) {
            let start: int = -1;
            for (let x: int = 0; x <= w; x++) {
                let on: boolean = x < w && inside[y * w + x] == 1;
                if (on && start < 0) {
                    start = x;
                } else if (!on && start >= 0) {
                    fs.push([y, start, x]);
                    start = -1;
                }
            }
        }
        IoMr3Reach._h = hs;
        IoMr3Reach._v = vs;
        IoMr3Reach._f = fs;
        let rows: any = {};
        for (let e of fs) {
            (rows[e[0]] = rows[e[0]] || []).push(e);
        }
        IoMr3Reach._rows = rows;
    }

    /**
     * The reach drawn into g: its cells filled (FILL), then its outline (EDGE, `width` wide, as MR2's low-detail map);
     * cell (x, y)'s top left corner at (ox + x * sx, oy + y * sy).
     */
    public static draw(g: Graphics, places: any, w: int, h: int, ox: number, oy: number, sx: number, sy: number, width: number = 2): void {
        let list: any[] = [];
        for (let c of as3.values(places)) {
            list.push(c);
        }
        if (list.length == 0) {
            return;
        }
        IoMr3Reach.make(list, w, h);
        g.lineStyle();
        g.beginFill(IoMr3Reach.FILL, IoMr3Reach.FILL_ALPHA);
        for (let e of IoMr3Reach._f) {
            g.drawRect(ox + e[1] * sx, oy + e[0] * sy, (e[2] - e[1]) * sx, sy);
        }
        g.endFill();
        g.lineStyle(width, IoMr3Reach.EDGE, 0.95);
        for (let e of IoMr3Reach._h) {
            g.moveTo(ox + e[1] * sx, oy + e[0] * sy);
            g.lineTo(ox + e[2] * sx, oy + e[0] * sy);
        }
        for (let e of IoMr3Reach._v) {
            g.moveTo(ox + e[0] * sx, oy + e[1] * sy);
            g.lineTo(ox + e[0] * sx, oy + e[2] * sy);
        }
        g.lineStyle();
    }

    /** The key the map's reach was last drawn for (drawHex). */
    private static _hexKey: string = "";

    /**
     * (17 December, the user's: "In high LOD, like in maproom 2 it should be a white range outline with semitransparent
     * fill"; admintester's #120, "only show the exact outline instead of the overlap") the reach on the map itself, as
     * its hexes: the cells in reach filled (gFill, white: the layer it is in makes it faint), row by row as strips of
     * hexes that meet without overlapping, and one outline round them all (gEdge), each hex side between a cell in reach
     * and one out of it. A hex: 104 wide, 68 tall, rows 50 apart, odd rows shifted half a hex right (MapRoom3CellGraphic).
     * Drawn again only when the places or their ranges change; false when nothing changed.
     */
    public static drawHex(gFill: Graphics, gEdge: Graphics, places: any, w: int, h: int, edgeWidth: number, force: boolean = false, copies: any[] = null): boolean {
        let list: any[] = [];
        for (let c of as3.values(places)) {
            list.push(c);
        }
        IoMr3Reach.make(list, w, h);
        // (17 December: the map wraps round: drawn at each copy of the map the view shows, [dx, dy] whole maps over)
        if (copies == null || copies.length == 0) {
            copies = [[0, 0]];
        }
        let key: string = IoMr3Reach._key + "|" + edgeWidth + "|" + copies.join(";");
        if (!force && key == IoMr3Reach._hexKey) {
            return false;
        }
        IoMr3Reach._hexKey = key;
        gFill.clear();
        gEdge.clear();
        if (list.length == 0) {
            return true;
        }
        const W: number = 104;
        const ROW: number = 50;
        const TOP: number = 17;
        // (17 December, 72's "why do I see slivers of the hexagon?": the hexes are 17 from the tip to the shoulder at the
        // top and were 18 at the bottom, so each row's bottom overlapped the next row's top by a pixel; the fill being
        // even-odd, that sliver was left unfilled along every row: 17 both ways, the rows meet exactly)
        const BOT: number = 67;
        const SIDE: number = 50;
        // (21 December: drawn as the outline's own loops. The fill was every hex of every row, and the edge a line of its own
        // for each hex side, hundreds of them, all drawn again with every frame the map moved or anything on it did: a
        // player with 30 places had 19 frames a second at rest instead of 47, half the speed while dragging. The same
        // shape: a hex side lies between a cell in reach and one out of it, and the sides join into closed loops, whose
        // inside is the reach)
        let inside = (x: int, y: int, wrap: boolean): boolean => {
            if (!wrap && (x < 0 || y < 0 || x >= w || y >= h)) {
                return false;
            }
            x = (((x % w) + w) % w) | 0;
            y = (((y % h) + h) % h) | 0;
            for (let e of IoMr3Reach._rows[y] || []) {
                if (x >= e[1] && x < e[2]) {
                    return true;
                }
            }
            return false;
        };
        // (`wrap`: a reach over the map's side has no edge there (the edge); without, it is closed along the side (the
        // fill), and the next copy of the map goes on from it)
        let loops = (wrap: boolean): number[][] => {
            // each side from its start point to its end, clockwise round its cell: at most one starts at any point
            let next: Map<int, number[]> = new Map();
            let ends: Set<int> = new Set();
            let id = (px: number, py: number): int => (Math.round(px / (W * 0.5)) + 4) * 100000 + py + 1000;
            for (let e of IoMr3Reach._f) {
                let y: int = e[0] | 0;
                let odd: boolean = (y & 1) == 1;
                let y0: number = y * ROW;
                for (let x: int = e[1]; x < e[2]; x++) {
                    let L: number = (y & 1) * W * 0.5 + x * W;
                    // the six sides (odd rows shifted right: the server's getHexNeighborOffsets)
                    let ne: int = odd ? x + 1 : x;
                    let nw: int = odd ? x : x - 1;
                    let add = (ax: number, ay: number, bx: number, by: number): void => {
                        next.set(id(ax, ay), [ax, ay, bx, by]);
                        ends.add(id(bx, by));
                    };
                    if (!inside(ne, y - 1, wrap)) {
                        add(L + W * 0.5, y0, L + W, y0 + TOP);
                    }
                    if (!inside(x + 1, y, wrap)) {
                        add(L + W, y0 + TOP, L + W, y0 + SIDE);
                    }
                    if (!inside(ne, y + 1, wrap)) {
                        add(L + W, y0 + SIDE, L + W * 0.5, y0 + BOT);
                    }
                    if (!inside(nw, y + 1, wrap)) {
                        add(L + W * 0.5, y0 + BOT, L, y0 + SIDE);
                    }
                    if (!inside(x - 1, y, wrap)) {
                        add(L, y0 + SIDE, L, y0 + TOP);
                    }
                    if (!inside(nw, y - 1, wrap)) {
                        add(L, y0 + TOP, L + W * 0.5, y0);
                    }
                }
            }
            let out: number[][] = [];
            let walk = (from: int): void => {
                let side: number[] = next.get(from);
                let line: number[] = [side[0], side[1]];
                while (side) {
                    next.delete(id(side[0], side[1]));
                    line.push(side[2], side[3]);
                    side = next.get(id(side[2], side[3]));
                }
                out.push(line);
            };
            // (the open ones first, from their start: those cut by the map's side)
            for (let from of Array.from(next.keys())) {
                if (next.has(from) && !ends.has(from)) {
                    walk(from);
                }
            }
            for (let from of Array.from(next.keys())) {
                if (next.has(from)) {
                    walk(from);
                }
            }
            return out;
        };
        let fills: number[][] = loops(false);
        let edges: number[][] = loops(true);
        gFill.beginFill(0xFFFFFF, 1);
        gEdge.lineStyle(edgeWidth, 0xFFFFFF, 0.9);
        for (let cp of copies) {
            let cx0: number = cp[0] * w * W;
            let cy0: number = cp[1] * h * ROW;
            for (let l of fills) {
                gFill.moveTo(cx0 + l[0], cy0 + l[1]);
                for (let i: int = 2; i < l.length; i += 2) {
                    gFill.lineTo(cx0 + l[i], cy0 + l[i + 1]);
                }
            }
            for (let l of edges) {
                gEdge.moveTo(cx0 + l[0], cy0 + l[1]);
                for (let i: int = 2; i < l.length; i += 2) {
                    gEdge.lineTo(cx0 + l[i], cy0 + l[i + 1]);
                    // (in lengths of 48 sides, so those out of sight are passed over)
                    if (i % 96 == 0) {
                        gEdge.moveTo(cx0 + l[i], cy0 + l[i + 1]);
                    }
                }
            }
        }
        gFill.endFill();
        gEdge.lineStyle();
        return true;
    }
}
