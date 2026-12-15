import * as as3 from "as3";
import { ASObject, int } from "as3";
import { Bitmap, BitmapData, MovieClip, Sprite } from "flash/display";
import { TextField, TextFormat, TextFormatAlign } from "flash/text";
import { ALLIANCES, AllianceArmamentBuff, AllianceBloodOathBuff, AllianceBuildersGuildBuff, AllianceIntelNetworkBuff, AllianceConquestBuff, AllianceDeclareWarBuff, AllianceHarvestMoonBuff, BASE, BaseBuffHandler, Console, GLOBAL, ImageCache, LOGIN, SecNum, UI2, ui_buffIcon_CLIP } from "@game";

export class POWERUPS extends ASObject {
    public static _powerups: any = null;

    public static _attpowerups: any = null;

    public static _powerupProps: any = null;

    public static _mypowerups: any = null;

    public static OFFENSE: boolean = false;

    public static DEFENSE: boolean = false;

    public static NORMAL: boolean = false;

    public static readonly ALLIANCE_TYPE_DEFENSE: string = "DEFENSE";

    public static readonly ALLIANCE_ARMAMENT: string = "ap_armament";

    public static readonly ALLIANCE_CONQUEST: string = "ap_conquest";

    public static readonly ALLIANCE_DECLAREWAR: string = "ap_declarewar";

    /** Inferno-only (22 October): every member's harvesters make 25% more (the stronger of it and Production Overdrive). */
    public static readonly ALLIANCE_HARVESTMOON: string = "ap_harvestmoon";

    /** Inferno-only (22 October): every member's builds and upgrades take 15% less time (the stronger of it and Sharper Tools). */
    public static readonly ALLIANCE_BUILDERSGUILD: string = "ap_buildersguild";

    /** Harvest Moon's production, times. */
    /** Inferno-only (15 December): Blood Oath (a war with another alliance) and Intel Network (server: war.ts). */
    public static readonly ALLIANCE_BLOODOATH: string = "ap_bloodoath";

    public static readonly ALLIANCE_INTELNETWORK: string = "ap_intelnetwork";

    /** Inferno-only (15 December): the war now, from the yard's power-ups: { rival, us, them, ends }, or null. */
    public static ioWar: any = null;

    /** Inferno-only (15 December): the alliance the player's alliance's Intel Network watches now (0: none). */
    public static ioIntelTarget: int = 0;

    public static readonly HARVEST_MOON_MUL: number = 1.25;

    /** Builders' Guild's build and upgrade times, times. */
    public static readonly BUILDERS_GUILD_MUL: number = 0.85;

    public static readonly _expireRealTime: boolean = false;

    public static readonly _updateOnPage: boolean = true;

    public static _testToggleOffPowers: boolean = false;

    public $ctor(): void {
        super.$ctor();
    }

