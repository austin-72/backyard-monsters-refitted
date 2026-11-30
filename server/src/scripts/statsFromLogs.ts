import mikroOrmConfig from "../mikro-orm.config.js";

import { MikroORM } from "@mikro-orm/core";
import { dispose } from "@logtape/logtape";
import { createReadStream, existsSync, readdirSync } from "fs";
import path from "path";
import { createInterface } from "readline";
import { fileURLToPath } from "url";

/**
 * Inferno-only (30 November): the public stats page's history before the server kept it itself
 * (services/stats/serverStats.ts), made from the server's request logs (logs/bymr.jsonl and its older copies,
 * bymr.jsonl.1 to .9: as far back as they go). From the server directory (in Docker: `docker compose exec -T web bun
 * run stats-from-logs`, add --dry to only print what it found):
 *
 *  - players online every 5 minutes: the game's own polls, answered (it asks /attackwatch/status every few seconds
 *    while a player is signed in, and saves with /base/updatesaved), told apart by the address they came from;
 *    an address is the player who last signed in from it (or, before any sign-in from it, the next one to), or
 *    someone unnamed ("x1", "x2", ...: nothing of the address is kept);
 *  - each UTC day's players, the same way;
 *  - when the server was off: from its last line before each start ("Connected to Redis server") to that start, and
 *    any 15 minutes or more with no line at all (the leaderboards write one every 5 minutes).
 *
 * Only what comes before the server's own first sample is written, and nothing already there is changed: it can be
 * run again. --replace first takes away what an earlier run wrote (the "logs" samples and downtimes, and the days'
 * players before the server's own first day), to write it again as this version finds it.
 */

const LOGS = process.env.STATS_LOGS_DIR || fileURLToPath(new URL("../../logs", import.meta.url));
const SLOT = 300;
const QUIET = 15 * 60;

type Conn = { execute: (q: string, p?: unknown[], m?: "all") => Promise<unknown> };
const rows = async <T>(conn: Conn, q: string, p: unknown[] = []) => (await conn.execute(q, p, "all")) as T[];

/**
 * The game's own polls while a player is signed in, answered (200). (Not every game request: on 21 November hundreds
 * of addresses a minute sent /api/ requests that signed nobody in, which counted 781 "players" at once.)
 */
const GAME = /^\/(attackwatch\/status|base\/updatesaved)$/;

/** Docker's own and the machine's addresses: not a player. */
const isLocal = (ip: string) => /^(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip) || ip === "::1" || ip === "";

export interface LogFindings {
  first: number;
  last: number;
  slots: Map<number, Set<string>>;
  days: Map<string, Set<string>>;
  downs: [number, number][];
  lines: number;
}

/** Reads the log files (oldest first), up to `until` (epoch second). */
/** Every sign-in in the logs, by address: [epoch second, "u<id>"], in order. */
const readSignIns = async (files: string[], until: number) => {
  const out = new Map<string, [number, string][]>();
  for (const file of files) {
    const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.includes("logged in | ID")) continue;
      let d: any;
      try {
        d = JSON.parse(line);
      } catch {
        continue;
      }
      const t = Math.floor(Date.parse(d["@timestamp"]) / 1000);
      const p = d.properties ?? {};
      if (!Number.isFinite(t) || t >= until || !(Number(p.userid) > 0)) continue;
      for (const ip of new Set([p.ip, p.remoteAddr])) {
        if (typeof ip !== "string" || !ip) continue;
        let list = out.get(ip);
        if (!list) out.set(ip, (list = []));
        list.push([t, `u${Number(p.userid)}`]);
      }
    }
  }
  return out;
};

export const readLogs = async (files: string[], until: number): Promise<LogFindings> => {
  // (first the sign-ins, so an address seen before its first sign-in in the logs is that player, not "unnamed")
  const signIns = await readSignIns(files, until);
  const who = new Map<string, string>();
  let unnamed = 0;
  const slots = new Map<number, Set<string>>();
  const days = new Map<string, Set<string>>();
  const downs: [number, number][] = [];
  let first = 0;
  let prev = 0;
  let lines = 0;
  for (const file of files) {
    const rl = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    for await (const line of rl) {
      if (!line.startsWith("{")) continue;
      let d: any;
      try {
        d = JSON.parse(line);
      } catch {
        continue;
      }
      const t = Math.floor(Date.parse(d["@timestamp"]) / 1000);
      if (!Number.isFinite(t) || t >= until) continue;
      lines++;
      if (!first) first = t;
      const p = d.properties ?? {};
      if (d.logger === "bymr" && d.message === "Connected to Redis server" && prev && t - prev > 30) {
        downs.push([prev, t]);
      } else if (prev && t - prev >= QUIET) {
        downs.push([prev, t]);
      }
      prev = Math.max(prev, t);
      if (d.logger === "bymr" && typeof d.message === "string" && d.message.startsWith("User {username} logged in") && Number(p.userid) > 0) {
        for (const ip of [p.ip, p.remoteAddr]) if (typeof ip === "string" && ip) who.set(ip, `u${Number(p.userid)}`);
        continue;
      }
      if (d.logger !== "bymr.http") continue;
      const ip = String(p.remoteAddr ?? "");
      if (isLocal(ip) || !GAME.test(String(p.path ?? "")) || Number(p.status) !== 200) continue;
      let w = who.get(ip);
      if (!w) {
        const next = signIns.get(ip)?.find(([at]) => at >= t);
        w = next ? next[1] : `x${++unnamed}`;
        who.set(ip, w);
      }
      const slot = Math.floor(t / SLOT) * SLOT;
      let s = slots.get(slot);
      if (!s) slots.set(slot, (s = new Set()));
      s.add(w);
      const day = new Date(t * 1000).toISOString().slice(0, 10);
      let ds = days.get(day);
      if (!ds) days.set(day, (ds = new Set()));
      ds.add(w);
    }
  }
  return { first, last: prev, slots, days, downs, lines };
};

