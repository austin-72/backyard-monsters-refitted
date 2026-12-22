import * as as3 from "as3";
import { ASObject, Vector, int, uint } from "as3";
import { Dictionary, getTimer } from "flash/utils";
import { IoQuests, ABTest, BASE, Console, EnumBaseRelationship, EnumYardType, GLOBAL, IMapRoomCell, KEYS, LOGIN, MapRoom3, MapRoom3AllianceData, MapRoom3AssetCache, MapRoom3CellData, MapRoom3CellGraphic, MapRoom3Data, MapRoom3TileSetManager, MapRoomManager, IoMr3Wrap, PLEASEWAIT, POWERUPS, TRIBES, URLLoaderApi } from "@game";

export class MapRoom3Cell extends ASObject implements IMapRoomCell {
    static {
        as3.implement(this, [IMapRoomCell]);
        as3.fields(this, { ioPrice: null, ioPriceFar: false, ioPriceShiny: 0, ioPriceAt: 0, ioPriceNone: -100000, ioPriceAsking: false, ioIntel: 0, ioHarvest: 0, ioUnderAttack: 0, ioProtEnds: 0, ioReachLinked: -1, ioHoldLinked: -1, m_CellData: null, m_CellGraphic: null, m_CellHeaderBitField: 0 });
    }

    private static ATTACK_COST_MULTIPLIERS_BY_TOWN_HALL_LEVEL: any[]; // const

    private static MAX_BITS_CELL_X: uint; // const

    private static MAX_BITS_CELL_Y: uint; // const

    private static MAX_BITS_CELL_HEIGHT: uint; // const

    private static MAX_BITS_CELL_TYPE: uint; // const

    private static MAX_VALUE_CELL_X: uint; // const

    private static MAX_VALUE_CELL_Y: uint; // const

    private static MAX_VALUE_CELL_HEIGHT: uint; // const

    private static MAX_VALUE_CELL_TYPE: uint; // const

    private static BIT_SHIFT_CELL_X: uint; // const

    private static BIT_SHIFT_CELL_Y: uint; // const

    private static BIT_SHIFT_CELL_HEIGHT: uint; // const

    private static BIT_SHIFT_CELL_TYPE: uint; // const

    private static s_CellsInAttackRange: Dictionary;

    private static s_InAttackRangeOfCells: Dictionary;

    private static s_InRangeOfStrongholds: Dictionary;

    private static s_CurrentBuffEffectFrames: Dictionary;

    static {
        as3.lazyStatics(this, { ATTACK_COST_MULTIPLIERS_BY_TOWN_HALL_LEVEL: null, MAX_BITS_CELL_X: 0, MAX_BITS_CELL_Y: 0, MAX_BITS_CELL_HEIGHT: 0, MAX_BITS_CELL_TYPE: 0, MAX_VALUE_CELL_X: 0, MAX_VALUE_CELL_Y: 0, MAX_VALUE_CELL_HEIGHT: 0, MAX_VALUE_CELL_TYPE: 0, BIT_SHIFT_CELL_X: 0, BIT_SHIFT_CELL_Y: 0, BIT_SHIFT_CELL_HEIGHT: 0, BIT_SHIFT_CELL_TYPE: 0, s_CellsInAttackRange: null, s_InAttackRangeOfCells: null, s_InRangeOfStrongholds: null, s_CurrentBuffEffectFrames: null }, () => {
            MapRoom3Cell.ATTACK_COST_MULTIPLIERS_BY_TOWN_HALL_LEVEL = [0, 100, 200, 400, 800, 1600, 4000, 10000, 25000, 75000, 225000];
            MapRoom3Cell.MAX_BITS_CELL_X = 9;
            MapRoom3Cell.MAX_BITS_CELL_Y = 9;
            MapRoom3Cell.MAX_BITS_CELL_HEIGHT = 7;
            MapRoom3Cell.MAX_BITS_CELL_TYPE = 7;
            MapRoom3Cell.MAX_VALUE_CELL_X = (Math.pow(2, MapRoom3Cell.MAX_BITS_CELL_X) - 1) >>> 0;
            MapRoom3Cell.MAX_VALUE_CELL_Y = (Math.pow(2, MapRoom3Cell.MAX_BITS_CELL_Y) - 1) >>> 0;
            MapRoom3Cell.MAX_VALUE_CELL_HEIGHT = (Math.pow(2, MapRoom3Cell.MAX_BITS_CELL_HEIGHT) - 1) >>> 0;
            MapRoom3Cell.MAX_VALUE_CELL_TYPE = (Math.pow(2, MapRoom3Cell.MAX_BITS_CELL_TYPE) - 1) >>> 0;
            MapRoom3Cell.BIT_SHIFT_CELL_X = 0;
            MapRoom3Cell.BIT_SHIFT_CELL_Y = (MapRoom3Cell.BIT_SHIFT_CELL_X + MapRoom3Cell.MAX_BITS_CELL_X) >>> 0;
            MapRoom3Cell.BIT_SHIFT_CELL_HEIGHT = (MapRoom3Cell.BIT_SHIFT_CELL_Y + MapRoom3Cell.MAX_BITS_CELL_Y) >>> 0;
            MapRoom3Cell.BIT_SHIFT_CELL_TYPE = (MapRoom3Cell.BIT_SHIFT_CELL_HEIGHT + MapRoom3Cell.MAX_BITS_CELL_HEIGHT) >>> 0;
            MapRoom3Cell.s_CellsInAttackRange = new Dictionary();
            MapRoom3Cell.s_InAttackRangeOfCells = new Dictionary();
            MapRoom3Cell.s_InRangeOfStrongholds = new Dictionary();
            MapRoom3Cell.s_CurrentBuffEffectFrames = new Dictionary();
        });
    }
    private m_CellData: MapRoom3CellData;
    private m_CellGraphic: MapRoom3CellGraphic;
    private m_CellHeaderBitField: uint;

