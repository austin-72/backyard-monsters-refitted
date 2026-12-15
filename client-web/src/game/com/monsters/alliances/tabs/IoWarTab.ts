import * as as3 from "as3";
import { int, uint } from "as3";
import { MovieClip, Sprite } from "flash/display";
import { MouseEvent } from "flash/events";
import { DropShadowFilter, GlowFilter } from "flash/filters";
import { AntiAliasType, TextField, TextFormat } from "flash/text";
import { ALLIANCES, AllianceConstants, AllianceTabBase, BASE, GLOBAL, IoAllianceUi, IoReplays, IoScrollPane, IoWarChest, KEYS, PLEASEWAIT, POWERUPS, SOUNDS } from "@game";

/**
 * Inferno-only (15 December, the user's): the War tab, for Blood Oath and Intel Network (server: services/alliance/war.ts,
 * POST alliance/war op=state). One scrolling page:
 *
 *   - war chests not collected yet, each with Collect
 *   - the war now: both crests, names and scores, time left; the best five attackers each side; the last ten war
 *     attacks (who, whose yard, how wrecked, the points; Watch for its replay). With no war: how to start one.
 *   - "being watched": the alliances whose Intel Network is on this one
 *   - Intel Network, while it runs: the watched alliance's running power-ups, and each of its members' yards with when
 *     their protection ends (or "Under attack now")
 *   - the war history: wins, losses, draws, the last ten wars
 */
export class IoWarTab extends AllianceTabBase {
    static {
        as3.fields(this, { _pane: null, _state: null });
    }

    private static readonly PAD: int = 12;

    private static readonly RED: uint = 0xB0301E;

    private static readonly GOLD: uint = 0x8A5A00;

    private _pane: IoScrollPane;

    private _state: any;

    public $ctor(): void {
        super.$ctor();
    }

    public override build(): void {
        let title: TextField = as3.as(this.addChild(new TextField()), TextField);
        title.selectable = false;
        title.mouseEnabled = false;
        title.embedFonts = true;
        title.antiAliasType = AntiAliasType.NORMAL;
        title.width = 400;
        title.height = 32;
        title.defaultTextFormat = new TextFormat("Groboldov", 22, 0xFFFFFF);
        title.text = KEYS.Get("io_war_title");
        title.filters = [new GlowFilter(0, 1, 3, 3, 9, 2), new DropShadowFilter(2, 45, 0, 0.55, 3, 3, 1, 2)];
        title.x = IoWarTab.PAD;
        title.y = 10;
        this._pane = new IoScrollPane((this.CONTENT_W - IoWarTab.PAD * 2) | 0, (this.CONTENT_H - 50 - IoWarTab.PAD) | 0);
        this._pane.x = IoWarTab.PAD;
        this._pane.y = 50;
        this._pane.name = "ioWarPane";
        this.addChild(this._pane);
        this._message(KEYS.Get("msg_loading"));
        this.load();
    }

    public load(): void {
        ALLIANCES.ioWar("state", (r: any): void => {
            if (this.stage == null) {
                return;
            }
            if (r == null || r.error) {
                this._message(r && r.error ? String(r.error) : KEYS.Get("alliance_err_generic"));
                return;
            }
            this._state = r;
            this._draw();
        });
    }

    private _clear(): Sprite {
        let c: Sprite = this._pane.content;
        while (c.numChildren > 0) {
            c.removeChildAt(0);
        }
        return c;
    }

    private _message(text: string): void {
        let c: Sprite = this._clear();
        IoAllianceUi.addText(c, text, 8, 10, 12, AllianceConstants.IO_MUTED, false, (this._pane.innerWidth - 16) | 0, "left", false, true);
        this._pane.refresh(40);
    }

    private _draw(): void {
        let c: Sprite = this._clear();
        let w: int = (this._pane.innerWidth - 2) | 0;
        let s: any = this._state;
        let y: int = 0;
        for (let p of as3.values(s.prizes ?? [])) {
            y = this._prize(c, p, y, w);
        }
        y = s.war ? this._war(c, s.war, y, w) : this._noWar(c, y, w);
        if (s.watched_by && s.watched_by.length) {
            y = this._watched(c, as3.as(s.watched_by, Array), y, w);
        }
        if (s.intel) {
            y = this._intel(c, s.intel, y, w);
        }
        y = this._history(c, s.history, y, w);
        this._pane.refresh(y + 8);
    }

