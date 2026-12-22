import * as as3 from "as3";
import { ASObject, int } from "as3";
import { MovieClip, Shape, Sprite } from "flash/display";
import { MouseEvent, TimerEvent } from "flash/events";
import { TextField, TextFormatAlign } from "flash/text";
import { Timer, getTimer, setTimeout } from "flash/utils";
import { BASE, BFOUNDATION, BMUSHROOM, CasinoUI, GLOBAL, InstanceManager, IoHfoIce, IoToast, IoWin, KEYS, LOGIN, MUSHROOMS, QUEUE, SecNum, SOUNDS, URLLoaderApi } from "@game";

/**
 * Inferno-only (27 November, admintester's: "Show a button for a list of upgrades/calcifications that you can make on
 * the yard. The list should have start and queue options with an additional option for pick warts before starting
 * next on queue."):
 *
 *  - The workers' column has Jobs (UI_WORKERS) in the player's own yards. It opens a list of every building that can
 *    be upgraded or calcified next (not walls: their Upgrade All), what it costs and how long it takes, with Start
 *    (at once, as the building's own Upgrade or Calcify does) and Queue.
 *  - The queue: jobs started in turn, by themselves, as workers come free and the resources are there (the first in
 *    line that can start, then the next). Kept in this browser for each yard; it runs while the game has the yard
 *    open. "Pick warts first": before the next job, the yard's warts are picked (MUSHROOMS.ioPickAll), then it starts.
 *  - A queued job that can't be any more (the building gone, or upgraded past it by hand) is dropped.
 *
 * (28 November, 72's report #48: "signing out and in clears the job queue", and suggestion #49: "make the job queue
 * look and function nicer. Once added to the queue list it should remove from the bottom list. Allow reordering of
 * whats in the queue list. Allow sorting by what is the shortest upgrade. More options and more functionality. Make
 * everything persist between logging out and in."):
 *  - Kept with the account (jobs/get, jobs/set: services/yard/jobs.ts) for each yard, the browser's copy the fallback
 *    (a queue only in this browser, from before, goes to the server once). The runner waits for the server's answer
 *    (10 s at most) before it starts anything, and never drops a job while the yard has no buildings (being torn down
 *    or laid out).
 *  - A queued job leaves the list below; that building's next job after the queued ones takes its place (Queue only).
 *  - The queue: all of it, a page of 5 at a time, each with to the top, up, down and remove.
 *  - The list: sorted ready first, quickest, cheapest or by building; showing every building, defences, resources or
 *    the rest; upgrades and calcifications, or one of them. The choices kept with the queue.
 */
export class IoJobs extends ASObject {
    private static readonly KEY: string = "bymr-jobq-";
    private static readonly ROWS: int = 6;
    private static readonly QROWS: int = 5;
    /** (28 November) How many jobs a yard's queue holds (the user's choice; it was 40). */
    public static readonly MAX: int = 200;
    /** How long the warts are waited for before the next job starts anyway. */
    private static readonly WART_WAIT_MS: int = 180000;

    private static _queue: any[] = [];
    private static _base: string = null;
    private static _wartsFirst: boolean = false;
    private static _ticker: Timer = null;
    private static _wartsSince: int = 0;
    private static _win: any = null;
    private static _page: int = 0;
    /** (28 November) The queue's page, the list's sort (0-3), buildings (0-3) and jobs (0-2). */
    private static _qpage: int = 0;
    private static _sort: int = 0;
    private static _filter: int = 0;
    private static _kinds: int = 0;
    /** The yard the server's copy was asked for, whether it has answered, and whether anything changed meanwhile. */
    private static _asked: string = null;
    private static _ready: boolean = false;
    private static _askedAt: int = 0;
    private static _changed: boolean = false;
    private static _sending: boolean = false;
    private static _sendAgain: boolean = false;

    public $ctor(): void {
        super.$ctor();
    }

    /** The player's own main yard (or Inferno main yard), being built: not an outpost (28 November, #53). */
    public static ownYard(): boolean {
        // (28 November, 72's #53: the main yard only, not an outpost)
        return GLOBAL.INFERNO_ONLY && GLOBAL.mode == GLOBAL.e_BASE_MODE.BUILD && !GLOBAL.ioDesignMode() && String(BASE._userID) == String(LOGIN._playerID) && !!BASE._loadedBaseID && BASE.isMainYardOrInfernoMainYard;
    }

    // ---- the queue, kept with the account for each yard (28 November), and in the browser
    private static load(): void {
        let base: string = String(BASE._loadedBaseID);
        if (IoJobs._base == base) {
            return;
        }
        IoJobs._base = base;
        IoJobs._queue = [];
        IoJobs._wartsFirst = false;
        IoJobs._sort = IoJobs._filter = IoJobs._kinds = 0;
        try {
            IoJobs.apply(JSON.parse(window.localStorage.getItem(IoJobs.KEY + base) || "null"));
        } catch (err) {
        }
        IoJobs.ask(base);
    }

