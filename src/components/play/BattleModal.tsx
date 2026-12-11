import { useEffect } from 'react';
import { LogOut, Swords } from 'lucide-react';
import { computeHeroBaseDamage } from '../../engine/combat';
import { useTowerStore } from '../../store/useTowerStore';
import type { MonsterTrait, PoisonLevel, WeakenLevel } from '../../types/schema';
import { SpritePreview } from '../common/SpritePreview';

function formatMonsterTraits(traits: MonsterTrait[]): string {
  if (!traits || traits.length === 0) return '無';
  const labels: string[] = [];
  if (traits.includes('first_strike')) labels.push('先攻');
  if (traits.includes('magic_attack')) labels.push('魔攻');
  if (traits.includes('poison')) labels.push('中毒');
  if (traits.includes('weaken')) labels.push('衰弱');
  if (traits.includes('life_drain')) labels.push('吸血');
  if (traits.includes('sturdy')) labels.push('堅固');
  if (traits.includes('irritable')) labels.push('暴躁');
  if (traits.includes('frenzied')) labels.push('狂暴');
  if (traits.includes('ferocious')) labels.push('兇暴');
  return labels.length > 0 ? labels.join(' · ') : '無';
}

function formatHeroStatus(poisonLevel: PoisonLevel, weakenLevel: WeakenLevel): string {
  const parts: string[] = [];
  if (poisonLevel > 0) parts.push(`中毒 ${poisonLevel} 級`);
  if (weakenLevel > 0) parts.push(`衰弱 ${weakenLevel} 級`);
  return parts.length > 0 ? parts.join(' · ') : '正常';
}

