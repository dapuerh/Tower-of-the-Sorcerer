import type {
  BattleSession,
  Direction,
  FloatingEffect,
  GameRuntimeState,
  GridPos,
  MonsterDef,
  PoisonLevel,
  StatusMessage,
  TowerProjectData,
  WeakenLevel,
} from '../types/schema';
import {
  applyWeakenToStats,
  computeHeroBaseDamage,
  computeLifeDrainAmount,
  computeMonsterBaseDamage,
  getCombatThresholds,
  getEffectiveHeroCrit,
  getEffectiveMonsterCrit,
  getEffectiveMonsterDef,
  LIFE_DRAIN_CHANCE,
  normalizeWeakenLevel,
  rollCritDamage,
  WEAKEN_TRIGGER_CHANCES,
} from './combat';
import { cloneGrid, getPoisonStage, resolveBossVictoryBranch } from './gameLogic';
import { applyAutoOpenIronGates } from './gates';

let battleMsgSeq = 10000;
let battleEffectSeq = 10000;

function makeMsg(text: string, tone: StatusMessage['tone']): StatusMessage {
  return { id: battleMsgSeq++, text, tone };
}

function makeEffect(floor: number, pos: GridPos, text: string, color: string): FloatingEffect {
  return { id: battleEffectSeq++, floor, pos: { ...pos }, text, color, createdAt: Date.now() };
}

/**
 * 建立一場即時回合制戰鬥會話。
 * 若怪物具「先攻」屬性則怪物先手，否則由勇者先手。
 * 支援攻防臨界點（預設 20）、堅固（怪物防禦 = 勇者攻擊）、衰弱倍率與即時狀態追蹤。
 */
export function startBattleSession(
  runtime: GameRuntimeState,
  targetPos: GridPos,
  facing: Direction,
  monster: MonsterDef,
  project?: TowerProjectData,
): BattleSession {
  const heroPoisonLevel = (runtime.hero.statuses?.poisonLevel ?? 0) as PoisonLevel;
  const heroWeakenLevel = normalizeWeakenLevel(runtime.hero.statuses);
  const monsterFirst = monster.traits.includes('first_strike');
  const heroCrit = getEffectiveHeroCrit(runtime.hero);
  const monsterCrit = getEffectiveMonsterCrit(monster);
  const thresholds = getCombatThresholds(project?.config);

  const effHero = applyWeakenToStats(runtime.hero.atk, runtime.hero.def, heroWeakenLevel);
  const effectiveMonsterDef = getEffectiveMonsterDef(effHero.atk, monster.def, monster.traits);

  return {
    floor: runtime.currentFloor,
    targetPos: { ...targetPos },
    facing,
    monsterId: monster.id,
    monsterName: monster.name,
    monsterSpriteKey: monster.spriteKey,
    monsterColor: monster.color,
    monsterMaxHp: monster.hp,
    monsterHp: monster.hp,
    monsterAtk: monster.atk,
    monsterBaseDef: monster.def,
    monsterDef: effectiveMonsterDef,
    monsterCritRate: monsterCrit.critRate,
    monsterCritDamage: monsterCrit.critDamage,
    monsterTraits: [...monster.traits],
    heroStartHp: runtime.hero.hp,
    heroHp: runtime.hero.hp,
    heroBaseAtk: runtime.hero.atk,
    heroBaseDef: runtime.hero.def,
    heroAtk: effHero.atk,
    heroDef: effHero.def,
    heroCritRate: heroCrit.critRate,
    heroCritDamage: heroCrit.critDamage,
    heroPoisonLevel,
    heroWeakenLevel,
    poisonTriggeredInBattle: false,
    weakenTriggeredInBattle: false,
    atkThreshold: thresholds.atkThreshold,
    defThreshold: thresholds.defThreshold,
    nextAttacker: monsterFirst ? 'monster' : 'hero',
    turnCount: 0,
    lastAction: null,
    outcome: 'ongoing',
  };
}

/**
 * 推進戰鬥一個攻擊步驟（套用雙方暴擊、攻防臨界點、堅固、每擊中毒／衰弱／吸血）：
 * 角色攻擊怪物 -> 怪物攻擊角色 -> 角色攻擊怪物 -> ...
 * 直至任何一方 HP === 0 為止。
 */
