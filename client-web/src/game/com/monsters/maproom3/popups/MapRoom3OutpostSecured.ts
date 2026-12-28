import * as as3 from "as3";
import { int } from "as3";
import { MouseEvent } from "flash/events";
import { BASE, EnumYardType, GLOBAL, KEYS, MapRoom3Tutorial, MapRoomManager, TUTORIAL, popup_outpost_secured } from "@game";

export class MapRoom3OutpostSecured extends popup_outpost_secured {
    static {
        as3.fields(this, { m_nCellType: 0 });
    }

    protected m_nCellType: int;

    public $ctor(param1?: int, param2?: any): void {
        super.$ctor();
        this.setup(param1, param2);
    }

    public setup(param1: int, param2: any): void {
        this.m_nCellType = param1;
        let t: string[] = MapRoom3OutpostSecured.ioTexts(param1, param2);
        if (t) {
            this.tfTitle.htmlText = t[0];
            this.tfBody.htmlText = t[1];
        }
        if (TUTORIAL._stage < 120) {
            TUTORIAL._stage = 120;
        }
        if (TUTORIAL._stage > 120) {
            this.mcEnter.addEventListener(MouseEvent.CLICK, as3.bind(this, this.enterOutpost), false, 0, true);
        }
        this.mcMap.addEventListener(MouseEvent.CLICK, as3.bind(this, this.openMap), false, 0, true);
        if (TUTORIAL._stage > 120) {
            this.mcEnter.SetupKey("btn_enteroutpost");
        } else {
            this.mcEnter.visible = this.mcEnter.enabled = this.mcEnter.Enabled = false;
        }
        if (TUTORIAL._stage > 120) {
            this.mcMap.SetupKey("btn_openmap");
        } else {
            this.mcMap.SetupKey("btn_returnhome");
        }
        this.mcFrame.Setup(false);
    }

    private openMap(param1: MouseEvent): void {
        // (Inferno-only, 16 December: taken from Map Room 3: home, then Map Room 3 again, as the attack's own Open Map
        // (ATTACK); this opened Map Room 2)
        if (GLOBAL.INFERNO_ONLY && BASE.ioFromMr3) {
            // (admintester's #210: Map Room 3 straight away)
            MapRoomManager.instance.ioBackToMr3();
            return;
        }
        if (TUTORIAL._stage > 120) {
            GLOBAL.ShowMap();
        } else {
            MapRoom3Tutorial.instance.advance();
            BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.MAIN_YARD);
        }
    }

    private enterOutpost(param1: MouseEvent): void {
        let _loc2_: int = 0;
        BASE.LoadBase(null, 0, BASE._baseID, GLOBAL.e_BASE_MODE.BUILD, false, this.m_nCellType, _loc2_);
    }

    /**
     * The title and words for a place taken on Map Room 3 (type: EnumYardType, data: the save's takeover), or null.
     * (Inferno-only, 16 December evening: also the attack's own result popup's, popup_attackend.ioTaken, so a
     * place taken from Map Room 3 has one result popup, not two.)
     */
    public static ioTexts(param1: int, param2: any): string[] {
        if (!param2) {
            return null;
        }
        switch (param1) {
            case EnumYardType.RESOURCE:
                // (Inferno-only, 16 December: the server's own numbers (io): of each resource an hour into the main yard)
                if (GLOBAL.INFERNO_ONLY && param2.io) {
                    return [KEYS.Get("ro_taken_title"), KEYS.Get("io_mr3_ro_taken_desc", { "v1": param2.level, "v2": GLOBAL.FormatNumber(Number(param2.productionRate)), "v3": GLOBAL.FormatNumber(Math.floor(Number(param2.capacity) * BASE.ioYardPacking)), "v4": param2.range })];
                }
                return [KEYS.Get("ro_taken_title"), KEYS.Get("ro_taken_desc", { "v1": param2.level, "v2": GLOBAL.FormatNumber(param2.productionRate * 60), "v3": GLOBAL.FormatNumber(Math.floor(Number(param2.capacity) * BASE.ioYardPacking)), "v4": param2.range })];
            case EnumYardType.STRONGHOLD:
                return [KEYS.Get("sh_taken_title"), KEYS.Get("sh_taken_desc", { "v1": param2.level, "v2": param2.monsterBonus, "v3": param2.towerBonus, "v4": param2.range })];
            case EnumYardType.FORTIFICATION:
                if (param2.fortified) {
                    return [KEYS.Get("opd_controlled_taken_title"), KEYS.Get("opd_controled_taken_desc", { "v1": MapRoom3OutpostSecured.getAdjacentCellCopy(param2.fortified | 0) })];
                }
                return [KEYS.Get("opd_notcontrolled_taken_title"), KEYS.Get("opd_notcontroled_taken_desc", { "v1": MapRoom3OutpostSecured.getAdjacentCellCopy(param2.weakened | 0) })];
        }
        return null;
    }

    private static getAdjacentCellCopy(param1: int): string {
        switch (param1) {
            case EnumYardType.RESOURCE:
                return KEYS.Get("nwm_resource");
            case EnumYardType.STRONGHOLD:
                return KEYS.Get("nwm_stronghold");
            case EnumYardType.PLAYER:
                return KEYS.Get("nwm_mainyard");
            default:
                return "cell";
        }
    }
}
