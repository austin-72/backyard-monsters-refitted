import * as as3 from "as3";
import { Vector, int, uint } from "as3";
import { Bitmap, BitmapData, DisplayObject, Shape, Sprite, StageDisplayState } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { TextField, TextFieldAutoSize, TextFormat, TextFormatAlign } from "flash/text";
import { getTimer } from "flash/utils";
import { Matrix, Point, Rectangle } from "flash/geom";
import { IoMr3Bookmarks, IoMr3Help, IoQuests, BASE, Bookmark, BookmarkDisplay, BookmarksDisplayList, BookmarksExpandableFrame, BookmarksManager, BookmarksPopup, Chat, EnumYardType, GLOBAL, KEYS, MapRoom3, MapRoom3AssetCache, MapRoom3Cell, MapRoom3ResourcesDisplay, MapRoom3Window, IoMr3Minimap, IoMr3Find, IoMr3Targets, Maproom3JumpPopup, POPUPS, ScaleBitmap, StoneButton, UI_BOTTOM, UI2, UI_TOP, UI_TOP_CLIP, bubblepopup5 , URLLoaderApi, PLEASEWAIT, MapRoomManager, IoMr3Filters } from "@game";

export class MapRoom3WindowHUD extends Sprite {
    /** Inferno-only (#195): the top bar's art, for the counters when there is no yard's top bar to copy. */
    private static ioTopArt: any = null;

    static {
        as3.fields(this, { ioHelpBtn: null, ioHeldBars: null, ioHeldList: null, ioHeldIdx: null, ioHeldAt: -100000, ioHeldAsking: false, ioStacked: false, ioFilters: null, ioDockWas: true, ioTargetsBtn: null, ioTargets: null, ioFindBtn: null, ioFind: null, ioBackBtn: null, ioMinimap: null, ioMoveButton: null, ioFrames: 0, ioMoveAt: -100000, ioJumpAt: -100000, ioJump: null, m_ResourcesDisplay: null, m_OptionButtonsBar: null, m_ZoomOutButton: null, m_ZoomInButton: null, m_FullscreenButton: null, m_OptionButtonToolTip: null, m_LeftMenuButtonsBar: null, m_LeftMenuButtonsContainerBackground: null, m_BookmarksButton: null, m_JumpButton: null, m_CoordinatesPanel: null, m_CoordinatesBackground: null, m_CoordinatesLabel: null, m_RightMenuButtonsBar: null, m_RightMenuButtonsContainerBackground: null, m_FindBaseButton: null, m_EnterBaseButton: null, m_BookmarksBar: null, m_ResourceBookmarksBar: null, m_ResourceBookmarksDisplayList: null, m_StrongholdBookmarksBar: null, m_StrongholdBookmarksDisplayList: null, m_BookmarksPopup: null });
    }

    private static readonly MENU_BUTTONS_BAR_MARGIN_WIDTH: uint = 10;

    private static readonly MENU_BUTTONS_BAR_BUTTON_SPACING: uint = 10;

    private static readonly OPTION_BUTTONS_BAR_PADDING_RIGHT: uint = 10;

    private static readonly OPTION_BUTTONS_BAR_PADDING_TOP: uint = 10;

    private static readonly OPTION_BUTTONS_BAR_BUTTON_SPACING: uint = 5;

    private static readonly BOOKMARKS_BAR_SPACING: uint = 10;

    private static readonly MAX_BOOKMARKS_DISPLAY_LIST_LENGTH: uint = 3;

    private static readonly REOURCE_BAR_WIDTH: uint = 90;

    private static readonly ZOOM_TIME: number = 1;
    private m_ResourcesDisplay: MapRoom3ResourcesDisplay;
    private m_OptionButtonsBar: Sprite;
    private m_ZoomOutButton: Sprite;
    /** Inferno-only (17 December): the map's filters' button and panel. */
    public ioFilters: IoMr3Filters;
    /** Inferno-only (#20): the help's "?". */
    public ioHelpBtn: Sprite;
    private m_ZoomInButton: Sprite;
    private m_FullscreenButton: Sprite;
    private m_OptionButtonToolTip: bubblepopup5;
    private m_LeftMenuButtonsBar: Sprite;
    private m_LeftMenuButtonsContainerBackground: ScaleBitmap;
    private m_BookmarksButton: StoneButton;
    private m_JumpButton: StoneButton;
    private m_CoordinatesPanel: Sprite;
    private m_CoordinatesBackground: Bitmap;
    private m_CoordinatesLabel: TextField;
    private m_RightMenuButtonsBar: Sprite;
    private m_RightMenuButtonsContainerBackground: ScaleBitmap;
    private m_FindBaseButton: StoneButton;
    private m_EnterBaseButton: StoneButton;
    private m_BookmarksBar: Sprite;
    private m_ResourceBookmarksBar: BookmarksExpandableFrame;
    private m_ResourceBookmarksDisplayList: BookmarksDisplayList;
    private m_StrongholdBookmarksBar: BookmarksExpandableFrame;
    private m_StrongholdBookmarksDisplayList: BookmarksDisplayList;
    private m_BookmarksPopup: BookmarksPopup;