export function advanceBattleStep(
  battle: BattleSession,
  project?: TowerProjectData,
  rng: () => number = Math.random,
): BattleSession {
  if (battle.outcome !== 'ongoing') {
    return battle;
  }

  const nextSeq = (battle.lastAction?.seq ?? 0) + 1;

  if (battle.nextAttacker === 'hero') {
    const baseHeroDmg = computeHeroBaseDamage(
      battle.heroAtk,
      battle.monsterBaseDef,
      battle.monsterTraits,
      battle.atkThreshold,
    );
    const hit = rollCritDamage(baseHeroDmg, battle.heroCritRate, battle.heroCritDamage, rng);
    const nextMonsterHp = Math.max(0, battle.monsterHp - hit.damage);
    const outcome = nextMonsterHp <= 0 ? 'victory' : 'ongoing';

    return {
      ...battle,
      monsterHp: nextMonsterHp,
      nextAttacker: 'monster',
      turnCount: battle.turnCount + 1,
      lastAction: { attacker: 'hero', damage: hit.damage, isCrit: hit.isCrit, seq: nextSeq },
      outcome,
    };
  }

  // === 怪物回合 ===
  const baseMonsterDmg = computeMonsterBaseDamage(
    battle.monsterAtk,
    battle.heroDef,
    battle.monsterTraits,
    battle.defThreshold,
  );
  const hit = rollCritDamage(baseMonsterDmg, battle.monsterCritRate, battle.monsterCritDamage, rng);
  let nextHeroHp = Math.max(0, battle.heroHp - hit.damage);
  let nextMonsterHp = battle.monsterHp;
  let drainedHp: number | undefined;

  // 吸血：怪物每次攻擊勇者時有 6% 機率吸取 總HP * 0.03 + 33（四捨五入至個位數）
  if (battle.monsterTraits.includes('life_drain') && rng() < LIFE_DRAIN_CHANCE) {
    const drain = computeLifeDrainAmount(battle.heroHp);
    drainedHp = drain;
    nextHeroHp = Math.max(0, nextHeroHp - drain);
    nextMonsterHp = Math.min(battle.monsterMaxHp, nextMonsterHp + drain);
  }

  let nextPoisonLevel: PoisonLevel = battle.heroPoisonLevel;
  let nextPoisonTriggeredInBattle = battle.poisonTriggeredInBattle;
  let triggeredPoisonLevel: PoisonLevel | undefined;

  // 中毒：怪物每次攻擊勇者時 6%→1級 / 12%→2級 / 18%→3級（每場戰鬥最多只觸發一次，不會連續升階）
  if (
    nextHeroHp > 0 &&
    !nextPoisonTriggeredInBattle &&
    battle.monsterTraits.includes('poison') &&
    nextPoisonLevel < 3
  ) {
    const targetStage = (nextPoisonLevel + 1) as 1 | 2 | 3;
    const triggerChance = project
      ? getPoisonStage(project, targetStage).triggerChance
      : [0.06, 0.12, 0.18][targetStage - 1];
    if (rng() < triggerChance) {
      nextPoisonLevel = targetStage;
      nextPoisonTriggeredInBattle = true;
      triggeredPoisonLevel = targetStage;
    }
  }

  let nextWeakenLevel: WeakenLevel = battle.heroWeakenLevel;
  let nextWeakenTriggeredInBattle = battle.weakenTriggeredInBattle;
  let triggeredWeakenLevel: WeakenLevel | undefined;
  let nextHeroAtk = battle.heroAtk;
  let nextHeroDef = battle.heroDef;
  let nextMonsterDef = battle.monsterDef;

  // 衰弱：怪物每次攻擊勇者時 6%→1級(*0.8) / 12%→2級(*0.65) / 18%→3級(*0.5)（每場戰鬥最多只觸發一次，不會連續升階）
  if (
    nextHeroHp > 0 &&
    !nextWeakenTriggeredInBattle &&
    battle.monsterTraits.includes('weaken') &&
    nextWeakenLevel < 3
  ) {
    const triggerChance = WEAKEN_TRIGGER_CHANCES[nextWeakenLevel as 0 | 1 | 2];
    if (rng() < triggerChance) {
      nextWeakenLevel = (nextWeakenLevel + 1) as WeakenLevel;
      nextWeakenTriggeredInBattle = true;
      triggeredWeakenLevel = nextWeakenLevel;
      const eff = applyWeakenToStats(battle.heroBaseAtk, battle.heroBaseDef, nextWeakenLevel);
      nextHeroAtk = eff.atk;
      nextHeroDef = eff.def;
      nextMonsterDef = getEffectiveMonsterDef(nextHeroAtk, battle.monsterBaseDef, battle.monsterTraits);
    }
  }

  const outcome = nextHeroHp <= 0 ? 'defeat' : 'ongoing';

  return {
    ...battle,
    heroHp: nextHeroHp,
    monsterHp: nextMonsterHp,
    heroAtk: nextHeroAtk,
    heroDef: nextHeroDef,
    monsterDef: nextMonsterDef,
    heroPoisonLevel: nextPoisonLevel,
    heroWeakenLevel: nextWeakenLevel,
    poisonTriggeredInBattle: nextPoisonTriggeredInBattle,
    weakenTriggeredInBattle: nextWeakenTriggeredInBattle,
    nextAttacker: 'hero',
    turnCount: battle.turnCount + 1,
    lastAction: {
      attacker: 'monster',
      damage: hit.damage,
      isCrit: hit.isCrit,
      drainedHp,
      triggeredPoisonLevel,
      triggeredWeakenLevel,
      seq: nextSeq,
    },
    outcome,
  };
}

