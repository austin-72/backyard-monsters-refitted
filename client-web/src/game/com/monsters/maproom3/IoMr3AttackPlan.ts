import * as as3 from "as3";
import { int } from "as3";
import { Bitmap, BitmapData, GradientType, Graphics, MovieClip, Shape, Sprite } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { ColorMatrixFilter, DropShadowFilter, GlowFilter } from "flash/filters";
import { Matrix, Point } from "flash/geom";
import { TextField, TextFormatAlign } from "flash/text";
import { getTimer } from "flash/utils";
import { BASE, CREATURELOCKER, CasinoUI, EnumYardType, GLOBAL, ImageCache, IoMapUi, IoMr3Minimap, IoMr3Relief, IoScrollPane, IoWin, KEYS, MapRoom3AssetCache, MapRoom3Cell, MapRoomManager, PLEASEWAIT, POPUPS, SOUNDS, SecNum, URLLoaderApi, frame_CLIP, icon_costs_short } from "@game";

/**
 * Inferno-only (21 December, the user's "Build 9", from the attack-confirmation previews): before an attack leaves Map
 * Room 3, what it will be. Everything comes from the server (worldmapv3/ioplan: services/maproom/v3/ioMr3.ts,
 * mr3AttackPlan), which charges the same when the attack loads (baseModeAttack: `ext`, `cat`). `go(params, ext)` gets
 * the attack's cost parameters (null: nothing to pay) and the bought strongholds' base ids ("a,b"), for the army.
 *
 * (Later that night, the user's "make the attack popup look nicer", points 1, 2, 3, 4, 5 and 7:)
 *  1. the game's own window (frame_CLIP, the old cost popup's parchment), the game's cost tiles (icon_costs_short) and
 *     buttons;
 *  2. the map as Map Room 3 looks: its ground and lava (the minimap's picture, IoMr3Minimap.ioLastTerrain) shaded as the
 *     map is (IoMr3Relief), the places' own pictures as markers (the main yard, the strongholds, the target), reach as
 *     soft glowing circles;
 *  3. only what there is: no strongholds and nothing to buy, a short window; strongholds but nothing to buy, no "Extend
 *     reach" box;
 *  4. monsters as portraits with their count on a badge (the name on hover); the price on the game's resource tiles, red
 *     where you haven't enough, and the Shiny picture;
 *  5. the Catapult's picture and the weapons it would fire (Marilyn Monstroe, Candy Jars, Sulfur Bomb, at its level),
 *     greyed when it can't fire;
 *  7. pointing at a stronghold (its card or its tick) lights it up on the map; ticking one grows its reach out to the
 *     target; the window opens with a short zoom; the target pulses.
 */
export class IoMr3AttackPlan {
    private static readonly INK: number = 0x2A1A0E;
    private static readonly SUB: number = 0x5A3A1F;
    private static readonly GREEN: number = 0x2F7A12;
    private static readonly RED: number = 0xB8321A;
    private static readonly GOLD: number = 0xD09000;
    private static readonly FAR: number = 0x8A7458;
    private static readonly CARD: number = 0xF6E4BE;
    private static readonly CARD_ON: number = 0xFFEFAE;
    private static readonly CARD_EDGE: number = 0xA8773F;

    private static readonly MAP: int = 240;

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

    // ---- small helpers --------------------------------------------------------------------------------------------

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

    /** A picture from the game's art, fitted in w x h (kept in proportion), centred there. */
    private static picture(path: string, w: number, h: number, grey: boolean = false): Sprite {
        let s: Sprite = new Sprite();
        s.mouseChildren = false;
        let put = (bmd: BitmapData): void => {
            if (!bmd) {
                return;
            }
            let b: Bitmap = new Bitmap(bmd);
            b.smoothing = true;
            let k: number = Math.min(w / Math.max(1, b.width), h / Math.max(1, b.height));
            b.scaleX = b.scaleY = k;
            b.x = (w - b.width) / 2;
            b.y = (h - b.height) / 2;
            s.addChild(b);
        };
        // (Map Room 3's own pictures, already loaded while the map is open)
        let cached: BitmapData = null;
        try {
            if (path.indexOf("worldmap/") == 0 && MapRoom3AssetCache.instance) {
                cached = MapRoom3AssetCache.instance.GetAsset(path) || MapRoom3AssetCache.instance.GetAsset(path.replace("worldmap/inferno/", "worldmap/"));
            }
        } catch (e) {
            cached = null;
        }
        if (cached) {
            put(cached);
        } else {
            ImageCache.GetImageWithCallBack(path, (key: string, bmd: BitmapData, args: any[] = null): void => {
                put(bmd);
            }, true, 1);
        }
        if (grey) {
            s.filters = [new ColorMatrixFilter([0.33, 0.33, 0.33, 0, 0, 0.33, 0.33, 0.33, 0, 0, 0.33, 0.33, 0.33, 0, 0, 0, 0, 0, 0.55, 0])];
        }
        return s;
    }

    /** The shortest way round the map's wrap. */
    private static wrap(d: number, size: int): number {
        d = ((d % size) + size) % size;
        return d > size / 2 ? d - size : d;
    }