    public static Setup(param1: any[] = null, param2: any[] = null, param3: boolean = false): void {
        let _loc4_: int = 0;
        let _loc5_: SecNum = null;
        if (!POWERUPS._powerupProps) {
            POWERUPS._powerupProps = new Object();
            POWERUPS._powerupProps[POWERUPS.ALLIANCE_ARMAMENT] = { "id": 1, "endtime": 0, "duration": 0, "cooldown": 0, "mod": POWERUPS.PowArmament };
            POWERUPS._powerupProps[POWERUPS.ALLIANCE_CONQUEST] = { "id": 1, "endtime": 0, "duration": 0, "cooldown": 0, "mod": POWERUPS.PowConquest };
            POWERUPS._powerupProps[POWERUPS.ALLIANCE_DECLAREWAR] = { "id": 1, "endtime": 0, "duration": 0, "cooldown": 0, "mod": POWERUPS.PowDeclareWar };
            POWERUPS._powerupProps[POWERUPS.ALLIANCE_HARVESTMOON] = { "id": 1, "endtime": 0, "duration": 0, "cooldown": 0, "mod": POWERUPS.PowHarvestMoon };
            POWERUPS._powerupProps[POWERUPS.ALLIANCE_BUILDERSGUILD] = { "id": 1, "endtime": 0, "duration": 0, "cooldown": 0, "mod": POWERUPS.PowBuildersGuild };
            POWERUPS._powerupProps[POWERUPS.ALLIANCE_BLOODOATH] = { "id": 1, "endtime": 0, "duration": 0, "cooldown": 0, "mod": POWERUPS.ioPowNone };
            POWERUPS._powerupProps[POWERUPS.ALLIANCE_INTELNETWORK] = { "id": 1, "endtime": 0, "duration": 0, "cooldown": 0, "mod": POWERUPS.ioPowNone };
            if (!POWERUPS._powerups) {
                POWERUPS._powerups = new Object();
            }
            if (!POWERUPS._attpowerups) {
                POWERUPS._attpowerups = new Object();
            }
            if (!POWERUPS._mypowerups) {
                POWERUPS._mypowerups = new Object();
            }
        }
        POWERUPS.GetMode();
        POWERUPS.Clear(param3);
        if (POWERUPS._testToggleOffPowers || !POWERUPS._updateOnPage) {
            return;
        }
        if (param1) {
            // (Inferno-only, 15 December: Blood Oath's war and Intel Network's target, sent with them)
            if (GLOBAL.INFERNO_ONLY) {
                POWERUPS.ioTakeWar(param1);
            }
            _loc4_ = 0;
            while (_loc4_ < param1.length) {
                if (Boolean(param1[_loc4_].id) && Boolean(param1[_loc4_].endtime)) {
                    (_loc5_ = new SecNum(0)).Set(Number(param1[_loc4_].endtime));
                    POWERUPS._powerups[param1[_loc4_].id] = { "name": param1[_loc4_].id, "endtime": _loc5_ };
                    if (POWERUPS.DEFENSE) {
                        POWERUPS._mypowerups[param1[_loc4_].id] = { "name": param1[_loc4_].id, "endtime": _loc5_ };
                    }
                }
                _loc4_++;
            }
        }
        if (param2) {
            _loc4_ = 0;
            while (_loc4_ < param2.length) {
                if (Boolean(param2[_loc4_].id) && Boolean(param2[_loc4_].endtime)) {
                    (_loc5_ = new SecNum(0)).Set(Number(param2[_loc4_].endtime));
                    POWERUPS._attpowerups[param2[_loc4_].id] = { "name": param2[_loc4_].id, "endtime": _loc5_ };
                    if (POWERUPS.OFFENSE) {
                        POWERUPS._mypowerups[param2[_loc4_].id] = { "name": param2[_loc4_].id, "endtime": _loc5_ };
                    } else if (POWERUPS.NORMAL) {
                        POWERUPS._mypowerups[param2[_loc4_].id] = { "name": param2[_loc4_].id, "endtime": _loc5_ };
                    }
                }
                _loc4_++;
            }
        }
        POWERUPS.ioAddBuffs();
        if (POWERUPS._ioRedraw) {
            POWERUPS._ioRedraw = false;
            if (UI2._top && !BASE.usesInfernoBackend) {
                UI2._top.DisplayBuffs();
            }
        }
    }

