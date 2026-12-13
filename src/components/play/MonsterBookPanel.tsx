import { formatFloorLabel } from '../../engine/floorLabel';
import { Biohazard, BookOpen, Droplets, Flame, Shield, ShieldAlert, ShieldOff, X, Zap } from 'lucide-react';
import { calculateCombat, getEffectiveMonsterCrit } from '../../engine/combat';
import { getMonstersOnCurrentFloor } from '../../engine/gameLogic';
import { useTowerStore } from '../../store/useTowerStore';
import { SpritePreview } from '../common/SpritePreview';

export function MonsterBookPanel() {
  const project = useTowerStore((s) => s.project);
  const runtime = useTowerStore((s) => s.runtime);
  const isOpen = useTowerStore((s) => s.isMonsterBookOpen);
  const setOpen = useTowerStore((s) => s.setMonsterBookOpen);

  if (!isOpen) return null;

  const entries = getMonstersOnCurrentFloor(runtime, project);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        id="monster-book-panel"
        className="rpg-panel-brass flex max-h-[85vh] w-full max-w-lg flex-col gap-3 rounded-lg p-5"
      >
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#f2ca74]" />
            <div>
              <h2 className="text-base font-bold tracking-wide text-[#f2ca74]">
                本層怪物圖鑑（{formatFloorLabel(runtime.currentFloor, '/F', project)}）
              </h2>
              <p className="text-xs text-[#98a1b2]">共 {entries.length} 種存活怪物 · 基準預期損血（實戰含暴擊與特效）</p>
            </div>
          </div>
          <button
            id="btn-close-monster-book"
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {entries.length === 0 ? (
          <div className="rpg-inset rounded-md p-6 text-center text-xs text-[#8d96a8]">
            本層已無存活怪物。
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto pr-1">
            {entries.map(({ monster, count }) => {
              const combat = calculateCombat(runtime.hero, monster, project.config);
              const mCrit = getEffectiveMonsterCrit(monster);

              return (
                <div
                  key={monster.id}
                  className="rpg-inset flex flex-col gap-2 rounded-md p-2.5 transition-colors hover:border-[#414d63]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded border border-[#2c3445] bg-[#161a24]">
                        <SpritePreview
                          spriteKey={monster.spriteKey}
                          assetKey={monster.id}
                          size={28}
                          tintColor={monster.color}
                          alt={monster.name}
                        />
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-[#ebe4d3]">{monster.name}</span>
                          <span className="font-mono-num rounded bg-[#232a38] px-1.5 py-0.5 text-[10px] text-[#98a1b2]">
                            ×{count}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {monster.isBoss && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#d8a94b]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#f2ca74]">
                              <Flame className="h-2.5 w-2.5" />
                              BOSS
                            </span>
                          )}
                          {monster.traits.includes('first_strike') && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#e29b38]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#f3b65d]">
                              <Zap className="h-2.5 w-2.5" />
                              先攻
                            </span>
                          )}
                          {monster.traits.includes('magic_attack') && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#399ba8]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#77dce8]">
                              <ShieldAlert className="h-2.5 w-2.5" />
                              魔攻
                            </span>
                          )}
                          {monster.traits.includes('poison') && (
                            <span
                              title="每次攻擊：6%→1級(-5/步) / 12%→2級(-10/步) / 18%→3級(-20/步)（每場最多1次）"
                              className="inline-flex items-center gap-0.5 rounded bg-[#39c76d]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#6ef09a]"
                            >
                              <Biohazard className="h-2.5 w-2.5" />
                              中毒
                            </span>
                          )}
                          {monster.traits.includes('weaken') && (
                            <span
                              title="每次攻擊：6%→1級(×0.8) / 12%→2級(×0.65) / 18%→3級(×0.5)（每場最多1次）"
                              className="inline-flex items-center gap-0.5 rounded bg-[#a855f7]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#d8b4fe]"
                            >
                              <ShieldOff className="h-2.5 w-2.5" />
                              衰弱
                            </span>
                          )}
                          {monster.traits.includes('life_drain') && (
                            <span
                              title="每次攻擊：6% 機率吸取勇者（總HP × 3% + 33）生命"
                              className="inline-flex items-center gap-0.5 rounded bg-[#ec4899]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#f9a8d4]"
                            >
                              <Droplets className="h-2.5 w-2.5" />
                              吸血
                            </span>
                          )}
                          {monster.traits.includes('sturdy') && (
                            <span
                              title="堅固：勇者攻擊超過怪物防禦時，怪物防禦等於勇者攻擊"
                              className="inline-flex items-center gap-0.5 rounded bg-[#64748b]/30 px-1.5 py-0.5 text-[10px] font-semibold text-[#cbd5e1]"
                            >
                              <Shield className="h-2.5 w-2.5" />
                              堅固
                            </span>
                          )}
                          {monster.traits.includes('irritable') && (
                            <span
                              title="暴躁：基礎暴擊率 20%、暴擊傷害 200%"
                              className="inline-flex items-center gap-0.5 rounded bg-[#f5c536]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#ffd85c]"
                            >
                              暴躁
                            </span>
                          )}
                          {monster.traits.includes('frenzied') && (
                            <span
                              title="狂暴：基礎暴擊率 30%、暴擊傷害 300%"
                              className="inline-flex items-center gap-0.5 rounded bg-[#f97316]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#ffa057]"
                            >
                              狂暴
                            </span>
                          )}
                          {monster.traits.includes('ferocious') && (
                            <span
                              title="兇暴：基礎暴擊率 40%、暴擊傷害 400%"
                              className="inline-flex items-center gap-0.5 rounded bg-[#ef4444]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#ff7a7a]"
                            >
                              兇暴
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Expected HP Loss Badge */}
                    <div className="text-right">
                      <div className="text-[10px] text-[#8d96a8]">基準損血</div>
                      {!combat.canDefeat ? (
                        <div className="font-mono-num text-xs font-bold text-[#e05353]">
                          {combat.reason === 'cannot_pierce'
                            ? '無法破防'
                            : `血量不足 (${combat.totalHpLoss})`}
                        </div>
                      ) : combat.totalHpLoss === 0 ? (
                        <div className="font-mono-num text-sm font-bold text-[#44b878]">0 (無傷)</div>
                      ) : (
                        <div className="font-mono-num text-sm font-bold text-[#f2b857]">
                          -{combat.totalHpLoss.toLocaleString()}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Monster numerical stats */}
                  <div className="grid grid-cols-6 gap-1 border-t border-[#1e2432] pt-1.5 text-center text-[11px]">
                    <div>
                      <div className="text-[10px] text-[#7c8599]">生命</div>
                      <div className="font-mono-num font-semibold text-[#e6d9bf]">{monster.hp}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7c8599]">攻擊</div>
                      <div className="font-mono-num font-semibold text-[#f0a573]">{monster.atk}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7c8599]">防禦</div>
                      <div className="font-mono-num font-semibold text-[#7cb2eb]">{monster.def}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7c8599]">暴擊/暴傷</div>
                      <div className="font-mono-num font-semibold text-[#f5c536]">
                        {mCrit.critRate}%/{mCrit.critDamage}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7c8599]">金幣</div>
                      <div className="font-mono-num font-semibold text-[#f0c239]">{monster.gold}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#7c8599]">經驗</div>
                      <div className="font-mono-num font-semibold text-[#6bd19c]">{monster.exp}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end border-t border-[#2c3445] pt-3">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rpg-btn rounded-md px-4 py-1.5 text-xs font-semibold"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}