    /** A place's picture on Map Room 3. */
    private static cellPicture(cell: MapRoom3Cell): string {
        let t: int = cell.cellType;
        if (t == EnumYardType.PLAYER) {
            return "worldmap/inferno/icons/player_base.png";
        }
        if (t == EnumYardType.RESOURCE) {
            return "worldmap/inferno/icons/resource_cell.png";
        }
        if (t == EnumYardType.STRONGHOLD) {
            return "worldmap/inferno/icons/guard_tower.png";
        }
        if (t == EnumYardType.FORTIFICATION) {
            return "worldmap/inferno/icons/fortification_v2.png";
        }
        try {
            let p: string = MapRoom3AssetCache.ioWildMonsterBase(cell.wildMonsterTribeId);
            if (p) {
                return p.indexOf("worldmap/inferno/") == 0 ? p : p.replace("worldmap/", "worldmap/inferno/");
            }
        } catch (e) {}
        return "worldmap/inferno/icons/wild_monster_base_v2.png";
    }

    // ---- the window -----------------------------------------------------------------------------------------------

    private static open(cell: MapRoom3Cell, plan: any, go: Function): void {
        const C = IoMr3AttackPlan;
        const MAP: int = C.MAP;
        let home: any = plan.home || {};
        let shs: any[] = (plan.strongholds || []).slice();
        let letters: string = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        let shown: any[] = shs.filter((p: any): boolean => p.state != "far");
        let farCount: int = (shs.length - shown.length) | 0;
        shown.forEach((p: any, i: int): void => {
            p.letter = letters.charAt(i % 26);
            p.grow = 0;
        });
        let catLevel: int = (GLOBAL._playerCatapultLevel ? GLOBAL._playerCatapultLevel.Get() : 0) | 0;
        let hasCatapult: boolean = catLevel > 0;
        let catOffered: boolean = hasCatapult && !(plan.catapult && (plan.catapult.inRange | 0) == 1);
        let buyable: any[] = shown.filter((p: any): boolean => p.state == "buy");
        let rowsCount: int = (buyable.length + (catOffered ? 1 : 0)) | 0;
        // (3: only what there is)
        let compact: boolean = shown.length == 0 && rowsCount == 0;
        const W: int = compact ? 680 : 820;
        let byTop: int = 86;
        let bottomY: int = (byTop + MAP + 12) | 0;
        let extH: int = rowsCount > 0 ? (40 + rowsCount * 30 + 30) | 0 : 0;
        let payColH: int = 170;
        let H: int = compact ? (byTop + MAP + 20) | 0 : rowsCount > 0 ? (bottomY + Math.max(extH, payColH) + 18) | 0 : (bottomY + 66 + 18) | 0;
        let left: int = (-W / 2) | 0;
        let top: int = (-H / 2) | 0;

        let ticked: any = {};
        let catOn: boolean = false;
        let payShiny: boolean = false;
        let hover: string = "";

        let mc: MovieClip = new MovieClip();
        mc.name = "ioMr3Plan";
        // (7: the window zooms in from its middle)
        let inner: Sprite = new Sprite();
        mc.addChild(inner);
        let win: any = { "mc": mc, "closed": false, "close": null };
        C.s_win = win;
        let born: number = getTimer();
        // (1: the game's own window: the old cost popup's)
        let fr: frame_CLIP = new frame_CLIP();
        fr.width = W;
        fr.height = H;
        fr.x = left;
        fr.y = top;
        inner.addChild(fr);
        fr.Setup(true, (e: any = null): void => {
            win.close();
        });
        let ox: int = (left + 22) | 0;
        // the target's own picture, its name and where it is
        C.place(inner, C.picture(C.cellPicture(cell), 54, 50), ox - 2, top + 16);
        let name: string = String(cell.name || "").replace(/^\[[^\]]{1,12}\]\s*/, "");
        let title: TextField = CasinoUI.label(KEYS.Get("io_mr3_plan_title", { "v1": name }), 24, 0x3A1D0B, false, W - 160, TextFormatAlign.LEFT, "Groboldov");
        title.height = 36;
        GLOBAL.ioFitText(title, 14);
        C.place(inner, title, ox + 60, top + 18);
        C.place(inner, C.text(KEYS.Get("io_mr3_plan_where", { "v1": cell.cellX, "v2": cell.cellY, "v3": home.d | 0, "v4": home.reach | 0 }), 12, C.SUB, false, W - 160), ox + 62, top + 52);

        // the tip (4: a monster's name, 5: a weapon's)
        let tip: Sprite = new Sprite();
        tip.mouseEnabled = false;
        tip.mouseChildren = false;
        tip.visible = false;
        let tipText: TextField = IoMapUi.label("", 11, 0xFFF4DE, true, 200);
        tip.addChild(tipText);
        let showTip = (o: Sprite, t: string): void => {
            tipText.text = t;
            tipText.width = Math.min(240, t.length * 7.4 + 14);
            let g: Graphics = tip.graphics;
            g.clear();
            IoMapUi.roundBox(g, -6, -3, tipText.width + 4, 22, 0x2A1A0E, 0.92, 0xD09000, 5);
            let p: Point = inner.globalToLocal(o.localToGlobal(new Point(0, 0)));
            tip.x = p.x;
            tip.y = p.y - 24;
            tip.visible = true;
            inner.addChild(tip);
        };
        let hideTip = (e: any = null): void => {
            tip.visible = false;
        };
        let tipOn = (o: Sprite, t: string): void => {
            o.addEventListener(MouseEvent.ROLL_OVER, (e: MouseEvent): void => {
                showTip(o, t);
            });
            o.addEventListener(MouseEvent.ROLL_OUT, hideTip);
        };