export function BattleModal() {
  const battle = useTowerStore((s) => s.activeBattle);
  const aiSpectateMode = useTowerStore((s) => s.aiSpectateMode);
  const aiSpectateSpeed = useTowerStore((s) => s.aiSpectateSpeed);
  const stepBattle = useTowerStore((s) => s.stepBattle);
  const retreatBattle = useTowerStore((s) => s.retreatBattle);
  const finishBattle = useTowerStore((s) => s.finishBattle);

  // Automatic round-by-round combat ticker: hero -> monster -> hero -> monster...
  useEffect(() => {
    if (!battle) return;
    // AI 觀戰暫停時同步暫停回合戰鬥推進
    if (aiSpectateMode === 'paused') return;

    const isAiFast = aiSpectateMode === 'running' && aiSpectateSpeed === 'fast';

    if (battle.outcome !== 'ongoing') {
      const doneTimer = window.setTimeout(() => {
        finishBattle();
      }, isAiFast ? 150 : 340);
      return () => window.clearTimeout(doneTimer);
    }

    const heroDmg = Math.max(
      1,
      computeHeroBaseDamage(
        battle.heroAtk,
        battle.monsterBaseDef,
        battle.monsterTraits,
        battle.atkThreshold,
      ),
    );
    const estTurns = Math.ceil(battle.monsterMaxHp / heroDmg);
    const stepDelay = isAiFast
      ? estTurns >= 20
        ? 30
        : estTurns >= 12
          ? 45
          : 80
      : estTurns >= 25
        ? 75
        : estTurns >= 14
          ? 145
          : estTurns >= 7
            ? 210
            : 270;

    const timer = window.setTimeout(() => {
      stepBattle();
    }, battle.turnCount === 0 ? (isAiFast ? 90 : 240) : stepDelay);

    return () => window.clearTimeout(timer);
  }, [battle, aiSpectateMode, aiSpectateSpeed, stepBattle, finishBattle]);

  // Keyboard shortcut: Q or Escape to retreat mid-battle (disabled during AI Spectate)
  useEffect(() => {
    if (!battle || battle.outcome !== 'ongoing' || aiSpectateMode !== 'off') return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'q' || e.key === 'Q' || e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        retreatBattle();
      }
    };

    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [battle, aiSpectateMode, retreatBattle]);

  if (!battle) return null;

  const monsterWasHit = battle.lastAction?.attacker === 'hero';
  const heroWasHit = battle.lastAction?.attacker === 'monster';
  const lastWasCrit = Boolean(battle.lastAction?.isCrit);
  const lastDrainedHp = battle.lastAction?.drainedHp ?? 0;
  const lastTrigPoison = battle.lastAction?.triggeredPoisonLevel;
  const lastTrigWeaken = battle.lastAction?.triggeredWeakenLevel;
  const lostSoFar = Math.max(0, battle.heroStartHp - battle.heroHp);
  const hasAbnormal = battle.heroPoisonLevel > 0 || battle.heroWeakenLevel > 0;

  const monsterHpPct =
    battle.monsterMaxHp > 0
      ? Math.max(0, Math.min(100, (battle.monsterHp / battle.monsterMaxHp) * 100))
      : 0;
  const heroHpPct =
    battle.heroStartHp > 0
      ? Math.max(0, Math.min(100, (battle.heroHp / battle.heroStartHp) * 100))
      : 0;

  return (
    <div
      id="battle-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
    >
      <div
        id="battle-modal"
        className="w-full max-w-[540px] overflow-hidden rounded-lg border-2 border-[#4ea4e8] bg-[#2a2f3a] shadow-[0_14px_40px_rgba(0,0,0,0.75)]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.035) 1px, transparent 0), radial-gradient(rgba(0,0,0,0.22) 1px, transparent 0)',
          backgroundSize: '12px 12px',
          backgroundPosition: '0 0, 6px 6px',
        }}
      >
        {/* Top VS Header with Retreat button at top-right */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 border-b border-[#424b5c] bg-[#1d222c]/90 px-4 py-2.5">
          <div
            id="battle-monster-name"
            className="truncate text-left text-base font-bold tracking-wide text-[#f2ece0]"
          >
            {battle.monsterName}
          </div>
          <div className="flex items-center justify-center gap-1.5 text-lg font-extrabold tracking-widest text-[#f2ca74] italic">
            <Swords className="h-4 w-4 text-[#d8a94b]" />
            VS
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <div
              id="battle-hero-name"
              className="text-right text-base font-bold tracking-wide text-[#f2ece0]"
            >
              勇者
            </div>
            <button
              id="btn-battle-retreat"
              type="button"
              disabled={battle.outcome !== 'ongoing'}
              onClick={retreatBattle}
              title={
                lostSoFar > 0
                  ? `立即撤退（已損失 ${lostSoFar} HP 將不會歸還）`
                  : '立即撤退退出戰鬥畫面'
              }
              className="flex shrink-0 items-center gap-1 rounded border border-[#d8a94b]/70 bg-[#2e2615] px-2.5 py-1 text-[11px] font-bold text-[#f5d55c] transition-colors hover:bg-[#42361c] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <LogOut className="h-3 w-3" />
              撤退(Q)
            </button>
          </div>
        </div>

        {/* Main Classic Symmetrical Body (NO colons anywhere) */}
        <div className="grid grid-cols-2 gap-4 px-5 py-4">
          {/* LEFT: Monster */}
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center gap-1.5">
              <div
                className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded border-2 bg-[#171b24] transition-transform duration-100 ${
                  monsterWasHit
                    ? lastWasCrit
                      ? 'scale-95 border-[#ffd94a] bg-[#4a2b12]'
                      : 'scale-95 border-[#f05c5c] bg-[#3b1c20]'
                    : 'border-[#4ea4e8]'
                }`}
              >
                <SpritePreview
                  spriteKey={battle.monsterSpriteKey}
                  assetKey={battle.monsterId}
                  size={42}
                  tintColor={battle.monsterColor}
                  alt={battle.monsterName}
                />
                {monsterWasHit && battle.lastAction && (
                  <span
                    className={`font-mono-num absolute -top-2.5 -right-2 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-bold shadow ${
                      lastWasCrit
                        ? 'bg-[#f59e0b] text-[#1a1205] ring-1 ring-[#fef08a]'
                        : 'bg-[#d93f3f] text-white'
                    }`}
                  >
                    {lastWasCrit ? `暴擊 -${battle.lastAction.damage}` : `-${battle.lastAction.damage}`}
                  </span>
                )}
              </div>
              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#141820]">
                <div
                  className="h-full bg-[#e05353] transition-all duration-150"
                  style={{ width: `${monsterHpPct}%` }}
                />
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <div className="flex items-baseline justify-between gap-2 border-b border-[#3a4252]/70 pb-1">
                <span className="text-[#c8d0de]">生命</span>
                <span
                  id="battle-monster-hp"
                  className={`font-mono-num text-sm font-bold ${
                    battle.monsterHp === 0 ? 'text-[#e05353]' : 'text-[#fff4dc]'
                  }`}
                >
                  {battle.monsterHp}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[#c8d0de]">攻擊力</span>
                <span id="battle-monster-atk" className="font-mono-num font-bold text-[#f4b97f]">
                  {battle.monsterAtk}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[#c8d0de]">防禦力</span>
                <span id="battle-monster-def" className="font-mono-num font-bold text-[#8fc2f7]">
                  {battle.monsterDef}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="shrink-0 text-[#c8d0de]">暴擊</span>
                <span id="battle-monster-crit" className="font-mono-num font-bold text-[#f5c536]">
                  {battle.monsterCritRate}% / {battle.monsterCritDamage}%
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="shrink-0 text-[#c8d0de]">屬性</span>
                <span
                  id="battle-monster-traits"
                  className="truncate font-semibold text-[#7fe3ab]"
                  title={formatMonsterTraits(battle.monsterTraits)}
                >
                  {formatMonsterTraits(battle.monsterTraits)}
                </span>
              </div>
            </div>
          </div>

          {/* RIGHT: Hero (mirrored, NO colons) */}
          <div className="flex items-start justify-end gap-3">
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <div className="flex items-baseline justify-between gap-2 border-b border-[#3a4252]/70 pb-1">
                <span
                  id="battle-hero-hp"
                  className={`font-mono-num text-sm font-bold ${
                    battle.heroHp === 0 ? 'text-[#e05353]' : 'text-[#fff4dc]'
                  }`}
                >
                  {battle.heroHp}
                </span>
                <span className="text-[#c8d0de]">生命</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span
                  id="battle-hero-atk"
                  className={`font-mono-num font-bold ${
                    battle.heroWeakenLevel > 0 ? 'text-[#d8b4fe]' : 'text-[#f4b97f]'
                  }`}
                >
                  {battle.heroAtk}
                </span>
                <span className="text-[#c8d0de]">攻擊力</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span
                  id="battle-hero-def"
                  className={`font-mono-num font-bold ${
                    battle.heroWeakenLevel > 0 ? 'text-[#d8b4fe]' : 'text-[#8fc2f7]'
                  }`}
                >
                  {battle.heroDef}
                </span>
                <span className="text-[#c8d0de]">防禦力</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span id="battle-hero-crit" className="font-mono-num font-bold text-[#f5c536]">
                  {battle.heroCritRate}% / {battle.heroCritDamage}%
                </span>
                <span className="shrink-0 text-[#c8d0de]">暴擊</span>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span
                  id="battle-hero-traits"
                  className={`truncate font-semibold ${
                    hasAbnormal ? 'text-[#d8b4fe]' : 'text-[#d6deeb]'
                  }`}
                  title={formatHeroStatus(battle.heroPoisonLevel, battle.heroWeakenLevel)}
                >
                  {formatHeroStatus(battle.heroPoisonLevel, battle.heroWeakenLevel)}
                </span>
                <span className="shrink-0 text-[#c8d0de]">屬性</span>
              </div>
            </div>

            <div className="flex flex-col items-center gap-1.5">
              <div
                className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded border-2 bg-[#171b24] transition-transform duration-100 ${
                  heroWasHit
                    ? lastWasCrit || lastDrainedHp > 0
                      ? 'scale-95 border-[#ffd94a] bg-[#4a1c12]'
                      : 'scale-95 border-[#f05c5c] bg-[#3b1c20]'
                    : 'border-[#4ea4e8]'
                }`}
              >
                <SpritePreview spriteKey="hero_down" size={42} alt="勇者" />
                {heroWasHit && battle.lastAction && (
                  <span
                    className={`font-mono-num absolute -top-2.5 -left-2 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-bold shadow ${
                      lastDrainedHp > 0
                        ? 'bg-[#9333ea] text-[#fef08a] ring-1 ring-[#e879f9]'
                        : lastWasCrit
                          ? 'bg-[#ef4444] text-[#fef08a] ring-1 ring-[#fde047]'
                          : 'bg-[#d93f3f] text-white'
                    }`}
                  >
                    {lastDrainedHp > 0
                      ? `吸血 -${battle.lastAction.damage + lastDrainedHp}`
                      : lastWasCrit
                        ? `暴擊 -${battle.lastAction.damage}`
                        : `-${battle.lastAction.damage}`}
                  </span>
                )}
              </div>
              <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[#141820]">
                <div
                  className="h-full bg-[#44b878] transition-all duration-150"
                  style={{ width: `${heroHpPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Combat Log */}
        <div className="flex items-center justify-between gap-3 border-t border-[#424b5c] bg-[#1a1f29]/95 px-5 py-2.5">
          <div id="battle-action-log" className="min-w-0 flex-1 truncate text-xs text-[#d4dce8]">
            {battle.outcome === 'victory' ? (
              <span className="font-bold text-[#7fe3ab]">
                勝利！擊敗了 {battle.monsterName}！
              </span>
            ) : battle.outcome === 'defeat' ? (
              <span className="font-bold text-[#f57878]">
                勇者生命值歸零 — Game Over！
              </span>
            ) : battle.lastAction ? (
              battle.lastAction.attacker === 'hero' ? (
                <span>
                  {lastWasCrit && <strong className="mr-1 text-[#ffd94a]">【暴擊！】</strong>}
                  勇者攻擊 <strong className="text-[#f2ca74]">{battle.monsterName}</strong>，造成{' '}
                  <strong
                    className={`font-mono-num ${lastWasCrit ? 'text-[#ffd94a]' : 'text-[#7fe3ab]'}`}
                  >
                    {battle.lastAction.damage}
                  </strong>{' '}
                  點傷害
                </span>
              ) : (
                <span>
                  {lastWasCrit && <strong className="mr-1 text-[#ff7b54]">【暴擊！】</strong>}
                  <strong className="text-[#f58484]">{battle.monsterName}</strong> 反擊勇者，造成{' '}
                  <strong
                    className={`font-mono-num ${lastWasCrit ? 'text-[#ffd94a]' : 'text-[#f58484]'}`}
                  >
                    {battle.lastAction.damage}
                  </strong>{' '}
                  點傷害
                  {lastDrainedHp > 0 && (
                    <strong className="ml-1 text-[#e879f9]">【吸血 -{lastDrainedHp}】</strong>
                  )}
                  {lastTrigPoison && (
                    <strong className="ml-1 text-[#6ef09a]">【中毒 {lastTrigPoison} 級】</strong>
                  )}
                  {lastTrigWeaken && (
                    <strong className="ml-1 text-[#d8b4fe]">【衰弱 {lastTrigWeaken} 級】</strong>
                  )}
                </span>
              )
            ) : (
              <span>
                戰鬥開始！（{battle.nextAttacker === 'monster' ? '怪物先攻' : '勇者先手'}）
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