    public $ctor(param1?: int, param2?: int, param3?: int, param4?: int): void {
        super.$ctor();
        if (param4 == -1) {
            param4 = EnumYardType.EMPTY | 0;
        }
        this.m_CellHeaderBitField = (this.m_CellHeaderBitField | (param1 & MapRoom3Cell.MAX_VALUE_CELL_X) << MapRoom3Cell.BIT_SHIFT_CELL_X) >>> 0;
        this.m_CellHeaderBitField = (this.m_CellHeaderBitField | (param2 & MapRoom3Cell.MAX_VALUE_CELL_Y) << MapRoom3Cell.BIT_SHIFT_CELL_Y) >>> 0;
        this.m_CellHeaderBitField = (this.m_CellHeaderBitField | (param3 & MapRoom3Cell.MAX_VALUE_CELL_HEIGHT) << MapRoom3Cell.BIT_SHIFT_CELL_HEIGHT) >>> 0;
        this.m_CellHeaderBitField = (this.m_CellHeaderBitField | (param4 & MapRoom3Cell.MAX_VALUE_CELL_TYPE) << MapRoom3Cell.BIT_SHIFT_CELL_TYPE) >>> 0;
    }

    public static GetHexDistanceBetween(param1: IMapRoomCell, param2: IMapRoomCell): int {
        // (Inferno-only, 17 December: the map wraps round: the shortest way, over a side or two if that's shorter)
        if (GLOBAL.INFERNO_ONLY) {
            return IoMr3Wrap.distance(param1.cellX, param1.cellY, param2.cellX, param2.cellY);
        }
        let _loc3_: int = 0;
        let _loc4_: int = 0;
        let _loc5_: int = 0;
        let _loc6_: int = 0;
        _loc3_ = param1.cellY;
        _loc4_ = param2.cellY;
        _loc5_ = (param1.cellX - Math.floor(_loc3_ * 0.5)) | 0;
        let _loc7_: int = ((_loc6_ = (param2.cellX - Math.floor(_loc4_ * 0.5)) | 0) - _loc5_) | 0;
        let _loc8_: int = (_loc4_ - _loc3_) | 0;
        if (_loc7_ * _loc8_ >= 0) {
            return Math.abs(_loc7_ + _loc8_) | 0;
        }
        return Math.max(Math.abs(_loc7_), Math.abs(_loc8_)) | 0;
    }

    // (22 December: the four below with the shifts written out (9, 9, 7 and 7 bits, as BIT_SHIFT_ and MAX_VALUE_ say):
    // they are read tens of thousands of times as the map opens and at each batch of cells)
    public get cellX(): int {
        return this.m_CellHeaderBitField & 511;
    }

    public get cellY(): int {
        return this.m_CellHeaderBitField >> 9 & 511;
    }

    public get cellHeight(): int {
        return this.m_CellHeaderBitField >> 18 & 127;
    }

    public get cellType(): int {
        return this.m_CellHeaderBitField >> 25 & 127;
    }

