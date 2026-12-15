import { RequestContext } from "@mikro-orm/core";
import { AllianceMessageType, AlliancePowerupType, AllianceStance } from "../../enums/Alliance.js";
import { BaseType } from "../../enums/Base.js";
import { Status } from "../../enums/StatusCodes.js";
import { Alliance } from "../../database/models/alliance.model.js";
import { User } from "../../database/models/user.model.js";
import type { AttackLogs } from "../../database/models/attacklogs.model.js";
import { POWERUP_RULES, WAR_RULES, powerupTier, rechargeTimeOf, runTimeOf } from "../../config/AllianceConfig.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { ClientSafeError } from "../../middleware/clientSafeError.js";
import { postgres } from "../../server.js";
import { getCurrentDateTime } from "../../utils/getCurrentDateTime.js";
import { logger } from "../../utils/logger.js";
import { announceShout } from "./allianceMessages.js";
import { notePowerupRan } from "./powerupWatch.js";
import { storageCeiling } from "../anticheat/saveChecks.js";
import { sendMailId } from "../mail/sendMail.js";

/**
 * Inferno-only (15 December, the user's): two alliance power-ups for wars between alliances.
 *
 * Blood Oath (72 hours, then 7 days' charge; Tier II 144 hours, then 14 days): the leader, or an officer let start
 * power-ups, names another alliance on the same world, and the two are at war at once. It is forced: the rival isn't
 * asked, and its own Blood Oath runs too, at the same tier, so it charges as long after. It can't start while the
 * rival is at war, or still charging after a war; nor against an alliance the two were at war with in the last 7 days.
 * A planned start (POWERUP_PLAN) is seen only by the alliance that planned it, and is called off when it can't start.
 *
 *  - The two alliances are flagged Foe both ways while it lasts (the flags can't be changed: changeRelationship), then
 *    put back as they were.
 *  - An attack between their members, on a main yard or an outpost, that ends with the yard WAR_RULES.destroyed% or more
 *    wrecked scores for the attacker's side (5 a main yard, 1 an outpost), when the yard was wrecked less than that as
 *    the attack began (its attack log's `sd`). Every war attack is listed (the War tab), and told in both alliances' chat.
 *  - At its end the side with more points wins; within 2% of the higher score it's a draw. A side with 50 points or
 *    more gets its prize: the crest's war frame for 7 days, and a chest for each member who was in the alliance when
 *    the war began and still is: half of each resource's storage (a quarter in a draw), by a letter with a Collect
 *    button (and in the War tab). It goes in only as far as the storage has room; the rest waits for another Collect.
 *  - An alliance that disbands loses the war at once.
 *
 * Intel Network (24 hours, then 6 days; Tier II 48, then 12: the user's, later on 15 December): aimed at the Blood Oath rival when at war, else at an
 * alliance the members' alliance has flagged Foe. While it runs, the War tab shows that alliance's running power-ups
 * and when each of its members' yards' protection ends, and the map marks its yards being attacked now and those
 * whose protection ends within the hour. The alliance watched is shown that it is (an eye, in its War tab).
 */

type Em = typeof postgres.em;

const sql = async <T = Record<string, unknown>>(em: Em, query: string, params: unknown[] = []) =>
  (await em.getConnection().execute(query, params, "all", em.getTransactionContext())) as T[];

const BO = AlliancePowerupType.BLOOD_OATH;
const IN = AlliancePowerupType.INTEL_NETWORK;
const RESOURCES = ["r1", "r2", "r3", "r4"] as const;
const RESOURCE_NAMES: Record<string, string> = { r1: "bone", r2: "coal", r3: "sulfur", r4: "magma" };

export const warEnabled = () => infernoOnlyConfig.enabled;

export const isWarPowerup = (type: string) => type === BO || type === IN;

const rulesOf = (type: AlliancePowerupType) => POWERUP_RULES.find((r) => r.type === type)!;

const warErr = (message: string) => new ClientSafeError({ message, status: Status.CONFLICT, data: {}, isClientFriendly: true });

export interface WarRow {
  id: number;
  a_id: number;
  b_id: number;
  a_name: string;
  b_name: string;
  a_crest: string | null;
  b_crest: string | null;
  a_image: number;
  b_image: number;
  tier: number;
  started_at: number;
  ends_at: number;
  ended_at: number | null;
  a_score: number;
  b_score: number;
  status: string;
  a_members: number[];
  b_members: number[];
  a_stance: number;
  b_stance: number;
  started_by: number | null;
}

/** The tables and the power-ups' check, made if missing (migration 20261215_AllianceWar does the same). */
export const ensureWarTables = async (): Promise<void> => {
  const run = (q: string) => postgres.em.getConnection().execute(q);
  await run(`ALTER TABLE bym.alliance_powerup ADD COLUMN IF NOT EXISTS target integer NULL`);
  await run(`ALTER TABLE bym.alliance_powerup ADD COLUMN IF NOT EXISTS plan_target integer NULL`);
  await run(`CREATE TABLE IF NOT EXISTS bym.alliance_war (
    id serial PRIMARY KEY, a_id integer NOT NULL, b_id integer NOT NULL,
    a_name varchar(64) NOT NULL DEFAULT '', b_name varchar(64) NOT NULL DEFAULT '',
    a_crest varchar(32) NULL, b_crest varchar(32) NULL, a_image integer NOT NULL DEFAULT 1, b_image integer NOT NULL DEFAULT 1,
    tier smallint NOT NULL DEFAULT 1, started_at integer NOT NULL, ends_at integer NOT NULL, ended_at integer NULL,
    a_score integer NOT NULL DEFAULT 0, b_score integer NOT NULL DEFAULT 0, status varchar(12) NOT NULL DEFAULT 'running',
    a_members jsonb NOT NULL DEFAULT '[]'::jsonb, b_members jsonb NOT NULL DEFAULT '[]'::jsonb,
    a_stance smallint NOT NULL DEFAULT 0, b_stance smallint NOT NULL DEFAULT 0, started_by integer NULL,
    created_at timestamptz NOT NULL DEFAULT now())`);
  await run(`CREATE INDEX IF NOT EXISTS alliance_war_status_idx ON bym.alliance_war (status)`);
  await run(`CREATE INDEX IF NOT EXISTS alliance_war_a_idx ON bym.alliance_war (a_id)`);
  await run(`CREATE INDEX IF NOT EXISTS alliance_war_b_idx ON bym.alliance_war (b_id)`);
  await run(`CREATE TABLE IF NOT EXISTS bym.alliance_war_attack (
    id serial PRIMARY KEY, war_id integer NOT NULL REFERENCES bym.alliance_war (id) ON DELETE CASCADE, side char(1) NOT NULL,
    attacker_userid integer NOT NULL, attacker_name varchar(255) NOT NULL DEFAULT '',
    defender_userid integer NOT NULL, defender_name varchar(255) NOT NULL DEFAULT '',
    yard_type varchar(12) NOT NULL DEFAULT 'main', damage smallint NOT NULL DEFAULT 0, points smallint NOT NULL DEFAULT 0,
    attack_log_id integer NULL UNIQUE, at timestamptz NOT NULL DEFAULT now())`);
  await run(`CREATE INDEX IF NOT EXISTS alliance_war_attack_war_idx ON bym.alliance_war_attack (war_id, id)`);
  await run(`CREATE TABLE IF NOT EXISTS bym.alliance_war_prize (
    id serial PRIMARY KEY, war_id integer NOT NULL REFERENCES bym.alliance_war (id) ON DELETE CASCADE, userid integer NOT NULL,
    share real NOT NULL DEFAULT 0, amounts jsonb NOT NULL DEFAULT '{}'::jsonb, left_over jsonb NOT NULL DEFAULT '{}'::jsonb,
    message_id varchar(40) NULL, created_at timestamptz NOT NULL DEFAULT now(), collected_at timestamptz NULL,
    UNIQUE (war_id, userid))`);
  await run(`CREATE INDEX IF NOT EXISTS alliance_war_prize_user_idx ON bym.alliance_war_prize (userid)`);
};

