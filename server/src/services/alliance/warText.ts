/**
 * Inferno-only (15 December): the alliance chat's lines for Blood Oath and Intel Network (services/alliance/war.ts),
 * kept apart so shoutText needs nothing of war.ts. `b` is the shout's body (JSON, POWERUP_STATE).
 */
/** The line, or "" when the body isn't one of theirs. */
export const warShoutText = (username: string, b: Record<string, unknown>): string => {
  const state = String(b.state ?? "");
  const rival = String(b.rival ?? "");
  const hours = Number(b.hours) || 0;
  const tierWords = Number(b.tier) === 2 ? " (Tier II)" : "";
  switch (state) {
    case "war_declared":
      return `${username} swore a Blood Oath against ${rival}${tierWords}: your alliances are at war for ${hours} hours! Wreck 90% or more of a yard of theirs to score: 5 points a main yard, 1 an outpost.`;
    case "war_declared_on":
      return `${username} of ${rival} swore a Blood Oath against your alliance${tierWords}: you're at war for ${hours} hours! Wreck 90% or more of a yard of theirs to score: 5 points a main yard, 1 an outpost.`;
    case "war_attack": {
      const what = b.yard === "outpost" ? "outpost" : "main yard";
      const pts = Number(b.points) || 0;
      const tail = pts > 0 ? `+${pts} point${pts === 1 ? "" : "s"} for ${b.side}.` : Number(b.before) ? "no points: it was wrecked already." : "no points.";
      return `War: ${username} attacked ${b.defender}'s ${what}, ${Number(b.damage) || 0}% wrecked: ${tail}`;
    }
    case "war_end": {
      const us = Number(b.us) || 0;
      const them = Number(b.them) || 0;
      const prize = Number(b.prize) ? ` Every member who was here when it began has a war chest in their mail, and our crest wears the war frame for 7 days.` : "";
      const noPrize = !Number(b.prize) && b.outcome !== "lost" ? ` A prize needs ${Number(b.min) || 50} points or more.` : "";
      if (Number(b.gone)) return `${rival} has disbanded: your alliance wins the war, ${us} to ${them}.${prize}${noPrize}`;
      if (b.outcome === "won") return `The war against ${rival} is over: your alliance won, ${us} to ${them}!${prize}${noPrize}`;
      if (b.outcome === "lost") return `The war against ${rival} is over: ${rival} won, ${them} to ${us}.`;
      return `The war against ${rival} is over: a draw, ${us} to ${them}.${prize}${noPrize}`;
    }
    case "war_plan_failed":
      return `The Blood Oath against ${rival} that ${username} planned couldn't start: ${String(b.why ?? "")}`;
    case "plan_failed":
      return b.powerup === "ap_intelnetwork" && b.why ? `Intel Network couldn't start as ${username} planned: ${String(b.why)}` : "";
    case "intel_on":
      return `Intel Network is watching ${rival}: see their power-ups and protection in the War tab, and their yards under attack on the map.`;
    case "intel_watched":
      return `${rival} is watching your alliance with Intel Network.`;
    default:
      return "";
  }
};