/** The log files, oldest first. */
export const logFiles = (dir = LOGS) => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /^bymr\.jsonl(\.\d+)?$/.test(f))
    .sort((a, b) => Number(b.split(".")[2] ?? 0) - Number(a.split(".")[2] ?? 0))
    .map((f) => path.join(dir, f));
};

/** Writes what the logs say into the stats tables (before `until` only; nothing there changed). */
export const writeFindings = async (conn: Conn, f: LogFindings, until: number) => {
  const downs = f.downs;
  const isDown = (slot: number) => downs.some(([a, b]) => slot >= a && slot + SLOT <= b);
  const samples: [number, number][] = [];
  if (f.first) {
    for (let at = Math.ceil(f.first / SLOT) * SLOT; at + SLOT <= Math.min(until, f.last + SLOT); at += SLOT) {
      if (isDown(at)) continue;
      samples.push([at, f.slots.get(at)?.size ?? 0]);
    }
  }
  for (let i = 0; i < samples.length; i += 1000) {
    const part = samples.slice(i, i + 1000);
    await conn.execute(
      `INSERT INTO bym.stats_sample (at, online, source) SELECT unnest(?::int[]), unnest(?::int[]), 'logs' ON CONFLICT (at) DO NOTHING`,
      [`{${part.map((s) => s[0]).join(",")}}`, `{${part.map((s) => s[1]).join(",")}}`],
    );
  }
  let active = 0;
  for (const [day, set] of f.days) {
    const list = [...set];
    active += list.length;
    await conn.execute(`INSERT INTO bym.stats_active (day, who) SELECT ?::date, unnest(?::text[]) ON CONFLICT DO NOTHING`, [day, `{${list.join(",")}}`]);
  }
  for (const [a, b] of downs) {
    await conn.execute(`INSERT INTO bym.stats_downtime (start_at, end_at, source) VALUES (?, ?, 'logs') ON CONFLICT (start_at) DO NOTHING`, [a, b]);
  }
  return { samples: samples.length, active, downs: downs.length };
};

const main = async () => {
  const dry = process.argv.includes("--dry");
  const replace = process.argv.includes("--replace");
  const orm = await MikroORM.init(mikroOrmConfig);
  try {
    const conn = orm.em.fork().getConnection() as unknown as Conn;
    await conn.execute(`CREATE TABLE IF NOT EXISTS bym.stats_sample (at INTEGER PRIMARY KEY, online INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'live')`);
    await conn.execute(`CREATE TABLE IF NOT EXISTS bym.stats_active (day DATE NOT NULL, who TEXT NOT NULL, PRIMARY KEY (day, who))`);
    await conn.execute(`CREATE TABLE IF NOT EXISTS bym.stats_downtime (start_at INTEGER PRIMARY KEY, end_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'live')`);
    const live = await rows<{ at: number | null }>(conn, `SELECT min(at) AS at FROM bym.stats_sample WHERE source = 'live'`);
    const until = Number(live[0]?.at) || Math.floor(Date.now() / 1000);
    const files = logFiles();
    console.log(`Logs: ${files.length} file(s); before ${new Date(until * 1000).toISOString()} (the server's own first sample).`);
    const f = await readLogs(files, until);
    const peak = Math.max(0, ...[...f.slots.values()].map((s) => s.size));
    console.log(`Read ${f.lines} line(s) from ${f.first ? new Date(f.first * 1000).toISOString() : "-"} to ${f.last ? new Date(f.last * 1000).toISOString() : "-"}.`);
    console.log(`${f.days.size} day(s) with players; the most online at once ${peak}; ${f.downs.length} time(s) the server was off (${Math.round(f.downs.reduce((n, [a, b]) => n + b - a, 0) / 60)} min in all).`);
    if (dry) {
      console.log("--dry: nothing written.");
      return;
    }
    if (replace) {
      await conn.execute(`DELETE FROM bym.stats_sample WHERE source = 'logs'`);
      await conn.execute(`DELETE FROM bym.stats_downtime WHERE source = 'logs'`);
      await conn.execute(`DELETE FROM bym.stats_active WHERE day < to_timestamp(?)::date OR (day = to_timestamp(?)::date AND who LIKE 'x%')`, [until, until]);
      console.log("--replace: what an earlier run wrote is taken away first.");
    }
    const w = await writeFindings(conn, f, until);
    console.log(`Offered (only what was not there yet is written): ${w.samples} sample(s), ${w.active} day-player(s), ${w.downs} downtime(s).`);
  } finally {
    await orm.close();
  }
};

if (import.meta.main) {
  await main().catch((err) => {
    console.error(String(err?.message ?? err));
    process.exitCode = 1;
  });
  await dispose();
}