// ---- reading wars

const asWar = (r: Record<string, unknown>): WarRow => ({
  ...(r as unknown as WarRow),
  id: Number(r.id),
  a_id: Number(r.a_id),
  b_id: Number(r.b_id),
  tier: Number(r.tier),
  started_at: Number(r.started_at),
  ends_at: Number(r.ends_at),
  ended_at: r.ended_at == null ? null : Number(r.ended_at),
  a_score: Number(r.a_score),
  b_score: Number(r.b_score),
  a_stance: Number(r.a_stance),
  b_stance: Number(r.b_stance),
  a_image: Number(r.a_image) || 1,
  b_image: Number(r.b_image) || 1,
  a_members: Array.isArray(r.a_members) ? (r.a_members as unknown[]).map(Number) : [],
  b_members: Array.isArray(r.b_members) ? (r.b_members as unknown[]).map(Number) : [],
});

/** The war an alliance is in now, if any. */
export const runningWarOf = async (allianceId: number | null | undefined, em: Em = postgres.em): Promise<WarRow | null> => {
  if (!allianceId) return null;
  const rows = await sql(em, `SELECT * FROM bym.alliance_war WHERE status = 'running' AND (a_id = ? OR b_id = ?) ORDER BY id DESC LIMIT 1`, [allianceId, allianceId]);
  return rows[0] ? asWar(rows[0]) : null;
};

/** The war two alliances are in with each other now, if any. */
const warBetween = async (em: Em, x: number, y: number): Promise<WarRow | null> => {
  const rows = await sql(em, `SELECT * FROM bym.alliance_war WHERE status = 'running' AND ((a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?)) LIMIT 1`, [x, y, y, x]);
  return rows[0] ? asWar(rows[0]) : null;
};

/** Whether the two alliances are at war with each other now (their flags can't be changed then). */
export const atWarWith = async (x: number, y: number): Promise<boolean> => warEnabled() && (await warBetween(postgres.em, x, y)) !== null;

/** "3 days 4 hours", "5 hours", "12 minutes". */
const span = (sec: number) => {
  const s = Math.max(60, Math.floor(sec));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.ceil((s % 3600) / 60);
  if (d > 0) return `${d} day${d === 1 ? "" : "s"}${h > 0 ? ` ${h} hour${h === 1 ? "" : "s"}` : ""}`;
  if (h > 0) return `${h} hour${h === 1 ? "" : "s"}`;
  return `${m} minute${m === 1 ? "" : "s"}`;
};

// ---- checks before a war

/**
 * Why `alliance` can't go to war with `targetId` (a ClientSafeError), or the target. `now`: as for a start now, with
 * the rival's own state (at war, recovering); without it (a plan), only what can't change by then is checked.
 */
export const checkWarTarget = async (alliance: Alliance, targetId: number, now: boolean, em: Em = postgres.em): Promise<Alliance> => {
  if (!targetId) throw warErr("Pick the alliance to swear the Blood Oath against.");
  if (targetId === alliance.id) throw warErr("Your alliance can't go to war with itself.");
  const target = await em.findOne(Alliance, { id: targetId });
  if (!target) throw warErr("That alliance is no longer there.");
  if (String(target.world_id) !== String(alliance.world_id) || target.map_version !== alliance.map_version) {
    throw warErr(`${target.name} is on another world: your yards can't reach theirs.`);
  }
  const t = getCurrentDateTime();
  const last = await sql<{ status: string; ended_at: number | null }>(em,
    `SELECT status, ended_at FROM bym.alliance_war WHERE (a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?) ORDER BY id DESC LIMIT 1`,
    [alliance.id, targetId, targetId, alliance.id]);
  if (last[0]) {
    if (last[0].status === "running") throw warErr(`Your alliance is already at war with ${target.name}.`);
    const again = Number(last[0].ended_at) + WAR_RULES.rematchDays * 86400;
    if (again > t) throw warErr(`Your alliance was at war with ${target.name} lately: it can swear a Blood Oath against them again in ${span(again - t)}.`);
  }
  if (now) {
    const mine = await runningWarOf(alliance.id, em);
    if (mine) throw warErr("Your alliance is at war already.");
    const theirs = await runningWarOf(targetId, em);
    if (theirs) throw warErr(`${target.name} is at war already. Try again when their war is over.`);
    if (await recovering(em, targetId, t)) throw warErr(`${target.name} is still recovering from a war: their Blood Oath is recharging.`);
  }
  return target;
};

/** An alliance's Blood Oath is charging after a war (not after its first seeding): it can't be made to fight. */
const recovering = async (em: Em, allianceId: number, t: number): Promise<boolean> => {
  const row = (await sql<{ active: boolean; end_time: number; tier: number }>(em,
    `SELECT active, end_time, tier FROM bym.alliance_powerup WHERE alliance_id = ? AND powerup = ?`, [allianceId, BO]))[0];
  if (!row) return false;
  if (row.active) return true;
  if (Number(row.end_time) <= t) return false;
  const lastWar = (await sql<{ ended_at: number | null }>(em,
    `SELECT ended_at FROM bym.alliance_war WHERE (a_id = ? OR b_id = ?) AND status <> 'running' ORDER BY id DESC LIMIT 1`, [allianceId, allianceId]))[0];
  return Boolean(lastWar) && Number(lastWar.ended_at) + rechargeTimeOf(rulesOf(BO), 2) > t;
};

