import * as as3 from "as3";
import { ASObject, int } from "as3";

/**
 * Inferno-only (17 December, the user's: "Change the size of the MR3 map (from 250x250 to 400x400) and make the side
 * wrap ... calculate closest distance wrapped around each side (or two sides)"): Map Room 3's map is a torus: going off
 * one side comes back on the other, left and right, top and bottom. The map is laid out where you scroll (cells at any
 * x, y: the copy of the map you're on), and every cell is looked up and asked for wrapped round (MapRoom3Data). The
 * height is even, so the odd rows' half-cell shift lines up across the wrap (the server's getHexDistance does the same).
 */
export class IoMr3Wrap extends ASObject {
    /** The map's size in cells (MapRoom3Data sets it from the map's header). */
    public static W: int = 400;
    public static H: int = 400;

    public $ctor(): void {
        super.$ctor();
    }

    /** x wrapped onto the map (0 .. W-1). */
    public static x(x: number): int {
        let w: int = IoMr3Wrap.W | 0;
        return ((((x | 0) % w) + w) % w) | 0;
    }

    /** y wrapped onto the map (0 .. H-1). */
    public static y(y: number): int {
        let h: int = IoMr3Wrap.H | 0;
        return ((((y | 0) % h) + h) % h) | 0;
    }

    /** The copy of v (a whole map's size over) nearest `ref` (to draw a cell near where the view is). */
    public static near(v: number, ref: number, size: number): number {
        return v + size * Math.round((ref - v) / size);
    }

    public static nearX(x: number, refX: number): number {
        return IoMr3Wrap.near(x, refX, IoMr3Wrap.W);
    }

    public static nearY(y: number, refY: number): number {
        return IoMr3Wrap.near(y, refY, IoMr3Wrap.H);
    }

    /** The hex distance on a flat grid (odd rows half a cell to the right). */
    public static flat(ax: int, ay: int, bx: int, by: int): int {
        let aq: number = ax - (ay - (ay & 1)) / 2;
        let bq: number = bx - (by - (by & 1)) / 2;
        let dq: number = aq - bq;
        let dr: number = ay - by;
        return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(-dq - dr)) | 0;
    }

    /** The hex distance the shortest way round (straight, across a side, or across two). */
    public static distance(ax: number, ay: number, bx: number, by: number): int {
        let x1: int = IoMr3Wrap.x(ax);
        let y1: int = IoMr3Wrap.y(ay);
        let x2: int = IoMr3Wrap.x(bx);
        let y2: int = IoMr3Wrap.y(by);
        let best: int = int.MAX_VALUE;
        // (22 December: plain counting, no lists: asked 20,000 times over by the Targets list)
        for (let sy: int = -1; sy <= 1; sy++) {
            for (let sx: int = -1; sx <= 1; sx++) {
                let d: int = IoMr3Wrap.flat(x1, y1, (x2 + sx * IoMr3Wrap.W) | 0, (y2 + sy * IoMr3Wrap.H) | 0);
                if (d < best) {
                    best = d;
                }
            }
        }
        return best;
    }
}
