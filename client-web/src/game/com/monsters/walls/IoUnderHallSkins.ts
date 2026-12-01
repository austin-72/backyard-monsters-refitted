import * as as3 from "as3";
import { ASObject, int } from "as3";
import { Point } from "flash/geom";
import { BASE, BFOUNDATION, GLOBAL, InstanceManager, IoDave, IoGauntlet, KEYS, TRIBES } from "@game";

/**
 * Inferno-only (30 November, the user's: "Add another skin type: Underhall, allow switching from the current design to
 * the original design"): the Under Hall's (building 14) looks, picked in the D.A.V.E. Club's Skins tab, Under Hall:
 *
 *   ""          the current design (16 October, later: the infernal machine rendered in Blender, art/underhall2/,
 *               the ".v4" pictures, animated fire and smoke), INFERNOYARDPROPS' own
 *   "original"  the Inferno's original art, as the game it comes from has it (github.com/bym-refitted/
 *               backyard-monsters-refitted, server/public/assets/buildings/itownhall/, the same files as ours): three
 *               looks, levels 1, 2 and 3, and level 3's from level 3 up (the original game had no pictures for 4 to
 *               6); no animation. (The user's, the same day: the first try wore levels 4 to 6 made here on 16 October,
 *               art/underhall/underhall.py: "Thats not the original art".) Two of this game's fixes kept: the pictures
 *               moved up to sit in the middle of the hall's square (10 October), and the shadows' stray black bar and
 *               off-white box cleaned (".v3.jpg", the same shadows otherwise).
 *
 *   "hellgate"  (1 December, the user's: "update assets for or put in the new underhall option"): Hellgate, a pavilion
 *     that grows into a horned black keep ringed by lit towers; and Skull Keep's and Magma Forge's art made again (one
 *     skull staring at the camera, a forge growing into a castle, both even on all sides): the pictures in their folders
 *     replaced, their positions the new art's.
 *   "skullkeep", "magmaforge"  (the same day, the user's: "Add the two new underhall skin options"): Skull Keep, a horned
 *               skull on a stone dais, and Magma Forge, a lava-lit forge growing into a black castle; six levels each,
 *               damaged and destroyed, their own build-menu pictures; no animation. Their pictures in their own
 *               folders (buildings/itownhall/skullkeep/, .../magmaforge/; the art came with the original's file names),
 *               their buttons buildingbuttons/underhall_<look>_L1-6.v2.jpg; positions as the art's maker gave them
 *               (centred in the hall's square).
 *
 * (30 November, later, the user's: "give the 5 tribes their own underhalls") The wild tribes' yards on the map and
 * Moloch's strongholds: each tribe's own Under Hall (tribe()), whatever its level, before any look: Hellionnaire's
 * gold-banded helmet keep, Kozmodeus's purple-draped orb shrine, Abaddonakki's bone-ribbed thatch hut, Beelzenaut's
 * green-lit armoured reactor, Moloch's winged obsidian keep with a lava moat. Pictures in buildings/itownhall/<tribe>/
 * (the art came in itownhall_<tribe>/ folders), one for every level (normal, damaged, destroyed), positions as the
 * art's maker gave them; no animation.
 *
 * Free, the server's UNDER_HALL_SKINS (services/yard/dave.ts, worn as uhSkin). The yard's owner's look, as everyone sees
 * it (IoDave's yard looks): BFOUNDATION draws an Under Hall with imageData() and its own group of pictures (groupTag),
 * and the build and upgrade windows' pictures follow the player's own (apply()).
 */
export class IoUnderHallSkins extends ASObject {
    /** The Under Hall. */
    public static readonly TYPE: int = 14;

    /** [id, name]: the looks, the current design first. */
    public static readonly LIST: any[] = [
        ["", "Current"],
        ["original", "Original"],
        ["skullkeep", "Skull Keep"],
        ["magmaforge", "Magma Forge"],
        ["hellgate", "Hellgate"],
    ];

