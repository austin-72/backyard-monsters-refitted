import * as as3 from "as3";
import { int, uint } from "as3";
import { Bitmap, BitmapData, Graphics, Shape, Sprite } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { Matrix, Point, Rectangle } from "flash/geom";
import { getTimer } from "flash/utils";
import { BookmarksManager, GLOBAL, IoFormat, IoMapUi, KEYS, MapRoom3, MapRoom3AssetCache, MapRoom3CellGraphic, MapRoomManager, URLLoaderApi , IoMr3Reach, IoMr3Lava, IoMr3Filters, IoMr3Relief, IoMr3Stance } from "@game";

/**
 * Inferno-only (16 December, the user's: "all of the QOL features that MR2 has in our MR3"): Map Room 3's minimap,
 * under its zoom buttons, as Map Room 2's (IoMapMinimap). The whole map small: the strongholds, resource places,
 * defenders and tribe outposts in dim ember colours, what players hold in the colours of the name plates (you blue,
 * your alliance and friendly ones green, hostile red, neutral gold; homes bigger), and a box round the part the map
 * shows. Click or drag in it to move the map there. Its header folds it away (kept for the session).
 *
 * Data: the server's worldmapv3/iominimap (one byte a cell), asked for when the map opens and every 2 minutes while
 * it is open; the box follows the map on the HUD's tick (update).
 */
export class IoMr3Minimap extends Sprite {
    static {
        as3.fields(this, { _tick: 0, _marks: null, _markData: null, _stage: null, _zoomText: "", _headText: null, _size: 0, _w: 0, _h: 0, _body: null, _cells: null, _bmd: null, _view: null, _head: null, _dragging: false, _askedAt: -1000000, _asking: false, _gone: false, _lastBox: null, ioMarksDrawnFor: null, ioMarksKey: null, ioLater: null, ioShown: null, ioTerrain: null, ioWhoMap: null, ioNames: null, ioShr: null, ioFails: 0, ioHad: false });
    }

    /** Folded away (its header clicked), for the session. */
    public static folded: boolean = false;

    /** (21 December) The ground's picture (one pixel a cell) last made, for the attack plan's map (IoMr3AttackPlan). */
    public static ioLastTerrain: BitmapData = null;

    private static readonly HEAD: int = 16;

    // (18 December evening, the pre-launch list's #16: every 5 minutes, as Map Room 2's snapshot (the server keeps it so long))
    private static readonly REFRESH_MS: int = 300000;

    private _size: int;
    private _w: int;
    private _h: int;
    private _body: Sprite;
    private _cells: Bitmap;
    private _bmd: BitmapData;
    private _view: Shape;
    private _head: Sprite;
    private _dragging: boolean;
    private _askedAt: number;
    /** Inferno-only: what the dots were last drawn for (drawMarks draws them again only when it changed). */
    private ioMarksDrawnFor: any;
    private ioMarksKey: string;
    /** Inferno-only: the cells' picture at the minimap's own size (onData). */
    private ioShown: BitmapData;
    /** Inferno-only: the data asked for as the map opened, worked on at the next tick (update). */
    private ioLater: any;
    private _asking: boolean;
    private _gone: boolean;
    private _lastBox: string;

    /** (16 December, the critics': one pixel a cell drew nothing you could see) what matters, as dots over the map:
     * strongholds, tribe outposts in their tribe's colour, players' places, homes, your bookmarks and your reach. */
    private _marks: Shape;

    private _markData: any;

    private _tick: int;

    /** The stage a drag listens on (taken away from it, even off the stage by then). */
    private _stage: any;

    /** (16 December: for the low-detail world map, IoMr3Lod) the map, one pixel a cell, and its marks. */
    public get cellsData(): BitmapData {
        return this._bmd;
    }

    /** (18 December, 72's #179) The far views' picture: the ground and its lava, no places (IoMr3Lod). */
    public ioTerrain: BitmapData;

    /** (18 December, 72's #179) Who holds a place: [holder, its kind (101 home, 102, 103, 104)] by y * width + x. */
    public ioWhoMap: Map<int, any[]>;

    /** (18 December, the user's) Each stronghold's range by its place (the server's `shr`), for the far views' hover. */
    private ioShr: Map<int, int>;

    /** A stronghold's range in cells, by its place (0: not one, or not known yet). */
    public ioShRange(x: int, y: int): int {
        return this.ioShr ? this.ioShr.get((y * this._w + x) | 0) | 0 : 0;
    }


