import "./process";
import "./shims/async_hooks";
import { PGlite } from "@electric-sql/pglite";
import schema from "./schema.sql";
import { redisStore } from "./shims/redis";
import type { Copy } from "./copy";
import { answer, start, type Ask } from "./server";

/**
 * Single player: the game server in a web worker of the player's own page (README.md). The page sends it the game's
 * requests (src/player/single.ts), one at a time; its yard is kept in this browser (IndexedDB) and goes nowhere else.
 */
const SCHEMA = 1;
const say = (m: unknown, move: Transferable[] = []) => (self as any).postMessage(m, move);

// (the database looks for a folder it hasn't made yet, and says so to nobody)
self.addEventListener("unhandledrejection", (e) => { if ((e.reason as any)?.name === "ErrnoError") e.preventDefault(); });

// ---- Redis's contents, kept between visits
const store = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
  new Promise((ok, no) => {
    const open = indexedDB.open("io-single", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("kv");
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const r = fn(open.result.transaction("kv", mode).objectStore("kv"));
      r.onsuccess = () => { ok(r.result); open.result.close(); };
      r.onerror = () => { no(r.error); open.result.close(); };
    };
  });
let db: PGlite;
let keeping = 0;
const keepSoon = () => { keeping ||= setTimeout(() => { keeping = 0; void store("readwrite", (s) => s.put(redisStore.dump(), "redis")).catch(() => 0); }, 1500) as never; };

const begin = async (assets: string) => {
  const t0 = performance.now();
  const files = (n: string) => fetch(assets + n).then((r) => { if (!r.ok) throw new Error(`${n}: ${r.status}`); return r; });
  const [wasm, data, initdb] = await Promise.all([
    files("pglite.wasm").then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)),
    files("pglite.data").then((r) => r.blob()),
    files("initdb.wasm").then((r) => r.arrayBuffer()).then((b) => WebAssembly.compile(b)),
  ]);
  say({ stage: "database" });
  db = await PGlite.create({ dataDir: "idb://io-single-db", relaxedDurability: true, pgliteWasmModule: wasm, initdbWasmModule: initdb, fsBundle: data } as any);
  const has = (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM information_schema.schemata WHERE schema_name = 'bym'")).rows[0].n;
  if (!has) await db.exec(`${schema}; CREATE TABLE bym.io_single (v int); INSERT INTO bym.io_single VALUES (${SCHEMA}); ALTER SEQUENCE bym.user_userid_seq RESTART WITH 8001`);
  const kept = await store<string>("readonly", (s) => s.get("redis")).catch(() => "");
  if (has && kept) redisStore.load(kept);
  redisStore.onChange(keepSoon);
  say({ stage: "server" });
  await start(db);
  (self as any).ioSql = (q: string, p: unknown[] = []) => db.query(q, p).then((r) => r.rows);
  say({ ready: true, ms: Math.round(performance.now() - t0), fresh: !has });
};

/** Everything written down now (the page is about to go to the online game). */
const keepNow = async () => {
  clearTimeout(keeping); keeping = 0;
  await store("readwrite", (s) => s.put(redisStore.dump(), "redis"));
  await db.syncToFs();
};
/** Single player forgotten: the next start makes a new world. */
const wipe = async () => {
  redisStore.onChange(() => {});
  clearTimeout(keeping);
  await store("readwrite", (s) => s.delete("redis")).catch(() => 0);
  await db.close().catch(() => 0);
  const names = ["/pglite/io-single-db", "io-single-db"];
  await Promise.all(names.map((n) => new Promise<void>((ok) => { const r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = () => ok(); })));
};