    /** (30 November, later) The new looks' pictures, every level (folders under buildings/itownhall/). */
    private static readonly NEW_LOOKS: any = {
        "skullkeep": {
            1: { "top": ["skullkeep/top.1.v2.png", new Point(-65, -7)], "shadow": ["skullkeep/shadow.1.v2.jpg", new Point(-61, 30)], "topdamaged": ["skullkeep/top.1.damaged.v2.png", new Point(-63, -7)], "shadowdamaged": ["skullkeep/shadow.1.damaged.v2.jpg", new Point(-57, 30)], "topdestroyed": ["skullkeep/top.1.destroyed.v2.png", new Point(-60, 11)], "shadowdestroyed": ["skullkeep/shadow.1.destroyed.v2.jpg", new Point(-57, 29)] },
            2: { "top": ["skullkeep/top.2.v2.png", new Point(-70, -23)], "shadow": ["skullkeep/shadow.2.v2.jpg", new Point(-63, 28)], "topdamaged": ["skullkeep/top.2.damaged.v2.png", new Point(-68, -23)], "shadowdamaged": ["skullkeep/shadow.2.damaged.v2.jpg", new Point(-64, 26)], "topdestroyed": ["skullkeep/top.2.destroyed.v2.png", new Point(-71, 12)], "shadowdestroyed": ["skullkeep/shadow.2.destroyed.v2.jpg", new Point(-65, 28)] },
            3: { "top": ["skullkeep/top.3.v2.png", new Point(-76, -65)], "shadow": ["skullkeep/shadow.3.v2.jpg", new Point(-68, 23)], "topdamaged": ["skullkeep/top.3.damaged.v2.png", new Point(-76, -65)], "shadowdamaged": ["skullkeep/shadow.3.damaged.v2.jpg", new Point(-73, 22)], "topdestroyed": ["skullkeep/top.3.destroyed.v2.png", new Point(-72, 8)], "shadowdestroyed": ["skullkeep/shadow.3.destroyed.v2.jpg", new Point(-68, 24)] },
            4: { "top": ["skullkeep/top.4.v2.png", new Point(-76, -74)], "shadow": ["skullkeep/shadow.4.v2.jpg", new Point(-71, 23)], "topdamaged": ["skullkeep/top.4.damaged.v2.png", new Point(-75, -74)], "shadowdamaged": ["skullkeep/shadow.4.damaged.v2.jpg", new Point(-73, 22)], "topdestroyed": ["skullkeep/top.4.destroyed.v2.png", new Point(-75, 2)], "shadowdestroyed": ["skullkeep/shadow.4.destroyed.v2.jpg", new Point(-73, 21)] },
            5: { "top": ["skullkeep/top.5.v2.png", new Point(-79, -86)], "shadow": ["skullkeep/shadow.5.v2.jpg", new Point(-74, 20)], "topdamaged": ["skullkeep/top.5.damaged.v2.png", new Point(-85, -86)], "shadowdamaged": ["skullkeep/shadow.5.damaged.v2.jpg", new Point(-81, 20)], "topdestroyed": ["skullkeep/top.5.destroyed.v2.png", new Point(-86, 4)], "shadowdestroyed": ["skullkeep/shadow.5.destroyed.v2.jpg", new Point(-81, 18)] },
            6: { "top": ["skullkeep/top.6.v2.png", new Point(-90, -109)], "shadow": ["skullkeep/shadow.6.v2.jpg", new Point(-85, 16)], "topdamaged": ["skullkeep/top.6.damaged.v2.png", new Point(-94, -109)], "shadowdamaged": ["skullkeep/shadow.6.damaged.v2.jpg", new Point(-86, 15)], "topdestroyed": ["skullkeep/top.6.destroyed.v2.png", new Point(-88, -6)], "shadowdestroyed": ["skullkeep/shadow.6.destroyed.v2.jpg", new Point(-85, 15)] },
        },
        "magmaforge": {
            1: { "top": ["magmaforge/top.1.v2.png", new Point(-60, -35)], "shadow": ["magmaforge/shadow.1.v2.jpg", new Point(-56, 29)], "topdamaged": ["magmaforge/top.1.damaged.v2.png", new Point(-62, -32)], "shadowdamaged": ["magmaforge/shadow.1.damaged.v2.jpg", new Point(-60, 28)], "topdestroyed": ["magmaforge/top.1.destroyed.v2.png", new Point(-67, 14)], "shadowdestroyed": ["magmaforge/shadow.1.destroyed.v2.jpg", new Point(-61, 29)] },
            2: { "top": ["magmaforge/top.2.v2.png", new Point(-77, -49)], "shadow": ["magmaforge/shadow.2.v2.jpg", new Point(-72, 22)], "topdamaged": ["magmaforge/top.2.damaged.v2.png", new Point(-83, -49)], "shadowdamaged": ["magmaforge/shadow.2.damaged.v2.jpg", new Point(-76, 22)], "topdestroyed": ["magmaforge/top.2.destroyed.v2.png", new Point(-67, 1)], "shadowdestroyed": ["magmaforge/shadow.2.destroyed.v2.jpg", new Point(-65, 27)] },
            3: { "top": ["magmaforge/top.3.v2.png", new Point(-81, -66)], "shadow": ["magmaforge/shadow.3.v2.jpg", new Point(-77, 21)], "topdamaged": ["magmaforge/top.3.damaged.v2.png", new Point(-81, -65)], "shadowdamaged": ["magmaforge/shadow.3.damaged.v2.jpg", new Point(-79, 20)], "topdestroyed": ["magmaforge/top.3.destroyed.v2.png", new Point(-77, -3)], "shadowdestroyed": ["magmaforge/shadow.3.destroyed.v2.jpg", new Point(-74, 23)] },
            4: { "top": ["magmaforge/top.4.v2.png", new Point(-86, -75)], "shadow": ["magmaforge/shadow.4.v2.jpg", new Point(-81, 18)], "topdamaged": ["magmaforge/top.4.damaged.v2.png", new Point(-84, -75)], "shadowdamaged": ["magmaforge/shadow.4.damaged.v2.jpg", new Point(-75, 17)], "topdestroyed": ["magmaforge/top.4.destroyed.v2.png", new Point(-77, -7)], "shadowdestroyed": ["magmaforge/shadow.4.destroyed.v2.jpg", new Point(-75, 21)] },
            5: { "top": ["magmaforge/top.5.v2.png", new Point(-89, -83)], "shadow": ["magmaforge/shadow.5.v2.jpg", new Point(-85, 16)], "topdamaged": ["magmaforge/top.5.damaged.v2.png", new Point(-89, -83)], "shadowdamaged": ["magmaforge/shadow.5.damaged.v2.jpg", new Point(-86, 15)], "topdestroyed": ["magmaforge/top.5.destroyed.v2.png", new Point(-86, -11)], "shadowdestroyed": ["magmaforge/shadow.5.destroyed.v2.jpg", new Point(-82, 19)] },
            6: { "top": ["magmaforge/top.6.v2.png", new Point(-94, -91)], "shadow": ["magmaforge/shadow.6.v2.jpg", new Point(-90, 13)], "topdamaged": ["magmaforge/top.6.damaged.v2.png", new Point(-93, -91)], "shadowdamaged": ["magmaforge/shadow.6.damaged.v2.jpg", new Point(-92, 13)], "topdestroyed": ["magmaforge/top.6.destroyed.v2.png", new Point(-90, -15)], "shadowdestroyed": ["magmaforge/shadow.6.destroyed.v2.jpg", new Point(-89, 16)] },
        },
        "hellgate": {
            1: { "top": ["hellgate/top.1.v2.png", new Point(-61, -30)], "shadow": ["hellgate/shadow.1.v2.jpg", new Point(-56, 30)], "topdamaged": ["hellgate/top.1.damaged.v2.png", new Point(-60, -30)], "shadowdamaged": ["hellgate/shadow.1.damaged.v2.jpg", new Point(-58, 29)], "topdestroyed": ["hellgate/top.1.destroyed.v2.png", new Point(-63, 9)], "shadowdestroyed": ["hellgate/shadow.1.destroyed.v2.jpg", new Point(-61, 29)] },
            2: { "top": ["hellgate/top.2.v2.png", new Point(-71, -44)], "shadow": ["hellgate/shadow.2.v2.jpg", new Point(-64, 26)], "topdamaged": ["hellgate/top.2.damaged.v2.png", new Point(-82, -44)], "shadowdamaged": ["hellgate/shadow.2.damaged.v2.jpg", new Point(-70, 26)], "topdestroyed": ["hellgate/top.2.destroyed.v2.png", new Point(-67, 1)], "shadowdestroyed": ["hellgate/shadow.2.destroyed.v2.jpg", new Point(-63, 27)] },
            3: { "top": ["hellgate/top.3.v2.png", new Point(-78, -98)], "shadow": ["hellgate/shadow.3.v2.jpg", new Point(-75, 22)], "topdamaged": ["hellgate/top.3.damaged.v2.png", new Point(-79, -98)], "shadowdamaged": ["hellgate/shadow.3.damaged.v2.jpg", new Point(-76, 21)], "topdestroyed": ["hellgate/top.3.destroyed.v2.png", new Point(-77, -9)], "shadowdestroyed": ["hellgate/shadow.3.destroyed.v2.jpg", new Point(-75, 22)] },
            4: { "top": ["hellgate/top.4.v2.png", new Point(-86, -124)], "shadow": ["hellgate/shadow.4.v2.jpg", new Point(-79, 20)], "topdamaged": ["hellgate/top.4.damaged.v2.png", new Point(-88, -124)], "shadowdamaged": ["hellgate/shadow.4.damaged.v2.jpg", new Point(-79, 20)], "topdestroyed": ["hellgate/top.4.destroyed.v2.png", new Point(-78, -16)], "shadowdestroyed": ["hellgate/shadow.4.destroyed.v2.jpg", new Point(-71, 23)] },
            5: { "top": ["hellgate/top.5.v2.png", new Point(-119, -139)], "shadow": ["hellgate/shadow.5.v2.jpg", new Point(-110, 3)], "topdamaged": ["hellgate/top.5.damaged.v2.png", new Point(-116, -139)], "shadowdamaged": ["hellgate/shadow.5.damaged.v2.jpg", new Point(-112, 1)], "topdestroyed": ["hellgate/top.5.destroyed.v2.png", new Point(-116, -31)], "shadowdestroyed": ["hellgate/shadow.5.destroyed.v2.jpg", new Point(-112, 3)] },
            6: { "top": ["hellgate/top.6.v2.png", new Point(-121, -154)], "shadow": ["hellgate/shadow.6.v2.jpg", new Point(-112, 2)], "topdamaged": ["hellgate/top.6.damaged.v2.png", new Point(-121, -154)], "shadowdamaged": ["hellgate/shadow.6.damaged.v2.jpg", new Point(-113, 0)], "topdestroyed": ["hellgate/top.6.destroyed.v2.png", new Point(-118, -43)], "shadowdestroyed": ["hellgate/shadow.6.destroyed.v2.jpg", new Point(-115, 1)] },
        },
    };

