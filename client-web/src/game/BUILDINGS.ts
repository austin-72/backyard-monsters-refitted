import * as as3 from "as3";
import { ASObject, int } from "as3";
import { MouseEvent } from "flash/events";
import { BASE, BUILDINGSPOPUP, GLOBAL, KEYS, MapRoomManager, SOUNDS } from "@game";

export class BUILDINGS extends ASObject {
    public static _mc: BUILDINGSPOPUP = null;

    public static _open: boolean = false;

    public static _menuA: int = 1;

    public static _menuB: int = 0;

    public static _page: int = 0;

    public static _buildingID: int = 0;

    public $ctor(): void {
        super.$ctor();
    }

    public static Reset(param1: boolean = false): void {
        if (param1) {
            BUILDINGS._menuA = 1;
            BUILDINGS._menuB = 0;
            BUILDINGS._page = 0;
        }
        BUILDINGS._buildingID = 0;
        BUILDINGS.Hide();
    }

    public static Show(param1: MouseEvent = null): void {
        // (18 December evening, admintester's #202: and in one's own Map Room 3 place (BASE.ioMr3Own), as the original's)
        if ((MapRoomManager.instance.isInMapRoom3 && !BASE.isMainYardOrInfernoMainYard) || BASE.ioMr3Own) {
            return;
        }
        GLOBAL.BlockerAdd();
        if (GLOBAL.mode == GLOBAL.e_BASE_MODE.BUILD) {
            if (GLOBAL._newBuilding) {
                GLOBAL._newBuilding.Cancel();
            }
            if (!BUILDINGS._open) {
                SOUNDS.Play("click1");
                BASE.BuildingDeselect();
                BUILDINGS._open = true;
                BUILDINGS._mc = as3.as(GLOBAL._layerWindows.addChild(new BUILDINGSPOPUP()), BUILDINGSPOPUP);
                BUILDINGS._mc.Center();
                BUILDINGS._mc.ScaleUp();
            }
            if (BUILDINGS._buildingID > 0) {
                BUILDINGS._mc.ShowInfo(BUILDINGS._buildingID);
            }
        }
    }

    /**
     * Inferno-only (QoL #300, 14 October): "Build it" from a message about a building the yard hasn't got (the
     * General Store, the Map Room): the Buildings window, open at that building.
     */
    public static ioShowBuilding(type: int): void {
        if (GLOBAL.mode != GLOBAL.e_BASE_MODE.BUILD) {
            return;
        }
        BUILDINGS.Hide();
        BUILDINGS._buildingID = type;
        BUILDINGS.Show();
    }

    /** The message about a missing building, with its Build it button (Inferno; else the message alone). */
    public static ioNeed(text: string, type: int): void {
        if (!GLOBAL.INFERNO_ONLY || GLOBAL.mode != GLOBAL.e_BASE_MODE.BUILD) {
            GLOBAL.Message(text);
            return;
        }
        GLOBAL.Message(text, KEYS.Get("io_build_it"), (): void => {
            BUILDINGS.ioShowBuilding(type);
        });
    }

    public static Hide(param1: MouseEvent = null): void {
        GLOBAL.BlockerRemove();
        if (BUILDINGS._open) {
            SOUNDS.Play("close");
            BUILDINGS._open = false;
            BUILDINGS._mc.HideInfo();
            BUILDINGS._mc._buildingInfoMC = null;
            GLOBAL._layerWindows.removeChild(BUILDINGS._mc);
            BUILDINGS._mc = null;
        }
    }
}
