import { Migration } from "@mikro-orm/migrations";

/**
 * Inferno-only (19 December, admintester's #220): the Yard Planner's layouts for Map Room 3 places, 3 for each kind
 * (resource outpost, stronghold, defender) and level, a player's (controllers/yardplanner/plannerSave.ts). plannerSave
 * makes the table at first use too, for a server whose migrations are run by hand.
 */
export class Mr3Layouts extends Migration {
  async up(): Promise<void> {
    this.addSql(
      `CREATE TABLE IF NOT EXISTS bym.io_mr3_layouts (userid integer NOT NULL, kind integer NOT NULL, level integer NOT NULL, slots jsonb NOT NULL DEFAULT '[]'::jsonb, PRIMARY KEY (userid, kind, level));`,
    );
  }

  async down(): Promise<void> {
    this.addSql(`DROP TABLE IF EXISTS bym.io_mr3_layouts;`);
  }
}