    public $ctor(): void {
        let _loc1_: BitmapData = null;
        let _loc3_: int = 0;
        let _loc4_: int = 0;
        let _loc5_: int = 0;
        let _loc6_: int = 0;
        let _loc7_: Vector<Bookmark> = null;
        let _loc9_: Vector<Bookmark> = null;
        this.m_BookmarksPopup = new BookmarksPopup();
        super.$ctor();
        this.m_ResourcesDisplay = new MapRoom3ResourcesDisplay();
        this.m_ResourcesDisplay.mouseEnabled = false;
        this.m_ResourcesDisplay.mouseChildren = false;
        this.m_ResourcesDisplay.gotoAndStop(BASE.isInfernoMainYardOrOutpost ? 2 : 1);
        this.addChild(this.m_ResourcesDisplay);
        this.m_OptionButtonsBar = new Sprite();
        this.m_OptionButtonsBar.buttonMode = true;
        this.addChild(this.m_OptionButtonsBar);
        this.m_ZoomOutButton = new Sprite();
        this.m_ZoomOutButton.addChild(new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.HUD_BUTTON_ZOOM_OUT)));
        this.m_ZoomOutButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnZoomOutButtonClicked), false, 0, true);
        this.m_ZoomOutButton.addEventListener(MouseEvent.MOUSE_OVER, as3.bind(this, this.OnZoomOutButtonMouseOver), false, 0, true);
        this.m_ZoomOutButton.addEventListener(MouseEvent.MOUSE_OUT, as3.bind(this, this.OnZoomOutButtonMouseOut), false, 0, true);
        this.m_OptionButtonsBar.addChild(this.m_ZoomOutButton);
        this.m_ZoomInButton = new Sprite();
        this.m_ZoomInButton.addChild(new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.HUD_BUTTON_ZOOM_IN)));
        this.m_ZoomInButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnZoomInButtonClicked), false, 0, true);
        this.m_ZoomInButton.addEventListener(MouseEvent.MOUSE_OVER, as3.bind(this, this.OnZoomInButtonMouseOver), false, 0, true);
        this.m_ZoomInButton.addEventListener(MouseEvent.MOUSE_OUT, as3.bind(this, this.OnZoomInButtonMouseOut), false, 0, true);
        this.m_ZoomInButton.visible = false;
        this.m_OptionButtonsBar.addChild(this.m_ZoomInButton);
        this.m_FullscreenButton = new Sprite();
        this.m_FullscreenButton.addChild(new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.HUD_BUTTON_FULL_SCREEN)));
        this.m_FullscreenButton.x = this.m_ZoomInButton.width + MapRoom3WindowHUD.OPTION_BUTTONS_BAR_BUTTON_SPACING;
        this.m_FullscreenButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnFullscreenButtonClicked), false, 0, true);
        this.m_FullscreenButton.addEventListener(MouseEvent.MOUSE_OVER, as3.bind(this, this.OnFullscreenButtonMouseOver), false, 0, true);
        this.m_FullscreenButton.addEventListener(MouseEvent.MOUSE_OUT, as3.bind(this, this.OnFullscreenButtonMouseOut), false, 0, true);
        this.m_OptionButtonsBar.addChild(this.m_FullscreenButton);
        this.m_OptionButtonToolTip = new bubblepopup5();
        this.m_OptionButtonToolTip.visible = false;
        this.m_OptionButtonToolTip.mouseEnabled = false;
        this.m_OptionButtonToolTip.mouseChildren = false;
        this.m_OptionButtonToolTip.mcText.autoSize = TextFieldAutoSize.LEFT;
        this.addChild(this.m_OptionButtonToolTip);
        _loc1_ = MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.HUD_BUTTONS_BAR_BACKGROUND);
        this.m_LeftMenuButtonsBar = new Sprite();
        this.addChild(this.m_LeftMenuButtonsBar);
        this.m_LeftMenuButtonsContainerBackground = new ScaleBitmap(_loc1_);
        this.m_LeftMenuButtonsBar.addChild(this.m_LeftMenuButtonsContainerBackground);
        this.m_BookmarksButton = new StoneButton();
        this.m_BookmarksButton.SetupKey("mr3_bookmarks_button", 12);
        this.m_BookmarksButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnBookmarksButtonClicked));
        this.m_LeftMenuButtonsBar.addChild(this.m_BookmarksButton);
        this.m_JumpButton = new StoneButton();
        this.m_JumpButton.SetupKey("btn_jump", 12);
        this.m_JumpButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnJumpButtonClicked));
        if (GLOBAL.INFERNO_ONLY) {
            this.ioBackBtn = new StoneButton();
            this.ioBackBtn.SetupKey("io_mr3_back", 12);
            this.ioBackBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.ioBackClicked));
            this.ioFindBtn = new StoneButton();
            this.ioFindBtn.SetupKey("io_mr3_find", 12);
            this.ioFindBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.ioFindClicked));
            this.ioTargetsBtn = new StoneButton();
            this.ioTargetsBtn.SetupKey("io_map3_targets", 12);
            this.ioTargetsBtn.addEventListener(MouseEvent.CLICK, as3.bind(this, this.ioTargetsClicked));
        }
        this.m_LeftMenuButtonsBar.addChild(this.m_JumpButton);
        this.m_CoordinatesPanel = new Sprite();
        this.m_LeftMenuButtonsBar.addChild(this.m_CoordinatesPanel);
        this.m_CoordinatesBackground = new Bitmap(MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.HUD_COORDINATES_BACKGROUND));
        this.m_CoordinatesPanel.addChild(this.m_CoordinatesBackground);
        let _loc2_: TextFormat = new TextFormat();
        _loc2_.color = 16777215;
        _loc2_.font = "Verdana";
        _loc2_.size = 12;
        _loc2_.align = TextFormatAlign.CENTER;
        this.m_CoordinatesLabel = new TextField();
        this.m_CoordinatesLabel.defaultTextFormat = _loc2_;
        this.m_CoordinatesLabel.selectable = false;
        this.m_CoordinatesLabel.y = 10;
        this.m_CoordinatesLabel.width = this.m_CoordinatesBackground.width;
        this.m_CoordinatesLabel.height = this.m_CoordinatesBackground.height;
        this.m_CoordinatesPanel.addChild(this.m_CoordinatesLabel);
        this.m_RightMenuButtonsBar = new Sprite();
        this.addChild(this.m_RightMenuButtonsBar);
        this.m_RightMenuButtonsContainerBackground = new ScaleBitmap(_loc1_);
        this.m_RightMenuButtonsBar.addChild(this.m_RightMenuButtonsContainerBackground);
        this.m_FindBaseButton = new StoneButton();
        this.m_FindBaseButton.SetupKey("mr3_find_base", 12);
        this.m_FindBaseButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnFindBaseButtonClicked));
        this.m_RightMenuButtonsBar.addChild(this.m_FindBaseButton);
        this.m_EnterBaseButton = new StoneButton();
        this.m_EnterBaseButton.SetupKey("mr3_exit_to_base", 12);
        this.m_EnterBaseButton.addEventListener(MouseEvent.CLICK, as3.bind(this, this.OnEnterBaseButtonClicked));
        this.m_RightMenuButtonsBar.addChild(this.m_EnterBaseButton);
        // (Inferno-only, 15 December: Move Home, between them: the player's Map Room 3 home moves somewhere free, once a
        // day; their yard stays where it is: services/maproom/v3/ioMr3.ts)
        // (17 December, admintester's #141 and #142: not on the bar any more: the Map Room's own Relocate (MR3) does it, as
        // Relocate (MR2) does Map Room 2's: BUILDINGINFO)
        if (GLOBAL.INFERNO_ONLY) {
            // (and the resources at the top kept up: their parts may load after this is made)
            this.addEventListener(Event.ENTER_FRAME, as3.bind(this, this.ioTick));
        }
        _loc3_ = (this.m_LeftMenuButtonsContainerBackground.height * 0.5) | 0;
        _loc4_ = (this.m_BookmarksButton.getButtonHeight() * 0.5) | 0;
        _loc5_ = (_loc3_ - _loc4_) | 0;
        _loc6_ = MapRoom3WindowHUD.MENU_BUTTONS_BAR_MARGIN_WIDTH | 0;
        // (Inferno-only, 16 December, the user's: "organize the UI better": the left bar is for getting around (Jump,
        // Back, Find, Targets, Bookmarks, where you are); the right one for your yard (Find My Yard, Move Home, Enter))
        if (!GLOBAL.INFERNO_ONLY) {
            this.m_BookmarksButton.x = _loc6_;
            this.m_BookmarksButton.y = _loc5_;
            _loc6_ = (_loc6_ + (this.m_BookmarksButton.getButtonWidth() + MapRoom3WindowHUD.MENU_BUTTONS_BAR_BUTTON_SPACING)) | 0;
        }
        if (GLOBAL.INFERNO_ONLY) {
            // (17 December, admintester's #143: "Change order of this bar to be: Jump / Find / Bookmarks / Targets / Back")
            for (let btn of [this.m_JumpButton, this.ioFindBtn, this.m_BookmarksButton, this.ioTargetsBtn, this.ioBackBtn]) {
                if (!btn) {
                    continue;
                }
                this.m_LeftMenuButtonsBar.addChild(btn);
                btn.x = _loc6_;
                btn.y = _loc5_;
                _loc6_ = (_loc6_ + (btn.getButtonWidth() + MapRoom3WindowHUD.MENU_BUTTONS_BAR_BUTTON_SPACING)) | 0;
            }
            if (this.ioBackBtn) {
                this.ioBackButton();
            }
            this.ioTips();
        } else {
            this.m_JumpButton.x = _loc6_;
            this.m_JumpButton.y = _loc5_;
            _loc6_ = (_loc6_ + (this.m_JumpButton.getButtonWidth() + MapRoom3WindowHUD.MENU_BUTTONS_BAR_BUTTON_SPACING)) | 0;
        }
        // (Inferno-only, 17 December, admintester's #136: "move the coordinates to the bar under on the left side of all
        // the buttons": where you are, first in the yard's row)
        if (!GLOBAL.INFERNO_ONLY) {
            this.m_CoordinatesPanel.x = _loc6_;
            this.m_CoordinatesPanel.y = _loc5_;
            _loc6_ = (_loc6_ + (this.m_CoordinatesPanel.width + MapRoom3WindowHUD.MENU_BUTTONS_BAR_MARGIN_WIDTH)) | 0;
        } else {
            _loc6_ = (_loc6_ - MapRoom3WindowHUD.MENU_BUTTONS_BAR_BUTTON_SPACING + MapRoom3WindowHUD.MENU_BUTTONS_BAR_MARGIN_WIDTH) | 0;
        }
        this.m_LeftMenuButtonsContainerBackground.width = _loc6_;
        _loc6_ = MapRoom3WindowHUD.MENU_BUTTONS_BAR_MARGIN_WIDTH | 0;
        this.m_FindBaseButton.x = _loc6_;
        this.m_FindBaseButton.y = _loc5_;
        _loc6_ = (_loc6_ + (this.m_FindBaseButton.getButtonWidth() + MapRoom3WindowHUD.MENU_BUTTONS_BAR_BUTTON_SPACING)) | 0;
        // (17 December, late, admintester's #162: "move the coordinates to be between find my yard and enter my yard")
        if (GLOBAL.INFERNO_ONLY) {
            this.m_RightMenuButtonsBar.addChild(this.m_CoordinatesPanel);
            this.m_CoordinatesPanel.x = _loc6_;
            this.m_CoordinatesPanel.y = _loc5_;
            _loc6_ = (_loc6_ + (this.m_CoordinatesPanel.width + MapRoom3WindowHUD.MENU_BUTTONS_BAR_BUTTON_SPACING)) | 0;
        }
        if (this.ioMoveButton) {
            this.ioMoveButton.x = _loc6_;
            this.ioMoveButton.y = _loc5_;
            _loc6_ = (_loc6_ + (this.ioMoveButton.getButtonWidth() + MapRoom3WindowHUD.MENU_BUTTONS_BAR_BUTTON_SPACING)) | 0;
        }
        this.m_EnterBaseButton.x = _loc6_;
        this.m_EnterBaseButton.y = _loc5_;
        _loc6_ = (_loc6_ + (this.m_EnterBaseButton.getButtonWidth() + MapRoom3WindowHUD.MENU_BUTTONS_BAR_MARGIN_WIDTH)) | 0;
        this.m_RightMenuButtonsContainerBackground.width = _loc6_;
        // (Inferno-only, 17 December, admintester's #135: "move this entire bar to the bottom right and combine with what
        // is already there and reorganize it to make the most sense and be the easiest to use": one panel in the corner,
        // two rows as wide as each other: getting around on top (Jump, Back, Find, Targets, Bookmarks, where you are),
        // your yard under it (Find My Yard, Move Home, Enter My Yard), each row centred)
        if (GLOBAL.INFERNO_ONLY) {
            let lw: number = this.m_LeftMenuButtonsContainerBackground.width;
            let rw: number = this.m_RightMenuButtonsContainerBackground.width;
            let w: number = Math.max(lw, rw);
            let centre = (bar: Sprite, bg: any, was: number): void => {
                let dx: number = Math.round((w - was) * 0.5);
                for (let i: int = 0; i < bar.numChildren; i++) {
                    let c: any = bar.getChildAt(i);
                    if (c != bg) {
                        c.x += dx;
                    }
                }
                bg.width = w;
            };
            centre(this.m_LeftMenuButtonsBar, this.m_LeftMenuButtonsContainerBackground, lw);
            centre(this.m_RightMenuButtonsBar, this.m_RightMenuButtonsContainerBackground, rw);
            this.m_LeftMenuButtonsBar.name = "ioMr3NavBar";
            this.m_RightMenuButtonsBar.name = "ioMr3YardBar";
        }
        this.m_BookmarksBar = new Sprite();
        this.addChild(this.m_BookmarksBar);
        _loc7_ = BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_PLAYER_RESOURCES);
        let _loc8_: string = KEYS.Get("mr3_resource_bookmarks_header", { "v1": _loc7_.length });
        this.m_ResourceBookmarksDisplayList = new BookmarksDisplayList(_loc7_, as3.bind(this, this.CreateNewResourceBookmarkDisplay), MapRoom3WindowHUD.MAX_BOOKMARKS_DISPLAY_LIST_LENGTH);
        this.m_ResourceBookmarksBar = new BookmarksExpandableFrame(this.m_ResourceBookmarksDisplayList, _loc8_, this.m_ResourceBookmarksDisplayList.maxDisplayListHeight | 0);
        this.m_ResourceBookmarksBar.frameHeader.addEventListener(MouseEvent.CLICK, as3.bind(this.m_ResourceBookmarksDisplayList, this.m_ResourceBookmarksDisplayList.NavigateToNextBookmark), false, 0, true);
        this.m_BookmarksBar.addChild(this.m_ResourceBookmarksBar);
        _loc9_ = BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_PLAYER_STRONGHOLDS);
        let _loc10_: string = KEYS.Get("mr3_stronghold_bookmarks_header", { "v1": _loc9_.length });
        this.m_StrongholdBookmarksDisplayList = new BookmarksDisplayList(_loc9_, as3.bind(this, this.CreateNewStrongholdBookmarkDisplay), MapRoom3WindowHUD.MAX_BOOKMARKS_DISPLAY_LIST_LENGTH);
        this.m_StrongholdBookmarksBar = new BookmarksExpandableFrame(this.m_StrongholdBookmarksDisplayList, _loc10_, this.m_StrongholdBookmarksDisplayList.maxDisplayListHeight | 0);
        this.m_StrongholdBookmarksBar.frameHeader.addEventListener(MouseEvent.CLICK, as3.bind(this.m_StrongholdBookmarksDisplayList, this.m_StrongholdBookmarksDisplayList.NavigateToNextBookmark), false, 0, true);
        this.m_StrongholdBookmarksBar.x = this.m_ResourceBookmarksBar.width + MapRoom3WindowHUD.BOOKMARKS_BAR_SPACING;
        this.m_BookmarksBar.addChild(this.m_StrongholdBookmarksBar);
        if (GLOBAL.INFERNO_ONLY) {
            // (the quest dock's state before the map opened, put back when it closes: Clear)
            this.ioDockWas = UI_BOTTOM._missions ? UI_BOTTOM._missions.visible : true;
            this.ioMinimap = new IoMr3Minimap(GLOBAL._SCREEN && GLOBAL._SCREEN.width >= 1100 ? 180 : 150);
            this.addChild(this.ioMinimap);
            // (17 December, the user's "Add a filters button to the top where the - + and full screen button are, it should
            // work like the filters button in MR2": IoMr3Filters, left of the zoom and full screen buttons)
            this.ioFilters = new IoMr3Filters();
            this.addChild(this.ioFilters);
            // (19 December, the pre-launch list's #20: "?", the help's pages, left of the filters)
            this.ioHelpBtn = IoMr3Help.button(IoMr3Filters.size);
            this.addChild(this.ioHelpBtn);
            this.ioHelpBtn.addEventListener(MouseEvent.ROLL_OVER, (e: MouseEvent): void => {
                this.ioShowTip(this.ioHelpBtn, KEYS.Get("io_mr3_tip_help"));
            });
            this.ioHelpBtn.addEventListener(MouseEvent.ROLL_OUT, (e: MouseEvent): void => {
                this.HideOptionButtonToolTip();
            });
            // (18 December, admintester's #180: "Make the layout on the top left here similar to the UI in the yard where it
            // shows the resources on top of each other and under it should be the strongholds and resource outposts. Remove
            // the Resource outposts and stronghold tab at the top middle of the screen": the resources one under another
            // (ioStackResources), the yard's two counters under them (UI_TOP.ioMr3HeldBar), the tabs gone. What the tabs
            // did stays: a click on a counter goes to the next one (as a tab's header did), its >> lists them all with
            // where they are (as a tab's list did; the yard's list, with Map and Look, from the server: all of them, not
            // only those whose cells had loaded))
            this.m_BookmarksBar.visible = false;
            let top: any = UI2._top;
            let box: any = top && top.mc ? top.mc.mcOutposts : null;
            // (18 December, 72's #195, "after opening from an outpost I can no longer see the stronghold and resource
            // outpost bars": opened while looking at a yard (a Map Room 3 place, VIEW) there is no yard's top bar to copy the
            // counter from: the top bar's own art, a copy kept for it)
            if (!box) {
                try {
                    if (!MapRoom3WindowHUD.ioTopArt) {
                        MapRoom3WindowHUD.ioTopArt = new UI_TOP_CLIP();
                        MapRoom3WindowHUD.ioTopArt.gotoAndStop("build");
                    }
                    let art: any = MapRoom3WindowHUD.ioTopArt;
                    box = art.mc ? art.mc.mcOutposts : art.mcOutposts;
                } catch (e) {
                    box = null;
                }
            }
            if (box) {
                let make = (kind: string, pic: string): Sprite => UI_TOP.prototype.ioMr3HeldBar.call(top || {}, box, kind, pic, true);
                this.ioHeldBars = [make("s", "worldmap/inferno/icons/guard_tower.png"), make("r", "worldmap/inferno/icons/resource_cell.png")];
                this.ioHeldBars[0].name = "ioMr3HudStrongholds";
                this.ioHeldBars[1].name = "ioMr3HudResources";
                for (let b of this.ioHeldBars) {
                    this.addChild(b);
                }
                this.ioHeldCounts();
            }
        }
        this.UpdateResourcesDisplay();
        this.PositionHUDElements();
    }

    /** Inferno-only: Back dimmed while there is nowhere to go back to. */
    public ioBackButton(): void {
        if (this.ioBackBtn) {
            this.ioBackBtn.alpha = MapRoom3Window.ioBack.length ? 1 : 0.5;
        }
    }

    private ioTargetsClicked(param1: MouseEvent): void {
        if (this.ioTargets && this.ioTargets.open) {
            this.ioCloseFind();
            return;
        }
        this.ioCloseFind();
        this.ioTargets = new IoMr3Targets();
        this.addChild(this.ioTargets);
        this.ioPlaceFind();
    }

    /** Inferno-only: Targets opened or put away (T), Jump (J), Bookmarks (B). */
    public ioToggleTargets(): void {
        this.ioTargetsClicked(null);
    }

    public ioOpenJump(): void {
        this.OnJumpButtonClicked(null);
    }

    public ioOpenBookmarks(): void {
        this.OnBookmarksButtonClicked(null);
    }

    /** Inferno-only: Find opened or put away (the F key). */
    public ioToggleFind(): void {
        this.ioFindClicked(null);
    }

    private ioFindClicked(param1: MouseEvent): void {
        if (this.ioFind && this.ioFind.open) {
            this.ioCloseFind();
            return;
        }
        this.ioCloseFind();
        this.ioFind = new IoMr3Find();
        this.addChild(this.ioFind);
        this.ioPlaceFind();
    }

    /** Inferno-only: Find's panel put away (Esc, the map closing); whether it was open. */
    public ioCloseFind(): boolean {
        let was: boolean = false;
        if (this.ioFind) {
            was = this.ioFind.open;
            this.ioFind.Close();
            this.ioFind = null;
        }
        if (this.ioTargets) {
            was = was || this.ioTargets.open;
            this.ioTargets.Close();
            this.ioTargets = null;
        }
        return was;
    }

    /** Find's and Targets' panels: in the right column under the minimap (the critics': not over the places on the left
     * you came to look at); where there isn't the room, above the left bar. */
    private ioPlaceFind(): void {
        let panel: Sprite = this.ioFind && this.ioFind.open ? this.ioFind : (this.ioTargets && this.ioTargets.open ? this.ioTargets : null);
        if (!panel || !this.m_LeftMenuButtonsBar) {
            return;
        }
        let h: number = panel == this.ioFind ? IoMr3Find.H : IoMr3Targets.H;
        let w: number = panel == this.ioFind ? IoMr3Find.W : IoMr3Targets.W;
        let top: number = this.ioMinimap ? this.ioMinimap.y + this.ioMinimap.shownHeight + 10 : GLOBAL._SCREEN.y + 60;
        let bottom: number = this.m_RightMenuButtonsBar ? this.m_RightMenuButtonsBar.y - 6 : GLOBAL._SCREEN.y + GLOBAL._SCREEN.height;
        // (admintester's #135: the bars are one panel in the corner now: above its top row)
        if (GLOBAL.INFERNO_ONLY && this.m_LeftMenuButtonsBar) {
            bottom = Math.min(bottom, this.m_LeftMenuButtonsBar.y - 6);
        }
        if (bottom - top >= h) {
            panel.x = GLOBAL._SCREEN.x + GLOBAL._SCREEN.width - w - 12;
            panel.y = top;
        } else {
            panel.x = this.m_LeftMenuButtonsBar.x + 4;
            panel.y = this.m_LeftMenuButtonsBar.y - h - 6;
        }
    }

    // ---- Inferno-only: tooltips on the bars' buttons, with their keys (the critics': nobody knew F or H were there)
    private ioTips(): void {
        let tips: any[] = [[this.m_EnterBaseButton, "io_mr3_tip_enter"], [this.m_JumpButton, "io_mr3_tip_jump"], [this.ioBackBtn, "io_mr3_tip_back"], [this.ioFindBtn, "io_mr3_tip_find"], [this.ioTargetsBtn, "io_mr3_tip_targets"], [this.m_BookmarksButton, "io_mr3_tip_bookmarks"], [this.m_FindBaseButton, "io_mr3_tip_home"]];
        for (let t of tips) {
            let b: any = t[0];
            let key: string = t[1];
            if (!b) {
                continue;
            }
            b.addEventListener(MouseEvent.ROLL_OVER, (e: MouseEvent): void => {
                this.ioShowTip(b, KEYS.Get(key));
            });
            b.addEventListener(MouseEvent.ROLL_OUT, (e: MouseEvent): void => {
                this.HideOptionButtonToolTip();
            });
        }
    }

    /** The bars' tooltip, over a button. */
    private ioShowTip(b: any, text: string): void {
        if (!b || !b.stage || !this.m_OptionButtonToolTip) {
            return;
        }
        let tip: any = this.m_OptionButtonToolTip;
        tip.visible = true;
        tip.mcText.htmlText = "<b>" + text + "</b>";
        tip.mcText.x = 10 - tip.mcText.width;
        tip.mcBG.x = tip.mcText.x - 5;
        tip.mcBG.width = tip.mcText.width + 10;
        let p: Point = this.globalToLocal(b.localToGlobal(new Point(0, 0)));
        let w: number = b.getButtonWidth ? b.getButtonWidth() : b.width;
        tip.x = Math.max(GLOBAL._SCREEN.x + tip.mcText.width + 4, Math.min(GLOBAL._SCREEN.x + GLOBAL._SCREEN.width - 14, p.x + w * 0.5 + tip.mcText.width * 0.5 - 10));
        tip.y = p.y - 34;
        if (tip.parent) {
            tip.parent.setChildIndex(tip, tip.parent.numChildren - 1);
        }
    }

    private ioBackClicked(param1: MouseEvent): void {
        if (MapRoom3.mapRoom3Window) {
            MapRoom3.mapRoom3Window.ioGoBack();
        }
    }

    public get bookmarksPopup(): BookmarksPopup {
        return this.m_BookmarksPopup;
    }

    private CreateNewResourceBookmarkDisplay(param1: Bookmark, param2: int): BookmarkDisplay {
        let _loc3_: string = !(!(param2 % 2)) ? "bgDark" : "bgLight";
        return new BookmarkDisplay(param1, _loc3_, MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.HUD_BOOKMARK_THUMBNAIL_RESOURCE));
    }

    private CreateNewStrongholdBookmarkDisplay(param1: Bookmark, param2: int): BookmarkDisplay {
        let _loc3_: string = !(!(param2 % 2)) ? "bgDark" : "bgLight";
        return new BookmarkDisplay(param1, _loc3_, MapRoom3AssetCache.instance.GetAsset(MapRoom3AssetCache.HUD_BOOKMARK_THUMBNAIL_STRONGHOLD));
    }

    public Clear(): void {
        // (Inferno-only, 16 December: the resources' ticker stopped with it: a frame's tick reaches every listener, on the
        // stage or not, so each closed Map Room 3 went on ticking (and was kept) until the page was closed)
        this.removeEventListener(Event.ENTER_FRAME, as3.bind(this, this.ioTick));
        if (GLOBAL.INFERNO_ONLY && UI_BOTTOM._missions) {
            UI_BOTTOM._missions.visible = this.ioDockWas;
        }
        if (this.ioMinimap) {
            this.ioMinimap.Clear();
            this.ioMinimap = null;
        }
        if (this.ioHeldBars) {
            for (let b of this.ioHeldBars) {
                if (b.parent) {
                    b.parent.removeChild(b);
                }
            }
            this.ioHeldBars = null;
        }
        this.ioHeldList = null;
        this.ioCloseFind();
        if (this.ioFindBtn) {
            this.ioFindBtn.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.ioFindClicked));
        }
        if (this.ioTargetsBtn) {
            this.ioTargetsBtn.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.ioTargetsClicked));
        }
        if (this.ioBackBtn) {
            this.ioBackBtn.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.ioBackClicked));
        }
        this.m_BookmarksPopup.Hide();
        this.m_BookmarksPopup = null;
        this.m_BookmarksBar.removeChild(this.m_StrongholdBookmarksBar);
        this.m_BookmarksBar.removeChild(this.m_ResourceBookmarksBar);
        this.removeChild(this.m_BookmarksBar);
        this.m_StrongholdBookmarksBar.frameHeader.removeEventListener(MouseEvent.CLICK, as3.bind(this.m_StrongholdBookmarksDisplayList, this.m_StrongholdBookmarksDisplayList.NavigateToNextBookmark));
        this.m_ResourceBookmarksBar.frameHeader.removeEventListener(MouseEvent.CLICK, as3.bind(this.m_ResourceBookmarksDisplayList, this.m_ResourceBookmarksDisplayList.NavigateToNextBookmark));
        this.m_StrongholdBookmarksBar.Clear();
        this.m_ResourceBookmarksBar.Clear();
        this.m_StrongholdBookmarksBar = null;
        this.m_ResourceBookmarksBar = null;
        this.m_BookmarksBar = null;
        this.m_RightMenuButtonsBar.removeChild(this.m_RightMenuButtonsContainerBackground);
        this.m_RightMenuButtonsBar.removeChild(this.m_EnterBaseButton);
        this.m_RightMenuButtonsBar.removeChild(this.m_FindBaseButton);
        this.removeChild(this.m_RightMenuButtonsBar);
        this.m_EnterBaseButton = null;
        this.m_FindBaseButton = null;
        this.m_RightMenuButtonsContainerBackground = null;
        this.m_RightMenuButtonsBar = null;
        this.m_CoordinatesPanel.removeChild(this.m_CoordinatesLabel);
        this.m_CoordinatesPanel.removeChild(this.m_CoordinatesBackground);
        if (this.m_CoordinatesPanel.parent) {
            this.m_CoordinatesPanel.parent.removeChild(this.m_CoordinatesPanel);
        }
        // (Inferno-only: Bookmarks is in the right bar there)
        if (this.m_BookmarksButton.parent) {
            this.m_BookmarksButton.parent.removeChild(this.m_BookmarksButton);
        }
        this.removeChild(this.m_LeftMenuButtonsBar);
        this.m_CoordinatesLabel = null;
        this.m_CoordinatesBackground = null;
        this.m_CoordinatesPanel = null;
        this.m_BookmarksButton = null;
        this.m_JumpButton = null;
        this.m_LeftMenuButtonsContainerBackground = null;
        this.m_LeftMenuButtonsBar = null;
        this.m_ZoomOutButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnZoomOutButtonClicked));
        this.m_ZoomOutButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnZoomOutButtonMouseOver));
        this.m_ZoomOutButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnZoomOutButtonMouseOut));
        this.m_ZoomInButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnZoomInButtonClicked));
        this.m_ZoomInButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnZoomInButtonMouseOver));
        this.m_ZoomInButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnZoomInButtonMouseOut));
        this.m_FullscreenButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnFullscreenButtonClicked));
        this.m_FullscreenButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnFullscreenButtonMouseOver));
        this.m_FullscreenButton.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.OnFullscreenButtonMouseOut));
        this.RemoveAllChildren(this.m_ZoomOutButton);
        this.RemoveAllChildren(this.m_ZoomInButton);
        this.RemoveAllChildren(this.m_FullscreenButton);
        this.m_OptionButtonsBar.removeChild(this.m_ZoomOutButton);
        this.m_OptionButtonsBar.removeChild(this.m_ZoomInButton);
        this.m_OptionButtonsBar.removeChild(this.m_FullscreenButton);
        this.removeChild(this.m_OptionButtonToolTip);
        this.removeChild(this.m_OptionButtonsBar);
        this.m_ZoomOutButton = null;
        this.m_ZoomInButton = null;
        this.m_FullscreenButton = null;
        this.m_OptionButtonToolTip = null;
        this.m_OptionButtonsBar = null;
    }

    private RemoveAllChildren(param1: Sprite): void {
        let _loc2_: Bitmap = null;
        while (param1.numChildren > 0) {
            _loc2_ = as3.as(param1.removeChildAt(0), Bitmap);
            if (_loc2_ != null) {
                _loc2_.bitmapData = null;
            }
        }
    }

    private UpdateResourcesDisplay(): void {
        let _loc2_: number = NaN;
        let _loc3_: number = NaN;
        let _loc4_: number = NaN;
        let _loc1_: uint = 1;
        // (Inferno-only: the Inferno frame's four parts have no names in the art: in order, bone, coal, sulfur, magma)
        let ioParts: any[] = [];
        if (GLOBAL.INFERNO_ONLY && !this.m_ResourcesDisplay["resourceDisplay1"]) {
            for (let i: int = 0; i < this.m_ResourcesDisplay.numChildren; i++) {
                let part: any = this.m_ResourcesDisplay.getChildAt(i);
                if (part && part.tR && part.mcBar) {
                    ioParts.push(part);
                }
            }
        }
        if (GLOBAL.INFERNO_ONLY && !this.ioStacked && ioParts.length == 4) {
            this.ioStackResources(ioParts);
        }
        while (_loc1_ <= 4) {
            let display: any = this.m_ResourcesDisplay["resourceDisplay" + _loc1_] || ioParts[_loc1_ - 1];
            // (Inferno-only: the display's parts may not be there yet on the first call, its art still loading)
            if (!display || !GLOBAL._resources["r" + _loc1_]) {
                _loc1_++;
                continue;
            }
            _loc2_ = Number(GLOBAL._resources["r" + _loc1_].Get());
            _loc3_ = Number(GLOBAL._resources["r" + _loc1_ + "max"]);
            _loc4_ = Math.max(0, Math.min(1, _loc2_ / _loc3_));
            // (Inferno-only, 17 December, the night's hunt: a number that hasn't changed isn't set again: each setting drew
            // the glowing text over and fitted its size, 8 times a second, all four)
            let ioKey: string = _loc2_ + "/" + _loc3_ + "/" + display.tR.width;
            if (GLOBAL.INFERNO_ONLY && display.ioShown === ioKey) {
                _loc1_++;
                continue;
            }
            display.ioShown = ioKey;
            // (18 December, admintester's #176: "When in the billions abbreviate the numbers like how we do in the yard":
            // from a billion, short (UI_TOP's: GLOBAL.ioShort))
            let ioNum: string = GLOBAL.INFERNO_ONLY && _loc2_ >= 1e9 ? GLOBAL.ioShort(_loc2_) : GLOBAL.FormatNumber(_loc2_);
            display.tR.htmlText = "<b>" + ioNum + "</b>";
            // (Inferno-only, 16 December: a big number a size smaller until it fits; its last digits ran out of the box)
            if (GLOBAL.INFERNO_ONLY && (display.tR.numLines > 1 || display.tR.textWidth > display.tR.width - 4)) {
                let size: int = Number(display.tR.getTextFormat().size) || 14;
                while (size > 8 && (display.tR.numLines > 1 || display.tR.textWidth > display.tR.width - 4)) {
                    size--;
                    display.tR.htmlText = "<font size='" + size + "'><b>" + ioNum + "</b></font>";
                }
            }
            display.mcBar.width = (GLOBAL.INFERNO_ONLY && display.ioBarW ? display.ioBarW : MapRoom3WindowHUD.REOURCE_BAR_WIDTH) * _loc4_;
            _loc1_++;
        }
    }

    private PositionHUDElements(): void {
        this.PositionResourcesDisplay();
        this.PositionBookmarksBar();
        this.PositionOptionsButtonBar();
        this.PositionLeftMenuButtonsBar();
        this.PositionRightMenuButtonsBar();
        this.ioPlaceFind();
    }

    private PositionResourcesDisplay(): void {
        this.m_ResourcesDisplay.x = GLOBAL._SCREEN.x;
        this.m_ResourcesDisplay.y = GLOBAL._SCREEN.y;
        this.ioPlaceHeld();
    }

    /** Inferno-only (admintester's #180): a row's step, as the yard's (its resources and counters 37 apart). */
    private static readonly IO_ROW: int = 37;

    /** Inferno-only (admintester's #180): the four resources one under another, bone, coal, sulfur, magma, as in the yard. */
    private ioStackResources(parts: any[]): void {
        this.ioStacked = true;
        for (let i: int = 0; i < parts.length; i++) {
            parts[i].x = 10;
            parts[i].y = 5 + MapRoom3WindowHUD.IO_ROW * i;
        }
        this.ioPlaceHeld();
    }

    /** Inferno-only (admintester's #180): the two counters under the resources. */
    private ioPlaceHeld(): void {
        if (!this.ioHeldBars) {
            return;
        }
        // (their backgrounds' left edges lined up with the resources' backgrounds, as in the yard)
        let dx: number = 0;
        let part: any = this.m_ResourcesDisplay.numChildren ? this.m_ResourcesDisplay.getChildAt(0) : null;
        let bar: any = this.ioHeldBars[0];
        if (part && part.numChildren && bar.numChildren) {
            dx = part.x + part.getChildAt(0).x - bar.getChildAt(0).x;
        }
        for (let i: int = 0; i < this.ioHeldBars.length; i++) {
            this.ioHeldBars[i].x = Math.round(this.m_ResourcesDisplay.x + dx);
            this.ioHeldBars[i].y = this.m_ResourcesDisplay.y + 5 + MapRoom3WindowHUD.IO_ROW * (4 + i);
        }
        // (admintester's #186, "shorten these two to match the width of the resource bars", then #196, "make the
        // resources and outpost bars in MR3 as long as in the main yard": the counters as the yard's, and the resources
        // made as long as them (ioWiden))
        if (part && part.numChildren && this.ioStacked) {
            let bg: any = bar.numChildren ? bar.getChildAt(0) : null;
            let w: number = bg ? bg.width - 2 : 135;
            let n: int = 0;
            for (let i: int = 0; i < this.m_ResourcesDisplay.numChildren; i++) {
                let p: any = this.m_ResourcesDisplay.getChildAt(i);
                if (p && p.tR && p.mcBar) {
                    n++;
                    this.ioWiden(p, w, n);
                }
            }
        }
    }

    /**
     * Inferno-only (admintester's #196): a resource row's background `w` wide, as the yard's: the picture of it, its left
     * part and its right end (40 pixels) kept whole, a column from its middle repeated between; its bar and number as much
     * longer.
     */
    private ioWiden(p: any, w: number, n: int = 0): void {
        if (p.ioWidened) {
            return;
        }
        let bg: DisplayObject = p.numChildren ? p.getChildAt(0) : null;
        if (!bg || !(bg instanceof Shape) || !(w > bg.width + 2)) {
            return;
        }
        p.ioWidened = true;
        let r: Rectangle = bg.getBounds(bg);
        let sw: int = Math.ceil(r.width) | 0, sh: int = Math.ceil(r.height) | 0;
        let src: BitmapData = new BitmapData(Math.max(1, sw), Math.max(1, sh), true, 0);
        src.draw(bg, new Matrix(1, 0, 0, 1, -r.x, -r.y), null, null, null, true);
        let to: int = Math.round(w) | 0;
        let end: int = 40;
        let mid: int = (sw - end - 2) | 0;
        let out: BitmapData = new BitmapData(to, sh, true, 0);
        out.copyPixels(src, new Rectangle(0, 0, sw - end, sh), new Point(0, 0));
        for (let x: int = sw - end; x < to - end; x++) {
            out.copyPixels(src, new Rectangle(mid, 0, 1, sh), new Point(x, 0));
        }
        out.copyPixels(src, new Rectangle(sw - end, 0, end, sh), new Point(to - end, 0));
        let pic: Bitmap = new Bitmap(out);
        pic.smoothing = true;
        pic.x = bg.x + r.x;
        pic.y = bg.y + r.y;
        let at: int = p.getChildIndex(bg);
        p.removeChild(bg);
        p.addChildAt(pic, at);
        // (admintester's #199, "add the green + buttons that are there in the main yard ui": the yard's own +, where the
        // yard has it (its bar and number as long as the yard's then), buying that resource as the yard's does
        // (UI_TOP.Topup: the store's resource packs))
        let plus: Sprite = n >= 1 && n <= 4 ? this.ioPlus(n) : null;
        if (plus) {
            plus.x = pic.x + to - 26;
            plus.y = 5;
            p.addChild(plus);
            this.m_ResourcesDisplay.mouseChildren = true;
            p.ioShown = null;
            return;
        }
        let more: number = to - sw;
        p.ioBarW = MapRoom3WindowHUD.REOURCE_BAR_WIDTH + more;
        p.tR.width += more;
        p.ioShown = null;
    }

    /** Inferno-only (#199): the yard's green + of resource `n` (its picture, from the yard's top bar or its art), a button. */
    private ioPlus(n: int): Sprite {
        let top: any = UI2._top;
        let src: any = top && top.mc && top.mc["mcR" + n] ? top.mc["mcR" + n].bAdd : null;
        if (!src) {
            try {
                if (!MapRoom3WindowHUD.ioTopArt) {
                    MapRoom3WindowHUD.ioTopArt = new UI_TOP_CLIP();
                    MapRoom3WindowHUD.ioTopArt.gotoAndStop("build");
                }
                let art: any = MapRoom3WindowHUD.ioTopArt;
                let mc: any = art.mc ? art.mc : art;
                src = mc["mcR" + n] ? mc["mcR" + n].bAdd : null;
            } catch (e) {
                src = null;
            }
        }
        if (!src) {
            return null;
        }
        let r: Rectangle = src.getBounds(src);
        let bd: BitmapData = new BitmapData(Math.max(1, Math.ceil(r.width) + 2), Math.max(1, Math.ceil(r.height) + 2), true, 0);
        bd.draw(src, new Matrix(1, 0, 0, 1, -r.x + 1, -r.y + 1), null, null, null, true);
        let b: Sprite = new Sprite();
        let pic: Bitmap = new Bitmap(bd);
        pic.smoothing = true;
        b.addChild(pic);
        b.name = "ioMr3Plus" + n;
        b.buttonMode = true;
        b.mouseChildren = false;
        b.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            e.stopPropagation();
            let f: Function = UI_TOP.prototype.Topup.call(top || {}, n);
            f(e);
        });
        return b;
    }

    /**
     * Inferno-only (admintester's #186): a counter's background `w` wide, as the resources' (the yard's is wider): the
     * picture of it cut and joined again, its ends kept whole (not stretched), its >> and the part that answers moved in.
     */
    private ioNarrow(b: Sprite, w: number): void {
        let bar: any = b;
        let bg: Bitmap = b.numChildren ? as3.as(b.getChildAt(0), Bitmap) : null;
        if (!bg || !bg.bitmapData || bar.ioNarrowed || !(w > 40)) {
            return;
        }
        let src: BitmapData = bg.bitmapData;
        let k: number = bg.scaleX || 1;
        let to: int = Math.round(w / k) | 0;
        let cut: int = (src.width - to) | 0;
        if (cut <= 0) {
            return;
        }
        bar.ioNarrowed = true;
        // (the right end, 40 pixels of the picture, kept whole; the rest from the left)
        let end: int = Math.min(40, (to / 2) | 0) | 0;
        let out: BitmapData = new BitmapData(to, src.height, true, 0);
        out.copyPixels(src, new Rectangle(0, 0, to - end, src.height), new Point(0, 0));
        out.copyPixels(src, new Rectangle(src.width - end, 0, end, src.height), new Point(to - end, 0));
        bg.bitmapData = out;
        let shift: number = cut * k;
        if (bar.ioNext) {
            bar.ioNext.x -= shift;
        }
        bar.ioNextAt -= shift;
        if (bar.ioCount) {
            bar.ioCount.width = Math.max(20, bar.ioCount.width - shift);
        }
        if (bar.ioHit) {
            let h: Sprite = bar.ioHit;
            let hw: number = h.width - shift, hh: number = h.height;
            h.graphics.clear();
            h.graphics.beginFill(0xFFFFFF, 0);
            h.graphics.drawRect(0, 0, hw, hh);
            h.graphics.endFill();
        }
    }

    /** Inferno-only (admintester's #180): the counters' numbers, the server's (io_mr3_held, as the yard's counters). */
    private ioHeldCounts(): void {
        if (!this.ioHeldBars) {
            return;
        }
        let held: any = null;
        try {
            held = GLOBAL._flags && GLOBAL._flags.io_mr3_held ? (typeof GLOBAL._flags.io_mr3_held == "string" ? JSON.parse(GLOBAL._flags.io_mr3_held) : GLOBAL._flags.io_mr3_held) : null;
        } catch (e) {
            held = null;
        }
        for (let i: int = 0; i < this.ioHeldBars.length; i++) {
            let t: any = (this.ioHeldBars[i] as any).ioCount;
            let text: string = held ? String((Number(i == 0 ? held.s : held.r) || 0) | 0) : "-";
            if (t && t.text != text) {
                t.htmlText = text;
            }
        }
    }

    private ioHeldBars: Sprite[];
    private ioHeldList: any;
    private ioHeldIdx: any;
    private ioHeldAt: number;
    private ioHeldAsking: boolean;
    private ioStacked: boolean;

    /**
     * Inferno-only (admintester's #180): a counter clicked: the map goes to the next of the player's strongholds (`s`) or
     * resource outposts (`r`), round again after the last, as the old tabs' headers did. The list is the server's
     * (worldmapv3/ioheld, as the yard's list), asked again after 30 seconds.
     */
    public ioHeldNext(kind: string): void {
        let go = (): void => {
            let list: any[] = this.ioHeldList ? this.ioHeldList[kind] : null;
            if (!list || !list.length || !MapRoom3.mapRoom3Window) {
                GLOBAL.Message(KEYS.Get(kind == "s" ? "io_mr3_hud_s_none" : "io_mr3_hud_r_none"));
                return;
            }
            let i: int = ((Number(this.ioHeldIdx[kind]) | 0) + 1) % list.length;
            if (!(this.ioHeldIdx[kind] >= 0)) {
                i = 0;
            }
            this.ioHeldIdx[kind] = i;
            MapRoom3.mapRoom3Window.ioGoTo(new Point(list[i].x | 0, list[i].y | 0), true);
        };
        if (!this.ioHeldList) {
            this.ioHeldList = {};
            this.ioHeldIdx = {};
        }
        if (this.ioHeldList[kind] && getTimer() - this.ioHeldAt < 30000) {
            go();
            return;
        }
        if (this.ioHeldAsking) {
            return;
        }
        this.ioHeldAsking = true;
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "ioheld", [["kind", kind]], (r: any): void => {
            this.ioHeldAsking = false;
            if (!this.ioHeldList || !r || r.error) {
                return;
            }
            let places: any[] = r.places instanceof Array ? r.places : [];
            this.ioHeldList[kind] = places;
            if (this.ioHeldIdx[kind] >= places.length) {
                this.ioHeldIdx[kind] = -1;
            }
            this.ioHeldAt = getTimer();
            go();
        }, (e: any): void => {
            this.ioHeldAsking = false;
        });
    }

    private PositionBookmarksBar(): void {
        this.m_BookmarksBar.x = GLOBAL._SCREEN.x + GLOBAL._SCREEN.width * 0.5 - this.m_BookmarksBar.width * 0.5;
        this.m_BookmarksBar.y = GLOBAL._SCREEN.y;
        if (this.m_BookmarksBar.x < this.m_ResourcesDisplay.x + this.m_ResourcesDisplay.width) {
            this.m_BookmarksBar.x = this.m_ResourcesDisplay.x + this.m_ResourcesDisplay.width;
        }
    }

    private PositionOptionsButtonBar(): void {
        this.m_OptionButtonsBar.x = GLOBAL._SCREEN.x + GLOBAL._SCREEN.width - this.m_OptionButtonsBar.width - MapRoom3WindowHUD.OPTION_BUTTONS_BAR_PADDING_RIGHT;
        this.m_OptionButtonsBar.y = GLOBAL._SCREEN.y + MapRoom3WindowHUD.OPTION_BUTTONS_BAR_PADDING_TOP;
        if (this.ioFilters) {
            this.ioFilters.x = Math.round(this.m_OptionButtonsBar.x - IoMr3Filters.size - 6);
            this.ioFilters.y = Math.round(this.m_OptionButtonsBar.y + (this.m_OptionButtonsBar.height - IoMr3Filters.size) * 0.5);
            if (this.ioHelpBtn) {
                this.ioHelpBtn.x = this.ioFilters.x - IoMr3Filters.size - 6;
                this.ioHelpBtn.y = this.ioFilters.y;
            }
            this.ioFilters.panelRight = this.m_OptionButtonsBar.x + this.m_OptionButtonsBar.width - this.ioFilters.x;
        }
        if (this.ioMinimap) {
            this.ioMinimap.x = GLOBAL._SCREEN.x + GLOBAL._SCREEN.width - this.ioMinimap.size - 12;
            this.ioMinimap.y = this.m_OptionButtonsBar.y + this.m_OptionButtonsBar.height + 10;
        }
    }

    public PositionLeftMenuButtonsBar(): void {
        if (this.m_LeftMenuButtonsContainerBackground == null) {
            return;
        }
        // (Inferno-only, admintester's #135: on top of the yard's row, in the bottom right corner)
        if (GLOBAL.INFERNO_ONLY && this.m_RightMenuButtonsContainerBackground != null) {
            this.PositionRightMenuButtonsBar();
            this.m_LeftMenuButtonsBar.x = this.m_RightMenuButtonsBar.x;
            this.m_LeftMenuButtonsBar.y = (this.m_RightMenuButtonsBar.y - this.m_LeftMenuButtonsContainerBackground.height + 3) | 0;
            return;
        }
        this.m_LeftMenuButtonsBar.x = GLOBAL._SCREEN.x | 0;
        if (Chat._bymChat != null && Chat._bymChat.chatBox != null && Chat._bymChat.chatBox.background != null) {
            this.m_LeftMenuButtonsBar.y = (Chat._bymChat.y + Chat._bymChat.chatBox.y + Chat._bymChat.chatBox.background.y - this.m_LeftMenuButtonsContainerBackground.height) | 0;
        } else {
            this.m_LeftMenuButtonsBar.y = (GLOBAL._SCREEN.y + GLOBAL._SCREEN.height - this.m_LeftMenuButtonsContainerBackground.height) | 0;
        }
    }

    public PositionRightMenuButtonsBar(): void {
        if (this.m_RightMenuButtonsContainerBackground == null) {
            return;
        }
        this.m_RightMenuButtonsBar.x = (GLOBAL._SCREEN.x + GLOBAL._SCREEN.width - this.m_RightMenuButtonsContainerBackground.width) | 0;
        // (Inferno-only, 16 December, the user's: "while in MR3 dont show the quests at all": the bar in the corner)
        if (GLOBAL.INFERNO_ONLY) {
            this.m_RightMenuButtonsBar.y = (GLOBAL._SCREEN.y + GLOBAL._SCREEN.height - this.m_RightMenuButtonsContainerBackground.height) | 0;
            return;
        }
        if (UI_BOTTOM._missions != null && UI_BOTTOM._missions.frame != null) {
            this.m_RightMenuButtonsBar.y = (UI_BOTTOM._missions.y + UI_BOTTOM._missions.frame.y - this.m_RightMenuButtonsContainerBackground.height + 1) | 0;
        }
    }

    private ioMoveButton: StoneButton;

    /** Inferno-only (16 December): Back (MapRoom3Window.ioGoBack), after Jump. */
    private ioBackBtn: StoneButton;

    /** Inferno-only (16 December): Find (IoMr3Find), after Back, and its panel while it is open. */
    private ioFindBtn: StoneButton;

    private ioFind: IoMr3Find;

    /** Inferno-only (16 December): Targets (IoMr3Targets), after Find, and its panel while it is open. */
    private ioTargetsBtn: StoneButton;

    private ioTargets: IoMr3Targets;

    private ioDockWas: boolean;

    /** Inferno-only (16 December): the minimap, under the zoom buttons. */
    public ioMinimap: IoMr3Minimap;
    private ioFrames: int;
    private ioMoveAt: int;
    private ioJumpAt: int;
    private ioJump: Maproom3JumpPopup;

    private ioTick(param1: Event): void {
        if (++this.ioFrames % 20 == 0) {
            this.UpdateResourcesDisplay();
            this.ioHeldCounts();
        }
        // (16 December, the user's: "while in MR3 dont show the quests at all so we have more room"; the game shows the
        // dock again from several places, so it is kept hidden while the map is open, and shown on leaving: Clear)
        if (UI_BOTTOM._missions && UI_BOTTOM._missions.visible && this.stage) {
            UI_BOTTOM._missions.visible = false;
        }
        if (this.ioMinimap && this.ioFrames % 4 == 0) {
            this.ioMinimap.update();
        }
        // (the low-detail map follows the minimap's data, and your places and bookmarks)
        if (MapRoom3.mapRoom3Window && MapRoom3.mapRoom3Window.ioLod && this.ioFrames % 30 == 7) {
            MapRoom3.mapRoom3Window.ioLod.ioRefresh();
        }
        // (16 December, the critics': Targets is a list taken when it opened; as the map's cells load it grows)
        if (this.ioTargets && this.ioFrames % 90 == 45 && this.ioTargets.open) {
            this.ioTargets.RefreshIfChanged();
        }
        // (16 December, the critics': "Resource Outposts (0)" and "Strongholds (0)" took the top of the map to say
        // nothing: each shows once you hold one)
        if (this.ioFrames % 20 == 1 && this.m_ResourceBookmarksBar && this.m_StrongholdBookmarksBar && BookmarksManager.instance) {
            let nr: int = BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_PLAYER_RESOURCES).length;
            let ns: int = BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_PLAYER_STRONGHOLDS).length;
            if (this.m_ResourceBookmarksBar.visible != nr > 0 || this.m_StrongholdBookmarksBar.visible != ns > 0) {
                this.m_ResourceBookmarksBar.visible = nr > 0;
                this.m_StrongholdBookmarksBar.visible = ns > 0;
                this.m_StrongholdBookmarksBar.x = nr > 0 ? this.m_ResourceBookmarksBar.width + MapRoom3WindowHUD.BOOKMARKS_BAR_SPACING : 0;
                this.PositionBookmarksBar();
            }
        }
    }

    private OnBookmarksButtonClicked(param1: MouseEvent): void {
        // (Inferno-only, 19 December, #33: Map Room 2's kind of list: named, sorted, what is there now)
        if (GLOBAL.INFERNO_ONLY) {
            IoMr3Bookmarks.Show();
            return;
        }
        this.m_BookmarksPopup.Show(BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_CUSTOM));
    }

    protected OnJumpButtonClicked(param1: MouseEvent): void {
        // (Inferno-only, 16 December: a double click queued a second Jump window behind the first)
        if (GLOBAL.INFERNO_ONLY) {
            if (getTimer() - this.ioJumpAt < 1000 || (this.ioJump && this.ioJump.stage)) {
                return;
            }
            this.ioJumpAt = getTimer();
        }
        let _loc2_: Maproom3JumpPopup = new Maproom3JumpPopup();
        this.ioJump = _loc2_;
        _loc2_.addEventListener(Maproom3JumpPopup.k_clickedJump, as3.bind(this, this.clickedJump));
        POPUPS.Push(_loc2_);
    }

    protected clickedJump(param1: Event): void {
        let _loc2_: Maproom3JumpPopup = as3.as(param1.target, Maproom3JumpPopup);
        _loc2_.removeEventListener(Maproom3JumpPopup.k_clickedJump, as3.bind(this, this.clickedJump));
        _loc2_.Hide();
        let _loc3_: MapRoom3Cell = as3.as(_loc2_.targetCell, MapRoom3Cell);
        // (Inferno-only, 17 December night: the map shut while the Jump window was up (a live attack's watch, a load))
        if (GLOBAL.INFERNO_ONLY && (!MapRoom3.mapRoom3Window || !_loc3_)) {
            return;
        }
        MapRoom3.mapRoom3Window.NavigateToCell(_loc3_);
        this.DisplayCoordinatesOfCell(_loc3_);
        if (GLOBAL.INFERNO_ONLY) {
            IoQuests.once("map_jump"); // (19 December, #47: as Map Room 2's)
        }
    }

    /** Inferno-only: Find My Yard, from the keys (H). */
    public ioGoHome(): void {
        this.OnFindBaseButtonClicked(null);
    }

    private OnFindBaseButtonClicked(param1: MouseEvent): void {
        // (Inferno-only: the Map Room 3 home, not the Map Room 2 one in GLOBAL._mapHome)
        let ioHome: any = GLOBAL.INFERNO_ONLY && MapRoomManager.instance.ioMr3 ? MapRoomManager.instance.ioMr3.ioHomeCell : null;
        if (ioHome) {
            MapRoom3.mapRoom3Window.NavigateToCell(ioHome);
            this.DisplayCoordinatesOfCell(ioHome);
            return;
        }
        if (GLOBAL._mapHome != null) {
            MapRoom3.mapRoom3Window.NavigateToIndex(GLOBAL._mapHome);
        }
    }

    private OnEnterBaseButtonClicked(param1: MouseEvent): void {
        BASE.LoadBase(null, 0, GLOBAL._homeBaseID, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.PLAYER);
    }

    /** Inferno-only (16 December): both zoom buttons side by side, each dimmed at its end of the zoom steps (MapRoom3Window.IO_ZOOMS). */
    public ioZoomButtons(): void {
        if (!GLOBAL.INFERNO_ONLY || !this.m_ZoomOutButton || !MapRoom3.mapRoom3Window) {
            return;
        }
        let w: MapRoom3Window = MapRoom3.mapRoom3Window;
        this.m_ZoomOutButton.visible = true;
        this.m_ZoomInButton.visible = true;
        this.m_ZoomOutButton.x = 0;
        this.m_ZoomInButton.x = this.m_ZoomOutButton.width + MapRoom3WindowHUD.OPTION_BUTTONS_BAR_BUTTON_SPACING;
        this.m_FullscreenButton.x = this.m_ZoomInButton.x + this.m_ZoomInButton.width + MapRoom3WindowHUD.OPTION_BUTTONS_BAR_BUTTON_SPACING;
        this.m_ZoomOutButton.alpha = w.ioCanZoom(-1) ? 1 : 0.4;
        this.m_ZoomInButton.alpha = w.ioCanZoom(1) ? 1 : 0.4;
        this.m_ZoomOutButton.buttonMode = w.ioCanZoom(-1);
        this.m_ZoomInButton.buttonMode = w.ioCanZoom(1);
        if (this.ioMinimap) {
            // (the step's name, as Map Room 2's zoom control: Close, Far, Map 4x, Map 2x, Map)
            this.ioMinimap.zoomText = KEYS.Get("io_mr3_zoom_" + w.ioZoomIndex());
        }
        this.Resize();
    }

    private OnZoomOutButtonClicked(param1: MouseEvent): void {
        if (GLOBAL.INFERNO_ONLY) {
            MapRoom3.mapRoom3Window.ioZoomStep(-1);
            return;
        }
        this.m_ZoomOutButton.visible = false;
        this.m_ZoomInButton.visible = true;
        MapRoom3.mapRoom3Window.Zoom(0.5, MapRoom3WindowHUD.ZOOM_TIME);
    }

    private OnZoomInButtonClicked(param1: MouseEvent): void {
        if (GLOBAL.INFERNO_ONLY) {
            MapRoom3.mapRoom3Window.ioZoomStep(1);
            return;
        }
        this.m_ZoomInButton.visible = false;
        this.m_ZoomOutButton.visible = true;
        MapRoom3.mapRoom3Window.Zoom(1, MapRoom3WindowHUD.ZOOM_TIME);
    }

    private OnFullscreenButtonClicked(param1: MouseEvent): void {
        GLOBAL.goFullScreen();
    }

    private OnZoomOutButtonMouseOver(param1: MouseEvent): void {
        this.ShowOptionButtonToolTip(GLOBAL.INFERNO_ONLY ? "io_mr3_tip_zoomout" : "settings_zoomout", Number(param1.target.x), Number(param1.target.y));
    }

    private OnZoomOutButtonMouseOut(param1: MouseEvent): void {
        this.HideOptionButtonToolTip();
    }

    private OnZoomInButtonMouseOver(param1: MouseEvent): void {
        this.ShowOptionButtonToolTip(GLOBAL.INFERNO_ONLY ? "io_mr3_tip_zoomin" : "settings_zoomin", Number(param1.target.x), Number(param1.target.y));
    }

    private OnZoomInButtonMouseOut(param1: MouseEvent): void {
        this.HideOptionButtonToolTip();
    }

    private OnFullscreenButtonMouseOver(param1: MouseEvent): void {
        let _loc2_: string = GLOBAL._ROOT.stage.displayState == StageDisplayState.FULL_SCREEN || GLOBAL._ROOT.stage.displayState == StageDisplayState.FULL_SCREEN_INTERACTIVE ? "settings_fullscreenexit" : "settings_fullscreenenter";
        this.ShowOptionButtonToolTip(_loc2_, Number(param1.target.x), Number(param1.target.y));
    }

    private OnFullscreenButtonMouseOut(param1: MouseEvent): void {
        this.HideOptionButtonToolTip();
    }

    private ShowOptionButtonToolTip(param1: string, param2: number, param3: number): void {
        this.m_OptionButtonToolTip.visible = true;
        this.m_OptionButtonToolTip.mcText.htmlText = "<b>" + KEYS.Get(param1) + "</b>";
        this.m_OptionButtonToolTip.x = this.m_OptionButtonsBar.x + param2 + 12;
        this.m_OptionButtonToolTip.y = this.m_OptionButtonsBar.y + param3 + 20;
        this.m_OptionButtonToolTip.mcText.x = 10 - this.m_OptionButtonToolTip.mcText.width;
        this.m_OptionButtonToolTip.mcBG.x = this.m_OptionButtonToolTip.mcText.x - 5;
        this.m_OptionButtonToolTip.mcBG.width = this.m_OptionButtonToolTip.mcText.width + 10;
    }

    private HideOptionButtonToolTip(): void {
        this.m_OptionButtonToolTip.visible = false;
    }

    public Resize(): void {
        this.PositionHUDElements();
    }

    public DisplayCoordinatesOfCell(param1: MapRoom3Cell): void {
        if (param1 != null && param1.isBorder == false) {
            // (Inferno-only, loop 3, the critics': "179,23" read as a field to type in)
            this.m_CoordinatesLabel.text = GLOBAL.INFERNO_ONLY ? "X " + param1.cellX + "  Y " + param1.cellY : param1.cellX.toString() + "," + param1.cellY.toString();
        } else {
            this.m_CoordinatesLabel.text = "";
        }
    }

    /** Inferno-only (17 December night): the coordinates box at a place of the low-detail map under the pointer. */
    public ioShowCoords(x: int, y: int): void {
        this.m_CoordinatesLabel.text = "X " + x + "  Y " + y;
    }

    public get leftMenuButtonsBar(): Sprite {
        return this.m_LeftMenuButtonsBar;
    }
}
