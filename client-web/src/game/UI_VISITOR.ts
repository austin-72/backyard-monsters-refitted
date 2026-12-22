import * as as3 from "as3";
import { Vector, int } from "as3";
import { DisplayObject, MovieClip, Shape } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { Rectangle } from "flash/geom";
import { getTimer } from "flash/utils";
import { IoMr3AttackPlan, ATTACK, BASE, BFOUNDATION, BUILDING11, BUILDINGS, CellData, CREATURELOCKER, SecNum, EnumYardType, GLOBAL, InstanceManager, IoSiege, KEYS, LOGIN, MAP, MAPROOM_DESCENT, MapRoom3Cell, IoMr3Stance, MapRoomCell, MapRoomManager, Maproom3AttackCostPopup, POPUPS, IoMapUi, IoVisitUi, Button_CLIP, ResourceBar1, ResourceBar2, ResourceBar3, ResourceBar4, UI2, UI_TOP, UI_VISITOR_CLIP, button_buildings, com_monsters_maproom_advanced_MapRoom as MapRoom, IoGauntlet , PLEASEWAIT, URLLoaderApi } from "@game";

export class UI_VISITOR extends UI_VISITOR_CLIP {
    static {
        as3.fields(this, { m_resourceBar1: null, m_resourceBar2: null, m_resourceBar3: null, m_resourceBar4: null, m_oldScreen: null, attackCostPopup: null, m_ioBat2Tipped: null, m_ioGlass: null, m_ioFaces: null, m_ioLook: null, m_ioShown: null });
    }

    public static _helpButtons: MovieClip = null;

    private static s_mc: MovieClip = null;
    protected m_resourceBar1: ResourceBar1;
    protected m_resourceBar2: ResourceBar2;
    protected m_resourceBar3: ResourceBar3;
    protected m_resourceBar4: ResourceBar4;
    protected m_oldScreen: Rectangle;
    private attackCostPopup: Maproom3AttackCostPopup;
    /** Inferno-only (QoL #65, #83): the top bar whose resource counters got their tips. */
    private m_ioBat2Tipped: any;
    /** Inferno-only (16 October): the bar's own dark glass, drawn in place of its white box (ioDress). */
    private m_ioGlass: Shape;
    /** ...its buttons' faces: [the game's button, its face (IoMapUi.button)]. */
    private m_ioFaces: any[];
    /** ...what the bar was last laid out for (the width, the buttons shown and their labels), to lay it out again only on a change. */
    private m_ioLook: string;
    /** ...the game's buttons it shows (bReturn, bAttack, the Home one), as they were when it was made. */
    private m_ioShown: any[];