    /** (22 December) Its id (CalculateCellId's, without asking the map for its width through three objects each time). */
    private get ioId(): int {
        if (!GLOBAL.INFERNO_ONLY) {
            return MapRoomManager.instance.CalculateCellId(this.cellX, this.cellY);
        }
        return ((this.m_CellHeaderBitField >> 9 & 511) * IoMr3Wrap.W + (this.m_CellHeaderBitField & 511) + 1) | 0;
    }

    public get baseType(): int {
        return this.cellType;
    }

    public get cellGraphic(): MapRoom3CellGraphic {
        return this.m_CellGraphic;
    }

    public set cellGraphic(param1: MapRoom3CellGraphic) {
        this.m_CellGraphic = param1;
    }

    public get name(): string {
        // (Inferno-only, 17 December night, the bug hunt: a tribe's place is named as the Inferno names the tribe
        // everywhere else (TRIBES.DisplayName: Beelzenaut, not Dreadnaut), on the map, its card and its attack's price;
        // its yard was "Beelzenaut's yard" already. ioRawName: the server's name, which the pictures go by)
        if (GLOBAL.INFERNO_ONLY && this.m_CellData && this.isOwnedByWildMonster) {
            return TRIBES.DisplayName(this.m_CellData.name);
        }
        return !(!this.m_CellData) ? this.m_CellData.name : "";
    }

    /** Inferno-only: the name as the server sends it (a tribe's canonical name: its pictures' names). */
    public get ioRawName(): string {
        return !(!this.m_CellData) ? this.m_CellData.name : "";
    }

    public get facebookID(): string {
        return !(!this.m_CellData) ? this.m_CellData.facebookID : "";
    }

    public get baseID(): number {
        return Number(!(!this.m_CellData) ? this.m_CellData.baseID : 0);
    }

    public get userID(): int {
        return !(!this.m_CellData) ? this.m_CellData.userID : 0;
    }

    public get allianceID(): int {
        return !(!this.m_CellData) ? this.m_CellData.allianceID : 0;
    }

    public get wildMonsterTribeId(): int {
        return !(!this.m_CellData) ? this.m_CellData.wildMonsterTribeId : 0;
    }

    public get relationship(): int {
        return !(!this.m_CellData) ? this.m_CellData.relationship : EnumBaseRelationship.k_RELATIONSHIP_NONE;
    }

    public get baseLevel(): int {
        return !(!this.m_CellData) ? this.m_CellData.baseLevel : 0;
    }

    public get playerLevel(): int {
        return !(!this.m_CellData) ? this.m_CellData.playerLevel : 0;
    }

    public get picSquare(): string {
        return !(!this.m_CellData) ? this.m_CellData.pic_square : "";
    }

    public get damage(): int {
        return !(!this.m_CellData) ? this.m_CellData.damage : 0;
    }

    public get damagePercentage(): number {
        return Number(this.damage) / 100;
    }

    public get attackRange(): int {
        return !(!this.m_CellData) ? this.m_CellData.attackRange : 0;
    }

    /**
     * Inferno-only: what a resource outpost makes an hour (0 for anything else): the server's rate for its level, and
     * for one's own a quarter more while the alliance's Harvest Moon runs (22 December; the server's mark: playerCell, hm).
     */
    public get ioPerHour(): number {
        let rules: any = MapRoom3.ioRules;
        let rate: number = this.cellType == EnumYardType.RESOURCE && rules && rules.perHour ? Number(rules.perHour[this.baseLevel]) || 0 : 0;
        if (rate > 0 && this.ioHarvest) {
            rate = Math.floor(rate * POWERUPS.HARVEST_MOON_MUL);
        }
        return rate;
    }

    public get attackCost(): any[] {
        // (Inferno-only, 16 December: the server's own price (worldmapv3/ioprice, UI_VISITOR.AttackMR3): worked out
        // here it came to 0 while another yard was on screen)
        if (GLOBAL.INFERNO_ONLY && this.ioPrice) {
            return this.ioPrice.concat();
        }
        return this.CalculateAttackCosts();
    }

    /** Inferno-only: the server's price of an attack on this cell, [bone, coal, sulfur, magma], once asked for. */
    public ioPrice: any[];

    /**
     * Inferno-only (18 December, the user's): the server said the place is 16 cells or more past the nearest reach
     * (worldmapv3/ioprice's far): out of range, it can't be attacked.
     */
    public ioPriceFar: boolean;

    /** Inferno-only: the server's Shiny price of that attack (worldmapv3/ioprice's shiny), with ioPrice. */
    public ioPriceShiny: number;

