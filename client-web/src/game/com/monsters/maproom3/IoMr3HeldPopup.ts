import * as as3 from "as3";
import { int } from "as3";
import { MovieClip, Shape, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { Point } from "flash/geom";
import { TextField, TextFormatAlign } from "flash/text";
import { BASE, EnumYardType, GLOBAL, IoMapUi, IoScrollPane, IoWin, KEYS, MapRoom3, MapRoom3Cell, MapRoomManager, PLEASEWAIT, URLLoaderApi } from "@game";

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
    private static readonly W: int = 740;
    private static readonly ROW_H: int = 28;
    private static readonly ROWS: int = 10;
    /** key, title, width. */
    // (19 December, the list's #16: a Protected column (its time left), and the Damage column its true damage, "Attacked!"
    // while an attack is on, and when its repairs are done)
    private static readonly COLS_S: any[] = [["x", "X", 40], ["y", "Y", 40], ["tribe", "io_mr3_held_col_tribe", 100], ["level", "io_mr3_held_col_level", 50], ["range", "io_mr3_held_col_reach", 70], ["defenders", "io_mr3_held_col_defenders", 76], ["prot", "io_mr3_held_col_prot", 72], ["damage", "io_mr3_held_col_damage", 118]];
    private static readonly COLS_R: any[] = [["x", "X", 40], ["y", "Y", 40], ["tribe", "io_mr3_held_col_tribe", 96], ["level", "io_mr3_held_col_level", 46], ["perHour", "io_mr3_held_col_gives", 90], ["defenders", "io_mr3_held_col_defenders", 72], ["prot", "io_mr3_held_col_prot", 68], ["damage", "io_mr3_held_col_damage", 114]];
    private static readonly COLS_D: any[] = [["x", "X", 40], ["y", "Y", 40], ["tribe", "io_mr3_held_col_tribe", 100], ["level", "io_mr3_held_col_level", 46], ["guards", "io_mr3_held_col_guards", 172], ["damage", "io_mr3_held_col_damage", 118]];
    /** (#16) Only the places needing attention: under attack, damaged, missing defenders, protection about to end. */
    private static s_attention: boolean = false;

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

    /** (#16) A place needing attention: being attacked, damaged, short of its 3 defenders, its protection ending within 10 minutes. */
    private static needsAttention(kind: string, p: any): boolean {
        let now: number = GLOBAL.Timestamp();
        let protLeft: number = (Number(p.protectedUntil) || 0) - now;
        return (p.attacked | 0) > 0 || (p.damage | 0) > 0 || (kind != "d" && (p.defenders | 0) < 3) || (protLeft > 0 && protLeft < 600);
    }

    /** (#16) "48m", "2h 05m". */
    private static shortTime(secs: number): string {
        let m: int = Math.max(1, Math.ceil(secs / 60)) | 0;
        if (m < 60) {
            return m + "m";
        }
        let mm: int = m % 60;
        return ((m / 60) | 0) + "h " + (mm < 10 ? "0" : "") + mm + "m";
    }

    private static open(kind: string, all: any[]): void {
        let cols: any[] = IoMr3HeldPopup.colsOf(kind);
        let places: any[] = IoMr3HeldPopup.s_attention ? all.filter((q: any): boolean => IoMr3HeldPopup.needsAttention(kind, q)) : all;
        let shown: int = Math.max(1, Math.min(IoMr3HeldPopup.ROWS, places.length)) | 0;
        let h: int = (60 + 26 + shown * IoMr3HeldPopup.ROW_H + 56 + 30) | 0;
        let title: string = IoMr3HeldPopup.s_attention ? KEYS.Get("io_mr3_held_title_some", { "v1": places.length, "v2": all.length }) : KEYS.Get(IoMr3HeldPopup.textKey(kind, "title"), { "v1": all.length });
        let win: any = IoWin.openPanel("ioMr3Held", IoMr3HeldPopup.W, h, title);
        IoMr3HeldPopup.s_win = win;
        let mc: MovieClip = win.mc;
        let left: int = (win.left + 20) | 0;
        let top: int = (win.top + 52) | 0;
        let listTop: int = (top + 24) | 0;
        // (19 December, the list's #17: scrolled by a finger's swipe and a scrollbar too, as Map Room 2's list and MR3's
        // Targets and Find (IoScrollPane); it was the mouse wheel only, so a phone never saw past the tenth row)
        let pane: IoScrollPane = new IoScrollPane(IoMr3HeldPopup.W - 12, shown * IoMr3HeldPopup.ROW_H);
        pane.x = win.left + 6;
        pane.y = listTop;
        mc.addChild(pane);
        let list: Sprite = pane.content;
        let rowLeft: int = (left - pane.x) | 0;
        let heads: Sprite = new Sprite();
        mc.addChild(heads);
        let order: any[] = [];
        let fill = (): void => {
            while (list.numChildren > 0) {
                list.removeChildAt(0);
            }
            if (!places.length) {
                let none: TextField = IoMapUi.label(KEYS.Get(IoMr3HeldPopup.s_attention && all.length ? "io_map2_ops_attention_none" : IoMr3HeldPopup.textKey(kind, "none")), 12, 0xB8A890, false, IoMr3HeldPopup.W - 40, TextFormatAlign.CENTER);
                none.x = rowLeft;
                none.y = 6;
                list.addChild(none);
            }
            let sorted: any[] = IoMr3HeldPopup.sorted(kind, places);
            order = sorted;
            for (let i: int = 0; i < sorted.length; i++) {
                list.addChild(IoMr3HeldPopup.row(kind, sorted[i], cols, rowLeft, i * IoMr3HeldPopup.ROW_H, i, win, pane));
            }
            pane.refresh(Math.max(1, sorted.length) * IoMr3HeldPopup.ROW_H);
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
        let most: number = Math.max(0, places.length * IoMr3HeldPopup.ROW_H - shown * IoMr3HeldPopup.ROW_H);
        let below: int = (listTop + shown * IoMr3HeldPopup.ROW_H + 8) | 0;
        // (#16: Needs attention only, as Map Room 2's (QoL #324); and Repair all, as its Heal all)
        let tick: MovieClip = IoMapUi.checkbox(KEYS.Get("io_map2_ops_attention", { "v1": all.filter((q: any): boolean => IoMr3HeldPopup.needsAttention(kind, q)).length }), IoMr3HeldPopup.s_attention, (v: boolean): void => {
            IoMr3HeldPopup.s_attention = v;
            win.close();
            IoMr3HeldPopup.open(kind, all);
        }, 260, -1, 0xF2E6D0);
        tick.name = "ioMr3HeldAttention";
        tick.x = left;
        tick.y = below;
        mc.addChild(tick);
        let now: number = GLOBAL.Timestamp();
        let fixable: int = all.filter((q: any): boolean => (q.damage | 0) > 0 && !(q.attacked | 0) && !((Number(q.repairUntil) || 0) > now)).length | 0;
        if (fixable > 0) {
            let fix: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_held_repair_all", { "v1": fixable }), 170, 22, (e: MouseEvent): void => {
                PLEASEWAIT.Show(KEYS.Get("wait_processing"));
                new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "iorepair", [["how", "all"]], (r: any): void => {
                    PLEASEWAIT.Hide();
                    if (!r || r.error != 0) {
                        GLOBAL.Message(r && typeof r.error == "string" ? r.error : KEYS.Get("io_t3t_srv_conn"));
                        return;
                    }
                    win.close();
                    GLOBAL.Message(KEYS.Get("io_mr3_held_repair_started", { "v1": r.started | 0 }));
                    IoMr3HeldPopup.Show(kind);
                }, (): void => {
                    PLEASEWAIT.Hide();
                    GLOBAL.Message(KEYS.Get("io_t3t_srv_conn"));
                });
            });
            fix.name = "ioMr3HeldRepairAll";
            fix.x = win.left + IoMr3HeldPopup.W - 20 - 170;
            fix.y = below - 2;
            mc.addChild(fix);
        }
        // (19 December, the pre-launch list's #42: in one of one's own Map Room 3 places, Previous, Home and Next, as Map
        // Room 2's Outposts list has: the place before or after this one in the list's order (round from the last to the
        // first), or the main yard)
        if (IoMr3HeldPopup.inOwnPlace() && all.length > 0) {
            let step = (dir: int): void => {
                if (!order.length) {
                    return;
                }
                let here: MapRoom3Cell = GLOBAL._currentCell as MapRoom3Cell;
                let at: int = -1;
                for (let i: int = 0; i < order.length; i++) {
                    if ((order[i].x | 0) == here.cellX && (order[i].y | 0) == here.cellY) {
                        at = i;
                        break;
                    }
                }
                let to: int = at < 0 ? (dir > 0 ? 0 : order.length - 1) : ((at + dir + order.length) % order.length) | 0;
                if (to == at) {
                    GLOBAL.Message(KEYS.Get("io_mr3_held_only_one"));
                    return;
                }
                win.close();
                IoMr3HeldPopup.go(order[to], true);
            };
            let bw: int = 76;
            let bx: int = (win.left + IoMr3HeldPopup.W / 2 - (bw * 3 + 12) / 2 + 20) | 0;
            let names: any[] = [["io_t3m_op_previous", "ioMr3HeldPrev", (): void => step(-1)], ["io_t3m_op_home", "ioMr3HeldHome", (): void => {
                win.close();
                BASE.ioGoHome();
            }], ["io_t3m_op_next", "ioMr3HeldNext", (): void => step(1)]];
            for (let i: int = 0; i < names.length; i++) {
                let f: Function = names[i][2];
                let b: MovieClip = IoMapUi.button(KEYS.Get(names[i][0]), bw, 22, (e: MouseEvent): void => {
                    f();
                });
                b.name = names[i][1];
                b.x = bx + i * (bw + 6);
                b.y = below - 2;
                mc.addChild(b);
            }
        }
        let hint: TextField = IoMapUi.label(KEYS.Get(IoMr3HeldPopup.textKey(kind, "hint")) + " " + KEYS.Get("io_mr3_held_sort") + (most > 0 ? " " + KEYS.Get("io_mr3_held_scroll") : ""), 11, 0xB8A890, false, IoMr3HeldPopup.W - 40, TextFormatAlign.LEFT);
        hint.multiline = true;
        hint.wordWrap = true;
        hint.height = 34;
        hint.x = left;
        hint.y = below + 26;
        mc.addChild(hint);
    }

    /** (#42) The yard on screen is one of the player's own Map Room 3 places, opened to build in. */
    private static inOwnPlace(): boolean {
        let c: any = GLOBAL._currentCell;
        return GLOBAL.INFERNO_ONLY && BASE.ioMr3Own && GLOBAL.mode == GLOBAL.e_BASE_MODE.BUILD && c instanceof MapRoom3Cell;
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
            case "prot":
                return Math.max(0, (Number(p.protectedUntil) || 0) - GLOBAL.Timestamp());
            case "damage":
                // (attacked ones first when sorted by damage, as Map Room 2's)
                return (p.attacked | 0) > 0 ? 1000 : Number(p.damage) || 0;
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

    private static row(kind: string, p: any, cols: any[], left: int, y: int, i: int, win: any, pane: IoScrollPane = null): Sprite {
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
                    // (#16: its true damage; "Attacked!" while an attack is on; when its repairs are done)
                    let now: number = GLOBAL.Timestamp();
                    if ((p.attacked | 0) > 0) {
                        text = KEYS.Get("io_mr3_held_attacked");
                        colour = 0xFF6050;
                    } else if ((p.damage | 0) > 0 && (Number(p.repairUntil) || 0) > now) {
                        text = KEYS.Get("io_mr3_held_fixing", { "v1": p.damage | 0, "v2": IoMr3HeldPopup.shortTime(Number(p.repairUntil) - now) });
                        colour = 0x9FE0FF;
                    } else if ((p.damage | 0) > 0) {
                        text = (p.damage | 0) + "%";
                        colour = 0xFFB347;
                    }
                    break;
                case "prot":
                    let left2: number = (Number(p.protectedUntil) || 0) - GLOBAL.Timestamp();
                    text = left2 > 0 ? IoMr3HeldPopup.shortTime(left2) : "-";
                    colour = left2 > 0 ? (left2 < 600 ? 0xFFB347 : 0x9FE0FF) : colour;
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
        // (21 December: the map not opening (a raid on the yard): nothing left for its next opening to go into)
        if (!GLOBAL.ioMapOpening()) {
            MapRoom3.ioFocus = null;
            MapRoom3.ioEnterAt = null;
        }
    }
}
