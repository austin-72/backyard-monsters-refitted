import { postgres } from "../../server.js";

/**
 * (21 December) When the loop of a game with one shared round after another (Balthazar's Ascent, the Magma Derby) next
 * has anything to do. The loops opened a transaction, took their lock and locked the latest round 5 times and twice a
 * second, day and night, with nobody playing: some 30 statements a second, and a write to the database's log each time
 * (a row lock is one). A round only moves on at a time known beforehand (its start, its end), so nothing is asked until
 * then; once a second the latest round is read, without a lock, in case it was changed some other way.
 */
const LOOK_MS = 1000;

export interface RoundTimes {
  id: string | number;
  status: string;
  starts_at: Date | string;
  ends_at: Date | string | null;
}

const markOf = (r: RoundTimes) => `${r.id}|${r.status}|${new Date(r.starts_at).getTime()}|${r.ends_at == null ? "" : new Date(r.ends_at).getTime()}`;

export const roundClock = (game: string) => {
  let mark = "";
  let dueAt = 0;
  let looked = 0;
  return {
    /** Whether the loop's step has to run now. */
    due: async (): Promise<boolean> => {
      const now = Date.now();
      if (!mark || now >= dueAt) return true;
      // (`looked` ahead of now: the computer's clock was put back)
      if (now - looked < LOOK_MS && now >= looked) return false;
      looked = now;
      const rows = (await postgres.em.getConnection().execute(
        `SELECT id, status, starts_at, ends_at FROM bym.casino_round WHERE game = ? ORDER BY id DESC LIMIT 1`, [game], "all")) as RoundTimes[];
      return !rows[0] || markOf(rows[0]) !== mark;
    },
    /** What the step left: the latest round as it is now, with nothing to do before `at`; or null (step again at the next tick). */
    left: (r: RoundTimes | null, at = 0) => {
      mark = r ? markOf(r) : "";
      dueAt = at;
      looked = Date.now();
    },
  };
};
