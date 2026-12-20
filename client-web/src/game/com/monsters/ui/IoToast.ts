import * as as3 from "as3";
import { int } from "as3";
import { Shape, Sprite } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { GlowFilter } from "flash/filters";
import { TextField, TextFieldAutoSize, TextFormat } from "flash/text";
import { getTimer } from "flash/utils";
import { GLOBAL, IoMapUi, UI2 } from "@game";

/**
 * Inferno-only (14 October, QoL #115): a line over the top of the yard for a few seconds, that blocks nothing
 * ("Collected: 25 Shiny, 50k Bone"). One at a time: a new one takes the old one's place.
 *
 * (28 November, 72's suggestions #51 and #52: "These types of messages need an x button to dismiss them") Every line
 * over the top of the yard has an X at its end that closes it at once: this one, and with `closeX` the others (the
 * plan's Undo line, the worker's take-back line, the Wart Bloom's, a finished quest's, the trick's warning, the
 * arcade's chip).
 */
export class IoToast {
    private static _bar: Sprite = null;

    /** `button` and `onButton`: a button at its end (the line then stays `ms`, and blocks nothing else). */
    /**
     * (19 December: the "Defended" message lay over the catapult menu's top right) while the catapult menu is open, the
     * message sits under it; back in its place when it closes.
     */
    private static ioClearMenus(bar: Sprite): void {
        let home: number = Math.round(GLOBAL._SCREEN.y + 110);
        let y: number = home;
        try {
            let cat: any = UI2._top ? (UI2._top as any)._catapult : null;
            let mc: any = cat && cat._open ? cat._mc : null;
            if (mc && mc.stage && mc.alpha > 0.5 && bar.parent) {
                let r: any = mc.getBounds(bar.parent);
                if (r.right > bar.x && r.left < bar.x + bar.width && r.bottom > home) {
                    y = Math.round(r.bottom + 8);
                }
            }
        } catch (err) {}
        if (bar.y != y) {
            bar.y = y;
        }
    }

    public static Show(text: string, ms: int = 4000, button: string = null, onButton: Function = null): void {
        IoToast.Hide();
        let bar: Sprite = new Sprite();
        bar.name = "ioToast";
        bar.mouseEnabled = false;
        // (28 November: its X is a button too)
        bar.mouseChildren = true;
        let label: TextField = new TextField();
        label.name = "ioToastText";
        label.defaultTextFormat = new TextFormat("Verdana", 12, 0xFFF4E0, true);
        label.autoSize = TextFieldAutoSize.LEFT;
        label.selectable = false;
        label.htmlText = text;
        label.x = 14;
        label.y = 8;
        label.mouseEnabled = false;
        bar.addChild(label);
        let w: number = Math.ceil(label.textWidth) + 32;
        if (button != null) {
            let b: any = IoMapUi.button(button, 130, 24, (e: any): void => {
                IoToast.Hide();
                if (onButton != null) {
                    onButton();
                }
            }, "gold", 11);
            b.name = "ioToastButton";
            b.x = w;
            b.y = 5;
            bar.addChild(b);
            w += 140;
        }
        let h: number = Math.max(34, Math.ceil(label.textHeight) + 18);
        let x: Sprite = IoToast.closeX((): void => {
            IoToast.Hide();
        });
        x.name = "ioToastClose";
        x.x = w + 2;
        x.y = Math.round((h - 20) / 2);
        bar.addChild(x);
        w += 28;
        bar.graphics.lineStyle(1, 0xFFB35A, 0.9);
        bar.graphics.beginFill(0x2A0E04, 0.92);
        bar.graphics.drawRoundRect(0, 0, w, h, 14);
        bar.graphics.endFill();
        bar.filters = [new GlowFilter(0, 0.6, 8, 8, 2)];
        bar.x = Math.round(GLOBAL._SCREENCENTER.x - w / 2);
        bar.y = Math.round(GLOBAL._SCREEN.y + 110);
        let until: int = (getTimer() + ms) | 0;
        // (19 December: frames reach a message after it's gone too: an old message's clock, once out, hid every later
        // message within a frame. Each listens only while it is the one shown)
        let tick: Function = (e: Event): void => {
            if (IoToast._bar !== bar) {
                bar.removeEventListener(Event.ENTER_FRAME, tick as any);
                return;
            }
            IoToast.ioClearMenus(bar);
            let left: int = (until - getTimer()) | 0;
            if (left <= 0) {
                bar.removeEventListener(Event.ENTER_FRAME, tick as any);
                IoToast.Hide();
            } else if (left < 500) {
                bar.alpha = left / 500;
            }
        };
        bar.addEventListener(Event.ENTER_FRAME, tick as any);
        GLOBAL._layerTop.addChild(bar);
        IoToast._bar = bar;
    }

    /**
     * (28 November) A small round X (drawn: the fonts have no good one) that calls `onClose` when clicked; 20 x 20,
     * for the end of a line over the yard. The click goes no further.
     */
    public static closeX(onClose: Function, size: int = 20): Sprite {
        let b: Sprite = new Sprite();
        b.buttonMode = true;
        b.useHandCursor = true;
        b.mouseChildren = false;
        let face: Shape = new Shape();
        let draw: Function = (hot: boolean): void => {
            let g: any = face.graphics;
            g.clear();
            g.lineStyle(1, 0xFFB35A, hot ? 1 : 0.8);
            g.beginFill(hot ? 0x6A2408 : 0x3A1206, 1);
            g.drawCircle(size / 2, size / 2, size / 2);
            g.endFill();
            let m: number = size * 0.32;
            g.lineStyle(2, hot ? 0xFFFFFF : 0xFFE0B0, 1);
            g.moveTo(m, m);
            g.lineTo(size - m, size - m);
            g.moveTo(size - m, m);
            g.lineTo(m, size - m);
        };
        draw(false);
        b.addChild(face);
        // (a bigger place to tap than it looks)
        b.graphics.beginFill(0, 0);
        b.graphics.drawRect(-6, -6, size + 12, size + 12);
        b.graphics.endFill();
        b.addEventListener(MouseEvent.ROLL_OVER, (e: MouseEvent): void => {
            draw(true);
        });
        b.addEventListener(MouseEvent.ROLL_OUT, (e: MouseEvent): void => {
            draw(false);
        });
        b.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            e.stopPropagation();
            onClose();
        });
        return b;
    }

    public static Hide(): void {
        if (IoToast._bar && IoToast._bar.parent) {
            IoToast._bar.parent.removeChild(IoToast._bar);
        }
        IoToast._bar = null;
    }
}