        /** 4: a monster's portrait with its count on a badge, its name on hover. */
        let portrait = (id: string, n: number, size: int): Sprite => {
            let s: Sprite = new Sprite();
            let back: Shape = new Shape();
            IoMapUi.roundBox(back.graphics, 0, 0, size, size, 0xE8CFA0, 1, 0xB08850, 6);
            s.addChild(back);
            ImageCache.GetImageWithCallBack("monsters/" + id + "-small.png", (key: string, bmd: BitmapData, args: any[] = null): void => {
                let b: Bitmap = new Bitmap(bmd);
                b.smoothing = true;
                let k: number = Math.min((size - 2) / Math.max(1, b.width), (size - 2) / Math.max(1, b.height));
                b.scaleX = b.scaleY = k;
                b.x = (size - b.width) / 2;
                b.y = (size - b.height) / 2;
                s.addChildAt(b, 1);
            }, true, 1);
            let t: string = String(n);
            let bw: number = Math.max(16, t.length * 6.5 + 8);
            let badge: Shape = new Shape();
            IoMapUi.roundBox(badge.graphics, size - bw + 4, size - 12, bw, 15, 0x2A1A0E, 0.9, 0xD09000, 7);
            s.addChild(badge);
            let tf: TextField = IoMapUi.label(t, 10, 0xFFFFFF, true, bw, TextFormatAlign.CENTER);
            tf.x = size - bw + 4;
            tf.y = size - 13;
            s.addChild(tf);
            let nm: string = id;
            try {
                let c: any = CREATURELOCKER._creatures[id];
                nm = c && c.name ? KEYS.Get(String(c.name)) : id;
            } catch (e) {}
            tipOn(s, nm + " × " + t);
            return s;
        };
        let army = (parent: Sprite, housed: any, x: number, y: number, w: number, size: int): void => {
            let at: number = x;
            let ids: string[] = [];
            for (let id in housed || {}) {
                if ((Number(housed[id]) | 0) > 0) {
                    ids.push(id);
                }
            }
            if (!ids.length) {
                C.place(parent, C.text(KEYS.Get("io_mr3_plan_noarmy"), 11, C.SUB, false, w), x, y + size / 2 - 8);
                return;
            }
            for (let id of ids) {
                if (at + size > x + w) {
                    C.place(parent, C.text("…", 14, C.SUB, true, 20), at, y + size / 2 - 10);
                    break;
                }
                C.place(parent, portrait(id, Number(housed[id]) | 0, size), at, y);
                at += size + 8;
            }
        };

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

        // ---- 2: the map ----
        let mapX: int = ox;
        let mapY: int = (top + byTop) | 0;
        let map: Sprite = new Sprite();
        C.place(inner, map, mapX, mapY);
        let c: number = MAP / 2;
        let mapW: int = 400;
        let mapH: int = 400;
        try {
            let wd: any = (MapRoomManager.instance as any).ioMr3 ? (MapRoomManager.instance as any).ioMr3.m_MapData : null;
            if (wd && wd.mapWidth > 0) {
                mapW = wd.mapWidth | 0;
                mapH = wd.mapHeight | 0;
            }
        } catch (e) {}
        let pos = (x: number, y: number): any => {
            return { "dx": C.wrap(x - cell.cellX, mapW), "dy": C.wrap(y - cell.cellY, mapH) };
        };
        // the scale: the places shown and their reach fit
        let most: number = 10;
        let consider = (x: number, y: number, reach: number): void => {
            let q: any = pos(x, y);
            most = Math.max(most, Math.max(Math.abs(q.dx), Math.abs(q.dy)) + reach * 0.75);
        };
        consider(home.x | 0, home.y | 0, home.reach | 0);
        for (let p of shown) {
            consider(p.x | 0, p.y | 0, p.reach | 0);
        }
        let k: number = Math.min(9, (c - 14) / most);
        // the ground: Map Room 3's own picture of it, its lava and its heights' shading, round the target
        let ground: Shape = new Shape();
        map.addChild(ground);
        let gg: Graphics = ground.graphics;
        let terrain: BitmapData = IoMr3Minimap.ioLastTerrain;
        let gx: number = c - (cell.cellX + 0.5) * k;
        let gy: number = c - (cell.cellY + 0.5) * k;
        if (terrain) {
            let m: Matrix = new Matrix();
            m.scale(k, k);
            m.translate(gx, gy);
            gg.beginBitmapFill(terrain, m, true, true);
            gg.drawRect(0, 0, MAP, MAP);
            gg.endFill();
        } else {
            gg.beginFill(0x3A1E14, 1);
            gg.drawRect(0, 0, MAP, MAP);
            gg.endFill();
        }
        try {
            IoMr3Relief.fill(gg, 0, 0, MAP, MAP, k / 104, k / 50, gx, gy);
        } catch (e) {}
        // (a faint grid of the cells, where they are big enough to see)
        if (k >= 6) {
            gg.lineStyle(1, 0x000000, 0.07);
            let x0: number = gx % k;
            for (let x: number = x0; x < MAP; x += k) {
                gg.moveTo(x, 0);
                gg.lineTo(x, MAP);
            }
            let y0: number = gy % k;
            for (let y: number = y0; y < MAP; y += k) {
                gg.moveTo(0, y);
                gg.lineTo(MAP, y);
            }
            gg.lineStyle();
        }
        // a dusk over the edges, so the middle stands out
        let vig: Shape = new Shape();
        let vm: Matrix = new Matrix();
        vm.createGradientBox(MAP, MAP, 0, 0, 0);
        vig.graphics.beginGradientFill(GradientType.RADIAL, [0x000000, 0x000000], [0, 0.45], [120, 255], vm);
        vig.graphics.drawRect(0, 0, MAP, MAP);
        vig.graphics.endFill();
        map.addChild(vig);
        let rings: Sprite = new Sprite();
        map.addChild(rings);
        let marks: Sprite = new Sprite();
        map.addChild(marks);
        let mask: Shape = new Shape();
        mask.graphics.beginFill(0);
        mask.graphics.drawRoundRect(0, 0, MAP, MAP, 18, 18);
        mask.graphics.endFill();
        map.addChild(mask);
        map.mask = mask;
        let rim: Shape = new Shape();
        IoMapUi.roundBox(rim.graphics, 0, 0, MAP, MAP, 0, 0, 0x6B4423, 9, 3);
        C.place(inner, rim, mapX, mapY);
        rim.filters = [new DropShadowFilter(2, 90, 0, 0.35, 6, 6, 1, 2)];