    /**
     * (30 November, later) The wild tribes' own Under Halls (folders under buildings/itownhall/), one picture for every
     * level. TRIBES' letters: l Hellionnaire, k Kozmodeus, a Abaddonakki, d Beelzenaut, m Moloch.
     */
    private static readonly TRIBE_LOOKS: any = {
        "hellionnaire": { "top": ["hellionnaire/top.v2.png", new Point(-99, -71)], "shadow": ["hellionnaire/shadow.v2.jpg", new Point(-84, 16)], "topdamaged": ["hellionnaire/top.damaged.v2.png", new Point(-87, -68)], "shadowdamaged": ["hellionnaire/shadow.damaged.v2.jpg", new Point(-88, 14)], "topdestroyed": ["hellionnaire/top.destroyed.v2.png", new Point(-87, -22)], "shadowdestroyed": ["hellionnaire/shadow.destroyed.v2.jpg", new Point(-88, 16)] },
        "kozmodeus": { "top": ["kozmodeus/top.v2.png", new Point(-86, -79)], "shadow": ["kozmodeus/shadow.v2.jpg", new Point(-83, 16)], "topdamaged": ["kozmodeus/top.damaged.v2.png", new Point(-91, -56)], "shadowdamaged": ["kozmodeus/shadow.damaged.v2.jpg", new Point(-87, 14)], "topdestroyed": ["kozmodeus/top.destroyed.v2.png", new Point(-84, -23)], "shadowdestroyed": ["kozmodeus/shadow.destroyed.v2.jpg", new Point(-86, 15)] },
        "abaddonakki": { "top": ["abaddonakki/top.v2.png", new Point(-89, -81)], "shadow": ["abaddonakki/shadow.v2.jpg", new Point(-83, 15)], "topdamaged": ["abaddonakki/top.damaged.v2.png", new Point(-89, -81)], "shadowdamaged": ["abaddonakki/shadow.damaged.v2.jpg", new Point(-84, 16)], "topdestroyed": ["abaddonakki/top.destroyed.v2.png", new Point(-91, -22)], "shadowdestroyed": ["abaddonakki/shadow.destroyed.v2.jpg", new Point(-89, 17)] },
        "beelzenaut": { "top": ["beelzenaut/top.v2.png", new Point(-87, -74)], "shadow": ["beelzenaut/shadow.v2.jpg", new Point(-86, 16)], "topdamaged": ["beelzenaut/top.damaged.v2.png", new Point(-95, -72)], "shadowdamaged": ["beelzenaut/shadow.damaged.v2.jpg", new Point(-89, 16)], "topdestroyed": ["beelzenaut/top.destroyed.v2.png", new Point(-84, -24)], "shadowdestroyed": ["beelzenaut/shadow.destroyed.v2.jpg", new Point(-85, 15)] },
        "moloch": { "top": ["moloch/top.v2.png", new Point(-105, -96)], "shadow": ["moloch/shadow.v2.jpg", new Point(-86, 14)], "topdamaged": ["moloch/top.damaged.v2.png", new Point(-105, -96)], "shadowdamaged": ["moloch/shadow.damaged.v2.jpg", new Point(-88, 14)], "topdestroyed": ["moloch/top.destroyed.v2.png", new Point(-87, -18)], "shadowdestroyed": ["moloch/shadow.destroyed.v2.jpg", new Point(-87, 14)] },
    };

