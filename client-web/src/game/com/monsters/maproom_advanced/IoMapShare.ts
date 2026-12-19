import * as as3 from "as3";
import { ASObject, int } from "as3";
import { DisplayObject, DisplayObjectContainer, Graphics, MovieClip, Shape, Sprite } from "flash/display";
import { Event, MouseEvent } from "flash/events";
import { Point, Rectangle } from "flash/geom";
import { TextField } from "flash/text";
import { Dictionary, getTimer } from "flash/utils";
import { ALLIANCES, ArcadeWindow, BASE, BYMChat, Chat, GLOBAL, IoMapSnapshot, IoMapUi, IoPinEditorPopup, IoPlanShare, IoQuests, IoReplays, IoUnderworld, KEYS, EnumYardType, SOUNDS, TweenLite, com_monsters_maproom_advanced_MapRoom as MapRoom , MapRoom3, MapRoomManager } from "@game";

/**
 * Inferno-only: sharing a place on the map in chat.
 *
 * The map room's Share button asks which tab (Global or Alliance) and sends a short token for the place,
 * [map:x,y:world], after whatever the player has typed into the chat box. The chat shows the token as a
 * pill with the coordinates; clicking it opens the map there (or moves the open map there). The world tag
 * keeps a place shared on one world from being opened on another.
 */
export class IoMapShare extends ASObject {
    /** [map:263,95] or [map:263,95:ab12cd] */
    private static readonly TOKEN: RegExp = /\[map:(\d{1,3}),(\d{1,3})(?::([0-9a-zA-Z]{1,12}))?\]/g;

    /** A place, or an attack replay ([replay:key]: the fourth group). */
    private static readonly ANY_TOKEN: RegExp = /\[map:(\d{1,3}),(\d{1,3})(?::([0-9a-zA-Z]{1,12}))?\]|\[replay:([0-9a-zA-Z]{6,24})(?:\|([0-9A-Za-z_. -]{1,16})\|([0-9A-Za-z_. -]{1,16})\|(\d{1,3}))?\]|\[arcade:([a-z0-9]{2,16}):([a-z0-9]{2,12})\]|\[layout:([0-9a-zA-Z]{6,16})\|([0-9A-Za-z_. -]{1,16})\|(\d{1,4})\]/g; // (QoL #98: a replay token may carry "Ann vs Bob · 87%"; QoL #372: [arcade:game:mode], a JOIN pill)

    private static readonly NBSP: string = " ";

    private static _chooser: Sprite = null;

    /** Chat lines with places: line -> { text, links, pills, width } (to draw the pills again on a resize). */
    private static _decorated: WeakMap<any, any> = new WeakMap(); // (weak, so old chat lines can go)

    /** The world a place opened from chat was shared on, until the map knows which world it shows. */
    private static _pendingTag: string = null;

    public $ctor(): void {
        super.$ctor();
    }

    public static Token(cellX: int, cellY: int): string {
        let tag: string = IoMapSnapshot.worldTag;
        return "[map:" + cellX + "," + cellY + (tag ? ":" + tag : "") + "]";
    }

    /**
     * Inferno-only (15 December, the user's #43): a place on Map Room 3: the same token, its tag "m3" and the world's
     * tag ([map:x,y:m3ab12cd]), so older games show it as a place and this one opens Map Room 3 there (Open).
     */
    public static Token3(cellX: int, cellY: int): string {
        return "[map:" + cellX + "," + cellY + ":m3" + IoMapShare.worldTag3() + "]";
    }

    /** The world's short tag (IoMapSnapshot.worldTag's), from Map Room 3's header when Map Room 2 isn't loaded. */
    private static worldTag3(): string {
        return IoMapSnapshot.worldTag || MapRoom3.ioWorld.replace(/[^0-9a-zA-Z]/g, "").substr(0, 6);
    }

