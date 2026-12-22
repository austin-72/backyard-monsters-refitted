import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { postgres } from "../../server.js";
import { logger } from "../../utils/logger.js";

/**
 * Old data let go of (Inferno-only, 21 December, the user's: "May I delete old data, like casino rounds nobody bet on
 * and pictures from closed reports?" "yes"). Only these two, every six hours:
 *  - the Brimstone Pit's settled Ascent and Derby rounds (casino_round; one every half minute, day and night) that nobody
 *    bet on, once a week old. Rounds with a bet stay (their players' history, and a quest reads them), and so do each
 *    game's last KEEP_ROUNDS. Dice rounds only come when someone sits down: left alone.
 *  - the pictures (shot, picture) of bug reports and suggestions done or declined two weeks ago. The reports themselves,
 *    their texts and replies stay.
 * A few at a time with a pause between, so nothing waits for it.
 */
const EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_MS = Number(process.env.RETENTION_FIRST_MS) || 5 * 60 * 1000;
const PAUSE_MS = 500;
const ROUNDS_AT_ONCE = 2000;
const ROUND_DAYS = 7;
const KEEP_ROUNDS = 1000;
const PICTURE_DAYS = 14;

const run = async (query: string, params: unknown[] = []): Promise<{ id: string | number }[]> =>
  (await postgres.em.fork().getConnection().execute(query, params, "all")) as { id: string | number }[];

/** Deletes old rounds nobody bet on; how many went. */
export const clearEmptyRounds = async (): Promise<number> => {
  let gone = 0;
  for (const game of ["ascent", "derby"]) {
    const last = Number((await run(`SELECT id FROM bym.casino_round WHERE game = ? ORDER BY id DESC OFFSET ? LIMIT 1`, [game, KEEP_ROUNDS]))[0]?.id ?? 0);
    let after = 0;
    while (last) {
      // (by id, onward from the last looked at: rounds with bets are passed once, not looked at again each time)
      const seen = await run(`SELECT id FROM bym.casino_round WHERE game = ? AND id > ? AND id < ? ORDER BY id LIMIT ?`, [game, after, last, ROUNDS_AT_ONCE]);
      if (!seen.length) break;
      const upTo = Number(seen[seen.length - 1].id);
      const went = await run(
        `DELETE FROM bym.casino_round r WHERE r.game = ? AND r.id > ? AND r.id <= ? AND r.status = 'settled'
           AND r.starts_at < now() - make_interval(days => ?)
           AND NOT EXISTS (SELECT 1 FROM bym.casino_bet b WHERE b.round_id = r.id) RETURNING r.id`,
        [game, after, upTo, ROUND_DAYS],
      );
      gone += went.length;
      after = upTo;
      // (the newest of these is too young already, and so is all after it)
      if (!(await run(`SELECT 1 AS id WHERE EXISTS (SELECT 1 FROM bym.casino_round WHERE game = ? AND id > ? AND id < ? AND starts_at < now() - make_interval(days => ?))`, [game, after, last, ROUND_DAYS])).length) break;
      await new Promise((done) => setTimeout(done, PAUSE_MS));
    }
  }
  return gone;
};

/** Takes the pictures off reports closed long enough ago; how many reports. */
export const clearClosedPictures = async (): Promise<number> =>
  (
    await run(
      `UPDATE bym.player_feedback SET shot = NULL, picture = NULL
        WHERE status IN ('done', 'declined') AND updated_at < now() - make_interval(days => ?) AND (shot IS NOT NULL OR picture IS NOT NULL) RETURNING id`,
      [PICTURE_DAYS],
    )
  ).length;

let running = false;

export const retentionTick = async (): Promise<void> => {
  if (running) return;
  running = true;
  try {
    const rounds = await clearEmptyRounds();
    const pictures = await clearClosedPictures();
    if (rounds || pictures) logger.info(`Old data: ${rounds} casino rounds without bets and the pictures of ${pictures} closed reports let go`);
  } catch (err) {
    logger.error(`Old data: ${err}`);
  } finally {
    running = false;
  }
};

export const startRetention = (): void => {
  if (!infernoOnlyConfig.enabled) return;
  setTimeout(() => {
    void retentionTick();
    setInterval(() => void retentionTick(), EVERY_MS);
  }, FIRST_MS);
};
