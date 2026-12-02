import * as as3 from "as3";
import { ASObject, int } from "as3";
import { Point } from "flash/geom";
import { BFOUNDATION, GLOBAL, InstanceManager, IoDave, KEYS } from "@game";

/**
 * Inferno-only (29 November, the user's: "in DAVE club rename the champions tab to Skins. Add a new category of skins:
 * Walls. Add 10 variants (other than default) to recolor the lvl 6 walls. Walls level 1-5 cannot be reskinned. You
 * decide their shiny cost."): the level 6 wall's skins, bought in the D.A.V.E. Club's Skins tab (the server:
 * services/yard/dave.ts, WALL_SKINS and their prices; owned as "wall.<skin>" in ownedSkins, worn as wallSkin).
 *
 * (The same day, the user's: "add wall skins for levels 3,4,5 for free in there before White Crystal") FREE: the level 3,
 * 4 and 5 walls' looks (Forged Steel, Studded Iron, Fireblack, with its magma variants), free for level 6 walls.
 *
 * A skin is its own pictures, the white crystal recoloured (art/walls/make_wall_skins.py): top.6.<skin>.v2.png and
 * its damaged and destroyed tops in buildings/iwalls/; the shadows are the white crystal's. The yard's owner's skin is
 * worn by every level 6 wall of their yards, as everyone sees them (IoDave's yard looks); levels 1 to 5 keep theirs.
 *
 * (30 November, later: the level 6 wall's new art, with three other patterns, top.6.v2_2-_4.png and their damaged
 * tops, picked by the building's id as the level 5 wall's magma (INFERNOYARDPROPS' ioVariants): each skin has them too,
 * top.6.<skin>.v2_2.png and so on.)
 *
 * (1 December, the user's: "Add these two new types of walls for level 6 walls, each costs 100 shiny") ART: skins with
 * art of their own, not recoloured: Red Brick ("brick") and Castle Stone ("castle"), their tops and shadows in
 * buildings/iwalls/<skin>/ (the art came as buildings/walls_brick/ and walls_castle/), one pattern (no variants: their
 * courses carry on from block to block), at the positions the art's maker gave; 100 Shiny each.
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
        ["brick", "Red Brick"],
        ["castle", "Castle Stone"],
    ];

    /** (1 December) The skins with art of their own (in buildings/iwalls/<skin>/): their whole picture data. */
    private static readonly ART: any = {
        "brick": { "top": ["brick/top.v2.png", new Point(-23, -24.3)], "shadow": ["brick/shadow.v2.jpg", new Point(-23, -1.3)], "topdamaged": ["brick/top.damaged.v2.png", new Point(-24, -24.3)], "shadowdamaged": ["brick/shadow.damaged.v2.jpg", new Point(-23, -1.3)], "topdestroyed": ["brick/top.destroyed.v2.png", new Point(-19, -8.3)], "shadowdestroyed": ["brick/shadow.destroyed.v2.jpg", new Point(-19, 0.7)] },
        "castle": { "top": ["castle/top.v2.png", new Point(-23, -24.3)], "shadow": ["castle/shadow.v2.jpg", new Point(-23, -1.3)], "topdamaged": ["castle/top.damaged.v2.png", new Point(-25, -24.3)], "shadowdamaged": ["castle/shadow.damaged.v2.jpg", new Point(-24, -2.3)], "topdestroyed": ["castle/top.destroyed.v2.png", new Point(-19, -8.3)], "shadowdestroyed": ["castle/shadow.destroyed.v2.jpg", new Point(-19, -1.3)] },
    };

    /** [id, name, the level whose pictures it wears]: free, shown before the white crystal. */
    public static readonly FREE: any[] = [
        ["l3", "Forged Steel", 3],
        ["l4", "Studded Iron", 4],
        ["l5", "Fireblack", 5],
    ];

    /** The level whose pictures a free look wears (0: not one). */
    public static freeLevel(skin: string): int {
        for (let s of IoWallSkins.FREE) {
            if (s[0] == skin) {
                return s[2] | 0;
            }
        }
        return 0;
    }

    /** Each skin's price when the server hasn't said (its wallSkinPrices): eight gems at 300, Obsidian 500, Gold 750. */
    private static readonly PRICES: any = { "obsidian": 500, "gold": 750, "brick": 100, "castle": 100 };

    /** The pictures a skin replaces (the tops); the shadows stay the white crystal's. */
    private static readonly TOPS: any[] = ["top", "topdamaged", "topdestroyed"];

    private static _made: any = {};

    public static has(skin: string): boolean {
        if (IoWallSkins.freeLevel(skin) > 0) {
            return true;
        }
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
        for (let s of IoWallSkins.LIST.concat(IoWallSkins.FREE)) {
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
        if (!skin || IoWallSkins.freeLevel(skin) > 0) {
            return 0;
        }
        let p: any = IoDave.mine.wallSkinPrices;
        let v: int = p ? (p[skin] | 0) : 0;
        return v > 0 ? v : ((IoWallSkins.PRICES[skin] | 0) || 300);
    }

    /** Has the player bought this wall skin? */
    public static owns(skin: string): boolean {
        if (!skin || IoWallSkins.freeLevel(skin) > 0) {
            return true;
        }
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

    /** A skin's picture name: "top.6.v2.png" in "ruby" is "top.6.ruby.v2.png", "top.6.v2_2.png" "top.6.ruby.v2_2.png". */
    public static file(file: string, skin: string): string {
        return skin ? String(file).replace(/\.v2(_\d+)?\.png$/, "." + skin + ".v2$1.png") : String(file);
    }

    /** A look's picture for the window (its top). */
    public static picture(skin: string): string {
        let n: int = IoWallSkins.freeLevel(skin);
        if (IoWallSkins.ART[skin]) {
            return "buildings/iwalls/" + IoWallSkins.ART[skin].top[0];
        }
        return "buildings/iwalls/" + (n > 0 ? "top." + n + ".v2.png" : IoWallSkins.file("top.6.v2.png", skin));
    }

    /** A free look's variant for a building (the level 5 wall's magma: picked by its id, as BFOUNDATION does), 0 its own. */
    private static variant(all: any, n: int, id: int): int {
        let more: any[] = all && all.ioVariants ? as3.as(all.ioVariants[n], Array) : null;
        if (!more || !more.length) {
            return 0;
        }
        return ((id | 0) % (more.length + 1) + more.length + 1) % (more.length + 1) | 0;
    }

    /**
     * The level 6 wall's picture data in a skin: a free look's level's own (and its variant), or the tops a skin's own
     * pictures (made once). all: the wall's picture data (every level); own: level 6's; id: the building's.
     */
    public static imageData(all: any, own: any, skin: string, id: int = 0): any {
        if (!own || !skin) {
            return own;
        }
        let n: int = IoWallSkins.freeLevel(skin);
        if (n > 0) {
            let v: int = IoWallSkins.variant(all, n, id);
            return v > 0 ? all.ioVariants[n][v - 1] : (all && all[n] ? all[n] : own);
        }
        // (1 December: a skin with art of its own: all of it, whichever pattern the wall would have had)
        if (IoWallSkins.ART[skin]) {
            return IoWallSkins.ART[skin];
        }
        // (one for each of level 6's patterns: own is the pattern's picture data)
        let mk: string = skin + "|" + (own.top ? String(own.top[0]) : "");
        let made: any = IoWallSkins._made[mk];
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
        IoWallSkins._made[mk] = made;
        return made;
    }

    /** The image group's tag for a building's pictures in a skin ("" none). */
    public static groupTag(type: int, level: int, all: any = null, id: int = 0): string {
        let s: string = IoWallSkins.of(type, level);
        let n: int = IoWallSkins.freeLevel(s);
        let v: int = n > 0 ? IoWallSkins.variant(all, n, id) : 0;
        return s ? "~ws:" + s + (v > 0 ? "v" + v : "") : "";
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
