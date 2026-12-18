import * as as3 from "as3";
import { ASObject, Vector, int } from "as3";
import { Event, IOErrorEvent, SecurityErrorEvent } from "flash/events";
import { Point } from "flash/geom";
import { URLLoader, URLRequest, URLRequestHeader, URLRequestMethod, URLVariables } from "flash/net";
import { Dictionary } from "flash/utils";
import { BASE, BookmarksManager, FriendPicker, GLOBAL, IMapRoom, IMapRoomCell, LOGIN, MapRoom3AssetCache, MapRoom3Cell, MapRoom3Data, MapRoom3TileSetManager, MapRoom3Window, MapRoom3WindowHUD, MapRoomManager, UI2 , KEYS, MESSAGE, URLLoaderApi } from "@game";

export class MapRoom3 extends ASObject implements IMapRoom {
    static {
        as3.implement(this, [IMapRoom]);
        as3.fields(this, { ioCachedOpen: false, m_HeightMapLoader: null, m_MapRoom3Data: null, m_CurrentBookmarkData: null, m_LastCenterPoint: null, m_WorldID: 0, m_Open: false });
    }

    private static m_MapRoom3Window: MapRoom3Window = null;

    private static m_MapRoom3WindowHUD: MapRoom3WindowHUD = null;
    private m_HeightMapLoader: URLLoader;
    private m_MapRoom3Data: MapRoom3Data;
    private m_CurrentBookmarkData: any;
    private m_LastCenterPoint: Point;
    private m_WorldID: int;
    private m_Open: boolean;

    public $ctor(headerUrl?: string): void {
        this.m_CurrentBookmarkData = {};
        super.$ctor();
        if (headerUrl != null) {
            let req: URLRequest = new URLRequest(headerUrl);
            req.method = URLRequestMethod.POST;
            req.data = new URLVariables();
            req.requestHeaders.push(new URLRequestHeader("Authorization", "Bearer " + LOGIN.token));

            this.m_HeightMapLoader = new URLLoader(req);
            this.m_HeightMapLoader.addEventListener(Event.COMPLETE, as3.bind(this, this.OnHeightMapLoaded), false, 0, true);
            this.m_HeightMapLoader.addEventListener(IOErrorEvent.IO_ERROR, as3.bind(this, this.OnHeightMapLoadFailed), false, 0, true);
            this.m_HeightMapLoader.addEventListener(IOErrorEvent.NETWORK_ERROR, as3.bind(this, this.OnHeightMapLoadFailed), false, 0, true);
            this.m_HeightMapLoader.addEventListener(SecurityErrorEvent.SECURITY_ERROR, as3.bind(this, this.OnHeightMapLoadFailed), false, 0, true);
            // (Inferno-only, admintester's #187: with a kept copy of the last opening, the map is made from it now, not
            // once the header has come; the header, when it comes, brings it up to date, OnHeightMapLoaded)
            if (GLOBAL.INFERNO_ONLY) {
                let kept: any = MapRoom3Data.ioCacheLoad();
                if (kept) {
                    this.ioOpenFromCache(kept);
                }
            }
        }
    }

    /** Inferno-only (#187): made from the kept copy; the header asked for still. */
    private ioCachedOpen: boolean;

    private ioHeaderFrom(serverData: any): void {
        this.m_CurrentBookmarkData = serverData.io_bookmarks || {};
        MapRoom3.ioWorld = String(serverData.world || "");
        MapRoom3.ioRules = serverData.io_rules || null;
    }

    private ioOpenFromCache(kept: any): void {
        let header: any = {};
        for (let k in kept.header) {
            header[k] = kept.header[k];
        }
        this.ioCachedOpen = true;
        this.ioHeaderFrom(header);
        this.m_MapRoom3Data = new MapRoom3Data(header);
        this.m_MapRoom3Data.LoadInitialCellData(this.m_LastCenterPoint);
    }

