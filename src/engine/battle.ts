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
} from '../types/schema';
import { getEffectiveHeroCrit, getEffectiveMonsterCrit, rollCritDamage } from './combat';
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
 */
export function startBattleSession(
  runtime: GameRuntimeState,
  targetPos: GridPos,
  facing: Direction,
  monster: MonsterDef,
): BattleSession {
  const heroPoisonLevel = (runtime.hero.statuses?.poisonLevel ?? 0) as PoisonLevel;
  const monsterFirst = monster.traits.includes('first_strike');
  const heroCrit = getEffectiveHeroCrit(runtime.hero);
  const monsterCrit = getEffectiveMonsterCrit(monster);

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
    monsterDef: monster.def,
    monsterCritRate: monsterCrit.critRate,
    monsterCritDamage: monsterCrit.critDamage,
    monsterTraits: [...monster.traits],
    heroStartHp: runtime.hero.hp,
    heroHp: runtime.hero.hp,
    heroAtk: runtime.hero.atk,
    heroDef: runtime.hero.def,
    heroCritRate: heroCrit.critRate,
    heroCritDamage: heroCrit.critDamage,
    heroPoisonLevel,
    nextAttacker: monsterFirst ? 'monster' : 'hero',
    turnCount: 0,
    lastAction: null,
    outcome: 'ongoing',
  };
}

/**
 * 推進戰鬥一個攻擊步驟（套用雙方暴擊率與暴擊傷害）：
 * 角色攻擊怪物 -> 怪物攻擊角色 -> 角色攻擊怪物 -> ...
 * 直至任何一方 HP === 0 為止。
 */
export function advanceBattleStep(
  battle: BattleSession,
  rng: () => number = Math.random,
): BattleSession {
  if (battle.outcome !== 'ongoing') {
    return battle;
  }

  const nextSeq = (battle.lastAction?.seq ?? 0) + 1;

  if (battle.nextAttacker === 'hero') {
    const baseHeroDmg = Math.max(0, battle.heroAtk - battle.monsterDef);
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

  const isMagic = battle.monsterTraits.includes('magic_attack');
  const baseMonsterDmg = isMagic
    ? Math.max(0, battle.monsterAtk)
    : Math.max(0, battle.monsterAtk - battle.heroDef);
  const hit = rollCritDamage(baseMonsterDmg, battle.monsterCritRate, battle.monsterCritDamage, rng);
  const nextHeroHp = Math.max(0, battle.heroHp - hit.damage);
  const outcome = nextHeroHp <= 0 ? 'defeat' : 'ongoing';

  return {
    ...battle,
    heroHp: nextHeroHp,
    nextAttacker: 'hero',
    turnCount: battle.turnCount + 1,
    lastAction: { attacker: 'monster', damage: hit.damage, isCrit: hit.isCrit, seq: nextSeq },
    outcome,
  };
}

export interface BattleFinalizeResult {
  runtime: GameRuntimeState;
  effect?: FloatingEffect;
  combatFlashPos?: GridPos;
}

/**
 * 怪物 HP = 0：勝利並結算獎勵、移入該格、處理三階段中毒、鐵門閘自動開啟與 Normal/True End 判定。
 */
export function finalizeBattleVictory(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  battle: BattleSession,
  rng: () => number = Math.random,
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
  let nextPoisonLevel: PoisonLevel = prevPoisonLevel;
  let poisonTriggered = false;

  if (!isVictory && monster.traits.includes('poison') && prevPoisonLevel < 3) {
    const targetStageLevel = (prevPoisonLevel + 1) as 1 | 2 | 3;
    const stageCfg = getPoisonStage(project, targetStageLevel);
    if (rng() < stageCfg.triggerChance) {
      nextPoisonLevel = targetStageLevel;
      poisonTriggered = true;
    }
  }

  const totalLoss = Math.max(0, battle.heroStartHp - battle.heroHp);
  let finalHp = battle.heroHp;
  let finalStatus: GameRuntimeState['status'] = isVictory ? 'victory' : 'playing';
  let poisonStepDeath = false;

  // 若進入戰鬥前已處於中毒狀態，本步移動後仍依原中毒等級扣血
  if (finalStatus === 'playing' && prevPoisonLevel > 0) {
    const prevStage = getPoisonStage(project, prevPoisonLevel as 1 | 2 | 3);
    const stepDmg = Math.max(0, prevStage.damagePerStep);
    if (stepDmg > 0) {
      finalHp = finalHp - stepDmg;
      if (finalHp <= 0) {
        finalHp = 0;
        finalStatus = 'gameover';
        poisonStepDeath = true;
      }
    }
  }

  const poisonNotice = poisonTriggered
    ? (() => {
        const st = getPoisonStage(project, nextPoisonLevel as 1 | 2 | 3);
        return prevPoisonLevel === 0
          ? ` 觸發【中毒 ${nextPoisonLevel} 級】（每步 -${st.damagePerStep} HP）！`
          : ` 毒素惡化至【中毒 ${nextPoisonLevel} 級】（每步 -${st.damagePerStep} HP）！`;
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
      pos: { ...battle.targetPos },
      facing: battle.facing,
      statuses: {
        ...runtime.hero.statuses,
        poisonLevel: nextPoisonLevel,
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

  const messageText = poisonStepDeath
    ? `擊敗【${monster.name}】後中毒 ${prevPoisonLevel} 級發作，生命值歸零 — Game Over！`
    : bossBranch.customMessage
      ? bossBranch.customMessage
      : `擊敗【${monster.name}】！損血 ${totalLoss}，獲得 ${monster.gold} 金幣、${monster.exp} 經驗。${poisonNotice}${gateNotice}`;

  return {
    runtime: {
      ...gateCheck.runtime,
      lastMessage: makeMsg(
        messageText,
        poisonStepDeath
          ? 'warning'
          : isVictory || bossBranch.customMessage || gateCheck.opened.length > 0
            ? 'success'
            : poisonTriggered
              ? 'warning'
              : 'combat',
      ),
    },
    combatFlashPos: { ...battle.targetPos },
    effect: makeEffect(
      battle.floor,
      battle.targetPos,
      poisonStepDeath
        ? '毒發身亡!'
        : gateCheck.opened.length > 0
          ? '鐵門開啟!'
          : poisonTriggered
            ? totalLoss > 0
              ? `-${totalLoss} · 中毒Lv${nextPoisonLevel}!`
              : `中毒Lv${nextPoisonLevel}!`
            : totalLoss > 0
              ? `-${totalLoss} HP`
              : '無傷擊破!',
      poisonStepDeath
        ? '#e05353'
        : gateCheck.opened.length > 0
          ? '#7fe3ab'
          : poisonTriggered
            ? nextPoisonLevel === 3
              ? '#f06a6a'
              : nextPoisonLevel === 2
                ? '#e2c044'
                : '#4cd97b'
            : totalLoss > 0
              ? '#f06a6a'
              : '#44b878',
    ),
  };
}

/**
 * 戰鬥中途撤退：退出戰鬥畫面，怪物保留於原地，但角色已損失的 HP 不歸還！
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
      },
      status: 'gameover',
      lastMessage: makeMsg(`不敵【${battle.monsterName}】，勇者生命值歸零 — Game Over！`, 'warning'),
    },
    effect: makeEffect(battle.floor, runtime.hero.pos, '戰敗!', '#e05353'),
  };
}
