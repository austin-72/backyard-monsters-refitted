import { readFile } from "fs/promises";
import path from "path";

import { postgres, redis } from "../../server.js";
import { logger } from "../../utils/logger.js";
import { presenceSince, ONLINE_SECONDS } from "../user/presence.js";
import { errorsPerHour } from "../admin/health.js";
import { getPublishedBuild } from "../clientBuild.js";

/**
 * Inferno-only (30 November, the user's: "a /stats page on the site (no auth) that shows the player counts over the
 * past 30 days / 7 days / 24 hours and uptime and any other useful information"). The server keeps, from now on:
 *
 *  - bym.stats_sample (at, online, source): every 5 minutes, the players online then (active in the last 5 minutes, as
 *    chat's dots count them, the ones appearing offline too: this is a count, no one is named). `at` is the 5 minutes'
 *    start (epoch second). A row is there only while the server ran, so the rows are also its uptime's evidence.
 *  - bym.stats_active (day, who): each UTC day's players ("u<userid>"; "x<n>" for a player the server's logs could
 *    not name, scripts/statsFromLogs.ts), for the players of a day, a week, a month (each counted once).
 *  - bym.stats_downtime (start_at, end_at, source): when the server was off: at start, from the last minute it was
 *    seen running (Redis's stats:alive, written every minute) to now.
 *
 * Before 30 November the same tables are filled from the server's request logs (scripts/statsFromLogs.ts, source
 * "logs": players told apart by the address their requests came from, named where a sign-in from it was logged).
 *
 * The page (public/docs/stats.html, /stats) reads publicStats() (/stats/data): counts only, nobody named; the live
 * parts made again at most every minute, the totals from the whole database at most every 10 minutes.
 */

const SLOT = 300;
const DAY = 86400;
const ALIVE_KEY = "stats:alive";

const sql = <T = any>(query: string, params: unknown[] = []) => postgres.em.getConnection().execute(query, params, "all") as Promise<T[]>;
const nowSec = () => Math.floor(Date.now() / 1000);
const dayOf = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);

export const ensureStats = async (): Promise<void> => {
  await sql(`CREATE TABLE IF NOT EXISTS bym.stats_sample (at INTEGER PRIMARY KEY, online INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'live')`);
  await sql(`CREATE TABLE IF NOT EXISTS bym.stats_active (day DATE NOT NULL, who TEXT NOT NULL, PRIMARY KEY (day, who))`);
  await sql(`CREATE TABLE IF NOT EXISTS bym.stats_downtime (start_at INTEGER PRIMARY KEY, end_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'live')`);
};

let started = false;
const startedAt = nowSec();

/** The players active in the last 5 minutes (signed out since: not), counted; their ids. */
const activeNow = async (): Promise<number[]> => {
  const list = await presenceSince(ONLINE_SECONDS, 5000);
  return list.filter((p) => nowSec() - p.at <= ONLINE_SECONDS && (p.online || p.hidden)).map((p) => p.id);
};

/** This 5 minutes' sample (and today's players). */
export const takeSample = async (): Promise<void> => {
  const now = nowSec();
  const at = Math.floor(now / SLOT) * SLOT;
  const ids = await activeNow();
  await sql(
    `INSERT INTO bym.stats_sample (at, online, source) VALUES (?, ?, 'live')
     ON CONFLICT (at) DO UPDATE SET online = GREATEST(bym.stats_sample.online, EXCLUDED.online), source = 'live'`,
    [at, ids.length],
  );
  if (ids.length) {
    const day = dayOf(now);
    await sql(`INSERT INTO bym.stats_active (day, who) SELECT ?::date, unnest(?::text[]) ON CONFLICT DO NOTHING`, [day, `{${ids.map((id) => `u${id}`).join(",")}}`]);
  }
};

