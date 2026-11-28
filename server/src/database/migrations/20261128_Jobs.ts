import { Migration } from "@mikro-orm/migrations";

/**
 * Inferno-only (28 November, 72's report #48 and suggestion #49): the Jobs window's queue and choices, kept with the
 * account for each of the player's yards (services/yard/jobs.ts; also made at start: ensureJobs).
 *
 *   userid, baseid  whose, and which yard
 *   data            { q the queue, w warts first, s sort, f buildings, k jobs }
 */
export class Jobs extends Migration {
  async up(): Promise<void> {
    this.addSql(`CREATE TABLE IF NOT EXISTS bym.io_jobs (
        userid INTEGER NOT NULL,
        baseid TEXT NOT NULL,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (userid, baseid)
      );`);
  }

  async down(): Promise<void> {
    this.addSql(`DROP TABLE IF EXISTS bym.io_jobs;`);
  }
}
