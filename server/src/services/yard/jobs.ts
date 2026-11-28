import { postgres } from "../../server.js";

/**
 * Inferno-only (28 November, 72's report #48: "signing out and in clears the job queue", and suggestion #49: "...
 * Make everything persist between logging out and in"): the Jobs window's queue and its choices, kept with the account
 * for each of the player's yards (the game kept them only in the browser, so another browser, a private window or the
 * game at another address had none). The game reads them when the yard opens (jobs/get) and sends them when they
 * change (jobs/set); its own copy in the browser stays as the fallback.
 *
 *   q  the queue: up to 200 (the user's choice, 28 November; it was 40) of { id building, kind "upgrade" | "fortify", lvl the level it leads to }, in order
 *   w  pick warts before the next job (0 / 1)
 *   s  the list's sort: 0 ready first, 1 quickest, 2 cheapest, 3 by building
 *   f  the list's buildings: 0 all, 1 defences, 2 resources, 3 the rest
 *   k  the list's jobs: 0 both, 1 upgrades, 2 calcifications
 */
export interface JobsData { q: { id: number; kind: string; lvl: number }[]; w: number; s: number; f: number; k: number }

const sql = (q: string, params: unknown[] = []) => postgres.em.getConnection().execute(q, params);

export const ensureJobs = async (): Promise<void> => {
  await sql(`CREATE TABLE IF NOT EXISTS bym.io_jobs (
      userid INTEGER NOT NULL, baseid TEXT NOT NULL, data JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      PRIMARY KEY (userid, baseid))`);
};

/** How many jobs a yard's queue holds (IoJobs.MAX the same). */
export const JOBS_MAX = 200;

const small = (x: unknown, n: number): number => (typeof x === "number" && Number.isInteger(x) && x >= 0 && x < n ? x : 0);

/** The game's data checked: what isn't right left out (null: not data at all). */
export const cleanJobs = (raw: unknown): JobsData | null => {
  let v: unknown = raw;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const q: JobsData["q"] = [];
  if (Array.isArray(o.q)) {
    for (const e of o.q.slice(0, JOBS_MAX)) {
      const x = e as Record<string, unknown>;
      const id = Number(x?.id), lvl = Number(x?.lvl);
      if ((x?.kind === "upgrade" || x?.kind === "fortify") && Number.isInteger(id) && id >= 0 && id < 1e7 && Number.isInteger(lvl) && lvl > 0 && lvl < 100) {
        q.push({ id, kind: x.kind, lvl });
      }
    }
  }
  return { q, w: o.w ? 1 : 0, s: small(o.s, 4), f: small(o.f, 4), k: small(o.k, 3) };
};

export class JobsError extends Error {}

/** Is it the player's own yard (their main yard or an outpost)? */
const owns = async (userid: number, baseid: string): Promise<boolean> => {
  if (!/^\d{1,20}$/.test(baseid)) return false;
  const rows = (await sql(`SELECT 1 FROM bym.save WHERE baseid = ? AND saveuserid = ? LIMIT 1`, [baseid, userid])) as unknown[];
  return rows.length > 0;
};

/** A yard's queue and choices, or null (none kept yet). */
export const readJobs = async (userid: number, baseid: string): Promise<JobsData | null> => {
  if (!(await owns(userid, baseid))) throw new JobsError("Not your yard.");
  const rows = (await sql(`SELECT data FROM bym.io_jobs WHERE userid = ? AND baseid = ?`, [userid, baseid])) as { data: unknown }[];
  return rows.length ? cleanJobs(rows[0].data) : null;
};

export const writeJobs = async (userid: number, baseid: string, raw: unknown): Promise<JobsData> => {
  const data = cleanJobs(raw);
  if (!data) throw new JobsError("That can't be kept.");
  if (!(await owns(userid, baseid))) throw new JobsError("Not your yard.");
  await sql(
    `INSERT INTO bym.io_jobs (userid, baseid, data, updated_at) VALUES (?, ?, CAST(? AS jsonb), now())
     ON CONFLICT (userid, baseid) DO UPDATE SET data = EXCLUDED.data, updated_at = now() RETURNING userid`,
    [userid, baseid, JSON.stringify(data)]
  );
  return data;
};