export interface BattleFinalizeResult {
  runtime: GameRuntimeState;
  effect?: FloatingEffect;
  combatFlashPos?: GridPos;
}

/**
 * 怪物 HP = 0：勝利並結算獎勵、維持勇者原本位置（不移入怪物格）、保留戰鬥中觸發之中毒／衰弱等級、鐵門閘自動開啟與 Normal/True End 判定。
 */
export function finalizeBattleVictory(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  battle: BattleSession,
): BattleFinalizeResult {
  const currentGrid = runtime.floorGrids[battle.floor];
  const monster = project.monsters[battle.monsterId];
  if (!currentGrid || !monster) {
    return { runtime };
  }

  const nextGrid = cloneGrid(currentGrid);
  nextGrid[battle.targetPos.y][battle.targetPos.x] = 'floor';

  const bossBranch = resolveBossVictoryBranch(monster, runtime, project);
  const isVictory = bossBranch.isVictory;

  const prevPoisonLevel = (runtime.hero.statuses?.poisonLevel ?? 0) as PoisonLevel;
  const nextPoisonLevel: PoisonLevel = isVictory ? prevPoisonLevel : battle.heroPoisonLevel;
  const poisonTriggered = !isVictory && nextPoisonLevel > prevPoisonLevel;

  const prevWeakenLevel = normalizeWeakenLevel(runtime.hero.statuses);
  const nextWeakenLevel: WeakenLevel = isVictory ? prevWeakenLevel : battle.heroWeakenLevel;
  const weakenTriggered = !isVictory && nextWeakenLevel > prevWeakenLevel;

  const totalLoss = Math.max(0, battle.heroStartHp - battle.heroHp);
  const finalHp = battle.heroHp;
  const finalStatus: GameRuntimeState['status'] = isVictory ? 'victory' : 'playing';

  const poisonNotice = poisonTriggered
    ? (() => {
        const st = getPoisonStage(project, nextPoisonLevel as 1 | 2 | 3);
        return prevPoisonLevel === 0
          ? ` 觸發【中毒 ${nextPoisonLevel} 級】（每步 -${st.damagePerStep} HP）！`
          : ` 毒素惡化至【中毒 ${nextPoisonLevel} 級】（每步 -${st.damagePerStep} HP）！`;
      })()
    : '';

  const weakenNotice = weakenTriggered
    ? (() => {
        const pct = nextWeakenLevel === 3 ? '50%' : nextWeakenLevel === 2 ? '65%' : '80%';
        return prevWeakenLevel === 0
          ? ` 陷入【衰弱 ${nextWeakenLevel} 級】（攻防 ×${pct}）！`
          : ` 衰弱惡化至【衰弱 ${nextWeakenLevel} 級】（攻防 ×${pct}）！`;
      })()
    : '';

  const preGateRuntime: GameRuntimeState = {
    ...runtime,
    floorGrids: {
      ...runtime.floorGrids,
      [battle.floor]: nextGrid,
    },
    hero: {
      ...runtime.hero,
      pos: { ...runtime.hero.pos },
      facing: battle.facing,
      statuses: {
        ...runtime.hero.statuses,
        poisonLevel: nextPoisonLevel,
        weakenLevel: nextWeakenLevel,
      },
      hp: finalHp,
      gold: runtime.hero.gold + monster.gold,
      exp: runtime.hero.exp + monster.exp,
    },
    flags: bossBranch.flags,
    status: finalStatus,
    endingType: bossBranch.endingType ?? runtime.endingType,
    defeatedCount: runtime.defeatedCount + 1,
    lastMessage: runtime.lastMessage,
  };

  const gateCheck = applyAutoOpenIronGates(preGateRuntime, project);
  const gateNotice =
    gateCheck.opened.length > 0 && !bossBranch.customMessage
      ? ` ${gateCheck.opened.map((o) => `【${o.gate.name}】`).join('、')}已自動開啟！`
      : '';

  const messageText = bossBranch.customMessage
    ? bossBranch.customMessage
    : `擊敗【${monster.name}】！損血 ${totalLoss}，獲得 ${monster.gold} 金幣、${monster.exp} 經驗。${poisonNotice}${weakenNotice}${gateNotice}`;

  const statusTag = poisonTriggered
    ? `中毒Lv${nextPoisonLevel}!`
    : weakenTriggered
      ? `衰弱Lv${nextWeakenLevel}!`
      : '';

  return {
    runtime: {
      ...gateCheck.runtime,
      lastMessage: makeMsg(
        messageText,
        isVictory || bossBranch.customMessage || gateCheck.opened.length > 0
          ? 'success'
          : poisonTriggered || weakenTriggered
            ? 'warning'
            : 'combat',
      ),
    },
    combatFlashPos: { ...battle.targetPos },
    effect: makeEffect(
      battle.floor,
      battle.targetPos,
      gateCheck.opened.length > 0
        ? '鐵門開啟!'
        : statusTag
          ? totalLoss > 0
            ? `-${totalLoss} · ${statusTag}`
            : statusTag
          : totalLoss > 0
            ? `-${totalLoss} HP`
            : '無傷擊破!',
      gateCheck.opened.length > 0
        ? '#7fe3ab'
        : poisonTriggered
          ? nextPoisonLevel === 3
            ? '#f06a6a'
            : nextPoisonLevel === 2
              ? '#e2c044'
              : '#4cd97b'
          : weakenTriggered
            ? '#c084fc'
            : totalLoss > 0
              ? '#f06a6a'
              : '#44b878',
    ),
  };
}

