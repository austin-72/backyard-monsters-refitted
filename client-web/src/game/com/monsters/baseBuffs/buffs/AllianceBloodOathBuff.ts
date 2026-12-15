import * as as3 from "as3";
import { uint } from "as3";
import { BaseBuff, KEYS, POWERUPS } from "@game";

/**
 * Inferno-only (15 December, the user's): Blood Oath, the alliance power-up that is a war with another alliance
 * (server: services/alliance/war.ts). No effect on the yard: its line under the top bar's icon is the war's score.
 */
export class AllianceBloodOathBuff extends BaseBuff {
    public static readonly ID: uint = 42;

    public $ctor(param1: string = "", param2: string = ""): void {
        super.$ctor("ap_bloodoath");
    }

    public override get description(): string {
        let w: any = POWERUPS.ioWar;
        if (!w) {
            return KEYS.Get("ap_bloodoath_desc");
        }
        return KEYS.Get("io_war_buff_score", { "v1": String(w.rival), "v2": String(w.us | 0), "v3": String(w.them | 0) });
    }
}
