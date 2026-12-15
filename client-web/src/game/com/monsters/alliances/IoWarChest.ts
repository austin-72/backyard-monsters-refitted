import * as as3 from "as3";
import { ASObject, int } from "as3";
import { ALLIANCES, BASE, GLOBAL, IoWarTab, KEYS, PLEASEWAIT, SOUNDS } from "@game";

/**
 * Inferno-only (15 December, the user's): a Blood Oath war chest collected (the mail's Collect, the War tab's). The
 * server puts in as much of each resource as the main yard's storage has room for, on the yard's save
 * (services/alliance/war.ts collectPrize); the yard shows it at once and doesn't send it again with its next save
 * (as the Soul Crucible's pour: IoCrucible.applyPour). Only in the player's own main yard, being built.
 */
export class IoWarChest extends ASObject {
    private static readonly RES: any[] = ["r1", "r2", "r3", "r4"];

    private static _busy: boolean = false;

    public static collect(prizeId: int, onDone: Function = null): void {
        if (IoWarChest._busy) {
            return;
        }
        if (GLOBAL.mode != GLOBAL.e_BASE_MODE.BUILD || !BASE.isMainYardOrInfernoMainYard) {
            GLOBAL.Message(KEYS.Get("io_war_collect_home"));
            return;
        }
        IoWarChest._busy = true;
        PLEASEWAIT.Show(KEYS.Get("msg_loading"));
        let tries: int = 0;
        let go: Function = null;
        go = (): void => {
            if (BASE._saving && tries++ < 40) {
                setTimeout(go, 250);
                return;
            }
            ALLIANCES.ioWar("collect", (r: any): void => {
                IoWarChest._busy = false;
                PLEASEWAIT.Hide();
                if (r == null || r.error) {
                    GLOBAL.Message(r && r.error ? String(r.error) : KEYS.Get("alliance_err_generic"));
                    return;
                }
                IoWarChest.apply(r.gave);
                SOUNDS.Play("chaching", 0.6);
                let got: string = IoWarTab.resources(r.gave);
                GLOBAL.Message(r.done ? KEYS.Get("io_war_collected", { "v1": got }) : KEYS.Get("io_war_collected_part", { "v1": got, "v2": IoWarTab.resources(r.left) }));
                if (onDone != null) {
                    onDone(r);
                }
            }, [["prize", prizeId]]);
        };
        if (!BASE._saving) {
            BASE.Save();
        }
        setTimeout(go, 400);
    }

    /** What the server put in the save: shown in the yard, and taken back out of the change its next save sends. */
    public static apply(gave: any): void {
        for (let i: int = 0; i < 4; i++) {
            let k: string = String(IoWarChest.RES[i]);
            let n: number = Number(gave ? gave[k] : 0) || 0;
            if (n <= 0) {
                continue;
            }
            let got: number = Number(BASE.Fund(i + 1, n, true));
            if (got > 0) {
                if (BASE._deltaResources && BASE._deltaResources[k]) {
                    BASE._deltaResources[k].Add(-got);
                }
                if (BASE._hpDeltaResources && BASE._hpDeltaResources[k] != null) {
                    BASE._hpDeltaResources[k] -= got;
                }
            }
        }
    }
}
