import * as as3 from "as3";
import { ASObject, int, uint } from "as3";
import { IOErrorEvent } from "flash/events";
import { MovieClip, Sprite } from "flash/display";
import { TextField } from "flash/text";
import { Point } from "flash/geom";
import { EnumYardType, GAME, GLOBAL, IoMapUi, IoScrollPane, IoTextPrompt, IoWin, KEYS, MapRoom3, MapRoomManager, PLEASEWAIT, SecNum, URLLoaderApi } from "@game";

/**
 * Inferno-only: Relocate (MR2), from the Map Room building. Warns first: the main yard is placed somewhere
 * new the way a new player is, and every outpost goes back to the wild tribes (17 December, admintester's
 * #141: the resources are kept now, and Map Room 3 is left as it was). Relocate (MR3): Ask3. The server does it (POST base/relocate, relocateAnywhere.ts); the game
 * then starts again from the new place (reloaded), so the map, outposts and resources are all fresh.
 */
export class IoRelocate extends ASObject {
    private static _busy: boolean = false;

    public static Ask(): void {
        if (IoRelocate._busy) {
            return;
        }
        // (QoL #493, 14 October: the monsters housed in the outposts are named too, from the server's count, and
        // the player types RELOCATE to confirm)
        IoRelocate._busy = true;
        PLEASEWAIT.Show(KEYS.Get("msg_loading"));
        new URLLoaderApi().load(GLOBAL._mapURL + "myoutposts", [], (response: any): void => {
            PLEASEWAIT.Hide();
            IoRelocate._busy = false;
            let list: any[] = response && !response.error ? as3.as(response.outposts, Array) || [] : null;
            IoRelocate.AskWith(list);
        }, (e: IOErrorEvent): void => {
            PLEASEWAIT.Hide();
            IoRelocate._busy = false;
            IoRelocate.AskWith(null);
        });
    }

    private static AskWith(list: any[]): void {
        let outposts: int = list ? list.length | 0 : GLOBAL._mapOutpost ? GLOBAL._mapOutpost.length | 0 : 0;
        let housed: int = 0;
        for (let o of as3.values(list || [])) {
            housed += o.monsters | 0;
        }
        let lost: string = outposts == 0 ? "" : KEYS.Get(outposts == 1 ? "io_t3m_rl_lost_one" : "io_t3m_rl_lost_n", { "v1": outposts }) + (housed > 0 ? KEYS.Get("io_t3m_rl_housed_" + (housed == 1 ? "one" : "n") + (outposts == 1 ? "_it" : "_them"), { "v1": GLOBAL.FormatNumber(housed) }) : "");
        GLOBAL.ioDanger(KEYS.Get("io_t3m_rl_body", { "v1": lost ? KEYS.Get("io_t3m_rl_and", { "v1": lost }) : "" }), KEYS.Get("io_t3m_rl_btn"), (): void => {
            IoTextPrompt.Show(KEYS.Get("io_t3m_rl_title"), KEYS.Get("io_t3m_rl_type"), "", 12, KEYS.Get("io_t3m_rl_btn"), (typed: string): void => {
                if (String(typed).replace(/^\s+|\s+$/g, "").toUpperCase() != "RELOCATE") {
                    GLOBAL.Message(KEYS.Get("io_t3m_rl_not_moved"));
                    return;
                }
                IoRelocate.Go();
            });
        }, null, KEYS.Get("io_danger_stay"));
    }

    /**
     * Inferno-only (17 December, admintester's #141 and #142: "Relocate (MR3)", in the Map Room building, in place of
     * Map Room 3's Move Home): the Map Room 3 home moves somewhere free (once a day), and every place held there
     * (resource outposts, strongholds, defenders) goes back to the wild; the resources and Map Room 2's outposts stay
     * (POST worldmapv3/relocate: services/maproom/v3/ioMr3.ts moveMr3Home). Then Map Room 3 opens at the new home.
     */
    /** (admintester's #212) the move window opened from the map (a home's card): no "somewhere new" there. */
    private static _fromMap: boolean = false;

