import * as as3 from "as3";
import { int, uint } from "as3";
import { DisplayObject, Shape } from "flash/display";
import { MouseEvent } from "flash/events";
import { DropShadowFilter } from "flash/filters";
import { Point, Rectangle } from "flash/geom";
import { BasePlannerNodeEvent, BasePlannerPopup_DisplayItem_Building, Console, GLOBAL, IoPlannerIcons, KEYS, PLANNER, PlannerDesignView, PlannerItem, PlannerNode } from "@game";

export class BuildingItem extends PlannerItem {
    static {
        as3.fields(this, { props: null, node: null, category: null, desc: null, mcX: NaN, mcY: NaN, mcSize: NaN, ioType: 0, ioLevel: 0 });
    }

    public static readonly TYPE_DEFENSIVE: string = "defensive";

    public static readonly TYPE_BUILDING: string = "building";

    public static readonly TYPE_RESOURCE: string = "resource";

    public static readonly TYPE_DECORATION: string = "decoration";

    public static readonly TYPE_TRAP: string = "trap";

    public static readonly TYPE_WALL: string = "wall";

    public static readonly TYPE_MISC: string = "misc";

    /**
     * The icon clip has one frame per building id, but only the overworld buildings were ever
     * drawn: the frames of some Inferno-only ids are blank or a stand-in. Those have their own
     * pictograms now (IoPlannerIcons: the Compound and the Blast Tower used to borrow the Housing's
     * and the Cannon Tower's); an id listed here would borrow another's frame.
     */
    private static readonly ICON_ALIASES: any = {};

    /** (22 December) By size ("20x20"): the clip's scale, size and place, and its mask's box, as measured on the first of that size. */
    private static readonly _ioFits: any = {};
    public props: any;
    public node: PlannerNode;
    public category: string;
    public desc: string;
    private mcX: number;
    private mcY: number;
    private mcSize: number;
    /** (22 December: ioAgain) The kind and level it was made for. */
    private ioType: int;
    private ioLevel: int;

