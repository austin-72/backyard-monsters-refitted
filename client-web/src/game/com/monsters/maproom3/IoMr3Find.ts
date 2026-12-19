import * as as3 from "as3";
import { int, uint } from "as3";
import { MovieClip, Shape, Sprite } from "flash/display";
import { Event, KeyboardEvent, MouseEvent } from "flash/events";
import { Point } from "flash/geom";
import { TextField } from "flash/text";
import { getTimer } from "flash/utils";
import { IoQuests, ALLIANCES, IoFormat, IoMapUi, IoScrollPane, KEYS, MapRoom3, MapRoom3Window, MapRoomManager, URLLoaderApi, IoMr3Stance, IoMr3Wrap } from "@game";

/**
 * Inferno-only (16 December, the user's: "all of the QOL features that MR2 has in our MR3"): Map Room 3's Find, as
 * Map Room 2's sidebar's (IoMapSidebar): type part of a name for the players with a home on this world (their
 * alliance's tag, in the colour of how you stand with them, their home and how many places they hold), Go goes to
 * their home; or "123,45" for a place. Alliance lists your alliance's players. Opened by the Find button beside Jump
 * (MapRoom3WindowHUD), over the map above it. Data: the server's worldmapv3/iofind.
 */
export class IoMr3Find extends Sprite {
    static {
        as3.fields(this, { _title: null, _focused: false, _input: null, _list: null, _note: null, _asked: "", _typedAt: 0, _gone: false, _alliance: false });
    }

    public static readonly W: int = 270;

    public static readonly H: int = 300;

    /** What was last looked for, for the next time it opens this session. */
    private static s_last: string = "";

    private _input: TextField;
    private _list: IoScrollPane;
    private _note: TextField;
    private _asked: string;
    private _typedAt: number;
    private _gone: boolean;
    private _alliance: boolean;

    private _focused: boolean;

    private _title: TextField;