    /** (18 December, 72's #179) The holders' [name, alliance tag], by id. */
    public ioNames: any;

    /** Who holds the place at x, y and what it is ([holder, kind]), or null. */
    public ioWho(x: int, y: int): any[] {
        return this.ioWhoMap ? this.ioWhoMap.get((y * this._w + x) | 0) || null : null;
    }

    /** A holder's [name, alliance tag], or null. */
    public ioName(uid: int): any[] {
        return this.ioNames ? this.ioNames[uid] || null : null;
    }

    public get markData(): any {
        return this._markData;
    }

    public static ioColour(code: int): uint {
        return IoMr3Minimap.colour(code);
    }

    /** The header's words (with the place under the pointer while it is over the map). */
    private _headText: any;

    /** The map's zoom ("50%"), in the header while the pointer isn't over the minimap. */
    private _zoomText: string;

    public set zoomText(v: string) {
        this._zoomText = v;
        if (this._headText) {
            this._headText.text = v;
        }
    }

    public $ctor(size?: int): void {
        super.$ctor();
        this._size = size;
        this._w = 400;
        this._h = 400;
        this.name = "ioMr3Minimap";
        this._head = new Sprite();
        this._head.buttonMode = true;
        this._head.mouseChildren = false;
        this.addChild(this._head);
        this._head.addEventListener(MouseEvent.CLICK, as3.bind(this, this.onFold));
        this._body = new Sprite();
        this._body.name = "ioMr3MinimapBody";
        this._body.buttonMode = true;
        this._body.mouseChildren = false;
        this._body.y = IoMr3Minimap.HEAD;
        this.addChild(this._body);
        this._cells = new Bitmap();
        this._body.addChild(this._cells);
        this._marks = new Shape();
        // (17 December, late, the user's "Dragging around in mr3 on mobile lags": its hundreds of dots were drawn anew
        // every frame the map moved, 4 ms a frame on a slow phone; kept as one picture, made again when they change)
        this._marks.cacheAsBitmap = true;
        this._body.addChild(this._marks);
        this._view = new Shape();
        this._body.addChild(this._view);
        // (16 December, loop 3: the marks kept inside the frame near the map's edges: they spilled past it)
        let clip: Shape = new Shape();
        clip.graphics.beginFill(0, 1);
        clip.graphics.drawRect(0, 0, size, size);
        clip.graphics.endFill();
        this._body.addChild(clip);
        this._marks.mask = clip;
        // and an ember line inside the frame
        let edge: Shape = new Shape();
        edge.graphics.lineStyle(1, 0xFF7A26, 0.55);
        edge.graphics.drawRect(0.5, 0.5, size - 1, size - 1);
        this._body.addChild(edge);
        IoMapUi.hitArea(this._body.graphics, size, size);
        this._body.addEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.onDown));
        // (the place under the pointer, in the header: where a click would go)
        this._body.addEventListener(MouseEvent.MOUSE_MOVE, (e: MouseEvent): void => {
            if (this._headText && this._bmd) {
                let at: Point = this.cellUnderMouse();
                this._headText.text = at.x + "," + at.y;
            }
        });
        this._body.addEventListener(MouseEvent.ROLL_OUT, (e: MouseEvent): void => {
            if (this._headText) {
                this._headText.text = this._zoomText;
            }
        });
        this.addEventListener(MouseEvent.MOUSE_WHEEL, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        // (a press on it is no drag of the map under it)
        this.addEventListener(MouseEvent.MOUSE_DOWN, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        this.drawFrame();
        this.ask();
    }

    public get size(): int {
        return this._size;
    }

    /** Its height as it is drawn now (folded: the header only). */
    public get shownHeight(): number {
        return IoMr3Minimap.folded ? IoMr3Minimap.HEAD : IoMr3Minimap.HEAD + this._size;
    }

    /** Put away (the map closes): no more asking, no listeners left. */
    public Clear(): void {
        this._gone = true;
        this.stopDragging();
        // (22 December: its pictures are kept for the next opening: s_made)
        this._bmd = null;
        this.ioShown = null;
        if (this.parent) {
            this.parent.removeChild(this);
        }
    }

    /** The box round the part of the map shown, and the data asked for again when it is old (the HUD's tick). */
    public update(): void {
        if (this._gone) {
            return;
        }
        if (this.ioLater) {
            let data: any = this.ioLater;
            this.ioLater = null;
            this.onData(data);
        }
        if (getTimer() - this._askedAt > IoMr3Minimap.REFRESH_MS) {
            this.ask();
        }
        // (bookmarks and your places may have changed: the dots again every few seconds)
        if (++this._tick % 40 == 0) {
            this.drawMarks();
        }
        this.drawView();
    }

    private drawFrame(): void {
        let g: Graphics = this.graphics;
        g.clear();
        IoMapUi.roundBox(g, -3, -3, this._size + 6, this.shownHeight + 6, 0x170B06, 0.92, 0x8A4A26, 4, 2);
        this._head.graphics.clear();
        this._head.graphics.beginFill(0x2A140B, 1);
        this._head.graphics.drawRect(0, 0, this._size, IoMr3Minimap.HEAD - 2);
        this._head.graphics.endFill();
        while (this._head.numChildren) {
            this._head.removeChildAt(0);
        }
        let t: any = IoMapUi.label((IoMr3Minimap.folded ? "▸ " : "▾ ") + KEYS.Get("io_mr3_minimap"), 10, 0xF2C14E, true, this._size - 6, "left");
        t.x = 3;
        t.y = -1;
        this._head.addChild(t);
        this._headText = IoMapUi.label(this._zoomText, 10, 0xFFF3E2, false, this._size - 6, "right");
        this._headText.x = 3;
        this._headText.y = -1;
        this._head.addChild(this._headText);
        this._body.visible = !IoMr3Minimap.folded;
    }

    private onFold(e: MouseEvent): void {
        e.stopPropagation();
        IoMr3Minimap.folded = !IoMr3Minimap.folded;
        this.drawFrame();
        // (the panel under it moves with it)
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.Resize();
        }
    }

    /**
     * Inferno-only (18 December, night, the user's "work on improving MR3 performance (fps + loading times...)"): the
     * minimap's data asked for as the map starts to open (MapRoomManager.ioMr3Enter), beside the map's own requests,
     * not once the map is up: the lava pools and the ground's heights come from it, and came a whole request later than
     * the map. The first ask() of the minimap takes it (or waits for it).
     */
    private static ioPre: any = null;
    private static ioPreAt: number = -1000000;
    private static ioPreBusy: boolean = false;
    private static ioPreWait: IoMr3Minimap[] = [];

    public static prefetch(): void {
        if (IoMr3Minimap.ioPreBusy || !MapRoomManager.instance || !MapRoomManager.instance.mapRoom3URL) {
            return;
        }
        if (IoMr3Minimap.ioPre && getTimer() - IoMr3Minimap.ioPreAt < 20000) {
            return;
        }
        IoMr3Minimap.ioPreBusy = true;
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "iominimap", [], (data: any): void => {
            IoMr3Minimap.ioPreBusy = false;
            IoMr3Minimap.ioPre = data;
            IoMr3Minimap.ioPreAt = getTimer();
            let waiting: IoMr3Minimap[] = IoMr3Minimap.ioPreWait;
            IoMr3Minimap.ioPreWait = [];
            if (waiting.length) {
                IoMr3Minimap.ioPre = null;
                for (let m of waiting) {
                    m.onData(data);
                }
                return;
            }
            // (kept for the minimap's first ask: worked on then, once the map is up, not before it: the map's own cells
            // come first)
        }, (): void => {
            IoMr3Minimap.ioPreBusy = false;
            let waiting: IoMr3Minimap[] = IoMr3Minimap.ioPreWait;
            IoMr3Minimap.ioPreWait = [];
            for (let m of waiting) {
                m.ioFailed();
            }
        });
    }

    private ask(): void {
        if (this._asking || this._gone || !MapRoomManager.instance.mapRoom3URL) {
            return;
        }
        this._asking = true;
        this._askedAt = getTimer();
        // (18 December, night: the data asked for as the map opened, if it has come or is coming)
        // (worked on at the HUD's next tick, update(), not here: here is the map's first showing, held up by it)
        if (IoMr3Minimap.ioPre && getTimer() - IoMr3Minimap.ioPreAt < 20000) {
            this.ioLater = IoMr3Minimap.ioPre;
            IoMr3Minimap.ioPre = null;
            return;
        }
        if (IoMr3Minimap.ioPreBusy) {
            IoMr3Minimap.ioPreWait.push(this);
            return;
        }
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "iominimap", [], as3.bind(this, this.onData), (): void => {
            // (no answer: asked again soon, #4)
            this.ioFailed();
        });
    }

    /**
     * Inferno-only (19 December, the list's #4): the data not come (no answer, or a refusal): asked again in 10, 15, 30
     * then 60 s, not at the next 5-minute refresh, until it has come once; the minimap and the zoomed-out map are dark
     * without it, so the minimap's head says it is trying again. Once it has come, a failed refresh waits a minute.
     */
    private ioFails: int;
    private ioHad: boolean;

    private ioFailed(): void {
        this._asking = false;
        if (this._gone) {
            return;
        }
        this.ioFails++;
        let wait: int = this.ioHad ? 60000 : ([10000, 15000, 30000, 60000][Math.min(3, this.ioFails - 1)] | 0);
        this._askedAt = getTimer() - IoMr3Minimap.REFRESH_MS + wait;
        if (!this.ioHad && this._headText) {
            this._headText.text = KEYS.Get("io_mr3_minimap_retry");
        }
    }

    /** Who holds what, their names and the strongholds' ranges, for the far views' hover (onData). */
    private ioWho_(data: any): void {
        // (who holds each place and their names: the server's who and names, for the far views' hover)
        let who: Map<int, any[]> = new Map();
        for (let c of as3.values(data.who ?? [])) {
            if (c && c.length >= 4) {
                // (19 December, #30: and its level, damage and protection's end, when the server sends them)
                who.set(((c[1] | 0) * this._w + (c[0] | 0)) | 0, [c[2] | 0, c[3] | 0, c.length > 4 ? c[4] | 0 : 0, c.length > 5 ? c[5] | 0 : 0, c.length > 6 ? Number(c[6]) || 0 : 0]);
            }
        }
        this.ioWhoMap = who;
        let shr: Map<int, int> = new Map();
        for (let c of as3.values(data.shr ?? [])) {
            if (c && c.length >= 3) {
                shr.set(((c[1] | 0) * this._w + (c[0] | 0)) | 0, c[2] | 0);
            }
        }
        this.ioShr = shr;
        this.ioNames = data.names && typeof data.names == "object" ? data.names : {};
    }

    private onData(data: any): void {
        this._asking = false;
        if (this._gone) {
            return;
        }
        if (!data || data.error != 0 || !data.map) {
            this.ioFailed();
            return;
        }
        if (!this.ioHad && this._headText) {
            this._headText.text = this._zoomText;
        }
        this.ioFails = 0;
        this.ioHad = true;
        this._w = Math.max(1, data.width | 0);
        this._h = Math.max(1, data.height | 0);
        // (22 December: the same cells as the last time (most openings, and the 5-minute refresh): what was made of them
        // is shown again; it was all made anew, 160,000 cells gone through four times, a tenth of a second on a phone just
        // as the map opened)
        let ioS: int = Math.max(1, Math.round(this._size)) | 0;
        let ground: BitmapData = MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_MINIMAP_GROUND);
        let ioCols: string = ioS + "," + this._w + "," + this._h;
        for (let k: int = 0; k < 20; k++) {
            ioCols += "," + IoMr3Minimap.colour(k);
        }
        let kept: any = IoMr3Minimap.s_made;
        if (kept && kept.map === data.map && kept.key === ioCols && kept.ground === ground) {
            if (MapRoom3.mapRoom3Window) {
                MapRoom3.mapRoom3Window.ioLavaMaybe();
            }
            this._bmd = kept.bmd;
            this.ioTerrain = kept.terrain;
            IoMr3Minimap.ioLastTerrain = this.ioTerrain;
            this.ioWho_(data);
            this._markData = kept.marks;
            this.ioMarksKey = null;
            this.drawMarks();
            this.ioShow(kept.shown, ioS);
            return;
        }
        let raw: string = atob(String(data.map));
        // (17 December: the large lava pools are drawn on the map from these: IoMr3Lava)
        let ioPoolsChanged: boolean = IoMr3Lava.setCodes(raw, this._w, this._h);
        // (and the ground's heights: IoMr3Relief)
        IoMr3Relief.setCodes(raw, this._w, this._h);
        // (18 December, night: the pools drawn again only if they changed: every refresh, and every opening, threw away
        // the lava's pictures and drew them all again)
        if (MapRoom3.mapRoom3Window && ioPoolsChanged) {
            MapRoom3.mapRoom3Window.ioLavaChanged();
        } else if (MapRoom3.mapRoom3Window) {
            MapRoom3.mapRoom3Window.ioLavaMaybe();
        }
        IoMr3Minimap.s_made = null;
        if (kept) {
            kept.bmd.dispose();
        }
        this._bmd = new BitmapData(this._w, this._h, false, IoMr3Minimap.GROUND);
        // (Inferno-only, 16 December night: the ground in fields of red, basalt and bone gravel, not one red)
        if (ground && ground.width == this._w && ground.height == this._h) {
            this._bmd.copyPixels(ground, new Rectangle(0, 0, this._w, this._h), new Point(0, 0));
        }
        let homes: any[] = [];
        let marks: any = { "sh": [], "op": [], "pl": [], "ml": [] };
        let i: int = 0;
        let n: int = Math.min(raw.length, this._w * this._h);
        // (17 December, admintester's #158, "mr3 takes too long to open up": the pixels set in one go, not one by one
        // (each one by one was a little picture put on the canvas: 60,000 of them, every time the cells came))
        let px32: number[] = this._bmd.getVector(new Rectangle(0, 0, this._w, this._h));
        // (18 December, night: each code's colour found once, not 60,000 times; the tribes' four dimmed ones too)
        let ioCol: number[] = [];
        for (let k: int = 0; k < 20; k++) {
            ioCol[k] = (0xFF000000 | (IoMr3Minimap.colour(k) & 0xFFFFFF)) >>> 0;
        }
        let ioTribe: number[] = [];
        for (let k: int = 0; k < 4; k++) {
            ioTribe[k] = (0xFF000000 | (IoMr3Minimap.dim(IoMr3Minimap.TRIBE_COLOUR[k]) & 0xFFFFFF)) >>> 0;
        }
        // (18 December, 72's #179: the far views' own picture: the ground and its lava only, no speck a place (the
        // places are dots over it there, as in Map Room 2's))
        let terr: number[] = px32.slice();
        for (i = 0; i < n; i++) {
            let code: int = raw.charCodeAt(i);
            // (18 December, the tribes' territories: 40-43 a tribe yard of the tribe 0-3, the server's; 4 was one whose
            // tribe was (x + y) % 4)
            let ioT: int = 0;
            if (code >= 40 && code <= 43) {
                ioT = code - 40;
                code = 4;
            }
            if (code == 0) {
                continue;
            }
            if (code == 5 || code == 8 || code == 9) {
                terr[i] = ioCol[code];
            }
            let x: int = i % this._w;
            let y: int = (i / this._w) | 0;
            if (code == 4 && ioT == 0 && raw.charCodeAt(i) == 4) {
                ioT = ((x + y) % 4 + 4) % 4;
            }
            if (code >= 20) {
                homes.push([x, y, code - 10]);
                continue;
            }
            // (17 December: 6 a tribe yard of Moloch's, 7 a stronghold of Moloch's: few, landmarks, marked in his red)
            if (code == 7) {
                marks.sh.push([x, y, 1]);
            } else if (code == 6) {
                marks.ml.push([x, y]);
            } else if (code == 2) {
                marks.sh.push([x, y]);
            } else if (code == 4) {
                marks.op.push([x, y]);
            } else if (code >= 11) {
                marks.pl.push([x, y, code]);
            }
            // (a tribe's outpost: its tribe's colour, dimmed: there are many, and they're no landmarks)
            px32[i] = code == 4 ? ioTribe[ioT] : code < 20 ? ioCol[code] : (0xFF000000 | (IoMr3Minimap.colour(code) & 0xFFFFFF)) >>> 0;
        }
        // homes: 3 x 3, over the rest
        for (let h of homes) {
            let c: uint = IoMr3Minimap.colour(h[2] == 10 ? 11 : h[2]);
            for (let dy: int = -1; dy <= 1; dy++) {
                for (let dx: int = -1; dx <= 1; dx++) {
                    let px: int = (h[0] + dx) | 0;
                    let py: int = (h[1] + dy) | 0;
                    if (px >= 0 && py >= 0 && px < this._w && py < this._h) {
                        px32[py * this._w + px] = (0xFF000000 | (c & 0xFFFFFF)) >>> 0;
                    }
                }
            }
        }
        this._bmd.setVector(new Rectangle(0, 0, this._w, this._h), px32);
        if (this.ioTerrain) {
            this.ioTerrain.dispose();
        }
        this.ioTerrain = new BitmapData(this._w, this._h, false, IoMr3Minimap.GROUND);
        this.ioTerrain.setVector(new Rectangle(0, 0, this._w, this._h), terr);
        // (21 December: kept for the attack plan's map, which may open after the map has closed: IoMr3AttackPlan)
        IoMr3Minimap.ioLastTerrain = this.ioTerrain;
        this.ioWho_(data);
        marks.homes = homes;
        this._markData = marks;
        this.drawMarks();
        // (18 December, night, the redraw check (tools/test/mr3-redraw-test.mjs): the 400 x 400 cells shown at 180 x 180
        // without smoothing picked other cells wherever the screen was drawn in parts (a column every 9 pixels changed),
        // and left most cells out anyway: the picture made at its own size once, smoothed, and shown as it is)
        let shown: BitmapData = new BitmapData(ioS, ioS, false, IoMr3Minimap.GROUND);
        shown.draw(this._bmd, new Matrix(ioS / this._w, 0, 0, ioS / this._h, 0, 0), null, null, null, true);
        if (kept) {
            kept.shown.dispose();
        }
        IoMr3Minimap.s_made = { "map": data.map, "key": ioCols, "ground": ground, "bmd": this._bmd, "terrain": this.ioTerrain, "marks": marks, "shown": shown };
        this.ioShow(shown, ioS);
    }

    /**
     * Inferno-only (22 December): what the last cells were made into, kept while the map is shut too: { map: the server's
     * cells as they came, key: the size and the colours, ground, bmd, terrain, marks, shown }.
     */
    private static s_made: any = null;

    /** The cells' picture put up (onData). */
    private ioShow(shown: BitmapData, ioS: int): void {
        this.ioShown = shown;
        this._cells.bitmapData = shown;
        this._cells.smoothing = false;
        this._cells.scaleX = this._size / ioS;
        this._cells.scaleY = this._size / ioS;
        this._lastBox = null;
        this.drawView();
    }

    /** The tribes' colours (the tribe of a tribe yard is the server's, codes 40-43: Legionnaire, Kozu, Abunakki, Dreadnaut). */
    private static readonly TRIBE_COLOUR: any[] = [0xB8B0A8, 0xB070E0, 0xE8A040, 0x60D060];

    /** Moloch's places (codes 6 and 7): his red, darker than the lava's. */
    private static readonly MOLOCH: uint = 0xD8202A;

    /** The ground's colour (16 December, loop 3: lighter, a lava brown; the dots on it were lost on near-black; then the ground's netherrack red). */
    private static readonly GROUND: uint = 0x6A2618;

    /** A colour halfway to the ground's. */
    private static dim(c: uint): uint {
        let r: int = (((c >> 16) & 255) * 0.45 + 0x6A * 0.55) | 0;
        let g: int = (((c >> 8) & 255) * 0.45 + 0x26 * 0.55) | 0;
        let b: int = ((c & 255) * 0.45 + 0x18 * 0.55) | 0;
        return ((r << 16) | (g << 8) | b) >>> 0;
    }

    /** The dots over the map (drawn again when the data or your bookmarks change). */
    private drawMarks(): void {
        let m: any = this._markData;
        let g: Graphics = this._marks.graphics;
        // (17 December, late, "find any other mr3 performance gains": drawn again every few seconds whether or not
        // anything changed, hundreds of dots, and its kept picture made again each time: only when something did)
        let ioW: any = MapRoom3.mapRoom3Window;
        let ioOwned: any = ioW && ioW.m_MapData ? ioW.m_MapData.playerOwnedCells : null;
        let ioBms: any = BookmarksManager.instance && IoMr3Filters.bookmarks ? BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_CUSTOM) : null;
        let ioKey: string = [this._size, this._w, this._h, IoMr3Filters.reach, IoMr3Filters.bookmarks, IoFormat.colourBlind, ioOwned ? ioOwned.length : -1, ioOwned && ioOwned.length ? ioOwned[0].cellX + "," + ioOwned[0].cellY : "", ioBms ? Array.from(as3.values(ioBms) as Iterable<any>).map((b: any): string => b.cellX + "," + b.cellY).join(";") : ""].join("|");
        if (m && m === this.ioMarksDrawnFor && ioKey === this.ioMarksKey) {
            return;
        }
        this.ioMarksDrawnFor = m;
        this.ioMarksKey = ioKey;
        g.clear();
        if (!m) {
            return;
        }
        let sx: number = this._size / this._w;
        let sy: number = this._size / this._h;
        let dot = (x: number, y: number, r: number, c: uint, a: number = 1): void => {
            g.beginFill(c, a);
            g.drawCircle((x + 0.5) * sx, (y + 0.5) * sy, r);
            g.endFill();
        };
        // your reach round your home (its range) and your places, faint
        let w: any = MapRoom3.mapRoom3Window;
        let data: any = w ? w.m_MapData : null;
        if (data && data.playerOwnedCells && IoMr3Filters.reach) {
            // (17 December, admintester's #120: the cells really in reach, one outline round them all: IoMr3Reach)
            IoMr3Reach.draw(g, data.playerOwnedCells, this._w | 0, this._h | 0, 0, 0, sx, sy, 1);
        }
        // (16 December, loop 3: bigger, each with a dark edge, so they read on the ground)
        g.lineStyle(1, 0x1A0A05, 0.7);
        for (let p of m.sh) {
            dot(p[0], p[1], 1.7, p[2] ? IoMr3Minimap.MOLOCH : 0xF0B848, 0.95);
        }
        for (let p of m.ml || []) {
            dot(p[0], p[1], 1.3, IoMr3Minimap.MOLOCH, 0.95);
        }
        for (let p of m.pl) {
            dot(p[0], p[1], 2, IoMr3Minimap.colour(p[2]));
        }
        for (let h of m.homes) {
            let c: uint = IoMr3Minimap.colour(h[2] == 10 ? 11 : h[2]);
            dot(h[0], h[1], h[2] == 10 ? 3.4 : 2.6, c);
        }
        g.lineStyle();
        for (let h of m.homes) {
            if (h[2] == 10) {
                g.lineStyle(1.5, 0xFFFFFF, 0.95);
                g.drawCircle((h[0] + 0.5) * sx, (h[1] + 0.5) * sy, 6);
                g.lineStyle();
            }
        }
        // your bookmarks: small gold diamonds
        let bms: any = BookmarksManager.instance && IoMr3Filters.bookmarks ? BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_CUSTOM) : null;
        for (let b of as3.values(bms ?? [])) {
            let bx: number = (b.cellX + 0.5) * sx;
            let by: number = (b.cellY + 0.5) * sy;
            g.lineStyle(1, 0x2A140B, 1);
            g.beginFill(0xFFD86A, 1);
            g.moveTo(bx, by - 3);
            g.lineTo(bx + 3, by);
            g.lineTo(bx, by + 3);
            g.lineTo(bx - 3, by);
            g.lineTo(bx, by - 3);
            g.endFill();
            g.lineStyle();
        }
    }

    /** A code's colour (the server's: ioMr3MinimapCtl), players' as the name plates' edges (colour-blind: theirs). */
    private static colour(code: int): uint {
        let cb: boolean = GLOBAL.INFERNO_ONLY && IoFormat.colourBlind;
        switch (code) {
            case 1:
                return 0x8A5A2C;
            case 2:
                return 0xC89A40;
            case 3:
                return 0x3A2216;
            case 4:
                return 0x6A3024;
            case 5:
            // (17 December: 8 a large lava pool's cell, as a lake's; 9 a spire wall's, basalt grey)
            case 8:
                // (a lava lake: a landmark here too)
                return 0xC0500F;
            case 9:
                return 0x55494A;
            case 6:
            case 7:
                return IoMr3Minimap.MOLOCH;
            // (19 December, #9: a player's place in its stance's colour, the same as everywhere on the map: IoMr3Stance)
            case 10:
            case 11:
            case 12:
            case 13:
            case 14:
            case 15:
            case 16:
                return IoMr3Stance.colour(IoMr3Stance.ofCode(code));
        }
        return 0x2A1510;
    }

    /** The part of the map shown, in cells. */
    private viewBox(): any[] {
        let w: any = MapRoom3.mapRoom3Window;
        if (!w || !w.centerPoint) {
            return null;
        }
        // (18 December, admintester's #181 and #182: where the map is drawn this frame, dragged or zoomed out; wrapped onto
        // the map, the box over a side drawn at both, drawView)
        let v: number[] = w.ioViewOnMap ? w.ioViewOnMap() : null;
        if (v && this._w > 0 && this._h > 0) {
            let cx: number = v[0] + v[2] * 0.5, cy: number = v[1] + v[3] * 0.5;
            let wx: number = ((cx % this._w) + this._w) % this._w - cx;
            let wy: number = ((cy % this._h) + this._h) % this._h - cy;
            return [v[0] + wx, v[1] + wy, v[2], v[3]];
        }
        let scale: number = w.ioScale;
        let cw: number = GLOBAL.StageWidth / (MapRoom3CellGraphic.HEX_WIDTH * scale);
        let ch: number = GLOBAL.StageHeight / (MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * scale);
        // (17 December: the map wraps round: the middle on the map itself; the box over a side drawn at both, drawView)
        let c: any = w.ioCenterOnMap || w.centerPoint;
        return [c.x - cw * 0.5, c.y - ch * 0.5, cw, ch];
    }

    private drawView(): void {
        let box: any[] = this.viewBox();
        if (!box) {
            return;
        }
        let key: string = box.map((v: number) => v.toFixed(1)).join(",");
        if (key == this._lastBox) {
            return;
        }
        this._lastBox = key;
        let sx: number = this._size / this._w;
        let sy: number = this._size / this._h;
        let g: Graphics = this._view.graphics;
        g.clear();
        g.lineStyle(1.5, 0xFFF3E2, 0.95, true);
        // (clipped to the map at its edges; 17 December: the map wraps round, so a box over a side goes on at the other)
        for (let ky of [-1, 0, 1]) {
            for (let kx of [-1, 0, 1]) {
                let bx0: number = (box[0] + kx * this._w) * sx;
                let by0: number = (box[1] + ky * this._h) * sy;
                let x0: number = Math.max(0, bx0);
                let y0: number = Math.max(0, by0);
                let x1: number = Math.min(this._size, bx0 + box[2] * sx);
                let y1: number = Math.min(this._size, by0 + box[3] * sy);
                if (x1 <= x0 || y1 <= y0) {
                    continue;
                }
                g.drawRect(x0, y0, Math.max(2, x1 - x0), Math.max(2, y1 - y0));
            }
        }
    }

    private cellUnderMouse(): Point {
        let x: int = Math.max(0, Math.min(this._w - 1, Math.floor(this._body.mouseX / (this._size / this._w)))) | 0;
        let y: int = Math.max(0, Math.min(this._h - 1, Math.floor(this._body.mouseY / (this._size / this._h)))) | 0;
        return new Point(x, y);
    }

    private onDown(e: MouseEvent): void {
        e.stopPropagation();
        if (!this.stage || !this._bmd) {
            return;
        }
        // (Back comes back to where the map was before the drag, not to somewhere along it)
        if (MapRoom3.mapRoom3Window) {
            MapRoom3.mapRoom3Window.ioRemember();
        }
        this._dragging = true;
        this._stage = this.stage;
        this.stage.addEventListener(MouseEvent.MOUSE_MOVE, as3.bind(this, this.onMove));
        this.stage.addEventListener(MouseEvent.MOUSE_UP, as3.bind(this, this.onUp));
        this.stage.addEventListener(Event.MOUSE_LEAVE, as3.bind(this, this.onUp));
        this.onMove(null);
    }

    private onMove(e: MouseEvent): void {
        if (this._gone || !MapRoom3.mapRoom3Window) {
            return;
        }
        // (19 December, #24: zoomed out, the far view centred there, its zoom kept; it closed the far view)
        if (MapRoom3.mapRoom3Window.ioLod) {
            MapRoom3.mapRoom3Window.ioLod.centreOn(this.cellUnderMouse());
        } else {
            MapRoom3.mapRoom3Window.ioJumpTo(this.cellUnderMouse());
        }
        this.drawView();
    }

    private onUp(e: Event): void {
        let at: Point = this.cellUnderMouse();
        this.stopDragging();
        if (!this._gone && MapRoom3.mapRoom3Window) {
            if (MapRoom3.mapRoom3Window.ioLod) {
                MapRoom3.mapRoom3Window.ioLod.centreOn(at);
            } else {
                MapRoom3.mapRoom3Window.ioJumpTo(at);
            }
            this.drawView();
        }
    }

    private stopDragging(): void {
        this._dragging = false;
        let st: any = this._stage || this.stage;
        this._stage = null;
        if (st) {
            st.removeEventListener(MouseEvent.MOUSE_MOVE, as3.bind(this, this.onMove));
            st.removeEventListener(MouseEvent.MOUSE_UP, as3.bind(this, this.onUp));
            st.removeEventListener(Event.MOUSE_LEAVE, as3.bind(this, this.onUp));
        }
    }
}
