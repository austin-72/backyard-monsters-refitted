/** Node's globals, before anything else runs. */
import { Buffer } from "buffer";
const g = globalThis as any;
// (the browser's Buffer doesn't know Node's base64url)
{
  const B = Buffer as any, from = B.from, text = B.prototype.toString;
  B.from = (v: any, enc?: any, n?: any) => (enc === "base64url" ? from.call(B, String(v).replace(/-/g, "+").replace(/_/g, "/"), "base64") : from.call(B, v, enc, n));
  B.prototype.toString = function (enc?: any, a?: any, b?: any) { return enc === "base64url" ? text.call(this, "base64", a, b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : text.call(this, enc, a, b); };
}
g.global ??= g;
g.Buffer ??= Buffer;
// (Node's timers are objects with unref(); a browser's are numbers)
for (const n of ["unref", "ref"]) Object.defineProperty(Number.prototype, n, { value: function () { return this; }, configurable: true, writable: true });
g.setImmediate ??= (fn: any, ...a: any[]) => setTimeout(fn, 0, ...a);
g.process = {
  env: { ENV: "production", NODE_ENV: "production", BASE_URL: "https://single.player", SECRET_KEY: "single-player-in-this-browser-only", DB_NAME: "postgres", DB_HOST: "", DB_PORT: "0", COMPRESS_REPLIES: "0", SESSION_BIND_DEVICE: "0", CHAT_WS_HOST: "", MIKRO_ORM_NO_COLOR: "1", NO_COLOR: "1" },
  argv: [], argv0: "", execArgv: [], pid: 1, platform: "browser", version: "", versions: {}, exitCode: 0,
  stdout: { write() {}, isTTY: false }, stderr: { write() {}, isTTY: false },
  nextTick: (fn: any, ...a: any[]) => queueMicrotask(() => fn(...a)),
  cwd: () => "/", exit() {}, on() { return g.process; }, once() { return g.process; }, off() {}, emit() {}, removeListener() {}, emitWarning() {},
  uptime: () => performance.now() / 1000, memoryUsage: () => ({ rss: 0, heapUsed: 0, heapTotal: 0, external: 0 }),
  hrtime: Object.assign((p?: [number, number]) => { const t = performance.now(); const s = Math.floor(t / 1000), n = Math.floor((t % 1000) * 1e6); return p ? [s - p[0] - (n < p[1] ? 1 : 0), (n - p[1] + 1e9) % 1e9] : [s, n]; }, { bigint: () => BigInt(Math.floor(performance.now() * 1e6)) }),
};
export {};
// (only on https; the server uses the global one)
if (!crypto.randomUUID) (crypto as any).randomUUID = () => { const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join(""); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
