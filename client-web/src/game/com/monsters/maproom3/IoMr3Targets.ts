import * as as3 from "as3";
import { int, uint, Vector } from "as3";
import { MovieClip, Shape, Sprite } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { TextField, TextFormat } from "flash/text";
import { EnumBaseRelationship, EnumYardType, IoFormat, IoMapUi, IoScrollPane, KEYS, MapRoom3, MapRoom3Cell, MapRoom3CellGraphic, IoMr3Wrap, IoMr3Filters, UI_VISITOR } from "@game";

/**
 * Inferno-only (16 December, the user's: "all of the QOL features that MR2 has in our MR3"): Map Room 3's Targets, as
 * Map Room 2's (IoMapTargets): every place within your reach (the cells your places reach, as the map draws them),
 * players' and tribes', with what it is, its level, its damage and protection, and how far it is from your nearest
 * place; nearest first. All / Players / Tribe yards, and Damaged only. Go goes there and opens its card. From the
 * cells the map knows (those round your places come with the map): nothing is asked of the server.
 */
export class IoMr3Targets extends Sprite {
    static {
        as3.fields(this, { _sortBtn: null, _list: null, _note: null, _count: null, _gone: false, _tabs: null, _lastKey: "" });
    }

    public static readonly W: int = 320;

    public static readonly H: int = 300;

    /** What it shows (kept for the session): 0 all, 1 players, 2 tribes; and damaged only. */
    private static s_kind: int = 0;

    private static s_damaged: boolean = false;

    /** (16 December, the critics') in reach only; the order: 0 nearest, 1 lowest level, 2 most damaged. */
    private static s_inReach: boolean = false;

    private static s_sort: int = 0;

    private _sortBtn: MovieClip;

    private _list: IoScrollPane;
    private _note: TextField;
    private _count: TextField;
    private _gone: boolean;
    private _tabs: any[];
    private _lastKey: string;

