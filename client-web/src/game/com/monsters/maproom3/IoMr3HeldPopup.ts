import * as as3 from "as3";
import { int } from "as3";
import { MovieClip, Shape, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { Point } from "flash/geom";
import { TextField, TextFormatAlign } from "flash/text";
import { EnumYardType, GLOBAL, IoMapUi, IoWin, KEYS, MapRoom3, MapRoomManager, PLEASEWAIT, URLLoaderApi } from "@game";

/**
 * Inferno-only, 17 December, admintester's #161: "add two more bars under this to show the strongholds and outpost
 * defenders, the menu for those should be about the same as the menu for the outposts". The list behind each of the two
 * counters under the Outposts one (UI_TOP.ioMr3HeldBars): the player's strongholds, or their defenders, on Map Room 3
 * (server worldmapv3/ioheld), a row each: where, whose tribe's it was, its level, a stronghold's reach or the place a
 * defender guards (and whether that's the player's, its +100%), its damage; Look (into its yard, from Map Room 3, as its
 * card's own button) and Map (Map Room 3 opened on it). Only for those who have Map Room 3 (the counters aren't shown
 * otherwise, and the server answers no one else).
 */
export class IoMr3HeldPopup {
    private static readonly W: int = 660;
    private static readonly ROW_H: int = 28;
    private static readonly ROWS: int = 10;
    /** X, Y, tribe, level, (reach | guards), damage: their widths. */
    private static readonly COLS_S: any[] = [["X", 40], ["Y", 40], ["io_mr3_held_col_tribe", 120], ["io_mr3_held_col_level", 54], ["io_mr3_held_col_reach", 70], ["io_mr3_held_col_damage", 70]];
    private static readonly COLS_D: any[] = [["X", 40], ["Y", 40], ["io_mr3_held_col_tribe", 110], ["io_mr3_held_col_level", 50], ["io_mr3_held_col_guards", 172], ["io_mr3_held_col_damage", 58]];

    private static s_win: any = null;

    /** The list of the player's strongholds ("s") or defenders ("d"), from the server. */
    public static Show(kind: string): void {
        if (IoMr3HeldPopup.s_win && !IoMr3HeldPopup.s_win.closed) {
            return;
        }
        PLEASEWAIT.Show(KEYS.Get("msg_loading"));
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "ioheld", [["kind", kind]], (r: any): void => {
            PLEASEWAIT.Hide();
            if (!r || r.error != 0 || !(r.places instanceof Array)) {
                GLOBAL.Message(KEYS.Get("io_t3t_srv_conn"));
                return;
            }
            IoMr3HeldPopup.open(kind, r.places);
        }, (): void => {
            PLEASEWAIT.Hide();
            GLOBAL.Message(KEYS.Get("io_t3t_srv_conn"));
        });
    }

    private static open(kind: string, places: any[]): void {
        let cols: any[] = kind == "s" ? IoMr3HeldPopup.COLS_S : IoMr3HeldPopup.COLS_D;
        let shown: int = Math.max(1, Math.min(IoMr3HeldPopup.ROWS, places.length)) | 0;
        let h: int = (60 + 26 + shown * IoMr3HeldPopup.ROW_H + 56) | 0;
        let win: any = IoWin.openPanel("ioMr3Held", IoMr3HeldPopup.W, h, KEYS.Get(kind == "s" ? "io_mr3_held_s_title" : "io_mr3_held_d_title", { "v1": places.length }));
        IoMr3HeldPopup.s_win = win;
        let mc: MovieClip = win.mc;
        let left: int = (win.left + 20) | 0;
        let top: int = (win.top + 52) | 0;
        // the column titles
        let x: int = left;
        for (let c of cols) {
            let t: TextField = IoMapUi.label(String(c[0]).indexOf("io_") == 0 ? KEYS.Get(c[0]) : c[0], 11, 0xE8C8A0, true, c[1], TextFormatAlign.CENTER);
            t.x = x;
            t.y = top;
            mc.addChild(t);
            x += c[1];
        }
        let listTop: int = (top + 24) | 0;
        let list: Sprite = new Sprite();
        list.x = 0;
        list.y = listTop;
        mc.addChild(list);
        let mask: Shape = new Shape();
        mask.graphics.beginFill(0xFF0000, 1);
        mask.graphics.drawRect(win.left, listTop, IoMr3HeldPopup.W, shown * IoMr3HeldPopup.ROW_H);
        mask.graphics.endFill();
        mc.addChild(mask);
        list.mask = mask;
        if (!places.length) {
            let none: TextField = IoMapUi.label(KEYS.Get(kind == "s" ? "io_mr3_held_s_none" : "io_mr3_held_d_none"), 12, 0xB8A890, false, IoMr3HeldPopup.W - 40, TextFormatAlign.CENTER);
            none.x = left;
            none.y = 6;
            list.addChild(none);
        }
        for (let i: int = 0; i < places.length; i++) {
            list.addChild(IoMr3HeldPopup.row(kind, places[i], cols, left, i * IoMr3HeldPopup.ROW_H, i, win));
        }
        // (more than fit: the wheel scrolls them)
        let most: number = Math.max(0, places.length * IoMr3HeldPopup.ROW_H - shown * IoMr3HeldPopup.ROW_H);
        if (most > 0) {
            mc.addEventListener(MouseEvent.MOUSE_WHEEL, (e: MouseEvent): void => {
                list.y = Math.max(listTop - most, Math.min(listTop, list.y + (e.delta > 0 ? 3 : -3) * IoMr3HeldPopup.ROW_H));
            });
        }
        let hint: TextField = IoMapUi.label(KEYS.Get(kind == "s" ? "io_mr3_held_s_hint" : "io_mr3_held_d_hint") + (most > 0 ? " " + KEYS.Get("io_mr3_held_scroll") : ""), 11, 0xB8A890, false, IoMr3HeldPopup.W - 40, TextFormatAlign.LEFT);
        hint.multiline = true;
        hint.wordWrap = true;
        hint.height = 34;
        hint.x = left;
        hint.y = listTop + shown * IoMr3HeldPopup.ROW_H + 8;
        mc.addChild(hint);
    }

    private static row(kind: string, p: any, cols: any[], left: int, y: int, i: int, win: any): Sprite {
        let line: Sprite = new Sprite();
        line.y = y;
        if (i % 2 == 0) {
            line.graphics.beginFill(0xFFFFFF, 0.05);
            line.graphics.drawRect(left - 6, 0, IoMr3HeldPopup.W - 28, IoMr3HeldPopup.ROW_H);
            line.graphics.endFill();
        }
        let cells: any[] = [GLOBAL.ioCoord(p.x | 0), GLOBAL.ioCoord(p.y | 0), String(p.tribe || "-"), String(p.level | 0)];
        if (kind == "s") {
            cells.push(KEYS.Get("io_mr3_held_cells", { "v1": p.range | 0 }));
        } else {
            let g: any = p.guards;
            cells.push(g ? KEYS.Get(g.mine ? "io_mr3_held_guards_yours" : "io_mr3_held_guards_not", { "v1": KEYS.Get((g.type | 0) == EnumYardType.STRONGHOLD ? "mr3_stronghold_cell_name" : "mr3_resource_cell_name"), "v2": g.level | 0, "v3": GLOBAL.ioCoord(g.x | 0) + ", " + GLOBAL.ioCoord(g.y | 0) }) : "-");
        }
        cells.push((p.damage | 0) > 0 ? (p.damage | 0) + "%" : "-");
        let x: int = left;
        for (let c: int = 0; c < cols.length; c++) {
            let colour: number = kind == "d" && c == 4 && p.guards ? (p.guards.mine ? 0x9FE0FF : 0xFFB347) : 0xF2E6D0;
            let t: TextField = IoMapUi.label(cells[c], 11, colour, false, cols[c][1], TextFormatAlign.CENTER);
            GLOBAL.ioFitText(t, 8);
            t.x = x;
            t.y = 6;
            line.addChild(t);
            x += cols[c][1];
        }
        let look: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_held_look"), 64, 22, (e: MouseEvent): void => {
            win.close();
            IoMr3HeldPopup.go(p, true);
        });
        look.x = x + 6;
        look.y = 3;
        line.addChild(look);
        let map: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_held_map"), 56, 22, (e: MouseEvent): void => {
            win.close();
            IoMr3HeldPopup.go(p, false);
        });
        map.x = x + 6 + 64 + 6;
        map.y = 3;
        line.addChild(map);
        return line;
    }

    /** Map Room 3 opened on it; and with `enter`, its yard (as its card's own button does) once its cell has come. */
    private static go(p: any, enter: boolean): void {
        MapRoom3.ioFocus = new Point(p.x | 0, p.y | 0);
        MapRoom3.ioEnterAt = enter ? new Point(p.x | 0, p.y | 0) : null;
        GLOBAL.ioShowMap3();
    }
}
