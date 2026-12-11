import type {
  CombatResult,
  CombatThresholdConfig,
  GameConfig,
  HeroStats,
  HeroStatuses,
  MonsterDef,
  MonsterTrait,
  WeakenLevel,
} from '../types/schema';

export const MIN_CRIT_RATE = 1;
export const MAX_CRIT_RATE = 99;
export const DEFAULT_CRIT_RATE = 5;

export const MIN_CRIT_DAMAGE = 150;
export const MAX_CRIT_DAMAGE = 500;
export const DEFAULT_CRIT_DAMAGE = 150;

export const DEFAULT_ATK_THRESHOLD = 20;
export const DEFAULT_DEF_THRESHOLD = 20;

/** 衰弱各級對應攻防倍率（四捨五入至個位數） */
export const WEAKEN_STAT_MULTIPLIERS: readonly [number, number, number, number] = [
  1,
  0.8,
  0.65,
  0.5,
];

/** 衰弱每擊觸發機率：0→1 級 6%、1→2 級 12%、2→3 級 18% */
export const WEAKEN_TRIGGER_CHANCES: readonly [number, number, number] = [0.06, 0.12, 0.18];

/** 吸血每擊觸發機率 6%，吸取 總HP * 0.03 + 33（四捨五入至個位數） */
export const LIFE_DRAIN_CHANCE = 0.06;
export const LIFE_DRAIN_HP_RATIO = 0.03;
export const LIFE_DRAIN_FLAT_HP = 33;

export const MONSTER_CRIT_TRAIT_PRESETS = {
  irritable: { label: '暴躁', critRate: 20, critDamage: 200 },
  frenzied: { label: '狂暴', critRate: 30, critDamage: 300 },
  ferocious: { label: '兇暴', critRate: 40, critDamage: 400 },
} as const;

export type MonsterCritTrait = keyof typeof MONSTER_CRIT_TRAIT_PRESETS;

export function getCombatThresholds(
  config?: Pick<GameConfig, 'combatThresholds'> | CombatThresholdConfig | null,
): CombatThresholdConfig {
  const raw =
    config && 'combatThresholds' in config ? config.combatThresholds : (config as CombatThresholdConfig | undefined);
  const atkThreshold =
    typeof raw?.atkThreshold === 'number' && Number.isFinite(raw.atkThreshold)
      ? Math.max(0, Math.round(raw.atkThreshold))
      : DEFAULT_ATK_THRESHOLD;
  const defThreshold =
    typeof raw?.defThreshold === 'number' && Number.isFinite(raw.defThreshold)
      ? Math.max(0, Math.round(raw.defThreshold))
      : DEFAULT_DEF_THRESHOLD;
  return { atkThreshold, defThreshold };
}

export function normalizeWeakenLevel(statuses?: Partial<HeroStatuses> | null): WeakenLevel {
  const lvl = statuses?.weakenLevel;
  if (typeof lvl === 'number') {
    if (lvl >= 3) return 3;
    if (lvl === 2) return 2;
    if (lvl === 1) return 1;
  }
  return 0;
}

/**
 * 依據勇者衰弱等級計算實戰有效攻擊力與防禦力（四捨五入至個位數）：
 * 1級 *0.8、2級 *0.65、3級 *0.5。
 */
export function applyWeakenToStats(
  baseAtk: number,
  baseDef: number,
  weakenLevel: WeakenLevel,
): { atk: number; def: number } {
  const mult = WEAKEN_STAT_MULTIPLIERS[weakenLevel] ?? 1;
  if (mult === 1) {
    return { atk: baseAtk, def: baseDef };
  }
  return {
    atk: Math.max(0, Math.round(baseAtk * mult)),
    def: Math.max(0, Math.round(baseDef * mult)),
  };
}