    public $ctor(): void {
        super.$ctor();
        this.name = "ioMr3Find";
        IoMapUi.roundBox(this.graphics, 0, 0, IoMr3Find.W, IoMr3Find.H, 0x170B06, 0.98, 0x8A4A26, 6, 2);
        let close: Sprite = new Sprite();
        IoMapUi.hitArea(close.graphics, 18, 18);
        IoMapUi.cross(close.graphics, 9, 9, 10, 0xF2C14E);
        close.buttonMode = true;
        close.x = IoMr3Find.W - 24;
        close.y = 6;
        close.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            e.stopPropagation();
            this.Close();
        });
        this.addChild(close);
        let box: Shape = new Shape();
        IoMapUi.roundBox(box.graphics, 8, 8, IoMr3Find.W - 44, 24, 0xFFF3E2, 1, 0x8A4A26, 4, 1);
        this.addChild(box);
        this._input = IoMapUi.input(12, 0x2A140B, IoMr3Find.W - 56, 24);
        this._input.name = "ioMr3FindInput";
        this._input.x = 12;
        this._input.y = 11;
        this.addChild(this._input);
        let hint: TextField = IoMapUi.label(KEYS.Get("io_tr_maps_find"), 11, 0x9A7A60, false, IoMr3Find.W - 56);
        hint.x = 12;
        hint.y = 11;
        this.addChild(hint);
        this._input.addEventListener(Event.CHANGE, (e: Event): void => {
            hint.visible = this._input.text.length == 0;
            this._alliance = false;
            this._typedAt = getTimer();
        });
        this._input.addEventListener(KeyboardEvent.KEY_DOWN, (e: KeyboardEvent): void => {
            e.stopPropagation();
            if (e.keyCode == 13) {
                this.search(true);
            } else if (e.keyCode == 27) {
                this.Close();
            }
        });
        // (loop 3, the critics': "Alliance" alone didn't say what it does: your alliance's members)
        let ally: MovieClip = IoMapUi.button(KEYS.Get("io_mr3_find_alliance"), 120, 24, (e: MouseEvent): void => {
            this.alliance();
        }, "dark", 11);
        ally.x = 8;
        ally.y = 38;
        this.addChild(ally);
        this._title = IoMapUi.label("", 10, 0xF2C14E, true, IoMr3Find.W - 140, "right");
        this._title.x = 132;
        this._title.y = 43;
        this.addChild(this._title);
        this._note = IoMapUi.label("", 11, 0xD8C8B0, false, IoMr3Find.W - 16);
        this._note.multiline = true;
        this._note.wordWrap = true;
        this._note.height = 60;
        this._note.x = 8;
        this._note.y = 70;
        this.addChild(this._note);
        this._list = new IoScrollPane(IoMr3Find.W - 12, IoMr3Find.H - 74);
        this._list.x = 6;
        this._list.y = 68;
        this.addChild(this._list);
        // (not a drag of the map, nor its zoom)
        this.addEventListener(MouseEvent.MOUSE_DOWN, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        this.addEventListener(MouseEvent.MOUSE_WHEEL, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        this.addEventListener(Event.ENTER_FRAME, as3.bind(this, this.tick));
        this._input.text = IoMr3Find.s_last;
        hint.visible = this._input.text.length == 0;
        this._typedAt = this._input.text.length ? 1 : 0;
        if (!this._input.text.length) {
            this.showRecent();
        }
        // (the box takes the keys a frame after it opens: opened by F, the F itself isn't typed into it; tick)
    }

    public Close(): void {
        // (the keys go back to the game: no more typing into a box that is gone)
        if (this.stage && this.stage.focus == this._input) {
            this.stage.focus = null;
        }
        this._gone = true;
        this.removeEventListener(Event.ENTER_FRAME, as3.bind(this, this.tick));
        if (this.parent) {
            this.parent.removeChild(this);
        }
    }

    public get open(): boolean {
        return !this._gone && !!this.parent;
    }

    /** Looks once the typing has stopped a moment. */
    private tick(e: Event): void {
        if (this._gone) {
            this.removeEventListener(Event.ENTER_FRAME, as3.bind(this, this.tick));
            return;
        }
        if (!this._focused && this.stage) {
            this._focused = true;
            this.stage.focus = this._input;
        }
        if (this._typedAt && getTimer() - this._typedAt > 400) {
            this._typedAt = 0;
            this.search(false);
        }
    }

    private search(enter: boolean): void {
        let q: string = this._input.text.replace(/^\s+|\s+$/g, "");
        if (q.length >= 2) {
            IoQuests.once("map_search"); // (19 December, #47)
        }
        IoMr3Find.s_last = q;
        // a place: "123,45" (or "123 45")
        let m: any = /^(\d{1,3})\s*[,; ]\s*(\d{1,3})$/.exec(q);
        if (m) {
            // (17 December night: the place typed, with Go, until Enter: the box stood empty, as if nothing was found; a
            // place past the map's edge is shown where it goes. 19 December, the overnight hunt: the map wraps round, so
            // where Enter goes and what the row says (and its Go) are the same place: 500,500 is 100,100)
            let p: Point = new Point(IoMr3Wrap.x(Number(m[1])) | 0, IoMr3Wrap.y(Number(m[2])) | 0);
            if (enter && MapRoom3.mapRoom3Window) {
                MapRoom3.mapRoom3Window.ioGoTo(new Point(p.x, p.y), true);
            }
            this.show([{ "n": "X " + p.x + "  Y " + p.y, "t": "", "c": 0xD8A84A, "x": p.x, "y": p.y, "h": 0, "ioPlace": true }], "");
            return;
        }
        if (q.length < 2) {
            this.showRecent();
            return;
        }
        this.ask([["q", q]], q);
    }

    /** With nothing typed: Recent, the places last looked at (MapRoom3Window.ioRecent), as Map Room 2's. */
    private showRecent(): void {
        let rows: any[] = MapRoom3Window.ioRecent.map((e: any): any => ({ "n": (e.n ? e.n + "  " : "") + e.l, "t": "", "c": e.c, "x": e.x, "y": e.y, "h": 0 }));
        this.show(rows, rows.length ? "" : KEYS.Get("io_map2_recent_none"));
        this._title.text = rows.length ? KEYS.Get("io_map2_recent_title") : "";
    }

    private alliance(): void {
        this._alliance = true;
        if (!ALLIANCES._allianceID) {
            this.show([], KEYS.Get("io_tr_maps_no_ally"));
            return;
        }
        this.ask([["alliance", 1]], "*alliance");
    }

    private ask(params: any[], key: string): void {
        this._asked = key;
        this._title.text = key == "*alliance" ? KEYS.Get("io_tr_maps_tab_alliance") : "";
        this.show([], KEYS.Get("msg_loading"));
        new URLLoaderApi().load(MapRoomManager.instance.mapRoom3URL + "iofind", params, (data: any): void => {
            if (this._gone || this._asked != key) {
                return;
            }
            let rows: any[] = data && data.error == 0 && data.players ? data.players : [];
            this.show(rows, rows.length ? "" : (key == "*alliance" ? KEYS.Get("io_tr_maps_no_ally") : KEYS.Get("io_tr_maps_none_called", { "v1": IoMapUi.escape(key) })));
        }, (): void => {
            if (!this._gone && this._asked == key) {
                this.show([], KEYS.Get("io_t3t_srv_conn"));
            }
        });
    }

    /**
     * A player's colour by how you stand with them: the server's six stances (19 December, #9: `s`, as IoMr3Stance: 0
     * you, 1 your alliance, 2 friendly, 3 hostile, 4 another alliance, 5 none); an older server's `r` (0 you, 1 hostile,
     * 2 ally or friendly, 3 neutral) when there is no `s`.
     */
    private static colour(r: int, s: any = null): uint {
        if (s != null && s !== undefined) {
            return IoMr3Stance.colour(s | 0);
        }
        return IoMr3Stance.colour(r == 0 ? IoMr3Stance.YOU : r == 1 ? IoMr3Stance.HOSTILE : r == 2 ? IoMr3Stance.FRIENDLY : IoMr3Stance.OTHER);
    }

    private show(rows: any[], note: string): void {
        while (this._list.content.numChildren) {
            this._list.content.removeChildAt(0);
        }
        this._note.htmlText = note;
        this._note.visible = note.length > 0;
        let y: int = 0;
        for (let r of rows) {
            let row: Sprite = new Sprite();
            row.y = y;
            IoMapUi.roundBox(row.graphics, 0, 0, IoMr3Find.W - 30, 38, 0x2A140B, 0.9, -1, 4);
            let dot: Shape = new Shape();
            dot.graphics.beginFill(r.c !== undefined ? r.c : IoMr3Find.colour(r.r | 0, r.s), 1);
            dot.graphics.drawCircle(9, 12, 4);
            dot.graphics.endFill();
            row.addChild(dot);
            let name: TextField = IoMapUi.label((r.t ? "[" + r.t + "] " : "") + r.n, 12, 0xFFF3E2, true, IoMr3Find.W - 100);
            name.x = 16;
            name.y = 2;
            row.addChild(name);
            let where: TextField = IoMapUi.label(r.ioPlace ? "" : r.x + "," + r.y + (r.h > 0 ? "  ·  " + KEYS.Get("io_mr3_find_held", { "v1": r.h }) : ""), 11, 0xD8B890, false, IoMr3Find.W - 100);
            where.x = 16;
            where.y = 19;
            row.addChild(where);
            let at: Point = new Point(r.x | 0, r.y | 0);
            let go: MovieClip = IoMapUi.button(KEYS.Get("io_tr_maps_go"), 46, 24, (e: MouseEvent): void => {
                if (MapRoom3.mapRoom3Window) {
                    MapRoom3.mapRoom3Window.ioGoTo(at, true);
                }
            }, "dark", 11);
            go.x = IoMr3Find.W - 30 - 52;
            go.y = 7;
            row.addChild(go);
            this._list.content.addChild(row);
            y += 42;
        }
        this._list.visible = rows.length > 0;
        this._list.refresh(y);
        this._list.scrollTo(0);
        // (loop 4, the critics': as tall as what it shows, not an empty brown box under one row)
        let h: number = Math.min(IoMr3Find.H, Math.max(rows.length ? 68 + y + 6 : 0, note.length ? 140 : 0, 110));
        this.graphics.clear();
        IoMapUi.roundBox(this.graphics, 0, 0, IoMr3Find.W, h, 0x170B06, 0.98, 0x8A4A26, 6, 2);
    }
}
