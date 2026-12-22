import * as as3 from "as3";
import { ASObject, int, uint } from "as3";
import { MouseEvent } from "flash/events";
import { BASE, BUILDING13, CREATURES, GLOBAL, HATCHERYPOPUP, InstanceManager, IoDevil, SOUNDS } from "@game";

export class HATCHERY extends ASObject {
    public static readonly TYPE: uint = 13;

    public static _mc: HATCHERYPOPUP = null;

    public static _open: boolean = false;

    public $ctor(): void {
        super.$ctor();
    }

    public static Show(param1: BUILDING13): void {
        if (!HATCHERY._open) {
            HATCHERY._open = true;
            GLOBAL.BlockerAdd();
            HATCHERY._mc = as3.as(GLOBAL._layerWindows.addChild(new HATCHERYPOPUP()), HATCHERYPOPUP);
            HATCHERY._mc.Setup(param1);
            HATCHERY._mc.Center();
            HATCHERY._mc.ScaleUp();
        }
    }

    public static Hide(param1: MouseEvent = null): void {
        if (HATCHERY._open) {
            GLOBAL.BlockerRemove();
            SOUNDS.Play("close");
            BASE.BuildingDeselect();
            HATCHERY._open = false;
            GLOBAL._layerWindows.removeChild(HATCHERY._mc);
            HATCHERY._mc = null;
        }
    }

    /**
     * Inferno-only (21 December): what the monsters queued and hatching in this yard were paid, of their price: 1, or less
     * (Merchant's Due) or more (Thin the Ranks) for the ones queued under a Devil's Contract, together. Saved with the
     * yard's monsters (`iopr`). A monster taken out of a queue gives back this much of its price: its price of the
     * moment came back, so queueing with Merchant's Due and taking out made Magma from nothing.
     */
    public static ioPaidRatio: number = 1;

    /** A monster's price without a contract's. */
    private static ioListPrice(id: any): number {
        let mul: number = IoDevil.mul("monsterCost");
        return (Number(CREATURES.GetProperty(String(id), "cResource")) || 0) / (mul > 0 ? mul : 1);
    }

    /** Called when one `id` has gone into a queue of the yard for `paid` Magma. */
    public static ioQueued(id: any, paid: number): void {
        if (!GLOBAL.INFERNO_ONLY || GLOBAL.ioFreeBuild()) {
            return;
        }
        let all: number = 0;
        let add = (q: any): void => {
            for (let i: int = 0; q && i < q.length; i++) {
                all += HATCHERY.ioListPrice(q[i][0]) * (Number(q[i][1]) || 0);
            }
        };
        for (let b of (InstanceManager.getInstancesByClass(BUILDING13) ?? [])) {
            add(b._monsterQueue);
            if (b._inProduction) {
                all += HATCHERY.ioListPrice(b._inProduction);
            }
        }
        if (GLOBAL._bHatcheryCC) {
            add(GLOBAL._bHatcheryCC._monsterQueue);
        }
        let before: number = Math.max(0, all - HATCHERY.ioListPrice(id));
        HATCHERY.ioPaidRatio = all > 0 ? (HATCHERY.ioPaidRatio * before + paid) / all : 1;
        if (!(HATCHERY.ioPaidRatio > 0.01) || Math.abs(HATCHERY.ioPaidRatio - 1) < 0.0001) {
            HATCHERY.ioPaidRatio = 1;
        }
    }

    /** What one `id` taken out of a queue gives back. */
    public static ioRefundOf(id: any): number {
        if (!GLOBAL.INFERNO_ONLY) {
            return CREATURES.GetProperty(String(id), "cResource");
        }
        return Math.round(HATCHERY.ioListPrice(id) * HATCHERY.ioPaidRatio);
    }

    public static Tick(): void {
        if (HATCHERY._mc) {
            HATCHERY._mc.Update();
        }
    }
}