// ---- starting a war

export interface WarStart {
  alliance: Alliance;
  author: User;
  tier: unknown;
  targetId: number;
  /** A planned start (the power-up watch): no shout of the generic kind; its failure is told in chat by the caller. */
  planned?: boolean;
}

/**
 * Swears the Blood Oath: both alliances' Blood Oath rows run from now at the tier, the war's row (who was in each, the
 * flags they had on each other), the flags Foe both ways, a line in both chats. Throws when it can't (ClientSafeError).
 */
export const startWar = async ({ alliance, author, tier: tier0, targetId }: WarStart): Promise<WarRow> => {
  const tier = powerupTier(tier0);
  const rules = rulesOf(BO);
  const target = await checkWarTarget(alliance, targetId, true);
  const now = getCurrentDateTime();
  const ends = now + runTimeOf(rules, tier);
  const war = await postgres.em.fork().transactional(async (em) => {
    // (both rows: the rival's made (charged) if it has none; locked in id order, so two wars started at once can't cross)
    await sql(em, `INSERT INTO bym.alliance_powerup (alliance_id, powerup, active, end_time, tier, updated_at) VALUES (?, ?, false, ?, 1, now()) ON CONFLICT DO NOTHING`, [targetId, BO, now]);
    const ids = [alliance.id, targetId].sort((x, y) => x - y);
    const locked = await sql<{ alliance_id: number; active: boolean; end_time: number }>(em,
      `SELECT alliance_id, active, end_time FROM bym.alliance_powerup WHERE powerup = ? AND alliance_id IN (?, ?) ORDER BY alliance_id FOR UPDATE`, [BO, ids[0], ids[1]]);
    const mine = locked.find((r) => Number(r.alliance_id) === alliance.id);
    const theirs = locked.find((r) => Number(r.alliance_id) === targetId);
    if (!mine) throw warErr("Your alliance's Blood Oath isn't ready.");
    if (mine.active && Number(mine.end_time) > now) throw warErr("Your alliance is at war already.");
    if (mine.active || Number(mine.end_time) > now) throw warErr("Your alliance's Blood Oath isn't charged yet.");
    if (!theirs || (theirs.active && Number(theirs.end_time) > now)) throw warErr(`${target.name} is at war already. Try again when their war is over.`);
    if (theirs.active || (await recovering(em, targetId, now))) throw warErr(`${target.name} is still recovering from a war: their Blood Oath is recharging.`);
    const busy = await sql(em, `SELECT id FROM bym.alliance_war WHERE status = 'running' AND (a_id IN (?, ?) OR b_id IN (?, ?)) LIMIT 1`, [alliance.id, targetId, alliance.id, targetId]);
    if (busy.length) throw warErr("One of the two alliances is at war already.");
    await sql(em,
      `UPDATE bym.alliance_powerup SET active = true, end_time = ?, tier = ?, target = ?, plan_at = NULL, plan_tier = NULL, plan_by = NULL, plan_target = NULL, updated_at = now()
        WHERE powerup = ? AND alliance_id = ?`, [ends, tier, targetId, BO, alliance.id]);
    // (the rival's runs as long and charges as long after; a start it had planned is gone)
    await sql(em,
      `UPDATE bym.alliance_powerup SET active = true, end_time = ?, tier = ?, target = ?, plan_at = NULL, plan_tier = NULL, plan_by = NULL, plan_target = NULL, updated_at = now()
        WHERE powerup = ? AND alliance_id = ?`, [ends, tier, alliance.id, BO, targetId]);
    const membersOf = async (id: number) => (await sql<{ userid: number }>(em, `SELECT userid FROM bym."user" WHERE alliance_id = ?`, [id])).map((r) => Number(r.userid));
    const stanceOf = async (from: number, to: number) =>
      Number((await sql<{ relationship: number }>(em, `SELECT relationship FROM bym.alliance_relationship WHERE alliance_id = ? AND target_alliance_id = ?`, [from, to]))[0]?.relationship ?? 0);
    const inserted = await sql(em,
      `INSERT INTO bym.alliance_war (a_id, b_id, a_name, b_name, a_crest, b_crest, a_image, b_image, tier, started_at, ends_at, a_members, b_members, a_stance, b_stance, started_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?, ?, ?) RETURNING *`,
      [alliance.id, targetId, String(alliance.name).slice(0, 64), String(target.name).slice(0, 64), alliance.crest ?? null, target.crest ?? null,
        Number(alliance.image) || 1, Number(target.image) || 1, tier, now, ends,
        JSON.stringify(await membersOf(alliance.id)), JSON.stringify(await membersOf(targetId)),
        await stanceOf(alliance.id, targetId), await stanceOf(targetId, alliance.id), author.userid]);
    for (const [from, to] of [[alliance.id, targetId], [targetId, alliance.id]]) {
      await sql(em,
        `INSERT INTO bym.alliance_relationship (alliance_id, target_alliance_id, relationship, updated_at) VALUES (?, ?, ?, now())
         ON CONFLICT (alliance_id, target_alliance_id) DO UPDATE SET relationship = EXCLUDED.relationship, updated_at = now()`,
        [from, to, AllianceStance.HOSTILE]);
    }
    return asWar(inserted[0]);
  });
  await notePowerupRan(alliance.id, BO, ends);
  await notePowerupRan(targetId, BO, ends);
  const hours = Math.round((ends - now) / 3600);
  await announceShout({ allianceId: alliance.id, author, type: AllianceMessageType.POWERUP_STATE, target, body: JSON.stringify({ powerup: BO, state: "war_declared", rival: target.name, tier, hours }) });
  await announceShout({ allianceId: targetId, author, type: AllianceMessageType.POWERUP_STATE, target: alliance, body: JSON.stringify({ powerup: BO, state: "war_declared_on", rival: alliance.name, tier, hours }) });
  logger.info(`Blood Oath: ${alliance.name} (${alliance.id}) declared war on ${target.name} (${targetId}), tier ${tier}, ${hours} h`);
  return war;
};

// ---- Intel Network

/**
 * Whom Intel Network may watch for this alliance: its Blood Oath rival when at war (only them), else an alliance it
 * has flagged Foe. Returns the target alliance, or throws why not.
 */