    /** The wild tribe yards' ids (BASE's wmid; TRIBES' L_IDS and so on) and their tribe. */
    private static readonly TRIBE_IDS: any[] = [["l", "hellionnaire"], ["k", "kozmodeus"], ["a", "abaddonakki"], ["d", "beelzenaut"], ["m", "moloch"]];

    /** The loaded yard's wild tribe id (its serverData.wmid, 0 none), set by BASE with every yard it loads. */
    public static loadedWmid: int = 0;

    /**
     * The wild tribe whose yard is loaded ("" none): a tribe yard or Moloch's stronghold on the map, viewed or attacked,
     * and (30 November, evening, the user's: "in the molochs gauntlet the moloch yards need to use the right underhall
     * asset (moloch)") a stage of Moloch's Gauntlet, Moloch's yards with no tribe id (wmid 0), known by their baseid.
     */
    public static get tribe(): string {
        // (1 December, 72's #78: and a replay of an attack on one, in view mode: io_replay_view.wmid, the yard's tribe)
        let rv: any = GLOBAL.INFERNO_ONLY && BASE.loadObject ? BASE.loadObject.io_replay_view : null;
        if (rv && GLOBAL.mode == GLOBAL.e_BASE_MODE.VIEW) {
            return IoUnderHallSkins.tribeOf(rv.wmid | 0);
        }
        if (!GLOBAL.INFERNO_ONLY || (GLOBAL.mode != GLOBAL.e_BASE_MODE.WMVIEW && GLOBAL.mode != GLOBAL.e_BASE_MODE.WMATTACK)) {
            return "";
        }
        if (IoGauntlet.isGauntletBase(Number(BASE._loadedBaseID))) {
            return "moloch";
        }
        return IoUnderHallSkins.tribeOf(IoUnderHallSkins.loadedWmid | 0);
    }

