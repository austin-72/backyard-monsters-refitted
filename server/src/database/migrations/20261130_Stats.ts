import { Migration } from "@mikro-orm/migrations";

/**
 * Inferno-only (30 November, the user's: the public /stats page; services/stats/serverStats.ts, also made at start:
 * ensureStats).
 *
 *   stats_sample    every 5 minutes the server runs: the players online then (at, the 5 minutes' start, epoch second)
 *   stats_active    each UTC day's players (who: "u<userid>", or "x<n>" for one the logs could not name)
 *   stats_downtime  when the server was off (start_at, end_at, epoch seconds)
 *   source          "live" (kept by the server) or "logs" (made from its request logs, scripts/statsFromLogs.ts)
 */
export class Stats extends Migration {
  async up(): Promise<void> {
    this.addSql(`CREATE TABLE IF NOT EXISTS bym.stats_sample (at INTEGER PRIMARY KEY, online INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'live');`);
    this.addSql(`CREATE TABLE IF NOT EXISTS bym.stats_active (day DATE NOT NULL, who TEXT NOT NULL, PRIMARY KEY (day, who));`);
    this.addSql(`CREATE TABLE IF NOT EXISTS bym.stats_downtime (start_at INTEGER PRIMARY KEY, end_at INTEGER NOT NULL, source TEXT NOT NULL DEFAULT 'live');`);
  }

  async down(): Promise<void> {
    this.addSql(`DROP TABLE IF EXISTS bym.stats_sample;`);
    this.addSql(`DROP TABLE IF EXISTS bym.stats_active;`);
    this.addSql(`DROP TABLE IF EXISTS bym.stats_downtime;`);
  }
}
