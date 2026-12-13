import { formatFloorLabel } from '../../engine/floorLabel';
import { useEffect, useState } from 'react';
import {
  Biohazard,
  Check,
  Gamepad2,
  KeyRound,
  PackagePlus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  clampCritDamage,
  clampCritRate,
  getEffectiveHeroCrit,
  normalizeWeakenLevel,
} from '../../engine/combat';
import { type DeveloperCheatPayload, useTowerStore } from '../../store/useTowerStore';
import type { ItemDef, PoisonLevel, WeakenLevel } from '../../types/schema';
import { SpritePreview } from '../common/SpritePreview';

const EXTRA_STATUS_PRESETS = ['詛咒', '燃燒'];

function buildDraftFromStore(): DeveloperCheatPayload {
  const { runtime, project } = useTowerStore.getState();
  const crit = getEffectiveHeroCrit(runtime.hero);
  const mergedVars: Record<string, number> = {};
  for (const v of project.variables ?? []) {
    if (v.name.trim()) mergedVars[v.name.trim()] = v.initialValue;
  }
  for (const [k, val] of Object.entries(runtime.variables ?? {})) {
    mergedVars[k] = val;
  }
  return {
    hp: runtime.hero.hp,
    atk: runtime.hero.atk,
    def: runtime.hero.def,
    critRate: crit.critRate,
    critDamage: crit.critDamage,
    gold: runtime.hero.gold,
    exp: runtime.hero.exp,
    keys: { ...runtime.hero.keys },
    tools: {
      monsterBook: Boolean(runtime.hero.tools?.monsterBook),
      teleporter: Boolean(runtime.hero.tools?.teleporter),
    },
    poisonLevel: (runtime.hero.statuses?.poisonLevel ?? 0) as PoisonLevel,
    weakenLevel: normalizeWeakenLevel(runtime.hero.statuses),
    extraStatuses: [...(runtime.hero.statuses?.extra ?? [])],
    targetFloor: runtime.currentFloor,
    flags: { ...(runtime.flags ?? {}) },
    variables: mergedVars,
  };
}

