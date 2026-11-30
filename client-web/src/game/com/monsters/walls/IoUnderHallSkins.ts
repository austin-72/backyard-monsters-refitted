import * as as3 from "as3";
import { ASObject, int } from "as3";
import { Point } from "flash/geom";
import { BFOUNDATION, GLOBAL, InstanceManager, IoDave, KEYS } from "@game";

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
    ];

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
        return look == "original";
    }

    /** A look's name, in the player's language ("io_t3m_uh_<id>"). */
    public static nameOf(look: string): string {
        let key: string = "io_t3m_uh_" + (look || "current");
        let s: string = KEYS.Get(key);
        return s && s != key ? s : (look ? "Original" : "Current");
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
        let s: string = IoUnderHallSkins.yard;
        return s ? "~uh:" + s : "";
    }

    /** A level's picture data in the yard's look (own: the current design's, kept when there is no other). */
    public static imageData(level: int, own: any): any {
        let s: string = IoUnderHallSkins.yard;
        if (s != "original") {
            return own;
        }
        let n: int = Math.max(1, Math.min(6, level | 0)) | 0;
        return IoUnderHallSkins.ORIGINAL[n] || own;
    }

    /** A look's picture for the window: a level's top ("buildings/itownhall/..."). */
    public static picture(look: string, level: int): string {
        let n: int = Math.max(1, Math.min(6, level | 0)) | 0;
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
        let original: boolean = IoUnderHallSkins.mine == "original";
        props.upgradeImgData = original ? IoUnderHallSkins.ORIGINAL_BUTTONS : IoUnderHallSkins._current.upgradeImgData;
        props.buildingbuttons = original ? ["townhall_L1.v2"] : IoUnderHallSkins._current.buildingbuttons;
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