    /** Inferno-only: when ioPrice came; when the server last said there's no price (in reach); asked and not answered */
    public ioPriceAt: number;

    public ioPriceNone: number;

    public ioPriceAsking: boolean;

    public get containsValidBase(): boolean {
        return this.baseID != 0;
    }

    public get hasDamageProtection(): boolean {
        return !(!this.m_CellData) ? this.m_CellData.hasDamageProtection : false;
    }

    public get hasTruce(): boolean {
        return !(!this.m_CellData) ? this.m_CellData.hasTruce : false;
    }

    public get isBorder(): boolean {
        return this.cellType == EnumYardType.BORDER;
    }

    public get isBlocked(): boolean {
        return this.isBorder || this.cellHeight >= MapRoom3TileSetManager.BLOCKED_CELL_STARTING_HEIGHT;
    }

    public get isDataLoaded(): boolean {
        return this.m_CellData != null;
    }

    public get isDestroyed(): boolean {
        return !(!this.m_CellData) ? this.m_CellData.isDestroyed : false;
    }

    public get isLocked(): boolean {
        return !(!this.m_CellData) ? this.m_CellData.isLocked : false;
    }

    public get isInvisible(): boolean {
        return !(!this.m_CellData) ? this.m_CellData.isInvisible && !this.isOwnedByPlayer : false;
    }

    public get isOwnedByPlayer(): boolean {
        return this.userID == LOGIN._playerID;
    }

    public get isOwnedByFacebookFriend(): boolean {
        return !(!this.m_CellData) ? this.m_CellData.isFacebookFriend : false;
    }

    public get isOwnedByWildMonster(): boolean {
        return this.userID == 0 && this.baseID != 0;
    }

    public get isRandomWildMonsterBase(): boolean {
        return this.isOwnedByWildMonster && this.cellType == EnumYardType.EMPTY;
    }

    /**
     * Inferno-only (15 December, the user's #40): while the player's alliance's Intel Network watches the owner's
     * alliance: the yard being attacked now, and when its protection ends (server: playerCell, it / ua / pe).
     */
    public ioIntel: int;

    /** Inferno-only (22 December): 1 for one's own resource outpost while the alliance's Harvest Moon runs. */
    public ioHarvest: int;
    public ioUnderAttack: int;
    public ioProtEnds: number;

    /** Inferno-only (21 December): the range this place's reach (its holder's) and its hold (a stronghold's) are linked at
     * already (MapRoom3Data.UpdateCellsInAttackRange, UpdateCellsInStrongholdRange); -1 not linked. */
    public ioReachLinked: int;
    public ioHoldLinked: int;

    public Setup(cellData: any): void {
        let cellHeight: int = 0;
        let cellType: int = 0;
        if (GLOBAL.INFERNO_ONLY && cellData) {
            // (the price kept through a refresh of the cell for a minute: loop 3, it was asked again on every one)
            // (22 December: the clock asked only for a place with one: this is read for every cell of every batch)
            if ((this.ioPrice || this.ioPriceFar) && getTimer() - this.ioPriceAt > 60000) {
                this.ioPrice = null;
                this.ioPriceFar = false;
            }
            this.ioIntel = cellData.it | 0;
            this.ioHarvest = cellData.hm | 0;
            this.ioUnderAttack = cellData.ua | 0;
            this.ioProtEnds = Number(cellData.pe) || 0;
        }
        if (cellData.hasOwnProperty("i")) {
            cellHeight = cellData.i | 0;
            this.m_CellHeaderBitField = (this.m_CellHeaderBitField & ~(MapRoom3Cell.MAX_VALUE_CELL_HEIGHT << MapRoom3Cell.BIT_SHIFT_CELL_HEIGHT)) >>> 0;
            this.m_CellHeaderBitField = (this.m_CellHeaderBitField | (cellHeight & MapRoom3Cell.MAX_VALUE_CELL_HEIGHT) << MapRoom3Cell.BIT_SHIFT_CELL_HEIGHT) >>> 0;
        }
        if (cellData.hasOwnProperty("b")) {
            cellType = cellData.b | 0;
            if (cellType == -1) {
                cellType = EnumYardType.EMPTY | 0;
            }
            this.m_CellHeaderBitField = (this.m_CellHeaderBitField & ~(MapRoom3Cell.MAX_VALUE_CELL_TYPE << MapRoom3Cell.BIT_SHIFT_CELL_TYPE)) >>> 0;
            this.m_CellHeaderBitField = (this.m_CellHeaderBitField | (cellType & MapRoom3Cell.MAX_VALUE_CELL_TYPE) << MapRoom3Cell.BIT_SHIFT_CELL_TYPE) >>> 0;
        }
        if (this.m_CellData != null) {
            this.m_CellData.Map(cellData);
        } else {
            this.m_CellData = new MapRoom3CellData(cellData);
        }
    }

