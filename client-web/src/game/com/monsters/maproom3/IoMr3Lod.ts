import * as as3 from "as3";
import { int, uint } from "as3";
import { Bitmap, BitmapData, Graphics, Shape, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { Point } from "flash/geom";
import { BookmarksManager, GLOBAL, IoMapUi, IoMr3Minimap, KEYS, MapRoom3 } from "@game";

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
        as3.fields(this, { _w: 0, _h: 0, _zoom: 1, _cx: 125, _cy: 125, _bmp: null, _marks: null, _tip: null, _tipText: null, _pressing: false, _dragging: false, _pressX: 0, _pressY: 0, _pressCx: 0, _pressCy: 0, _stage: null, _onPick: null, _mapW: 250, _mapH: 250 });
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
        this._tip = new Sprite();
        this._tip.mouseEnabled = this._tip.mouseChildren = false;
        this._tip.visible = false;
        this._tipText = IoMapUi.label("", 11, 0xFFF3E2, true, 220);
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
        });
        this.redraw();
    }

    /** 1, 2 or 4: how many times the whole map. */
    public get zoom(): int {
        return this._zoom;
    }

    /** The cell in the middle of the view. */
    public get centre(): Point {
        return new Point(Math.floor(this._cx), Math.floor(this._cy));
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
            if (at.x >= 0 && at.y >= 0 && at.x < this._mapW && at.y < this._mapH) {
                this._onPick(at);
            }
        }
    }

    private showTip(lx: number, ly: number): void {
        let at: Point = this.cellAt(lx, ly);
        if (at.x < 0 || at.y < 0 || at.x >= this._mapW || at.y >= this._mapH) {
            this._tip.visible = false;
            return;
        }
        this._tipText.text = "X " + at.x + "  Y " + at.y;
        // (17 December night: the HUD's coordinates box too, as over the map itself: it stayed on the middle)
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.ioShowCoords(at.x, at.y);
        }
        let g: Graphics = this._tip.graphics;
        g.clear();
        IoMapUi.roundBox(g, 0, 0, this._tipText.textWidth + 16, 20, 0x170B06, 0.92, 0x8A4A26, 5, 1);
        this._tip.x = Math.min(this._w - this._tipText.textWidth - 20, lx + 14);
        this._tip.y = Math.max(0, ly - 26);
        this._tip.visible = true;
    }

    /** The view: the map's picture scaled about the centre, then the marks. */
    public redraw(): void {
        let mm: IoMr3Minimap = MapRoom3.mapRoom3WindowHUD ? MapRoom3.mapRoom3WindowHUD.ioMinimap : null;
        let bmd: BitmapData = mm ? mm.cellsData : null;
        let s: number = this.scale;
        // (the whole map in the middle of the view; zoomed in, its edges no further than the middle)
        if (this._zoom <= 1) {
            this._cx = this._mapW * 0.5;
            this._cy = this._mapH * 0.5;
        }
        this._cx = Math.max(0, Math.min(this._mapW, this._cx));
        this._cy = Math.max(0, Math.min(this._mapH, this._cy));
        let ox: number = this._w * 0.5 - this._cx * s;
        let oy: number = this._h * 0.5 - this._cy * s;
        let g0: Graphics = this.graphics;
        g0.clear();
        g0.beginFill(0x1A0C06, 1);
        g0.drawRect(0, 0, this._w, this._h);
        g0.endFill();
        if (bmd) {
            this._bmp.bitmapData = bmd;
            this._bmp.smoothing = false;
        }
        this._bmp.x = ox;
        this._bmp.y = oy;
        this._bmp.scaleX = this._bmp.scaleY = s;
        this.scrollRect = null;
        let g: Graphics = this._marks.graphics;
        g.clear();
        // the map's edge
        g.lineStyle(2, 0x8A4A26, 1);
        g.drawRect(ox, oy, this._mapW * s, this._mapH * s);
        g.lineStyle();
        let m: any = mm ? mm.markData : null;
        let px = (x: number): number => ox + (x + 0.5) * s;
        let py = (y: number): number => oy + (y + 0.5) * s;
        let dotR: number = Math.max(2, Math.min(6, s * 0.9));
        // your reach, round your places
        let w: any = MapRoom3.mapRoom3Window;
        let data: any = w ? w.m_MapData : null;
        if (data && data.playerOwnedCells) {
            g.lineStyle(2, 0xFF7A26, 0.8);
            for (let c of as3.values(data.playerOwnedCells)) {
                let r: number = Math.max(1, c.attackRange | 0);
                g.drawEllipse(ox + (c.cellX + 0.5 - r) * s, oy + (c.cellY + 0.5 - r) * s, 2 * r * s, 2 * r * s);
            }
            g.lineStyle();
        }
        if (m) {
            g.lineStyle(1, 0x1A0A05, 0.8);
            for (let p of m.sh) {
                g.beginFill(0xF0B848, 1);
                g.drawCircle(px(p[0]), py(p[1]), dotR * 0.85);
                g.endFill();
            }
            for (let p of m.pl) {
                g.beginFill(IoMr3Minimap.ioColour(p[2]), 1);
                g.drawCircle(px(p[0]), py(p[1]), dotR);
                g.endFill();
            }
            for (let h of m.homes) {
                g.beginFill(IoMr3Minimap.ioColour(h[2] == 10 ? 11 : h[2]), 1);
                g.drawCircle(px(h[0]), py(h[1]), dotR * (h[2] == 10 ? 1.7 : 1.35));
                g.endFill();
            }
            g.lineStyle();
            for (let h of m.homes) {
                if (h[2] == 10) {
                    g.lineStyle(2, 0xFFFFFF, 0.95);
                    g.drawCircle(px(h[0]), py(h[1]), dotR * 1.7 + 4);
                    g.lineStyle();
                }
            }
        }
        // your bookmarks
        let bms: any = BookmarksManager.instance ? BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_CUSTOM) : null;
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
        }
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
