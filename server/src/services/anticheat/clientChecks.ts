import { SITE_ORIGINS } from "../../middleware/corsCacheControlSetup.js";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { readdirSync, readFileSync, statSync } from "fs";
import path from "path";
import type { Context } from "koa";

import { redis } from "../../server.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import type { User } from "../../database/models/user.model.js";
import { isStaff } from "../admin/admin.js";
import { getPublishedBuild } from "../clientBuild.js";
import { agentOf } from "../user/savedLogins.js";
import { logger } from "../../utils/logger.js";
import { anticheatOn, checked, flagCheat, type CheatRuleId } from "./cheatReports.js";

/**
 * Inferno-only (3 December, the user's: "How can we detect and log when a user joins with a different client (I don't
 * want to block it, just log to review and maybe ban)" ... "log it all into the admin panel in the same tab for cheat
 * detections").
 *
 * At each game sign-in (controllers/auth/login.ts) the request is compared with what this server's own browser game
 * sends. Anything else is written to the cheat detector's reports (cheatReports.ts, the admin panel's Reports tab)
 * under the "client" rules. Unlike the other rules these are signs, not proof (a request can be made to look like
 * anything, either way): nothing is refused, nobody is signed out, an admin looks and decides. Admins and support
 * staff, and players in admin test mode, are never checked (their games are test builds).
 *
 *  - client_not_ours: no sign of the browser game at all (it always sends `iodevice` and, from this update,
 *    `iobuild`): the original Backyard Monsters Refitted launcher, or a client of its own.
 *  - client_unknown_build: a build stamp this server never published: a copy built from the source (GitHub), or one
 *    changed by hand. Only builds it can judge: newer than the published one, or between the first build it
 *    remembers and the published one without being one of them (an older one is refused at /init anyway).
 *  - client_bad_signature: the build's secret is missing or wrong. Every release build carries a secret of its own
 *    (client-web/tools/build.ts writes it into the bundle and into server/client-keys/<build>.key, which never goes
 *    to GitHub). At /init the server gives the game a one-time code; at sign-in the game sends
 *    HMAC-SHA256(secret, "<code>:<build>"). A copy built from GitHub, a script or a bot doesn't have the secret. (A
 *    determined person can dig it out of the published bundle; it changes with every release.)
 *  - client_not_browser: the request isn't from a browser: a user agent that is a tool (curl, Python, Go, ...), a
 *    desktop app wrapper (Electron), none at all, or a modern browser's user agent without the Sec-Fetch headers
 *    that browser always adds to the game's requests (and no page can remove).
 *  - client_foreign_origin: the game's request came from a page on another site (or a page saved to disk).
 */

const KEY_DIR = path.resolve("client-keys");
const NONCE_TTL_S = 7 * 86_400;
const nonceKey = (n: string) => `client:nonce:${n}`;
/** Every build this server has published since this check began (the oldest is where it can start judging). */
const BUILDS_KEY = "client:builds";

/** A one-time code for /init: the game signs it at sign-in. "" when Redis can't keep it (the check then skips it). */
export const newClientNonce = async (): Promise<string> => {
  if (!anticheatOn()) return "";
  const n = randomBytes(16).toString("hex");
  try {
    await redis.set(nonceKey(n), "1", "EX", String(NONCE_TTL_S));
    return n;
  } catch {
    return "";
  }
};

const keyCache = new Map<number, { mtime: number; key: string }>();
/** A release build's secret (server/client-keys/<build>.key), "" when this server has none for it. */
export const clientKeyFor = (build: number): string => {
  if (!build) return "";
  const file = path.join(KEY_DIR, `${build}.key`);
  try {
    const mtime = statSync(file).mtimeMs;
    const cached = keyCache.get(build);
    if (cached?.mtime === mtime) return cached.key;
    const key = readFileSync(file, "utf8").trim();
    keyCache.set(build, { mtime, key: /^[0-9a-f]{32,128}$/.test(key) ? key : "" });
    return keyCache.get(build)!.key;
  } catch {
    keyCache.delete(build);
    return "";
  }
};

export const clientSignature = (key: string, nonce: string, build: number) =>
  createHmac("sha256", Buffer.from(key, "hex")).update(`${nonce}:${build}`).digest("hex");

/** The builds this server knows it published: the ones remembered, the published one, and every one with a secret. */
const knownBuilds = async (published: number): Promise<number[]> => {
  let list: number[] = [];
  try {
    if (published) await redis.send("SADD", [BUILDS_KEY, String(published)]);
    list = ((await redis.send("SMEMBERS", [BUILDS_KEY])) as string[] ?? []).map(Number).filter((n) => n > 0);
  } catch {
    if (published) list = [published];
  }
  try {
    for (const f of readdirSync(KEY_DIR)) {
      const m = /^(\d{8,14})\.key$/.exec(f);
      if (m) list.push(Number(m[1]));
    }
  } catch {
    // (no folder: no release built here yet)
  }
  return [...new Set(list)].sort((a, b) => a - b);
};

const TOOL_AGENT = /\b(curl|wget|python|httpie|okhttp|go-http-client|java\/|node-fetch|undici|axios|postman|insomnia|libwww|aiohttp|httpx|bun\/|deno\/|powershell|winhttp|scrapy|headlesschrome|phantomjs)/i;

