import { Migration } from "@mikro-orm/migrations";

/**
 * Inferno-only (15 December, the user's): Map Room 3 beside Map Room 1 and 2 (services/maproom/v3/ioMr3.ts). Its
 * bookmarks, kept apart from Map Room 2's (user.bookmarks, in the game's own form for Map Room 2). ensureMr3Columns
 * does the same at first use, for a server whose migrations are run by hand.
 */
export class Mr3 extends Migration {
  async up(): Promise<void> {
    this.addSql(`ALTER TABLE bym."user" ADD COLUMN IF NOT EXISTS io_mr3_bookmarks jsonb NULL;`);
  }

  async down(): Promise<void> {
    this.addSql(`ALTER TABLE bym."user" DROP COLUMN IF EXISTS io_mr3_bookmarks;`);
  }
}