/** At start: the time the server was off (from the last minute it was seen running), then its clocks. */
export const startStats = async (): Promise<void> => {
  if (started) return;
  started = true;
  try {
    const last = Number(await redis.get(ALIVE_KEY).catch(() => null));
    // (more than a minute and a half: a restart; the minute it was last seen is when it went)
    if (Number.isFinite(last) && last > 0 && startedAt - last > 90 && startedAt - last < 90 * DAY) {
      await sql(`INSERT INTO bym.stats_downtime (start_at, end_at, source) VALUES (?, ?, 'live') ON CONFLICT (start_at) DO NOTHING`, [last, startedAt]);
    }
  } catch (err) {
    logger.warn(`Stats: the time the server was off not kept: ${err}`);
  }
  const alive = () => void redis.set(ALIVE_KEY, String(nowSec())).catch(() => 0);
  alive();
  setInterval(alive, 60_000);
  const sample = () => void takeSample().catch((err) => logger.warn(`Stats: sample not kept: ${err}`));
  // (at once, then at each 5 minutes' turn, a few seconds in)
  setTimeout(sample, 20_000);
  const toNext = (SLOT - (nowSec() % SLOT) + 5) * 1000;
  setTimeout(() => {
    sample();
    setInterval(sample, SLOT * 1000);
  }, toNext);
};

// ---------------------------------------------------------------------------------------------------------------
// The page's numbers
// ---------------------------------------------------------------------------------------------------------------

interface Down {
  start_at: number;
  end_at: number;
}

/** Seconds of [from, to) the server was off. */
const offIn = (downs: Down[], from: number, to: number) => {
  let off = 0;
  for (const d of downs) off += Math.max(0, Math.min(to, d.end_at) - Math.max(from, d.start_at));
  return Math.min(off, to - from);
};

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

