import * as as3 from "as3";
import { ASObject, Vector, int, uint } from "as3";
import { Point } from "flash/geom";
import { Dictionary, getTimer } from "flash/utils";
import { Bookmark, EnumYardType, IMapRoomCell, KEYS, LOGIN, PLEASEWAIT, MapRoom3, MapRoom3AllianceData, MapRoom3Cell, MapRoom3TileSetManager, MapRoomManager, URLLoaderApi , GLOBAL, IoMr3Wrap } from "@game";

export class MapRoom3Data extends ASObject {
    static {
        as3.fields(this, { ioFromCache: false, ioHeader: null, m_Width: 0, m_Height: 0, m_BorderCell: null, m_MapRoom3Cells: null, m_PlayerOwnedCells: null, m_AllianceDataById: null, m_PendingCellDataRequest: null, m_ExpiryTimeByCellId: null, m_CreatingMapData: null, m_CellCreationIndexX: -1, m_CellCreationIndexY: -1, m_InitialCellData: null, m_InitialPlayerCellData: null, m_InitialCentrePoint: null, ioInitPairs: null, ioInitTries: 0, ioCellsRetryAt: 0, ioCellsFails: 0, ioGen: 0 });
    }

    private static readonly CELL_LOAD_BUFFER_X: int = 30;

    private static readonly CELL_LOAD_BUFFER_Y: int = 30;

    // (Inferno-only, 19 December, the list's #3: 1500 a request (the server takes up to 4250), as Map Room 2 asks for up to
    // 16 zones at once; 500 took several requests for a zoomed-out view)
    private static get MAX_CELLS_TO_REQUEST(): int {
        return GLOBAL.INFERNO_ONLY ? 1500 : 500;
    }

    private static readonly DEFAULT_CELL_EXPIRIY_TIME: int = 120000;

    private static readonly PLAYER_CELL_EXPIRIY_TIME: int = 30000;

    private static readonly CELL_CREATION_LOOP_TIMEOUT: int = 25;

    public static DEBUG_WORLD_ID: int = 0;
    private m_Width: int;
    private m_Height: int;
    private m_BorderCell: MapRoom3Cell;
    private m_MapRoom3Cells: Vector<MapRoom3Cell>;
    private m_PlayerOwnedCells: Vector<IMapRoomCell>;
    private m_AllianceDataById: Dictionary;
    private m_PendingCellDataRequest: any;
    private m_ExpiryTimeByCellId: Dictionary;
    private m_CreatingMapData: any;
    private m_CellCreationIndexX: int;
    private m_CellCreationIndexY: int;
    private m_InitialCellData: any;
    private m_InitialPlayerCellData: any;
    private m_InitialCentrePoint: Point;

    public $ctor(serverData: any = null): void {
        this.m_AllianceDataById = new Dictionary();
        this.m_ExpiryTimeByCellId = new Dictionary();
        super.$ctor();
        // (19 December, the overnight hunt: the kept copy's generation when this map was made: ioCacheSave)
        this.ioGen = MapRoom3Data.ioCacheGen;
        // (and no cell of an earlier map left in the cells' range lists)
        if (GLOBAL.INFERNO_ONLY) {
            MapRoom3Cell.ioResetRanges();
        }
        if (serverData == null) {
            serverData = MapRoom3Data.GenerateDefaultMapData();
        } else if (GLOBAL.INFERNO_ONLY && !serverData.data) {
            // (Inferno-only: the header (worldmapv3/ioheader) carries no height map: the cells bring their heights)
            // (18 December, night: no list of 160,000 empty cells' data made to be read once: each cell with none is
            // made empty, UpdateCellCreation)
            serverData.data = [];
        }
        // (Inferno-only, admintester's #187: the header kept with the opening's cells, MapRoom3Data.ioCacheSave)
        if (GLOBAL.INFERNO_ONLY) {
            this.ioHeader = serverData;
        }
        this.m_Width = serverData.width | 0;
        this.m_Height = serverData.height | 0;
        // (Inferno-only, 17 December: the map wraps round: IoMr3Wrap)
        if (GLOBAL.INFERNO_ONLY && this.m_Width > 0 && this.m_Height > 0) {
            IoMr3Wrap.W = this.m_Width;
            IoMr3Wrap.H = this.m_Height;
        }
        this.m_BorderCell = new MapRoom3Cell(0, 0, MapRoom3TileSetManager.BORDER_CELL_HEIGHT, EnumYardType.BORDER);
        let _loc2_: int = (this.m_Width * this.m_Height) | 0;
        this.m_MapRoom3Cells = new Vector<MapRoom3Cell>(_loc2_, false, MapRoom3Cell);
        this.m_PlayerOwnedCells = new Vector<IMapRoomCell>(0, false, IMapRoomCell);
        this.m_CreatingMapData = serverData;
        this.m_CellCreationIndexX = 0;
        this.m_CellCreationIndexY = 0;
        this.UpdateCellCreation();
    }

    public static GetCellsRequestURL(): string {
        return MapRoomManager.instance.mapRoom3URL + "getcells";
    }

    private static GenerateDefaultMapData(): any {
        let _loc4_: int = 0;
        // (Inferno-only: Map Room 3 is 400 x 400 here (17 December; 250 x 250 before), as the server's)
        let _loc1_: int = GLOBAL.INFERNO_ONLY ? 400 : 500;
        let _loc2_: any = {};
        _loc2_.width = _loc1_;
        _loc2_.height = _loc1_;
        _loc2_.data = new Array();
        let _loc3_: int = 0;
        while (_loc3_ < _loc1_) {
            _loc4_ = 0;
            while (_loc4_ < _loc1_) {
                _loc2_.data.push({ "h": 0, "t": EnumYardType.EMPTY });
                _loc4_++;
            }
            _loc3_++;
        }
        return _loc2_;
    }

    public get mapWidth(): number {
        return this.m_Width;
    }

