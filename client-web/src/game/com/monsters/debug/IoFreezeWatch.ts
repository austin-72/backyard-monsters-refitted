import * as as3 from "as3";
import { ASObject } from "as3";
import { Capabilities } from "flash/system";
import { GLOBAL, IOBuild, IoBugReport, LOGIN } from "@game";

/**
 * Inferno-only (27 November, Goldair1's report #4: "my game screen/tab was frozen, clicking refresh does nothing ...
 * closing the tab then reopening the tab is the only way to fix it"): a freeze recorder. A page whose game is stuck in
 * its own code can't say so (nothing of it runs, not even the browser's reload), so a small worker beside it watches:
 *
 *  - the game sends the worker a beat every second (where the player is, and every 3 s their last clicks, popups,
 *    yards and requests: IoBugReport's trail), and marks its steps as it loads and lays out a yard (mark: BASE, MAP)
 *    (28 November, the five freezes all a minute after the game started: and every answer from the server as it is
 *    taken (IoBugReport.Request), every runtime Timer of a second or more as it goes off, with who made it
 *    (flash.utils.Timer, setTimeout, setInterval, through globalThis.__ioFreezeMark: the last 24 of those, apart), and
 *    the end of ProcessD; the last 16 steps kept)
 *  - the page shown, and no beat for 10 s: the worker sends the server an automatic bug report itself ("The game
 *    stopped responding"), with what it last heard: the steps, where, the trail; the admin panel's Bugs tab groups
 *    them (POST bugreport, as IoBugReport's)
 *  - the beats coming back after that: a second report, how long it was stuck ("... then carried on")
 *  - (4 December, the freezes' timers all ordinary: it is stuck in code a frame runs) the step of the frame it is in:
 *    the runtime's stages, each object's frame code by class, GLOBAL.TickFast's and Tick's parts (phase); a report
 *    says "Stuck in" that step, and the 40 before it
 *  - (22 December: some 1,600 of those steps a second, each a message that may wake the worker, were a tenth of what an
 *    idle yard cost) quick steps are held and go with the next message: two a frame or so, one every QUICK_MS while a
 *    frame lasts. A report names the last step sent and the quick ones that followed it last time. Sent at once: a step
 *    seen for the first time, one that took over SLOW_MS once, what the player presses, and "between frames" (the
 *    browser's own time). Once the game goes on, the second report says exactly which step it was ("Was stuck in")
 *
 * Not while the page is hidden (browsers hold a hidden page's timers back), nor after the computer slept (the worker
 * notices its own gap). At most four reports a page.
 */
export class IoFreezeWatch extends ASObject {
    /** No beat for this long, the page shown: frozen. */
    public static readonly FROZEN_MS: number = 10000;

    private static _worker: any = null;

    private static _started: boolean = false;

    private static _lastTrail: number = 0;

    /** (22 December) How long quick steps are held at most, and what a slow one is. */
    private static readonly QUICK_MS: number = 12;

    private static readonly SLOW_MS: number = 50;

    private static _step: string = "";

    private static _stepAt: number = 0;

    private static _postAt: number = 0;

    private static _held: string[] = [];

    private static _hidden: boolean = false;

    private static readonly _atOnce: Set<string> = new Set<string>();

    private static readonly _quick: Set<string> = new Set<string>();