    /** Takes a kept copy: { q, w, s, f, k }. */
    private static apply(o: any): void {
        if (!o) {
            return;
        }
        IoJobs._queue = [];
        if (Array.isArray(o.q)) {
            for (let e of o.q) {
                if (e && (e.kind == "upgrade" || e.kind == "fortify") && Number(e.id) >= 0 && Number(e.lvl) > 0 && IoJobs._queue.length < IoJobs.MAX) {
                    IoJobs._queue.push({ "id": Number(e.id) | 0, "kind": String(e.kind), "lvl": Number(e.lvl) | 0 });
                }
            }
        }
        IoJobs._wartsFirst = !!o.w;
        let small: Function = (v: any, n: int): int => (Number(v) >= 0 && Number(v) < n ? Number(v) | 0 : 0);
        IoJobs._sort = small(o.s, 4);
        IoJobs._filter = small(o.f, 4);
        IoJobs._kinds = small(o.k, 3);
    }

    private static data(): any {
        return { "q": IoJobs._queue, "w": IoJobs._wartsFirst ? 1 : 0, "s": IoJobs._sort, "f": IoJobs._filter, "k": IoJobs._kinds };
    }

    /** The server's copy for the yard: taken, unless something changed here meanwhile (then this one is sent). */
    private static ask(base: string): void {
        if (IoJobs._asked == base) {
            return;
        }
        IoJobs._asked = base;
        IoJobs._ready = false;
        IoJobs._changed = false;
        IoJobs._askedAt = getTimer();
        let had: boolean = IoJobs._queue.length > 0 || IoJobs._wartsFirst || IoJobs._sort + IoJobs._filter + IoJobs._kinds > 0;
        let done: Function = (r: any): void => {
            if (IoJobs._asked != base) {
                return;
            }
            IoJobs._ready = true;
            if (!r || (r.error !== 0 && r.error !== "0")) {
                return;
            }
            if (r.jobs && !IoJobs._changed && IoJobs._base == base) {
                IoJobs.apply(r.jobs);
                IoJobs.keepHere();
                IoJobs.refresh();
            } else if (!r.jobs && had || IoJobs._changed) {
                // (none kept yet: this browser's, from before, goes up; or what changed meanwhile)
                IoJobs.send();
            }
        };
        try {
            new URLLoaderApi().load(GLOBAL.serverUrl + "jobs/get", [["baseid", base]], done, (e: any = null): void => {
                if (IoJobs._asked == base) {
                    IoJobs._ready = true;
                }
            });
        } catch (err) {
            IoJobs._ready = true;
        }
    }

    /** In this browser only. */
    private static keepHere(): void {
        if (!IoJobs._base) {
            return;
        }
        try {
            window.localStorage.setItem(IoJobs.KEY + IoJobs._base, JSON.stringify(IoJobs.data()));
        } catch (err) {
        }
    }

    /** Kept: here at once, with the account a moment later (one change after another sent once). */
    private static keep(): void {
        if (!IoJobs._base) {
            return;
        }
        IoJobs._changed = true;
        IoJobs.keepHere();
        if (IoJobs._sending) {
            IoJobs._sendAgain = true;
            return;
        }
        IoJobs._sending = true;
        setTimeout((): void => {
            IoJobs._sending = false;
            IoJobs.send();
        }, 1000);
    }

    private static send(): void {
        let base: string = IoJobs._base;
        if (!base || IoJobs._asked != base) {
            return;
        }
        try {
            new URLLoaderApi().load(GLOBAL.serverUrl + "jobs/set", [["baseid", base], ["jobs", JSON.stringify(IoJobs.data())]], (r: any): void => {
                if (IoJobs._sendAgain) {
                    IoJobs._sendAgain = false;
                    IoJobs.keep();
                }
            }, (e: any = null): void => {
            });
        } catch (err) {
        }
    }

    /** The yard is up (BASE): its queue read, and the runner started. */
    public static afterLoad(): void {
        if (!IoJobs.ownYard()) {
            return;
        }
        IoJobs._base = null;
        IoJobs._asked = null;
        IoJobs.load();
        IoJobs._wartsSince = 0;
        if (!IoJobs._ticker) {
            IoJobs._ticker = new Timer(1000);
            IoJobs._ticker.addEventListener(TimerEvent.TIMER, (e: TimerEvent): void => {
                try {
                    IoJobs.tick();
                } catch (err) {
                }
            });
            IoJobs._ticker.start();
        }
    }

    /** How many jobs wait in this yard's queue. */
    public static get queued(): int {
        if (!IoJobs.ownYard()) {
            return 0;
        }
        IoJobs.load();
        return IoJobs._queue.length | 0;
    }

    // ---- the jobs
    private static building(id: int): BFOUNDATION {
        for (let b of (InstanceManager.getInstancesByClass(BFOUNDATION) ?? [])) {
            // (21 December: a wrecked building is still the yard's, repaired soon: its jobs were dropped from the queue after a
            // raid. Not a wart: those have small ids of their own)
            if (b && b._id == id && b._type != 7) {
                return b;
            }
        }
        return null;
    }

