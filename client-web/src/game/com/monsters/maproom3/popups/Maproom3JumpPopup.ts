import * as as3 from "as3";
import { int, uint } from "as3";
import { Event, KeyboardEvent, MouseEvent } from "flash/events";
import { Keyboard } from "flash/ui";
import { EnumYardType, GLOBAL, IMapRoomCell, KEYS, MapRoomManager, MapRoomPopupJump, POPUPS } from "@game";

export class Maproom3JumpPopup extends MapRoomPopupJump {
    static {
        as3.fields(this, { targetCell: null });
    }

    public static readonly k_clickedJump: string = "clickedJumpButton";
    public targetCell: IMapRoomCell;

    public $ctor(): void {
        super.$ctor();
        this.addEventListener(Event.ADDED_TO_STAGE, as3.bind(this, this.addedToStage));
    }

    protected addedToStage(param1: Event): void {
        this.removeEventListener(Event.ADDED_TO_STAGE, as3.bind(this, this.addedToStage));
        this.tMessage.htmlText = KEYS.Get("label_jumptolocation");
        this.tX.htmlText = "";
        this.tX.addEventListener(KeyboardEvent.KEY_UP, as3.bind(this, this.keyUpOnX));
        this.tY.htmlText = "";
        this.tY.addEventListener(KeyboardEvent.KEY_UP, as3.bind(this, this.keyUpOnY));
        this.bJump.SetupKey("btn_jump");
        this.bJump.addEventListener(MouseEvent.CLICK, as3.bind(this, this.clickedJump));
        this.mcFrame.Setup(true);
        // (19 December, the overnight hunt: a moment later, as Find does: opened with the J key, that key was typed in)
        if (GLOBAL.INFERNO_ONLY) {
            // (and digits only, 3 at most: the map is 400 wide; Tab goes from one box to the other: keyUpOnX/Y)
            this.tX.maxChars = this.tY.maxChars = 3;
            this.tX.restrict = this.tY.restrict = "0-9";
            setTimeout((): void => {
                if (this.stage) {
                    this.tX.text = "";
                    this.stage.focus = this.tX;
                }
            }, 0);
        } else {
            this.stage.focus = this.tX;
        }
    }

    protected keyUpOnY(param1: KeyboardEvent): void {
        let _loc2_: uint = param1.keyCode;
        // (19 December, the overnight hunt: Esc closes it, as Find, with the box focused)
        if (GLOBAL.INFERNO_ONLY && _loc2_ == Keyboard.ESCAPE) {
            this.Hide();
            return;
        }
        if (GLOBAL.INFERNO_ONLY && _loc2_ == Keyboard.TAB && this.stage) {
            this.stage.focus = this.tX;
            return;
        }
        if (_loc2_ == Keyboard.NUMPAD_ENTER || _loc2_ == Keyboard.ENTER) {
            this.clickedJump();
        }
    }

    protected keyUpOnX(param1: KeyboardEvent): void {
        let _loc2_: uint = param1.keyCode;
        // (19 December, the overnight hunt: Esc closes it, as Find, with the box focused)
        if (GLOBAL.INFERNO_ONLY && _loc2_ == Keyboard.ESCAPE) {
            this.Hide();
            return;
        }
        if (GLOBAL.INFERNO_ONLY && _loc2_ == Keyboard.TAB && this.stage) {
            this.stage.focus = this.tY;
            return;
        }
        // (Inferno-only, 16 December: Enter in X goes on to Y, or jumps when Y is filled in already)
        if (GLOBAL.INFERNO_ONLY && (_loc2_ == Keyboard.NUMPAD_ENTER || _loc2_ == Keyboard.ENTER)) {
            if (String(this.tY.text).replace(/\s/g, "") != "") {
                this.clickedJump();
            } else if (this.stage) {
                this.stage.focus = this.tY;
            }
        }
    }

    protected clickedJump(param1: MouseEvent = null): void {
        // (Inferno-only, 16 December: only whole numbers: letters or an empty box went to 0)
        if (GLOBAL.INFERNO_ONLY && !(/^\s*\d+\s*$/.test(String(this.tX.text)) && /^\s*\d+\s*$/.test(String(this.tY.text)))) {
            GLOBAL.Message(KEYS.Get("map_coordinateoffmap"));
            return;
        }
        this.targetCell = MapRoomManager.instance.FindCell(Number(this.tX.text) | 0, Number(this.tY.text) | 0);
        if (!this.targetCell || this.targetCell.baseType == EnumYardType.BORDER) {
            GLOBAL.Message(KEYS.Get("map_coordinateoffmap"));
            return;
        }
        this.dispatchEvent(new Event(Maproom3JumpPopup.k_clickedJump));
    }

    public Hide(): void {
        this.tX.removeEventListener(KeyboardEvent.KEY_UP, as3.bind(this, this.keyUpOnX));
        this.tY.removeEventListener(KeyboardEvent.KEY_UP, as3.bind(this, this.keyUpOnY));
        this.bJump.removeEventListener(MouseEvent.CLICK, as3.bind(this, this.clickedJump));
        POPUPS.Next();
    }
}