    // ---- a war chest
    private _prize(c: Sprite, p: any, y: int, w: int): int {
        let box: Sprite = new Sprite();
        box.y = y;
        box.name = "ioWarPrize" + (p.id | 0);
        IoAllianceUi.card(box.graphics, 0, 0, w, 44, 0xFFF0C2, 0xD9A93A);
        let left: string = IoWarTab.resources(p.left);
        GLOBAL.ioFitText(IoAllianceUi.addText(box, KEYS.Get("io_war_chest_line", { "v1": String(p.rival), "v2": left }), 10, 5, 12, AllianceConstants.IO_INK, true, (w - 150) | 0, "left", false, true), 11);
        let b: MovieClip = IoAllianceUi.button(KEYS.Get("io_war_collect"), 120, 28, (e: MouseEvent): void => {
            IoWarChest.collect(p.id | 0, (): void => {
                this.load();
            });
        }, "gold", 12);
        b.name = "ioWarCollect";
        b.x = w - 130;
        b.y = 8;
        box.addChild(b);
        c.addChild(box);
        return (y + 52) | 0;
    }

    /** "12,000 bone, 8,000 coal, ..." for a chest's resources (r1-r4), leaving out the noughts. */
    public static resources(r: any): string {
        let names: any[] = ["io_res_bone", "io_res_coal", "io_res_sulfur", "io_res_magma"];
        let parts: any[] = [];
        for (let i: int = 0; i < 4; i++) {
            let n: number = Number(r ? r["r" + (i + 1)] : 0) || 0;
            if (n > 0) {
                parts.push(GLOBAL.FormatNumber(n) + " " + KEYS.Get(String(names[i])));
            }
        }
        return parts.join(", ");
    }