/**
 * 戰鬥中途撤退：退出戰鬥畫面，怪物保留於原地，但已損失的 HP 與戰鬥中陷入的異常狀態不歸還！
 */
export function finalizeBattleRetreat(
  runtime: GameRuntimeState,
  battle: BattleSession,
): BattleFinalizeResult {
  const lostHp = Math.max(0, battle.heroStartHp - battle.heroHp);
  const clampedHp = Math.max(0, battle.heroHp);
  const isDead = clampedHp <= 0;

  return {
    runtime: {
      ...runtime,
      hero: {
        ...runtime.hero,
        facing: battle.facing,
        hp: clampedHp,
        statuses: {
          ...runtime.hero.statuses,
          poisonLevel: battle.heroPoisonLevel,
          weakenLevel: battle.heroWeakenLevel,
        },
      },
      status: isDead ? 'gameover' : runtime.status,
      lastMessage: makeMsg(
        isDead
          ? `撤退失敗，生命值已歸零 — Game Over！`
          : lostHp > 0
            ? `從與【${battle.monsterName}】的戰鬥中撤退！（已損失 ${lostHp} HP 不歸還）`
            : `從與【${battle.monsterName}】的戰鬥中撤退！`,
        'warning',
      ),
    },
    effect:
      lostHp > 0
        ? makeEffect(battle.floor, runtime.hero.pos, `撤退 (-${lostHp} HP)`, '#e29b38')
        : makeEffect(battle.floor, runtime.hero.pos, '撤退!', '#e29b38'),
  };
}

/**
 * 角色 HP = 0：戰敗直接 Game Over。
 */
export function finalizeBattleDefeat(
  runtime: GameRuntimeState,
  battle: BattleSession,
): BattleFinalizeResult {
  return {
    runtime: {
      ...runtime,
      hero: {
        ...runtime.hero,
        facing: battle.facing,
        hp: 0,
        statuses: {
          ...runtime.hero.statuses,
          poisonLevel: battle.heroPoisonLevel,
          weakenLevel: battle.heroWeakenLevel,
        },
      },
      status: 'gameover',
      lastMessage: makeMsg(`不敵【${battle.monsterName}】，勇者生命值歸零 — Game Over！`, 'warning'),
    },
    effect: makeEffect(battle.floor, runtime.hero.pos, '戰敗!', '#e05353'),
  };
}
