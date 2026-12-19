import * as as3 from "as3";
import { int } from "as3";
import { DisplayObject, Shape } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { Point, Rectangle } from "flash/geom";
import { IoDesigner, BASE, Button_CLIP, SOUNDS, EnumYardType, GLOBAL, IoGauntlet, IoSiege, KEYS, MAPROOM_DESCENT, MapRoom3, MapRoom3Cell, MapRoom3OutpostSecured, MapRoomCell, MapRoomManager, POPUPS, com_monsters_maproom_advanced_MapRoom as MapRoom, popup_attackend_CLIP } from "@game";

export class popup_attackend extends popup_attackend_CLIP {
    [key: string]: any;

    static {
        as3.fields(this, { _success: false, _ioAct: "", _ioExtra: null, _ioMore: null, _ioMr3Type: 0 });
    }

    /** Inferno-only (16 December evening): the result popup on screen after an attack from Map Room 3, for BASE's takeover. */
    public static ioOpen: popup_attackend = null;

    /** Inferno-only: the Map Room 3 place's type (EnumYardType) when the attack was from Map Room 3, else 0. */
    private _ioMr3Type: int;

    private _success: boolean;

    /** Inferno-only (QoL #86): what the main button does ("takeover", "again", "map"), with Map / Home beside it */
    private _ioAct: string;

    private _ioExtra: Button_CLIP[];

    /** Inferno-only (72's #77): the replay's buttons (Watch replay, Share in chat) and Brag, with the rest (ioJoin). */
    private _ioMore: Button_CLIP[];

