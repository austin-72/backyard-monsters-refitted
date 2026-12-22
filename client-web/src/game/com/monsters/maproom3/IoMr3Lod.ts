import * as as3 from "as3";
import { int, uint } from "as3";
import { Bitmap, BitmapData, Graphics, Shape, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { Matrix, Point } from "flash/geom";
import { BookmarksManager, GLOBAL, IoMapUi, IoMr3Minimap, KEYS, MapRoom3 , IoMr3Reach, IoMr3Wrap, IoMr3Filters, IoMr3Relief, IoFormat, IoMr3Stance } from "@game";

/**
 * Inferno-only (16 December, the user's: "zoom 1 is all the way in/default, 2 is out more, 3 should be low lod but zoomed
 * in, 4 should be low lod zoomed out, 5 should be full map - this is how it is in MR2, copy it"): Map Room 3's world map,
 * its three widest zoom steps (MapRoom3Window.IO_LOD: 4, 2 and 1 times the whole map), as Map Room 2's IoMapLod. The
 * whole map in low detail, one square a cell (the minimap's picture: IoMr3Minimap's data, worldmapv3/iominimap), with
 * dots over it that stay the same size on screen: strongholds gold, players' places in the name plates' colours, homes
 * bigger (yours ringed white), your reach, your bookmarks. Drag to move around (the map's edges as far as the middle of
 * the view); hovering says where; a click goes to the map there (MapRoom3Window.ioPickFromLod).
 */
export class IoMr3Lod extends Sprite {
    static {
        as3.fields(this, { _w: 0, _h: 0, _zoom: 1, _cx: 200, _cy: 200, _bmp: null, _marks: null, _tip: null, _tipText: null, _pressing: false, _dragging: false, _pressX: 0, _pressY: 0, _pressCx: 0, _pressCy: 0, _stage: null, _onPick: null, _mapW: 400, _mapH: 400, _legend: null, _legendKey: null, _pins: null, _hover: null });
    }

    private _w: number;
    private _h: number;
    private _zoom: int;
    private _cx: number;
    private _cy: number;
    private _mapW: int;
    private _mapH: int;
    private _bmp: Bitmap;
    private _marks: Shape;
    private _tip: Sprite;
    private _tipText: any;
    private _pressing: boolean;
    private _dragging: boolean;
    private _pressX: number;
    private _pressY: number;
    private _pressCx: number;
    private _pressCy: number;
    private _stage: any;
    private _onPick: Function;
    /** (18 December, 72's #179) What the colours and marks are, at the top, as Map Room 2's world map has. */
    private _legend: Sprite;
    private _legendKey: string;
    /** (18 December, 72's #179) The bookmarks' names, zoomed in. */
    private _pins: Sprite;
    /** (18 December, 72's #179) A ring round the place hovered. */
    private _hover: Shape;

    public $ctor(w?: number, h?: number, zoom?: int, centre?: Point, onPick?: Function): void {
        super.$ctor();
        this.name = "ioMr3Lod";
        this._w = w;
        this._h = h;
        this._zoom = zoom || 1;
        this._onPick = onPick;
        if (centre) {
            this._cx = centre.x + 0.5;
            this._cy = centre.y + 0.5;
        }
        this._bmp = new Bitmap();
        this._bmp.smoothing = false;
        this.addChild(this._bmp);
        this._marks = new Shape();
        this.addChild(this._marks);
        this._pins = new Sprite();
        this._pins.mouseEnabled = this._pins.mouseChildren = false;
        this.addChild(this._pins);
        this._hover = new Shape();
        this.addChild(this._hover);
        this._legend = new Sprite();
        this._legend.mouseEnabled = this._legend.mouseChildren = false;
        this.addChild(this._legend);
        this._tip = new Sprite();
        this._tip.mouseEnabled = this._tip.mouseChildren = false;
        this._tip.visible = false;
        this._tipText = IoMapUi.label("", 11, 0xFFF3E2, false, 240);
        this._tipText.multiline = true;
        this._tipText.wordWrap = true;
        this._tipText.x = 6;
        this._tipText.y = 2;
        this._tip.addChild(this._tipText);
        this.addChild(this._tip);
        this.addEventListener(MouseEvent.MOUSE_DOWN, (e: MouseEvent): void => {
            e.stopPropagation();
            this._pressing = true;
            this._dragging = false;
            this._pressX = e.stageX;
            this._pressY = e.stageY;
            this._pressCx = this._cx;
            this._pressCy = this._cy;
            this._stage = this.stage;
            if (this._stage) {
                this._stage.addEventListener(MouseEvent.MOUSE_MOVE, as3.bind(this, this.onDrag));
                this._stage.addEventListener(MouseEvent.MOUSE_UP, as3.bind(this, this.onUp));
            }
        });
        this.addEventListener(MouseEvent.MOUSE_MOVE, (e: MouseEvent): void => {
            if (!this._dragging) {
                this.showTip(e.localX, e.localY);
            }
        });
        this.addEventListener(MouseEvent.ROLL_OUT, (e: MouseEvent): void => {
            this._tip.visible = false;
            this._hover.graphics.clear();
        });
        this.redraw();
    }

    /** 1, 2 or 4: how many times the whole map. */
    public get zoom(): int {
        return this._zoom;
    }

    /** The cell in the middle of the view. */
    public get centre(): Point {
        return new Point(IoMr3Wrap.x(Math.floor(this._cx)), IoMr3Wrap.y(Math.floor(this._cy)));
    }

    /**
     * The part of the map in view, in cells: [left, top, width, height] (18 December, admintester's #182: the minimap's
     * box over it; the left and top on the map, 0 .. its size, the box may go over its sides).
     */
    public get ioView(): number[] {
        let s: number = this.scale;
        if (!(s > 0) || !(this._w > 0)) {
            return null;
        }
        let cx: number = ((this._cx % this._mapW) + this._mapW) % this._mapW;
        let cy: number = ((this._cy % this._mapH) + this._mapH) % this._mapH;
        return [cx - this._w * 0.5 / s, cy - this._h * 0.5 / s, this._w / s, this._h / s];
    }

    /** Screen pixels a cell (the whole map fits the view at 1). */
    public get scale(): number {
        return Math.min(this._w / this._mapW, this._h / this._mapH) * 0.96 * this._zoom;
    }

    public setSize(w: number, h: number): void {
        this._w = w;
        this._h = h;
        this.redraw();
    }

    /** Another zoom, the cell under (ax, ay) (local, -1: the middle) staying where it is. */
    public setZoom(zoom: int, ax: number = -1, ay: number = -1): void {
        if (ax >= 0 && ay >= 0) {
            let at: Point = this.cellAt(ax, ay);
            let s2: number = Math.min(this._w / this._mapW, this._h / this._mapH) * 0.96 * zoom;
            this._cx = at.x + 0.5 - (ax - this._w * 0.5) / s2;
            this._cy = at.y + 0.5 - (ay - this._h * 0.5) / s2;
        }
        this._zoom = zoom;
        this.redraw();
    }

    /** The cell under a local point. */
    public cellAt(lx: number, ly: number): Point {
        let s: number = this.scale;
        return new Point(Math.floor(this._cx + (lx - this._w * 0.5) / s), Math.floor(this._cy + (ly - this._h * 0.5) / s));
    }

    /**
     * Inferno-only (19 December, the pre-launch list's #24): the far view moved by the arrow keys (the picture shifted by
     * dx, dy pixels, as the near map's KeyScroll moves its canvas), as Map Room 2's world map (IoMapLod.panBy).
     */
    public panBy(dx: number, dy: number): void {
        let s: number = this.scale;
        if (!(s > 0)) {
            return;
        }
        this._cx -= dx / s;
        this._cy -= dy / s;
        this.redraw();
    }

    /** Inferno-only (#24): the far view centred on a cell (the minimap's click or drag), its zoom kept. */
    public centreOn(at: Point): void {
        if (!at) {
            return;
        }
        this._cx = at.x + 0.5;
        this._cy = at.y + 0.5;
        this.redraw();
    }

    public Clear(): void {
        this.onUp(null);
        if (this.parent) {
            this.parent.removeChild(this);
        }
    }

    private onDrag(e: MouseEvent): void {
        if (!this._pressing) {
            return;
        }
        let dx: number = e.stageX - this._pressX;
        let dy: number = e.stageY - this._pressY;
        if (!this._dragging && Math.abs(dx) + Math.abs(dy) > 6) {
            this._dragging = true;
            this._tip.visible = false;
            this._hover.graphics.clear();
        }
        if (this._dragging) {
            let s: number = this.scale;
            this._cx = this._pressCx - dx / s;
            this._cy = this._pressCy - dy / s;
            this.redraw();
        }
    }

    private onUp(e: MouseEvent): void {
        if (this._stage) {
            this._stage.removeEventListener(MouseEvent.MOUSE_MOVE, as3.bind(this, this.onDrag));
            this._stage.removeEventListener(MouseEvent.MOUSE_UP, as3.bind(this, this.onUp));
            this._stage = null;
        }
        let clicked: boolean = this._pressing && !this._dragging && e != null;
        this._pressing = false;
        this._dragging = false;
        if (clicked && this._onPick != null) {
            let p: Point = this.globalToLocal(new Point(e.stageX, e.stageY));
            let at: Point = this.cellAt(p.x, p.y);
            // (19 December, #24: a click on a dot goes to its place, as Map Room 2's pick(): zoomed all the way out a cell
            // is under 2 pixels, and the click landed beside it)
            let near: any[] = this.markNear(p.x, p.y);
            if (near && near[0] !== undefined && near[1] !== undefined) {
                at = new Point(near[0] | 0, near[1] | 0);
            }
            // (17 December: the map wraps round: zoomed in, a click past a side is the other side's cell)
            if (this._zoom > 1) {
                at = new Point(IoMr3Wrap.x(at.x), IoMr3Wrap.y(at.y));
            }
            if (at.x >= 0 && at.y >= 0 && at.x < this._mapW && at.y < this._mapH) {
                // (17 December, late, admintester's #163: with where it was clicked, so the map opens with it there)
                this._onPick(at, new Point(e.stageX, e.stageY));
            }
        }
    }

    /**
     * The place under the pointer, as Map Room 2's world map says it (18 December, 72's #179): a player's home or a place
     * they hold (their name, alliance, what it is, how you stand with them), a stronghold, a bookmark; else where it is.
     */
    private showTip(lx: number, ly: number): void {
        let at: Point = this.cellAt(lx, ly);
        if (this._zoom > 1) {
            at = new Point(IoMr3Wrap.x(at.x), IoMr3Wrap.y(at.y));
        }
        let hg: Graphics = this._hover.graphics;
        hg.clear();
        if (at.x < 0 || at.y < 0 || at.x >= this._mapW || at.y >= this._mapH) {
            this._tip.visible = false;
            return;
        }
        // (17 December night: the HUD's coordinates box too, as over the map itself: it stayed on the middle)
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.ioShowCoords(at.x, at.y);
        }
        let near: any[] = this.markNear(lx, ly);
        let where: string = IoMapUi.coord(at.x, at.y);
        let text: string;
        if (near) {
            let x: int = near[0] | 0;
            let y: int = near[1] | 0;
            where = IoMapUi.coord(x, y);
            let kind: string = near[2];
            let mm: IoMr3Minimap = MapRoom3.mapRoom3WindowHUD ? MapRoom3.mapRoom3WindowHUD.ioMinimap : null;
            let who: any[] = mm ? mm.ioWho(x, y) : null;
            if (kind == "bm") {
                text = "<b>" + IoMapUi.escape(String(near[3] || KEYS.Get("io_visit_bookmark"))) + "</b><br>" + KEYS.Get("io_visit_bookmark") + " · " + where;
            } else if (kind == "sh") {
                text = "<b>" + (near[3] ? KEYS.Get("io_mr3_lod_moloch") : KEYS.Get("nwm_stronghold")) + "</b><br>" + where;
            } else {
                let code: int = near[3] | 0;
                let name: any[] = who && mm ? mm.ioName(who[0] | 0) : null;
                let what: string = IoMr3Lod.kindName(kind == "home" ? 101 : who ? who[1] | 0 : 0);
                text = "<b>" + IoMapUi.escape(String(name ? name[0] : "?")) + "</b>" + (name && name[1] ? " [" + IoMapUi.escape(String(name[1])) + "]" : "") + "<br>" + KEYS.Get("io_fmt_map_at", { "v1": what, "v2": where }) + "<br><font color=\"#" + (IoMr3Minimap.ioColour(code == 10 ? 11 : code) & 0xFFFFFF).toString(16) + "\">" + IoMr3Lod.stanceName(code) + "</font>";
                // (19 December, the pre-launch list's #30: its level, damage and protection, one short line, as Map Room 2's
                // world map tells a yard's; nothing more drawn on the map itself)
                if (who && kind != "home") {
                    let facts: string[] = [];
                    if ((who[2] | 0) > 0) {
                        facts.push(KEYS.Get("io_mr3_lod_level", { "v1": who[2] | 0 }));
                    }
                    if ((who[3] | 0) > 0) {
                        facts.push(KEYS.Get("io_map3_camp_damaged", { "v1": who[3] | 0 }));
                    }
                    let left: number = (Number(who[4]) || 0) - GLOBAL.Timestamp();
                    if (left > 0) {
                        facts.push(KEYS.Get("io_mr3_lod_protected", { "v1": Math.max(1, Math.ceil(left / 60)) }));
                    }
                    if (facts.length) {
                        text += "<br>" + facts.join(" · ");
                    }
                }
            }
            // (18 December, the user's "When in low LOD in MR3 and hovering over a stronghold you do not own, show its
            // range": a wild one, or one another player holds: its cells in range, outlined gold, and how far in the tip)
            let shOther: boolean = kind == "sh" || (kind == "pl" && who && (who[1] | 0) == 103 && (near[3] | 0) != 11);
            let range: int = shOther && mm ? mm.ioShRange(x, y) : 0;
            if (range > 0) {
                this.drawRange(hg, x, y, range, near[4], near[5]);
                text += "<br>" + KEYS.Get("io_mr3_held_col_reach") + ": " + KEYS.Get("io_mr3_held_cells", { "v1": range });
            }
            hg.lineStyle(2, 0xFFFFFF, 1);
            hg.drawCircle(near[4], near[5], near[6] + 3);
            hg.lineStyle();
        }
        if (!text) {
            text = where;
        }
        this._tipText.htmlText = text + "<br><font color=\"#C9B49A\">" + KEYS.Get("io_fmt_map_go_there") + "</font>";
        this._tipText.width = 240;
        this._tipText.width = Math.min(240, this._tipText.textWidth + 8);
        this._tipText.height = this._tipText.textHeight + 6;
        let g: Graphics = this._tip.graphics;
        g.clear();
        IoMapUi.roundBox(g, 0, 0, this._tipText.width + 12, this._tipText.height + 4, 0x170B06, 0.92, 0x8A4A26, 6, 1);
        this._tip.x = Math.min(this._w - this._tipText.width - 16, lx + 14);
        this._tip.y = Math.min(this._h - this._tipText.height - 8, Math.max(0, ly + 14));
        this._tip.visible = true;
    }

    /**
     * (18 December, the user's) A stronghold's range: the cells within `r` of (cx, cy) (as the map counts it, the hex
     * distance), filled faintly and outlined gold; (px, py) the place's cell's middle on the view, a cell `scale` across.
     */
    private drawRange(g: Graphics, cx: int, cy: int, r: int, px: number, py: number): void {
        let s: number = this.scale;
        let left = (x: number): number => px + (x - cx - 0.5) * s;
        let top = (y: number): number => py + (y - cy - 0.5) * s;
        // each row's cells in range, [first, last + 1]
        let rows: any[] = [];
        for (let y: int = (cy - r) | 0; y <= cy + r; y++) {
            let x0: int = 1 << 30, x1: int = -(1 << 30);
            for (let x: int = (cx - r - 1) | 0; x <= cx + r + 1; x++) {
                if (IoMr3Wrap.flat(cx, cy, x, y) <= r) {
                    x0 = Math.min(x0, x) | 0;
                    x1 = Math.max(x1, x + 1) | 0;
                }
            }
            rows.push(x1 > x0 ? [y, x0, x1] : null);
        }
        g.lineStyle();
        g.beginFill(0xF0B848, 0.12);
        for (let row of rows) {
            if (row) {
                g.drawRect(left(row[1]), top(row[0]), (row[2] - row[1]) * s, s);
            }
        }
        g.endFill();
        g.lineStyle(1.5, 0xF0B848, 0.95);
        for (let i: int = 0; i <= rows.length; i++) {
            let a: any[] = i > 0 ? rows[i - 1] : null;
            let b: any[] = i < rows.length ? rows[i] : null;
            let y: number = top(cy - r + i);
            // (between two rows: where one goes past the other)
            if (a && b) {
                if (a[1] != b[1]) {
                    g.moveTo(left(Math.min(a[1], b[1])), y);
                    g.lineTo(left(Math.max(a[1], b[1])), y);
                }
                if (a[2] != b[2]) {
                    g.moveTo(left(Math.min(a[2], b[2])), y);
                    g.lineTo(left(Math.max(a[2], b[2])), y);
                }
            } else if (a || b) {
                let e: any[] = a || b;
                g.moveTo(left(e[1]), y);
                g.lineTo(left(e[2]), y);
            }
            // (the row's own sides)
            if (b) {
                g.moveTo(left(b[1]), y);
                g.lineTo(left(b[1]), y + s);
                g.moveTo(left(b[2]), y);
                g.lineTo(left(b[2]), y + s);
            }
        }
        g.lineStyle();
    }

    /** (72's #179) What a place is, by its kind (101 a home, 102 a resource outpost, 103 a stronghold, 104 a defender). */
    private static kindName(kind: int): string {
        switch (kind) {
            case 101:
                return KEYS.Get("io_mr3_home");
            case 102:
                return KEYS.Get("mr3_resource_cell_name");
            case 103:
                return KEYS.Get("nwm_stronghold");
            case 104:
                return KEYS.Get("io_mr3_lod_defender");
        }
        return KEYS.Get("io_mr3_lod_place");
    }

    /** (72's #179) How you stand with a place's holder, by its minimap code (19 December, #9: IoMr3Stance's six). */
    private static stanceName(code: int): string {
        return IoMr3Stance.stanceName(Math.max(0, IoMr3Stance.ofCode(code)));
    }

    /** The mark under a local point (homes first, then held places, strongholds, bookmarks), as [x, y, kind, code or name, px, py, r]. */
    private markNear(lx: number, ly: number): any[] {
        let drawn: any[] = (this as any).ioDrawn;
        if (!drawn) {
            return null;
        }
        let best: any[] = null;
        let bestD: number = 1e9;
        for (let d of drawn) {
            let dx: number = d[4] - lx;
            let dy: number = d[5] - ly;
            let dd: number = Math.sqrt(dx * dx + dy * dy) - d[6] - d[7];
            if (dd < 4 && dd < bestD) {
                bestD = dd;
                best = d;
            }
        }
        return best;
    }

    /** (72's #179) The legend, at the top of the view: the colours (you, alliance or friendly, hostile, neutral) and the marks. */
    private drawLegend(): void {
        let key: string = this._w + "x" + this._h + (IoMr3Filters.reach ? "r" : "") + (IoMr3Filters.bookmarks ? "b" : "") + (IoFormat.colourBlind ? "c" : "");
        if (this._legendKey == key) {
            return;
        }
        this._legendKey = key;
        while (this._legend.numChildren > 0) {
            this._legend.removeChildAt(0);
        }
        let g: Graphics = this._legend.graphics;
        g.clear();
        // (19 December, #9: Map Room 2's six stances)
        let row1: any[] = [[11, KEYS.Get("io_visit_stance_you")], [15, KEYS.Get("io_visit_stance_ally")], [12, KEYS.Get("io_visit_stance_friendly")], [13, KEYS.Get("io_visit_stance_hostile")], [14, KEYS.Get("io_fmt_rel_other")], [16, KEYS.Get("io_visit_stance_none")]];
        let items: any[] = [];
        let x: number = 0;
        for (let r of row1) {
            let t: any = IoMapUi.label(String(r[1]), 10, 0xEADCC8, false, 160);
            t.width = t.textWidth + 6;
            items.push(["dot", x, 8, 4.5, IoMr3Minimap.ioColour(r[0])]);
            t.x = x + 11;
            t.y = 0;
            this._legend.addChild(t);
            x += 11 + t.width + 8;
        }
        let w1: number = x;
        let row2: any[] = [["home", KEYS.Get("io_mr3_home")], ["place", KEYS.Get("io_mr3_lod_place")], ["sh", KEYS.Get("nwm_stronghold")]];
        if (IoMr3Filters.reach) {
            row2.push(["reach", KEYS.Get("io_mr3_lod_reach")]);
        }
        if (IoMr3Filters.bookmarks) {
            row2.push(["bm", KEYS.Get("io_visit_bookmark")]);
        }
        x = 0;
        let ts2: any[] = [];
        for (let r of row2) {
            let t: any = IoMapUi.label(String(r[1]), 10, 0xEADCC8, false, 160);
            t.width = t.textWidth + 6;
            items.push([r[0], x, 26, 0, 0]);
            t.x = x + 14;
            t.y = 18;
            ts2.push(t);
            this._legend.addChild(t);
            x += 14 + t.width + 8;
        }
        let w2: number = x;
        let W: number = Math.max(w1, w2) + 16;
        // the two rows each in the middle
        let o1: number = (W - w1) * 0.5;
        let o2: number = (W - w2) * 0.5;
        for (let i: int = 0; i < this._legend.numChildren; i++) {
            let t: any = this._legend.getChildAt(i);
            t.x += i < row1.length ? o1 : o2;
        }
        IoMapUi.roundBox(g, 0, -3, W, 40, 0x170B06, 0.82, 0x8A4A26, 6, 1);
        for (let it of items) {
            let ix: number = it[1] + (it[0] == "dot" ? o1 : o2);
            let iy: number = it[2];
            switch (it[0]) {
                case "dot":
                    g.lineStyle(1, 0x1A0A05, 0.8);
                    g.beginFill(it[4], 1);
                    g.drawCircle(ix + 5, iy, it[3]);
                    g.endFill();
                    break;
                case "home":
                    g.lineStyle(1, 0x1A0A05, 0.8);
                    g.beginFill(0xE8DDD0, 1);
                    g.drawCircle(ix + 6, iy, 5.5);
                    g.endFill();
                    break;
                case "place":
                    g.lineStyle(1, 0x1A0A05, 0.8);
                    g.beginFill(0xE8DDD0, 1);
                    g.drawCircle(ix + 6, iy, 3);
                    g.endFill();
                    break;
                case "sh":
                    g.lineStyle(1, 0x1A0A05, 0.8);
                    g.beginFill(0xF0B848, 1);
                    g.drawCircle(ix + 6, iy, 3);
                    g.endFill();
                    break;
                case "reach":
                    g.lineStyle(1.5, 0x8FD3FF, 1);
                    g.beginFill(0x4FA3E8, 0.35);
                    g.drawRect(ix, iy - 5, 11, 10);
                    g.endFill();
                    break;
                case "bm":
                    g.lineStyle(1, 0x2A140B, 1);
                    g.beginFill(0xFFD86A, 1);
                    g.moveTo(ix + 6, iy - 5);
                    g.lineTo(ix + 11, iy);
                    g.lineTo(ix + 6, iy + 5);
                    g.lineTo(ix + 1, iy);
                    g.lineTo(ix + 6, iy - 5);
                    g.endFill();
                    break;
            }
        }
        g.lineStyle();
        // (at the top, in the middle, clear of the resources and the zoom buttons where it can)
        this._legend.x = Math.round(Math.max(4, (this._w - W) * 0.5));
        this._legend.y = 10;
    }

    /**
     * Inferno-only (22 December): the HUD's look at it, every 30 frames: drawn again only if something it shows changed
     * (the minimap's data, your places and their reach, the bookmarks, the filters, the view; with the Filters leaving
     * out protected places, the time). It was drawn anew each time, the whole screen with it, the map at rest.
     */
    public ioRefresh(): void {
        if (this.ioShows() != (this as any).ioShown) {
            this.redraw();
        }
    }

    /** All that redraw goes by, as a text (the data's objects by number). */
    private ioShows(): string {
        let mm: any = MapRoom3.mapRoom3WindowHUD ? MapRoom3.mapRoom3WindowHUD.ioMinimap : null;
        let ids: any = (this as any).ioIds || ((this as any).ioIds = new Map());
        let id = (o: any): int => {
            if (o == null) {
                return 0;
            }
            if (!ids.has(o)) {
                if (ids.size > 20) {
                    ids.clear();
                    (this as any).ioIdNext = ((this as any).ioIdNext | 0) + 100;
                }
                ids.set(o, ((this as any).ioIdNext | 0) + ids.size + 1);
            }
            return ids.get(o);
        };
        let w: any = MapRoom3.mapRoom3Window;
        let data: any = w ? w.m_MapData : null;
        let F: any = IoMr3Filters;
        let k: string = [this._cx, this._cy, this._zoom, this._w, this._h, F.version, F.reach, F.bookmarks, F.dim, IoFormat.colourBlind, IoMr3Relief.version, id(mm ? mm.markData : null), id(mm ? mm.ioWhoMap : null), id(mm ? mm.ioTerrain || mm.cellsData : null), F.targeting && F.hideProtected ? GLOBAL.Timestamp() : 0].join("|");
        for (let c of as3.values((data ? data.playerOwnedCells : null) ?? [])) {
            k += ";" + c.cellX + "," + c.cellY + "," + c.attackRange;
        }
        let bms: any = BookmarksManager.instance && F.bookmarks ? BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_CUSTOM) : null;
        for (let b of as3.values(bms ?? [])) {
            k += ";" + b.cellX + "," + b.cellY + "," + b.name;
        }
        return k;
    }

    /** The view: the map's picture scaled about the centre, then the marks. */
    public redraw(): void {
        let mm: IoMr3Minimap = MapRoom3.mapRoom3WindowHUD ? MapRoom3.mapRoom3WindowHUD.ioMinimap : null;
        // (18 December, 72's #179: the ground and its lava, without a speck a place: the places are the dots)
        let bmd: BitmapData = mm ? mm.ioTerrain || mm.cellsData : null;
        // (17 December: the map's size from its header: 400 x 400 now)
        let wd: any = MapRoom3.mapRoom3Window ? (MapRoom3.mapRoom3Window as any).m_MapData : null;
        if (wd && wd.mapWidth > 0) {
            this._mapW = wd.mapWidth | 0;
            this._mapH = wd.mapHeight | 0;
        }
        let s: number = this.scale;
        // (the whole map in the middle of the view; 17 December, the user's "make the side wrap": zoomed in, the map
        // goes on round past its sides, drawn again there)
        let wrapView: boolean = this._zoom > 1;
        if (this._zoom <= 1) {
            this._cx = this._mapW * 0.5;
            this._cy = this._mapH * 0.5;
        } else {
            this._cx = ((this._cx % this._mapW) + this._mapW) % this._mapW;
            this._cy = ((this._cy % this._mapH) + this._mapH) % this._mapH;
        }
        let ox: number = this._w * 0.5 - this._cx * s;
        let oy: number = this._h * 0.5 - this._cy * s;
        let g0: Graphics = this.graphics;
        g0.clear();
        g0.beginFill(0x1A0C06, 1);
        g0.drawRect(0, 0, this._w, this._h);
        g0.endFill();
        if (bmd && wrapView) {
            // (the map's picture repeated over the whole view, as the map wraps round)
            this._bmp.visible = false;
            let m0: Matrix = new Matrix();
            m0.scale(s, s);
            m0.translate(ox, oy);
            g0.beginBitmapFill(bmd, m0, true, false);
            g0.drawRect(0, 0, this._w, this._h);
            g0.endFill();
        } else {
            this._bmp.visible = true;
        }
        if (bmd) {
            this._bmp.bitmapData = bmd;
            this._bmp.smoothing = false;
        }
        this._bmp.x = ox;
        this._bmp.y = oy;
        this._bmp.scaleX = this._bmp.scaleY = s;
        this.scrollRect = null;
        let M: number = 0;
        this._marks.x = 0;
        this._marks.y = 0;
        let g: Graphics = this._marks.graphics;
        g.clear();
        // (17 December: the ground's heights, shaded: IoMr3Relief)
        if (wrapView) {
            IoMr3Relief.fill(g, -M, -M, this._w + 2 * M, this._h + 2 * M, s / 104, s / 50, ox, oy);
        } else {
            IoMr3Relief.fill(g, ox, oy, this._mapW * s, this._mapH * s, s / 104, s / 50, ox, oy);
        }
        // the map's edge (the whole map only: zoomed in, it goes on round)
        if (!wrapView) {
            g.lineStyle(2, 0x8A4A26, 1);
            g.drawRect(ox, oy, this._mapW * s, this._mapH * s);
            g.lineStyle();
        }
        // (17 December: the marks drawn on each copy of the map the view shows)
        let copies: any[] = [[0, 0]];
        if (wrapView) {
            copies = [];
            for (let ky: int = Math.floor((-M - oy) / (this._mapH * s)) | 0; ky <= Math.floor((this._h + M - oy) / (this._mapH * s)); ky++) {
                for (let kx: int = Math.floor((-M - ox) / (this._mapW * s)) | 0; kx <= Math.floor((this._w + M - ox) / (this._mapW * s)); kx++) {
                    copies.push([kx, ky]);
                }
            }
        }
        let ox0: number = ox;
        let oy0: number = oy;
        let drawn: any[] = [];
        let pinNames: any[] = [];
        for (let cp of copies) {
        ox = ox0 + cp[0] * this._mapW * s;
        oy = oy0 + cp[1] * this._mapH * s;
        let m: any = mm ? mm.markData : null;
        let px = (x: number): number => ox + (x + 0.5) * s;
        let py = (y: number): number => oy + (y + 0.5) * s;
        let dotR: number = Math.max(2, Math.min(6, s * 0.9));
        // your reach, round your places
        let w: any = MapRoom3.mapRoom3Window;
        let data: any = w ? w.m_MapData : null;
        if (data && data.playerOwnedCells && IoMr3Filters.reach) {
            // (17 December, admintester's #120: the cells really in reach, one outline round them all: IoMr3Reach)
            // (the user's: "light blue with semitransparent fill like in MR2 in low LOD")
            IoMr3Reach.draw(g, data.playerOwnedCells, this._mapW | 0, this._mapH | 0, ox, oy, s, s, 2);
        }
        if (m) {
            // (18 December, night, "improving MR3 performance": only the dots on the screen, and those of a colour in
            // one fill (each dot was a fill of its own, the whole map's on every copy: 20 ms a frame on a slow phone
            // dragging the middle step))
            let vw: number = this._w;
            let vh: number = this._h;
            let seen = (x: number, y: number, r: number): boolean => x > -r - 2 && y > -r - 2 && x < vw + r + 2 && y < vh + r + 2;
            let groups = (list: any[], colour: (p: any) => uint, rad: (p: any) => number, alpha: number = 1): void => {
                let byColour: Map<uint, any[]> = new Map();
                for (let p of list) {
                    let x: number = px(p[0]);
                    let y: number = py(p[1]);
                    let r: number = rad(p);
                    if (!seen(x, y, r)) {
                        continue;
                    }
                    let c: uint = colour(p);
                    let l: any[] = byColour.get(c);
                    if (!l) {
                        byColour.set(c, (l = []));
                    }
                    l.push(x, y, r);
                }
                for (let [c, l] of byColour) {
                    g.beginFill(c, alpha);
                    for (let i: int = 0; i < l.length; i += 3) {
                        g.drawCircle(l[i], l[i + 1], l[i + 2]);
                    }
                    g.endFill();
                }
            };
            // (18 December, 72's #179, "crowded with no real info": as Map Room 2's, only what's worth seeing far out:
            // the players' homes (big), what they hold (small; a held stronghold bigger, ringed gold) and the strongholds
            // no one holds (small gold); the rest (tribes' outposts, resource places and defenders no one holds) left to the
            // nearer views)
            let kindAt = (p: any): int => {
                let wh: any[] = mm ? mm.ioWho(p[0] | 0, p[1] | 0) : null;
                return wh ? wh[1] | 0 : 0;
            };
            // (the map's filters, as on the nearer views: whose and what)
            let F: any = IoMr3Filters;
            // (19 December, #9: the six stances, IoMr3Stance.ofCode)
            let whoseOk = (code: int): boolean => code <= 11 || Boolean(F.whose[Math.max(0, IoMr3Stance.ofCode(code))]);
            let kindOk = (k: int): boolean => Boolean(F.kinds[k == 101 ? 0 : k == 103 ? 1 : k == 102 ? 2 : k == 104 ? 3 : 4]);
            let shList: any[] = F.whose[IoMr3Stance.TRIBE] && F.kinds[1] ? m.sh : [];
            // (19 December, #30: the Filters' target settings too, as on the nearer views: a place left out faded (or hidden,
            // the Filters' choice); your own always shown)
            let targetOk = (p: any): boolean => {
                if (!F.targeting || (p[2] | 0) == 11) {
                    return true;
                }
                let wh: any[] = mm ? mm.ioWho(p[0] | 0, p[1] | 0) : null;
                if (!wh) {
                    return true;
                }
                let lvl: int = wh[2] | 0;
                if ((F.minLevel > 0 && lvl > 0 && lvl < F.minLevel) || (F.maxLevel > 0 && lvl > F.maxLevel)) {
                    return false;
                }
                if (F.hideProtected && (Number(wh[4]) || 0) > GLOBAL.Timestamp()) {
                    return false;
                }
                if (F.hideWrecked && (wh[3] | 0) >= 90) {
                    return false;
                }
                return true;
            };
            let plAll: any[] = m.pl.filter((p: any): boolean => whoseOk(p[2] | 0) && (p[2] == 11 || kindOk(kindAt(p))));
            let plList: any[] = F.dim ? plAll : plAll.filter(targetOk);
            let plFaint: any[] = F.dim ? plAll.filter((p: any): boolean => !targetOk(p)) : [];
            if (plFaint.length) {
                plList = plList.filter((p: any): boolean => plFaint.indexOf(p) < 0);
            }
            let homeList: any[] = m.homes.filter((h: any): boolean => h[2] == 10 || (whoseOk(h[2] | 0) && F.kinds[0]));
            let shR: number = Math.max(1.6, dotR * 0.6);
            let plR = (p: any): number => (kindAt(p) == 103 ? dotR * 1.05 : Math.max(1.8, dotR * 0.7));
            let homeR = (h: any): number => dotR * (h[2] == 10 ? 1.7 : 1.35);
            g.lineStyle(1, 0x1A0A05, 0.8);
            // (18 December, the user's: Moloch's strongholds and the wild tribes' the same, a yellow dot of one size)
            groups(shList, (p: any): uint => 0xF0B848, (p: any): number => shR);
            groups(plList, (p: any): uint => IoMr3Minimap.ioColour(p[2]), plR);
            // (#30: the places the Filters' targets leave out, faded)
            groups(plFaint, (p: any): uint => IoMr3Minimap.ioColour(p[2]), plR, IoMr3Filters.FAINT);
            groups(homeList, (h: any): uint => IoMr3Minimap.ioColour(h[2] == 10 ? 11 : h[2]), homeR);
            g.lineStyle();
            // (a held stronghold ringed gold)
            g.lineStyle(1.5, 0xF0B848, 1);
            for (let p of plList) {
                if (kindAt(p) == 103 && seen(px(p[0]), py(p[1]), dotR * 1.05 + 3)) {
                    g.drawCircle(px(p[0]), py(p[1]), dotR * 1.05 + 1.5);
                }
            }
            g.lineStyle();
            // (what's hovered is looked for among what's drawn: homes first)
            for (let h of homeList) {
                if (seen(px(h[0]), py(h[1]), homeR(h))) {
                    drawn.push([h[0], h[1], "home", h[2], px(h[0]), py(h[1]), homeR(h), 2]);
                }
            }
            for (let p of plList) {
                if (seen(px(p[0]), py(p[1]), plR(p))) {
                    drawn.push([p[0], p[1], "pl", p[2], px(p[0]), py(p[1]), plR(p), 1]);
                }
            }
            for (let p of shList) {
                if (seen(px(p[0]), py(p[1]), shR)) {
                    drawn.push([p[0], p[1], "sh", p[2] ? 1 : 0, px(p[0]), py(p[1]), shR, 0]);
                }
            }
            for (let h of homeList) {
                if (h[2] == 10 && seen(px(h[0]), py(h[1]), dotR * 1.7 + 6)) {
                    g.lineStyle(2, 0xFFFFFF, 0.95);
                    g.drawCircle(px(h[0]), py(h[1]), dotR * 1.7 + 4);
                    g.lineStyle();
                }
            }
        }
        // your bookmarks
        let bms: any = BookmarksManager.instance && IoMr3Filters.bookmarks ? BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_CUSTOM) : null;
        for (let b of as3.values(bms ?? [])) {
            let bx: number = px(b.cellX);
            let by: number = py(b.cellY);
            let r: number = dotR + 2;
            g.lineStyle(1, 0x2A140B, 1);
            g.beginFill(0xFFD86A, 1);
            g.moveTo(bx, by - r);
            g.lineTo(bx + r, by);
            g.lineTo(bx, by + r);
            g.lineTo(bx - r, by);
            g.lineTo(bx, by - r);
            g.endFill();
            g.lineStyle();
            if (bx > -r && by > -r && bx < this._w + r && by < this._h + r) {
                drawn.push([b.cellX, b.cellY, "bm", b.name, bx, by, r, 0]);
                // (72's #179: zoomed in, the bookmark's name beside it, as Map Room 2's pins)
                if (this._zoom >= 2) {
                    pinNames.push([String(b.name || ""), bx + r + 2, by - 8]);
                }
            }
        }
        }
        (this as any).ioDrawn = drawn;
        this.drawPinNames(pinNames);
        this.drawLegend();
        this.ioClip();
        (this as any).ioShown = this.ioShows();
    }

    /** (72's #179) The bookmarks' names beside them, zoomed in (their labels kept and moved, not made again each move). */
    private drawPinNames(list: any[]): void {
        let pool: any[] = (this as any).ioPinPool || ((this as any).ioPinPool = []);
        let g: Graphics = this._pins.graphics;
        g.clear();
        let i: int = 0;
        for (let p of list) {
            if (!p[0]) {
                continue;
            }
            let t: any = pool[i];
            if (!t) {
                t = IoMapUi.label("", 10, 0xFFF3C8, true, 160);
                pool[i] = t;
                this._pins.addChild(t);
            }
            if (t.text != p[0]) {
                t.text = p[0];
                t.width = t.textWidth + 8;
            }
            t.x = p[1];
            t.y = p[2];
            t.visible = true;
            g.beginFill(0x180E08, 0.75);
            g.drawRoundRect(t.x - 1, t.y + 1, t.width, 15, 8, 8);
            g.endFill();
            i++;
        }
        for (; i < pool.length; i++) {
            pool[i].visible = false;
        }
    }

    /** The pictures clipped to the view. */
    private ioClip(): void {
        // (18 December, night: drawn again only when the view's size changed: a mask drawn anew made the marks' kept
        // picture be made again every move of a drag)
        let key: string = this._w + "x" + this._h;
        if ((this as any).ioClipKey === key && this.getChildByName("ioLodMask") && this.getChildByName("ioLodMask2")) {
            this.setChildIndex(this._tip, this.numChildren - 1);
            return;
        }
        (this as any).ioClipKey = key;
        // clipped to the view
        let mask: Shape = this.getChildByName("ioLodMask") as Shape;
        if (!mask) {
            mask = new Shape();
            mask.name = "ioLodMask";
            this.addChild(mask);
            this._bmp.mask = mask;
        }
        mask.graphics.clear();
        mask.graphics.beginFill(0, 1);
        mask.graphics.drawRect(0, 0, this._w, this._h);
        mask.graphics.endFill();
        let mask2: Shape = this.getChildByName("ioLodMask2") as Shape;
        if (!mask2) {
            mask2 = new Shape();
            mask2.name = "ioLodMask2";
            this.addChild(mask2);
            this._marks.mask = mask2;
        }
        mask2.graphics.clear();
        mask2.graphics.beginFill(0, 1);
        mask2.graphics.drawRect(0, 0, this._w, this._h);
        mask2.graphics.endFill();
        this.setChildIndex(this._tip, this.numChildren - 1);
    }
}
