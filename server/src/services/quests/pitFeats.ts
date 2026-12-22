import { postgres } from "../../server.js";
import { logger } from "../../utils/logger.js";

/**
 * Inferno-only: what the quest book counts of a player's bets in the Brimstone Pit (questProgress.ts): the rounds by
 * game, the jackpots, and (8 October) the feats: a blackjack, a split's two hands won, the most right guesses in one
 * Higher or Lower game, The Undertaker's Offer kept to the end / a deal / a deal below what the coffin held / 5x from
 * the coffin, Devil's Dice banked after 5 throws or more, Balthazar's Ascent above 10x, King Wormzer won on, the Derby
 * won on the field's longest odds, Moloch's Favor days in a row, 10 rounds lost in a row and a round won after that.
 *
 * (22 December) Every bet changed the bets' signature, and the book then read every bet the player ever made again (0.4
 * seconds of the database, 260 MB looked through, for a player with 21,000). A bet settled or given back never changes
 * again: what the bets up to the first one still open came to is kept (`Kept`), and only those after it are read.
 */

const sql = <T = Record<string, unknown>>(query: string, params: unknown[]) =>
  // (on a connection of its own, outside any transaction of the caller's: a failed query there would end it)
  postgres.em.getConnection().execute<T[]>(query, params, "all");

/** Feats that add up over the bets, and the one that is the best of any (hilo_best). */
const SUMS = ["bj_natural", "bj_split2", "deal_keep", "deal_deal", "deal_under", "deal_top", "dice_brave", "ascent_10", "roulette_king", "derby_long"] as const;
const DAY = 86_400_000;

interface Totals {
  /** The bets counted: all of them, those settled and those given back ("5|4|1"), as the check of the kept ones finds them. */
  bets: [all: number, settled: number, refunded: number];
  /** Rounds by game (`pit_<game>`), those given back left out. */
  games: Record<string, number>;
  jackpots: number;
  sums: Record<string, number>;
  hiloBest: number;
  /** Moloch's Favor: the days it was played (UTC, "2026-12-22"). */
  favorDays: Set<string>;
  /** Rounds lost in a row up to now, the most ever, and the runs of 10 or more with a win after them. */
  losing: number;
  longest: number;
  comebacks: number;
}

interface Kept {
  /** The bets up to this id are all settled or given back, and counted in `totals`. */
  upto: string;
  /** When they were last looked at whole: not the number by status they had, and they are counted again. */
  checkedAt: number;
  totals: Totals;
  /** How the bets after them looked, and the values worked out from all. */
  sig: string;
  v: Record<string, number>;
}

const nothing = (): Totals => ({ bets: [0, 0, 0], games: {}, jackpots: 0, sums: {}, hiloBest: 0, favorDays: new Set(), losing: 0, longest: 0, comebacks: 0 });
const copyOf = (t: Totals): Totals => ({ ...t, bets: [...t.bets], games: { ...t.games }, sums: { ...t.sums }, favorDays: new Set(t.favorDays) });