export function DeveloperCheatView() {
  const project = useTowerStore((s) => s.project);
  const runtime = useTowerStore((s) => s.runtime);
  const applyDeveloperCheat = useTowerStore((s) => s.applyDeveloperCheat);
  const setMode = useTowerStore((s) => s.setMode);

  const [draft, setDraft] = useState<DeveloperCheatPayload>(buildDraftFromStore);
  const [isDirty, setIsDirty] = useState(false);
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  // Sync draft when live runtime changes externally (only if user hasn't edited draft)
  useEffect(() => {
    if (!isDirty) {
      setDraft(buildDraftFromStore());
    }
  }, [runtime, isDirty]);

  const updateDraft = (updater: (prev: DeveloperCheatPayload) => DeveloperCheatPayload) => {
    setDraft((prev) => updater(prev));
    setIsDirty(true);
    setAppliedNotice(null);
  };

  const handleApply = (switchToPlay = false) => {
    applyDeveloperCheat(draft);
    setIsDirty(false);
    setAppliedNotice(
      `已將參數套用至當前遊戲（${formatFloorLabel(draft.targetFloor, 'F', project)} · HP ${draft.hp} / ATK ${draft.atk} / DEF ${draft.def} · 暴擊 ${clampCritRate(draft.critRate)}% / ${clampCritDamage(draft.critDamage)}%）！`,
    );
    if (switchToPlay) {
      setMode('play');
    }
  };

  const handleResetDraft = () => {
    setDraft(buildDraftFromStore());
    setIsDirty(false);
    setAppliedNotice(null);
  };

  const applyItemToDraft = (item: ItemDef) => {
    const eff = item.effect;
    updateDraft((prev) => ({
      ...prev,
      hp: prev.hp + (eff.hp ?? 0),
      atk: prev.atk + (eff.atk ?? 0),
      def: prev.def + (eff.def ?? 0),
      critRate: eff.critRate ? clampCritRate(prev.critRate + eff.critRate) : prev.critRate,
      critDamage: eff.critDamage
        ? clampCritDamage(prev.critDamage + eff.critDamage)
        : prev.critDamage,
      gold: prev.gold + (eff.gold ?? 0),
      keys: eff.keyColor
        ? {
            ...prev.keys,
            [eff.keyColor]: prev.keys[eff.keyColor] + (eff.keyAmount ?? 1),
          }
        : prev.keys,
      tools: {
        monsterBook: prev.tools.monsterBook || eff.unlockTool === 'monster_book',
        teleporter: prev.tools.teleporter || eff.unlockTool === 'teleporter',
      },
      poisonLevel: eff.curePoison ? 0 : prev.poisonLevel,
    }));
  };

  const toggleExtraStatus = (label: string) => {
    updateDraft((prev) => {
      const exists = prev.extraStatuses.includes(label);
      return {
        ...prev,
        extraStatuses: exists
          ? prev.extraStatuses.filter((s) => s !== label)
          : [...prev.extraStatuses, label],
      };
    });
  };

  const itemsList = Object.values(project.items);

  return (
    <div id="developer-cheat-view" className="mx-auto flex w-full max-w-[1160px] flex-col gap-4">
      {/* Top Banner & Apply Action Bar */}
      <div className="rpg-panel-brass flex flex-wrap items-center justify-between gap-3 rounded-lg px-4 py-3.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#7c6438] bg-[#1a202c]">
            <Wrench className="h-4 w-4 text-[#f2ca74]" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#f2ca74]">開發者作弊控制台</h2>
            <p className="text-xs text-[#98a1b2]">
              調整角色數值、鑰匙、特殊道具與異常狀態；所有修改需點擊右側【套用】才會即時生效於遊戲中
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDirty && (
            <span
              id="cheat-dirty-badge"
              className="rounded border border-[#e29b38]/60 bg-[#e29b38]/15 px-2.5 py-1 text-xs font-semibold text-[#f5c77e]"
            >
              尚有未套用的變更
            </span>
          )}
          <button
            id="btn-cheat-reset"
            type="button"
            onClick={handleResetDraft}
            className="rpg-btn flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重設草稿
          </button>
          <button
            id="btn-cheat-apply"
            type="button"
            onClick={() => handleApply(false)}
            className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs"
          >
            <Check className="h-3.5 w-3.5" />
            套用
          </button>
          <button
            id="btn-cheat-apply-play"
            type="button"
            onClick={() => handleApply(true)}
            className="rpg-btn flex items-center gap-1.5 rounded-md border-[#44b878]/60 px-3.5 py-1.5 text-xs font-semibold text-[#7fe3ab]"
          >
            <Gamepad2 className="h-3.5 w-3.5" />
            套用並返回遊玩
          </button>
        </div>
      </div>

      {appliedNotice && (
        <div
          id="cheat-applied-notice"
          className="rounded-md border border-[#44b878]/50 bg-[#44b878]/12 px-4 py-2 text-xs font-semibold text-[#7fe3ab]"
        >
          {appliedNotice}
        </div>
      )}

      {/* Quick Presets Row */}
      <div className="rpg-panel flex flex-wrap items-center gap-2 rounded-lg px-4 py-2.5">
        <span className="text-xs font-semibold text-[#98a1b2]">快速測試預設（填入草稿）：</span>
        <button
          id="btn-cheat-preset-god"
          type="button"
          onClick={() =>
            updateDraft((d) => ({
              ...d,
              hp: 9999,
              atk: 500,
              def: 500,
              gold: 2000,
              exp: 1000,
              keys: { yellow: 20, blue: 15, red: 10 },
              tools: { monsterBook: true, teleporter: true },
              poisonLevel: 0,
              extraStatuses: [],
            }))
          }
          className="rpg-btn flex items-center gap-1 rounded px-2.5 py-1 text-xs text-[#f2ca74]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          無敵神裝
        </button>
        <button
          type="button"
          onClick={() =>
            updateDraft((d) => ({
              ...d,
              keys: { yellow: 10, blue: 10, red: 5 },
              tools: { monsterBook: true, teleporter: true },
            }))
          }
          className="rpg-btn flex items-center gap-1 rounded px-2.5 py-1 text-xs text-[#7fe3ab]"
        >
          <KeyRound className="h-3.5 w-3.5" />
          解鎖圖鑑／傳送＋滿鑰匙
        </button>
        <button
          type="button"
          onClick={() =>
            updateDraft((d) => ({
              ...d,
              poisonLevel: 0,
              extraStatuses: [],
            }))
          }
          className="rpg-btn flex items-center gap-1 rounded px-2.5 py-1 text-xs text-[#8fc2f7]"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          清除所有異常狀態
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left Card: Hero Parameters & Statuses */}
        <div className="rpg-panel flex flex-col gap-4 rounded-lg p-4">
          <div className="border-b border-[#2b3344] pb-2">
            <h3 className="text-sm font-bold text-[#f2ca74]">角色參數與異常狀態</h3>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <NumInput
              id="cheat-hp"
              label="生命 HP"
              value={draft.hp}
              min={1}
              onChange={(hp) => updateDraft((d) => ({ ...d, hp }))}
            />
            <NumInput
              id="cheat-atk"
              label="攻擊 ATK"
              value={draft.atk}
              min={0}
              onChange={(atk) => updateDraft((d) => ({ ...d, atk }))}
            />
            <NumInput
              id="cheat-def"
              label="防禦 DEF"
              value={draft.def}
              min={0}
              onChange={(def) => updateDraft((d) => ({ ...d, def }))}
            />
            <NumInput
              id="cheat-crit-rate"
              label="暴擊率 % (1~99)"
              value={draft.critRate}
              min={1}
              onChange={(critRate) =>
                updateDraft((d) => ({ ...d, critRate: clampCritRate(critRate) }))
              }
            />
            <NumInput
              id="cheat-crit-dmg"
              label="暴擊傷害 % (150~500)"
              value={draft.critDamage}
              min={150}
              onChange={(critDamage) =>
                updateDraft((d) => ({ ...d, critDamage: clampCritDamage(critDamage) }))
              }
            />
            <NumInput
              id="cheat-gold"
              label="金幣 Gold"
              value={draft.gold}
              min={0}
              onChange={(gold) => updateDraft((d) => ({ ...d, gold }))}
            />
            <NumInput
              id="cheat-exp"
              label="經驗 EXP"
              value={draft.exp}
              min={0}
              onChange={(exp) => updateDraft((d) => ({ ...d, exp }))}
            />
            <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
              <span>所在樓層</span>
              <select
                id="cheat-floor"
                value={draft.targetFloor}
                onChange={(e) =>
                  updateDraft((d) => ({ ...d, targetFloor: Number(e.target.value) }))
                }
                className="rpg-inset rounded-md px-2.5 py-1.5 text-sm font-semibold text-[#f2ca74] outline-none focus:border-[#d8a94b]"
              >
                {project.floors.map((f) => (
                  <option key={f.floorNumber} value={f.floorNumber}>
                    {formatFloorLabel(f.floorNumber, 'F', project)} · {f.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Keys & Special Tools */}
          <div className="border-t border-[#2b3344] pt-3">
            <div className="mb-2 text-xs font-semibold text-[#d8a94b]">鑰匙與特殊功能道具</div>
            <div className="grid grid-cols-3 gap-2.5">
              <NumInput
                id="cheat-key-yellow"
                label="黃鑰匙"
                value={draft.keys.yellow}
                min={0}
                onChange={(yellow) =>
                  updateDraft((d) => ({ ...d, keys: { ...d.keys, yellow } }))
                }
              />
              <NumInput
                id="cheat-key-blue"
                label="藍鑰匙"
                value={draft.keys.blue}
                min={0}
                onChange={(blue) => updateDraft((d) => ({ ...d, keys: { ...d.keys, blue } }))}
              />
              <NumInput
                id="cheat-key-red"
                label="紅鑰匙"
                value={draft.keys.red}
                min={0}
                onChange={(red) => updateDraft((d) => ({ ...d, keys: { ...d.keys, red } }))}
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-3">
              <label className="rpg-inset flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs">
                <input
                  id="cheat-tool-book"
                  type="checkbox"
                  checked={draft.tools.monsterBook}
                  onChange={(e) =>
                    updateDraft((d) => ({
                      ...d,
                      tools: { ...d.tools, monsterBook: e.target.checked },
                    }))
                  }
                  className="accent-[#d8a94b]"
                />
                <SpritePreview spriteKey="tool_book" size={20} alt="怪物圖鑑" />
                <span className="font-semibold text-[#ebe4d3]">擁有【圖鑑】道具</span>
              </label>

              <label className="rpg-inset flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs">
                <input
                  id="cheat-tool-teleporter"
                  type="checkbox"
                  checked={draft.tools.teleporter}
                  onChange={(e) =>
                    updateDraft((d) => ({
                      ...d,
                      tools: { ...d.tools, teleporter: e.target.checked },
                    }))
                  }
                  className="accent-[#4caef5]"
                />
                <SpritePreview spriteKey="tool_teleporter" size={20} alt="樓層傳送器" />
                <span className="font-semibold text-[#ebe4d3]">擁有【傳送】道具</span>
              </label>
            </div>
          </div>

          {/* Abnormal Statuses (Stackable!) */}
          <div className="border-t border-[#2b3344] pt-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#6ef09a]">
              <Biohazard className="h-3.5 w-3.5" />
              角色異常狀態（可疊加測試）
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-[#b8c0cf]">
                <span>中毒階段</span>
                <select
                  id="cheat-poison-level"
                  value={draft.poisonLevel}
                  onChange={(e) =>
                    updateDraft((d) => ({
                      ...d,
                      poisonLevel: Number(e.target.value) as PoisonLevel,
                    }))
                  }
                  className="rpg-inset rounded px-2.5 py-1 text-xs font-semibold text-[#ebe4d3] outline-none"
                >
                  <option value={0}>0（正常）</option>
                  <option value={1}>中毒 1 級</option>
                  <option value={2}>中毒 2 級</option>
                  <option value={3}>中毒 3 級</option>
                </select>
              </label>

              <label className="flex items-center gap-2 text-xs text-[#d8b4fe]">
                <span>衰弱階段</span>
                <select
                  id="cheat-weaken-level"
                  value={draft.weakenLevel ?? 0}
                  onChange={(e) =>
                    updateDraft((d) => ({
                      ...d,
                      weakenLevel: Number(e.target.value) as WeakenLevel,
                    }))
                  }
                  className="rpg-inset rounded px-2.5 py-1 text-xs font-semibold text-[#ebe4d3] outline-none"
                >
                  <option value={0}>0（正常）</option>
                  <option value={1}>衰弱 1 級（×0.8）</option>
                  <option value={2}>衰弱 2 級（×0.65）</option>
                  <option value={3}>衰弱 3 級（×0.5）</option>
                </select>
              </label>

              {EXTRA_STATUS_PRESETS.map((st) => (
                <label
                  key={st}
                  className="rpg-inset flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 text-xs"
                >
                  <input
                    type="checkbox"
                    checked={draft.extraStatuses.includes(st)}
                    onChange={() => toggleExtraStatus(st)}
                    className="accent-[#e29b38]"
                  />
                  <span>{st}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Story Flags & Hidden Dungeon Triggers */}
          <div className="border-t border-[#2b3344] pt-3">
            <div className="mb-2 text-xs font-semibold text-[#c084fc]">
              劇情旗標與最底層隱藏地牢開啟條件
            </div>
            <div className="flex flex-wrap gap-3">
              <label className="rpg-inset flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs">
                <input
                  id="cheat-flag-npc25"
                  type="checkbox"
                  checked={Boolean(draft.flags?.saved_npc_25)}
                  onChange={(e) =>
                    updateDraft((d) => ({
                      ...d,
                      flags: { ...(d.flags ?? {}), saved_npc_25: e.target.checked },
                    }))
                  }
                  className="accent-[#44b878]"
                />
                <span className="font-semibold text-[#ebe4d3]">已救出 25F 神秘賢者</span>
              </label>

              <label className="rpg-inset flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-xs">
                <input
                  id="cheat-flag-boss51"
                  type="checkbox"
                  checked={Boolean(draft.flags?.defeated_boss_51)}
                  onChange={(e) =>
                    updateDraft((d) => ({
                      ...d,
                      flags: { ...(d.flags ?? {}), defeated_boss_51: e.target.checked },
                    }))
                  }
                  className="accent-[#c084fc]"
                />
                <span className="font-semibold text-[#ebe4d3]">已打倒最頂層終焉魔王</span>
              </label>
            </div>
          </div>

          {/* Live Runtime Variables ([變量名稱] / [變量數值]) */}
          <div className="border-t border-[#2b3344] pt-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#7dd3fc]">
                劇情變量即時調整（變量名稱 / 變量數值）
              </span>
              <button
                id="cheat-btn-open-variable-list"
                type="button"
                onClick={() => useTowerStore.getState().setVariableListOpen(true)}
                className="rpg-btn rounded px-2.5 py-1 text-[11px] font-semibold text-[#7dd3fc] hover:border-[#38bdf8]"
              >
                開啟變量列表
              </button>
            </div>
            {Object.keys(draft.variables ?? {}).length === 0 ? (
              <div className="rpg-inset rounded-md px-3 py-2 text-[11px] text-[#8d96a8]">
                目前無專案變量，請至地圖編輯器的「變量管理」新增。
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Object.entries(draft.variables ?? {}).map(([varName, varVal]) => (
                  <label
                    key={varName}
                    className="rpg-inset flex items-center justify-between gap-2 rounded-md px-3 py-1.5 text-xs"
                  >
                    <span className="truncate font-semibold text-[#f2ca74]" title={varName}>
                      {varName}
                    </span>
                    <input
                      id={`cheat-var-${varName}`}
                      type="number"
                      value={varVal}
                      onChange={(e) =>
                        updateDraft((d) => ({
                          ...d,
                          variables: {
                            ...(d.variables ?? {}),
                            [varName]: Number(e.target.value) || 0,
                          },
                        }))
                      }
                      className="rpg-inset font-mono-num w-20 rounded px-2 py-1 text-right text-xs text-[#7dd3fc] outline-none focus:border-[#38bdf8]"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Card: Quick Item Grant into Draft */}
        <div className="rpg-panel flex flex-col gap-3 rounded-lg p-4">
          <div className="flex items-center justify-between border-b border-[#2b3344] pb-2">
            <div className="flex items-center gap-2">
              <PackagePlus className="h-4 w-4 text-[#d8a94b]" />
              <h3 className="text-sm font-bold text-[#f2ca74]">道具即時發放（點擊累加至草稿）</h3>
            </div>
            <span className="text-[11px] text-[#8d96a8]">發放後請按【套用】生效</span>
          </div>

          <div className="grid max-h-[430px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
            {itemsList.map((item) => (
              <button
                key={item.id}
                id={`cheat-grant-item-${item.id}`}
                type="button"
                onClick={() => applyItemToDraft(item)}
                className="rpg-inset flex items-center gap-2.5 rounded-md p-2 text-left transition-colors hover:border-[#d8a94b]"
              >
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#2c3445] bg-[#161b26]">
                  <SpritePreview
                    spriteKey={item.spriteKey}
                    size={26}
                    tintColor={item.color}
                    alt={item.name}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-[#ebe4d3]">{item.name}</div>
                  <div className="truncate text-[10px] text-[#98a1b2]">{item.description}</div>
                </div>
                <span className="rounded bg-[#262f40] px-1.5 py-0.5 text-[10px] font-bold text-[#f2ca74]">
                  +1
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function NumInput({
  id,
  label,
  value,
  min,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
      <span>{label}</span>
      <input
        id={id}
        type="number"
        min={min}
        value={value}
        onChange={(e) => onChange(Math.max(min, Number(e.target.value) || 0))}
        className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-sm font-bold text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
      />
    </label>
  );
}
