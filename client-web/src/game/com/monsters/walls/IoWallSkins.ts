import * as as3 from "as3";
import { ASObject, int } from "as3";
import { BFOUNDATION, GLOBAL, InstanceManager, IoDave, KEYS } from "@game";

/**
 * Inferno-only (29 November, the user's: "in DAVE club rename the champions tab to Skins. Add a new category of skins:
 * Walls. Add 10 variants (other than default) to recolor the lvl 6 walls. Walls level 1-5 cannot be reskinned. You
 * decide their shiny cost."): the level 6 wall's skins, bought in the D.A.V.E. Club's Skins tab (the server:
 * services/yard/dave.ts, WALL_SKINS and their prices; owned as "wall.<skin>" in ownedSkins, worn as wallSkin).
 *
 * A skin is its own pictures, the white crystal recoloured (art/walls/make_wall_skins.py): top.6.<skin>.v2.png and
 * its damaged and destroyed tops in buildings/iwalls/; the shadows are the white crystal's. The yard's owner's skin is
 * worn by every level 6 wall of their yards, as everyone sees them (IoDave's yard looks); levels 1 to 5 keep theirs.
 */
export class IoWallSkins extends ASObject {
    /** The wall (17). */
    public static readonly TYPE: int = 17;

    /** The only level that takes a skin. */
    public static readonly LEVEL: int = 6;

    /** [id, name]: the server's WALL_SKINS, in its order. */
    public static readonly LIST: any[] = [
        ["rose", "Rose Quartz"],
        ["amethyst", "Amethyst"],
        ["sapphire", "Sapphire"],
        ["emerald", "Emerald"],
        ["ruby", "Ruby"],
        ["peridot", "Peridot"],
        ["aquamarine", "Aquamarine"],
        ["topaz", "Topaz"],
        ["obsidian", "Obsidian"],
        ["gold", "Gold"],
    ];

    /** Each skin's price when the server hasn't said (its wallSkinPrices): eight gems at 300, Obsidian 500, Gold 750. */
    private static readonly PRICES: any = { "obsidian": 500, "gold": 750 };

    /** The pictures a skin replaces (the tops); the shadows stay the white crystal's. */
    private static readonly TOPS: any[] = ["top", "topdamaged", "topdestroyed"];

    private static _made: any = {};

    public static has(skin: string): boolean {
        for (let s of IoWallSkins.LIST) {
            if (s[0] == skin) {
                return true;
            }
        }
        return false;
    }

    /** A skin's name, in the player's language ("io_t3m_ws_<id>"); "" the white crystal's. */
    public static nameOf(skin: string): string {
        if (!skin) {
            return IoWallSkins.said("io_t3m_ws_default", "White Crystal");
        }
        for (let s of IoWallSkins.LIST) {
            if (s[0] == skin) {
                return IoWallSkins.said("io_t3m_ws_" + s[0], String(s[1]));
            }
        }
        return skin;
    }

    private static said(key: string, english: string): string {
        let s: string = KEYS.Get(key);
        return s && s != key ? s : english;
    }

    /** A skin's price in Shiny (the server's, else the usual). */
    public static priceOf(skin: string): int {
        let p: any = IoDave.mine.wallSkinPrices;
        let v: int = p ? (p[skin] | 0) : 0;
        return v > 0 ? v : ((IoWallSkins.PRICES[skin] | 0) || 300);
    }

    /** Has the player bought this wall skin? */
    public static owns(skin: string): boolean {
        let o: any[] = IoDave.mine.ownedSkins;
        return o != null && o.indexOf("wall." + skin) >= 0;
    }

    /** The player's own walls' skin ("" the white crystal). */
    public static get mine(): string {
        let s: string = IoDave.mine.wallSkin ? String(IoDave.mine.wallSkin) : "";
        return IoWallSkins.has(s) ? s : "";
    }

    /** The skin a building's level wears in this yard: the yard's owner's, for a level 6 wall; else "". */
    public static of(type: int, level: int): string {
        if (!GLOBAL.INFERNO_ONLY || type != IoWallSkins.TYPE || level != IoWallSkins.LEVEL) {
            return "";
        }
        let s: string = IoDave.yardWallSkin;
        return IoWallSkins.has(s) ? s : "";
    }

    /** A skin's picture name: "top.6.v2.png" in "ruby" is "top.6.ruby.v2.png". */
    public static file(file: string, skin: string): string {
        return skin ? String(file).replace(/\.v2\.png$/, "." + skin + ".v2.png") : String(file);
    }

    /** The level 6 wall's picture data in a skin: the tops its own pictures (made once). */
    public static imageData(own: any, skin: string): any {
        if (!own || !skin) {
            return own;
        }
        let made: any = IoWallSkins._made[skin];
        if (made && made.$own === own) {
            return made;
        }
        made = {};
        for (let k in own) {
            made[k] = own[k];
        }
        for (let key of IoWallSkins.TOPS) {
            if (own[key]) {
                made[key] = [IoWallSkins.file(String(own[key][0]), skin), own[key][1]];
            }
        }
        made.$own = own;
        IoWallSkins._made[skin] = made;
        return made;
    }

    /** The image group's tag for a building's pictures in a skin ("" none). */
    public static groupTag(type: int, level: int): string {
        let s: string = IoWallSkins.of(type, level);
        return s ? "~ws:" + s : "";
    }

    /** The yard's level 6 walls drawn again (its owner's skin changed). */
    public static redraw(): void {
        for (let b of as3.values(InstanceManager.getInstancesByClass(BFOUNDATION) ?? [])) {
            let f: BFOUNDATION = b as BFOUNDATION;
            if (f && f._type == IoWallSkins.TYPE && f._lvl.Get() == IoWallSkins.LEVEL) {
                let state: string = f._renderState;
                f._renderState = null;
                f.Render(state ? state : "");
            }
        }
    }
}
