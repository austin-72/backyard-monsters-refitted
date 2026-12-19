import { int, uint } from "as3";
import { ALLIANCES, EnumBaseRelationship, IoFormat, KEYS, MapRoom3Cell } from "@game";

/**
 * Inferno-only (19 December, the pre-launch list's #9, "fix"): how you stand with whoever holds a Map Room 3 place, in
 * Map Room 2's six (IoMapUi.relation, ALLIANCES.ioRelation), one place for every part of Map Room 3 that shows it: the
 * name plates, the glow under each place, the minimap, the zoomed-out map and its legend, the filters and Find.
 *
 * You; your alliance; a friendly alliance; a hostile one; any other alliance; no alliance (a player in none, or seen by
 * someone in none: neither friend nor foe, as on Map Room 2). The server's relationship said "enemy" for anyone in no
 * alliance, so whole maps showed red. The user's colours (18 December evening): self blue, own alliance light blue,
 * friendly green, enemy red, neutral yellow, no alliance white; with the colour-blind setting (QoL #228) friendly blue,
 * hostile orange and you white, as Map Room 2's.
 */
export class IoMr3Stance {
    public static readonly YOU: int = 0;
    public static readonly ALLY: int = 1;
    public static readonly FRIENDLY: int = 2;
    public static readonly HOSTILE: int = 3;
    public static readonly OTHER: int = 4;
    public static readonly NONE: int = 5;
    public static readonly TRIBE: int = 6;

    /** A place's stance (a tribe's: TRIBE). */
    public static of(c: MapRoom3Cell): int {
        if (!c) {
            return IoMr3Stance.NONE;
        }
        if (c.relationship == EnumBaseRelationship.k_RELATIONSHIP_SELF || c.isOwnedByPlayer) {
            return IoMr3Stance.YOU;
        }
        if (c.isOwnedByWildMonster || !(c.userID > 0)) {
            return IoMr3Stance.TRIBE;
        }
        return IoMr3Stance.ofAlliance(c.allianceID | 0, c.relationship);
    }

    /** The stance with a player in alliance `aid` (0: none), the server's relationship telling friendly from hostile. */
    public static ofAlliance(aid: int, relationship: int): int {
        if (!(aid > 0)) {
            return IoMr3Stance.NONE;
        }
        let mine: int = ALLIANCES._allianceID | 0;
        if (!(mine > 0)) {
            return IoMr3Stance.OTHER;
        }
        if (aid == mine) {
            return IoMr3Stance.ALLY;
        }
        if (relationship == EnumBaseRelationship.k_RELATIONSHIP_ALLY) {
            return IoMr3Stance.FRIENDLY;
        }
        if (relationship == EnumBaseRelationship.k_RELATIONSHIP_ENEMY) {
            return IoMr3Stance.HOSTILE;
        }
        return IoMr3Stance.OTHER;
    }

    /**
     * A stance from the minimap's code (the server's ioMr3MinimapCtl: 11 you, 12 friendly, 13 hostile, 14 another
     * alliance, 15 your alliance, 16 no alliance; a home's the same plus 10, and 20 your home), or -1 for none.
     */
    public static ofCode(code: int): int {
        if (code >= 20 && code < 40) {
            code -= 10;
        }
        switch (code) {
            case 10:
            case 11:
                return IoMr3Stance.YOU;
            case 12:
                return IoMr3Stance.FRIENDLY;
            case 13:
                return IoMr3Stance.HOSTILE;
            case 14:
                return IoMr3Stance.OTHER;
            case 15:
                return IoMr3Stance.ALLY;
            case 16:
                return IoMr3Stance.NONE;
        }
        return -1;
    }

    /** The stance's colour (plates, dots, glows), with the colour-blind setting's where it has one. */
    public static colour(st: int): uint {
        let cb: boolean = IoFormat.colourBlind;
        switch (st) {
            case IoMr3Stance.YOU:
                return cb ? 0xFFFFFF : 0x3C8CFF;
            case IoMr3Stance.ALLY:
                return cb ? IoFormat.relColour(4, 0x8FDCFF, true) : 0x8FDCFF;
            case IoMr3Stance.FRIENDLY:
                return cb ? IoFormat.relColour(1, 0x72D65E, true) : 0x72D65E;
            case IoMr3Stance.HOSTILE:
                return cb ? IoFormat.relColour(-1, 0xFF5040, true) : 0xFF5040;
            case IoMr3Stance.OTHER:
                return 0xFFD23C;
            case IoMr3Stance.NONE:
                return 0xFFFFFF;
        }
        return 0x8A4A26;
    }

    /** The stance's name, as Map Room 2's (IoMapUi.relationName). */
    public static stanceName(st: int): string {
        switch (st) {
            case IoMr3Stance.YOU:
                return KEYS.Get("io_visit_stance_you");
            case IoMr3Stance.ALLY:
                return KEYS.Get("io_visit_stance_ally");
            case IoMr3Stance.FRIENDLY:
                return KEYS.Get("io_visit_stance_friendly");
            case IoMr3Stance.HOSTILE:
                return KEYS.Get("io_visit_stance_hostile");
            case IoMr3Stance.OTHER:
                return KEYS.Get("io_fmt_rel_other");
            case IoMr3Stance.NONE:
                return KEYS.Get("io_visit_stance_none");
        }
        return KEYS.Get("io_mr3_filt_tribes");
    }

    /** The stance for its colour-blind letter (IoFormat.relLetter): 4 your alliance, 1 friendly, -1 hostile, 0 others. */
    public static letterStance(st: int): int {
        switch (st) {
            case IoMr3Stance.ALLY:
                return 4;
            case IoMr3Stance.FRIENDLY:
                return 1;
            case IoMr3Stance.HOSTILE:
                return -1;
        }
        return 0;
    }
}
