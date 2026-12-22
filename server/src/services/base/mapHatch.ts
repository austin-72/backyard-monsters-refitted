import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { getCurrentDateTime } from "../../utils/getCurrentDateTime.js";

/**
 * Inferno-only (21 December): monsters hatched while the map is open. The map runs the incubators of the player's own
 * yards on from their last save (the game's MapRoomCell.Tick), so what it sends back (a transfer between yards, an
 * attack's update) has fewer monsters queued and more housed than the server's record. Compared with the housed ones
 * alone, those looked like monsters from nowhere: every transfer from or to a yard that had hatched one since its save
 * was refused, and an attack's were cut off, hatched again later or lost.
 *
 * Here the queue the game sends is read against the server's: what left it was hatched. It counts only when it is the
 * stored queue run on: no kind with more queued than before, and no more hatched than the incubators can in the time
 * since the save. The Magma was paid when the monsters were queued.
 */

export type HatchQueue = { h: unknown[][]; hcc: [string, number][]; hstage: number[]; hcount: number; hid: unknown; saved: number };

const KIND = /^I?C\d+$/;
/** Seconds of grace for the game's clock and the request's way here. */
const SLACK = 5;

const record = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const whole = (v: unknown) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** A queue ([[kind, count], ...]) as it is kept, or null when it isn't one. */
const queueOf = (v: unknown): [string, number][] | null => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return null;
  const out: [string, number][] = [];
  for (const e of v) {
    if (!Array.isArray(e) || !KIND.test(String(e[0]))) return null;
    if (whole(e[1]) > 0) out.push([String(e[0]), whole(e[1])]);
  }
  return out;
};

/** The incubators and the Control Station's queue of a yard's monsters record, and what they hold by kind. */
const readQueue = (monsters: unknown): { h: unknown[][]; hcc: [string, number][]; counts: Record<string, number> } | null => {
  const m = record(monsters);
  if (!m || !Array.isArray(m.h)) return null;
  const counts: Record<string, number> = {};
  const add = (k: string, n: number) => (counts[k] = (counts[k] ?? 0) + n);
  const h: unknown[][] = [];
  for (const e of m.h) {
    if (!Array.isArray(e)) return null;
    const making = e[0] === undefined || e[0] === null ? "" : String(e[0]);
    if (making && !KIND.test(making)) return null;
    const own = queueOf(e[2]);
    if (!own) return null;
    if (making) add(making, 1);
    for (const [k, n] of own) add(k, n);
    h.push(own.length ? [making, whole(e[1]), own] : [making, whole(e[1])]);
  }
  const hcc = queueOf(m.hcc);
  if (!hcc) return null;
  for (const [k, n] of hcc) add(k, n);
  return { h, hcc, counts };
};

/**
 * What the map hatched since `stored` (a yard's monsters as the server has them), by kind, going by the queue the
 * game `sent`, and that queue to keep in its place. Null: the sent queue isn't the stored one run on (none sent, the
 * yard saved by another device since, a made-up one): nothing hatched, and the stored queue stays.
 */
export const hatchedOnMap = (stored: unknown, sent: unknown, now: number = getCurrentDateTime()): { hatched: Record<string, number>; queue: HatchQueue } | null => {
  const was = readQueue(stored);
  const is = readQueue(sent);
  if (!was || !is || was.h.length !== is.h.length) return null;
  const hatched: Record<string, number> = {};
  let total = 0;
  for (const k of new Set([...Object.keys(was.counts), ...Object.keys(is.counts)])) {
    const n = (was.counts[k] ?? 0) - (is.counts[k] ?? 0);
    if (n < 0) return null;
    if (n > 0) hatched[k] = n;
    total += n;
  }
  const s = record(stored)!;
  const g = record(sent)!;
  const each = Math.max(1, Number(infernoOnlyConfig.hatchSeconds) || 1);
  const elapsed = Math.max(0, now - (Number(s.saved) || 0)) + SLACK;
  if (total > was.h.length * Math.ceil((elapsed * Math.max(1, Number(s.overdrivepower) || 1)) / each)) return null;
  const stage = Array.isArray(g.hstage) ? g.hstage : [];
  return {
    hatched,
    queue: { h: is.h, hcc: is.hcc, hstage: is.h.map((e, i) => (e[0] ? Math.min(4, whole(stage[i])) || 1 : 0)), hcount: is.h.length, hid: s.hid, saved: Math.min(now, Math.max(Number(s.saved) || 0, Number(g.saved) || now)) },
  };
};

/** The stored record's own queue, for one that stays as it is. */
export const storedQueue = (stored: unknown): Record<string, unknown> => {
  const s = record(stored) ?? {};
  const out: Record<string, unknown> = {};
  for (const k of ["h", "hid", "hstage", "hcc", "hcount", "saved"]) if (k in s) out[k] = s[k];
  return out;
};