        // the places' pictures (drawn once)
        let spot = (x: number, y: number): Point => {
            let q: any = pos(x, y);
            return new Point(c + q.dx * k, c + q.dy * k);
        };
        let markerAt = (path: string, x: number, y: number, label: string, size: int): void => {
            let at: Point = spot(x, y);
            let px: number = Math.max(size / 2 + 2, Math.min(MAP - size / 2 - 2, at.x));
            let py: number = Math.max(size / 2 + 2, Math.min(MAP - size / 2 - 2, at.y));
            let pic: Sprite = C.picture(path, size, size);
            pic.x = px - size / 2;
            pic.y = py - size / 2;
            pic.filters = [new DropShadowFilter(2, 90, 0, 0.6, 4, 4, 1, 2)];
            marks.addChild(pic);
            if (label) {
                let t: TextField = IoMapUi.label(label, 10, 0xFFF4DE, true, 90, TextFormatAlign.CENTER);
                t.x = px - 45;
                // (above the picture when it stands above the target, so it never sits on the target)
                t.y = py < c - 4 ? Math.max(0, py - size / 2 - 14) : Math.min(MAP - 16, py + size / 2 - 3);
                t.filters = [new GlowFilter(0x1A0C06, 1, 4, 4, 6, 2)];
                marks.addChild(t);
            }
        };
        markerAt("worldmap/inferno/icons/player_base.png", home.x | 0, home.y | 0, KEYS.Get("io_mr3_plan_main"), 30);
        for (let p of shown) {
            markerAt("worldmap/inferno/icons/guard_tower.png", p.x | 0, p.y | 0, p.letter, 26);
        }
        let targetPic: Sprite = C.picture(C.cellPicture(cell), 34, 34);
        targetPic.x = c - 17;
        targetPic.y = c - 17;
        targetPic.filters = [new GlowFilter(0xFFD83A, 0.9, 10, 10, 2, 2)];
        marks.addChild(targetPic);

        /** The reach circles, soft and glowing; ticked ones grow out to the target; the one pointed at lit up. */
        let drawRings = (): void => {
            while (rings.numChildren > 0) {
                rings.removeChildAt(0);
            }
            let ring = (x: number, y: number, r: number, col: number, strong: boolean, lit: boolean, faint: boolean): void => {
                let at: Point = spot(x, y);
                let s: Shape = new Shape();
                let g: Graphics = s.graphics;
                let rad: number = Math.max(6, r * k);
                let m: Matrix = new Matrix();
                m.createGradientBox(rad * 2, rad * 2, 0, at.x - rad, at.y - rad);
                g.beginGradientFill(GradientType.RADIAL, [col, col], faint ? [0, 0.05] : [0.04, strong ? 0.3 : 0.16], [0, 255], m);
                g.lineStyle(lit ? 3 : 2, col, faint ? 0.45 : 0.95);
                g.drawCircle(at.x, at.y, rad);
                g.endFill();
                g.lineStyle(1.5, col, faint ? 0.35 : 0.8);
                g.moveTo(at.x, at.y);
                g.lineTo(c, c);
                s.filters = faint ? [] : [new GlowFilter(col, lit ? 1 : 0.7, lit ? 14 : 8, lit ? 14 : 8, 2, 2)];
                rings.addChild(s);
            };
            let homeIn: boolean = (plan.attack.past | 0) == 0 || (home.d | 0) <= (home.reach | 0);
            ring(home.x | 0, home.y | 0, home.reach | 0, (home.d | 0) <= (home.reach | 0) ? C.GREEN : C.RED, true, hover == "home", false);
            for (let p of shs) {
                if (p.state == "far") {
                    continue;
                }
                let on: boolean = p.state == "buy" && ticked[p.baseid];
                let r: number = (p.reach | 0) + ((p.d | 0) - (p.reach | 0)) * (p.grow || 0);
                ring(p.x | 0, p.y | 0, r, p.state == "in" ? C.GREEN : on ? C.GOLD : C.RED, p.state == "in" || on, hover == p.baseid, false);
            }
            void homeIn;
        };

