import * as as3 from "as3";
import { int, uint } from "as3";
import { DisplayObject, MovieClip, Sprite } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { DescentMapRoom, GLOBAL, IoMapUi, KEYS, ListView_CLIP, MAPROOM_DESCENT, MAPROOM_INFERNO, SOUNDS, TweenLite, com_monsters_maproom_inferno_MapRoom as MapRoom, com_monsters_maproom_inferno_PlayerLayer as PlayerLayer, com_monsters_maproom_inferno_model_BaseObject as BaseObject, com_monsters_maproom_inferno_views_ListViewArrow as ListViewArrow, com_monsters_maproom_inferno_views_ListViewItem as ListViewItem, com_monsters_maproom_inferno_views_WMListViewItem as WMListViewItem } from "@game";

export class ListView extends ListView_CLIP {
    static {
        as3.fields(this, { players: null, rows: null, gotFirstData: false, shell: null, bNext: null, bPrevious: null, currentSort: null, sortedData: null, reversed: false, currentPage: 0, pageLimit: 0, currentSorter: null, rowsPerPage: 7, btns: null, _BRIDGE: null, ioShown: null, ioBar: null, ioProtBtn: null, ioNavOn: false });
    }

    public players: PlayerLayer;
    public rows: any[];
    private gotFirstData: boolean;
    private shell: Sprite;
    public bNext: ListViewArrow;
    public bPrevious: ListViewArrow;
    private currentSort: string;
    private sortedData: any[];
    private reversed: boolean;
    private currentPage: uint;
    private pageLimit: uint;
    private currentSorter: MovieClip;
    private rowsPerPage: uint;
    private btns: any[];
    private _BRIDGE: any;
    /** Inferno-only Map Room 1 (15 December, the user's picks): the rows shown (Attackable now), its switch, the Protection header. */
    private ioShown: any[];
    private ioBar: Sprite;
    private ioProtBtn: MovieClip;
    private ioNavOn: boolean;

    /** Attackable now: kept for the session, as the sort is. */
    public static ioOnlyAttackable: boolean = false;

