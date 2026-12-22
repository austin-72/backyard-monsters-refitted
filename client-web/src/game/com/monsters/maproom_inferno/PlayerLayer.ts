import * as as3 from "as3";
import { int, uint } from "as3";
import { DisplayObject, Sprite } from "flash/display";
import { Event, IOErrorEvent, MouseEvent } from "flash/events";
import { Point, Rectangle } from "flash/geom";
import { getTimer } from "flash/utils";
import { BASE, DescentMapRoom, GLOBAL, KEYS, LOGGER, MAPROOM_DESCENT, MAPROOM_INFERNO, URLLoaderApi, com_monsters_maproom_inferno_ForeignBase as ForeignBase, com_monsters_maproom_inferno_MapRoom as MapRoom, com_monsters_maproom_inferno_MiniMap as MiniMap, com_monsters_maproom_inferno_Obstruction as Obstruction, com_monsters_maproom_inferno_PlayerBase as PlayerBase, com_monsters_maproom_inferno_WildMonsterBase as WildMonsterBase, com_monsters_maproom_inferno_model_BaseObject as BaseObject } from "@game";

export class PlayerLayer extends Sprite {
    static {
        as3.fields(this, { _lastUpdated: 0, _getting: false, _gets: 0, basesForeign: null, basesWM: null, basesAll: null, baseData: null, divisor: 90, lastOpened: null, _frameNumber: 0, jitter: 2, obstructions: null, _playersLimit: 180, mapWidth: 1200, mapHeight: 1200, player: null, _wmbToDisplay: 7, wmBasesUsed: 0, _BRIDGE: null, faked: false });
    }

    private _lastUpdated: int;
    private _getting: boolean;
    private _gets: uint;
    public basesForeign: any[];
    public basesWM: any[];
    public basesAll: any[];
    public baseData: any[];
    private divisor: uint;
    public lastOpened: ForeignBase;
    private _frameNumber: int;
    private jitter: uint;
    public obstructions: any[];
    public _playersLimit: uint;
    public mapWidth: uint;
    public mapHeight: uint;
    public player: PlayerBase;
    public _wmbToDisplay: int;
    private wmBasesUsed: int;
    private _BRIDGE: any;
    public faked: boolean;

    public $ctor(): void {
        super.$ctor();
        this.basesForeign = [].concat();
        this.baseData = [].concat();
        this.basesAll = [].concat();
        this.basesWM = [].concat();
        if (MAPROOM_DESCENT._open) {
            if (DescentMapRoom.BRIDGE) {
                this._BRIDGE = DescentMapRoom.BRIDGE;
            }
        } else if (MAPROOM_INFERNO._open) {
            if (MapRoom.BRIDGE) {
                this._BRIDGE = MapRoom.BRIDGE;
            }
        }
        this.player = new PlayerBase(Number(this._BRIDGE.playerBaseID), Number(this._BRIDGE.playerBaseSeed));
        this.player.addEventListener(MouseEvent.MOUSE_OVER, as3.bind(this, this.sortToTop));
        this.basesAll.push(this.player);
        this.addChild(this.player);
        this.player.x = 740;
        this.player.y = 200;
        this.wmBasesUsed = 0;
    }

    public Clear(): void {
        let _loc1_: int = 0;
        while (_loc1_ < this.basesAll.length) {
            if (this.basesAll[_loc1_].parent) {
                this.basesAll[_loc1_].removeEventListener("over", as3.bind(this, this.onBaseStateChange));
                this.basesAll[_loc1_].removeEventListener("off", as3.bind(this, this.onBaseStateChange));
                this.basesAll[_loc1_].removeEventListener("down", as3.bind(this, this.onBaseStateChange));
                this.basesAll[_loc1_].parent.removeChild(this.basesAll[_loc1_]);
            }
            _loc1_++;
        }
        _loc1_ = 0;
        while (_loc1_ < this.baseData.length) {
            this.baseData[_loc1_].Clear();
            _loc1_++;
        }
        this.basesForeign = [];
        this.baseData = [];
        this.basesAll = [];
        this.basesWM = [];
        this.player = null;
    }

    public Tick(...rest: any[]): void {
        let _loc2_: string = null;
        if (this._lastUpdated > 0 && GLOBAL.Timestamp() - this._lastUpdated > 15 && !this._getting) {
            this.Get();
        }
        if (this._frameNumber % 40 == 0) {
            _loc2_ = "";
            if (this._BRIDGE.GLOBAL._flags.attacking == 0) {
                _loc2_ = KEYS.Get("map_msg_attackingdisabled");
            }
            if (!_loc2_) {
            }
        }
        ++this._frameNumber;
    }