    // ---- the war now
    private _war(c: Sprite, war: any, y: int, w: int): int {
        let card: Sprite = new Sprite();
        card.y = y;
        card.name = "ioWarCard";
        IoAllianceUi.card(card.graphics, 0, 0, w, 118, 0xFBE9E3, 0xC8402A);
        let half: int = (w / 2) | 0;
        // (ours on the left, theirs on the right; the scores towards the middle)
        this._side(card, war.us, 12, true, half);
        this._side(card, war.them, (w - 12 - 72) | 0, false, half);
        let us: int = war.us.score | 0;
        let them: int = war.them.score | 0;
        let ahead: uint = us > them ? AllianceConstants.IO_GAINED : (us < them ? AllianceConstants.IO_LOST : AllianceConstants.IO_INK);
        let score: TextField = IoAllianceUi.addText(card, us + "  :  " + them, (half - 110) | 0, 22, 30, ahead, true, 220, IoAllianceUi.CENTER);
        score.name = "ioWarScore";
        let left: int = Math.max(0, (war.ends_at | 0) - GLOBAL.Timestamp()) | 0;
        IoAllianceUi.addText(card, KEYS.Get("io_war_left", { "v1": GLOBAL.ioDuration(left) }) + ((war.tier | 0) == 2 ? KEYS.Get("io_pu_tier2_short") : ""), (half - 150) | 0, 66, 11, AllianceConstants.IO_MUTED, false, 300, IoAllianceUi.CENTER);
        let rules: any = this._state.rules || {};
        IoAllianceUi.addText(card, KEYS.Get("io_war_rules_line", { "v1": rules.destroyed | 0 || 90, "v2": rules.main | 0 || 5, "v3": rules.outpost | 0 || 1 }), 10, 92, 10, AllianceConstants.IO_MUTED, false, (w - 20) | 0, IoAllianceUi.CENTER);
        c.addChild(card);
        y = (y + 126) | 0;

        // the best attackers, side by side
        let colW: int = ((w - 10) / 2) | 0;
        IoAllianceUi.band(c, 0, y, colW, KEYS.Get("io_war_best", { "v1": String(war.us.name) }), 22);
        IoAllianceUi.band(c, (colW + 10) | 0, y, colW, KEYS.Get("io_war_best", { "v1": String(war.them.name) }), 22);
        y = (y + 24) | 0;
        let rows: int = Math.max(1, Math.max(war.us.top.length | 0, war.them.top.length | 0)) | 0;
        for (let side of as3.values([0, 1])) {
            let list: any[] = as3.as(side == 0 ? war.us.top : war.them.top, Array) || [];
            let x0: int = side == 0 ? 0 : (colW + 10) | 0;
            if (!list.length) {
                IoAllianceUi.addText(c, KEYS.Get("io_war_none_yet"), (x0 + 8) | 0, (y + 3) | 0, 11, AllianceConstants.IO_MUTED, false, (colW - 16) | 0);
            }
            for (let i: int = 0; i < list.length; i++) {
                let ry: int = (y + i * 20) | 0;
                c.graphics.beginFill((i % 2 == 0 ? AllianceConstants.ROW_ALT0 : 0xFFFFFF) >>> 0, 1);
                c.graphics.drawRect(x0, ry, colW, 20);
                c.graphics.endFill();
                IoAllianceUi.addText(c, (i + 1) + ". " + String(list[i].name), (x0 + 8) | 0, (ry + 2) | 0, 11, AllianceConstants.IO_INK, i == 0, (colW - 150) | 0);
                IoAllianceUi.addText(c, KEYS.Get("io_war_pts_attacks", { "v1": list[i].points | 0, "v2": list[i].attacks | 0 }), (x0 + colW - 150) | 0, (ry + 2) | 0, 11, AllianceConstants.IO_INK, false, 142, IoAllianceUi.RIGHT);
            }
        }
        y = (y + rows * 20 + 10) | 0;

        // the last attacks
        IoAllianceUi.band(c, 0, y, w, KEYS.Get("io_war_last_attacks"), 22);
        y = (y + 24) | 0;
        let attacks: any[] = as3.as(war.attacks, Array) || [];
        if (!attacks.length) {
            IoAllianceUi.addText(c, KEYS.Get("io_war_no_attacks"), 8, (y + 3) | 0, 11, AllianceConstants.IO_MUTED, false, (w - 16) | 0, "left", false, true);
            y = (y + 26) | 0;
        }
        for (let j: int = 0; j < attacks.length; j++) {
            let a: any = attacks[j];
            let row: Sprite = new Sprite();
            row.y = y;
            row.name = "ioWarAttack" + j;
            row.graphics.beginFill((a.ours ? 0xEAF5E1 : 0xF9E3DF) >>> 0, 1);
            row.graphics.drawRect(0, 0, w, 24);
            row.graphics.endFill();
            IoAllianceUi.addText(row, IoAllianceUi.ago(a.at | 0), 6, 4, 10, AllianceConstants.IO_MUTED, false, 74);
            let what: string = KEYS.Get(a.yard == "outpost" ? "io_war_hit_outpost" : "io_war_hit_main", { "v1": String(a.attacker), "v2": String(a.defender), "v3": a.damage | 0 });
            GLOBAL.ioFitText(IoAllianceUi.addText(row, what, 82, 4, 11, AllianceConstants.IO_INK, false, (w - 82 - 170) | 0), 9);
            let pts: int = a.points | 0;
            IoAllianceUi.addText(row, pts > 0 ? "+" + pts : "0", (w - 166) | 0, 3, 12, pts > 0 ? (a.ours ? AllianceConstants.IO_GAINED : AllianceConstants.IO_LOST) : AllianceConstants.IO_MUTED, true, 40, IoAllianceUi.RIGHT);
            if (a.replay) {
                let key: string = String(a.replay);
                let watch: MovieClip = IoAllianceUi.button(KEYS.Get("io_war_watch"), 96, 20, (e: MouseEvent): void => {
                    IoReplays.Watch(key);
                }, "grey", 10);
                watch.x = w - 102;
                watch.y = 2;
                row.addChild(watch);
            }
            c.addChild(row);
            y = (y + 25) | 0;
        }
        return (y + 10) | 0;
    }