    /**
     * Inferno-only (#187): the header come behind a map made from the kept copy. The same map (its size, the world, the
     * home): its rules taken, its bookmarks put in place of the kept ones if they differ (another device may have
     * changed them: a save here would otherwise put the old ones back), kept for the next time. Not the same (the home
     * moved elsewhere): the copy thrown away, and the map made from the server if it isn't up yet.
     */
    private ioHeaderBehindCache(serverData: any): boolean {
        let was: any = this.m_MapRoom3Data ? (this.m_MapRoom3Data as any).ioHeader : null;
        let same: boolean = was != null && (serverData.width | 0) == (was.width | 0) && (serverData.height | 0) == (was.height | 0) && String(serverData.world || "") == String(was.world || "") && JSON.stringify(serverData.home || null) == JSON.stringify(was.home || null);
        if (!same) {
            MapRoom3Data.ioCacheDrop();
            if (!this.m_Open) {
                this.ioCachedOpen = false;
                return false;
            }
        }
        let fresh: any = serverData.io_bookmarks || {};
        let changed: boolean = JSON.stringify(fresh) != JSON.stringify(this.m_CurrentBookmarkData || {});
        MapRoom3.ioWorld = String(serverData.world || "");
        MapRoom3.ioRules = serverData.io_rules || null;
        this.m_CurrentBookmarkData = fresh;
        if (changed && this.m_Open && this.m_MapRoom3Data) {
            BookmarksManager.instance.ioReload(fresh, this.m_MapRoom3Data);
        }
        if (same && this.m_MapRoom3Data) {
            this.m_MapRoom3Data.ioFreshHeader(serverData);
        }
        return true;
    }

    public static get mapRoom3Window(): MapRoom3Window {
        return MapRoom3.m_MapRoom3Window;
    }

    public static get mapRoom3WindowHUD(): MapRoom3WindowHUD {
        return MapRoom3.m_MapRoom3WindowHUD;
    }

    public set bookmarkData(param1: any) {
        this.m_CurrentBookmarkData = param1;
    }

    public get playerOwnedCells(): Vector<IMapRoomCell> {
        return !(!this.m_MapRoom3Data) ? this.m_MapRoom3Data.playerOwnedCells : null;
    }

    public get allianceDataById(): Dictionary {
        return !(!this.m_MapRoom3Data) ? this.m_MapRoom3Data.allianceDataById : null;
    }

    public get worldID(): int {
        return this.m_WorldID;
    }

    public set worldID(param1: int) {
        this.m_WorldID = param1;
    }

    public get isOpen(): boolean {
        return this.m_Open;
    }

    /** Inferno-only: the player's Map Room 3 home cell, once the map's data is in. */
    public get ioHomeCell(): MapRoom3Cell {
        return this.m_MapRoom3Data ? as3.as(this.m_MapRoom3Data.homeCell, MapRoom3Cell) : null;
    }

    /** Inferno-only: where the map opens next (a place shared in chat: IoMapShare.Open), once. */
    public static ioFocus: Point = null;

    /**
     * Inferno-only, 17 December (admintester's #161): a place of the player's to go into once the map has opened on it
     * (IoMr3HeldPopup's Look): its yard loaded as its card's own button does, when its cell has come (10 s at most).
     */
    public static ioEnterAt: Point = null;

    /** Inferno-only: the world Map Room 3 is on (its header), for places shared in chat (IoMapShare.Token3). */
    public static ioWorld: string = "";

    /** Inferno-only (16 December, loop 3): the server's rules the card tells (ioheader's io_rules: a resource place's
     * yield an hour by level, its storage, and the damage that takes a place over). */
    public static ioRules: any = null;

    /** Inferno-only: the welcome said this session. */
    public static ioIntroShown: boolean = false;

    public set mapWidth(param1: int) {
    }

    public set mapHeight(param1: int) {
    }

    public get flingerInRange(): boolean {
        return true;
    }

    public get viewOnly(): boolean {
        return false;
    }