/** Adds the bets after `from`, up to `to` (ids), to `t`: ranges one after another, in order. False: the feats could not be read. */
const add = async (userid: number, t: Totals, from: string, to: string): Promise<boolean> => {
  const range = [userid, from, to];
  const [plain] = await sql<{ bets: number[]; games: Record<string, number> | null; jackpots: number; rounds: string | null }>(
    `SELECT (SELECT jsonb_build_array(count(*), count(*) FILTER (WHERE status = 'settled'), count(*) FILTER (WHERE status = 'refunded')) FROM bym.casino_bet WHERE user_id = ? AND id > ? AND id <= ?) AS bets,
            (SELECT jsonb_object_agg(g.game, g.n) FROM (SELECT game, count(*) AS n FROM bym.casino_bet WHERE user_id = ? AND id > ? AND id <= ? AND status <> 'refunded' GROUP BY game) g) AS games,
            (SELECT count(*)::int FROM bym.casino_bet WHERE (outcome->>'line') = 'jackpot' AND user_id = ? AND id > ? AND id <= ? AND status <> 'refunded' AND game IN ('slots', 'fortune', 'favor')) AS jackpots,
            (SELECT string_agg(CASE WHEN payout > stake THEN 'w' ELSE 'l' END, '' ORDER BY id) FROM bym.casino_bet WHERE user_id = ? AND id > ? AND id <= ? AND status = 'settled' AND game <> 'favor') AS rounds`,
    [...range, ...range, ...range, ...range]
  );
  t.bets = t.bets.map((n, i) => n + Number(plain?.bets[i] ?? 0)) as Totals["bets"];
  for (const [game, n] of Object.entries(plain?.games ?? {})) t.games[game] = (t.games[game] ?? 0) + Number(n);
  t.jackpots += Number(plain?.jackpots ?? 0);
  // (rounds: a win pays more than the stake; a push, or less, is no win)
  for (const c of plain?.rounds ?? "") {
    if (c === "w") {
      if (t.losing >= 10) t.comebacks++;
      t.losing = 0;
    } else {
      t.losing++;
      if (t.losing > t.longest) t.longest = t.losing;
    }
  }
  try {
    const [r] = await sql<Record<string, number | null> & { favor: string[] | null }>(
      `SELECT
         count(*) FILTER (WHERE status = 'settled' AND game = 'blackjack' AND EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(outcome->'hands', '[]'::jsonb)) h WHERE h->>'result' = 'blackjack'))::int AS bj_natural,
         count(*) FILTER (WHERE status = 'settled' AND game = 'blackjack' AND jsonb_array_length(COALESCE(outcome->'hands', '[]'::jsonb)) = 2
                           AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(outcome->'hands') h WHERE COALESCE(h->>'result', '') <> 'win'))::int AS bj_split2,
         count(*) FILTER (WHERE status = 'settled' AND game = 'deal' AND outcome->>'end' IN ('keep', 'swap'))::int AS deal_keep,
         count(*) FILTER (WHERE status = 'settled' AND game = 'deal' AND outcome->>'end' = 'deal')::int AS deal_deal,
         count(*) FILTER (WHERE status = 'settled' AND game = 'deal' AND outcome->>'end' = 'deal'
                           AND (outcome->>'multiplier')::numeric < (outcome->'prizes'->>((outcome->>'kept')::int))::numeric)::int AS deal_under,
         count(*) FILTER (WHERE status = 'settled' AND game = 'deal' AND outcome->>'end' IN ('keep', 'swap') AND (outcome->>'multiplier')::numeric >= 5)::int AS deal_top,
         count(*) FILTER (WHERE status = 'settled' AND game = 'dice' AND outcome->>'cashed' IS NOT NULL AND (outcome->>'at')::int >= 5)::int AS dice_brave,
         count(*) FILTER (WHERE status = 'settled' AND game = 'ascent' AND outcome->>'cashed' IS NOT NULL AND (outcome->>'cashed')::numeric > 10)::int AS ascent_10,
         count(*) FILTER (WHERE status = 'settled' AND game = 'roulette' AND payout > 0 AND outcome->>'monster' = 'wormzer')::int AS roulette_king,
         max(CASE WHEN status = 'settled' AND game = 'hilo' THEN (SELECT count(*) FROM jsonb_array_elements(COALESCE(outcome->'guesses', '[]'::jsonb)) g
                                            WHERE g->>0 <> 'skip' AND g->>1 = 'true') END)::int AS hilo_best,
         array_agg(DISTINCT to_char(created_at AT TIME ZONE 'utc', 'YYYY-MM-DD')) FILTER (WHERE game = 'favor') AS favor,
         (SELECT count(*)::int FROM bym.casino_bet b JOIN bym.casino_round r ON r.id = b.round_id
           WHERE b.user_id = ? AND b.id > ? AND b.id <= ? AND b.game = 'derby' AND b.status = 'settled' AND b.payout > 0
             AND (b.outcome->>'odds')::numeric >= (SELECT max((x->>'odds')::numeric) FROM jsonb_array_elements(r.params->'runners') x)) AS derby_long
       FROM bym.casino_bet WHERE user_id = ? AND id > ? AND id <= ? AND game IN ('blackjack', 'deal', 'dice', 'ascent', 'roulette', 'hilo', 'favor')`,
      [...range, ...range]
    );
    for (const k of SUMS) t.sums[k] = (t.sums[k] ?? 0) + (Number(r?.[k] ?? 0) || 0);
    t.hiloBest = Math.max(t.hiloBest, Number(r?.hilo_best ?? 0) || 0);
    for (const d of r?.favor ?? []) t.favorDays.add(d);
    return true;
  } catch (err) {
    logger.warn(`Quests: the Pit's values for player #${userid}: ${err}`);
    return false;
  }
};

/** The most days in a row. */
const longestRun = (days: Set<string>): number => {
  let run = 0, best = 0, prev = 0;
  for (const d of [...days].sort()) {
    const at = Date.parse(`${d}T00:00:00Z`);
    run = prev && at - prev === DAY ? run + 1 : 1;
    best = Math.max(best, run);
    prev = at;
  }
  return best;
};