    public get mapHeight(): number {
        return this.m_Height;
    }

    public get playerOwnedCells(): Vector<IMapRoomCell> {
        return this.m_PlayerOwnedCells;
    }

    public get homeCell(): IMapRoomCell {
        return Boolean(this.m_PlayerOwnedCells) && Boolean(this.m_PlayerOwnedCells.length) ? as3.vget(this.m_PlayerOwnedCells, 0) : null;
    }

    public get allianceDataById(): Dictionary {
        return this.m_AllianceDataById;
    }

    public get areAllCellsCreated(): boolean {
        return this.m_CreatingMapData == null;
    }

    public get isInitialCellDataLoaded(): boolean {
        return this.m_InitialCellData != null && this.m_InitialPlayerCellData != null;
    }

    /** Inferno-only: a cell's data when the header gives none (an empty cell). */
    private static readonly IO_EMPTY: any = { "h": 0, "t": EnumYardType.EMPTY };

    public UpdateCellCreation(): void {
        let index: int = 0;
        let cellData: any = null;
        if (this.areAllCellsCreated == true) {
            return;
        }
        // (Inferno-only, 18 December, night, "improving MR3 performance (... loading times)": with no data of its own for
        // them (the header brings none), the 160,000 cells are made when first asked for (GetMapRoom3Cell), not all at
        // the first opening; and an opening's ClearData goes through those made only)
        if (GLOBAL.INFERNO_ONLY && this.m_CreatingMapData && this.m_CreatingMapData.data && this.m_CreatingMapData.data.length == 0) {
            this.m_CreatingMapData = null;
            return;
        }
        // Timeout disabled - we have a loading screen that blocks interaction anyway
        // No need to artificially slow down cell creation with time-slicing
        // var timer:int = getTimer();
        this.m_CellCreationIndexX;
        while (this.m_CellCreationIndexX < this.m_Width) {
            this.m_CellCreationIndexY;
            while (this.m_CellCreationIndexY < this.m_Height) {
                index = this.GetCellIndex(this.m_CellCreationIndexX, this.m_CellCreationIndexY);
                cellData = this.m_CreatingMapData.data[index] || MapRoom3Data.IO_EMPTY;
                as3.vset(this.m_MapRoom3Cells, index, new MapRoom3Cell(this.m_CellCreationIndexX, this.m_CellCreationIndexY, cellData.h | 0, cellData.t | 0));
                // Timeout check disabled for faster loading
                // if(getTimer() - timer > CELL_CREATION_LOOP_TIMEOUT)
                // {
                // return;
                // }
                ++this.m_CellCreationIndexY;
            }
            this.m_CellCreationIndexY = 0;
            ++this.m_CellCreationIndexX;
        }
        this.m_CreatingMapData = null;
    }