    /**
     * (Inferno-only, 19 December, the overnight hunt: the range lists are kept by cell id across maps: after a home's
     * move the old map's cells stayed in them, drawn again as the player's and "in reach" for the session) emptied when a
     * new map is made (MapRoom3Data).
     */
    public static ioResetRanges(): void {
        MapRoom3Cell.s_CellsInAttackRange = new Dictionary();
        MapRoom3Cell.s_InAttackRangeOfCells = new Dictionary();
        MapRoom3Cell.s_InRangeOfStrongholds = new Dictionary();
    }

    public ClearData(): void {
        let _loc1_: number = this.ioId;
        // (22 December: the lists let go, not emptied and kept: wandering the map leaves some 100,000 of them)
        MapRoom3Cell.s_CellsInAttackRange.delete(_loc1_);
        MapRoom3Cell.s_InAttackRangeOfCells.delete(_loc1_);
        MapRoom3Cell.s_InRangeOfStrongholds.delete(_loc1_);
        MapRoom3Cell.s_CurrentBuffEffectFrames.delete(_loc1_);
        this.ioReachLinked = -1;
        this.ioHoldLinked = -1;
        this.m_CellData = null;
    }

    public AddCellInAttackRange(param1: MapRoom3Cell): void {
        let _loc2_: number = this.ioId;
        // (the stock translation used the dictionary's set() as the value it stored: null, so it threw; Inferno-only
        // Map Room 3 is the first to run it)
        let _loc3_: Vector<MapRoom3Cell> = MapRoom3Cell.s_CellsInAttackRange.get(_loc2_);
        if (!_loc3_) {
            _loc3_ = new Vector<MapRoom3Cell>(0, false, MapRoom3Cell);
            MapRoom3Cell.s_CellsInAttackRange.set(_loc2_, _loc3_);
        }
        if (_loc3_.indexOf(param1) == -1) {
            _loc3_.push(param1);
        }
    }

    /** Inferno-only (21 December): all the cells in its reach at once (each only once), in place of adding them one by one. */
    public ioSetCellsInAttackRange(cells: Vector<MapRoom3Cell>): void {
        MapRoom3Cell.s_CellsInAttackRange.set(this.ioId, cells);
    }

    public AddInAttackRangeOf(param1: MapRoom3Cell): void {
        let _loc2_: number = this.ioId;
        // (the stock translation used the dictionary's set() as the value it stored: null, so it threw; Inferno-only
        // Map Room 3 is the first to run it)
        // (22 December: plain lists: some 10,000 are made as the map opens, a typed Vector each)
        let _loc3_: any = MapRoom3Cell.s_InAttackRangeOfCells.get(_loc2_);
        if (!_loc3_) {
            MapRoom3Cell.s_InAttackRangeOfCells.set(_loc2_, [param1]);
            return;
        }
        if (_loc3_.indexOf(param1) == -1) {
            _loc3_.push(param1);
        }
    }

    public AddInRangeOfStronghold(param1: MapRoom3Cell): void {
        let _loc2_: number = this.ioId;
        // (the stock translation used the dictionary's set() as the value it stored: null, so it threw; Inferno-only
        // Map Room 3 is the first to run it)
        // (22 December: plain lists: some 10,000 are made as the map opens, a typed Vector each)
        let _loc3_: any = MapRoom3Cell.s_InRangeOfStrongholds.get(_loc2_);
        if (!_loc3_) {
            MapRoom3Cell.s_InRangeOfStrongholds.set(_loc2_, [param1]);
            return;
        }
        if (_loc3_.indexOf(param1) == -1) {
            _loc3_.push(param1);
        }
    }

    public get hasCellsInAttackRange(): boolean {
        let v: any = MapRoom3Cell.s_CellsInAttackRange.get(this.ioId);
        return v != null && v.length > 0;
    }

    public get cellsInAttackRange(): Vector<MapRoom3Cell> {
        let _loc1_: number = this.ioId;
        return as3.cast(MapRoom3Cell.s_CellsInAttackRange.get(_loc1_), Vector);
    }

    public get isInAttackRange(): boolean {
        let v: any = MapRoom3Cell.s_InAttackRangeOfCells.get(this.ioId);
        return v != null && v.length > 0;
    }