        // ---- the main yard: its army, its Catapult (5) ----
        let colX: int = (mapX + MAP + 16) | 0;
        let colW: int = (left + W - 22 - colX) | 0;
        let mainBox: Sprite = new Sprite();
        C.place(inner, mainBox, colX, mapY);
        const MAIN_H: int = 74;
        let drawMain = (): void => {
            while (mainBox.numChildren > 0) {
                mainBox.removeChildAt(0);
            }
            let g: Graphics = mainBox.graphics;
            g.clear();
            IoMapUi.roundBox(g, 0, 0, colW, MAIN_H, C.CARD, 1, C.CARD_EDGE, 8, 1.5);
            C.place(mainBox, C.picture("worldmap/inferno/icons/player_base.png", 24, 22), 8, 5);
            C.place(mainBox, C.text(KEYS.Get("io_mr3_plan_main"), 13, C.INK, true, 130), 36, 4);
            C.place(mainBox, C.text(KEYS.Get("io_mr3_plan_cells", { "v1": home.d | 0, "v2": home.reach | 0 }), 10, C.SUB, false, 130), 36, 21);
            army(mainBox, plan.housed, 10, 36, colW - 230, 32);
            // the Catapult and its weapons, greyed when it can't fire
            let cw: int = 210;
            let cx: number = colW - cw - 8;
            IoMapUi.roundBox(g, cx, 6, cw, MAIN_H - 12, 0xEAD3A6, 1, -1, 6);
            let fires: boolean = hasCatapult && (!catOffered || catOn);
            let catKey: string = !hasCatapult ? "io_mr3_plan_cat_none" : !catOffered ? "io_mr3_plan_cat_in" : catOn ? "io_mr3_plan_cat_bought" : "io_mr3_plan_cat_out";
            let catCol: number = !hasCatapult ? C.SUB : fires ? C.GREEN : C.RED;
            C.place(mainBox, C.picture("buildingthumbs/51." + Math.max(1, Math.min(3, catLevel)) + ".png", 40, 40, !fires), cx + 4, 10);
            C.place(mainBox, C.text(KEYS.Get(catKey), 11, catCol, true, cw - 52), cx + 48, 8);
            if (hasCatapult) {
                let wpn: any[] = [["siegebuttons/decoy.png", KEYS.Get("#w_decoy#")], ["siegebuttons/jars.png", KEYS.Get("#w_jars#")], ["bombbuttons/sulfur" + Math.max(1, Math.min(4, catLevel)) + ".png", KEYS.Get("io_t3k_sulfur_bomb")]];
                let wx: number = cx + 48;
                for (let w of wpn) {
                    let pic: Sprite = C.picture(String(w[0]), 30, 30, !fires);
                    let hold: Sprite = new Sprite();
                    IoMapUi.roundBox(hold.graphics, -1, -1, 32, 32, 0x2A1A0E, fires ? 0.85 : 0.35, -1, 5);
                    hold.addChild(pic);
                    tipOn(hold, String(w[1]) + (fires ? "" : " · " + KEYS.Get("io_mr3_plan_cat_out")));
                    C.place(mainBox, hold, wx, 30);
                    wx += 36;
                }
            }
        };