    public $ctor(param1?: PlannerNode): void {
        super.$ctor();
        this.node = param1;
        this.ioType = param1.type;
        this.ioLevel = param1.level;
        this.mc = new BasePlannerPopup_DisplayItem_Building();
        this.addChild(this.mc);
        if (GLOBAL._buildingProps[this.node.type - 1].type == "decoration") {
            this.size = new Rectangle(0, 0, GLOBAL._buildingProps[this.node.type - 1].size, GLOBAL._buildingProps[this.node.type - 1].size);
        } else {
            this.size = new Rectangle(0, 0, this.node.building._footprint[0].width, this.node.building._footprint[0].height);
        }
        this.category = this.defineCategory(this.node.type);
        this.desc = this.node.name + " " + KEYS.Get("basePlanner_buildingLevel") + this.node.level;
        this.x = ((this.node.x / PlannerDesignView.MOUSE_POSITION_SNAP_THRESHHOLD) | 0) * PlannerDesignView.MOUSE_POSITION_SNAP_THRESHHOLD;
        this.y = ((this.node.y / PlannerDesignView.MOUSE_POSITION_SNAP_THRESHHOLD) | 0) * PlannerDesignView.MOUSE_POSITION_SNAP_THRESHHOLD;
        this.setPositionReference();
        // (22 December: every new clip is the same before its frames are set: measured once for each size, not six times
        // for each of a plan's 440 buildings)
        let fitKey: string = this.size.width + "x" + this.size.height;
        let fit: number[] = BuildingItem._ioFits[fitKey];
        if (fit) {
            this.mc.scaleX = fit[0];
            this.mc.scaleY = fit[1];
            this.mcSize = fit[2];
            this.mc.x = fit[3];
            this.mc.y = fit[4];
        } else {
            this.mc.width = this.size.width;
            this.mc.height = this.size.height;
            this.mcSize = this.mc.width;
            this.mc.x = this.mc.width / 2;
            this.mc.y = this.mc.height / 2;
            // (and where the pointer can be on it: its clip shows, and takes the pointer, only inside its own mask)
            let box: Rectangle = this.mc.mcMask.getBounds(this);
            fit = [this.mc.scaleX, this.mc.scaleY, this.mcSize, this.mc.x, this.mc.y, box.x - 1, box.y - 1, box.right + 1, box.bottom + 1];
            BuildingItem._ioFits[fitKey] = fit;
        }
        (this as any).$ioPickBox = fit.slice(5);
        this.mc.mcFrame.gotoAndStop(1);
        this.mc.mcBG.gotoAndStop(this.category);
        if (this.category == BuildingItem.TYPE_TRAP && this.node.type == 117) {
            this.mc.mcBG.gotoAndStop("htrap");
        }
        // (Inferno-only, 8 October: the Inferno buildings the icon clip has nothing of their own for draw their own
        // pictogram, IoPlannerIcons, just above the clip)
        if (IoPlannerIcons.has(this.node.type)) {
            this.mc.mcIcon.gotoAndStop(1);
            this.mc.mcIcon.visible = false;
            let ioIcon: Shape = IoPlannerIcons.make(this.node.type);
            ioIcon.name = "ioIcon";
            this.mc.addChildAt(ioIcon, (this.mc.getChildIndex(as3.cast(this.mc.mcIcon, DisplayObject)) + 1) | 0);
        } else {
            this.mc.mcIcon.gotoAndStop(BuildingItem.iconFrameFor(this.node.type));
        }
        this.mc.mcInvalid.visible = false;
        this.toggleMoreInfo(false);
        // (22 December: a plan of 440 drew a bevelled tile and a tinted icon for each of them, 2,600 canvases a time: those
        // that look the same share their pictures: display/core ioShared)
        for (let part of as3.values(this.mc.mcBG.$children)) {
            part.$ioShare = "plan " + this.category + (this.node.type == 117 ? " h" : "");
        }
        this.mc.mcIcon.$ioShare = "plan icon";
    }

    /**
     * (22 December) The item as it was made, for a plan put down again (an undo, an import: PlannerDesignView.setup made
     * all 440 of them anew each time): at its node's place, plain. False when the node is another kind or level now.
     */
    public ioAgain(): boolean {
        if (this.ioType != this.node.type || this.ioLevel != this.node.level) {
            return false;
        }
        this.x = ((this.node.x / PlannerDesignView.MOUSE_POSITION_SNAP_THRESHHOLD) | 0) * PlannerDesignView.MOUSE_POSITION_SNAP_THRESHHOLD;
        this.y = ((this.node.y / PlannerDesignView.MOUSE_POSITION_SNAP_THRESHHOLD) | 0) * PlannerDesignView.MOUSE_POSITION_SNAP_THRESHHOLD;
        this.setPositionReference();
        if (this.filters.length) {
            this.filters = [];
        }
        this.mc.mcFrame.gotoAndStop(1);
        this.mc.mcInvalid.visible = false;
        this.toggleMoreInfo(false);
        return true;
    }

    public static iconFrameFor(param1: int): int {
        return BuildingItem.ICON_ALIASES.hasOwnProperty(param1) ? BuildingItem.ICON_ALIASES[param1] | 0 : param1;
    }

    public rangeCategory(): uint {
        if (GLOBAL._buildingProps[this.node.type - 1].attackType) {
            return GLOBAL._buildingProps[this.node.type - 1].attackType >>> 0;
        }
        return 0;
    }

    public updateScale(param1: number): void {
        this.scaleX = this.scaleY = param1;
    }

    public get scale(): number {
        return this.scaleX;
    }

    public get widthsize(): number {
        return this.mcSize;
    }