    public OnHeightMapLoaded(param1: Event): void {
        let serverData: any = JSON.parse(as3.str(this.m_HeightMapLoader.data));
        // (Inferno-only: the map's header is worldmapv3/ioheader (services/maproom/v3/ioMr3.ts): its size, the home, and
        // Map Room 3's own bookmarks, kept apart from Map Room 2's)
        if (GLOBAL.INFERNO_ONLY && serverData) {
            if (serverData.error && serverData.error !== 0) {
                GLOBAL.Message(as3.str(serverData.error));
            }
            // (#187: a map made from the kept copy already)
            if (this.ioCachedOpen && !(serverData.error && serverData.error !== 0) && this.ioHeaderBehindCache(serverData)) {
                return;
            }
            this.m_CurrentBookmarkData = serverData.io_bookmarks || {};
            MapRoom3.ioWorld = String(serverData.world || "");
            MapRoom3.ioRules = serverData.io_rules || null;
        }
        this.m_MapRoom3Data = new MapRoom3Data(serverData);
        this.m_MapRoom3Data.LoadInitialCellData(this.m_LastCenterPoint);
    }

    public OnHeightMapLoadFailed(param1: Event): void {
        // (#187: a map made from the kept copy already: it stays as it is)
        if (GLOBAL.INFERNO_ONLY && this.ioCachedOpen && this.m_MapRoom3Data) {
            return;
        }
        this.m_MapRoom3Data = new MapRoom3Data(null);
        this.m_MapRoom3Data.LoadInitialCellData(this.m_LastCenterPoint);
    }

    public Setup(): void {
        if (this.m_MapRoom3Data != null) {
            this.m_MapRoom3Data.LoadInitialCellData(this.m_LastCenterPoint);
        }
        FriendPicker.ClearContacts();
    }

    public ReadyToShow(): boolean {
        return Boolean(this.m_MapRoom3Data && this.m_MapRoom3Data.areAllCellsCreated && this.m_MapRoom3Data.isInitialCellDataLoaded && MapRoom3AssetCache.instance.areAssetsLoaded && MapRoom3TileSetManager.instance.isCurrentTileSetAndBackgroundLoaded);
    }

