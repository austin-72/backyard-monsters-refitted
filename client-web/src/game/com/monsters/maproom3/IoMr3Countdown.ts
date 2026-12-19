import * as as3 from "as3";
import { int } from "as3";
import { Bitmap, BitmapData, MovieClip, Shape } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { TextField, TextFormatAlign } from "flash/text";
import { IoMr3Help, GLOBAL, ImageCache, IoMapUi, IoWin, KEYS } from "@game";

/**
 * Inferno-only (18 December, night, the user's: "set the release timing for MR3 to be this Sunday at noon Chicago time.
 * Make the mr3 button visible but when clicked by someone who isn't staff it tells them the countdown until mr3 opens in
 * a popup with a screenshot of the mr3 map showing off the most features we can reasonably fit"): Map Room 3's button,
 * for those who don't have it yet (flag io_mr3), opens this: a picture of the map, the time left till it opens (flag
 * io_mr3_opens, the server's MR3_OPENS_AT: services/maproom/v3/ioMr3.ts), ticking, and when that is in their own time.
 * Once the time has come, an Enter button (the button itself lets them in from then: GLOBAL.ShowMap).
 */
export class IoMr3Countdown {
    /** The picture of the map: a 1200 x 660 shot of it (tools/test/mr3-preview-shot.mjs), shown at 600 x 330. */
    public static readonly PICTURE: string = "worldmap/inferno/mr3_preview.jpg";
    private static readonly W: int = 640;
    private static readonly PIC_W: int = 600;
    private static readonly PIC_H: int = 330;

    private static s_win: any = null;

    /** When Map Room 3 opens (seconds since 1970), or 0 if the server didn't say. */
    public static get opensAt(): number {
        return GLOBAL._flags ? Number(GLOBAL._flags.io_mr3_opens) || 0 : 0;
    }

    /** Whether the time has come (the server lets everyone in from then). */
    public static get open(): boolean {
        let at: number = IoMr3Countdown.opensAt;
        return at > 0 && GLOBAL.Timestamp() >= at;
    }

    /** "2d 4h 05m 09s" */
    public static left(secs: number): string {
        secs = Math.max(0, Math.floor(secs));
        let d: int = Math.floor(secs / 86400) | 0;
        let h: int = Math.floor((secs % 86400) / 3600) | 0;
        let m: int = Math.floor((secs % 3600) / 60) | 0;
        let s: int = (secs % 60) | 0;
        let two = (n: int): string => (n < 10 ? "0" : "") + n;
        return (d > 0 ? d + KEYS.Get("io_mr3_soon_d") + " " : "") + h + KEYS.Get("io_mr3_soon_h") + " " + two(m) + KEYS.Get("io_mr3_soon_m") + " " + two(s) + KEYS.Get("io_mr3_soon_s");
    }