    public Get(): void {
        let loadVars: any[] = null;
        let r: URLLoaderApi = null;
        let a: int = 0;
        let handleLoadSuccessful: Function = (param1: any): void => {
            let aib: any = null;
            let ai: string = null;
            let _o: any = null;
            let start: int = 0;
            let serverData: any = param1;
            try {
                GLOBAL.WaitHide();
                // (Inferno-only, 21 December, automatic report #119: the answer came after the map was closed (a phone
                // whose answers took 35 s): Clear had let its things go, and filling it failed: nothing to fill)
                if (GLOBAL.INFERNO_ONLY && this.player == null) {
                    return;
                }
                if (serverData.error == 0) {
                    serverData.wmbases = [];
                    // (Inferno-only, 15 December: Map Room 1 has players only, no wild monster yards)
                    aib = GLOBAL.INFERNO_ONLY ? null : this._BRIDGE.WMBASE._bases;
                    try {
                        if (aib) {
                            for (ai in aib) {
                                if (aib[ai]) {
                                    if (aib[ai].destroyed == false) {
                                        _o = {};
                                        if (aib[ai].tribe) {
                                            _o.baseid = aib[ai].baseid;
                                            _o.level = aib[ai].level;
                                            _o.type = aib[ai].tribe.type;
                                            _o.description = aib[ai].tribe.description;
                                            _o.wm = 1;
                                            _o.friend = 0;
                                            _o.pic = aib[ai].tribe.profilepic;
                                            _o.basename = aib[ai].tribe.name;
                                            if (_o.level >= BASE._baseLevel - 10) {
                                                serverData.wmbases.push(_o);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    } catch (e) {
                        LOGGER.Log("err", "PlayerLayer WM: " + e.message);
                    }
                    try {
                        start = getTimer();
                        this.Create(serverData);
                        this._getting = false;
                        this._lastUpdated = (GLOBAL.Timestamp() + ((Math.random() * 5) | 0)) | 0;
                        this.dispatchEvent(new Event(Event.COMPLETE));
                    } catch (e) {
                        LOGGER.Log("err", "PlayerLayer Create: " + e.message);
                    }
                } else if (GLOBAL.INFERNO_ONLY && this._lastUpdated > 0) {
                    // (21 December: its refresh refused (a limit, the server restarting), the players shown already: asked
                    // again in 15 s, as with no answer (#119), not the window that ends the game)
                    LOGGER.Log("log", "MAPROOMPOPUP.Get: " + serverData.error);
                    this._getting = false;
                    this._lastUpdated = GLOBAL.Timestamp() | 0;
                } else {
                    LOGGER.Log("err", "MAPROOMPOPUP.Get: " + serverData.error);
                    GLOBAL.ErrorMessage("MAPROOMPOPUP.Get 1");
                }
                if (MiniMap.getInstance()) {
                    MiniMap.getInstance().Update(this.basesForeign, this.basesWM);
                }
            } catch (e) {
                LOGGER.Log("err", "PlayerLayer: " + e.message);
            }
        };
        let handleLoadError: Function = (param1: IOErrorEvent): void => {
            GLOBAL.WaitHide();
            // (#119: the map closed meanwhile, or this only its refresh, every 15 s, with its players already shown: not
            // worth the Oops window, which ends the game; asked again at the next refresh)
            if (GLOBAL.INFERNO_ONLY && (this.player == null || this._lastUpdated > 0)) {
                this._getting = false;
                this._lastUpdated = GLOBAL.Timestamp() | 0;
                return;
            }
            LOGGER.Log("err", "MAPROOMPOPUP.Get HTTP");
            GLOBAL.ErrorMessage("MAPROOMPOPUP.Get 2");
        };
        this._getting = true;
        ++this._gets;
        if (this._gets > 12) {
        }
        // (Inferno-only, 15 December: Map Room 1's list: players' main yards near the player's level)
        loadVars = [["baseid", 0], ["type", GLOBAL.INFERNO_ONLY ? "mr1" : "inferno"]];
        r = new URLLoaderApi();
        r.load(GLOBAL._apiURL + "bm/neighbours/get", loadVars, handleLoadSuccessful, handleLoadError);
    }

    public Create(serverData: any): void {
        let _loc2_: any = null;
        let _loc4_: BaseObject = null;
        let _loc5_: BaseObject = null;
        let _loc6_: uint = 0;
        let _loc7_: uint = 0;
        let _loc8_: WildMonsterBase = null;
        let _loc9_: ForeignBase = null;
        let _loc3_: boolean = false;
        if (this.basesForeign == null) {
            this.basesForeign = [];
        }
        if (this.basesWM == null) {
            this.basesWM = [];
        }
        if (this.basesAll == null) {
            this.basesAll = [];
        }
        if (this.baseData == null) {
            this.baseData = [];
        }
        if (Boolean(serverData) && Boolean(serverData.wmbases)) {
            _loc7_ = 0;
            while (_loc7_ < serverData.wmbases.length) {
                if (this.wmBasesUsed < this._wmbToDisplay) {
                    _loc2_ = serverData.wmbases[_loc7_];
                    _loc3_ = false;
                    for (_loc4_ of as3.values(this.baseData)) {
                        if (Number(_loc4_.baseid.Get()) == _loc2_.baseid) {
                            _loc3_ = true;
                        }
                    }
                    if (!_loc3_) {
                        _loc5_ = new BaseObject(_loc2_);
                        (_loc8_ = new WildMonsterBase()).Setup(_loc5_);
                        _loc8_.useHandCursor = true;
                        _loc8_.buttonMode = true;
                        _loc8_.addEventListener("over", as3.bind(this, this.onBaseStateChange));
                        _loc8_.addEventListener("off", as3.bind(this, this.onBaseStateChange));
                        _loc8_.addEventListener("down", as3.bind(this, this.onBaseStateChange));
                        if (this.setMapCoords(_loc8_, true)) {
                            this.baseData.push(_loc5_);
                            this.addChild(_loc8_);
                            this.basesAll.push(_loc8_);
                            this.basesWM.push(_loc8_);
                            ++this.wmBasesUsed;
                        }
                    }
                }
                _loc7_ = (_loc7_ + 1) >>> 0;
            }
        }
        if (this.basesForeign.length < this._playersLimit && serverData && Boolean(serverData.bases)) {
            if (this.basesForeign.length + serverData.bases.length >= this._playersLimit) {
                _loc6_ = (this._playersLimit - this.basesForeign.length) >>> 0;
            } else {
                _loc6_ = serverData.bases.length >>> 0;
            }
            if (serverData && serverData.bases && serverData.bases.length > 0) {
                _loc7_ = 0;
                while (_loc7_ < _loc6_) {
                    _loc2_ = serverData.bases[_loc7_];
                    _loc3_ = false;
                    for (_loc4_ of as3.values(this.baseData)) {
                        if (_loc4_.baseid.Get() == _loc2_.baseid) {
                            _loc4_.Update(_loc2_);
                            // (Inferno-only: online as others see them, from the server: BaseObject.ioDetails)
                            if (!GLOBAL.INFERNO_ONLY || _loc2_.io_online === undefined) {
                                _loc4_.online = _loc2_.saved >= GLOBAL.Timestamp() - 62;
                            }
                            _loc3_ = true;
                            break;
                        }
                    }
                    if (!_loc3_) {
                        _loc5_ = new BaseObject(_loc2_);
                        (_loc9_ = new ForeignBase()).Setup(_loc5_);
                        _loc9_.useHandCursor = true;
                        _loc9_.buttonMode = true;
                        _loc9_.addEventListener("over", as3.bind(this, this.onBaseStateChange));
                        _loc9_.addEventListener("off", as3.bind(this, this.onBaseStateChange));
                        _loc9_.addEventListener("down", as3.bind(this, this.onBaseStateChange));
                        this.baseData.push(_loc5_);
                        if (this.setMapCoords(_loc9_)) {
                            this.addChild(_loc9_);
                            this.basesForeign.push(_loc9_);
                            this.basesAll.push(_loc9_);
                        }
                    }
                    _loc7_ = (_loc7_ + 1) >>> 0;
                }
            }
            this.setChildIndex(this.player, (this.numChildren - 1) | 0);
            return;
        }
    }

    private onBaseStateChange(param1: Event): void {
        let _loc2_: ForeignBase = as3.as(param1.target, ForeignBase);
        if (this.lastOpened && this.lastOpened.state != "off" && this.lastOpened != _loc2_) {
            this.lastOpened.setState("off");
        }
        this.sortToTop(param1);
        this.lastOpened = _loc2_;
        if (param1.type == "down") {
            this.dispatchEvent(param1.clone());
        }
    }

    private sortToTop(param1: any): void {
        this.setChildIndex(as3.cast(param1.target, DisplayObject), (this.numChildren - 1) | 0);
    }

    public setMapCoords(param1: any, param2: boolean = false): boolean {
        let _loc4_: int = 0;
        let _loc5_: int = 0;
        let _loc6_: number = NaN;
        let _loc7_: int = 0;
        let _loc8_: WildMonsterBase = null;
        let _loc9_: uint = 0;
        let _loc10_: uint = 0;
        let _loc11_: Point = null;
        let _loc3_: boolean = true;
        if (param2) {
            _loc7_ = (param1.data.baseid.Get() % 10) | 0;
            _loc4_ = (Obstruction.Slots[_loc7_].x / this.divisor) | 0;
            _loc5_ = ((Obstruction.Slots[_loc7_].y - 130) / this.divisor) | 0;
            for (_loc8_ of as3.values(this.basesWM)) {
                if (_loc8_.mapX == _loc4_ && _loc8_.mapY == _loc5_) {
                    return false;
                }
            }
            param1.mapX = _loc4_;
            param1.mapY = _loc5_;
            _loc6_ = 0;
        } else {
            _loc9_ = (this.mapWidth / this.divisor - 2) >>> 0;
            _loc10_ = (this.mapHeight / this.divisor - 2) >>> 0;
            _loc4_ = (1 + param1.data.baseid.Get() % _loc9_) | 0;
            _loc5_ = (1 + param1.data.baseseed.Get() % _loc10_) | 0;
            _loc11_ = this.getNonConflictingCoords(new Point(_loc4_, _loc5_), new Rectangle(2, 2, _loc9_ - 2, _loc10_ - 2), 6);
            if (!_loc11_) {
                return false;
            }
            param1.mapX = _loc11_.x;
            param1.mapY = _loc11_.y;
            _loc6_ = param1.data.baseid.Get() % (this.divisor * 0.5);
        }
        param1.x = 30 + this.divisor * param1.mapX + _loc6_;
        param1.y = 30 + this.divisor * param1.mapY + _loc6_;
        return _loc3_;
    }

    private getNonConflictingCoords(param1: Point, param2: Rectangle, param3: uint = 3): Point {
        let _loc7_: int = 0;
        if (!this.baseExistsAt(param1.x >>> 0, param1.y >>> 0) && !Obstruction.pointIsBlocked((param1.x * this.divisor) | 0, (param1.y * this.divisor) | 0)) {
            return param1;
        }
        let _loc4_: any = {};
        let _loc5_: int = (-param3) | 0;
        while (_loc5_ <= param3) {
            _loc4_[_loc5_] = {};
            _loc7_ = (-param3) | 0;
            while (_loc7_ <= param3) {
                _loc4_[_loc5_][_loc7_] = 0;
                _loc7_++;
            }
            _loc5_++;
        }
        let _loc6_: uint = 1;
        while (_loc6_ <= param3) {
            _loc5_ = (-_loc6_) | 0;
            while (_loc5_ <= _loc6_) {
                _loc7_ = (-_loc6_) | 0;
                while (_loc7_ <= _loc6_) {
                    if (_loc4_[_loc5_][_loc7_] == 0 && param1.x + _loc5_ > param2.x && param1.x + _loc5_ < param2.x + param2.width && param1.y + _loc7_ > param2.y && param1.y + _loc7_ < param2.y + param2.height) {
                        if (!(this.baseExistsAt((param1.x + _loc5_) >>> 0, (param1.y + _loc7_) >>> 0) || Obstruction.pointIsBlocked(((param1.x + _loc5_) * this.divisor) | 0, ((param1.y + _loc7_) * this.divisor) | 0))) {
                            return new Point(param1.x + _loc5_, param1.y + _loc7_);
                        }
                        _loc4_[_loc5_][_loc7_] == 1;
                    }
                    _loc7_++;
                }
                _loc5_++;
            }
            _loc6_++;
        }
        return null;
    }

    public baseExistsAt(param1: uint, param2: uint): boolean {
        let _loc3_: any = undefined;
        for (_loc3_ of as3.values(this.basesAll)) {
            if (_loc3_.mapX == param1 && _loc3_.mapY == param2) {
                return true;
            }
        }
        return false;
    }
}
