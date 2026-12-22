import * as as3 from "as3";
import { getTimer } from "flash/utils";
import { Point, Rectangle } from "flash/geom";
import { int, uint } from "as3";
import { Bitmap, BitmapData, DisplayObject, Loader, Shape, Sprite } from "flash/display";
import { Event, IOErrorEvent, MouseEvent } from "flash/events";
import { DropShadowFilter } from "flash/filters";
import { URLRequest } from "flash/net";
import { TextField, TextFormat } from "flash/text";
import { Bookmark, IoMr3Bookmarks, IoMr3Stance, IoRelocate, ALLIANCES, EnumBaseRelationship, EnumYardType, MapRoomManager, URLLoaderApi, BookmarksManager, Contact, GLOBAL, ImageCache, KEYS, MapRoom3, MapRoom3AllianceData, MapRoom3AssetCache, MapRoom3Cell, MapRoom3CellGraphic, MapRoom3CellMouseoverButton, MapRoom3Data, com_monsters_mailbox_Message as Message , IoMapUi, IoMapShare, UI_VISITOR } from "@game";

export class MapRoom3CellMouseover extends Sprite {
    static {
        as3.fields(this, { ioExtraLines: 0, ioPanel: null, ioStatus: null, ioPortraitKey: null, ioAllianceKey: null, ioShareButton: null, ioViewButton: null, ioMoveButton: null, ioAbandonButton: null, m_InfoDisplay: null, m_ButtonDisplay: null, m_TextDisplay: null, m_ScoutAttackButton: null, m_EnterOwnedCellButton: null, m_AddBookmarkButton: null, m_RemoveBookmarkButton: null, m_SendMessageButton: null, m_InviteToAllianceButton: null, m_RequestTruceButton: null, m_Portrait: null, m_ProfilePicture: null, m_WildMonsterPortrait: null, m_DamageBarIcon: null, m_AllianceIcon: null, m_TruceIcon: null, m_InfoTextCellName: null, m_InfoTextAlliance: null, m_InfoTextCellType: null, m_InfoTextBuff1: null, m_InfoTextBuff2: null, m_SelectedCell: null, m_MailboxMessage: null });
    }

    private static readonly PORTRAIT_WIDTH: int = 50;

    private static readonly PORTRAIT_HEIGHT: int = 50;

    private static readonly PORTRAIT_OFFSET_X: int = 2;

    private static readonly PORTRAIT_OFFSET_Y: int = 2;

    private static readonly ALLIANCE_ICON_OFFSET_X: int = 5;

    private static readonly ALLIANCE_ICON_OFFSET_Y: int = 2;

    private static readonly TRUCE_ICON_OFFSET_X: int = -10;

    private static readonly TRUCE_ICON_OFFSET_Y: int = -10;

    private static readonly INFO_DISPLAY_OFFSET_Y: int = 8;

    private static readonly INFO_TEXT_COLOR_DEFAULT: uint = 16777215;

    private static readonly INFO_TEXT_COLOR_BUFF_BLUE: uint = 42495;

    private static readonly INFO_TEXT_COLOR_BUFF_RED: uint = 16711680;
    private m_InfoDisplay: Sprite;
    private m_ButtonDisplay: Sprite;
    private m_TextDisplay: Sprite;
    private m_ScoutAttackButton: MapRoom3CellMouseoverButton;
    private ioShareButton: any;
    private ioViewButton: MapRoom3CellMouseoverButton;

    /** Inferno-only (19 December, #47): Relocate (one's own home) and Abandon (one's own place), made when first needed. */
    private ioMoveButton: MapRoom3CellMouseoverButton;

    private ioAbandonButton: MapRoom3CellMouseoverButton;
    private m_EnterOwnedCellButton: MapRoom3CellMouseoverButton;
    private m_AddBookmarkButton: MapRoom3CellMouseoverButton;
    private m_RemoveBookmarkButton: MapRoom3CellMouseoverButton;
    private m_SendMessageButton: MapRoom3CellMouseoverButton;
    private m_InviteToAllianceButton: MapRoom3CellMouseoverButton;
    private m_RequestTruceButton: MapRoom3CellMouseoverButton;
    private ioPortraitKey: string;
    private ioAllianceKey: string;
    private m_Portrait: Sprite;
    private m_ProfilePicture: Loader;
    private m_WildMonsterPortrait: Bitmap;
    private m_DamageBarIcon: Bitmap;
    private m_AllianceIcon: Bitmap;
    private m_TruceIcon: Bitmap;
    private m_InfoTextCellName: TextField;
    private m_InfoTextAlliance: TextField;
    private m_InfoTextCellType: TextField;
    private m_InfoTextBuff1: TextField;
    private m_InfoTextBuff2: TextField;
    private m_SelectedCell: MapRoom3Cell;
    private m_MailboxMessage: Message;