    private static busy(b: BFOUNDATION): boolean {
        return b._countdownBuild.Get() + b._countdownUpgrade.Get() + b._countdownFortify.Get() > 0;
    }

    /** A building that has upgrades or calcifications at all (not walls, decorations, warts, gifts, signs). */
    private static listed(b: BFOUNDATION): boolean {
        let p: any = b ? b._buildingProps : null;
        if (!p || b._destroyed || p.type == "wall" || p.type == "decoration" || p.type == "mushroom" || p.type == "taunt" || p.type == "gift" || b._class == "decoration" || b._class == "mushroom") {
            return false;
        }
        return true;
    }

    /** The next job of a kind on a building: the level it leads to, or 0 when there is none. */
    private static nextLevel(b: BFOUNDATION, kind: string): int {
        let p: any = b._buildingProps;
        // (5 December, 72's report: "its queueing the 7-->8 while the 7-->8 upgrade is currently happening": the level
        // goes up only when a job is done (Upgraded, Fortified), so one running counts as done here, and the next is
        // the one after it)
        if (kind == "upgrade") {
            let lvl: int = ((b._lvl.Get() | 0) + (b._countdownUpgrade.Get() > 0 ? 1 : 0)) | 0;
            return (lvl > 0 && p.costs && p.costs.length > lvl ? lvl + 1 : 0) | 0;
        }
        let f: int = ((b._fortification.Get() | 0) + (b._countdownFortify.Get() > 0 ? 1 : 0)) | 0;
        return (p.can_fortify && p.fortify_costs && p.fortify_costs.length > f ? f + 1 : 0) | 0;
    }

    /** Can it start now: null, or why not. */
    private static whyNot(b: BFOUNDATION, kind: string): string {
        if (IoJobs.busy(b)) {
            return KEYS.Get("io_jobs_busy");
        }
        let c: any = kind == "upgrade" ? BASE.CanUpgrade(b) : BASE.CanFortify(b);
        if (c && c.error) {
            return String(c.errorMessage || KEYS.Get("io_jobs_cant"));
        }
        let q: any = QUEUE.CanDo();
        if (q && q.error) {
            return KEYS.Get("io_jobs_noworker");
        }
        return null;
    }

    private static cost(b: BFOUNDATION, kind: string): any {
        return kind == "upgrade" ? b.UpgradeCost() : b.FortifyCost();
    }

    private static costText(c: any): string {
        let parts: any[] = [];
        let names: any[] = BASE.isInfernoMainYardOrOutpost ? GLOBAL.iresourceNames : GLOBAL._resourceNames;
        for (let i: int = 1; i <= 4; i++) {
            let v: number = c && c["r" + i] ? Number(c["r" + i].Get()) : 0;
            if (v > 0) {
                let s: string = GLOBAL.ioShort(v) + " " + KEYS.Get(as3.str(names[i - 1]));
                parts.push(c["r" + i + "over"] ? "<font color=\"#FF6A4A\">" + s + "</font>" : s);
            }
        }
        let t: int = c && c.time ? (Number(c.time.Get()) * GLOBAL.ioBuildTime()) | 0 : 0;
        return (parts.length ? parts.join(", ") : KEYS.Get("io_walls_free")) + (t > 0 ? "  ·  " + GLOBAL.ioDuration(t) : "");
    }

    private static jobName(b: BFOUNDATION, kind: string, lvl: int): string {
        let name: string = KEYS.Get(as3.str(b._buildingProps.name));
        return KEYS.Get(kind == "upgrade" ? "io_jobs_upgrade" : "io_jobs_calcify", { "v1": name, "v2": lvl - 1, "v3": lvl });
    }

    /** A job's cost at a level (the building's own UpgradeCost / FortifyCost at its next one; 28 November: any). */
    private static costAt(b: BFOUNDATION, kind: string, lvl: int): any {
        // (the building's own price is for the job after its level now: not the next one while a job runs)
        if (lvl == ((kind == "upgrade" ? b._lvl.Get() : b._fortification.Get()) | 0) + 1) {
            return IoJobs.cost(b, kind);
        }
        let list: any[] = kind == "upgrade" ? b._buildingProps.costs : b._buildingProps.fortify_costs;
        let c: any = list ? list[lvl - 1] : null;
        if (!c) {
            return {};
        }
        let out: any = { "time": new SecNum(Number(c.time.Get())) };
        for (let i: int = 1; i <= 4; i++) {
            let v: number = c["r" + i] ? Number(c["r" + i].Get()) : 0;
            out["r" + i] = new SecNum(v);
            out["r" + i + "over"] = Number(BASE._resources["r" + i].Get()) < v;
        }
        return out;
    }

    /** (28 November) The list's building kinds: 1 defences, 2 resources, 3 the rest. */
    private static group(b: BFOUNDATION): int {
        let t: string = String(b._buildingProps.type || "");
        return (t == "tower" || t == "trap" ? 1 : (t == "resource" ? 2 : 3)) | 0;
    }

