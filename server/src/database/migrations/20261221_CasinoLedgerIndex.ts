import { Migration } from "@mikro-orm/migrations";

/**
 * Inferno-only (21 December): the Brimstone Pit's bets by player with the few columns their sums need, so the
 * leaderboards (every player's, every 5 minutes) and the quest book (one player's, at every save) read this small index
 * instead of the whole table, outcomes and all. services/casino/ledgerIndex.ts makes it at start too, for a server whose
 * migrations are run by hand.
 */
export class CasinoLedgerIndex extends Migration {
  async up(): Promise<void> {
    this.addSql(
      `CREATE INDEX IF NOT EXISTS casino_bet_ledger_idx ON bym.casino_bet (user_id, id) INCLUDE (game, status, stake, payout, settled_at);`,
    );
  }

  async down(): Promise<void> {
    this.addSql(`DROP INDEX IF EXISTS bym.casino_bet_ledger_idx;`);
  }
}