    /**
     * Inferno-only (15 December): Blood Oath's war (its rival and scores) and Intel Network's target, from the running
     * power-ups' rows (the yard's load, a save's answer; ioFromRows's, from the Power-ups tab). A list without them
     * clears them.
     */
    public static ioTakeWar(rows: any[]): void {
        let war: any = null;
        let intel: int = 0;
        for (let r of as3.values(rows)) {
            if (!r || !r.id) {
                return;
            }
            if (r.id == POWERUPS.ALLIANCE_BLOODOATH && r.war) {
                war = r.war;
            }
            if (r.id == POWERUPS.ALLIANCE_INTELNETWORK && r.target) {
                intel = r.target | 0;
            }
        }
        let was: string = POWERUPS.ioWar ? (POWERUPS.ioWar.us | 0) + "-" + (POWERUPS.ioWar.them | 0) + String(POWERUPS.ioWar.rival) : "";
        let now: string = war ? (war.us | 0) + "-" + (war.them | 0) + String(war.rival) : "";
        POWERUPS.ioWar = war;
        POWERUPS.ioIntelTarget = intel;
        // (the score on the top bar's icon redrawn when it changed, once the list is taken: Setup's end)
        if (was != now) {
            POWERUPS._ioRedraw = true;
        }
    }

    private static _ioRedraw: boolean = false;

    /**
     * Inferno-only (26 October): the running power-ups of the alliance of the yard being attacked, when it is another
     * player's (base/load's io_defpowerups): its Armament defends it in the attacker's game, which plays the defence.
     * (Its Armament was only ever put on in its owner's own game.)
     */
    public static _ioDefend: any[] = null;

    /** The yard being attacked has its alliance's Armament running. */
    public static ioDefArmament(): boolean {
        if (!GLOBAL.INFERNO_ONLY || !POWERUPS._ioDefend) {
            return false;
        }
        for (let p of as3.values(POWERUPS._ioDefend)) {
            if (p && p.id == POWERUPS.ALLIANCE_ARMAMENT && Number(p.endtime) > GLOBAL.Timestamp()) {
                return true;
            }
        }
        return false;
    }

    /**
     * Inferno-only (26 October, the user's: "Make sure that every alliance power up ... actually works"): the power-ups'
     * buffs again once the yard is built (BaseBuffHandler.initialize, after BASE.ProcessD's buildings). The load's
     * Setup came before the yard's buildings were made, and on the first load of a session before the buffs could be
     * had at all: Armament's extra hit points and trap damage went on no building. Armament is taken off and put on
     * again, over the buildings there now: the player's own yard's in its own game, or (attacking another player) the
     * defender's when its alliance runs Armament.
     */
    public static ioRebuff(): void {
        if (!GLOBAL.INFERNO_ONLY || !POWERUPS._powerupProps) {
            return;
        }
        POWERUPS.GetMode();
        BaseBuffHandler.instance.ioRemoveBuffByID(AllianceArmamentBuff.ID);
        POWERUPS.ioAddBuffs();
        if (POWERUPS.OFFENSE && POWERUPS.ioDefArmament() && !BaseBuffHandler.instance.getBuffByID(AllianceArmamentBuff.ID)) {
            BaseBuffHandler.instance.addBuffByID(AllianceArmamentBuff.ID);
        }
    }