    /**
     * Every job that can be done next in the yard, as the list shows it: [building, kind, level, why it can't start
     * (null: it can), after the queue, cost]. (28 November) A job in the queue isn't in it: the building's next after the
     * queued ones is (after the queue: Queue only). Then the buildings and jobs chosen, sorted as chosen.
     */
    public static jobs(): any[] {
        let out: any[] = [];
        for (let b of (InstanceManager.getInstancesByClass(BFOUNDATION) ?? [])) {
            if (!IoJobs.listed(b)) {
                continue;
            }
            if (IoJobs._filter > 0 && IoJobs.group(b) != IoJobs._filter) {
                continue;
            }
            for (let kind of ["upgrade", "fortify"]) {
                if (IoJobs._kinds == 1 && kind != "upgrade" || IoJobs._kinds == 2 && kind != "fortify") {
                    continue;
                }
                let lvl: int = IoJobs.nextLevel(b, kind);
                if (lvl <= 0) {
                    continue;
                }
                let after: boolean = false;
                for (let e of IoJobs._queue) {
                    if (e.id == b._id && e.kind == kind && e.lvl >= lvl) {
                        lvl = (e.lvl + 1) | 0;
                        after = true;
                    }
                }
                let max: int = (kind == "upgrade" ? b._buildingProps.costs.length : b._buildingProps.fortify_costs.length) | 0;
                if (lvl > max) {
                    continue;
                }
                out.push([b, kind, lvl, after ? KEYS.Get("io_jobs_after_queue") : IoJobs.whyNot(b, kind), after, IoJobs.costAt(b, kind, lvl)]);
            }
        }
        let time: Function = (j: any[]): number => (j[5] && j[5].time ? Number(j[5].time.Get()) : 0);
        let price: Function = (j: any[]): number => {
            let t: number = 0;
            for (let i: int = 1; i <= 4; i++) {
                t += j[5] && j[5]["r" + i] ? Number(j[5]["r" + i].Get()) : 0;
            }
            return t;
        };
        let rank: Function = (j: any[]): number => (j[3] == null ? 0 : (j[4] ? 3 : (IoJobs.busy(j[0]) ? 2 : 1)));
        let name: Function = (j: any[]): string => KEYS.Get(as3.str(j[0]._buildingProps.name));
        out.sort((a: any[], c: any[]): number => {
            if (IoJobs._sort == 1) {
                return time(a) - time(c) || price(a) - price(c);
            }
            if (IoJobs._sort == 2) {
                return price(a) - price(c) || time(a) - time(c);
            }
            if (IoJobs._sort == 3) {
                let n: number = name(a).localeCompare(name(c));
                return n || a[2] - c[2] || (a[1] == c[1] ? 0 : (a[1] == "upgrade" ? -1 : 1));
            }
            return rank(a) - rank(c) || time(a) - time(c);
        });
        return out;
    }

    /** Starts a job now (the building's own Upgrade or Calcify, with its messages). */
    private static start(b: BFOUNDATION, kind: string): boolean {
        if (!b || IoJobs.busy(b)) {
            return false;
        }
        let ok: boolean = kind == "upgrade" ? b.Upgrade() : b.Fortify();
        if (ok) {
            SOUNDS.Play("click1");
        }
        return ok;
    }

    /** Queues a job: the next level of that kind after any already queued for the building. */
    public static enqueue(b: BFOUNDATION, kind: string): void {
        IoJobs.load();
        let lvl: int = IoJobs.nextLevel(b, kind);
        if (lvl <= 0) {
            return;
        }
        let max: int = (kind == "upgrade" ? b._buildingProps.costs.length : b._buildingProps.fortify_costs.length) | 0;
        for (let e of IoJobs._queue) {
            if (e.id == b._id && e.kind == kind && e.lvl >= lvl) {
                lvl = (e.lvl + 1) | 0;
            }
        }
        // (28 November: up to 200 queued, and a full queue says so, not "as far as it goes")
        if (IoJobs._queue.length >= IoJobs.MAX) {
            IoToast.Show(KEYS.Get("io_jobs_queue_limit", { "v1": IoJobs.MAX }), 3500);
            return;
        }
        if (lvl > max) {
            IoToast.Show(KEYS.Get("io_jobs_queue_full"), 3000);
            return;
        }
        IoJobs._queue.push({ "id": b._id, "kind": kind, "lvl": lvl });
        IoJobs.keep();
        SOUNDS.Play("click1");
        IoToast.Show(KEYS.Get("io_jobs_queued", { "v1": IoJobs.jobName(b, kind, lvl) }), 2500);
    }

