import { sendAlert } from "../admin/alerts.js";
import { postgres } from "../../server.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";
import { logger } from "../../utils/logger.js";
import { isTestMode } from "../admin/testMode.js";
import type { User } from "../../database/models/user.model.js";

/**
 * Inferno-only (9 October, the user's: "I want to have automatic cheat detection but with absolutely no false
 * positives. I want the reports to show up in the reports section for admins. Build a thorough anticheat.").
 *
 * Every rule here is a thing the game itself can never send: a field the game has no code to send, a number the
 * game can't reach whatever happens (lag, a lost answer sent again, a tab left in the background, a phone locked),
 * a clock running ahead of the server's. The limits have room to spare on top of the most a fair game can do, so a
 * finding is proof of a changed game or forged requests, never bad luck. Each finding is kept with that proof
 * (bym.cheat_report) and shown in the admin panel's Reports tab; nobody is punished automatically. Requests that
 * would gain something from it are also refused, or the impossible part left out (infernoOnlyConfig.anticheat.refuse).
 *
 * Players in admin test mode are never checked (their game is meant to do impossible things), nor are Designer
 * drafts, Hellgate Defense arenas or Siege yards (the server keeps nothing their game sends).
 */

export interface CheatRule {
  title: string;
  /** Why a fair game can't do it, for the admin reading the report. */
  why: string;
  /**
   * (3 December) "client": a sign that the player isn't using this server's published browser game
   * (clientChecks.ts). Unlike the others a sign, not proof, and never refused: the panel says so.
   */
  kind?: "client";
}