    /** The running power-ups' buffs not had yet (Armament: in the player's own yard). */
    private static ioAddBuffs(): void {
        if (POWERUPS.CheckPowers(POWERUPS.ALLIANCE_ARMAMENT) && POWERUPS.DEFENSE && !BaseBuffHandler.instance.getBuffByID(AllianceArmamentBuff.ID)) {
            BaseBuffHandler.instance.addBuffByID(AllianceArmamentBuff.ID);
        }
        if (Boolean(POWERUPS.CheckPowers(POWERUPS.ALLIANCE_CONQUEST)) && !BaseBuffHandler.instance.getBuffByID(AllianceConquestBuff.ID)) {
            BaseBuffHandler.instance.addBuffByID(AllianceConquestBuff.ID);
        }
        if (Boolean(POWERUPS.CheckPowers(POWERUPS.ALLIANCE_DECLAREWAR)) && !BaseBuffHandler.instance.getBuffByID(AllianceDeclareWarBuff.ID)) {
            BaseBuffHandler.instance.addBuffByID(AllianceDeclareWarBuff.ID);
        }
        // (Inferno-only, 22 October: their descriptions for the top bar's icons)
        if (GLOBAL.INFERNO_ONLY && Boolean(POWERUPS.CheckPowers(POWERUPS.ALLIANCE_HARVESTMOON)) && !BaseBuffHandler.instance.getBuffByID(AllianceHarvestMoonBuff.ID)) {
            BaseBuffHandler.instance.addBuffByID(AllianceHarvestMoonBuff.ID);
        }
        if (GLOBAL.INFERNO_ONLY && Boolean(POWERUPS.CheckPowers(POWERUPS.ALLIANCE_BUILDERSGUILD)) && !BaseBuffHandler.instance.getBuffByID(AllianceBuildersGuildBuff.ID)) {
            BaseBuffHandler.instance.addBuffByID(AllianceBuildersGuildBuff.ID);
        }
        // (Inferno-only, 15 December: the war power-ups: their lines for the top bar's icons)
        if (GLOBAL.INFERNO_ONLY && Boolean(POWERUPS.CheckPowers(POWERUPS.ALLIANCE_BLOODOATH)) && !BaseBuffHandler.instance.getBuffByID(AllianceBloodOathBuff.ID)) {
            BaseBuffHandler.instance.addBuffByID(AllianceBloodOathBuff.ID);
        }
        if (GLOBAL.INFERNO_ONLY && Boolean(POWERUPS.CheckPowers(POWERUPS.ALLIANCE_INTELNETWORK)) && !BaseBuffHandler.instance.getBuffByID(AllianceIntelNetworkBuff.ID)) {
            BaseBuffHandler.instance.addBuffByID(AllianceIntelNetworkBuff.ID);
        }
    }

    /**
     * Inferno-only (28 November, 72's #50): the alliance window's power-up rows just answered (a start or a plan), put
     * to the player's own yard straight away: its running ones (active, not run out) become the yard's power-ups, so
     * the top bar's icon and the buff show at once, not only at the next save's answer (up to half a minute later).
     */
    public static ioFromRows(rows: any[]): void {
        if (!GLOBAL.INFERNO_ONLY || !rows || GLOBAL.mode != GLOBAL.e_BASE_MODE.BUILD || BASE.usesInfernoBackend || String(BASE._userID) != String(LOGIN._playerID)) {
            return;
        }
        let now: number = GLOBAL.Timestamp();
        let list: any[] = [];
        for (let r of as3.values(rows)) {
            if (r && r.active && r.type && Number(r.endTime) > now) {
                // (15 December: Blood Oath's war kept as last known, Intel Network's target from the row)
                list.push({ "id": String(r.type), "endtime": Number(r.endTime), "war": String(r.type) == POWERUPS.ALLIANCE_BLOODOATH ? (POWERUPS.ioWar || (r.target_name ? { "rival": String(r.target_name), "us": 0, "them": 0, "ends": Number(r.endTime) } : null)) : null, "target": r.target | 0 });
            }
        }
        POWERUPS.Setup(list, null, false);
        if (UI2._top) {
            UI2._top.DisplayBuffs();
        }
    }

