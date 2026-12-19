import * as as3 from "as3";
import { int } from "as3";
import { MovieClip, Shape, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { TextField, TextFormatAlign } from "flash/text";
import { Bookmark, BookmarksManager, GLOBAL, IoMapUi, IoMr3Reach, IoMr3Stance, IoScrollPane, IoTextPrompt, IoWin, KEYS, MapRoom3, MapRoom3Cell, MapRoomManager, SOUNDS } from "@game";

/**
 * Inferno-only (19 December, the pre-launch list's #33, "do"): Map Room 3's bookmarks, as Map Room 2's (IoMapSidebar's
 * bookmarks, QoL #76): each named (asked when it is added, renamed here), with what is there now (who holds it and its
 * level, or the tribe's; damaged, protected, being attacked), how far it is from your home and whether it is in your
 * reach, sorted by the order saved, name, distance or level; Go, Rename and Remove. Up to 500 (it was 50, unnamed, with
 * only "x, y"). The list the original's bookmark popup showed (BookmarksPopup) stays for the stock game.
 */
export class IoMr3Bookmarks {
    private static readonly W: int = 620;
    private static readonly ROW_H: int = 40;
    private static readonly ROWS: int = 8;

    /** 0 saved order, 1 name, 2 distance, 3 level. */
    private static s_sort: int = 0;
    private static s_win: any = null;

    public static Show(): void {
        if (IoMr3Bookmarks.s_win && !IoMr3Bookmarks.s_win.closed) {
            IoMr3Bookmarks.s_win.close();
        }
        let list: Bookmark[] = [];
        let v: any = BookmarksManager.instance.GetBookmarksOfType(BookmarksManager.TYPE_CUSTOM);
        for (let i: int = 0; v && i < v.length; i++) {
            let b: Bookmark = as3.vget(v, i);
            if (b && b.mapCell) {
                list.push(b);
            }
        }
        let shown: int = Math.max(1, Math.min(IoMr3Bookmarks.ROWS, list.length)) | 0;
        let h: int = (54 + 30 + shown * IoMr3Bookmarks.ROW_H + 50) | 0;
        let win: any = IoWin.openPanel("ioMr3Bookmarks", IoMr3Bookmarks.W, h, KEYS.Get("io_mr3_bm_title", { "v1": list.length, "v2": BookmarksManager.maxCustom }));
        IoMr3Bookmarks.s_win = win;
        let mc: MovieClip = win.mc;
        let left: int = (win.left + 18) | 0;
        let top: int = (win.top + 48) | 0;
        // the sort: four little buttons
        let names: string[] = ["io_mr3_bm_sort_saved", "io_mr3_bm_sort_name", "io_mr3_bm_sort_dist", "io_mr3_bm_sort_level"];
        let sx: int = left;
        let sortLabel: TextField = IoMapUi.label(KEYS.Get("io_mr3_bm_sort"), 11, 0xB8A890, false, 60);
        sortLabel.x = sx;
        sortLabel.y = top + 4;
        mc.addChild(sortLabel);
        sx += 52;
        let pane: IoScrollPane = new IoScrollPane(IoMr3Bookmarks.W - 24, shown * IoMr3Bookmarks.ROW_H);
        pane.x = win.left + 12;
        pane.y = top + 30;
        mc.addChild(pane);
        let sorts: MovieClip[] = [];
        let fill = (): void => {
            while (pane.content.numChildren > 0) {
                pane.content.removeChildAt(0);
            }
            if (!list.length) {
                let none: TextField = IoMapUi.label(KEYS.Get("io_mr3_no_bookmarks"), 12, 0xB8A890, false, pane.innerWidth, TextFormatAlign.CENTER);
                none.multiline = true;
                none.wordWrap = true;
                none.height = 40;
                none.y = 6;
                pane.content.addChild(none);
            }
            // (the overnight hunt: the title's count follows the list as bookmarks are removed)
            let tt: any = mc.getChildByName("ioMr3BookmarksTitle");
            if (tt) {
                tt.text = KEYS.Get("io_mr3_bm_title", { "v1": list.length, "v2": BookmarksManager.maxCustom });
            }
            let rows: Bookmark[] = IoMr3Bookmarks.sorted(list);
            for (let i: int = 0; i < rows.length; i++) {
                pane.content.addChild(IoMr3Bookmarks.row(rows[i], i, pane, win, (): void => {
                    let at: int = list.indexOf(rows[i]);
                    if (at >= 0) {
                        list.splice(at, 1);
                    }
                    fill();
                }, fill));
            }
            pane.refresh(Math.max(1, rows.length) * IoMr3Bookmarks.ROW_H);
        };
        for (let i: int = 0; i < names.length; i++) {
            let k: int = i;
            let b: MovieClip = IoMapUi.button(KEYS.Get(names[i]), 86, 22, (e: MouseEvent): void => {
                IoMr3Bookmarks.s_sort = k;
                for (let j: int = 0; j < sorts.length; j++) {
                    sorts[j].alpha = j == IoMr3Bookmarks.s_sort ? 1 : 0.6;
                }
                fill();
            }, "dark", 11);
            b.name = "ioMr3BmSort" + i;
            b.x = sx;
            b.y = top;
            b.alpha = i == IoMr3Bookmarks.s_sort ? 1 : 0.6;
            mc.addChild(b);
            sorts.push(b);
            sx += 92;
        }
        fill();
        let hint: TextField = IoMapUi.label(KEYS.Get("io_mr3_bm_hint"), 11, 0xB8A890, false, IoMr3Bookmarks.W - 36);
        hint.multiline = true;
        hint.wordWrap = true;
        hint.height = 34;
        hint.x = left;
        hint.y = pane.y + shown * IoMr3Bookmarks.ROW_H + 8;
        mc.addChild(hint);
    }

    /** How far a place is from your Map Room 3 home, in cells (-1 unknown). */
    private static distance(c: MapRoom3Cell): int {
        let m3: any = MapRoomManager.instance ? MapRoomManager.instance.ioMr3 : null;
        let home: MapRoom3Cell = m3 ? m3.ioHomeCell : null;
        if (!home || !c) {
            return -1;
        }
        return IoMr3Reach.hexDistance(home.cellX, home.cellY, c.cellX, c.cellY);
    }

    private static sorted(list: Bookmark[]): Bookmark[] {
        let out: Bookmark[] = list.slice();
        switch (IoMr3Bookmarks.s_sort) {
            case 1:
                out.sort((a: Bookmark, b: Bookmark): number => String(a.displayName).toLowerCase() < String(b.displayName).toLowerCase() ? -1 : 1);
                break;
            case 2:
                out.sort((a: Bookmark, b: Bookmark): number => IoMr3Bookmarks.distance(a.mapCell) - IoMr3Bookmarks.distance(b.mapCell));
                break;
            case 3:
                out.sort((a: Bookmark, b: Bookmark): number => (b.mapCell.isDataLoaded ? b.mapCell.baseLevel : 0) - (a.mapCell.isDataLoaded ? a.mapCell.baseLevel : 0));
                break;
        }
        return out;
    }

    /** What is there now, in a few words ("not loaded" while its cell hasn't come). */
    private static facts(c: MapRoom3Cell): string {
        if (!c.isDataLoaded) {
            return KEYS.Get("io_mr3_bm_notloaded_row");
        }
        let bits: string[] = [];
        if (c.isOwnedByWildMonster || !(c.userID > 0)) {
            bits.push(c.DoesContainDisplayableBase() ? KEYS.Get("io_mr3_bm_wild", { "v1": c.baseLevel | 0 }) : KEYS.Get("io_mr3_bm_empty"));
        } else {
            let n: string = String(c.name || "?");
            bits.push(KEYS.Get("io_mr3_bm_held", { "v1": n, "v2": c.baseLevel | 0 }));
        }
        if (c.isDestroyed || (c.damage | 0) >= 90) {
            bits.push(KEYS.Get("io_mr3_bm_wrecked"));
        } else if ((c.damage | 0) > 0) {
            bits.push(KEYS.Get("io_map3_camp_damaged", { "v1": c.damage | 0 }));
        }
        if (c.hasDamageProtection) {
            bits.push(KEYS.Get("io_mr3_targets_protected"));
        }
        if (c.isLocked || c.ioUnderAttack) {
            bits.push(KEYS.Get("io_mr3_targets_busy"));
        }
        return bits.join("  ·  ");
    }

    private static row(b: Bookmark, i: int, pane: IoScrollPane, win: any, removed: Function, renamed: Function): Sprite {
        let c: MapRoom3Cell = b.mapCell;
        let line: Sprite = new Sprite();
        line.y = i * IoMr3Bookmarks.ROW_H;
        let w: int = pane.innerWidth;
        IoMapUi.roundBox(line.graphics, 0, 1, w, IoMr3Bookmarks.ROW_H - 3, 0x2A140B, 0.9, -1, 4);
        let dot: Shape = new Shape();
        dot.graphics.beginFill(c.isDataLoaded ? IoMr3Stance.colour(IoMr3Stance.of(c)) : 0x806040, 1);
        dot.graphics.drawCircle(10, 12, 4);
        dot.graphics.endFill();
        line.addChild(dot);
        let d: int = IoMr3Bookmarks.distance(c);
        let reach: string = c.isDataLoaded ? KEYS.Get(c.isInAttackRange ? "io_mr3_card_inreach" : "io_mr3_card_outreach") : "";
        let top: TextField = IoMapUi.label(b.displayName, 12, 0xFFF3E2, true, w - 230);
        top.x = 20;
        top.y = 2;
        line.addChild(top);
        GLOBAL.ioFitText(top, 9);
        let where: string = GLOBAL.ioCoord(c.cellX) + ", " + GLOBAL.ioCoord(c.cellY) + (d >= 0 ? "  ·  " + KEYS.Get("io_mr3_targets_away", { "v1": d }) : "") + (reach ? "  ·  " + reach : "");
        let sub: TextField = IoMapUi.label(where + "  ·  " + IoMr3Bookmarks.facts(c), 11, 0xD8B890, false, w - 230);
        sub.x = 20;
        sub.y = 20;
        line.addChild(sub);
        GLOBAL.ioFitText(sub, 8);
        let go: MovieClip = IoMapUi.button(KEYS.Get("io_tr_maps_go"), 50, 24, (e: MouseEvent): void => {
            if (pane.dragged) {
                return;
            }
            win.close();
            if (MapRoom3.mapRoom3Window) {
                MapRoom3.mapRoom3Window.NavigateToCell(c);
            }
        }, "gold", 11);
        go.name = "ioMr3BmGo" + i;
        go.x = w - 208;
        go.y = 7;
        line.addChild(go);
        let ren: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_bm_rename"), 74, 24, (e: MouseEvent): void => {
            if (pane.dragged) {
                return;
            }
            IoMr3Bookmarks.Name(b, renamed);
        }, "dark", 11);
        ren.name = "ioMr3BmRename" + i;
        ren.x = w - 152;
        ren.y = 7;
        line.addChild(ren);
        let rm: MovieClip = IoMapUi.button(KEYS.Get("mr3_bookmarks_popup_remove_button_label"), 70, 24, (e: MouseEvent): void => {
            if (pane.dragged) {
                return;
            }
            SOUNDS.Play("click1");
            BookmarksManager.instance.RemoveBookmark(c);
            removed();
        }, "dark", 11);
        rm.name = "ioMr3BmRemove" + i;
        rm.x = w - 74;
        rm.y = 7;
        line.addChild(rm);
        return line;
    }

    /** Asks for the bookmark's name (its own as the default), saves it, then `done`. */
    public static Name(b: Bookmark, done: Function = null): void {
        IoTextPrompt.Show(KEYS.Get("io_mr3_bm_name_title"), KEYS.Get("io_mr3_bm_name_text"), b.displayName, 40, KEYS.Get("btn_ok"), (typed: string): void => {
            let n: string = String(typed || "").replace(/^\s+|\s+$/g, "").substr(0, 40);
            b.userDefinedName = n;
            BookmarksManager.instance.SaveBookmarks();
            if (done != null) {
                done();
            }
        });
    }
}