    // ---- sharing from the map
    /**
     * Asks where to share a place: a small bubble at (x, y) of the host, kept inside `area` (the host's
     * map area).
     */
    public static ShowChooser(host: DisplayObjectContainer, x: number, y: number, area: Rectangle, cellX: int, cellY: int, ioMr3: boolean = false): void {
        let bubble: Sprite = null;
        bubble = new Sprite();
        let title: TextField = null;
        let close: Sprite = null;
        let global: MovieClip = null;
        let alliance: MovieClip = null;
        let inAlliance: boolean = ALLIANCES._allianceID > 0;
        // The leader and officers can also pin the place to the alliance board (2 October). Before the
        // player's role has loaded the button shows for any member: the server says who may.
        // (19 December, the pre-launch list's #44: a Map Room 3 place too, its pin marked as on Map Room 3)
        let canPin: boolean = inAlliance && (ALLIANCES.ioIsStaff() || ALLIANCES.ioRole() == "");
        if (inAlliance && ALLIANCES.ioRole() == "") {
            ALLIANCES.LoadMyAlliance(null);
        }
        let w: int = 236;
        let h: int = canPin ? 100 : 68;
        IoMapShare.HideChooser();
        IoMapUi.glass(bubble.graphics, w, h, 9);
        title = IoMapUi.label("", 12, IoMapUi.LIGHT, false, (w - 34) | 0);
        title.htmlText = KEYS.Get("io_t3m_ms_share_in", { "v1": IoMapUi.coord(cellX, cellY) });
        title.x = 10;
        title.y = 7;
        bubble.addChild(title);
        close = new Sprite();
        IoMapUi.hitArea(close.graphics, 20, 20);
        IoMapUi.cross(close.graphics, 5, 5, 9, IoMapUi.LIGHT);
        close.x = w - 26;
        close.y = 6;
        close.buttonMode = true;
        close.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            e.stopPropagation();
            IoMapShare.HideChooser();
        });
        bubble.addChild(close);
        global = IoMapUi.button(KEYS.Get("io_t3m_ch_tab_global"), 104, 26, (e: MouseEvent): void => {
            IoMapShare.share(host, area, BYMChat.IO_GLOBAL, cellX, cellY, ioMr3);
        }, "gold");
        global.x = 10;
        global.y = 32;
        bubble.addChild(global);
        alliance = IoMapUi.button(KEYS.Get("io_t3m_ch_tab_alliance"), 104, 26, (e: MouseEvent): void => {
            IoMapShare.share(host, area, BYMChat.IO_ALLIANCE, cellX, cellY, ioMr3);
        }, "grey");
        alliance.x = 122;
        alliance.y = 32;
        Object(alliance).setEnabled(inAlliance);
        bubble.addChild(alliance);
        if (canPin) {
            let pin: MovieClip = IoMapUi.button(KEYS.Get("io_t3m_ms_pin"), (w - 20) | 0, 26, (e: MouseEvent): void => {
                IoMapShare.HideChooser();
                IoPinEditorPopup.Show(ioMr3 ? { "x": cellX, "y": cellY, "world_id": MapRoom3.ioWorld || IoMapSnapshot.world, "map": 3, "title": "", "body": "" } : { "x": cellX, "y": cellY, "world_id": IoMapSnapshot.world, "title": "", "body": "" });
            }, "grey");
            pin.x = 10;
            pin.y = 64;
            pin.name = "ioSharePin";
            bubble.addChild(pin);
        }
        bubble.x = Math.round(Math.max(area.x + 4, Math.min(area.right - w - 4, x - w * 0.5)));
        bubble.y = Math.round(Math.max(area.y + 4, Math.min(area.bottom - h - 4, y - h - 10)));
        bubble.addEventListener(MouseEvent.MOUSE_DOWN, (e: MouseEvent): void => {
            e.stopPropagation();
        });
        bubble.name = "ioShareChooser";
        host.addChild(bubble);
        IoMapShare._chooser = bubble;
        if (bubble.stage) {
            // Closes when the mouse goes down anywhere else (next frame: not on this very click).
            TweenLite.delayedCall(0.05, (): void => {
                if (IoMapShare._chooser == bubble && bubble.stage) {
                    bubble.stage.addEventListener(MouseEvent.MOUSE_DOWN, IoMapShare.onStageDown);
                }
            });
        }
    }

    private static onStageDown(e: MouseEvent): void {
        if (IoMapShare._chooser && IoMapShare._chooser.stage && e.target instanceof DisplayObject && IoMapShare._chooser.contains(as3.cast(e.target, DisplayObject))) {
            return;
        }
        IoMapShare.HideChooser();
    }

    public static HideChooser(): void {
        if (IoMapShare._chooser) {
            if (IoMapShare._chooser.stage) {
                IoMapShare._chooser.stage.removeEventListener(MouseEvent.MOUSE_DOWN, IoMapShare.onStageDown);
            }
            if (IoMapShare._chooser.parent) {
                IoMapShare._chooser.parent.removeChild(IoMapShare._chooser);
            }
            IoMapShare._chooser = null;
        }
    }

    private static share(host: DisplayObjectContainer, area: Rectangle, mode: string, cellX: int, cellY: int, ioMr3: boolean = false): void {
        let error: string = Chat._bymChat ? Chat._bymChat.ioShareLocation(mode, ioMr3 ? IoMapShare.Token3(cellX, cellY) : IoMapShare.Token(cellX, cellY)) : KEYS.Get("io_t3m_ch_not_connected");
        IoMapShare.HideChooser();
        if (error) {
            GLOBAL.Message(error);
            return;
        }
        IoMapShare.Toast(host, KEYS.Get(mode == BYMChat.IO_ALLIANCE ? "io_t3m_ms_posted_alliance" : "io_t3m_ms_posted_global"), area.x + area.width * 0.5, area.bottom - 60);
    }

    /** A short note over the map that fades away. */
    public static Toast(host: DisplayObjectContainer, text: string, centreX: number, y: number): void {
        let toast: Sprite = null;
        toast = new Sprite();
        let label: TextField = IoMapUi.label(text, 12, IoMapUi.LIGHT, true, 300);
        label.width = label.textWidth + 8;
        label.x = 14;
        label.y = 6;
        IoMapUi.glass(toast.graphics, label.width + 28, 30, 15);
        toast.addChild(label);
        toast.mouseEnabled = false;
        toast.mouseChildren = false;
        toast.x = Math.round(centreX - toast.width * 0.5);
        toast.y = Math.round(y);
        host.addChild(toast);
        TweenLite.to(toast, 0.6, { "alpha": 0, "delay": 2.2, "onComplete": (): void => {
            if (toast.parent) {
                toast.parent.removeChild(toast);
            }
        } });
    }

    // ---- the chat
    /**
     * A chat line's html with its place tokens made into coordinates. Returns { html, links }, links being
     * { x, y, tag, label } in the order they appear; null when the line has none.
     */
    public static RenderChat(html: string): any {
        let links: any[] = null;
        links = [];
        if (!html || (html.indexOf("[map:") < 0 && html.indexOf(IoReplays.TOKEN_START) < 0 && html.indexOf("[arcade:") < 0 && html.indexOf(IoPlanShare.TOKEN_START) < 0)) {
            return null;
        }
        // (3 October: attack replays shared from the attack logs or a replay, [replay:key], show as a pill too,
        // with a play mark; clicking one watches it: IoReplays.Watch)
        IoMapShare.ANY_TOKEN.lastIndex = 0;
        let out: string = html.replace(IoMapShare.ANY_TOKEN, (...match: any[]): string => {
            if (match[10]) {
                // (QoL #688: a Yard Planner layout: its pill opens the planner's Import with it)
                let layoutLabel: string = IoMapShare.NBSP + IoMapShare.NBSP + IoMapShare.NBSP + IoMapShare.NBSP + IoPlanShare.PillLabel(match[11], match[12]) + IoMapShare.NBSP;
                links.push({ "layout": String(match[10]), "label": layoutLabel });
                return "<font color=\"#6A3F00\"><b>" + layoutLabel + "</b></font>";
            }
            if (match[8]) {
                // (QoL #372: an arcade announcement's JOIN: the same game and mode, waiting for the match)
                let joinLabel: string = IoMapShare.NBSP + IoMapShare.NBSP + IoMapShare.NBSP + IoMapShare.NBSP + KEYS.Get("io_arc2_join_pill") + IoMapShare.NBSP;
                links.push({ "arcade": String(match[8]), "mode": String(match[9]), "label": joinLabel });
                return "<font color=\"#6A3F00\"><b>" + joinLabel + "</b></font>";
            }
            if (match[4]) {
                let replayLabel: string = IoMapShare.NBSP + IoMapShare.NBSP + IoMapShare.NBSP + IoMapShare.NBSP + IoReplays.PillLabel(match[5], match[6], match[7]) + IoMapShare.NBSP;
                links.push({ "replay": String(match[4]), "label": replayLabel });
                return "<font color=\"#6A3F00\"><b>" + replayLabel + "</b></font>";
            }
            let cellX: int = match[1] | 0;
            let cellY: int = match[2] | 0;
            // (non-breaking spaces: the pin and its numbers stay on one line; the Depths' cells their own numbers)
            // (Inferno-only: a Map Room 3 place says so: its tag starts "m3", Token3; and (16 December, the user's:
            // "sharing a place from MR2 should say MR2 in front in the chat the way that an MR3 share does") a Map Room
            // 2 place "MR2")
            let mr3: boolean = Boolean(match[3]) && String(match[3]).indexOf("m3") == 0;
            let label: string = IoMapShare.NBSP + IoMapShare.NBSP + IoMapShare.NBSP + IoMapShare.NBSP + KEYS.Get(mr3 ? "io_ui_mr3" : "io_ui_mr2") + IoMapShare.NBSP + (mr3 ? cellX + "," + cellY : IoMapUi.coord(cellX, cellY).split(" ").join(IoMapShare.NBSP)) + IoMapShare.NBSP;
            links.push({ "x": cellX, "y": cellY, "tag": match[3] ? String(match[3]) : "", "label": label });
            return "<font color=\"#6A3F00\"><b>" + label + "</b></font>";
        });
        return links.length > 0 ? { "html": out, "links": links } : null;
    }

    /**
     * Draws the pills behind a chat line's places and makes them clickable. `line` is the line's clip,
     * `text` its text field (already laid out).
     */
    public static DecorateChat(line: MovieClip, text: TextField, links: any[]): void {
        let plain: string = text.text;
        let from: int = 0;
        let link: any = null;
        let start: int = 0;
        let pills: Shape = new Shape();
        for (link of as3.values(links)) {
            start = plain.indexOf(String(link.label), from);
            if (start < 0) {
                continue;
            }
            link.start = start;
            link.end = start + String(link.label).length;
            from = link.end | 0;
        }
        pills.x = text.x;
        pills.y = text.y;
        line.addChildAt(pills, Math.max(0, line.getChildIndex(text)) | 0);
        IoMapShare._decorated.set(line, { "text": text, "links": links, "pills": pills, "width": -1 });
        IoMapShare.RelayoutChat(line);
        line.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            let hit: any = IoMapShare.linkAt(text, links);
            if (hit) {
                e.stopPropagation();
                SOUNDS.Play("click1");
                if (hit.arcade) {
                    ArcadeWindow.ioJoin(String(hit.arcade), String(hit.mode));
                } else if (hit.layout) {
                    IoPlanShare.OpenShared(String(hit.layout));
                } else if (hit.replay) {
                    IoReplays.Watch(String(hit.replay));
                } else {
                    IoMapShare.Open(hit.x | 0, hit.y | 0, String(hit.tag));
                }
            }
        });
        line.addEventListener(MouseEvent.MOUSE_MOVE, (e: MouseEvent): void => {
            let over: boolean = IoMapShare.linkAt(text, links) != null;
            if (line.buttonMode != over) {
                line.buttonMode = over;
                line.useHandCursor = over;
            }
        });
    }

    /** The chat has laid its line out again (a new width): the pills follow the text. */
    public static RelayoutChat(line: DisplayObject): void {
        let entry: any = IoMapShare._decorated.get(line);
        let link: any = null;
        let g: Graphics = null;
        if (!entry || entry.width == as3.cast(entry.text, TextField).width) {
            return;
        }
        entry.width = as3.cast(entry.text, TextField).width;
        g = as3.cast(entry.pills, Shape).graphics;
        g.clear();
        for (link of as3.values(entry.links)) {
            if ((link.end | 0) > 0) {
                IoMapShare.drawPill(g, as3.cast(entry.text, TextField), link.start | 0, link.end | 0, Boolean(link.replay));
            }
        }
    }

    private static linkAt(text: TextField, links: any[]): any {
        let index: int = text.getCharIndexAtPoint(text.mouseX, text.mouseY);
        if (index < 0) {
            return null;
        }
        for (let link of as3.values(links)) {
            if (link.end > 0 && index >= (link.start | 0) && index < (link.end | 0)) {
                return link;
            }
        }
        return null;
    }

    /** A rounded pill behind characters start to end (one per line they are on), a pin at its start. */
    private static drawPill(g: Graphics, text: TextField, start: int, end: int, replay: boolean = false): void {
        let box: Rectangle = null;
        let line: int = -1;
        let lineBox: Rectangle = null;
        let first: boolean = true;
        let i: int = start;
        let boxes: any[] = [];
        while (i < end) {
            box = text.getCharBoundaries(i);
            if (box) {
                if (text.getLineIndexOfChar(i) != line || !lineBox) {
                    line = text.getLineIndexOfChar(i);
                    lineBox = box.clone();
                    boxes.push(lineBox);
                } else {
                    lineBox.width = Math.max(lineBox.right, box.right) - lineBox.x;
                    lineBox.height = Math.max(lineBox.height, box.height);
                }
            }
            i++;
        }
        for (box of as3.values(boxes)) {
            IoMapUi.roundBox(g, box.x, box.y + 1, box.width, box.height - 1, 16245667, 1, 0xB8860B, Math.min(8, box.height / 2), 1);
            if (first) {
                if (replay) {
                    // (a play mark, for a replay)
                    let h: number = Math.min(10, box.height - 5);
                    let cy: number = box.y + box.height * 0.5 + 0.5;
                    g.lineStyle();
                    g.beginFill(6962944, 1);
                    g.moveTo(box.x + 4, cy - h * 0.5);
                    g.lineTo(box.x + 4 + h * 0.85, cy);
                    g.lineTo(box.x + 4, cy + h * 0.5);
                    g.lineTo(box.x + 4, cy - h * 0.5);
                    g.endFill();
                } else {
                    IoMapUi.pin(g, box.x + 7, box.y + box.height - 2, 12092939, Math.min(12, box.height - 3), 6962944);
                }
                first = false;
            }
        }
    }

    // ---- opening a shared place
    /** Opens the map at a place from chat (or moves the open map there). */
    public static Open(cellX: int, cellY: int, tag: string): void {
        let where: Point = new Point(cellX, cellY);
        // (Inferno-only: a Map Room 3 place (Token3): Map Room 3, there, for those who have it)
        if (GLOBAL.INFERNO_ONLY && tag && tag.indexOf("m3") == 0) {
            let w3: string = tag.substr(2);
            if (w3 && IoMapShare.worldTag3() && w3 != IoMapShare.worldTag3()) {
                GLOBAL.Message(KEYS.Get("io_t3m_ms_other_world"));
                return;
            }
            // (19 December, #47: not known yet (a fresh session): checked once Map Room 3's header says it)
            MapRoom3.ioPendingTag = w3 && !IoMapShare.worldTag3() ? w3 : null;
            if (!GLOBAL._flags || !GLOBAL._flags.io_mr3) {
                GLOBAL.Message(KEYS.Get("io_mr3_closed"));
                return;
            }
            // (19 December, #47: a link opened counts for the quest book, as Map Room 2's)
            IoQuests.once("map_openlink");
            if (MapRoomManager.instance.ioInMr3 && MapRoomManager.instance.isOpen && MapRoom3.mapRoom3Window) {
                MapRoom3.mapRoom3Window.ioRemember();
                MapRoom3.mapRoom3Window.NavigateToIndex(where);
                return;
            }
            if (BASE.ioAttackRunning() || GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
                GLOBAL.Message(KEYS.Get("io_t3m_ms_not_attack"));
                return;
            }
            // (17 December, the night's bug hunt: Map Room 2 open: it's shut first and Map Room 3 opens there; the link
            // did nothing, and the place was kept for the next time Map Room 3 opened, which then went there unasked)
            if (GLOBAL.isMapOpen()) {
                IoMapShare.ioSwitchMap(3, where);
                return;
            }
            MapRoom3.ioFocus = where;
            GLOBAL.ShowMap(null, 3);
            if (!GLOBAL.ioMapOpening()) {
                MapRoom3.ioFocus = null;
            }
            return;
        }
        if (tag && IoMapSnapshot.world && tag != IoMapSnapshot.worldTag) {
            GLOBAL.Message(KEYS.Get("io_t3m_ms_other_world"));
            return;
        }
        IoQuests.once("map_openlink");
        // (the quest book)
        if ((cellX < 0 || cellY < 0 || cellX >= MapRoom._mapWidth || cellY >= MapRoom._mapHeight) && !IoUnderworld.isUnder(cellX, cellY)) {
            return;
        }
        if (MapRoom._open && MapRoom._mc && MapRoom._mc.parent) {
            MapRoom.JumpTo(where);
            MapRoom._mc.ioMarkSpot(cellX, cellY);
            return;
        }
        if (BASE.ioAttackRunning() || GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
            GLOBAL.Message(KEYS.Get("io_t3m_ms_not_attack"));
            return;
        }
        // (17 December: Map Room 3 open: it's shut first and Map Room 2 opens there, as above)
        if (GLOBAL.INFERNO_ONLY && GLOBAL.isMapOpen() && MapRoomManager.instance.ioInMr3) {
            IoMapShare._pendingTag = tag && !IoMapSnapshot.world ? tag : null;
            IoMapShare.ioSwitchMap(2, where);
            return;
        }
        IoMapShare._pendingTag = tag && !IoMapSnapshot.world ? tag : null;
        MapRoom.ioFocus = where;
        MapRoom.ioMark = where;
        GLOBAL.ShowMap();
        if (!GLOBAL.ioMapOpening()) {
            MapRoom.ioFocus = null;
            // the map didn't open: don't jump there the next time it does
            MapRoom.ioMark = null;
            IoMapShare._pendingTag = null;
        }
    }

    /**
     * Inferno-only (17 December): the other map room open: it's shut, and once the yard is back (up to 10 s) map room
     * `which` (2 or 3) opens at `where`, marked on Map Room 2.
     */
    private static ioSwitchMap(which: int, where: Point): void {
        MapRoomManager.instance.Hide();
        let started: number = getTimer();
        let poll: Sprite = new Sprite();
        let step = (e: any): void => {
            if (GLOBAL.isMapOpen() || BASE._loading) {
                if (getTimer() - started < 10000) {
                    return;
                }
                poll.removeEventListener(Event.ENTER_FRAME, step);
                return;
            }
            poll.removeEventListener(Event.ENTER_FRAME, step);
            if (which == 3) {
                MapRoom3.ioFocus = where;
                GLOBAL.ShowMap(null, 3);
                if (!GLOBAL.ioMapOpening()) {
                    MapRoom3.ioFocus = null;
                }
            } else {
                MapRoom.ioFocus = where;
                MapRoom.ioMark = where;
                GLOBAL.ShowMap();
                if (!GLOBAL.ioMapOpening()) {
                    MapRoom.ioFocus = null;
                    MapRoom.ioMark = null;
                    IoMapShare._pendingTag = null;
                    // (17 December night: Map Room 3 shut leaves no yard on screen (its window took the yard away, and
                    // is left by loading one): Map Room 2 not opening (a message said why), the main yard comes back)
                    if (!GLOBAL.isMapOpen() && !BASE._loading) {
                        BASE.LoadBase(null, 0, 0, GLOBAL.e_BASE_MODE.BUILD, false, EnumYardType.MAIN_YARD);
                    }
                }
            }
        };
        poll.addEventListener(Event.ENTER_FRAME, step);
    }

    /**
     * Opens the map on a cell of the player's own world (or moves the open map there), marked: the
     * leaderboards' Jump (com/monsters/leaderboards/IoLeaderboards). Its caller has made sure it is the
     * player's world.
     */
    public static OpenOwnWorld(cellX: int, cellY: int): void {
        let where: Point = new Point(cellX, cellY);
        if (cellX < 0 || cellY < 0) {
            return;
        }
        if (MapRoom._open && MapRoom._mc && MapRoom._mc.parent) {
            MapRoom.JumpTo(where);
            MapRoom._mc.ioMarkSpot(cellX, cellY);
            return;
        }
        if (BASE.ioAttackRunning() || GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK) {
            GLOBAL.Message(KEYS.Get("io_t3m_ms_not_attack"));
            return;
        }
        MapRoom.ioFocus = where;
        MapRoom.ioMark = where;
        GLOBAL.ShowMap();
        if (!GLOBAL.ioMapOpening()) {
            MapRoom.ioFocus = null;
            // the map didn't open: don't jump there the next time it does
            MapRoom.ioMark = null;
        }
    }

    /** The map now knows its world: a place opened from another world's chat is said to be so. */
    public static CheckPendingWorld(): void {
        if (IoMapShare._pendingTag && IoMapSnapshot.world) {
            if (IoMapShare._pendingTag != IoMapSnapshot.worldTag) {
                GLOBAL.Message(KEYS.Get("io_t3m_ms_other_world2"));
            }
            IoMapShare._pendingTag = null;
        }
    }
}
