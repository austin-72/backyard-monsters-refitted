import * as as3 from "as3";
import { uint } from "as3";
import { BaseBuff, KEYS } from "@game";

/**
 * Inferno-only (15 December, the user's): Intel Network, the alliance power-up that watches the Blood Oath rival or a
 * Foe (server: services/alliance/war.ts). No effect on the yard: its line under the top bar's icon.
 */
export class AllianceIntelNetworkBuff extends BaseBuff {
    public static readonly ID: uint = 43;

    public $ctor(param1: string = "", param2: string = ""): void {
        super.$ctor("ap_intelnetwork");
    }

    public override get description(): string {
        return KEYS.Get("ap_intelnetwork_desc");
    }
}