    private static readonly WORKER_SOURCE: string = [
        "var last = 0, shown = true, where = '', trail = '', marks = [], ticks = [], url = '', token = '', build = '', player = '';",
        "var frozenAt = 0, reported = false, sent = 0, tick = Date.now(), FROZEN = 10000;",
        // (4 December: the step of the frame the game is in, posted as a bare string: the last one and the 20 before it)
        "var step = '', stepAt = 0, steps = [], next = {}, was = '';",
        // (22 December: the steps that followed the last one sent when it last ran: the game may be stuck in one of them)
        "function after(s) { var a = [], n = [s], i, k; for (i = 0; i < n.length && a.length < 24; i++) for (k of next[n[i]] || []) if (k !== s && a.indexOf(k) < 0) { a.push(k); n.push(k); } return a.join(' > '); }",
        "function follow(s, n) { var a = next[s] || (next[s] = []); if (a.indexOf(n) < 0) { a.push(n); if (a.length > 3) a.shift(); } }",
        "function at(t) { return new Date(t).toISOString().substr(11, 12); }",
        "function ctx(ms) {",
        "  return 'Frozen since ' + new Date(last).toISOString().replace('T', ' ').substr(0, 19) + ' UTC (' + Math.round(ms / 1000) + ' s)\\n' + where +",
        "    (was ? '\\nWas stuck in: ' + was : '') +",
        "    (step ? '\\nStuck in: ' + step + ' (since ' + at(stepAt) + ' UTC)' + (/^(input|between|timer|interval|delayed)/.test(step) ? '' : ' or a quick step after it: ' + after(step)) + '\\nBefore it: ' + steps.slice(0, -1).join(' > ') : '') +",
        "    '\\n\\nLast timers and answers:\\n' + (ticks.join('\\n') || '(none)') + '\\n\\nLast steps:\\n' + (marks.join('\\n') || '(none)') + '\\n\\n' + trail;",
        "}",
        "function send(message, ms) {",
        "  if (sent >= 4 || !url || !token) return;",
        "  sent++;",
        "  try {",
        "    fetch(url + 'bugreport', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },",
        "      body: JSON.stringify({ message: message, context: ctx(ms).substr(0, 7900), build: build, player: player }) }).catch(function () {});",
        "  } catch (e) {}",
        "}",
        "onmessage = function (e) {",
        "  if (typeof e.data === 'string') {",
        "    if (reported) return;",
        "    var a = e.data.split('\\n'), i;",
        "    for (i = 0; i < a.length; i++) { follow(i ? a[i - 1] : step, a[i]); steps.push(a[i]); if (steps.length > 41) steps.shift(); }",
        "    step = a[a.length - 1]; stepAt = Date.now();",
        "    return;",
        "  }",
        "  var m = e.data || {}, now = Date.now();",
        "  if (m.k === 'long') { was = m.s; return; }",
        "  if (m.k === 'beat') {",
        "    if (reported && frozenAt) send('The game stopped responding for a while, then carried on', now - frozenAt);",
        "    reported = false; frozenAt = 0; was = ''; last = now; shown = !!m.shown;",
        "    if (m.where) where = m.where; if (m.trail) trail = m.trail; if (m.url) url = m.url; if (m.token) token = m.token;",
        "    if (m.build) build = m.build; if (m.player) player = m.player;",
        "  } else if (m.k === 'mark') {",
        "    var to = m.tick ? ticks : marks; to.push(m.s); if (to.length > (m.tick ? 24 : 16)) to.shift();",
        "  } else if (m.k === 'shown') {",
        "    shown = !!m.shown; last = now;",
        "  }",
        "};",
        "setInterval(function () {",
        "  var now = Date.now();",
        // (the worker's own timer held back: the computer slept, or the browser froze the whole page): not the game
        "  if (now - tick > 5000) { tick = now; if (!reported) last = now; return; }",
        "  tick = now;",
        "  if (!shown || !last || reported) return;",
        "  if (now - last >= FROZEN) { reported = true; frozenAt = last; send('The game stopped responding', now - last); }",
        "}, 1000);",
    ].join("\n");

    public $ctor(): void {
        super.$ctor();
    }

    /** Starts the worker and the beats (GAME, once). */
    public static Start(): void {
        if (IoFreezeWatch._started || !GLOBAL.INFERNO_ONLY || typeof Worker === "undefined" || typeof document === "undefined") {
            return;
        }
        IoFreezeWatch._started = true;
        try {
            IoFreezeWatch._worker = new Worker(URL.createObjectURL(new Blob([IoFreezeWatch.WORKER_SOURCE], { "type": "text/javascript" })));
        } catch (e) {
            IoFreezeWatch._worker = null;
            return;
        }
        // (28 November) the runtime's timers mark their ticks too (flash.utils.Timer, a second or more: who made them)
        (globalThis as any).__ioFreezeMark = IoFreezeWatch.mark;
        // (4 December) and the frame's steps (the runtime's: player/Player.ts; the game's: GLOBAL.TickFast, GLOBAL.Tick)
        (globalThis as any).__ioFreezePhase = IoFreezeWatch.phase;
        document.addEventListener("visibilitychange", (): void => {
            IoFreezeWatch._hidden = document.visibilityState != "visible";
            IoFreezeWatch.post({ "k": "shown", "shown": !IoFreezeWatch._hidden });
        });
        IoFreezeWatch._hidden = document.visibilityState != "visible";
        setInterval(IoFreezeWatch.beat, 1000);
        IoFreezeWatch.beat();
    }

