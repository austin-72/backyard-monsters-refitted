import * as as3 from "as3";
import { int } from "as3";
import { BitmapData, MovieClip, Sprite } from "flash/display";
import { Rectangle } from "flash/geom";
import { BASE, GLOBAL, ImageCache, MapRoomManager, ScaleBitmap, StoneButton, UI_BOTTOM } from "@game";

export class UI_MENU extends Sprite {
    static {
        as3.fields(this, { woodmargin: 10, wood: null, bBuild: null, bQuests: null, bStore: null, bMap: null, bMap1: null, bMap3: null, bKits: null, buttonspacing: 3, _loaded: false, _sorted: false, wood_mc: null });
    }

    public woodmargin: int;
    public wood: ScaleBitmap;
    public bBuild: StoneButton;
    public bQuests: StoneButton;
    public bStore: StoneButton;
    public bMap: StoneButton;
    /** Inferno-only (15 December): Map Room 1, left of the Map Room 2 button (which reads MR2 then). */
    public bMap1: StoneButton;

    /** Inferno-only (15 December, the user's): Map Room 3, just right of MR2, for those the server opens it to. */
    public bMap3: StoneButton;
    public bKits: StoneButton;
    public buttonspacing: int;
    public _loaded: boolean;
    public _sorted: boolean;
    public wood_mc: MovieClip;

    public $ctor(): void {
        super.$ctor();
        this.bBuild = new StoneButton();
        this.bQuests = new StoneButton();
        this.bStore = new StoneButton();
        this.bMap = new StoneButton();
        if (GLOBAL.INFERNO_ONLY) {
            // (16 December, the user's: all of the bar's buttons shorter)
            for (let b of [this.bBuild, this.bQuests, this.bStore, this.bMap]) {
                b.ioHeight = UI_MENU.IO_BUTTON_HEIGHT;
            }
            this.bMap1 = new StoneButton();
            this.bMap1.ioHeight = UI_MENU.IO_BUTTON_HEIGHT;
            // (18 December, night, the user's: Map Room 3's button for everyone: before it opens, a countdown to it
            // (IoMr3Countdown); the server says when (io_mr3_opens))
            if (GLOBAL._flags && (GLOBAL._flags.io_mr3 || GLOBAL._flags.io_mr3_opens)) {
                this.bMap3 = new StoneButton();
                this.bMap3.ioHeight = UI_MENU.IO_BUTTON_HEIGHT;
            }
        }
        if ((BASE.isOutpostMapRoom2Only && !BASE.ioMr3Own)) {
            this.bKits = new StoneButton();
            if (GLOBAL.INFERNO_ONLY) {
                this.bKits.ioHeight = UI_MENU.IO_BUTTON_HEIGHT;
            }
        }
    }

    /** Inferno-only (16 December, the user's): the bar's buttons' height (36 before). */
    public static readonly IO_BUTTON_HEIGHT: int = 28;

    public Setup(): void {
        let cbf1: Function = null;
        cbf1 = (): void => {
            let cbf2: Function = null;
            cbf2 = (param1: string, param2: BitmapData): void => {
                this.wood = new ScaleBitmap(param2.clone());
                this.wood.scale9Grid = new Rectangle(15, 15, 10, 10);
                this.addChild(this.wood);
                this.addChild(this.bBuild);
                // (18 December evening, admintester's #202, "Buildings button should be greyed out while in mr3 outposts": as the
                // original's in a Map Room 3 outpost: its buildings moved, upgraded and repaired, none added)
                if ((MapRoomManager.instance.isInMapRoom3 && !BASE.isMainYardOrInfernoMainYard) || BASE.ioMr3Own) {
                    this.bBuild.Enabled = false;
                }
                if (GLOBAL._loadmode == GLOBAL.mode) {
                    this.addChild(this.bQuests);
                }
                this.addChild(this.bStore);
                if (this.bMap1) {
                    this.addChild(this.bMap1);
                }
                this.addChild(this.bMap);
                if (this.bMap3) {
                    this.addChild(this.bMap3);
                }
                if ((BASE.isOutpostMapRoom2Only && !BASE.ioMr3Own)) {
                    this.addChild(this.bKits);
                }
                this.sortAll();
                this._loaded = true;
                UI_BOTTOM.Resize();
                UI_BOTTOM.Update();
            };
            this.bBuild.SetupKey("ui_topbuildings", 12);
            if (GLOBAL._loadmode == GLOBAL.mode) {
                this.bQuests.SetupKey("ui_topquests", 12);
            }
            this.bStore.SetupKey("ui_topstore", 12);
            this.bMap.SetupKey(GLOBAL.INFERNO_ONLY ? "io_ui_mr2" : "ui_topmap", 12);
            if (this.bMap1) {
                this.bMap1.SetupKey("io_ui_mr1", 12);
            }
            if (this.bMap3) {
                this.bMap3.SetupKey("io_ui_mr3", 12);
            }
            if ((BASE.isOutpostMapRoom2Only && !BASE.ioMr3Own)) {
                this.bKits.SetupKey("btn_kits", 12);
            }
            if (GLOBAL.InfernoMode()) {
                ImageCache.GetImageWithCallBack("ui/stonemenu2.png", cbf2);
            } else {
                ImageCache.GetImageWithCallBack("ui/wood1.png", cbf2);
            }
        };
        if (GLOBAL.InfernoMode()) {
            ImageCache.GetImageGroupWithCallBack("bottom_ui_inferno", ["ui/lava1.png", "ui/lava2.png", "ui/lava3.png", "ui/stonemenu2.png"], cbf1, true, 1);
        } else {
            ImageCache.GetImageGroupWithCallBack("bottom_ui", ["ui/wood1.png", "ui/stone1.png", "ui/stone2.png", "ui/stone3.png"], cbf1, true, 1);
        }
    }