    /** The runner, every second: the first queued job that can start, once a worker is free (the warts first, if asked). */
    private static tick(): void {
        if (!IoJobs.ownYard() || BASE._loading) {
            return;
        }
        IoJobs.load();
        // (28 November: the account's copy first, 10 s at most, so nothing starts from an old one)
        if (!IoJobs._ready && getTimer() - IoJobs._askedAt < 10000) {
            return;
        }
        if (!IoJobs._queue.length) {
            IoJobs._wartsSince = 0;
            return;
        }
        // (28 November: never while the yard has no buildings: torn down or not laid out yet, every job looked gone)
        let any: boolean = false;
        for (let b of (InstanceManager.getInstancesByClass(BFOUNDATION) ?? [])) {
            if (b && IoJobs.listed(b)) {
                any = true;
                break;
            }
        }
        if (!any) {
            return;
        }
        // (dropped: the building gone, or past that level)
        let changed: boolean = false;
        for (let i: int = IoJobs._queue.length - 1; i >= 0; i--) {
            let e: any = IoJobs._queue[i];
            let b: BFOUNDATION = IoJobs.building(e.id);
            let now: int = b ? (e.kind == "upgrade" ? b._lvl.Get() | 0 : b._fortification.Get() | 0) : 999;
            if (!b || now >= e.lvl) {
                IoJobs._queue.splice(i, 1);
                changed = true;
            }
        }
        if (changed) {
            IoJobs.keep();
            IoJobs.refresh();
        }
        if (!IoJobs._queue.length || QUEUE.CanDo().error) {
            return;
        }
        // (pick warts first: sent out, and the next job waits until they are picked, or 3 minutes)
        if (IoJobs._wartsFirst && MUSHROOMS.ioCanPickHere()) {
            let warts: int = 0;
            for (let m of (InstanceManager.getInstancesByClass(BMUSHROOM) ?? [])) {
                if (m && !(m instanceof IoHfoIce)) {
                    warts++;
                }
            }
            if (warts > 0) {
                if (IoJobs._wartsSince == 0) {
                    IoJobs._wartsSince = getTimer();
                }
                if (getTimer() - IoJobs._wartsSince < IoJobs.WART_WAIT_MS) {
                    if (MUSHROOMS.ioPickable().length > 0 && MUSHROOMS.ioWartsLeft() > 0 && MUSHROOMS.ioIdleWorker()) {
                        MUSHROOMS.ioPickAll();
                    }
                    return;
                }
            }
        }
        IoJobs._wartsSince = 0;
        for (let i: int = 0; i < IoJobs._queue.length; i++) {
            let e: any = IoJobs._queue[i];
            let b: BFOUNDATION = IoJobs.building(e.id);
            if (!b || b._destroyed || IoJobs.busy(b) || IoJobs.nextLevel(b, e.kind) != e.lvl || IoJobs.whyNot(b, e.kind) != null) {
                continue;
            }
            if (IoJobs.start(b, e.kind)) {
                IoJobs._queue.splice(i, 1);
                IoJobs.keep();
                IoToast.Show(KEYS.Get("io_jobs_started", { "v1": IoJobs.jobName(b, e.kind, e.lvl) }), 3500);
                IoJobs.refresh();
            }
            return;
        }
    }

    // ---- the window
    public static Show(): void {
        if (!IoJobs.ownYard()) {
            return;
        }
        IoJobs.load();
        IoJobs._page = 0;
        IoJobs.draw();
    }

    private static refresh(): void {
        if (IoJobs._win && !IoJobs._win.closed) {
            IoJobs.draw();
        }
    }

