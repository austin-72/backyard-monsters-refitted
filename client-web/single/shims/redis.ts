/**
 * Redis for one player, in memory (single player: single/README.md): the commands the server uses, with expiry. Its
 * contents are given to `onChange`, which keeps them in the browser between visits (worker.ts).
 */
type Z = Map<string, number>;
type Value = string | Map<string, string> | Set<string> | string[] | { z: Z };
interface Entry { v: Value; until: number }

const data = new Map<string, Entry>();
let changed: (() => void) | null = null;
const touch = () => changed?.();

const live = (k: string): Entry | undefined => {
  const e = data.get(k);
  if (e && e.until && e.until <= Date.now()) { data.delete(k); return undefined; }
  return e;
};
const put = (k: string, v: Value, until = 0) => { data.set(k, { v, until }); touch(); };
const need = <T extends Value>(k: string, make: () => T): T => {
  let e = live(k);
  if (!e) { e = { v: make(), until: 0 }; data.set(k, e); }
  touch();
  return e.v as T;
};
const emptied = (k: string, n: number) => { if (!n) data.delete(k); touch(); };
const isZ = (v: Value | undefined): v is { z: Z } => !!v && typeof v === "object" && "z" in v;
const sorted = (k: string): [string, number][] => {
  const v = live(k)?.v;
  return isZ(v) ? [...v.z].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)) : [];
};
const slice = <T,>(list: T[], from: number, to: number): T[] => {
  const n = list.length;
  const a = from < 0 ? Math.max(0, n + from) : from;
  const b = to < 0 ? n + to : Math.min(n - 1, to);
  return a > b ? [] : list.slice(a, b + 1);
};
const bound = (s: string, low: boolean): ((x: number) => boolean) => {
  if (s === "-inf") return () => low;
  if (s === "+inf" || s === "inf") return () => !low;
  const open = s.startsWith("(");
  const n = Number(open ? s.slice(1) : s);
  return low ? (x) => (open ? x > n : x >= n) : (x) => (open ? x < n : x <= n);
};
const glob = (p: string) => new RegExp("^" + p.replace(/[.+^${}()|\\]/g, "\\$&").replace(/\*/g, "[\\s\\S]*").replace(/\?/g, "[\\s\\S]") + "$");

const wrongArgs = (name: string) => new Error(`Single player's Redis has no ${name}`);