const valuesOf = (t: Totals, feats: boolean): Record<string, number> => {
  const v: Record<string, number> = { pit_rounds: 0 };
  for (const [game, n] of Object.entries(t.games)) {
    v[`pit_${game}`] = n;
    v.pit_rounds += n;
  }
  v.pit_jackpot = t.jackpots;
  if (!feats) return v;
  for (const k of SUMS) v[k] = t.sums[k] ?? 0;
  v.hilo_best = t.hiloBest;
  v.favor_streak = longestRun(t.favorDays);
  v.pit_lose10 = t.longest >= 10 ? 1 : 0;
  v.pit_comeback = t.comebacks;
  return v;
};

const kept = new Map<number, Kept>();
/** How often a player's kept bets are looked at as well (nothing in the game changes one: an edit by hand would be seen then). */
const CHECK_MS = 10 * 60_000;

/** One look at a player's bets: `upto`, what is kept (their last id), and whether the kept ones are looked at too. */
export interface PitPlan {
  upto: string;
  all: boolean;
}
export const pitPlan = (userid: number): PitPlan => {
  const k = kept.get(userid);
  return k ? { upto: k.upto, all: Date.now() - k.checkedAt >= CHECK_MS } : { upto: "0", all: true };
};

const marks = (where: string) => `concat_ws('|', count(*) FILTER (WHERE ${where}), max(id) FILTER (WHERE ${where}), max(settled_at) FILTER (WHERE ${where}), count(*) FILTER (WHERE status = 'settled' AND ${where}), count(*) FILTER (WHERE status = 'refunded' AND ${where}))`;

/** The look itself, from the bets' index alone (casino_bet_ledger_idx). */
export const pitLook = (userid: number, plan: PitPlan): [query: string, params: unknown[]] => [
  `SELECT ${marks("id > p.upto")} AS sig, concat_ws('|', count(*) FILTER (WHERE id <= p.upto), count(*) FILTER (WHERE status = 'settled' AND id <= p.upto), count(*) FILTER (WHERE status = 'refunded' AND id <= p.upto)) AS look, coalesce(max(id), min(p.upto), 0)::text AS last,
          coalesce(min(id) FILTER (WHERE status NOT IN ('settled', 'refunded')) - 1, max(id), 0)::text AS final
     FROM bym.casino_bet, (SELECT ?::bigint AS upto) p WHERE user_id = ? AND id > ?`,
  [plan.upto, userid, plan.all ? "0" : plan.upto],
];

export interface PitLook {
  /** How the bets after the kept ones look; the kept ones' number by status (when looked at: Totals.bets). */
  sig: string;
  look: string;
  /** The newest bet, and the newest with none open at or before it. */
  last: string;
  final: string;
}

/** The Pit's values, from what is kept and the bets since; `look` was read by `plan`. */
export const pitValues = async (userid: number, look: PitLook, plan: PitPlan): Promise<Record<string, number>> => {
  let k = kept.get(userid);
  // (another request moved it on meanwhile: this look was at other bets)
  if (k && k.upto !== plan.upto) {
    plan = pitPlan(userid);
    [look] = await sql<PitLook>(...pitLook(userid, plan));
  }
  if (k && plan.all) {
    if (k.totals.bets.join("|") === look.look) k.checkedAt = Date.now();
    else {
      // (one of the kept bets isn't as it was: all of them counted again)
      kept.delete(userid);
      k = undefined;
      plan = pitPlan(userid);
      [look] = await sql<PitLook>(...pitLook(userid, plan));
    }
  }
  if (k && k.sig === look.sig) return k.v;

  const totals = k ? copyOf(k.totals) : nothing();
  const from = k ? k.upto : "0";
  let whole = true;
  if (BigInt(look.final) > BigInt(from)) whole = await add(userid, totals, from, look.final);
  const final = BigInt(look.final) > BigInt(from) ? look.final : from;
  // (those after the first one still open: counted for now only)
  const now = copyOf(totals);
  if (BigInt(look.last) > BigInt(final)) whole = (await add(userid, now, final, look.last)) && whole;
  const v = valuesOf(now, whole);
  if (!whole) kept.delete(userid);
  else {
    // (kept only when the bets are still as they were at the look: one coming in between would be counted, or not, by
    // half; the next look goes on from what was kept before)
    const [again] = await sql<{ before: string; sig: string }>(
      `SELECT ${marks("id > p.was")} AS before, ${marks("id > p.upto")} AS sig FROM bym.casino_bet, (SELECT ?::bigint AS was, ?::bigint AS upto) p WHERE user_id = ? AND id > ?`,
      [from, final, userid, from]
    );
    if (again?.before === look.sig) {
      kept.delete(userid);
      kept.set(userid, { upto: final, checkedAt: k?.checkedAt ?? Date.now(), totals, sig: again.sig, v });
      if (kept.size > 2000) kept.delete(kept.keys().next().value!);
    }
  }
  return v;
};