    public $ctor(): void {
        super.$ctor();
        this.mouseEnabled = false;
        this.mouseChildren = false;
        this.m_InfoDisplay = new Sprite();
        // (Inferno-only, loop 5: a panel drawn to fit its lines (ioSizeCard), wider: the yield line was cut off on the
        // fixed 200 x 55 picture)
        if (GLOBAL.INFERNO_ONLY) {
            this.ioPanel = new Shape();
            this.m_InfoDisplay.addChild(this.ioPanel);
            IoMapUi.roundBox(this.ioPanel.graphics, 0, 0, 200, 55, 0x1A0C06, 0.95, 0x8A4A26, 6, 2);
        } else {
            this.m_InfoDisplay.addChild(new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BACKGROUND)));
        }
        this.m_InfoDisplay.x = -(this.m_InfoDisplay.width * 0.5);
        this.m_InfoDisplay.y = MapRoom3CellMouseover.INFO_DISPLAY_OFFSET_Y - this.m_InfoDisplay.height;
        this.m_InfoDisplay.mouseEnabled = false;
        this.m_InfoDisplay.mouseChildren = false;
        this.addChild(this.m_InfoDisplay);
        this.m_ButtonDisplay = new Sprite();
        this.m_ButtonDisplay.mouseEnabled = false;
        this.addChild(this.m_ButtonDisplay);
        this.m_ScoutAttackButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_SCOUT_ATTACK), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_SCOUT_ATTACK_ROLLOVER), GLOBAL.INFERNO_ONLY ? "io_mr3_tip_attack" : "mr3_scout_attack_tool_tip");
        this.m_ScoutAttackButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnScoutAttackClicked));
        // (Inferno-only, 17 December, admintester's #127: "separate scout and attack into their own buttons, this button
        // should be attack and scout should be an eye in the same style. button order should go view, attack, bookmark,
        // share": Look (the eye) opens the yard to look at, as Scout/Attack did; the crosshair attacks it at once)
        if (GLOBAL.INFERNO_ONLY) {
            this.ioViewButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_BUTTON_VIEW), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_BUTTON_VIEW_ROLLOVER), "io_mr3_tip_view");
            this.ioViewButton.name = "ioMr3View";
            this.ioViewButton.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
                if (this.m_SelectedCell != null) {
                    this.m_SelectedCell.LoadForAttack();
                }
            });
            this.m_ScoutAttackButton.name = "ioMr3Attack";
        }
        this.m_EnterOwnedCellButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_ENTER), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_ENTER_ROLLOVER), "mr3_enter_owned_base_tool_tip");
        this.m_EnterOwnedCellButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnEnterOwnedCellClicked));
        this.m_AddBookmarkButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_BOOKMARK_ADD), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_BOOKMARK_ADD_ROLLOVER), "mr3_add_bookmark_tool_tip");
        this.m_AddBookmarkButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnAddBookmarkClicked));
        this.m_RemoveBookmarkButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_BOOKMARK_REMOVE), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_BOOKMARK_REMOVE_ROLLOVER), "mr3_remove_bookmark_tool_tip");
        this.m_RemoveBookmarkButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnRemoveBookmarkClicked));
        this.m_SendMessageButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_SEND_MESSAGE), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_SEND_MESSAGE_ROLLOVER), "mr3_send_message_tool_tip");
        this.m_SendMessageButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnSendMessageClicked));
        this.m_InviteToAllianceButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_INVITE_TO_ALLIANCE), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_INVITE_TO_ALLIANCE_ROLLOVER), "mr3_invite_to_alliance_tool_tip");
        this.m_InviteToAllianceButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnInviteToAllianceClicked));
        this.m_RequestTruceButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_REQUEST_TRUCE), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_BUTTON_REQUEST_TRUCE_ROLLOVER), "mr3_request_truce_tool_tip");
        this.m_RequestTruceButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnRequestTruceClicked));
        this.m_Portrait = new Sprite();
        this.m_Portrait.x = MapRoom3CellMouseover.PORTRAIT_OFFSET_X;
        this.m_Portrait.y = MapRoom3CellMouseover.PORTRAIT_OFFSET_Y;
        this.m_InfoDisplay.addChild(this.m_Portrait);
        this.m_ProfilePicture = new Loader();
        this.m_ProfilePicture.visible = false;
        this.m_ProfilePicture.contentLoaderInfo.addEventListener(IOErrorEvent.IO_ERROR, as3.bind(this, this.OnProfilePictureIOErrorEvent), false, 0, true);
        this.m_ProfilePicture.contentLoaderInfo.addEventListener(Event.COMPLETE, as3.bind(this, this.OnProfilePictureLoaded), false, 0, true);
        this.m_Portrait.addChild(this.m_ProfilePicture);
        this.m_WildMonsterPortrait = new Bitmap();
        this.m_WildMonsterPortrait.visible = false;
        this.m_Portrait.addChild(this.m_WildMonsterPortrait);
        this.m_DamageBarIcon = new Bitmap(MapRoom3AssetCache.instance.GetDamageBarSegmentAsset(0));
        this.m_DamageBarIcon.visible = false;
        this.m_DamageBarIcon.x = (MapRoom3CellMouseover.PORTRAIT_WIDTH - this.m_DamageBarIcon.width) * 0.5;
        this.m_DamageBarIcon.y = this.m_InfoDisplay.height - MapRoom3CellMouseover.PORTRAIT_OFFSET_Y - this.m_DamageBarIcon.height;
        this.m_Portrait.addChild(this.m_DamageBarIcon);
        this.m_AllianceIcon = new Bitmap();
        this.m_AllianceIcon.visible = false;
        this.m_Portrait.addChild(this.m_AllianceIcon);
        this.m_TruceIcon = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.MOUSEOVER_ICON_TRUCE));
        this.m_TruceIcon.visible = false;
        this.m_TruceIcon.x = MapRoom3CellMouseover.TRUCE_ICON_OFFSET_X;
        this.m_TruceIcon.y = MapRoom3CellMouseover.TRUCE_ICON_OFFSET_Y;
        this.m_Portrait.addChild(this.m_TruceIcon);
        this.m_TextDisplay = new Sprite();
        this.m_TextDisplay.mouseEnabled = false;
        this.m_InfoDisplay.addChild(this.m_TextDisplay);
        let _loc1_: DropShadowFilter = new DropShadowFilter();
        let _loc2_: TextFormat = new TextFormat();
        _loc2_.color = MapRoom3CellMouseover.INFO_TEXT_COLOR_DEFAULT;
        _loc2_.font = "Verdana";
        _loc2_.size = 11;
        this.m_InfoTextCellName = new TextField();
        this.m_InfoTextCellName.defaultTextFormat = _loc2_;
        this.m_InfoTextCellName.x = 56;
        this.m_InfoTextCellName.width = 145;
        this.m_InfoTextCellName.height = 20;
        this.m_InfoTextCellName.filters = [_loc1_];
        this.m_InfoTextCellName.selectable = false;
        let _loc3_: TextFormat = new TextFormat();
        _loc3_.color = MapRoom3CellMouseover.INFO_TEXT_COLOR_DEFAULT;
        _loc3_.font = "Verdana";
        _loc3_.size = 10;
        this.m_InfoTextAlliance = new TextField();
        this.m_InfoTextAlliance.defaultTextFormat = _loc3_;
        this.m_InfoTextAlliance.x = 56;
        this.m_InfoTextAlliance.width = 145;
        this.m_InfoTextAlliance.height = 20;
        this.m_InfoTextAlliance.filters = [_loc1_];
        this.m_InfoTextAlliance.selectable = false;
        this.m_InfoTextCellType = new TextField();
        this.m_InfoTextCellType.defaultTextFormat = _loc2_;
        this.m_InfoTextCellType.x = 56;
        this.m_InfoTextCellType.width = 145;
        this.m_InfoTextCellType.height = 20;
        this.m_InfoTextCellType.filters = [_loc1_];
        this.m_InfoTextCellType.selectable = false;
        let _loc4_: TextFormat = null;
        (_loc4_ = new TextFormat()).font = "Verdana";
        _loc4_.size = 10;
        this.m_InfoTextBuff1 = new TextField();
        this.m_InfoTextBuff1.defaultTextFormat = _loc4_;
        this.m_InfoTextBuff1.x = 56;
        this.m_InfoTextBuff1.width = 145;
        this.m_InfoTextBuff1.height = 20;
        this.m_InfoTextBuff1.filters = [_loc1_];
        this.m_InfoTextBuff1.selectable = false;
        this.m_InfoTextBuff1.textColor = MapRoom3CellMouseover.INFO_TEXT_COLOR_BUFF_BLUE;
        this.m_InfoTextBuff2 = new TextField();
        this.m_InfoTextBuff2.defaultTextFormat = _loc4_;
        this.m_InfoTextBuff2.x = 56;
        this.m_InfoTextBuff2.width = 145;
        this.m_InfoTextBuff2.height = 20;
        this.m_InfoTextBuff2.filters = [_loc1_];
        this.m_InfoTextBuff2.selectable = false;
        this.m_InfoTextBuff2.textColor = MapRoom3CellMouseover.INFO_TEXT_COLOR_BUFF_RED;
        // (Inferno-only, 16 December, the critics': what a player decides on, on the card: in reach or not, damaged,
        // protected)
        this.ioStatus = new TextField();
        this.ioStatus.defaultTextFormat = _loc4_;
        this.ioStatus.x = 56;
        this.ioStatus.width = 150;
        this.ioStatus.height = 20;
        this.ioStatus.filters = [_loc1_];
        this.ioStatus.selectable = false;
    }

    /** Inferno-only: the card's status line (in reach, damaged, protected). */
    private ioStatus: TextField;

    private ioStatusLine(c: MapRoom3Cell): string {
        let bits: any[] = [];
        if (!c.isOwnedByPlayer || c.relationship != EnumBaseRelationship.k_RELATIONSHIP_SELF) {
            if (c.isInAttackRange) {
                bits.push("<font color=\"#9BE37A\">" + KEYS.Get("io_mr3_card_inreach") + "</font>");
            } else if (c.ioPriceFar) {
                bits.push("<font color=\"#FF6A5C\">" + KEYS.Get("io_mr3_card_toofar") + "</font>");
            } else if (c.ioPrice && c.ioPrice[0] > 0) {
                // (18 December, admintester's #189: "Costs x each (or x shiny)")
                bits.push("<font color=\"#FFB347\">" + (c.ioPriceShiny > 0 ? KEYS.Get("io_mr3_card_costs_shiny", { "v1": GLOBAL.FormatNumber(c.ioPrice[0]), "v2": GLOBAL.FormatNumber(c.ioPriceShiny) }) : KEYS.Get("io_mr3_card_costs", { "v1": GLOBAL.FormatNumber(c.ioPrice[0]) })) + "</font>");
            } else {
                bits.push("<font color=\"#FFB347\">" + KEYS.Get("io_mr3_card_outreach") + "</font>");
            }
        }
        if (c.damage > 0) {
            bits.push("<font color=\"#FF8A5C\">" + KEYS.Get("io_map3_camp_damaged", { "v1": c.damage }) + "</font>");
        }
        if (c.hasDamageProtection) {
            bits.push("<font color=\"#8FD3FF\">" + KEYS.Get("io_mr3_targets_protected") + "</font>");
        }
        return bits.join(" \u00B7 ");
    }

    private ioPanel: Shape;

    /**
     * Inferno-only (18 December, admintester's #197, "Change to: Kozumodeus (10) / Resource Outpost - 7.2k/hour / In reach
     * / +300% tower damage (3/3 defenders) / +20% damage and +10% speed. Make the profile picture thing reach all the way
     * to the bottom but it still has to be a perfect square"; the user's configurator's settings): how the place's card is
     * laid out. `order`: the lines under the name, each shown only where it says something: kind (the place's kind, with
     * its production on resource outposts when `rateOnKind`), rate (the production on a line of its own), alliance,
     * status (in reach, its price, damaged, protected), tower (its towers' bonus from its defenders), bonus (your monsters'
     * damage from your defenders round it and speed from your strongholds, on one line), guards (what a defender does).
     */
    public static IO_CARD: any = {
        "minWidth": 200, "textWidth": 190, "minHeight": 56, "pad": 5, "gap": 7, "radius": 6, "border": 2,
        "nameSize": 11, "lineSize": 10, "leading": 1,
        "portrait": "full", "portraitSize": 50,
        "rateOnKind": true, "rateShort": true,
        "order": ["kind", "alliance", "status", "tower", "bonus", "guards"],
        "colors": { "panel": "#1A0C06", "edge": "#8A4A26", "name": "#FFFFFF", "kind": "#FFFFFF", "rate": "#FFD27A", "alliance": "#E8C8A0", "tower": "#9FE0FF", "bonus": "#6EC8FF", "guards": "#FFD27A" },
        "panelAlpha": 0.95
    };

    /** Inferno-only: the card's lines under the name (IO_CARD). */
    private ioBody: TextField;
    /** Inferno-only: the strongholds' speed bonus where the selected place is (the best of yours), for the bonus line. */
    private ioSpeedPct: int;
    /** Inferno-only: the portrait's side, as the card lays it out (its pictures come later). */
    private ioPortraitSize: number;

    /** 7,200 as 7.2k, 1,650,000 as 1.65M. */
    private static ioShortNum(n: number): string {
        let f = (v: number, u: string): string => String(Math.round(v * 100) / 100) + u;
        return n >= 1e6 ? f(n / 1e6, "M") : n >= 1e3 ? f(n / 1e3, "k") : String(n | 0);
    }

    /** Inferno-only (#197): the card's lines and its size, its portrait a square from its top to its bottom. */
    private ioLayoutCard(): void {
        let C: any = MapRoom3CellMouseover.IO_CARD;
        let c: MapRoom3Cell = this.m_SelectedCell;
        if (!c || !this.ioPanel) {
            return;
        }
        let rules: any = MapRoom3.ioRules;
        let esc = (t: string): string => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        let col = (key: string, t: string): string => "<font color=\"" + (C.colors[key] || "#FFFFFF") + "\">" + t + "</font>";
        let rate: number = c.cellType == EnumYardType.RESOURCE && !c.isDestroyed && rules && rules.perHour ? Number(rules.perHour[c.baseLevel]) || 0 : 0;
        let rateText: string = C.rateShort ? MapRoom3CellMouseover.ioShortNum(rate) : GLOBAL.FormatNumber(rate);
        let lines: any[] = [];
        for (let key of C.order) {
            if (key == "kind") {
                let k: string = esc(this.m_InfoTextCellType.text);
                lines.push(col("kind", C.rateOnKind && rate > 0 ? KEYS.Get("io_mr3_card_kind_rate", { "v1": k, "v2": rateText }) : k));
            } else if (key == "rate") {
                if (rate > 0 && !C.rateOnKind) {
                    lines.push(col("rate", KEYS.Get("io_mr3_card_gives", { "v1": rateText })));
                }
            } else if (key == "alliance") {
                // (19 December, the pre-launch list's #47: and how one stands with them, in their stance's colour, as the
                // map's names are coloured: "Allied", "Hostile", "No alliance")
                let st: int = c.isOwnedByWildMonster ? IoMr3Stance.TRIBE : IoMr3Stance.of(c);
                let word: string = st != IoMr3Stance.YOU && st != IoMr3Stance.TRIBE ? IoMr3Stance.stanceName(st) : "";
                let hex: string = "#" + ("000000" + IoMr3Stance.colour(st).toString(16)).substr(-6);
                let stance: string = word ? "<font color=\"" + hex + "\">" + esc(word) + "</font>" : "";
                if (this.m_InfoTextAlliance.parent && this.m_InfoTextAlliance.text) {
                    lines.push(col("alliance", esc(this.m_InfoTextAlliance.text)) + (stance ? "  ·  " + stance : ""));
                } else if (stance) {
                    lines.push(stance);
                }
            } else if (key == "status") {
                let st: string = this.ioStatusLine(c);
                if (st) {
                    lines.push(st);
                }
            } else if (key == "tower") {
                if (!c.isDestroyed && (c.cellType == EnumYardType.RESOURCE || c.cellType == EnumYardType.STRONGHOLD || c.cellType == EnumYardType.PLAYER)) {
                    let guards: int = c.ioDefendersGuarding();
                    if (guards > 0) {
                        lines.push(col("tower", KEYS.Get("io_mr3_card_defense", { "v1": MapRoom3CellMouseover.ioDefenseFor(guards), "v2": guards })));
                    }
                }
            } else if (key == "bonus") {
                let dmg: int = c.isDestroyed ? 0 : c.ioDefendersMine() * 10;
                let sp: int = this.ioSpeedPct | 0;
                if (dmg > 0 && sp > 0) {
                    lines.push(col("bonus", KEYS.Get("io_mr3_card_bonus_both", { "v1": dmg, "v2": sp })));
                } else if (dmg > 0) {
                    lines.push(col("bonus", KEYS.Get("io_mr3_card_bonus_dmg", { "v1": dmg })));
                } else if (sp > 0) {
                    lines.push(col("bonus", KEYS.Get("io_mr3_card_bonus_speed", { "v1": sp })));
                }
            } else if (key == "guards") {
                if (c.cellType == EnumYardType.FORTIFICATION && !c.isDestroyed) {
                    lines.push(col("guards", KEYS.Get("io_mr3_card_guards")));
                }
            }
        }
        if (!this.ioBody) {
            let f: TextFormat = new TextFormat();
            f.font = "Verdana";
            f.color = 0xFFFFFF;
            this.ioBody = new TextField();
            this.ioBody.defaultTextFormat = f;
            this.ioBody.multiline = true;
            this.ioBody.wordWrap = true;
            this.ioBody.selectable = false;
            this.ioBody.mouseEnabled = false;
            this.ioBody.filters = [new DropShadowFilter()];
        }
        let bf: TextFormat = this.ioBody.defaultTextFormat;
        bf.size = C.lineSize;
        bf.leading = C.leading;
        this.ioBody.defaultTextFormat = bf;
        let nf: TextFormat = this.m_InfoTextCellName.getTextFormat();
        nf.size = C.nameSize;
        this.m_InfoTextCellName.setTextFormat(nf);
        while (this.m_TextDisplay.numChildren > 0) {
            this.m_TextDisplay.removeChildAt(0);
        }
        this.m_TextDisplay.addChild(this.m_InfoTextCellName);
        this.ioBody.width = C.textWidth;
        this.ioBody.htmlText = lines.join("<br>");
        this.ioBody.height = lines.length ? this.ioBody.textHeight + 6 : 0;
        if (lines.length) {
            this.m_TextDisplay.addChild(this.ioBody);
        }
        let pad: number = C.pad;
        let nameH: number = this.m_InfoTextCellName.textHeight + 2;
        let bodyH: number = lines.length ? this.ioBody.textHeight + 2 : 0;
        let h: number = Math.ceil(Math.max(C.minHeight, pad + nameH + bodyH + pad));
        let side: number = C.portrait == "full" ? h - pad * 2 : C.portraitSize;
        this.ioPortraitSize = side;
        let tx: number = pad + side + C.gap;
        this.m_InfoTextCellName.x = tx - 2;
        this.m_InfoTextCellName.y = pad - 3;
        this.m_InfoTextCellName.height = nameH + 4;
        this.ioBody.x = tx - 2;
        this.ioBody.y = this.m_InfoTextCellName.y + nameH;
        let tw: number = Math.max(this.m_InfoTextCellName.textWidth + 4, lines.length ? this.ioBody.textWidth + 6 : 0);
        let w: number = Math.ceil(Math.max(C.minWidth, tx + tw + pad));
        this.ioBody.width = w - tx;
        this.ioPanel.graphics.clear();
        IoMapUi.roundBox(this.ioPanel.graphics, 0, 0, w, h, parseInt(String(C.colors.panel).replace("#", ""), 16), C.panelAlpha, parseInt(String(C.colors.edge).replace("#", ""), 16), C.radius, C.border);
        this.m_Portrait.x = pad;
        this.m_Portrait.y = C.portrait == "full" ? pad : Math.round((h - side) * 0.5);
        if (this.m_WildMonsterPortrait.bitmapData) {
            this.m_WildMonsterPortrait.width = this.m_WildMonsterPortrait.height = side;
        }
        if (this.m_ProfilePicture.content) {
            this.m_ProfilePicture.width = this.m_ProfilePicture.height = side;
        }
        this.m_DamageBarIcon.x = Math.round((side - this.m_DamageBarIcon.width) * 0.5);
        this.m_DamageBarIcon.y = Math.round(side - this.m_DamageBarIcon.height - 2);
        if (this.m_AllianceIcon.bitmapData) {
            this.m_AllianceIcon.x = side - this.m_AllianceIcon.width;
            this.m_AllianceIcon.y = side - this.m_AllianceIcon.height;
        }
        this.m_InfoDisplay.x = -(w * 0.5);
        this.m_InfoDisplay.y = MapRoom3CellMouseover.INFO_DISPLAY_OFFSET_Y - h;
    }

    private ioExtraLines: int = 0;

    /** Inferno-only: the card's panel as tall as its lines and wide enough for them, its pieces placed to match. */
    private ioSizeCard(lines: int): void {
        let w: int = 250;
        let h: int = Math.max(55, 8 + lines * 12 + 10) | 0;
        this.ioPanel.graphics.clear();
        IoMapUi.roundBox(this.ioPanel.graphics, 0, 0, w, h, 0x1A0C06, 0.95, 0x8A4A26, 6, 2);
        this.m_InfoDisplay.x = -(w * 0.5);
        this.m_InfoDisplay.y = MapRoom3CellMouseover.INFO_DISPLAY_OFFSET_Y - h;
        this.m_DamageBarIcon.y = h - MapRoom3CellMouseover.PORTRAIT_OFFSET_Y - this.m_DamageBarIcon.height;
        for (let i: int = 0; i < this.m_TextDisplay.numChildren; i++) {
            let tf: TextField = as3.as(this.m_TextDisplay.getChildAt(i), TextField);
            if (tf && tf != this.m_InfoTextCellName) {
                tf.width = w - tf.x - 6;
            }
        }
    }

    private ioYieldLine(c: MapRoom3Cell): string {
        let rules: any = MapRoom3.ioRules;
        if (!rules || c.isDestroyed) {
            return "";
        }
        let bits: any[] = [];
        // (18 December, admintester's #189 and #190: "In reach / +30% monster damage / Produces 79,200 per hour / +300% tower
        // damage (3/3 defenders)", and no "Yours at 90% damage" line: the player's own monsters' bonus first, then what it
        // makes, then its towers')
        // (18 December, the user's: the defenders round it the player holds: +10% to the player's monsters' damage each)
        let mine: int = c.ioDefendersMine();
        if (mine > 0) {
            bits.push("<font color=\"#9FE0FF\">" + KEYS.Get("io_mr3_card_mydef", { "v1": mine * 10, "v2": mine }) + "</font>");
        }
        if (c.cellType == EnumYardType.RESOURCE && rules.perHour && rules.perHour[c.baseLevel]) {
            bits.push("<font color=\"#FFD27A\">" + KEYS.Get("io_mr3_card_gives", { "v1": GLOBAL.FormatNumber(rules.perHour[c.baseLevel]) }) + "</font>");
        }
        // (17 December, admintester's #155, "in the popup say +300% defense": a place says what its defenders add now)
        if (c.cellType == EnumYardType.RESOURCE || c.cellType == EnumYardType.STRONGHOLD || c.cellType == EnumYardType.PLAYER) {
            let guards: int = c.ioDefendersGuarding();
            if (guards > 0) {
                bits.push("<font color=\"#9FE0FF\">" + KEYS.Get("io_mr3_card_defense", { "v1": MapRoom3CellMouseover.ioDefenseFor(guards), "v2": guards }) + "</font>");
            }
        }
        // (loop 5: a defender says what it's for; and is taken at 90% too: baseSave's isMR3Structure)
        if (c.cellType == EnumYardType.FORTIFICATION) {
            bits.push("<font color=\"#FFD27A\">" + KEYS.Get("io_mr3_card_guards") + "</font>");
        }
        // (one a line: side by side they ran off the card)
        return bits.join("<br>");
    }

    private static MakeFacebookProfilePictureURL(param1: string): string {
        return "http://graph.facebook.com/" + param1 + "/picture";
    }

    public get selectedCell(): MapRoom3Cell {
        return this.m_SelectedCell;
    }

    public get scoutAttackButton(): MapRoom3CellMouseoverButton {
        return this.m_ScoutAttackButton;
    }

    public Clear(): void {
        this.Hide();
        this.m_InfoTextCellName = null;
        this.m_InfoTextAlliance = null;
        this.m_InfoTextCellType = null;
        this.m_InfoTextBuff1 = null;
        this.m_InfoTextBuff2 = null;
        this.m_Portrait.removeChild(this.m_TruceIcon);
        this.m_TruceIcon = null;
        this.m_Portrait.removeChild(this.m_AllianceIcon);
        this.m_AllianceIcon = null;
        this.m_Portrait.removeChild(this.m_DamageBarIcon);
        this.m_DamageBarIcon = null;
        this.m_Portrait.removeChild(this.m_WildMonsterPortrait);
        this.m_WildMonsterPortrait = null;
        this.m_ProfilePicture.contentLoaderInfo.removeEventListener(IOErrorEvent.IO_ERROR, as3.bind(this, this.OnProfilePictureIOErrorEvent));
        this.m_ProfilePicture.contentLoaderInfo.removeEventListener(Event.COMPLETE, as3.bind(this, this.OnProfilePictureLoaded));
        this.m_Portrait.removeChild(this.m_ProfilePicture);
        this.m_ProfilePicture = null;
        this.m_InfoDisplay.removeChild(this.m_Portrait);
        this.m_Portrait = null;
        this.m_InfoDisplay.removeChild(this.m_TextDisplay);
        this.m_TextDisplay = null;
        this.m_ScoutAttackButton = null;
        this.m_EnterOwnedCellButton = null;
        this.m_AddBookmarkButton = null;
        this.m_RemoveBookmarkButton = null;
        this.m_SendMessageButton = null;
        this.m_InviteToAllianceButton = null;
        this.m_RequestTruceButton = null;
        this.removeChild(this.m_ButtonDisplay);
        this.m_ButtonDisplay = null;
        let _loc1_: Bitmap = null;
        while (this.m_InfoDisplay.numChildren > 0) {
            _loc1_ = as3.as(this.m_InfoDisplay.removeChildAt(0), Bitmap);
            if (_loc1_ != null) {
                _loc1_.bitmapData = null;
            }
        }
        this.removeChild(this.m_InfoDisplay);
    }

    public Show(param1: MapRoom3Cell, param2: number, param3: number, param4: boolean): void {
        this.SetInfo(param1);
        this.SetPosition(param2, param3);
        this.visible = true;
        this.ShowButtons(param4);
        this.ioFit();
        // (Inferno-only, 16 December, the critics': what attacking a place out of reach costs, on its card once it is
        // opened (not on every hover): the server's price, as the attack asks (UI_VISITOR.AttackMR3), kept on the cell)
        // (16 December, loop 3: asked once per place at a time, and a place the server says is in reach isn't asked
        // again for a minute)
        if (GLOBAL.INFERNO_ONLY && param4 && param1 && !param1.isInAttackRange && !param1.ioPrice && !param1.ioPriceFar && param1.relationship != EnumBaseRelationship.k_RELATIONSHIP_SELF && !param1.ioPriceAsking && getTimer() - param1.ioPriceNone > 60000) {
            let cell: MapRoom3Cell = param1;
            cell.ioPriceAsking = true;
            new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "ioprice", [["x", cell.cellX], ["y", cell.cellY]], (data: any): void => {
                cell.ioPriceAsking = false;
                if (!data || data.error && data.error !== 0 || !(Number(data.past) > 0)) {
                    cell.ioPriceNone = getTimer();
                    return;
                }
                // (18 December, the user's: 16 cells or more past the nearest reach is out of range; all four resources)
                cell.ioPriceFar = Boolean(data.far);
                let each: number = cell.ioPriceFar ? 0 : Math.floor(Number(data.each) || 0); // (18 December: can be past an int)
                if (cell.ioPriceFar) {
                    cell.ioPriceAt = getTimer();
                    this.ioRefreshStatus(cell);
                    return;
                }
                cell.ioPrice = [each, each, each, each];
                // (17 December: the Shiny price is the server's own, not worked out from the resources: those cost 10
                // times the original's out of reach, the Shiny the original's)
                cell.ioPriceShiny = Number(data.shiny) || 0;
                cell.ioPriceAt = getTimer();
                this.ioRefreshStatus(cell);
            }, (e: any): void => {
                cell.ioPriceAsking = false;
            });
        }
    }

    /**
     * Inferno-only (16 December, loop 3): the open card kept through the map's refresh (cells loading, a takeover):
     * moved to where its place now is and its status line brought up to date, not built again (a press on one of its
     * buttons was lost when it was).
     */
    public ioKeep(cell: MapRoom3Cell, x: number, y: number): void {
        this.SetPosition(x, y);
        this.ioFit();
        this.ioRefreshStatus(cell);
    }

    /**
     * Inferno-only (19 December, the list's #5): the open card's lines made again (its status line: the price come from
     * the server, "Too far to attack", a refresh), and the card placed again for its new height. The card's lines are
     * laid out by ioLayoutCard; the old status field it wrote into is no longer on the card, so the price stayed "Out of
     * reach" until the place was clicked again.
     */
    private ioRefreshStatus(cell: MapRoom3Cell): void {
        if (this.m_SelectedCell != cell || !this.visible) {
            return;
        }
        if (this.ioPanel) {
            this.ioLayoutCard();
            this.ShowButtons(this.m_ButtonDisplay.visible);
            this.ioFit();
        } else if (this.ioStatus && this.ioStatus.parent) {
            this.ioStatus.htmlText = this.ioStatusLine(cell);
        }
    }

    public Hide(): void {
        this.ClearInfo();
        this.visible = false;
    }

    private ShowButtons(param1: boolean): void {
        if (param1) {
            this.m_InfoDisplay.y = MapRoom3CellMouseover.INFO_DISPLAY_OFFSET_Y - (this.m_InfoDisplay.height + this.m_ButtonDisplay.height);
            this.m_ButtonDisplay.visible = true;
            this.mouseEnabled = true;
            this.mouseChildren = true;
            this.m_ButtonDisplay.mouseEnabled = true;
        } else {
            this.m_InfoDisplay.y = MapRoom3CellMouseover.INFO_DISPLAY_OFFSET_Y - this.m_InfoDisplay.height;
            this.m_ButtonDisplay.visible = false;
            this.mouseEnabled = false;
            this.mouseChildren = false;
            this.m_ButtonDisplay.mouseEnabled = false;
        }
    }

    /**
     * Inferno-only (17 December, the night's bug hunt): the card kept wholly on the screen, 4 px in from its edges. It was
     * placed before its buttons were laid out (they make it taller), so a place near the top or the left edge had its card
     * up to 19 px off the screen, its name or a button cut.
     */
    private ioFit(): void {
        if (!GLOBAL.INFERNO_ONLY || !this.parent || !this.visible) {
            return;
        }
        let r: Rectangle = this.getBounds(this.parent);
        let x0: number = GLOBAL.StageX + 4;
        let y0: number = GLOBAL.StageY + 4;
        let x1: number = GLOBAL.StageX + GLOBAL.StageWidth - 4;
        let y1: number = GLOBAL.StageY + GLOBAL.StageHeight - 4;
        if (r.width <= 0 || r.height <= 0) {
            return;
        }
        if (r.x < x0) {
            this.x += x0 - r.x;
        } else if (r.x + r.width > x1) {
            this.x -= Math.min(r.x + r.width - x1, r.x - x0);
        }
        if (r.y < y0) {
            this.y += y0 - r.y;
        } else if (r.y + r.height > y1) {
            this.y -= Math.min(r.y + r.height - y1, r.y - y0);
        }
    }

    private SetPosition(param1: number, param2: number): void {
        let _loc3_: int = GLOBAL.StageX;
        let _loc4_: int = (GLOBAL.StageX + GLOBAL.StageWidth) | 0;
        let _loc5_: int = (GLOBAL.StageY + 80) | 0;
        let _loc6_: int = (this.m_InfoDisplay.width * 0.5) | 0;
        if (param1 - _loc6_ < _loc3_) {
            param1 = _loc3_ + _loc6_;
        } else if (param1 + _loc6_ > _loc4_) {
            param1 = _loc4_ - _loc6_;
        }
        this.x = param1;
        if (param2 - this.m_InfoDisplay.height < _loc5_) {
            this.y = param2 + MapRoom3CellGraphic.HEX_EDGE_LENGTH * MapRoom3.mapRoom3Window.scrollingCanvas.scaleY * 0.5 + this.m_InfoDisplay.height;
        } else {
            this.y = param2 - MapRoom3CellGraphic.HEX_EDGE_LENGTH * MapRoom3.mapRoom3Window.scrollingCanvas.scaleY * 0.5;
        }
    }

    private SetInfo(param1: MapRoom3Cell): void {
        let _loc6_: DisplayObject = null;
        let _loc11_: any = null;
        let _loc12_: number = NaN;
        let _loc13_: number = NaN;
        let _loc14_: number = NaN;
        let _loc15_: uint = 0;
        let _loc16_: uint = 0;
        let _loc17_: MapRoom3Cell = null;
        let _loc18_: int = 0;
        this.ClearInfo();
        this.m_SelectedCell = param1;
        this.ioSpeedPct = 0;
        if (GLOBAL.INFERNO_ONLY) {
            this.m_InfoTextCellName.width = MapRoom3CellMouseover.IO_CARD.textWidth;
        }
        if (this.m_SelectedCell == null) {
            return;
        }
        if (param1.isOwnedByWildMonster) {
            // (Inferno-only: the Inferno tribe's own picture, not the overworld one)
            this.ioPortraitKey = GLOBAL.INFERNO_ONLY ? MapRoom3AssetCache.ioTribePortrait(param1.ioRawName) : "worldmap/rollover/tribe_" + param1.name.toLowerCase() + ".png";
            ImageCache.GetImageWithCallBack(this.ioPortraitKey, as3.bind(this, this.OnWildMonsterPortraitLoaded), true, 1);
            this.m_WildMonsterPortrait.visible = true;
        } else {
            this.m_ProfilePicture.load(new URLRequest(param1.picSquare));
            this.m_ProfilePicture.visible = true;
        }
        this.m_DamageBarIcon.bitmapData = MapRoom3AssetCache.instance.GetDamageBarSegmentAsset(param1.damagePercentage);
        this.m_DamageBarIcon.visible = true;
        let _loc2_: int = param1.baseLevel;
        let _loc3_: int = !(!param1.playerLevel) ? param1.playerLevel : _loc2_;
        this.m_InfoTextCellName.htmlText = "<b>" + param1.name + " (" + _loc3_.toString() + ")</b>";
        // (Inferno-only, 16 December: the name as text (a name is never markup), and a long one cut short with "…" so the
        // level still shows; it ran off the card)
        if (GLOBAL.INFERNO_ONLY) {
            let nm: string = String(param1.name || "");
            let esc = (t: string): string => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
            for (let pass: int = 0; pass < 40; pass++) {
                this.m_InfoTextCellName.htmlText = "<b>" + esc(nm) + " (" + _loc3_.toString() + ")</b>";
                if (this.m_InfoTextCellName.textWidth + 6 <= this.m_InfoTextCellName.width || nm.length <= 3) {
                    break;
                }
                nm = nm.replace(/\u2026$/, "");
                nm = nm.substr(0, nm.length - 1) + "\u2026";
            }
        }
        this.m_TextDisplay.addChild(this.m_InfoTextCellName);
        let _loc4_: MapRoom3AllianceData = null;
        if ((_loc4_ = param1.GetAllianceData()) != null) {
            this.m_InfoTextAlliance.htmlText = _loc4_.name;
            // (Inferno-only: as the name above: as text, cut short when long)
            if (GLOBAL.INFERNO_ONLY) {
                let an: string = String(_loc4_.name || "");
                for (let pass: int = 0; pass < 40; pass++) {
                    this.m_InfoTextAlliance.text = an;
                    if (this.m_InfoTextAlliance.textWidth + 6 <= this.m_InfoTextAlliance.width || an.length <= 3) {
                        break;
                    }
                    an = an.replace(/\u2026$/, "");
                    an = an.substr(0, an.length - 1) + "\u2026";
                }
            }
            this.m_TextDisplay.addChild(this.m_InfoTextAlliance);
            _loc11_ = "alliances/" + _loc4_.imageId + "_small.png";
            this.ioAllianceKey = as3.str(_loc11_);
            ImageCache.GetImageWithCallBack(as3.str(_loc11_), as3.bind(this, this.OnAllianceIconLoaded), true, 1);
            this.m_AllianceIcon.visible = true;
        }
        // (Inferno-only, loop 4: the level once, on the name's line: "Dreadnaut (50) / Wild Monster Yard (50)" said it twice)
        this.m_InfoTextCellType.htmlText = GLOBAL.INFERNO_ONLY && _loc3_ == _loc2_ ? param1.GetLocalisedCellTypeName() : param1.GetLocalisedCellTypeName() + " (" + _loc2_.toString() + ")";
        this.m_TextDisplay.addChild(this.m_InfoTextCellType);
        if (GLOBAL.INFERNO_ONLY && this.ioStatus) {
            let st: string = this.ioStatusLine(param1);
            if (st) {
                this.ioStatus.htmlText = st;
                this.m_TextDisplay.addChild(this.ioStatus);
            }
        }
        if (param1.isInRangeOfStronghold) {
            _loc12_ = 0;
            _loc13_ = 0;
            _loc14_ = 0;
            _loc15_ = param1.inRangeOfStrongholds.length >>> 0;
            _loc16_ = 0;
            while (_loc16_ < _loc15_) {
                _loc17_ = as3.vget(param1.inRangeOfStrongholds, _loc16_);
                _loc18_ = this.GetPercentageBuffFromStrongholdLevel(_loc17_.baseLevel >>> 0);
                if (_loc17_.isOwnedByPlayer) {
                    // (Inferno-only, 18 December, the user's: the best of the player's strongholds in range, not their sum)
                    _loc12_ = GLOBAL.INFERNO_ONLY ? Math.max(_loc12_, _loc18_) : _loc12_ + _loc18_;
                    if (param1.isOwnedByPlayer) {
                        _loc13_ += _loc18_;
                    }
                } else if (_loc17_.userID == param1.userID && _loc17_.wildMonsterTribeId == param1.wildMonsterTribeId) {
                    _loc14_ += _loc18_;
                }
                _loc16_++;
            }
            // (Inferno-only, 18 December, the user's: strongholds give no towers' bonus now; and your monsters' bonus only
            // where it is had: not on your own places or your alliance's, not on a player's home (as the lights, #184))
            if (GLOBAL.INFERNO_ONLY) {
                _loc13_ = 0;
                if (param1.isOwnedByPlayer || param1.cellType == EnumYardType.PLAYER || param1.relationship == EnumBaseRelationship.k_RELATIONSHIP_SELF || param1.relationship == EnumBaseRelationship.k_RELATIONSHIP_ALLY) {
                    _loc12_ = 0;
                }
            }
            if (GLOBAL.INFERNO_ONLY) {
                this.ioSpeedPct = _loc12_;
            }
            if (_loc12_ > 0 && _loc13_ > 0 && _loc12_ == _loc13_) {
                this.m_InfoTextBuff1.htmlText = KEYS.Get("mr3_shbuff_towermonster", { "v1": _loc12_ });
                this.m_TextDisplay.addChild(this.m_InfoTextBuff1);
            } else if (_loc12_ > 0) {
                // (Inferno-only, 18 December, the user's: the strongholds' bonus is the monsters' speed)
                this.m_InfoTextBuff1.htmlText = KEYS.Get(GLOBAL.INFERNO_ONLY ? "io_mr3_shbuff_speed" : "mr3_shbuff_monster", { "v1": _loc12_ });
                this.m_TextDisplay.addChild(this.m_InfoTextBuff1);
            } else if (_loc13_ > 0) {
                this.m_InfoTextBuff1.htmlText = KEYS.Get("mr3_shbuff_tower", { "v1": _loc13_ });
                this.m_TextDisplay.addChild(this.m_InfoTextBuff1);
            }
            // (Inferno-only, 16 December, the critics': a tribe's place near the tribe's stronghold said its towers did more
            // damage, but the server only gives strongholds' bonuses to players (baseLoad): not said here)
            if (_loc14_ > 0 && !GLOBAL.INFERNO_ONLY) {
                this.m_InfoTextBuff2.htmlText = KEYS.Get("mr3_shbuff_tower", { "v1": _loc14_ });
                this.m_TextDisplay.addChild(this.m_InfoTextBuff2);
            }
        }
        // (Inferno-only, 16 December, loop 3, the critics': what a place is worth, and when it's yours: a resource place's
        // yield an hour, and "Yours at 90%" for a place that is taken over (the server's rules: ioheader's io_rules))
        if (GLOBAL.INFERNO_ONLY) {
            let yl: string = this.ioYieldLine(param1);
            this.ioExtraLines = 0;
            if (yl) {
                this.m_InfoTextBuff2.multiline = true;
                // (as tall as its lines: a place's yield, defense and "Yours at" are 3)
                this.m_InfoTextBuff2.height = Math.max(32, 14 * yl.split("<br>").length + 4);
                this.m_InfoTextBuff2.htmlText = yl;
                this.m_TextDisplay.addChild(this.m_InfoTextBuff2);
                this.ioExtraLines = yl.split("<br>").length - 1;
            }
        }
        // (Inferno-only, admintester's #127: Look, Attack, Bookmark, Share; a player's Message and Invite after them)
        let ioLater: any[] = [];
        if (param1.isOwnedByPlayer) {
            this.m_ButtonDisplay.addChild(this.m_EnterOwnedCellButton);
            // (19 December, the pre-launch list's #47: one's own home: Relocate (its wait in the tip); one's own place:
            // Abandon, let go to the wild)
            if (GLOBAL.INFERNO_ONLY) {
                let io: MapRoom3CellMouseoverButton = this.ioOwnButton(param1);
                if (io) {
                    ioLater.push(io);
                }
            }
        } else if (GLOBAL.INFERNO_ONLY) {
            this.m_ButtonDisplay.addChild(this.ioViewButton);
            // (18 December, admintester's #183: a destroyed yard has nothing to attack until it comes back)
            if (!param1.isDestroyed) {
                this.m_ButtonDisplay.addChild(this.m_ScoutAttackButton);
            }
            if (param1.isOwnedByWildMonster == false) {
                ioLater.push(this.m_SendMessageButton);
                if (ALLIANCES._myAlliance != null && param1.allianceID != ALLIANCES._allianceID) {
                    ioLater.push(this.m_InviteToAllianceButton);
                }
            }
        } else {
            this.m_ButtonDisplay.addChild(this.m_ScoutAttackButton);
            if (param1.isOwnedByWildMonster == false) {
                this.m_ButtonDisplay.addChild(this.m_SendMessageButton);
                if (ALLIANCES._myAlliance != null && param1.allianceID != ALLIANCES._allianceID) {
                    this.m_ButtonDisplay.addChild(this.m_InviteToAllianceButton);
                }
                // (Inferno-only: there are no truces)
                if (param1.hasTruce == false && !GLOBAL.INFERNO_ONLY) {
                    this.m_ButtonDisplay.addChild(this.m_RequestTruceButton);
                }
            }
        }
        if (BookmarksManager.instance.IsBookmarked(this.m_SelectedCell)) {
            this.m_ButtonDisplay.addChild(this.m_RemoveBookmarkButton);
        } else {
            this.m_ButtonDisplay.addChild(this.m_AddBookmarkButton);
        }
        // (Inferno-only, the user's #43: Share, the place in chat as Map Room 2's are: IoMapShare, a [map:x,y:m3...] token)
        // (17 December, admintester's #126: "change the share button to match the style of the other two buttons with an
        // icon")
        if (GLOBAL.INFERNO_ONLY) {
            if (!this.ioShareButton) {
                this.ioShareButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_BUTTON_SHARE), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_BUTTON_SHARE_ROLLOVER), "io_mr3_tip_share");
                this.ioShareButton.name = "ioMr3Share";
                this.ioShareButton.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
                    e.stopPropagation();
                    let c: MapRoom3Cell = this.m_SelectedCell;
                    if (!c || !this.stage) {
                        return;
                    }
                    let at: Point = this.localToGlobal(new Point(0, -this.height));
                    let host: any = MapRoom3.mapRoom3Window;
                    let local: Point = host.globalToLocal(at);
                    IoMapShare.ShowChooser(host, local.x, local.y, new Rectangle(GLOBAL.StageX, GLOBAL.StageY, GLOBAL.StageWidth, GLOBAL.StageHeight), c.cellX, c.cellY, true);
                });
            }
            this.m_ButtonDisplay.addChild(this.ioShareButton);
            for (let b of ioLater) {
                this.m_ButtonDisplay.addChild(b);
            }
        }
        this.m_TruceIcon.visible = this.m_SelectedCell.hasTruce;
        let _loc5_: int = 0;
        let _loc7_: uint = this.m_ButtonDisplay.numChildren >>> 0;
        let _loc8_: int = 0;
        while (_loc8_ < _loc7_) {
            (_loc6_ = this.m_ButtonDisplay.getChildAt(_loc8_)).x = _loc5_;
            _loc5_ = (_loc5_ + _loc6_.width) | 0;
            _loc8_++;
        }
        this.m_ButtonDisplay.x = -(this.m_ButtonDisplay.width * 0.5);
        this.m_ButtonDisplay.y = -this.m_ButtonDisplay.height;
        let _loc9_: uint = 0;
        let _loc10_: int = (_loc9_ = this.m_TextDisplay.numChildren >>> 0) <= 3 ? 6 : 0;
        _loc8_ = 0;
        while (_loc8_ < _loc9_) {
            (_loc6_ = this.m_TextDisplay.getChildAt(_loc8_)).y = _loc10_;
            _loc10_ += 12;
            _loc8_++;
        }
        if (GLOBAL.INFERNO_ONLY && this.ioPanel) {
            this.ioLayoutCard();
        }
    }

    /**
     * Inferno-only (19 December, the user's "25/50/75 it is"): what a place's towers get (%) from 0 to 3 of its defenders:
     * +25%, +75%, +150% (the server's DEFENDER_TOWER_BONUSES, config/MapRoom3Config.ts, which the attack really gets).
     */
    public static ioDefenseFor(defenders: int): int {
        let table: int[] = [0, 25, 75, 150];
        return table[Math.max(0, Math.min(3, defenders | 0))] | 0;
    }

    /** (#47) Relocate for one's own home, Abandon for one's own resource outpost, stronghold or defender; else null. */
    private ioOwnButton(c: MapRoom3Cell): MapRoom3CellMouseoverButton {
        if (c.cellType == EnumYardType.PLAYER) {
            if (!this.ioMoveButton) {
                this.ioMoveButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_BUTTON_MOVE), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_BUTTON_MOVE_ROLLOVER), "io_mr3_tip_move");
                this.ioMoveButton.name = "ioMr3Move";
                this.ioMoveButton.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
                    e.stopPropagation();
                    IoRelocate.Ask3(true);
                });
            }
            return this.ioMoveButton;
        }
        if (c.cellType == EnumYardType.RESOURCE || c.cellType == EnumYardType.STRONGHOLD || c.cellType == EnumYardType.FORTIFICATION) {
            if (!this.ioAbandonButton) {
                this.ioAbandonButton = new MapRoom3CellMouseoverButton(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_BUTTON_ABANDON), MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.IO_BUTTON_ABANDON_ROLLOVER), "io_mr3_tip_abandon");
                this.ioAbandonButton.name = "ioMr3Abandon";
                this.ioAbandonButton.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
                    e.stopPropagation();
                    let cell: MapRoom3Cell = this.m_SelectedCell;
                    if (cell && cell.isOwnedByPlayer) {
                        MapRoom3CellMouseover.ioAbandon(cell);
                    }
                });
            }
            return this.ioAbandonButton;
        }
        return null;
    }

    /** (#47) "Let go of this stronghold?" and, on Abandon, the server's ioabandon; the map then shows the wild place there. */
    public static ioAbandon(cell: MapRoom3Cell): void {
        let x: int = cell.cellX;
        let y: int = cell.cellY;
        let kind: string = cell.GetLocalisedCellTypeName();
        GLOBAL.ioDanger(KEYS.Get("io_mr3_abandon_ask", { "v1": kind, "v2": x + ", " + y }), KEYS.Get("io_mr3_abandon_verb"), (): void => {
            new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "ioabandon", [["x", String(x)], ["y", String(y)]], (r: any): void => {
                if (!r || r.error != 0) {
                    GLOBAL.Message(r && typeof r.error == "string" ? r.error : KEYS.Get("io_t3t_srv_conn"));
                    return;
                }
                GLOBAL.Message(KEYS.Get("io_mr3_abandon_done", { "v1": kind, "v2": x + ", " + y }));
                // (the overnight hunt: the open map asks for the place and its neighbours again, and the counters drop by
                // one; making the whole map again (as after a move) left the place drawn as still yours)
                try {
                    let held: any = GLOBAL._flags && GLOBAL._flags.io_mr3_held ? (typeof GLOBAL._flags.io_mr3_held == "string" ? JSON.parse(GLOBAL._flags.io_mr3_held) : GLOBAL._flags.io_mr3_held) : null;
                    let t: int = (r.type | 0) as int;
                    let key: string = t == EnumYardType.STRONGHOLD ? "s" : t == EnumYardType.RESOURCE ? "r" : "d";
                    if (held && Number(held[key]) > 0) {
                        held[key] = (Number(held[key]) | 0) - 1;
                        GLOBAL._flags.io_mr3_held = held;
                    }
                } catch (e) {
                }
                if (MapRoom3.mapRoom3Window && MapRoomManager.instance.isOpen && MapRoomManager.instance.ioInMr3) {
                    MapRoom3.mapRoom3Window.ioCloseCard();
                    MapRoom3.mapRoom3Window.ioReloadAround(x, y, 2);
                } else {
                    // (21 December: the map shut before the answer came (a yard opened, an attack begun): only its kept copy is
                    // put away; making the map again loaded the home yard over what the player was doing)
                    MapRoom3Data.ioCacheDrop();
                }
            }, (): void => {
                GLOBAL.Message(KEYS.Get("io_t3t_srv_conn"));
            });
        });
    }

    private GetPercentageBuffFromStrongholdLevel(param1: uint): int {
        switch (param1) {
            case 30:
                return 10;
            case 40:
                return 20;
            case 50:
                return 30;
            default:
                return 0;
        }
    }

    private OnProfilePictureIOErrorEvent(param1: IOErrorEvent): void {
    }

    private OnProfilePictureLoaded(param1: Event): void {
        if (GLOBAL.INFERNO_ONLY && !this.m_ProfilePicture) {
            return;
        }
        this.m_ProfilePicture.width = GLOBAL.INFERNO_ONLY && this.ioPortraitSize > 0 ? this.ioPortraitSize : MapRoom3CellMouseover.PORTRAIT_WIDTH;
        this.m_ProfilePicture.height = GLOBAL.INFERNO_ONLY && this.ioPortraitSize > 0 ? this.ioPortraitSize : MapRoom3CellMouseover.PORTRAIT_HEIGHT;
    }

    private ClearInfo(): void {
        if (GLOBAL.INFERNO_ONLY) {
            MapRoom3CellMouseoverButton.ioHideTip();
        }
        this.m_ButtonDisplay.visible = false;
        while (this.m_ButtonDisplay.numChildren > 0) {
            this.m_ButtonDisplay.removeChildAt(0);
        }
        while (this.m_TextDisplay.numChildren > 0) {
            this.m_TextDisplay.removeChildAt(0);
        }
        this.m_ProfilePicture.unload();
        this.m_ProfilePicture.visible = false;
        this.m_WildMonsterPortrait.bitmapData = null;
        this.m_WildMonsterPortrait.visible = false;
        this.m_DamageBarIcon.bitmapData = null;
        this.m_DamageBarIcon.visible = false;
        this.m_AllianceIcon.bitmapData = null;
        this.m_AllianceIcon.visible = false;
        this.m_TruceIcon.visible = false;
        this.m_InfoTextCellName.htmlText = "";
        this.m_InfoTextAlliance.htmlText = "";
        this.m_InfoTextCellType.htmlText = "";
        this.m_InfoTextBuff1.htmlText = "";
        this.m_InfoTextBuff2.htmlText = "";
        this.m_SelectedCell = null;
    }

    private OnWildMonsterPortraitLoaded(param1: string, param2: BitmapData): void {
        // (Inferno-only, 16 December: a picture that comes after the card was put away (the map closed: TypeError), or
        // after it moved on to another place (the wrong tribe's picture))
        if (GLOBAL.INFERNO_ONLY && (!this.m_WildMonsterPortrait || (this.ioPortraitKey && param1 && param1 != this.ioPortraitKey))) {
            return;
        }
        this.m_WildMonsterPortrait.bitmapData = param2;
        this.m_WildMonsterPortrait.width = GLOBAL.INFERNO_ONLY && this.ioPortraitSize > 0 ? this.ioPortraitSize : MapRoom3CellMouseover.PORTRAIT_WIDTH;
        this.m_WildMonsterPortrait.height = GLOBAL.INFERNO_ONLY && this.ioPortraitSize > 0 ? this.ioPortraitSize : MapRoom3CellMouseover.PORTRAIT_HEIGHT;
        if (GLOBAL.INFERNO_ONLY) {
            this.m_WildMonsterPortrait.smoothing = true;
        }
    }

    private OnAllianceIconLoaded(param1: string, param2: BitmapData): void {
        if (GLOBAL.INFERNO_ONLY && (!this.m_AllianceIcon || (this.ioAllianceKey && param1 && param1 != this.ioAllianceKey))) {
            return;
        }
        this.m_AllianceIcon.bitmapData = param2;
        let ioS: number = GLOBAL.INFERNO_ONLY && this.ioPortraitSize > 0 ? this.ioPortraitSize : MapRoom3CellMouseover.PORTRAIT_WIDTH;
        this.m_AllianceIcon.x = ioS - this.m_AllianceIcon.width + MapRoom3CellMouseover.ALLIANCE_ICON_OFFSET_X;
        this.m_AllianceIcon.y = ioS - this.m_AllianceIcon.height + MapRoom3CellMouseover.ALLIANCE_ICON_OFFSET_Y;
    }

    private OnScoutAttackClicked(param1: MouseEvent): void {
        // (Inferno-only, admintester's #127: the crosshair attacks: the yard's own Attack, from the map: UI_VISITOR)
        if (GLOBAL.INFERNO_ONLY && this.m_SelectedCell != null) {
            UI_VISITOR.ioAttackMr3Cell(this.m_SelectedCell);
            return;
        }
        if (this.m_SelectedCell != null) {
            this.m_SelectedCell.LoadForAttack();
        }
    }

    private OnEnterOwnedCellClicked(param1: MouseEvent): void {
        if (this.m_SelectedCell != null) {
            this.m_SelectedCell.LoadForBuild();
        }
    }

    private OnAddBookmarkClicked(param1: MouseEvent): void {
        if (this.m_SelectedCell == null) {
            return;
        }
        BookmarksManager.instance.AddBookmark(this.m_SelectedCell);
        // (Inferno-only, 16 December: with the 50 bookmarks full nothing is added (a message says so): the star stays)
        if (GLOBAL.INFERNO_ONLY && !BookmarksManager.instance.IsBookmarked(this.m_SelectedCell)) {
            param1.stopImmediatePropagation();
            param1.stopPropagation();
            return;
        }
        // (Inferno-only, 19 December, the pre-launch list's #33: named as it is added, as Map Room 2's (its own name offered))
        if (GLOBAL.INFERNO_ONLY) {
            let added: Bookmark = BookmarksManager.instance.FindBookmark(this.m_SelectedCell, BookmarksManager.TYPE_CUSTOM);
            if (added) {
                IoMr3Bookmarks.Name(added);
            }
        }
        let _loc2_: int = this.m_ButtonDisplay.getChildIndex(this.m_AddBookmarkButton);
        this.m_ButtonDisplay.addChildAt(this.m_RemoveBookmarkButton, _loc2_);
        this.m_RemoveBookmarkButton.x = this.m_AddBookmarkButton.x;
        this.m_RemoveBookmarkButton.y = this.m_AddBookmarkButton.y;
        this.m_ButtonDisplay.removeChild(this.m_AddBookmarkButton);
        param1.stopImmediatePropagation();
        param1.stopPropagation();
    }

    private OnRemoveBookmarkClicked(param1: MouseEvent): void {
        if (this.m_SelectedCell == null) {
            return;
        }
        BookmarksManager.instance.RemoveBookmark(this.m_SelectedCell);
        let _loc2_: int = this.m_ButtonDisplay.getChildIndex(this.m_RemoveBookmarkButton);
        this.m_ButtonDisplay.addChildAt(this.m_AddBookmarkButton, _loc2_);
        this.m_AddBookmarkButton.x = this.m_RemoveBookmarkButton.x;
        this.m_AddBookmarkButton.y = this.m_RemoveBookmarkButton.y;
        this.m_ButtonDisplay.removeChild(this.m_RemoveBookmarkButton);
        param1.stopImmediatePropagation();
        param1.stopPropagation();
    }

    private OnInviteToAllianceClicked(param1: MouseEvent): void {
        if (this.m_SelectedCell != null) {
            ALLIANCES.AllianceInvite(this.m_SelectedCell.userID);
        }
    }

    private OnSendMessageClicked(param1: MouseEvent): void {
        if (this.m_SelectedCell != null) {
            this.ShowMailboxMessage("message");
        }
    }

    private OnRequestTruceClicked(param1: MouseEvent): void {
        let _loc2_: string = null;
        let _loc3_: string = null;
        if (this.m_SelectedCell != null) {
            _loc2_ = KEYS.Get("mr3_trucerequest", { "v1": this.m_SelectedCell.name });
            _loc3_ = KEYS.Get("map_trucemessage");
            this.ShowMailboxMessage("trucerequest", _loc2_, _loc3_);
        }
    }

    private ShowMailboxMessage(param1: string, param2: string = "", param3: string = ""): void {
        if (this.m_MailboxMessage != null) {
            if (this.m_MailboxMessage.parent != null) {
                this.m_MailboxMessage.parent.removeChild(this.m_MailboxMessage);
            }
            this.m_MailboxMessage = null;
        }
        let _loc4_: any = { "first_name": this.m_SelectedCell.name, "last_name": "", "pic_square": this.m_SelectedCell.picSquare };
        let _loc5_: Contact = new Contact(as3.str(this.m_SelectedCell.userID.toString()), _loc4_);
        this.m_MailboxMessage = new Message();
        this.m_MailboxMessage.picker.preloadSelection(_loc5_);
        this.m_MailboxMessage.requestType = param1;
        this.m_MailboxMessage.subject_txt.htmlText = param2;
        this.m_MailboxMessage.body_txt.htmlText = param3;
        GLOBAL.BlockerAdd();
        GLOBAL._layerWindows.addChild(this.m_MailboxMessage);
    }
}
