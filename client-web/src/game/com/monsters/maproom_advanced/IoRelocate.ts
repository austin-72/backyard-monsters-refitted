import * as as3 from "as3";
import { ASObject, int } from "as3";
import { IOErrorEvent } from "flash/events";
import { GAME, GLOBAL, IoTextPrompt, KEYS, MapRoomManager, PLEASEWAIT, URLLoaderApi } from "@game";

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
    public static Ask3(): void {
        if (IoRelocate._busy) {
            return;
        }
        GLOBAL.ioDanger(KEYS.Get("io_mr3_rl_body"), KEYS.Get("io_t3m_rl_btn"), (): void => {
            IoTextPrompt.Show(KEYS.Get("io_mr3_rl_title"), KEYS.Get("io_t3m_rl_type"), "", 12, KEYS.Get("io_t3m_rl_btn"), (typed: string): void => {
                if (String(typed).replace(/^\s+|\s+$/g, "").toUpperCase() != "RELOCATE") {
                    GLOBAL.Message(KEYS.Get("io_mr3_rl_not_moved"));
                    return;
                }
                if (IoRelocate._busy) {
                    return;
                }
                IoRelocate._busy = true;
                PLEASEWAIT.Show(KEYS.Get("wait_relocating"));
                new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "relocate", [], (data: any): void => {
                    PLEASEWAIT.Hide();
                    IoRelocate._busy = false;
                    if (!data || (data.error && data.error !== 0)) {
                        GLOBAL.Message(data && typeof data.error == "string" ? data.error : KEYS.Get("io_mr3_move_failed"));
                        return;
                    }
                    MapRoomManager.instance.ioMr3Moved();
                }, (e: any): void => {
                    PLEASEWAIT.Hide();
                    IoRelocate._busy = false;
                    GLOBAL.Message(KEYS.Get("io_mr3_move_failed"));
                });
            });
        }, null, KEYS.Get("io_danger_stay"));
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
