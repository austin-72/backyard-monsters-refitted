import { testModeUserIds } from "../admin/testMode.js";
import { createHash } from "crypto";
import { brotliCompress, constants, gzip } from "zlib";
import { promisify } from "util";

import { MapRoomCell, MapRoomVersion } from "../../enums/MapRoom.js";
import { postgres, redis } from "../../server.js";
import { logger } from "../../utils/logger.js";
import { configuredAdmins } from "../admin/admin.js";
import { lazyEncoding, type LazyEncoding } from "../maproom/v2/bulk/terrainMap.js";
import {
  getWorldSnapshot,
  onSnapshotCycle,
  snapshotWorlds,
  SNAPSHOT_CYCLE_SECONDS,
} from "../maproom/v2/bulk/worldSnapshot.js";

/**
 * Inferno-only: the game's leaderboards (the top bar's button: com/monsters/leaderboards/IoLeaderboards.ts).
 * A second snapshot, made from every world's map snapshot (services/maproom/v2/bulk/worldSnapshot.ts) at the
 * start of each 5-minute cycle of their clock, plus the Brimstone Pit's ledger. One payload for every
 * player, so a cycle costs a few queries however many look; the game comes back for the next at `nextAt`.
 *
 *  - worlds:    [[id, name]]: every world with players; a world is named after the owner of its cell 0x0
 *               (the server's own name for it, or "World n", when nobody owns that cell);
 *  - players:   [[uid, name, world, alliance, outposts, empire value, home x, home y]]: every player with
 *               a yard on a world map; the empire value is the main yard's and every outpost's together;
 *  - alliances: [[id, name, image, world, [member uids]]]: the members among `players` (the game adds up
 *               their outposts and empire values);
 *  - gamblers:  [[uid, name, world, total gambled, lifetime net, bets]]: everyone with a settled bet in the
 *               Pit (refunded and unfinished bets don't count); world -1: not on a map.
 *  - defenders: [[uid, name, world, best wave, kills that run, runs]]: everyone who has finished a run of
 *               Hellgate Defense (services/td/hellgate.ts), the most waves survived first.
 *
 * Admins (InfernoOnlyConfig.admins) are on none of the lists (the user's call, 2 October): their test mode
 * makes outposts and Shiny that aren't really theirs. World indexes are into `worlds`.
 */

interface Encoded {
  raw: Buffer;
  brotli: LazyEncoding;
  gzip: LazyEncoding;
}

interface Board extends Encoded {
  generatedAt: number;
  nextAt: number;
  /**
   * (17 December, late, the user's "In leaderboards rename outposts tab to MR2, then add a new tab to the right named
   * MR3") the same board with `mr3` too: [[uid, name, world, resource outposts, strongholds, defenders]], everyone who
   * holds a Map Room 3 place, served only to those who have Map Room 3 (getGameLeaderboards' controller) while it is
   * staff-only.
   */
  mr3: Encoded;
}

type PlayerRow = [number, string, number, number, number, number, number, number];

const compressBrotli = promisify(brotliCompress);
const compressGzip = promisify(gzip);

const CYCLE_MS = SNAPSHOT_CYCLE_SECONDS * 1000;

let current: Promise<Board> | null = null;

/** The admins' user ids (by their configured names). */
const adminIds = async (): Promise<Set<number>> => {
  const names = configuredAdmins();
  const ids = new Set<number>();
  if (names.length) {
    const rows = await postgres.em
      .getConnection()
      .execute<{ userid: number }[]>(`SELECT userid FROM bym."user" WHERE username IN (${names.map(() => "?").join(",")})`, names);
    for (const row of rows) ids.add(Number(row.userid));
  }
  // (18 October, SUSPECTED-BUGS.md: admins given the role from the panel were on every board, with the outposts and
  // Shiny of test mode) also owners and admins by role, and anyone in test mode now
  try {
    const rows = await postgres.em
      .getConnection()
      .execute<{ userid: number }[]>(`SELECT userid FROM bym."user" WHERE admin_role IN ('owner', 'admin')`);
    for (const row of rows) ids.add(Number(row.userid));
  } catch {
    // (no admin_role column before the 20261109 migration: nobody has one)
  }
  for (const id of await testModeUserIds().catch(() => [] as number[])) ids.add(Number(id));
  return ids;
};

/** Inferno-only (QoL #253): players an admin took off the Pit and Hellgate boards (their scores wiped). */
export const BOARD_HIDDEN_KEY = "leaderboards:hidden";
const hiddenIds = async (): Promise<Set<number>> =>
  new Set(((await redis.send("SMEMBERS", [BOARD_HIDDEN_KEY]).catch(() => [])) as string[] | null ?? []).map(Number));