    public $ctor(): void {
        super.$ctor();
        this.name = "ioMr3Targets";
        IoMapUi.roundBox(this.graphics, 0, 0, IoMr3Targets.W, IoMr3Targets.H, 0x170B06, 0.98, 0x8A4A26, 6, 2);
        let title: TextField = IoMapUi.label(KEYS.Get("io_map3_targets_title"), 12, 0xF2C14E, true, IoMr3Targets.W - 40);
        title.x = 10;
        title.y = 6;
        this.addChild(title);
        this._count = IoMapUi.label("", 10, 0xC8A880, false, 120, "right");
        // (the overnight hunt: ending left of the close X; it ran under it and off the panel)
        this._count.x = IoMr3Targets.W - 34 - 120;
        this._count.y = 8;
        this.addChild(this._count);
        let close: Sprite = new Sprite();
        IoMapUi.hitArea(close.graphics, 18, 18);
        IoMapUi.cross(close.graphics, 9, 9, 10, 0xF2C14E);
        close.buttonMode = true;
        close.x = IoMr3Targets.W - 26;
        close.y = 6;
        close.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            e.stopPropagation();
            this.Close();
        });
        this.addChild(close);
        this._tabs = [];
        // (loop 4, the critics': and Mine, your own places, to get back to them)
        let names: any[] = ["io_map3_targets_all", "io_map3_targets_players", "io_map3_targets_tribes", "io_mr3_targets_mine"];
        // (17 December, the night's hunt: each tab as wide as its word, the four in the same room as before (up to the
        // sort button): "Stammesgärten" and "Kabile bahçeleri" were cut in a 56 px tab, a size smaller still)
        let natural: number[] = [];
        let total: number = 0;
        for (let i: int = 0; i < 4; i++) {
            let probe: TextField = IoMapUi.label(KEYS.Get(names[i]), 10, 0xFFFFFF, true, 400);
            natural.push(Math.max(40, probe.textWidth + 10));
            total += natural[i];
        }
        let room: number = IoMr3Targets.W - 78 - 8 - 3 * 4;
        let x: int = 8;
        for (let i: int = 0; i < 4; i++) {
            let kind: int = i;
            let tw: int = Math.floor(total > room ? natural[i] * room / total : natural[i] + (room - total) / 4) | 0;
            let b: MovieClip = IoMapUi.button(KEYS.Get(names[i]), tw, 22, (e: MouseEvent): void => {
                IoMr3Targets.s_kind = kind;
                this.Refresh();
            }, "dark", 10);
            b.x = x;
            b.y = 30;
            x += tw + 3;
            this.addChild(b);
            this._tabs.push(b);
        }
        let dmg: MovieClip = IoMapUi.checkbox(KEYS.Get("io_map3_targets_damaged"), IoMr3Targets.s_damaged, (on: boolean): void => {
            IoMr3Targets.s_damaged = on;
            this.Refresh();
        }, IoMr3Targets.W - 16);
        dmg.x = 8;
        dmg.y = 58;
        let reach: MovieClip = IoMapUi.checkbox(KEYS.Get("io_mr3_card_inreach"), IoMr3Targets.s_inReach, (on: boolean): void => {
            IoMr3Targets.s_inReach = on;
            this.Refresh();
        }, 110);
        reach.x = 150;
        reach.y = 58;
        this.addChild(reach);
        for (let k: int = 0; k < reach.numChildren; k++) {
            let tf2: TextField = as3.as(reach.getChildAt(k), TextField);
            if (tf2) {
                tf2.textColor = 0xE8D8C0;
            }
        }
        // (loop 4: wide enough for its word: "Near" was cut)
        this._sortBtn = IoMapUi.button("", 70, 22, (e: MouseEvent): void => {
            IoMr3Targets.s_sort = (IoMr3Targets.s_sort + 1) % 4;
            this.Refresh();
        }, "dark", 9);
        this._sortBtn.x = IoMr3Targets.W - 78;
        this._sortBtn.y = 30;
        this.addChild(this._sortBtn);
        // (its words light, on the dark panel: IoMapUi's check box is drawn for the parchment)
        for (let k: int = 0; k < dmg.numChildren; k++) {
            let tf: TextField = as3.as(dmg.getChildAt(k), TextField);
            if (tf) {
                tf.textColor = 0xE8D8C0;
            }
        }
        this.addChild(dmg);
        this._note = IoMapUi.label("", 11, 0xD8C8B0, false, IoMr3Targets.W - 20);
        this._note.multiline = true;
        this._note.wordWrap = true;
        this._note.height = 70;
        this._note.x = 10;
        this._note.y = 86;
        this.addChild(this._note);
        // (whole rows: the last one was cut in half)
        this._list = new IoScrollPane(IoMr3Targets.W - 12, 42 * 5 - 4);
        this._list.x = 6;
        this._list.y = 84;
        this.addChild(this._list);
        this.addEventListener(MouseEvent.MOUSE_DOWN, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        this.addEventListener(MouseEvent.MOUSE_WHEEL, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        this.Refresh();
    }

    /** A row's second line made to fit its field: smaller (to 9), then its last parts cut with "…". */
    private static fitLine(tf: TextField, bits: any[], size: int): void {
        let max: number = tf.width - 4;
        let fmt: TextFormat = tf.defaultTextFormat;
        while (tf.textWidth > max && size > 9) {
            size--;
            fmt.size = size;
            tf.defaultTextFormat = fmt;
            tf.setTextFormat(fmt);
        }
        let text: string = tf.text;
        for (let guard: int = 0; tf.textWidth > max && text.length > 4 && guard < 80; guard++) {
            text = text.replace(/\u2026$/, "");
            text = text.substr(0, text.length - 1).replace(/[\s·]+$/, "") + "\u2026";
            tf.text = text;
        }
    }

    public Close(): void {
        this._gone = true;
        if (this.parent) {
            this.parent.removeChild(this);
        }
    }

    public get open(): boolean {
        return !this._gone && !!this.parent;
    }

    /** Hex distance between two cells (odd rows half a cell to the right: MapRoom3Window's layout). */
    public static distance(ax: int, ay: int, bx: int, by: int): int {
        // (17 December: the map wraps round)
        return IoMr3Wrap.distance(ax, ay, bx, by);
    }

    private static distanceFlat(ax: int, ay: int, bx: int, by: int): int {
        let aq: number = ax - (ay - (ay & 1)) / 2;
        let bq: number = bx - (by - (by & 1)) / 2;
        let dq: number = aq - bq;
        let dr: number = ay - by;
        return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(-dq - dr)) | 0;
    }

    /** What a place is, as its bookmark is named (with its level). */
    private static kindName(c: MapRoom3Cell): string {
        switch (c.cellType) {
            case EnumYardType.PLAYER:
                return KEYS.Get("bm_starter_cell_name", { "fname": c.name });
            case EnumYardType.RESOURCE:
                return KEYS.Get("bm_resource_cell_name", { "v1": c.baseLevel });
            case EnumYardType.STRONGHOLD:
                return KEYS.Get("bm_stronghold_cell_name", { "v1": c.baseLevel });
            case EnumYardType.FORTIFICATION:
                return KEYS.Get("bm_fortification_cell_name", { "v1": c.baseLevel });
        }
        // (a tribe's yard: the tribe's name, as on its plate)
        return (c.name ? c.name : KEYS.Get("bm_wild_monster_cell_name")) + " (" + c.baseLevel + ")";
    }

    /** The places in reach, nearest first: [cell, distance]. */
    /** Your own places (not your home), nearest your home first. */
    public static Mine(): any[] {
        let w: any = MapRoom3.mapRoom3Window;
        let data: any = w ? w.m_MapData : null;
        if (!data) {
            return [];
        }
        let home: any = data.homeCell;
        let out: any[] = [];
        for (let c of as3.values(data.playerOwnedCells ?? [])) {
            if (!c || c.cellType == EnumYardType.PLAYER) {
                continue;
            }
            out.push([c, home ? IoMr3Targets.distance(c.cellX, c.cellY, home.cellX, home.cellY) : 0]);
        }
        out.sort((a: any[], b: any[]): number => a[1] - b[1]);
        return out;
    }

    private static worth(c: MapRoom3Cell): int {
        if (c.cellType == EnumYardType.RESOURCE) {
            return 0;
        }
        if (c.cellType == EnumYardType.STRONGHOLD) {
            return 1;
        }
        if (c.isOwnedByWildMonster) {
            return 2;
        }
        return c.cellType == EnumYardType.FORTIFICATION ? 4 : 3;
    }

    private static short(n: number): string {
        return n >= 1000 ? Math.round(n / 1000) + "k" : String(n);
    }

    public static Gather(): any[] {
        let w: any = MapRoom3.mapRoom3Window;
        let data: any = w ? w.m_MapData : null;
        if (!data) {
            return [];
        }
        let mine: Vector<any> = data.playerOwnedCells;
        let seen: any = {};
        let out: any[] = [];
        for (let own of as3.values(mine ?? [])) {
            // (16 December, the critics': and the places a few cells past your reach, so "In reach" sorts something
            // out: those cost Shiny to hit)
            let reach: Vector<MapRoom3Cell> = own.attackRange > 0 ? data.GetHexCellsInRange(own, own.attackRange + 3) : own.cellsInAttackRange;
            for (let c of as3.values(reach ?? [])) {
                let key: string = c.cellX + "," + c.cellY;
                // (loop 4: the nearest of your places found as they're walked, not by going through them all again)
                let d: int = IoMr3Targets.distance(c.cellX, c.cellY, own.cellX, own.cellY);
                if (seen[key] !== undefined) {
                    if (seen[key] && d < seen[key][1]) {
                        seen[key][1] = d;
                    }
                    continue;
                }
                seen[key] = 0;
                if (!c.isDataLoaded || !c.containsValidBase || c.isDestroyed || c.relationship == EnumBaseRelationship.k_RELATIONSHIP_SELF || c.cellType == EnumYardType.EMPTY && !c.isOwnedByWildMonster) {
                    continue;
                }
                let row: any[] = [c, d];
                seen[key] = row;
                out.push(row);
            }
        }
        out.sort((a: any[], b: any[]): number => a[1] - b[1] || a[0].baseLevel - b[0].baseLevel);
        return out;
    }

    /** Refresh, only if what Gather finds has changed (loaded, damaged, taken) since the list was drawn. */
    public RefreshIfChanged(): void {
        if (!this._gone && IoMr3Targets.Key(IoMr3Targets.s_kind == 3 ? IoMr3Targets.Mine() : IoMr3Targets.Gather()) != this._lastKey) {
            let off: number = this._list.offset;
            this.Refresh();
            this._list.scrollTo(off);
        }
    }

    private static Key(all: any[]): string {
        // (19 December, #26: the filters' changes too)
        let k: string = String(all.length) + ",f" + IoMr3Filters.version;
        for (let r of all) {
            k += "|" + r[0].cellX + "," + r[0].cellY + "," + r[0].damage + "," + (r[0].isInAttackRange ? 1 : 0) + "," + r[0].relationship + "," + r[0].userID + "," + (r[0].hasDamageProtection ? 1 : 0) + "," + (r[0].isLocked ? 1 : 0);
        }
        return k;
    }

    public Refresh(): void {
        if (this._gone) {
            return;
        }
        for (let i: int = 0; i < this._tabs.length; i++) {
            this._tabs[i].alpha = i == IoMr3Targets.s_kind ? 1 : 0.6;
        }
        let all: any[] = IoMr3Targets.s_kind == 3 ? IoMr3Targets.Mine() : IoMr3Targets.Gather();
        this._lastKey = IoMr3Targets.Key(all);
        let rows: any[] = all.filter((r: any[]): boolean => {
            let c: MapRoom3Cell = r[0];
            let tribe: boolean = c.isOwnedByWildMonster;
            if (IoMr3Targets.s_kind == 3) {
                return true;
            }
            if (IoMr3Targets.s_kind == 1 && tribe || IoMr3Targets.s_kind == 2 && !tribe) {
                return false;
            }
            if (IoMr3Targets.s_inReach && !c.isInAttackRange) {
                return false;
            }
            // (19 December, the pre-launch list's #26: the Filters' settings (whose, which, levels, protected, under
            // attack, wrecked, in reach) apply to the list too, as Map Room 2's (IoMapFilters.targetOk); your own places'
            // tab stays whole)
            if (IoMr3Filters.look(c) < 1) {
                return false;
            }
            return !IoMr3Targets.s_damaged || c.damage > 0;
        });
        // (loop 5, the critics': "Best" first: the places worth taking (resource places, strongholds) before tribe yards,
        // players and defenders, nearest first within each; it is the first sort now)
        if (IoMr3Targets.s_sort == 0) {
            rows.sort((a: any[], b: any[]): number => IoMr3Targets.worth(a[0]) - IoMr3Targets.worth(b[0]) || a[1] - b[1]);
        } else if (IoMr3Targets.s_sort == 3) {
            rows.sort((a: any[], b: any[]): number => a[1] - b[1]);
        } else if (IoMr3Targets.s_sort == 1) {
            rows.sort((a: any[], b: any[]): number => a[0].baseLevel - b[0].baseLevel || a[1] - b[1]);
        } else if (IoMr3Targets.s_sort == 2) {
            rows.sort((a: any[], b: any[]): number => b[0].damage - a[0].damage || a[1] - b[1]);
        }
        if (this._sortBtn) {
            this._sortBtn.setText(KEYS.Get("io_mr3_sort_" + IoMr3Targets.s_sort));
        }
        this._count.text = rows.length == 1 ? KEYS.Get("io_map3_targets_one") : rows.length > 150 ? KEYS.Get("io_mr3_targets_of", { "v1": 150, "v2": rows.length }) : KEYS.Get("io_map3_targets_n", { "v1": rows.length });
        // (#26: said when the filters leave some out)
        if (IoMr3Targets.s_kind != 3 && IoMr3Filters.active) {
            this._count.text += "  ·  " + KEYS.Get("io_mr3_targets_filtered");
        }
        while (this._list.content.numChildren) {
            this._list.content.removeChildAt(0);
        }
        this._note.text = all.length ? "" : KEYS.Get(IoMr3Targets.s_kind == 3 ? "io_mr3_targets_mine_none" : "io_mr3_targets_none");
        this._note.visible = !all.length;
        let y: int = 0;
        let shown: int = 0;
        for (let r of rows) {
            if (++shown > 150) {
                break;
            }
            let c: MapRoom3Cell = r[0];
            let row: Sprite = new Sprite();
            row.y = y;
            IoMapUi.roundBox(row.graphics, 0, 0, IoMr3Targets.W - 30, 38, 0x2A140B, 0.9, -1, 4);
            let dot: Shape = new Shape();
            dot.graphics.beginFill(MapRoom3CellGraphic.ioPlateEdge(c), 1);
            dot.graphics.drawCircle(9, 12, 4);
            dot.graphics.endFill();
            row.addChild(dot);
            // (a place with no name, a stronghold or a resource place no one holds: its kind)
            let top: string = c.isOwnedByWildMonster || !c.name ? IoMr3Targets.kindName(c) : c.name + "  " + c.baseLevel;
            let name: TextField = IoMapUi.label(top, 12, 0xFFF3E2, true, IoMr3Targets.W - 108);
            name.x = 16;
            name.y = 2;
            row.addChild(name);
            let bits: any[] = [c.cellX + "," + c.cellY, KEYS.Get("io_mr3_targets_away", { "v1": r[1] })];
            if (IoMr3Targets.s_kind != 3) {
                bits.push(KEYS.Get(c.isInAttackRange ? "io_mr3_card_inreach" : "io_mr3_card_outreach"));
            }
            // (a resource place's yield an hour: what it's worth)
            let rules: any = MapRoom3.ioRules;
            if (c.cellType == EnumYardType.RESOURCE && rules && rules.perHour && rules.perHour[c.baseLevel]) {
                bits.push(KEYS.Get("io_mr3_targets_hour", { "v1": IoMr3Targets.short(rules.perHour[c.baseLevel]) }));
            }
            if (!c.isOwnedByWildMonster && c.cellType != EnumYardType.PLAYER) {
                bits.push(IoMr3Targets.kindName(c));
            }
            if (c.damage > 0) {
                bits.push(KEYS.Get("io_map3_camp_damaged", { "v1": c.damage }));
            }
            if (c.hasDamageProtection) {
                bits.push(KEYS.Get("io_mr3_targets_protected"));
            }
            if (c.isLocked || c.ioUnderAttack) {
                bits.push(KEYS.Get("io_mr3_targets_busy"));
            }
            let where: TextField = IoMapUi.label(bits.join("  ·  "), 11, 0xD8B890, false, IoMr3Targets.W - 108);
            // (17 December: a longer language's line a size smaller, then cut with "…", so it ends before Go: it ran
            // under the button)
            IoMr3Targets.fitLine(where, bits, 11);
            where.x = 16;
            where.y = 19;
            row.addChild(where);
            // (#26: Go and Attack one over the other, so the place's words keep their room)
            let canAtk: boolean = IoMr3Targets.s_kind != 3 && !c.isOwnedByPlayer && c.relationship != EnumBaseRelationship.k_RELATIONSHIP_SELF && !c.isDestroyed;
            let go: MovieClip = IoMapUi.button(KEYS.Get("io_tr_maps_go"), 56, canAtk ? 17 : 24, (e: MouseEvent): void => {
                if (MapRoom3.mapRoom3Window) {
                    MapRoom3.mapRoom3Window.ioShowCell(c);
                }
            }, "dark", 11);
            go.x = IoMr3Targets.W - 30 - 60;
            go.y = canAtk ? 20 : 7;
            row.addChild(go);
            // (19 December, the pre-launch list's #26: Attack from the row, as Map Room 2's Targets: the place's card's own
            // Attack (its questions, its price), greyed while it is protected or being attacked; not on your own places)
            if (canAtk) {
                let atk: MovieClip = IoMapUi.button(KEYS.Get("map_attack_btn"), 56, 17, (e: MouseEvent): void => {
                    if (c.hasDamageProtection || c.isLocked) {
                        return;
                    }
                    if (MapRoom3.mapRoom3Window) {
                        MapRoom3.mapRoom3Window.ioShowCell(c);
                    }
                    UI_VISITOR.ioAttackMr3Cell(c);
                }, "gold", 11);
                atk.name = "ioMr3TargetAttack";
                atk.x = IoMr3Targets.W - 30 - 60;
                atk.y = 2;
                if (c.hasDamageProtection || c.isLocked) {
                    atk.setEnabled(false);
                }
                row.addChild(atk);
            }
            this._list.content.addChild(row);
            y += 42;
        }
        this._list.refresh(y);
    }
}
