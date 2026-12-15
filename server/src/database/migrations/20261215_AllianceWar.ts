import { Migration } from "@mikro-orm/migrations";

/**
 * Inferno-only (15 December, the user's): Blood Oath and Intel Network (services/alliance/war.ts). The two power-ups'
 * names in the power-ups' check, the alliance a run (or a planned start) is aimed at, the wars, their attacks and the
 * winners' chests. services/alliance/war.ts (ensureWarTables) does the same at start, for a server whose migrations are
 * run by hand.
 */
export class AllianceWar extends Migration {
  async up(): Promise<void> {
    this.addSql(`ALTER TABLE bym.alliance_powerup DROP CONSTRAINT IF EXISTS alliance_powerup_type_check;`);
    this.addSql(`ALTER TABLE bym.alliance_powerup ADD CONSTRAINT alliance_powerup_type_check
      CHECK (powerup IN ('ap_armament', 'ap_conquest', 'ap_declarewar', 'ap_harvestmoon', 'ap_buildersguild', 'ap_bloodoath', 'ap_intelnetwork'));`);
    this.addSql(`ALTER TABLE bym.alliance_powerup ADD COLUMN IF NOT EXISTS target integer NULL;`);
    this.addSql(`ALTER TABLE bym.alliance_powerup ADD COLUMN IF NOT EXISTS plan_target integer NULL;`);
    this.addSql(`CREATE TABLE IF NOT EXISTS bym.alliance_war (
      id serial PRIMARY KEY,
      a_id integer NOT NULL,
      b_id integer NOT NULL,
      a_name varchar(64) NOT NULL DEFAULT '',
      b_name varchar(64) NOT NULL DEFAULT '',
      a_crest varchar(32) NULL,
      b_crest varchar(32) NULL,
      a_image integer NOT NULL DEFAULT 1,
      b_image integer NOT NULL DEFAULT 1,
      tier smallint NOT NULL DEFAULT 1,
      started_at integer NOT NULL,
      ends_at integer NOT NULL,
      ended_at integer NULL,
      a_score integer NOT NULL DEFAULT 0,
      b_score integer NOT NULL DEFAULT 0,
      status varchar(12) NOT NULL DEFAULT 'running',
      a_members jsonb NOT NULL DEFAULT '[]'::jsonb,
      b_members jsonb NOT NULL DEFAULT '[]'::jsonb,
      a_stance smallint NOT NULL DEFAULT 0,
      b_stance smallint NOT NULL DEFAULT 0,
      started_by integer NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );`);
    this.addSql(`CREATE INDEX IF NOT EXISTS alliance_war_status_idx ON bym.alliance_war (status);`);
    this.addSql(`CREATE INDEX IF NOT EXISTS alliance_war_a_idx ON bym.alliance_war (a_id);`);
    this.addSql(`CREATE INDEX IF NOT EXISTS alliance_war_b_idx ON bym.alliance_war (b_id);`);
    this.addSql(`CREATE TABLE IF NOT EXISTS bym.alliance_war_attack (
      id serial PRIMARY KEY,
      war_id integer NOT NULL REFERENCES bym.alliance_war (id) ON DELETE CASCADE,
      side char(1) NOT NULL,
      attacker_userid integer NOT NULL,
      attacker_name varchar(255) NOT NULL DEFAULT '',
      defender_userid integer NOT NULL,
      defender_name varchar(255) NOT NULL DEFAULT '',
      yard_type varchar(12) NOT NULL DEFAULT 'main',
      damage smallint NOT NULL DEFAULT 0,
      points smallint NOT NULL DEFAULT 0,
      attack_log_id integer NULL UNIQUE,
      at timestamptz NOT NULL DEFAULT now()
    );`);
    this.addSql(`CREATE INDEX IF NOT EXISTS alliance_war_attack_war_idx ON bym.alliance_war_attack (war_id, id);`);
    this.addSql(`CREATE TABLE IF NOT EXISTS bym.alliance_war_prize (
      id serial PRIMARY KEY,
      war_id integer NOT NULL REFERENCES bym.alliance_war (id) ON DELETE CASCADE,
      userid integer NOT NULL,
      share real NOT NULL DEFAULT 0,
      amounts jsonb NOT NULL DEFAULT '{}'::jsonb,
      left_over jsonb NOT NULL DEFAULT '{}'::jsonb,
      message_id varchar(40) NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      collected_at timestamptz NULL,
      UNIQUE (war_id, userid)
    );`);
    this.addSql(`CREATE INDEX IF NOT EXISTS alliance_war_prize_user_idx ON bym.alliance_war_prize (userid);`);
  }

  async down(): Promise<void> {
    this.addSql(`DROP TABLE IF EXISTS bym.alliance_war_prize;`);
    this.addSql(`DROP TABLE IF EXISTS bym.alliance_war_attack;`);
    this.addSql(`DROP TABLE IF EXISTS bym.alliance_war;`);
    this.addSql(`ALTER TABLE bym.alliance_powerup DROP COLUMN IF EXISTS plan_target;`);
    this.addSql(`ALTER TABLE bym.alliance_powerup DROP COLUMN IF EXISTS target;`);
  }
}