export const checkIntelTarget = async (alliance: Alliance, targetId: number, em: Em = postgres.em): Promise<Alliance> => {
  const war = await runningWarOf(alliance.id, em);
  if (war) {
    const rival = war.a_id === alliance.id ? war.b_id : war.a_id;
    if (targetId && targetId !== rival) throw warErr("Your alliance is at war: Intel Network can only watch your Blood Oath rival.");
    targetId = rival;
  }
  if (!targetId) throw warErr("Pick the alliance for Intel Network to watch: your Blood Oath rival, or an alliance you've flagged Foe.");
  const target = await em.findOne(Alliance, { id: targetId });
  if (!target || targetId === alliance.id) throw warErr("That alliance is no longer there.");
  if (!war) {
    const flag = await sql<{ relationship: number }>(em, `SELECT relationship FROM bym.alliance_relationship WHERE alliance_id = ? AND target_alliance_id = ?`, [alliance.id, targetId]);
    if (Number(flag[0]?.relationship ?? 0) !== AllianceStance.HOSTILE) throw warErr(`Flag ${target.name} as Foe first: Intel Network watches your Blood Oath rival or a Foe.`);
  }
  return target;
};

/** The alliance an alliance's Intel Network is watching now (0: none running). */
export const intelTargetOf = async (allianceId: number | null | undefined, em: Em = postgres.em): Promise<number> => {
  if (!warEnabled() || !allianceId) return 0;
  const row = (await sql<{ target: number | null }>(em,
    `SELECT target FROM bym.alliance_powerup WHERE alliance_id = ? AND powerup = ? AND active AND end_time > ?`, [allianceId, IN, getCurrentDateTime()]))[0];
  return Number(row?.target) || 0;
};

/** After an Intel Network start: the run's target written, a line in both alliances' chats. */
export const intelStarted = async (alliance: Alliance, author: User, target: Alliance): Promise<void> => {
  await sql(postgres.em, `UPDATE bym.alliance_powerup SET target = ? WHERE alliance_id = ? AND powerup = ?`, [target.id, alliance.id, IN]);
  await announceShout({ allianceId: alliance.id, author, type: AllianceMessageType.POWERUP_STATE, target, body: JSON.stringify({ powerup: IN, state: "intel_on", rival: target.name }) });
  await announceShout({ allianceId: target.id, author, type: AllianceMessageType.POWERUP_STATE, target: alliance, body: JSON.stringify({ powerup: IN, state: "intel_watched", rival: alliance.name }) });
};

// ---- the attacks

const yardKind = (type: string): "main" | "outpost" | null =>
  type === BaseType.OUTPOST ? "outpost" : type === BaseType.MAIN || type === BaseType.INFERNO ? "main" : null;

/**
 * An attack on a player's yard has ended (createAttackLog.updateAttackLog, its last save): when its attacker's and
 * defender's alliances are at war with each other, and it began while the war ran, it is the war's: listed, scored
 * (WAR_RULES), told in both chats. Each attack once (its attack log's id). Never fails the save.
 */
export const warAttackEnded = async (log: AttackLogs): Promise<void> => {
  if (!warEnabled()) return;
  try {
    if (!log.defender_userid || !log.attacker_userid || log.attacker_userid === log.defender_userid) return;
    const kind = yardKind(String(log.type ?? ""));
    if (!kind) return;
    const em = postgres.em.fork();
    const users = await sql<{ userid: number; username: string; alliance_id: number | null }>(em,
      `SELECT userid, username, alliance_id FROM bym."user" WHERE userid IN (?, ?)`, [log.attacker_userid, log.defender_userid]);
    const att = users.find((u) => Number(u.userid) === Number(log.attacker_userid));
    const def = users.find((u) => Number(u.userid) === Number(log.defender_userid));
    if (!att?.alliance_id || !def?.alliance_id || att.alliance_id === def.alliance_id) return;
    const war = await warBetween(em, Number(att.alliance_id), Number(def.alliance_id));
    if (!war) return;
    const began = Math.floor(new Date(log.attacktime).getTime() / 1000);
    if (began < war.started_at || began > war.ends_at) return;
    const side = war.a_id === Number(att.alliance_id) ? "a" : "b";
    const report = (log.attackreport ?? {}) as Record<string, unknown>;
    const before = Math.max(0, Number(report.sd) || 0);
    const damage = Math.max(0, Math.min(100, Math.round(Number(log.damage) || 0)));
    const points = damage >= WAR_RULES.destroyed && before < WAR_RULES.destroyed ? WAR_RULES[kind] : 0;
    const added = await sql(em,
      `INSERT INTO bym.alliance_war_attack (war_id, side, attacker_userid, attacker_name, defender_userid, defender_name, yard_type, damage, points, attack_log_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (attack_log_id) DO NOTHING RETURNING id`,
      [war.id, side, att.userid, String(att.username ?? "").slice(0, 255), def.userid, String(def.username ?? "").slice(0, 255), kind, damage, points, log.id]);
    if (!added.length) return;
    if (points > 0) {
      await sql(em, `UPDATE bym.alliance_war SET ${side}_score = ${side}_score + ? WHERE id = ? AND status = 'running' RETURNING id`, [points, war.id]);
    }
    const author = await em.findOne(User, { userid: att.userid });
    if (!author) return;
    const sideName = side === "a" ? war.a_name : war.b_name;
    const body = { powerup: BO, state: "war_attack", defender: def.username, yard: kind, damage, points, side: sideName, before: before >= WAR_RULES.destroyed ? 1 : 0 };
    for (const allianceId of [war.a_id, war.b_id]) {
      await announceShout({ allianceId, author, type: AllianceMessageType.POWERUP_STATE, body: JSON.stringify(body), em });
    }
  } catch (e) {
    logger.error(`Blood Oath: attack log ${log?.id} not counted: ${e}`);
  }
};

// ---- the end of a war

/** Every running war past its end, or with an alliance gone: ended (the power-up watch, every minute). */
export const endDueWars = async (): Promise<number> => {
  if (!warEnabled()) return 0;
  const em = postgres.orm.em.fork();
  const now = getCurrentDateTime();
  const rows = await sql(em,
    `SELECT w.*, EXISTS (SELECT 1 FROM bym.alliance a WHERE a.id = w.a_id) AS a_alive, EXISTS (SELECT 1 FROM bym.alliance b WHERE b.id = w.b_id) AS b_alive
       FROM bym.alliance_war w
      WHERE w.status = 'running'
        AND (w.ends_at <= ? OR NOT EXISTS (SELECT 1 FROM bym.alliance a WHERE a.id = w.a_id) OR NOT EXISTS (SELECT 1 FROM bym.alliance b WHERE b.id = w.b_id))`,
    [now]);
  let ended = 0;
  for (const r of rows) {
    try {
      await RequestContext.create(postgres.orm.em.fork(), async () => {
        if (await endWar(asWar(r), Boolean(r.a_alive), Boolean(r.b_alive))) ended++;
      });
    } catch (e) {
      logger.error(`Blood Oath: war ${r.id} not ended: ${e}`);
    }
  }
  return ended;
};