    public get inAttackRangeOfCells(): Vector<MapRoom3Cell> {
        let _loc1_: number = this.ioId;
        return MapRoom3Cell.s_InAttackRangeOfCells.get(_loc1_) as any;
    }

    public get isInRangeOfStronghold(): boolean {
        let v: any = MapRoom3Cell.s_InRangeOfStrongholds.get(this.ioId);
        return v != null && v.length > 0;
    }

    public get inRangeOfStrongholds(): Vector<MapRoom3Cell> {
        let _loc1_: number = this.ioId;
        return MapRoom3Cell.s_InRangeOfStrongholds.get(_loc1_) as any;
    }

    public get currentBuffEffectFrame(): int {
        let _loc1_: number = this.ioId;
        if (MapRoom3Cell.s_CurrentBuffEffectFrames.get(_loc1_) == null) {
            MapRoom3Cell.s_CurrentBuffEffectFrames.set(_loc1_, Math.random() * MapRoom3AssetCache.STRONGHOLD_BUFF_EFFECT_TOTAL_FRAMES);
        }
        return MapRoom3Cell.s_CurrentBuffEffectFrames.get(_loc1_) | 0;
    }

    public set currentBuffEffectFrame(param1: int) {
        let _loc2_: number = this.ioId;
        MapRoom3Cell.s_CurrentBuffEffectFrames.set(_loc2_, param1);
    }

    public DoesContainDisplayableBase(): boolean {
        return !this.isBorder && !this.isBlocked && !this.isInvisible && this.containsValidBase;
    }

    public LoadForAttack(): void {
        // (Inferno-only, 17 December, the user's "loading/opening mr3 bases is incredibly slow": the place's data asked
        // for again first was one more trip to the server (a fifth of a second and more) before the yard was even asked
        // for; a look needs nothing newer than the card's (the map keeps its places fresh, and an attack's own load is
        // refused by the server on a place someone else is attacking), so the yard is asked for at once)
        if (GLOBAL.INFERNO_ONLY && this.m_CellData && !this.isLocked && this.baseID > 0) {
            this.ioLoadYard();
            return;
        }
        this.LoadLatestData(as3.bind(this, this.OnLoadedForAttack));
    }

    public LoadForBuild(): void {
        this.LoadLatestData(as3.bind(this, this.OnLoadedForBuild));
    }

    private LoadLatestData(param1: Function): void {
        PLEASEWAIT.Show(KEYS.Get("msg_loading"));
        let _loc2_: int = this.ioId;
        let _loc3_: any[] = [["cellids", JSON.stringify([_loc2_])]];
        // (Inferno-only, 16 December: no answer took "Loading..." down never)
        new URLLoaderApi().load(MapRoom3Data.GetCellsRequestURL(), _loc3_, param1, GLOBAL.INFERNO_ONLY ? (e: any): void => {
            PLEASEWAIT.Hide();
            GLOBAL.Message(KEYS.Get("io_t3t_srv_conn"));
        } : null);
    }

    public OnLoadedForAttack(param1: any): void {
        PLEASEWAIT.Hide();
        if (param1 == null || param1.celldata == null || as3.is(param1.celldata, Array) == false || param1.celldata.length == 0) {
            GLOBAL.Message(KEYS.Get("mr3_base_locked_cannot_attack"), KEYS.Get("btn_ok"));
            return;
        }
        this.Setup(param1.celldata[0]);
        if (this.isLocked) {
            GLOBAL.Message(KEYS.Get("mr3_base_locked_cannot_attack"), KEYS.Get("btn_ok"));
            return;
        }
        this.ioLoadYard();
    }

    /** The place's yard loaded to look at (OnLoadedForAttack, after its data). */
    private ioLoadYard(): void {
        GLOBAL._currentCell = this;
        // (Inferno-only, 19 December, the pre-launch list's #27 and #47: a look at a place counts for the quest book's
        // map quests, as Map Room 2's does)
        if (GLOBAL.INFERNO_ONLY) {
            IoQuests.viewed(this.cellX, this.cellY);
        }
        let _loc2_: number = this.ioId;
        if (this.userID == 0) {
            BASE.LoadBase(null, 0, this.baseID, GLOBAL.e_BASE_MODE.WMVIEW, false, this.cellType, _loc2_);
        } else {
            BASE.LoadBase(null, 0, this.baseID, this.isOwnedByFacebookFriend ? GLOBAL.e_BASE_MODE.HELP : GLOBAL.e_BASE_MODE.VIEW, false, this.cellType, _loc2_);
        }
    }