const EMAIL = "you@single.player";
const PASSWORD = "Single-player-1";
const API = "/api/v1.7.3-beta/player/";
const post = async (url: string, body: Record<string, string>) => {
  const r = await answer({ method: "POST", url, headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": navigator.userAgent }, body: new URLSearchParams(body).toString() });
  const text = typeof r.body === "string" ? r.body : new TextDecoder().decode(r.body);
  let json: any = {};
  try { json = JSON.parse(text); } catch { /* said below */ }
  if (r.status !== 200 || (json.error && json.error !== 0)) throw new Error(`${url}: ${r.status} ${String(json.error ?? text).slice(0, 200)}`);
  return json;
};
/** The one account, made the first time (its yard a copy of the player's own, if they chose so), and its login. */
const player = async ({ copy }: { copy?: Copy }) => {
  const sql = (q: string, p: unknown[] = []) => db.query<any>(q, p).then((r) => r.rows);
  if (!(await sql(`SELECT 1 FROM bym."user" LIMIT 1`)).length) {
    await post(`${API}register`, { username: "Player", email: EMAIL, password: PASSWORD });
    const name = String(copy?.name ?? "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 12);
    if (name.length >= 2) await sql(`UPDATE bym."user" SET username = $1`, [name]);
  }
  const { token } = await post(`${API}getinfo`, { version: "128", iodevice: "1", iokeep: "1", email: EMAIL, password: PASSWORD });
  if (copy && !(await sql(`SELECT 1 FROM bym.save WHERE type = 'main'`)).length) {
    // (the yard is made as any new one, then what the copy has is put in its place)
    const r = await answer({ method: "POST", url: "/base/load", headers: { "content-type": "application/x-www-form-urlencoded", authorization: `Bearer ${token}` }, body: "type=build&userid=&baseid=0" });
    if (r.status !== 200) throw new Error(`the first yard: ${r.status}`);
    const types = new Map((await sql(`SELECT column_name AS c, data_type AS t FROM information_schema.columns WHERE table_schema = 'bym' AND table_name = 'save'`)).map((x) => [x.c, x.t] as [string, string]));
    const use = Object.entries(copy.fields).filter(([k, v]) => types.has(k) && v !== undefined && v !== null);
    const value = (k: string, v: unknown) => (/json/.test(types.get(k)!) ? JSON.stringify(v) : types.get(k) === "text" || /char/.test(types.get(k)!) ? String(v) : typeof v === "object" ? JSON.stringify(v) : String(Math.floor(Number(v)) || 0));
    const id = (await sql(`SELECT basesaveid FROM bym.save WHERE type = 'main' LIMIT 1`))[0].basesaveid;
    for (const [k, v] of use) {
      try { await sql(`UPDATE bym.save SET "${k}" = $1::text::${types.get(k) === "jsonb" ? "jsonb" : types.get(k)} WHERE basesaveid = ${Number(id)}`, [value(k, v)]); } catch (e) { console.warn(`[single player] the copy's ${k}: ${e}`); }
    }
    await sql(`UPDATE bym.save SET savetime = $1, tutorialstage = GREATEST(tutorialstage, 205) WHERE basesaveid = ${Number(id)}`, [Math.floor(copy.at / 1000)]);
  }
  return { token };
};

// ---- the requests, one at a time and in the order they came
let last: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent) => {
  const m = e.data;
  if (m.begin) { begin(m.begin).catch((err) => say({ failed: String(err?.stack ?? err) })); return; }
  if (m.player) { last = last.then(() => player(m.player)).then((r) => say({ id: m.id, ...r }), (err) => say({ id: m.id, error: String(err?.stack ?? err) })); return; }
  if (m.keep) { last = last.then(keepNow).then(() => say({ id: m.id }), () => say({ id: m.id })); return; }
  if (m.wipe) { last = last.then(wipe).then(() => say({ id: m.id }), () => say({ id: m.id })); return; }
  if (m.sql) { (self as any).ioSql(m.sql, m.params).then((rows: any) => say({ id: m.id, rows }), (err: any) => say({ id: m.id, error: String(err) })); return; }
  if (m.ask) {
    last = last.then(async () => {
      try {
        const r = await answer(m.ask as Ask);
        say({ id: m.id, reply: r });
      } catch (err: any) {
        console.error("[single player]", err);
        say({ id: m.id, reply: { status: 500, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: String(err?.message ?? err) }) } });
      }
    });
  }
};
