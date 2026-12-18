import * as as3 from "as3";
import { uint } from "as3";
import { BaseBuff, CreepEvent, GLOBAL, MultiplicationPropertyModifier } from "@game";

/**
 * Inferno-only (18 December, the user's "Change stronghold monster damage bonus to now be monster speed bonus
 * 10/20/30%"): the attacker's monsters move this much (%) faster, from its strongholds in range of the place attacked
 * on Map Room 3 (the server's attackingplayer.buffs[12], baseLoad). Each attacking monster's move speed, as it comes
 * out, as Enrage's.
 */
export class MonsterSpeedBuff extends BaseBuff {
    public static readonly ID: uint = 12;

    public $ctor(): void {
        super.$ctor("Monster Speed", "bufficons/monsterdamagebuff.png");
    }

    public override get description(): string {
        return "";
    }

    public override apply(): void {
        GLOBAL.eventDispatcher.addEventListener(CreepEvent.ATTACKING_MONSTER_SPAWNED, as3.bind(this, this.spawned));
    }

    protected spawned(param1: CreepEvent): void {
        let c: any = param1.creep;
        if (c && c.moveSpeedProperty) {
            c.moveSpeedProperty.addModifier(new MultiplicationPropertyModifier(this.getValue() * 0.01 + 1));
        }
    }

    public override clear(): void {
        GLOBAL.eventDispatcher.removeEventListener(CreepEvent.ATTACKING_MONSTER_SPAWNED, as3.bind(this, this.spawned));
    }
}