    private static draw(): void {
        if (IoJobs._win && !IoJobs._win.closed) {
            IoJobs._win.close();
        }
        const W: int = 680;
        const H: int = 640;
        let win: any = IoWin.openPanel("ioJobs", W, H, KEYS.Get("io_jobs_title"));
        IoJobs._win = win;
        let mc: MovieClip = win.mc;
        let left: int = win.left;
        let top: int = win.top;
        let y: int = (top + 50) | 0;
        let sub: TextField = as3.as(mc.addChild(CasinoUI.label(KEYS.Get("io_jobs_intro"), 11, CasinoUI.ASH, false, W - 44, TextFormatAlign.LEFT)), TextField);
        sub.name = "ioJobsIntro";
        GLOBAL.ioFitText(sub, 8);
        sub.x = left + 22;
        sub.y = y;
        y = (y + 24) | 0;
        // the queue (28 November: all of it, a page at a time, each to the top, up, down, remove)
        let qt: TextField = as3.as(mc.addChild(CasinoUI.label(KEYS.Get("io_jobs_queue", { "v1": IoJobs._queue.length }), 13, CasinoUI.GOLD, true, 160, TextFormatAlign.LEFT)), TextField);
        qt.x = left + 22;
        qt.y = y;
        let qpages: int = Math.max(1, Math.ceil(IoJobs._queue.length / IoJobs.QROWS)) | 0;
        IoJobs._qpage = Math.max(0, Math.min(IoJobs._qpage, qpages - 1)) | 0;
        if (qpages > 1) {
            let qp: Sprite = as3.as(mc.addChild(CasinoUI.button("◀", 30, 22, (ev: MouseEvent): void => {
                IoJobs._qpage = Math.max(0, IoJobs._qpage - 1) | 0;
                IoJobs.refresh();
            }, IoJobs._qpage > 0, 11)), Sprite);
            qp.name = "ioJobsQPrev";
            qp.x = left + 180;
            qp.y = y - 2;
            let qpt: TextField = as3.as(mc.addChild(CasinoUI.label((IoJobs._qpage + 1) + " / " + qpages, 11, CasinoUI.ASH, true, 60, TextFormatAlign.CENTER)), TextField);
            qpt.x = left + 212;
            qpt.y = y + 1;
            let qn: Sprite = as3.as(mc.addChild(CasinoUI.button("▶", 30, 22, (ev: MouseEvent): void => {
                IoJobs._qpage = Math.min(qpages - 1, IoJobs._qpage + 1) | 0;
                IoJobs.refresh();
            }, IoJobs._qpage < qpages - 1, 11)), Sprite);
            qn.name = "ioJobsQNext";
            qn.x = left + 274;
            qn.y = y - 2;
        }
        let box: Sprite = IoJobs.checkbox(KEYS.Get("io_jobs_warts_first"), IoJobs._wartsFirst, (on: boolean): void => {
            IoJobs._wartsFirst = on;
            IoJobs.keep();
        });
        box.name = "ioJobsWartsFirst";
        box.x = left + W - 22 - 290;
        box.y = y + 1;
        mc.addChild(box);
        y = (y + 24) | 0;
        if (!IoJobs._queue.length) {
            let none: TextField = as3.as(mc.addChild(CasinoUI.label(KEYS.Get("io_jobs_queue_none"), 11, CasinoUI.ASH, false, W - 44, TextFormatAlign.LEFT)), TextField);
            none.x = left + 22;
            none.y = y;
        }
        let move: Function = (from: int, to: int): void => {
            if (to < 0 || to >= IoJobs._queue.length || from == to) {
                return;
            }
            let e: any = IoJobs._queue.splice(from, 1)[0];
            IoJobs._queue.splice(to, 0, e);
            // (a building's levels stay in order: a later one moved above an earlier one takes the earlier with it)
            IoJobs.orderLevels();
            IoJobs.keep();
            SOUNDS.Play("click1");
            IoJobs.refresh();
        };
        for (let k: int = 0; k < IoJobs.QROWS; k++) {
            let i: int = (IoJobs._qpage * IoJobs.QROWS + k) | 0;
            if (i >= IoJobs._queue.length) {
                break;
            }
            let e: any = IoJobs._queue[i];
            let b: BFOUNDATION = IoJobs.building(e.id);
            let row: Sprite = as3.as(mc.addChild(CasinoUI.panel(W - 40, 26, 0.9)), Sprite);
            row.name = "ioJobsQueued:" + i;
            row.x = left + 20;
            row.y = y;
            let t: TextField = as3.as(row.addChild(CasinoUI.label((i + 1) + ". " + (b ? IoJobs.jobName(b, e.kind, e.lvl) : "?"), 11, CasinoUI.GOLD, false, W - 40 - 160, TextFormatAlign.LEFT)), TextField);
            GLOBAL.ioFitText(t, 8);
            t.x = 10;
            t.y = 5;
            let at: int = i;
            let bx: int = (W - 40 - 148) | 0;
            let top1: Sprite = as3.as(row.addChild(IoJobs.arrowButton("top", (ev: MouseEvent): void => {
                move(at, 0);
            }, i > 0)), Sprite);
            top1.name = "ioJobsTop:" + i;
            top1.x = bx;
            top1.y = 3;
            let up: Sprite = as3.as(row.addChild(IoJobs.arrowButton("up", (ev: MouseEvent): void => {
                move(at, at - 1);
            }, i > 0)), Sprite);
            up.name = "ioJobsUp:" + i;
            up.x = bx + 36;
            up.y = 3;
            let down: Sprite = as3.as(row.addChild(IoJobs.arrowButton("down", (ev: MouseEvent): void => {
                move(at, at + 1);
            }, i < IoJobs._queue.length - 1)), Sprite);
            down.name = "ioJobsDown:" + i;
            down.x = bx + 72;
            down.y = 3;
            let x: Sprite = as3.as(row.addChild(CasinoUI.button("X", 30, 20, (ev: MouseEvent): void => {
                IoJobs._queue.splice(at, 1);
                IoJobs.keep();
                IoJobs.refresh();
            }, true, 11)), Sprite);
            x.name = "ioJobsUnqueue:" + i;
            x.x = bx + 112;
            x.y = 3;
            y = (y + 29) | 0;
        }
        y = (top + 98 + IoJobs.QROWS * 29 + 6) | 0;
        // the list's choices (28 November): its sort, its buildings, its jobs
        let opt: Function = (name: string, labels: any[], chosen: int, x0: int, yy: int, bw: int, pick: Function): void => {
            for (let i: int = 0; i < labels.length; i++) {
                let k: int = i;
                let ob: Sprite = as3.as(mc.addChild(CasinoUI.button(String(labels[i]), bw, 22, (ev: MouseEvent): void => {
                    if (k == chosen) {
                        return;
                    }
                    pick(k);
                    IoJobs._page = 0;
                    IoJobs.keep();
                    IoJobs.refresh();
                }, true, 10)), Sprite);
                ob.name = name + i;
                ob.x = x0 + i * (bw + 4);
                ob.y = yy;
                // (the one chosen framed in gold, the others a little dimmer)
                if (i == chosen) {
                    let fr: Shape = new Shape();
                    fr.graphics.lineStyle(2, 0xFFD24A, 1, true);
                    fr.graphics.drawRoundRect(-2, -2, bw + 4, 26, 12, 12);
                    ob.addChild(fr);
                    ob["ioChosen"] = true;
                } else {
                    ob.alpha = 0.72;
                }
            }
        };
        let sl: TextField = as3.as(mc.addChild(CasinoUI.label(KEYS.Get("io_jobs_sort"), 11, CasinoUI.ASH, true, 70, TextFormatAlign.LEFT)), TextField);
        sl.x = left + 22;
        sl.y = y + 3;
        opt("ioJobsSort:", [KEYS.Get("io_jobs_sort_ready"), KEYS.Get("io_jobs_sort_quick"), KEYS.Get("io_jobs_sort_cheap"), KEYS.Get("io_jobs_sort_name")], IoJobs._sort, left + 92, y, 112, (k: int): void => {
            IoJobs._sort = k;
        });
        y = (y + 26) | 0;
        let fl: TextField = as3.as(mc.addChild(CasinoUI.label(KEYS.Get("io_jobs_show"), 11, CasinoUI.ASH, true, 70, TextFormatAlign.LEFT)), TextField);
        fl.x = left + 22;
        fl.y = y + 3;
        opt("ioJobsFilter:", [KEYS.Get("io_jobs_f_all"), KEYS.Get("io_jobs_f_def"), KEYS.Get("io_jobs_f_res"), KEYS.Get("io_jobs_f_other")], IoJobs._filter, left + 92, y, 84, (k: int): void => {
            IoJobs._filter = k;
        });
        opt("ioJobsKinds:", [KEYS.Get("io_jobs_k_both"), KEYS.Get("io_jobs_k_up"), KEYS.Get("io_jobs_k_calc")], IoJobs._kinds, left + 92 + 4 * 88 + 12, y, 66, (k: int): void => {
            IoJobs._kinds = k;
        });
        y = (y + 30) | 0;
        // the jobs, a page at a time
        let all: any[] = IoJobs.jobs();
        let pages: int = Math.max(1, Math.ceil(all.length / IoJobs.ROWS)) | 0;
        IoJobs._page = Math.max(0, Math.min(IoJobs._page, pages - 1)) | 0;
        let jt: TextField = as3.as(mc.addChild(CasinoUI.label(KEYS.Get("io_jobs_list", { "v1": all.length }), 13, CasinoUI.GOLD, true, 300, TextFormatAlign.LEFT)), TextField);
        jt.x = left + 22;
        jt.y = y;
        y = (y + 22) | 0;
        if (!all.length) {
            let none: TextField = as3.as(mc.addChild(CasinoUI.label(KEYS.Get("io_jobs_none"), 11, CasinoUI.ASH, false, W - 44, TextFormatAlign.LEFT)), TextField);
            none.x = left + 22;
            none.y = y;
        }
        let rowH: int = 40;
        for (let k: int = 0; k < IoJobs.ROWS; k++) {
            let n: int = (IoJobs._page * IoJobs.ROWS + k) | 0;
            if (n >= all.length) {
                break;
            }
            let job: any[] = all[n];
            let b: BFOUNDATION = job[0];
            let kind: string = job[1];
            let why: string = job[3];
            let after: boolean = !!job[4];
            let row: Sprite = as3.as(mc.addChild(CasinoUI.panel(W - 40, rowH - 4, 0.9)), Sprite);
            row.name = "ioJobsRow:" + k;
            row.x = left + 20;
            row.y = y;
            let t: TextField = as3.as(row.addChild(CasinoUI.label(IoJobs.jobName(b, kind, job[2]), 11, why == null ? CasinoUI.GOLD : 0xC8B8A0, true, W - 40 - 200, TextFormatAlign.LEFT)), TextField);
            GLOBAL.ioFitText(t, 8);
            t.x = 10;
            t.y = 2;
            let c: TextField = as3.as(row.addChild(CasinoUI.label("", 10, CasinoUI.ASH, false, W - 40 - 200, TextFormatAlign.LEFT)), TextField);
            c.htmlText = (after ? KEYS.Get("io_jobs_after_queue") + "  ·  " : (why != null && IoJobs.busy(b) ? KEYS.Get("io_jobs_busy") + "  ·  " : "")) + IoJobs.costText(job[5]);
            GLOBAL.ioFitText(c, 7);
            c.x = 10;
            c.y = 18;
            let go: Sprite = as3.as(row.addChild(CasinoUI.button(KEYS.Get("io_jobs_start"), 84, 26, (ev: MouseEvent): void => {
                let w: string = after ? KEYS.Get("io_jobs_after_queue") : IoJobs.whyNot(b, kind);
                if (w != null) {
                    GLOBAL.Message(w);
                    return;
                }
                if (IoJobs.start(b, kind)) {
                    IoJobs.refresh();
                }
            }, why == null, 12)), Sprite);
            go.name = "ioJobsStart:" + k;
            go.x = W - 40 - 182;
            go.y = 5;
            let qb: Sprite = as3.as(row.addChild(CasinoUI.button(KEYS.Get("io_jobs_queue_btn"), 84, 26, (ev: MouseEvent): void => {
                IoJobs.enqueue(b, kind);
                IoJobs.refresh();
            }, true, 12)), Sprite);
            qb.name = "ioJobsQueue:" + k;
            qb.x = W - 40 - 92;
            qb.y = 5;
            y = (y + rowH) | 0;
        }
        if (pages > 1) {
            let py: int = (-top - 42) | 0;
            let prev: Sprite = as3.as(mc.addChild(CasinoUI.button("◀", 40, 28, (ev: MouseEvent): void => {
                IoJobs._page = Math.max(0, IoJobs._page - 1) | 0;
                IoJobs.refresh();
            }, IoJobs._page > 0, 13)), Sprite);
            prev.name = "ioJobsPrev";
            prev.x = -90;
            prev.y = py;
            let pt: TextField = as3.as(mc.addChild(CasinoUI.label((IoJobs._page + 1) + " / " + pages, 12, CasinoUI.ASH, true, 80, TextFormatAlign.CENTER)), TextField);
            pt.x = -40;
            pt.y = py + 5;
            let next: Sprite = as3.as(mc.addChild(CasinoUI.button("▶", 40, 28, (ev: MouseEvent): void => {
                IoJobs._page = Math.min(pages - 1, IoJobs._page + 1) | 0;
                IoJobs.refresh();
            }, IoJobs._page < pages - 1, 13)), Sprite);
            next.name = "ioJobsNext";
            next.x = 50;
            next.y = py;
        }
    }