    public $ctor(param1?: boolean): void {
        super.$ctor();
        this._success = param1;
        if (this._success) {
            this.tTitle.htmlText = KEYS.Get("newmap_destroyed");
            if (MapRoomManager.instance.isInMapRoom2) {
                if (GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
                    this.tMessage.htmlText = KEYS.Get("newmap_des_wm2");
                } else {
                    this.tMessage.htmlText = KEYS.Get("newmap_des_pl1");
                }
            } else if (GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
                if (BASE.isInfernoMainYardOrOutpost) {
                    if (MAPROOM_DESCENT.InDescent) {
                        this.tMessage.htmlText = KEYS.Get("descent_newmap_des_wm2");
                    } else {
                        this.tMessage.htmlText = KEYS.Get("inf_newmap_des_wm2");
                    }
                } else {
                    this.tMessage.htmlText = KEYS.Get("newmap_des_wm2");
                }
            } else {
                this.tMessage.htmlText = KEYS.Get("newmap_des_pl2");
            }
        } else {
            this.tTitle.htmlText = KEYS.Get("popup_attackended_title");
            if (MapRoomManager.instance.isInMapRoom2) {
                if (GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
                    this.tMessage.htmlText = KEYS.Get("popup_attackended_failedWMYard");
                } else if (BASE.isOutpost) {
                    this.tMessage.htmlText = KEYS.Get("popup_attackended_failedOutpost");
                } else {
                    this.tMessage.htmlText = "";
                }
                // Inferno-only (bug report B6): what it takes, said, as the Under Hall falling is not enough
                if (GLOBAL.INFERNO_ONLY && (GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK || BASE.isOutpost)) {
                    // (16 December: a Map Room 3 place has no Under Hall: its own words. 17 December night: a tribe's
                    // yard on Map Room 3 isn't taken but wrecked at 90%, an Under Hall and all: the yard's words)
                    let ioCell3: MapRoom3Cell = as3.as(GLOBAL._currentCell, MapRoom3Cell);
                    let ioPlace3: boolean = BASE.ioFromMr3 && (ioCell3 == null || ioCell3.cellType == EnumYardType.RESOURCE || ioCell3.cellType == EnumYardType.STRONGHOLD || ioCell3.cellType == EnumYardType.FORTIFICATION);
                    this.tMessage.htmlText = KEYS.Get(ioPlace3 ? "io_attackend_needed3" : "io_attackend_needed", { "v1": BASE._percentDamaged });
                    GLOBAL.ioFitHeight(this.tMessage);
                }
            } else if (GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
                if (BASE.isInfernoMainYardOrOutpost) {
                    if (MAPROOM_DESCENT.InDescent) {
                        this.tMessage.htmlText = KEYS.Get("descent_popup_attackended_failedWMTH");
                    } else {
                        this.tMessage.htmlText = KEYS.Get("inf_popup_attackended_failedWMTH");
                    }
                } else {
                    this.tMessage.htmlText = KEYS.Get("popup_attackended_failedWMTH");
                }
            } else {
                this.tMessage.htmlText = "";
            }
        }
        // Inferno-only (16 December evening, the user's "test and confirm ... taking over outposts works"): won from Map
        // Room 3: a tribe's yard is wrecked and gone; a resource place, stronghold or defender is the player's, its
        // words (MapRoom3OutpostSecured.ioTexts) put here when the save's takeover comes back (ioTaken). It said "You
        // have wrecked this tribe's yard!" for all of them, and offered Map Room 2's paid Take over.
        if (GLOBAL.INFERNO_ONLY && BASE.ioFromMr3) {
            let mr3: MapRoom3Cell = as3.as(GLOBAL._currentCell, MapRoom3Cell);
            this._ioMr3Type = mr3 ? mr3.cellType : BASE.yardType;
            if (this._success) {
                BASE.ioMr3Taken = null;
                popup_attackend.ioOpen = this;
                if (this._ioMr3Type == EnumYardType.RESOURCE || this._ioMr3Type == EnumYardType.STRONGHOLD || this._ioMr3Type == EnumYardType.FORTIFICATION) {
                    this.tMessage.htmlText = KEYS.Get("io_mr3_end_taking");
                } else {
                    this.tMessage.htmlText = KEYS.Get("io_mr3_end_wrecked");
                }
            }
        }
        // Inferno-only Moloch's Gauntlet: its own words, and home (not the map) afterwards.
        if (IoGauntlet.inAttack()) {
            this.tTitle.htmlText = IoGauntlet.endTitle(this._success);
            this.tMessage.htmlText = IoGauntlet.endMessage(this._success);
        }
        // Inferno-only Siege (the Devil's Arcade): how much was wrecked, and how fast; home, then the arcade
        if (IoSiege.inAttack()) {
            this.tTitle.htmlText = IoSiege.endTitle(this._success);
            this.tMessage.htmlText = IoSiege.endMessage(this._success);
        }
        this.tProcessing.htmlText = KEYS.Get("please_wait");
        // (Inferno-only, 23 October: over the button row, so it isn't what a click on a button's label hits)
        if (GLOBAL.INFERNO_ONLY) {
            this.tProcessing.mouseEnabled = false;
        }
        this.bAction.Enabled = false;
        if (IoGauntlet.inAttack() || IoSiege.inAttack()) {
            this.bAction.Setup(KEYS.Get("btn_returnhome"));
        } else if (!MapRoomManager.instance.isInMapRoom2 || BASE.usesInfernoBackend) {
            this.bAction.Setup(KEYS.Get("btn_returnhome"));
        } else {
            this.bAction.Setup(KEYS.Get("btn_openmap"));
        }
        // Inferno-only (QoL #416): the Designer's "Try it": back to the draft afterwards
        if (IoDesigner.ioTryingIt()) {
            this.bAction.Setup(IoDesigner.ioTryItButton());
        }
        this.ioNextSteps();
        this.addEventListener(Event.ENTER_FRAME, as3.bind(this, this.Tick));
    }