export const CHEAT_RULES: Record<string, CheatRule> = {
  save_unknown_fields: {
    title: "Save with fields the game never sends",
    why: "The game only ever sends a fixed list of fields with a yard save (BASE.SaveB). These came with fields outside that list (some, like the store record, outposts or home cell, would change what the server checks). The fields were not taken.",
  },
  clock_ahead: {
    title: "Game clock ahead of the server",
    why: "The game's clock starts from the server's time when the yard loads and counts seconds of real time from then, so it can only be behind the server, never ahead. A clock minutes ahead is a game running faster than real time (a speed hack), which makes timers and production run faster.",
  },
  resources_from_nowhere: {
    title: "Resources out of nowhere",
    why: "A save adds at most what the yard's storage holds (the game never funds past it, and a few saves resent after failures at most add up); this one added many times more than any yard of this player can store. The resources were not added.",
  },
  building_over_max_level: {
    title: "Building above its highest level",
    why: "A building was raised past the highest level the game's own building table has for it (read from the game itself: client-web/tools/anticheat/dump-building-props.mjs), which no upgrade, instant finish or kit can do.",
  },
  building_over_max_calcification: {
    title: "Building calcified past its highest level",
    why: "A building's calcification (its `fort` in the save) was raised past what the game's building table offers for it: four levels for the main yard's defensive towers, Resource Pods and Under Hall, none for anything else or in outposts. The game never sends that.",
  },
  mushroom_forged: {
    title: "Shiny wart forged",
    why: "The game sends a wart's shiny one wart at a time (more is refused by the game itself), and warts only grow in the main yard, one every 4.8 hours (3 times as fast in a Wart Bloom), 10 at most at once. More than that was claimed. The shiny was not paid.",
  },
  purchase_bad_quantity: {
    title: "Purchase of zero or fewer",
    why: "The game never sends a purchase of zero or a negative number (it refuses one itself before saving). A negative one takes items out of the store record, which lets a quest's Shiny be claimed again. The purchase was not taken.",
  },
  attack_save_without_attack: {
    title: "Attack save with no attack started",
    why: "Every attack the game makes starts with the server loading the yard to attack, which writes the attack log. This save wrote to a yard as an attack with no attack started on it by this player in the last two hours. The save was refused.",
  },
  loot_beyond_yard: {
    title: "More loot than the yard held",
    why: "Loot comes out of what the attacked yard holds: its resources (never more than it can store) and what its harvesters can hold. This attack brought back more than ten times all the yard could ever hold, past the low-level bonus and saves resent after failures. A wild (server-made) yard: more than twice what it holds now, less what this player took from it in the last 12 hours. On Map Room 3, also any loot from an attack that listed no monsters and fired no catapult (noArmy). The loot was not added.",
  },
  map_room_3_cost: {
    title: "Map Room 3 attack payment from an Inferno game",
    why: "Map Room 3 (and its attack payment, which the server takes from the request) does not exist in the Inferno: the game can't be on it. The attack was refused.",
  },
  negative_price: {
    title: "Negative or invalid price",
    why: "The game always sends a price of zero or more (a takeover, a move). A negative price would have added resources instead of taking them. The request was refused.",
  },
  legacy_save_route: {
    title: "Yard saved through the old Inferno save route",
    why: "The Inferno-only game saves its own yards to /base/save; it never sends its own yard to the old Inferno route (/api/.../bm/base/save), which has fewer checks. The save was refused.",
  },
  arcade_score_impossible: {
    title: "Impossible Devil's Arcade score",
    why: "The score is far past what anyone can score in the time the run took (five times the arcade's own limit for that time, and growing with it), or a Valgos Golf score better than nine holes allow. Scores past the arcade's limits are refused anyway; this one was sent by something other than the game.",
  },
  hellgate_too_fast: {
    title: "Hellgate Defense waves faster than they come",
    why: "Each wave's monsters come one after the other, a fixed time apart, and a wave is only over once the last has come; even at double speed the waves claimed take at least twice the time the run took. The waves were cut down to what the time allows.",
  },
  // (3 December, evening: progressChecks.ts, what the base game's web client's debug menu does, against the yard as
  // the server holds it. Reported only: nothing is refused or taken away.)
  game_speed: {
    title: "Game running faster than real time",
    why: "The game counts the seconds it has run since its last save, one a second, and sends them with each save. This save said more had passed than really had since the player's last save reached the server (with a quarter to spare and two minutes more, for a slow save): a speed hack or a changed clock, which also finishes timers and piles up production early.",
  },
  building_level_jump: {
    title: "Building up several levels at once",
    why: "An upgrade is one level, and each takes its own time or Shiny. A building three or more levels higher than the server had it, in one save, is a changed game setting levels. Not when Shiny was spent in that yard in the last few minutes (instant upgrades made quickly).",
  },
  building_finished_early: {
    title: "Building finished long before its time",
    why: "A build, upgrade or calcification finished (or was cut short) far sooner than its countdown allows, after the free last 10 minutes and the most visitors' help can take off, with no Shiny spent in that yard in the last few minutes, or with far less Shiny than the game asks for that finish. Finish everything / Instant mode in a changed game, or a speed hack.",
  },
  building_over_limit: {
    title: "More buildings than the Under Hall allows",
    why: "Each kind of building has a limit for the Under Hall's level, and the game itself takes any extras out when it loads the yard, so it never saves more. This save had more of a kind than the limit, and more than the yard had before: built past the limits by a changed game.",
  },
  monsters_over_housing: {
    title: "More monsters than the Compound holds",
    why: "The monsters a yard keeps fit in its Compound. This save's took more than two and a half times what its Compound holds at its level (room for every housing boost), and more than the yard had before: monsters added by a changed game.",
  },
  champion_impossible: {
    title: "Champion past what it can be",
    why: "A champion goes up one level at a time, never past level 6, and new ones come one at a time. This save had a champion past level 6, two or more levels higher than the server had it, or two or more new champions at once (a jump of levels not counted when Shiny was spent lately).",
  },
  academy_level_jump: {
    title: "Monster trained several levels at once",
    why: "Each Academy level is a training of its own, with its timer. A monster two or more levels higher than the server had it, in one save, with no Shiny spent in that yard in the last few minutes, is a changed game.",
  },
  storage_raised: {
    title: "Storage limit raised by the game",
    why: "The game sends the yard's storage limits with its resources. These were higher than the yard's last save said, and more than this player's own storage could reach: every Storage Silo at its best, their Improved Packing, each of their outposts (the most they had in the last two days) and the Devil's Contract's seal. A changed game raising the limit.",
  },
  resources_over_storage: {
    title: "Resources raised past any storage",
    why: "The game stops adding resources at the storage limit. This save added resources past the most this player's own storage could reach (every Storage Silo at its best, their Improved Packing, each of their outposts, the Devil's Contract's seal), with a million to spare; for a player already over it (loot, outposts lost), more than a million more in one save.",
  },
  attack_too_fast: {
    title: "Yard knocked down faster than any attack can",
    why: "More of the yard's buildings knocked down in this attack (walls and traps aside, and not counting those already down from an earlier attack) than the time since it began allows: 5, and 4 more a second. The fastest fair attacks on this server knock down about 1.6 a second. A small yard or one already flattened never counts. A changed game winning the attack, or a speed hack.",
  },
  mr3_takeover_implausible: {
    title: "Map Room 3 place taken by an attack that doesn't look like one",
    why: "A Map Room 3 place was taken with a save whose building health didn't cover the place (most buildings hurt, a third down), or sooner after the attack began than any attack can flatten it (5 buildings and 4 more a second; 3 or more take at least 2 seconds and half a second each), or by an attack that listed no monsters. The fastest real capture seen took 31 seconds. A script taking places without fighting. While the takeover gate is off, the place is still taken.",
  },
  attack_monsters_not_owned: {
    title: "Attack brought back monsters the attacker never had",
    why: "An attack's last save says which monsters came back, and those become the attacker's. This one had more of a kind than all the attacker's yards held, or a count below none: monsters flung that weren't theirs.",
  },
  attack_champion_not_owned: {
    title: "Attack with a champion the attacker doesn't have",
    why: "The champion an attack sends back becomes the attacker's. This one is a kind the attacker doesn't have, or a higher level than theirs.",
  },
  score_impossible: {
    title: "Points or yard value no yard can have",
    why: "A save's points or yard value weren't a plain number of at most 15 digits (the highest real points are in the trillions): a changed game setting them. The save kept the old ones (a value like this once broke every alliance page).",
  },
  // (3 December, clientChecks.ts: the game client a player signs in with. Signs, not proof; nothing refused.)
  client_not_ours: {
    title: "Signed in with another game client",
    why: "A sign, not proof. The sign-in carried nothing this server's browser game always sends, so it came from another client: most likely the original Backyard Monsters Refitted launcher (or another server's game), or a program of its own. The evidence has the user agent and the version it sent.",
    kind: "client",
  },
  client_unknown_build: {
    title: "Game build this server never published",
    why: "A sign, not proof. The game said it is a build this server never published: newer than the published one, or between two published builds without being one of them. A copy built from the source (GitHub) or changed by hand does that; so could an admin's test build, but staff are never checked.",
    kind: "client",
  },
  client_bad_signature: {
    title: "Game build without its secret",
    why: "A sign, close to proof. Every release build carries a secret of its own that never goes to GitHub, and signs the sign-in with it. This one claimed a published build but its signature was missing or wrong (the evidence says which): a copy built from the source, a changed game, or a script copying a real game's requests. Someone determined can dig the secret out of the published game, so a clean record is not proof either.",
    kind: "client",
  },
  client_not_browser: {
    title: "Signed in from something that isn't a browser",
    why: "A sign, not proof. The game is only played in a browser, and browsers say who they are and add Sec-Fetch headers to the game's requests that no page can take off. This sign-in had a tool's user agent (curl, Python, ...), a desktop app's (Electron), none, or a modern browser's without those headers: a script, a bot or a program of its own. A very unusual browser setup could do it too: look at the user agent.",
    kind: "client",
  },
  client_foreign_origin: {
    title: "Game run from another site's page",
    why: "A sign, not proof. The browser said the game's sign-in came from a page that isn't this server's: a copy of the game hosted on another site, or saved to disk and opened from there. The evidence has the page it came from.",
    kind: "client",
  },
};