    private static beat(): void {
        let now: number = new Date().getTime();
        IoFreezeWatch.wasLong(performance.now());
        let m: any = { "k": "beat", "shown": document.visibilityState == "visible", "url": GLOBAL.serverUrl || "", "token": LOGIN.token || "", "build": String(IOBuild.stamp), "player": Capabilities.version };
        try {
            m.where = IoBugReport.where();
        } catch (e) {
            m.where = "mode: " + GLOBAL._loadmode;
        }
        if (now - IoFreezeWatch._lastTrail >= 3000) {
            IoFreezeWatch._lastTrail = now;
            try {
                m.trail = IoBugReport.trail().substr(0, 5000);
            } catch (e) {
            }
        }
        IoFreezeWatch.post(m);
    }

    /** A step of the game's (a yard loaded, being laid out ...), kept by the worker: the last ones go with a report. */
    public static mark(step: string, tick: boolean = false): void {
        if (!IoFreezeWatch._worker) {
            return;
        }
        let d: Date = new Date();
        let two: Function = (n: number): string => (n < 10 ? "0" : "") + n;
        IoFreezeWatch.post({ "k": "mark", "s": two(d.getUTCHours()) + ":" + two(d.getUTCMinutes()) + ":" + two(d.getUTCSeconds()) + "." + String(1000 + d.getUTCMilliseconds()).substr(1) + " " + step, "tick": tick });
    }

    /**
     * (4 December: the freezes come from code run in a frame, which no timer shows) the step of the frame the game is
     * in now: the runtime's stages, each object's frame code by its class, and GLOBAL's ticks part by part. A bare
     * string, the cheapest message: a report says the last one ("Stuck in") and the 20 before it.
     */
    public static phase(step: string): void {
        let C: typeof IoFreezeWatch = IoFreezeWatch;
        if (!C._worker) {
            return;
        }
        let now: number = performance.now();
        let took: number = now - C._stepAt;
        if (took >= C.SLOW_MS && C._step) {
            C._atOnce.add(C._step);
            C.wasLong(now);
        }
        C._step = step;
        C._stepAt = now;
        // (22 December: nor any while the page is hidden, when nothing is reported: a third of what a hidden page cost)
        if (C._hidden) {
            return;
        }
        // (22 December: held, and sent with the next that isn't)
        if (now - C._postAt < C.QUICK_MS && C._held.length < 20 && !C.atOnce(step)) {
            C._held.push(step);
            return;
        }
        C._postAt = now;
        try {
            if (C._held.length) {
                C._held.push(step);
                step = C._held.join("\n");
                C._held.length = 0;
            }
            C._worker.postMessage(step);
        } catch (e) {
        }
    }

    /** (22 December) A step is sent at once the first time it is seen and from when it was slow; the rest wait. */
    private static atOnce(step: string): boolean {
        if (IoFreezeWatch._atOnce.has(step)) {
            return true;
        }
        if (IoFreezeWatch._quick.has(step)) {
            return false;
        }
        (/^(input|between frames)/.test(step) ? IoFreezeWatch._atOnce : IoFreezeWatch._quick).add(step);
        return true;
    }

    /** (22 December) The step that has been going on since long before now: told to the worker, for "carried on". */
    private static wasLong(now: number): void {
        if (IoFreezeWatch._step && now - IoFreezeWatch._stepAt >= 5000) {
            IoFreezeWatch.post({ "k": "long", "s": IoFreezeWatch._step + " (" + Math.round((now - IoFreezeWatch._stepAt) / 1000) + " s)" });
            IoFreezeWatch._stepAt = now;
        }
    }

    private static post(m: any): void {
        try {
            if (IoFreezeWatch._worker) {
                IoFreezeWatch._worker.postMessage(m);
            }
        } catch (e) {
        }
    }

    /** For tests: the worker is there. */
    public static get running(): boolean {
        return IoFreezeWatch._worker != null;
    }
}
