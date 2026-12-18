import * as as3 from "as3";
import { ASObject, Vector, int, uint } from "as3";
import { BASE, BaseBuff, BaseBuffLibrary, GLOBAL, IoToast, IPlayerHandler, KEYS, Player, POWERUPS, TowerDamageBuff, MonsterSpeedBuff, MonsterDamageBuff, print } from "@game";

export class BaseBuffHandler extends ASObject implements IPlayerHandler {
    static {
        as3.implement(this, [IPlayerHandler]);
        as3.fields(this, { m_buffs: null, m_player: null, m_isInitialized: false });
    }

    public static instance: BaseBuffHandler;

    static {
        as3.lazyStatics(this, { instance: null }, () => {
            BaseBuffHandler.instance = new BaseBuffHandler();
        });
    }
    private m_buffs: Vector<BaseBuff>;
    private m_player: Player;
    private m_isInitialized: boolean;

    public $ctor(): void {
        super.$ctor();
    }

    public get isInitialized(): boolean {
        return this.m_isInitialized;
    }

    public getBuffByID(param1: uint): BaseBuff {
        let _loc3_: BaseBuff = null;
        if (!this.isInitialized) {
            return null;
        }
        let _loc2_: int = 0;
        while (_loc2_ < this.m_buffs.length) {
            _loc3_ = as3.vget(this.m_buffs, _loc2_);
            if (param1 == _loc3_.id) {
                return _loc3_;
            }
            _loc2_++;
        }
        return null;
    }

    public getBuffByName(param1: string): BaseBuff {
        let _loc3_: BaseBuff = null;
        let _loc2_: int = 0;
        while (_loc2_ < this.m_buffs.length) {
            _loc3_ = as3.vget(this.m_buffs, _loc2_);
            if (param1 == _loc3_.name) {
                return _loc3_;
            }
            _loc2_++;
        }
        return null;
    }

    public addBuffByID(param1: uint): BaseBuff {
        let _loc2_: BaseBuff = BaseBuffLibrary.getBuffByID(param1);
        if (_loc2_) {
            this.addBuff(_loc2_);
        }
        return _loc2_;
    }

    private addBuff(param1: BaseBuff): void {
        this.m_buffs.push(param1);
        param1.apply();
        print("added base buff " + param1 + "(id:" + param1.id + ") with a value of " + param1.value);
    }

    public clearBuffs(): void {
        this.m_isInitialized = false;
        if (!this.m_buffs) {
            return;
        }
        let _loc1_: int = (this.m_buffs.length - 1) | 0;
        while (_loc1_ >= 0) {
            as3.vget(this.m_buffs, _loc1_).clear();
            this.m_buffs.splice(_loc1_, 1);
            _loc1_--;
        }
    }

    public exportData(): any {
        return null;
    }

    public importData(param1: any): void {
        let _loc2_: any = undefined;
        let _loc3_: BaseBuff = null;
        for (_loc2_ in param1) {
            if (!(!(as3.is(_loc2_, uint)) || param1[_loc2_] == null || param1[_loc2_] == 0)) {
                _loc3_ = BaseBuffLibrary.getBuffByID(_loc2_ >>> 0, this.m_player.isAttacking ? BaseBuffLibrary.k_ATTACKING : BaseBuffLibrary.k_DEFENDING);
                if (_loc3_) {
                    _loc3_.value = Number(param1[_loc2_]);
                    this.addBuff(_loc3_);
                }
            }
        }
    }

    public initialize(param1: any = null): void {
        if (!this.m_buffs) {
            BaseBuffLibrary.initialize();
            this.m_buffs = new Vector<BaseBuff>(0, false, BaseBuff);
        }
        this.m_isInitialized = true;
        // (Inferno-only, 26 October: the alliance's power-ups' buffs, now that the yard is built: POWERUPS.ioRebuff)
        if (GLOBAL.INFERNO_ONLY) {
            POWERUPS.ioRebuff();
            this.ioMr3Defenders();
            this.ioMr3AttackBuffs();
        }
    }