/** The result of a war from its scores (and who is still there): "a", "b" or "draw". */
export const warResult = (w: Pick<WarRow, "a_score" | "b_score">, aAlive = true, bAlive = true): "a" | "b" | "draw" => {
  if (!aAlive && bAlive) return "b";
  if (aAlive && !bAlive) return "a";
  const hi = Math.max(w.a_score, w.b_score);
  if (Math.abs(w.a_score - w.b_score) <= WAR_RULES.drawWithin * hi) return "draw";
  return w.a_score > w.b_score ? "a" : "b";
};

/** Which sides get a prize, and its share: the winner (or both in a draw) with WAR_RULES.minPoints or more. */
export const warPrizes = (w: Pick<WarRow, "a_score" | "b_score">, result: "a" | "b" | "draw"): { a: number; b: number } => {
  const ok = (score: number) => score >= WAR_RULES.minPoints;
  if (result === "draw") return { a: ok(w.a_score) ? WAR_RULES.drawShare : 0, b: ok(w.b_score) ? WAR_RULES.drawShare : 0 };
  return { a: result === "a" && ok(w.a_score) ? WAR_RULES.winShare : 0, b: result === "b" && ok(w.b_score) ? WAR_RULES.winShare : 0 };
};

const endWar = async (w: WarRow, aAlive: boolean, bAlive: boolean): Promise<boolean> => {
  const em = postgres.em;
  const now = getCurrentDateTime();
  const result = !aAlive && !bAlive ? "draw" : warResult(w, aAlive, bAlive);
  const status = !aAlive && !bAlive ? "none" : result;
  const took = await sql(em, `UPDATE bym.alliance_war SET status = ?, ended_at = ? WHERE id = ? AND status = 'running' RETURNING a_score, b_score`, [status, Math.min(now, w.ends_at) , w.id]);
  if (!took.length) return false;
  w.a_score = Number(took[0].a_score);
  w.b_score = Number(took[0].b_score);
  w.ended_at = Math.min(now, w.ends_at);
  // (ended early, an alliance gone: the other's Blood Oath ends now too, and starts its charge; its row never runs on
  // past its war)
  await sql(em, `UPDATE bym.alliance_powerup SET end_time = ? WHERE powerup = ? AND alliance_id IN (?, ?) AND active AND end_time > ?`, [now, BO, w.a_id, w.b_id, now]);
  // (the flags put back as they were)
  if (aAlive && bAlive) {
    for (const [from, to, stance] of [[w.a_id, w.b_id, w.a_stance], [w.b_id, w.a_id, w.b_stance]]) {
      if (!stance) await sql(em, `DELETE FROM bym.alliance_relationship WHERE alliance_id = ? AND target_alliance_id = ?`, [from, to]);
      else {
        await sql(em,
          `INSERT INTO bym.alliance_relationship (alliance_id, target_alliance_id, relationship, updated_at) VALUES (?, ?, ?, now())
           ON CONFLICT (alliance_id, target_alliance_id) DO UPDATE SET relationship = EXCLUDED.relationship, updated_at = now()`, [from, to, stance]);
      }
    }
  }
  const shares = status === "none" ? { a: 0, b: 0 } : warPrizes(w, result);
  for (const side of ["a", "b"] as const) {
    const alive = side === "a" ? aAlive : bAlive;
    if (!alive) continue;
    const allianceId = side === "a" ? w.a_id : w.b_id;
    const rival = side === "a" ? w.b_name : w.a_name;
    const us = side === "a" ? w.a_score : w.b_score;
    const them = side === "a" ? w.b_score : w.a_score;
    const share = shares[side];
    let chests = 0;
    if (share > 0) chests = await givePrizes(w, side, share, result);
    const alliance = await em.findOne(Alliance, { id: allianceId });
    const leader = alliance?.leader_userid ? await em.findOne(User, { userid: alliance.leader_userid }) : null;
    if (!leader) continue;
    const outcome = result === "draw" ? "draw" : result === side ? "won" : "lost";
    await announceShout({
      allianceId, author: leader, type: AllianceMessageType.POWERUP_STATE, em,
      body: JSON.stringify({ powerup: BO, state: "war_end", outcome, rival, us, them, gone: (side === "a" ? !bAlive : !aAlive) ? 1 : 0, prize: share > 0 ? 1 : 0, chests, share, min: WAR_RULES.minPoints }),
    });
  }
  framesCache.at = 0;
  logger.info(`Blood Oath: war ${w.id} (${w.a_name} ${w.a_score} - ${w.b_score} ${w.b_name}) ended: ${status}`);
  return true;
};

