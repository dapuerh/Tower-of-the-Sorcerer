import type { CombatResult, HeroStats, MonsterDef, MonsterTrait } from '../types/schema';

export const MIN_CRIT_RATE = 1;
export const MAX_CRIT_RATE = 99;
export const DEFAULT_CRIT_RATE = 5;

export const MIN_CRIT_DAMAGE = 150;
export const MAX_CRIT_DAMAGE = 500;
export const DEFAULT_CRIT_DAMAGE = 150;

export const MONSTER_CRIT_TRAIT_PRESETS = {
  irritable: { label: '暴躁', critRate: 20, critDamage: 200 },
  frenzied: { label: '狂暴', critRate: 30, critDamage: 300 },
  ferocious: { label: '兇暴', critRate: 40, critDamage: 400 },
} as const;

export type MonsterCritTrait = keyof typeof MONSTER_CRIT_TRAIT_PRESETS;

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
 * 經典魔塔基準戰鬥公式（非暴擊基準預估；即時回合戰鬥另外套用暴擊率與暴擊傷害）：
 * - heroDmg = Math.max(0, hero.atk - monster.def)
 * - 若 heroDmg === 0：無法破防（禁止開戰）
 * - monsterDmg = monster.traits 包含 'magic_attack' ? monster.atk : Math.max(0, monster.atk - hero.def)
 * - turns = Math.ceil(monster.hp / heroDmg)
 * - hits = monster.traits 包含 'first_strike' ? turns : turns - 1
 * - totalLoss = hits * monsterDmg
 * - 勝敗判定：hero.hp > totalLoss
 */
export function calculateCombat(
  hero: Pick<HeroStats, 'atk' | 'def'> & { hp?: number },
  monster: Pick<MonsterDef, 'hp' | 'atk' | 'def' | 'traits'>,
): CombatResult {
  const heroDmgPerHit = Math.max(0, hero.atk - monster.def);
  const hasMagicAttack = monster.traits.includes('magic_attack');
  const hasFirstStrike = monster.traits.includes('first_strike');
  const monsterDmgPerHit = hasMagicAttack
    ? Math.max(0, monster.atk)
    : Math.max(0, monster.atk - hero.def);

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
