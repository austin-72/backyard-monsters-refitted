/**
 * What server/src/server.ts is to the real server, for one player in a browser: build.ts puts this in its place, and
 * every part of the server that asks for `../server.js` gets the database, Redis and app made here.
 */
import { MikroORM, RequestContext } from "@mikro-orm/core";
import type { EntityManager, PostgreSqlDriver } from "@mikro-orm/postgresql";
import type { PGlite } from "@electric-sql/pglite";
import Koa from "koa";
import qs from "qs";
import { EventEmitter } from "events";
import { Buffer } from "buffer";
import { RedisClient } from "./shims/redis";
import { useDatabase } from "./shims/pg";
import { logger } from "./shims/logger";
import ormConfig from "../../server/src/mikro-orm.config.js";
import router from "../../server/src/app.routes.js";
import { ErrorInterceptor } from "../../server/src/middleware/clientSafeError.js";
import { loadDesigns } from "../../server/src/services/admin/designStore.js";
import { startAssets } from "../../server/src/services/assetMap.js";
import { infernoOnlyConfig } from "../../server/src/config/InfernoOnlyConfig.js";
import { startMr3Wild } from "../../server/src/services/maproom/v3/mr3Wild.js";
import { startRepairSweep } from "../../server/src/services/maproom/v3/mr3Repair.js";
import { prepareGeneratedCells } from "../../server/src/services/maproom/v3/generateCells.js";
import { startPowerupWatch } from "../../server/src/services/alliance/powerupWatch.js";
import { startSnapshotClock } from "../../server/src/services/maproom/v2/bulk/worldSnapshot.js";
import { startLeaderboards } from "../../server/src/services/leaderboards/gameLeaderboards.js";
import { startCasinoJobs } from "../../server/src/services/casino/bonePileSessions.js";
import { startCardGameJobs } from "../../server/src/services/casino/cardSessions.js";
import { startAscent } from "../../server/src/services/casino/ascentRounds.js";
import { startDerby } from "../../server/src/services/casino/derbyRounds.js";
import { startDice } from "../../server/src/services/casino/diceRounds.js";
import { startTribeReset } from "../../server/src/services/maproom/v2/tribeReset.js";
import { startWartBloom } from "../../server/src/services/events/wartBloom.js";
import { startReplayCleanup } from "../../server/src/services/replays/replays.js";
import "../../server/src/services/maproom/v3/mr3StrongholdSync.js";

export const app = new Koa();
export const PORT = 0;
export const BASE_URL = process.env.BASE_URL;
export const postgres = {} as { orm: MikroORM<PostgreSqlDriver>; em: EntityManager<PostgreSqlDriver> };
export const redis = new RedisClient() as any;

app.silent = true;
app.on("error", (e: any) => { if (!(e?.status === 404 || e?.expose)) logger.error(`Request failed: ${e?.stack ?? e}`); });
app.use((_, next) => RequestContext.create(postgres.orm.em, next));
app.use(async (ctx, next) => {
  const raw = (ctx.req as any).ioBody as string;
  const type = ctx.get("Content-Type");
  try { ctx.request.body = raw ? (/json/.test(type) ? JSON.parse(raw) : qs.parse(raw, { arrayLimit: 1000, parameterLimit: 100000, depth: 20 })) : {}; } catch { ctx.request.body = {}; }
  (ctx.request as any).rawBody = raw;
  await next();
});
app.use(ErrorInterceptor);
app.use(router.routes());

let handler: ((req: any, res: any) => Promise<void>) | null = null;

export interface Ask { method: string; url: string; headers: Record<string, string>; body: string }
export interface Reply { status: number; headers: Record<string, string>; body: Uint8Array | string }

class Res extends EventEmitter {
  statusCode = 404; statusMessage = ""; headersSent = false; finished = false; writableEnded = false; writable = true;
  headers: Record<string, any> = {}; parts: any[] = [];
  socket = { writable: true, on() {}, removeListener() {} };
  setHeader(k: string, v: any) { this.headers[k.toLowerCase()] = v; return this; }
  getHeader(k: string) { return this.headers[k.toLowerCase()]; }
  getHeaders() { return this.headers; }
  getHeaderNames() { return Object.keys(this.headers); }
  hasHeader(k: string) { return k.toLowerCase() in this.headers; }
  removeHeader(k: string) { delete this.headers[k.toLowerCase()]; }
  flushHeaders() {}
  write(b: any) { this.parts.push(b); return true; }
  end(b?: any) { if (b != null) this.parts.push(b); this.headersSent = this.finished = this.writableEnded = true; this.emit("finish"); return this; }
}

/** One request, answered as the server would. */
export const answer = async (ask: Ask): Promise<Reply> => {
  handler ??= app.callback() as never;
  const headers: Record<string, string> = { host: "single.player", ...ask.headers };
  const socket = { remoteAddress: "127.0.0.1", encrypted: true, on() {}, removeListener() {}, writable: true, readable: true };
  const req = Object.assign(new EventEmitter(), { method: ask.method, url: ask.url, originalUrl: ask.url, headers, socket, connection: socket, httpVersion: "1.1", httpVersionMajor: 1, httpVersionMinor: 1, complete: true, readable: false, ioBody: ask.body });
  const res = new Res();
  await handler!(req, res);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(res.headers)) out[k] = Array.isArray(v) ? v.join(", ") : String(v);
  const body = res.parts.length === 1 ? res.parts[0] : Buffer.concat(res.parts.map((p) => Buffer.from(p)));
  return { status: res.statusCode, headers: out, body: body ?? "" };
};

/** The database handed over, and the parts of the server that go on by themselves begun. */
export const start = async (db: PGlite) => {
  useDatabase(db);
  await startAssets();
  postgres.orm = (await MikroORM.init(ormConfig as never)) as never;
  postgres.em = postgres.orm.em as never;
  // (nobody to watch for cheating, or to tell about a crash)
  const c = infernoOnlyConfig as any;
  if (c.anticheat) { c.anticheat.enabled = false; c.anticheat.clientChecks = false; }
  await loadDesigns();
  // The parts of the server that go on by themselves, as server.ts starts them; one that can't isn't missed.
  const parts: [string, () => unknown][] = [
    ["mr3Wild", startMr3Wild], ["mr3Cells", prepareGeneratedCells], ["mr3Repair", startRepairSweep], ["powerups", startPowerupWatch], ["leaderboards", startLeaderboards],
    ["snapshots", startSnapshotClock], ["casino", startCasinoJobs], ["cards", startCardGameJobs], ["ascent", startAscent], ["derby", startDerby], ["dice", startDice],
    ["tribes", startTribeReset], ["bloom", startWartBloom], ["replays", startReplayCleanup],
  ];
  setTimeout(async () => {
    for (const [name, begin] of parts) try { await begin(); } catch (e) { logger.warn(`${name}: ${e}`); }
  }, 4000);
};