/** A war's winners' chests: one for each member who was in the alliance when it began and still is. Returns how many. */
const givePrizes = async (w: WarRow, side: "a" | "b", share: number, result: "a" | "b" | "draw"): Promise<number> => {
  const em = postgres.em;
  const allianceId = side === "a" ? w.a_id : w.b_id;
  const rival = side === "a" ? w.b_name : w.a_name;
  const name = side === "a" ? w.a_name : w.b_name;
  const was = new Set(side === "a" ? w.a_members : w.b_members);
  const members = await sql<{ userid: number; username: string; alliance_role: string | null }>(em,
    `SELECT userid, username, alliance_role FROM bym."user" WHERE alliance_id = ?`, [allianceId]);
  const alliance = await em.findOne(Alliance, { id: allianceId });
  const leaderId = Number(alliance?.leader_userid) || 0;
  // (who the letters are from: the leader; the leader's own from the side's best attacker in the war, or another member)
  const best = await sql<{ attacker_userid: number }>(em,
    `SELECT attacker_userid FROM bym.alliance_war_attack WHERE war_id = ? AND side = ? AND attacker_userid <> ? GROUP BY attacker_userid ORDER BY sum(points) DESC, count(*) DESC LIMIT 1`,
    [w.id, side, leaderId]);
  const stillIn = new Set(members.map((m) => Number(m.userid)));
  const deputy = Number(best[0]?.attacker_userid) && stillIn.has(Number(best[0].attacker_userid)) ? Number(best[0].attacker_userid) : Number(members.find((m) => Number(m.userid) !== leaderId)?.userid) || 0;
  let given = 0;
  for (const m of members) {
    const userid = Number(m.userid);
    if (!was.has(userid)) continue;
    const save = (await sql<{ resources: Record<string, unknown> | null }>(em, `SELECT resources FROM bym.save WHERE userid = ? AND type = ?`, [userid, BaseType.MAIN]))[0];
    if (!save) continue;
    const ceiling = await storageCeiling(userid);
    const amounts: Record<string, number> = {};
    for (const r of RESOURCES) {
      const max = Math.max(0, Math.min(Math.floor(Number((save.resources ?? {})[`${r}max`]) || 0), Number.isFinite(ceiling) ? ceiling : Number.MAX_SAFE_INTEGER));
      amounts[r] = Math.floor(max * share);
    }
    if (!RESOURCES.some((r) => amounts[r] > 0)) continue;
    const row = await sql<{ id: number }>(em,
      `INSERT INTO bym.alliance_war_prize (war_id, userid, share, amounts, left_over) VALUES (?, ?, ?, CAST(? AS jsonb), CAST(? AS jsonb))
       ON CONFLICT (war_id, userid) DO NOTHING RETURNING id`, [w.id, userid, share, JSON.stringify(amounts), JSON.stringify(amounts)]);
    if (!row.length) continue;
    given++;
    const from = userid !== leaderId ? leaderId : deputy;
    if (!from || from === userid) continue;
    const list = RESOURCES.map((r) => `${amounts[r].toLocaleString("en-US")} ${RESOURCE_NAMES[r]}`).join(", ");
    const us = side === "a" ? w.a_score : w.b_score;
    const them = side === "a" ? w.b_score : w.a_score;
    const verdict = result === "draw" ? `ended in a draw, ${us} to ${them}` : `was won by ${name}, ${us} to ${them}`;
    const id = await sendMailId(from, userid, `War chest: ${name} against ${rival}`,
      `The Blood Oath war against ${rival} ${verdict}. Your war chest: ${list}. Press Collect in your main yard to take it. What doesn't fit in your storage waits for another Collect.`);
    if (id) await sql(em, `UPDATE bym.alliance_war_prize SET message_id = ? WHERE id = ?`, [id, row[0].id]);
  }
  return given;
};

// ---- the chests

export interface PrizeView {
  id: number;
  war_id: number;
  rival: string;
  left: Record<string, number>;
}

/** A player's chests not collected yet. */
export const myPrizes = async (userid: number, em: Em = postgres.em): Promise<PrizeView[]> => {
  const rows = await sql<{ id: number; war_id: number; left_over: Record<string, number>; a_id: number; b_id: number; a_name: string; b_name: string; a_members: number[] }>(em,
    `SELECT p.id, p.war_id, p.left_over, w.a_name, w.b_name, w.a_members FROM bym.alliance_war_prize p JOIN bym.alliance_war w ON w.id = p.war_id
      WHERE p.userid = ? AND p.collected_at IS NULL ORDER BY p.id`, [userid]);
  return rows.map((r) => ({
    id: Number(r.id),
    war_id: Number(r.war_id),
    rival: (Array.isArray(r.a_members) && r.a_members.map(Number).includes(userid)) ? r.b_name : r.a_name,
    left: Object.fromEntries(RESOURCES.map((k) => [k, Math.max(0, Math.floor(Number((r.left_over ?? {})[k]) || 0))])),
  }));
};

/** The chests behind some letters, for the mail window's Collect button: by the letter's id. */
export const prizesByMessage = async (userid: number, messageIds: string[]): Promise<Map<string, { id: number; collected: boolean; left: Record<string, number> }>> => {
  const out = new Map<string, { id: number; collected: boolean; left: Record<string, number> }>();
  if (!warEnabled() || !messageIds.length) return out;
  const rows = await sql<{ id: number; message_id: string; collected_at: Date | null; left_over: Record<string, number> }>(postgres.em,
    `SELECT id, message_id, collected_at, left_over FROM bym.alliance_war_prize WHERE userid = ? AND message_id IN (${messageIds.map(() => "?").join(", ")})`,
    [userid, ...messageIds]).catch(() => []);
  for (const r of rows) {
    out.set(String(r.message_id), { id: Number(r.id), collected: r.collected_at != null, left: Object.fromEntries(RESOURCES.map((k) => [k, Math.floor(Number((r.left_over ?? {})[k]) || 0)])) });
  }
  return out;
};

/**
 * A chest collected: as much of each resource as the main yard's storage has room for, written on its save in one
 * transaction (the save's row locked), the rest kept for another Collect. Answers what went in and what is left.
 */
export const collectPrize = async (user: User, prizeId: number) => {
  if (!warEnabled()) throw warErr("War chests aren't here.");
  const ceiling = await storageCeiling(user.userid);
  const result = await postgres.em.fork().transactional(async (em) => {
    const prize = (await sql<{ id: number; left_over: Record<string, number>; collected_at: Date | null }>(em,
      `SELECT id, left_over, collected_at FROM bym.alliance_war_prize WHERE id = ? AND userid = ? FOR UPDATE`, [prizeId, user.userid]))[0];
    if (!prize) throw warErr("That war chest isn't yours.");
    if (prize.collected_at) throw warErr("You've collected that war chest already.");
    const save = (await sql<{ resources: Record<string, unknown> | null }>(em, `SELECT resources FROM bym.save WHERE userid = ? AND type = ? FOR UPDATE`, [user.userid, BaseType.MAIN]))[0];
    if (!save) throw warErr("Your yard could not be found.");
    const res = save.resources ?? {};
    const gave: Record<string, number> = {};
    const left: Record<string, number> = {};
    for (const r of RESOURCES) {
      const cur = Math.max(0, Math.floor(Number(res[r]) || 0));
      const max = Math.max(0, Math.min(Math.floor(Number(res[`${r}max`]) || 0), Number.isFinite(ceiling) ? ceiling : Number.MAX_SAFE_INTEGER));
      const want = Math.max(0, Math.floor(Number((prize.left_over ?? {})[r]) || 0));
      gave[r] = Math.min(want, Math.max(0, max - cur));
      left[r] = want - gave[r];
    }
    if (!RESOURCES.some((r) => gave[r] > 0)) throw warErr("Your storage is full. Spend some, then collect your war chest.");
    let expr = "COALESCE(resources, '{}'::jsonb)";
    const params: unknown[] = [];
    for (const r of RESOURCES) {
      if (gave[r] <= 0) continue;
      expr = `jsonb_set(${expr}, '{${r}}', to_jsonb(FLOOR(COALESCE((resources->>'${r}')::numeric, 0)) + ?))`;
      params.push(gave[r]);
    }
    const wrote = await sql<{ resources: Record<string, unknown> }>(em, `UPDATE bym.save SET resources = ${expr} WHERE userid = ? AND type = ? RETURNING resources`, [...params, user.userid, BaseType.MAIN]);
    const done = RESOURCES.every((r) => left[r] <= 0);
    await sql(em, `UPDATE bym.alliance_war_prize SET left_over = CAST(? AS jsonb), collected_at = ${done ? "now()" : "NULL"} WHERE id = ?`, [JSON.stringify(left), prize.id]);
    return { gave, left, done, resources: wrote[0]?.resources ?? {} };
  });
  // (the request's own copy of the save, if loaded, must not later write back the amounts from before)
  const own = user.save && typeof user.save === "object" ? ((user.save as unknown as { resources?: Record<string, unknown> }).resources ?? null) : null;
  if (own && typeof own === "object") for (const r of RESOURCES) own[r] = result.resources[r];
  logger.info(`Blood Oath: ${user.username} collected war chest ${prizeId}: ${JSON.stringify(result.gave)}${result.done ? "" : " (some left)"}`);
  return { gave: result.gave, left: result.left, done: result.done };
};