    /**
     * Inferno-only (QoL #86): the next steps on the result, after a map attack: Take over now (a won tribe yard or
     * outpost), Attack again (lost), or Back to the map; and Home beside it. (The button used to say "Return Home"
     * and open the map.) Not in the Gauntlet, a Siege or a practice attack.
     */
    private ioNextSteps(): void {
        if (!GLOBAL.INFERNO_ONLY || !MapRoomManager.instance.isInMapRoom2 || IoGauntlet.inAttack() || IoSiege.inAttack() || GLOBAL.ioTestMode() || !GLOBAL._currentCell) {
            return;
        }
        let cell: any = GLOBAL._currentCell;
        // (Map Room 3: taken already, or not; back to Map Room 3, or home. 19 December, the list's #21: lost, Attack again
        // (back to Map Room 3 on the place and its Attack, its questions and price as ever); won a place, Enter it too,
        // once the save says it is the player's (Tick))
        if (this._ioMr3Type) {
            this._ioAct = !this._success && (this._ioMr3Type == EnumYardType.RESOURCE || this._ioMr3Type == EnumYardType.STRONGHOLD || this._ioMr3Type == EnumYardType.FORTIFICATION || this._ioMr3Type == EnumYardType.OUTPOST || this._ioMr3Type == EnumYardType.PLAYER) ? "again3" : "map";
        } else if (this._success && (cell._base | 0) != 2) {
            this._ioAct = "takeover";
        } else if (this._success) {
            this._ioAct = "map";
        } else {
            this._ioAct = "again";
        }
        let y0: number = this.bAction.y;
        // (centred in the frame: the one button sat right of the middle)
        let mid: number = this.mcFrame ? this.mcFrame.x + this.mcFrame.width / 2 : this.bAction.x + this.bAction.width / 2;
        this.bAction.Setup(KEYS.Get(this._ioAct == "takeover" ? "io_end_takeover" : (this._ioAct == "again" || this._ioAct == "again3" ? "io_end_again" : "io_end_map")), false, 110, 0);
        this.bAction.name = "ioEndMain";
        let labels: string[] = this._ioAct == "map" ? ["io_end_home"] : ["io_end_map", "io_end_home"];
        // (#21: a place won on Map Room 3: Enter it, shown once it is the player's)
        if (this._ioAct == "map" && this._ioMr3Type && this._success && (this._ioMr3Type == EnumYardType.RESOURCE || this._ioMr3Type == EnumYardType.STRONGHOLD || this._ioMr3Type == EnumYardType.FORTIFICATION)) {
            labels = ["io_end_enter", "io_end_home"];
        }
        this._ioExtra = [];
        for (let k of labels) {
            let b: Button_CLIP = new Button_CLIP();
            b.Setup(KEYS.Get(k), false, k == "io_end_home" ? 66 : 100, 0);
            b.name = k == "io_end_home" ? "ioEndHome" : k == "io_end_enter" ? "ioEndEnter" : "ioEndMap";
            if (k == "io_end_enter") {
                b.visible = false;
            }
            b.y = y0;
            b.Enabled = false;
            this.addChild(b);
            this._ioExtra.push(b);
        }
        // in a row
        let row: any[] = [this.bAction].concat(this._ioExtra);
        let total: number = 0;
        for (let b of row) {
            total += b.width;
        }
        total += 8 * (row.length - 1);
        let x: number = mid - total / 2;
        for (let b of row) {
            b.x = x;
            x += b.width + 8;
        }
        this.ioFitRow(row, total, mid);
    }

    /**
     * Inferno-only (23 October, the user's: "the popup has buttons under it, fit them in the box"): the row under the
     * message's white box, and the frame made wide and tall enough to hold it (frame.ioResize). "Please wait" no
     * longer takes the clicks meant for the first button under it (the user's: "the take over / attack again button
     * can't be clicked on the text").
     */
    private ioFitRow(row: any[], total: number, mid: number): void {
        this.tProcessing.mouseEnabled = false;
        let fr: any = this.mcFrame;
        if (!fr || !fr.ioResize) {
            return;
        }
        // (the white box the title and message are on: the shape under the title)
        let box: Rectangle = null;
        for (let i: int = 0; i < this.numChildren; i++) {
            let c: DisplayObject = this.getChildAt(i);
            if (c instanceof Shape) {
                let r: Rectangle = c.getBounds(this);
                if (r.contains(this.tTitle.x + 4, this.tTitle.y + 4) && (!box || r.width * r.height < box.width * box.height)) {
                    box = r;
                }
            }
        }
        let top: number = box ? box.bottom + 10 : this.bAction.y;
        for (let b of row) {
            b.y = Math.round(top);
        }
        // (please wait over the row, as before)
        this.tProcessing.y = Math.round(top + 6);
        let w: number = Math.max(fr.width, total + 56);
        let h: number = top + 30 + 26 - fr.y;
        fr.ioResize(w, h, Math.round(mid - w / 2), fr.y);
    }

