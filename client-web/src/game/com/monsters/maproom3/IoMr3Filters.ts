import * as as3 from "as3";
import { int } from "as3";
import { DisplayObject, Graphics, MovieClip, Shape, Sprite } from "flash/display";
import { Event, FocusEvent, MouseEvent } from "flash/events";
import { TextField } from "flash/text";
import { EnumBaseRelationship, EnumYardType, IoMapUi, KEYS, MapRoom3, MapRoom3Cell, SOUNDS } from "@game";

/**
 * Inferno-only (17 December, the user's: "Add a filters button to the top where the - + and full screen button are, it
 * should work like the filters button in MR2"): Map Room 3's filters, as Map Room 2's (IoMapFilters, IoMapFiltersPopup):
 * a round gold button with a funnel left of the zoom and full screen buttons; a panel under it in two columns.
 *  - Show: whose places (yours, your alliance and friends, hostile players, neutral players, the wild tribes); which
 *    places (homes, strongholds, resource cells, defenders, tribe yards); on the map: my reach, bookmarks.
 *  - Targets: a level range, hide protected places, hide places under attack, hide wrecked places, only in my reach;
 *    and what happens to the places these leave out: faded (as Map Room 2's) or hidden.
 * Your own places always show. A dot on the button says something is filtered. Kept for the session.
 * A place left out by "Show" is not drawn; by "Targets", faded (or hidden). MapRoom3CellGraphic asks look().
 */
export class IoMr3Filters extends Sprite {
    static {
        as3.fields(this, { _button: null, _mark: null, _panel: null });
    }

    /** Whose: you, alliance and friends, hostile, neutral, tribes. */
    public static whose: any[] = [true, true, true, true, true];
    /** Which: homes, strongholds, resource cells, defenders, tribe yards. */
    public static kinds: any[] = [true, true, true, true, true];
    public static reach: boolean = true;
    public static bookmarks: boolean = true;
    public static minLevel: int = 0;
    public static maxLevel: int = 0;
    public static hideProtected: boolean = false;
    public static hideAttacked: boolean = false;
    public static hideWrecked: boolean = false;
    public static inReachOnly: boolean = false;
    public static dim: boolean = true;
    public static readonly FAINT: number = 0.28;
    public static readonly LEVEL_TOP: int = 99;
    /** Goes up with every change (the places' looks go by it: MapRoom3CellGraphic.ioLook). */
    public static version: int = 0;

    private static readonly SIZE: int = 30;
    private static readonly PANEL_W: int = 186;
    private static readonly WIDE_W: int = 372;

    private _button: Sprite;
    private _mark: Shape;
    private _panel: Sprite;