export function getEffectiveHeroCombatStats(
  hero: Pick<HeroStats, 'atk' | 'def'> & { statuses?: Partial<HeroStatuses> },
): { atk: number; def: number; weakenLevel: WeakenLevel } {
  const weakenLevel = normalizeWeakenLevel(hero.statuses);
  const eff = applyWeakenToStats(hero.atk, hero.def, weakenLevel);
  return { ...eff, weakenLevel };
}

/**
 * 依怪物「堅固」特性計算有效防禦力：
 * 若怪物具堅固且勇者攻擊力超過怪物防禦力，則怪物防禦力 = 勇者攻擊力。
 */
export function getEffectiveMonsterDef(
  heroAtk: number,
  monsterBaseDef: number,
  monsterTraits: MonsterTrait[],
): number {
  if (monsterTraits.includes('sturdy') && heroAtk > monsterBaseDef) {
    return heroAtk;
  }
  return monsterBaseDef;
}

/**
 * 計算勇者單次基礎傷害（含「堅固」與攻擊力臨界點）：
 * - heroAtk > effectiveMonsterDef：heroAtk - effectiveMonsterDef
 * - 0 <= effectiveMonsterDef - heroAtk <= atkThreshold：1
 * - effectiveMonsterDef - heroAtk > atkThreshold：0（無法破防）
 */
export function computeHeroBaseDamage(
  heroAtk: number,
  monsterBaseDef: number,
  monsterTraits: MonsterTrait[],
  atkThreshold: number = DEFAULT_ATK_THRESHOLD,
): number {
  const effectiveDef = getEffectiveMonsterDef(heroAtk, monsterBaseDef, monsterTraits);
  if (heroAtk > effectiveDef) {
    return heroAtk - effectiveDef;
  }
  const deficit = effectiveDef - heroAtk;
  if (deficit <= Math.max(0, atkThreshold)) {
    return 1;
  }
  return 0;
}

/**
 * 計算怪物單次基礎傷害（含「魔攻」與防禦力臨界點）：
 * - 魔攻：直接造成 monsterAtk
 * - monsterAtk > heroDef：monsterAtk - heroDef
 * - 0 <= heroDef - monsterAtk <= defThreshold：1
 * - heroDef - monsterAtk > defThreshold：0（完全格擋）
 */
export function computeMonsterBaseDamage(
  monsterAtk: number,
  heroDef: number,
  monsterTraits: MonsterTrait[],
  defThreshold: number = DEFAULT_DEF_THRESHOLD,
): number {
  if (monsterTraits.includes('magic_attack')) {
    return Math.max(0, monsterAtk);
  }
  if (monsterAtk > heroDef) {
    return monsterAtk - heroDef;
  }
  const excessDef = heroDef - monsterAtk;
  if (excessDef <= Math.max(0, defThreshold)) {
    return 1;
  }
  return 0;
}

/** 計算吸血單次吸取量：總HP * 0.03 + 33（四捨五入至個位數） */
export function computeLifeDrainAmount(heroTotalHp: number): number {
  return Math.max(1, Math.round(Math.max(0, heroTotalHp) * LIFE_DRAIN_HP_RATIO + LIFE_DRAIN_FLAT_HP));
}

export function clampCritRate(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CRIT_RATE;
  return Math.min(MAX_CRIT_RATE, Math.max(MIN_CRIT_RATE, Math.round(value)));
}

export function clampCritDamage(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_CRIT_DAMAGE;
  return Math.min(MAX_CRIT_DAMAGE, Math.max(MIN_CRIT_DAMAGE, Math.round(value)));
}

export function getEffectiveHeroCrit(
  hero: Pick<HeroStats, 'critRate' | 'critDamage'>,
): { critRate: number; critDamage: number } {
  return {
    critRate: clampCritRate(hero.critRate ?? DEFAULT_CRIT_RATE),
    critDamage: clampCritDamage(hero.critDamage ?? DEFAULT_CRIT_DAMAGE),
  };
}