    private _side(card: Sprite, side: any, x: int, left: boolean, half: int): void {
        let crest: Sprite = new Sprite();
        crest.x = x;
        crest.y = 10;
        IoAllianceUi.emblem(crest, side.image | 0, 72, side.crest ? String(side.crest) : null, side.id | 0);
        card.addChild(crest);
        let nameX: int = left ? (x + 80) | 0 : (half + 120) | 0;
        let nameW: int = (half - 200) | 0;
        GLOBAL.ioFitText(IoAllianceUi.addText(card, String(side.name), nameX, 30, 15, AllianceConstants.IO_INK, true, nameW, left ? "left" : IoAllianceUi.RIGHT), 10);
    }

    private _noWar(c: Sprite, y: int, w: int): int {
        let card: Sprite = new Sprite();
        card.y = y;
        card.name = "ioWarNone";
        IoAllianceUi.card(card.graphics, 0, 0, w, 64, AllianceConstants.IO_CARD, AllianceConstants.IO_CARD_EDGE);
        IoAllianceUi.addText(card, KEYS.Get("io_war_none"), 12, 8, 14, AllianceConstants.IO_INK, true, (w - 24) | 0);
        IoAllianceUi.addText(card, KEYS.Get("io_war_none_how"), 12, 30, 11, AllianceConstants.IO_MUTED, false, (w - 24) | 0, "left", false, true);
        c.addChild(card);
        return (y + 72) | 0;
    }

    private _watched(c: Sprite, names: any[], y: int, w: int): int {
        let row: Sprite = new Sprite();
        row.y = y;
        row.name = "ioWarWatched";
        IoAllianceUi.card(row.graphics, 0, 0, w, 30, 0xEDE4F7, 0x8E6BB8);
        let eye: Sprite = IoWarTab.eye(0x5B3C88);
        eye.x = 18;
        eye.y = 15;
        row.addChild(eye);
        GLOBAL.ioFitText(IoAllianceUi.addText(row, KEYS.Get("io_intel_watched_by", { "v1": names.join(", ") }), 36, 7, 12, 0x4A2E70, true, (w - 48) | 0), 9);
        c.addChild(row);
        return (y + 38) | 0;
    }

    /** A small eye (Intel Network), centred on 0, 0. */
    public static eye(colour: uint): Sprite {
        let s: Sprite = new Sprite();
        s.graphics.lineStyle(2, colour, 1);
        s.graphics.moveTo(-10, 0);
        s.graphics.curveTo(0, -9, 10, 0);
        s.graphics.curveTo(0, 9, -10, 0);
        s.graphics.lineStyle();
        s.graphics.beginFill(colour, 1);
        s.graphics.drawCircle(0, 0, 3.5);
        s.graphics.endFill();
        s.mouseEnabled = false;
        return s;
    }