    /**
     * The top bar's (and the map's) little icon for a running power-up: the stock clip's frame for the first three; for
     * the Inferno's own (22 October: Harvest Moon, Builders' Guild), its tab icon (alliances/<id>_icon.jpg) at 32 x 32
     * in a clip of its own (the stock clip has no frame for them).
     */
    public static ioBuffIcon(name: string): MovieClip {
        if (name != POWERUPS.ALLIANCE_HARVESTMOON && name != POWERUPS.ALLIANCE_BUILDERSGUILD && name != POWERUPS.ALLIANCE_BLOODOATH && name != POWERUPS.ALLIANCE_INTELNETWORK) {
            let clip: MovieClip = new ui_buffIcon_CLIP();
            clip.gotoAndStop(name);
            return clip;
        }
        let mc: MovieClip = new MovieClip();
        mc.graphics.beginFill(0x1A0C06, 1);
        mc.graphics.drawRoundRect(0, 0, 32, 32, 6, 6);
        mc.graphics.endFill();
        ImageCache.GetImageWithCallBack("alliances/" + name + "_icon.jpg", (k: string, bmd: BitmapData): void => {
            if (!bmd || bmd.width <= 0) {
                return;
            }
            let bm: Bitmap = new Bitmap(bmd);
            bm.smoothing = true;
            bm.scaleX = 30 / bmd.width;
            bm.scaleY = 30 / bmd.height;
            bm.x = 1;
            bm.y = 1;
            mc.addChildAt(bm, 0);
        });
        // (Inferno-only, 15 December: Blood Oath's icon carries the war's score: ours, theirs)
        if (name == POWERUPS.ALLIANCE_BLOODOATH && POWERUPS.ioWar) {
            let strip: Sprite = new Sprite();
            strip.graphics.beginFill(0x000000, 0.72);
            strip.graphics.drawRect(0, 20, 32, 12);
            strip.graphics.endFill();
            let t: TextField = new TextField();
            t.selectable = false;
            t.mouseEnabled = false;
            t.width = 32;
            t.height = 14;
            t.y = 18;
            let f: TextFormat = new TextFormat("Verdana", 9, 0xFFE3A0, true);
            f.align = TextFormatAlign.CENTER;
            t.defaultTextFormat = f;
            t.text = (POWERUPS.ioWar.us | 0) + "-" + (POWERUPS.ioWar.them | 0);
            strip.addChild(t);
            strip.name = "ioWarScore";
            strip.mouseEnabled = false;
            strip.mouseChildren = false;
            mc.addChild(strip);
        }
        return mc;
    }

    /**
     * Inferno-only (22 October): one of the player's alliance's power-ups running for their own yard now (a main yard or
     * an outpost, being built: the yard's load's `powerups`), and not run out on the clock since.
     */
    public static ioActive(name: string): boolean {
        if (!GLOBAL.INFERNO_ONLY || GLOBAL.mode != GLOBAL.e_BASE_MODE.BUILD || !POWERUPS._powerups) {
            return false;
        }
        let p: any = POWERUPS._powerups[name];
        return Boolean(p) && p.endtime && p.endtime.Get() > GLOBAL.Timestamp();
    }

    public static Apply(param1: string, param2: any[]): number {
        let _loc4_: Function = null;
        POWERUPS.GetMode();
        let _loc3_: number = 0;
        if (POWERUPS.NORMAL) {
            if (POWERUPS._powerupProps && POWERUPS._powerupProps[param1] && POWERUPS._mypowerups && Boolean(POWERUPS._mypowerups[param1])) {
                _loc4_ = POWERUPS._powerupProps[param1].mod;
                if (POWERUPS._expireRealTime && POWERUPS._mypowerups[param1].endtime.Get() < GLOBAL.Timestamp()) {
                    _loc3_ = Number(param2[0]);
                } else {
                    _loc3_ = Number(_loc4_.apply(null, param2));
                }
            } else {
                _loc3_ = Number(param2[0]);
            }
        }
        if (POWERUPS.DEFENSE) {
            if (POWERUPS._powerupProps && POWERUPS._powerupProps[param1] && POWERUPS._powerups && Boolean(POWERUPS._powerups[param1])) {
                _loc4_ = POWERUPS._powerupProps[param1].mod;
                if (POWERUPS._expireRealTime && POWERUPS._powerups[param1].endtime.Get() < GLOBAL.Timestamp()) {
                    _loc3_ = Number(param2[0]);
                } else {
                    _loc3_ = Number(_loc4_.apply(null, param2));
                }
            } else {
                _loc3_ = Number(param2[0]);
            }
        }
        if (POWERUPS.OFFENSE) {
            if (POWERUPS._powerupProps && POWERUPS._powerupProps[param1] && POWERUPS._attpowerups && Boolean(POWERUPS._attpowerups[param1])) {
                _loc4_ = POWERUPS._powerupProps[param1].mod;
                if (POWERUPS._expireRealTime && POWERUPS._attpowerups[param1].endtime.Get() < GLOBAL.Timestamp()) {
                    _loc3_ = Number(param2[0]);
                } else {
                    _loc3_ = Number(_loc4_.apply(null, param2));
                }
            } else {
                _loc3_ = Number(param2[0]);
            }
        }
        return _loc3_;
    }