        // ---- the strongholds ----
        let pane: IoScrollPane = null;
        const CARD_H: int = 74;
        let cardW: int = ((colW - 8) / 2) | 0;
        if (shown.length > 0 || farCount > 0) {
            pane = new IoScrollPane(colW + 4, MAP - MAIN_H - 8);
            C.place(inner, pane, colX, mapY + MAIN_H + 8);
        }
        let drawCards = (): void => {
            if (!pane) {
                return;
            }
            let list: Sprite = pane.content;
            while (list.numChildren > 0) {
                list.removeChildAt(0);
            }
            let i: int = 0;
            for (let p of shown) {
                let on: boolean = p.state == "buy" && ticked[p.baseid];
                let lit: boolean = hover == p.baseid;
                let card: Sprite = new Sprite();
                card.x = (i % 2) * (cardW + 8);
                card.y = ((i / 2) | 0) * (CARD_H + 6);
                let badge: number = p.state == "in" ? C.GREEN : on ? C.GOLD : C.RED;
                IoMapUi.roundBox(card.graphics, 0, 0, cardW, CARD_H, on ? C.CARD_ON : C.CARD, 1, lit ? badge : on ? C.GOLD : C.CARD_EDGE, 8, lit ? 2.5 : 1.5);
                C.place(card, C.picture("worldmap/inferno/icons/guard_tower.png", 22, 22), 6, 4);
                IoMapUi.roundBox(card.graphics, 22, 16, 14, 14, badge, 1, 0xFFFFFF, 4, 1);
                C.place(card, IoMapUi.label(p.letter, 9, 0xFFFFFF, true, 14, TextFormatAlign.CENTER), 22, 15);
                C.place(card, C.text(KEYS.Get("io_mr3_plan_sh", { "v1": p.level | 0 }), 12, C.INK, true, 110), 40, 3);
                C.place(card, C.text("(" + (p.x | 0) + ", " + (p.y | 0) + ") · " + KEYS.Get("io_mr3_plan_cells", { "v1": p.d | 0, "v2": p.reach | 0 }), 10, C.SUB, false, cardW - 46), 40, 19);
                // a chip: goes, bought, can buy
                let st: string = KEYS.Get(p.state == "in" ? "io_mr3_plan_in" : on ? "io_mr3_plan_bought" : "io_mr3_plan_canbuy");
                let chipW: number = Math.min(cardW - 120, st.length * 6 + 14);
                IoMapUi.roundBox(card.graphics, cardW - chipW - 6, 5, chipW, 15, badge, 1, -1, 7);
                let chip: TextField = C.text(st, 8, 0xFFFFFF, true, chipW, TextFormatAlign.CENTER);
                C.place(card, chip, cardW - chipW - 6, 5);
                army(card, p.housed, 8, 38, cardW - 16, 30);
                card.addEventListener(MouseEvent.ROLL_OVER, (e: MouseEvent): void => {
                    hover = p.baseid;
                    drawRings();
                });
                card.addEventListener(MouseEvent.ROLL_OUT, (e: MouseEvent): void => {
                    if (hover == p.baseid) {
                        hover = "";
                        drawRings();
                    }
                });
                list.addChild(card);
                i++;
            }
            let end: number = Math.ceil(shown.length / 2) * (CARD_H + 6);
            if (farCount > 0) {
                let t: TextField = C.text(KEYS.Get("io_mr3_plan_more", { "v1": farCount }), 10, C.SUB, false, colW - 8);
                t.y = end;
                list.addChild(t);
                end += 18;
            }
            pane.refresh(end);
        };

        // ---- extend reach (3: only when there is something to buy) ----
        let ext: Sprite = new Sprite();
        let extW: int = (W - 44 - 300) | 0;
        if (rowsCount > 0) {
            C.place(inner, ext, ox, top + bottomY);
        }
        let drawExt = (): void => {
            if (rowsCount == 0) {
                return;
            }
            while (ext.numChildren > 0) {
                ext.removeChildAt(0);
            }
            let g: Graphics = ext.graphics;
            g.clear();
            IoMapUi.roundBox(g, 0, 0, extW, extH, C.CARD, 1, C.CARD_EDGE, 8, 1.5);
            C.place(ext, C.text(KEYS.Get("io_mr3_plan_extend"), 14, C.INK, true, 220), 12, 7);
            let cx: number[] = [extW - 190, extW - 100, extW - 14];
            C.place(ext, C.text(KEYS.Get("io_mr3_plan_col_past"), 10, C.SUB, true, 70, TextFormatAlign.RIGHT), cx[0] - 70, 12);
            C.place(ext, C.text(KEYS.Get("io_mr3_plan_col_each"), 10, C.SUB, true, 86, TextFormatAlign.RIGHT), cx[1] - 86, 12);
            C.place(ext, C.text(KEYS.Get("io_mr3_plan_col_shiny"), 10, C.SUB, true, 70, TextFormatAlign.RIGHT), cx[2] - 70, 12);
            let rows: any[] = [];
            for (let p of buyable) {
                rows.push({ "id": p.baseid, "what": KEYS.Get("io_mr3_plan_row_sh", { "v1": p.letter, "v2": p.x | 0, "v3": p.y | 0 }), "over": p.over | 0, "each": p.each, "shiny": p.shiny, "on": Boolean(ticked[p.baseid]), "flip": (v: boolean): void => {
                    ticked[p.baseid] = v;
                } });
            }
            if (catOffered) {
                rows.push({ "id": "cat", "what": KEYS.Get("io_mr3_plan_row_cat"), "over": plan.attack.past | 0, "each": plan.catapult.each, "shiny": plan.catapult.shiny, "on": catOn, "flip": (v: boolean): void => {
                    catOn = v;
                } });
            }
            let y: int = 36;
            let have = (n: number): boolean => {
                for (let i: int = 1; i <= 4; i++) {
                    let r: SecNum = GLOBAL._resources["r" + i];
                    if (!r || r.Get() < n) {
                        return false;
                    }
                }
                return true;
            };
            for (let r of rows) {
                let row: Sprite = new Sprite();
                IoMapUi.roundBox(row.graphics, 0, 0, extW - 16, 26, r.on ? C.CARD_ON : 0xFFFFFF, r.on ? 1 : 0.0001, r.on ? C.GOLD : -1, 5);
                let box: MovieClip = IoMapUi.checkbox(r.what, r.on, (v: boolean): void => {
                    r.flip(v);
                    SOUNDS.Play("click1");
                    redraw();
                }, 230);
                box.name = "ioMr3PlanTick" + rows.indexOf(r);
                C.place(row, box, 6, 4);
                C.place(row, C.text(KEYS.Get("io_mr3_plan_past", { "v1": r.over }), 11, C.SUB, false, 70, TextFormatAlign.RIGHT), cx[0] - 70 - 8, 5);
                C.place(row, C.text(C.fmt(r.each), 11, have(r.each) ? C.INK : C.RED, true, 86, TextFormatAlign.RIGHT), cx[1] - 86 - 8, 5);
                C.place(row, C.text(C.fmt(r.shiny), 11, C.INK, false, 70, TextFormatAlign.RIGHT), cx[2] - 70 - 8, 5);
                if (r.id != "cat") {
                    row.addEventListener(MouseEvent.ROLL_OVER, (e: MouseEvent): void => {
                        hover = r.id;
                        drawRings();
                    });
                    row.addEventListener(MouseEvent.ROLL_OUT, (e: MouseEvent): void => {
                        if (hover == r.id) {
                            hover = "";
                            drawRings();
                        }
                    });
                }
                C.place(ext, row, 8, y);
                y = (y + 30) | 0;
            }
            let note: TextField = C.text(KEYS.Get("io_mr3_plan_note"), 9, C.SUB, false, extW - 24);
            note.wordWrap = true;
            note.height = 26;
            C.place(ext, note, 12, y + 2);
        };

