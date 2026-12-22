import * as as3 from "as3";
import { int, uint } from "as3";
import { Bitmap, BitmapData, DisplayObject, Graphics, Shape, Sprite } from "flash/display";
import { BitmapFilterQuality, GlowFilter } from "flash/filters";
import { ColorTransform, Point } from "flash/geom";
import { TextField, TextFormat, TextFormatAlign } from "flash/text";
import { ALLIANCES, EnumBaseRelationship, EnumYardType, IoFormat, MapRoom3, MapRoom3AssetCache, MapRoom3Cell, MapRoom3TileSetManager, MapRoomManager, SpriteData, SpriteSheetAnimation , KEYS, GLOBAL, IoMr3Wrap, IoMr3Filters, IoMr3Stance, LOGIN } from "@game";

export class MapRoom3CellGraphic extends Sprite {
    static {
        as3.fields(this, { m_Cell: null, m_TileBitmap: null, m_BackgroundLayer: null, m_CellOverlayLayer: null, m_RangeLayer: null, m_RangeGlowLayer: null, m_HighlightLayer: null, m_IconLayer: null, m_LineLayer: null, m_InfoLayer: null, m_Hitbox: null, m_BuffEffect: null, m_CellIndex: 0, m_Selected: false, m_Mousedover: false, ioBuff: null, ioBuffFrames: null, ioDrawnKey: null, ioMainIcon: null, ioFire: null, ioFireFrames: null, ioFirePhase: 0, ioShield: null });
    }

    public static readonly HEX_WIDTH: number = 104;

    public static readonly HEX_HEIGHT: number = 68;

    public static readonly HEX_HEIGHT_OVERLAP: number = 50;

    /** Inferno-only (17 December): the hover and pick ring on the ground: its size, and its centre's height in the hex. */
    private static readonly IO_RING_W: number = 96;

    private static readonly IO_RING_H: number = 36;

    private static readonly IO_RING_Y: number = 42;

    /** ioFoot's answers by picture. */
    private static readonly IO_FEET: Map<BitmapData, any> = new Map();