export type CheatRuleId = keyof typeof CHEAT_RULES;

export const anticheatOn = () => infernoOnlyConfig.enabled && infernoOnlyConfig.anticheat?.enabled !== false;
export const anticheatRefuses = () => anticheatOn() && infernoOnlyConfig.anticheat?.refuse !== false;

/** Whether this player is checked at all (not in admin test mode). */
export const checked = async (user: User | null | undefined) => {
  if (!anticheatOn() || !user) return false;
  try {
    return !(await isTestMode(user));
  } catch {
    return false;
  }
};

const SAMPLES = 5;

/**
 * A finding: added to the player's open report for the rule (or a new one), with its proof. Never throws: a
 * failure to write it leaves the request as it was.
 */
export const flagCheat = async (
  who: { userid: number; username?: string },
  rule: CheatRuleId,
  evidence: Record<string, unknown>,
  opts: { refused?: boolean } = {},
): Promise<void> => {
  if (!anticheatOn()) return;
  const proof = { at: new Date().toISOString(), ...evidence };
  try {
    // (21 December: cut at 4,000 characters it was no JSON any more, and a NUL character is none to Postgres: the
    // report wasn't kept at all) the long proof kept as text, its start
    let json = JSON.stringify(proof, (_, v) => (typeof v === "string" ? v.replace(/\0/g, "").toWellFormed() : v));
    if (json.length > 4000) json = JSON.stringify({ at: proof.at, baseid: evidence.baseid, yard: evidence.yard, cut: json.slice(0, 3000).toWellFormed() });
    const refused = opts.refused ? 1 : 0;
    const rows = await postgres.em.getConnection().execute(
      `INSERT INTO bym.cheat_report (userid, username, rule, count, refused, evidence, samples)
       VALUES (?, ?, ?, 1, ?, CAST(? AS jsonb), jsonb_build_array(CAST(? AS jsonb)))
       ON CONFLICT (userid, rule) WHERE status = 'open' DO UPDATE SET
         count = bym.cheat_report.count + 1,
         refused = bym.cheat_report.refused + EXCLUDED.refused,
         last_at = now(),
         username = CASE WHEN EXCLUDED.username <> '' THEN EXCLUDED.username ELSE bym.cheat_report.username END,
         evidence = EXCLUDED.evidence,
         samples = (SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) FROM (
             SELECT x FROM jsonb_array_elements(bym.cheat_report.samples || EXCLUDED.evidence) WITH ORDINALITY t(x, n)
             ORDER BY n DESC LIMIT ${SAMPLES}) s)
       RETURNING id, count`,
      [who.userid, who.username ?? "", rule, refused, json, json],
      "all",
    ) as { id: number; count: number }[];
    // (QoL #268: a new report, to the operator's channel)
    if (Number(rows?.[0]?.count) === 1) sendAlert("cheat", `cheat detection: ${CHEAT_RULES[rule]?.title ?? rule} by ${who.username || "#" + who.userid} (report ${rows[0].id})`);
    logger.warn(`Anticheat: ${CHEAT_RULES[rule]?.title ?? rule}: ${who.username ?? ""} (#${who.userid})${opts.refused ? ", refused" : ""}: ${json.slice(0, 300)}`);
  } catch (e) {
    logger.error(`Anticheat: could not record ${rule} for #${who.userid}: ${e}`);
  }
};

