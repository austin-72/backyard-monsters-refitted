import * as as3 from "as3";
import { ASObject, int } from "as3";
import { getTimer } from "flash/utils";
import { BFOUNDATION, GLOBAL, ImageCache, MapRoom3Cell, MapRoomManager, URLLoaderApi } from "@game";

/**
 * Inferno-only (17 December, the user's "loading/opening mr3 bases is incredibly slow"): a Map Room 3 yard's buildings
 * are Inferno buildings whose pictures are files of their own, not in the game's art pack (a few MB a yard, some sheets
 * 300-500 KB), and they were asked for only once the yard was on screen, so its buildings came in one by one over
 * seconds. When a place is picked or held under the pointer on the map, the server says what its yard is built of
 * (worldmapv3/ioart: [type, level] once each) and their pictures start loading at once, quietly, while the card is
 * read; the yard then finds them in ImageCache, under the same names BFOUNDATION.Render asks for.
 */
export class IoMr3Art extends ASObject {
    /** Places asked about (x,y), and when: not asked again for a while. */
    private static _asked: any = {};

    /** Pictures already asked for (their ImageCache names). */
    private static _loading: any = {};

    /** The place under the pointer, and since when: asked about once it has been there a moment. */
    private static _hoverKey: string = "";

    private static _hoverAt: int = 0;

    private static readonly HOVER_MS: int = 250;

    private static readonly AGAIN_MS: int = 5 * 60 * 1000;

    public $ctor(): void {
        super.$ctor();
    }

    /** A place picked (its card opened): its yard's pictures start loading now. */
    public static picked(cell: MapRoom3Cell): void {
        IoMr3Art.ask(cell);
    }

    /** The place under the pointer (null: none); asked about once it stays there HOVER_MS (tick). */
    public static hover(cell: MapRoom3Cell): void {
        let key: string = cell ? cell.cellX + "," + cell.cellY : "";
        if (key != IoMr3Art._hoverKey) {
            IoMr3Art._hoverKey = key;
            IoMr3Art._hoverAt = getTimer() | 0;
            IoMr3Art._hoverCell = cell;
        }
    }

    private static _hoverCell: MapRoom3Cell = null;

    /** Every frame of the map: the place held under the pointer asked about. */
    public static tick(): void {
        if (IoMr3Art._hoverCell && getTimer() - IoMr3Art._hoverAt >= IoMr3Art.HOVER_MS) {
            let c: MapRoom3Cell = IoMr3Art._hoverCell;
            IoMr3Art._hoverCell = null;
            IoMr3Art.ask(c);
        }
    }

    private static ask(cell: MapRoom3Cell): void {
        if (!GLOBAL.INFERNO_ONLY || !cell || !cell.DoesContainDisplayableBase() || cell.isOwnedByPlayer) {
            return;
        }
        let key: string = cell.cellX + "," + cell.cellY;
        let now: int = getTimer() | 0;
        if (IoMr3Art._asked[key] && now - (IoMr3Art._asked[key] | 0) < IoMr3Art.AGAIN_MS) {
            return;
        }
        IoMr3Art._asked[key] = now;
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "ioart", [["x", cell.cellX], ["y", cell.cellY]], (data: any): void => {
            if (!data || data.error || !data.art) {
                return;
            }
            for (let pair of as3.values(data.art)) {
                IoMr3Art.load(pair[0] | 0, pair[1] | 0);
            }
        }, (e: any): void => {
            delete IoMr3Art._asked[key];
        });
    }

    /** The pictures a building of this kind and level is drawn with, undamaged (as BFOUNDATION.Render picks them). */
    public static urls(type: int, level: int): any[] {
        let props: any = GLOBAL._buildingProps ? GLOBAL._buildingProps[type - 1] : null;
        let a: any = props ? props.imageData : null;
        if (!a) {
            return [];
        }
        let b: any = null;
        let i: int = Math.max(1, level) | 0;
        while (i > 0 && !b) {
            b = a[i];
            i--;
        }
        if (!b) {
            return [];
        }
        let sets: any[] = [b];
        if (a.ioVariants && a.ioVariants[i + 1]) {
            for (let v of as3.values(a.ioVariants[i + 1])) {
                sets.push(v);
            }
        }
        let out: any[] = [];
        for (let s of sets) {
            for (let name of BFOUNDATION._IMAGE_NAMES) {
                if (s[name] && s[name][0]) {
                    out.push(String(a.baseurl) + String(s[name][0]));
                }
            }
        }
        return out;
    }

    private static load(type: int, level: int): void {
        for (let url of IoMr3Art.urls(type, level)) {
            if (IoMr3Art._loading[url]) {
                continue;
            }
            IoMr3Art._loading[url] = 1;
            // (as BFOUNDATION's own requests, prepended the same way, so the yard finds them; behind anything the game
            // asks for itself: priority 9)
            ImageCache.GetImageWithCallBack(url, null, true, 9);
        }
    }
}