    /** The tribe whose yards have a wild tribe id ("" none). */
    private static tribeOf(id: int): string {
        if (id <= 0) {
            return "";
        }
        let lists: any = { "l": TRIBES.L_IDS, "k": TRIBES.K_IDS, "a": TRIBES.A_IDS, "d": TRIBES.D_IDS, "m": TRIBES.M_IDS };
        for (let t of IoUnderHallSkins.TRIBE_IDS) {
            let ids: any[] = lists[t[0]];
            if (ids && ids.indexOf(id) >= 0) {
                return String(t[1]);
            }
        }
        return "";
    }

    /**
     * The original design's pictures, every level (in buildings/itownhall/, the folder of the current one): levels 1 to
     * 3's, at the offsets this game had for them before 16 October's remake (moved up from the original game's:
     * art/underhall/underhall.py's L13); levels 4 to 6 wear level 3's.
     */
    private static readonly ORIGINAL: any = (() => {
        let lv = (n: int, sh: string, normal: number[], damaged: number[], destroyed: number[]): any => ({
            "top": ["top." + n + ".v2.png", new Point(normal[0], normal[1])],
            "shadow": ["shadow." + n + "." + sh + ".jpg", new Point(normal[2], normal[3])],
            "topdamaged": ["top." + n + ".damaged.v2.png", new Point(damaged[0], damaged[1])],
            "shadowdamaged": ["shadow." + n + ".damaged." + sh + ".jpg", new Point(damaged[2], damaged[3])],
            "topdestroyed": ["top." + n + ".destroyed.v2.png", new Point(destroyed[0], destroyed[1])],
            "shadowdestroyed": ["shadow." + n + ".destroyed." + sh + ".jpg", new Point(destroyed[2], destroyed[3])],
        });
        return {
            1: lv(1, "v3", [-60, -54, -73, 26], [-64, -56, -73, 24], [-71, -13, -76, 20]),
            2: lv(2, "v3", [-58, -59, -78, 22], [-57, -59, -67, 31], [-60, -8, -84, 20]),
            3: lv(3, "v3", [-59, -74, -82, 18], [-64, -72, -81, 16], [-70, -29, -83, 12]),
            4: lv(3, "v3", [-59, -74, -82, 18], [-64, -72, -81, 16], [-70, -29, -83, 12]),
            5: lv(3, "v3", [-59, -74, -82, 18], [-64, -72, -81, 16], [-70, -29, -83, 12]),
            6: lv(3, "v3", [-59, -74, -82, 18], [-64, -72, -81, 16], [-70, -29, -83, 12]),
        };
    })();

