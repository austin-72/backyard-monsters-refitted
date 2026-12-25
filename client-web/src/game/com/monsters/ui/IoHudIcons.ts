import * as as3 from "as3";
import { ASObject, int, uint } from "as3";
import { GradientType, Graphics, MovieClip, Shape } from "flash/display";
import { Matrix } from "flash/geom";

/**
 * Inferno-only (24 December, the owner's: "all small top-right icons in brown and gold", "make the settings icon look
 * better"): the top-right corner's small buttons (settings, switch account, save, zoom, full screen, sound, music) drawn
 * alike: a brown disc in a gold ring with a gold picture, as the job list's and Pick all's under the workers (UI_WORKERS).
 * In an attack they are the square ones they were, in the same colours. The five of the game's own library keep their
 * clips and frames (which say muted, saving, zoomed): a face is drawn over each, again whenever its frame changes.
 */
export class IoHudIcons extends ASObject {
    private static readonly BROWN: uint = 0x4A2A0E;
    private static readonly RING: uint = 0xE0A040;
    private static readonly GOLD: uint = 0xFFCD82;
    private static readonly DIM: uint = 0xA07A4C;

    /** The middle of a button (its clip is 25 across). */
    private static readonly C: number = 12.5;

    public $ctor(): void {
        super.$ctor();
    }

    /** The faces over the top bar's own clips. */
    public static dress(top: any): void {
        IoHudIcons.face(top.mcSave, (g: Graphics, f: int): void => {
            IoHudIcons.back(g, f > 2, f % 2 == 0 ? 0x9A1E10 : IoHudIcons.BROWN, f > 2 ? 48 : 24);
            IoHudIcons.disk(g, f > 2 ? 24 : IoHudIcons.C, IoHudIcons.C, f % 2 == 0 ? 0xFFE9B8 : IoHudIcons.GOLD, f % 2 == 0 ? 0x9A1E10 : IoHudIcons.BROWN);
        });
        IoHudIcons.face(top.mcZoom, (g: Graphics, f: int): void => {
            let off: boolean = f % 3 == 0;
            IoHudIcons.back(g, f > 3, IoHudIcons.BROWN);
            IoHudIcons.sign(g, f % 3 == 2, off ? IoHudIcons.DIM : IoHudIcons.GOLD);
        });
        IoHudIcons.face(top.mcFullscreen, (g: Graphics, f: int): void => {
            IoHudIcons.back(g, f > 2, IoHudIcons.BROWN);
            IoHudIcons.corners(g, f % 2 == 0 ? IoHudIcons.DIM : IoHudIcons.GOLD);
        });
        IoHudIcons.face(top.mcSound, (g: Graphics, f: int): void => {
            IoHudIcons.back(g, f > 2, IoHudIcons.BROWN);
            IoHudIcons.speaker(g, f % 2 == 0);
        });
        IoHudIcons.face(top.mcMusic, (g: Graphics, f: int): void => {
            IoHudIcons.back(g, f > 2, IoHudIcons.BROWN);
            IoHudIcons.notes(g, f % 2 == 0);
        });
    }

    /** A face over a clip, drawn for its frame now and at every change of it. */
    private static face(clip: MovieClip, draw: Function): void {
        if (!clip || clip.getChildByName("ioFace")) {
            return;
        }
        let s: Shape = new Shape();
        s.name = "ioFace";
        clip.addChild(s);
        let at: int = 0;
        let redraw = (): void => {
            if (at != clip.currentFrame) {
                at = clip.currentFrame;
                s.graphics.clear();
                draw(s.graphics, at);
            }
            // (the clip's own pictures come in with its frames: the face stays over them)
            if (s.parent == clip && clip.getChildIndex(s) != clip.numChildren - 1) {
                clip.setChildIndex(s, (clip.numChildren - 1) | 0);
            }
        };
        let own: Function = clip.gotoAndStop;
        (clip as any).gotoAndStop = (frame: any, scene: string = null): void => {
            own.call(clip, frame, scene);
            redraw();
        };
        redraw();
    }

