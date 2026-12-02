import { ASObject } from "as3";
import { clearTimeout, setTimeout } from "flash/utils";
import { BASE, GLOBAL, KEYS, PLEASEWAIT } from "@game";

/**
 * Inferno-only (1 December, 72's #84: "Just wait to do the action until the yard is done saving", and #85: "maybe also
 * put it in the loading screen while waiting"): leaving the yard (watching a replay, visiting a yard, going to an
 * outpost or home) while it was still saving said "Your yard is still saving. Try again in a moment." and did nothing.
 * Now the game waits: a save still waiting to go is sent at once, "Saving your yard…" shows in the waiting box, and the
 * moment the save is done, what the player asked for goes ahead. If it takes too long (TIMEOUT_MS), the old message.
 */
export class IoSaveWait extends ASObject {
    /** How long the game waits for a save before it gives up and says so. */
    public static readonly TIMEOUT_MS: number = 20000;

    private static readonly STEP_MS: number = 100;

    /** What goes ahead once the yard is saved (the latest asked for). */
    private static _then: Function = null;

    /** The message if the save doesn't finish in time. */
    private static _failKey: string = null;

    private static _until: number = 0;

    private static _timer: any = null;

    /** When the last save was sent from here (one a second at most). */
    private static _sent: number = 0;

    public $ctor(): void {
        super.$ctor();
    }

    /** The yard is being saved, or has a save waiting to go. */
    public static get saving(): boolean {
        return BASE._saving || BASE._saveCounterA != BASE._saveCounterB;
    }

    /** Waiting now (the "Saving your yard…" box is up). */
    public static get waiting(): boolean {
        return IoSaveWait._then != null;
    }

    /**
     * The yard is still saving: waits for it, then calls then() (true: the caller stops here, then() does the rest
     * later). Not saving: false, the caller goes on now. (A yard whose saves are held, the Designer's or a test's: its
     * save never comes, so the old message.)
     */
    public static wait(then: Function, failKey: string): boolean {
        if (!IoSaveWait.saving) {
            return false;
        }
        if (!GLOBAL.INFERNO_ONLY || BASE._blockSave) {
            GLOBAL.Message(KEYS.Get(failKey));
            return true;
        }
        IoSaveWait._then = then;
        IoSaveWait._failKey = failKey;
        IoSaveWait._until = Date.now() + IoSaveWait.TIMEOUT_MS;
        // (a save waiting its turn, the game saves a moment after a change: sent now, not in a few seconds)
        IoSaveWait.send();
        if (IoSaveWait._timer == null) {
            PLEASEWAIT.Hide();
            PLEASEWAIT.Show(KEYS.Get("io_save_wait"));
            IoSaveWait._timer = setTimeout(IoSaveWait.step, IoSaveWait.STEP_MS);
        }
        return true;
    }

    private static step(): void {
        IoSaveWait._timer = null;
        if (IoSaveWait._then == null) {
            return;
        }
        if (!IoSaveWait.saving) {
            let then: Function = IoSaveWait._then;
            IoSaveWait.stop();
            then();
            return;
        }
        if (Date.now() >= IoSaveWait._until) {
            let failKey: string = IoSaveWait._failKey;
            IoSaveWait.stop();
            GLOBAL.Message(KEYS.Get(failKey));
            return;
        }
        // (another change since, or a save that failed and waits to be tried again: sent now)
        IoSaveWait.send();
        IoSaveWait._timer = setTimeout(IoSaveWait.step, IoSaveWait.STEP_MS);
    }

    /** A save waiting to go sent now (not while one is on its way; one a second at most). */
    private static send(): void {
        if (BASE._saving || BASE._saveCounterA == BASE._saveCounterB || Date.now() - IoSaveWait._sent < 1000) {
            return;
        }
        IoSaveWait._sent = Date.now();
        try {
            BASE.SaveB();
        } catch (e) {
        }
    }

    /** No more waiting (the box down, nothing to do after). */
    public static stop(): void {
        if (IoSaveWait._timer != null) {
            clearTimeout(IoSaveWait._timer);
            IoSaveWait._timer = null;
        }
        IoSaveWait._then = null;
        IoSaveWait._failKey = null;
        PLEASEWAIT.Hide();
    }
}
