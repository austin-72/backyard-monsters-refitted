import * as as3 from "as3";
import { int, uint } from "as3";
import { DisplayObject, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { BASE, Contact, DescentMapRoom, EnumYardType, GLOBAL, IoMapUi, KEYS, LOGGER, MAPROOM_DESCENT, MAPROOM_INFERNO, MapRoomManager, SOUNDS, UI_VISITOR, WMBASE, com_monsters_mailbox_Message as Message, com_monsters_maproom_inferno_MapRoom as MapRoom, com_monsters_maproom_inferno_model_BaseObject as BaseObject } from "@game";

export class PlayerHandler extends Sprite {
    static {
        as3.fields(this, { player: undefined, data: null, _BRIDGE: null, _isDescent: false });
    }

    public static currentBase: BaseObject = null;

    /**
     * Inferno-only Map Room 1 (15 December, the user's picks): the owner's relation as Map Room 2 shows it (IoMapUi's
     * order: 1 your alliance, 2 Friendly, 3 Hostile, 4 other alliances, 5 no alliance; the server works it out).
     */
    public static ioRel(data: BaseObject): int {
        let r: int = data.io_rel | 0;
        return r >= 1 && r <= 5 ? r : IoMapUi.NONE;
    }

    /** The relation's colour, "#RRGGBB" for HTML text: Map Room 2's name bar colours. */
    public static ioRelHtml(data: BaseObject): string {
        // (16 December evening, admintester's #113: "yellow text on this page is impossible to see": the map's
        // relation colours are for its dark ground; on the list's white rows a light one is darkened until it reads)
        let c: uint = IoMapUi.relationColour(PlayerHandler.ioRel(data)) & 0xFFFFFF;
        let r: number = (c >> 16) & 0xFF;
        let g: number = (c >> 8) & 0xFF;
        let b: number = c & 0xFF;
        let lum: number = 0.299 * r + 0.587 * g + 0.114 * b;
        if (lum > 105) {
            let k: number = 105 / lum;
            c = ((Math.round(r * k) << 16) | (Math.round(g * k) << 8) | Math.round(b * k)) >>> 0;
        }
        let hex: string = c.toString(16).toUpperCase();
        while (hex.length < 6) {
            hex = "0" + hex;
        }
        return "#" + hex;
    }

    /** "[TAG]" for a player in an alliance, else "". */
    public static ioTag(data: BaseObject): string {
        return data.io_aid > 0 && data.io_tag ? "[" + IoMapUi.escape(data.io_tag) + "]" : "";
    }

    /** In a Blood Oath war, the rival's yard: what an attack on it scores now ("" otherwise). */
    public static ioWarText(data: BaseObject): string {
        if (data.io_war < 0) {
            return "";
        }
        return data.io_war > 0 ? KEYS.Get("io_mr1_war_points", { "v1": data.io_war }) : KEYS.Get("io_mr1_war_none");
    }

    /**
     * There are no truces in the game: the Truce button is taken off a row or a popup, and the buttons after it close
     * up (a row of buttons: those before it move right one place, so the row stays against its right edge; a column:
     * those after it move up one place, and the popup's back is drawn for three).
     */
    public static ioDropTruce(holder: any): void {
        let truce: any = holder ? holder.truceBtn : null;
        if (!truce || holder.ioTruceDropped) {
            return;
        }
        holder.ioTruceDropped = true;
        let others: any[] = [holder.attackBtn, holder.helpBtn, holder.msgBtn].filter((b: any) => b && b !== truce);
        let row: boolean = others.every((b: any) => Math.abs(b.y - truce.y) < 4);
        if (row) {
            let left: any[] = others.filter((b: any) => b.x < truce.x).sort((a: any, b: any) => a.x - b.x);
            let right: any[] = others.filter((b: any) => b.x > truce.x).sort((a: any, b: any) => a.x - b.x);
            let step: number = right.length ? right[0].x - truce.x : (left.length ? truce.x - left[left.length - 1].x : 0);
            for (let b of left) {
                b.x += step;
            }
        } else {
            let after: any[] = others.filter((b: any) => b.y > truce.y).sort((a: any, b: any) => a.y - b.y);
            let at: number = truce.y;
            for (let b of after) {
                let was: number = b.y;
                b.y = at;
                at = was;
            }
            if (holder.popUp && holder.popUp.setHeightForButtons) {
                holder.popUp.setHeightForButtons(3);
            } else if (holder.setHeightForButtons) {
                holder.setHeightForButtons(3);
            }
        }
        truce.visible = false;
        if (truce.parent) {
            truce.parent.removeChild(truce);
        }
    }

    private static readonly MODE_IATTACK: string = "iattack";

    private static readonly MODE_IWMATTACK: string = "iwmattack";

    private static readonly MODE_IDESCENT: string = "idescent";

    private static readonly MODE_IHELP: string = "ihelp";

    private static readonly MODE_IVIEW: string = "iview";
    private player: any;
    private data: BaseObject;
    private _BRIDGE: any;
    private _isDescent: boolean;

    public $ctor(): void {
        super.$ctor();
        if (MAPROOM_DESCENT._open) {
            if (DescentMapRoom.BRIDGE) {
                this._BRIDGE = DescentMapRoom.BRIDGE;
                this._isDescent = true;
            }
        } else if (MAPROOM_INFERNO._open) {
            if (MapRoom.BRIDGE) {
                this._BRIDGE = MapRoom.BRIDGE;
                this._isDescent = false;
            }
        }
    }

    public configure(param1: any): any {
        this.player = param1;
        this.data = as3.cast(this.player.data, BaseObject);
        let _loc2_: boolean = true;
        let _loc3_: boolean = true;
        let _loc4_: string = "";
        let _loc5_: string = "";
        let _loc6_: string = "#000000";
        let _loc7_: string = "Unknown";
        let _loc8_: string = "#000000";
        if (this.data.wm.Get() == 0) {
            if (this.data.saved.Get() >= GLOBAL.Timestamp() - 62) {
                _loc2_ = false;
                _loc4_ = "<font color = \'#01BA01\'>" + KEYS.Get("player_online");
            } else {
                _loc4_ = "<font color = \'#666666\'>" + KEYS.Get("player_offline");
            }
            if (this.data.friend.Get() == 1) {
                _loc7_ = KEYS.Get("map_status_friends");
                _loc8_ = "#0000FF";
            }
            if (this.data.attacksfrom.Get() > 1) {
                _loc7_ = KEYS.Get("map_status_hostile");
                _loc8_ = "#990000";
            }
            if (Boolean(this.data.trucestate) && this.data.trucestate != "") {
                this.player.truceBtn.Enabled = false;
                this.player.truceBtn.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.onTruce));
                if (this.data.trucestate == "accepted") {
                    _loc2_ = false;
                    _loc7_ = KEYS.Get("map_status_tactive");
                    _loc8_ = "#00FF00";
                } else if (this.data.trucestate == "requested") {
                    _loc7_ = KEYS.Get("map_status_trequested");
                    _loc8_ = "#0000FF";
                } else if (this.data.trucestate == "rejected") {
                    _loc7_ = KEYS.Get("map_status_trejected");
                    _loc8_ = "#CC0000";
                }
                switch (this.data.attackpermitted.Get()) {
                    case 5:
                        _loc2_ = false;
                        _loc5_ = KEYS.Get("map_status_dp");
                        break;
                    case 6:
                        _loc2_ = false;
                        _loc5_ = KEYS.Get("map_status_sp");
                        break;
                    case 7:
                        _loc2_ = false;
                        _loc3_ = false;
                        _loc5_ = KEYS.Get("map_status_underattack");
                        _loc6_ = "#FF0000";
                }
            } else {
                this.player.truceBtn.Enabled = false;
                this.player.truceBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.onTruce));
                switch (this.data.attackpermitted.Get()) {
                    case 3:
                        _loc2_ = false;
                        _loc5_ = KEYS.Get("map_status_level");
                        break;
                    case 4:
                        _loc5_ = KEYS.Get("map_status_vengeance", { "v1": this.data.retaliatecount });
                        _loc6_ = "#FF0000";
                        break;
                    case 5:
                        _loc2_ = false;
                        _loc5_ = KEYS.Get("map_status_dp");
                        break;
                    case 6:
                        _loc2_ = false;
                        _loc5_ = KEYS.Get("map_status_sp");
                        break;
                    case 7:
                        _loc2_ = false;
                        _loc3_ = false;
                        _loc5_ = KEYS.Get("map_status_underattack");
                        _loc6_ = "#FF0000";
                }
            }
            if (this.data.truceexpire > 0) {
                _loc5_ = KEYS.Get("map_status_timeremain", { "v1": GLOBAL.ToTime(this.data.truceexpire, true, false) });
                _loc6_ = "#000000";
            }
            this.player.helpBtn.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.onHelp));
            this.player.helpBtn.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.onView));
            this.player.attackBtn.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.onAttack));
            this.player.msgBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.onMessage));
            this.player.helpBtn.SetupKey("map_view_btn");
            this.player.helpBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.onView));
            if (!_loc3_) {
                this.player.helpBtn.Enabled = false;
            }
            this.player.attackBtn.SetupKey("map_attack_btn");
            this.player.attackBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.onAttack));
            if (!_loc3_ || !_loc2_) {
                this.player.attackBtn.Enabled = false;
            } else {
                this.player.attackBtn.Enabled = true;
            }
        } else {
            this.player.helpBtn.SetupKey("map_view_btn");
            this.player.helpBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.onView));
            this.player.attackBtn.SetupKey("map_attack_btn");
            this.player.attackBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.onAttack));
            this.player.attackBtn.Enabled = true;
            this.player.helpBtn.Enabled = true;
        }
        // (Inferno-only, 15 December: Map Room 1's status is the owner's alliance relation, as Map Room 2 colours it, or
        // what an attack scores on a Blood Oath rival's yard; no Truce button: there are no truces)
        if (GLOBAL.INFERNO_ONLY && this.data.wm.Get() == 0) {
            PlayerHandler.ioDropTruce(this.player);
            if (this.data.io_war >= 0) {
                _loc7_ = PlayerHandler.ioWarText(this.data);
                _loc8_ = "#B00000";
            } else {
                _loc7_ = IoMapUi.relationName(PlayerHandler.ioRel(this.data));
                _loc8_ = PlayerHandler.ioRelHtml(this.data);
            }
        }
        return { "OKattack": _loc2_, "OKview": _loc3_, "status": _loc4_, "extraStatus": _loc5_, "relation": _loc7_, "relationColor": _loc8_, "extraStatusColor": _loc6_ };
    }

    private onMessage(param1: MouseEvent): void {
        SOUNDS.Play("click1");
        let _loc2_: any = new Message();
        let _loc3_: Contact = new Contact(String(this.player.data.userid.Get()), { "first_name": this.player.data.ownerName, "last_name": "", "pic_square": this.player.data.pic });
        _loc2_.picker.preloadSelection(_loc3_);
        _loc2_.requestType = "message";
        _loc2_.body_txt.text = "";
        GLOBAL.BlockerAdd();
        GLOBAL._layerWindows.addChild(as3.cast(_loc2_, DisplayObject));
    }

    private onHelp(param1: MouseEvent): void {
        SOUNDS.Play("click1");
        let _loc2_: BaseObject = as3.cast(this.player.data, BaseObject);
        if (_loc2_.friend.Get()) {
            this._BRIDGE.setVisitingFriend(true);
        } else {
            this._BRIDGE.setVisitingFriend(false);
        }
        this._BRIDGE.LoadBase(null, null, this.player.data.baseid.Get(), "ihelp", false, EnumYardType.INFERNO_YARD);
        this._BRIDGE.MAPROOM._mc.Hide();
    }

    private onView(param1: MouseEvent): void {
        let _loc3_: string = null;
        SOUNDS.Play("click1");
        let _loc2_: BaseObject = as3.cast(this.player.data, BaseObject);
        if (_loc2_.friend.Get()) {
            this._BRIDGE.setVisitingFriend(true);
        } else {
            this._BRIDGE.setVisitingFriend(false);
        }
        _loc3_ = _loc2_.wm.Get() == 1 ? "iwmview" : "iview";
        // (Inferno-only, 15 December: Map Room 1's yards are players' main yards, seen as Map Room 2's are; the load
        // says it comes from Map Room 1: BASE.ioMr1Next)
        if (GLOBAL.INFERNO_ONLY) {
            BASE.ioMr1Next = true;
            this._BRIDGE.LoadBase(null, null, this.player.data.baseid.Get(), GLOBAL.e_BASE_MODE.VIEW, false, EnumYardType.MAIN_YARD);
        } else {
            this._BRIDGE.LoadBase(null, null, this.player.data.baseid.Get(), _loc3_, false, EnumYardType.INFERNO_YARD);
        }
        if (this._BRIDGE && this._BRIDGE.MAPROOM && Boolean(this._BRIDGE.MAPROOM._mc)) {
            this._BRIDGE.MAPROOM._mc.Hide();
        }
    }

    private onTruce(param1: MouseEvent): void {
        SOUNDS.Play("click1");
        GLOBAL.Message(KEYS.Get("msg_infernotruce"));
    }

    private onAttack(param1: MouseEvent): void {
        let _loc6_: string = null;
        SOUNDS.Play("click1");
        let _loc2_: BaseObject = as3.cast(this.player.data, BaseObject);
        let _loc3_: boolean = false;
        let _loc4_: string = "";
        let _loc5_: string = KEYS.Get("map_attack_btn2");
        let _loc7_: boolean = Boolean(this._BRIDGE.HOUSING) && this._BRIDGE.HOUSING._housingUsed.Get() > 0 || GLOBAL._playerGuardianData != null && !MAPROOM_DESCENT.DescentPassed;
        if (_loc2_.wm.Get() == 0) {
            // (Inferno-only, 16 December evening, the user's: "Map room 1 2 and 3 should all allow attacks while online and
            // do what has always been done on the server which is make the defending player spectate the attack": with
            // live attacks on (flag io_liveattacks) a player in their yard can be attacked, and watches it, as on Map
            // Room 2 (services/replays/liveAttacks.ts); the old "is currently in their yard" refusal only without them)
            if (_loc2_.saved.Get() >= GLOBAL.Timestamp() - 62 && !(GLOBAL.INFERNO_ONLY && Boolean(GLOBAL._flags) && (GLOBAL._flags.io_liveattacks | 0) == 1)) {
                _loc3_ = false;
                _loc4_ = KEYS.Get("map_msg_ownerinyard", { "v1": _loc2_.ownerName });
            } else if (GLOBAL._flags.attacking == 0) {
                _loc3_ = false;
                _loc4_ = KEYS.Get("map_msg_attackingdisabled");
            } else {
                switch (_loc2_.attackpermitted.Get()) {
                    case 1:
                        _loc3_ = true;
                        if (BASE._isProtected > GLOBAL.Timestamp()) {
                            _loc4_ = KEYS.Get("map_msg_protection", { "v1": GLOBAL.ToTime((BASE._isProtected - GLOBAL.Timestamp()) | 0, false, false) });
                        } else if (GLOBAL.INFERNO_ONLY && PlayerHandler.ioRel(_loc2_) == IoMapUi.ALLY) {
                            // (Inferno-only, 15 December: as Map Room 2 asks before attacking your alliance or a Friendly one)
                            _loc4_ = KEYS.Get("map_attack_ally", { "v1": _loc2_.ownerName });
                        } else if (GLOBAL.INFERNO_ONLY && PlayerHandler.ioRel(_loc2_) == IoMapUi.FRIENDLY) {
                            _loc4_ = KEYS.Get("map_attack_allyfriend", { "v1": _loc2_.ownerName });
                        } else if (_loc2_.friend.Get()) {
                            _loc4_ = KEYS.Get("map_msg_attackfriend", { "v1": _loc2_.ownerName });
                        } else {
                            _loc4_ = KEYS.Get("map_msg_attackconfirm", { "v1": _loc2_.ownerName });
                        }
                        break;
                    case 2:
                        _loc3_ = true;
                        _loc4_ = KEYS.Get("map_msg_higherlevelconfirm", { "v1": _loc2_.ownerName });
                        break;
                    case 3:
                        _loc4_ = KEYS.Get("map_msg_leveltoolow");
                        break;
                    case 4:
                        _loc3_ = true;
                        _loc4_ = KEYS.Get("map_msg_vengeance");
                        break;
                    case 5:
                        _loc4_ = KEYS.Get("map_msg_dp", { "v1": _loc2_.ownerName });
                        break;
                    case 6:
                        _loc4_ = KEYS.Get("map_msg_sp", { "v1": _loc2_.ownerName });
                        break;
                    case 7:
                        _loc4_ = KEYS.Get("map_msg_inprogress", { "v1": _loc2_.ownerName, "v2": _loc2_.attacker });
                        break;
                    case 9:
                        _loc4_ = KEYS.Get("map_msg_truceactive", { "v1": _loc2_.ownerName });
                }
            }
        } else {
            _loc3_ = true;
            if (_loc2_.wm.Get() == 0) {
                _loc4_ = KEYS.Get("map_msg_atatckconfirm", { "v1": _loc2_.ownerName });
                if (_loc2_.level.Get() > BASE.BaseLevel().level) {
                    _loc4_ = KEYS.Get("map_msg_higherlevelconfirm", { "v1": _loc2_.ownerName });
                }
            } else {
                _loc6_ = _loc2_.wm.Get() == 1 ? "iwmattack" : "iattack";
                if (_loc7_) {
                    this.onAttackB(_loc2_.baseid.Get(), _loc6_);
                    return;
                }
            }
        }
        if (_loc3_) {
            this._BRIDGE.HOUSING.HousingSpace();
            _loc6_ = _loc2_.wm.Get() == 1 ? "iwmattack" : "iattack";
            if (_loc7_) {
                GLOBAL.Message(_loc4_, _loc5_, as3.bind(this, this.onAttackB), [Number(_loc2_.baseid.Get()), _loc6_]);
            } else {
                if (MAPROOM_DESCENT.DescentPassed) {
                    _loc4_ = KEYS.Get("infmap_msg_nomonsters");
                } else {
                    _loc4_ = KEYS.Get("map_msg_nomonsters");
                }
                GLOBAL.Message(_loc4_);
            }
        } else {
            GLOBAL.Message(_loc4_);
        }
    }

    public onAttackB(param1: number, param2: string): void {
        let _loc3_: BaseObject = as3.cast(this.player.data, BaseObject);
        if (_loc3_.wm.Get() == 1) {
            WMBASE._type = _loc3_.type;
        }
        if (_loc3_.friend.Get()) {
            this._BRIDGE.setVisitingFriend(true);
        } else {
            this._BRIDGE.setVisitingFriend(false);
        }
        // (Inferno-only, 15 December: an attack on a player's main yard, sent as Map Room 1's (no range: the server checks
        // the yard is on the attacker's list); the game stays on Map Room 2 otherwise)
        if (GLOBAL.INFERNO_ONLY) {
            // (16 December evening, bug report #116: the army is the main yard's housed monsters, as Map Room 3's: the
            // main yard the one yard in range, so the attack's saves take the monsters used off it)
            let bridge: any = this._BRIDGE;
            UI_VISITOR.ioArmyFrom(GLOBAL._mapURL + "ioarmy", (): void => {
                BASE.ioMr1Next = true;
                BASE.LoadBase(null, 0, Number(param1), GLOBAL.e_BASE_MODE.ATTACK, false, EnumYardType.MAIN_YARD);
                if (bridge.MAPROOM._mc) {
                    bridge.MAPROOM._mc.Hide();
                }
            });
            return;
        } else {
            MapRoomManager.instance.mapRoomVersion = MapRoomManager.MAP_ROOM_VERSION_1;
            BASE.LoadBase(null, 0, Number(param1), param2, false, EnumYardType.INFERNO_YARD);
        }
        if (!MAPROOM_DESCENT.DescentPassed && param2 == "iwmattack") {
            LOGGER.Stat([87, _loc3_.level.Get(), "Attacked"]);
        }
        if (this._BRIDGE.MAPROOM._mc) {
            this._BRIDGE.MAPROOM._mc.Hide();
        }
    }
}