    /**
     * A picture's foot: the middle of its opaque bottom rows ({ cx, by: the last opaque row, w: their width }), in the
     * picture's pixels; null when it has none. Once a picture.
     */
    /**
     * The place's own picture's foot (ioFoot). 17 December, admintester's #152/#153, "the wrong thing gets the hover
     * circle": a defender's picture has its barrier (bones) beside it on the side towards its place, below the tower,
     * so its foot was the barrier's: the plain defender's picture (the same frame, the tower alone) gives the tower's.
     */
    private ioMainFoot(): any {
        let bmd: BitmapData = this.ioMainIcon.bitmapData;
        if (this.m_Cell && this.m_Cell.cellType == EnumYardType.FORTIFICATION) {
            let plain: BitmapData = MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION);
            if (plain && plain.width == bmd.width && plain.height == bmd.height) {
                bmd = plain;
            }
        }
        return MapRoom3CellGraphic.ioFoot(bmd);
    }

    private static ioFoot(bmd: BitmapData): any {
        if (MapRoom3CellGraphic.IO_FEET.has(bmd)) {
            return MapRoom3CellGraphic.IO_FEET.get(bmd);
        }
        let out: any = null;
        try {
            let w: int = bmd.width | 0;
            let h: int = bmd.height | 0;
            let bottom: int = -1;
            let top: int = -1;
            for (let y: int = h - 1; y >= 0 && bottom < 0; y--) {
                for (let x: int = 0; x < w; x += 2) {
                    if ((bmd.getPixel32(x, y) >>> 24) > 60) {
                        bottom = y;
                        break;
                    }
                }
            }
            for (let y: int = 0; y < h && top < 0; y++) {
                for (let x: int = 0; x < w; x += 2) {
                    if ((bmd.getPixel32(x, y) >>> 24) > 60) {
                        top = y;
                        break;
                    }
                }
            }
            if (bottom >= 0 && top >= 0) {
                // the base: the bottom fifth of what is drawn
                let from: int = Math.max(top, bottom - Math.max(4, ((bottom - top) * 0.2) | 0)) | 0;
                let minX: int = w;
                let maxX: int = -1;
                for (let y: int = from; y <= bottom; y++) {
                    for (let x: int = 0; x < w; x++) {
                        if ((bmd.getPixel32(x, y) >>> 24) > 60) {
                            if (x < minX) {
                                minX = x;
                            }
                            if (x > maxX) {
                                maxX = x;
                            }
                        }
                    }
                }
                if (maxX >= minX) {
                    out = { "cx": (minX + maxX + 1) * 0.5, "by": bottom + 1, "w": maxX - minX + 1 };
                }
            }
        } catch (e) {
            out = null;
        }
        MapRoom3CellGraphic.IO_FEET.set(bmd, out);
        return out;
    }

    public static readonly HEX_EDGE_LENGTH: number = 36;

    private static readonly CONNECTING_LINE_THICKNESS: number = 2.5;

    private static readonly CONNECTING_LINE_ALPHA: number = 0.5;

    private static readonly CONNECTING_LINE_BLUE: uint = 42495;

    private static readonly CONNECTING_LINE_RED: uint = 16711680;

    private static readonly CONNECTING_LINE_NEUTRAL: uint = 16777215;

    public static DEBUG_DISPLAY: boolean = false;

    public static DRAW_CONNECTING_LINES_ON_MOUSEOVER: boolean = false;
    private m_Cell: MapRoom3Cell;
    private m_TileBitmap: Bitmap;
    private m_BackgroundLayer: Sprite;
    private m_CellOverlayLayer: Sprite;
    private m_RangeLayer: Sprite;
    private m_RangeGlowLayer: Sprite;
    private m_HighlightLayer: Sprite;

    /** Inferno-only: the place's own picture in m_IconLayer (DrawTile), for the ring round its foot. */
    private ioMainIcon: Bitmap = null;
    private m_IconLayer: Sprite;
    private m_LineLayer: Sprite;
    private m_InfoLayer: Sprite;
    private m_Hitbox: Sprite;
    private m_BuffEffect: SpriteSheetAnimation;
    private m_CellIndex: int;
    private m_Selected: boolean;
    private m_Mousedover: boolean;

    public $ctor(): void {
        super.$ctor();
        // (22 December: all but the pictures' layer made when something first goes in them (ioLayer), and that one put in
        // when it has a picture (ioPrune): most cells are empty ground, and a layout of the map is some 600 of these, six
        // Sprites each for nothing, made, put in, taken out and cleared away)
        if (!GLOBAL.INFERNO_ONLY) {
            this.m_BackgroundLayer = this.ioLayer(null);
            this.addChild(this.m_BackgroundLayer);
            this.m_CellOverlayLayer = this.ioLayer(null, true);
            this.m_RangeLayer = this.ioLayer(null);
            this.m_RangeGlowLayer = this.ioLayer(null);
            this.m_HighlightLayer = this.ioLayer(null);
            this.addChild(this.m_HighlightLayer);
        }
        this.m_IconLayer = new Sprite();
        this.m_IconLayer.mouseEnabled = false;
        this.m_IconLayer.mouseChildren = false;
        if (!GLOBAL.INFERNO_ONLY) {
            this.addChild(this.m_IconLayer);
        }
        if (!GLOBAL.INFERNO_ONLY) {
            this.m_LineLayer = this.ioLayer(null);
        }
        this.m_Hitbox = new Sprite();
        MapRoom3CellGraphic.DrawProceduralHexagon(this.m_Hitbox.graphics, 16711680, 0);
        this.hitArea = this.m_Hitbox;
        this.m_Hitbox.mouseEnabled = false;
        this.addChild(this.m_Hitbox);
        if (!GLOBAL.INFERNO_ONLY) {
            this.m_InfoLayer = this.ioLayer(null);
        }
    }

    /** `l`, or a new layer that takes no pointer (`plain`: as Flash makes it) when there is none yet. */
    private ioLayer(l: Sprite, plain: boolean = false): Sprite {
        if (l == null) {
            l = new Sprite();
            if (!plain) {
                l.mouseEnabled = false;
                l.mouseChildren = false;
            }
        }
        return l;
    }

    /**
     * Inferno-only (16 December night, Map Room 3's drag): where a part of this place goes on a layer of the map: its
     * block of that layer (MapRoom3Window.ioChunk), drawn once and kept as one picture.
     */
    private ioOn(layer: Sprite): Sprite {
        return GLOBAL.INFERNO_ONLY ? MapRoom3.mapRoom3Window.ioChunk(layer, this.x, this.y) : layer;
    }

    /** Inferno-only: the reach's edge, a white line as MR2's (17 December, the user's; no masks or knocked-out glows:
     * MapRoom3Window's reach layers). */
    public static readonly IO_REACH_EDGE: uint = 0xFFFFFF;

    private static DrawProceduralRangeHexagon(param1: Graphics, param2: uint, param3: number, param4: number, param5: number, param6: number, ioEdge: boolean = false): void {
        if (ioEdge) {
            // (16 December: as thick on screen at every zoom; zoomed out, 3 was under a pixel)
            let ioS: number = MapRoom3.mapRoom3Window ? Math.max(0.25, MapRoom3.mapRoom3Window.ioDrawScale) : 1;
            param1.lineStyle(3 / ioS, MapRoom3CellGraphic.IO_REACH_EDGE, ioS < 0.7 ? 1 : 0.85);
        } else {
            param1.lineStyle(0, 0, 0);
            param1.beginFill(param2, param3);
        }
        param1.moveTo(-(param4 * 2) + param6, -param6);
        param1.lineTo(-param4 - param6, -param5 + param6);
        param1.curveTo(-param4, -param5, -param4 + 2 * param6, -param5);
        param1.lineTo(param4 - 2 * param6, -param5);
        param1.curveTo(param4, -param5, param4 + param6, -param5 + param6);
        param1.lineTo(param4 * 2 - param6, -param6);
        param1.curveTo(param4 * 2, 0, param4 * 2 - param6, param6);
        param1.lineTo(param4 + param6, param5 - param6);
        param1.curveTo(param4, param5, param4 - 2 * param6, param5);
        param1.lineTo(-param4 + 2 * param6, param5);
        param1.curveTo(-param4, param5, -param4 - param6, param5 - param6);
        param1.lineTo(-(param4 * 2) + param6, param6);
        param1.curveTo(-(param4 * 2), 0, -(param4 * 2) + param6, -param6);
        if (!ioEdge) {
            param1.endFill();
        }
    }

    private static DrawProceduralHexagon(param1: Graphics, param2: uint, param3: number = 0.5, param4: Point = null): void {
        let _loc5_: int = !(!param4) ? param4.x | 0 : 0;
        let _loc6_: int = !(!param4) ? param4.y | 0 : 0;
        param1.lineStyle(0, 0, 0);
        param1.beginFill(param2, param3);
        param1.moveTo(_loc5_ + 52, _loc6_ + 0);
        param1.lineTo(_loc5_ + 104, _loc6_ + 17);
        param1.lineTo(_loc5_ + 104, _loc6_ + 50);
        param1.lineTo(_loc5_ + 52, _loc6_ + 68);
        param1.lineTo(_loc5_ + 0, _loc6_ + 50);
        param1.lineTo(_loc5_ + 0, _loc6_ + 17);
        param1.lineTo(_loc5_ + 52, _loc6_ + 0);
        param1.endFill();
    }

    private static DrawProceduralEllipse(param1: Graphics, param2: uint, param3: number = 0.5, param4: Point = null, ioEdge: boolean = false): void {
        let _loc5_: int = !(!param4) ? param4.x | 0 : MapRoom3CellGraphic.HEX_WIDTH | 0;
        let _loc6_: int = !(!param4) ? param4.y | 0 : MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP | 0;
        if (ioEdge) {
            param1.lineStyle(3, MapRoom3CellGraphic.IO_REACH_EDGE, 0.85);
            param1.drawEllipse(0, 0, _loc5_, _loc6_);
            return;
        }
        param1.lineStyle(0, 0, 0);
        param1.beginFill(param2, param3);
        param1.drawEllipse(0, 0, _loc5_, _loc6_);
        param1.endFill();
    }

    public get cell(): MapRoom3Cell {
        return this.m_Cell;
    }

    public get cellIndex(): int {
        return this.m_CellIndex;
    }

    public set cellIndex(param1: int) {
        this.m_CellIndex = param1;
    }

    public Clear(): void {
        this.setMapCell(null);
        this.ResetChildren();
        // (Inferno-only: a layer with nothing in it isn't a child (ioPrune))
        if (this.m_BackgroundLayer) {
            if (this.m_BackgroundLayer.parent == this) {
                this.removeChild(this.m_BackgroundLayer);
            }
            this.m_BackgroundLayer = null;
        }
        if (this.m_HighlightLayer) {
            if (this.m_HighlightLayer.parent == this) {
                this.removeChild(this.m_HighlightLayer);
            }
            this.m_HighlightLayer = null;
        }
        if (this.m_IconLayer) {
            if (this.m_IconLayer.parent == this) {
                this.removeChild(this.m_IconLayer);
            }
            this.m_IconLayer = null;
        }
        if (this.m_Hitbox) {
            this.removeChild(this.m_Hitbox);
            this.m_Hitbox = null;
        }
    }

    public redrawTile(): void {
        this.DrawTile();
    }

    private ResetChildren(): void {
        let _loc1_: Bitmap = null;
        if (this.m_TileBitmap) {
            this.m_TileBitmap.parent.removeChild(this.m_TileBitmap);
            this.m_TileBitmap = null;
        }
        if (this.m_BackgroundLayer) {
            while (this.m_BackgroundLayer.numChildren > 0) {
                this.m_BackgroundLayer.removeChildAt(0);
            }
        }
        if (this.m_CellOverlayLayer) {
            while (this.m_CellOverlayLayer.numChildren > 0) {
                _loc1_ = as3.as(this.m_CellOverlayLayer.removeChildAt(0), Bitmap);
                if (_loc1_ != null) {
                    _loc1_.bitmapData = null;
                }
            }
            if (this.m_CellOverlayLayer.parent) {
                this.m_CellOverlayLayer.parent.removeChild(this.m_CellOverlayLayer);
            }
        }
        this.ClearRangeLayer();
        this.ClearLineLayer();
        if (this.m_IconLayer) {
            while (this.m_IconLayer.numChildren > 0) {
                _loc1_ = as3.as(this.m_IconLayer.removeChildAt(0), Bitmap);
                if (_loc1_ != null) {
                    _loc1_.bitmapData = null;
                }
            }
        }
        if (this.m_InfoLayer) {
            while (this.m_InfoLayer.numChildren > 0) {
                this.m_InfoLayer.removeChildAt(0);
            }
            if (this.m_InfoLayer.parent) {
                this.m_InfoLayer.parent.removeChild(this.m_InfoLayer);
            }
        }
        if (this.m_BuffEffect) {
            this.m_BuffEffect.spriteData = null;
            this.m_BuffEffect = null;
        }
        if (this.ioFire != null) {
            if (this.ioFire.parent) {
                this.ioFire.parent.removeChild(this.ioFire);
            }
            this.ioFire = null;
            this.ioFireFrames = null;
        }
        if (this.ioBuff != null && this.ioBuff.parent) {
            this.ioBuff.parent.removeChild(this.ioBuff);
        }
        this.ioBuff = null;
        this.ioBuffFrames = null;
    }

    private ClearRangeLayer(): void {
        if (this.m_RangeLayer) {
            this.m_RangeLayer.graphics.clear();
            if (this.m_RangeLayer.parent) {
                this.m_RangeLayer.parent.removeChild(this.m_RangeLayer);
            }
        }
        if (this.m_RangeGlowLayer) {
            this.m_RangeGlowLayer.graphics.clear();
            if (this.m_RangeGlowLayer.parent) {
                this.m_RangeGlowLayer.parent.removeChild(this.m_RangeGlowLayer);
            }
        }
    }

    private ClearLineLayer(): void {
        if (this.m_LineLayer) {
            while (this.m_LineLayer.numChildren > 0) {
                this.m_LineLayer.removeChildAt(0);
            }
            if (this.m_LineLayer.parent) {
                this.m_LineLayer.parent.removeChild(this.m_LineLayer);
            }
        }
    }

    /** Inferno-only: the map's tick count, the stronghold lights' frame (all lit in step: MapRoom3Window.TickFast). */
    public static ioBuffTick: int = 0;

    /** Inferno-only: the lights' frame now, of `n` (every other one, changed every other tick: TickFast). */
    public static ioBuffFrame(n: int): int {
        return n > 0 ? (((MapRoom3CellGraphic.ioBuffTick >> 1) * 2) % n) | 0 : 0;
    }

    /**
     * Inferno-only (17 December, the user's "Allow some things to either be on fire or just random fires here and there
     * in mr3, animated and realistic"): this cell's fire, if it has one (ioAddFire): about one bone field or boulder in
     * three burning, now and then a fire on open ground, and every wrecked place. Its frames shown in turn with the lights'
     * tick, each fire at its own point of its loop; hidden zoomed out, where it would be a speck and only cost drawing.
     */
    private ioFire: Bitmap;
    private ioFireFrames: any[];
    private ioFirePhase: int;

    /** The fires show from this zoom in (MapRoom3Window.ioDrawScale). */
    private static readonly IO_FIRE_MIN_SCALE: number = 0.62;

    /** The cell's fixed number for its fire (another than the ground patches' ioLook hash). */
    private ioFireHash(): int {
        let x: int = this.m_Cell.cellX | 0;
        let y: int = this.m_Cell.cellY | 0;
        let h: int = (Math.imul(x + 17, 0x2545F491) ^ Math.imul(y + 101, 0x9E3779B1)) | 0;
        h = Math.imul(h ^ (h >>> 15), 0x85EBCA6B) | 0;
        return (h ^ (h >>> 13)) & 0x7FFFFFFF;
    }

    /**
     * A fire of kind (MapRoom3AssetCache.IO_FIRES: 0 ground, 1 a prop, 2 a wrecked place) with its foot at (fx, fy) in
     * `layer`'s coordinates, at scale k.
     */
    private ioAddFire(kind: int, layer: Sprite, fx: number, fy: number, k: number = 1): void {
        // (17 December, near midnight, the user's "Make several variations of the fire in size and shape": one of its
        // kind's sheets (a low patch, a tall column, a spread...), at its own size (80-120%, a wrecked place's 90-110%:
        // it stays on its wreck) and burning to the left or the right, all fixed by the cell)
        let h: int = this.ioFireHash();
        let vs: any[] = MapRoom3AssetCache.IO_FIRES[kind];
        if (!vs || !layer) {
            return;
        }
        let v: int = (h >>> 5) % vs.length;
        let frames: any[] = MapRoom3AssetCache.instance.ioFireFrames(kind, v);
        if (!frames) {
            return;
        }
        let f: any[] = vs[v];
        k *= kind == 2 ? 0.9 + ((h >>> 9) % 5) * 0.05 : 0.8 + ((h >>> 9) % 9) * 0.05;
        let flip: boolean = ((h >>> 14) & 1) == 1;
        this.ioFireFrames = frames;
        this.ioFirePhase = h % frames.length;
        this.ioFire = new Bitmap(frames[this.ioFirePhase]);
        this.ioFire.scaleX = flip ? -k : k;
        this.ioFire.scaleY = k;
        // (each sheet's foot: the ground fires' at 86% of the frame, a prop's at 95%: fire.py)
        let foot: number = kind == 1 ? 0.95 : 0.86;
        let w: number = (f[1] as number) * k;
        this.ioFire.x = Math.round(fx - w * 0.5 + (flip ? w : 0));
        this.ioFire.y = Math.round(fy - (f[2] as number) * k * foot);
        this.ioFire.visible = MapRoom3.mapRoom3Window == null || MapRoom3.mapRoom3Window.ioDrawScale >= MapRoom3CellGraphic.IO_FIRE_MIN_SCALE;
        layer.addChild(this.ioFire);
    }

    /** Inferno-only: a stronghold's light, a picture of the frames cut once (ioBuffFrames), shown in turn. */
    private ioBuff: Bitmap;
    private ioBuffFrames: any[];

    public TickFast(): void {
        if (this.ioFire != null) {
            let show: boolean = MapRoom3.mapRoom3Window == null || MapRoom3.mapRoom3Window.ioDrawScale >= MapRoom3CellGraphic.IO_FIRE_MIN_SCALE;
            if (this.ioFire.visible != show) {
                this.ioFire.visible = show;
            }
            if (show) {
                let n: int = this.ioFireFrames.length;
                let fb: BitmapData = this.ioFireFrames[(((MapRoom3CellGraphic.ioBuffTick >> 1) + this.ioFirePhase) % n + n) % n];
                if (this.ioFire.bitmapData != fb) {
                    this.ioFire.bitmapData = fb;
                }
            }
        }
        // (Inferno-only, 16 December night, Map Room 3's drag: a light's frame shown is one of the frames cut once, all in
        // step, not each light's own picture copied out of the sheet every tick (90 of them zoomed out, a new picture each
        // time a place came into view))
        // (17 December night: a new frame every other tick, every other frame of the sheet: the same speed, and half the
        // drawing. The lights lie under the places, so each new frame drew again all the map's layers over 30 lights'
        // boxes, a third of the screen, every tick, the map standing still: most of an idle frame's drawing)
        if (this.ioBuff != null) {
            let f: BitmapData = this.ioBuffFrames[MapRoom3CellGraphic.ioBuffFrame(this.ioBuffFrames.length)];
            if (this.ioBuff.bitmapData != f) {
                this.ioBuff.bitmapData = f;
            }
            return;
        }
        if (this.m_BuffEffect != null) {
            this.m_BuffEffect.update();
            if (this.m_Cell != null) {
                this.m_Cell.currentBuffEffectFrame = this.m_BuffEffect.currentFrame;
            }
        }
    }

    /**
     * Inferno-only (16 December night, the user's "dragging around on MR3 is slow"): only the layers with something in
     * them are the place's children (its ground, its pictures, then its ring over them), and its hit area isn't drawn
     * (it still takes the pointer: hitArea). Most cells are empty ground: each moved the map's whole drawing through
     * four empty layers and an unseen hexagon, every frame of a drag (700 of them zoomed out).
     */
    private ioPrune(): void {
        if (!GLOBAL.INFERNO_ONLY) {
            return;
        }
        let at: int = 0;
        let parts: any[] = [this.m_BackgroundLayer, this.m_BackgroundLayer != null && this.m_BackgroundLayer.numChildren > 0, this.m_IconLayer, this.m_IconLayer != null && this.m_IconLayer.numChildren > 0, this.m_HighlightLayer, this.m_HighlightLayer != null && this.m_Cell != null && (this.m_Selected || this.m_Mousedover)];
        for (let i: int = 0; i < parts.length; i += 2) {
            let l: Sprite = parts[i];
            if (l == null) {
                continue;
            }
            if (parts[i + 1]) {
                if (l.parent != this) {
                    this.addChildAt(l, at);
                } else if (this.getChildIndex(l) != at) {
                    this.setChildIndex(l, at);
                }
                at++;
            } else if (l.parent == this) {
                this.removeChild(l);
            }
        }
        if (this.m_Hitbox != null) {
            this.m_Hitbox.visible = false;
        }
    }

    /** Inferno-only (22 December): the part of ioLook that is the same for every place. */
    private static ioLookAll(): string {
        return ALLIANCES._allianceID + "," + LOGIN._playerID + "," + MapRoom3CellGraphic.ioScaleKey() + (MapRoom3AssetCache.instance.areAssetsLoaded ? "," : "-,") + (MapRoom3TileSetManager.instance.currentBackground != null ? "b" : "") + (MapRoom3TileSetManager.instance.ioTilesLoaded ? ",f" : ",-f") + IoMr3Filters.version + (IoFormat.colourBlind ? ",cb," : ",");
    }

    /** Inferno-only: ioLook when the place was last drawn (MapRoom3Window.UpdateMap). */
    public ioDrawnKey: string;

    /**
     * Inferno-only (16 December night, the user's "dragging around on MR3 is slow"): all that the place's drawing goes by
     * (DrawTile): its data, its reach, its strongholds' and, for a wall, its neighbours', the zoom, your alliance, the
     * pictures loaded. A refresh of the map (a batch of cells, while the map is dragged about once a second) draws again
     * only the places whose look changed; it drew every place again (1,100 zoomed out).
     */
    public ioLook(): string {
        let c: MapRoom3Cell = this.m_Cell;
        if (c == null) {
            return "";
        }
        // (22 December: what the rest is worked out of, once each: the header (its place, height and kind), the data's
        // fields (levels, reach, damage; tribe, stance, locked, protection, wrecked), not each of those again by name: a
        // third of the time, for every place at every batch of cells)
        let d: any = (c as any).m_CellData;
        let left: number = c.ioProtEnds > 0 ? c.ioProtEnds - GLOBAL.Timestamp() : 0;
        let k: string = MapRoom3CellGraphic.ioLookAll() + (c as any).m_CellHeaderBitField + (d ? "," + d.m_Name + "," + d.m_AllianceId + "," + d.m_BaseId + "," + d.m_UserId + "," + d.m_CellDataBitField1 + "," + d.m_CellDataBitField2 : "-") + (c.isInAttackRange ? ",r" : ",") + (c.hasCellsInAttackRange ? "h" : "") + "," + c.ioIntel + "," + c.ioUnderAttack + "," + (left > 0 && left <= 3600 ? Math.ceil(left / 60) : 0);
        let holds: any = c.inRangeOfStrongholds;
        if (holds != null) {
            for (let i: int = 0; i < holds.length; i++) {
                let s: any = holds[i];
                k += "|s" + (s.m_CellHeaderBitField & 262143) + "," + s.userID + "," + s.wildMonsterTribeId;
            }
        }
        if (c.cellType == EnumYardType.FORTIFICATION) {
            for (let dy: int = -1; dy <= 1; dy++) {
                for (let dx: int = -1; dx <= 1; dx++) {
                    let n: MapRoom3Cell = as3.as(MapRoomManager.instance.FindCell(c.cellX + dx, c.cellY + dy), MapRoom3Cell);
                    k += "|n" + (n ? n.cellType + "," + n.userID + "," + n.wildMonsterTribeId + "," + n.DoesContainDisplayableBase() : "-");
                }
            }
        }
        return k;
    }

    private DrawTile(): void {
        if (GLOBAL.INFERNO_ONLY) {
            this.ioDrawnKey = this.ioLook();
        }
        this.ResetChildren();
        if (this.m_Cell == null) {
            this.ioPrune();
            return;
        }
        this.DrawBackgroundLayer();
        this.DrawHighlightLayer();
        this.DrawRangeLayer();
        this.DrawConnectingLines();
        if (this.m_Cell.DoesContainDisplayableBase() == false) {
            this.ioPrune();
            return;
        }
        // (Inferno-only, 17 December: the map's filters (IoMr3Filters): a place left out not drawn, or faded)
        let ioF: number = GLOBAL.INFERNO_ONLY ? IoMr3Filters.look(this.m_Cell) : 1;
        if (ioF <= 0) {
            this.ioPrune();
            return;
        }
        this.DrawCellOverlayLayer();
        this.DrawIconLayer();
        this.ioPrune();
        this.DrawInfoLayer();
        this.DrawDamageBarLayer();
        if (GLOBAL.INFERNO_ONLY) {
            for (let l of [this.m_IconLayer, this.m_CellOverlayLayer, this.m_InfoLayer, (this as any).m_DamageBarLayer, (this as any).ioBuff]) {
                if (l) {
                    l.alpha = ioF;
                }
            }
        }
    }

    /** Inferno-only: a lava lake's filler cells' altitude (the seeds are 81-88) */
    public static readonly IO_LAKE_FILL: int = 89;

    private DrawBackgroundLayer(): void {
        // (Inferno-only, 16 December: a lava lake's cells other than its seed draw nothing, the seed's picture covers them)
        if (GLOBAL.INFERNO_ONLY && this.m_Cell.cellHeight >= MapRoom3CellGraphic.IO_LAKE_FILL && this.m_Cell.cellHeight < MapRoom3TileSetManager.BORDER_CELL_HEIGHT - 1) {
            return;
        }
        let _loc1_: any = MapRoom3TileSetManager.instance.GetTileToDrawForCell(this.m_Cell, this.m_CellIndex);
        if (Boolean(_loc1_) && Boolean(_loc1_.bmd)) {
            this.m_TileBitmap = new Bitmap(_loc1_.bmd);
            this.m_TileBitmap.x = (MapRoom3CellGraphic.HEX_WIDTH - this.m_TileBitmap.width) * 0.5;
            this.m_TileBitmap.y = this.m_TileBitmap.height > MapRoom3CellGraphic.HEX_HEIGHT ? MapRoom3CellGraphic.HEX_HEIGHT - this.m_TileBitmap.height : (MapRoom3CellGraphic.HEX_HEIGHT - this.m_TileBitmap.height) * 0.5;
            // (a lava lake's picture: centred on its seed, not stood on the cell's foot)
            if (GLOBAL.INFERNO_ONLY && this.m_Cell.cellHeight >= MapRoom3CellGraphic.IO_LAKE_FILL - 8 && this.m_Cell.cellHeight < MapRoom3CellGraphic.IO_LAKE_FILL) {
                this.m_TileBitmap.y = (MapRoom3CellGraphic.HEX_HEIGHT - this.m_TileBitmap.height) * 0.5;
                // (loop 4: half of them mirrored, by the cell, so two lakes of a picture don't look stamped)
                if ((((this.m_Cell.cellX * 73856093) ^ (this.m_Cell.cellY * 19349663)) & 0x10) != 0) {
                    this.m_TileBitmap.scaleX = -1;
                    this.m_TileBitmap.x += this.m_TileBitmap.width;
                }
            }
            if (this.m_Cell.isBlocked == false) {
                // (Inferno-only, 16 December, the critics': the ground's patches all one size, in rows: each a little bigger
                // or smaller, and half of them turned round, by the cell)
                if (GLOBAL.INFERNO_ONLY) {
                    let hsh: int = ((this.m_Cell.cellX * 73856093) ^ (this.m_Cell.cellY * 19349663)) & 0x7FFFFFFF;
                    let k: number = 0.86 + (hsh % 7) * 0.05;
                    let flip: boolean = ((hsh >> 4) & 1) == 1;
                    let w0: number = this.m_TileBitmap.width;
                    let h0: number = this.m_TileBitmap.height;
                    let cx: number = this.m_TileBitmap.x + w0 * 0.5;
                    let by: number = this.m_TileBitmap.y + h0;
                    this.m_TileBitmap.scaleX = flip ? -k : k;
                    this.m_TileBitmap.scaleY = k;
                    this.m_TileBitmap.x = cx - w0 * k * 0.5 + (flip ? w0 * k : 0);
                    this.m_TileBitmap.y = by - h0 * k;
                }
                this.m_TileBitmap.x += this.x;
                this.m_TileBitmap.y += this.y;
                this.ioOn(MapRoom3.mapRoom3Window.baseLayer).addChild(this.m_TileBitmap);
                // (17 December: about one bone field (altitude 50-59) or boulder (60-69) in three burning, flames over
                // its middle, on the same layer just over it)
                let alt: int = this.m_Cell.cellHeight;
                if (GLOBAL.INFERNO_ONLY && alt >= 50 && alt < 70 && !this.m_Cell.DoesContainDisplayableBase() && this.ioFireHash() % 3 == 0) {
                    let tw: number = Math.abs(this.m_TileBitmap.width);
                    let th: number = this.m_TileBitmap.height;
                    let left: number = this.m_TileBitmap.scaleX < 0 ? this.m_TileBitmap.x - tw : this.m_TileBitmap.x;
                    this.ioAddFire(1, MapRoom3.mapRoom3Window.ioFireLayer, left + tw * (0.42 + (this.ioFireHash() % 17) / 100), this.m_TileBitmap.y + th * 0.78, Math.max(0.9, Math.min(1.35, tw / 85)));
                }
            } else {
                this.m_BackgroundLayer = this.ioLayer(this.m_BackgroundLayer);
                this.m_BackgroundLayer.addChild(this.m_TileBitmap);
            }
        }
        // (17 December: now and then a fire on open ground (a cell with no patch, no place, no lake): about one in 30)
        if (GLOBAL.INFERNO_ONLY && this.m_TileBitmap == null && this.ioFire == null && this.m_Cell.cellHeight < 32 && !this.m_Cell.DoesContainDisplayableBase() && !this.m_Cell.isBlocked && this.ioFireHash() % 30 == 7) {
            this.ioAddFire(0, MapRoom3.mapRoom3Window.ioFireLayer, this.x + MapRoom3CellGraphic.HEX_WIDTH * 0.5 + (this.ioFireHash() % 21) - 10, this.y + MapRoom3CellGraphic.HEX_HEIGHT * 0.62);
        }
    }

    private DrawCellOverlayLayer(): void {
        if (this.m_Cell.cellType == EnumYardType.FORTIFICATION) {
            return;
        }
        this.m_CellOverlayLayer = this.ioLayer(this.m_CellOverlayLayer, true);
        // (Inferno-only, 19 December, #9: a player's place glows in its stance's colour (IoMr3Stance): your alliance's light
        // blue, friendly green, hostile red, other alliances yellow, no alliance white; the server called anyone in no
        // alliance an enemy, and the map glowed red with them)
        if (GLOBAL.INFERNO_ONLY && !this.m_Cell.isOwnedByWildMonster && this.m_Cell.userID > 0 && this.m_Cell.relationship != EnumBaseRelationship.k_RELATIONSHIP_SELF && !this.m_Cell.isOwnedByPlayer) {
            let st: int = IoMr3Stance.of(this.m_Cell);
            let asset: string = st == IoMr3Stance.FRIENDLY ? MapRoom3AssetCache.CELL_OVERLAY_GLOW_GREEN : st == IoMr3Stance.HOSTILE ? MapRoom3AssetCache.CELL_OVERLAY_GLOW_RED : MapRoom3AssetCache.CELL_OVERLAY_GLOW_YELLOW;
            let bmd: BitmapData = st == IoMr3Stance.ALLY || st == IoMr3Stance.NONE ? MapRoom3CellGraphic.ioGlowIn(IoMr3Stance.colour(st)) : MapRoom3AssetCache.instance.GetAsset(asset);
            if (bmd) {
                let glow: Bitmap = new Bitmap(bmd);
                this.m_CellOverlayLayer.addChild(glow);
                if (st == IoMr3Stance.HOSTILE && !this.m_Cell.isInAttackRange) {
                    glow.alpha = 0.2;
                }
            }
            return;
        }
        switch (this.m_Cell.relationship) {
            case EnumBaseRelationship.k_RELATIONSHIP_SELF:
                this.m_CellOverlayLayer.addChild(new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_OVERLAY_GLOW_BLUE)));
                // (Inferno-only: your places' glow as big as their pictures zoomed out, so home is found from afar)
                if (GLOBAL.INFERNO_ONLY && MapRoom3CellGraphic.ioIconScale(this.m_Cell.cellType) != 1) {
                    let ioK: number = MapRoom3CellGraphic.ioIconScale(this.m_Cell.cellType) * 1.15;
                    let ioG: DisplayObject = this.m_CellOverlayLayer.getChildAt(this.m_CellOverlayLayer.numChildren - 1);
                    ioG.scaleX = ioG.scaleY = ioK;
                    ioG.x = MapRoom3CellGraphic.HEX_WIDTH * (1 - ioK) * 0.5;
                    ioG.y = MapRoom3CellGraphic.HEX_HEIGHT * (1 - ioK) * 0.5;
                }
                break;
            case EnumBaseRelationship.k_RELATIONSHIP_ALLY:
                this.m_CellOverlayLayer.addChild(new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_OVERLAY_GLOW_GREEN)));
                break;
            case EnumBaseRelationship.k_RELATIONSHIP_NEUTRAL:
                this.m_CellOverlayLayer.addChild(new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_OVERLAY_GLOW_YELLOW)));
                break;
            case EnumBaseRelationship.k_RELATIONSHIP_ENEMY:
                this.m_CellOverlayLayer.addChild(new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_OVERLAY_GLOW_RED)));
                // (Inferno-only: softer on the red ground for the tribes' own yards, which are everywhere; and (16 December,
                // the critics') fainter still out of reach, so the red says what you can hit)
                if (GLOBAL.INFERNO_ONLY && this.m_Cell.isOwnedByWildMonster) {
                    // (loop 4: out of reach almost none: the red said "a target" everywhere, a haze over the map)
                    this.m_CellOverlayLayer.getChildAt(this.m_CellOverlayLayer.numChildren - 1).alpha = this.m_Cell.isInAttackRange ? 0.6 : 0.1;
                } else if (GLOBAL.INFERNO_ONLY && !this.m_Cell.isInAttackRange) {
                    this.m_CellOverlayLayer.getChildAt(this.m_CellOverlayLayer.numChildren - 1).alpha = 0.2;
                }
                break;
            case EnumBaseRelationship.k_RELATIONSHIP_NONE:
            default:
                return;
        }
        this.ioOn(MapRoom3.mapRoom3Window.cellOverlayLayer).addChild(this.m_CellOverlayLayer);
        this.m_CellOverlayLayer.x = this.x;
        this.m_CellOverlayLayer.y = this.y;
    }

    private DrawRangeLayer(): void {
        this.DrawRoundedHexagonalRange();
    }

    private DrawTiledOvalsRange(): void {
        let _loc1_: Point = null;
        if (this.m_Cell.isInAttackRange == false) {
            return;
        }
        _loc1_ = new Point(MapRoom3CellGraphic.HEX_WIDTH * 1.25, MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * 1.25);
        this.m_RangeLayer = this.ioLayer(this.m_RangeLayer);
        this.m_RangeGlowLayer = this.ioLayer(this.m_RangeGlowLayer);
        let _loc2_: number = this.x + MapRoom3CellGraphic.HEX_WIDTH * 0.5 - _loc1_.x * 0.5;
        let _loc3_: number = this.y + MapRoom3CellGraphic.HEX_HEIGHT * 0.5 - _loc1_.y * 0.5;
        this.m_RangeLayer.x = _loc2_;
        this.m_RangeLayer.y = _loc3_;
        this.m_RangeGlowLayer.x = _loc2_;
        this.m_RangeGlowLayer.y = _loc3_;
        MapRoom3CellGraphic.DrawProceduralEllipse(this.m_RangeLayer.graphics, 16777215, 1, _loc1_);
        MapRoom3CellGraphic.DrawProceduralEllipse(this.m_RangeGlowLayer.graphics, 16777215, 1, _loc1_);
        MapRoom3.mapRoom3Window.rangeLayer.addChild(this.m_RangeLayer);
        MapRoom3.mapRoom3Window.rangeGlowLayer.addChild(this.m_RangeGlowLayer);
    }

    private DrawTiledHexagonsRange(): void {
        if (this.m_Cell.isInAttackRange == false) {
            return;
        }
        this.m_RangeLayer = this.ioLayer(this.m_RangeLayer);
        this.m_RangeGlowLayer = this.ioLayer(this.m_RangeGlowLayer);
        this.m_RangeLayer.x = this.x;
        this.m_RangeLayer.y = this.y;
        this.m_RangeGlowLayer.x = this.x;
        this.m_RangeGlowLayer.y = this.y;
        MapRoom3CellGraphic.DrawProceduralHexagon(this.m_RangeLayer.graphics, 16777215, 1);
        MapRoom3CellGraphic.DrawProceduralHexagon(this.m_RangeGlowLayer.graphics, 16777215, 1);
        MapRoom3.mapRoom3Window.rangeLayer.addChild(this.m_RangeLayer);
        MapRoom3.mapRoom3Window.rangeGlowLayer.addChild(this.m_RangeGlowLayer);
    }

    private DrawCircularRange(): void {
        let _loc1_: int = 0;
        let _loc2_: Point = null;
        if (this.m_Cell.hasCellsInAttackRange == false && (this.m_Mousedover == false || this.m_Cell.attackRange < 2)) {
            return;
        }
        _loc1_ = this.m_Cell.attackRange;
        _loc2_ = new Point(MapRoom3CellGraphic.HEX_WIDTH + _loc1_ * MapRoom3CellGraphic.HEX_WIDTH * 2, MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP + _loc1_ * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * 2);
        this.m_RangeLayer = this.ioLayer(this.m_RangeLayer);
        this.m_RangeGlowLayer = this.ioLayer(this.m_RangeGlowLayer);
        let _loc3_: number = this.x + MapRoom3CellGraphic.HEX_WIDTH * 0.5 - _loc2_.x * 0.5;
        let _loc4_: number = this.y + MapRoom3CellGraphic.HEX_HEIGHT * 0.5 - _loc2_.y * 0.5;
        this.m_RangeLayer.x = _loc3_;
        this.m_RangeLayer.y = _loc4_;
        this.m_RangeGlowLayer.x = _loc3_;
        this.m_RangeGlowLayer.y = _loc4_;
        MapRoom3CellGraphic.DrawProceduralEllipse(this.m_RangeLayer.graphics, 16777215, 1, _loc2_);
        MapRoom3CellGraphic.DrawProceduralEllipse(this.m_RangeGlowLayer.graphics, 16777215, 1, _loc2_, GLOBAL.INFERNO_ONLY);
        if (this.m_Cell.hasCellsInAttackRange == true) {
            MapRoom3.mapRoom3Window.rangeLayer.addChild(this.m_RangeLayer);
            MapRoom3.mapRoom3Window.rangeGlowLayer.addChild(this.m_RangeGlowLayer);
        } else {
            MapRoom3.mapRoom3Window.mouseoverRangeLayer.addChild(this.m_RangeLayer);
            MapRoom3.mapRoom3Window.mouseoverRangeGlowLayer.addChild(this.m_RangeGlowLayer);
        }
    }

    private DrawRoundedHexagonalRange(): void {
        if (this.m_Cell.hasCellsInAttackRange == false && (this.m_Mousedover == false || this.m_Cell.attackRange < 2)) {
            return;
        }
        // (Inferno-only, 17 December: one's own places' reach is drawn by the map, all together, as the hexes it covers
        // under one outline: MapRoom3Window.ioDrawReach, IoMr3Reach.drawHex)
        if (GLOBAL.INFERNO_ONLY && this.m_Cell.hasCellsInAttackRange == true) {
            return;
        }
        let _loc1_: int = this.m_Cell.attackRange;
        if (_loc1_ < 2) {
            this.DrawCircularRange();
            return;
        }
        let _loc2_: number = _loc1_ == 2 ? MapRoom3CellGraphic.HEX_WIDTH * 0.25 : MapRoom3CellGraphic.HEX_WIDTH * 0.5;
        let _loc3_: number = _loc1_ * MapRoom3CellGraphic.HEX_WIDTH * 0.5 + MapRoom3CellGraphic.HEX_WIDTH * 0.25;
        let _loc4_: number = _loc1_ * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP + MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * 0.5;
        this.m_RangeLayer = this.ioLayer(this.m_RangeLayer);
        this.m_RangeGlowLayer = this.ioLayer(this.m_RangeGlowLayer);
        let _loc5_: number = this.x + MapRoom3CellGraphic.HEX_WIDTH * 0.5;
        let _loc6_: number = this.y + MapRoom3CellGraphic.HEX_HEIGHT * 0.5;
        this.m_RangeLayer.x = _loc5_;
        this.m_RangeLayer.y = _loc6_;
        this.m_RangeGlowLayer.x = _loc5_;
        this.m_RangeGlowLayer.y = _loc6_;
        MapRoom3CellGraphic.DrawProceduralRangeHexagon(this.m_RangeLayer.graphics, 16777215, 1, _loc3_, _loc4_, _loc2_);
        MapRoom3CellGraphic.DrawProceduralRangeHexagon(this.m_RangeGlowLayer.graphics, 16777215, 1, _loc3_, _loc4_, _loc2_, GLOBAL.INFERNO_ONLY);
        if (this.m_Cell.hasCellsInAttackRange == true) {
            MapRoom3.mapRoom3Window.rangeLayer.addChild(this.m_RangeLayer);
            MapRoom3.mapRoom3Window.rangeGlowLayer.addChild(this.m_RangeGlowLayer);
        } else {
            MapRoom3.mapRoom3Window.mouseoverRangeLayer.addChild(this.m_RangeLayer);
            MapRoom3.mapRoom3Window.mouseoverRangeGlowLayer.addChild(this.m_RangeGlowLayer);
        }
    }

    private DrawIconLayer(): void {
        this.ioShield = null;
        let _loc3_: Bitmap = null;
        let _loc4_: Bitmap = null;
        let _loc1_: Bitmap = null;
        let _loc2_: boolean = false;
        switch (this.m_Cell.cellType) {
            case EnumYardType.PLAYER:
                _loc1_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(this.m_Cell.isDestroyed ? MapRoom3AssetCache.CELL_ICON_PLAYER_BASE : MapRoom3AssetCache.CELL_ICON_PLAYER_BASE));
                _loc2_ = this.IsFullyFortified();
                if (this.m_Cell.hasDamageProtection) {
                    this.DrawDamageProtectionIcon();
                }
                break;
            case EnumYardType.RESOURCE:
                _loc1_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(this.m_Cell.isDestroyed ? MapRoom3AssetCache.CELL_ICON_RESOURCE_CELL : MapRoom3AssetCache.CELL_ICON_RESOURCE_CELL));
                _loc2_ = this.IsFullyFortified();
                break;
            case EnumYardType.STRONGHOLD:
                _loc1_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(this.m_Cell.isDestroyed ? MapRoom3AssetCache.CELL_ICON_STRONGHOLD : MapRoom3AssetCache.CELL_ICON_STRONGHOLD));
                _loc2_ = this.IsFullyFortified();
                break;
            case EnumYardType.FORTIFICATION:
                if (this.m_Cell.isDestroyed) {
                    _loc1_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION));
                } else {
                    _loc1_ = this.GetFortificationIconToDisplay();
                    this.DrawFortificationLightIcon();
                }
                break;
            case EnumYardType.EMPTY:
                if (this.m_Cell.isOwnedByWildMonster) {
                    // (Inferno-only: the tribe's own Under Hall: MapRoom3AssetCache.ioWildMonsterBase)
                    let ioTribeBase: BitmapData = GLOBAL.INFERNO_ONLY ? MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.ioWildMonsterBase(this.m_Cell.wildMonsterTribeId)) : null;
                    _loc1_ = new Bitmap(ioTribeBase || MapRoom3AssetCache.instance.GetAsset(this.m_Cell.isDestroyed ? MapRoom3AssetCache.CELL_ICON_WILD_MONSTER_BASE : MapRoom3AssetCache.CELL_ICON_WILD_MONSTER_BASE));
                }
        }
        if (_loc2_) {
            _loc3_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FULLY_FORTIFIED_FRONT));
            _loc3_.x = Math.round((MapRoom3CellGraphic.HEX_WIDTH - _loc3_.width) * 0.5);
            _loc3_.y = Math.round((MapRoom3CellGraphic.HEX_HEIGHT - _loc3_.height) * 0.5);
            this.m_IconLayer.addChildAt(_loc3_, 0);
        }
        if (_loc1_ != null) {
            _loc1_.x = Math.round((MapRoom3CellGraphic.HEX_WIDTH - _loc1_.width) * 0.5);
            _loc1_.y = Math.round((MapRoom3CellGraphic.HEX_HEIGHT - _loc1_.height) * 0.5);
            // (Inferno-only, 17 December, late, admintester's #174/#175: "resource outpost (stronghold) should be moved up
            // to be centered in the hexagon art around it": inside the full barrier, its foot on the ring's middle)
            if (GLOBAL.INFERNO_ONLY && _loc2_) {
                _loc1_.y -= MapRoom3CellGraphic.IO_IN_BARRIER_UP;
            }
            this.m_IconLayer.addChildAt(_loc1_, 0);
        }
        // (Inferno-only, 17 December: the place's own picture, for the ring round its foot: DrawHighlightLayer)
        this.ioMainIcon = _loc1_;
        // (Inferno-only, 17 December, late, admintester's #173: "damage bubble isnt sitting correctly": the bubble round
        // the place's picture, its floor on the picture's foot, not on the middle of the cell)
        if (GLOBAL.INFERNO_ONLY && this.ioShield && _loc1_ != null && _loc1_.bitmapData != null) {
            let sf: any = this.ioMainFoot();
            if (sf) {
                this.ioShield.x = Math.round(_loc1_.x + sf.cx - this.ioShield.width * 0.5);
                this.ioShield.y = Math.round(_loc1_.y + sf.by - MapRoom3CellGraphic.IO_SHIELD_FLOOR);
            }
        }
        // (17 December: a wrecked place burning, over its picture, its foot on the picture's)
        if (GLOBAL.INFERNO_ONLY && this.m_Cell.isDestroyed && _loc1_ != null && _loc1_.bitmapData != null) {
            let ft: any = MapRoom3CellGraphic.ioFoot(_loc1_.bitmapData);
            let fx: number = ft ? _loc1_.x + ft.cx : MapRoom3CellGraphic.HEX_WIDTH * 0.5;
            let fy: number = ft ? _loc1_.y + ft.by - 4 : MapRoom3CellGraphic.HEX_HEIGHT * 0.7;
            // (on the fires' layer over the places, in the map's coordinates; the place's picture's scale doesn't change
            // zoomed in, where the fires show)
            this.ioAddFire(2, MapRoom3.mapRoom3Window.ioFireTopLayer, this.x + this.m_IconLayer.x + fx * this.m_IconLayer.scaleX, this.y + this.m_IconLayer.y + fy * this.m_IconLayer.scaleY, ft ? Math.max(0.6, Math.min(1.1, ft.w / 70)) : 0.9);
        }
        if (_loc2_) {
            (_loc4_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FULLY_FORTIFIED_BACK))).x = Math.round((MapRoom3CellGraphic.HEX_WIDTH - _loc4_.width) * 0.5);
            _loc4_.y = Math.round((MapRoom3CellGraphic.HEX_HEIGHT - _loc4_.height) * 0.5);
            this.m_IconLayer.addChildAt(_loc4_, 0);
        }
        // (Inferno-only, 18 December, admintester's #191: a defender not yours beside a place of yours has a purple light,
        // in your strongholds' range or not)
        if ((this.m_Cell.isInRangeOfStronghold || GLOBAL.INFERNO_ONLY && this.m_Cell.ioHurtsMine()) && !MapRoom3.mapRoom3Window.IsZoomedOut()) {
            this.DrawBuffedEffect();
        }
        // (Inferno-only, 16 December, the critics': zoomed out the places were specks among the ground's patches: the
        // places bigger (strongholds most, defenders not: there are many), the patches faded, MapRoom3Window.ioFadeGround)
        if (GLOBAL.INFERNO_ONLY && MapRoom3.mapRoom3Window) {
            let k: number = MapRoom3CellGraphic.ioIconScale(this.m_Cell.cellType);
            if (k != 1) {
                this.m_IconLayer.scaleX = this.m_IconLayer.scaleY = k;
                this.m_IconLayer.x = MapRoom3CellGraphic.HEX_WIDTH * (1 - k) * 0.5;
                this.m_IconLayer.y = MapRoom3CellGraphic.HEX_HEIGHT * (1 - k) * 0.5;
            } else {
                this.m_IconLayer.scaleX = this.m_IconLayer.scaleY = 1;
                this.m_IconLayer.x = this.m_IconLayer.y = 0;
            }
            // (18 December, admintester's #177: half the places' defenders turned a little round their place)
            let ioTurn: number[] = this.ioDefenderShift();
            if (ioTurn) {
                this.m_IconLayer.x += ioTurn[0];
                this.m_IconLayer.y += ioTurn[1];
            }
            // (16 December, loop 3, the critics': zoomed out, what is out of your reach is drawn dimmer, so the reach
            // reads as a light on what you can hit; your own and your friends' places as they are)
            this.ioApplyDim();
        }
    }

    /**
     * Inferno-only: zoomed out, what is out of your reach drawn dimmer (below). (18 December, night: by itself, so a zoom
     * between the two steps only sets it again, not each place drawn again: ioScaleKey)
     */
    public ioApplyDim(): void {
        if (!this.m_Cell || !this.m_IconLayer || !MapRoom3.mapRoom3Window) {
            return;
        }
        // (16 December, loop 3, the critics': zoomed out, what is out of your reach is drawn dimmer, so the reach
        // reads as a light on what you can hit; your own and your friends' places as they are)
        let dim: boolean = MapRoom3.mapRoom3Window.ioDrawScale <= 0.76 && !this.m_Cell.isInAttackRange && (this.m_Cell.relationship == EnumBaseRelationship.k_RELATIONSHIP_ENEMY || this.m_Cell.relationship == EnumBaseRelationship.k_RELATIONSHIP_NEUTRAL || this.m_Cell.isOwnedByWildMonster || this.m_Cell.cellType == EnumYardType.FORTIFICATION && this.m_Cell.relationship != EnumBaseRelationship.k_RELATIONSHIP_SELF && this.m_Cell.relationship != EnumBaseRelationship.k_RELATIONSHIP_ALLY);
        // (faded, not tinted: a tint draws each picture through a layer of its own every frame, seconds a frame with
        // hundreds on screen)
        // (18 December, 72's #178, "when viewing in far all the buildings become half visible - they should stay full
        // visible": no longer faded; the reach's outline and fill say what you can hit)
        let a: number = 1;
        if (this.m_IconLayer.alpha != a) {
            this.m_IconLayer.alpha = a;
        }
    }

    /**
     * Inferno-only (18 December, night, "improving MR3 performance"): the zoom as far as a place's drawing goes: from
     * 0.7 in (the two near steps) it is drawn the same (names, no level discs, pictures their own size; the dimming is
     * ioApplyDim's); further out, the zoom itself (the discs and the home's ring are kept the same size on screen, the
     * pictures grow). Every place was drawn again at each zoom between the near steps.
     */
    public static ioScaleKey(): string {
        let s: number = MapRoom3.mapRoom3Window ? MapRoom3.mapRoom3Window.ioDrawScale : 1;
        return s >= 0.7 ? "near" : String(Math.round(s * 1000));
    }

    /** Inferno-only: how much bigger a place's picture is drawn at the map's zoom. */
    public static ioIconScale(type: int): number {
        let s: number = MapRoom3.mapRoom3Window ? MapRoom3.mapRoom3Window.ioDrawScale : 1;
        if (s > 0.5 || type == EnumYardType.FORTIFICATION) {
            return 1;
        }
        let big: boolean = type == EnumYardType.STRONGHOLD || type == EnumYardType.PLAYER;
        // (16 December, loop 3: grows smoothly with the zoom, and less at the farthest: at 2 the eggs ran into a mass)
        let t: number = Math.max(0, Math.min(1, (0.55 - s) / 0.3));
        return 1 + t * (big ? 0.75 : 0.5);
    }

    /**
     * Inferno-only (18 December, admintester's #177: "50% of the 3 defenders around the outposts should be in this
     * orientation and the other 50% should be slightly rotated"): a defender of a resource place or stronghold whose
     * place is one of the half picked by its cell (ioTurned), its picture moved as if its place's three defenders were
     * turned 16 degrees round it (clockwise): [dx, dy] in the map's pixels; null for the rest. Only the pictures move;
     * the cells (and where to click) stay.
     */
    private ioDefenderShift(): number[] {
        if (!GLOBAL.INFERNO_ONLY || !this.m_Cell || this.m_Cell.cellType != EnumYardType.FORTIFICATION) {
            return null;
        }
        let x: int = this.m_Cell.cellX;
        let y: int = this.m_Cell.cellY;
        let odd: boolean = (y & 1) == 1;
        // (a defender stands east, north-west or south-west of its place (the server's getDefenderCoords): its place is
        // west, south-east or north-east of it)
        let ways: any[] = [[-1, 0], [odd ? 1 : 0, 1], [odd ? 1 : 0, -1]];
        for (let w of ways) {
            let c: MapRoom3Cell = as3.as(MapRoomManager.instance.FindCell(x + w[0], y + w[1]), MapRoom3Cell);
            if (c == null || (c.cellType != EnumYardType.RESOURCE && c.cellType != EnumYardType.STRONGHOLD)) {
                continue;
            }
            if (!MapRoom3CellGraphic.ioTurned(c.cellX, c.cellY)) {
                return null;
            }
            // from the place to this defender, in the map's pixels; rows squashed (a row is 50 high, a true hex's 90)
            let px: number = (x + w[0]) * MapRoom3CellGraphic.HEX_WIDTH + (((y + w[1]) & 1) == 1 ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0);
            let dx: number = x * MapRoom3CellGraphic.HEX_WIDTH + (odd ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0) - px;
            let dy: number = -w[1] * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP;
            const SQ: number = 1.8;
            const A: number = (16 * Math.PI) / 180;
            let uy: number = dy * SQ;
            let rx: number = dx * Math.cos(A) - uy * Math.sin(A);
            let ry: number = dx * Math.sin(A) + uy * Math.cos(A);
            return [Math.round(rx - dx), Math.round(ry / SQ - dy)];
        }
        return null;
    }

    /** Inferno-only (#177): whether this place's defenders are the turned half (by its cell, fixed). */
    public static ioTurned(x: int, y: int): boolean {
        let h: int = (Math.imul(x + 31, 0x9E3779B1) ^ Math.imul(y + 7, 0x85EBCA6B)) | 0;
        h = Math.imul(h ^ (h >>> 16), 0x7FEB352D) | 0;
        return ((h >>> 11) & 1) == 1;
    }

    private GetFortificationIconToDisplay(): Bitmap {
        let _loc3_: MapRoom3Cell = null;
        let _loc4_: int = 0;
        let _loc5_: int = 0;
        let _loc1_: int = this.m_Cell.cellX;
        let _loc2_: int = this.m_Cell.cellY;
        _loc4_ = (_loc1_ + 1) | 0;
        _loc5_ = _loc2_;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (this.m_Cell.DoesFortify(_loc3_)) {
            return new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_EAST));
        }
        _loc4_ = (_loc1_ - 1) | 0;
        _loc5_ = _loc2_;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (this.m_Cell.DoesFortify(_loc3_)) {
            return new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_WEST));
        }
        _loc4_ = (!(!(_loc2_ % 2)) ? _loc1_ + 1 : _loc1_) | 0;
        _loc5_ = (_loc2_ - 1) | 0;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (this.m_Cell.DoesFortify(_loc3_)) {
            return new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_NORTH_EAST));
        }
        _loc4_ = (!(!(_loc2_ % 2)) ? _loc1_ : _loc1_ - 1) | 0;
        _loc5_ = (_loc2_ - 1) | 0;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (this.m_Cell.DoesFortify(_loc3_)) {
            return new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_NORTH_WEST));
        }
        _loc4_ = (!(!(_loc2_ % 2)) ? _loc1_ + 1 : _loc1_) | 0;
        _loc5_ = (_loc2_ + 1) | 0;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (this.m_Cell.DoesFortify(_loc3_)) {
            return new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_SOUTH_EAST));
        }
        _loc4_ = (!(!(_loc2_ % 2)) ? _loc1_ : _loc1_ - 1) | 0;
        _loc5_ = (_loc2_ + 1) | 0;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (this.m_Cell.DoesFortify(_loc3_)) {
            return new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_SOUTH_WEST));
        }
        return new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION));
    }

    private IsFullyFortified(): boolean {
        let _loc3_: MapRoom3Cell = null;
        let _loc4_: int = 0;
        let _loc5_: int = 0;
        let _loc1_: int = this.m_Cell.cellX;
        let _loc2_: int = this.m_Cell.cellY;
        // (Inferno-only, 17 December, admintester's #160: "when all three defenders are taken, show all 6 sides with the
        // barrier things instead of just 3": a place has 3 defenders now (east, north-west, south-west: the server's
        // getDefenderCoords), never 6; all 3 its holder's (or all 3 its tribe's, wild) is the full barrier)
        if (GLOBAL.INFERNO_ONLY) {
            return this.m_Cell.ioDefendersGuarding() == 3;
        }
        _loc4_ = (_loc1_ + 1) | 0;
        _loc5_ = _loc2_;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (_loc3_ != null && _loc3_.DoesFortify(this.m_Cell) == false) {
            return false;
        }
        _loc4_ = (_loc1_ - 1) | 0;
        _loc5_ = _loc2_;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (_loc3_ != null && _loc3_.DoesFortify(this.m_Cell) == false) {
            return false;
        }
        _loc4_ = (!(!(_loc2_ % 2)) ? _loc1_ + 1 : _loc1_) | 0;
        _loc5_ = (_loc2_ - 1) | 0;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (_loc3_ != null && _loc3_.DoesFortify(this.m_Cell) == false) {
            return false;
        }
        _loc4_ = (!(!(_loc2_ % 2)) ? _loc1_ : _loc1_ - 1) | 0;
        _loc5_ = (_loc2_ - 1) | 0;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (_loc3_ != null && _loc3_.DoesFortify(this.m_Cell) == false) {
            return false;
        }
        _loc4_ = (!(!(_loc2_ % 2)) ? _loc1_ + 1 : _loc1_) | 0;
        _loc5_ = (_loc2_ + 1) | 0;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (_loc3_ != null && _loc3_.DoesFortify(this.m_Cell) == false) {
            return false;
        }
        _loc4_ = (!(!(_loc2_ % 2)) ? _loc1_ : _loc1_ - 1) | 0;
        _loc5_ = (_loc2_ + 1) | 0;
        _loc3_ = as3.as(MapRoomManager.instance.FindCell(_loc4_, _loc5_), MapRoom3Cell);
        if (_loc3_ != null && _loc3_.DoesFortify(this.m_Cell) == false) {
            return false;
        }
        return true;
    }

    private DrawFortificationLightIcon(): void {
        let _loc1_: Bitmap = null;
        switch (this.m_Cell.relationship) {
            case EnumBaseRelationship.k_RELATIONSHIP_SELF:
                _loc1_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_LIGHT_BLUE));
                break;
            case EnumBaseRelationship.k_RELATIONSHIP_ALLY:
                _loc1_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_LIGHT_GREEN));
                break;
            case EnumBaseRelationship.k_RELATIONSHIP_NEUTRAL:
                _loc1_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_LIGHT_YELLOW));
                break;
            case EnumBaseRelationship.k_RELATIONSHIP_ENEMY:
                _loc1_ = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_FORTIFICATION_LIGHT_RED));
                break;
            case EnumBaseRelationship.k_RELATIONSHIP_NONE:
            default:
                return;
        }
        if (_loc1_ != null) {
            _loc1_.x = Math.round((MapRoom3CellGraphic.HEX_WIDTH - _loc1_.width) * 0.5);
            _loc1_.y = Math.round((MapRoom3CellGraphic.HEX_HEIGHT - _loc1_.height) * 0.5);
            this.m_IconLayer.addChild(_loc1_);
        }
    }

    /** Inferno-only: the damage protection's bubble drawn on this place (placed on its picture's foot, DrawIconLayer). */
    private ioShield: Bitmap;

    /** Inferno-only: how far up a place's picture goes inside its full barrier (#174/#175). */
    private static readonly IO_IN_BARRIER_UP: number = 16;

    /** Inferno-only: the bubble's floor, from its picture's top (damage_protection.png: the rim's middle). */
    private static readonly IO_SHIELD_FLOOR: number = 70;

    private DrawDamageProtectionIcon(): void {
        let _loc1_: Bitmap = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_ICON_DAMAGE_PROTECTION));
        _loc1_.x = Math.round((MapRoom3CellGraphic.HEX_WIDTH - _loc1_.width) * 0.5);
        _loc1_.y = Math.round((MapRoom3CellGraphic.HEX_HEIGHT - _loc1_.height) * 0.5);
        this.m_IconLayer.addChild(_loc1_);
        this.ioShield = _loc1_;
    }

    private DrawBuffedEffect(): void {
        let _loc6_: MapRoom3Cell = null;
        let _loc1_: boolean = false;
        let _loc2_: boolean = false;
        // (22 December: none may be in range: a defender lit for a place of yours beside it, ioHurtsMine)
        let ioHolds: any = this.m_Cell.inRangeOfStrongholds || [];
        let _loc3_: uint = ioHolds.length >>> 0;
        let _loc4_: uint = 0;
        while (_loc4_ < _loc3_) {
            if ((_loc6_ = as3.vget(ioHolds, _loc4_)).isOwnedByPlayer) {
                _loc2_ = true;
            } else if (_loc6_.userID == this.m_Cell.userID && _loc6_.wildMonsterTribeId == this.m_Cell.wildMonsterTribeId) {
                _loc1_ = true;
            }
            _loc4_++;
        }
        // (Inferno-only, 18 December, the user's "Remove the tower damage bonus from strongholds - defenders control this
        // now", and admintester's #184 and #185 ("the blue highlight is wrong", "explain why some highlights are blue vs
        // red vs purple"): the lights said blue, a stronghold of yours in range (your monsters' damage bonus attacking
        // it); red, one of its holder's in range (its towers' bonus); purple, both. No towers' bonus now: no red or
        // purple. And blue only where the bonus is had: not on your own places or your alliance's, not on a player's
        // home (the server gives none there, baseLoad))
        if (GLOBAL.INFERNO_ONLY) {
            _loc1_ = false;
            if (this.m_Cell.isOwnedByPlayer || this.m_Cell.cellType == EnumYardType.PLAYER || this.m_Cell.relationship == EnumBaseRelationship.k_RELATIONSHIP_SELF || this.m_Cell.relationship == EnumBaseRelationship.k_RELATIONSHIP_ALLY) {
                _loc2_ = false;
            }
        }
        let _loc5_: SpriteData = null;
        // (#191, all of it: "highlight defenders around your own strongholds or your own resource outposts in RED ...
        // Highlight in purple instead if they also to be highlighted in blue. Once you own them turn off the highlight
        // entirely": red for a defender not yours beside a place of yours, purple where your stronghold's blue is on it too;
        // none once it's yours (ioHurtsMine: not the player's))
        let ioHurt: boolean = GLOBAL.INFERNO_ONLY && this.m_Cell.ioHurtsMine();
        if (ioHurt) {
            _loc5_ = _loc2_ ? MapRoom3AssetCache.instance.GetStrongholdBuffEffectMixed() : MapRoom3AssetCache.instance.GetStrongholdBuffEffectEnemy();
            _loc2_ = true;
        } else if (_loc2_ && _loc1_) {
            _loc5_ = MapRoom3AssetCache.instance.GetStrongholdBuffEffectMixed();
        } else if (_loc2_) {
            _loc5_ = MapRoom3AssetCache.instance.GetStrongholdBuffEffectPlayer();
        } else if (_loc1_) {
            _loc5_ = MapRoom3AssetCache.instance.GetStrongholdBuffEffectEnemy();
        }
        if (_loc5_ == null) {
            return;
        }
        if (GLOBAL.INFERNO_ONLY) {
            this.ioBuffFrames = MapRoom3AssetCache.instance.ioBuffFrames(_loc5_, MapRoom3AssetCache.STRONGHOLD_BUFF_EFFECT_TOTAL_FRAMES);
            this.ioBuff = new Bitmap(this.ioBuffFrames[MapRoom3CellGraphic.ioBuffFrame(this.ioBuffFrames.length)]);
            // (18 December, admintester's #188, "many of the blue highlights are in the wrong location": under the place's
            // picture as it is drawn, moved and sized as it is (a defender turned round its place, #177; a place drawn
            // bigger zoomed out, ioIconScale), not at the middle of its cell)
            let ioK: number = MapRoom3CellGraphic.ioIconScale(this.m_Cell.cellType);
            let ioShift: number[] = this.ioDefenderShift();
            this.ioBuff.scaleX = this.ioBuff.scaleY = ioK;
            this.ioBuff.x = this.x + MapRoom3CellGraphic.HEX_WIDTH * (1 - ioK) * 0.5 + (ioShift ? ioShift[0] : 0) + Math.round((MapRoom3CellGraphic.HEX_WIDTH - _loc5_.width) * 0.5) * ioK;
            this.ioBuff.y = this.y + MapRoom3CellGraphic.HEX_HEIGHT * (1 - ioK) * 0.5 + (ioShift ? ioShift[1] : 0) + (Math.round((MapRoom3CellGraphic.HEX_HEIGHT - _loc5_.height) * 0.5) + MapRoom3AssetCache.STRONGHOLD_BUFF_EFFECT_OFFSET_Y) * ioK;
            if (!_loc2_) {
                this.ioBuff.alpha = 0.45;
            }
            // (on the map's layer of lights, under the places: the places' blocks stay one picture each)
            MapRoom3.mapRoom3Window.ioBuffLayer.addChild(this.ioBuff);
            return;
        }
        this.m_BuffEffect = new SpriteSheetAnimation(_loc5_, MapRoom3AssetCache.STRONGHOLD_BUFF_EFFECT_TOTAL_FRAMES);
        this.m_BuffEffect.x = Math.round((MapRoom3CellGraphic.HEX_WIDTH - _loc5_.width) * 0.5);
        this.m_BuffEffect.y = Math.round((MapRoom3CellGraphic.HEX_HEIGHT - _loc5_.height) * 0.5) + MapRoom3AssetCache.STRONGHOLD_BUFF_EFFECT_OFFSET_Y;
        this.m_BuffEffect.gotoAndPlay(this.m_Cell.currentBuffEffectFrame);
        // (Inferno-only: the tribes' own strongholds' light is fainter on the red ground: their defenders are everywhere)
        if (GLOBAL.INFERNO_ONLY && !_loc2_) {
            this.m_BuffEffect.alpha = 0.45;
        }
        this.m_IconLayer.addChildAt(this.m_BuffEffect, 0);
    }

    private DrawConnectingLines(): void {
        let _loc3_: MapRoom3Cell = null;
        if (MapRoom3CellGraphic.DRAW_CONNECTING_LINES_ON_MOUSEOVER == false) {
            return;
        }
        if (this.m_Mousedover == false) {
            return;
        }
        if (this.m_Cell.isInRangeOfStronghold == false) {
            return;
        }
        this.m_LineLayer = this.ioLayer(this.m_LineLayer);
        let _loc1_: uint = this.m_Cell.inRangeOfStrongholds.length >>> 0;
        let _loc2_: uint = 0;
        while (_loc2_ < _loc1_) {
            _loc3_ = as3.vget(this.m_Cell.inRangeOfStrongholds, _loc2_);
            if (_loc3_.isOwnedByPlayer) {
                this.DrawConnectingLineTo(_loc3_, MapRoom3CellGraphic.CONNECTING_LINE_BLUE);
            } else if (_loc3_.userID == this.m_Cell.userID && _loc3_.wildMonsterTribeId == this.m_Cell.wildMonsterTribeId) {
                this.DrawConnectingLineTo(_loc3_, MapRoom3CellGraphic.CONNECTING_LINE_RED);
            } else {
                this.DrawConnectingLineTo(_loc3_, MapRoom3CellGraphic.CONNECTING_LINE_NEUTRAL);
            }
            _loc2_++;
        }
        MapRoom3.mapRoom3Window.cellOverlayLayer.addChild(this.m_LineLayer);
        this.m_LineLayer.x = this.x;
        this.m_LineLayer.y = this.y;
    }

    private DrawConnectingLineTo(param1: MapRoom3Cell, param2: uint): void {
        // (Inferno-only, 17 December: the map wraps round: the other place's copy nearest this one)
        let tx: number = param1.cellX;
        let ty: number = param1.cellY;
        if (GLOBAL.INFERNO_ONLY) {
            ty = IoMr3Wrap.nearY(ty, Math.round(this.y / MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP));
            tx = IoMr3Wrap.nearX(tx, Math.round(this.x / MapRoom3CellGraphic.HEX_WIDTH));
        }
        let _loc3_: number = Number(tx * MapRoom3CellGraphic.HEX_WIDTH + (!(!(ty % 2)) ? MapRoom3CellGraphic.HEX_WIDTH * 0.5 : 0));
        let _loc4_: number = ty * MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP;
        let _loc5_: Shape = null;
        (_loc5_ = new Shape()).graphics.lineStyle(MapRoom3CellGraphic.CONNECTING_LINE_THICKNESS, param2, MapRoom3CellGraphic.CONNECTING_LINE_ALPHA);
        _loc5_.graphics.lineTo(_loc3_ - this.x, _loc4_ - this.y);
        _loc5_.x = _loc5_.x + MapRoom3CellGraphic.HEX_WIDTH * 0.5;
        _loc5_.y = _loc5_.y + MapRoom3CellGraphic.HEX_HEIGHT * 0.5;
        this.m_LineLayer.addChild(_loc5_);
    }

    private DrawInfoLayer(): void {
        if (this.m_InfoLayer == null) {
            this.m_InfoLayer = this.ioLayer(null);
            this.m_InfoLayer.visible = !this.m_Mousedover;
        }
        if (MapRoom3.mapRoom3Window.IsZoomedOut()) {
            // (Inferno-only, 16 December, loop 3, the critics': zoomed out, the places you can hit still show their
            // level, on a small disc under them, edged in who holds them; the same size on screen at any zoom)
            if (GLOBAL.INFERNO_ONLY && this.m_Cell.isInAttackRange && this.m_Cell.baseLevel > 0 && this.m_Cell.cellType != EnumYardType.FORTIFICATION && this.m_Cell.relationship != EnumBaseRelationship.k_RELATIONSHIP_SELF && !this.m_Cell.isDestroyed) {
                this.ioDrawLevelPip();
            }
            // (loop 4, the critics': your home, a white ring and "Home", the same size on screen at any zoom)
            if (GLOBAL.INFERNO_ONLY && this.m_Cell.cellType == EnumYardType.PLAYER && this.m_Cell.relationship == EnumBaseRelationship.k_RELATIONSHIP_SELF) {
                this.ioDrawHomeMark();
            }
            return;
        }
        if (this.m_Cell.cellType == EnumYardType.FORTIFICATION && MapRoom3CellGraphic.DEBUG_DISPLAY == false) {
            return;
        }
        // (Inferno-only, 16 December, the user's: "make names on MR3 display better": a name plate)
        if (GLOBAL.INFERNO_ONLY && !MapRoom3CellGraphic.DEBUG_DISPLAY) {
            this.ioDrawNamePlate();
            return;
        }
        let _loc1_: TextField = new TextField();
        _loc1_.defaultTextFormat = new TextFormat("Verdana", 10, 16777215, true, null, null, null, null, TextFormatAlign.CENTER);
        _loc1_.width = (MapRoom3CellGraphic.HEX_WIDTH * 1.5) | 0;
        _loc1_.height = 20;
        _loc1_.x = (-MapRoom3CellGraphic.HEX_WIDTH * 0.25) | 0;
        _loc1_.y = MapRoom3CellGraphic.HEX_HEIGHT - _loc1_.height;
        if (MapRoom3CellGraphic.DEBUG_DISPLAY) {
            _loc1_.x = 0;
            _loc1_.y = 0;
            _loc1_.width = MapRoom3CellGraphic.HEX_WIDTH;
            _loc1_.height = MapRoom3CellGraphic.HEX_HEIGHT;
            _loc1_.multiline = true;
            _loc1_.wordWrap = true;
            _loc1_.htmlText = "x: " + this.m_Cell.cellX.toString() + " y: " + this.m_Cell.cellY.toString() + " h: " + this.m_Cell.cellHeight.toString() + " t: " + this.m_Cell.cellType.toString() + " rel: " + this.m_Cell.relationship.toString() + " r: " + this.m_Cell.attackRange.toString() + " in_r: " + this.m_Cell.isInAttackRange.toString();
        } else {
            _loc1_.htmlText = this.m_Cell.name + " (" + this.m_Cell.baseLevel.toString() + ")";
        }
        _loc1_.filters = [new GlowFilter(0, 1, 2, 2, 4, BitmapFilterQuality.HIGH)];
        _loc1_.x = _loc1_.x + this.x;
        _loc1_.y = _loc1_.y + this.y;
        this.m_InfoLayer.addChild(_loc1_);
        // (Inferno-only, the user's #40: Intel Network's marks, as on Map Room 2: attacked now, or protection ending
        // within the hour)
        if (GLOBAL.INFERNO_ONLY && this.m_Cell.ioIntel) {
            let left: number = this.m_Cell.ioProtEnds - GLOBAL.Timestamp();
            let mark: string = this.m_Cell.ioUnderAttack ? KEYS.Get("io_mr3_intel_attacked") : left > 0 && left <= 3600 ? KEYS.Get("io_mr3_intel_prot", { "v1": Math.max(1, Math.ceil(left / 60)) }) : "";
            if (mark) {
                let t: TextField = new TextField();
                t.defaultTextFormat = new TextFormat("Verdana", 10, this.m_Cell.ioUnderAttack ? 0xFF4A3A : 0xFFC04A, true, null, null, null, null, TextFormatAlign.CENTER);
                t.width = _loc1_.width;
                t.height = 16;
                t.x = _loc1_.x;
                t.y = _loc1_.y - 14;
                t.text = mark;
                t.filters = [new GlowFilter(0, 1, 2, 2, 4, BitmapFilterQuality.HIGH)];
                this.m_InfoLayer.addChild(t);
            }
        }
        this.ioOn(MapRoom3.mapRoom3Window.infoLayer).addChild(this.m_InfoLayer);
    }

    /** Inferno-only: the plate's edge by who holds the place (you, your alliance, a rival, a player, a tribe). */
    private ioDrawLevelPip(): void {
        let sc: number = Math.max(0.2, MapRoom3.mapRoom3Window.ioDrawScale);
        let pip: Sprite = new Sprite();
        pip.mouseEnabled = pip.mouseChildren = false;
        let g: Graphics = pip.graphics;
        g.lineStyle(2, MapRoom3CellGraphic.ioPlateEdge(this.m_Cell), 1);
        g.beginFill(0x1A0C06, 0.92);
        g.drawRoundRect(-12, -8, 24, 16, 8, 8);
        g.endFill();
        let t: TextField = new TextField();
        t.defaultTextFormat = new TextFormat("Verdana", 10, 0xFFD27A, true, null, null, null, null, TextFormatAlign.CENTER);
        t.width = 24;
        t.height = 16;
        t.x = -12;
        t.y = -8;
        t.selectable = false;
        t.text = String(this.m_Cell.baseLevel);
        pip.addChild(t);
        pip.scaleX = pip.scaleY = 1 / sc;
        let k: number = MapRoom3CellGraphic.ioIconScale(this.m_Cell.cellType);
        pip.x = this.x + MapRoom3CellGraphic.HEX_WIDTH * 0.5;
        pip.y = this.y + MapRoom3CellGraphic.HEX_HEIGHT * (0.5 + 0.42 * k);
        this.m_InfoLayer.addChild(pip);
        this.ioOn(MapRoom3.mapRoom3Window.infoLayer).addChild(this.m_InfoLayer);
    }

    private ioDrawHomeMark(): void {
        let sc: number = Math.max(0.2, MapRoom3.mapRoom3Window.ioDrawScale);
        let m: Sprite = new Sprite();
        m.mouseEnabled = m.mouseChildren = false;
        let g: Graphics = m.graphics;
        g.lineStyle(4, 0x000000, 0.45);
        g.drawEllipse(-17, -11, 34, 22);
        g.lineStyle(2, 0xFFFFFF, 0.95);
        g.drawEllipse(-17, -11, 34, 22);
        g.lineStyle();
        g.beginFill(0x10263A, 0.92);
        g.drawRoundRect(-20, 13, 40, 15, 8, 8);
        g.endFill();
        let t: TextField = new TextField();
        t.defaultTextFormat = new TextFormat("Verdana", 10, 0xBFE9FF, true, null, null, null, null, TextFormatAlign.CENTER);
        t.width = 40;
        t.height = 16;
        t.x = -20;
        t.y = 13;
        t.selectable = false;
        t.text = KEYS.Get("io_mr3_home");
        m.addChild(t);
        m.scaleX = m.scaleY = 1 / sc;
        m.x = this.x + MapRoom3CellGraphic.HEX_WIDTH * 0.5;
        m.y = this.y + MapRoom3CellGraphic.HEX_HEIGHT * 0.5;
        this.m_InfoLayer.addChild(m);
        this.ioOn(MapRoom3.mapRoom3Window.infoLayer).addChild(this.m_InfoLayer);
    }

    public static ioPlateEdge(cell: MapRoom3Cell): uint {
        // (18 December evening, the user's: as Map Room 2's, "neutral = yellow, no alliance = white, in own alliance = light
        // blue, enemy = red, friendly = green, self = blue"; 19 December, #9: the six stances, IoMr3Stance, as everywhere
        // else on the map; a tribe's plate its own brown)
        return IoMr3Stance.colour(IoMr3Stance.of(cell));
    }

    /**
     * Inferno-only (19 December, #9): the glow under a place in a colour there's no picture for (your alliance's light
     * blue, no alliance's white): the yellow glow's shape in that colour, made once per colour and kept.
     */
    private static ioGlows: Map<uint, BitmapData> = new Map();

    public static ioGlowIn(colour: uint): BitmapData {
        let kept: BitmapData = MapRoom3CellGraphic.ioGlows.get(colour);
        if (kept) {
            return kept;
        }
        let src: BitmapData = MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.CELL_OVERLAY_GLOW_YELLOW);
        if (!src) {
            return null;
        }
        let bmd: BitmapData = src.clone();
        bmd.colorTransform(bmd.rect, new ColorTransform(0, 0, 0, 1, (colour >> 16) & 255, (colour >> 8) & 255, colour & 255, 0));
        MapRoom3CellGraphic.ioGlows.set(colour, bmd);
        return bmd;
    }

    /** Inferno-only (18 December evening): `c` darker (0-1), for a plate's background in its colour. */
    private static ioShade(c: uint, k: number): uint {
        return ((Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k)) >>> 0;
    }

    /** Inferno-only: the place's stance as Map Room 2's (IoFormat.relLetter): 4 your alliance, 1 friendly, -1 hostile, 0 none. */
    public static ioStance(cell: MapRoom3Cell): int {
        return IoMr3Stance.letterStance(IoMr3Stance.of(cell));
    }

    private static ioEsc(t: string): string {
        return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    /**
     * Inferno-only (16 December, the user's: "make names on MR3 display better"): the name on a dark plate edged in the
     * colour of who holds the place (MapRoom3CellGraphic.ioPlateEdge), the alliance tag in gold, the level in amber,
     * in place of the original's small white text with a thin glow over the busy ground. Intel Network's mark above it.
     */
    private static readonly ioPlates: Map<string, any[]> = new Map();

    private ioDrawNamePlate(): void {
        let cell: MapRoom3Cell = this.m_Cell;
        let name: string = String(cell.name || "");
        let tag: string = "";
        let m: any = /^\[([^\]]{1,12})\]\s*(.*)$/.exec(name);
        if (m) {
            tag = m[1];
            name = m[2];
        }
        let mine: boolean = !cell.isOwnedByWildMonster && cell.relationship == EnumBaseRelationship.k_RELATIONSHIP_SELF;
        let maxW: int = (MapRoom3CellGraphic.HEX_WIDTH * 1.7) | 0;
        let t: TextField = new TextField();
        t.selectable = false;
        t.mouseEnabled = false;
        t.width = 400;
        t.height = 18;
        // (a long name: a size smaller, then cut short with "…", so the level always shows)
        // (22 December: a plate's words, size and width kept by what they say: laid out and measured again for every place
        // of every opening and every stretch of the map come into view, a third of laying it out; most are the few tribes')
        let letter: string = IoFormat.colourBlind ? IoFormat.relLetter(MapRoom3CellGraphic.ioStance(cell)) : "";
        let ioKey: string = cell.baseLevel + "|" + MapRoom3CellGraphic.ioPlateEdge(cell) + "|" + (cell.isOwnedByWildMonster ? 1 : 0) + "|" + letter + "|" + cell.name;
        let ioKept: any = MapRoom3CellGraphic.ioPlates.get(ioKey);
        let shown: string = name;
        let ioSize: int = 11;
        let ioHtml: string = "";
        if (ioKept) {
            t.defaultTextFormat = new TextFormat("Verdana", ioKept[1], 0xFFF3E2, true, null, null, null, null, TextFormatAlign.LEFT);
            t.htmlText = ioKept[0];
        }
        for (let pass: int = 0; pass < 40 && !ioKept; pass++) {
            let html: string = (letter ? "<font color='#" + ("00000" + MapRoom3CellGraphic.ioPlateEdge(cell).toString(16)).substr(-6) + "'>" + letter + "</font> " : "") + (tag ? "<font color='#F2C14E'>[" + MapRoom3CellGraphic.ioEsc(tag) + "]</font> " : "") + "<font color='" + (cell.isOwnedByWildMonster ? "#FFF3E2" : "#" + ("00000" + MapRoom3CellGraphic.ioPlateEdge(cell).toString(16)).substr(-6)) + "'>" + MapRoom3CellGraphic.ioEsc(shown) + "</font>" + "  <font color='#FFB347'>" + cell.baseLevel + "</font>";
            ioSize = pass == 0 ? 11 : 10;
            ioHtml = html;
            t.defaultTextFormat = new TextFormat("Verdana", ioSize, 0xFFF3E2, true, null, null, null, null, TextFormatAlign.LEFT);
            t.htmlText = html;
            if (t.textWidth + 4 <= maxW || shown.length <= 3) {
                break;
            }
            if (pass > 0) {
                shown = shown.replace(/\u2026$/, "");
                shown = shown.substr(0, shown.length - 1) + "\u2026";
            }
        }
        let tw: int = ioKept ? ioKept[2] : Math.min(maxW, Math.ceil(t.textWidth) + 4) | 0;
        // (kept once the fonts are in: measured with another before)
        if (!ioKept && (document as any).fonts && (document as any).fonts.status == "loaded") {
            if (MapRoom3CellGraphic.ioPlates.size > 1000) {
                MapRoom3CellGraphic.ioPlates.clear();
            }
            MapRoom3CellGraphic.ioPlates.set(ioKey, [ioHtml, ioSize, tw]);
        }
        t.width = tw + 2;
        let plate: Sprite = new Sprite();
        plate.mouseEnabled = false;
        plate.mouseChildren = false;
        let pw: int = (tw + 12) | 0;
        let ph: int = 17;
        let g: Graphics = plate.graphics;
        // (18 December evening, the user's "Color the background and foreground text under the outposts": a player's plate
        // in their colour, dark; a tribe's as before)
        let edge: uint = MapRoom3CellGraphic.ioPlateEdge(cell);
        g.lineStyle(1, edge, 0.95);
        g.beginFill(cell.isOwnedByWildMonster ? 0x170B06 : MapRoom3CellGraphic.ioShade(edge, 0.3), cell.isOwnedByWildMonster ? 0.78 : 0.88);
        g.drawRoundRect(0, 0, pw, ph, 8, 8);
        g.endFill();
        t.x = 5;
        t.y = -1;
        plate.addChild(t);
        plate.x = Math.round(this.x + (MapRoom3CellGraphic.HEX_WIDTH - pw) * 0.5);
        plate.y = Math.round(this.y + MapRoom3CellGraphic.HEX_HEIGHT - ph - 1);
        // (17 December, admintester's #132: "The name labels feel like they are floating over the bases, I want them to
        // sit just under instead": its top at the place's picture's foot (ioFoot), as the ring round it is)
        let foot: any = this.ioMainIcon && this.ioMainIcon.bitmapData && this.m_IconLayer ? this.ioMainFoot() : null;
        if (foot) {
            let k: number = this.m_IconLayer.scaleX || 1;
            plate.y = Math.round(this.y + this.m_IconLayer.y + (this.ioMainIcon.y + foot.by) * k - 2);
        }
        this.m_InfoLayer.addChild(plate);
        if (this.m_Cell.ioIntel) {
            let left: number = this.m_Cell.ioProtEnds - GLOBAL.Timestamp();
            let mark: string = this.m_Cell.ioUnderAttack ? KEYS.Get("io_mr3_intel_attacked") : left > 0 && left <= 3600 ? KEYS.Get("io_mr3_intel_prot", { "v1": Math.max(1, Math.ceil(left / 60)) }) : "";
            if (mark) {
                let it: TextField = new TextField();
                it.defaultTextFormat = new TextFormat("Verdana", 10, this.m_Cell.ioUnderAttack ? 0xFF4A3A : 0xFFC04A, true, null, null, null, null, TextFormatAlign.CENTER);
                it.width = MapRoom3CellGraphic.HEX_WIDTH * 1.5;
                it.height = 16;
                it.x = this.x - MapRoom3CellGraphic.HEX_WIDTH * 0.25;
                it.y = plate.y - 15;
                it.text = mark;
                it.filters = [new GlowFilter(0, 1, 2, 2, 4, BitmapFilterQuality.HIGH)];
                this.m_InfoLayer.addChild(it);
            }
        }
        this.ioOn(MapRoom3.mapRoom3Window.infoLayer).addChild(this.m_InfoLayer);
    }

    private DrawDamageBarLayer(): void {
        if (this.m_Cell.damage <= 0) {
            return;
        }
        let _loc1_: BitmapData = MapRoom3AssetCache.instance.GetDamageBarSegmentAsset(this.m_Cell.damagePercentage);
        if (_loc1_ == null) {
            return;
        }
        let _loc2_: Bitmap = new Bitmap(_loc1_);
        _loc2_.x = Math.round((MapRoom3CellGraphic.HEX_WIDTH - _loc2_.width) * 0.5);
        this.m_IconLayer.addChild(_loc2_);
    }

    private DrawHighlightLayer(): void {
        if (this.m_HighlightLayer == null) {
            if (!this.m_Selected && !this.m_Mousedover || !this.m_IconLayer) {
                this.ioPrune();
                return;
            }
            this.m_HighlightLayer = this.ioLayer(null);
        }
        this.m_HighlightLayer.graphics.clear();
        this.ioPrune();
        this.m_HighlightLayer.x = 0;
        this.m_HighlightLayer.y = MapRoom3CellGraphic.HEX_HEIGHT * 0.5 - MapRoom3CellGraphic.HEX_HEIGHT_OVERLAP * 0.5;
        // (Inferno-only, loop 5, the critics': an ember ring under the chosen place, not a flat pale disc on the lava)
        if (GLOBAL.INFERNO_ONLY && (this.m_Selected || this.m_Mousedover)) {
            // (16 December, the user's: "the circle that goes over things ... as you hover over them is broken for
            // everything except for outpost defenders": it was under the place's picture, which covers it but for the
            // small defenders: drawn over the picture now, a ring only, so the picture shows through)
            if (this.m_IconLayer && this.m_IconLayer.parent == this && this.m_HighlightLayer.parent == this && this.getChildIndex(this.m_HighlightLayer) < this.getChildIndex(this.m_IconLayer)) {
                this.setChildIndex(this.m_HighlightLayer, this.getChildIndex(this.m_IconLayer));
            }
            // (17 December, the user's: "make the circle around your hover better so it doesnt seem like it is a high circle
            // but just right": a ring on the ground round the place's foot, flatter (as the ground is seen) and lower; its
            // far half, behind the place, only faint, so it doesn't run across the picture as a halo; its near half full)
            let gr: Graphics = this.m_HighlightLayer.graphics;
            // (round the picture's own foot, the opaque bottom of the place's picture (ioFoot), as wide as its base; else
            // the hex's middle)
            let rw: number = MapRoom3CellGraphic.IO_RING_W;
            let cx: number = MapRoom3CellGraphic.HEX_WIDTH * 0.5;
            let footY: number = MapRoom3CellGraphic.IO_RING_Y + MapRoom3CellGraphic.IO_RING_H * 0.3;
            let foot: any = this.ioMainIcon && this.ioMainIcon.bitmapData && this.m_IconLayer ? this.ioMainFoot() : null;
            if (foot) {
                let k: number = this.m_IconLayer.scaleX || 1;
                cx = this.m_IconLayer.x + (this.ioMainIcon.x + foot.cx) * k;
                footY = this.m_IconLayer.y + (this.ioMainIcon.y + foot.by) * k;
                rw = Math.max(44, Math.min(104, foot.w * k * 1.2));
            }
            let rx: number = rw * 0.5;
            let ry: number = rw * MapRoom3CellGraphic.IO_RING_H / MapRoom3CellGraphic.IO_RING_W * 0.5;
            // (the ring's near edge a little below the foot: the place stands inside it)
            let cy: number = footY - ry * 0.55 - this.m_HighlightLayer.y;
            let sel: boolean = this.m_Selected;
            let ring = (from: number, to: number, width: number, colour: uint, alpha: number): void => {
                gr.lineStyle(width, colour, alpha);
                const STEPS: int = 24;
                for (let k: int = 0; k <= STEPS; k++) {
                    let t: number = from + (to - from) * k / STEPS;
                    let px: number = cx + Math.cos(t) * rx;
                    let py: number = cy + Math.sin(t) * ry;
                    if (k == 0) {
                        gr.moveTo(px, py);
                    } else {
                        gr.lineTo(px, py);
                    }
                }
            };
            // far half (angles pi .. 2 pi: the top of the ellipse), faint
            ring(Math.PI, Math.PI * 2, sel ? 4 : 3, 0x2A0E04, sel ? 0.2 : 0.14);
            ring(Math.PI, Math.PI * 2, sel ? 2 : 1.5, sel ? 0xFFB050 : 0xFF9A40, sel ? 0.38 : 0.28);
            // near half (0 .. pi), full, with its dark edge
            ring(0, Math.PI, sel ? 5 : 4, 0x2A0E04, sel ? 0.55 : 0.42);
            ring(0, Math.PI, sel ? 2.5 : 2, sel ? 0xFFB050 : 0xFF9A40, sel ? 1 : 0.88);
            gr.lineStyle();
            return;
        }
        if (this.m_Selected) {
            MapRoom3CellGraphic.DrawProceduralEllipse(this.m_HighlightLayer.graphics, 16777215, 0.5);
        } else if (this.m_Mousedover) {
            MapRoom3CellGraphic.DrawProceduralEllipse(this.m_HighlightLayer.graphics, 16777215, 0.3);
        }
    }

    public setMapCell(param1: MapRoom3Cell): void {
        if (this.m_Cell != null && this.m_Cell.cellGraphic == this) {
            this.m_Cell.cellGraphic = null;
        }
        this.m_Cell = param1;
        if (this.m_Cell != null) {
            this.m_Cell.cellGraphic = this;
        }
        this.DrawTile();
    }

    public set mousedover(param1: boolean) {
        if (this.m_Mousedover != param1) {
            this.m_Mousedover = param1;
            this.DrawHighlightLayer();
            this.ClearRangeLayer();
            this.DrawRangeLayer();
            this.ClearLineLayer();
            this.DrawConnectingLines();
            if (this.m_InfoLayer) {
                this.m_InfoLayer.visible = !this.m_Mousedover;
            }
        }
    }

    public set selected(param1: boolean) {
        if (this.m_Selected != param1) {
            this.m_Selected = param1;
            this.DrawHighlightLayer();
        }
    }
}