    public static CheckPowers(param1: string = null, param2: string = null): int {
        let _loc3_: any = null;
        let _loc4_: number = NaN;
        let _loc5_: string = null;
        POWERUPS.GetMode();
        if (POWERUPS.NORMAL) {
            _loc3_ = POWERUPS._mypowerups;
        }
        if (POWERUPS.DEFENSE) {
            _loc3_ = POWERUPS._powerups;
        }
        if (POWERUPS.OFFENSE) {
            _loc3_ = POWERUPS._attpowerups;
        }
        if (param2) {
            if (param2 == "NORMAL") {
                _loc3_ = POWERUPS._mypowerups;
            }
            if (param2 == "DEFENSE") {
                _loc3_ = POWERUPS._powerups;
            }
            if (param2 == "OFFENSE") {
                _loc3_ = POWERUPS._attpowerups;
            }
        }
        if (param1) {
            if (Boolean(_loc3_) && Boolean(_loc3_[param1])) {
                if (POWERUPS._expireRealTime) {
                    if (_loc3_[param1].endtime.Get() < GLOBAL.Timestamp()) {
                        return 0;
                    }
                }
                return 1;
            }
            return 0;
        }
        _loc4_ = 0;
        for (_loc5_ in _loc3_) {
            if (POWERUPS._expireRealTime) {
                if (_loc3_[_loc5_].endtime.Get() > GLOBAL.Timestamp()) {
                    _loc4_++;
                }
            } else {
                _loc4_++;
            }
        }
        return _loc4_ | 0;
    }

    public static Timeleft(param1: string, param2: string = null): number {
        let _loc3_: any = null;
        let _loc4_: number = NaN;
        POWERUPS.GetMode();
        if (POWERUPS.NORMAL) {
            _loc3_ = POWERUPS._mypowerups;
        }
        if (POWERUPS.DEFENSE) {
            _loc3_ = POWERUPS._powerups;
        }
        if (POWERUPS.OFFENSE) {
            _loc3_ = POWERUPS._attpowerups;
        }
        if (param2) {
            if (param2 == "NORMAL") {
                _loc3_ = POWERUPS._mypowerups;
            }
            if (param2 == "DEFENSE") {
                _loc3_ = POWERUPS._powerups;
            }
            if (param2 == "OFFENSE") {
                _loc3_ = POWERUPS._attpowerups;
            }
        }
        if (Boolean(_loc3_) && Boolean(_loc3_[param1])) {
            return _loc3_[param1].endtime.Get() - GLOBAL.Timestamp();
        }
        return 0;
    }

    public static Remove(param1: string, param2: string = null): void {
        POWERUPS.GetMode();
        if (POWERUPS.NORMAL || param2 == "NORMAL") {
            if (POWERUPS._powerupProps && POWERUPS._powerupProps[param1] && POWERUPS._mypowerups && Boolean(POWERUPS._mypowerups[param1])) {
                POWERUPS._mypowerups[param1].endtime.Set(GLOBAL.Timestamp());
            }
        }
        if (POWERUPS.DEFENSE || param2 == "DEFENSE") {
            if (POWERUPS._powerupProps && POWERUPS._powerupProps[param1] && POWERUPS._powerups && Boolean(POWERUPS._powerups[param1])) {
                POWERUPS._powerups[param1].endtime.Set(GLOBAL.Timestamp());
            }
        }
        if (POWERUPS.OFFENSE || param2 == "OFFENSE") {
            if (POWERUPS._powerupProps && POWERUPS._powerupProps[param1] && POWERUPS._attpowerups && Boolean(POWERUPS._attpowerups[param1])) {
                POWERUPS._attpowerups[param1].endtime.Set(GLOBAL.Timestamp());
            }
        }
    }