// ---- the War tab

/** Alliances whose crests wear the war frame now: a war won (or drawn) with a prize in the last WAR_RULES.frameDays. */
let framesCache: { at: number; ids: number[] } = { at: 0, ids: [] };
export const warFrames = async (): Promise<number[]> => {
  if (!warEnabled()) return [];
  const now = getCurrentDateTime();
  if (now - framesCache.at < 60) return framesCache.ids;
  const since = now - WAR_RULES.frameDays * 86400;
  const rows = await sql<{ a_id: number; b_id: number; status: string; a_score: number; b_score: number }>(postgres.em,
    `SELECT a_id, b_id, status, a_score, b_score FROM bym.alliance_war WHERE status IN ('a', 'b', 'draw') AND ended_at > ?`, [since]).catch(() => []);
  const ids = new Set<number>();
  for (const r of rows) {
    const shares = warPrizes({ a_score: Number(r.a_score), b_score: Number(r.b_score) }, r.status as "a" | "b" | "draw");
    if (shares.a > 0) ids.add(Number(r.a_id));
    if (shares.b > 0) ids.add(Number(r.b_id));
  }
  framesCache = { at: now, ids: [...ids] };
  return framesCache.ids;
};

const sideView = (w: WarRow, side: "a" | "b") => ({
  id: side === "a" ? w.a_id : w.b_id,
  name: side === "a" ? w.a_name : w.b_name,
  crest: side === "a" ? w.a_crest : w.b_crest,
  image: side === "a" ? w.a_image : w.b_image,
  score: side === "a" ? w.a_score : w.b_score,
});

/** The War tab: the war now (scores, best attackers, the last attacks), past wars, Intel, chests, who watches. */
export const warState = async (user: User, alliance: Alliance) => {
  const em = postgres.em;
  const now = getCurrentDateTime();
  const war = await runningWarOf(alliance.id, em);
  let current: Record<string, unknown> | null = null;
  if (war) {
    const us = war.a_id === alliance.id ? "a" : "b";
    const them = us === "a" ? "b" : "a";
    const top = await sql<{ side: string; attacker_name: string; points: number; attacks: number }>(em,
      `SELECT side, max(attacker_name) AS attacker_name, sum(points)::int AS points, count(*)::int AS attacks FROM bym.alliance_war_attack
        WHERE war_id = ? GROUP BY side, attacker_userid ORDER BY sum(points) DESC, count(*) DESC`, [war.id]);
    const attacks = await sql<{ side: string; attacker_name: string; defender_name: string; yard_type: string; damage: number; points: number; at: Date; key: string | null }>(em,
      `SELECT a.side, a.attacker_name, a.defender_name, a.yard_type, a.damage, a.points, a.at,
              (SELECT r.key FROM bym.replay r WHERE r.attack_log_id = a.attack_log_id ORDER BY r.id DESC LIMIT 1) AS key
         FROM bym.alliance_war_attack a WHERE a.war_id = ? ORDER BY a.id DESC LIMIT 10`, [war.id]);
    const best = (side: string) => top.filter((t) => t.side === side).slice(0, 5).map((t) => ({ name: t.attacker_name, points: Number(t.points), attacks: Number(t.attacks) }));
    current = {
      id: war.id,
      tier: war.tier,
      started_at: war.started_at,
      ends_at: war.ends_at,
      challenger: war.a_id === alliance.id,
      us: { ...sideView(war, us), top: best(us) },
      them: { ...sideView(war, them), top: best(them) },
      attacks: attacks.map((a) => ({
        ours: a.side === us,
        attacker: a.attacker_name,
        defender: a.defender_name,
        yard: a.yard_type,
        damage: Number(a.damage),
        points: Number(a.points),
        at: Math.floor(new Date(a.at).getTime() / 1000),
        replay: a.key ?? null,
      })),
    };
  }
  const past = (await sql(em,
    `SELECT * FROM bym.alliance_war WHERE (a_id = ? OR b_id = ?) AND status <> 'running' ORDER BY id DESC LIMIT 10`, [alliance.id, alliance.id])).map(asWar);
  const tally = (await sql<{ won: number; lost: number; drawn: number }>(em,
    `SELECT count(*) FILTER (WHERE (status = 'a' AND a_id = ?) OR (status = 'b' AND b_id = ?))::int AS won,
            count(*) FILTER (WHERE (status = 'b' AND a_id = ?) OR (status = 'a' AND b_id = ?))::int AS lost,
            count(*) FILTER (WHERE status = 'draw')::int AS drawn
       FROM bym.alliance_war WHERE (a_id = ? OR b_id = ?) AND status <> 'running'`,
    [alliance.id, alliance.id, alliance.id, alliance.id, alliance.id, alliance.id]))[0] ?? { won: 0, lost: 0, drawn: 0 };
  const history = past.map((w) => {
    const us = w.a_id === alliance.id ? "a" : "b";
    const res = w.status === "draw" || w.status === "none" ? w.status : w.status === us ? "won" : "lost";
    return { id: w.id, rival: us === "a" ? w.b_name : w.a_name, us: us === "a" ? w.a_score : w.b_score, them: us === "a" ? w.b_score : w.a_score, result: res, ended_at: w.ended_at, tier: w.tier };
  });
  const watchers = await sql<{ name: string }>(em,
    `SELECT a.name FROM bym.alliance_powerup p JOIN bym.alliance a ON a.id = p.alliance_id WHERE p.powerup = ? AND p.active AND p.end_time > ? AND p.target = ?`,
    [IN, now, alliance.id]);
  return {
    war: current,
    history: { won: Number(tally.won), lost: Number(tally.lost), drawn: Number(tally.drawn), wars: history },
    intel: await intelView(alliance.id, em),
    watched_by: watchers.map((w) => w.name),
    prizes: await myPrizes(user.userid, em),
    frames: await warFrames(),
    rules: { ...WAR_RULES },
  };
};

