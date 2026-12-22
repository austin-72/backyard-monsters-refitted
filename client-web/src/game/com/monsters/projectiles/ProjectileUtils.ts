import { ASObject, uint } from "as3";
import { BitmapData, MovieClip } from "flash/display";
import { GlowFilter } from "flash/filters";
import { FIREBALL_CLIP, GLOBAL, MovieClipUtils } from "@game";

export class ProjectileUtils extends ASObject {
    public static readonly k_fireballSpeed: uint = 6;

    public static readonly k_healballSpeed: uint = 25;

    public $ctor(): void {
        super.$ctor();
    }

    /** Inferno-only (21 December): the balls' pictures (they never change), by name: one was drawn anew for every shot. */
    private static s_ioBalls: any = {};

    private static ioBall(name: string, make: Function): BitmapData {
        let ball: BitmapData = ProjectileUtils.s_ioBalls[name];
        if (!ball) {
            ball = make();
            // (kept once its art is in)
            if (GLOBAL.INFERNO_ONLY && ball.getPixel32(ball.width >> 1, ball.height >> 1) >>> 24) {
                ProjectileUtils.s_ioBalls[name] = ball;
            }
        }
        return ball;
    }

    public static getFireballBitmapData(): BitmapData {
        return ProjectileUtils.ioBall("fire", ProjectileUtils.makeFireball);
    }

    private static makeFireball(): BitmapData {
        let _loc1_: MovieClip = new FIREBALL_CLIP();
        _loc1_.scaleX = 2;
        _loc1_.scaleY = 2;
        _loc1_.stop();
        _loc1_.filters = [new GlowFilter(16748544, 1, 12, 12, 6, 1, false, false)];
        return MovieClipUtils.getBitmapDataFromDisplayObject(_loc1_);
    }

    public static getHealballBitmapData(): BitmapData {
        let _loc1_: MovieClip = null;
        _loc1_ = new FIREBALL_CLIP();
        _loc1_.gotoAndStop(2);
        _loc1_.scaleX = 2;
        _loc1_.scaleY = 2;
        return MovieClipUtils.getBitmapDataFromDisplayObject(_loc1_);
    }

    public static getFomorballBitmapData(): BitmapData {
        return ProjectileUtils.ioBall("fomor", ProjectileUtils.makeFomorball);
    }

    private static makeFomorball(): BitmapData {
        let _loc1_: MovieClip = null;
        _loc1_ = new FIREBALL_CLIP();
        _loc1_.gotoAndStop(3);
        _loc1_.scaleX = 2;
        _loc1_.scaleY = 2;
        return MovieClipUtils.getBitmapDataFromDisplayObject(_loc1_);
    }
}