    /**
     * The original design's build and upgrade windows' pictures (buildingbuttons/): the original game's, level 3's from
     * level 3 up; level 2's the picture of the level 2 hall (townhall_L2.v3.jpg, made from its own art: the original
     * game's L2 shows the level 1 hall).
     */
    private static readonly ORIGINAL_BUTTONS: any = {
        "baseurl": "buildingbuttons/",
        1: { "img": "townhall_L1.v2.jpg", "silhouette_img": "townhall_L1.v2.silhouette.jpg" },
        2: { "img": "townhall_L2.v3.jpg" },
        3: { "img": "townhall_L3.v2.jpg" },
        4: { "img": "townhall_L3.v2.jpg" },
        5: { "img": "townhall_L3.v2.jpg" },
        6: { "img": "townhall_L3.v2.jpg" },
    };

    /** The current design's (INFERNOYARDPROPS' own), kept when apply() first swaps them. */
    private static _current: any = null;

    public static has(look: string): boolean {
        return look == "original" || !!IoUnderHallSkins.NEW_LOOKS[look];
    }

    /** A look's build-menu pictures (the original's, or a new look's own). */
    private static buttons(look: string): any {
        if (look == "original") {
            return IoUnderHallSkins.ORIGINAL_BUTTONS;
        }
        let out: any = { "baseurl": "buildingbuttons/" };
        for (let n: int = 1; n <= 6; n++) {
            out[n] = { "img": "underhall_" + look + "_L" + n + ".v2.jpg" };
        }
        out[1]["silhouette_img"] = "underhall_" + look + "_L1.v2.silhouette.jpg";
        return out;
    }