        // ---- paying ----
        let pay: Sprite = new Sprite();
        let payX: number;
        let payY: number;
        let payW: number;
        let wide: boolean = !compact && rowsCount == 0;
        if (compact) {
            payX = colX;
            payY = mapY + MAIN_H + 10;
            payW = colW;
        } else if (wide) {
            payX = ox;
            payY = top + bottomY;
            payW = W - 44;
        } else {
            payX = left + W - 22 - 300;
            payY = top + bottomY;
            payW = 300;
        }
        C.place(inner, pay, payX, payY);
        /** The game's resource tiles (their Inferno pictures), red where you haven't enough. */
        let resTiles = (parent: Sprite, x: number, y: number, each: number, scale: number): void => {
            for (let i: int = 1; i <= 4; i++) {
                let tile: icon_costs_short = new icon_costs_short();
                tile.gotoAndStop(i + 6);
                let r: SecNum = GLOBAL._resources["r" + i];
                let enough: boolean = Boolean(r) && r.Get() >= each;
                if (tile.tTitle) {
                    tile.tTitle.text = "";
                }
                if (tile.tValue) {
                    tile.tValue.htmlText = "<b><font color=\"#" + (enough ? "2A1A0E" : "C0200A") + "\">" + GLOBAL.FormatNumber(each) + "</font></b>";
                }
                tile.scaleX = tile.scaleY = scale;
                tile.mouseEnabled = false;
                tile.mouseChildren = false;
                C.place(parent, tile, x + (i - 1) * (tile.width + 3), y);
            }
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
            let opt = (x: number, y: number, w: number, h: number, chosen: boolean, fill: Function, onPick: Function, nm: string): void => {
                let b: Sprite = new Sprite();
                IoMapUi.roundBox(b.graphics, 0, 0, w, h, chosen ? 0xFFE680 : 0xFFF8EA, 1, chosen ? 0xB08000 : C.CARD_EDGE, 8, chosen ? 2.5 : 1.5);
                if (chosen) {
                    b.filters = [new GlowFilter(0xFFC830, 0.6, 8, 8, 2, 2)];
                }
                fill(b, w, h);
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
                C.place(pay, b, x, y);
            };
            let resFill = (b: Sprite, w: number, h: number): void => {
                if (free) {
                    C.place(b, C.text(KEYS.Get("io_mr3_plan_free"), 18, C.GREEN, true, w, TextFormatAlign.CENTER), 0, h / 2 - 20);
                    C.place(b, C.text(KEYS.Get("io_mr3_plan_nothing"), 10, C.SUB, false, w, TextFormatAlign.CENTER), 0, h / 2 + 2);
                    return;
                }
                let holder: Sprite = new Sprite();
                resTiles(holder, 0, 0, t.each, 0.62);
                holder.x = Math.max(4, (w - holder.width) / 2);
                holder.y = Math.max(4, (h - holder.height) / 2);
                b.addChild(holder);
            };
            let shinyFill = (b: Sprite, w: number, h: number): void => {
                let pic: Sprite = C.picture("missionicon/icon_shiny.png", 30, 26, free);
                C.place(b, pic, w / 2 - 15, h / 2 - 22);
                let enough: boolean = BASE._credits && BASE._credits.Get() >= t.shiny;
                C.place(b, C.text(KEYS.Get("io_mr3_plan_shiny", { "v1": C.fmt(t.shiny) }), 13, free ? C.SUB : enough ? C.INK : C.RED, true, w, TextFormatAlign.CENTER), 0, h / 2 + 4);
            };
            // (22 December: the alliance's Conquest, a quarter off every price here (the server's: plan.off))
            let payWith: string = KEYS.Get("io_mr3_plan_paywith") + (!free && (plan.off | 0) > 0 ? "  ·  " + KEYS.Get("io_mr3_plan_conquest", { "v1": plan.off | 0 }) : "");
            let label: string = free ? KEYS.Get("io_mr3_plan_attack") : payShiny ? KEYS.Get("io_mr3_plan_attack_shiny", { "v1": C.fmt(t.shiny) }) : KEYS.Get("io_mr3_plan_attack_each", { "v1": C.fmt(t.each) });
            let catEach: number = catOn && catOffered ? Number(plan.catapult.each) || 0 : 0;
            let parts: string = KEYS.Get("io_mr3_plan_parts", { "v1": C.fmt(plan.attack.each), "v2": C.fmt(t.each - (Number(plan.attack.each) || 0) - catEach), "v3": C.fmt(catEach) });
            let big: string = free ? KEYS.Get("io_mr3_plan_free") : payShiny ? KEYS.Get("io_mr3_plan_shiny", { "v1": C.fmt(t.shiny) }) : KEYS.Get("io_mr3_plan_total_each", { "v1": C.fmt(t.each) });
            let buttons = (x: number, y: number, w: number): void => {
                let cancel: MovieClip = IoMapUi.button(KEYS.Get("btn_cancel"), 100, 42, (e: MouseEvent): void => {
                    win.close();
                }, "grey", 12);
                cancel.name = "ioMr3PlanCancel";
                C.place(pay, cancel, x, y);
                let attack: MovieClip = IoMapUi.button(label, w - 108, 42, (e: MouseEvent): void => {
                    C.confirm(win, plan, t, payShiny, catOn && catOffered, go);
                }, "gold", 14);
                attack.name = "ioMr3PlanAttack";
                C.place(pay, attack, x + 108, y);
            };
            if (wide) {
                C.place(pay, C.text(payWith, 12, C.INK, true, 320), 0, 0);
                opt(0, 18, 190, 48, !payShiny, resFill, (): void => {
                    payShiny = false;
                }, "ioMr3PlanPayRes");
                opt(198, 18, 120, 48, payShiny, shinyFill, (): void => {
                    payShiny = true;
                }, "ioMr3PlanPayShiny");
                C.place(pay, C.text(big, 16, free ? C.GREEN : C.INK, true, 170), 332, 18);
                if (!free) {
                    C.place(pay, C.text(parts, 9, C.SUB, false, 170), 332, 42);
                }
                buttons(payW - 330, 20, 330);
                return;
            }
            C.place(pay, C.text(payWith, 13, C.INK, true, payW), 0, 0);
            let resW: number = Math.max(190, payW - 8 - 110);
            opt(0, 20, resW, 58, !payShiny, resFill, (): void => {
                payShiny = false;
            }, "ioMr3PlanPayRes");
            opt(resW + 8, 20, payW - resW - 8, 58, payShiny, shinyFill, (): void => {
                payShiny = true;
            }, "ioMr3PlanPayShiny");
            C.place(pay, C.text(big, 18, free ? C.GREEN : C.INK, true, payW), 0, 84);
            if (!free) {
                C.place(pay, C.text(parts, 9, C.SUB, false, payW), 0, 108);
            }
            buttons(0, compact ? 122 : 126, payW);
        };