    /** The disc (or, in an attack, the square) and its ring. */
    public static back(g: Graphics, square: boolean = false, fill: uint = 0x4A2A0E, w: number = 24): void {
        // (over the clip's own: its dark edge is 0.5 outside its 25)
        g.lineStyle(0, 0, 0);
        g.beginFill(0x1E1006, 1);
        if (square) {
            g.drawRect(-0.6, -0.6, w + 1.2, 25.2);
        } else {
            g.drawCircle(IoHudIcons.C, IoHudIcons.C, 13.1);
        }
        g.endFill();
        g.lineStyle(1.8, IoHudIcons.RING, 1);
        g.beginFill(fill, 1);
        if (square) {
            g.drawRoundRect(1, 1, w - 2, 22, 6, 6);
        } else {
            g.drawCircle(IoHudIcons.C, IoHudIcons.C, 11.4);
        }
        g.endFill();
        g.lineStyle(0, 0, 0);
    }

    /** Minus, or plus. */
    private static sign(g: Graphics, plus: boolean, color: uint): void {
        let c: number = IoHudIcons.C;
        g.beginFill(color, 1);
        g.drawRoundRect(c - 6, c - 1.6, 12, 3.2, 1.6, 1.6);
        g.endFill();
        if (plus) {
            g.beginFill(color, 1);
            g.drawRoundRect(c - 1.6, c - 6, 3.2, 12, 1.6, 1.6);
            g.endFill();
        }
    }

    /** Full screen: a window's four corners. */
    private static corners(g: Graphics, color: uint): void {
        let c: number = IoHudIcons.C;
        g.lineStyle(2.2, color, 1);
        for (let i: int = 0; i < 4; i++) {
            let sx: number = i % 2 ? 1 : -1;
            let sy: number = i < 2 ? -1 : 1;
            g.moveTo(c + sx * 6, c + sy * 1.6);
            g.lineTo(c + sx * 6, c + sy * 5);
            g.lineTo(c + sx * 2.2, c + sy * 5);
        }
        g.lineStyle(0, 0, 0);
    }

    private static speaker(g: Graphics, muted: boolean): void {
        let c: number = IoHudIcons.C;
        g.beginFill(muted ? IoHudIcons.DIM : IoHudIcons.GOLD, 1);
        g.moveTo(c - 7, c - 2.4);
        g.lineTo(c - 4, c - 2.4);
        g.lineTo(c + 0.4, c - 6);
        g.lineTo(c + 0.4, c + 6);
        g.lineTo(c - 4, c + 2.4);
        g.lineTo(c - 7, c + 2.4);
        g.endFill();
        if (muted) {
            g.lineStyle(2, 0xFF6A4A, 1);
            g.moveTo(c + 2.8, c - 2.4);
            g.lineTo(c + 7.2, c + 2.4);
            g.moveTo(c + 7.2, c - 2.4);
            g.lineTo(c + 2.8, c + 2.4);
        } else {
            g.lineStyle(1.7, IoHudIcons.GOLD, 1);
            for (let r of [3.4, 6.6]) {
                for (let i: int = 0; i <= 8; i++) {
                    let a: number = (-0.85 + 1.7 * i / 8);
                    let x: number = c + 0.2 + Math.cos(a) * r;
                    let y: number = c + Math.sin(a) * r;
                    if (i == 0) {
                        g.moveTo(x, y);
                    } else {
                        g.lineTo(x, y);
                    }
                }
            }
        }
        g.lineStyle(0, 0, 0);
    }

    private static notes(g: Graphics, muted: boolean): void {
        let c: number = IoHudIcons.C;
        let color: uint = muted ? IoHudIcons.DIM : IoHudIcons.GOLD;
        g.beginFill(color, 1);
        g.drawEllipse(c - 7, c + 1.8, 5.2, 4.2);
        g.endFill();
        g.beginFill(color, 1);
        g.drawEllipse(c + 1, c + 0.6, 5.2, 4.2);
        g.endFill();
        g.beginFill(color, 1);
        g.moveTo(c - 3.5, c + 4);
        g.lineTo(c - 3.5, c - 5.4);
        g.lineTo(c + 6.2, c - 7);
        g.lineTo(c + 6.2, c + 2.8);
        g.lineTo(c + 4.6, c + 2.8);
        g.lineTo(c + 4.6, c - 3.4);
        g.lineTo(c - 1.9, c - 2.3);
        g.lineTo(c - 1.9, c + 4);
        g.endFill();
        if (muted) {
            g.lineStyle(2, 0xFF6A4A, 1);
            g.moveTo(c - 6.5, c - 6.5);
            g.lineTo(c + 6.5, c + 6.5);
            g.lineStyle(0, 0, 0);
        }
    }

