import * as as3 from "as3";
import { Vector, int, uint } from "as3";
import { BitmapData, Graphics, Shape, Sprite } from "flash/display";
import { MouseEvent, TimerEvent } from "flash/events";
import { GlowFilter } from "flash/filters";
import { ColorTransform, Matrix, Point, Rectangle } from "flash/geom";
import { Timer, getTimer } from "flash/utils";
import { pick as pickAt } from "flash/display/core";
import { IoQuests, ArrowKeyState, GLOBAL, IoMr3Art, IoMr3Reach, IoMr3Lod, IoMr3Wrap, IoMr3Lava, IoMr3Filters, IoMr3Relief, MapRoom3AssetCache, IoPinchZoom, MapRoom3, MapRoom3Cell, MapRoom3CellGraphic, MapRoom3CellMouseover, MapRoom3Data, MapRoom3TileSetManager, MapRoom3Tutorial, Quad, TweenLite } from "@game";

export class MapRoom3Window extends Sprite {
    static {
        as3.fields(this, { ioFlight: null, ioMarkWhere: null, ioMarkRing: null, ioLavaRedo: false, ioSettleId: 0, ioDragMoved: false, ioAnim: null, ioAnimDirty: true, ioLay: null, ioBuffLayer: null, ioFireLayer: null, ioFireTopLayer: null, ioReachFill: null, ioReachEdge: null, ioLod: null, ioStoppedFlight: false, ioLastRefresh: -100000, ioRefreshPending: false, ioPendingCard: null, ioLastBuffer: null, ioZoomPX: NaN, ioZoomPY: NaN, ioZoomTarget: 1, ioZooming: false, ioCleared: false, ioLastWheel: -100000, RANGE_GLOW_FILTER: null, MOUSEOVER_RANGE_GLOW_FILTER: null, m_MapData: null, m_TileBuffer: null, m_TileLookup: null, m_BackgroundImage: null, m_ScrollingCanvas: null, m_BaseLayer: null, m_RangeAlphaLayer: null, m_RangeLayer: null, m_RangeGlowLayer: null, m_MouseoverRangeAlphaLayer: null, m_MouseoverRangeLayer: null, m_MouseoverRangeGlowLayer: null, m_CellOverlayLayer: null, m_TileLayer: null, m_InfoLayer: null, m_MouseoverInfo: null, m_MousedoverCellGraphic: null, m_SelectedCellGraphic: null, m_CenterPoint: null, m_CenterPointForLoading: null, m_CenterPointForLoadingLocked: false, m_TempStartDragPoint: null, m_StartDragPoint: null, m_StopDragPoint: null, m_DragTimer: null, m_Dragging: false, m_KeyScrollVelocity: 8 });
    }

    private static readonly RANGE_LAYER_ALPHA: number = 0.2;

    /** Inferno-only (16 December, the user's: "We need a way to zoom out"): the zoom steps, close to far. */
    // (16 December, the user's: "zoom 1 is all the way in/default, 2 is out more, 3 should be low lod but zoomed in, 4
    // should be low lod zoomed out, 5 should be full map - this is how it is in MR2, copy it": five steps as Map Room 2's
    // (MapRoomPopup: Close, Far at 1/sqrt 2, then its world map at 4, 2 and 1 times the whole world): the map at
    // IO_ZOOMS, then the low-detail map (IoMr3Lod) at IO_LOD)
    public static readonly IO_ZOOMS: number[] = [1, 0.7071];

    /** Inferno-only: the low-detail map's steps (3, 4 and 5): how many times the whole map. */
    public static readonly IO_LOD: number[] = [4, 2, 1];

    /** Inferno-only: the step the map was left at (0-4), for the next time it opens this session. */
    public static ioLastStep: int = 0;

    /** Inferno-only: the low-detail map while it shows (steps 3-5). */
    public ioLod: IoMr3Lod;

    /** Inferno-only: the zoom the map was left at, for the next time it opens this session (as Map Room 2's). */
    public static ioLastZoom: number = 1;

    /** Inferno-only: the stage point the zoom keeps still (NaN: the middle of the view), and where it is going. */
    private ioZoomPX: number;

    private ioZoomPY: number;

    public ioZoomTarget: number;

    private ioZooming: boolean;

    private ioCleared: boolean;

    private ioLastWheel: number;

    private ioLastRefresh: number;

    /** Inferno-only: the press now down stopped a move under way (its click opens nothing). */
    private ioStoppedFlight: boolean;

    private ioRefreshPending: boolean;

    /** Inferno-only: a place whose card opens when the move to it ends (ioShowCell). */
    private ioPendingCard: MapRoom3Cell;

    /** Inferno-only: the cells the map last laid out (left column, top row, width, height): UpdateMap. */
    private ioLastBuffer: string;

    private static readonly RANGE_GLOW_BLUR_X: number = 50;

    private static readonly RANGE_GLOW_BLUR_Y: number = 50;

    private static readonly RANGE_GLOW_BLUR_STRENGTH: number = 2;

    private static readonly RANGE_GLOW_COLOUR: uint = 3381708;

    private static readonly MOUSEOVER_RANGE_GLOW_COLOUR: uint = 16711680;

    private static readonly KEY_SCROLL_START_VELOCITY: number = 8;

    private static readonly KEY_SCROLL_MAX_VELOCITY: number = 18;

    private static readonly KEY_SCROLL_ACCELERATION: number = 0.25;

    private static readonly k_MAX_FILTER_TOTAL_SIZE: number = 16777215;

    private static readonly k_MAX_FILTER_SIZE: number = 8191;
    private RANGE_GLOW_FILTER: GlowFilter;
    private MOUSEOVER_RANGE_GLOW_FILTER: GlowFilter;
    private m_MapData: MapRoom3Data;
    private m_TileBuffer: Vector<MapRoom3CellGraphic>;
    private m_TileLookup: any[];
    private m_BackgroundImage: BitmapData;
    private m_ScrollingCanvas: Sprite;
    private m_BaseLayer: Sprite;
    private m_RangeAlphaLayer: Sprite;
    private m_RangeLayer: Sprite;
    private m_RangeGlowLayer: Sprite;
    private m_MouseoverRangeAlphaLayer: Sprite;
    private m_MouseoverRangeLayer: Sprite;
    private m_MouseoverRangeGlowLayer: Sprite;
    private m_CellOverlayLayer: Sprite;
    private m_TileLayer: Sprite;
    private m_InfoLayer: Sprite;
    private m_MouseoverInfo: MapRoom3CellMouseover;
    private m_MousedoverCellGraphic: MapRoom3CellGraphic;
    private m_SelectedCellGraphic: MapRoom3CellGraphic;
    private m_CenterPoint: Point;
    private m_CenterPointForLoading: Point;
    private m_CenterPointForLoadingLocked: boolean;
    private m_TempStartDragPoint: Point;
    private m_StartDragPoint: Point;
    private m_StopDragPoint: Point;
    private m_DragTimer: Timer;
    private m_Dragging: boolean;
    private m_KeyScrollVelocity: number;

