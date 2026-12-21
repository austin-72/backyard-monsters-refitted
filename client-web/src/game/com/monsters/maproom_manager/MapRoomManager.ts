import * as as3 from "as3";
import { Sprite } from "flash/display";
import { ASObject, Vector, int } from "as3";
import { IOErrorEvent } from "flash/events";
import { Dictionary, clearInterval, getTimer, setInterval } from "flash/utils";
import { ALLIANCES, BASE, EnumYardType, BUILDINGS, CModifiableProperty, com_monsters_maproom_advanced_MapRoom as MapRoom, GLOBAL, IMapRoom, IMapRoomCell, INFERNO_DESCENT_POPUPS, IoMr3Minimap, IoReplayPlayer, ImageCache, KEYS, MapRoom3Data, LOGGER, MapRoom3, MapRoom3Cell, MONSTERBAITER, PLEASEWAIT, SingletonLock, URLLoaderApi, WMATTACK } from "@game";

export class MapRoomManager extends ASObject {
    static {
        as3.fields(this, { m_CurrentMapRoom: null, m_MapRoom3URL: null, m_MapRoomVersion: 1, m_AttackCostMultiplier: null, ioMr3: null, ioMr2Kept: null, ioMr2Version: 2, ioOpenMr3WhenHome: false });
    }

    private static s_Instance: MapRoomManager = null;

    public static readonly MAP_ROOM_VERSION_1: int = 1;

    public static readonly MAP_ROOM_VERSION_2: int = 2;

    public static readonly MAP_ROOM_VERSION_3: int = 3;
    private m_CurrentMapRoom: IMapRoom;
    private m_MapRoom3URL: string;
    private m_MapRoomVersion: int;
    private m_AttackCostMultiplier: CModifiableProperty;

    public $ctor(param1?: SingletonLock): void {
        this.m_AttackCostMultiplier = new CModifiableProperty(Number.MAX_VALUE, Number.MIN_VALUE, 1);
        super.$ctor();
    }

    /**
     * Inferno-only Map Room 3 (15 December, the user's): a third map beside Map Room 1 and 2, never a move. Its own
     * MapRoom3 (ioMr3) is the current map only while its window is open (ioMr3Enter); every yard loaded from it is
     * loaded as Map Room 2 loads yards (BASE.LoadBase: ioMr3Leave), with Map Room 2's rules, and says to the server it
     * comes from Map Room 3 (BASE.ioMr3Next). Map Room 3's own rules (the stock game's isInMapRoom3: monsters' costs,
     * housing, the store...) never apply to a yard.
     */
    public ioMr3: MapRoom3;
    private ioMr2Kept: IMapRoom;
    private ioMr2Version: int;
    /** After an attack from Map Room 3: home, then Map Room 3 again (MAPROOM_INFERNO.ioHomeStep). */
    public ioOpenMr3WhenHome: boolean;
    /** (19 December, the overnight hunt) said, and the map round it asked for again, once Map Room 3 is open again after a
     * home's move (IoRelocate): the yard's reload cleared the message, and the old home could stay drawn. */
    public static ioAfterOpen: any = null;

    /** Map Room 3's window is the current map. */
    public get ioInMr3(): boolean {
        return this.ioMr3 != null && this.m_CurrentMapRoom === this.ioMr3;
    }

    /** A yard from Map Room 3 is on screen (looked at or attacked): its buttons are Map Room 3's (UI_VISITOR). */
    public get ioViewingMr3(): boolean {
        return GLOBAL.INFERNO_ONLY && Boolean(BASE.ioFromMr3) && GLOBAL._currentCell instanceof MapRoom3Cell;
    }

    /** The stock game's Map Room 3 checks that are about the map and its cells (not a yard's rules). */
    public get ioMr3Like(): boolean {
        return this.isInMapRoom3 || this.ioViewingMr3;
    }

    public ioMr3Enter(): void {
        // (Inferno-only, 18 December, night, "improving MR3 performance (... loading times)": the minimap's data (the
        // lava pools, the ground's heights) asked for now, beside the map's own requests, not once the map is up)
        IoMr3Minimap.prefetch();
        // (and its first cells, beside its header: MapRoom3Data.ioPrefetchInit)
        MapRoom3Data.ioPrefetchInit();
        // (its pictures, asked for at the back as the game started, moved to the front if still waiting)
        ImageCache.ioHurry("worldmap/", 1);
        if (!this.ioMr3) {
            this.ioMr3 = new MapRoom3(this.m_MapRoom3URL + "ioheader");
        }
        if (this.m_CurrentMapRoom !== this.ioMr3) {
            this.ioMr2Kept = this.m_CurrentMapRoom;
            this.ioMr2Version = this.m_MapRoomVersion;
            this.m_CurrentMapRoom = as3.cast(this.ioMr3, IMapRoom);
        }
        this.m_MapRoomVersion = MapRoomManager.MAP_ROOM_VERSION_3;
    }

