import { AllianceMessageType, AllianceStance } from "../../enums/Alliance.js";
import { EnumBaseRelationship } from "../../enums/EnumBaseRelationship.js";
import { Alliance } from "../../database/models/alliance.model.js";
import { AllianceRelationship } from "../../database/models/alliancerelationship.model.js";
import { AllianceMessage } from "../../database/models/alliancemessage.model.js";
import { User } from "../../database/models/user.model.js";
import { postgres } from "../../server.js";
import { announceShout } from "./allianceMessages.js";
import { infernoOnlyConfig } from "../../config/InfernoOnlyConfig.js";

export type Relationship = Record<number, AllianceStance>;
export type RelationshipLookup = Map<number, AllianceStance>;

type StoredStance = AllianceStance.HOSTILE | AllianceStance.FRIENDLY;

/**
 * The two alliances a flag sits between - the viewer's own, and the one it is
 * about. Together they are the row's primary key, so one pair addresses exactly
 * one flag.
 */
interface AlliancePair { alliance: number; targetAlliance: number; }

/**
 * Reads an alliance's flags, keyed by the alliance they are about.
 *
 * @param {number} allianceId - The alliance whose flags to read.
 * @returns {Promise<Relationship>} Target alliance id to flag value.
 */
export const getAllianceRelationships = async (allianceId: number): Promise<Relationship> => {
  const rows = await postgres.em.find(
    AllianceRelationship,
    { alliance: allianceId },
    { fields: ["targetAlliance", "relationship"] }
  );

  const relationships: Relationship = {};

  for (const row of rows) relationships[row.targetAlliance.id] = row.relationship;

  return relationships;
};

/**
 * Reads how one alliance has set relationship flags on a list of others.
 *
 * @param {User["alliance_id"]} allianceId - The viewer's alliance, absent when unaffiliated.
 * @param {number[]} targetIds - The alliances being listed.
 * @returns {Promise<RelationshipLookup>} Flags, missing entries meaning neutral.
 */
export const findRelationships = async (
  allianceId: User["alliance_id"],
  targetIds: number[]
): Promise<RelationshipLookup> => {
  if (!allianceId || !targetIds.length) return new Map();

  const rows = await postgres.em.find(
    AllianceRelationship,
    { alliance: allianceId, targetAlliance: { $in: targetIds } },
    { fields: ["targetAlliance", "relationship"] }
  );

  return new Map(rows.map(({ targetAlliance, relationship }) => [targetAlliance.id, relationship]));
};

/**
 * Clears a flag, reporting whether one was actually there.
 *
 * @param {AlliancePair} pair - The alliances the flag sits between.
 * @returns {Promise<boolean>} True if a flag was removed.
 */
const clearStance = async (pair: AlliancePair) => await postgres.em.nativeDelete(AllianceRelationship, pair) > 0;

/**
 * Applies a flag, reporting whether it differs from what was already stored.
 *
 * @param {AlliancePair} pair - The alliances the flag sits between.
 * @param {StoredStance} relationship - The flag to apply. Never NEUTRAL, which is stored as the absence of a row.
 * @returns {Promise<boolean>} True if the stored flag changed.
 */
const applyStance = async (pair: AlliancePair, relationship: StoredStance) => {
  const existing = await postgres.em.findOne(AllianceRelationship, pair, { fields: ["relationship"] });

  if (existing?.relationship === relationship) return false;

  await postgres.em.upsert(AllianceRelationship, { ...pair, relationship, updated_at: new Date() });

  return true;
};

/**
 * Flags another alliance as Foe, Neutral or Ally on behalf of the leader's own.
 *
 * Neutral deletes the row rather than storing a zero: it is the client's default
 * and the absence of a flag, so storing it would grow the table by a row for
 * every alliance a leader ever looked at.
 *
 * @param {User} leader - The leader making the change.
 * @param {Alliance} alliance - The leader's own alliance.
 * @param {Alliance} target - The alliance being flagged.
 * @param {AllianceStance} relationship - The flag to apply.
 * @returns {Promise<boolean>} True if the flag changed, false if it already matched.
 */