    /**
     * Inferno-only (1 December, 72's #77: "Make all the buttons in the same box, remove the box the bottom buttons
     * are inside of. Make it look nice"): Watch replay, Share in chat and Brag (ATTACK.ioReplayBar) are buttons as the
     * result's own (no strip of their own any more), and all of them one grid in the frame's foot: rows of three (two
     * when four), every button the same width, the frame made to hold them. `items`: { label, name, click(button) }.
     */
    public ioJoin(items: any[]): void {
        if (!items || !items.length) {
            return;
        }
        this._ioMore = [];
        for (let it of items) {
            let b: Button_CLIP = new Button_CLIP();
            b.Setup(String(it.label), false, 100, 0);
            b.name = String(it.name);
            b.Enabled = true;
            let click: Function = it.click;
            b.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
                if (b.Enabled) {
                    SOUNDS.Play("click1");
                    click(b);
                }
            });
            this.addChild(b);
            this._ioMore.push(b);
        }
        let all: Button_CLIP[] = [this.bAction].concat(this._ioExtra || [], this._ioMore);
        const BW: int = 128;
        const BH: int = 26;
        const GAP: int = 8;
        let per: int = (all.length == 4 ? 2 : Math.min(3, all.length)) | 0;
        let rows: int = Math.ceil(all.length / per) | 0;
        for (let b of all) {
            // (from its own size: the row's were made 66 to 110 wide first)
            b.scaleX = 1;
            b.scaleY = 1;
            b.Setup(b.label ? String(b.label) : "", false, BW, BH);
        }
        // (the same scale for all: a label fitted wider than the button's face made its button a little smaller)
        let sx: number = this._ioMore[0].scaleX;
        let sy: number = this._ioMore[0].scaleY;
        for (let b of all) {
            b.scaleX = sx;
            b.scaleY = sy;
        }
        let mid: number = this.mcFrame ? this.mcFrame.x + this.mcFrame.width / 2 : this.bAction.x + this.bAction.width / 2;
        // (the white box with the title and message as wide as the grid under it, the text with it)
        this.ioWidenBox(per * BW + (per - 1) * GAP, mid);
        let top: number = this.ioRowTop();
        for (let i: int = 0; i < all.length; i++) {
            let r: int = (i / per) | 0;
            let inRow: int = Math.min(per, all.length - r * per) | 0;
            let rowW: number = inRow * BW + (inRow - 1) * GAP;
            all[i].x = Math.round(mid - rowW / 2 + (i - r * per) * (BW + GAP));
            all[i].y = Math.round(top + r * (BH + GAP));
        }
        this.tProcessing.y = Math.round(top + 6);
        let fr: any = this.mcFrame;
        if (fr && fr.ioResize) {
            let gridW: number = per * BW + (per - 1) * GAP;
            let w: number = Math.max(fr.width, gridW + 56);
            let h: number = top + rows * BH + (rows - 1) * GAP + 30 - fr.y;
            fr.ioResize(w, h, Math.round(mid - w / 2), fr.y);
        }
    }

    /** The white box the title and message are on (the smallest shape under the title), or null. */
    private ioBox(): Shape {
        let box: Shape = null;
        let area: number = Infinity;
        for (let i: int = 0; i < this.numChildren; i++) {
            let c: DisplayObject = this.getChildAt(i);
            if (c instanceof Shape) {
                let r: Rectangle = c.getBounds(this);
                if (r.contains(this.tTitle.x + 4, this.tTitle.y + 4) && r.width * r.height < area) {
                    box = c as Shape;
                    area = r.width * r.height;
                }
            }
        }
        return box;
    }

    /** Where the buttons start: under the white box (ioFitRow's). */
    private ioRowTop(): number {
        let box: Shape = this.ioBox();
        return box ? box.getBounds(this).bottom + 10 : this.bAction.y;
    }

    /** The white box made `w` wide on the middle, its title and message moved and widened with it (never narrower). */
    private ioWidenBox(w: number, mid: number): void {
        let box: Shape = this.ioBox();
        if (!box) {
            return;
        }
        let r: Rectangle = box.getBounds(this);
        if (w <= r.width) {
            return;
        }
        let x0: number = r.x;
        box.width = w;
        let r2: Rectangle = box.getBounds(this);
        box.x += Math.round(mid - w / 2) - r2.x;
        let dx: number = Math.round(mid - w / 2) - x0;
        let dw: number = w - r.width;
        for (let t of [this.tTitle, this.tMessage]) {
            if (t) {
                t.x += dx;
                t.width += dw;
            }
        }
    }

    private ioStep(what: string): void {
        SOUNDS.Play("click1");
        if (popup_attackend.ioOpen == this) {
            popup_attackend.ioOpen = null;
        }
        // (19 December, #21: Attack again: Map Room 3 again on the place, and its Attack; Enter it: on it, and into its yard)
        let at3: MapRoom3Cell = this._ioMr3Type ? as3.as(GLOBAL._currentCell, MapRoom3Cell) : null;
        if (this._ioMr3Type && at3 && (what == "enter" || (what == "main" && this._ioAct == "again3"))) {
            MapRoom3.ioFocus = new Point(at3.cellX, at3.cellY);
            if (what == "enter") {
                MapRoom3.ioEnterAt = new Point(at3.cellX, at3.cellY);
            } else {
                MapRoom3.ioAttackAt = new Point(at3.cellX, at3.cellY);
            }
        }
        // (from Map Room 3: home, then Map Room 3 again, as the attack's own end does (ATTACK))
        if (this._ioMr3Type && what != "home") {
            // (admintester's #210: Map Room 3 straight away, not the home yard first)
            POPUPS.Next();
            MapRoomManager.instance.ioBackToMr3();
            return;
        }
        if (what == "home") {
            BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.MAIN_YARD);
            POPUPS.Next();
            return;
        }
        // (23 October: only a map cell has it; anything else (a Map Room 3 cell) is left as it is, where it threw)
        let wonCell: MapRoomCell = as3.as(GLOBAL._currentCell, MapRoomCell);
        if (this._success && wonCell) {
            wonCell.destroyed = 1;
        }
        MapRoom.showEnemyWait = true;
        // (the yard's window, then its Take over or Attack, with that window's own checks)
        MapRoom.ioActWait = what == "main" && this._ioAct != "map" ? this._ioAct : "";
        MapRoomManager.instance.Show();
        POPUPS.Next();
    }

    /** Inferno-only (16 December evening): the save's takeover is back (BASE): what was taken, on this popup. */
    public ioTaken(): void {
        let t: string[] = BASE.ioMr3Taken ? MapRoom3OutpostSecured.ioTexts(this._ioMr3Type || BASE.ioMr3Taken.type, BASE.ioMr3Taken.data) : null;
        if (!t) {
            return;
        }
        this.tTitle.htmlText = t[0];
        // (19 December, the overnight hunt: a long title (Turkish) lost its end: one line, shrunk to fit)
        GLOBAL.ioFitText(this.tTitle, 14);
        this.tMessage.htmlText = t[1];
        // (admintester's #209: no Enter button: the buttons were made ready (Tick) on a save that came back before the
        // one that took the place: Enter shown here too, as the place is now the player's)
        for (let b of (this._ioExtra ?? [])) {
            if (b.name == "ioEndEnter" && !b.visible) {
                b.visible = true;
                b.Enabled = BASE._saveCounterA == BASE._saveCounterB;
            }
        }
        this.ioTallBox();
    }

    /**
     * Inferno-only (16 December evening): the white box made tall enough for its message (a place taken has four
     * lines more, cut off at "2 cell attack range"), the buttons under it moved down and the frame grown with them.
     */
    private ioTallBox(): void {
        let box: Shape = this.ioBox();
        let more: number = Math.ceil(this.tMessage.textHeight + 6 - this.tMessage.height);
        if (!box || more <= 0) {
            return;
        }
        let r: Rectangle = box.getBounds(this);
        let below: number = r.bottom - 2;
        // (by its scale, its top kept where it was)
        box.scaleY = box.scaleY * (r.height + more) / r.height;
        box.y += r.y - box.getBounds(this).y;
        this.tMessage.height += more;
        let bottom: number = 0;
        let fr: any = this.mcFrame;
        for (let i: int = 0; i < this.numChildren; i++) {
            let c: DisplayObject = this.getChildAt(i);
            if (c === box || c === fr || c === this.tMessage || c === this.tTitle) {
                continue;
            }
            if (c.y >= below) {
                c.y += more;
            }
            if (c.visible && c instanceof Button_CLIP) {
                bottom = Math.max(bottom, c.getBounds(this).bottom);
            }
        }
        if (fr && fr.ioResize && bottom > 0) {
            fr.ioResize(fr.width, bottom + 30 - fr.y, fr.x, fr.y);
        }
    }

    private Tick(param1: Event): void {
        if (BASE._saveCounterA == BASE._saveCounterB) {
            this.bAction.Enabled = true;
            this.tProcessing.htmlText = "";
            // (Map Room 3: the save is back: the place taken (ioTaken did it), or, at under 90% on the server, not)
            if (this._success && popup_attackend.ioOpen == this && this._ioMr3Type != EnumYardType.EMPTY && !BASE.ioMr3Taken) {
                this.tMessage.htmlText = KEYS.Get("io_mr3_end_nottaken");
                GLOBAL.ioFitHeight(this.tMessage);
            }
            if (this._ioAct) {
                this.bAction.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => this.ioStep("main"));
                for (let b of this._ioExtra) {
                    b.Enabled = true;
                    // (#21: Enter it only once the place is the player's)
                    if (b.name == "ioEndEnter") {
                        b.visible = Boolean(BASE.ioMr3Taken);
                    }
                    b.addEventListener(MouseEvent.CLICK, b.name == "ioEndHome" ? (e: MouseEvent): void => this.ioStep("home") : b.name == "ioEndEnter" ? (e: MouseEvent): void => this.ioStep("enter") : (e: MouseEvent): void => this.ioStep("map"));
                }
            } else {
                this.bAction.addEventListener(MouseEvent.CLICK, as3.bind(this, this.End));
            }
            this.removeEventListener(Event.ENTER_FRAME, as3.bind(this, this.Tick));
        }
    }

    private End(param1: MouseEvent): void {
        // Inferno-only (QoL #416): the Designer's "Try it": back to the draft, not the map
        if (IoDesigner.ioTryingIt()) {
            IoDesigner.ioTryItBack();
            POPUPS.Next();
            return;
        }
        if (IoGauntlet.inAttack()) {
            IoGauntlet.ReturnHome();
            POPUPS.Next();
            return;
        }
        if (IoSiege.inAttack()) {
            IoSiege.ReturnHome();
            POPUPS.Next();
            return;
        }
        if (MapRoomManager.instance.isInMapRoom2) {
            MapRoom.showEnemyWait = true;
            if (this._success && Boolean(GLOBAL._currentCell)) {
                (as3.as(GLOBAL._currentCell, MapRoomCell)).destroyed = 1;
            }
            MapRoomManager.instance.Show();
        } else if (GLOBAL._loadmode == GLOBAL.mode) {
            BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.MAIN_YARD);
        } else if (MAPROOM_DESCENT._inDescent) {
            MAPROOM_DESCENT.ExitDescent();
            BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.MAIN_YARD);
        } else {
            BASE.LoadBase(GLOBAL._infBaseURL, 0, 0, "ibuild", false, EnumYardType.INFERNO_YARD);
        }
        POPUPS.Next();
    }
}