/** Each world's name: the owner of its cell 0x0. */
export const worldNames = async (worlds: string[]): Promise<Map<string, string>> => {
  const names = new Map<string, string>();
  if (!worlds.length) return names;
  const connection = postgres.em.getConnection();
  const owners = await connection.execute<{ world_id: string; username: string }[]>(
    `SELECT c.world_id, u.username
       FROM bym.world_map_cell c
       JOIN bym."user" u ON u.userid = c.uid
      WHERE c.x = 0 AND c.y = 0 AND c.map_version = ${MapRoomVersion.V2} AND c.uid > 0 AND c.destroyed_at IS NULL
        AND c.world_id IN (${worlds.map(() => "?").join(",")})`,
    worlds
  );
  for (const row of owners) if (row.username) names.set(row.world_id, row.username);
  const own = await connection.execute<{ uuid: string; name: string | null }[]>(
    `SELECT uuid, name FROM bym.world WHERE uuid IN (${worlds.map(() => "?").join(",")})`,
    worlds
  );
  for (const row of own) if (!names.has(row.uuid) && row.name) names.set(row.uuid, row.name);
  worlds.forEach((worldid, i) => {
    if (!names.has(worldid)) names.set(worldid, `World ${i + 1}`);
  });
  return names;
};

const build = async (generatedAt: number, nextAt: number): Promise<Board> => {
  const worlds = await snapshotWorlds();
  const names = await worldNames(worlds);
  const admins = await adminIds();
  const hidden = await hiddenIds();
  // (13 October) banned accounts are on none of the lists either (an account banned for an exploit kept its place)
  for (const row of await postgres.em.getConnection().execute<{ userid: number }[]>(`SELECT userid FROM bym."user" WHERE banned`)) {
    admins.add(Number(row.userid));
  }
  const worldIndex = new Map<string, number>(worlds.map((worldid, i) => [worldid, i]));

  const players: PlayerRow[] = [];
  const alliances: [number, string, number, number, number[]][] = [];
  for (const [w, worldid] of worlds.entries()) {
    let snapshot;
    try {
      snapshot = await getWorldSnapshot(worldid);
    } catch (err) {
      logger.warn(`Leaderboards: world ${worldid} has no map snapshot: ${err}`);
      continue;
    }
    const { players: owners, alliances: groups, cells } = snapshot.data;
    const totals = new Map<number, { outposts: number; empire: number; x: number; y: number }>();
    for (const cell of cells) {
      const [x, y, baseType, uid, , empireValue] = cell;
      if (baseType < MapRoomCell.HOMECELL || uid <= 0 || admins.has(uid)) continue;
      const entry = totals.get(uid) ?? { outposts: 0, empire: 0, x: -1, y: -1 };
      entry.empire += Number(empireValue) || 0;
      if (baseType === MapRoomCell.OUTPOST) entry.outposts += 1;
      else {
        entry.x = x;
        entry.y = y;
      }
      totals.set(uid, entry);
    }
    for (const [uid, entry] of totals) {
      const owner = owners[uid];
      if (!owner) continue;
      players.push([uid, owner.name, w, owner.alliance || 0, entry.outposts, entry.empire, entry.x, entry.y]);
    }
    for (const [id, group] of Object.entries(groups)) {
      const members = group.members.filter((uid) => totals.has(uid) && owners[uid]);
      if (members.length) alliances.push([Number(id), group.name, group.image, w, members]);
    }
  }

  const bets = await postgres.em.getConnection().execute<{ user_id: number; username: string; worldid: string | null; wagered: string; net: string; bets: string }[]>(
    // (21 December: added up first, from casino_bet_ledger_idx alone; joined first, every bet's whole row was read, the
    // 190 MB of them, every 5 minutes)
    `SELECT b.user_id, u.username, s.worldid, b.wagered, b.net, b.bets
       FROM (SELECT user_id, SUM(stake)::bigint AS wagered, SUM(payout - stake)::bigint AS net, COUNT(*)::bigint AS bets
               FROM bym.casino_bet WHERE status = 'settled' GROUP BY user_id) b
       JOIN bym."user" u ON u.userid = b.user_id
       LEFT JOIN bym.save s ON s.basesaveid = u.save_basesaveid`
  );
  const gamblers = bets
    .filter((row) => !admins.has(Number(row.user_id)) && !hidden.has(Number(row.user_id)))
    .map((row) => [Number(row.user_id), row.username, row.worldid ? worldIndex.get(String(row.worldid)) ?? -1 : -1, Number(row.wagered), Number(row.net), Number(row.bets)]);

  const scores = await postgres.em.getConnection().execute<{ user_id: number; username: string; worldid: string | null; best_wave: number; best_kills: number; runs: number }[]>(
    `SELECT t.user_id, u.username, s.worldid, t.best_wave, t.best_kills, t.runs
       FROM bym.td_score t
       JOIN bym."user" u ON u.userid = t.user_id
       LEFT JOIN bym.save s ON s.basesaveid = u.save_basesaveid
      WHERE t.runs > 0
      ORDER BY t.best_wave DESC, t.best_kills DESC`
  ).catch((err) => {
    logger.warn(`Leaderboards: no Hellgate scores (${err})`);
    return [];
  });
  const defenders = scores
    .filter((row) => !admins.has(Number(row.user_id)) && !hidden.has(Number(row.user_id)))
    .map((row) => [Number(row.user_id), row.username, row.worldid ? worldIndex.get(String(row.worldid)) ?? -1 : -1, Number(row.best_wave), Number(row.best_kills), Number(row.runs)]);

  // (19 December, the pre-launch list's #34: and each player's Map Room 3 home, for the tab's Jump)
  const mr3Held = await postgres.em.getConnection().execute<{ uid: number; username: string; worldid: string | null; res: string; sh: string; def: string; hx: number | null; hy: number | null }[]>(
    `SELECT c.uid, u.username, s.worldid,
            count(*) FILTER (WHERE c.base_type = 102) AS res,
            count(*) FILTER (WHERE c.base_type = 103) AS sh,
            count(*) FILTER (WHERE c.base_type = 104) AS def,
            (SELECT h.x FROM bym.world_map_cell h WHERE h.uid = c.uid AND h.map_version = ${MapRoomVersion.V3} AND h.base_type = 101 LIMIT 1) AS hx,
            (SELECT h.y FROM bym.world_map_cell h WHERE h.uid = c.uid AND h.map_version = ${MapRoomVersion.V3} AND h.base_type = 101 LIMIT 1) AS hy
       FROM bym.world_map_cell c
       JOIN bym."user" u ON u.userid = c.uid
       LEFT JOIN bym.save s ON s.basesaveid = u.save_basesaveid
      WHERE c.map_version = ${MapRoomVersion.V3} AND c.uid > 0 AND c.base_type IN (102, 103, 104)
      GROUP BY c.uid, u.username, s.worldid`
  ).catch((err) => {
    logger.warn(`Leaderboards: no Map Room 3 list (${err})`);
    return [];
  });
  const mr3 = mr3Held
    .filter((row) => !admins.has(Number(row.uid)))
    .map((row) => [Number(row.uid), row.username, row.worldid ? worldIndex.get(String(row.worldid)) ?? -1 : -1, Number(row.res), Number(row.sh), Number(row.def), row.hx ?? -1, row.hy ?? -1]);

  const body =
    `{"error":0,"generatedAt":${generatedAt},"nextAt":${nextAt},` +
    `"worlds":${JSON.stringify(worlds.map((worldid) => [worldid, names.get(worldid) ?? worldid]))},` +
    `"players":${JSON.stringify(players)},"alliances":${JSON.stringify(alliances)},"gamblers":${JSON.stringify(gamblers)},"defenders":${JSON.stringify(defenders)}}`;
  const raw = Buffer.from(body);
  const rawMr3 = Buffer.from(body.slice(0, -1) + `,"mr3":${JSON.stringify(mr3)}}`);
  logger.info(
    `Leaderboards: ${mr3.length} on Map Room 3, ${players.length} players, ${alliances.length} alliances, ${gamblers.length} gamblers, ${defenders.length} defenders on ${worlds.length} worlds (${createHash("sha1").update(raw).digest("hex").slice(0, 8)}, ${raw.length} bytes)`
  );
  return {
    raw,
    brotli: lazyEncoding(() => compressBrotli(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })),
    gzip: lazyEncoding(() => compressGzip(raw, { level: 6 })),
    generatedAt,
    nextAt,
    mr3: {
      raw: rawMr3,
      brotli: lazyEncoding(() => compressBrotli(rawMr3, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } })),
      gzip: lazyEncoding(() => compressGzip(rawMr3, { level: 6 })),
    },
  };
};

/** The leaderboards now: the last cycle's (made at once when there are none yet, after a restart). */
export const getGameLeaderboards = (): Promise<Board> => {
  if (!current) {
    const now = Date.now();
    const next = Math.floor(now / CYCLE_MS) * CYCLE_MS + CYCLE_MS;
    const made = build(Math.floor(now / 1000), Math.ceil(next / 1000));
    made.catch(() => {
      if (current === made) current = null;
    });
    current = made;
  }
  return current;
};

/** Startup: made again at the start of every cycle of the map snapshots' clock (the old one is served meanwhile). */
export const startLeaderboards = () => {
  onSnapshotCycle((cycleStart) => {
    build(Math.floor(cycleStart / 1000), Math.ceil((cycleStart + CYCLE_MS) / 1000))
      .then((board) => {
        current = Promise.resolve(board);
      })
      .catch((err) => logger.warn(`Leaderboards could not be made: ${err}`));
  });
};