/** The admin panel's list: open reports (or dismissed ones), newest first, with each rule's title and reason. */
export const listCheatReports = async (status: "open" | "dismissed" = "open", limit = 200) => {
  const rows = (await postgres.em.getConnection().execute(
    `SELECT c.*, COALESCE(NULLIF(c.username, ''), u.username) AS name, u.banned FROM bym.cheat_report c LEFT JOIN bym."user" u ON u.userid = c.userid
      WHERE c.status = ? ORDER BY c.last_at DESC LIMIT ?`,
    [status, limit],
    "all",
  )) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: Number(r.id),
    userid: Number(r.userid),
    username: String(r.name ?? r.username ?? ""),
    banned: Boolean(r.banned),
    rule: String(r.rule),
    title: CHEAT_RULES[String(r.rule)]?.title ?? String(r.rule),
    why: CHEAT_RULES[String(r.rule)]?.why ?? "",
    kind: CHEAT_RULES[String(r.rule)]?.kind ?? "",
    count: Number(r.count),
    refused: Number(r.refused),
    first: r.first_at,
    last: r.last_at,
    evidence: r.evidence,
    samples: r.samples,
    reviewedBy: r.reviewed_by ?? null,
    reviewedAt: r.reviewed_at ?? null,
  }));
};

/** An admin has looked: the report is closed (a new finding opens a new one). */
export const dismissCheatReport = async (id: number, admin: string) => {
  const rows = (await postgres.em.getConnection().execute(
    `UPDATE bym.cheat_report SET status = 'dismissed', reviewed_by = ?, reviewed_at = now() WHERE id = ? AND status = 'open' RETURNING userid, username, rule, count`,
    [admin, id],
    "all",
  )) as { userid: number; username: string; rule: string; count: number }[];
  return rows[0] ?? null;
};

/** A player's open reports (the admin panel's player card). */
export const openCheatsOf = async (userid: number) =>
  (await postgres.em.getConnection().execute(
    `SELECT rule, count, last_at FROM bym.cheat_report WHERE userid = ? AND status = 'open' ORDER BY last_at DESC`,
    [userid],
    "all",
  )) as { rule: string; count: number; last_at: string }[];
