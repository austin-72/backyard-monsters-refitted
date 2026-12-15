/**
 * Role a player holds within their alliance. Permissions
 * are derived from this in code rather than stored.
 * @enum {string}
 */
export enum AllianceRole {
  LEADER = "leader",
  /** Inferno-only: named by the leader; can pin to the board, invite, and kick members. */
  OFFICER = "officer",
  MEMBER = "member",
}

/**
 * How one alliance has flagged another - Foe, Neutral or Ally.
 *
 * @enum {number}
 */
export enum AllianceStance {
  HOSTILE = -1,
  NEUTRAL = 0,
  FRIENDLY = 1,
}

/**
 * What a row in the alliance feed represents.
 *
 * @enum {string}
 */
export enum AllianceMessageType {
  MESSAGE = "message",
  JOINED = "joined",
  LEFT = "left",
  KICKED = "kicked",
  PROMOTED = "promoted",
  CREATED = "created",
  RELATIONSHIP = "relationship",
  POWERUP_ACTIVATED = "powerup_activated",
  POWERUP_PURCHASE = "powerup_purchase",
  /** Inferno-only: a pin put on the alliance board (body: its title, and its place as a [map:x,y:tag] token). */
  PINNED = "pinned",
  /** Inferno-only: a member made an officer (body "1") or no longer one (body "0"). */
  OFFICER = "officer",
  /** Inferno-only (13 October): the leader renamed the alliance (body: {"from", "to"}). */
  RENAMED = "renamed",
  /** Inferno-only (QoL #180): a power-up ran out (body {"powerup", "state": "ended"}) or is charged ("ready"). */
  POWERUP_STATE = "powerup_state",
}

/**
 * Which side opened the exchange. A leader inviting a player and a player asking
 * to join an alliance are the same record; only the originator differs, and that
 * decides who sees it in their Invites tab and what the dialog offers them.
 *
 * @enum {string}
 */
export enum AllianceInviteType {
  INVITE = "invite",
  REQUEST = "request",
}

/**
 * Where an invite stands. Resolving one is what notifies the originator: a
 * pending row is shown to the counterparty, and once accepted or declined the
 * same row becomes the outcome notice shown back to whoever started it.
 *
 * @enum {string}
 */
export enum AllianceInviteStatus {
  PENDING = "pending",
  ACCEPTED = "accepted",
  DECLINED = "declined",
}

/**
 * The alliance power-ups. Values are the ids the client's POWERUPS class
 * keys its buckets by, so they must match `ap_*` in POWERUPS.ts exactly.
 * Inferno-only (22 October, the user's): Harvest Moon and Builders' Guild.
 *
 * @enum {string}
 */
export enum AlliancePowerupType {
  ARMAMENT = "ap_armament",
  CONQUEST = "ap_conquest",
  DECLARE_WAR = "ap_declarewar",
  /** Inferno-only: every member's harvesters make 25% more (the stronger of it and Production Overdrive). */
  HARVEST_MOON = "ap_harvestmoon",
  /** Inferno-only: every member's builds and upgrades take 15% less time (the stronger of it and Sharper Tools). */
  BUILDERS_GUILD = "ap_buildersguild",
  /**
   * Inferno-only (15 December, the user's): a war on another alliance, forced on it (services/alliance/war.ts). It
   * runs on both alliances' rows at once, at the same tier, and both charge again after.
   */
  BLOOD_OATH = "ap_bloodoath",
  /** Inferno-only (15 December, the user's): the rival's (or a Foe's) power-ups, protection and raids seen (war.ts). */
  INTEL_NETWORK = "ap_intelnetwork",
}
