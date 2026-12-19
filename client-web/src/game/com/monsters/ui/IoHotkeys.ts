import * as as3 from "as3";
import { int } from "as3";
import { Event, KeyboardEvent } from "flash/events";
import { TextField, TextFieldType } from "flash/text";
import { IoMr3Help, ArcadeWindow, ArrowKeyState, ATTACK, BUILDINGS, CasinoWindow, com_monsters_maproom_advanced_MapRoom as MapRoom, CREATUREBUTTON, GLOBAL, IoTd, IoTdUi, KEYS, MAP, MapRoomManager, MESSAGE, PLANNER, QUESTS, IoTilt, MapRoom3, MapRoom3Window, UI2, UI_BOTTOM, WMATTACK } from "@game";

/**
 * Inferno-only (15 October, QoL #35 and #38): keys in the player's own yard.
 *
 *  - the arrows or W A S D move the view, + and - zoom in and out, H goes to the Under Hall (#35);
 *  - B the build menu, P the Yard Planner, T the Store, M the map, Q the Quest Book, F full screen, and ? the list of
 *    keys (#38). (C banks every harvester, R reloads the last fling in an attack, Enter and Esc close: IoEscape.)
 *
 * On Map Room 3 (16 December): the arrows or W A S D move (held: MapRoom3Window.KeyScroll).
 * On the map (#41): the arrows or W A S D move, + and - zoom, H home, B bookmarks the place in the middle, F Find
 * (MapRoomPopup.ioKey). In an attack (#80): 1 to 9 put one of that row's monsters in the Flinger (Shift: as many as
 * fit), Space flings where the pointer is, and Esc with nothing to close empties the Flinger.
 *
 * Only with no window open, not while typing, not in the Pit, the Arcade or Hellgate (they have keys of their own),
 * and never with Ctrl, Alt or Cmd (the browser's), nor Shift with the arrows (the photo mode's).
 * In Hellgate (#378): IoTdUi.ioKey (Space, F, P, Q W E R, S, Tab). In the Pit (#386): CasinoWindow.ioKey.
 */
export class IoHotkeys {
    private static _on: boolean = false;

    /** How far an arrow press moves the view, in the yard's pixels. */
    public static readonly STEP: int = 90;

    public static Setup(stage: any): void {
        if (IoHotkeys._on || !GLOBAL.INFERNO_ONLY || !stage) {
            return;
        }
        IoHotkeys._on = true;
        stage.addEventListener(KeyboardEvent.KEY_DOWN, (e: KeyboardEvent): void => {
            try {
                IoHotkeys.onKey(e, stage);
            } catch (err) {
            }
        });
        // (16 December: Map Room 3 scrolls while an arrow is held (MapRoom3Window.KeyScroll), so it needs the key's
        // letting go too; always passed on, so a key let go while typing doesn't stay held)
        // (and none left held when the window loses the keyboard: its letting go never comes then)
        stage.addEventListener(Event.DEACTIVATE, (e: Event): void => {
            ArrowKeyState.Reset();
        });
        stage.addEventListener(KeyboardEvent.KEY_UP, (e: KeyboardEvent): void => {
            try {
                let a: int = IoHotkeys.mr3Arrow(e.keyCode | 0);
                if (a) {
                    ArrowKeyState.KeyUp({ "keyCode": a } as any);
                }
            } catch (err) {
            }
        });
    }

    /** Map Room 3's arrow for a key (W A S D too, as on Map Room 2), 0 for none. */
    private static mr3Arrow(k: int): int {
        switch (k) {
            case 37:
            case 65:
                return 37;
            case 39:
            case 68:
                return 39;
            case 38:
            case 87:
                return 38;
            case 40:
            case 83:
                return 40;
        }
        return 0;
    }