    public static Ask3(fromMap: boolean = false): void {
        if (IoRelocate._busy) {
            return;
        }
        IoRelocate._fromMap = fromMap;
        // (19 December, the pre-launch list's #19, #28 and #32: what a move costs is asked first (worldmapv3/iomoveinfo):
        // the places held, named before anything is chosen; then three ways to move: somewhere new or next to an alliance
        // member (free; every place held goes back to the wild, as Relocate), or next to one of your own places, keeping
        // everything, for 30M of each resource)
        IoRelocate._busy = true;
        PLEASEWAIT.Show(KEYS.Get("msg_loading"));
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "iomoveinfo", [], (info: any): void => {
            PLEASEWAIT.Hide();
            IoRelocate._busy = false;
            if (!info || (info.error && info.error !== 0)) {
                GLOBAL.Message(info && typeof info.error == "string" ? info.error : KEYS.Get("io_mr3_move_failed"));
                return;
            }
            IoRelocate.Choose3(info);
        }, (e: any): void => {
            PLEASEWAIT.Hide();
            IoRelocate._busy = false;
            GLOBAL.Message(KEYS.Get("io_mr3_move_failed"));
        });
    }

    /** (#19) "2 strongholds (up to level 40), 5 resource outposts and 3 defenders", or "" for none. */
    private static lost3(info: any): string {
        let parts: any[] = [];
        if ((info.s | 0) > 0) {
            parts.push(KEYS.Get("io_mr3_rl_lose_s", { "v1": info.s | 0, "v2": info.stop | 0 }));
        }
        if ((info.r | 0) > 0) {
            parts.push(KEYS.Get("io_mr3_rl_lose_r", { "v1": info.r | 0, "v2": info.rtop | 0 }));
        }
        if ((info.d | 0) > 0) {
            parts.push(KEYS.Get("io_mr3_rl_lose_d", { "v1": info.d | 0 }));
        }
        return parts.join(", ");
    }

    private static Choose3(info: any): void {
        let mates: any[] = as3.as(info.mates, Array) || [];
        let own: any[] = as3.as(info.own, Array) || [];
        let lost: string = IoRelocate.lost3(info);
        let W: int = 560;
        let H: int = 470;
        let win: any = IoWin.openPanel("ioMr3Move", W, H, KEYS.Get("io_mr3_rl_panel"));
        let mc: MovieClip = win.mc;
        let x0: int = (win.left + 22) | 0;
        let y: int = (win.top + 50) | 0;
        let inner: int = W - 44;
        let text = (t: string, size: int, colour: uint, bold: boolean = false): TextField => {
            let f: TextField = IoMapUi.label(t, size, colour, bold, inner);
            f.multiline = true;
            f.wordWrap = true;
            f.htmlText = t;
            f.height = f.textHeight + 6;
            f.x = x0;
            f.y = y;
            mc.addChild(f);
            y += f.height + 2;
            return f;
        };
        if ((info.wait | 0) > 0) {
            text(KEYS.Get("io_mr3_rl_wait", { "v1": info.wait | 0 }), 11, 0xFFB347);
        }
        text(lost ? KEYS.Get("io_mr3_rl_holding", { "v1": lost }) : KEYS.Get("io_mr3_rl_holding_none"), 11, 0xF2E6D0);
        y += 4;
        // somewhere new (admintester's #212: only from the Map Room building in the main yard, not from the map)
        if (!IoRelocate._fromMap) {
            text("<b>" + KEYS.Get("io_mr3_rl_new_t") + "</b> " + KEYS.Get(lost ? "io_mr3_rl_new_lose" : "io_mr3_rl_new_free"), 11, 0xE8C8A0);
            let bNew: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_rl_new_btn"), 180, 24, (e: any): void => {
                win.close();
                IoRelocate.Confirm3(lost, [], KEYS.Get("io_mr3_rl_new_t").replace(/\s*[:\uFF1A]\s*$/, ""));
            });
            bNew.name = "ioMr3MoveNew";
            bNew.x = x0;
            bNew.y = y;
            mc.addChild(bNew);
            y += 32;
        }
        // next to an alliance member
        text("<b>" + KEYS.Get("io_mr3_rl_ally_t") + "</b> " + KEYS.Get(mates.length ? (lost ? "io_mr3_rl_ally_lose" : "io_mr3_rl_ally_free") : "io_mr3_rl_ally_none"), 11, 0xE8C8A0);
        let list = (rows: any[], label: Function, pick: Function, name: string): void => {
            if (!rows.length) {
                return;
            }
            let shown: int = Math.min(3, rows.length) | 0;
            let pane: IoScrollPane = new IoScrollPane(inner, shown * 26);
            pane.x = x0;
            pane.y = y;
            mc.addChild(pane);
            for (let i: int = 0; i < rows.length; i++) {
                let r: any = rows[i];
                let line: Sprite = new Sprite();
                line.y = i * 26;
                if (i % 2 == 0) {
                    line.graphics.beginFill(0xFFFFFF, 0.05);
                    line.graphics.drawRect(0, 0, pane.innerWidth, 26);
                    line.graphics.endFill();
                }
                let t: TextField = IoMapUi.label(String(label(r)), 11, 0xF2E6D0, false, pane.innerWidth - 170);
                t.x = 6;
                t.y = 4;
                line.addChild(t);
                // (admintester's #211: Show me: the map at that place, to see roughly where the new home would be)
                let show: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_rl_show"), 74, 20, (e: any): void => {
                    if (pane.dragged) {
                        return;
                    }
                    win.close();
                    IoRelocate.showAt(r.x | 0, r.y | 0);
                });
                show.name = name + "Show" + i;
                show.x = pane.innerWidth - 156;
                show.y = 3;
                line.addChild(show);
                let go: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_rl_go"), 70, 20, (e: any): void => {
                    if (pane.dragged) {
                        return;
                    }
                    win.close();
                    pick(r);
                });
                go.name = name + i;
                go.x = pane.innerWidth - 76;
                go.y = 3;
                line.addChild(go);
                pane.content.addChild(line);
            }
            pane.refresh(rows.length * 26);
            y += shown * 26 + 8;
        };
        list(mates, (m: any): string => KEYS.Get("io_mr3_rl_ally_row", { "v1": String(m.n), "v2": GLOBAL.ioCoord(m.x | 0) + ", " + GLOBAL.ioCoord(m.y | 0) }), (m: any): void => {
            IoRelocate.Confirm3(lost, [["mode", "ally"], ["uid", m.uid | 0]], KEYS.Get("io_mr3_rl_ally_to", { "v1": String(m.n) }));
        }, "ioMr3MoveAlly");
        y += 4;
        // next to one of your own places, keeping everything (#32)
        let price: number = Number(info.price) || 30000000;
        text("<b>" + KEYS.Get("io_mr3_rl_own_t") + "</b> " + KEYS.Get(own.length ? "io_mr3_rl_own_d" : "io_mr3_rl_own_none", { "v1": GLOBAL.FormatNumber(price) }), 11, 0xE8C8A0);
        list(own, (o: any): string => KEYS.Get("io_mr3_rl_own_row", { "v1": KEYS.Get((o.t | 0) == EnumYardType.STRONGHOLD ? "mr3_stronghold_cell_name" : "mr3_resource_cell_name"), "v2": o.l | 0, "v3": GLOBAL.ioCoord(o.x | 0) + ", " + GLOBAL.ioCoord(o.y | 0) }), (o: any): void => {
            for (let k: int = 1; k <= 4; k++) {
                if (GLOBAL._resources["r" + k].Get() < price) {
                    GLOBAL.Message(KEYS.Get("io_mr3_rl_own_cant", { "v1": GLOBAL.FormatNumber(price) }));
                    return;
                }
            }
            GLOBAL.Message(KEYS.Get("io_mr3_rl_own_ask", { "v1": GLOBAL.FormatNumber(price), "v2": GLOBAL.ioCoord(o.x | 0) + ", " + GLOBAL.ioCoord(o.y | 0) }), KEYS.Get("io_mr3_rl_own_btn"), (): void => {
                IoRelocate.Send3([["mode", "own"], ["x", o.x | 0], ["y", o.y | 0]], price);
            });
        }, "ioMr3MoveOwn");
    }

    /** (admintester's #211) Map Room 3 at (x, y): moved there when open, else opened there. */
    private static showAt(x: int, y: int): void {
        let w: any = MapRoom3.mapRoom3Window;
        if (GLOBAL.isMapOpen() && MapRoomManager.instance.isInMapRoom3 && w) {
            w.ioJumpTo(new Point(x, y));
            return;
        }
        MapRoom3.ioFocus = new Point(x, y);
        GLOBAL.ShowMap(null, 3);
    }

    /** (#19) Relocate's danger and the typed RELOCATE (only when places would go: else straight on), then the move. */
    private static Confirm3(lost: string, params: any[], where: string): void {
        if (!lost) {
            IoRelocate.Send3(params, 0);
            return;
        }
        GLOBAL.ioDanger(KEYS.Get("io_mr3_rl_body2", { "v1": where, "v2": lost }), KEYS.Get("io_t3m_rl_btn"), (): void => {
            IoTextPrompt.Show(KEYS.Get("io_mr3_rl_title"), KEYS.Get("io_t3m_rl_type"), "", 12, KEYS.Get("io_t3m_rl_btn"), (typed: string): void => {
                if (String(typed).replace(/^\s+|\s+$/g, "").toUpperCase() != "RELOCATE") {
                    GLOBAL.Message(KEYS.Get("io_mr3_rl_not_moved"));
                    return;
                }
                IoRelocate.Send3(params, 0);
            });
        }, null, KEYS.Get("io_danger_stay"));
    }

    private static Send3(params: any[], price: number): void {
        if (IoRelocate._busy) {
            return;
        }
        IoRelocate._busy = true;
        PLEASEWAIT.Show(KEYS.Get("wait_relocating"));
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "relocate", params, (data: any): void => {
            PLEASEWAIT.Hide();
            IoRelocate._busy = false;
            if (!data || (data.error && data.error !== 0)) {
                GLOBAL.Message(data && typeof data.error == "string" ? data.error : KEYS.Get("io_mr3_move_failed"));
                return;
            }
            // (#32: the price taken here too, as the attack's price is (the server took it), so the yard's next save
            // doesn't put it back)
            let paid: number = Number(data.paid) || 0;
            if (paid > 0) {
                for (let k: int = 1; k <= 4; k++) {
                    let have: SecNum = as3.cast(GLOBAL._resources["r" + k], SecNum);
                    GLOBAL._resources["r" + k] = new SecNum(Math.max(0, have.Get() - paid));
                }
            }
            // (#19: what happened, said)
            let at: string = data.home && data.home.length == 2 ? GLOBAL.ioCoord(data.home[0] | 0) + ", " + GLOBAL.ioCoord(data.home[1] | 0) : "";
            // (19 December, the overnight hunt: said once Map Room 3 is open again: shown here, the yard's reload cleared it)
            MapRoomManager.ioAfterOpen = { "msg": (data.released | 0) > 0 ? KEYS.Get("io_mr3_rl_done_lost", { "v1": data.released | 0, "v2": at }) : KEYS.Get("io_mr3_rl_done", { "v1": at }), "x": data.home && data.home.length == 2 ? data.home[0] | 0 : -1, "y": data.home && data.home.length == 2 ? data.home[1] | 0 : -1 };
            MapRoomManager.instance.ioMr3Moved();
        }, (e: any): void => {
            // (#19: no answer: the move may well have happened; Map Room 3 opened again to see, not "try again" (a second
            // move), as Map Room 2's Relocate (QoL #449))
            PLEASEWAIT.Hide();
            IoRelocate._busy = false;
            GLOBAL.Message(KEYS.Get("io_mr3_rl_no_answer"));
            MapRoomManager.instance.ioMr3Moved();
        });
    }

    private static Go(): void {
        if (IoRelocate._busy) {
            return;
        }
        IoRelocate._busy = true;
        PLEASEWAIT.Show(KEYS.Get("wait_relocating"));
        new URLLoaderApi().load(GLOBAL._baseURL + "relocate", [["confirm", "1"]], IoRelocate.Done, IoRelocate.Failed);
    }

    private static Done(data: any): void {
        PLEASEWAIT.Hide();
        if (data.error != 0) {
            IoRelocate._busy = false;
            GLOBAL.Message(String(data.error));
            return;
        }
        let where: string = data.coords && data.coords.length == 2 ? KEYS.Get("io_t3m_rl_to", { "v1": data.coords[0] | 0, "v2": data.coords[1] | 0 }) : "";
        // Stopped until it starts again from the new place: nothing more is saved from the old one.
        GLOBAL.Halt();
        GLOBAL.Message(KEYS.Get("io_t3m_rl_done", { "v1": where }), KEYS.Get("btn_ok"), IoRelocate.Reload);
    }

    private static Reload(): void {
        GAME.ioReload(true);
    }

    /**
     * No answer (QoL #449): the server may well have moved the yard before the line dropped, so "try again" invited
     * a second relocation, and the old yard kept saving over the new one meanwhile. The game stops and reloads to see.
     */
    private static Failed(e: IOErrorEvent): void {
        PLEASEWAIT.Hide();
        GLOBAL.Halt();
        GLOBAL.Message(KEYS.Get("io_t3m_rl_no_answer"), KEYS.Get("io_t3m_rl_reload"), IoRelocate.Reload);
    }
}