    /**
     * (28 November) After a move: a building's queued levels of one kind kept in their order (8 → 9 before 9 → 10),
     * wherever they now sit: the places they hold are filled with them lowest first.
     */
    private static orderLevels(): void {
        let groups: any = {};
        for (let i: int = 0; i < IoJobs._queue.length; i++) {
            let e: any = IoJobs._queue[i];
            let k: string = e.id + ":" + e.kind;
            (groups[k] = groups[k] || []).push(i);
        }
        for (let k in groups) {
            let at: any[] = groups[k];
            if (at.length < 2) {
                continue;
            }
            let es: any[] = [];
            for (let i of at) {
                es.push(IoJobs._queue[i]);
            }
            es.sort((a: any, c: any): number => a.lvl - c.lvl);
            for (let j: int = 0; j < at.length; j++) {
                IoJobs._queue[at[j]] = es[j];
            }
        }
    }

    /** (28 November) A small button with an arrow drawn on it (the buttons' font has none): up, down, or to the top. */
    private static arrowButton(dir: string, onClick: Function, on: boolean): Sprite {
        let b: Sprite = CasinoUI.button("", 30, 20, onClick, on, 11);
        let a: Shape = new Shape();
        let g: any = a.graphics;
        g.beginFill(on ? 0xFFFFFF : 0xA09088, 1);
        let tri = (y0: number, up: boolean): void => {
            if (up) {
                g.moveTo(15, y0);
                g.lineTo(21, y0 + 6);
                g.lineTo(9, y0 + 6);
            } else {
                g.moveTo(9, y0);
                g.lineTo(21, y0);
                g.lineTo(15, y0 + 6);
            }
            g.lineTo(up ? 15 : 9, y0);
        };
        if (dir == "top") {
            tri(3, true);
            tri(10, true);
        } else {
            tri(7, dir == "up");
        }
        g.endFill();
        a.filters = [];
        b.addChild(a);
        return b;
    }