    /**
     * Inferno-only (17 December, the user's "each one adds +100% defense to the outpost (towers do +100% more damage,
     * stacking up to +300%). Wire it up so it works."): attacking a Map Room 3 resource outpost or stronghold that a
     * player holds, with defenders of theirs round it (the load's io_mr3_defenders: server, baseLoad), its towers do
     * that much more damage: TowerDamageBuff at that value (%), on every tower now that the yard is built. The attacker
     * is told as the attack begins. (Before, the load sent a building defense buff that was never applied.)
     * (17 December, later: a wild one too, with its own defenders no player has taken, the user's "change the ownership
     * of those defenders to the outpost they are around": the load's wild 1, told so.)
     */
    private ioMr3Defenders(): void {
        this.ioRemoveBuffByID(TowerDamageBuff.ID);
        let d: any = BASE.loadObject ? BASE.loadObject.io_mr3_defenders : null;
        let attacking: boolean = GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK;
        if (!d || !attacking || !(Number(d.towers) > 0)) {
            return;
        }
        let buff: BaseBuff = BaseBuffLibrary.getBuffByID(TowerDamageBuff.ID);
        if (!buff) {
            return;
        }
        buff.value = Number(d.towers);
        this.addBuff(buff);
        IoToast.Show(KEYS.Get(Number(d.wild) ? "io_mr3_defended_wild" : "io_mr3_defended", { "v1": Math.round(Number(d.count)), "v2": Math.round(Number(d.towers)) }), 6000);
    }

    /**
     * Inferno-only (18 December): the attacker's Map Room 3 bonuses (the load's attackingplayer.buffs: server, baseLoad):
     * its strongholds in range speed its monsters (12: MonsterSpeedBuff, the user's "monster speed bonus 10/20/30%"), its
     * defenders round the place attacked add to their damage (5: MonsterAttackDamageBuff, "+10% / +20% / +30%"). Put on
     * here, once the yard is up, as the defenders' towers' bonus: the original's way (importData, as the load comes) came
     * before the list of buffs was made, and the yard's set-up cleared it after, so it was never had.
     */
    private ioMr3AttackBuffs(): void {
        this.ioRemoveBuffByID(MonsterSpeedBuff.ID);
        this.ioRemoveBuffByID(MonsterDamageBuff.ID);
        let ap: any = BASE.loadObject ? BASE.loadObject.attackingplayer : null;
        let buffs: any = ap ? ap.buffs : null;
        let attacking: boolean = GLOBAL.mode == GLOBAL.e_BASE_MODE.ATTACK || GLOBAL.mode == GLOBAL.e_BASE_MODE.WMATTACK;
        if (!buffs || !attacking) {
            return;
        }
        let speed: number = Number(buffs[MonsterSpeedBuff.ID]) || 0;
        let damage: number = Number(buffs[MonsterDamageBuff.ID]) || 0;
        for (let pair of [[MonsterSpeedBuff.ID, speed], [MonsterDamageBuff.ID, damage]]) {
            if (!(pair[1] > 0)) {
                continue;
            }
            let buff: BaseBuff = BaseBuffLibrary.getBuffByID(pair[0] >>> 0, BaseBuffLibrary.k_ATTACKING);
            if (buff) {
                buff.value = pair[1];
                this.addBuff(buff);
            }
        }
        if (speed > 0 || damage > 0) {
            let bits: string[] = [];
            if (speed > 0) {
                bits.push(KEYS.Get("io_mr3_shbuff_speed", { "v1": Math.round(speed) }));
            }
            if (damage > 0) {
                bits.push(KEYS.Get("io_mr3_attack_dmg", { "v1": Math.round(damage) }));
            }
            IoToast.Show(KEYS.Get("io_mr3_attack_bonus", { "v1": bits.join(", ") }), 6000);
        }
    }

    /** Inferno-only (26 October): a buff taken off (cleared) if it is on. */
    public ioRemoveBuffByID(id: uint): void {
        if (!this.m_buffs) {
            return;
        }
        for (let i: int = (this.m_buffs.length - 1) | 0; i >= 0; i--) {
            if (as3.vget(this.m_buffs, i).id == id) {
                as3.vget(this.m_buffs, i).clear();
                this.m_buffs.splice(i, 1);
            }
        }
    }

    public get name(): string {
        return "buffs";
    }

    public set player(param1: Player) {
        this.m_player = param1;
    }
}