    // ---- Intel Network
    private _intel(c: Sprite, intel: any, y: int, w: int): int {
        IoAllianceUi.band(c, 0, y, w, KEYS.Get("io_intel_band", { "v1": String(intel.target.name), "v2": GLOBAL.ioDuration(Math.max(0, (intel.ends | 0) - GLOBAL.Timestamp())) }), 22);
        let eye: Sprite = IoWarTab.eye(0xFFFFFF);
        eye.x = w - 18;
        eye.y = (y + 11) | 0;
        c.addChild(eye);
        y = (y + 26) | 0;
        let now: int = GLOBAL.Timestamp() | 0;
        // their running power-ups
        let pu: any[] = as3.as(intel.powerups, Array) || [];
        let line: string = pu.length ? pu.map((p: any): string => KEYS.Get(String(p.type) + "_name") + ((p.tier | 0) == 2 ? KEYS.Get("io_pu_tier2_short") : "") + " " + GLOBAL.ioDuration(Math.max(0, (p.ends | 0) - now))).join("   ·   ") : KEYS.Get("io_intel_no_powerups");
        GLOBAL.ioFitText(IoAllianceUi.addText(c, KEYS.Get("io_intel_powerups", { "v1": line }), 6, y, 11, AllianceConstants.IO_INK, false, (w - 12) | 0, "left", false, true), 9);
        y = (y + 22) | 0;
        // their members' yards
        let members: any[] = as3.as(intel.members, Array) || [];
        let r: int = 0;
        for (let m of as3.values(members)) {
            for (let yd of as3.values(m.yards ?? [])) {
                let row: Sprite = new Sprite();
                row.y = y;
                row.name = "ioIntelYard" + r;
                row.graphics.beginFill((r % 2 == 0 ? AllianceConstants.ROW_ALT0 : 0xFFFFFF) >>> 0, 1);
                row.graphics.drawRect(0, 0, w, 20);
                row.graphics.endFill();
                IoAllianceUi.addText(row, String(m.name), 6, 2, 11, AllianceConstants.IO_INK, true, 200);
                IoAllianceUi.addText(row, KEYS.Get(yd.type == "outpost" ? "io_intel_outpost" : "io_intel_main") + (yd.x != null ? "  " + IoAllianceUi.coord(yd.x | 0, yd.y | 0) : ""), 210, 2, 11, AllianceConstants.IO_MUTED, false, 220);
                let until: int = yd.protected_until | 0;
                let status: string;
                let colour: uint = AllianceConstants.IO_INK;
                if (yd.under_attack | 0) {
                    status = KEYS.Get("io_intel_under_attack");
                    colour = IoWarTab.RED;
                } else if (until > now) {
                    status = KEYS.Get("io_intel_protected_until", { "v1": GLOBAL.ioClock(until), "v2": GLOBAL.ioDuration(until - now) });
                    colour = until - now <= 3600 ? IoWarTab.GOLD : AllianceConstants.IO_MUTED;
                } else {
                    status = KEYS.Get("io_intel_open");
                    colour = AllianceConstants.IO_GAINED;
                }
                IoAllianceUi.addText(row, status, 430, 2, 11, colour, (yd.under_attack | 0) > 0 || (until > now && until - now <= 3600), (w - 436) | 0, IoAllianceUi.RIGHT);
                c.addChild(row);
                y = (y + 20) | 0;
                r++;
            }
        }
        if (!r) {
            IoAllianceUi.addText(c, KEYS.Get("io_intel_no_yards"), 6, y, 11, AllianceConstants.IO_MUTED, false, (w - 12) | 0);
            y = (y + 20) | 0;
        }
        return (y + 12) | 0;
    }

    // ---- the history
    private _history(c: Sprite, h: any, y: int, w: int): int {
        h = h || {};
        IoAllianceUi.band(c, 0, y, w, KEYS.Get("io_war_history", { "v1": h.won | 0, "v2": h.lost | 0, "v3": h.drawn | 0 }), 22);
        y = (y + 24) | 0;
        let wars: any[] = as3.as(h.wars, Array) || [];
        if (!wars.length) {
            IoAllianceUi.addText(c, KEYS.Get("io_war_history_none"), 8, (y + 3) | 0, 11, AllianceConstants.IO_MUTED, false, (w - 16) | 0);
            return (y + 26) | 0;
        }
        for (let i: int = 0; i < wars.length; i++) {
            let wr: any = wars[i];
            let row: Sprite = new Sprite();
            row.y = y;
            row.name = "ioWarPast" + i;
            row.graphics.beginFill((i % 2 == 0 ? AllianceConstants.ROW_ALT0 : 0xFFFFFF) >>> 0, 1);
            row.graphics.drawRect(0, 0, w, 22);
            row.graphics.endFill();
            let res: string = String(wr.result);
            let colour: uint = res == "won" ? AllianceConstants.IO_GAINED : (res == "lost" ? AllianceConstants.IO_LOST : AllianceConstants.IO_INK);
            IoAllianceUi.addText(row, KEYS.Get("io_war_result_" + (res == "won" || res == "lost" || res == "draw" ? res : "none")), 6, 3, 11, colour, true, 80);
            GLOBAL.ioFitText(IoAllianceUi.addText(row, KEYS.Get("io_war_past_vs", { "v1": String(wr.rival) }), 90, 3, 11, AllianceConstants.IO_INK, false, (w - 330) | 0), 9);
            IoAllianceUi.addText(row, (wr.us | 0) + " : " + (wr.them | 0), (w - 236) | 0, 3, 11, AllianceConstants.IO_INK, true, 80, IoAllianceUi.CENTER);
            IoAllianceUi.addText(row, wr.ended_at ? IoAllianceUi.ago(wr.ended_at | 0) : "", (w - 150) | 0, 3, 10, AllianceConstants.IO_MUTED, false, 144, IoAllianceUi.RIGHT);
            c.addChild(row);
            y = (y + 22) | 0;
        }
        return (y + 8) | 0;
    }
}
