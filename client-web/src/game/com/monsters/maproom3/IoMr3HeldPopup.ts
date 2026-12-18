import * as as3 from "as3";
import { int } from "as3";
import { MovieClip, Shape, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { Point } from "flash/geom";
import { TextField, TextFormatAlign } from "flash/text";
import { EnumYardType, GLOBAL, IoMapUi, IoWin, KEYS, MapRoom3, MapRoomManager, PLEASEWAIT, URLLoaderApi } from "@game";

/**
 * (Later that night, admintester's #165, "Switch out defenders for resource outposts": the counters are strongholds and
 * resource outposts; #166, "allow sorting by any tab and also show how many defenders out of 3 each has": a click on a
 * column's title sorts by it, and a Defenders column, "2/3".)
 *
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
    /** key, title, width. */
    private static readonly COLS_S: any[] = [["x", "X", 40], ["y", "Y", 40], ["tribe", "io_mr3_held_col_tribe", 110], ["level", "io_mr3_held_col_level", 54], ["range", "io_mr3_held_col_reach", 76], ["defenders", "io_mr3_held_col_defenders", 84], ["damage", "io_mr3_held_col_damage", 70]];
    private static readonly COLS_R: any[] = [["x", "X", 40], ["y", "Y", 40], ["tribe", "io_mr3_held_col_tribe", 104], ["level", "io_mr3_held_col_level", 50], ["perHour", "io_mr3_held_col_gives", 96], ["defenders", "io_mr3_held_col_defenders", 80], ["damage", "io_mr3_held_col_damage", 62]];
    private static readonly COLS_D: any[] = [["x", "X", 40], ["y", "Y", 40], ["tribe", "io_mr3_held_col_tribe", 110], ["level", "io_mr3_held_col_level", 50], ["guards", "io_mr3_held_col_guards", 172], ["damage", "io_mr3_held_col_damage", 58]];

    private static s_win: any = null;
    /** The column the list is sorted by, and which way, by kind. */
    private static s_sort: any = {};

    /** The list of the player's strongholds ("s"), resource outposts ("r") or defenders ("d"), from the server. */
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

    private static colsOf(kind: string): any[] {
        return kind == "s" ? IoMr3HeldPopup.COLS_S : kind == "r" ? IoMr3HeldPopup.COLS_R : IoMr3HeldPopup.COLS_D;
    }

    private static textKey(kind: string, what: string): string {
        return "io_mr3_held_" + (kind == "r" ? "r" : kind == "s" ? "s" : "d") + "_" + what;
    }

    private static open(kind: string, places: any[]): void {
        let cols: any[] = IoMr3HeldPopup.colsOf(kind);
        let shown: int = Math.max(1, Math.min(IoMr3HeldPopup.ROWS, places.length)) | 0;
        let h: int = (60 + 26 + shown * IoMr3HeldPopup.ROW_H + 56) | 0;
        let win: any = IoWin.openPanel("ioMr3Held", IoMr3HeldPopup.W, h, KEYS.Get(IoMr3HeldPopup.textKey(kind, "title"), { "v1": places.length }));
        IoMr3HeldPopup.s_win = win;
        let mc: MovieClip = win.mc;
        let left: int = (win.left + 20) | 0;
        let top: int = (win.top + 52) | 0;
        let listTop: int = (top + 24) | 0;
        let list: Sprite = new Sprite();
        list.y = listTop;
        mc.addChild(list);
        let mask: Shape = new Shape();
        mask.graphics.beginFill(0xFF0000, 1);
        mask.graphics.drawRect(win.left, listTop, IoMr3HeldPopup.W, shown * IoMr3HeldPopup.ROW_H);
        mask.graphics.endFill();
        mc.addChild(mask);
        list.mask = mask;
        let heads: Sprite = new Sprite();
        mc.addChild(heads);
        let fill = (): void => {
            while (list.numChildren > 0) {
                list.removeChildAt(0);
            }
            if (!places.length) {
                let none: TextField = IoMapUi.label(KEYS.Get(IoMr3HeldPopup.textKey(kind, "none")), 12, 0xB8A890, false, IoMr3HeldPopup.W - 40, TextFormatAlign.CENTER);
                none.x = left;
                none.y = 6;
                list.addChild(none);
            }
            let sorted: any[] = IoMr3HeldPopup.sorted(kind, places);
            for (let i: int = 0; i < sorted.length; i++) {
                list.addChild(IoMr3HeldPopup.row(kind, sorted[i], cols, left, i * IoMr3HeldPopup.ROW_H, i, win));
            }
            list.y = listTop;
            // the column titles, the one sorted by marked
            while (heads.numChildren > 0) {
                heads.removeChildAt(0);
            }
            let sort: any = IoMr3HeldPopup.s_sort[kind];
            let x: int = left;
            for (let c of cols) {
                let key: string = String(c[0]);
                let mark: string = sort && sort.key == key ? (sort.down ? " \u25BC" : " \u25B2") : "";
                let t: TextField = IoMapUi.label((String(c[1]).indexOf("io_") == 0 ? KEYS.Get(c[1]) : c[1]) + mark, 11, sort && sort.key == key ? 0xFFD27A : 0xE8C8A0, true, c[2], TextFormatAlign.CENTER);
                GLOBAL.ioFitText(t, 8);
                let hit: Sprite = new Sprite();
                hit.graphics.beginFill(0xFFFFFF, 0);
                hit.graphics.drawRect(0, 0, c[2], 18);
                hit.graphics.endFill();
                hit.buttonMode = true;
                hit.name = "ioMr3HeldSort_" + key;
                hit.x = x;
                hit.y = top;
                t.x = x;
                t.y = top;
                heads.addChild(t);
                heads.addChild(hit);
                // (#166: a click sorts by it; again, the other way)
                hit.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
                    let was: any = IoMr3HeldPopup.s_sort[kind];
                    IoMr3HeldPopup.s_sort[kind] = { "key": key, "down": was && was.key == key ? !was.down : IoMr3HeldPopup.numeric(key) };
                    fill();
                });
                x += c[2];
            }
        };
        fill();
        // (more than fit: the wheel scrolls them)
        let most: number = Math.max(0, places.length * IoMr3HeldPopup.ROW_H - shown * IoMr3HeldPopup.ROW_H);
        if (most > 0) {
            mc.addEventListener(MouseEvent.MOUSE_WHEEL, (e: MouseEvent): void => {
                list.y = Math.max(listTop - most, Math.min(listTop, list.y + (e.delta > 0 ? 3 : -3) * IoMr3HeldPopup.ROW_H));
            });
        }
        let hint: TextField = IoMapUi.label(KEYS.Get(IoMr3HeldPopup.textKey(kind, "hint")) + " " + KEYS.Get("io_mr3_held_sort") + (most > 0 ? " " + KEYS.Get("io_mr3_held_scroll") : ""), 11, 0xB8A890, false, IoMr3HeldPopup.W - 40, TextFormatAlign.LEFT);
        hint.multiline = true;
        hint.wordWrap = true;
        hint.height = 34;
        hint.x = left;
        hint.y = listTop + shown * IoMr3HeldPopup.ROW_H + 8;
        mc.addChild(hint);
    }

    private static numeric(key: string): boolean {
        return key != "tribe" && key != "guards";
    }

    private static valueOf(p: any, key: string): any {
        switch (key) {
            case "tribe":
                return String(p.tribe || "").toLowerCase();
            case "guards":
                return p.guards ? (p.guards.mine ? 0 : 1) * 100000 + (p.guards.y | 0) * 400 + (p.guards.x | 0) : 999999;
        }
        return Number(p[key]) || 0;
    }

    /** By the column chosen (#166); at first by where they are, row by row. */
    private static sorted(kind: string, places: any[]): any[] {
        let sort: any = IoMr3HeldPopup.s_sort[kind];
        let out: any[] = places.slice();
        if (!sort) {
            return out;
        }
        out.sort((a: any, b: any): number => {
            let va: any = IoMr3HeldPopup.valueOf(a, sort.key);
            let vb: any = IoMr3HeldPopup.valueOf(b, sort.key);
            let d: number = va < vb ? -1 : (va > vb ? 1 : 0);
            if (sort.down) {
                d = -d;
            }
            return d != 0 ? d : ((a.y | 0) - (b.y | 0) || (a.x | 0) - (b.x | 0));
        });
        return out;
    }

    private static row(kind: string, p: any, cols: any[], left: int, y: int, i: int, win: any): Sprite {
        let line: Sprite = new Sprite();
        line.y = y;
        if (i % 2 == 0) {
            line.graphics.beginFill(0xFFFFFF, 0.05);
            line.graphics.drawRect(left - 6, 0, IoMr3HeldPopup.W - 28, IoMr3HeldPopup.ROW_H);
            line.graphics.endFill();
        }
        let x: int = left;
        for (let c of cols) {
            let key: string = String(c[0]);
            let text: string = "-";
            let colour: number = 0xF2E6D0;
            switch (key) {
                case "x":
                    text = GLOBAL.ioCoord(p.x | 0);
                    break;
                case "y":
                    text = GLOBAL.ioCoord(p.y | 0);
                    break;
                case "tribe":
                    text = String(p.tribe || "-");
                    break;
                case "level":
                    text = String(p.level | 0);
                    break;
                case "range":
                    text = KEYS.Get("io_mr3_held_cells", { "v1": p.range | 0 });
                    break;
                case "perHour":
                    text = KEYS.Get("io_mr3_held_an_hour", { "v1": GLOBAL.FormatNumber(Number(p.perHour) || 0) });
                    break;
                case "defenders":
                    text = (p.defenders | 0) + "/3";
                    colour = (p.defenders | 0) >= 3 ? 0x9FE0FF : ((p.defenders | 0) > 0 ? 0xF2E6D0 : 0xFFB347);
                    break;
                case "guards":
                    let g: any = p.guards;
                    text = g ? KEYS.Get(g.mine ? "io_mr3_held_guards_yours" : "io_mr3_held_guards_not", { "v1": KEYS.Get((g.type | 0) == EnumYardType.STRONGHOLD ? "mr3_stronghold_cell_name" : "mr3_resource_cell_name"), "v2": g.level | 0, "v3": GLOBAL.ioCoord(g.x | 0) + ", " + GLOBAL.ioCoord(g.y | 0) }) : "-";
                    colour = g ? (g.mine ? 0x9FE0FF : 0xFFB347) : colour;
                    break;
                case "damage":
                    text = (p.damage | 0) > 0 ? (p.damage | 0) + "%" : "-";
                    break;
            }
            let t: TextField = IoMapUi.label(text, 11, colour, false, c[2], TextFormatAlign.CENTER);
            GLOBAL.ioFitText(t, 8);
            t.x = x;
            t.y = 6;
            line.addChild(t);
            x += c[2];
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
        // (18 December, admintester's #180: the list opened from the map's own counters: the map goes there, and Look
        // goes in once its cell has come)
        if (MapRoomManager.instance.ioInMr3 && MapRoomManager.instance.isOpen && MapRoom3.mapRoom3Window) {
            MapRoom3.mapRoom3Window.ioGoTo(new Point(p.x | 0, p.y | 0), true);
            if (enter) {
                MapRoom3.mapRoom3Window.ioEnterWhenLoaded(new Point(p.x | 0, p.y | 0));
            }
            return;
        }
        MapRoom3.ioFocus = new Point(p.x | 0, p.y | 0);
        MapRoom3.ioEnterAt = enter ? new Point(p.x | 0, p.y | 0) : null;
        GLOBAL.ioShowMap3();
    }
}