    /** A look's name, in the player's language ("io_t3m_uh_<id>"). */
    public static nameOf(look: string): string {
        let key: string = "io_t3m_uh_" + (look || "current");
        let s: string = KEYS.Get(key);
        if (s && s != key) {
            return s;
        }
        for (let l of IoUnderHallSkins.LIST) {
            if (l[0] == look) {
                return String(l[1]);
            }
        }
        return look;
    }

    /** The player's own Under Hall's look ("" the current design). */
    public static get mine(): string {
        let s: string = IoDave.mine && IoDave.mine.uhSkin ? String(IoDave.mine.uhSkin) : "";
        return IoUnderHallSkins.has(s) ? s : "";
    }

    /** The look the loaded yard's Under Hall wears (its owner's), "" the current design. */
    public static get yard(): string {
        let s: string = IoDave.yardUnderHallSkin;
        return GLOBAL.INFERNO_ONLY && IoUnderHallSkins.has(s) ? s : "";
    }

    /** The image group's tag for a building's pictures in the yard's look ("" none: not an Under Hall, or the current design). */
    public static groupTag(type: int): string {
        if (type != IoUnderHallSkins.TYPE) {
            return "";
        }
        let t: string = IoUnderHallSkins.tribe;
        if (t) {
            return "~uh:tribe:" + t;
        }
        let s: string = IoUnderHallSkins.yard;
        return s ? "~uh:" + s : "";
    }

    /** A level's picture data in the yard's look (own: the current design's, kept when there is no other). */
    public static imageData(level: int, own: any): any {
        let t: string = IoUnderHallSkins.tribe;
        if (t && IoUnderHallSkins.TRIBE_LOOKS[t]) {
            return IoUnderHallSkins.TRIBE_LOOKS[t];
        }
        let s: string = IoUnderHallSkins.yard;
        let n: int = Math.max(1, Math.min(6, level | 0)) | 0;
        if (s == "original") {
            return IoUnderHallSkins.ORIGINAL[n] || own;
        }
        let looks: any = s ? IoUnderHallSkins.NEW_LOOKS[s] : null;
        return looks && looks[n] ? looks[n] : own;
    }

    /** A look's picture for the window: a level's top ("buildings/itownhall/..."). */
    public static picture(look: string, level: int): string {
        let n: int = Math.max(1, Math.min(6, level | 0)) | 0;
        if (IoUnderHallSkins.NEW_LOOKS[look]) {
            return "buildings/itownhall/" + look + "/top." + n + ".v2.png";
        }
        return look == "original" ? "buildings/itownhall/top." + Math.min(3, n) + ".v2.png" : "buildings/itownhall/top." + n + ".v4.png";
    }

    /**
     * The build and upgrade windows' pictures of the Under Hall in the player's own look (they show the player's own
     * Under Hall): INFERNOYARDPROPS' upgradeImgData and buildingbuttons swapped (the current design's kept to put back).
     */
    public static apply(): void {
        let props: any = GLOBAL.INFERNO_ONLY && GLOBAL._buildingProps ? GLOBAL._buildingProps[IoUnderHallSkins.TYPE - 1] : null;
        if (!props) {
            return;
        }
        if (!IoUnderHallSkins._current) {
            IoUnderHallSkins._current = { "upgradeImgData": props.upgradeImgData, "buildingbuttons": props.buildingbuttons };
        }
        let mine: string = IoUnderHallSkins.mine;
        props.upgradeImgData = mine ? IoUnderHallSkins.buttons(mine) : IoUnderHallSkins._current.upgradeImgData;
        props.buildingbuttons = mine == "original" ? ["townhall_L1.v2"] : mine ? ["underhall_" + mine + "_L1.v2"] : IoUnderHallSkins._current.buildingbuttons;
    }

    /** The yard's Under Hall drawn again (its owner's look changed). */
    public static redraw(): void {
        IoUnderHallSkins.apply();
        for (let b of as3.values(InstanceManager.getInstancesByClass(BFOUNDATION) ?? [])) {
            let f: BFOUNDATION = b as BFOUNDATION;
            if (f && f._type == IoUnderHallSkins.TYPE) {
                let state: string = f._renderState;
                f._renderState = null;
                f.Render(state ? state : "");
            }
        }
    }
}
