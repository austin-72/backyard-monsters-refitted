/**
 * The `pg` driver as MikroORM uses it, over the database in this browser (PGlite, one connection).
 *
 * The server may hold a connection in a transaction and ask something on another; here all share one session. So a
 * transaction begun while one runs is a savepoint in it, and a question from outside it that fails doesn't spoil it.
 */
import type { PGlite } from "@electric-sql/pglite";
import pgTypes from "pg-types";

let db: PGlite;
export const useDatabase = (d: PGlite) => { db = d; };

/** pg's own prepareValue (pg/lib/utils.js), for what the server gives as parameters. */
const pad = (n: number, w = 2) => String(n).padStart(w, "0");
const dateText = (d: Date) => d.toISOString().replace("Z", "+00:00");
const arrayText = (list: unknown[]): string =>
  "{" + list.map((v) => {
    if (v === null || v === undefined) return "NULL";
    if (Array.isArray(v)) return arrayText(v);
    if (v instanceof Uint8Array) return `"\\\\x${[...v].map((b) => pad(Number(b.toString(16)) as never)).join("")}"`;
    return '"' + String(value(v)).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
  }).join(",") + "}";
const value = (v: any): any => {
  if (v === null || v === undefined) return null;
  if (v instanceof Uint8Array) return v;
  if (v instanceof Date) return dateText(v);
  if (Array.isArray(v)) return arrayText(v);
  if (typeof v === "object") return typeof v.toPostgres === "function" ? value(v.toPostgres(value)) : JSON.stringify(v);
  return String(v);
};
const hex = (b: Uint8Array) => { let s = "\\x"; for (const x of b) s += x.toString(16).padStart(2, "0"); return s; };
const same = new Proxy({}, { get: () => (v: any) => (v instanceof Uint8Array ? hex(v) : v) });

export class TypeOverrides {
  text = new Map<number, (v: string) => any>();
  setTypeParser(oid: number, a: any, b?: any) { this.text.set(oid, b ?? a); }
  getTypeParser(oid: number) { return this.text.get(oid) ?? pgTypes.getTypeParser(oid as never, "text"); }
}

let owner: Client | null = null;
let depth = 0;
let marks = 0;
/** One statement at a time, in the order asked. */
let last: Promise<unknown> = Promise.resolve();
const inTurn = <T,>(fn: () => Promise<T>): Promise<T> => { const p = last.then(fn, fn); last = p.catch(() => 0); return p; };

const ask = async (sql: string, params: unknown[], types: TypeOverrides) => {
  const parsers = new Proxy({}, { get: (_, oid) => { const f = types.getTypeParser(Number(oid)); return (v: string) => f(v); } }) as any;
  if (!params.length) {
    const all = await db.exec(sql, { parsers });
    return all.map(answer);
  }
  return [answer(await db.query(sql, params.map(value), { parsers, serializers: same as any }))];
};
const answer = (r: any) => ({ rows: r.rows, fields: (r.fields ?? []).map((f: any) => ({ name: f.name, dataTypeID: f.dataTypeID })), rowCount: r.affectedRows || r.rows.length, command: "" });
const command = (sql: string) => /^\s*(?:--.*\n\s*)*([a-z]+)/i.exec(sql)?.[1]?.toUpperCase() ?? "";

export class Client {
  private level: string[] = [];
  constructor(private types: TypeOverrides) {}
  on() { return this; }
  once() { return this; }
  removeListener() { return this; }
  off() { return this; }
  release() { if (owner === this && this.level.length) void this.query("rollback").catch(() => 0); }
  async query(config: any, params?: any, cb?: any) {
    const sql: string = typeof config === "string" ? config : config.text;
    const values: unknown[] = (typeof config === "string" ? (Array.isArray(params) ? params : []) : config.values) ?? [];
    const res = await inTurn(() => this.go(sql, values));
    const done = typeof params === "function" ? params : cb;
    if (typeof done === "function") done(null, res);
    return res;
  }
  private async go(sql: string, values: unknown[]) {
    const c = command(sql);
    const one = (s: string) => db.exec(s).then(() => ({ rows: [], fields: [], rowCount: 0, command: c }));
    if (c === "BEGIN" || (c === "START" && /^\s*start\s+transaction/i.test(sql))) {
      depth++;
      if (depth === 1) { owner = this; this.level.push(""); return one(sql); }
      const mark = `sp_${++marks}`; this.level.push(mark); return one(`savepoint ${mark}`);
    }
    if (c === "COMMIT" || c === "END" || (c === "ROLLBACK" && !/^\s*rollback\s+to/i.test(sql))) {
      const mark = this.level.pop();
      if (mark === undefined) return one("select 1");
      depth = Math.max(0, depth - 1);
      if (mark === "") {
        owner = null;
        // (one begun inside it and not over yet: its savepoint went with it)
        return one(sql);
      }
      if (depth === 0 && !owner) return { rows: [], fields: [], rowCount: 0, command: c };
      return one(c === "ROLLBACK" ? `rollback to savepoint ${mark}; release savepoint ${mark}` : `release savepoint ${mark}`);
    }
    const outside = owner && !this.level.length && !/^(SET|SHOW)$/.test(c);
    if (!outside) return this.last(await ask(sql, values, this.types));
    const mark = `sp_${++marks}`;
    await db.exec(`savepoint ${mark}`);
    try {
      const r = await ask(sql, values, this.types);
      await db.exec(`release savepoint ${mark}`);
      return this.last(r);
    } catch (e) {
      await db.exec(`rollback to savepoint ${mark}; release savepoint ${mark}`);
      throw e;
    }
  }
  private last(r: any[]) { const x: any = r.length === 1 ? r[0] : r; for (const y of r) y.command = y.command || "SELECT"; return x; }
}

export class Pool {
  options: any;
  private types: TypeOverrides;
  totalCount = 1; idleCount = 1; waitingCount = 0;
  constructor(options: any) { this.options = options; this.types = options?.types ?? new TypeOverrides(); }
  on() { return this; }
  once() { return this; }
  async connect() { return new Client(this.types); }
  async query(config: any, params?: any) { return new Client(this.types).query(config, params); }
  async end() {}
}
export const types = pgTypes;
export default { Pool, Client, TypeOverrides, types };