    /**
     * Inferno-only (16 December, the user's: "make the MR1/MR2/MR3 buttons on a new line above buildings/quests/store"):
     * two rows, the map rooms above, each row centred on the bar.
     */
    private ioSortTwoRows(): boolean {
        let bottom: any[] = (BASE.isOutpostMapRoom2Only && !BASE.ioMr3Own) ? [this.bKits, this.bBuild, this.bQuests, this.bStore] : GLOBAL.mode != GLOBAL._loadmode ? [this.bBuild, this.bStore] : [this.bBuild, this.bQuests, this.bStore];
        let top: any[] = [this.bMap1, this.bMap];
        if (this.bMap3) {
            top.push(this.bMap3);
        }
        for (let b of bottom.concat(top)) {
            if (!b || b._bm == null) {
                return false;
            }
        }
        // (24 December, the owner's: all of one width, the two rows lined up)
        let wide: int = 0;
        for (let b of bottom.concat(top)) {
            wide = Math.max(wide, b.ioNatural) | 0;
        }
        for (let b of bottom.concat(top)) {
            if (b.ioMinWidth != wide) {
                b.ioMinWidth = wide;
                b.Setup(b.label, b.size);
                if (b._alert) {
                    b.Alert = b._alert;
                }
            }
        }
        let rowWidth = (row: any[]): number => {
            let w: number = 0;
            for (let b of row) {
                w += b.getButtonWidth();
            }
            return w + this.buttonspacing * (row.length - 1);
        };
        let h: number = UI_MENU.IO_BUTTON_HEIGHT;
        let pad: number = 7;
        let gap: number = 4;
        let width: number = Math.max(rowWidth(bottom), rowWidth(top)) + this.woodmargin * 2;
        let place = (row: any[], y: number): void => {
            let x: number = Math.round((width - rowWidth(row)) / 2);
            for (let b of row) {
                b.x = x;
                b.y = y;
                x += b.getButtonWidth() + this.buttonspacing;
            }
        };
        place(top, pad);
        place(bottom, pad + h + gap);
        this.wood.setSize(width, pad * 2 + h * 2 + gap);
        this._sorted = true;
        return true;
    }

    public sortAll(): boolean {
        if (GLOBAL.INFERNO_ONLY && this.bMap1) {
            return this.ioSortTwoRows();
        }
        let _loc1_: any[] = null;
        let _loc2_: StoneButton = null;
        let _loc3_: StoneButton = null;
        let _loc4_: number = NaN;
        if ((BASE.isOutpostMapRoom2Only && !BASE.ioMr3Own)) {
            _loc1_ = [this.bKits, this.bBuild, this.bQuests, this.bStore, this.bMap];
        } else if (GLOBAL.mode != GLOBAL._loadmode) {
            _loc1_ = [this.bBuild, this.bStore, this.bMap];
        } else {
            _loc1_ = [this.bBuild, this.bQuests, this.bStore, this.bMap];
        }
        // (Inferno-only, 15 December: MR1 just left of MR2)
        if (this.bMap1) {
            _loc1_.splice(_loc1_.length - 1, 0, this.bMap1);
        }
        // (MR3 just right of MR2)
        if (this.bMap3) {
            _loc1_.push(this.bMap3);
        }
        for (_loc3_ of as3.values(_loc1_)) {
            if (_loc3_._bm == null) {
                return false;
            }
            if (!_loc2_) {
                _loc3_.x = this.woodmargin;
            } else {
                _loc3_.x = _loc2_.x + _loc2_.getButtonWidth() + this.buttonspacing;
            }
            _loc3_.y = this.wood.height * 0.5 - _loc3_.getButtonHeight() * 0.5;
            _loc2_ = _loc3_;
        }
        _loc4_ = (this.bMap3 ? this.bMap3.x + this.bMap3.width : this.bMap.x + this.bMap.width) + this.woodmargin;
        this.wood.setSize(_loc4_, this.wood.height);
        this._sorted = true;
        return true;
    }

    public Resize(): void {
        if (this._loaded) {
            this.x = (GLOBAL._SCREEN.x + GLOBAL._SCREEN.width - (this.wood.width + 10)) | 0;
            this.y = (GLOBAL._SCREEN.y + GLOBAL._SCREEN.height - this.wood.height - 10) | 0;
            if (Boolean(UI_BOTTOM._missions) && Boolean(UI_BOTTOM._missions.frame)) {
                this.y = (UI_BOTTOM._missions.y + UI_BOTTOM._missions.frame.y - this.wood.height) | 0;
            }
        }
    }
}