    public ShowDelayed(param1: boolean = false): void {
        if (GLOBAL.mode === GLOBAL.e_BASE_MODE.BUILD) {
            GLOBAL.m_mapRoomFunctional = true;
        }
        if (this.m_Open == true) {
            return;
        }
        this.m_Open = true;
        BASE.Cleanup();
        this.m_MapRoom3Data.ParseInitialCellData();
        BookmarksManager.instance.Setup(this.m_CurrentBookmarkData, this.m_MapRoom3Data);
        this.m_MapRoom3Data.LoadBookmarkedCells(BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_CUSTOM));
        MapRoom3.m_MapRoom3Window = new MapRoom3Window(this.m_MapRoom3Data);
        MapRoom3.m_MapRoom3WindowHUD = new MapRoom3WindowHUD();
        GLOBAL._layerUI.addChild(MapRoom3.m_MapRoom3Window);
        GLOBAL._layerUI.addChild(MapRoom3.m_MapRoom3WindowHUD);
        UI2.SetupHUD();
        if (GLOBAL._currentCell == null) {
            GLOBAL._currentCell = this.m_MapRoom3Data.homeCell;
        }
        if (this.m_LastCenterPoint == null) {
            this.m_LastCenterPoint = new Point(this.m_MapRoom3Data.homeCell.cellX, this.m_MapRoom3Data.homeCell.cellY);
        }
        if (GLOBAL.INFERNO_ONLY && MapRoom3.ioFocus) {
            this.m_LastCenterPoint = MapRoom3.ioFocus;
            MapRoom3.ioFocus = null;
        }
        if (GLOBAL.INFERNO_ONLY && MapRoom3.ioEnterAt) {
            let at: Point = MapRoom3.ioEnterAt;
            MapRoom3.ioEnterAt = null;
            let until: number = Date.now() + 10000;
            let tryEnter = (): void => {
                if (!this.m_Open || this.m_MapRoom3Data == null) {
                    return;
                }
                let cell: MapRoom3Cell = this.m_MapRoom3Data.GetMapRoom3Cell(at.x | 0, at.y | 0);
                if (cell && cell.isDataLoaded) {
                    if (cell.isOwnedByPlayer) {
                        cell.LoadForBuild();
                    }
                    return;
                }
                if (Date.now() < until) {
                    setTimeout(tryEnter, 250);
                }
            };
            setTimeout(tryEnter, 250);
        }
        MapRoom3.m_MapRoom3Window.Init(this.m_LastCenterPoint);
        // (Inferno-only, admintester's #187: opened from the kept copy: its answers asked for again now, behind it)
        if (GLOBAL.INFERNO_ONLY) {
            this.m_MapRoom3Data.ioRefresh();
        }
        // (Inferno-only, 16 December: the map opens at the zoom it was left at this session, as Map Room 2's)
        if (GLOBAL.INFERNO_ONLY) {
            if (MapRoom3Window.ioLastStep != 0) {
                MapRoom3.m_MapRoom3Window.ioGoStep(MapRoom3Window.ioLastStep);
            }
            MapRoom3.m_MapRoom3WindowHUD.ioZoomButtons();
        }
        // (Inferno-only, 16 December: the coordinates box shows where the map opened, not empty until the pointer is over a cell)
        if (GLOBAL.INFERNO_ONLY) {
            MapRoom3.m_MapRoom3WindowHUD.DisplayCoordinatesOfCell(this.m_MapRoom3Data.GetMapRoom3Cell(this.m_LastCenterPoint.x | 0, this.m_LastCenterPoint.y | 0));
        }
        // (Inferno-only, the user's #42: a short word the first time, in place of the original's tutorial)
        // (16 December, the user's: "the welcome to maproom 3 message keeps showing up": the map was opened again from a
        // yard looked at or attacked (its Open Map), whose stats are the game's then, without the player's io_mr3_intro;
        // so only on the player's own yard, and once a session whatever)
        if (GLOBAL.INFERNO_ONLY && !MapRoom3.ioIntroShown && GLOBAL.mode == GLOBAL.e_BASE_MODE.BUILD && BASE.isMainYard && GLOBAL.StatGet("io_mr3_intro") < 1) {
            MapRoom3.ioIntroShown = true;
            // (17 December, admintester's #157: "this message should only ever show on your first time opening mr3
            // (unless it was never dismissed)": it showed every time the game started, its "seen" kept with the yard's
            // next save, but none is sent while the map is open and the yard loaded after it hadn't it: now kept by
            // the server when it is closed (worldmapv3/iointro), and never kept if it isn't)
            let msg: MESSAGE = GLOBAL.Message(KEYS.Get("io_mr3_intro"));
            msg.ioOnHide = (): void => {
                GLOBAL.StatSet("io_mr3_intro", 1, false);
                new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "iointro", [], (): void => {}, (): void => {});
            };
        }
    }

    public Hide(): void {
        this.m_Open = false;
        this.m_LastCenterPoint = MapRoom3.m_MapRoom3Window.centerPoint;
        BookmarksManager.instance.Cleanup();
        this.Cleanup();
        // (Inferno-only, 16 December night, the user's "still unable to attack anything in MR3": closed, the game is on
        // Map Room 2's rules again (MapRoomManager.ioMr3Closed). The window's X left it on Map Room 3's, and the yard's
        // saves wrote its monsters the stock Map Room 3's way (per monster, no counts), which Map Room 2's map and the
        // attack's army (worldmapv3/ioarmy) read as none)
        if (GLOBAL.INFERNO_ONLY) {
            MapRoomManager.instance.ioMr3Closed();
        }
    }

    private Cleanup(): void {
        if (MapRoom3.m_MapRoom3WindowHUD != null) {
            MapRoom3.m_MapRoom3WindowHUD.Clear();
            if (MapRoom3.m_MapRoom3WindowHUD.parent != null) {
                MapRoom3.m_MapRoom3WindowHUD.parent.removeChild(MapRoom3.m_MapRoom3WindowHUD);
            }
            MapRoom3.m_MapRoom3WindowHUD = null;
        }
        if (MapRoom3.m_MapRoom3Window != null) {
            MapRoom3.m_MapRoom3Window.Clear();
            if (MapRoom3.m_MapRoom3Window.parent != null) {
                MapRoom3.m_MapRoom3Window.parent.removeChild(MapRoom3.m_MapRoom3Window);
            }
            MapRoom3.m_MapRoom3Window = null;
        }
        if (this.m_MapRoom3Data != null) {
            this.m_MapRoom3Data.Clear();
        }
    }

    public FindCell(param1: int, param2: int): IMapRoomCell {
        return !(!this.m_MapRoom3Data) ? this.m_MapRoom3Data.GetMapRoom3Cell(param1, param2) : null;
    }

    public LoadCell(param1: int, param2: int, param3: boolean = false): void {
    }

    public CalculateCellId(param1: int, param2: int): int {
        return (param2 * this.m_MapRoom3Data.mapWidth + param1 + 1) | 0;
    }

    public GetHexCellsInRange(param1: int, param2: int, param3: int): Vector<MapRoom3Cell> {
        if (this.m_MapRoom3Data == null) {
            return new Vector<MapRoom3Cell>(0, false, MapRoom3Cell);
        }
        let _loc4_: MapRoom3Cell = this.m_MapRoom3Data.GetMapRoom3Cell(param1, param2);
        if (_loc4_ == null) {
            return new Vector<MapRoom3Cell>(0, false, MapRoom3Cell);
        }
        return this.m_MapRoom3Data.GetHexCellsInRange(_loc4_, param3);
    }

    public GetClosestCell(param1: int, param2: int, param3: int): MapRoom3Cell {
        let _loc5_: Vector<MapRoom3Cell> = null;
        let _loc6_: int = 0;
        let _loc9_: MapRoom3Cell = null;
        let _loc10_: MapRoom3Cell = null;
        if (this.m_MapRoom3Data == null) {
            return null;
        }
        let _loc4_: MapRoom3Cell = this.m_MapRoom3Data.GetMapRoom3Cell(param1, param2);
        if (_loc4_ == null) {
            return null;
        }
        _loc5_ = this.m_MapRoom3Data.GetHexCellsInRange(_loc4_, param3);
        let _loc8_: int = int.MAX_VALUE;
        let _loc11_: int = _loc5_.length | 0;
        _loc6_ = (_loc11_ - 1) | 0;
        while (_loc6_ >= 0) {
            _loc9_ = as3.vget(_loc5_, _loc6_);
            if (MapRoom3Cell.GetHexDistanceBetween(_loc9_, _loc10_) < _loc8_) {
                _loc8_ = 0;
                _loc10_ = _loc9_;
            }
            _loc6_--;
        }
        return _loc10_;
    }

    public Tick(): void {
        if (Boolean(this.m_MapRoom3Data) && Boolean(MapRoom3.m_MapRoom3Window)) {
            this.m_MapRoom3Data.UpdateCellLoading(MapRoom3.m_MapRoom3Window.centerPointForLoading);
        }
    }

    public TickFast(): void {
        if (Boolean(this.m_MapRoom3Data) && !this.m_MapRoom3Data.areAllCellsCreated) {
            this.m_MapRoom3Data.UpdateCellCreation();
            return;
        }
        if (MapRoom3.m_MapRoom3Window) {
            MapRoom3.m_MapRoom3Window.TickFast();
        }
    }

    public ResizeHandler(): void {
        if (MapRoom3.m_MapRoom3Window) {
            MapRoom3.m_MapRoom3Window.Resize();
        }
        if (MapRoom3.m_MapRoom3WindowHUD) {
            MapRoom3.m_MapRoom3WindowHUD.Resize();
        }
    }

    public BookmarksClear(): void {
        BookmarksManager.instance.Cleanup();
        BookmarksManager.instance.SaveBookmarks();
    }
}