    public $ctor(): void {
        super.$ctor();
        UI_VISITOR.s_mc = this.mc;
        if (GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
            this.mc.mcBG.width = 100;
            this.mc.bReturn.SetupKey("btn_endattack");
            this.mc.bAttack.visible = false;
        } else if (MapRoomManager.instance.isInMapRoom2or3 && GLOBAL._currentCell && !BASE.usesInfernoBackend) {
            this.mc.bReturn.SetupKey("btn_openmap");
            // (Inferno-only, 15 December: a yard from Map Room 3 (MapRoomManager.ioViewingMr3) has Map Room 3's Attack:
            // its reach and price, AttackMR3)
            let ioMr3: boolean = MapRoomManager.instance.ioMr3Like;
            // (17 December: not on a place of one's own looked at from Map Room 3 (its card has Repair there))
            let ioMine: boolean = ioMr3 && GLOBAL._currentCell != null && Boolean((GLOBAL._currentCell as any).isOwnedByPlayer);
            // (18 December, admintester's #183, "the take over button should not exist for a destroyed tribe yard": Map
            // Room 3 has no Take Over (a resource outpost or stronghold is the attacker's at 90% damage, by the attack);
            // a destroyed yard there has nothing to attack until it comes back: no button)
            if (ioMr3 && GLOBAL._currentCell != null && GLOBAL._currentCell.isDestroyed) {
                ioMine = true;
            }
            if (!ioMine && (GLOBAL.mode != GLOBAL.e_BASE_MODE.HELP || ioMr3) && (ioMr3 || !MapRoomManager.instance.viewOnly) && GLOBAL._currentCell && (ioMr3 || MapRoomManager.instance.flingerInRange || GLOBAL.ioTestMode())) {
                if (GLOBAL._currentCell.isDestroyed && GLOBAL._currentCell.baseType != 2) {
                    this.mc.bAttack.SetupKey("newmap_take_btn");
                } else {
                    this.mc.bAttack.SetupKey("map_attack_btn");
                }
                this.mc.bAttack.visible = true;
                if (ioMr3) {
                    this.mc.bAttack.addEventListener(MouseEvent.CLICK, as3.bind(this, this.AttackMR3));
                } else {
                    this.mc.bAttack.addEventListener(MouseEvent.CLICK, as3.bind(this, this.Attack));
                }
                // (Inferno-only, 16 December, the user's "you cannot attack anything": a look at a yard from Map Room 3
                // has no army counted yet (it is the main yard's, asked for when Attack is pressed: ioArmy), so it
                // isn't greyed out for having none)
                if ((GLOBAL._currentCell.isLocked || (!ioMr3 && this.isLevelLimited) || (!ioMr3 && !ATTACK.hasCreaturesToAttackWith)) && !GLOBAL.ioTestMode()) {
                    this.mc.bAttack.Enabled = false;
                } else {
                    this.mc.bAttack.Enabled = true;
                }
            } else {
                this.mc.bAttack.visible = false;
                if (GLOBAL.mode != GLOBAL.e_BASE_MODE.HELP || ioMr3) {
                    this.mc.mcBG.width = 100;
                }
            }
        } else {
            if (GLOBAL.mode != GLOBAL.e_BASE_MODE.HELP || MapRoomManager.instance.isInMapRoom3) {
                this.mc.mcBG.width = 100;
            }
            this.mc.bReturn.SetupKey("btn_returnhome");
            this.mc.bAttack.visible = false;
        }
        if (MapRoomManager.instance.isInMapRoom3 && this.mc.bAttack.visible && Boolean(this.mc.bAttack.Enabled)) {
        }
        this.mc.bReturn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.ReturnCB));
        this.mc.gotoAndStop(1);
        // Inferno-only (QoL #666): Home beside Open Map when looking at a yard (it took Open Map, then Home: two loads)
        if (GLOBAL.INFERNO_ONLY && this.mc.bReturn.labelKey == "btn_openmap" && GLOBAL.mode != GLOBAL.e_BASE_MODE.HELP) {
            this.ioHomeButton();
        }
        this.Update();
    }

    /**
     * Inferno-only (16 October, the user's: "things placed awkwardly ... could better fit within existing elements"):
     * the bar (Return Home, End Attack, Open Map, Attack, Home) was small grey buttons in a white box, apart from
     * the dark card over it when looking at a player's yard (IoVisitUi). Its buttons are now in the card's own row
     * while the card shows (ioActions; the bar hidden), and without a card (an attack, a tribe's yard) the bar is the
     * card's dark glass with the card's buttons, wide enough for a proper End Attack or Return Home. The game's own
     * buttons stay where they were, hidden, and
     * keep their part: a face's click is theirs, and a face follows their label, Enabled and Highlight (gold).
     * Not for helping a friend build (its building buttons are laid out in the bar).
     */
    private ioDress(): void {
        if (!GLOBAL.INFERNO_ONLY || GLOBAL.mode == GLOBAL.e_BASE_MODE.HELP || !this.mc || !this.mc.mcBG) {
            return;
        }
        let shown: any[] = this.ioShown();
        // (16 October, the user's: "the end attack or return home in the same bar as the others": while the card
        // shows (a player's yard), its buttons are in the card's row (IoVisitUi, ioActions) and the bar is hidden)
        let inCard: boolean = IoVisitUi.hasCard;
        if (this.mc.visible == inCard) {
            this.mc.visible = !inCard;
        }
        if (inCard) {
            return;
        }
        const PAD: int = 8;
        const GAP: int = 6;
        const H: int = 32;
        let alone: int = GLOBAL.isInAttackMode ? 160 : 150;
        let width: int = Math.max(alone, PAD * 2 + shown.length * 96 + GAP * (shown.length - 1));
        let look: string = width + "|" + shown.map((b: any): string => b.name + ":" + b.label + ":" + b._enabled + ":" + b._highlight).join(",");
        if (look == this.m_ioLook) {
            return;
        }
        this.m_ioLook = look;
        let bgH: int = this.mc.mcBG.height | 0;
        this.mc.mcBG.width = width;
        this.mc.mcBG.alpha = 0;
        if (!this.m_ioGlass) {
            this.m_ioGlass = new Shape();
            this.m_ioGlass.name = "ioVisitorGlass";
            this.mc.addChildAt(this.m_ioGlass, 0);
        }
        this.m_ioGlass.graphics.clear();
        IoMapUi.glass(this.m_ioGlass.graphics, width, bgH, 9);
        // the faces: the Open Map / Return Home / End Attack one widest, then Attack, then Home
        let weights: any[] = shown.map((b: any): number => (b == this.mc.bReturn ? 1.4 : 1));
        let total: number = 0;
        for (let w of weights) {
            total += Number(w);
        }
        let room: number = width - PAD * 2 - GAP * (shown.length - 1);
        let x: number = PAD;
        let y: int = Math.round((bgH - H) / 2) | 0;
        for (let f of this.m_ioFaces || []) {
            if (f[1].parent) {
                f[1].parent.removeChild(f[1]);
            }
        }
        this.m_ioFaces = [];
        for (let i: int = 0; i < shown.length; i++) {
            let b: any = shown[i];
            let w: int = i == shown.length - 1 ? (width - PAD - Math.round(x)) | 0 : Math.floor(room * Number(weights[i]) / total) | 0;
            let gold: boolean = Boolean(b._highlight) || b == this.mc.bAttack;
            let face: any = IoMapUi.button(String(b.label || ""), w, H, (e: MouseEvent): void => {
                b.dispatchEvent(new MouseEvent(MouseEvent.CLICK, true, false));
            }, gold ? "gold" : "grey", 12);
            face.name = "ioVisitorFace_" + b.name;
            face.x = Math.round(x);
            face.y = y;
            face.setEnabled(b._enabled !== false);
            GLOBAL.ioFitText(face.getChildAt(face.numChildren - 1), 8);
            this.mc.addChild(face);
            this.m_ioFaces.push([b, face]);
            // (the game's button where its face is, out of sight)
            b.visible = false;
            b.x = face.x;
            b.y = y;
            x += w + GAP;
        }
    }


    /** The game's buttons the bar has (bReturn, bAttack, the Home one): settled when it is made, the ones showing. */
    private ioShown(): any[] {
        if (!this.m_ioShown) {
            // (17 December, admintester's #121, "swap the open map and home buttons": Home first, Open Map last)
            let home: any = this.mc.getChildByName("ioVisitorHome");
            let order: any[] = home && home.visible && this.mc.bReturn.labelKey == "btn_openmap" ? [home, this.mc.bAttack, this.mc.bReturn] : [this.mc.bReturn, this.mc.bAttack, home];
            this.m_ioShown = order.filter((b: any): boolean => b != null && b.visible);
        }
        return this.m_ioShown;
    }

    /**
     * Inferno-only (16 October): the bar's buttons for the card's row (IoVisitUi): [label, name, click, style,
     * enabled, weight]; a click is the game's button's. None when helping a friend build (the bar is its own there).
     */
    public ioActions(): any[] {
        if (!GLOBAL.INFERNO_ONLY || GLOBAL.mode == GLOBAL.e_BASE_MODE.HELP || !this.mc) {
            return [];
        }
        return this.ioShown().map((b: any): any[] => [String(b.label || ""), "ioVisitAct_" + b.name, (e: MouseEvent): void => {
            b.dispatchEvent(new MouseEvent(MouseEvent.CLICK, true, false));
        }, b == this.mc.bAttack || Boolean(b._highlight) ? "gold" : "grey", b._enabled !== false, b == this.mc.bReturn ? 1.3 : 1]);
    }

    private ioHomeButton(): void {
        let home: Button_CLIP = new Button_CLIP();
        home.Setup(KEYS.Get("io_end_home"), false, 64, this.mc.bReturn.height | 0);
        home.name = "ioVisitorHome";
        let right: number = this.mc.mcBG.x + this.mc.mcBG.width;
        home.x = right;
        home.y = this.mc.bReturn.y;
        this.mc.addChild(home);
        this.mc.mcBG.width += home.width + 6;
        home.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            if (GLOBAL._newBuilding) {
                GLOBAL._newBuilding.Cancel();
            }
            BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.MAIN_YARD);
        });
    }

    public static get mc(): MovieClip {
        return UI_VISITOR.s_mc;
    }

    public static Focus(param1: BFOUNDATION): Function {
        let building: BFOUNDATION = null;
        building = param1;
        return (param1: MouseEvent = null): void => {
            MAP.FocusTo(building._mc.x | 0, building._mc.y | 0, 0.6);
            BASE.BuildingSelect(building, true);
        };
    }

    public get isLevelLimited(): boolean {
        return BASE.loadObject["canattack"] == false;
    }

    public Taunt(param1: MouseEvent = null): void {
        BUILDINGS.Show();
    }

    public Gift(param1: MouseEvent = null): void {
        BUILDINGS.Show();
    }

    public ReturnCB(param1: MouseEvent): void {
        let _loc2_: int = 0;
        if (GLOBAL._newBuilding) {
            GLOBAL._newBuilding.Cancel();
        }
        if (GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
            // (Inferno-only, QoL #84: asked first while monsters and time are left; in the Gauntlet a slip cost a try)
            let left: int = GLOBAL.INFERNO_ONLY && !ATTACK._sentOver ? ATTACK.ioMonstersLeft() : 0;
            if (left > 0 && ATTACK._countdown > 5) {
                let text: string = KEYS.Get("io_end_attack_ask", { "v1": left, "v2": GLOBAL.ioDuration(ATTACK._countdown) });
                if (IoGauntlet.inAttack()) {
                    text += "<br><br>" + KEYS.Get("io_end_attack_gauntlet");
                }
                GLOBAL.Message(text, KEYS.Get("btn_endattack"), (): void => {
                    if (GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
                        ATTACK.End();
                    }
                }, null, KEYS.Get("io_end_attack_keep"), null);
                return;
            }
            ATTACK.End();
        } else if (MapRoomManager.instance.isInMapRoom2or3 && GLOBAL._currentCell && GLOBAL._loadmode == GLOBAL.mode) {
            if (GLOBAL.INFERNO_ONLY) {
                MapRoomManager.instance.ioSetupAndShowYard();
            } else {
                MapRoomManager.instance.SetupAndShow();
            }
        } else if (BASE.usesInfernoBackend) {
            _loc2_ = MapRoomManager.instance.isInMapRoom3 ? EnumYardType.PLAYER | 0 : EnumYardType.MAIN_YARD | 0;
            if (MAPROOM_DESCENT.InDescent) {
                BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, _loc2_);
            } else {
                BASE.LoadBase(GLOBAL._infBaseURL, 0, 0, GLOBAL.e_BASE_MODE.IBUILD, false, EnumYardType.INFERNO_YARD);
            }
        } else {
            _loc2_ = MapRoomManager.instance.isInMapRoom3 ? EnumYardType.PLAYER | 0 : EnumYardType.MAIN_YARD | 0;
            BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, _loc2_);
        }
    }

    public AttackMR3(param1: MouseEvent): void {
        let _loc2_: MapRoom3Cell = as3.as(GLOBAL._currentCell, MapRoom3Cell);
        if (!_loc2_) {
            return;
        }
        if (!ATTACK.hasCreaturesToAttackWith && !GLOBAL.INFERNO_ONLY) {
            GLOBAL.Message(KEYS.Get("msg_nocreaturesattack"));
            return;
        }
        if (_loc2_.isLocked) {
            GLOBAL.Message(KEYS.Get("mr3_base_locked_cannot_attack"));
            return;
        }
        if (this.isLevelLimited && !GLOBAL.INFERNO_ONLY) {
            GLOBAL.Message(KEYS.Get("map_msg_leveltoolow"));
            return;
        }
        if (_loc2_.hasTruce) {
            GLOBAL.Message(KEYS.Get("newmap_truce"));
            return;
        }
        if (_loc2_.hasDamageProtection) {
            GLOBAL.Message(KEYS.Get("newmap_dp"));
            return;
        }
        // (Inferno-only, 19 December, the list's #11-#13: asked first: an alliance-mate's or a friendly alliance's place,
        // the server's check, your own protection)
        if (GLOBAL.INFERNO_ONLY && !UI_VISITOR.ioCleared(_loc2_)) {
            UI_VISITOR.ioMr3Before(_loc2_, (): void => {
                this.AttackMR3(param1);
            });
            return;
        }
        // (Inferno-only, 21 December, the user's "Build 9": the attack's plan first, always (its price even when 0, the
        // Catapult, the armies; strongholds and the Catapult bought in range): IoMr3AttackPlan)
        if (GLOBAL.INFERNO_ONLY) {
            IoMr3AttackPlan.Show(_loc2_, (params: any, ext: string): void => {
                UI_VISITOR.s_ioExt = ext || "";
                this.loadAttack(params);
            });
            return;
        }
        if (_loc2_.isInAttackRange) {
            this.loadAttack();
        } else if (GLOBAL.INFERNO_ONLY && !_loc2_.ioPrice) {
            // (Inferno-only, 16 December: the price is the server's (worldmapv3/ioprice), asked for first)
            let cell: MapRoom3Cell = _loc2_;
            PLEASEWAIT.Show(KEYS.Get("wait_processing"));
            new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "ioprice", [["x", cell.cellX], ["y", cell.cellY]], (data: any): void => {
                PLEASEWAIT.Hide();
                if (!data || (data.error && data.error !== 0)) {
                    GLOBAL.Message(data && typeof data.error == "string" ? data.error : KEYS.Get("io_mr3_price_failed"));
                    return;
                }
                if (!(Number(data.past) > 0)) {
                    this.loadAttack();
                    return;
                }
                // (18 December, the user's: 16 cells or more past the nearest reach is out of range)
                if (data.far) {
                    cell.ioPriceFar = true;
                    cell.ioPriceAt = getTimer();
                    GLOBAL.Message(KEYS.Get("io_mr3_toofar"));
                    return;
                }
                cell.ioPriceFar = false;
                // (18 December, the user's: all four resources)
                let each: number = Math.floor(Number(data.each) || 0); // (18 December: a share of the storage, can be past an int)
                cell.ioPrice = [each, each, each, each];
                // (17 December: the Shiny price is the server's own, not worked out from the resources: those cost 10
                // times the original's out of reach, the Shiny the original's)
                cell.ioPriceShiny = Number(data.shiny) || 0;
                cell.ioPriceAt = getTimer();
                this.AttackMR3(param1);
            }, (e: any): void => {
                PLEASEWAIT.Hide();
                GLOBAL.Message(KEYS.Get("io_mr3_price_failed"));
            });
        } else {
            // (Inferno-only, 16 December, loop 3: a popup left by a cancel was shown again for another place, with that
            // place's price: one made for this place each time)
            if (GLOBAL.INFERNO_ONLY && this.attackCostPopup) {
                this.attackCostPopup.removeEventListener(Maproom3AttackCostPopup.k_LOAD_ATTACK, as3.bind(this, this.clickedLoadAttack));
                this.attackCostPopup = null;
            }
            if (!this.attackCostPopup) {
                this.attackCostPopup = new Maproom3AttackCostPopup(_loc2_);
                this.attackCostPopup.addEventListener(Maproom3AttackCostPopup.k_LOAD_ATTACK, as3.bind(this, this.clickedLoadAttack));
            }
            POPUPS.Push(this.attackCostPopup.graphic);
        }
    }

    /** Inferno-only (21 December): the strongholds the attack's plan bought in range (base ids, "a,b"), for its army. */
    private static s_ioExt: string = "";

    /** Inferno-only (#11-#13): the place whose attack's questions were answered yes, and when (a minute: then asked again). */
    private static s_ioClearedCell: MapRoom3Cell = null;
    private static s_ioClearedAt: number = 0;

    private static ioCleared(cell: MapRoom3Cell): boolean {
        return UI_VISITOR.s_ioClearedCell == cell && getTimer() - UI_VISITOR.s_ioClearedAt < 60000;
    }

    /**
     * Inferno-only (19 December, the pre-launch list's #11, #12 and #13): before an attack on a Map Room 3 place leaves
     * the map, as Map Room 2's does:
     *  - #11: a place of your alliance's or a friendly alliance's asks first (map_attack_ally, map_attack_allyfriend:
     *    PopupInfoEnemy); attacking it is still allowed (anyone may attack anything), and 90% takes it;
     *  - #13: the server's check (worldmapv3/iocanattack, as canattack, QoL #69): a place protected, being attacked
     *    now, or a wild place someone else is attacking, is refused here, on the map, not after the yard has loaded at
     *    home; no answer lets the attack go on (its load checks again);
     *  - #12: your own main yard's damage protection, which any attack ends, asked about first (io_attack_prot_ask,
     *    QoL #70).
     * Then `then`, with the place marked as cleared for a minute (the price's popup comes after).
     */
    public static ioMr3Before(cell: MapRoom3Cell, then: Function): void {
        let done = (): void => {
            UI_VISITOR.s_ioClearedCell = cell;
            UI_VISITOR.s_ioClearedAt = getTimer();
            then();
        };
        let check = (): void => {
            PLEASEWAIT.Show(KEYS.Get("wait_processing"));
            new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "iocanattack", [["baseid", cell.baseID]], (data: any): void => {
                PLEASEWAIT.Hide();
                if (data && data.error == 0 && (data.ok | 0) == 0) {
                    GLOBAL.Message(KEYS.Get("io_attack_refused", { "v1": UI_VISITOR.ioCellName(cell), "v2": String(data.message || "") }));
                    return;
                }
                // (19 December, the overnight hunt: no monsters to attack with said first, not after the protection's and
                // the price's questions: the server's `nomon`, unless a guardian can go)
                if (data && (data.nomon | 0) == 1 && !GLOBAL.ioTestMode()) {
                    let guardian: boolean = false;
                    for (let g: int = 0; g < GLOBAL._playerGuardianData.length; g++) {
                        if (as3.vget(GLOBAL._playerGuardianData, g) && as3.vget(GLOBAL._playerGuardianData, g).hp.Get() > 0) {
                            guardian = true;
                        }
                    }
                    if (!guardian) {
                        GLOBAL.Message(KEYS.Get("io_t3t_gnt_no_monsters"));
                        return;
                    }
                }
                if (data && (data.prot | 0) == 1) {
                    // (19 December, the overnight hunt: Map Room 2's question ("monsters in range") didn't fit: on Map Room 3 any
                    // attack ends the main yard's damage protection)
                    GLOBAL.Message(KEYS.Get("io_mr3_attack_prot_ask"), KEYS.Get("map_attack_btn"), done);
                    return;
                }
                done();
            }, (e: any): void => {
                PLEASEWAIT.Hide();
                done();
            });
        };
        let st: int = IoMr3Stance.of(cell);
        if (st == IoMr3Stance.ALLY || st == IoMr3Stance.FRIENDLY) {
            GLOBAL.Message(KEYS.Get(st == IoMr3Stance.ALLY ? "map_attack_ally" : "map_attack_allyfriend", { "v1": UI_VISITOR.ioCellName(cell) }), KEYS.Get("map_attack_btn"), check);
            return;
        }
        check();
    }

    private static ioCellName(cell: MapRoom3Cell): string {
        let n: string = String(cell.name || "");
        return n.replace(/^\[[^\]]{1,12}\]\s*/, "");
    }

    /** The attack-cost popup of an attack started from Map Room 3's card (ioAttackMr3Cell). */
    private static s_ioCostPopup: Maproom3AttackCostPopup = null;

    /**
     * Inferno-only (17 December, admintester's #127: "separate scout and attack into their own buttons"): the card's
     * Attack, on the map: as AttackMR3 does from the yard (locked, protected, in reach for free, else the server's price
     * and the attack-cost popup), then the army and the attack.
     */
    public static ioAttackMr3Cell(cell: MapRoom3Cell): void {
        if (!cell) {
            return;
        }
        GLOBAL._currentCell = cell;
        if (cell.isLocked) {
            GLOBAL.Message(KEYS.Get("mr3_base_locked_cannot_attack"));
            return;
        }
        if (cell.hasTruce) {
            GLOBAL.Message(KEYS.Get("newmap_truce"));
            return;
        }
        if (cell.hasDamageProtection) {
            GLOBAL.Message(KEYS.Get("newmap_dp"));
            return;
        }
        // (19 December, the list's #11-#13: asked first, ioMr3Before)
        if (!UI_VISITOR.ioCleared(cell)) {
            UI_VISITOR.ioMr3Before(cell, (): void => {
                UI_VISITOR.ioAttackMr3Cell(cell);
            });
            return;
        }
        let go: Function = (params: any, ext: string = ""): void => {
            UI_VISITOR.ioArmyFrom(MapRoomManager.instance.mapRoom3URL + "ioarmy", (): void => {
                let id: int = MapRoomManager.instance.CalculateCellId(cell.cellX, cell.cellY);
                UI_VISITOR.ioMr3Paid(params);
                GLOBAL._currentCell = cell;
                BASE.LoadBase(null, 0, cell.baseID, !cell.userID ? GLOBAL.e_BASE_MODE.WMATTACK : GLOBAL.e_BASE_MODE.ATTACK, false, cell.cellType, id, params ? ["attackcost", JSON.stringify(params)] : null);
            }, { "x": cell.cellX, "y": cell.cellY, "ext": ext });
        };
        // (21 December, the user's "Build 9": the attack's plan first, always: IoMr3AttackPlan)
        IoMr3AttackPlan.Show(cell, go);
        return;
        if (cell.isInAttackRange) {
            go(null);
            return;
        }
        let popup: Function = (): void => {
            let p: Maproom3AttackCostPopup = new Maproom3AttackCostPopup(cell);
            UI_VISITOR.s_ioCostPopup = p;
            p.addEventListener(Maproom3AttackCostPopup.k_LOAD_ATTACK, (e: Event): void => {
                if (UI_VISITOR.s_ioCostPopup != p) {
                    return;
                }
                UI_VISITOR.s_ioCostPopup = null;
                POPUPS.Next();
                go(p.addtionalLoadParameters);
            });
            POPUPS.Push(p.graphic);
        };
        if (cell.ioPrice) {
            popup();
            return;
        }
        PLEASEWAIT.Show(KEYS.Get("wait_processing"));
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "ioprice", [["x", cell.cellX], ["y", cell.cellY]], (data: any): void => {
            PLEASEWAIT.Hide();
            if (!data || (data.error && data.error !== 0)) {
                GLOBAL.Message(data && typeof data.error == "string" ? data.error : KEYS.Get("io_mr3_price_failed"));
                return;
            }
            if (!(Number(data.past) > 0)) {
                go(null);
                return;
            }
            // (18 December, the user's: 16 cells or more past the nearest reach is out of range)
            if (data.far) {
                cell.ioPriceFar = true;
                cell.ioPriceAt = getTimer();
                GLOBAL.Message(KEYS.Get("io_mr3_toofar"));
                return;
            }
            cell.ioPriceFar = false;
            // (18 December, the user's: all four resources)
            let each: number = Math.floor(Number(data.each) || 0); // (18 December: a share of the storage, can be past an int)
            cell.ioPrice = [each, each, each, each];
            cell.ioPriceShiny = Number(data.shiny) || 0;
            cell.ioPriceAt = getTimer();
            popup();
        }, (e: any): void => {
            PLEASEWAIT.Hide();
            GLOBAL.Message(KEYS.Get("io_mr3_price_failed"));
        });
    }

    protected clickedLoadAttack(param1: Event): void {
        this.attackCostPopup.removeEventListener(Maproom3AttackCostPopup.k_LOAD_ATTACK, as3.bind(this, this.clickedLoadAttack));
        POPUPS.Next();
        this.loadAttack(this.attackCostPopup.addtionalLoadParameters);
        this.attackCostPopup = null;
    }

    private loadAttack(param1: any = null): void {
        // (Inferno-only: the army first, ioArmy)
        if (GLOBAL.INFERNO_ONLY) {
            let ioAt: MapRoom3Cell = as3.as(GLOBAL._currentCell, MapRoom3Cell);
            UI_VISITOR.ioArmyFrom(MapRoomManager.instance.mapRoom3URL + "ioarmy", (): void => {
                this.loadAttackNow(param1);
            }, ioAt ? { "x": ioAt.cellX, "y": ioAt.cellY, "ext": UI_VISITOR.s_ioExt } : null);
            UI_VISITOR.s_ioExt = "";
            return;
        }
        this.loadAttackNow(param1);
    }

    /**
     * Inferno-only (16 December, the user's: "you cannot attack anything"): an attack from Map Room 3 attacks from the
     * main yard, as Moloch's Gauntlet does (IoGauntlet.attack): the main yard as Map Room 2's map describes it (the
     * server's worldmapv3/ioarmy) is the one yard in range, so its housed monsters (and the champion) are the attack's,
     * and the attack's saves take the used ones off it (BASE.getMR2MonsterUpdateSaveData). Before, nothing was counted,
     * so the Attack button stayed grey and an attack had no monsters.
     */
    // (16 December evening: Map Room 1's attacks too (PlayerHandler.onAttackB, worldmapv2/ioarmy): they had no army of
    // their own, and took whatever an earlier Map Room 2 attack had left counted, with no yard in range to take the
    // monsters used off ("BASE.Save: No Cells in Range", bug report #116))
    // (20 December, the user's: `at`, the Map Room 3 target: the strongholds whose reach covers it lend their armies too
    // (the server's `yards`, nearest first), as Map Room 2's outposts in range do; theirs are flung first)
    public static ioArmyFrom(url: string, then: Function, at: any = null): void {
        PLEASEWAIT.Show(KEYS.Get("wait_processing"));
        // (21 December: and the strongholds bought in range for this attack, IoMr3AttackPlan)
        new URLLoaderApi().load(url, at ? [["x", at.x | 0], ["y", at.y | 0]].concat(at.ext ? [["ext", String(at.ext)]] : []) : [], (data: any): void => {
            PLEASEWAIT.Hide();
            let home: any = data ? data.home : null;
            if (!home) {
                GLOBAL.Message(KEYS.Get("io_op3_gnt_army_nohome"));
                return;
            }
            let any: boolean = false;
            ATTACK._curCreaturesAvailable = new Array();
            let lend = (yard: any): MapRoomCell => {
                let c: MapRoomCell = new MapRoomCell();
                c.X = yard.x | 0;
                c.Y = yard.y | 0;
                c.Setup(yard);
                if (!c._flingerRange || c._flingerRange.Get() < 1) {
                    c._flingerRange = new SecNum(1);
                }
                let counted: boolean = false;
                for (let monsterType in c.monsters) {
                    let count: int = c.monsters[monsterType].Get() | 0;
                    if (count > 0) {
                        ATTACK._curCreaturesAvailable[monsterType] = (Number(ATTACK._curCreaturesAvailable[monsterType]) | 0) + count;
                        counted = true;
                    }
                }
                // (17 December, admintester's #127: the card's Attack asks while Map Room 3 is open, where a cell reads
                // its monsters Map Room 3's way (none counted): the yard's housed counts taken as they are)
                if (!counted && yard.m && yard.m.housed && typeof yard.m.housed == "object") {
                    for (let id in yard.m.housed) {
                        let n: int = Number(yard.m.housed[id]) | 0;
                        if (n > 0) {
                            ATTACK._curCreaturesAvailable[id] = (Number(ATTACK._curCreaturesAvailable[id]) | 0) + n;
                            counted = true;
                        }
                    }
                }
                any = any || counted;
                return c;
            };
            let cells: CellData[] = [];
            for (let yard of (data.yards ?? [])) {
                cells.push(new CellData(lend(yard), 0));
            }
            let cell: MapRoomCell = lend(home);
            cells.push(new CellData(cell, 0));
            for (let g: int = 0; g < GLOBAL._playerGuardianData.length; g++) {
                if (as3.vget(GLOBAL._playerGuardianData, g) && as3.vget(GLOBAL._playerGuardianData, g).hp.Get() > 0) {
                    any = true;
                }
            }
            if (GLOBAL.ioTestMode()) {
                ATTACK._curCreaturesAvailable = new Array();
                for (const $value of as3.values(CREATURELOCKER.ioTestMonsterIds())) {
                    ATTACK._curCreaturesAvailable[as3.str($value)] = 999;
                }
                any = true;
            }
            if (!any) {
                GLOBAL.Message(KEYS.Get("io_t3t_gnt_no_monsters"));
                return;
            }
            GLOBAL._attackerMapResources = { "r1": GLOBAL._resources.r1.Get(), "r2": GLOBAL._resources.r2.Get(), "r3": GLOBAL._resources.r3.Get(), "catapult": new SecNum(Number(GLOBAL._playerCatapultLevel ? GLOBAL._playerCatapultLevel.Get() : 0)), "flinger": new SecNum(Number(cell._flingerLevel ? cell._flingerLevel.Get() : 0)) };
            GLOBAL._attackerCellsInRange = Vector.from(cells, CellData);
            then();
        }, (e: any): void => {
            PLEASEWAIT.Hide();
            GLOBAL.Message(KEYS.Get("io_mr3_price_failed"));
        });
    }

    /**
     * Inferno-only (21 December): a Map Room 3 attack leaves with its price: the resources off the game's own count (the
     * server takes them as the attack loads), which is what the Catapult spends from in it.
     */
    private static ioMr3Paid(params: any): void {
        let each: any[] = params ? as3.as(params.resources, Array) : null;
        if (!GLOBAL.INFERNO_ONLY || !each) {
            return;
        }
        for (let i: int = 1; i <= 4; i++) {
            let have: SecNum = GLOBAL._resources["r" + i];
            if (have) {
                GLOBAL._resources["r" + i] = new SecNum(Math.max(0, have.Get() - (Number(each[i - 1]) || 0)));
            }
        }
    }

    private loadAttackNow(param1: any = null): void {
        let _loc2_: MapRoom3Cell = null;
        UI_VISITOR.ioMr3Paid(param1);
        _loc2_ = as3.as(GLOBAL._currentCell, MapRoom3Cell);
        let _loc3_: int = MapRoomManager.instance.CalculateCellId(_loc2_.cellX, _loc2_.cellY);
        BASE.LoadBase(null, 0, _loc2_.baseID, !_loc2_.userID ? GLOBAL.e_BASE_MODE.WMATTACK : GLOBAL.e_BASE_MODE.ATTACK, false, _loc2_.cellType, _loc3_, !(!param1) ? ["attackcost", JSON.stringify(param1)] : null);
    }

    public Attack(param1: MouseEvent): void {
        let _loc2_: MapRoomCell = as3.as(GLOBAL._currentCell, MapRoomCell);
        // Admin test mode: a practice attack on any yard.
        if (_loc2_ && GLOBAL.ioTestMode()) {
            MapRoom.showAttackWait = true;
            MapRoomManager.instance.Show();
            return;
        }
        if (_loc2_) {
        }
        if (Boolean(_loc2_) && _loc2_.isLocked) {
            if (_loc2_.online) {
                GLOBAL.Message(KEYS.Get("msg_cantattackoccupied"));
            } else {
                GLOBAL.Message(KEYS.Get("msg_cantattackbeingattacked"));
            }
        } else if (_loc2_) {
            if (_loc2_.isDestroyed) {
                MapRoom.showEnemyWait = true;
                MapRoomManager.instance.Show();
            } else if (!_loc2_.isProtected && !(_loc2_.truce && _loc2_.truce > GLOBAL.Timestamp())) {
                MapRoom.showAttackWait = true;
                MapRoomManager.instance.Show();
            } else if (_loc2_.isProtected) {
                GLOBAL.Message(KEYS.Get("newmap_dp"));
            } else if (Boolean(_loc2_.truce) && _loc2_.truce > GLOBAL.Timestamp()) {
                GLOBAL.Message(KEYS.Get("newmap_truce"));
            }
        }
    }

    public Update(): void {
        let _loc1_: int = 0;
        let _loc2_: Vector<any> = null;
        let _loc3_: BFOUNDATION = null;
        let _loc4_: boolean = false;
        let _loc5_: int = 0;
        let _loc6_: MovieClip = null;
        if (GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
            if (ATTACK._countdown < 0) {
                this.mc.bReturn.Highlight = true;
            }
        } else if (GLOBAL.mode == GLOBAL.e_BASE_MODE.HELP) {
            if (Boolean(UI_VISITOR._helpButtons) && this.mc.contains(UI_VISITOR._helpButtons)) {
                this.mc.removeChild(UI_VISITOR._helpButtons);
            }
            UI_VISITOR._helpButtons = as3.as(this.mc.addChild(new MovieClip()), MovieClip);
            UI_VISITOR._helpButtons.x = MapRoomManager.instance.isInMapRoom3 ? 310 : 210;
            UI_VISITOR._helpButtons.y = 5;
            _loc1_ = 0;
            _loc2_ = InstanceManager.getInstancesByClass(BFOUNDATION);
            for (_loc3_ of (_loc2_ ?? [])) {
                if (_loc3_._countdownBuild.Get() + _loc3_._countdownUpgrade.Get() + _loc3_._countdownFortify.Get() > 0) {
                    _loc4_ = false;
                    for (const $value of as3.values(_loc3_._helpList)) {
                        _loc5_ = $value | 0;
                        if (_loc5_ == LOGIN._playerID) {
                            _loc4_ = true;
                            break;
                        }
                    }
                    this.mc.gotoAndStop(2);
                    if (MapRoomManager.instance.isInMapRoom3) {
                        this.mc.getChildAt(2).x = 200;
                    }
                    (_loc6_ = new button_buildings()).gotoAndStop(_loc3_._type);
                    _loc6_.x = _loc1_ * 45;
                    if (!_loc4_) {
                        _loc6_.buttonMode = true;
                        _loc6_.addEventListener(MouseEvent.CLICK, UI_VISITOR.Focus(_loc3_));
                        _loc6_.mcTick.visible = false;
                    }
                    UI_VISITOR._helpButtons.addChild(_loc6_);
                    _loc1_++;
                }
            }
            if (_loc1_ > 0) {
                this.mc.mcBG.width = (MapRoomManager.instance.isInMapRoom3 ? 320 : 220) + _loc1_ * 45;
            } else {
                this.mc.mcBG.width = MapRoomManager.instance.isInMapRoom3 ? 210 : 100;
                this.mc.gotoAndStop(1);
            }
        }
        // (Inferno-only, QoL #65 and #83: the top bar's resource counters, after the top bar drew its own: UI2.Update)
        if (GLOBAL.INFERNO_ONLY) {
            this.ioBat2Counters();
            this.ioDress();
        }
        this.Resize();
    }

    /** Inferno-only: looking at a yard (QoL #65) or attacking one (QoL #83), not a replay, a Siege or Hellgate. */
    private static ioBat2Mode(): string {
        let m: string = GLOBAL.mode;
        let modes: any = GLOBAL.e_BASE_MODE;
        if (MapRoomManager.instance.isInMapRoom3 || GLOBAL.ioTdMode() || IoSiege.inAttack() || (BASE.loadObject && BASE.loadObject.io_replay_view)) {
            return "";
        }
        if (m == modes.ATTACK || m == modes.IATTACK || m == modes.WMATTACK || m == modes.IWMATTACK) {
            return "attack";
        }
        if (m == modes.VIEW || m == modes.IVIEW || m == modes.WMVIEW || m == modes.IWMVIEW) {
            return "view";
        }
        return "";
    }

    /**
     * Inferno-only: the top bar's four resource counters. Scouting (QoL #65): about what the yard would give up if
     * every storage and harvester fell (they showed 0); attacking (QoL #83): what was taken / what is still to take.
     * By the loot code's rules: ATTACK.ioLootEstimate. The scouted numbers are kept for the map's enemy popup.
     */
    private ioBat2Counters(): void {
        let what: string = UI_VISITOR.ioBat2Mode();
        let top: UI_TOP = UI2._top;
        if (!what || !top || !top.mc) {
            return;
        }
        let est: any[] = ATTACK.ioLootEstimate();
        if (!est) {
            return;
        }
        if (what == "view") {
            ATTACK.ioNoteScouted(est);
        }
        for (let r: int = 1; r < 5; r++) {
            let c: any = top.mc["mcR" + r];
            if (!c || !c.tR) {
                continue;
            }
            if (what == "attack") {
                let taken: number = ATTACK._loot && ATTACK._loot["r" + r] ? Number(ATTACK._loot["r" + r].Get()) : 0;
                c.tR.htmlText = "<b>" + GLOBAL.ioShort(taken) + "<font color=\"#D8CCB0\"> / " + GLOBAL.ioShort(Number(est[r - 1])) + "</font></b>";
            } else {
                c.tR.htmlText = "<b>~" + GLOBAL.ioShort(Number(est[r - 1])) + "</b>";
            }
            GLOBAL.ioFitText(c.tR, 8);
            if (c.mcBar) {
                c.mcBar.visible = false;
            }
        }
        if (this.m_ioBat2Tipped != top) {
            this.m_ioBat2Tipped = top;
            UI_VISITOR.ioBat2Tips(top);
        }
    }

    /** The counters' tips: the numbers in full, and what they are. */
    private static ioBat2Tips(top: UI_TOP): void {
        for (let r: int = 1; r < 5; r++) {
            let c: any = top.mc["mcR" + r];
            let hit: any = c ? (c.mcHit ? c.mcHit : c) : null;
            if (!hit) {
                continue;
            }
            let res: int = r;
            hit.addEventListener(MouseEvent.MOUSE_OVER, (e: MouseEvent): void => {
                let what: string = UI_VISITOR.ioBat2Mode();
                let est: any[] = what ? ATTACK.ioLootEstimate() : null;
                if (!est || UI2._top != top) {
                    return;
                }
                let html: string = "<b>" + KEYS.Get(as3.str(GLOBAL._resourceNames[res - 1])) + "</b>";
                if (what == "attack") {
                    let taken: number = ATTACK._loot && ATTACK._loot["r" + res] ? Number(ATTACK._loot["r" + res].Get()) : 0;
                    html += "<br>" + KEYS.Get("io_bat2_tip_taken", { "v1": GLOBAL.FormatNumber(taken) }) + "<br>" + KEYS.Get("io_bat2_tip_left", { "v1": GLOBAL.FormatNumber(Number(est[res - 1])) });
                } else {
                    html += "<br>" + KEYS.Get("io_bat2_tip_view", { "v1": GLOBAL.FormatNumber(Number(est[res - 1])) });
                }
                UI_TOP.ioTip(hit, html, "below");
            });
            hit.addEventListener(MouseEvent.MOUSE_OUT, (e: MouseEvent): void => {
                if (UI_VISITOR.ioBat2Mode()) {
                    UI_TOP.ioTipHide();
                }
            });
        }
    }

    public Resize(): void {
        if (!this.m_oldScreen || !GLOBAL._SCREEN.equals(this.m_oldScreen)) {
            GLOBAL.RefreshScreen();
            this.m_oldScreen = GLOBAL._SCREEN.clone();
        }
        this.mc.x = GLOBAL._SCREEN.x + GLOBAL._SCREEN.width - this.mc.mcBG.width - 10;
        if (GLOBAL._flags.viximo) {
            this.mc.y = GLOBAL._SCREEN.y + GLOBAL._SCREEN.height - (this.mc.height + 10);
        } else {
            this.mc.y = GLOBAL._SCREENHUD.y - (this.mc.mcBG.height + 10);
        }
        let _loc1_: int = 4;
        while (_loc1_ > 0) {
            if (this["m_resourceBar" + _loc1_]) {
                this["m_resourceBar" + _loc1_].x = GLOBAL._SCREEN.x + GLOBAL._SCREEN.width - 10 - this["m_resourceBar" + _loc1_].width * 0.5;
                this["m_resourceBar" + _loc1_].y = GLOBAL._SCREEN.y + _loc1_ * 40;
            }
            _loc1_--;
        }
    }

    public checkMapRoomHealth(): void {
        let _loc1_: BUILDING11 = null;
        let _loc2_: Vector<any> = InstanceManager.getInstancesByClass(BUILDING11);
        if (_loc2_.length === 0) {
            return;
        }
        _loc1_ = as3.as(as3.vget(_loc2_, 0), BUILDING11);
        if (_loc1_.health < _loc1_.maxHealth / 2) {
            this.mc.bReturn.SetupKey("btn_returnhome");
        }
    }
}