    public $ctor(): void {
        super.$ctor();
        this.name = "ioMr3Filters";
        this._button = new Sprite();
        this._button.name = "ioMr3FiltersButton";
        this.drawButton(this._button.graphics);
        this._button.buttonMode = true;
        this._button.mouseChildren = false;
        this._button.addEventListener(MouseEvent.CLICK, as3.bind(this, this.onButton));
        this._button.addEventListener(MouseEvent.ROLL_OVER, (e: MouseEvent): void => {
            this._button.alpha = 0.8;
        });
        this._button.addEventListener(MouseEvent.ROLL_OUT, (e: MouseEvent): void => {
            this._button.alpha = 1;
        });
        this.addChild(this._button);
        this._mark = new Shape();
        this._mark.graphics.lineStyle(1, 0x3B2410, 1);
        this._mark.graphics.beginFill(0xFF4828, 1);
        this._mark.graphics.drawCircle(IoMr3Filters.SIZE - 4, 4, 4.5);
        this._mark.graphics.endFill();
        this._button.addChild(this._mark);
        this.addEventListener(MouseEvent.MOUSE_DOWN, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        this.addEventListener(MouseEvent.MOUSE_WHEEL, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        this.update();
    }

    // ---- the filters -------------------------------------------------------------------------------------------------

    /** Whether any of the target filters is on. */
    public static get targeting(): boolean {
        return IoMr3Filters.minLevel > 0 || IoMr3Filters.maxLevel > 0 || IoMr3Filters.hideProtected || IoMr3Filters.hideAttacked || IoMr3Filters.hideWrecked || IoMr3Filters.inReachOnly;
    }

    /** Whether anything is filtered (the dot on the button). */
    public static get active(): boolean {
        for (let on of IoMr3Filters.whose.concat(IoMr3Filters.kinds)) {
            if (!on) {
                return true;
            }
        }
        return IoMr3Filters.targeting;
    }

    public static reset(): void {
        IoMr3Filters.whose = [true, true, true, true, true];
        IoMr3Filters.kinds = [true, true, true, true, true];
        IoMr3Filters.minLevel = IoMr3Filters.maxLevel = 0;
        IoMr3Filters.hideProtected = IoMr3Filters.hideAttacked = IoMr3Filters.hideWrecked = IoMr3Filters.inReachOnly = false;
        ++IoMr3Filters.version;
    }

    /** Whose a place is: 0 yours, 1 alliance and friends, 2 hostile, 3 neutral, 4 a tribe's. */
    private static whoseOf(c: MapRoom3Cell): int {
        if (c.relationship == EnumBaseRelationship.k_RELATIONSHIP_SELF || c.isOwnedByPlayer) {
            return 0;
        }
        if (c.isOwnedByWildMonster || !(c.userID > 0)) {
            return 4;
        }
        if (c.relationship == EnumBaseRelationship.k_RELATIONSHIP_ALLY) {
            return 1;
        }
        if (c.relationship == EnumBaseRelationship.k_RELATIONSHIP_NEUTRAL) {
            return 3;
        }
        return 2;
    }

    /** What a place is: 0 a home, 1 a stronghold, 2 a resource cell, 3 a defender, 4 a tribe yard. */
    private static kindOf(c: MapRoom3Cell): int {
        switch (c.cellType) {
            case EnumYardType.PLAYER:
                return 0;
            case EnumYardType.STRONGHOLD:
                return 1;
            case EnumYardType.RESOURCE:
                return 2;
            case EnumYardType.FORTIFICATION:
                return 3;
        }
        return 4;
    }

    /** How a place is drawn: 1 as it is, FAINT faded, 0 not at all. */
    public static look(c: MapRoom3Cell): number {
        if (!c || !c.DoesContainDisplayableBase()) {
            return 1;
        }
        let w: int = IoMr3Filters.whoseOf(c);
        if (w == 0) {
            return 1;
        }
        if (!IoMr3Filters.whose[w] || !IoMr3Filters.kinds[IoMr3Filters.kindOf(c)]) {
            return 0;
        }
        if (!IoMr3Filters.targeting) {
            return 1;
        }
        let level: int = c.baseLevel | 0;
        let out: boolean = (IoMr3Filters.minLevel > 0 && level < IoMr3Filters.minLevel) || (IoMr3Filters.maxLevel > 0 && level > IoMr3Filters.maxLevel)
            || (IoMr3Filters.hideProtected && c.hasDamageProtection) || (IoMr3Filters.hideAttacked && Boolean(c.ioUnderAttack))
            || (IoMr3Filters.hideWrecked && (c.isDestroyed || (c.damage | 0) >= 90)) || (IoMr3Filters.inReachOnly && !c.isInAttackRange);
        if (!out) {
            return 1;
        }
        return IoMr3Filters.dim ? IoMr3Filters.FAINT : 0;
    }

    // ---- the button and its panel (as Map Room 2's IoMapFiltersPopup) -------------------------------------------------

    /** A round gold button like the map's zoom buttons, with a funnel on it. */
    private drawButton(g: Graphics): void {
        let r: number = IoMr3Filters.SIZE * 0.5;
        g.lineStyle(2, 0x6B4A12, 1, true);
        g.beginFill(0xE2B227, 1);
        g.drawCircle(r, r, r - 1);
        g.endFill();
        g.lineStyle();
        g.beginFill(0x3B2410, 1);
        g.moveTo(r - 8, r - 7);
        g.lineTo(r + 8, r - 7);
        g.lineTo(r + 2, r);
        g.lineTo(r + 2, r + 7);
        g.lineTo(r - 2, r + 9);
        g.lineTo(r - 2, r);
        g.lineTo(r - 8, r - 7);
        g.endFill();
    }

    public static get size(): int {
        return IoMr3Filters.SIZE;
    }

    public get isOpen(): boolean {
        return this._panel != null;
    }

    private update(): void {
        this._mark.visible = IoMr3Filters.active;
    }

    private onButton(e: MouseEvent): void {
        e.stopPropagation();
        SOUNDS.Play("click1");
        if (this._panel) {
            this.Close();
        } else {
            this.open();
        }
    }

    private box(text: string, on: boolean, set: Function, w: int, name: string = null, dot: int = -1): MovieClip {
        let b: MovieClip = IoMapUi.checkbox(text, on, (v: boolean): void => {
            set(v);
            this.changed();
        }, w, dot);
        if (name) {
            b.name = name;
        }
        return b;
    }

    private open(): void {
        this.Close();
        this._panel = new Sprite();
        this._panel.name = "ioMr3FiltersPanel";
        let w: int = (IoMr3Filters.PANEL_W - 20) | 0;
        let y: int = 8;
        let title: TextField = IoMapUi.label(KEYS.Get("io_tr_mapf_title"), 10, IoMapUi.MUTED, true, 100);
        title.x = 10;
        title.y = y;
        this._panel.addChild(title);
        let close: Sprite = new Sprite();
        IoMapUi.hitArea(close.graphics, 18, 18);
        IoMapUi.cross(close.graphics, 5, 5, 8, IoMapUi.MUTED);
        close.x = IoMr3Filters.WIDE_W - 24;
        close.y = y - 1;
        close.buttonMode = true;
        close.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            e.stopPropagation();
            this.Close();
        });
        this._panel.addChild(close);
        y += 20;
        y += this.heading(KEYS.Get("io_mr3_filt_whose"), y);
        let whoseKeys: any[] = ["io_mr3_filt_you", "io_mr3_filt_friends", "io_mr3_filt_hostile", "io_mr3_filt_neutral", "io_mr3_filt_tribes"];
        // (the you row: always shown, as Map Room 2's; greyed by being on)
        for (let i: int = 1; i < whoseKeys.length; i++) {
            let k: int = i;
            let b: MovieClip = this.box(KEYS.Get(whoseKeys[i]), Boolean(IoMr3Filters.whose[i]), (v: boolean): void => {
                IoMr3Filters.whose[k] = v;
            }, w, "ioMr3FiltWhose" + i);
            b.x = 10;
            b.y = y;
            this._panel.addChild(b);
            y += 20;
        }
        y += 4;
        y += this.heading(KEYS.Get("io_mr3_filt_kinds"), y);
        let kindKeys: any[] = ["io_mr3_filt_homes", "io_mr3_filt_strongholds", "io_mr3_filt_resources", "io_mr3_filt_defenders", "io_mr3_filt_tribeyards"];
        for (let i: int = 0; i < kindKeys.length; i++) {
            let k: int = i;
            let b: MovieClip = this.box(KEYS.Get(kindKeys[i]), Boolean(IoMr3Filters.kinds[i]), (v: boolean): void => {
                IoMr3Filters.kinds[k] = v;
            }, w, "ioMr3FiltKind" + i);
            b.x = 10;
            b.y = y;
            this._panel.addChild(b);
            y += 20;
        }
        y += 4;
        y += this.heading(KEYS.Get("io_tr_mapf_on_map"), y);
        let rb: MovieClip = this.box(KEYS.Get("io_mr3_filt_reach"), IoMr3Filters.reach, (v: boolean): void => {
            IoMr3Filters.reach = v;
        }, w, "ioMr3FiltReach");
        rb.x = 10;
        rb.y = y;
        this._panel.addChild(rb);
        y += 20;
        let bb: MovieClip = this.box(KEYS.Get("io_tr_mapf_bookmarks"), IoMr3Filters.bookmarks, (v: boolean): void => {
            IoMr3Filters.bookmarks = v;
        }, w, "ioMr3FiltBookmarks");
        bb.x = 10;
        bb.y = y;
        this._panel.addChild(bb);
        y += 26;
        let yR: int = this.targets(IoMr3Filters.PANEL_W + 6, 8, w);
        if (yR > y) {
            y = yR;
        }
        if (IoMr3Filters.active) {
            let reset: MovieClip = IoMapUi.button(KEYS.Get("io_tr_mapf_reset"), w, 22, (e: MouseEvent): void => {
                IoMr3Filters.reset();
                this.changed();
            }, "grey", 10);
            reset.name = "ioMr3FiltReset";
            reset.x = 10;
            reset.y = y;
            this._panel.addChild(reset);
            y += 30;
        }
        y += 4;
        IoMapUi.roundBox(this._panel.graphics, 0, 0, IoMr3Filters.WIDE_W, y, IoMapUi.PAPER, 1, IoMapUi.EDGE, 8, 2);
        this._panel.graphics.lineStyle(1, IoMapUi.RULE, 1);
        this._panel.graphics.moveTo(IoMr3Filters.PANEL_W, 28);
        this._panel.graphics.lineTo(IoMr3Filters.PANEL_W, y - 10);
        this._panel.graphics.lineStyle();
        // under the button, its right edge on the zoom buttons' right (the HUD says where that is: panelRight)
        this._panel.x = this.panelRight - IoMr3Filters.WIDE_W;
        this._panel.y = IoMr3Filters.SIZE + 6;
        this.addChild(this._panel);
        // (over the minimap and the rest of the HUD)
        if (this.parent) {
            this.parent.addChild(this);
        }
    }

