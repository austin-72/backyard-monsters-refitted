/**
 * The database's structure for single player (schema.sql), taken from the server's own: tables only, never a row.
 *   npx tsx single/schema.ts            asks the Docker one (publish-web does, so it is always the server's own)
 *   npx tsx single/schema.ts <file>     from a pg_dump -s
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const raw = process.argv[2]
  ? readFileSync(process.argv[2], "utf8")
  : execSync("docker compose exec -T db pg_dump -U postgres -d bym -s -n bym --no-owner --no-privileges", { cwd: resolve(here, "../../server"), encoding: "utf8", maxBuffer: 64e6 });
const text = raw.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("--") && !l.startsWith("\\") && !/^SET (transaction_timeout|default_table_access_method)/.test(l)).join("\n") + "\n";
if (!/CREATE TABLE bym\.save /.test(text) || /^(COPY|INSERT) /m.test(text)) { console.error("that isn't the database's structure"); process.exit(1); }
writeFileSync(join(here, "schema.sql"), text);
console.log(`single/schema.sql: ${(text.match(/^CREATE TABLE/gm) ?? []).length} tables`);