/** Why the request isn't a browser's, or null. */
export const notBrowserWhy = (ua: string, headers: Record<string, string | string[] | undefined>): string | null => {
  if (!ua) return "no user agent";
  const tool = TOOL_AGENT.exec(ua);
  if (tool) return `a tool's user agent (${tool[1]})`;
  if (/\bElectron\//.test(ua)) return "a desktop app (Electron), not a browser";
  if (!/^Mozilla\/\d/.test(ua)) return "not a browser's user agent";
  // Browsers that always add Sec-Fetch-* to a page's requests (Chrome, Edge and Opera since 2020, Firefox since 2021,
  // Safari since 17): one that claims to be one of them without them isn't. iPhone and iPad browsers are all Safari
  // underneath (CriOS, FxiOS, EdgiOS): judged by their Safari version only.
  const hasSecFetch = Boolean(headers["sec-fetch-mode"] || headers["sec-fetch-site"]);
  if (!hasSecFetch) {
    const ios = /\b(iPhone|iPad|iPod)\b/.test(ua);
    const chrome = !ios && /\bChrome\/(\d+)/.exec(ua);
    const firefox = !ios && /\bFirefox\/(\d+)/.exec(ua);
    const safari = /\bVersion\/(\d+)[.\d]* (Mobile\/\S+ )?Safari\//.exec(ua);
    if (chrome && Number(chrome[1]) >= 90) return `says Chrome ${chrome[1]} but has no Sec-Fetch headers`;
    if (firefox && Number(firefox[1]) >= 95) return `says Firefox ${firefox[1]} but has no Sec-Fetch headers`;
    if (safari && Number(safari[1]) >= 17) return `says Safari ${safari[1]} but has no Sec-Fetch headers`;
  }
  return null;
};

const hostOf = (url: string | undefined): string => {
  if (!url) return "";
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
};

/** Why the request came from another site's page, or null. */
export const foreignOriginWhy = (ctx: Context): string | null => {
  const origin = ctx.get("origin");
  const site = ctx.get("sec-fetch-site");
  const own = new Set(
    [ctx.hostname, String(ctx.get("x-forwarded-host") || "").split(":")[0], hostOf(process.env.BASE_URL), hostOf(infernoOnlyConfig.seo?.siteUrl), hostOf(infernoOnlyConfig.referral?.inviteUrl), ...[...SITE_ORIGINS].map(hostOf)]
      .map((h) => String(h || "").toLowerCase())
      .filter(Boolean),
  );
  if (origin === "null") return "a page with no site (opened from a file on disk, or a sandboxed frame)";
  if (origin) {
    const h = hostOf(origin);
    if (h && !own.has(h)) return `a page on ${h}`;
  }
  if (site === "cross-site") return `a page on another site (${hostOf(ctx.get("referer")) || "the browser says cross-site"})`;
  return null;
};

/**
 * The sign-in's checks (never throws, never refuses anything). `body` is the sign-in request's own fields.
 */
export const noteClient = async (ctx: Context, user: User, body: Record<string, unknown>): Promise<void> => {
  try {
    if (!anticheatOn() || infernoOnlyConfig.anticheat?.clientChecks === false) return;
    if (isStaff(user) || !(await checked(user))) return;
    const who = { userid: user.userid, username: user.username };
    const ua = String(ctx.get("user-agent") || "");
    const named = agentOf(ua);
    const base = { ...(named !== "a browser" ? { browser: named } : {}), userAgent: ua.slice(0, 200) || "(none)", ip: ctx.ip };
    const flag = (rule: CheatRuleId, evidence: Record<string, unknown>) => flagCheat(who, rule, { ...evidence, ...base });

    const ourGame = String(body.iodevice ?? "") === "1";
    const build = Number(body.iobuild ?? 0) || 0;
    const published = getPublishedBuild();

    if (!ourGame && !build) {
      await flag("client_not_ours", { why: "no sign of this server's browser game (it always sends iodevice)", version: String(body.version ?? "").slice(0, 40) || "(none)" });
    }

    if (build && published) {
      const known = await knownBuilds(published);
      const oldest = known[0] ?? published;
      const judged = build > published || (build >= oldest && build < published);
      if (judged && !known.includes(build)) {
        await flag("client_unknown_build", { build, published, why: build > published ? "newer than any build this server published" : "between two published builds, and not one of them" });
      }
    }

    if (build) {
      const key = clientKeyFor(build);
      if (key) {
        const nonce = String(body.iononce ?? "");
        const sig = String(body.iosig ?? "").toLowerCase();
        let why = "";
        // (3 December, evening: a sign-in without /init's code, the game having signed in before /init answered, is
        // checked over no code: the signature still needs the secret. Every player of the first build came without
        // one, and was reported.)
        if (!sig) why = "no signature";
        else if (nonce && !/^[0-9a-f]{32}$/.test(nonce)) why = "a one-time code this server can't have given";
        else if (nonce && !(await redis.get(nonceKey(nonce)).catch(() => "1"))) why = "a one-time code this server never gave (or over 7 days old)";
        else {
          const want = Buffer.from(clientSignature(key, nonce, build), "hex");
          const got = /^[0-9a-f]{64}$/.test(sig) ? Buffer.from(sig, "hex") : Buffer.alloc(0);
          if (got.length !== want.length || !timingSafeEqual(got, want)) why = "the signature doesn't match the build's secret";
        }
        if (why) await flag("client_bad_signature", { build, why });
      }
    }

    const notBrowser = notBrowserWhy(ua, ctx.headers);
    if (notBrowser) await flag("client_not_browser", { why: notBrowser });

    const foreign = foreignOriginWhy(ctx);
    if (foreign) await flag("client_foreign_origin", { why: foreign, origin: ctx.get("origin") || "(none)", referer: String(ctx.get("referer") || "(none)").slice(0, 200) });
  } catch (e) {
    logger.warn(`Client checks for #${user?.userid}: ${e}`);
  }
};