    public static Show(enter: Function = null): void {
        if (IoMr3Countdown.s_win && !IoMr3Countdown.s_win.closed) {
            return;
        }
        let at: number = IoMr3Countdown.opensAt;
        let W: int = IoMr3Countdown.W;
        let h: int = (52 + IoMr3Countdown.PIC_H + 14 + 40 + 24 + 46 + 40) | 0;
        let win: any = IoWin.openPanel("ioMr3Soon", W, h, KEYS.Get("io_mr3_soon_title"));
        IoMr3Countdown.s_win = win;
        let mc: MovieClip = win.mc;
        let left: int = win.left | 0;
        let y: int = (win.top + 52) | 0;
        // the picture, in a dark frame, put in when it has come
        let px: int = (left + (W - IoMr3Countdown.PIC_W) / 2) | 0;
        let frame: Shape = new Shape();
        frame.graphics.lineStyle(2, 0x7A3A1C, 1);
        frame.graphics.beginFill(0x120806, 1);
        frame.graphics.drawRect(px - 1, y - 1, IoMr3Countdown.PIC_W + 2, IoMr3Countdown.PIC_H + 2);
        frame.graphics.endFill();
        mc.addChild(frame);
        let loading: TextField = IoMapUi.label(KEYS.Get("msg_loading"), 12, 0xB8A890, false, IoMr3Countdown.PIC_W, TextFormatAlign.CENTER);
        loading.x = px;
        loading.y = y + IoMr3Countdown.PIC_H / 2 - 8;
        mc.addChild(loading);
        let picY: int = y;
        ImageCache.GetImageWithCallBack(IoMr3Countdown.PICTURE, (key: string, bd: BitmapData): void => {
            if (win.closed || !bd) {
                return;
            }
            let b: Bitmap = new Bitmap(bd);
            b.smoothing = true;
            b.width = IoMr3Countdown.PIC_W;
            b.height = IoMr3Countdown.PIC_H;
            b.x = px;
            b.y = picY;
            b.name = "ioMr3SoonPicture";
            mc.addChildAt(b, mc.getChildIndex(frame) + 1);
            loading.visible = false;
        }, true, 1);
        y += IoMr3Countdown.PIC_H + 14;
        // the time left, big
        let big: TextField = IoMapUi.label("", 28, 0xFFD27A, true, W - 40, TextFormatAlign.CENTER);
        big.name = "ioMr3SoonLeft";
        big.x = left + 20;
        big.y = y;
        mc.addChild(big);
        y += 40;
        // when, in their own time (and noon in Chicago)
        let when: string = "";
        try {
            when = new Date(at * 1000).toLocaleString(undefined, { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
        } catch (e) {
            when = new Date(at * 1000).toString();
        }
        let sub: TextField = IoMapUi.label(KEYS.Get("io_mr3_soon_when", { "v1": when }), 12, 0xE8C8A0, false, W - 40, TextFormatAlign.CENTER);
        sub.x = left + 20;
        sub.y = y;
        mc.addChild(sub);
        y += 24;
        let about: TextField = IoMapUi.label(KEYS.Get("io_mr3_soon_about"), 12, 0xB8A890, false, W - 60, TextFormatAlign.CENTER);
        about.multiline = true;
        about.wordWrap = true;
        about.height = 44;
        about.x = left + 30;
        about.y = y;
        mc.addChild(about);
        y += 46;
        let go: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_soon_enter"), 140, 28, (e: MouseEvent): void => {
            win.close();
            if (enter != null) {
                enter();
            }
        }, "gold", 13);
        go.name = "ioMr3SoonEnter";
        go.x = (-70) | 0;
        go.y = y;
        go.visible = false;
        mc.addChild(go);
        // (Inferno-only, 19 December, the pre-launch list's #20: read up before it opens: the help's pages (IoMr3Help), which
        // have the full guide's link)
        let how: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_soon_guide"), 200, 26, (e: MouseEvent): void => {
            IoMr3Help.Show(0);
        }, "dark", 12);
        how.name = "ioMr3SoonGuide";
        how.x = (-100) | 0;
        how.y = y + 1;
        mc.addChild(how);
        let last: number = -1;
        let tick = (e: Event = null): void => {
            if (win.closed) {
                mc.removeEventListener(Event.ENTER_FRAME, tick);
                return;
            }
            let rest: number = at > 0 ? at - GLOBAL.Timestamp() : -1;
            let whole: number = Math.ceil(rest);
            if (whole === last) {
                return;
            }
            last = whole;
            if (at <= 0) {
                big.text = KEYS.Get("io_mr3_closed");
            } else if (rest <= 0) {
                big.text = KEYS.Get("io_mr3_soon_now");
                go.visible = enter != null;
                how.visible = !go.visible;
            } else {
                big.text = KEYS.Get("io_mr3_soon_in", { "v1": IoMr3Countdown.left(rest) });
            }
        };
        tick();
        mc.addEventListener(Event.ENTER_FRAME, tick);
    }
}