export function getMonsterTraitBaseCrit(
  traits: MonsterTrait[],
): { critRate: number; critDamage: number } {
  if (traits.includes('ferocious')) {
    return {
      critRate: MONSTER_CRIT_TRAIT_PRESETS.ferocious.critRate,
      critDamage: MONSTER_CRIT_TRAIT_PRESETS.ferocious.critDamage,
    };
  }
  if (traits.includes('frenzied')) {
    return {
      critRate: MONSTER_CRIT_TRAIT_PRESETS.frenzied.critRate,
      critDamage: MONSTER_CRIT_TRAIT_PRESETS.frenzied.critDamage,
    };
  }
  if (traits.includes('irritable')) {
    return {
      critRate: MONSTER_CRIT_TRAIT_PRESETS.irritable.critRate,
      critDamage: MONSTER_CRIT_TRAIT_PRESETS.irritable.critDamage,
    };
  }
  return { critRate: DEFAULT_CRIT_RATE, critDamage: DEFAULT_CRIT_DAMAGE };
}

export function getEffectiveMonsterCrit(
  monster: Pick<MonsterDef, 'traits' | 'critRate' | 'critDamage'>,
): { critRate: number; critDamage: number } {
  const base = getMonsterTraitBaseCrit(monster.traits ?? []);
  return {
    critRate: clampCritRate(monster.critRate ?? base.critRate),
    critDamage: clampCritDamage(monster.critDamage ?? base.critDamage),
  };
}

export function rollCritDamage(
  baseDamage: number,
  critRate: number,
  critDamage: number,
  rng: () => number = Math.random,
): { damage: number; isCrit: boolean } {
  if (baseDamage <= 0) {
    return { damage: 0, isCrit: false };
  }
  const rate = clampCritRate(critRate);
  const mult = clampCritDamage(critDamage);
  if (rng() < rate / 100) {
    return {
      damage: Math.max(1, Math.round(baseDamage * (mult / 100))),
      isCrit: true,
    };
  }
  return { damage: baseDamage, isCrit: false };
}

/**
 * 魔塔基準戰鬥公式（整合衰弱倍率、堅固特性與攻防臨界點；即時戰鬥另套用暴擊／中毒／衰弱／吸血機率）：
 */
export function calculateCombat(
  hero: Pick<HeroStats, 'atk' | 'def'> & { hp?: number; statuses?: Partial<HeroStatuses> },
  monster: Pick<MonsterDef, 'hp' | 'atk' | 'def' | 'traits'>,
  thresholds?: CombatThresholdConfig | Pick<GameConfig, 'combatThresholds'> | null,
): CombatResult {
  const { atkThreshold, defThreshold } = getCombatThresholds(thresholds);
  const effHero = getEffectiveHeroCombatStats(hero);
  const traits = monster.traits ?? [];

  const heroDmgPerHit = computeHeroBaseDamage(effHero.atk, monster.def, traits, atkThreshold);
  const monsterDmgPerHit = computeMonsterBaseDamage(monster.atk, effHero.def, traits, defThreshold);
  const hasFirstStrike = traits.includes('first_strike');

  if (heroDmgPerHit === 0) {
    return {
      canDefeat: false,
      reason: 'cannot_pierce',
      heroDmgPerHit: 0,
      monsterDmgPerHit,
      turns: Infinity,
      heroHitsTaken: Infinity,
      totalHpLoss: Infinity,
    };
  }

  const turns = Math.max(1, Math.ceil(monster.hp / heroDmgPerHit));
  const heroHitsTaken = hasFirstStrike ? turns : Math.max(0, turns - 1);
  const totalHpLoss = heroHitsTaken * monsterDmgPerHit;

  if (typeof hero.hp === 'number' && hero.hp <= totalHpLoss) {
    return {
      canDefeat: false,
      reason: 'insufficient_hp',
      heroDmgPerHit,
      monsterDmgPerHit,
      turns,
      heroHitsTaken,
      totalHpLoss,
    };
  }

  return {
    canDefeat: true,
    heroDmgPerHit,
    monsterDmgPerHit,
    turns,
    heroHitsTaken,
    totalHpLoss,
  };
}