    public defineCategory(param1: int): string {
        let _loc2_: string = null;
        this.props = GLOBAL._buildingProps[param1 - 1];
        if (!this.props) {
            Console.warning("props fail" + param1);
            return null;
        }
        let _loc3_: int = this.props.group | 0;
        let _loc4_: string = String(this.props.type);
        switch (_loc3_) {
            case 1:
                _loc2_ = BuildingItem.TYPE_RESOURCE;
                break;
            case 2:
                _loc2_ = BuildingItem.TYPE_BUILDING;
                break;
            case 3:
                _loc2_ = BuildingItem.TYPE_DEFENSIVE;
                if (_loc4_ == "wall") {
                    _loc2_ = BuildingItem.TYPE_WALL;
                } else if (_loc4_ == "trap") {
                    _loc2_ = BuildingItem.TYPE_TRAP;
                }
                break;
            case 4:
                _loc2_ = BuildingItem.TYPE_DECORATION;
                break;
            default:
                _loc2_ = BuildingItem.TYPE_MISC;
        }
        return _loc2_;
    }

    public setPositionReference(): Point {
        this.mcX = this.x;
        this.mcY = this.y;
        this.node.place(this.x | 0, this.y | 0);
        return new Point(this.mcX, this.mcY);
    }

    public resetPositionReference(): void {
        this.x = this.mcX;
        this.y = this.mcY;
    }

    public toggleMoreInfo(param1: boolean = false, param2: boolean = true): void {
        if (this.node.category == PlannerNode.TYPE_DECORATION) {
            this.mc.mcFort.mcLevel.tLabel.visible = false;
            this.mc.mcFort.mcLevel.tLabel.htmlText = "";
            this.mc.mcLevel.tLabel.htmlText = "";
            this.mc.mcLevel.tLabel.visible = false;
            return;
        }
        if (Boolean(this.node.level) && param1) {
            this.mc.mcLevel.tLabel.htmlText = this.node.level;
            this.mc.mcLevel.tLabel.visible = true;
        } else {
            this.mc.mcLevel.tLabel.htmlText = "";
            this.mc.mcLevel.tLabel.visible = false;
        }
        if (this.node.fortification && param1 && param2) {
            this.mc.mcFort.mcLevel.tLabel.htmlText = this.node.fortification;
            this.mc.mcFort.mcLevel.tLabel.visible = true;
        } else {
            this.mc.mcFort.mcLevel.tLabel.htmlText = "";
            this.mc.mcFort.mcLevel.tLabel.visible = false;
        }
    }

    public toggleInvalid(param1: boolean = false): void {
        this.mc.mcInvalid.visible = param1;
    }

    public override onMouseDown(param1: MouseEvent = null): void {
        super.onMouseDown(param1);
    }

    public override onMouseUp(param1: MouseEvent = null): void {
        super.onMouseDown(param1);
        if (!PLANNER.basePlanner.popup.designView._dragged) {
            this.dispatchEvent(new BasePlannerNodeEvent(PlannerDesignView.BUILDING_CLICK, this.node));
        }
    }

    public override onRollOver(param1: MouseEvent = null): void {
        this.dispatchEvent(new BasePlannerNodeEvent(PlannerDesignView.BUILDING_OVER, this.node));
        this.mc.mcFrame.gotoAndStop("on");
    }

    public override onRollOut(param1: MouseEvent = null): void {
        this.dispatchEvent(new BasePlannerNodeEvent(PlannerDesignView.BUILDING_OUT, this.node));
        this.mc.mcFrame.gotoAndStop("off");
    }

    public addShadow(): void {
        let _loc1_: DropShadowFilter = new DropShadowFilter();
        _loc1_.distance = 5;
        _loc1_.angle = 45;
        _loc1_.color = 0;
        _loc1_.alpha = 0.5;
        _loc1_.blurX = 3;
        _loc1_.blurY = 3;
        _loc1_.strength = 1;
        _loc1_.quality = 15;
        this.mc.filters = new Array(_loc1_);
    }

    public removeShadow(): void {
        this.mc.filters = [];
    }
}
