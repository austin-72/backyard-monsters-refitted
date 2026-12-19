import { int } from "as3";
import { MovieClip, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { TextField } from "flash/text";
import { GLOBAL, IoMapUi, IoWin, KEYS, SOUNDS } from "@game";

/**
 * Inferno-only (19 December, the pre-launch list's #20, "do"): Map Room 3's help, as Map Room 2's "?" (its Tutorial's
 * help pages): a few pages taken from the player guide's Map Room 3 chapter (getting around, reach and prices, taking a
 * place at 90% and its hour of protection, defenders, resource outposts and strongholds, relocating), with Previous and
 * Next, a page count, and "Full guide" (the guide's Map Room 3 chapter in the browser). Shown the first time Map Room 3
 * opens (in place of the one-paragraph welcome, MapRoom3), from the "?" by the map's zoom buttons, and from Shift+/ (the
 * keys' page last).
 */
export class IoMr3Help {
    private static readonly W: int = 520;
    private static readonly H: int = 330;
    /** The pages' keys: io_mr3_help_tN (title) and io_mr3_help_N (body). */
    private static readonly PAGES: int = 6;

    private static s_win: any = null;

    public static get isOpen(): boolean {
        return IoMr3Help.s_win != null && !IoMr3Help.s_win.closed;
    }

    /** The guide's Map Room 3 chapter (its anchor; the guide's "more" page keeps its # for the player's token). */
    public static openGuide(): void {
        GLOBAL.gotoURL(GLOBAL.serverUrl + "guide#maproom3");
    }

    /**
     * The pages, from `start` (the keys' page: -1); `onClose` when it is closed (the first visit's "seen").
     */
    public static Show(start: int = 0, onClose: Function = null): void {
        if (IoMr3Help.isOpen) {
            IoMr3Help.s_win.close();
        }
        let total: int = (IoMr3Help.PAGES + 1) | 0;
        let page: int = start < 0 ? total - 1 : Math.min(start, total - 1);
        let win: any = IoWin.openPanel("ioMr3Help", IoMr3Help.W, IoMr3Help.H, KEYS.Get("io_mr3_help_title"));
        IoMr3Help.s_win = win;
        if (onClose != null) {
            let was: Function = win.close;
            win.close = (e: any = null): void => {
                let first: boolean = !win.closed;
                was(e);
                if (first) {
                    onClose();
                }
            };
        }
        let mc: MovieClip = win.mc;
        let x0: int = (win.left + 24) | 0;
        let y0: int = (win.top + 48) | 0;
        let inner: int = IoMr3Help.W - 48;
        let body: Sprite = new Sprite();
        mc.addChild(body);
        let count: TextField = IoMapUi.label("", 11, 0xB8A890, false, 120, "center");
        count.x = win.left + (IoMr3Help.W - 120) / 2;
        count.y = win.top + IoMr3Help.H - 40;
        mc.addChild(count);
        let prev: MovieClip = null;
        let next: MovieClip = null;
        let draw = (): void => {
            while (body.numChildren > 0) {
                body.removeChildAt(0);
            }
            let keys: boolean = page == total - 1;
            let title: TextField = IoMapUi.label(keys ? KEYS.Get("io_mr3_help_tkeys") : KEYS.Get("io_mr3_help_t" + (page + 1)), 14, 0xFFD27A, true, inner);
            title.x = x0;
            title.y = y0;
            body.addChild(title);
            let text: TextField = IoMapUi.label("", 12, 0xF2E6D0, false, inner);
            text.multiline = true;
            text.wordWrap = true;
            text.htmlText = keys ? KEYS.Get("io_mr3_keys_list") : KEYS.Get("io_mr3_help_" + (page + 1));
            text.height = Math.min(IoMr3Help.H - 150, text.textHeight + 8);
            text.x = x0;
            text.y = y0 + 26;
            GLOBAL.ioFitHeight(text);
            body.addChild(text);
            count.text = page + 1 + " / " + total;
            if (prev) {
                prev.setEnabled(page > 0);
            }
            if (next) {
                next.setText(KEYS.Get(page < total - 1 ? "io_mr3_help_next" : "io_mr3_help_done"));
            }
        };
        let by: int = (win.top + IoMr3Help.H - 46) | 0;
        prev = IoMapUi.button(KEYS.Get("io_mr3_help_prev"), 96, 26, (e: MouseEvent): void => {
            if (page > 0) {
                SOUNDS.Play("click1");
                page--;
                draw();
            }
        });
        prev.name = "ioMr3HelpPrev";
        prev.x = x0;
        prev.y = by;
        mc.addChild(prev);
        next = IoMapUi.button(KEYS.Get("io_mr3_help_next"), 96, 26, (e: MouseEvent): void => {
            SOUNDS.Play("click1");
            if (page < total - 1) {
                page++;
                draw();
            } else {
                win.close();
            }
        }, "gold");
        next.name = "ioMr3HelpNext";
        next.x = win.left + IoMr3Help.W - 24 - 96;
        next.y = by;
        mc.addChild(next);
        let guide: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_help_guide"), 110, 22, (e: MouseEvent): void => {
            IoMr3Help.openGuide();
        }, "dark");
        guide.name = "ioMr3HelpGuide";
        // (the overnight hunt: clear of the panel's close X and its title (long in German and French): above Next)
        guide.x = win.left + IoMr3Help.W - 24 - 110;
        guide.y = by - 30;
        mc.addChild(guide);
        draw();
    }

    /**
     * The round "?" button by the map's zoom buttons (MapRoom3WindowHUD), drawn as the filters' funnel button is.
     */
    public static button(size: int): Sprite {
        let b: Sprite = new Sprite();
        b.name = "ioMr3HelpBtn";
        b.buttonMode = true;
        let r: number = size * 0.5;
        b.graphics.lineStyle(2, 0x6B4A12, 1, true);
        b.graphics.beginFill(0xE2B227, 1);
        b.graphics.drawCircle(r, r, r - 1);
        b.graphics.endFill();
        let q: TextField = IoMapUi.label("?", Math.round(size * 0.55), 0x3A2408, true, size, "center");
        q.y = (size - q.textHeight) * 0.5 - 3;
        q.mouseEnabled = false;
        b.addChild(q);
        b.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            e.stopPropagation();
            SOUNDS.Play("click1");
            IoMr3Help.Show(0);
        });
        return b;
    }
}