    /** Where the panel's right edge goes, from the button's left (the HUD sets it: the right of the zoom buttons). */
    public panelRight: number = 0;

    private heading(text: string, y: int, x: int = 10): int {
        let t: TextField = IoMapUi.label(text, 9, IoMapUi.MUTED, true, (IoMr3Filters.PANEL_W - 20) | 0);
        t.x = x;
        t.y = y + 2;
        this._panel.addChild(t);
        return 18;
    }

    private targets(x: int, y: int, w: int): int {
        y += 20;
        y += this.heading(KEYS.Get("io_map2_filters_targets"), y, x);
        let label: TextField = IoMapUi.label(KEYS.Get("io_map2_filters_level"), 11, IoMapUi.INK, false, 50);
        label.x = x;
        label.y = y + 2;
        this._panel.addChild(label);
        let min: TextField = this.levelBox("ioMr3FiltMin", IoMr3Filters.minLevel, x + 46, y, (n: int): void => {
            IoMr3Filters.minLevel = n;
        });
        let to: TextField = IoMapUi.label(KEYS.Get("io_map2_filters_to"), 11, IoMapUi.INK, false, 26, "center");
        to.x = min.x + min.width + 2;
        to.y = y + 2;
        this._panel.addChild(to);
        this.levelBox("ioMr3FiltMax", IoMr3Filters.maxLevel, to.x + to.width + 2, y, (n: int): void => {
            IoMr3Filters.maxLevel = n;
        });
        y += 24;
        let rows: any[] = [
            ["io_mr3_filt_protected", IoMr3Filters.hideProtected, (v: boolean): void => { IoMr3Filters.hideProtected = v; }, "ioMr3FiltProtected"],
            ["io_mr3_filt_attacked", IoMr3Filters.hideAttacked, (v: boolean): void => { IoMr3Filters.hideAttacked = v; }, "ioMr3FiltAttacked"],
            ["io_mr3_filt_wrecked", IoMr3Filters.hideWrecked, (v: boolean): void => { IoMr3Filters.hideWrecked = v; }, "ioMr3FiltWrecked"],
            ["io_mr3_filt_inreach", IoMr3Filters.inReachOnly, (v: boolean): void => { IoMr3Filters.inReachOnly = v; }, "ioMr3FiltInReach"],
        ];
        for (let r of rows) {
            let b: MovieClip = this.box(KEYS.Get(r[0]), r[1], r[2], w, r[3]);
            b.x = x;
            b.y = y;
            this._panel.addChild(b);
            y += 20;
        }
        y += 4;
        y += this.heading(KEYS.Get("io_mr3_filt_left_out"), y, x);
        let fade: MovieClip = this.box(KEYS.Get("io_map2_filters_fade"), IoMr3Filters.dim, (v: boolean): void => {
            IoMr3Filters.dim = v;
        }, w, "ioMr3FiltFade");
        fade.x = x;
        fade.y = y;
        this._panel.addChild(fade);
        y += 22;
        let note: TextField = IoMapUi.label(KEYS.Get("io_mr3_filt_note"), 9, IoMapUi.MUTED, false, w);
        note.multiline = true;
        note.wordWrap = true;
        note.height = 28;
        note.x = x;
        note.y = y;
        this._panel.addChild(note);
        y += 30;
        return y;
    }

