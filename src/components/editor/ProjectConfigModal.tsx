import { useState } from 'react';
import { Lock, Save, X } from 'lucide-react';
import { DEFAULT_PLAY_WINDOW_TITLE, normalizeProjectId } from '../../data/projectFactory';
import { getProjectMode } from '../../engine/floorLabel';
import { useTowerStore } from '../../store/useTowerStore';
import type { GameConfig } from '../../types/schema';

interface ProjectConfigModalProps {
  onClose: () => void;
}

export function ProjectConfigModal({ onClose }: ProjectConfigModalProps) {
  const project = useTowerStore((s) => s.project);
  const config = project.config;
  const updateConfig = useTowerStore((s) => s.updateConfig);
  const updateProjectMeta = useTowerStore((s) => s.updateProjectMeta);

  const projectMode = getProjectMode(project);
  const lockedProjectId = normalizeProjectId(projectMode, project.meta.projectId, true);

  const [titleDraft, setTitleDraft] = useState(project.meta.title);
  const [playTitleDraft, setPlayTitleDraft] = useState(project.meta.playTitle ?? '');
  const [draft, setDraft] = useState<GameConfig>(() => JSON.parse(JSON.stringify(config)));

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateProjectMeta({
      title: titleDraft.trim() || project.meta.title,
      playTitle: playTitleDraft.trim(),
    });
    updateConfig((prev) => ({ ...draft, randomMode: prev.randomMode }));
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        id="project-config-modal"
        className="rpg-panel-brass max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg p-5"
      >
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <h3 className="text-base font-bold text-[#f2ca74]">專案標題、初始屬性與商店設定</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 flex flex-col gap-4">
          {/* Project Identity & Play Window Title */}
          <div className="flex flex-col gap-2.5 border-b border-[#2c3445] pb-3.5">
            <div className="text-xs font-semibold text-[#d8a94b]">專案名稱與遊玩窗口標題</div>
            <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
              <span>專案名稱</span>
              <input
                id="config-project-title"
                type="text"
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="rpg-inset rounded-md px-2.5 py-1.5 text-sm text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
              <span>遊玩窗口標題名字</span>
              <input
                id="config-project-play-title"
                type="text"
                value={playTitleDraft}
                onChange={(e) => setPlayTitleDraft(e.target.value)}
                placeholder={DEFAULT_PLAY_WINDOW_TITLE}
                className="rpg-inset rounded-md px-2.5 py-1.5 text-sm text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
              <span className="flex items-center gap-1">
                <Lock className="h-3 w-3 text-[#d8a94b]" />
                文件編號（建立後不可更改）
              </span>
              <input
                type="text"
                value={lockedProjectId}
                readOnly
                disabled
                className="rpg-inset font-mono-num cursor-not-allowed rounded-md px-2.5 py-1.5 text-sm text-[#8d96a8] opacity-75"
              />
              <span className="text-[10px] text-[#8d96a8]">
                專案建立後不允許更改文件編號，如需修改請透過 Antigravity 提出指令。
              </span>
            </label>
          </div>

          {/* Initial Hero Stats */}
          <div>
            <div className="mb-2 text-xs font-semibold text-[#d8a94b]">主角開局初始屬性</div>
            <div className="grid grid-cols-3 gap-2.5">
              <Field
                label="初始生命 HP"
                value={draft.initialHero.hp}
                onChange={(hp) =>
                  setDraft((d) => ({ ...d, initialHero: { ...d.initialHero, hp } }))
                }
              />
              <Field
                label="初始攻擊 ATK"
                value={draft.initialHero.atk}
                onChange={(atk) =>
                  setDraft((d) => ({ ...d, initialHero: { ...d.initialHero, atk } }))
                }
              />
              <Field
                label="初始防禦 DEF"
                value={draft.initialHero.def}
                onChange={(def) =>
                  setDraft((d) => ({ ...d, initialHero: { ...d.initialHero, def } }))
                }
              />
              <Field
                label="初始黃鑰匙"
                value={draft.initialHero.keys.yellow}
                onChange={(yellow) =>
                  setDraft((d) => ({
                    ...d,
                    initialHero: {
                      ...d.initialHero,
                      keys: { ...d.initialHero.keys, yellow },
                    },
                  }))
                }
              />
              <Field
                label="初始藍鑰匙"
                value={draft.initialHero.keys.blue}
                onChange={(blue) =>
                  setDraft((d) => ({
                    ...d,
                    initialHero: {
                      ...d.initialHero,
                      keys: { ...d.initialHero.keys, blue },
                    },
                  }))
                }
              />
              <Field
                label="初始紅鑰匙"
                value={draft.initialHero.keys.red}
                onChange={(red) =>
                  setDraft((d) => ({
                    ...d,
                    initialHero: {
                      ...d.initialHero,
                      keys: { ...d.initialHero.keys, red },
                    },
                  }))
                }
              />
            </div>
          </div>

          {/* Shop Config */}
          <div className="border-t border-[#2c3445] pt-3">
            <div className="mb-2 text-xs font-semibold text-[#d8a94b]">金幣商店規則</div>
            <div className="grid grid-cols-2 gap-2.5">
              <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
                <span>商店名稱</span>
                <input
                  type="text"
                  value={draft.shop.name}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, shop: { ...d.shop, name: e.target.value } }))
                  }
                  className="rpg-inset rounded-md px-2.5 py-1.5 text-sm text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
                <span>定價模式</span>
                <select
                  id="config-shop-pricing-mode"
                  value={draft.shop.pricingMode}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      shop: { ...d.shop, pricingMode: e.target.value as 'linear' | 'fixed' },
                    }))
                  }
                  className="rpg-inset rounded-md px-2.5 py-1.5 text-sm text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                >
                  <option value="linear">隨購買次數遞增</option>
                  <option value="fixed">固定價格</option>
                </select>
              </label>

              <Field
                label="基礎金幣費用"
                value={draft.shop.baseCost}
                onChange={(baseCost) =>
                  setDraft((d) => ({ ...d, shop: { ...d.shop, baseCost } }))
                }
              />
              <Field
                label="每次遞增費用"
                value={draft.shop.costStep}
                onChange={(costStep) =>
                  setDraft((d) => ({ ...d, shop: { ...d.shop, costStep } }))
                }
              />
              <Field
                label="解毒服務費用（固定金幣）"
                value={draft.shop.antidoteCost ?? 30}
                onChange={(antidoteCost) =>
                  setDraft((d) => ({ ...d, shop: { ...d.shop, antidoteCost } }))
                }
              />
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-2.5">
              <Field
                label="單次生命提升"
                value={draft.shop.hpGain}
                onChange={(hpGain) => setDraft((d) => ({ ...d, shop: { ...d.shop, hpGain } }))}
              />
              <Field
                label="單次攻擊提升"
                value={draft.shop.atkGain}
                onChange={(atkGain) => setDraft((d) => ({ ...d, shop: { ...d.shop, atkGain } }))}
              />
              <Field
                label="單次防禦提升"
                value={draft.shop.defGain}
                onChange={(defGain) => setDraft((d) => ({ ...d, shop: { ...d.shop, defGain } }))}
              />
            </div>
          </div>

          {/* Combat Thresholds (Backend-only, hidden from Play HUD) */}
          <div className="border-t border-[#2c3445] pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#f2ca74]">
                勇者攻防臨界點（僅後台可調，遊戲面板不顯示）
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field
                label="攻擊力臨界點（預設 20）"
                value={draft.combatThresholds?.atkThreshold ?? 20}
                onChange={(atkThreshold) =>
                  setDraft((d) => ({
                    ...d,
                    combatThresholds: {
                      atkThreshold,
                      defThreshold: d.combatThresholds?.defThreshold ?? 20,
                    },
                  }))
                }
              />
              <Field
                label="防禦力臨界點（預設 20）"
                value={draft.combatThresholds?.defThreshold ?? 20}
                onChange={(defThreshold) =>
                  setDraft((d) => ({
                    ...d,
                    combatThresholds: {
                      atkThreshold: d.combatThresholds?.atkThreshold ?? 20,
                      defThreshold,
                    },
                  }))
                }
              />
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-[#8d96a8]">
              攻防差落於 0～臨界點內造成 1 點傷害，超過臨界點則為 0 點傷害。
            </p>
          </div>

          {/* Status Effect Config (3-Stage Poison) */}
          <div className="border-t border-[#2c3445] pt-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#6ef09a]">
                三階段中毒規則（每擊判定 · 每場戰鬥最多觸發 1 次 · HP ≤ 0 直接 Game Over）
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {([0, 1, 2] as const).map((idx) => {
                const st = draft.poison?.stages?.[idx] ?? {
                  damagePerStep: [5, 10, 20][idx],
                  triggerChance: [0.06, 0.12, 0.18][idx],
                };
                const updateStage = (patch: Partial<typeof st>) => {
                  setDraft((d) => {
                    const baseStages = d.poison?.stages ?? [
                      { damagePerStep: 5, triggerChance: 0.06 },
                      { damagePerStep: 10, triggerChance: 0.12 },
                      { damagePerStep: 20, triggerChance: 0.18 },
                    ];
                    const nextStages = [...baseStages] as GameConfig['poison']['stages'];
                    nextStages[idx] = { ...nextStages[idx], ...patch };
                    return { ...d, poison: { stages: nextStages } };
                  });
                };

                return (
                  <div
                    key={idx}
                    className="rpg-inset grid grid-cols-3 items-center gap-2 rounded-md px-2.5 py-2"
                  >
                    <div className="text-xs font-semibold text-[#d4dce8]">
                      中毒 {idx + 1} 級
                      <div className="text-[10px] font-normal text-[#8d96a8]">
                        {idx === 0 ? '怪物攻擊正常勇者' : `怪物攻擊中毒 ${idx} 級勇者`}
                      </div>
                    </div>
                    <Field
                      label="每步扣血 HP"
                      value={st.damagePerStep}
                      onChange={(damagePerStep) => updateStage({ damagePerStep })}
                    />
                    <Field
                      label="每擊機率 (%)"
                      value={Math.round(st.triggerChance * 100)}
                      onChange={(pct) =>
                        updateStage({ triggerChance: Math.min(100, Math.max(0, pct)) / 100 })
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-[#2c3445] pt-3">
            <button type="button" onClick={onClose} className="rpg-btn rounded-md px-3.5 py-2 text-xs">
              取消
            </button>
            <button
              id="config-save-btn"
              type="submit"
              className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-4 py-2 text-xs"
            >
              <Save className="h-3.5 w-3.5" />
              儲存設定
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-sm text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
      />
    </label>
  );
}
