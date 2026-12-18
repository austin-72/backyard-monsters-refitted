import * as as3 from "as3";
import { ASObject, int } from "as3";
import { BitmapData, IBitmapDrawable } from "flash/display";
import { GlowFilter } from "flash/filters";
import { AntiAliasType, TextField, TextFormat } from "flash/text";

export class ImageText extends ASObject {
    public $ctor(): void {
        super.$ctor();
    }

    /**
     * Inferno-only (18 December, night, "improving MR3 performance (... loading times)"): a text drawn with the usual glow
     * once, and a copy given each time after (the buttons of every bar are made again each time a screen opens: Map Room
     * 3's opening made all the bottom bar's again, a fifth of a second on a slow phone). A copy: some callers change it.
     */
    private static s_cache: Map<string, BitmapData> = new Map();

    public static Get(param1: string, param2: int = 13, param3: int = 0, param4: any[] = null): BitmapData {
        let ioKey: string = param4 ? null : param1 + "\u0001" + param2 + "\u0001" + param3;
        if (ioKey !== null) {
            let hit: BitmapData = ImageText.s_cache.get(ioKey);
            if (hit) {
                return hit.clone();
            }
        }
        let made: BitmapData = ImageText.make(param1, param2, param3, param4);
        if (ioKey !== null) {
            if (ImageText.s_cache.size >= 400) {
                let first: string = ImageText.s_cache.keys().next().value;
                let old: BitmapData = ImageText.s_cache.get(first);
                ImageText.s_cache.delete(first);
                if (old) {
                    old.dispose();
                }
            }
            ImageText.s_cache.set(ioKey, made.clone());
        }
        return made;
    }

    private static make(param1: string, param2: int = 13, param3: int = 0, param4: any[] = null): BitmapData {
        let _loc5_: TextFormat = null;
        (_loc5_ = new TextFormat()).font = "Groboldov";
        _loc5_.size = param2;
        _loc5_.color = 16777215;
        _loc5_.letterSpacing = param3;
        let _loc6_: TextField = null;
        (_loc6_ = new TextField()).embedFonts = true;
        _loc6_.antiAliasType = AntiAliasType.NORMAL;
        _loc6_.width = 600;
        _loc6_.defaultTextFormat = _loc5_;
        _loc6_.htmlText = param1;
        if (param4) {
            _loc6_.filters = param4;
        } else {
            _loc6_.filters = [new GlowFilter(0, 1, 2, 2, 5, 2)];
        }
        let _loc7_: BitmapData = null;
        (_loc7_ = new BitmapData(_loc6_.textWidth + 5, _loc6_.textHeight + 5, true, 0)).draw(as3.cast(_loc6_, IBitmapDrawable));
        return _loc7_;
    }
}