/** One command, as redis-cli takes it. */
const run = (name: string, a: string[]): any => {
  const k = a[0];
  switch (name.toUpperCase()) {
    case "PING": return "PONG";
    case "INFO": return "used_memory:0\r\n";
    case "DBSIZE": return data.size;
    case "GET": { const v = live(k)?.v; return typeof v === "string" ? v : null; }
    case "SET": {
      let until = 0, nx = false, xx = false, keep = false, get = false;
      for (let i = 2; i < a.length; i++) {
        const o = a[i].toUpperCase();
        if (o === "EX") until = Date.now() + Number(a[++i]) * 1000;
        else if (o === "PX") until = Date.now() + Number(a[++i]);
        else if (o === "EXAT") until = Number(a[++i]) * 1000;
        else if (o === "NX") nx = true;
        else if (o === "XX") xx = true;
        else if (o === "KEEPTTL") keep = true;
        else if (o === "GET") get = true;
        else throw wrongArgs(`SET ${o}`);
      }
      const had = live(k);
      const old = had && typeof had.v === "string" ? had.v : null;
      if ((nx && had) || (xx && !had)) return get ? old : null;
      put(k, a[1], keep && had ? had.until : until);
      return get ? old : "OK";
    }
    case "SETNX": if (live(k)) return 0; put(k, a[1]); return 1;
    case "SETEX": put(k, a[2], Date.now() + Number(a[1]) * 1000); return "OK";
    case "GETSET": { const o = run("GET", [k]); put(k, a[1]); return o; }
    case "GETDEL": { const o = run("GET", [k]); data.delete(k); touch(); return o; }
    case "GETEX": { const o = run("GET", [k]); if (o !== null && a[1]?.toUpperCase() === "EX") run("EXPIRE", [k, a[2]]); return o; }
    case "MGET": return a.map((x) => run("GET", [x]));
    case "MSET": for (let i = 0; i < a.length; i += 2) put(a[i], a[i + 1]); return "OK";
    case "DEL": case "UNLINK": { let n = 0; for (const x of a) if (live(x)) { data.delete(x); n++; } if (n) touch(); return n; }
    case "EXISTS": return a.filter((x) => live(x)).length;
    case "EXPIRE": { const e = live(k); if (!e) return 0; e.until = Date.now() + Number(a[1]) * 1000; if (e.until <= Date.now()) data.delete(k); touch(); return 1; }
    case "PEXPIRE": { const e = live(k); if (!e) return 0; e.until = Date.now() + Number(a[1]); touch(); return 1; }
    case "EXPIREAT": { const e = live(k); if (!e) return 0; e.until = Number(a[1]) * 1000; touch(); return 1; }
    case "PERSIST": { const e = live(k); if (!e || !e.until) return 0; e.until = 0; touch(); return 1; }
    case "TTL": { const e = live(k); return !e ? -2 : e.until ? Math.ceil((e.until - Date.now()) / 1000) : -1; }
    case "PTTL": { const e = live(k); return !e ? -2 : e.until ? e.until - Date.now() : -1; }
    case "INCR": return run("INCRBY", [k, "1"]);
    case "DECR": return run("INCRBY", [k, "-1"]);
    case "DECRBY": return run("INCRBY", [k, String(-Number(a[1]))]);
    case "INCRBY": { const e = live(k); const n = Number(typeof e?.v === "string" ? e.v : 0) + Number(a[1]); if (!Number.isFinite(n)) throw new Error("ERR value is not an integer or out of range"); put(k, String(n), e?.until ?? 0); return n; }
    case "INCRBYFLOAT": { const e = live(k); const n = Number(typeof e?.v === "string" ? e.v : 0) + Number(a[1]); put(k, String(n), e?.until ?? 0); return String(n); }
    // sets
    case "SADD": { const s = need(k, () => new Set<string>()) as Set<string>; const n = s.size; for (const x of a.slice(1)) s.add(x); return s.size - n; }
    case "SREM": { const s = live(k)?.v as Set<string> | undefined; if (!s) return 0; let n = 0; for (const x of a.slice(1)) if (s.delete(x)) n++; emptied(k, s.size); return n; }
    case "SMEMBERS": return [...((live(k)?.v as Set<string>) ?? [])];
    case "SISMEMBER": return (live(k)?.v as Set<string>)?.has(a[1]) ? 1 : 0;
    case "SMISMEMBER": return a.slice(1).map((x) => ((live(k)?.v as Set<string>)?.has(x) ? 1 : 0));
    case "SCARD": return (live(k)?.v as Set<string>)?.size ?? 0;
    case "SPOP": { const s = live(k)?.v as Set<string> | undefined; const x = s ? [...s][Math.floor(Math.random() * s.size)] : undefined; if (x === undefined) return null; s!.delete(x); emptied(k, s!.size); return x; }
    // lists
    case "LPUSH": { const l = need(k, () => [] as string[]) as string[]; for (const x of a.slice(1)) l.unshift(x); return l.length; }
    case "RPUSH": { const l = need(k, () => [] as string[]) as string[]; l.push(...a.slice(1)); return l.length; }
    case "LPOP": { const l = live(k)?.v as string[] | undefined; const x = l?.shift() ?? null; if (l) emptied(k, l.length); return x; }
    case "RPOP": { const l = live(k)?.v as string[] | undefined; const x = l?.pop() ?? null; if (l) emptied(k, l.length); return x; }
    case "LLEN": return (live(k)?.v as string[])?.length ?? 0;
    case "LRANGE": return slice((live(k)?.v as string[]) ?? [], Number(a[1]), Number(a[2]));
    case "LINDEX": { const l = (live(k)?.v as string[]) ?? []; return l.at(Number(a[1])) ?? null; }
    case "LTRIM": { const e = live(k); if (e) { e.v = slice(e.v as string[], Number(a[1]), Number(a[2])); emptied(k, (e.v as string[]).length); } return "OK"; }
    case "LSET": { const l = live(k)?.v as string[]; if (!l) throw new Error("ERR no such key"); l[Number(a[1])] = a[2]; touch(); return "OK"; }
    case "LREM": {
      const l = live(k)?.v as string[] | undefined; if (!l) return 0;
      const c = Number(a[1]); let n = 0; const max = c === 0 ? Infinity : Math.abs(c);
      if (c >= 0) { for (let i = 0; i < l.length && n < max;) if (l[i] === a[2]) { l.splice(i, 1); n++; } else i++; }
      else for (let i = l.length - 1; i >= 0 && n < max; i--) if (l[i] === a[2]) { l.splice(i, 1); n++; }
      emptied(k, l.length); return n;
    }
    // hashes
    case "HSET": { const h = need(k, () => new Map<string, string>()) as Map<string, string>; let n = 0; for (let i = 1; i < a.length; i += 2) { if (!h.has(a[i])) n++; h.set(a[i], a[i + 1]); } return n; }
    case "HSETNX": { const h = need(k, () => new Map<string, string>()) as Map<string, string>; if (h.has(a[1])) return 0; h.set(a[1], a[2]); return 1; }
    case "HGET": return (live(k)?.v as Map<string, string>)?.get(a[1]) ?? null;
    case "HMGET": return a.slice(1).map((f) => (live(k)?.v as Map<string, string>)?.get(f) ?? null);
    case "HGETALL": return Object.fromEntries((live(k)?.v as Map<string, string>) ?? []);
    case "HKEYS": return [...((live(k)?.v as Map<string, string>)?.keys() ?? [])];
    case "HVALS": return [...((live(k)?.v as Map<string, string>)?.values() ?? [])];
    case "HLEN": return (live(k)?.v as Map<string, string>)?.size ?? 0;
    case "HEXISTS": return (live(k)?.v as Map<string, string>)?.has(a[1]) ? 1 : 0;
    case "HDEL": { const h = live(k)?.v as Map<string, string> | undefined; if (!h) return 0; let n = 0; for (const f of a.slice(1)) if (h.delete(f)) n++; emptied(k, h.size); return n; }
    case "HINCRBY": { const h = need(k, () => new Map<string, string>()) as Map<string, string>; const n = Number(h.get(a[1]) ?? 0) + Number(a[2]); h.set(a[1], String(n)); return n; }
    // sorted sets
    case "ZADD": {
      const { z } = need(k, () => ({ z: new Map<string, number>() })) as { z: Z };
      let i = 1, nx = false, xx = false, gt = false, lt = false, n = 0;
      for (; /^(NX|XX|GT|LT|CH)$/i.test(a[i]); i++) { const o = a[i].toUpperCase(); nx ||= o === "NX"; xx ||= o === "XX"; gt ||= o === "GT"; lt ||= o === "LT"; }
      for (; i < a.length; i += 2) {
        const s = Number(a[i]), m = a[i + 1], had = z.get(m);
        if (had === undefined) { if (xx) continue; z.set(m, s); n++; } else if (!nx && !(gt && s <= had) && !(lt && s >= had)) z.set(m, s);
      }
      return n;
    }
    case "ZINCRBY": { const { z } = need(k, () => ({ z: new Map<string, number>() })) as { z: Z }; const n = (z.get(a[2]) ?? 0) + Number(a[1]); z.set(a[2], n); return String(n); }
    case "ZSCORE": { const v = live(k)?.v; const s = isZ(v) ? v.z.get(a[1]) : undefined; return s === undefined ? null : String(s); }
    case "ZCARD": return sorted(k).length;
    case "ZCOUNT": { const lo = bound(a[1], true), hi = bound(a[2], false); return sorted(k).filter(([, s]) => lo(s) && hi(s)).length; }
    case "ZREM": { const v = live(k)?.v; if (!isZ(v)) return 0; let n = 0; for (const m of a.slice(1)) if (v.z.delete(m)) n++; emptied(k, v.z.size); return n; }
    case "ZRANK": { const i = sorted(k).findIndex(([m]) => m === a[1]); return i < 0 ? null : i; }
    case "ZREVRANK": { const i = sorted(k).reverse().findIndex(([m]) => m === a[1]); return i < 0 ? null : i; }
    case "ZRANGE": case "ZREVRANGE": {
      const o = a.slice(3).map((x) => x.toUpperCase());
      if (o.some((x) => x !== "WITHSCORES" && x !== "REV")) throw wrongArgs(`ZRANGE ${o.join(" ")}`);
      const l = sorted(k); if (name.toUpperCase() === "ZREVRANGE" || o.includes("REV")) l.reverse();
      const r = slice(l, Number(a[1]), Number(a[2]));
      return o.includes("WITHSCORES") ? r.flatMap(([m, s]) => [m, String(s)]) : r.map(([m]) => m);
    }
    case "ZRANGEBYSCORE": case "ZREVRANGEBYSCORE": {
      const rev = name.toUpperCase() === "ZREVRANGEBYSCORE";
      const lo = bound(rev ? a[2] : a[1], true), hi = bound(rev ? a[1] : a[2], false);
      let l = sorted(k).filter(([, s]) => lo(s) && hi(s)); if (rev) l.reverse();
      const o = a.map((x) => x.toUpperCase()), at = o.indexOf("LIMIT", 3);
      if (at > 0) { const from = Number(a[at + 1]), n = Number(a[at + 2]); l = l.slice(from, n < 0 ? undefined : from + n); }
      return o.includes("WITHSCORES", 3) ? l.flatMap(([m, s]) => [m, String(s)]) : l.map(([m]) => m);
    }
    case "ZREMRANGEBYSCORE": { const lo = bound(a[1], true), hi = bound(a[2], false); const out = sorted(k).filter(([, s]) => lo(s) && hi(s)).map(([m]) => m); return out.length ? run("ZREM", [k, ...out]) : 0; }
    case "ZREMRANGEBYRANK": { const out = slice(sorted(k), Number(a[1]), Number(a[2])).map(([m]) => m); return out.length ? run("ZREM", [k, ...out]) : 0; }
    // keys
    case "KEYS": { const r = glob(k); return [...data.keys()].filter((x) => live(x) && r.test(x)); }
    case "SCAN": { const at = a.findIndex((x) => x.toUpperCase() === "MATCH"); return ["0", run("KEYS", [at > 0 ? a[at + 1] : "*"])]; }
    case "PUBLISH": return 0;
    case "SCRIPT": case "EVAL": case "EVALSHA": throw wrongArgs(name);
    default: throw wrongArgs(name);
  }
};