    /**
     * Inferno-only (16 December night): Map Room 3's window closed: it stays the map to open again, but the game is on
     * Map Room 2's rules (the version) while it is shut, so a yard isn't played or saved as the stock Map Room 3's
     * (isInMapRoom3: its monsters saved per monster, its flinger and saves Map Room 3's). Show (and ioMr3Enter) put
     * Map Room 3's back when it opens.
     */
    public ioMr3Closed(): void {
        if (this.ioMr3 && this.m_CurrentMapRoom === this.ioMr3 && this.m_MapRoomVersion == MapRoomManager.MAP_ROOM_VERSION_3) {
            this.m_MapRoomVersion = this.ioMr2Version || MapRoomManager.MAP_ROOM_VERSION_2;
        }
    }

    public ioMr3Leave(): void {
        if (this.ioMr3 && this.m_CurrentMapRoom === this.ioMr3) {
            this.m_CurrentMapRoom = this.ioMr2Kept || new MapRoom();
            this.m_MapRoomVersion = this.ioMr2Version || MapRoomManager.MAP_ROOM_VERSION_2;
            this.ioMr2Kept = null;
        }
    }

    /**
     * Inferno-only: the Map Room 3 home moved (MapRoom3WindowHUD's Move Home): its map made again from the server, after
     * a trip home (the yard isn't loaded while the map is open), then Map Room 3 opens there.
     */
    public ioMr3Moved(): void {
        if (this.ioInMr3) {
            if (this.isOpen) {
                this.Hide();
            }
            this.ioMr3Leave();
        }
        this.ioMr3 = null;
        // (#187: the kept copy of the last opening is of the old home)
        MapRoom3Data.ioCacheDrop();
        GLOBAL._currentCell = null;
        BASE.ioFromMr3 = false;
        // (#210: and the home yard's loading out of sight, as for an attack's Back to the map)
        MapRoomManager.ioShowCover();
        this.ioOpenMr3WhenHome = true;
        BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.MAIN_YARD);
    }

    /**
     * Before a map opens: Map Room 3 when the yard on screen came from it (its Open Map, an attack's end). Map Room 3's
     * cells are asked for again when it becomes the current map here (`setup`: Show alone, which doesn't).
     */
    private ioPickMap(setup: boolean = false): void {
        if (GLOBAL.INFERNO_ONLY && this.ioViewingMr3 && !this.ioInMr3) {
            this.ioMr3Enter();
            if (setup) {
                this.ioMr3.Setup();
            }
        }
    }

    public static get instance(): MapRoomManager {
        return MapRoomManager.s_Instance = MapRoomManager.s_Instance || new MapRoomManager(new SingletonLock());
    }

    public get currentMapRoom(): IMapRoom {
        return this.m_CurrentMapRoom;
    }

    public get mapRoom3URL(): string {
        return this.m_MapRoom3URL;
    }

    public set mapRoom3URL(param1: string) {
        this.m_MapRoom3URL = param1;
    }

    public get attackCostMultiplier(): CModifiableProperty {
        return this.m_AttackCostMultiplier;
    }

    public get isInMapRoom2(): boolean {
        return this.m_MapRoomVersion == MapRoomManager.MAP_ROOM_VERSION_2;
    }

    public get isInMapRoom3(): boolean {
        return this.m_MapRoomVersion == MapRoomManager.MAP_ROOM_VERSION_3;
    }

    public get isInMapRoom2or3(): boolean {
        return this.isInMapRoom2 || this.isInMapRoom3;
    }

    public set bookmarkData(param1: any) {
        this.m_CurrentMapRoom.bookmarkData = param1;
    }

    public set mapWidth(param1: int) {
        this.m_CurrentMapRoom.mapWidth = param1;
    }

    public set mapHeight(param1: int) {
        this.m_CurrentMapRoom.mapHeight = param1;
    }

    public get worldID(): int {
        return this.m_CurrentMapRoom.worldID;
    }

    public set worldID(param1: int) {
        this.m_CurrentMapRoom.worldID = param1;
    }

    public get isOpen(): boolean {
        return this.m_CurrentMapRoom.isOpen;
    }

    public get flingerInRange(): boolean {
        return this.m_CurrentMapRoom.flingerInRange;
    }

    public get viewOnly(): boolean {
        return this.m_CurrentMapRoom.viewOnly;
    }

    public get playerOwnedCells(): Vector<IMapRoomCell> {
        return this.ioCellMap.playerOwnedCells;
    }

    public get allianceDataById(): Dictionary {
        return this.ioCellMap.allianceDataById;
    }

    /**
     * Inferno-only: the map a Map Room 3 cell's questions go to (its id, its neighbours, the player's own cells for its
     * reach and price): Map Room 3's own while one of its yards is on screen, though Map Room 2 is the current map then.
     */
    private get ioCellMap(): IMapRoom {
        return this.ioMr3 && this.ioViewingMr3 ? as3.cast(this.ioMr3, IMapRoom) : this.m_CurrentMapRoom;
    }

    public init(onMapRoom3: boolean, mapRoom3HeaderURL: string): void {
        this.m_CurrentMapRoom = as3.cast(onMapRoom3 ? new MapRoom3(mapRoom3HeaderURL) : new MapRoom(), IMapRoom);
        if (onMapRoom3) {
            this.mapRoomVersion = MapRoomManager.MAP_ROOM_VERSION_3;
        }
    }

    public OnMapRoom3RelocationSuccessful(param1: string): void {
        this.BookmarksClear();
        GLOBAL._currentCell = null;
        this.m_CurrentMapRoom = new MapRoom3(param1);
    }

    public set mapRoomVersion(param1: int) {
        if (param1 != MapRoomManager.MAP_ROOM_VERSION_1 && param1 != MapRoomManager.MAP_ROOM_VERSION_2 && param1 != MapRoomManager.MAP_ROOM_VERSION_3) {
            return;
        }
        if (param1 == MapRoomManager.MAP_ROOM_VERSION_1 && this.m_CurrentMapRoom instanceof MapRoom3) {
            param1 = MapRoomManager.MAP_ROOM_VERSION_3;
        }
        this.m_MapRoomVersion = param1;
    }

    public get mapRoomVersion(): int {
        return this.m_MapRoomVersion;
    }

    public SetupAndShow(): void {
        this.ioPickMap();
        this.m_CurrentMapRoom.Setup();
        this.Show();
    }

    /**
     * Inferno-only (QoL #677): Open Map from a yard you were looking at: the map, with that yard's window open
     * again (its Attack, Take over, Message), not the map alone.
     */
    /**
     * Inferno-only (admintester's #210, "back to map button opens your yard first before the map, it should just open
     * the map (same for some other buttons too)"): from a yard that came from Map Room 3 (an attack's end, its Back to
     * the map, Enter it, Attack again; a place taken), Map Room 3 straight over it, as Map Room 2's attacks do; the
     * home yard first only when it doesn't open so.
     */
    public ioBackToMr3(): void {
        // (Map Room 3 opened straight over the attacked yard kept that attack's bars on screen (its "destroyed" bar, its
        // monsters, its loot for resources): the home yard is still loaded under it, as the map's own rules need, but
        // out of sight: the map's ground covers the screen until Map Room 3 is up (ioHideCover, MapRoom3))
        MapRoomManager.ioShowCover();
        this.ioOpenMr3WhenHome = true;
        BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.MAIN_YARD);
    }

    private static _ioCover: Sprite = null;

    /** (#210) the screen covered in the map's ground colour (under the "please wait"), at most 20 seconds. */
    public static ioShowCover(): void {
        MapRoomManager.ioHideCover();
        let c: Sprite = new Sprite();
        c.name = "ioMr3Cover";
        c.graphics.beginFill(0x2A140C, 1);
        c.graphics.drawRect(-4000, -4000, 12000, 12000);
        c.graphics.endFill();
        c.mouseEnabled = true;
        // (on the top layer, under what is there (the "please wait"): the yard's loading clears the UI layer)
        GLOBAL._layerTop.addChildAt(c, 0);
        MapRoomManager._ioCover = c;
        MapRoomManager.ioWatchCover(c);
    }

    /**
     * Inferno-only (21 December, 72's #228, "My game broke": after a take's "Enter it" the home yard was loaded and Map
     * Room 3 never asked for, the cover all he saw, up to its 20 seconds): the way back watched on its own timer, not the
     * yard's steps. The home yard up 2.5 s and no map on its way: Map Room 3 asked for again; still none 4 s later, or
     * a tribe's raid on the yard (the map can't open during one): the cover goes, and what the game was doing is
     * reported.
     */
    private static ioWatchCover(c: Sprite): void {
        let started: number = getTimer();
        let homeAt: number = 0;
        let askedAt: number = 0;
        let timer: any = null;
        let giveUp = (why: string): void => {
            clearInterval(timer);
            MapRoomManager.ioHideCover();
            MapRoomManager.instance.ioOpenMr3WhenHome = false;
            MapRoom3.ioFocus = null;
            MapRoom3.ioEnterAt = null;
            MapRoom3.ioAttackAt = null;
            if (why) {
                LOGGER.Log("err", "Map Room 3 didn't open on the way back (" + why + "): " + MapRoomManager.ioWayBackState());
            }
        };
        timer = setInterval((): void => {
            if (MapRoomManager._ioCover !== c) {
                clearInterval(timer);
                return;
            }
            let now: number = getTimer();
            if (now - started > 30000) {
                giveUp("30 s");
                return;
            }
            if (GLOBAL.mode != GLOBAL.e_BASE_MODE.BUILD || BASE._loading || !BASE.isMainYard) {
                homeAt = 0;
                return;
            }
            homeAt = homeAt || now;
            if (WMATTACK._inProgress) {
                giveUp("");
                return;
            }
            // (on its way: the save waited for, or the map's data: its own "please wait" is over the cover)
            if (GLOBAL.ioMapOpening()) {
                return;
            }
            if (!askedAt && now - homeAt > 2500) {
                askedAt = now;
                LOGGER.Log("log", "Map Room 3 asked for again on the way back: " + MapRoomManager.ioWayBackState());
                MapRoomManager.instance.ioOpenMr3WhenHome = false;
                GLOBAL.ShowMap(null, 3);
            } else if (askedAt && now - askedAt > 4000) {
                giveUp("asked twice");
            }
        }, 250);
    }

    /** (#228) what the game was doing, for the report. */
    private static ioWayBackState(): string {
        return JSON.stringify({ "halted": GLOBAL.isHalted, "render": GLOBAL._render, "catchup": GLOBAL._catchup, "saving": BASE._saving, "unsaved": BASE._saveCounterA != BASE._saveCounterB, "held": BASE._blockSave, "asked": MapRoomManager.instance.ioOpenMr3WhenHome, "open": GLOBAL.isMapOpen(), "replay": Boolean((IoReplayPlayer as any)._on), "raid": WMATTACK._inProgress });
    }

    /** (#210) the cover put back on the new top layer when the yard's layers are made again (BASE.Cleanup). */
    public static ioReattachCover(): void {
        let c: Sprite = MapRoomManager._ioCover;
        if (c && c.parent !== GLOBAL._layerTop) {
            if (c.parent) {
                c.parent.removeChild(c);
            }
            GLOBAL._layerTop.addChildAt(c, 0);
        }
    }

    public static ioHideCover(): void {
        let c: Sprite = MapRoomManager._ioCover;
        MapRoomManager._ioCover = null;
        if (c && c.parent) {
            c.parent.removeChild(c);
        }
    }

    public ioSetupAndShowYard(): void {
        this.ioPickMap();
        this.m_CurrentMapRoom.Setup();
        let cell: any = GLOBAL._currentCell;
        if (this.isInMapRoom2 && cell && !cell._mine) {
            MapRoom.showEnemyWait = true;
        }
        this.Show();
    }

    public Show(): void {
        this.ioPickMap(true);
        // (Inferno-only: Map Room 3 opening again after its window was shut: its rules back, ioMr3Closed)
        if (GLOBAL.INFERNO_ONLY && this.ioMr3 && this.m_CurrentMapRoom === this.ioMr3) {
            this.m_MapRoomVersion = MapRoomManager.MAP_ROOM_VERSION_3;
        }
        if (GLOBAL.mode === "build") {
            GLOBAL.m_mapRoomFunctional = true;
        }
        if (WMATTACK._inProgress || Boolean(MONSTERBAITER._attacking)) {
            return;
        }
        if (!GLOBAL._flags.discordOldEnough) {
            GLOBAL.Message(KEYS.Get("newmap_discord_age"));
            return;
        }
        if (GLOBAL._flags.maproom2 != 1) {
            GLOBAL.Message(KEYS.Get("map_msg_disabled"));
            return;
        }
        // (Inferno-only, 18 October, the user's: a wrecked Map Room still opens the map: GLOBAL.ioMapRoomWorks)
        if ((!BASE.isMainYard || GLOBAL.ioMapRoomWorks() || GLOBAL.mode != GLOBAL.e_BASE_MODE.BUILD) && (GLOBAL.mode == "help" || !this.isOpen)) {
            PLEASEWAIT.Show(KEYS.Get("newmap_opening"));
            if (this.isOpen) {
                this.Hide();
            }
            GLOBAL._showMapWaiting = 1;
            return;
        }
        if (!GLOBAL._bMap) {
            BUILDINGS.ioNeed(KEYS.Get("map_msg_notbuilt"), 11);
            return;
        }
        if (!GLOBAL._bMap._canFunction) {
            GLOBAL.Message(KEYS.Get("map_msg_damaged"));
            return;
        }
    }

    public ReadyToShow(): boolean {
        return this.m_CurrentMapRoom.ReadyToShow();
    }

    public ShowDelayed(param1: boolean = false): void {
        this.m_CurrentMapRoom.ShowDelayed(param1);
    }

    public Hide(): void {
        this.m_CurrentMapRoom.Hide();
    }

    public Tick(): void {
        this.m_CurrentMapRoom.Tick();
    }

    public TickFast(): void {
        if (this.m_CurrentMapRoom != null) {
            this.m_CurrentMapRoom.TickFast();
        }
    }

    public BookmarksClear(): void {
        this.m_CurrentMapRoom.BookmarksClear();
    }

    public ResizeHandler(): void {
        this.m_CurrentMapRoom.ResizeHandler();
    }

    public FindCell(param1: int, param2: int): IMapRoomCell {
        return this.ioCellMap.FindCell(param1, param2);
    }

    public LoadCell(param1: int, param2: int, param3: boolean = false): void {
        this.m_CurrentMapRoom.LoadCell(param1, param2, param3);
    }

    public CalculateCellId(param1: int, param2: int): int {
        return this.ioCellMap.CalculateCellId(param1, param2);
    }

    public GetHexCellsInRange(param1: int, param2: int, param3: int): Vector<MapRoom3Cell> {
        let _loc4_: MapRoom3 = null;
        return !(!(_loc4_ = as3.as(this.ioCellMap, MapRoom3))) ? _loc4_.GetHexCellsInRange(param1, param2, param3) : new Vector<MapRoom3Cell>(0, false, MapRoom3Cell);
    }

    public GetClosestCell(param1: int, param2: int, param3: int): MapRoom3Cell {
        let _loc4_: MapRoom3 = null;
        return !(!(_loc4_ = as3.as(this.ioCellMap, MapRoom3))) ? _loc4_.GetClosestCell(param1, param2, param3) : null;
    }

    public UpgradeToMapRoom3(): void {
        if (GLOBAL.INFERNO_ONLY) {
            // There is no Map Room 3 on an inferno-only server.
            return;
        }
        if (ALLIANCES._myAlliance != null) {
            GLOBAL.Message(KEYS.Get("map_alliance_upgrade", { "v1": ALLIANCES._myAlliance.name }));
            return;
        }

        GLOBAL._save = false;
        PLEASEWAIT.Show(KEYS.Get("upgrading_to_map_room3"));
        new URLLoaderApi().load(this.m_MapRoom3URL + "setmapversion", [["version", 3]], as3.bind(this, this.MapRoom3UpgradeSuccess), as3.bind(this, this.MapRoom3UpgradeFail));
    }

    private MapRoom3UpgradeSuccess(param1: any): void {
        GLOBAL._save = true;
        if (param1.error == 0) {
            this.init(true, GLOBAL._apiURL + "bm/getnewmap");
            this.m_CurrentMapRoom.Setup();

            PLEASEWAIT.Show(KEYS.Get("nwm_loading"));
            GLOBAL._showMapWaiting = 1;
        } else {
            PLEASEWAIT.Hide();
            LOGGER.Log("err", as3.str(param1.error));
            GLOBAL.ErrorMessage("Error upgrading to Map Room 3");
        }
    }

    private MapRoom3UpgradeFail(param1: IOErrorEvent): void {
        GLOBAL._save = true;
        PLEASEWAIT.Hide();
        LOGGER.Log("err", "HTTP error upgrading to Map Room 3");
        GLOBAL.ErrorMessage("HTTP error upgrading to Map Room 3");
    }

    public DowngradeFromMapRoom3(): void {
        if (this.m_CurrentMapRoom instanceof MapRoom3) {
            this.m_CurrentMapRoom = new MapRoom();
        }
        this.m_MapRoomVersion = MapRoomManager.MAP_ROOM_VERSION_1;
    }

    public CheckForAndForceUpgradeFromMapRoom1(): void {
        if (this.isInMapRoom3 == true) {
            return;
        }
        if (this.currentMapRoom instanceof MapRoom3) {
            return;
        }
        if (BASE.isInfernoMainYardOrOutpost == true) {
            return;
        }
        if (INFERNO_DESCENT_POPUPS.isInDescent() == true) {
            return;
        }
        if (PLEASEWAIT._mc != null) {
            return;
        }
        if (MapRoomManager.instance.isInMapRoom2 == false) {
        }
    }
}