    /** A checkbox with its label: `onChange(on)`. */
    private static checkbox(label: string, on: boolean, onChange: Function): Sprite {
        let s: Sprite = new Sprite();
        let state: boolean = on;
        let mark: Sprite = new Sprite();
        let draw = (): void => {
            mark.graphics.clear();
            mark.graphics.lineStyle(1.5, 0xE0A040, 1);
            mark.graphics.beginFill(0x1A0A00, 1);
            mark.graphics.drawRoundRect(0, 0, 16, 16, 4, 4);
            mark.graphics.endFill();
            if (state) {
                mark.graphics.lineStyle(2.5, 0xFFD24A, 1);
                mark.graphics.moveTo(3, 8);
                mark.graphics.lineTo(7, 12);
                mark.graphics.lineTo(13, 3);
            }
        };
        draw();
        s.addChild(mark);
        let t: TextField = CasinoUI.label(label, 11, CasinoUI.GOLD, false, 270, TextFormatAlign.LEFT);
        GLOBAL.ioFitText(t, 8);
        t.x = 22;
        t.y = -1;
        s.addChild(t);
        s.buttonMode = true;
        s.mouseChildren = false;
        s.addEventListener(MouseEvent.CLICK, (e: MouseEvent): void => {
            state = !state;
            draw();
            SOUNDS.Play("click1");
            onChange(state);
        });
        return s;
    }
}