    public $ctor(): void {
        let _loc1_: MovieClip = null;
        super.$ctor();
        this.btns = [this.levelBtn, this.lastSeenBtn, this.nameBtn, this.winBtn, this.statusBtn];
        for (_loc1_ of as3.values(this.btns)) {
            _loc1_.addEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.sortHandler));
            _loc1_.mouseChildren = false;
            _loc1_.useHandCursor = true;
            _loc1_.buttonMode = true;
        }
        this.bPrevious = new ListViewArrow();
        this.bPrevious.rotation = 180;
        this.bPrevious.x = -20;
        this.bPrevious.y = 190;
        this.bPrevious.Trigger();
        this.addChild(this.bPrevious);
        this.bNext = new ListViewArrow();
        this.bNext.x = 720;
        this.bNext.y = 190;
        this.bNext.Trigger();
        this.addChild(this.bNext);
        this.bNext.visible = this.bPrevious.visible = false;
        this.bPrevious.buttonMode = this.bNext.buttonMode = true;
        if (GLOBAL.INFERNO_ONLY) {
            this.ioSetupBar();
        }
    }

    /**
     * Inferno-only Map Room 1 (15 December, the user's picks): the columns' names on their headers (each sorts, as
     * before: Alliance is the status column's, now sorted by the owner's alliance), a Protection header (the status
     * column's second line; the sixth of `btns`, so the bridge keeps it as the last sort like the others), and an
     * Attackable now switch over the list.
     */
    private ioSetupBar(): void {
        // (the online column is only the dot's width: the dot is its name)
        let names: any[] = [[this.levelBtn, "io_mr1_col_level"], [this.nameBtn, "io_mr1_col_player"], [this.winBtn, "io_mr1_col_battles"], [this.statusBtn, "io_mr1_col_alliance"]];
        for (let pair of names) {
            let btn: MovieClip = pair[0];
            if (!btn) {
                continue;
            }
            let narrow: boolean = btn.width < 60;
            let w: int = Math.max(20, (btn.width - (narrow ? 10 : 16)) | 0) | 0;
            let size: int = narrow ? 9 : 10;
            let t: any = IoMapUi.label(KEYS.Get(pair[1]), size, 0x333333, true, w, "center");
            // (16 December evening: "Level" showed as "Leve" in its narrow column: smaller until it fits)
            while (t.textWidth > w - 4 && size > 7) {
                size--;
                t = IoMapUi.label(KEYS.Get(pair[1]), size, 0x333333, true, w, "center");
            }
            t.x = narrow ? 0 : 2;
            t.y = (((btn.height - 17) / 2) | 0) + (narrow ? 1 : 0);
            btn.addChild(t);
        }
        // (Protection: a header of its own, in the strip's free end; its arrow drawn as the others' frames: 1 none,
        // 2 down, 3 up)
        let sb: MovieClip = this.statusBtn;
        let pw: int = 110;
        this.ioProtBtn = new MovieClip();
        this.ioProtBtn.x = sb.x + sb.width + 2;
        this.ioProtBtn.y = sb.y;
        let ph: number = sb.height;
        this.ioProtBtn.graphics.beginFill(0, 0);
        this.ioProtBtn.graphics.drawRect(0, 0, pw, ph);
        this.ioProtBtn.graphics.endFill();
        let pt: any = IoMapUi.label(KEYS.Get("io_mr1_col_protection"), 10, 0x333333, true, pw - 16, "center");
        pt.y = ((ph - 17) / 2) | 0;
        this.ioProtBtn.addChild(pt);
        let arrow: MovieClip = new MovieClip();
        arrow.x = pw - 12;
        arrow.y = ph / 2;
        (arrow as any).gotoAndStop = (f: any): void => {
            arrow.graphics.clear();
            let up: boolean = (f | 0) == 3;
            let on: boolean = (f | 0) >= 2;
            arrow.graphics.beginFill(on ? 0x111111 : 0x888888, 1);
            if (up) {
                arrow.graphics.moveTo(-4, 2);
                arrow.graphics.lineTo(4, 2);
                arrow.graphics.lineTo(0, -3);
            } else {
                arrow.graphics.moveTo(-4, -2);
                arrow.graphics.lineTo(4, -2);
                arrow.graphics.lineTo(0, 3);
            }
            arrow.graphics.endFill();
        };
        (arrow as any).gotoAndStop(1);
        this.ioProtBtn.addChild(arrow);
        (this.ioProtBtn as any).sorter_mc = arrow;
        this.ioProtBtn.mouseChildren = false;
        this.ioProtBtn.buttonMode = this.ioProtBtn.useHandCursor = true;
        this.ioProtBtn.addEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.sortHandler));
        this.addChild(this.ioProtBtn);
        this.btns.push(this.ioProtBtn);
        // (Attackable now, over the list, right of the tabs)
        this.ioBar = new Sprite();
        this.ioBar.x = 560;
        this.ioBar.y = -36;
        this.addChild(this.ioBar);
        let check: MovieClip = IoMapUi.checkbox(KEYS.Get("io_mr1_attackable"), ListView.ioOnlyAttackable, (on: boolean): void => {
            ListView.ioOnlyAttackable = on;
            this.displayArray(this.sortedData || this.rows);
            this.scrollToPage(0);
        }, 150);
        this.ioBar.addChild(check);
    }


    public Setup(): void {
        let _loc2_: MovieClip = null;
        this.players.addEventListener(Event.COMPLETE, as3.bind(this, this.onPlayersLoad));
        this.addEventListener(Event.ADDED_TO_STAGE, as3.bind(this, this.onAdd));
        this.rows = [].concat();
        this.shell = new Sprite();
        this.shell.mask = this.mask_mc;
        this.addChild(this.shell);
        let _loc1_: any[] = [this.levelBtn, this.lastSeenBtn, this.statusBtn, this.nameBtn, this.winBtn];
        for (_loc2_ of as3.values(_loc1_)) {
            _loc2_.sorter_mc.gotoAndStop(1);
        }
        this.setChildIndex(this.bPrevious, (this.numChildren - 1) | 0);
        this.setChildIndex(this.bNext, (this.numChildren - 1) | 0);
        if (MAPROOM_DESCENT._open) {
            if (DescentMapRoom.BRIDGE) {
                this._BRIDGE = DescentMapRoom.BRIDGE;
            }
        } else if (MAPROOM_INFERNO._open) {
            if (MapRoom.BRIDGE) {
                this._BRIDGE = MapRoom.BRIDGE;
            }
        }
    }

    public Clear(): void {
        this.players = null;
        let _loc1_: int = 0;
        while (_loc1_ < this.rows.length) {
            if (this.rows[_loc1_].parent) {
                this.rows[_loc1_].parent.removeChild(this.rows[_loc1_]);
            }
            _loc1_++;
        }
        if (Boolean(this.shell) && Boolean(this.shell.parent)) {
            this.shell.parent.removeChild(this.shell);
        }
        this.shell = null;
        this.rows = null;
    }

    private onAdd(param1: Event): void {
    }

    private onPlayersLoad(param1: Event): void {
        let _loc2_: any = undefined;
        let _loc3_: BaseObject = null;
        if (!this.gotFirstData) {
            for (_loc3_ of as3.values(this.players.baseData)) {
                _loc2_ = _loc3_.wm.Get() == 1 ? new WMListViewItem() : new ListViewItem();
                _loc2_.Setup(_loc3_);
                this.rows.push(_loc2_);
            }
            this.gotFirstData = true;
            this.btns[this._BRIDGE._lastSort].dispatchEvent(new MouseEvent(MouseEvent.MOUSE_DOWN));
            if (this._BRIDGE._lastSortReversed == 1) {
                this.btns[this._BRIDGE._lastSort].dispatchEvent(new MouseEvent(MouseEvent.MOUSE_DOWN));
            }
            if (GLOBAL.INFERNO_ONLY && !this.ioNavOn) {
                // (Inferno-only: the pages follow the rows shown (Attackable now): displayArray sets them)
                this.ioNavOn = true;
                this.bNext.addEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.nextDown));
                this.bPrevious.addEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.prevDown));
            } else if (this.players.baseData.length > 7) {
                this.bNext.addEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.nextDown));
                this.bPrevious.addEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.prevDown));
                this.pageLimit = Math.floor((this.players.baseData.length - 1) / 7) >>> 0;
                this.bNext.visible = true;
                this.bPrevious.visible = true;
            }
            this.displayArray(this.rows);
            this.scrollToPage(0);
        } else {
            this.displayArray(this.rows);
        }
    }

    private nextDown(param1: MouseEvent): void {
        SOUNDS.Play("click1");
        if (this.currentPage < this.pageLimit) {
            this.scrollToPage((this.currentPage + 1) >>> 0);
        }
    }

    private prevDown(param1: MouseEvent): void {
        SOUNDS.Play("click1");
        if (this.currentPage > 0) {
            this.scrollToPage((this.currentPage - 1) >>> 0);
        }
    }

    public scrollToPage(param1: uint = 0): void {
        this.currentPage = param1;
        TweenLite.to(this.shell, 0.3, { "x": -param1 * this.mask_mc.width });
        if (this.currentPage > 0) {
            this.bPrevious.Trigger(true);
        } else {
            this.bPrevious.Trigger(false);
        }
        if (this.currentPage < this.pageLimit) {
            this.bNext.Trigger(true);
        } else {
            this.bNext.Trigger(false);
        }
        let _loc2_: uint = (this.currentPage * this.rowsPerPage) >>> 0;
        let shown: any[] = GLOBAL.INFERNO_ONLY && this.ioShown ? this.ioShown : this.rows;
        let _loc3_: uint = (this.currentPage + 1) * this.rowsPerPage > shown.length ? shown.length : ((this.currentPage + 1) * this.rowsPerPage) >>> 0;
        let _loc4_: uint = _loc2_;
        while (_loc4_ < _loc3_) {
            shown[_loc4_].Display();
            _loc4_++;
        }
    }

    private displayArray(param1: any[]): void {
        let _loc3_: any = undefined;
        this.cleanup();
        if (GLOBAL.INFERNO_ONLY) {
            param1 = ListView.ioOnlyAttackable ? param1.filter((r: any): boolean => !(r instanceof ListViewItem) || Boolean((r as any).ioCanAttack)) : param1.concat();
            this.ioShown = param1;
            this.pageLimit = Math.max(0, Math.floor((param1.length - 1) / this.rowsPerPage)) >>> 0;
            if (this.currentPage > this.pageLimit) {
                this.currentPage = this.pageLimit;
            }
            this.bNext.visible = this.bPrevious.visible = param1.length > this.rowsPerPage;
        }
        let _loc2_: uint = 0;
        while (_loc2_ < param1.length) {
            _loc3_ = param1[_loc2_];
            this.shell.addChild(as3.cast(_loc3_, DisplayObject));
            _loc3_.x = 8 + this.mask_mc.width * Math.floor(_loc2_ / this.rowsPerPage);
            _loc3_.y = 26 + (_loc2_ * 50 - 50 * this.rowsPerPage * Math.floor(_loc2_ / this.rowsPerPage));
            _loc2_++;
        }
    }

    private sortHandler(param1: MouseEvent): void {
        let _loc2_: string = null;
        if (this.currentSorter) {
            this.currentSorter.sorter_mc.gotoAndStop(1);
            this.currentSorter.gotoAndStop(1);
        }
        switch (param1.target) {
            case this.nameBtn:
                _loc2_ = "ownerName";
                break;
            case this.lastSeenBtn:
                _loc2_ = "online";
                break;
            case this.winBtn:
                _loc2_ = "attackStarPoints";
                break;
            case this.statusBtn:
                // (Inferno-only: the status column is the owner's alliance relation: sorted by it, then the tag)
                _loc2_ = GLOBAL.INFERNO_ONLY ? "ioAlliance" : "status";
                break;
            case this.levelBtn:
                _loc2_ = "level";
                break;
            default:
                if (this.ioProtBtn && param1.target == this.ioProtBtn) {
                    _loc2_ = "ioProt";
                }
        }
        let _loc3_: boolean = _loc2_ == "ownerName" || _loc2_ == "status" || _loc2_ == "ioAlliance" ? true : false;
        let _loc4_: uint = _loc3_ ? Array.CASEINSENSITIVE : Array.NUMERIC;
        if (this.currentSort == _loc2_) {
            this.reversed = !this.reversed;
            if (this.reversed == _loc3_) {
                _loc4_ = (_loc4_ | Array.DESCENDING) >>> 0;
            }
        } else {
            if (_loc2_ != "ownerName" && _loc2_ != "status" && _loc2_ != "ioAlliance") {
                _loc4_ = (_loc4_ | Array.DESCENDING) >>> 0;
            }
            this.reversed = false;
        }
        if (this.reversed) {
            param1.target.sorter_mc.gotoAndStop(3);
        } else {
            param1.target.sorter_mc.gotoAndStop(2);
        }
        this.sortedData = as3.sortOn(this.rows, [_loc2_, "status"], [_loc4_, Array.CASEINSENSITIVE]);
        this.currentSort = _loc2_;
        this.currentSorter = as3.as(param1.target, MovieClip);
        this.currentSorter.gotoAndStop(2);
        this.displayArray(this.sortedData);
        this.scrollToPage(0);
        let _loc5_: int = 0;
        while (_loc5_ < this.btns.length) {
            if (param1.target == this.btns[_loc5_]) {
                this._BRIDGE.setLastSort(_loc5_);
                break;
            }
            _loc5_++;
        }
        this._BRIDGE.setLastSortReversed(this.reversed ? 1 : 0);
    }

    private cleanup(): void {
        let _loc1_: any[] = [];
        let _loc2_: uint = 0;
        while (_loc2_ < this.shell.numChildren) {
            _loc1_.push(this.shell.getChildAt(_loc2_));
            _loc2_++;
        }
        _loc2_ = 0;
        while (_loc2_ < _loc1_.length) {
            _loc1_[_loc2_].parent.removeChild(_loc1_[_loc2_]);
            _loc2_++;
        }
    }
}