    /** Whether the keys are the yard's now. */
    public static get free(): boolean {
        if (GLOBAL.mode != GLOBAL.e_BASE_MODE.BUILD && GLOBAL.mode != GLOBAL.e_BASE_MODE.IBUILD) {
            return false;
        }
        if (MapRoomManager.instance.isOpen || GLOBAL._newBuilding) {
            return false;
        }
        return IoHotkeys.nothingOpen();
    }

    /** No window, message, game or the Pit open over the yard (or the map). */
    public static nothingOpen(): boolean {
        if (CasinoWindow.isOpen || ArcadeWindow.isOpen || IoTd.on || WMATTACK.ioQuiet() || GLOBAL.isHalted) {
            return false;
        }
        // (a window's dark backdrop: GLOBAL.BlockerAdd)
        if (GLOBAL.ioBlocked) {
            return false;
        }
        let win: any = GLOBAL._layerWindows;
        if (win) {
            for (let i: int = 0; i < win.numChildren; i++) {
                let d: any = win.getChildAt(i);
                if (d && d.visible) {
                    return false;
                }
            }
        }
        return !IoHotkeys.messageUp();
    }

    /** A message showing on top. */
    public static messageUp(): boolean {
        let top: any = GLOBAL._layerTop;
        if (top) {
            for (let i: int = 0; i < top.numChildren; i++) {
                let d: any = top.getChildAt(i);
                if (d instanceof MESSAGE && d.visible) {
                    return true;
                }
            }
        }
        return false;
    }