/** Every minute: who is on, the samples' charts, the uptime. */
const liveStats = async () => {
  const now = nowSec();
  const since30 = Math.floor((now - 30 * DAY) / SLOT) * SLOT;
  const [samplesRaw, downsRaw, firstRaw, peakRaw, playRaw, play30Raw, uniqRaw, perDayRaw, recent] = await Promise.all([
    sql<{ at: number; online: number }>(`SELECT at, online FROM bym.stats_sample WHERE at >= ? ORDER BY at`, [since30]),
    sql<Down>(`SELECT start_at, end_at FROM bym.stats_downtime WHERE end_at >= ? ORDER BY start_at`, [now - 30 * DAY]),
    sql<{ first: number | null }>(`SELECT LEAST((SELECT min(at) FROM bym.stats_sample), (SELECT min(start_at) FROM bym.stats_downtime)) AS first`),
    sql<{ at: number; online: number }>(`SELECT at, online FROM bym.stats_sample ORDER BY online DESC, at DESC LIMIT 1`),
    sql<{ slots: string | number }>(`SELECT COALESCE(sum(online), 0) AS slots FROM bym.stats_sample`),
    sql<{ slots: string | number }>(`SELECT COALESCE(sum(online), 0) AS slots FROM bym.stats_sample WHERE at >= ?`, [since30]),
    sql<{ d7: string | number; d30: string | number; today: string | number }>(
      `SELECT (SELECT count(DISTINCT who) FROM bym.stats_active WHERE day > (now() AT TIME ZONE 'UTC')::date - 7) AS d7,
              (SELECT count(DISTINCT who) FROM bym.stats_active WHERE day > (now() AT TIME ZONE 'UTC')::date - 30) AS d30,
              (SELECT count(*) FROM bym.stats_active WHERE day = (now() AT TIME ZONE 'UTC')::date) AS today`,
    ),
    sql<{ day: string; n: string | number }>(`SELECT to_char(day, 'YYYY-MM-DD') AS day, count(*) AS n FROM bym.stats_active WHERE day > (now() AT TIME ZONE 'UTC')::date - 30 GROUP BY day ORDER BY day`),
    presenceSince(DAY, 5000).catch(() => []),
  ]);
  const samples = samplesRaw.map((s) => ({ at: Number(s.at), online: Number(s.online) }));
  const downs = downsRaw.map((d) => ({ start_at: Number(d.start_at), end_at: Number(d.end_at) }));
  const first = Number(firstRaw[0]?.first) || now;
  const online = (await activeNow().catch(() => [] as number[])).length;

  // 24 hours: every 5 minutes (null: no sample, the server off)
  const bySlot = new Map(samples.map((s) => [s.at, s.online]));
  const cur = Math.floor(now / SLOT) * SLOT;
  const day: (number | null)[] = [];
  for (let at = cur - 287 * SLOT; at <= cur; at += SLOT) day.push(bySlot.has(at) ? bySlot.get(at)! : null);

  // 7 days by hour, 30 days by day: the most at once and the average (of the samples there)
  const group = (size: number, n: number) => {
    const end = Math.floor(now / size) * size;
    const out: { at: number; peak: number | null; avg: number | null }[] = [];
    const sums = new Map<number, [number, number, number]>();
    for (const s of samples) {
      const k = Math.floor(s.at / size) * size;
      const row = sums.get(k) ?? [0, 0, 0];
      row[0] = Math.max(row[0], s.online);
      row[1] += s.online;
      row[2]++;
      sums.set(k, row);
    }
    for (let k = end - (n - 1) * size; k <= end; k += size) {
      const r = sums.get(k);
      out.push({ at: k, peak: r ? r[0] : null, avg: r ? round(r[1] / r[2]) : null });
    }
    return out;
  };
  const week = group(3600, 168);
  const month = group(DAY, 30);

  // when players play: the average online at each UTC weekday and hour (0 = Sunday 00:00 UTC), the last 30 days
  const wk = Array.from({ length: 168 }, () => [0, 0]);
  for (const s of samples) {
    const d = new Date(s.at * 1000);
    const i = d.getUTCDay() * 24 + d.getUTCHours();
    wk[i][0] += s.online;
    wk[i][1]++;
  }
  const weekHours = wk.map(([sum, n]) => (n ? round(sum / n, 2) : null));

  // the most at once
  const peakIn = (from: number) => samples.filter((s) => s.at >= from).reduce((m, s) => (s.online > m.online ? s : m), { at: 0, online: 0 });
  const todayStart = Math.floor(now / DAY) * DAY;

  // uptime (from when it is known)
  const upFor = (span: number) => {
    const from = Math.max(now - span, first);
    if (now - from < 600) return null;
    return round(100 * (1 - offIn(downs, from, now) / (now - from)), 2);
  };
  const daily = month.map((m) => {
    const from = Math.max(m.at, first);
    const to = Math.min(m.at + DAY, now);
    return to - from < 600 ? null : round(100 * (1 - offIn(downs, from, to) / (to - from)), 2);
  });
  // the longest run without a stop, in the last 30 days (from what is known)
  let longest = 0;
  let prev = Math.max(now - 30 * DAY, first);
  for (const d of downs) {
    if (d.end_at <= prev) continue;
    longest = Math.max(longest, Math.max(0, d.start_at - prev));
    prev = Math.max(prev, d.end_at);
  }
  longest = Math.max(longest, now - prev);

  const hours = errorsPerHour(24);
  return {
    now,
    online,
    // (the players of the last 24 hours as the server sees them now; never fewer than today's, UTC)
    players24h: Math.max(recent.length, Number(uniqRaw[0]?.today) || 0),
    players7d: Number(uniqRaw[0]?.d7) || 0,
    players30d: Number(uniqRaw[0]?.d30) || 0,
    playersToday: Number(uniqRaw[0]?.today) || 0,
    peak: {
      today: peakIn(todayStart),
      d7: peakIn(now - 7 * DAY),
      d30: peakIn(now - 30 * DAY),
      ever: peakRaw[0] ? { at: Number(peakRaw[0].at), online: Number(peakRaw[0].online) } : { at: 0, online: 0 },
    },
    // minutes played: every sample is 5 minutes of each player online then
    playMinutes: Number(playRaw[0]?.slots || 0) * 5,
    playMinutes30d: Number(play30Raw[0]?.slots || 0) * 5,
    charts: { day, dayStart: cur - 287 * SLOT, week, month, weekHours, playersPerDay: perDayRaw.map((r) => ({ day: r.day, n: Number(r.n) })) },
    server: {
      startedAt,
      upSince: startedAt,
      known: first,
      uptime: { h24: upFor(DAY), d7: upFor(7 * DAY), d30: upFor(30 * DAY) },
      daily,
      restarts30d: downs.filter((d) => d.end_at >= now - 30 * DAY).length,
      longestRun30d: longest,
      requests24h: hours.reduce((n, h) => n + h.requests, 0),
      build: getPublishedBuild() || null,
    },
  };
};