    public $ctor(param1?: MapRoom3Data): void {
        this.RANGE_GLOW_FILTER = new GlowFilter(MapRoom3Window.RANGE_GLOW_COLOUR, 0.5, MapRoom3Window.RANGE_GLOW_BLUR_X, MapRoom3Window.RANGE_GLOW_BLUR_Y, MapRoom3Window.RANGE_GLOW_BLUR_STRENGTH, 1, true, true);
        this.MOUSEOVER_RANGE_GLOW_FILTER = new GlowFilter(MapRoom3Window.MOUSEOVER_RANGE_GLOW_COLOUR, 0.5, MapRoom3Window.RANGE_GLOW_BLUR_X, MapRoom3Window.RANGE_GLOW_BLUR_Y, MapRoom3Window.RANGE_GLOW_BLUR_STRENGTH, 1, true, true);
        this.m_TileBuffer = new Vector<MapRoom3CellGraphic>(0, false, MapRoom3CellGraphic);
        this.m_TileLookup = new Array();
        this.m_MouseoverInfo = new MapRoom3CellMouseover();
        this.m_CenterPoint = new Point();
        this.m_CenterPointForLoading = new Point();
        super.$ctor();
        this.m_MapData = param1;
        this.m_ScrollingCanvas = new Sprite();
        this.m_ScrollingCanvas.mouseEnabled = false;
        this.addChild(this.m_ScrollingCanvas);
        // (Inferno-only, 17 December: the large lava pools, under the ground's patches and the places: IoMr3Lava)
        if (GLOBAL.INFERNO_ONLY) {
            this.ioLavaLayer = new Sprite();
            this.ioLavaLayer.mouseEnabled = false;
            this.ioLavaLayer.mouseChildren = false;
            this.m_ScrollingCanvas.addChild(this.ioLavaLayer);
        }
        this.m_BaseLayer = new Sprite();
        this.m_BaseLayer.mouseEnabled = false;
        this.m_ScrollingCanvas.addChild(this.m_BaseLayer);
        // (Inferno-only, 17 December, the user's "Add depth for the different terrains like in MR2, but smooth depth": the
        // ground's heights shaded over it and its patches, under the places: IoMr3Relief)
        if (GLOBAL.INFERNO_ONLY) {
            this.ioReliefLayer = new Shape();
            this.m_ScrollingCanvas.addChild(this.ioReliefLayer);
        }
        this.m_RangeAlphaLayer = new Sprite();
        this.m_RangeAlphaLayer.mouseEnabled = false;
        this.m_RangeAlphaLayer.mouseChildren = false;
        this.m_ScrollingCanvas.addChild(this.m_RangeAlphaLayer);
        this.m_RangeLayer = new Sprite();
        this.m_RangeLayer.mouseEnabled = false;
        this.m_RangeLayer.mouseChildren = false;
        this.m_ScrollingCanvas.addChild(this.m_RangeLayer);
        this.m_RangeAlphaLayer.mask = this.m_RangeLayer;
        this.m_RangeGlowLayer = new Sprite();
        this.m_RangeGlowLayer.mouseEnabled = false;
        this.m_RangeGlowLayer.mouseChildren = false;
        this.m_ScrollingCanvas.addChild(this.m_RangeGlowLayer);
        this.m_RangeGlowLayer.filters = [this.RANGE_GLOW_FILTER];
        this.m_MouseoverRangeAlphaLayer = new Sprite();
        this.m_MouseoverRangeAlphaLayer.mouseEnabled = false;
        this.m_MouseoverRangeAlphaLayer.mouseChildren = false;
        this.m_ScrollingCanvas.addChild(this.m_MouseoverRangeAlphaLayer);
        this.m_MouseoverRangeLayer = new Sprite();
        this.m_MouseoverRangeLayer.mouseEnabled = false;
        this.m_MouseoverRangeLayer.mouseChildren = false;
        this.m_ScrollingCanvas.addChild(this.m_MouseoverRangeLayer);
        this.m_MouseoverRangeAlphaLayer.mask = this.m_MouseoverRangeLayer;
        this.m_MouseoverRangeGlowLayer = new Sprite();
        this.m_MouseoverRangeGlowLayer.mouseEnabled = false;
        this.m_MouseoverRangeGlowLayer.mouseChildren = false;
        this.m_ScrollingCanvas.addChild(this.m_MouseoverRangeGlowLayer);
        this.m_MouseoverRangeGlowLayer.filters = [this.MOUSEOVER_RANGE_GLOW_FILTER];
        this.m_CellOverlayLayer = new Sprite();
        this.m_CellOverlayLayer.mouseEnabled = false;
        this.m_ScrollingCanvas.addChild(this.m_CellOverlayLayer);
        this.m_TileLayer = new Sprite();
        // (Inferno-only, 16 December: the reach drawn without masks or knocked-out glows, which don't draw right here
        // (the white over the map the user saw): its area a faint ember light, its edge an ember line (MapRoom3CellGraphic
        // IO_REACH_EDGE))
        if (GLOBAL.INFERNO_ONLY) {
            this.m_RangeAlphaLayer.mask = null;
            this.m_MouseoverRangeAlphaLayer.mask = null;
            this.m_RangeAlphaLayer.visible = false;
            this.m_MouseoverRangeAlphaLayer.visible = false;
            this.m_RangeGlowLayer.filters = [];
            this.m_MouseoverRangeGlowLayer.filters = [];
            // (17 December, the user's: "In high LOD, like in maproom 2 it should be a white range outline with
            // semitransparent fill": white, as MR2's cells in reach light up, not an ember tint)
            this.m_RangeLayer.transform.colorTransform = new ColorTransform(1, 1, 1, 1, 0, 0, 0, 0);
            this.m_MouseoverRangeLayer.transform.colorTransform = new ColorTransform(1, 1, 1, 1, 0, 0, 0, 0);
            this.m_RangeLayer.alpha = 0.16;
            this.m_MouseoverRangeLayer.alpha = 0.1;
            this.m_MouseoverRangeGlowLayer.alpha = 0.7;
        }
        this.m_TileLayer.mouseEnabled = false;
        // (Inferno-only, 16 December night: the strongholds' lights, the one part of the places that moves, a layer of
        // their own under the places, so the places' blocks stay one picture each (ioChunk))
        if (GLOBAL.INFERNO_ONLY) {
            this.ioBuffLayer = new Sprite();
            this.ioBuffLayer.mouseEnabled = false;
            this.ioBuffLayer.mouseChildren = false;
            this.m_ScrollingCanvas.addChild(this.ioBuffLayer);
            // (17 December: the fires, moving too: on the ground and the props under the places, and the wrecked places'
            // over them; never in the blocks kept as pictures (ioChunk), which would be drawn again every frame)
            this.ioFireLayer = new Sprite();
            this.ioFireLayer.mouseEnabled = false;
            this.ioFireLayer.mouseChildren = false;
            this.m_ScrollingCanvas.addChild(this.ioFireLayer);
        }
        this.m_ScrollingCanvas.addChild(this.m_TileLayer);
        if (GLOBAL.INFERNO_ONLY) {
            this.ioFireTopLayer = new Sprite();
            this.ioFireTopLayer.mouseEnabled = false;
            this.ioFireTopLayer.mouseChildren = false;
            this.m_ScrollingCanvas.addChild(this.ioFireTopLayer);
        }
        this.m_InfoLayer = new Sprite();
        this.m_InfoLayer.mouseEnabled = false;
        this.m_InfoLayer.mouseChildren = false;
        this.m_ScrollingCanvas.addChild(this.m_InfoLayer);
        this.m_DragTimer = new Timer(100, 1);
        this.m_DragTimer.addEventListener(TimerEvent.TIMER_COMPLETE, as3.bind(this, this.OnDragTimerComplete));
        this.addEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.OnMouseDown), false, 0, true);
        this.addEventListener(MouseEvent.MOUSE_UP, as3.bind(this, this.OnMouseUp), false, 0, true);
        this.addEventListener(MouseEvent.MOUSE_MOVE, as3.bind(this, this.OnMouseMoved), false, 0, true);
        this.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnMouseClicked), true, 0, true);
        if (GLOBAL.INFERNO_ONLY) {
            this.addEventListener(MouseEvent.MOUSE_WHEEL, as3.bind(this, this.ioOnWheel), false, 0, true);
        }
        this.m_MouseoverInfo.visible = false;
        this.addChild(this.m_MouseoverInfo);
        this.m_BackgroundImage = MapRoom3TileSetManager.instance.currentBackground;
        this.DrawBackground();
    }

    public get scrollingCanvas(): Sprite {
        return this.m_ScrollingCanvas;
    }

    public get baseLayer(): Sprite {
        return this.m_BaseLayer;
    }

    public get rangeAlphaLayer(): Sprite {
        return this.m_RangeAlphaLayer;
    }

    public get rangeLayer(): Sprite {
        return this.m_RangeLayer;
    }

    public get rangeGlowLayer(): Sprite {
        return this.m_RangeGlowLayer;
    }

    public get mouseoverRangeAlphaLayer(): Sprite {
        return this.m_MouseoverRangeAlphaLayer;
    }

    public get mouseoverRangeLayer(): Sprite {
        return this.m_MouseoverRangeLayer;
    }

    public get mouseoverRangeGlowLayer(): Sprite {
        return this.m_MouseoverRangeGlowLayer;
    }

    public get cellOverlayLayer(): Sprite {
        return this.m_CellOverlayLayer;
    }

    /** Inferno-only: the map moved by the drag under way (OnCellGraphicRollOver). */
    private ioDragMoved: boolean;
    /** Inferno-only: the places with something moving (TickFast), and whether to list them again. */
    private ioAnim: MapRoom3CellGraphic[];
    private ioAnimDirty: boolean;

    /** Inferno-only: the cells laid out, left, top, right, bottom (UpdateMap). */
    private ioLay: int[];

    /** Inferno-only: the strongholds' lights (MapRoom3CellGraphic.DrawBuffedEffect). */
    public ioBuffLayer: Sprite;

    /** Inferno-only (17 December): the large lava pools (IoMr3Lava). */
    public ioLavaLayer: Sprite;
    public ioReliefLayer: Shape;
    private ioReachOff: boolean;
    private ioLavaArt: boolean;

    /** (22 December) Where a long flight under way ends (the canvas's x and y): NavigateToIndex, ioDrawLava. */
    private ioFlight: number[];

    /** The pools drawn near the view (UpdateMap): the part of the map in sight, in its own pixels. */
    private ioDrawLava(): void {
        if (!this.ioLavaLayer || !this.m_ScrollingCanvas) {
            return;
        }
        // (drawn again once the lava's picture has come: drawn plain orange until then)
        let art: boolean = MapRoom3AssetCache.instance.GetAsset(IoMr3Lava.TEX) != null;
        if (art != this.ioLavaArt) {
            this.ioLavaArt = art;
            IoMr3Lava.clear(this.ioLavaLayer);
        }
        let s: number = this.m_ScrollingCanvas.scaleX;
        let v: Rectangle = new Rectangle((GLOBAL.StageX - this.m_ScrollingCanvas.x) / s, (GLOBAL.StageY - this.m_ScrollingCanvas.y) / s, GLOBAL.StageWidth / s, GLOBAL.StageHeight / s);
        // (22 December: in a long flight, the lava of where it goes: IoMr3Lava.arrive)
        let ioTo: number[] = this.m_CenterPointForLoadingLocked ? this.ioFlight : null;
        if (ioTo && Math.hypot(ioTo[0] - this.m_ScrollingCanvas.x, ioTo[1] - this.m_ScrollingCanvas.y) > 1500 * s) {
            IoMr3Lava.arrive(this.ioLavaLayer, new Rectangle((GLOBAL.StageX - ioTo[0]) / s, (GLOBAL.StageY - ioTo[1]) / s, v.width, v.height));
        } else {
            IoMr3Lava.update(this.ioLavaLayer, v);
        }
        if (this.ioReliefLayer) {
            let g: Graphics = this.ioReliefLayer.graphics;
            g.clear();
            IoMr3Relief.fill(g, v.x - 60, v.y - 60, v.width + 120, v.height + 120);
        }
    }

    /** Inferno-only (17 December): the filters changed (IoMr3Filters): the places, the reach and the maps drawn again. */
    public ioFiltersChanged(): void {
        if (this.ioCleared) {
            return;
        }
        this.ioLastRefresh = 0;
        this.Refresh();
        this.ioDrawReach();
        if (this.ioLod) {
            this.ioLod.redraw();
        }
        if (MapRoom3.mapRoom3WindowHUD && MapRoom3.mapRoom3WindowHUD.ioMinimap) {
            (MapRoom3.mapRoom3WindowHUD.ioMinimap as any).drawMarks();
        }
    }

    /** Inferno-only: the minimap's data came with the pools as they were: drawn if none are yet (the first opening). */
    public ioLavaMaybe(): void {
        if (this.ioLavaLayer && !((this.ioLavaLayer as any).ioTiles && (this.ioLavaLayer as any).ioTiles.size)) {
            (this.ioLavaLayer as any).ioSpan = null;
            this.ioDrawLava();
        }
    }

    /** The pools' cells came (or changed): drawn anew. */
    public ioLavaChanged(): void {
        if (this.ioLavaLayer) {
            // (18 December, night: drawn at the next frame (TickFast), not in the same one as the pools' data was read:
            // the two together stopped the map for half a second on a slowed machine, just after it opened)
            this.ioLavaRedo = true;
        }
    }

    private ioLavaRedo: boolean;

    /** Inferno-only (17 December): one's own places' reach, its hexes filled and one outline round them (IoMr3Reach.drawHex). */
    private ioReachFill: Shape = null;
    private ioReachEdge: Shape = null;

    private ioDrawReach(): void {
        if (!this.m_MapData || !this.m_RangeLayer || !this.m_RangeGlowLayer) {
            return;
        }
        // (17 December, admintester's #122, "the outline for my range isnt showing after closing and reopening mr3": the
        // map opened again is a new window with new shapes, and drawHex remembered drawing the same reach for the last
        // one: drawn anew for new shapes)
        let fresh: boolean = false;
        if (this.ioReachFill == null) {
            this.ioReachFill = new Shape();
            this.ioReachEdge = new Shape();
            fresh = true;
        }
        if (this.ioReachFill.parent != this.m_RangeLayer) {
            this.m_RangeLayer.addChildAt(this.ioReachFill, 0);
        }
        if (this.ioReachEdge.parent != this.m_RangeGlowLayer) {
            this.m_RangeGlowLayer.addChildAt(this.ioReachEdge, 0);
        }
        // (as thick on screen at every zoom, as the edges were)
        // (17 December: the filters' "My reach" off: none)
        if (!IoMr3Filters.reach) {
            this.ioReachFill.graphics.clear();
            this.ioReachEdge.graphics.clear();
            this.ioReachOff = true;
            return;
        }
        if (this.ioReachOff) {
            this.ioReachOff = false;
            fresh = true;
        }
        let s: number = Math.max(0.25, this.ioDrawScale);
        let width: number = Math.round((3 / s) * 4) / 4;
        // (17 December: the map wraps round: drawn on each copy of the map the view reaches into)
        let copies: any[] = [];
        if (this.m_CenterPoint) {
            let mw: int = this.m_MapData.mapWidth | 0;
            let mh: int = this.m_MapData.mapHeight | 0;
            let bw: int = (this.GetBufferWidth() * 0.5 + 2) | 0;
            let bh: int = (this.GetBufferHeight() * 0.5 + 2) | 0;
            for (let ky: int = Math.floor((this.m_CenterPoint.y - bh) / mh) | 0; ky <= Math.floor((this.m_CenterPoint.y + bh) / mh); ky++) {
                for (let kx: int = Math.floor((this.m_CenterPoint.x - bw) / mw) | 0; kx <= Math.floor((this.m_CenterPoint.x + bw) / mw); kx++) {
                    copies.push([kx, ky]);
                }
            }
        }
        IoMr3Reach.drawHex(this.ioReachFill.graphics, this.ioReachEdge.graphics, this.m_MapData.playerOwnedCells, this.m_MapData.mapWidth | 0, this.m_MapData.mapHeight | 0, width, fresh, copies);
    }

    /** Inferno-only: the fires under the places (ground, props) and over them (wrecked places): MapRoom3CellGraphic.ioAddFire. */
    public ioFireLayer: Sprite;
    public ioFireTopLayer: Sprite;

    /** Inferno-only: the cells a block of the map holds, across and down (ioChunk). */
    public static readonly IO_CHUNK: int = 6;

    /** Inferno-only, test switches: the blocks kept as pictures; the layout by whole blocks. */
    public static ioChunkCache: boolean = true;
    public static ioChunkAlign: boolean = true;

    /**
     * Inferno-only (16 December night, the user's "dragging around on MR3 is slow and drops fps a lot"): the block of a
     * layer (the ground's patches, the places' glows, the places, their names) that holds what is drawn at x, y (the
     * map's own coordinates), made when first wanted. Each block is drawn once and kept as one picture (cacheAsBitmap),
     * moved with the map while it's dragged; it's drawn again only when something in it changes. x, y are the place's
     * own (each part of a place goes in its place's block). The places' layout goes by whole blocks (UpdateMap), so a
     * block comes and goes whole as the map moves. Blocks are kept in rows, top
     * to bottom, so a place lower down is drawn over the one above, as one layer had them.
     */
    public ioChunk(layer: Sprite, x: number, y: number): Sprite {
        let cx: int = Math.floor(x / (MapRoom3CellGraphic.HEX_WIDTH * MapRoom3Window.IO_CHUNK)) | 0;
        let cy: int = Math.floor(y / (MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * MapRoom3Window.IO_CHUNK)) | 0;
        let key: int = (cy + 4096) * 8192 + (cx + 4096);
        let m: any = (layer as any).ioChunks;
        if (m == null) {
            m = (layer as any).ioChunks = new Map();
        }
        let c: Sprite = m.get(key);
        if (c == null) {
            c = new Sprite();
            c.mouseEnabled = false;
            c.mouseChildren = layer == this.m_TileLayer;
            c.cacheAsBitmap = MapRoom3Window.ioChunkCache;
            // (its picture stretched while a zoom is on its way, made again sharp when it stops: core.ts)
            (c as any).$ioLooseScale = true;
            (c as any).ioKey = key;
            // (18 December, night, "improving MR3 performance": the box its places' hexes lie in (its own coordinates,
            // a little round), so the pointer's search skips a block it isn't over (core.ts pickLocal): each move of
            // the pointer went through every place on the screen)
            if (layer == this.m_TileLayer) {
                let bw: number = MapRoom3CellGraphic.HEX_WIDTH * MapRoom3Window.IO_CHUNK;
                let bh: number = MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * MapRoom3Window.IO_CHUNK;
                (c as any).$ioPickBox = [cx * bw - 8, cy * bh - 8, (cx + 1) * bw + MapRoom3CellGraphic.HEX_WIDTH + 8, (cy + 1) * bh + MapRoom3CellGraphic.HEX_HEIGHT + 8];
            }
            let lo: int = 0;
            let hi: int = layer.numChildren;
            while (lo < hi) {
                let mid: int = ((lo + hi) * 0.5) | 0;
                if ((layer.getChildAt(mid) as any).ioKey < key) {
                    lo = (mid + 1) | 0;
                } else {
                    hi = mid;
                }
            }
            layer.addChildAt(c, lo);
            m.set(key, c);
        }
        return c;
    }

    /** Inferno-only: blocks left empty taken away (UpdateMap). */
    private ioSweepChunks(layer: Sprite): void {
        let m: any = layer ? (layer as any).ioChunks : null;
        if (m == null) {
            return;
        }
        for (let [key, c] of [...m]) {
            if ((c as Sprite).numChildren == 0) {
                layer.removeChild(c);
                m.delete(key);
            }
        }
    }

    public get infoLayer(): Sprite {
        return this.m_InfoLayer;
    }

    public get centerPoint(): Point {
        return this.m_CenterPoint;
    }

    public get centerPointForLoading(): Point {
        return this.m_CenterPointForLoading;
    }

    public get mouseoverInfo(): MapRoom3CellMouseover {
        return this.m_MouseoverInfo;
    }

    public Init(param1: Point): void {
        if (param1 != null) {
            this.m_CenterPoint.x = param1.x;
            this.m_CenterPoint.y = param1.y;
            // (Inferno-only, 17 December: opened again where it was, on the map itself, not a copy far round)
            if (GLOBAL.INFERNO_ONLY) {
                this.m_CenterPoint.x = IoMr3Wrap.x(param1.x);
                this.m_CenterPoint.y = IoMr3Wrap.y(param1.y);
            }
        }
        this.CenterOn(this.m_CenterPoint);
    }

    public TickFast(): void {
        if (GLOBAL.INFERNO_ONLY) {
            IoMr3Art.tick();
            if (this.ioLavaRedo && this.ioLavaLayer) {
                this.ioLavaRedo = false;
                IoMr3Lava.clear(this.ioLavaLayer);
                this.ioDrawLava();
            }
            this.ioDrawReach();
            // (17 December, late: the lava's tiles still to make, a few a frame: IoMr3Lava.update)
            if (IoMr3Lava.pending(this.ioLavaLayer) && !this.ioLod) {
                this.ioDrawLava();
            } else if (this.ioLavaLayer && !this.ioLod && !this.m_Dragging && !this.ioZooming && !this.m_CenterPointForLoadingLocked && (MapRoom3CellGraphic.ioBuffTick & 7) == 0 && this.m_ScrollingCanvas && this.ioLavaArt) {
                // (18 December, night: the map standing still, the lava's tiles a little further out made beforehand,
                // one every 8 frames, so a drag finds them made: IoMr3Lava.update's `ahead`)
                let s: number = this.m_ScrollingCanvas.scaleX;
                IoMr3Lava.update(this.ioLavaLayer, new Rectangle((GLOBAL.StageX - this.m_ScrollingCanvas.x) / s, (GLOBAL.StageY - this.m_ScrollingCanvas.y) / s, GLOBAL.StageWidth / s, GLOBAL.StageHeight / s), GLOBAL.ioOnPhone ? 300 : 450);
            }
        }
        MapRoom3CellGraphic.ioBuffTick = (MapRoom3CellGraphic.ioBuffTick + 1) | 0;
        // (18 December, night: the places take the pointer again if a drag ended where the map didn't hear it: OnMouseUp)
        if (GLOBAL.INFERNO_ONLY && !this.m_Dragging && this.m_TileLayer && !this.m_TileLayer.mouseChildren) {
            this.m_TileLayer.mouseChildren = true;
        }
        let _loc1_: uint = this.m_TileBuffer.length >>> 0;
        let _loc2_: uint = 0;
        // (Inferno-only, 17 December, late, "find any other mr3 performance gains": only the places with something moving
        // (a fire, a light, a stronghold's glow), not all 600 cells round the view every frame)
        // (18 December, night: the moving ones listed when the places change (UpdateMap, or every 40 frames), not looked
        // for among all of them every frame)
        if (GLOBAL.INFERNO_ONLY) {
            if (this.ioAnim == null || this.ioAnimDirty || (MapRoom3CellGraphic.ioBuffTick % 40) == 0) {
                this.ioAnimDirty = false;
                this.ioAnim = [];
                for (let ioC of this.m_TileBuffer) {
                    if ((ioC as any).ioFire != null || (ioC as any).ioBuff != null || (ioC as any).m_BuffEffect != null) {
                        this.ioAnim.push(ioC);
                    }
                }
            }
            // (the low-detail map over it all: nothing of the places shows)
            if (!this.ioLod) {
                for (let ioC of this.ioAnim) {
                    ioC.TickFast();
                }
            }
            _loc2_ = _loc1_;
        }
        while (_loc2_ < _loc1_) {
            as3.vget(this.m_TileBuffer, _loc2_).TickFast();
            _loc2_++;
        }
        this.KeyScroll();
    }

    private AdjustCenterPoint(): void {
        // (Inferno-only, 16 December: worked out at the map's zoom before it is rounded to a cell. The original rounds at
        // full size and then divides by the zoom, which zoomed out put the centre a row or a column off, so a jump or a
        // bookmark landed a row off the middle)
        if (GLOBAL.INFERNO_ONLY) {
            let s: number = this.m_ScrollingCanvas.scaleX;
            this.m_CenterPoint.y = Math.floor(-(this.m_ScrollingCanvas.y - (GLOBAL.StageY + GLOBAL.StageHeight * 0.5) + MapRoom3CellGraphic.HEX_HEIGHT * s * 0.5) / (MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * s) + 0.5);
            this.m_CenterPoint.x = Math.floor(-(this.m_ScrollingCanvas.x - (GLOBAL.StageX + GLOBAL.StageWidth * 0.5) + MapRoom3CellGraphic.HEX_WIDTH * s * 0.5 + (this.m_CenterPoint.y % 2 != 0 ? MapRoom3CellGraphic.HEX_WIDTH * s * 0.5 : 0)) / (MapRoom3CellGraphic.HEX_WIDTH * s) + 0.5);
            if (!this.m_CenterPointForLoadingLocked) {
                this.m_CenterPointForLoading.x = this.m_CenterPoint.x;
                this.m_CenterPointForLoading.y = this.m_CenterPoint.y;
            }
            return;
        }
        this.m_CenterPoint.x = (-(this.m_ScrollingCanvas.x - (GLOBAL.StageX + GLOBAL.StageWidth * 0.5) + (!(!(this.m_CenterPoint.y % 2)) ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0)) / MapRoom3CellGraphic.HEX_WIDTH) | 0;
        this.m_CenterPoint.y = (-(this.m_ScrollingCanvas.y - (GLOBAL.StageY + GLOBAL.StageHeight * 0.5)) / MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP) | 0;
        this.m_CenterPoint.x /= this.m_ScrollingCanvas.scaleX;
        this.m_CenterPoint.y /= this.m_ScrollingCanvas.scaleY;
        if (!this.m_CenterPointForLoadingLocked) {
            this.m_CenterPointForLoading.x = this.m_CenterPoint.x;
            this.m_CenterPointForLoading.y = this.m_CenterPoint.y;
        }
    }

    private OnDragTimerComplete(param1: TimerEvent): void {
        this.m_StartDragPoint = this.m_TempStartDragPoint.clone();
    }

    private OnMouseDown(param1: MouseEvent): void {
        this.ioStoppedFlight = false;
        // (Inferno-only, 17 December: a press on the map closes the filters' panel, as Map Room 2's)
        if (GLOBAL.INFERNO_ONLY && MapRoom3.mapRoom3WindowHUD && MapRoom3.mapRoom3WindowHUD.ioFilters) {
            MapRoom3.mapRoom3WindowHUD.ioFilters.ioStageDown(param1.target as any);
        }
        // (Inferno-only: a drag stops a move under way where it is; it fought the move's tween, which snapped it back)
        if (GLOBAL.INFERNO_ONLY && this.m_CenterPointForLoadingLocked) {
            // (and the click it makes opens nothing: loop 3, it opened whatever place had flown under the pointer)
            this.ioStoppedFlight = true;
            TweenLite.killTweensOf(this.m_ScrollingCanvas, false);
            this.m_CenterPointForLoadingLocked = false;
            this.ioPendingCard = null;
            this.UpdateMap(true);
        }
        this.m_StartDragPoint = null;
        this.m_TempStartDragPoint = new Point(param1.stageX, param1.stageY);
        this.m_DragTimer.start();
        this.m_Dragging = true;
        this.ioDragMoved = false;
    }

    private OnMouseUp(param1: MouseEvent): void {
        let ioDragged: boolean = this.m_Dragging && this.ioDragMoved;
        this.m_KeyScrollVelocity = MapRoom3Window.KEY_SCROLL_START_VELOCITY;
        this.m_Dragging = false;
        this.ioDragMoved = false;
        if (this.m_TileLayer && !this.m_TileLayer.mouseChildren) {
            this.m_TileLayer.mouseChildren = true;
        }
        this.m_DragTimer.stop();
        this.m_StopDragPoint = new Point(param1.stageX, param1.stageY);
        if (this.m_StartDragPoint != null) {
            this.x = Math.round(this.x);
            this.y = Math.round(this.y);
        }
        // (Inferno-only, 17 December night, the bug hunt: a drag moves the place under the pointer with it, so the pointer
        // never left it and it never lit up again (the drag put its light out): only once the pointer had gone off it and
        // back. With a mouse (not a finger: a card after every swipe) the place under the pointer lights up at the end)
        if (GLOBAL.INFERNO_ONLY && ioDragged && !IoPinchZoom.touched) {
            this.ioHoverAt(param1.stageX, param1.stageY);
        }
    }

    /**
     * Inferno-only: the place under a stage point lit up, as the pointer coming onto it does (OnCellGraphicRollOver): the
     * game's own pick (what the pointer would be over: not a place under the HUD, the chat or a window).
     */
    private ioHoverAt(stageX: number, stageY: number): void {
        if (this.ioCleared || this.ioLod || this.m_CenterPointForLoadingLocked || !this.stage || this.m_SelectedCellGraphic != null) {
            return;
        }
        let o: any = pickAt(this.stage, stageX, stageY).target;
        while (o != null && !(o instanceof MapRoom3CellGraphic)) {
            o = o.parent;
        }
        let t: MapRoom3CellGraphic = o;
        if (t == null || t.cell == null || t == this.m_MousedoverCellGraphic || this.m_TileBuffer.indexOf(t) < 0) {
            return;
        }
        this.SetMousedoverCellGraphic(t);
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.DisplayCoordinatesOfCell(t.cell);
        }
    }

    private OnMouseClicked(param1: MouseEvent): void {
        let _loc2_: number = 0;
        let _loc3_: number = 0;
        if (this.m_StartDragPoint != null) {
            _loc2_ = Math.abs(this.m_StopDragPoint.x - this.m_StartDragPoint.x);
            _loc3_ = Math.abs(this.m_StopDragPoint.y - this.m_StartDragPoint.y);
        }
        // (Inferno-only, 16 December: a press that moves a few pixels (a finger, a hand) is still a click: the original
        // took any move over 1 pixel in a press over 0.1 s for a drag, so a place often didn't open on a phone)
        let ioSlack: number = GLOBAL.INFERNO_ONLY ? 6 : 1;
        if (_loc2_ > ioSlack || _loc3_ > ioSlack || this.ioStoppedFlight) {
            this.ioStoppedFlight = false;
            param1.stopImmediatePropagation();
        }
    }

    private OnMouseMoved(param1: MouseEvent): void {
        if (this.m_Dragging == false) {
            return;
        }
        if (param1.buttonDown == false) {
            this.OnMouseUp(param1);
            return;
        }
        if (!MapRoom3Tutorial.instance.allowScrolling) {
            return;
        }
        let _loc2_: int = (param1.stageX - this.m_TempStartDragPoint.x) | 0;
        let _loc3_: int = (param1.stageY - this.m_TempStartDragPoint.y) | 0;
        if (_loc2_ == 0 && _loc3_ == 0) {
            return;
        }
        this.SetMousedoverCellGraphic(null);
        this.SetSelectedCellGraphic(null);
        // (18 December, night, "improving MR3 performance": while the map is dragged, the pointer isn't looked for among
        // the places (each move went down through hundreds of them for a place it never lights up); back at its end)
        if (GLOBAL.INFERNO_ONLY && !this.ioDragMoved && this.m_TileLayer) {
            this.m_TileLayer.mouseChildren = false;
        }
        this.ioDragMoved = true;
        this.m_ScrollingCanvas.x = this.AdjustHorizontalBounds((this.m_ScrollingCanvas.x + _loc2_) | 0);
        this.m_ScrollingCanvas.y = this.AdjustVerticalBounds((this.m_ScrollingCanvas.y + _loc3_) | 0);
        this.m_TempStartDragPoint.x += _loc2_;
        this.m_TempStartDragPoint.y += _loc3_;
        this.UpdateMap();
        this.m_CenterPointForLoadingLocked = false;
    }

    private KeyScroll(): void {
        let _loc1_: number = NaN;
        let _loc2_: number = NaN;
        if (this.m_Dragging) {
            return;
        }
        if (ArrowKeyState.ArrowKeyPressed) {
            _loc1_ = this.m_KeyScrollVelocity * ArrowKeyState.xDir;
            _loc2_ = this.m_KeyScrollVelocity * ArrowKeyState.yDir;
            if (this.m_KeyScrollVelocity < MapRoom3Window.KEY_SCROLL_MAX_VELOCITY) {
                this.m_KeyScrollVelocity += MapRoom3Window.KEY_SCROLL_ACCELERATION;
            } else {
                this.m_KeyScrollVelocity = MapRoom3Window.KEY_SCROLL_MAX_VELOCITY;
            }
            // (Inferno-only, 19 December, the pre-launch list's #24: zoomed out, the far view moves, as Map Room 2's world
            // map does; the hidden near map under it moved and loaded cells for nothing)
            if (GLOBAL.INFERNO_ONLY && this.ioLod) {
                this.ioLod.panBy(_loc1_, _loc2_);
                return;
            }
            this.SetMousedoverCellGraphic(null);
            this.SetSelectedCellGraphic(null);
            this.m_ScrollingCanvas.x = this.AdjustHorizontalBounds((this.m_ScrollingCanvas.x + _loc1_) | 0);
            this.m_ScrollingCanvas.y = this.AdjustVerticalBounds((this.m_ScrollingCanvas.y + _loc2_) | 0);
            this.UpdateMap();
        } else {
            this.m_KeyScrollVelocity = MapRoom3Window.KEY_SCROLL_START_VELOCITY;
        }
    }

    public Clear(): void {
        let _loc1_: MapRoom3CellGraphic = null;
        if (this.ioLod) {
            this.ioLod.Clear();
            this.ioLod = null;
        }
        // (Inferno-only: no arrow left held for the next time it opens)
        ArrowKeyState.Reset();
        this.ioCleared = true;
        this.ioZooming = false;
        this.removeEventListener(MouseEvent.MOUSE_WHEEL, as3.bind(this, this.ioOnWheel));
        TweenLite.killTweensOf(this.m_ScrollingCanvas, true);
        this.m_CenterPointForLoadingLocked = false;
        this.removeEventListener(MouseEvent.MOUSE_DOWN, as3.bind(this, this.OnMouseDown));
        this.removeEventListener(MouseEvent.MOUSE_UP, as3.bind(this, this.OnMouseUp));
        this.removeEventListener(MouseEvent.MOUSE_MOVE, as3.bind(this, this.OnMouseMoved));
        this.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnMouseClicked), true);
        this.m_DragTimer.removeEventListener(TimerEvent.TIMER_COMPLETE, as3.bind(this, this.OnDragTimerComplete));
        this.m_DragTimer = null;
        this.m_CenterPoint = null;
        this.m_CenterPointForLoading = null;
        this.m_TempStartDragPoint = null;
        this.m_StartDragPoint = null;
        this.m_StopDragPoint = null;
        this.m_MousedoverCellGraphic = null;
        this.m_SelectedCellGraphic = null;
        this.m_MouseoverInfo.Clear();
        this.removeChild(this.m_MouseoverInfo);
        this.m_MouseoverInfo = null;
        for (_loc1_ of (this.m_TileBuffer ?? [])) {
            _loc1_.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnCellGraphicClicked));
            _loc1_.removeEventListener(MouseEvent.ROLL_OVER, as3.bind(this, this.OnCellGraphicRollOver));
            _loc1_.removeEventListener(MouseEvent.ROLL_OUT, as3.bind(this, this.OnCellGraphicRollOut));
            _loc1_.Clear();
            if (_loc1_.parent) {
                _loc1_.parent.removeChild(_loc1_);
            }
            _loc1_ = null;
        }
        as3.vsetLength(this.m_TileBuffer, 0);
        this.m_TileLookup.length = 0;
        this.m_ScrollingCanvas.removeChild(this.m_InfoLayer);
        this.m_ScrollingCanvas.removeChild(this.m_TileLayer);
        for (let fl of [this.ioFireLayer, this.ioFireTopLayer]) {
            if (fl && fl.parent) {
                fl.parent.removeChild(fl);
            }
        }
        this.ioFireLayer = null;
        if (this.ioLavaLayer) {
            // (18 December, night: its tiles kept for the next opening, if drawn with the lava's picture)
            if (this.ioLavaArt) {
                IoMr3Lava.park(this.ioLavaLayer);
            } else {
                IoMr3Lava.clear(this.ioLavaLayer);
            }
            this.ioLavaLayer = null;
        }
        this.ioFireTopLayer = null;
        if (this.ioBuffLayer) {
            this.m_ScrollingCanvas.removeChild(this.ioBuffLayer);
            this.ioBuffLayer = null;
        }
        this.m_ScrollingCanvas.removeChild(this.m_CellOverlayLayer);
        this.m_ScrollingCanvas.removeChild(this.m_MouseoverRangeGlowLayer);
        this.m_ScrollingCanvas.removeChild(this.m_MouseoverRangeLayer);
        this.m_ScrollingCanvas.removeChild(this.m_MouseoverRangeAlphaLayer);
        this.m_ScrollingCanvas.removeChild(this.m_RangeGlowLayer);
        this.m_ScrollingCanvas.removeChild(this.m_RangeLayer);
        this.m_ScrollingCanvas.removeChild(this.m_RangeAlphaLayer);
        this.m_ScrollingCanvas.removeChild(this.m_BaseLayer);
        this.removeChild(this.m_ScrollingCanvas);
        this.m_BackgroundImage = null;
        this.m_ScrollingCanvas = null;
        this.m_BaseLayer = null;
        this.m_MouseoverRangeAlphaLayer = null;
        this.m_MouseoverRangeLayer = null;
        this.m_MouseoverRangeGlowLayer = null;
        this.m_RangeAlphaLayer = null;
        this.m_RangeLayer = null;
        this.m_RangeGlowLayer = null;
        this.m_CellOverlayLayer = null;
        this.m_TileLayer = null;
        this.m_InfoLayer = null;
        this.m_MapData = null;
    }

    public NavigateToCell(param1: MapRoom3Cell): void {
        if (param1 == null) {
            return;
        }
        // (Inferno-only: a place to come Back to)
        if (!MapRoom3Tutorial.instance.isStarted) {
            this.ioRemember();
        }
        let _loc2_: Point = new Point(param1.cellX, param1.cellY);
        this.NavigateToIndex(_loc2_);
    }

    /** Inferno-only: the map goes to a place and opens its card (the Targets list's Go). */
    public ioShowCell(cell: MapRoom3Cell): void {
        if (this.ioCleared || !cell) {
            return;
        }
        this.NavigateToCell(cell);
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.DisplayCoordinatesOfCell(cell);
        }
        // (the move takes a second: the card opens at its end, OnNavigationComplete)
        this.ioPendingCard = cell;
    }

    /** Inferno-only: the card of the place a move went to (ioShowCell), once there. */
    private ioOpenPendingCard(): void {
        let cell: MapRoom3Cell = this.ioPendingCard;
        this.ioPendingCard = null;
        if (!cell || this.ioCleared || !this.m_TileLookup) {
            return;
        }
        let id: int = (cell.cellY * this.m_MapData.mapWidth + cell.cellX) | 0;
        let gfx: MapRoom3CellGraphic = as3.as(this.m_TileLookup[id], MapRoom3CellGraphic);
        if (gfx) {
            this.SetSelectedCellGraphic(gfx);
        }
    }

    /** Inferno-only (16 December, the critics'): zoomed out, the ground's patches (ember, bone, obsidian) fade, so the
     * places stand out from them. */
    private ioFadeGround(): void {
        if (!GLOBAL.INFERNO_ONLY || !this.m_BaseLayer) {
            return;
        }
        let s: number = this.m_ScrollingCanvas.scaleX;
        this.m_BaseLayer.alpha = s <= 0.3 ? 0.3 : (s <= 0.4 ? 0.4 : (s <= 0.5 ? 0.6 : 1));
    }

    /** Inferno-only: the map's zoom now. */
    public get ioScale(): number {
        return this.m_ScrollingCanvas ? this.m_ScrollingCanvas.scaleX : 1;
    }

    /**
     * Inferno-only (17 December): the zoom the places are drawn for: while a zoom is on its way, the one it's going to.
     * The places coming into view on the way are drawn once, for where it ends, not for a step of it and then all of
     * them again at its end (their plates' sizes, the names or level discs, the pictures' size go by the zoom).
     */
    public get ioDrawScale(): number {
        return this.ioZooming && this.ioZoomTarget > 0 ? this.ioZoomTarget : this.ioScale;
    }

    /** Inferno-only (17 December night): a place made one on the map ("999,999" typed into Find is its far corner). */
    public ioClamp(at: Point): Point {
        if (!this.m_MapData) {
            return at;
        }
        return new Point(Math.max(0, Math.min(this.m_MapData.mapWidth - 1, at.x | 0)), Math.max(0, Math.min(this.m_MapData.mapHeight - 1, at.y | 0)));
    }

    /**
     * Inferno-only (17 December, the user's "make the side wrap"): a place (any x, y: wrapped onto the map) as its copy
     * nearest the middle of the view, where the map is laid out now: going there is the short way round.
     */
    public ioNearest(at: Point): Point {
        let x: int = IoMr3Wrap.x(at.x);
        let y: int = IoMr3Wrap.y(at.y);
        let c: Point = this.m_CenterPoint;
        if (!c) {
            return new Point(x, y);
        }
        return new Point(IoMr3Wrap.nearX(x, c.x) | 0, IoMr3Wrap.nearY(y, c.y) | 0);
    }

    /**
     * Inferno-only (18 December, admintester's #181 and #182, "the minimap isnt showing my position as i click and drag on
     * the big map", "only works to show my position in high lod"): the part of the map in view, in cells, [left, top,
     * width, height], from where the map is drawn this frame: the centre cell (m_CenterPoint) isn't worked out again while
     * the map is dragged (the night's speed-up), and zoomed out (ioLod) the map isn't the canvas at all.
     */
    public ioViewOnMap(): number[] {
        if (this.ioCleared) {
            return null;
        }
        if (this.ioLod) {
            return this.ioLod.ioView;
        }
        if (!this.m_ScrollingCanvas) {
            return null;
        }
        let s: number = this.m_ScrollingCanvas.scaleX;
        if (!(s > 0)) {
            return null;
        }
        let cw: number = GLOBAL.StageWidth / (MapRoom3CellGraphic.HEX_WIDTH * s);
        let ch: number = GLOBAL.StageHeight / (MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * s);
        let cx: number = (GLOBAL.StageX + GLOBAL.StageWidth * 0.5 - this.m_ScrollingCanvas.x) / (MapRoom3CellGraphic.HEX_WIDTH * s) - 0.5;
        let cy: number = (GLOBAL.StageY + GLOBAL.StageHeight * 0.5 - this.m_ScrollingCanvas.y - MapRoom3CellGraphic.HEX_HEIGHT * s * 0.5) / (MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * s);
        return [cx - cw * 0.5, cy - ch * 0.5, cw, ch];
    }

    /** Inferno-only: the middle of the view on the map (wrapped onto it, 0 .. its size). */
    public get ioCenterOnMap(): Point {
        return this.m_CenterPoint ? new Point(IoMr3Wrap.x(this.m_CenterPoint.x), IoMr3Wrap.y(this.m_CenterPoint.y)) : null;
    }

    /** Inferno-only (18 December, admintester's #180): into a yard of the player's once its cell has loaded (10 s at most). */
    public ioEnterWhenLoaded(at: Point): void {
        let until: number = Date.now() + 10000;
        let tryEnter = (): void => {
            if (this.ioCleared || this.m_MapData == null) {
                return;
            }
            let cell: MapRoom3Cell = this.m_MapData.GetMapRoom3Cell(at.x | 0, at.y | 0);
            if (cell && cell.isDataLoaded) {
                // (21 December: whoever the map last knew it was: LoadForBuild asks the server: MapRoom3.ShowDelayed)
                cell.LoadForBuild();
                return;
            }
            if (Date.now() < until) {
                setTimeout(tryEnter, 250);
            }
        };
        setTimeout(tryEnter, 250);
    }

    /** Inferno-only: the map moved to a place from the minimap (`final`: the drag is over, a place to go Back from). */
    public ioGoTo(at: Point, final: boolean): void {
        if (this.ioCleared || !at) {
            return;
        }
        // (17 December: the map wraps round: the place's copy nearest the view)
        at = this.ioNearest(at);
        if (final) {
            this.ioRemember();
        }
        this.NavigateToIndex(new Point(at.x | 0, at.y | 0));
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.DisplayCoordinatesOfCell(this.m_MapData.GetMapRoom3Cell(at.x | 0, at.y | 0));
        }
    }

    /** Inferno-only: the map put straight at a place, no flight (the minimap's drag: a flight per pointer move chased it). */
    /** `where`: the stage point the cell goes under (the middle of the view without). */
    public ioJumpTo(at: Point, where: Point = null): void {
        if (this.ioCleared || !at || !this.m_ScrollingCanvas) {
            return;
        }
        at = this.ioNearest(at);
        if (this.ioLod) {
            this.ioCloseLod();
            this.ioZoomTo(MapRoom3Window.IO_ZOOMS[1], NaN, NaN, 0);
        }
        TweenLite.killTweensOf(this.m_ScrollingCanvas, true);
        this.m_CenterPointForLoadingLocked = false;
        this.ioPendingCard = null;
        this.SetMousedoverCellGraphic(null);
        this.SetSelectedCellGraphic(null);
        let s: number = this.m_ScrollingCanvas.scaleX;
        let wx: number = where ? where.x : GLOBAL.StageX + GLOBAL.StageWidth * 0.5;
        let wy: number = where ? where.y : GLOBAL.StageY + GLOBAL.StageHeight * 0.5;
        this.m_ScrollingCanvas.x = this.AdjustHorizontalBounds((-(at.x * MapRoom3CellGraphic.HEX_WIDTH + (at.y % 2 != 0 ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0) + MapRoom3CellGraphic.HEX_WIDTH * 0.5) * s + wx) | 0);
        this.m_ScrollingCanvas.y = this.AdjustVerticalBounds((-(at.y * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP + MapRoom3CellGraphic.HEX_HEIGHT * 0.5) * s + wy) | 0);
        this.UpdateMap();
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.DisplayCoordinatesOfCell(this.m_MapData.GetMapRoom3Cell(at.x, at.y));
        }
        // (#35: the place jumped to ringed, unless it is the minimap being dragged)
        if (where) {
            this.ioMarkSpot(at);
        }
    }

    // ---- Inferno-only (16 December): Back, as Map Room 2's (QoL #77, IoMapHistory): where the map was before each jump

    /** The places before the jumps (Home, Jump, a bookmark, the minimap), newest last; up to 20. */
    public static ioBack: any[] = [];

    /** Inferno-only (as Map Room 2's Recent, QoL #77): the last 5 places whose card was opened, newest first. */
    public static ioRecent: any[] = [];

    public static ioNoteRecent(cell: MapRoom3Cell): void {
        if (!cell) {
            return;
        }
        let r: any[] = MapRoom3Window.ioRecent.filter((e: any): boolean => e.x != cell.cellX || e.y != cell.cellY);
        r.unshift({ "x": cell.cellX, "y": cell.cellY, "n": cell.name || "", "l": cell.baseLevel, "c": MapRoom3CellGraphic.ioPlateEdge(cell) });
        MapRoom3Window.ioRecent = r.slice(0, 10);
    }

    /** Notes where the map is now, before a jump takes it somewhere else. */
    public ioRemember(): void {
        // (a move under way: where it started is already noted, and the middle now is somewhere on the way)
        if (!GLOBAL.INFERNO_ONLY || !this.m_CenterPoint || this.m_CenterPointForLoadingLocked) {
            return;
        }
        let here: any[] = [IoMr3Wrap.x(this.m_CenterPoint.x), IoMr3Wrap.y(this.m_CenterPoint.y)];
        let last: any[] = MapRoom3Window.ioBack.length ? MapRoom3Window.ioBack[MapRoom3Window.ioBack.length - 1] : null;
        if (last && Math.abs(last[0] - here[0]) + Math.abs(last[1] - here[1]) < 2) {
            return;
        }
        MapRoom3Window.ioBack.push(here);
        if (MapRoom3Window.ioBack.length > 20) {
            MapRoom3Window.ioBack.shift();
        }
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.ioBackButton();
        }
    }

    /** Back: the map goes to where it was before the last jump. */
    public ioGoBack(): boolean {
        let to: any[] = MapRoom3Window.ioBack.pop();
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.ioBackButton();
        }
        if (!to || this.ioCleared) {
            return false;
        }
        this.NavigateToIndex(new Point(to[0], to[1]));
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.DisplayCoordinatesOfCell(this.m_MapData.GetMapRoom3Cell(to[0], to[1]));
        }
        return true;
    }

    public NavigateToIndex(param1: Point): void {
        // (Inferno-only, 16 December: a move under way is finished first, then this one locks the loading: the other way
        // round, the finished move's end unlocked it again, and the cells followed the animation, not where it goes)
        if (GLOBAL.INFERNO_ONLY) {
            // (16 December: from the low-detail map, to the map, a step out of close)
            if (this.ioLod) {
                this.ioCloseLod();
                this.ioZoomTo(MapRoom3Window.IO_ZOOMS[1], NaN, NaN, 0);
            }
            // (17 December: the map wraps round: the place's copy nearest the view, so the map goes the short way round)
            param1 = this.ioNearest(param1);
            // (the move before this one opens no card at its end)
            this.ioPendingCard = null;
            TweenLite.killTweensOf(this.m_ScrollingCanvas, true);
        }
        this.m_CenterPointForLoading.x = param1.x;
        this.m_CenterPointForLoading.y = param1.y;
        this.m_CenterPointForLoadingLocked = true;
        TweenLite.killTweensOf(this.m_ScrollingCanvas, true);
        let _loc2_: int = this.AdjustHorizontalBounds((this.m_ScrollingCanvas.x - (param1.x - this.m_CenterPoint.x) * (MapRoom3CellGraphic.HEX_WIDTH * this.m_ScrollingCanvas.scaleX)) | 0);
        let _loc3_: int = this.AdjustVerticalBounds((this.m_ScrollingCanvas.y - (param1.y - this.m_CenterPoint.y) * (MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * this.m_ScrollingCanvas.scaleY)) | 0);
        // (Inferno-only, 16 December: the place put in the very middle, as CenterOn does, at any zoom: the original moved
        // by whole cells from the middle, so going between odd and even rows (half a cell apart) or from a view not
        // lined up on a cell left the place a little off, and its card's coordinates a column out)
        if (GLOBAL.INFERNO_ONLY) {
            let s: number = this.m_ScrollingCanvas.scaleX;
            _loc2_ = this.AdjustHorizontalBounds((-(param1.x * MapRoom3CellGraphic.HEX_WIDTH + (param1.y % 2 != 0 ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0) + MapRoom3CellGraphic.HEX_WIDTH * 0.5) * s + (GLOBAL.StageX + GLOBAL.StageWidth * 0.5)) | 0);
            _loc3_ = this.AdjustVerticalBounds((-(param1.y * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP + MapRoom3CellGraphic.HEX_HEIGHT * 0.5) * s + (GLOBAL.StageY + GLOBAL.StageHeight * 0.5)) | 0);
        }
        // (Inferno-only, 19 December, #35: the place gone to ringed when the move ends)
        if (GLOBAL.INFERNO_ONLY) {
            this.ioMarkWhere = new Point(param1.x, param1.y);
        }
        // (22 December: a flight past 5,000 of the map's pixels (some 50 places) in its second: ioDrawLava)
        this.ioFlight = GLOBAL.INFERNO_ONLY && Math.hypot(_loc2_ - this.m_ScrollingCanvas.x, _loc3_ - this.m_ScrollingCanvas.y) > 5000 * this.m_ScrollingCanvas.scaleX ? [_loc2_, _loc3_] : null;
        TweenLite.to(this.m_ScrollingCanvas, 1, { "x": _loc2_, "y": _loc3_, "ease": Quad.easeInOut, "onUpdate": as3.bind(this, this.UpdateMap), "onComplete": as3.bind(this, this.OnNavigationComplete) });
        this.SetMousedoverCellGraphic(null);
        this.SetSelectedCellGraphic(null);
        // (22 December: the cells there asked for now, not at the map's next tick, up to a second on: they come as the map
        // arrives; nothing more is asked for than then)
        if (GLOBAL.INFERNO_ONLY && this.m_MapData) {
            this.m_MapData.UpdateCellLoading(this.m_CenterPointForLoading);
        }
    }

    /** Inferno-only (#35): the place the move under way goes to, ringed at its end. */
    private ioMarkWhere: Point;
    private ioMarkRing: Sprite;

    /**
     * Inferno-only (19 December, the pre-launch list's #35): a gold ring on the place the map has just gone to (Find, a
     * bookmark, a link from chat, the lists, Jump), for two and a half seconds, as Map Room 2's (ioMarkSpot): on a busy
     * hex map it was hard to tell which place was meant.
     */
    public ioMarkSpot(at: Point): void {
        if (this.ioCleared || !at || !this.m_ScrollingCanvas) {
            return;
        }
        if (this.ioMarkRing && this.ioMarkRing.parent) {
            TweenLite.killTweensOf(this.ioMarkRing);
            this.ioMarkRing.parent.removeChild(this.ioMarkRing);
        }
        let ring: Sprite = new Sprite();
        ring.mouseEnabled = false;
        ring.mouseChildren = false;
        let r: number = MapRoom3CellGraphic.HEX_WIDTH * 0.62;
        ring.graphics.lineStyle(6, 0x3A2408, 0.55);
        ring.graphics.drawCircle(0, 0, r);
        ring.graphics.lineStyle(3.5, 0xFFD24A, 1);
        ring.graphics.drawCircle(0, 0, r);
        ring.x = at.x * MapRoom3CellGraphic.HEX_WIDTH + (at.y % 2 != 0 ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0) + MapRoom3CellGraphic.HEX_WIDTH * 0.5;
        ring.y = at.y * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP + MapRoom3CellGraphic.HEX_HEIGHT * 0.5;
        this.m_ScrollingCanvas.addChild(ring);
        this.ioMarkRing = ring;
        ring.scaleX = ring.scaleY = 1.6;
        TweenLite.to(ring, 0.35, { "scaleX": 1, "scaleY": 1 });
        TweenLite.to(ring, 0.6, {
            "alpha": 0,
            "delay": 2.2,
            "onComplete": (): void => {
                if (ring.parent) {
                    ring.parent.removeChild(ring);
                }
            },
        });
    }

    private OnNavigationComplete(): void {
        this.m_CenterPointForLoadingLocked = false;
        if (GLOBAL.INFERNO_ONLY && this.ioMarkWhere) {
            let at: Point = this.ioMarkWhere;
            this.ioMarkWhere = null;
            this.ioMarkSpot(at);
        }
        if (GLOBAL.INFERNO_ONLY && this.ioPendingCard) {
            this.ioOpenPendingCard();
        }
    }

    private CenterOn(param1: Point): void {
        this.m_ScrollingCanvas.x = this.AdjustHorizontalBounds((-(this.m_CenterPoint.x * MapRoom3CellGraphic.HEX_WIDTH + (!(!(this.m_CenterPoint.y % 2)) ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0)) + (GLOBAL.StageX + GLOBAL.StageWidth * 0.5) - MapRoom3CellGraphic.HEX_WIDTH * 0.5) | 0);
        this.m_ScrollingCanvas.y = this.AdjustVerticalBounds((-this.m_CenterPoint.y * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP + (GLOBAL.StageY + GLOBAL.StageHeight * 0.5) - MapRoom3CellGraphic.HEX_HEIGHT * 0.5) | 0);
        this.UpdateMap(true);
    }

    private GetBufferWidth(): int {
        // (Inferno-only, loop 4: two more, so a lava lake whose seed is just off the view is drawn: its picture reaches in)
        return (((GLOBAL.StageWidth / (MapRoom3CellGraphic.HEX_WIDTH * this.m_ScrollingCanvas.scaleX)) | 0) + (GLOBAL.INFERNO_ONLY ? 7 : 5)) | 0;
    }

    private GetBufferHeight(): int {
        return (((GLOBAL.StageHeight / (MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * this.m_ScrollingCanvas.scaleY)) | 0) + (GLOBAL.INFERNO_ONLY ? 7 : 4)) | 0;
    }

    /** Inferno-only: how many cells the view holds across and down (MapRoom3Data loads at least that around the middle). */
    public ioViewCells(): Point {
        return new Point(this.GetBufferWidth(), this.GetBufferHeight());
    }

    /** Inferno-only (the overnight hunt): the cells round x, y asked for again (MapRoom3Data.ioForget). */
    public ioReloadAround(x: int, y: int, r: int = 2): void {
        if (this.m_MapData && !this.ioCleared) {
            this.m_MapData.ioForget(x, y, r);
        }
    }

    public Refresh(): void {
        let _loc1_: MapRoom3Cell = null;
        let _loc2_: MapRoom3Cell = null;
        // (Inferno-only, 16 December, the critics': each batch of cells drew every cell again; zoomed out that's
        // thousands, and batches come one after another while the map moves: at most every 250 ms)
        if (GLOBAL.INFERNO_ONLY) {
            if (this.ioCleared) {
                return;
            }
            // (18 December, night, "improving MR3 performance": while the map is dragged, at most every second: each one
            // goes through every place laid out, a hitch in the drag each time a batch of cells came)
            let ioGap: int = this.m_Dragging ? 1000 : 250;
            if (getTimer() - this.ioLastRefresh < ioGap) {
                if (!this.ioRefreshPending) {
                    this.ioRefreshPending = true;
                    setTimeout((): void => {
                        this.ioRefreshPending = false;
                        if (!this.ioCleared) {
                            this.Refresh();
                        }
                    }, ioGap + 10 - (getTimer() - this.ioLastRefresh));
                }
                return;
            }
            this.ioLastRefresh = getTimer();
        }
        if (this.m_MousedoverCellGraphic != null) {
            _loc1_ = this.m_MousedoverCellGraphic.cell;
            this.SetMousedoverCellGraphic(null);
        }
        // (Inferno-only, 16 December, loop 3: the open card is kept, not shut and built again: ioKeep)
        let ioKeepCard: boolean = false;
        if (this.m_SelectedCellGraphic != null) {
            _loc2_ = this.m_SelectedCellGraphic.cell;
            if (GLOBAL.INFERNO_ONLY && this.m_MouseoverInfo.visible) {
                ioKeepCard = true;
                this.m_SelectedCellGraphic.selected = false;
                this.m_SelectedCellGraphic = null;
            } else {
                this.SetSelectedCellGraphic(null);
            }
        }
        this.UpdateMap(true);
        if (ioKeepCard) {
            let g: MapRoom3CellGraphic = _loc2_.cellGraphic;
            if (g != null && g.parent && _loc2_.DoesContainDisplayableBase()) {
                this.m_SelectedCellGraphic = g;
                g.selected = true;
                this.m_MouseoverInfo.ioKeep(_loc2_, this.m_ScrollingCanvas.x + g.x * this.m_ScrollingCanvas.scaleX + MapRoom3CellGraphic.HEX_WIDTH * this.m_ScrollingCanvas.scaleX * 0.5, this.m_ScrollingCanvas.y + g.y * this.m_ScrollingCanvas.scaleY + MapRoom3CellGraphic.HEX_HEIGHT * this.m_ScrollingCanvas.scaleY * 0.5);
            } else {
                this.m_MouseoverInfo.Hide();
            }
        } else if (_loc2_ != null) {
            this.SetSelectedCellGraphic(_loc2_.cellGraphic);
        } else if (_loc1_ != null) {
            this.SetMousedoverCellGraphic(_loc1_.cellGraphic);
        }
    }

    private UpdateMap(param1: boolean = false): void {
        let _loc2_: int = 0;
        let _loc3_: int = 0;
        let _loc7_: int = 0;
        let _loc8_: int = 0;
        let _loc9_: int = 0;
        let _loc10_: int = 0;
        let _loc11_: int = 0;
        let _loc12_: int = 0;
        let _loc13_: int = 0;
        let _loc14_: MapRoom3Cell = null;
        let _loc15_: MapRoom3CellGraphic = null;
        let _loc16_: Vector<MapRoom3Cell> = null;
        let _loc19_: int = 0;
        let _loc20_: int = 0;
        let _loc21_: int = 0;
        let _loc22_: number = NaN;
        let _loc23_: number = NaN;
        this.AdjustCenterPoint();
        this.DrawBackground();
        if (GLOBAL.INFERNO_ONLY) {
            this.ioDrawLava();
        }
        this.DrawRangeAlphaLayer(this.m_RangeAlphaLayer);
        this.DrawRangeAlphaLayer(this.m_MouseoverRangeAlphaLayer);
        _loc2_ = this.GetBufferWidth();
        _loc3_ = this.GetBufferHeight();
        let _loc5_: int = (this.m_CenterPoint.x - ((_loc2_ * 0.5) | 0)) | 0;
        let _loc6_: int = (this.m_CenterPoint.y - ((_loc3_ * 0.5) | 0)) | 0;
        // (Inferno-only, 16 December night: laid out by whole blocks of the map (ioChunk), so the layout changes only when
        // the view reaches another block, and a block in view is never half drawn again)
        if (GLOBAL.INFERNO_ONLY && MapRoom3Window.ioChunkAlign) {
            let ioC: int = MapRoom3Window.IO_CHUNK;
            let ioX1: int = (_loc5_ + _loc2_) | 0;
            let ioY1: int = (_loc6_ + _loc3_) | 0;
            _loc5_ = (Math.floor(_loc5_ / ioC) * ioC) | 0;
            _loc6_ = (Math.floor(_loc6_ / ioC) * ioC) | 0;
            _loc2_ = (Math.ceil(ioX1 / ioC) * ioC - _loc5_) | 0;
            _loc3_ = (Math.ceil(ioY1 / ioC) * ioC - _loc6_) | 0;
            // (and a block just left isn't let go until the view is a block further on: a drag back and forth over a
            // block's edge laid the same places out and drew them again every time)
            let ioN: int[] = [_loc5_, _loc6_, (_loc5_ + _loc2_) | 0, (_loc6_ + _loc3_) | 0];
            // (not across a change of zoom: zoomed in, the far view's blocks aren't kept round it)
            // (17 December night, the bug hunt: nor after a jump (the low-detail map clicked, Jump, Find, a bookmark): a
            // layout from somewhere else kept a block more on every side, 42 blocks laid out and drawn where 25 show)
            let ioL: int[] = this.ioLay != null && (this.ioLay as any).s == this.m_ScrollingCanvas.scaleX ? this.ioLay : null;
            if (ioL != null && !(ioL[0] < ioN[2] && ioL[2] > ioN[0] && ioL[1] < ioN[3] && ioL[3] > ioN[1])) {
                ioL = null;
            }
            // (18 December, night, "improving MR3 performance": the zoom changed but the view is still inside the places
            // laid out before (zooming in, or out again before it grows past them): they are kept (a drag then trims
            // them to a block round the view), up to 2.6 times the view's blocks: zooming in and out laid out and drew a
            // thousand places anew each time)
            let ioOld: int[] = this.ioLay;
            if (ioL == null && ioOld != null && this.m_TileBuffer && ioOld[0] <= ioN[0] && ioOld[1] <= ioN[1] && ioOld[2] >= ioN[2] && ioOld[3] >= ioN[3] && (ioOld[2] - ioOld[0]) * (ioOld[3] - ioOld[1]) <= 2.6 * (ioN[2] - ioN[0]) * (ioN[3] - ioN[1])) {
                let kept: any = [ioOld[0], ioOld[1], ioOld[2], ioOld[3]];
                kept.s = this.m_ScrollingCanvas.scaleX;
                this.ioLay = kept;
                ioN = kept;
                ioL = null;
            }
            if (ioL != null && this.m_TileBuffer) {
                ioN = [Math.max(Math.min(ioN[0], ioL[0]), ioN[0] - ioC) | 0, Math.max(Math.min(ioN[1], ioL[1]), ioN[1] - ioC) | 0, Math.min(Math.max(ioN[2], ioL[2]), ioN[2] + ioC) | 0, Math.min(Math.max(ioN[3], ioL[3]), ioN[3] + ioC) | 0];
            }
            (ioN as any).s = this.m_ScrollingCanvas.scaleX;
            this.ioLay = ioN;
            _loc5_ = ioN[0];
            _loc6_ = ioN[1];
            _loc2_ = (ioN[2] - ioN[0]) | 0;
            _loc3_ = (ioN[3] - ioN[1]) | 0;
        }
        let _loc4_: int = (_loc2_ * _loc3_) | 0;
        // (Inferno-only, 16 December: a drag or a key's scroll that hasn't crossed a cell changes no cell, so the cells
        // aren't gone through again; zoomed far out there are thousands, and a drag asked on every move of the pointer)
        let ioKey: string = _loc5_ + "," + _loc6_ + "," + _loc2_ + "," + _loc3_;
        if (GLOBAL.INFERNO_ONLY && !param1 && this.m_TileBuffer && ioKey == this.ioLastBuffer) {
            return;
        }
        this.ioLastBuffer = ioKey;
        this.ioAnimDirty = true;
        let _loc17_: Vector<MapRoom3CellGraphic> = new Vector<MapRoom3CellGraphic>(0, false, MapRoom3CellGraphic);
        let _loc18_: Vector<MapRoom3CellGraphic> = new Vector<MapRoom3CellGraphic>(0, false, MapRoom3CellGraphic);
        for (_loc15_ of (this.m_TileBuffer ?? [])) {
            _loc14_ = _loc15_.cell;
            _loc8_ = (((_loc15_.x / MapRoom3CellGraphic.HEX_WIDTH) | 0) - _loc5_) | 0;
            _loc9_ = (((_loc15_.y / MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP) | 0) - _loc6_) | 0;
            // (Inferno-only, 16 December night: a refresh keeps the places still laid out where they are, and draws again
            // only those whose look changed (below: ioLook); it took every place away and drew them all again)
            if ((param1 && !GLOBAL.INFERNO_ONLY) || _loc8_ < 0 || _loc9_ < 0 || _loc8_ >= _loc2_ || _loc9_ >= _loc3_) {
                if (_loc15_.parent) {
                    _loc15_.parent.removeChild(_loc15_);
                }
                _loc18_.push(_loc15_);
                this.m_TileLookup[_loc15_.cellIndex] = null;
                _loc15_.x = 0;
                _loc15_.y = 0;
            } else {
                _loc17_.push(_loc15_);
            }
        }
        as3.vsetLength(this.m_TileBuffer, 0);
        this.m_TileBuffer = _loc17_;
        _loc7_ = 0;
        while (_loc7_ < _loc4_) {
            _loc8_ = (_loc7_ % _loc2_) | 0;
            _loc9_ = (_loc7_ / _loc2_) | 0;
            _loc10_ = (_loc8_ + _loc5_) | 0;
            _loc11_ = (_loc9_ + _loc6_) | 0;
            _loc14_ = this.m_MapData.GetMapRoom3Cell(_loc10_, _loc11_);
            // (22 December: the places that hold the cell in their reach were laid out too, wherever they are, for the reach
            // each drew itself; one's own reach is drawn by the map since 17 December (ioDrawReach), so nothing of them
            // shows. They were gone through again for every cell of the view (with 27 places held 4,800 looks a refresh
            // for 580 places, 44 ms, four times that on a phone), and those out of sight taken away and drawn anew each time)
            _loc16_ = GLOBAL.INFERNO_ONLY ? null : _loc14_.inAttackRangeOfCells;
            _loc13_ = 0;
            while (_loc14_ != null) {
                if (_loc14_.isBorder) {
                    _loc12_ = ((_loc11_ + this.m_MapData.mapHeight) % this.m_MapData.mapHeight * this.m_MapData.mapWidth + (_loc10_ + this.m_MapData.mapWidth) % this.m_MapData.mapWidth) | 0;
                } else {
                    _loc12_ = (_loc14_.cellY * this.m_MapData.mapWidth + _loc14_.cellX) | 0;
                }
                if (this.m_TileLookup[_loc12_] == null) {
                    if (_loc18_.length > 0) {
                        _loc15_ = as3.cast(_loc18_.pop(), MapRoom3CellGraphic);
                    } else {
                        _loc15_ = new MapRoom3CellGraphic();
                        _loc15_.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnCellGraphicClicked));
                        _loc15_.addEventListener(MouseEvent.ROLL_OVER, as3.bind(this, this.OnCellGraphicRollOver));
                        _loc15_.addEventListener(MouseEvent.ROLL_OUT, as3.bind(this, this.OnCellGraphicRollOut));
                    }
                    this.m_TileBuffer.push(_loc15_);
                    _loc15_.cellIndex = _loc12_;
                    this.m_TileLookup[_loc12_] = _loc15_;
                    _loc15_.x = Number(_loc10_ * MapRoom3CellGraphic.HEX_WIDTH + (!(!(_loc11_ % 2)) ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0));
                    _loc15_.y = _loc11_ * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP;
                    _loc15_.setMapCell(_loc14_);
                    // (Inferno-only: into its block of the map, kept in the same order there)
                    let ioIn: Sprite = GLOBAL.INFERNO_ONLY ? this.ioChunk(this.m_TileLayer, _loc15_.x, _loc15_.y) : this.m_TileLayer;
                    _loc19_ = 0;
                    _loc20_ = ioIn.numChildren;
                    while (_loc19_ < _loc20_) {
                        _loc21_ = ((_loc19_ + _loc20_) * 0.5) | 0;
                        _loc22_ = _loc15_.x - ioIn.getChildAt(_loc21_).x;
                        _loc23_ = _loc15_.y - ioIn.getChildAt(_loc21_).y;
                        if (_loc23_ < 0 || _loc23_ == 0 && _loc22_ <= 0) {
                            _loc20_ = _loc21_;
                        } else {
                            _loc19_ = (_loc21_ + 1) | 0;
                        }
                    }
                    ioIn.addChildAt(_loc15_, _loc19_);
                } else if (GLOBAL.INFERNO_ONLY) {
                    // (19 December, the overnight hunt: on every pass, the cell's own object: cells parsed again (after
                    // Abandon or a move) are new objects, and a graphic kept on the old one drew the old owner for good)
                    _loc15_ = this.m_TileLookup[_loc12_];
                    if (_loc15_.cell != _loc14_ || (param1 && _loc15_.ioLook() != _loc15_.ioDrawnKey)) {
                        _loc15_.setMapCell(_loc14_);
                    } else if (param1) {
                        _loc15_.ioApplyDim();
                    }
                }
                _loc14_ = null;
                if (_loc16_ != null && _loc13_ < _loc16_.length) {
                    _loc14_ = as3.vget(_loc16_, _loc13_++);
                    // (Inferno-only, 17 December: the map wraps round: the place's copy nearest this cell of the view)
                    if (GLOBAL.INFERNO_ONLY) {
                        _loc10_ = IoMr3Wrap.nearX(_loc14_.cellX, (_loc8_ + _loc5_) | 0) | 0;
                        _loc11_ = IoMr3Wrap.nearY(_loc14_.cellY, (_loc9_ + _loc6_) | 0) | 0;
                    } else {
                        _loc10_ = _loc14_.cellX;
                        _loc11_ = _loc14_.cellY;
                    }
                }
            }
            _loc7_++;
        }
        for (_loc15_ of (_loc18_ ?? [])) {
            _loc15_.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnCellGraphicClicked));
            _loc15_.removeEventListener(MouseEvent.ROLL_OVER, as3.bind(this, this.OnCellGraphicRollOver));
            _loc15_.removeEventListener(MouseEvent.ROLL_OUT, as3.bind(this, this.OnCellGraphicRollOut));
            _loc15_.Clear();
            _loc15_ = null;
        }
        as3.vsetLength(_loc18_, 0);
        if (GLOBAL.INFERNO_ONLY) {
            // (19 December, the overnight hunt: after a home's move the old home's tile stayed bound to the cell object it
            // was made for, drawn for good: on a refresh every tile laid out takes its place's cell as the data has it now)
            if (param1) {
                for (const t of (this.m_TileBuffer ?? [])) {
                    let c0: MapRoom3Cell = t.cell;
                    if (c0 == null) {
                        continue;
                    }
                    let c1: MapRoom3Cell = this.m_MapData.GetMapRoom3Cell(c0.cellX, c0.cellY);
                    if (c1 != null && c1 !== c0) {
                        t.setMapCell(c1);
                    }
                }
            }
            this.ioSweepChunks(this.m_TileLayer);
            this.ioSweepChunks(this.m_BaseLayer);
            this.ioSweepChunks(this.m_CellOverlayLayer);
            this.ioSweepChunks(this.m_InfoLayer);
        }
        this.m_RangeGlowLayer.visible = true;
        if (this.m_RangeGlowLayer.height >= MapRoom3Window.k_MAX_FILTER_SIZE || this.m_RangeGlowLayer.width >= MapRoom3Window.k_MAX_FILTER_SIZE || this.m_RangeGlowLayer.width * this.m_RangeGlowLayer.height >= MapRoom3Window.k_MAX_FILTER_TOTAL_SIZE) {
            this.m_RangeGlowLayer.visible = false;
        }
    }

    private OnCellGraphicClicked(param1: MouseEvent): void {
        let _loc2_: MapRoom3CellGraphic = as3.as(param1.currentTarget, MapRoom3CellGraphic);
        if (_loc2_ == null) {
            return;
        }
        // (Inferno-only: not while the map flies somewhere: the cells under the pointer are being swapped round)
        if (GLOBAL.INFERNO_ONLY && this.m_CenterPointForLoadingLocked) {
            return;
        }
        if (!MapRoom3Tutorial.instance.isClickableCell(_loc2_.cell)) {
            return;
        }
        // (Inferno-only, 17 December: a place the filters hide opens nothing)
        if (GLOBAL.INFERNO_ONLY && IoMr3Filters.look(_loc2_.cell) <= 0) {
            return;
        }
        this.SetSelectedCellGraphic(_loc2_);
    }

    private OnCellGraphicRollOver(param1: MouseEvent): void {
        let _loc2_: MapRoom3CellGraphic = as3.as(param1.currentTarget, MapRoom3CellGraphic);
        if (_loc2_ == null) {
            return;
        }
        if (GLOBAL.INFERNO_ONLY && this.m_CenterPointForLoadingLocked) {
            return;
        }
        // (Inferno-only, 16 December night: not while the map is dragged: the places passing under the pointer each
        // lit up and went out again, their rings and reach drawn and taken away on every move, the map's drawing
        // made again each time (slow, and a flicker under the pointer))
        if (GLOBAL.INFERNO_ONLY && this.m_Dragging && this.ioDragMoved) {
            return;
        }
        if (_loc2_ == this.m_SelectedCellGraphic) {
            return;
        }
        if (this.m_SelectedCellGraphic != null && _loc2_.cell == this.m_SelectedCellGraphic.cell) {
            return;
        }
        // (Inferno-only: a place under the open card doesn't take the card away while the pointer is on the card)
        if (GLOBAL.INFERNO_ONLY && this.m_SelectedCellGraphic != null && this.m_MouseoverInfo.visible && this.m_MouseoverInfo.hitTestPoint(param1.stageX, param1.stageY, true)) {
            return;
        }
        // (Inferno-only, 17 December, admintester's #125: "dont show the popup on hover, just after a click": a place
        // under the pointer lights up (its ring); the card open stays until another place is clicked)
        if (!GLOBAL.INFERNO_ONLY) {
            this.SetSelectedCellGraphic(null);
        }
        this.SetMousedoverCellGraphic(_loc2_);
        MapRoom3.mapRoom3WindowHUD.DisplayCoordinatesOfCell(_loc2_.cell);
    }

    private OnCellGraphicRollOut(param1: MouseEvent): void {
        let _loc2_: MapRoom3CellGraphic = as3.as(param1.currentTarget, MapRoom3CellGraphic);
        if (_loc2_ == null) {
            return;
        }
        if (_loc2_ != this.m_MousedoverCellGraphic) {
            return;
        }
        if (_loc2_ == this.m_SelectedCellGraphic) {
            return;
        }
        if (this.m_SelectedCellGraphic != null && _loc2_.cell == this.m_SelectedCellGraphic.cell) {
            return;
        }
        // (Inferno-only, admintester's #125: no card on hover, so the pointer leaving a place only puts its light out)
        if (GLOBAL.INFERNO_ONLY) {
            this.SetMousedoverCellGraphic(null);
            return;
        }
        this.SetSelectedCellGraphic(null);
        this.SetMousedoverCellGraphic(null);
    }

    private SetMousedoverCellGraphic(param1: MapRoom3CellGraphic): void {
        let _loc2_: number = NaN;
        let _loc3_: number = NaN;
        if (this.m_MousedoverCellGraphic == param1) {
            return;
        }
        if (this.m_MousedoverCellGraphic != null) {
            // (Inferno-only: the card is the clicked place's, not the hovered one's: admintester's #125)
            if (!GLOBAL.INFERNO_ONLY) {
                this.m_MouseoverInfo.Hide();
            }
            this.m_MousedoverCellGraphic.mousedover = false;
            this.m_MousedoverCellGraphic = null;
        }
        if (GLOBAL.INFERNO_ONLY) {
            IoMr3Art.hover(param1 != null ? param1.cell : null);
        }
        if (param1 != null && param1.cell != null && param1.cell.DoesContainDisplayableBase()) {
            this.m_MousedoverCellGraphic = param1;
            this.m_MousedoverCellGraphic.mousedover = true;
            if (param1.cell.DoesContainDisplayableBase()) {
                _loc2_ = this.m_ScrollingCanvas.x + this.m_MousedoverCellGraphic.x * this.m_ScrollingCanvas.scaleX + MapRoom3CellGraphic.HEX_WIDTH * this.m_ScrollingCanvas.scaleX * 0.5;
                _loc3_ = this.m_ScrollingCanvas.y + this.m_MousedoverCellGraphic.y * this.m_ScrollingCanvas.scaleY + MapRoom3CellGraphic.HEX_HEIGHT * this.m_ScrollingCanvas.scaleY * 0.5;
                if (!GLOBAL.INFERNO_ONLY) {
                    this.m_MouseoverInfo.Show(this.m_MousedoverCellGraphic.cell, _loc2_, _loc3_, false);
                }
            }
        }
    }

    private SetSelectedCellGraphic(param1: MapRoom3CellGraphic): void {
        let _loc2_: number = NaN;
        let _loc3_: number = NaN;
        if (this.m_SelectedCellGraphic == param1) {
            return;
        }
        if (this.m_SelectedCellGraphic != null) {
            this.m_MouseoverInfo.Hide();
            this.m_SelectedCellGraphic.selected = false;
            this.m_SelectedCellGraphic = null;
        }
        if (param1 != null && param1.cell != null && param1.cell.DoesContainDisplayableBase()) {
            this.m_SelectedCellGraphic = param1;
            // (Inferno-only: a place looked at, for Find's Recent)
            if (GLOBAL.INFERNO_ONLY) {
                MapRoom3Window.ioNoteRecent(param1.cell);
            }
            this.m_SelectedCellGraphic.selected = true;
            // (Inferno-only, 17 December: its yard's pictures start loading while the card is read: IoMr3Art)
            if (GLOBAL.INFERNO_ONLY) {
                IoMr3Art.picked(param1.cell);
            }
            _loc2_ = this.m_ScrollingCanvas.x + this.m_SelectedCellGraphic.x * this.m_ScrollingCanvas.scaleX + MapRoom3CellGraphic.HEX_WIDTH * this.m_ScrollingCanvas.scaleX * 0.5;
            _loc3_ = this.m_ScrollingCanvas.y + this.m_SelectedCellGraphic.y * this.m_ScrollingCanvas.scaleY + MapRoom3CellGraphic.HEX_HEIGHT * this.m_ScrollingCanvas.scaleY * 0.5;
            this.m_MouseoverInfo.Show(this.m_SelectedCellGraphic.cell, _loc2_, _loc3_, true);
        }
    }

    /** Inferno-only: the place's card put away (Esc). */
    public ioCloseCard(): void {
        this.SetSelectedCellGraphic(null);
        this.SetMousedoverCellGraphic(null);
    }

    public IsZoomedOut(): boolean {
        // (Inferno-only: names and the stronghold's marks still show at the first step out)
        if (GLOBAL.INFERNO_ONLY) {
            return this.ioDrawScale < 0.7;
        }
        return this.m_ScrollingCanvas.scaleX < 1;
    }

    /** Inferno-only: the zoom step the map is at, or going to: 0 close ... 4 the whole map (IO_ZOOMS, then IO_LOD). */
    public ioZoomIndex(): int {
        if (this.ioLod) {
            return (MapRoom3Window.IO_ZOOMS.length + Math.max(0, MapRoom3Window.IO_LOD.indexOf(this.ioLod.zoom))) | 0;
        }
        let best: int = 0;
        let i: int = 0;
        for (i = 1; i < MapRoom3Window.IO_ZOOMS.length; i++) {
            if (Math.abs(MapRoom3Window.IO_ZOOMS[i] - this.ioZoomTarget) < Math.abs(MapRoom3Window.IO_ZOOMS[best] - this.ioZoomTarget)) {
                best = i;
            }
        }
        return best;
    }

    /** Inferno-only: whether there is a step further in (1) or out (-1). */
    public ioCanZoom(dir: int): boolean {
        let i: int = (this.ioZoomIndex() - dir) | 0;
        return i >= 0 && i < MapRoom3Window.IO_ZOOMS.length + MapRoom3Window.IO_LOD.length;
    }

    /** Inferno-only: the number of zoom steps (5). */
    public static get ioSteps(): int {
        return (MapRoom3Window.IO_ZOOMS.length + MapRoom3Window.IO_LOD.length) | 0;
    }

    /**
     * Inferno-only: to a zoom step (0-4), keeping a stage point still (NaN: the middle). Steps 0-1 the map, 2-4 the
     * low-detail map (ioOpenLod); out of it, the map opens on the cell that was under the point.
     */
    public ioGoStep(to: int, stageX: number = NaN, stageY: number = NaN): void {
        if (this.ioCleared || !this.m_ScrollingCanvas) {
            return;
        }
        to = Math.max(0, Math.min(MapRoom3Window.ioSteps - 1, to)) | 0;
        MapRoom3Window.ioLastStep = to;
        let n: int = MapRoom3Window.IO_ZOOMS.length;
        if (to >= n) {
            let z: number = MapRoom3Window.IO_LOD[to - n];
            if (this.ioLod) {
                let ax: number = -1;
                let ay: number = -1;
                if (!isNaN(stageX) && !isNaN(stageY)) {
                    let lp: Point = this.ioLod.globalToLocal(new Point(stageX, stageY));
                    ax = lp.x;
                    ay = lp.y;
                }
                this.ioLod.setZoom(z, ax, ay);
            } else {
                this.ioOpenLod(z, this.ioCellAtStage(stageX, stageY));
            }
            if (MapRoom3.mapRoom3WindowHUD) {
                MapRoom3.mapRoom3WindowHUD.ioZoomButtons();
            }
            return;
        }
        if (this.ioLod) {
            let at: Point = this.ioLod.centre;
            if (!isNaN(stageX) && !isNaN(stageY)) {
                let lp2: Point = this.ioLod.globalToLocal(new Point(stageX, stageY));
                at = this.ioLod.cellAt(lp2.x, lp2.y);
            }
            this.ioCloseLod();
            this.ioZoomTo(MapRoom3Window.IO_ZOOMS[to], NaN, NaN, 0);
            this.ioJumpTo(at);
            return;
        }
        this.ioZoomTo(MapRoom3Window.IO_ZOOMS[to], stageX, stageY, 0.2);
    }

    /** Inferno-only: the cell under a stage point on the map (NaN: the middle of the view). */
    private ioCellAtStage(stageX: number, stageY: number): Point {
        if (isNaN(stageX) || isNaN(stageY) || !this.m_ScrollingCanvas) {
            return this.m_CenterPoint ? this.m_CenterPoint.clone() : new Point(125, 125);
        }
        let l: Point = this.m_ScrollingCanvas.globalToLocal(new Point(stageX, stageY));
        let y: int = Math.floor(l.y / MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP) | 0;
        let x: int = Math.floor((l.x - (y % 2 != 0 ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0)) / MapRoom3CellGraphic.HEX_WIDTH) | 0;
        return new Point(x, y);
    }

    /** Inferno-only: the low-detail map over the view, at a zoom, about a cell; the map under it hidden. */
    private ioOpenLod(zoom: number, centre: Point): void {
        IoQuests.once("map_world"); // (19 December, #47: as Map Room 2's world view)
        TweenLite.killTweensOf(this.m_ScrollingCanvas, true);
        this.SetMousedoverCellGraphic(null);
        this.SetSelectedCellGraphic(null);
        this.ioLod = new IoMr3Lod(GLOBAL.StageWidth, GLOBAL.StageHeight, zoom | 0, centre, (at: Point, where: Point = null): void => {
            // (a click goes to the map there, a step out of close, as Map Room 2's world map does; 17 December, late,
            // admintester's #163, "when clicking on a point when it zooms in it should be under the mouse on that exact
            // coordinate": the cell clicked stays under the pointer, not in the middle)
            this.ioRemember();
            this.ioCloseLod();
            this.ioZoomTo(MapRoom3Window.IO_ZOOMS[1], NaN, NaN, 0);
            this.ioJumpTo(at, where);
            MapRoom3Window.ioLastStep = 1;
            if (MapRoom3.mapRoom3WindowHUD) {
                MapRoom3.mapRoom3WindowHUD.ioZoomButtons();
            }
        });
        this.ioLod.x = GLOBAL.StageX;
        this.ioLod.y = GLOBAL.StageY;
        this.addChild(this.ioLod);
        this.m_ScrollingCanvas.visible = false;
    }

    /** Inferno-only: the low-detail map put away, the map shown again. */
    public ioCloseLod(): void {
        if (!this.ioLod) {
            return;
        }
        this.ioLod.Clear();
        this.ioLod = null;
        if (this.m_ScrollingCanvas) {
            this.m_ScrollingCanvas.visible = true;
        }
    }

    /** Inferno-only: one zoom step in (1) or out (-1), keeping a stage point still (NaN: the middle). */
    public ioZoomStep(dir: int, stageX: number = NaN, stageY: number = NaN): boolean {
        if (!this.ioCanZoom(dir)) {
            return false;
        }
        this.ioGoStep((this.ioZoomIndex() - dir) | 0, stageX, stageY);
        return true;
    }

    /** Inferno-only: zooms to a scale, the stage point (NaN: the middle of the view) staying where it is. */
    public ioZoomTo(scale: number, stageX: number = NaN, stageY: number = NaN, time: number = 0.2): void {
        if (this.ioCleared || !this.m_ScrollingCanvas) {
            return;
        }
        // (a move or a zoom under way is finished first, about its own point: a move's end unlocks the cells' loading,
        // OnNavigationComplete; a killed move never did, and the cells stopped following the view)
        TweenLite.killTweensOf(this.m_ScrollingCanvas, true);
        // (a zoom's end still waiting (ioZoomSettle) is this one's now)
        this.ioSettleId = (this.ioSettleId + 1) | 0;
        // (the low-detail map put away: a zoom of the map itself)
        if (this.ioLod) {
            this.ioCloseLod();
        }
        this.ioZoomTarget = scale;
        MapRoom3Window.ioLastZoom = scale;
        MapRoom3Window.ioLastStep = Math.max(0, MapRoom3Window.IO_ZOOMS.indexOf(scale)) | 0;
        this.ioZoomPX = NaN;
        this.ioZoomPY = NaN;
        if (!isNaN(stageX) && !isNaN(stageY) && this.m_ScrollingCanvas.parent) {
            let p: Point = this.m_ScrollingCanvas.parent.globalToLocal(new Point(stageX, stageY));
            this.ioZoomPX = p.x;
            this.ioZoomPY = p.y;
        }
        if (MapRoom3.mapRoom3WindowHUD) {
            MapRoom3.mapRoom3WindowHUD.ioZoomButtons();
        }
        if (this.m_ScrollingCanvas.scaleX == scale) {
            this.ioZoomDone();
            return;
        }
        this.ioZooming = true;
        if (time > 0) {
            TweenLite.to(this.m_ScrollingCanvas, time, { "scaleX": scale, "ease": Quad.easeInOut, "onUpdate": as3.bind(this, this.OnZoomUpdate), "onComplete": as3.bind(this, this.ioZoomSettle) });
        } else {
            this.m_ScrollingCanvas.scaleX = scale;
            this.OnZoomUpdate();
            this.ioZoomDone();
        }
    }

    /** Inferno-only: a wheel or button zoom's end (ioZoomSettle). */
    private ioSettleId: int;

    /**
     * Inferno-only (16 December night, the user's "Make mr3 more performant"): an animated zoom's end waits a quarter of a
     * second for the next (a wheel's notches come one after another) before the places are drawn again for the new zoom
     * (their plates' sizes go by it, so all of them and every block of the map: a heavy frame), once, not after each notch.
     */
    private ioZoomSettle(): void {
        let id: int = (++this.ioSettleId) | 0;
        setTimeout((): void => {
            if (id == this.ioSettleId && !this.ioCleared && this.m_ScrollingCanvas) {
                this.ioZoomDone();
            }
        }, 250);
    }

    private ioZoomDone(): void {
        this.ioSettleId = (this.ioSettleId + 1) | 0;
        if (this.ioCleared || !this.m_ScrollingCanvas) {
            return;
        }
        this.ioZooming = false;
        this.ioZoomPX = NaN;
        this.ioZoomPY = NaN;
        this.Resize();
    }

    /** Inferno-only: the mouse wheel zooms, towards the pointer (a trackpad's stream of small steps: one step at most so often). */
    private ioOnWheel(e: MouseEvent): void {
        if (!e || e.delta == 0 || MapRoom3Tutorial.instance.isStarted) {
            return;
        }
        e.stopPropagation();
        if (getTimer() - this.ioLastWheel < 220) {
            return;
        }
        this.ioLastWheel = getTimer();
        this.ioZoomStep(e.delta > 0 ? 1 : -1, e.stageX, e.stageY);
    }

    public Zoom(param1: number, param2: number = 0): void {
        if (GLOBAL.INFERNO_ONLY) {
            this.ioZoomTo(param1, NaN, NaN, param2);
            return;
        }
        if (this.m_ScrollingCanvas.scaleX == param1) {
            return;
        }
        if (param2 != 0) {
            TweenLite.to(this.m_ScrollingCanvas, param2, { "scaleX": param1, "ease": Quad.easeInOut, "onUpdate": as3.bind(this, this.OnZoomUpdate) });
        } else {
            this.m_ScrollingCanvas.scaleX = param1;
            this.OnZoomUpdate();
        }
    }

    private OnZoomUpdate(): void {
        let _loc1_: number = this.m_ScrollingCanvas.scaleX / this.m_ScrollingCanvas.scaleY;
        let _loc2_: int = (GLOBAL.StageX + GLOBAL.StageWidth * 0.5) | 0;
        let _loc3_: int = (GLOBAL.StageY + GLOBAL.StageHeight * 0.5) | 0;
        // (Inferno-only: the zoom keeps the pointer's (or the fingers') place still)
        if (GLOBAL.INFERNO_ONLY && !isNaN(this.ioZoomPX)) {
            _loc2_ = this.ioZoomPX | 0;
            _loc3_ = this.ioZoomPY | 0;
        }
        this.m_ScrollingCanvas.x -= _loc2_;
        this.m_ScrollingCanvas.y -= _loc3_;
        this.m_ScrollingCanvas.scaleX = this.m_ScrollingCanvas.scaleX;
        this.m_ScrollingCanvas.scaleY = this.m_ScrollingCanvas.scaleX;
        this.m_ScrollingCanvas.x *= _loc1_;
        this.m_ScrollingCanvas.y *= _loc1_;
        this.m_ScrollingCanvas.x += _loc2_;
        this.m_ScrollingCanvas.y += _loc3_;
        this.RANGE_GLOW_FILTER.blurX = MapRoom3Window.RANGE_GLOW_BLUR_X * this.m_ScrollingCanvas.scaleX;
        this.RANGE_GLOW_FILTER.blurY = MapRoom3Window.RANGE_GLOW_BLUR_Y * this.m_ScrollingCanvas.scaleY;
        this.MOUSEOVER_RANGE_GLOW_FILTER.blurX = MapRoom3Window.RANGE_GLOW_BLUR_X * this.m_ScrollingCanvas.scaleX;
        this.MOUSEOVER_RANGE_GLOW_FILTER.blurY = MapRoom3Window.RANGE_GLOW_BLUR_Y * this.m_ScrollingCanvas.scaleY;
        // (Inferno-only: the reach's edge is a plain ember line, without the glow: see the layers' making)
        if (!GLOBAL.INFERNO_ONLY) {
            this.m_RangeGlowLayer.filters = [this.RANGE_GLOW_FILTER];
            this.m_MouseoverRangeGlowLayer.filters = [this.MOUSEOVER_RANGE_GLOW_FILTER];
        }
        // (Inferno-only, 16 December: each step of the zoom keeps the cells already shown and only adds or drops those at
        // the edges, as a drag does (the names hidden meanwhile); the original made every cell over on every frame of the
        // zoom. Its last step, at 1 or 0.5, draws them all again once (names shown close up only), as before)
        if (GLOBAL.INFERNO_ONLY && this.ioZooming) {
            this.m_InfoLayer.visible = false;
            this.m_ScrollingCanvas.x = this.AdjustHorizontalBounds(this.m_ScrollingCanvas.x | 0);
            this.m_ScrollingCanvas.y = this.AdjustVerticalBounds(this.m_ScrollingCanvas.y | 0);
            this.SetMousedoverCellGraphic(null);
            this.SetSelectedCellGraphic(null);
            this.UpdateMap(false);
            return;
        }
        this.Resize();
    }

    public Resize(): void {
        if (this.ioLod) {
            this.ioLod.x = GLOBAL.StageX;
            this.ioLod.y = GLOBAL.StageY;
            this.ioLod.setSize(GLOBAL.StageWidth, GLOBAL.StageHeight);
        }
        this.m_InfoLayer.visible = true;
        this.ioFadeGround();
        this.m_ScrollingCanvas.x = this.AdjustHorizontalBounds(this.m_ScrollingCanvas.x | 0);
        this.m_ScrollingCanvas.y = this.AdjustVerticalBounds(this.m_ScrollingCanvas.y | 0);
        this.AdjustCenterPoint();
        this.SetMousedoverCellGraphic(null);
        this.SetSelectedCellGraphic(null);
        this.UpdateMap(true);
    }

    private AdjustHorizontalBounds(param1: int): int {
        // (Inferno-only, 17 December, the user's "make the side wrap": the map goes on round, no edge to stop at)
        if (GLOBAL.INFERNO_ONLY) {
            return param1;
        }
        let _loc2_: number = 0;
        _loc2_ = (MapRoom3CellGraphic.HEX_WIDTH * this.m_ScrollingCanvas.scaleX) | 0;
        // (Inferno-only, 16 December: the cell's size unrounded: 0.75, 0.35 and 0.25 give fractions, and rounding them
        // 250 times over left the map's last columns and rows out of reach)
        if (GLOBAL.INFERNO_ONLY) {
            _loc2_ = MapRoom3CellGraphic.HEX_WIDTH * this.m_ScrollingCanvas.scaleX;
        }
        let _loc3_: int = (GLOBAL.StageX + _loc2_ * 1.5) | 0;
        let _loc4_: int = (GLOBAL.StageX + GLOBAL.StageWidth - this.m_MapData.mapWidth * _loc2_ - _loc2_ * 2) | 0;
        if (param1 > _loc3_) {
            param1 = _loc3_;
        }
        if (param1 < _loc4_) {
            param1 = _loc4_;
        }
        return param1;
    }

    private AdjustVerticalBounds(param1: int): int {
        if (GLOBAL.INFERNO_ONLY) {
            return param1;
        }
        let _loc2_: number = 0;
        let _loc3_: number = 0;
        _loc2_ = (MapRoom3CellGraphic.HEX_HEIGHT * this.m_ScrollingCanvas.scaleY) | 0;
        _loc3_ = (MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * this.m_ScrollingCanvas.scaleY) | 0;
        if (GLOBAL.INFERNO_ONLY) {
            _loc2_ = MapRoom3CellGraphic.HEX_HEIGHT * this.m_ScrollingCanvas.scaleY;
            _loc3_ = MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * this.m_ScrollingCanvas.scaleY;
        }
        let _loc4_: int = (GLOBAL.StageY + _loc2_ * 2) | 0;
        let _loc5_: int = (GLOBAL.StageY + GLOBAL.StageHeight - this.m_MapData.mapHeight * _loc3_ - _loc2_ * 3 + _loc3_) | 0;
        if (param1 > _loc4_) {
            param1 = _loc4_;
        }
        if (param1 < _loc5_) {
            param1 = _loc5_;
        }
        return param1;
    }

    /** Inferno-only: the ground's colour while its picture is still loading. */
    public static readonly IO_GROUND: uint = 0x3A1E15;

    private DrawBackground(): void {
        // (Inferno-only, 16 December: the ground picture may arrive after the window is made (the white the user saw on
        // 16 December was no ground at all): taken when it is there, a plain dark ground until then)
        if (GLOBAL.INFERNO_ONLY && this.m_BackgroundImage == null) {
            this.m_BackgroundImage = MapRoom3TileSetManager.instance.currentBackground;
            if (this.m_BackgroundImage == null) {
                this.graphics.clear();
                this.graphics.beginFill(MapRoom3Window.IO_GROUND, 1);
                this.graphics.drawRect(GLOBAL.StageX, GLOBAL.StageY, GLOBAL.StageWidth, GLOBAL.StageHeight);
                this.graphics.endFill();
                return;
            }
        }
        if (this.m_BackgroundImage == null) {
            return;
        }
        let _loc1_: Matrix = new Matrix();
        _loc1_.translate(this.m_ScrollingCanvas.x / this.m_ScrollingCanvas.scaleX % this.m_BackgroundImage.width, this.m_ScrollingCanvas.y / this.m_ScrollingCanvas.scaleY % this.m_BackgroundImage.height);
        _loc1_.scale(this.m_ScrollingCanvas.scaleX, this.m_ScrollingCanvas.scaleY);
        this.graphics.clear();
        this.graphics.beginBitmapFill(this.m_BackgroundImage, _loc1_, true);
        this.graphics.drawRect(GLOBAL.StageX, GLOBAL.StageY, GLOBAL.StageWidth, GLOBAL.StageHeight);
        this.graphics.endFill();
    }

    private DrawRangeAlphaLayer(param1: Sprite): void {
        param1.graphics.clear();
        param1.graphics.beginFill(16777215, MapRoom3Window.RANGE_LAYER_ALPHA);
        param1.graphics.drawRect((GLOBAL.StageX - this.m_ScrollingCanvas.x) / this.m_ScrollingCanvas.scaleX, (GLOBAL.StageY - this.m_ScrollingCanvas.y) / this.m_ScrollingCanvas.scaleY, GLOBAL.StageWidth / this.m_ScrollingCanvas.scaleX, GLOBAL.StageHeight / this.m_ScrollingCanvas.scaleY);
        param1.graphics.endFill();
    }
}