    private static onKey(e: KeyboardEvent, stage: any): void {
        if (e.ctrlKey || e.altKey || (e as any).metaKey) {
            return;
        }
        let focus: any = stage.focus;
        // (19 December, the overnight hunt: only a box still on the screen: one closed with the focus on it (Jump, a
        // bookmark's name) left every key dead until a click)
        if (focus instanceof TextField && (focus as TextField).type == TextFieldType.INPUT) {
            if (focus.stage) {
                return;
            }
            stage.focus = null;
        }
        let k: int = e.keyCode | 0;
        // "?" (Shift and / on most keyboards), before the Shift test below
        if (k == 191 && e.shiftKey && IoHotkeys.free) {
            IoHotkeys.showList();
            return;
        }
        // (16 December, loop 3: and Map Room 3's own keys, on it)
        if (k == 191 && e.shiftKey && !(e as any).repeat && MapRoomManager.instance.isOpen && MapRoomManager.instance.ioInMr3 && IoHotkeys.nothingOpen()) {
            // (19 December, #20: the help, at its keys' page)
            IoMr3Help.Show(-1);
            return;
        }
        if (CasinoWindow.isOpen && GLOBAL.INFERNO_ONLY) {
            // (QoL #386: the Pit's keys)
            if (!e.shiftKey && !IoHotkeys.messageUp()) {
                CasinoWindow.ioKey(k);
            }
            return;
        }
        if (IoTd.on && GLOBAL.INFERNO_ONLY) {
            // (QoL #378: Hellgate's own keys, with no message or window over it)
            if (!e.shiftKey && !GLOBAL.ioBlocked && !IoHotkeys.messageUp()) {
                IoTdUi.ioKey(k);
            }
            return;
        }
        if (IoHotkeys.attacking) {
            IoHotkeys.attackKey(k, e.shiftKey);
            return;
        }
        // (16 December: Map Room 3's arrows (and W A S D), which nothing passed to it before, so its keys never moved it)
        if (!e.shiftKey && GLOBAL.INFERNO_ONLY && MapRoomManager.instance.isOpen && MapRoomManager.instance.ioInMr3 && MapRoom3.mapRoom3Window) {
            let a: int = IoHotkeys.mr3Arrow(k);
            if (a && IoHotkeys.nothingOpen()) {
                ArrowKeyState.KeyDown({ "keyCode": a } as any);
            } else if (IoHotkeys.nothingOpen()) {
                // (16 December, as Map Room 2's, QoL #41: + and - zoom, H goes home)
                if (k == 187 || k == 107 || k == 61) {
                    MapRoom3.mapRoom3Window.ioZoomStep(1);
                } else if (k == 189 || k == 109 || k == 173) {
                    MapRoom3.mapRoom3Window.ioZoomStep(-1);
                } else if ((e as any).repeat) {
                    // (16 December, loop 3: a held key isn't pressed again and again: held, T and F flickered their
                    // panels and Backspace went all the way Back)
                    return;
                } else if (k == 48 || k == 96) {
                    // (0: close up, 9: the whole map, the critics')
                    MapRoom3.mapRoom3Window.ioGoStep(0);
                } else if (k == 57 || k == 105) {
                    MapRoom3.mapRoom3Window.ioGoStep(MapRoom3Window.ioSteps - 1);
                } else if (k == 72 && MapRoom3.mapRoom3WindowHUD) {
                    MapRoom3.mapRoom3WindowHUD.ioGoHome();
                } else if (k == 70 && MapRoom3.mapRoom3WindowHUD) {
                    // (F opens Find, as on Map Room 2)
                    MapRoom3.mapRoom3WindowHUD.ioToggleFind();
                } else if (k == 84 && MapRoom3.mapRoom3WindowHUD) {
                    // (T Targets, J Jump, B Bookmarks, Backspace Back: the critics')
                    MapRoom3.mapRoom3WindowHUD.ioToggleTargets();
                } else if (k == 74 && MapRoom3.mapRoom3WindowHUD) {
                    MapRoom3.mapRoom3WindowHUD.ioOpenJump();
                } else if (k == 66 && MapRoom3.mapRoom3WindowHUD) {
                    MapRoom3.mapRoom3WindowHUD.ioOpenBookmarks();
                } else if (k == 8) {
                    MapRoom3.mapRoom3Window.ioGoBack();
                }
            }
            return;
        }
        if (!e.shiftKey && GLOBAL.INFERNO_ONLY && MapRoomManager.instance.isOpen && MapRoom._mc && MapRoom._mc.parent && IoHotkeys.nothingOpen()) {
            MapRoom._mc.ioKey(k);
            return;
        }
        if (e.shiftKey || !IoHotkeys.free) {
            return;
        }
        switch (k) {
            case 37:
            case 65:
                IoHotkeys.pan(-1, 0);
                break;
            case 39:
            case 68:
                IoHotkeys.pan(1, 0);
                break;
            case 38:
            case 87:
                IoHotkeys.pan(0, -1);
                break;
            case 40:
            case 83:
                IoHotkeys.pan(0, 1);
                break;
            case 187:
            case 107:
            case 61:
                if (GLOBAL._zoomed) {
                    GLOBAL.Zoom();
                }
                break;
            case 189:
            case 109:
            case 173:
                if (!GLOBAL._zoomed) {
                    GLOBAL.Zoom();
                }
                break;
            case 72:
                if (GLOBAL.townHall && (GLOBAL.townHall as any)._mc) {
                    MAP.FocusTo((GLOBAL.townHall as any)._mc.x | 0, (GLOBAL.townHall as any)._mc.y | 0, 0.4);
                }
                break;
            case 66:
                BUILDINGS.Show();
                break;
            case 80:
                PLANNER.Show();
                break;
            case 84:
                UI_BOTTOM.clickedStore(null);
                break;
            case 77:
                GLOBAL.ShowMap();
                break;
            case 81:
                QUESTS.Show();
                break;
            case 70:
                GLOBAL.goFullScreen(null);
                break;
        }
    }

    /** In an attack with monsters to fling (a map attack, the arcade's Siege). */
    public static get attacking(): boolean {
        let m: string = GLOBAL.mode;
        let b: any = GLOBAL.e_BASE_MODE;
        if (m != b.ATTACK && m != b.IATTACK && m != b.WMATTACK && m != b.IWMATTACK) {
            return false;
        }
        return !MapRoomManager.instance.isOpen && !!UI2._top && !!UI2._top._creatureButtons && UI2._top._creatureButtons.length > 0;
    }