const changelogNumbers = async () => {
  try {
    const raw = JSON.parse(await readFile(path.join("public", "docs", "changelog.json"), "utf8"));
    const entries: { date: string; items?: unknown[] }[] = Array.isArray(raw?.entries) ? raw.entries : [];
    const cut = dayOf(nowSec() - 30 * DAY);
    const recent = entries.filter((e) => String(e.date) > cut);
    return {
      updateDays: entries.length,
      changes: entries.reduce((n, e) => n + (Array.isArray(e.items) ? e.items.length : 0), 0),
      updateDays30d: recent.length,
      changes30d: recent.reduce((n, e) => n + (Array.isArray(e.items) ? e.items.length : 0), 0),
      first: entries.length ? entries[entries.length - 1].date : null,
    };
  } catch {
    return null;
  }
};

const n = (v: unknown) => Number(v) || 0;
const one = async <T = any>(query: string, params: unknown[] = []): Promise<T | Record<string, never>> => (await sql<T>(query, params).catch((err) => {
  logger.warn(`Stats: a total not read: ${err}`);
  return [] as T[];
}))[0] ?? {};

/** Every 10 minutes: the totals from the whole database. */
const worldStats = async () => {
  const now = nowSec();
  const [acc, joined, alliances, attacks, uh, buildings, misc, feedback, perDayNew, perDayAttacks, changelog] = await Promise.all([
    one(`SELECT count(*) FILTER (WHERE NOT banned) AS players, count(*) FILTER (WHERE discord_verified) AS discord, count(*) FILTER (WHERE alliance_id IS NOT NULL AND NOT banned) AS in_alliance FROM bym."user"`),
    one(
      `SELECT min(createtime) FILTER (WHERE createtime > 0) AS first, count(*) FILTER (WHERE createtime >= ?) AS d1, count(*) FILTER (WHERE createtime >= ?) AS d7, count(*) FILTER (WHERE createtime >= ?) AS d30
       FROM bym.save WHERE type = 'main'`,
      [now - DAY, now - 7 * DAY, now - 30 * DAY],
    ),
    one(`SELECT count(*) AS alliances, COALESCE(max(c), 0) AS biggest FROM (SELECT a.id, (SELECT count(*) FROM bym."user" u WHERE u.alliance_id = a.id) AS c FROM bym.alliance a) t`),
    one(
      `SELECT count(*) AS total, count(*) FILTER (WHERE type = 'tribe') AS tribes, count(*) FILTER (WHERE type <> 'tribe') AS players,
              count(*) FILTER (WHERE attacktime >= now() - interval '1 day') AS d1, count(*) FILTER (WHERE attacktime >= now() - interval '7 days') AS d7,
              count(*) FILTER (WHERE attacktime >= now() - interval '30 days') AS d30, COALESCE(sum(destroyed), 0) AS destroyed, min(attacktime) AS first
       FROM bym.attack_logs`,
    ),
    sql<{ lvl: number; n: string | number }>(
      `SELECT COALESCE(NULLIF(v->>'l', '')::int, 1) AS lvl, count(*) AS n FROM bym.save s, jsonb_each(s.buildingdata) e(k, v)
       WHERE s.type = 'main' AND s.userid > 0 AND jsonb_typeof(v) = 'object' AND v->>'t' = '14' GROUP BY 1 ORDER BY 1`,
    ).catch(() => []),
    one(
      `SELECT count(*) AS total, count(*) FILTER (WHERE v->>'t' = '17') AS walls FROM bym.save s, jsonb_each(s.buildingdata) e(k, v)
       WHERE s.type IN ('main', 'outpost') AND s.userid > 0 AND jsonb_typeof(v) = 'object' AND v ? 't'`,
    ),
    one(
      `SELECT (SELECT count(*) FROM bym.save WHERE type = 'outpost' AND userid > 0) AS outposts,
              (SELECT count(*) FROM bym.replay) AS replays,
              (SELECT count(*) FROM bym.pet) AS pets,
              (SELECT count(*) FROM bym.casino_bet) AS bets,
              (SELECT count(*) FROM bym.casino_round WHERE status = 'settled') AS rounds,
              (SELECT COALESCE(sum(runs), 0) FROM bym.arcade_score) AS arcade,
              (SELECT count(*) FROM bym.message) AS mail`,
    ),
    one(
      `SELECT count(*) FILTER (WHERE kind = 'bug') AS bugs, count(*) FILTER (WHERE kind = 'bug' AND status = 'done') AS bugs_done,
              count(*) FILTER (WHERE kind = 'idea') AS ideas, count(*) FILTER (WHERE kind = 'idea' AND status = 'done') AS ideas_done
       FROM bym.player_feedback`,
    ),
    sql<{ day: string; n: string | number }>(
      `SELECT to_char(to_timestamp(createtime) AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*) AS n FROM bym.save
       WHERE type = 'main' AND createtime >= ? GROUP BY 1 ORDER BY 1`,
      [Math.floor(now / DAY) * DAY - 29 * DAY],
    ).catch(() => []),
    sql<{ day: string; n: string | number }>(
      `SELECT to_char(attacktime AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day, count(*) AS n FROM bym.attack_logs
       WHERE attacktime >= to_timestamp(?) GROUP BY 1 ORDER BY 1`,
      [Math.floor(now / DAY) * DAY - 29 * DAY],
    ).catch(() => []),
    changelogNumbers(),
  ]);
  const a = acc as any, j = joined as any, al = alliances as any, at = attacks as any, b = buildings as any, m = misc as any, f = feedback as any;
  return {
    players: n(a.players),
    discord: n(a.discord),
    inAlliance: n(a.in_alliance),
    openSince: n(j.first) || null,
    newPlayers: { d1: n(j.d1), d7: n(j.d7), d30: n(j.d30) },
    alliances: n(al.alliances),
    biggestAlliance: n(al.biggest),
    attacks: { total: n(at.total), tribes: n(at.tribes), players: n(at.players), d1: n(at.d1), d7: n(at.d7), d30: n(at.d30), destroyed: n(at.destroyed) },
    underHall: uh.map((r) => ({ level: n(r.lvl), n: n(r.n) })),
    buildings: n(b.total),
    walls: n(b.walls),
    outposts: n(m.outposts),
    replays: n(m.replays),
    pets: n(m.pets),
    bets: n(m.bets),
    pitRounds: n(m.rounds),
    arcadeRuns: n(m.arcade),
    mail: n(m.mail),
    feedback: { bugs: n(f.bugs), bugsDone: n(f.bugs_done), ideas: n(f.ideas), ideasDone: n(f.ideas_done) },
    newPerDay: perDayNew.map((r) => ({ day: r.day, n: n(r.n) })),
    attacksPerDay: perDayAttacks.map((r) => ({ day: r.day, n: n(r.n) })),
    changelog,
  };
};

const cache = { live: null as null | { at: number; v: Promise<unknown> }, world: null as null | { at: number; v: Promise<unknown> } };

const cached = (key: "live" | "world", ms: number, make: () => Promise<unknown>) => {
  const c = cache[key];
  if (c && Date.now() - c.at < ms) return c.v;
  const v = make();
  cache[key] = { at: Date.now(), v };
  // (a failure is not kept: the next asks again)
  v.catch(() => {
    if (cache[key]?.v === v) cache[key] = null;
  });
  return v;
};

/** Everything the page shows (counts only). */
export const publicStats = async () => {
  const [live, world] = await Promise.all([cached("live", 60_000, liveStats), cached("world", 600_000, worldStats)]);
  return { live, world };
};