        let redraw = (): void => {
            drawRings();
            drawMain();
            drawCards();
            drawExt();
            drawPay();
        };
        redraw();

        // ---- 7: motion: the opening zoom, the target's pulse, ticked reach growing out to the target ----
        let tick = (e: Event): void => {
            let now: number = getTimer();
            let age: number = now - born;
            let z: number = Math.min(1, age / 180);
            let ease: number = 1 - (1 - z) * (1 - z);
            inner.scaleX = inner.scaleY = 0.9 + 0.1 * ease;
            inner.alpha = ease;
            let pulse: number = 0.5 + 0.5 * Math.sin(now / 260);
            targetPic.filters = [new GlowFilter(0xFFD83A, 0.6 + 0.4 * pulse, 8 + 8 * pulse, 8 + 8 * pulse, 2, 2)];
            let moved: boolean = false;
            for (let p of shown) {
                let want: number = p.state == "buy" && ticked[p.baseid] ? 1 : 0;
                if (Math.abs((p.grow || 0) - want) > 0.001) {
                    p.grow = (p.grow || 0) + (want - (p.grow || 0)) * 0.22;
                    if (Math.abs(p.grow - want) < 0.01) {
                        p.grow = want;
                    }
                    moved = true;
                }
            }
            if (moved) {
                drawRings();
            }
        };
        mc.addEventListener(Event.ENTER_FRAME, tick);
        win.close = (e: any = null): void => {
            if (win.closed) {
                return;
            }
            win.closed = true;
            mc.removeEventListener(Event.ENTER_FRAME, tick);
            if (mc.parent) {
                mc.parent.removeChild(mc);
                GLOBAL.BlockerRemove();
                SOUNDS.Play("close");
            }
        };
        GLOBAL.BlockerAdd(GLOBAL._layerTop);
        GLOBAL.ioBackdropCloses(win.close);
        GLOBAL._layerTop.addChild(mc);
        IoWin.fit(mc, W + 8, H + 8);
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
                // (21 December: taken off the game's own count only as the attack leaves (UI_VISITOR.ioMr3Paid): taken here, an
                // attack that then didn't start (no answer for its army, no monsters) still showed them gone, and the next
                // try's price was looked for in what was left)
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