    /** The monster rows of the attack bar, top to bottom (the champion's row isn't numbered). */
    public static monsterRows(): CREATUREBUTTON[] {
        let rows: CREATUREBUTTON[] = [];
        for (let b of UI2._top && UI2._top._creatureButtons ? UI2._top._creatureButtons : []) {
            if (b instanceof CREATUREBUTTON) {
                rows.push(b as CREATUREBUTTON);
            }
        }
        rows.sort((a: CREATUREBUTTON, b: CREATUREBUTTON): number => (a as any).m_index - (b as any).m_index || a.y - b.y);
        return rows;
    }

    private static attackKey(k: int, shift: boolean): void {
        if (!IoHotkeys.nothingOpen()) {
            return;
        }
        let n: int = k >= 49 && k <= 57 ? (k - 49) | 0 : (k >= 97 && k <= 105 ? (k - 97) | 0 : -1);
        if (n >= 0) {
            let rows: CREATUREBUTTON[] = IoHotkeys.monsterRows();
            if (n < rows.length) {
                let row: CREATUREBUTTON = rows[n];
                if (UI2._top.BombDeselect) {
                    UI2._top.BombDeselect();
                }
                if (shift) {
                    ATTACK.ioFill(row._creatureID);
                } else {
                    ATTACK.BucketAdd(row._creatureID);
                }
                row.Update();
                ATTACK.BucketUpdate();
            }
            return;
        }
        if (k == 32 && !shift) {
            IoHotkeys.fling();
        }
    }

    /** Space in an attack: the Flinger's load dropped where the pointer is (as a click there does). */
    public static fling(): boolean {
        let zone: any = ATTACK._dropZone;
        if (!zone || !zone.parent || ATTACK._countdown < 0) {
            return false;
        }
        zone.Follow();
        zone.Drop();
        return true;
    }

    /** Esc in an attack with nothing to close (IoEscape): the Flinger emptied. */
    public static escNothing(): void {
        // (16 December: on Map Room 3, Esc puts away the place's card that is open)
        if (GLOBAL.INFERNO_ONLY && MapRoomManager.instance.isOpen && MapRoomManager.instance.ioInMr3 && MapRoom3.mapRoom3Window) {
            // (and Find's panel first, when it is open)
            if (!MapRoom3.mapRoom3WindowHUD || !MapRoom3.mapRoom3WindowHUD.ioCloseFind()) {
                MapRoom3.mapRoom3Window.ioCloseCard();
            }
            return;
        }
        if (!IoHotkeys.attacking) {
            return;
        }
        let any: boolean = false;
        for (let id in ATTACK._flingerBucket) {
            if (ATTACK.ioEmpty(id) > 0) {
                any = true;
            }
        }
        if (any) {
            for (let row of IoHotkeys.monsterRows()) {
                row.Update();
            }
            ATTACK.BucketUpdate();
        }
    }

    /** The view moved by one step (MAP.FocusTo's own terms: the ground at 380 - x, 340 - y). */
    public static pan(dx: int, dy: int): void {
        let g: any = MAP._GROUND;
        if (!g) {
            return;
        }
        let k: number = IoTilt.canvasK > 0 ? IoTilt.canvasK : 1;
        // (from where a glide already started is heading, so a held key keeps going)
        let gx: number = MAP._autoScroll ? MAP.tx : g.x;
        let gy: number = MAP._autoScroll ? MAP.ty : g.y;
        MAP.FocusTo((380 - gx + dx * IoHotkeys.STEP) | 0, ((340 - gy) / k + dy * IoHotkeys.STEP) | 0, 0.15);
    }

    private static showList(): void {
        GLOBAL.Message(KEYS.Get("io_keys_list"));
    }
}