export const setAllianceRelationship = async (
  leader: User,
  alliance: Alliance,
  target: Alliance,
  relationship: AllianceStance
) => {
  const pair = { alliance: alliance.id, targetAlliance: target.id };
  const isNeutral = relationship === AllianceStance.NEUTRAL;

  const changed = isNeutral ? await clearStance(pair) : await applyStance(pair, relationship);

  if (!changed) return false;

  const shout = {
    allianceId: alliance.id,
    author: leader,
    type: AllianceMessageType.RELATIONSHIP,
    body: String(relationship),
    target,
  };

  await announceShout(shout);

  // (Inferno-only, QoL #176: the other alliance is told too, in its own feed: it was never told before)
  if (infernoOnlyConfig.enabled) {
    // (one line in their feed for the last hour's changes, not one a click: an earlier one from this hour goes)
    await postgres.em
      .nativeDelete(AllianceMessage, {
        alliance_id: target.id,
        messageType: AllianceMessageType.RELATIONSHIP,
        targetAlliance: alliance.id,
        body: { $like: "in:%" },
        created_at: { $gt: new Date(Date.now() - 60 * 60 * 1000) },
      })
      .catch(() => 0);
    await announceShout({
      allianceId: target.id,
      author: leader,
      type: AllianceMessageType.RELATIONSHIP,
      body: `in:${relationship}`,
      target: alliance,
    });
  }

  return true;
};

/**
 * Inferno-only (QoL #176): how each of some alliances has flagged the viewer's own (the other direction of
 * findRelationships), for Browse.
 *
 * @param {User["alliance_id"]} allianceId - The viewer's alliance, absent when unaffiliated.
 * @param {number[]} fromIds - The alliances being listed.
 * @returns {Promise<RelationshipLookup>} Their flags on the viewer's alliance, by their id; missing means neutral.
 */
export const findStancesToward = async (allianceId: User["alliance_id"], fromIds: number[]): Promise<RelationshipLookup> => {
  if (!allianceId || !fromIds.length) return new Map();

  const rows = await postgres.em.find(
    AllianceRelationship,
    { alliance: { $in: fromIds }, targetAlliance: allianceId },
    { fields: ["alliance", "relationship"] }
  );

  return new Map(rows.map(({ alliance, relationship }) => [alliance.id, relationship]));
};

/**
 * How a cell's owner should be tinted for the viewer, in Map Room 3 terms.
 *
 * MR3 colours the whole hex from a rel the server sends - blue for self, green
 * for ally, yellow for neutral, red for enemy.
 *
 * @param {User["alliance_id"]} viewerAllianceId - The viewing player's alliance, if any.
 * @param {number} ownerAllianceId - The cell owner's alliance, 0 when unaffiliated.
 * @param {RelationshipLookup} stances - Flags the viewer's alliance has set, from findRelationships.
 * @returns {EnumBaseRelationship} The value MR3 tints the cell by.
 */
/**
 * Inferno-only (19 December, #9): Map Room 2's six stances, as the game's IoMr3Stance: 0 you, 1 your alliance, 2 a
 * friendly alliance, 3 a hostile one, 4 any other alliance, 5 no alliance (theirs none; or yours none: 4).
 */
export const ioStance6 = (viewerUid: number, viewerAllianceId: User["alliance_id"], ownerUid: number, ownerAllianceId: number, stances: RelationshipLookup): number => {
  if (ownerUid === viewerUid) return 0;
  if (!ownerAllianceId) return 5;
  if (!viewerAllianceId) return 4;
  if (viewerAllianceId === ownerAllianceId) return 1;
  const stance = stances.get(ownerAllianceId);
  return stance === AllianceStance.FRIENDLY ? 2 : stance === AllianceStance.HOSTILE ? 3 : 4;
};

export const cellRelationship = (
  viewerAllianceId: User["alliance_id"],
  ownerAllianceId: number,
  stances: RelationshipLookup
): EnumBaseRelationship => {
  const notAffiliated = !viewerAllianceId || !ownerAllianceId;
  const sameAlliance = viewerAllianceId === ownerAllianceId;

  // (Inferno-only, 19 December, the pre-launch list's #9: as Map Room 2's (the game's ALLIANCES.ioRelation), a player
  // in no alliance, or seen by someone in none, is neither friend nor foe: neutral, not an enemy (Map Room 3's maps
  // were red with them); the game tells "no alliance" apart by the alliance id)
  if (notAffiliated) return infernoOnlyConfig.enabled ? EnumBaseRelationship.NEUTRAL : EnumBaseRelationship.ENEMY;

  if (sameAlliance) return EnumBaseRelationship.ALLY;

  const stance = stances.get(ownerAllianceId);

  switch (stance) {
    case AllianceStance.FRIENDLY:
      return EnumBaseRelationship.ALLY;

    case AllianceStance.HOSTILE:
      return EnumBaseRelationship.ENEMY;

    default:
      return EnumBaseRelationship.NEUTRAL;
  }
};
