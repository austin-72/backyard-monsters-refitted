import { postgres } from "../../server.js";

/** (21 December) The index of migration 20261221_CasinoLedgerIndex, also where the migrations are not run at start: production. */
export const ensureLedgerIndex = async (): Promise<void> => {
  await postgres.em.getConnection().execute(
    `CREATE INDEX IF NOT EXISTS casino_bet_ledger_idx ON bym.casino_bet (user_id, id) INCLUDE (game, status, stake, payout, settled_at)`,
  );
};
