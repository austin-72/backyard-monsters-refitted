import * as as3 from "as3";
import { int } from "as3";
import { Bitmap, BitmapData, Graphics, MovieClip, Shape, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { DropShadowFilter } from "flash/filters";
import { TextField, TextFormatAlign } from "flash/text";
import { BASE, CasinoUI, GLOBAL, ImageCache, IoMapUi, IoScrollPane, IoWin, KEYS, MapRoom3Cell, MapRoomManager, PLEASEWAIT, POPUPS, SOUNDS, SecNum, URLLoaderApi } from "@game";

/**
 * Inferno-only (21 December, the user's "Build 9", from the attack-confirmation previews): before an attack leaves Map
 * Room 3, what it will be, on parchment like the old cost popup (#1's colours), laid out as the previews' reach map (#5):
 *
 *  - the target, how far it is from the main yard and the main yard's reach;
 *  - a small map: the main yard and each stronghold with its reach, the target in the middle;
 *  - the main yard's army and whether the Catapult is in range; each stronghold's army and whether it goes (in reach,
 *    free), can be bought in range, or is too far;
 *  - "Extend reach": the 3 closest strongholds that don't reach and, past reach, the Catapult, each with its price
 *    (cells past, each resource, Shiny) to tick;
 *  - pay with resources or Shiny (the total: the attack's own price and what is ticked), and Attack.
 *
 * Everything comes from the server (worldmapv3/ioplan: services/maproom/v3/ioMr3.ts, mr3AttackPlan), which charges the
 * same when the attack loads (baseModeAttack: `ext`, `cat`). `go(params, ext)` gets the attack's cost parameters
 * (null: nothing to pay) and the bought strongholds' base ids ("a,b"), for the army (ioarmy `ext`).
 */
export class IoMr3AttackPlan {
    private static readonly W: int = 780;
    private static readonly H: int = 540;
    private static readonly INK: number = 0x2A1A0E;
    private static readonly SUB: number = 0x5A3A1F;
    private static readonly GREEN: number = 0x2F6A12;
    private static readonly RED: number = 0xA8321A;
    private static readonly GOLD: number = 0xB07800;
    private static readonly FAR: number = 0x6E5A40;
    private static readonly CARD: number = 0xF2DCB0;
    private static readonly CARD_ON: number = 0xFBE9A8;
    private static readonly CARD_EDGE: number = 0xA8773F;

    private static s_win: any = null;

    public static Show(cell: MapRoom3Cell, go: Function): void {
        if (IoMr3AttackPlan.s_win && !IoMr3AttackPlan.s_win.closed) {
            IoMr3AttackPlan.s_win.close();
        }
        PLEASEWAIT.Show(KEYS.Get("wait_processing"));
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "ioplan", [["x", cell.cellX], ["y", cell.cellY]], (data: any): void => {
            PLEASEWAIT.Hide();
            if (!data || data.error !== 0 || !data.attack) {
                GLOBAL.Message(data && typeof data.error == "string" ? data.error : KEYS.Get("io_mr3_price_failed"));
                return;
            }
            IoMr3AttackPlan.open(cell, data, go);
        }, (e: any): void => {
            PLEASEWAIT.Hide();
            GLOBAL.Message(KEYS.Get("io_mr3_price_failed"));
        });
    }

    private static fmt(n: number): string {
        return GLOBAL.FormatNumber(Math.max(0, Math.floor(Number(n) || 0)));
    }

    private static text(t: string, size: int, color: number, bold: boolean, w: int, align: string = "left"): TextField {
        let f: TextField = IoMapUi.label(t, size, color >>> 0, bold, w, align);
        GLOBAL.ioFitText(f, Math.min(8, size));
        return f;
    }

    private static place(parent: Sprite, o: any, x: number, y: number): any {
        o.x = x;
        o.y = y;
        parent.addChild(o);
        return o;
    }

    /** A monster's small picture and its count, from the game's art. */
    private static monster(id: string, n: number, size: int = 26): Sprite {
        let s: Sprite = new Sprite();
        let pic: Sprite = new Sprite();
        s.addChild(pic);
        ImageCache.GetImageWithCallBack("monsters/" + id + "-small.png", (key: string, bmd: BitmapData, args: any[] = null): void => {
            let b: Bitmap = new Bitmap(bmd);
            b.smoothing = true;
            let k: number = Math.min(size / Math.max(1, b.width), size / Math.max(1, b.height));
            b.scaleX = b.scaleY = k;
            pic.addChild(b);
        }, true, 1);
        let t: TextField = IoMapUi.label(String(n), 11, IoMr3AttackPlan.INK, true, 40);
        t.x = size + 1;
        t.y = ((size - 17) / 2) | 0;
        s.addChild(t);
        return s;
    }

    /** A row of a yard's monsters, as many as fit in `w`. Returns its width. */
    private static army(parent: Sprite, housed: any, x: number, y: number, w: number, size: int = 24): number {
        let at: number = x;
        let ids: string[] = [];
        for (let id in housed || {}) {
            if ((Number(housed[id]) | 0) > 0) {
                ids.push(id);
            }
        }
        if (!ids.length) {
            IoMr3AttackPlan.place(parent, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_noarmy"), 10, IoMr3AttackPlan.SUB, false, w), x, y + 4);
            return 0;
        }
        for (let id of ids) {
            let n: number = Number(housed[id]) | 0;
            let cw: number = size + 6 + String(n).length * 8;
            if (at + cw > x + w) {
                IoMr3AttackPlan.place(parent, IoMr3AttackPlan.text("…", 12, IoMr3AttackPlan.SUB, true, 20), at, y + 2);
                break;
            }
            IoMr3AttackPlan.place(parent, IoMr3AttackPlan.monster(id, n, size), at, y);
            at += cw;
        }
        return at - x;
    }

    /** The shortest way round the map's wrap (400 cells). */
    private static wrap(d: number): number {
        d = ((d % 400) + 400) % 400;
        return d > 200 ? d - 400 : d;
    }

    private static open(cell: MapRoom3Cell, plan: any, go: Function): void {
        const W: int = IoMr3AttackPlan.W;
        const H: int = IoMr3AttackPlan.H;
        let left: int = (-W / 2) | 0;
        let top: int = (-H / 2) | 0;
        let mc: MovieClip = new MovieClip();
        mc.name = "ioMr3Plan";
        // the parchment, in its dark rim (the cost popup's colours)
        let bg: Shape = new Shape();
        IoMapUi.roundBox(bg.graphics, left - 8, top - 8, W + 16, H + 16, 0x3A2213, 1, -1, 16);
        IoMapUi.roundBox(bg.graphics, left, top, W, H, 0xD9B27A, 1, 0x8A5A2B, 10, 3);
        bg.filters = [new DropShadowFilter(8, 90, 0, 0.55, 24, 24, 1, 2)];
        mc.addChild(bg);
        let win: any = { "mc": mc, "closed": false, "close": null };
        IoMr3AttackPlan.s_win = win;
        win.close = (e: any = null): void => {
            if (win.closed) {
                return;
            }
            win.closed = true;
            if (mc.parent) {
                mc.parent.removeChild(mc);
                GLOBAL.BlockerRemove();
                SOUNDS.Play("close");
            }
        };
        let ox: int = (left + 20) | 0;
        let oy: int = (top + 14) | 0;
        let name: string = String(cell.name || "").replace(/^\[[^\]]{1,12}\]\s*/, "");
        let title: TextField = CasinoUI.label(KEYS.Get("io_mr3_plan_title", { "v1": name }), 24, 0x3A1D0B, false, W - 100, TextFormatAlign.LEFT, "Groboldov");
        title.height = 36;
        GLOBAL.ioFitText(title, 14);
        IoMr3AttackPlan.place(mc, title, ox, oy);
        let home: any = plan.home || {};
        IoMr3AttackPlan.place(mc, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_where", { "v1": cell.cellX, "v2": cell.cellY, "v3": home.d | 0, "v4": home.reach | 0 }), 12, IoMr3AttackPlan.SUB, false, W - 100), ox, oy + 34);
        IoWin.closeX(mc, "ioMr3PlanClose", left + W, top, win.close);

        // ---- the state: what is ticked, and how to pay
        let shs: any[] = (plan.strongholds || []).slice();
        let letters: string = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        let shown: any[] = shs.filter((p: any): boolean => p.state != "far");
        let farCount: int = (shs.length - shown.length) | 0;
        shown.forEach((p: any, i: int): void => {
            p.letter = letters.charAt(i % 26);
        });
        let ticked: any = {};
        let catOn: boolean = false;
        let payShiny: boolean = false;
        let catOffered: boolean = !(plan.catapult && (plan.catapult.inRange | 0) == 1);
        let hasCatapult: boolean = Boolean(GLOBAL._playerCatapultLevel && GLOBAL._playerCatapultLevel.Get() > 0);
        if (!hasCatapult) {
            catOffered = false;
        }

        // ---- the map (left)
        const MAP: int = 230;
        let mapX: int = ox;
        let mapY: int = (oy + 60) | 0;
        let map: Sprite = new Sprite();
        IoMr3AttackPlan.place(mc, map, mapX, mapY);
        // ---- the places (right of the map)
        let listX: int = (mapX + MAP + 14) | 0;
        let listW: int = (left + W - 20 - listX) | 0;
        let mainBox: Sprite = new Sprite();
        IoMr3AttackPlan.place(mc, mainBox, listX, mapY);
        const CARD_W: int = ((listW - 8) / 2) | 0;
        const CARD_H: int = 60;
        let paneH: int = (MAP - 50) | 0;
        let pane: IoScrollPane = new IoScrollPane(listW + 4, paneH);
        IoMr3AttackPlan.place(mc, pane, listX, mapY + 50);
        // ---- extend reach (bottom left) and paying (bottom right)
        let lowY: int = (mapY + MAP + 14) | 0;
        let ext: Sprite = new Sprite();
        IoMr3AttackPlan.place(mc, ext, ox, lowY);
        let pay: Sprite = new Sprite();
        let extW: int = 430;
        IoMr3AttackPlan.place(mc, pay, ox + extW + 14, lowY);
        let payW: int = (left + W - 20 - (ox + extW + 14)) | 0;

        let total = (): any => {
            let each: number = Number(plan.attack.each) || 0;
            let shiny: number = Number(plan.attack.shiny) || 0;
            let ids: string[] = [];
            for (let p of shown) {
                if (p.state == "buy" && ticked[p.baseid]) {
                    each += Number(p.each) || 0;
                    shiny += Number(p.shiny) || 0;
                    ids.push(String(p.baseid));
                }
            }
            if (catOn && catOffered) {
                each += Number(plan.catapult.each) || 0;
                shiny += Number(plan.catapult.shiny) || 0;
            }
            return { "each": each, "shiny": shiny, "ext": ids };
        };

        let drawMap = (): void => {
            while (map.numChildren > 0) {
                map.removeChildAt(0);
            }
            let g: Graphics = map.graphics;
            g.clear();
            IoMapUi.roundBox(g, 0, 0, MAP, MAP, 0xECD5A6, 1, IoMr3AttackPlan.CARD_EDGE, 8);
            let c: number = MAP / 2;
            let pts: any[] = [{ "x": home.x | 0, "y": home.y | 0, "reach": home.reach | 0, "label": KEYS.Get("io_mr3_plan_main"), "col": (plan.attack.past | 0) == 0 ? IoMr3AttackPlan.GREEN : IoMr3AttackPlan.RED, "fill": (plan.attack.past | 0) == 0 }];
            for (let p of shs) {
                let on: boolean = p.state == "buy" && ticked[p.baseid];
                pts.push({ "x": p.x | 0, "y": p.y | 0, "reach": p.reach | 0, "label": p.letter || "", "col": p.state == "in" ? IoMr3AttackPlan.GREEN : on ? IoMr3AttackPlan.GOLD : p.state == "buy" ? IoMr3AttackPlan.RED : IoMr3AttackPlan.FAR, "fill": p.state == "in" || on });
            }
            // the scale: the farthest shown place fits
            let most: number = 8;
            let pos = (p: any): any => {
                let dx: number = IoMr3AttackPlan.wrap(p.x - cell.cellX) + ((p.y & 1) - (cell.cellY & 1)) * 0.5;
                let dy: number = IoMr3AttackPlan.wrap(p.y - cell.cellY) * 0.866;
                return { "dx": dx, "dy": dy };
            };
            for (let p of pts) {
                let q: any = pos(p);
                // (its reach drawn whole where it can be: the place and its circle)
                if (p.col != IoMr3AttackPlan.FAR) {
                    most = Math.max(most, Math.max(Math.abs(q.dx), Math.abs(q.dy)) + p.reach * 0.75);
                }
            }
            let k: number = (c - 16) / most;
            let mask: Shape = new Shape();
            mask.graphics.beginFill(0);
            mask.graphics.drawRoundRect(1, 1, MAP - 2, MAP - 2, 14, 14);
            mask.graphics.endFill();
            map.addChild(mask);
            let rings: Shape = new Shape();
            rings.mask = mask;
            map.addChild(rings);
            let rg: Graphics = rings.graphics;
            for (let p of pts) {
                let q: any = pos(p);
                let px: number = c + q.dx * k;
                let py: number = c + q.dy * k;
                if (p.fill) {
                    rg.beginFill(p.col, 0.13);
                }
                rg.lineStyle(2, p.col, p.col == IoMr3AttackPlan.FAR ? 0.5 : 0.9);
                rg.drawCircle(px, py, Math.max(4, p.reach * k));
                if (p.fill) {
                    rg.endFill();
                }
                rg.lineStyle(1, p.col, 0.6);
                rg.moveTo(px, py);
                rg.lineTo(c, c);
            }
            rg.lineStyle();
            for (let p of pts) {
                let q: any = pos(p);
                let px: number = Math.max(9, Math.min(MAP - 9, c + q.dx * k));
                let py: number = Math.max(9, Math.min(MAP - 9, c + q.dy * k));
                rg.lineStyle(1.5, IoMr3AttackPlan.INK, 1);
                rg.beginFill(p.col, 1);
                rg.drawRoundRect(px - 6, py - 6, 12, 12, 4, 4);
                rg.endFill();
                rg.lineStyle();
                let t: TextField = IoMapUi.label(p.label, 10, IoMr3AttackPlan.INK, true, 80, px > MAP - 80 ? TextFormatAlign.RIGHT : TextFormatAlign.LEFT);
                t.x = px > MAP - 80 ? px - 88 : px + 8;
                t.y = py < 18 ? py + 4 : py - 9;
                map.addChild(t);
            }
            rg.lineStyle(3, IoMr3AttackPlan.INK, 1);
            rg.beginFill(0xFFD83A, 1);
            rg.drawCircle(c, c, 8);
            rg.endFill();
            rg.lineStyle();
        };

        let drawMain = (): void => {
            while (mainBox.numChildren > 0) {
                mainBox.removeChildAt(0);
            }
            let g: Graphics = mainBox.graphics;
            g.clear();
            IoMapUi.roundBox(g, 0, 0, listW, 44, IoMr3AttackPlan.CARD, 1, IoMr3AttackPlan.CARD_EDGE, 6);
            IoMr3AttackPlan.place(mainBox, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_main"), 12, IoMr3AttackPlan.INK, true, 110), 8, 2);
            IoMr3AttackPlan.place(mainBox, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_cells", { "v1": home.d | 0, "v2": home.reach | 0 }), 10, IoMr3AttackPlan.SUB, false, 110), 8, 20);
            let catKey: string = !hasCatapult ? "io_mr3_plan_cat_none" : !catOffered ? "io_mr3_plan_cat_in" : catOn ? "io_mr3_plan_cat_bought" : "io_mr3_plan_cat_out";
            let catCol: number = !hasCatapult ? IoMr3AttackPlan.SUB : !catOffered || catOn ? IoMr3AttackPlan.GREEN : IoMr3AttackPlan.RED;
            let cat: TextField = IoMr3AttackPlan.text(KEYS.Get(catKey), 11, catCol, true, 170, TextFormatAlign.RIGHT);
            IoMr3AttackPlan.place(mainBox, cat, listW - 178, 2);
            IoMr3AttackPlan.army(mainBox, plan.housed, 120, 14, listW - 128, 24);
        };

        let drawCards = (): void => {
            let list: Sprite = pane.content;
            while (list.numChildren > 0) {
                list.removeChildAt(0);
            }
            let i: int = 0;
            for (let p of shown) {
                let on: boolean = p.state == "buy" && ticked[p.baseid];
                let card: Sprite = new Sprite();
                let col: int = (i % 2) | 0;
                let row: int = ((i / 2) | 0);
                card.x = col * (CARD_W + 8);
                card.y = row * (CARD_H + 6);
                IoMapUi.roundBox(card.graphics, 0, 0, CARD_W, CARD_H, on ? IoMr3AttackPlan.CARD_ON : IoMr3AttackPlan.CARD, 1, on ? IoMr3AttackPlan.GOLD : IoMr3AttackPlan.CARD_EDGE, 6);
                let badge: number = p.state == "in" ? IoMr3AttackPlan.GREEN : on ? IoMr3AttackPlan.GOLD : IoMr3AttackPlan.RED;
                IoMapUi.roundBox(card.graphics, 6, 5, 16, 16, badge, 1, -1, 3);
                IoMr3AttackPlan.place(card, IoMapUi.label(p.letter, 10, 0xFFFFFF, true, 16, TextFormatAlign.CENTER), 6, 4);
                IoMr3AttackPlan.place(card, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_sh", { "v1": p.level | 0 }), 11, IoMr3AttackPlan.INK, true, 110), 26, 3);
                let st: string = p.state == "in" ? "io_mr3_plan_in" : on ? "io_mr3_plan_bought" : "io_mr3_plan_canbuy";
                IoMr3AttackPlan.place(card, IoMr3AttackPlan.text(KEYS.Get(st), 9, badge, true, CARD_W - 140, TextFormatAlign.RIGHT), 132, 5);
                IoMr3AttackPlan.place(card, IoMr3AttackPlan.text("(" + (p.x | 0) + ", " + (p.y | 0) + ") · " + KEYS.Get("io_mr3_plan_cells", { "v1": p.d | 0, "v2": p.reach | 0 }), 10, IoMr3AttackPlan.SUB, false, CARD_W - 12), 6, 21);
                IoMr3AttackPlan.army(card, p.housed, 6, 36, CARD_W - 12, 20);
                list.addChild(card);
                i++;
            }
            let rows: int = Math.ceil(shown.length / 2) | 0;
            let end: number = rows * (CARD_H + 6);
            if (farCount > 0 || !shown.length) {
                let t: TextField = IoMr3AttackPlan.text(shown.length ? KEYS.Get("io_mr3_plan_more", { "v1": farCount }) : KEYS.Get("io_mr3_plan_nosh"), 10, IoMr3AttackPlan.SUB, false, listW - 8);
                t.y = end;
                list.addChild(t);
                end += 18;
            }
            pane.refresh(end);
        };

        let drawExt = (): void => {
            while (ext.numChildren > 0) {
                ext.removeChildAt(0);
            }
            let g: Graphics = ext.graphics;
            g.clear();
            IoMapUi.roundBox(g, 0, 0, extW, 186, IoMr3AttackPlan.CARD, 1, IoMr3AttackPlan.CARD_EDGE, 8);
            IoMr3AttackPlan.place(ext, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_extend"), 13, IoMr3AttackPlan.INK, true, 200), 10, 6);
            let cx: number[] = [250, 316, 390];
            IoMr3AttackPlan.place(ext, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_col_past"), 10, IoMr3AttackPlan.SUB, false, 60, TextFormatAlign.RIGHT), cx[0] - 60, 10);
            IoMr3AttackPlan.place(ext, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_col_each"), 10, IoMr3AttackPlan.SUB, false, 80, TextFormatAlign.RIGHT), cx[1] - 80 + 26, 10);
            IoMr3AttackPlan.place(ext, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_col_shiny"), 10, IoMr3AttackPlan.SUB, false, 50, TextFormatAlign.RIGHT), cx[2] - 50 + 28, 10);
            let rows: any[] = [];
            for (let p of shown) {
                if (p.state == "buy") {
                    rows.push({ "what": KEYS.Get("io_mr3_plan_row_sh", { "v1": p.letter, "v2": p.x | 0, "v3": p.y | 0 }), "over": p.over | 0, "each": p.each, "shiny": p.shiny, "on": Boolean(ticked[p.baseid]), "flip": (v: boolean): void => {
                        ticked[p.baseid] = v;
                    } });
                }
            }
            if (catOffered) {
                rows.push({ "what": KEYS.Get("io_mr3_plan_row_cat"), "over": plan.attack.past | 0, "each": plan.catapult.each, "shiny": plan.catapult.shiny, "on": catOn, "flip": (v: boolean): void => {
                    catOn = v;
                } });
            }
            let y: int = 30;
            if (!rows.length) {
                IoMr3AttackPlan.place(ext, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_extend_none"), 11, IoMr3AttackPlan.SUB, false, extW - 20), 10, y + 6);
            }
            for (let r of rows) {
                if (r.on) {
                    IoMapUi.roundBox(g, 6, y - 1, extW - 12, 26, IoMr3AttackPlan.CARD_ON, 1, -1, 4);
                }
                let box: MovieClip = IoMapUi.checkbox(r.what, r.on, (v: boolean): void => {
                    r.flip(v);
                    redraw();
                }, 200);
                box.name = "ioMr3PlanTick" + rows.indexOf(r);
                IoMr3AttackPlan.place(ext, box, 10, y + 2);
                IoMr3AttackPlan.place(ext, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_past", { "v1": r.over }), 11, IoMr3AttackPlan.SUB, false, 60, TextFormatAlign.RIGHT), cx[0] - 60, y + 3);
                IoMr3AttackPlan.place(ext, IoMr3AttackPlan.text(IoMr3AttackPlan.fmt(r.each), 11, IoMr3AttackPlan.INK, true, 80, TextFormatAlign.RIGHT), cx[1] - 80 + 26, y + 3);
                IoMr3AttackPlan.place(ext, IoMr3AttackPlan.text(IoMr3AttackPlan.fmt(r.shiny), 11, IoMr3AttackPlan.INK, false, 50, TextFormatAlign.RIGHT), cx[2] - 50 + 28, y + 3);
                y = (y + 28) | 0;
            }
            let note: TextField = IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_note"), 9, IoMr3AttackPlan.SUB, false, extW - 20);
            note.wordWrap = true;
            note.height = 26;
            IoMr3AttackPlan.place(ext, note, 10, 154);
        };

        let drawPay = (): void => {
            while (pay.numChildren > 0) {
                pay.removeChildAt(0);
            }
            let t: any = total();
            let free: boolean = t.each <= 0 && t.shiny <= 0;
            if (free) {
                payShiny = false;
            }
            IoMr3AttackPlan.place(pay, IoMr3AttackPlan.text(KEYS.Get("io_mr3_plan_paywith"), 13, IoMr3AttackPlan.INK, true, payW), 0, 0);
            let bw: int = ((payW - 8) / 2) | 0;
            let opt = (x: number, chosen: boolean, big: string, small: string, onPick: Function, nm: string): void => {
                let b: Sprite = new Sprite();
                IoMapUi.roundBox(b.graphics, 0, 0, bw, 64, chosen ? 0xFFE680 : 0xFFFAF0, 1, chosen ? 0xA07800 : IoMr3AttackPlan.CARD_EDGE, 8, 2);
                IoMr3AttackPlan.place(b, IoMr3AttackPlan.text(big, 14, IoMr3AttackPlan.INK, true, bw - 8, TextFormatAlign.CENTER), 4, 14);
                IoMr3AttackPlan.place(b, IoMr3AttackPlan.text(small, 10, IoMr3AttackPlan.SUB, false, bw - 8, TextFormatAlign.CENTER), 4, 36);
                b.buttonMode = true;
                b.mouseChildren = false;
                b.name = nm;
                b.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
                    e.stopPropagation();
                    if (!free) {
                        SOUNDS.Play("click1");
                        onPick();
                        redraw();
                    }
                });
                IoMr3AttackPlan.place(pay, b, x, 22);
            };
            opt(0, !payShiny, free ? KEYS.Get("io_mr3_plan_free") : IoMr3AttackPlan.fmt(t.each), free ? KEYS.Get("io_mr3_plan_nothing") : KEYS.Get("io_mr3_plan_ofeach"), (): void => {
                payShiny = false;
            }, "ioMr3PlanPayRes");
            opt(bw + 8, payShiny, KEYS.Get("io_mr3_plan_shiny", { "v1": IoMr3AttackPlan.fmt(t.shiny) }), free ? KEYS.Get("io_mr3_plan_nothing") : KEYS.Get("io_mr3_plan_orshiny"), (): void => {
                payShiny = true;
            }, "ioMr3PlanPayShiny");
            let parts: string = KEYS.Get("io_mr3_plan_parts", { "v1": IoMr3AttackPlan.fmt(plan.attack.each), "v2": IoMr3AttackPlan.fmt(t.each - (Number(plan.attack.each) || 0) - (catOn && catOffered ? Number(plan.catapult.each) || 0 : 0)), "v3": IoMr3AttackPlan.fmt(catOn && catOffered ? plan.catapult.each : 0) });
            let pt: TextField = IoMr3AttackPlan.text(parts, 10, IoMr3AttackPlan.SUB, false, payW);
            IoMr3AttackPlan.place(pay, pt, 0, 92);
            let cancel: MovieClip = IoMapUi.button(KEYS.Get("btn_cancel"), 96, 40, (e: MouseEvent): void => {
                win.close();
            }, "grey", 12);
            cancel.name = "ioMr3PlanCancel";
            IoMr3AttackPlan.place(pay, cancel, 0, 146);
            let label: string = free ? KEYS.Get("io_mr3_plan_attack") : payShiny ? KEYS.Get("io_mr3_plan_attack_shiny", { "v1": IoMr3AttackPlan.fmt(t.shiny) }) : KEYS.Get("io_mr3_plan_attack_each", { "v1": IoMr3AttackPlan.fmt(t.each) });
            let attack: MovieClip = IoMapUi.button(label, payW - 104, 40, (e: MouseEvent): void => {
                IoMr3AttackPlan.confirm(win, plan, t, payShiny, catOn && catOffered, go);
            }, "gold", 13);
            attack.name = "ioMr3PlanAttack";
            IoMr3AttackPlan.place(pay, attack, 104, 146);
        };

        let redraw = (): void => {
            drawMap();
            drawMain();
            drawCards();
            drawExt();
            drawPay();
        };
        redraw();
        GLOBAL.BlockerAdd(GLOBAL._layerTop);
        GLOBAL.ioBackdropCloses(win.close);
        GLOBAL._layerTop.addChild(mc);
        IoWin.fit(mc, W + 16, H + 16);
    }

    /** Attack: paid with resources (all four, each the total) or Shiny, if the player has them. */
    private static confirm(win: any, plan: any, t: any, payShiny: boolean, cat: boolean, go: Function): void {
        let free: boolean = t.each <= 0 && t.shiny <= 0;
        let params: any = null;
        if (!free) {
            if (payShiny) {
                if (t.shiny > BASE._credits.Get()) {
                    win.close();
                    POPUPS.DisplayGetShiny();
                    return;
                }
                params = { "shiny": t.shiny };
            } else {
                for (let i: int = 1; i <= 4; i++) {
                    let have: SecNum = GLOBAL._resources["r" + i];
                    if (!have || have.Get() < t.each) {
                        // (short of a resource: Shiny instead, a button away, as the old cost popup offered)
                        GLOBAL.Message(KEYS.Get("io_mr3_plan_needres", { "v1": IoMr3AttackPlan.fmt(t.each), "v2": IoMr3AttackPlan.fmt(t.shiny) }), KEYS.Get("btn_useshiny", { "v1": IoMr3AttackPlan.fmt(t.shiny) }), (): void => {
                            IoMr3AttackPlan.confirm(win, plan, t, true, cat, go);
                        });
                        return;
                    }
                }
                for (let i: int = 1; i <= 4; i++) {
                    let have: SecNum = GLOBAL._resources["r" + i];
                    GLOBAL._resources["r" + i] = new SecNum(have.Get() - t.each);
                }
                params = { "resources": [t.each, t.each, t.each, t.each] };
            }
            if (t.ext.length) {
                params.ext = t.ext;
            }
            if (cat) {
                params.cat = 1;
            }
        }
        win.close();
        go(params, t.ext.join(","));
    }
}