    public OnLoadedForBuild(serverData: any): void {
        PLEASEWAIT.Hide();
        if (serverData == null || serverData.celldata == null || as3.is(serverData.celldata, Array) == false || serverData.celldata.length == 0) {
            GLOBAL.Message(KEYS.Get("mr3_base_locked_cannot_enter"), KEYS.Get("btn_ok"));
            return;
        }
        this.Setup(serverData.celldata[0]);
        if (this.isLocked || this.isOwnedByPlayer == false) {
            GLOBAL.Message(KEYS.Get("mr3_base_locked_cannot_enter"), KEYS.Get("btn_ok"));
            MapRoom3.mapRoom3Window.Refresh();
            return;
        }
        GLOBAL._currentCell = this;
        let _loc2_: number = this.ioId;
        BASE.LoadBase(null, 0, this.baseID, GLOBAL.e_BASE_MODE.BUILD, false, this.cellType, _loc2_);
    }

    private CalculateAttackCosts(): any[] {
        let _loc3_: MapRoom3Cell = null;
        let _loc6_: int = 0;
        let _loc7_: int = 0;
        let _loc8_: int = 0;
        let _loc10_: MapRoom3Cell = null;
        let _loc11_: int = 0;
        let _loc12_: int = 0;
        let _loc1_: any[] = [0, 0, 0, 0];
        if (this.isInAttackRange == true) {
            return _loc1_;
        }
        let _loc2_: int = int.MAX_VALUE;
        let _loc4_: uint = MapRoomManager.instance.playerOwnedCells.length >>> 0;
        let _loc5_: uint = 0;
        while (_loc5_ < _loc4_) {
            _loc10_ = as3.as(as3.vget(MapRoomManager.instance.playerOwnedCells, _loc5_), MapRoom3Cell);
            switch (_loc10_.cellType) {
                case EnumYardType.PLAYER:
                case EnumYardType.RESOURCE:
                case EnumYardType.STRONGHOLD:
                    _loc11_ = MapRoom3Cell.GetHexDistanceBetween(_loc10_, this);
                    if ((_loc12_ = Math.max(0, _loc11_ - _loc10_.attackRange) | 0) < _loc2_) {
                        _loc2_ = _loc12_;
                        _loc3_ = _loc10_;
                    }
                    break;
            }
            _loc5_++;
        }
        if (_loc3_ == null) {
            return _loc1_;
        }
        _loc6_ = GLOBAL.attackingPlayer.townHallLevel;
        _loc7_ = Math.min(_loc6_, MapRoom3Cell.ATTACK_COST_MULTIPLIERS_BY_TOWN_HALL_LEVEL.length - 1) | 0;
        _loc8_ = (MapRoom3Cell.ATTACK_COST_MULTIPLIERS_BY_TOWN_HALL_LEVEL[_loc7_] * MapRoomManager.instance.attackCostMultiplier.value) | 0;
        let _loc9_: int = (_loc2_ * (_loc8_ * this.GetABTestAttackCostMultiplier())) | 0;
        _loc1_[0] = _loc9_;
        _loc1_[1] = _loc9_;
        _loc1_[2] = _loc9_;
        _loc1_[3] = 0;
        return _loc1_;
    }

    private GetABTestAttackCostMultiplier(): number {
        // (Inferno-only: the server prices the attack itself at the original's (services/maproom/v3/ioMr3.ts), no test)
        if (GLOBAL.INFERNO_ONLY) {
            return 1;
        }
        let _loc1_: int = ABTest.lastTwoDigits(ABTest.UserMD5("flingercosts"));
        if (_loc1_ >= 256) {
            return 1;
        }
        if (_loc1_ >= 168) {
            return 1.5;
        }
        if (_loc1_ >= 84) {
            return 0.5;
        }
        Console.warning("AB test on attack cost didnt work.");
        return 1;
    }

    /**
     * Inferno-only, 17 December: how many of this place's 3 defenders (east, north-west, south-west of it: the server's
     * getDefenderCoords) guard it now (DoesFortify: its holder's, or its tribe's while it's wild); each one is +100% to
     * its towers' damage (the server's DEFENDER_TOWER_BONUS). A defender not loaded yet counts as not guarding.
     */
    public ioDefendersGuarding(): int {
        let x: int = this.cellX;
        let y: int = this.cellY;
        let odd: boolean = Math.abs(y % 2) == 1;
        let spots: any[] = [[x + 1, y], [odd ? x : x - 1, y - 1], [odd ? x : x - 1, y + 1]];
        let n: int = 0;
        for (let sp of spots) {
            let d: MapRoom3Cell = as3.as(MapRoomManager.instance.FindCell(sp[0], sp[1]), MapRoom3Cell);
            if (d != null && d.DoesFortify(this)) {
                n++;
            }
        }
        return n;
    }

