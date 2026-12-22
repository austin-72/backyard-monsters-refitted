import { createHash } from "crypto";
import { readdirSync, readFileSync, statSync } from "fs";
import { readdir, readFile, stat } from "fs/promises";
import path from "path";

import { logger } from "../utils/logger.js";
import { packText, type PackedText } from "../utils/packedReply.js";

/**
 * Inferno-only (23 October, the user's: "something is still wrong with some assets ... Cloudflare caches the assets
 * too. Force reloading doesn't appear to help"): every picture's own version, from its content.
 *
 * The game asked for its pictures with one version for them all, ?v=<InfernoOnlyConfig.assetVersion>, kept by browsers
 * and the CDN for a year (middleware/corsCacheControlSetup.ts). Nobody raised it when pictures were replaced (the
 * store's and the power-ups' new art, the Champion Statue's 48-frame strip), so the old ones stayed: in the browser and
 * at Cloudflare, which a reload doesn't reach.
 *
 * Now the server reads public/assets itself: each file's hash (the first 10 hex of its SHA-1), and a version of the
 * whole (the hash of all of them). The game asks for a picture with its own hash (/assetmap: the list) or, before the
 * list has come, the whole's version (the io_assetmap flag), so a replaced file is a new address at once, by itself,
 * with nothing to remember; a file that didn't change keeps its address and stays cached.
 *
 * The folder is looked at again every RESCAN_MS, in the background: a file whose size and time are the same keeps its
 * hash (not read again), so a delta's pictures count without a restart.
 */

const ROOT = path.resolve("public/assets");
const RESCAN_MS = 60_000;
/** Compressed copies the server keeps beside text files, and the list itself: not pictures. */
const SKIP = /\.(br|gz)$/;

interface Entry {
  size: number;
  mtime: number;
  hash: string;
}

let files = new Map<string, Entry>();
let version = "";
let packed: PackedText = packText("{}");
let scannedAt = 0;

const walk = (dir: string, rel: string, out: string[]) => {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(dir, e.name), r, out);
    else if (e.isFile() && !SKIP.test(e.name)) out.push(r);
  }
};

/** A round of the folder's files found: the whole's version and list made from it. */
const adopt = (next: Map<string, Entry>, hashed: number, started: number) => {
  const whole = createHash("sha1");
  const list: Record<string, string> = {};
  for (const [rel, e] of next) {
    whole.update(`${rel}:${e.hash}\n`);
    list[rel] = e.hash;
  }
  const changed = hashed > 0 || next.size !== files.size;
  files = next;
  scannedAt = Date.now();
  if (!changed && version) return;
  version = whole.digest("hex").slice(0, 10);
  packed = packText(JSON.stringify({ error: 0, v: version, files: list }));
  logger.info(`Pictures: ${files.size} files, version ${version} (${hashed} hashed in ${Date.now() - started} ms).`);
};

/** The folder read (again): new and changed files hashed, gone ones dropped; the whole's version and list made. */
export const scanAssets = (): void => {
  const started = Date.now();
  const names: string[] = [];
  walk(ROOT, "", names);
  names.sort();
  const next = new Map<string, Entry>();
  let hashed = 0;
  for (const rel of names) {
    try {
      const info = statSync(path.join(ROOT, rel));
      const old = files.get(rel);
      if (old && old.size === info.size && old.mtime === info.mtimeMs) {
        next.set(rel, old);
        continue;
      }
      const hash = createHash("sha1").update(readFileSync(path.join(ROOT, rel))).digest("hex").slice(0, 10);
      next.set(rel, { size: info.size, mtime: info.mtimeMs, hash });
      hashed++;
    } catch {
      // (gone while read: left out)
    }
  }
  adopt(next, hashed, started);
};

/** The files looked at together in one go, in the background. */
const AT_ONCE = 32;

/**
 * (22 December) The same without holding up the server's one thread: a look at some 3,600 files took it 30 to 50 ms, in
 * the middle of whatever player's request came first each minute; and at the start it goes on while the database's
 * tables are made ready.
 */
export const scanAssetsQuietly = async (): Promise<void> => {
  const started = Date.now();
  const names: string[] = [];
  const dirs = [""];
  for (let dir = dirs.shift(); dir !== undefined; dir = dirs.shift()) {
    for (const e of await readdir(path.join(ROOT, dir), { withFileTypes: true }).catch(() => [])) {
      const r = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) dirs.push(r);
      else if (e.isFile() && !SKIP.test(e.name)) names.push(r);
    }
  }
  names.sort();
  const next = new Map<string, Entry>();
  let hashed = 0;
  for (let i = 0; i < names.length; i += AT_ONCE) {
    const some = names.slice(i, i + AT_ONCE);
    const found = await Promise.all(
      some.map(async (rel): Promise<Entry | null> => {
        try {
          const info = await stat(path.join(ROOT, rel));
          const old = files.get(rel);
          if (old && old.size === info.size && old.mtime === info.mtimeMs) return old;
          const hash = createHash("sha1").update(await readFile(path.join(ROOT, rel))).digest("hex").slice(0, 10);
          hashed++;
          return { size: info.size, mtime: info.mtimeMs, hash };
        } catch {
          return null; // (gone while read: left out)
        }
      }),
    );
    // (in the names' order, which the whole's version is made in)
    some.forEach((rel, k) => found[k] && next.set(rel, found[k]));
  }
  adopt(next, hashed, started);
};

let scanning = false;
let clock: ReturnType<typeof setInterval> | undefined;

/** Looked at again every RESCAN_MS from now on (so a list asked for is never older than that, as before). */
const keepFresh = () => {
  if (clock) return;
  clock = setInterval(() => {
    if (scanning) return;
    scanning = true;
    void scanAssetsQuietly()
      .catch((err) => logger.warn(`Pictures: not looked at again: ${err}`))
      .finally(() => (scanning = false));
  }, RESCAN_MS);
  clock.unref?.();
};

/** At the server's start: the list ready before the first player (server.ts waits for it). */
export const startAssets = async (): Promise<void> => {
  await scanAssetsQuietly();
  keepFresh();
};

const fresh = () => {
  if (!scannedAt) scanAssets();
  keepFresh();
};

/** A file's hash ("shop/drone.png"), or null. */
export const assetHash = (rel: string): string | null => {
  fresh();
  return files.get(rel)?.hash ?? null;
};

/** The version of them all. */
export const assetMapVersion = (): string => {
  fresh();
  return version;
};

/** The list the game reads: { v, files: { "shop/drone.png": "1a2b3c4d5e", ... } }, ready to send. */
export const assetMapPacked = (): PackedText => {
  fresh();
  return packed;
};