    public LoadInitialCellData(param1: Point): void {
        let _loc3_: uint = 0;
        let _loc4_: uint = 0;
        if (this.areAllCellsCreated) {
            _loc3_ = this.m_MapRoom3Cells.length >>> 0;
            _loc4_ = 0;
            let ioAll: any = this.m_MapRoom3Cells;
            while (_loc4_ < _loc3_) {
                if (ioAll[_loc4_] != null) {
                    ioAll[_loc4_].ClearData();
                }
                _loc4_++;
            }
            as3.vsetLength(this.m_PlayerOwnedCells, 0);
        }
        this.m_InitialCentrePoint = param1;
        // (Inferno-only, admintester's #187: from the kept copy, if there is one: asked for again once the map is up)
        if (GLOBAL.INFERNO_ONLY && !MapRoom3Data.DEBUG_WORLD_ID) {
            let kept: any = MapRoom3Data.ioCacheLoad();
            if (kept) {
                this.ioUseCache(kept);
                return;
            }
        }
        let _loc2_: any[] = [];
        if (MapRoom3Data.DEBUG_WORLD_ID) {
            _loc2_.push(["worldid", MapRoom3Data.DEBUG_WORLD_ID]);
        }
        _loc2_.push(["token", LOGIN.token]);
        this.ioInitPairs = _loc2_;
        // (Inferno-only, 18 December, night: the answer asked for as the map started to open (ioPrefetchInit), if it has
        // come or is coming)
        if (GLOBAL.INFERNO_ONLY && !MapRoom3Data.DEBUG_WORLD_ID) {
            let pre: any = MapRoom3Data.ioPre;
            if (pre && pre.data && getTimer() - pre.at < 10000) {
                MapRoom3Data.ioPre = null;
                let data: any = pre.data;
                setTimeout((): void => {
                    this.OnInitialPlayerCellDataLoaded(data);
                }, 0);
                return;
            }
            if (pre && pre.busy) {
                pre.waiting = this;
                return;
            }
        }
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "initworldmap", _loc2_, as3.bind(this, this.OnInitialPlayerCellDataLoaded), as3.bind(this, this.ioInitFailed));
    }

    /**
     * Inferno-only (18 December, night, "improving MR3 performance (... loading times)"): the first cells (initworldmap)
     * asked for as the map starts to open (MapRoomManager.ioMr3Enter), beside the map's header, not once the header has
     * come: a whole request less before the map shows. It asks for nothing that needs the header (the token alone), and
     * the server makes the home once if both come at once (mr3Home's lock). LoadInitialCellData takes it, or waits for it.
     */
    private static ioPre: any = null;

    public static ioPrefetchInit(): void {
        if (!GLOBAL.INFERNO_ONLY || MapRoom3Data.DEBUG_WORLD_ID || !MapRoomManager.instance || !MapRoomManager.instance.mapRoom3URL) {
            return;
        }
        if (MapRoom3Data.ioPre && (MapRoom3Data.ioPre.busy || getTimer() - MapRoom3Data.ioPre.at < 10000)) {
            return;
        }
        let pre: any = { "busy": true, "data": null, "at": 0, "waiting": null };
        MapRoom3Data.ioPre = pre;
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "initworldmap", [["token", LOGIN.token]], (data: any): void => {
            pre.busy = false;
            pre.data = data;
            pre.at = getTimer();
            if (pre.waiting) {
                let w: MapRoom3Data = pre.waiting;
                pre.waiting = null;
                if (MapRoom3Data.ioPre === pre) {
                    MapRoom3Data.ioPre = null;
                }
                w.OnInitialPlayerCellDataLoaded(data);
            }
        }, (e: any = null): void => {
            pre.busy = false;
            if (MapRoom3Data.ioPre === pre) {
                MapRoom3Data.ioPre = null;
            }
            if (pre.waiting) {
                let w: MapRoom3Data = pre.waiting;
                pre.waiting = null;
                w.ioInitFailed(e);
            }
        });
    }

    // ---- Inferno-only, 16 December: opening Map Room 3 when the server doesn't answer. The original had no answer for a
    // failure: "Opening Map..." stayed up for good (and its cells, once asked for, were never asked for again)
    private ioInitPairs: any[];
    private ioInitTries: int;
    private ioCellsRetryAt: int;
    /** Inferno-only (#3): cell requests refused or unanswered in a row. */
    private ioCellsFails: int;
    private static readonly IO_INIT_TRIES: int = 3;

    /** The first data failed (no answer, or an answer without cells): asked again twice, then the opening is given up. */
    private ioInitFailed(param1: any = null): void {
        if (!GLOBAL.INFERNO_ONLY) {
            return;
        }
        if (++this.ioInitTries < MapRoom3Data.IO_INIT_TRIES) {
            setTimeout((): void => {
                if (this.m_InitialPlayerCellData == null) {
                    new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "initworldmap", this.ioInitPairs, as3.bind(this, this.OnInitialPlayerCellDataLoaded), as3.bind(this, this.ioInitFailed));
                } else {
                    this.OnInitialPlayerCellDataLoaded(this.m_InitialPlayerCellData);
                }
            }, 1500);
            return;
        }
        this.ioInitTries = 0;
        this.m_InitialPlayerCellData = null;
        this.m_InitialCellData = null;
        // (the map isn't opened: the wait taken down, the message said, Map Room 3 made afresh next time)
        if (GLOBAL._showMapWaiting && MapRoomManager.instance.ioInMr3 && !MapRoomManager.instance.isOpen) {
            GLOBAL._showMapWaiting = 0;
            PLEASEWAIT.Hide();
            MapRoomManager.instance.ioMr3Leave();
            MapRoomManager.instance.ioMr3 = null;
            GLOBAL.Message(KEYS.Get("io_t3t_srv_conn"));
        }
    }

    /** An answer that isn't the cells asked for (a failure the server put in words). */
    private static ioNoCells(serverData: any): boolean {
        return serverData == null || serverData.celldata == null || !Array.isArray(serverData.celldata);
    }

    private OnInitialPlayerCellDataLoaded(serverData: any): void {
        let _loc9_: int = 0;
        let _loc10_: int = 0;
        if (GLOBAL.INFERNO_ONLY && (MapRoom3Data.ioNoCells(serverData) || (this.m_InitialCentrePoint == null && serverData.celldata.length == 0))) {
            this.ioInitFailed();
            return;
        }
        this.m_InitialPlayerCellData = serverData;
        if (this.m_InitialCentrePoint == null) {
            this.m_InitialCentrePoint = new Point(serverData.celldata[0].x, serverData.celldata[0].y);
        }
        let _loc2_: any[] = [];
        let _loc3_: int = Math.max(0, this.m_InitialCentrePoint.x - MapRoom3Data.CELL_LOAD_BUFFER_X) | 0;
        let _loc4_: int = Math.min(this.m_Width, this.m_InitialCentrePoint.x + MapRoom3Data.CELL_LOAD_BUFFER_Y + 1) | 0;
        let _loc5_: int = Math.max(0, this.m_InitialCentrePoint.y - MapRoom3Data.CELL_LOAD_BUFFER_Y) | 0;
        let _loc6_: int = Math.min(this.m_Height, this.m_InitialCentrePoint.y + MapRoom3Data.CELL_LOAD_BUFFER_Y + 1) | 0;
        let _loc7_: int = _loc3_;
        while (_loc7_ < _loc4_) {
            _loc9_ = _loc5_;
            while (_loc9_ < _loc6_) {
                _loc10_ = MapRoomManager.instance.CalculateCellId(_loc7_, _loc9_);
                _loc2_.push(_loc10_);
                _loc9_++;
            }
            _loc7_++;
        }
        if (GLOBAL.INFERNO_ONLY) {
            _loc2_ = this.ioIdsRound(this.m_InitialCentrePoint.x | 0, this.m_InitialCentrePoint.y | 0);
        }
        let _loc8_: any[] = [["cellids", JSON.stringify(_loc2_)]];
        if (MapRoom3Data.DEBUG_WORLD_ID) {
            _loc8_.push(["worldid", MapRoom3Data.DEBUG_WORLD_ID]);
        }
        _loc8_.push(["token", LOGIN.token]);
        // TODO: Why does the server still return cells if we don't send a token? verify auth should fail?
        new URLLoaderApi().load(MapRoom3Data.GetCellsRequestURL(), _loc8_, as3.bind(this, this.OnInitialCellDataLoaded), as3.bind(this, this.ioInitFailed));
    }

    /**
     * Inferno-only (22 December): the cells an opening asks for, 61 x 61 round a place, the far side's where that goes
     * over a side of the map (it wraps). They were left out, so a home near a side (more than a quarter of the map) had
     * them asked for by a request of their own a second after each opening.
     */
    private ioIdsRound(cx: int, cy: int): int[] {
        let ids: int[] = [];
        for (let x: int = (cx - MapRoom3Data.CELL_LOAD_BUFFER_X) | 0; x <= cx + MapRoom3Data.CELL_LOAD_BUFFER_X; x++) {
            for (let y: int = (cy - MapRoom3Data.CELL_LOAD_BUFFER_Y) | 0; y <= cy + MapRoom3Data.CELL_LOAD_BUFFER_Y; y++) {
                ids.push(MapRoomManager.instance.CalculateCellId(IoMr3Wrap.x(x), IoMr3Wrap.y(y)));
            }
        }
        return ids;
    }

    private OnInitialCellDataLoaded(serverData: any): void {
        if (GLOBAL.INFERNO_ONLY && MapRoom3Data.ioNoCells(serverData)) {
            this.ioInitFailed();
            return;
        }
        this.ioInitTries = 0;
        this.m_InitialCellData = serverData;
        // (Inferno-only, admintester's #187: the next opening's copy)
        if (GLOBAL.INFERNO_ONLY) {
            MapRoom3Data.ioCacheSave(this.ioHeader, this.m_InitialPlayerCellData, serverData, this.ioGen);
        }
    }

    // ---- Inferno-only (18 December, admintester's #187, "the maps loads in too slowly, mr2 loads in instantly showing a
    // cached version before everything updates. I would like to do a similar thing with MR3 and in the same way to keep it
    // light and fast"): the last opening's three answers (the header, the player's own places, the cells round where it
    // opened) kept, in memory and in the browser (localStorage, per account), and the map opened from them at once; the
    // three asked for again behind it and taken as any later answer is (ParseCellData), then kept for the next time. As
    // Map Room 2's snapshot (IoMapSnapshot): what shows first may be a few minutes old, and is brought up to date at once.

    /** The header this map was made from (kept with the cells). */
    private ioHeader: any;

    /** Made from the kept copy: its answers asked for again once the map is up (ioRefresh). */
    public ioFromCache: boolean;

    // (2, 18 December: the tribes' territories: a copy kept from before has the places' old tribes)
    private static readonly IO_CACHE_VERSION: int = 2;

    /** Kept in the browser only up to this (characters): past it, in memory alone. */
    private static readonly IO_CACHE_MAX: int = 2500000;

    private static ioCacheMem: any = null;

    /**
     * Inferno-only (19 December, the overnight hunt: after Abandon or a move the map reopened on the old places): which
     * kept copy is current; ioCacheDrop moves it on, and an answer for a map made before (still coming in as it closed)
     * no longer writes the old places back as the kept copy (ioCacheSave's `gen`).
     */
    private static ioCacheGen: int = 0;

    private ioGen: int;

    private static ioCacheKey(): string {
        return "io_mr3_open_" + LOGIN._playerID;
    }

    /** The kept copy for this account, or null. */
    public static ioCacheLoad(): any {
        let key: string = MapRoom3Data.ioCacheKey();
        let c: any = MapRoom3Data.ioCacheMem;
        if (!c || c.key !== key) {
            c = null;
            try {
                let raw: string = window.localStorage.getItem(key);
                c = raw ? JSON.parse(raw) : null;
            } catch (e) {
                c = null;
            }
            if (c) {
                c.key = key;
                MapRoom3Data.ioCacheMem = c;
            }
        }
        if (!c || c.v !== MapRoom3Data.IO_CACHE_VERSION || !c.header || !c.player || !c.cells || MapRoom3Data.ioNoCells(c.player) || MapRoom3Data.ioNoCells(c.cells)) {
            return null;
        }
        return c;
    }

    public static ioCacheSave(header: any, player: any, cells: any, gen: int = -1): void {
        if (gen >= 0 && gen != MapRoom3Data.ioCacheGen) {
            return;
        }
        if (!header || MapRoom3Data.ioNoCells(player) || MapRoom3Data.ioNoCells(cells) || MapRoom3Data.DEBUG_WORLD_ID) {
            return;
        }
        let key: string = MapRoom3Data.ioCacheKey();
        let h: any = {};
        for (let k in header) {
            if (k != "data") {
                h[k] = header[k];
            }
        }
        let c: any = { "v": MapRoom3Data.IO_CACHE_VERSION, "header": h, "player": player, "cells": cells, "at": Date.now() };
        MapRoom3Data.ioCacheMem = c;
        try {
            let raw: string = JSON.stringify(c);
            if (raw.length <= MapRoom3Data.IO_CACHE_MAX) {
                window.localStorage.setItem(key, raw);
            } else {
                window.localStorage.removeItem(key);
            }
        } catch (e) {
        }
        c.key = key;
    }

    /** The kept copy's bookmarks (BookmarksManager.SaveBookmarks), so the next opening shows them as they are now. */
    public static ioCacheBookmarks(bookmarks: any): void {
        let c: any = MapRoom3Data.ioCacheLoad();
        if (!c) {
            return;
        }
        c.header.io_bookmarks = bookmarks;
        MapRoom3Data.ioCacheSave(c.header, c.player, c.cells);
    }

    /** Thrown away: the home moved (MapRoomManager.ioMr3Moved), or the copy disagrees with the server's header. */
    public static ioCacheDrop(): void {
        MapRoom3Data.ioCacheGen++;
        MapRoom3Data.ioCacheMem = null;
        // (and an opening's answer asked for ahead: it may be from before the change)
        MapRoom3Data.ioPre = null;
        try {
            window.localStorage.removeItem(MapRoom3Data.ioCacheKey());
        } catch (e) {
        }
    }

    /** The opening's two answers from the kept copy (MapRoom3.ioOpenFromCache): the map can show at once. */
    public ioUseCache(c: any): void {
        this.ioFromCache = true;
        this.m_InitialPlayerCellData = c.player;
        this.m_InitialCellData = c.cells;
        if (this.m_InitialCentrePoint == null) {
            let first: any = c.player.celldata[0];
            this.m_InitialCentrePoint = first ? new Point(first.x | 0, first.y | 0) : null;
        }
    }

    /**
     * Once the map is up from the kept copy: its two answers asked for again (the player's places taken from the one
     * asked for as the map started to open, ioPrefetchInit, if it came), taken as any later answer (ParseCellData), and
     * kept for the next time.
     */
    public ioRefresh(): void {
        if (!this.ioFromCache) {
            return;
        }
        this.ioFromCache = false;
        let gotPlayer = (player: any): void => {
            if (MapRoom3Data.ioNoCells(player) || player.celldata.length == 0) {
                return;
            }
            this.ParseCellData(player);
            let at: any = player.celldata[0];
            let ids: any[] = this.ioIdsRound(at.x | 0, at.y | 0);
            new URLLoaderApi().load(MapRoom3Data.GetCellsRequestURL(), [["cellids", JSON.stringify(ids)], ["token", LOGIN.token]], (cells: any): void => {
                if (MapRoom3Data.ioNoCells(cells)) {
                    return;
                }
                this.ParseCellData(cells);
                MapRoom3Data.ioCacheSave(this.ioHeader, player, cells, this.ioGen);
            }, (e: any = null): void => {});
        };
        let pre: any = MapRoom3Data.ioPre;
        if (pre && pre.data && getTimer() - pre.at < 10000) {
            MapRoom3Data.ioPre = null;
            gotPlayer(pre.data);
            return;
        }
        if (pre && pre.busy) {
            // (still coming: taken when it does)
            let wait: any = { "OnInitialPlayerCellDataLoaded": gotPlayer, "ioInitFailed": (e: any = null): void => {} };
            pre.waiting = wait;
            return;
        }
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "initworldmap", [["token", LOGIN.token]], gotPlayer, (e: any = null): void => {});
    }

    /** The header asked for behind a map opened from the kept copy: kept with the cells for the next time. */
    public ioFreshHeader(header: any): void {
        this.ioHeader = header;
        let c: any = MapRoom3Data.ioCacheLoad();
        // (22 December: written only if it says something new: the copy is some 400 KB of text to make and put in the
        // browser's store, and the cells' answer, a moment later, does so anyway)
        if (c && JSON.stringify(c.header) != JSON.stringify(header)) {
            MapRoom3Data.ioCacheSave(header, c.player, c.cells);
        }
    }

    public ParseInitialCellData(): void {
        if (this.m_InitialPlayerCellData != null) {
            this.ParseCellData(this.m_InitialPlayerCellData);
        }
        if (this.m_InitialCellData != null) {
            this.ParseCellData(this.m_InitialCellData);
        }
    }

    private GetCellIndex(param1: int, param2: int): int {
        // (Inferno-only, 17 December: the map wraps round, so every x, y is a cell of it)
        if (GLOBAL.INFERNO_ONLY && this.m_Width > 0 && this.m_Height > 0) {
            return (((param2 % this.m_Height + this.m_Height) % this.m_Height) * this.m_Width + ((param1 % this.m_Width + this.m_Width) % this.m_Width)) | 0;
        }
        return (param1 < 0 || param2 < 0 || param1 >= this.m_Width || param2 >= this.m_Height ? -1 : param2 * this.m_Width + param1) | 0;
    }

    /**
     * Inferno-only (19 December, the overnight hunt: after Abandon the reopened map drew the place as still yours): the
     * cells round x, y asked for again now (their kept time forgotten), so the open map shows what the server holds there.
     */
    public ioForget(x: int, y: int, r: int): void {
        for (let dy: int = -r; dy <= r; dy++) {
            for (let dx: int = -r; dx <= r; dx++) {
                let cx: int = ((((x + dx) % this.m_Width) + this.m_Width) % this.m_Width) | 0;
                let cy: int = ((((y + dy) % this.m_Height) + this.m_Height) % this.m_Height) | 0;
                this.m_ExpiryTimeByCellId.delete(MapRoomManager.instance.CalculateCellId(cx, cy));
            }
        }
        this.UpdateCellLoading(new Point(x, y));
    }

    public GetMapRoom3Cell(param1: int, param2: int): MapRoom3Cell {
        let _loc3_: int = this.GetCellIndex(param1, param2);
        if (_loc3_ != -1 && this.m_MapRoom3Cells.length > _loc3_) {
            let ioC: MapRoom3Cell = as3.vget(this.m_MapRoom3Cells, _loc3_);
            // (Inferno-only, 18 December, night: made the first time it is asked for: UpdateCellCreation)
            if (ioC == null && GLOBAL.INFERNO_ONLY && this.m_Width > 0) {
                ioC = new MapRoom3Cell((_loc3_ % this.m_Width) | 0, (_loc3_ / this.m_Width) | 0, MapRoom3Data.IO_EMPTY.h | 0, MapRoom3Data.IO_EMPTY.t | 0);
                as3.vset(this.m_MapRoom3Cells, _loc3_, ioC);
            }
            return ioC;
        }
        return this.m_BorderCell;
    }

    public Clear(): void {
        this.m_PendingCellDataRequest = null;
        this.m_InitialCellData = null;
        this.m_InitialPlayerCellData = null;
        this.m_InitialCentrePoint = null;
        this.m_ExpiryTimeByCellId = new Dictionary();
        this.m_AllianceDataById = new Dictionary();
    }

    public LoadBookmarkedCells(param1: Vector<Bookmark>): void {
        let _loc7_: int = 0;
        let _loc8_: int = 0;
        let _loc9_: int = 0;
        if (this.m_PendingCellDataRequest != null) {
            return;
        }
        let _loc2_: any[] = [];
        let _loc3_: int = getTimer();
        let _loc4_: int = param1.length | 0;
        let _loc5_: uint = 0;
        while (_loc5_ < _loc4_) {
            _loc7_ = as3.vget(param1, _loc5_).cellX;
            _loc8_ = as3.vget(param1, _loc5_).cellY;
            if (GLOBAL.INFERNO_ONLY) {
                _loc7_ = IoMr3Wrap.x(_loc7_);
                _loc8_ = IoMr3Wrap.y(_loc8_);
            }
            if (!(_loc7_ < 0 || _loc7_ >= this.m_Width || _loc8_ < 0 || _loc8_ >= this.m_Height)) {
                _loc9_ = MapRoomManager.instance.CalculateCellId(_loc7_, _loc8_);
                if (!(this.m_ExpiryTimeByCellId.get(_loc9_) != null && (this.m_ExpiryTimeByCellId.get(_loc9_) == -1 || _loc3_ < this.m_ExpiryTimeByCellId.get(_loc9_)))) {
                    this.m_ExpiryTimeByCellId.set(_loc9_, -1);
                    _loc2_.push(_loc9_);
                    if (_loc2_.length >= MapRoom3Data.MAX_CELLS_TO_REQUEST) {
                        break;
                    }
                }
            }
            _loc5_++;
        }
        if (_loc2_.length == 0) {
            return;
        }
        let _loc6_: any[] = [["cellids", JSON.stringify(_loc2_)]];
        if (MapRoom3Data.DEBUG_WORLD_ID) {
            _loc6_.push(["worldid", MapRoom3Data.DEBUG_WORLD_ID]);
        }
        _loc6_.push(["token", LOGIN.token]);
        this.ioAskCells(_loc6_);
    }

    public UpdateCellLoading(param1: Point): void {
        let _loc13_: int = 0;
        let _loc14_: int = 0;
        let _loc15_: int = 0;
        let _loc16_: int = 0;
        if (this.m_PendingCellDataRequest != null) {
            return;
        }
        if (GLOBAL.INFERNO_ONLY && this.ioCellsRetryAt && getTimer() < this.ioCellsRetryAt) {
            return;
        }
        let _loc2_: any[] = [];
        let _loc3_: int = 0;
        let _loc4_: int = 0;
        let _loc5_: int = 0;
        let _loc6_: int = -1;
        let _loc7_: int = param1.x | 0;
        let _loc8_: int = param1.y | 0;
        let _loc9_: int = getTimer();
        let _loc10_: int = (MapRoom3Data.CELL_LOAD_BUFFER_X * MapRoom3Data.CELL_LOAD_BUFFER_Y * 4) | 0;
        // (Inferno-only, 16 December: zoomed out the view is wider than the 60 x 60 cells round its middle that are asked
        // for, so the cells at its edges stayed empty: at least the view and a margin)
        if (GLOBAL.INFERNO_ONLY && MapRoom3.mapRoom3Window) {
            let v: Point = MapRoom3.mapRoom3Window.ioViewCells();
            let half: int = (Math.max(MapRoom3Data.CELL_LOAD_BUFFER_X, Math.ceil(v.x / 2) + 3, Math.ceil(v.y / 2) + 3)) | 0;
            _loc10_ = Math.max(_loc10_, (2 * half + 1) * (2 * half + 1)) | 0;
        }
        let _loc11_: uint = 0;
        while (_loc11_ < _loc10_) {
            _loc13_ = (_loc7_ + _loc3_) | 0;
            _loc14_ = (_loc8_ + _loc4_) | 0;
            if (_loc3_ == _loc4_ || _loc3_ < 0 && _loc3_ == -_loc4_ || _loc3_ > 0 && _loc3_ == 1 - _loc4_) {
                _loc16_ = _loc5_;
                _loc5_ = (-_loc6_) | 0;
                _loc6_ = _loc16_;
            }
            _loc3_ += _loc5_;
            _loc4_ += _loc6_;
            // (Inferno-only, 17 December: the cells round a view across the map's side are the far side's)
            if (GLOBAL.INFERNO_ONLY) {
                _loc13_ = IoMr3Wrap.x(_loc13_);
                _loc14_ = IoMr3Wrap.y(_loc14_);
            }
            if (!(_loc13_ < 0 || _loc13_ >= this.m_Width || _loc14_ < 0 || _loc14_ >= this.m_Height)) {
                _loc15_ = MapRoomManager.instance.CalculateCellId(_loc13_, _loc14_);
                if (!(this.m_ExpiryTimeByCellId.get(_loc15_) != null && (this.m_ExpiryTimeByCellId.get(_loc15_) == -1 || _loc9_ < this.m_ExpiryTimeByCellId.get(_loc15_)))) {
                    this.m_ExpiryTimeByCellId.set(_loc15_, -1);
                    _loc2_.push(_loc15_);
                    if (_loc2_.length >= MapRoom3Data.MAX_CELLS_TO_REQUEST) {
                        break;
                    }
                }
            }
            _loc11_++;
        }
        if (_loc2_.length == 0) {
            return;
        }
        let _loc12_: any[] = [["cellids", JSON.stringify(_loc2_)]];
        if (MapRoom3Data.DEBUG_WORLD_ID) {
            _loc12_.push(["worldid", MapRoom3Data.DEBUG_WORLD_ID]);
        }
        _loc12_.push(["token", LOGIN.token]);
        this.ioAskCells(_loc12_);
    }

    /**
     * Cells asked for: one request at a time (m_PendingCellDataRequest). (Inferno-only, 21 December: the answer to a request
     * of before the map was shut, come after it was open again, was taken for the new request's: the new one's own answer
     * was then thrown away and its cells, marked as asked for, stayed empty until the map was opened again. Only the
     * answer of the request under way counts.)
     */
    private ioAskCells(request: any[]): void {
        this.m_PendingCellDataRequest = request;
        new URLLoaderApi().load(MapRoom3Data.GetCellsRequestURL(), request, (data: any): void => {
            if (this.m_PendingCellDataRequest === request) {
                this.OnCellDataLoaded(data);
            }
        }, (e: any = null): void => {
            if (this.m_PendingCellDataRequest === request) {
                this.ioCellsFailed(e);
            }
        });
    }

    /** Inferno-only: cells that didn't come are asked for again (after a few seconds), not left waiting for good. */
    private ioCellsFailed(param1: any = null): void {
        let pending: any[] = this.m_PendingCellDataRequest;
        this.m_PendingCellDataRequest = null;
        if (!pending || !this.m_ExpiryTimeByCellId) {
            return;
        }
        try {
            for (let id of JSON.parse(String(pending[0][1]))) {
                if (this.m_ExpiryTimeByCellId.get(id) == -1) {
                    this.m_ExpiryTimeByCellId.delete(id);
                }
            }
        } catch (e) {
        }
        // (19 December, the list's #3: after the wait a limit's refusal asks for, else 4, 8, then 15 s, as Map Room 2's
        // backing off; it was every 4 s, each refused again until the minute was over)
        this.ioCellsFails++;
        let asked: number = 0;
        try {
            asked = Number((param1 && param1.wait) || (param1 && param1.errorDetails && param1.errorDetails.data && param1.errorDetails.data.wait) || 0);
        } catch (e) {
        }
        let back: int = [4000, 8000, 15000][Math.min(2, this.ioCellsFails - 1)] | 0;
        this.ioCellsRetryAt = getTimer() + Math.max(back, asked > 0 ? Math.min(60, asked) * 1000 : 0);
        // (Map Room 3 closed to the player meanwhile (the panel's switch): said once, and no more asking)
        let refused: any = param1 && param1.errorDetails && param1.errorDetails.data ? param1.errorDetails.data.io_refused : null;
        if (refused == "mr3") {
            this.ioCellsRetryAt = int.MAX_VALUE;
            GLOBAL.Message(KEYS.Get("io_mr3_closed"));
        }
    }

    private OnCellDataLoaded(serverData: any): void {
        if (this.m_PendingCellDataRequest == null) {
            return;
        }
        if (GLOBAL.INFERNO_ONLY && MapRoom3Data.ioNoCells(serverData)) {
            this.ioCellsFailed(serverData);
            return;
        }
        this.ioCellsRetryAt = 0;
        this.ioCellsFails = 0;
        this.m_PendingCellDataRequest = null;
        this.ParseCellData(serverData);
    }

    private ParseCellData(serverData: any): void {
        let cellDataArray: any[] = null;
        let cellData: any = null;
        let mapRoomCell: MapRoom3Cell = null;
        let cellID: int = 0;
        if (serverData == null || serverData.celldata == null) {
            return;
        }
        cellDataArray = as3.cast(serverData.celldata, Array);
        let timer: int = getTimer();
        let cellDataArrayLength: uint = cellDataArray.length;
        let index: int = 0;
        while (index < cellDataArrayLength) {
            cellData = cellDataArray[index];
            mapRoomCell = this.GetMapRoom3Cell(cellData.x | 0, cellData.y | 0);
            // (Inferno-only, 16 December: a place the player no longer holds, or no longer a stronghold, loses its reach
            // and its buffs' marks; the original only ever added them, so they stayed until the map opened again)
            let ioWasMine: boolean = GLOBAL.INFERNO_ONLY && mapRoomCell.isDataLoaded && mapRoomCell.isOwnedByPlayer;
            let ioWasStronghold: boolean = GLOBAL.INFERNO_ONLY && mapRoomCell.isDataLoaded && mapRoomCell.cellType == EnumYardType.STRONGHOLD;
            mapRoomCell.Setup(cellData);
            if (ioWasMine && !mapRoomCell.isOwnedByPlayer) {
                this.ioUnlinkHeld(mapRoomCell);
            }
            if (ioWasStronghold && mapRoomCell.cellType != EnumYardType.STRONGHOLD) {
                this.ioUnlinkStronghold(mapRoomCell);
            }
            cellID = MapRoomManager.instance.CalculateCellId(mapRoomCell.cellX, mapRoomCell.cellY);
            this.m_ExpiryTimeByCellId.set(cellID, timer + MapRoom3Data.DEFAULT_CELL_EXPIRIY_TIME);
            if (mapRoomCell.isOwnedByPlayer) {
                this.m_ExpiryTimeByCellId.set(cellID, timer + MapRoom3Data.PLAYER_CELL_EXPIRIY_TIME);
                this.UpdateCellsInAttackRange(mapRoomCell);
                if (this.m_PlayerOwnedCells.indexOf(mapRoomCell) == -1) {
                    this.m_PlayerOwnedCells.push(mapRoomCell);
                }
            }
            if (mapRoomCell.cellType == EnumYardType.STRONGHOLD) {
                this.UpdateCellsInStrongholdRange(mapRoomCell);
            }
            index++;
        }
        if (serverData.alliancedata != null) {
            this.OnAllianceDataLoaded(as3.cast(serverData.alliancedata, Array));
        }
        if (MapRoom3.mapRoom3Window != null) {
            MapRoom3.mapRoom3Window.Refresh();
        }
    }

    private UpdateCellsInAttackRange(param1: MapRoom3Cell): void {
        let _loc2_: MapRoom3Cell = null;
        let _loc3_: Vector<MapRoom3Cell> = null;
        // (Inferno-only, 21 December: the player's own places are read again every 30 seconds, and each time every cell in
        // their reach was looked up and added again (each searched for among the 1,951 of a stronghold's 25): 150 ms for
        // 30 places on a computer, a hitch twice a minute. Linked once; again only when the reach changes)
        let ioFirst: boolean = GLOBAL.INFERNO_ONLY && !param1.hasCellsInAttackRange;
        if (GLOBAL.INFERNO_ONLY && !ioFirst && param1.ioReachLinked == param1.attackRange) {
            return;
        }
        param1.ioReachLinked = param1.attackRange;
        _loc3_ = this.GetHexCellsInRange(param1, param1.attackRange);
        let _loc4_: uint = _loc3_.length >>> 0;
        let _loc5_: uint = 0;
        if (ioFirst) {
            while (_loc5_ < _loc4_) {
                as3.vget(_loc3_, _loc5_).AddInAttackRangeOf(param1);
                _loc5_++;
            }
            param1.ioSetCellsInAttackRange(_loc3_);
            return;
        }
        while (_loc5_ < _loc4_) {
            _loc2_ = as3.vget(_loc3_, _loc5_);
            param1.AddCellInAttackRange(_loc2_);
            _loc2_.AddInAttackRangeOf(param1);
            _loc5_++;
        }
    }

    private static ioDrop(v: Vector<MapRoom3Cell>, c: MapRoom3Cell): void {
        if (v) {
            let i: int = v.indexOf(c);
            if (i >= 0) {
                v.splice(i, 1);
            }
        }
    }

    /** Inferno-only: a place no longer the player's: out of their list, its reach gone. */
    private ioUnlinkHeld(c: MapRoom3Cell): void {
        MapRoom3Data.ioDrop(this.m_PlayerOwnedCells as any, c);
        c.ioReachLinked = -1;
        let reach: Vector<MapRoom3Cell> = c.cellsInAttackRange;
        if (reach) {
            for (let t of reach) {
                MapRoom3Data.ioDrop(t.inAttackRangeOfCells, c);
            }
            reach.length = 0;
        }
    }

    /** Inferno-only: a stronghold no more: the places around it no longer in its range (25, the largest since 18 December). */
    private ioUnlinkStronghold(c: MapRoom3Cell): void {
        c.ioHoldLinked = -1;
        for (let t of this.GetHexCellsInRange(c, 25)) {
            MapRoom3Data.ioDrop(t.inRangeOfStrongholds, c);
        }
    }

    private UpdateCellsInStrongholdRange(param1: MapRoom3Cell): void {
        let _loc2_: MapRoom3Cell = null;
        let _loc3_: Vector<MapRoom3Cell> = null;
        // (21 December: once, as the reach above: every stronghold in sight, each time its cell was read again)
        if (GLOBAL.INFERNO_ONLY && param1.ioHoldLinked == param1.attackRange) {
            return;
        }
        param1.ioHoldLinked = param1.attackRange;
        _loc3_ = this.GetHexCellsInRange(param1, param1.attackRange);
        let _loc4_: uint = _loc3_.length >>> 0;
        let _loc5_: uint = 0;
        while (_loc5_ < _loc4_) {
            _loc2_ = as3.vget(_loc3_, _loc5_);
            _loc2_.AddInRangeOfStronghold(param1);
            _loc5_++;
        }
    }

    private OnAllianceDataLoaded(param1: any[]): void {
        let _loc4_: any = null;
        let _loc5_: int = 0;
        let _loc2_: uint = param1.length;
        let _loc3_: uint = 0;
        while (_loc3_ < _loc2_) {
            _loc5_ = (_loc4_ = param1[_loc3_]).alliance_id | 0;
            if (this.m_AllianceDataById.get(_loc5_) != null) {
                this.m_AllianceDataById.get(_loc5_).Map(_loc4_);
            } else {
                this.m_AllianceDataById.set(_loc5_, new MapRoom3AllianceData(_loc4_));
            }
            _loc3_++;
        }
    }

    public GetHexCellsInRange(param1: MapRoom3Cell, param2: int): Vector<MapRoom3Cell> {
        let _loc3_: MapRoom3Cell = null;
        let _loc12_: int = 0;
        let _loc4_: Vector<MapRoom3Cell> = new Vector<MapRoom3Cell>(0, false, MapRoom3Cell);
        let _loc5_: int = param1.cellX;
        let _loc6_: int = param1.cellY;
        let _loc7_: int = 0;
        let _loc8_: int = ((_loc7_ = (_loc5_ - (!(!(_loc6_ % 2)) ? Math.floor(Number(param2) * 0.5) : Math.ceil(Number(param2) * 0.5))) | 0) + param2) | 0;
        let _loc9_: int = (_loc6_ - param2) | 0;
        let _loc10_: int = (_loc6_ + param2) | 0;
        let _loc11_: int = _loc9_;
        if (GLOBAL.INFERNO_ONLY && this.m_Width > 0 && this.m_Height > 0) {
            // (22 December: the same cells in the same order, each row's place worked out once and the cells taken from it
            // (up to 1,951 a stronghold, for every one read as the map opens); every x, y is a cell: the map wraps)
            let all: any = this.m_MapRoom3Cells;
            let out: any = _loc4_;
            while (_loc11_ <= _loc10_) {
                let base: int = (((_loc11_ % this.m_Height) + this.m_Height) % this.m_Height) * this.m_Width;
                for (let x: int = _loc7_; x <= _loc8_; x++) {
                    let at: int = base + (((x % this.m_Width) + this.m_Width) % this.m_Width);
                    out[out.length] = all[at] || this.GetMapRoom3Cell(x, _loc11_);
                }
                if (_loc11_ < _loc6_) {
                    if (_loc11_ % 2) {
                        _loc8_++;
                    } else {
                        _loc7_--;
                    }
                } else if (_loc11_ % 2) {
                    _loc7_++;
                } else {
                    _loc8_--;
                }
                _loc11_++;
            }
            return _loc4_;
        }
        while (_loc11_ <= _loc10_) {
            _loc12_ = _loc7_;
            while (_loc12_ <= _loc8_) {
                _loc3_ = this.GetMapRoom3Cell(_loc12_, _loc11_);
                if (_loc3_ != null && _loc3_ != this.m_BorderCell) {
                    _loc4_.push(_loc3_);
                }
                _loc12_++;
            }
            if (_loc11_ < _loc6_) {
                if (_loc11_ % 2) {
                    _loc8_++;
                } else {
                    _loc7_--;
                }
            } else if (_loc11_ % 2) {
                _loc7_++;
            } else {
                _loc8_--;
            }
            _loc11_++;
        }
        return _loc4_;
    }
}