    /**
     * Inferno-only (18 December, the user's "if you take the defenders around a stronghold or resource outpost you gain
     * additional damage bonus to that stronghold or resource outpost"): how many of the defenders round this place the
     * player holds (each +10% to the player's monsters' damage attacking it: the server's DEFENDER_ATTACK_BONUS).
     */
    public ioDefendersMine(): int {
        if (this.isOwnedByPlayer || !(this.cellType == EnumYardType.RESOURCE || this.cellType == EnumYardType.STRONGHOLD)) {
            return 0;
        }
        let x: int = this.cellX;
        let y: int = this.cellY;
        let odd: boolean = Math.abs(y % 2) == 1;
        let spots: any[] = [[x + 1, y], [odd ? x : x - 1, y - 1], [odd ? x : x - 1, y + 1]];
        let n: int = 0;
        for (let sp of spots) {
            let d: MapRoom3Cell = as3.as(MapRoomManager.instance.FindCell(sp[0], sp[1]), MapRoom3Cell);
            if (d != null && d.isDataLoaded && d.cellType == EnumYardType.FORTIFICATION && d.isOwnedByPlayer) {
                n++;
            }
        }
        return n;
    }

    /**
     * Inferno-only (18 December, admintester's #191, "highlight defenders around your own strongholds or your own resource
     * outposts ... as these are around your outpost but they are not benefitting you they are hurting you. Highlight in
     * purple instead"): a defender that isn't the player's, beside a resource outpost or stronghold that is (the place
     * whose ring it is in: east, north-west or south-west of it, ioDefendersGuarding's spots).
     */
    public ioHurtsMine(): boolean {
        if (this.cellType != EnumYardType.FORTIFICATION || this.isOwnedByPlayer || !this.isDataLoaded) {
            return false;
        }
        let x: int = this.cellX;
        let y: int = this.cellY;
        // (the places it can be a defender of: west of it; and a row below or above, as the spots go back)
        let cands: any[] = [[x - 1, y]];
        for (let py of [y + 1, y - 1]) {
            let odd: boolean = Math.abs(py % 2) == 1;
            cands.push([odd ? x : x + 1, py]);
        }
        for (let c of cands) {
            let p: MapRoom3Cell = as3.as(MapRoomManager.instance.FindCell(c[0], c[1]), MapRoom3Cell);
            if (p != null && p.isDataLoaded && p.isOwnedByPlayer && (p.cellType == EnumYardType.RESOURCE || p.cellType == EnumYardType.STRONGHOLD)) {
                return true;
            }
        }
        return false;
    }

    public DoesFortify(param1: MapRoom3Cell): boolean {
        if (param1 == null) {
            return false;
        }
        if (param1.DoesContainDisplayableBase() == false) {
            return false;
        }
        if (this.cellType != EnumYardType.FORTIFICATION) {
            return false;
        }
        if (this.userID != param1.userID) {
            return false;
        }
        if (this.wildMonsterTribeId != param1.wildMonsterTribeId) {
            return false;
        }
        return param1.cellType == EnumYardType.PLAYER || param1.cellType == EnumYardType.RESOURCE || param1.cellType == EnumYardType.STRONGHOLD;
    }

    public GetLocalisedCellTypeName(): string {
        switch (this.cellType) {
            case EnumYardType.PLAYER:
                return KEYS.Get("mr3_starter_cell_name");
            case EnumYardType.RESOURCE:
                return KEYS.Get("mr3_resource_cell_name");
            case EnumYardType.STRONGHOLD:
                return KEYS.Get("mr3_stronghold_cell_name");
            case EnumYardType.FORTIFICATION:
                return KEYS.Get("mr3_fortification_cell_name");
            case EnumYardType.EMPTY:
            default:
                if (this.isOwnedByWildMonster) {
                    return KEYS.Get("mr3_wild_monster_cell_name");
                }
                return "";
        }
    }

    public GetAllianceData(): MapRoom3AllianceData {
        return as3.cast(MapRoomManager.instance.allianceDataById.get(this.allianceID), MapRoom3AllianceData);
    }
}