    public static GetMode(): void {
        if (GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
            POWERUPS.OFFENSE = true;
            POWERUPS.DEFENSE = false;
            POWERUPS.NORMAL = false;
        } else if (GLOBAL.mode == GLOBAL.e_BASE_MODE.BUILD) {
            POWERUPS.OFFENSE = false;
            POWERUPS.DEFENSE = true;
            POWERUPS.NORMAL = false;
        } else {
            POWERUPS.OFFENSE = false;
            POWERUPS.DEFENSE = false;
            POWERUPS.NORMAL = true;
        }
    }

    public static GetPowerups(param1: string = null): any {
        let _loc2_: any = null;
        POWERUPS.GetMode();
        if (POWERUPS.NORMAL) {
            _loc2_ = POWERUPS._mypowerups;
        }
        if (POWERUPS.DEFENSE) {
            _loc2_ = POWERUPS._powerups;
        }
        if (POWERUPS.OFFENSE) {
            _loc2_ = POWERUPS._attpowerups;
        }
        if (param1) {
            if (param1 == "NORMAL") {
                _loc2_ = POWERUPS._mypowerups;
            }
            if (param1 == "DEFENSE") {
                _loc2_ = POWERUPS._powerups;
            }
            if (param1 == "OFFENSE") {
                _loc2_ = POWERUPS._attpowerups;
            }
        }
        return _loc2_;
    }

    private static PowArmament(...rest: any[]): number {
        Console.warning("Alliance Armament shouldnt be called this way, it should be a base buff");
        return 0;
    }

    private static PowConquest(...rest: any[]): number {
        return Math.ceil(rest[0] * 0.75);
    }

    private static PowHarvestMoon(...rest: any[]): number {
        return Number(rest[0]) * POWERUPS.HARVEST_MOON_MUL;
    }

    /** Inferno-only (15 December): the war power-ups change nothing in the yard. */
    private static ioPowNone(...rest: any[]): number {
        return Number(rest[0]);
    }

    private static PowBuildersGuild(...rest: any[]): number {
        return Number(rest[0]) * POWERUPS.BUILDERS_GUILD_MUL;
    }

    private static PowDeclareWar(...rest: any[]): number {
        let _loc2_: number = Number(rest[0]);
        return Number(rest[0] + 2);
    }

    public static Clear(param1: boolean = false): void {
        if (POWERUPS._updateOnPage || param1) {
            if (POWERUPS._powerups) {
                POWERUPS._powerups = null;
            }
            POWERUPS._powerups = new Object();
            if (POWERUPS._attpowerups) {
                POWERUPS._attpowerups = null;
            }
            POWERUPS._attpowerups = new Object();
            if (POWERUPS._mypowerups) {
                POWERUPS._mypowerups = null;
            }
            POWERUPS._mypowerups = new Object();
        }
    }

    public static Validate(): void {
        POWERUPS.GetMode();
        if (!ALLIANCES._myAlliance) {
            if (POWERUPS._mypowerups) {
                POWERUPS._mypowerups = null;
            }
            POWERUPS._mypowerups = new Object();
        }
        if (POWERUPS.DEFENSE && !ALLIANCES._allianceID && BASE._userID == LOGIN._playerID) {
            if (POWERUPS._powerups) {
                POWERUPS._powerups = null;
            }
            POWERUPS._powerups = new Object();
        }
        if (POWERUPS.OFFENSE && !ALLIANCES._allianceID && BASE._userID != LOGIN._playerID) {
            if (POWERUPS._attpowerups) {
                POWERUPS._attpowerups = null;
            }
            POWERUPS._attpowerups = new Object();
        }
    }
}
