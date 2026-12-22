import { postgres } from "../server.js";
import { logger } from "./logger.js";

/** One read: its SQL, its parameters, and whether it may fail by itself (a table an older install lacks: no rows then). */
export type Read = [query: string, params: unknown[], optional?: "optional"];

const run = <T>(query: string, params: unknown[]) => postgres.em.getConnection().execute<T[]>(query, params, "all");

/**
 * (22 December) Several small reads that don't depend on each other, as one statement: each statement costs the server's
 * one thread and the database more (about 0.3 ms on each side, and the way there and back) than a row or two read from an
 * index. The answer has each read's rows under its name, their values as JSON has them (a count is a number, a time
 * its text). Should the one statement fail, each is read by itself, so a read marked "optional" still fails alone.
 */
export const readTogether = async <K extends string>(reads: Record<K, Read>): Promise<Record<K, Record<string, any>[]>> => {
  const names = Object.keys(reads) as K[];
  try {
    const [row] = await run<Record<K, Record<string, any>[]>>(
      `SELECT ${names.map((k) => `(SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) FROM (${reads[k][0]}) x) AS "${k}"`).join(",\n")}`,
      names.flatMap((k) => reads[k][1])
    );
    return row;
  } catch (err) {
    logger.warn(`Reads not made together (${names.join(", ")}): ${err}`);
  }
  const out = {} as Record<K, Record<string, any>[]>;
  for (const k of names) {
    const [query, params, optional] = reads[k];
    const rows = run<Record<string, any>>(query, params);
    out[k] = optional ? await rows.catch(() => []) : await rows;
  }
  return out;
};