const text = (x: unknown) => (typeof x === "string" ? x : x instanceof Uint8Array ? new TextDecoder().decode(x) : String(x));

export class RedisClient {
  connected = true;
  onclose: unknown = null;
  onconnect: unknown = null;
  constructor(_url?: string) {
    // (a method a command has: redis.setex(key, 60, value); Bun gives booleans for these two)
    return new Proxy(this, {
      get: (target, p, self) => {
        if (typeof p !== "string" || p in target || p === "then") return Reflect.get(target, p, self);
        return async (...args: unknown[]) => {
          const r = run(p, args.flat().map(text));
          return p === "exists" || p === "sismember" ? r === 1 : r;
        };
      },
    });
  }
  async connect() {}
  close() {}
  async duplicate() { return new RedisClient(); }
  async subscribe() { return 0; }
  async unsubscribe() { return 0; }
  async send(name: string, args: unknown[] = []) { return run(name, args.map(text)); }
}

export const redisStore = {
  onChange(fn: () => void) { changed = fn; },
  dump: (): string => JSON.stringify([...data].filter(([k]) => live(k)).map(([k, e]) => {
    const v = e.v;
    return [k, e.until, typeof v === "string" ? ["s", v] : Array.isArray(v) ? ["l", v] : v instanceof Set ? ["e", [...v]] : v instanceof Map ? ["h", [...v]] : ["z", [...v.z]]];
  })),
  load(s: string) {
    for (const [k, until, [t, v]] of JSON.parse(s) as [string, number, [string, any]][])
      data.set(k, { until, v: t === "e" ? new Set(v) : t === "h" ? new Map(v) : t === "z" ? { z: new Map(v) } : v });
  },
  clear() { data.clear(); },
};