/** What Intel Network shows, while it runs: the watched alliance's running power-ups and its members' yards. */
const intelView = async (allianceId: number, em: Em) => {
  const now = getCurrentDateTime();
  const own = (await sql<{ target: number | null; end_time: number }>(em,
    `SELECT target, end_time FROM bym.alliance_powerup WHERE alliance_id = ? AND powerup = ? AND active AND end_time > ?`, [allianceId, IN, now]))[0];
  const targetId = Number(own?.target) || 0;
  if (!targetId) return null;
  const target = await em.findOne(Alliance, { id: targetId });
  if (!target) return null;
  const powerups = await sql<{ powerup: string; tier: number; end_time: number }>(em,
    `SELECT powerup, tier, end_time FROM bym.alliance_powerup WHERE alliance_id = ? AND active AND end_time > ? ORDER BY end_time`, [targetId, now]);
  const yards = await sql<{ userid: number; username: string; type: string; protected: number; x: number | null; y: number | null; ua: boolean }>(em,
    `SELECT u.userid, u.username, s.type, s.protected, c.x, c.y,
            (s.attackid <> 0 AND COALESCE((s.attacks->-1->>'starttime')::bigint, 0) > ?) AS ua
       FROM bym."user" u JOIN bym.save s ON s.saveuserid = u.userid AND s.type IN ('main', 'outpost')
       LEFT JOIN bym.world_map_cell c ON c.cellid = s.cell_cellid
      WHERE u.alliance_id = ? ORDER BY lower(u.username), s.type, s.basesaveid`, [now - 7 * 60, targetId]);
  const members = new Map<number, { name: string; yards: unknown[] }>();
  for (const y of yards) {
    const m = members.get(Number(y.userid)) ?? { name: y.username, yards: [] };
    m.yards.push({ type: y.type, x: y.x, y: y.y, protected_until: Number(y.protected) > now ? Number(y.protected) : 0, under_attack: y.ua ? 1 : 0 });
    members.set(Number(y.userid), m);
  }
  return {
    target: { id: target.id, name: target.name, crest: target.crest ?? null, image: Number(target.image) || 1 },
    ends: Number(own.end_time),
    powerups: powerups.map((p) => ({ type: p.powerup, tier: Number(p.tier) || 1, ends: Number(p.end_time) })),
    members: [...members.values()],
  };
};

/** The alliances the Blood Oath can be sworn against now: same world, not at war, not recovering, not lately fought. */
export const warTargets = async (alliance: Alliance) => {
  const em = postgres.em;
  const now = getCurrentDateTime();
  const rows = await sql<{ id: number; name: string; tag: string | null; crest: string | null; image: number; members: number }>(em,
    `SELECT a.id, a.name, a.tag, a.crest, a.image, (SELECT count(*) FROM bym."user" u WHERE u.alliance_id = a.id)::int AS members
       FROM bym.alliance a WHERE a.id <> ? AND a.world_id = ? AND a.map_version = ? ORDER BY lower(a.name) LIMIT 500`,
    [alliance.id, alliance.world_id, alliance.map_version]);
  const out = [];
  for (const r of rows) {
    if (!Number(r.members)) continue;
    let why = "";
    try {
      await checkWarTarget(alliance, Number(r.id), true, em);
    } catch (e) {
      why = e instanceof Error ? e.message : "";
    }
    out.push({ id: Number(r.id), name: r.name, tag: r.tag ?? "", crest: r.crest ?? null, image: Number(r.image) || 1, members: Number(r.members), why });
  }
  // (Intel Network's choices when not at war: the alliances flagged Foe, wherever they are)
  const foes = await sql<{ id: number; name: string; tag: string | null }>(em,
    `SELECT a.id, a.name, a.tag FROM bym.alliance_relationship r JOIN bym.alliance a ON a.id = r.target_alliance_id
      WHERE r.alliance_id = ? AND r.relationship = ? ORDER BY lower(a.name)`, [alliance.id, AllianceStance.HOSTILE]);
  const war = await runningWarOf(alliance.id, em);
  return { alliances: out, foes: foes.map((f) => ({ id: Number(f.id), name: f.name, tag: f.tag ?? "" })), war: war ? { rival: war.a_id === alliance.id ? war.b_id : war.a_id, name: war.a_id === alliance.id ? war.b_name : war.a_name } : null, now };
};

// ---- the top bar, the map

/** For runningPowerups: a running Blood Oath's war (the rival and the scores) and Intel Network's target. */
export const runningExtras = async (allianceId: number): Promise<{ war: { rival: string; us: number; them: number; ends: number } | null; intel: number }> => {
  if (!warEnabled()) return { war: null, intel: 0 };
  const war = await runningWarOf(allianceId, postgres.em.fork());
  return {
    war: war ? { rival: war.a_id === allianceId ? war.b_name : war.a_name, us: war.a_id === allianceId ? war.a_score : war.b_score, them: war.a_id === allianceId ? war.b_score : war.a_score, ends: war.ends_at } : null,
    intel: await intelTargetOf(allianceId, postgres.em.fork()),
  };
};

/** The war power-ups' names for the Power-ups tab's rows (whom a run, or a planned start, is aimed at). */
export const withTargetNames = async <T extends { type: string; target?: number | null; plan_target?: number | null }>(rows: T[]): Promise<(T & { target_name: string; plan_target_name: string })[]> => {
  const ids = [...new Set(rows.flatMap((r) => [Number(r.target) || 0, Number(r.plan_target) || 0]).filter((n) => n > 0))];
  const names = new Map<number, string>();
  if (ids.length) {
    const found = await sql<{ id: number; name: string }>(postgres.em, `SELECT id, name FROM bym.alliance WHERE id IN (${ids.map(() => "?").join(", ")})`, ids);
    for (const f of found) names.set(Number(f.id), f.name);
  }
  return rows.map((r) => ({ ...r, target_name: names.get(Number(r.target) || 0) ?? "", plan_target_name: names.get(Number(r.plan_target) || 0) ?? "" }));
};