    private static disk(g: Graphics, x: number, y: number, color: uint, back: uint): void {
        g.beginFill(color, 1);
        g.moveTo(x - 6, y - 6);
        g.lineTo(x + 4, y - 6);
        g.lineTo(x + 6, y - 4);
        g.lineTo(x + 6, y + 6);
        g.lineTo(x - 6, y + 6);
        g.endFill();
        g.beginFill(back, 1);
        g.drawRect(x - 3.4, y - 6, 6, 3.8);
        g.endFill();
        g.beginFill(color, 1);
        g.drawRect(x + 0.4, y - 5.4, 1.4, 2.6);
        g.endFill();
        g.beginFill(back, 1);
        g.drawRect(x - 3.8, y + 0.4, 7.6, 5.6);
        g.endFill();
        g.beginFill(color, 1);
        g.drawRect(x - 2.4, y + 1.8, 4.8, 1.2);
        g.drawRect(x - 2.4, y + 4, 4.8, 1.2);
        g.endFill();
    }

    /** Switch account: a player and a pair of arrows. */
    public static person(g: Graphics): void {
        let c: number = IoHudIcons.C;
        IoHudIcons.back(g);
        g.beginFill(IoHudIcons.GOLD, 1);
        g.drawCircle(c - 2.6, c - 3, 2.9);
        g.endFill();
        g.beginFill(IoHudIcons.GOLD, 1);
        g.moveTo(c - 7.6, c + 6);
        g.curveTo(c - 7.4, c + 0.8, c - 2.6, c + 0.8);
        g.curveTo(c + 2.2, c + 0.8, c + 2.4, c + 6);
        g.endFill();
        // (right above, left under)
        g.beginFill(IoHudIcons.GOLD, 1);
        g.moveTo(c + 2, c - 4.6);
        g.lineTo(c + 4.6, c - 4.6);
        g.lineTo(c + 4.6, c - 6.4);
        g.lineTo(c + 8, c - 3.8);
        g.lineTo(c + 4.6, c - 1.2);
        g.lineTo(c + 4.6, c - 3);
        g.lineTo(c + 2, c - 3);
        g.endFill();
        g.beginFill(IoHudIcons.GOLD, 1);
        g.moveTo(c + 8.4, c + 1.4);
        g.lineTo(c + 6, c + 1.4);
        g.lineTo(c + 6, c - 0.4);
        g.lineTo(c + 2.8, c + 2.2);
        g.lineTo(c + 6, c + 4.8);
        g.lineTo(c + 6, c + 3);
        g.lineTo(c + 8.4, c + 3);
        g.endFill();
    }

    /** Settings: a gold cog, eight teeth, lit from above. */
    public static gear(g: Graphics): void {
        let c: number = IoHudIcons.C;
        IoHudIcons.back(g);
        let teeth: int = 8;
        let step: number = Math.PI * 2 / teeth;
        let cog = (out: number, root: number, wide: number, narrow: number): void => {
            for (let i: int = 0; i < teeth; i++) {
                let a: number = i * step - Math.PI / 2;
                let pts: any[] = [[root, -wide], [out, -narrow], [out, narrow], [root, wide]];
                for (let k: int = 0; k < 4; k++) {
                    let x: number = c + Math.cos(a + pts[k][1]) * pts[k][0];
                    let y: number = c + Math.sin(a + pts[k][1]) * pts[k][0];
                    if (i == 0 && k == 0) {
                        g.moveTo(x, y);
                    } else {
                        g.lineTo(x, y);
                    }
                }
            }
        };
        // (its dark edge, then the gold)
        g.beginFill(0x1E1006, 1);
        cog(9.7, 7.4, 0.33, 0.25);
        g.endFill();
        let m: Matrix = new Matrix();
        m.createGradientBox(18, 18, Math.PI / 2, c - 9, c - 9);
        g.beginGradientFill(GradientType.LINEAR, [0xFFE9B0, 0xF0A83C], [1, 1], [40, 215], m);
        cog(8.8, 6.5, 0.29, 0.2);
        g.endFill();
        g.beginFill(0x1E1006, 1);
        g.drawCircle(c, c, 3.7);
        g.endFill();
        g.beginFill(IoHudIcons.BROWN, 1);
        g.drawCircle(c, c, 2.8);
        g.endFill();
    }
}