    /** A box for a level (1-99; empty or 0: no limit). Typing applies at once. */
    private levelBox(name: string, value: int, x: number, y: number, set: Function): TextField {
        let field: TextField = IoMapUi.input(11, IoMapUi.INK, 30, 2);
        field.name = name;
        field.restrict = "0-9";
        field.text = value > 0 ? String(value) : "";
        field.border = true;
        field.borderColor = IoMapUi.EDGE;
        field.background = true;
        field.backgroundColor = 16776175;
        field.height = 18;
        field.x = x;
        field.y = y;
        field.addEventListener(Event.CHANGE, (e: Event): void => {
            set(Math.max(0, Math.min(IoMr3Filters.LEVEL_TOP, Number(field.text) | 0)) | 0);
            ++IoMr3Filters.version;
            this.update();
            IoMr3Filters.apply();
        });
        field.addEventListener(FocusEvent.FOCUS_OUT, (e: FocusEvent): void => {
            if (this._panel && this._panel.contains(field)) {
                this.open();
            }
        });
        this._panel.addChild(field);
        return field;
    }

    /** The map drawn again for the filters as they are now. */
    public static apply(): void {
        let w: any = MapRoom3.mapRoom3Window;
        if (w) {
            w.ioFiltersChanged();
        }
    }

    private changed(): void {
        ++IoMr3Filters.version;
        this.update();
        IoMr3Filters.apply();
        if (this._panel) {
            this.open();
        }
    }

    /** A press anywhere else closes the panel. */
    public ioStageDown(target: DisplayObject): void {
        if (this._panel && target && !this.contains(target)) {
            this.Close();
        }
    }

    public Close(): void {
        if (this._panel) {
            if (this._panel.parent) {
                this._panel.parent.removeChild(this._panel);
            }
            this._panel = null;
        }
    }

    public Cleanup(): void {
        this.Close();
        if (this.parent) {
            this.parent.removeChild(this);
        }
    }
}
