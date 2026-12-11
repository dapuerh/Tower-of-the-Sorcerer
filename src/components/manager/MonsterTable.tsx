import { useState } from 'react';
import { Biohazard, Copy, Droplets, Flame, Plus, Shield, ShieldAlert, ShieldOff, Trash2, Zap } from 'lucide-react';
import {
  calculateCombat,
  clampCritDamage,
  clampCritRate,
  getEffectiveMonsterCrit,
  MONSTER_CRIT_TRAIT_PRESETS,
  type MonsterCritTrait,
} from '../../engine/combat';
import { SPRITE_KEY_OPTIONS } from '../../graphics/pixelSprites';
import { useTowerStore } from '../../store/useTowerStore';
import type { MonsterDef, MonsterTrait } from '../../types/schema';
import { SpritePreview } from '../common/SpritePreview';

const CRIT_TRAIT_LIST: MonsterCritTrait[] = ['irritable', 'frenzied', 'ferocious'];

interface MonsterTableProps {
  simAtk: number;
  simDef: number;
  simHp: number;
}

export function MonsterTable({ simAtk, simDef, simHp }: MonsterTableProps) {
  const monstersMap = useTowerStore((s) => s.project.monsters);
  const projectConfig = useTowerStore((s) => s.project.config);
  const upsertMonster = useTowerStore((s) => s.upsertMonster);
  const duplicateMonster = useTowerStore((s) => s.duplicateMonster);
  const deleteMonster = useTowerStore((s) => s.deleteMonster);

  const [newName, setNewName] = useState('');
  const monsters = Object.values(monstersMap);

  const handleAddMonster = () => {
    const cleanName = newName.trim() || `新怪物 ${monsters.length + 1}`;
    let seq = monsters.length + 1;
    let id = `custom_monster_${seq}`;
    while (monstersMap[id]) {
      id = `custom_monster_${++seq}`;
    }

    const created: MonsterDef = {
      id,
      name: cleanName,
      hp: 100,
      atk: 24,
      def: 6,
      gold: 15,
      exp: 6,
      color: '#6e9c49',
      spriteKey: 'monster_orc',
      traits: [],
      isBoss: false,
    };
    upsertMonster(created);
    setNewName('');
  };

  const toggleTrait = (monster: MonsterDef, trait: MonsterTrait) => {
    const has = monster.traits.includes(trait);
    if ((CRIT_TRAIT_LIST as MonsterTrait[]).includes(trait)) {
      const stripped = monster.traits.filter(
        (t) => !(CRIT_TRAIT_LIST as MonsterTrait[]).includes(t),
      );
      const nextTraits = has ? stripped : [...stripped, trait];
      const nextMonster: MonsterDef = { ...monster, traits: nextTraits };
      delete nextMonster.critRate;
      delete nextMonster.critDamage;
      upsertMonster(nextMonster);
      return;
    }
    const nextTraits = has
      ? monster.traits.filter((t) => t !== trait)
      : [...monster.traits, trait];
    upsertMonster({ ...monster, traits: nextTraits });
  };

  const updateField = <K extends keyof MonsterDef>(
    monster: MonsterDef,
    key: K,
    value: MonsterDef[K],
  ) => {
    upsertMonster({ ...monster, [key]: value });
  };

  return (
    <div className="rpg-panel flex flex-col gap-3 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#ebe4d3]">
            怪物數值總表（共 {monsters.length} 種，修改即刻同步至編輯器與遊玩窗口）
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <input
            id="new-monster-name-input"
            type="text"
            placeholder="輸入新怪物名稱…"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddMonster();
            }}
            className="rpg-inset w-44 rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
          />
          <button
            id="btn-add-monster"
            type="button"
            onClick={handleAddMonster}
            className="rpg-btn-gold flex items-center gap-1 rounded-md px-3 py-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            新增怪物
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table id="monster-crud-table" className="w-full min-w-[1180px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#2e3748] text-[11px] text-[#98a1b2]">
              <th className="py-2 pr-2">外觀 / 圖示</th>
              <th className="py-2 px-2">名稱與 ID</th>
              <th className="py-2 px-1.5 text-center">生命 HP</th>
              <th className="py-2 px-1.5 text-center">攻擊 ATK</th>
              <th className="py-2 px-1.5 text-center">防禦 DEF</th>
              <th className="py-2 px-1.5 text-center">暴擊率%</th>
              <th className="py-2 px-1.5 text-center">暴傷%</th>
              <th className="py-2 px-1.5 text-center">金幣</th>
              <th className="py-2 px-1.5 text-center">經驗</th>
              <th className="py-2 px-2">特殊屬性</th>
              <th className="py-2 px-2 text-right">模擬預期損血</th>
              <th className="py-2 pl-2 text-right">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#202634]">
            {monsters.map((m) => {
              const combat = calculateCombat({ atk: simAtk, def: simDef, hp: simHp }, m, projectConfig);
              const effCrit = getEffectiveMonsterCrit(m);

              return (
                <tr
                  key={m.id}
                  data-monster-id={m.id}
                  className="transition-colors hover:bg-[#1e2432]/70"
                >
                  {/* Sprite & Color */}
                  <td className="py-2.5 pr-2">
                    <div className="flex items-center gap-2">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#2d3648] bg-[#12161f]">
                        <SpritePreview
                          spriteKey={m.spriteKey}
                          assetKey={m.id}
                          size={28}
                          tintColor={m.color}
                          alt={m.name}
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <select
                          aria-label={`${m.name} 圖示`}
                          value={m.spriteKey}
                          onChange={(e) => updateField(m, 'spriteKey', e.target.value)}
                          className="rpg-inset rounded px-1.5 py-0.5 text-[11px] text-[#d4dce8] outline-none"
                        >
                          {SPRITE_KEY_OPTIONS.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <label className="flex items-center gap-1.5 text-[10px] text-[#8d96a8]">
                          <span>色票</span>
                          <input
                            type="color"
                            value={m.color}
                            onChange={(e) => updateField(m, 'color', e.target.value)}
                            className="h-4 w-7 cursor-pointer rounded border-0 bg-transparent p-0"
                          />
                        </label>
                      </div>
                    </div>
                  </td>

                  {/* Name & ID */}
                  <td className="py-2.5 px-2">
                    <input
                      aria-label={`${m.id} 名稱`}
                      type="text"
                      value={m.name}
                      onChange={(e) => updateField(m, 'name', e.target.value)}
                      className="rpg-inset w-32 rounded px-2 py-1 text-xs font-semibold text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                    />
                    <div className="font-mono-num mt-0.5 text-[10px] text-[#747e91]">{m.id}</div>
                  </td>

                  {/* Numeric Stats */}
                  <td className="py-2.5 px-1.5 text-center">
                    <StatInput
                      ariaLabel={`${m.name} HP`}
                      value={m.hp}
                      min={1}
                      onChange={(hp) => updateField(m, 'hp', hp)}
                    />
                  </td>
                  <td className="py-2.5 px-1.5 text-center">
                    <StatInput
                      ariaLabel={`${m.name} ATK`}
                      value={m.atk}
                      min={0}
                      onChange={(atk) => updateField(m, 'atk', atk)}
                    />
                  </td>
                  <td className="py-2.5 px-1.5 text-center">
                    <StatInput
                      ariaLabel={`${m.name} DEF`}
                      value={m.def}
                      min={0}
                      onChange={(def) => updateField(m, 'def', def)}
                    />
                  </td>
                  <td className="py-2.5 px-1.5 text-center">
                    <StatInput
                      ariaLabel={`${m.name} 暴擊率`}
                      value={effCrit.critRate}
                      min={1}
                      max={99}
                      onChange={(v) => updateField(m, 'critRate', clampCritRate(v))}
                    />
                  </td>
                  <td className="py-2.5 px-1.5 text-center">
                    <StatInput
                      ariaLabel={`${m.name} 暴擊傷害`}
                      value={effCrit.critDamage}
                      min={150}
                      max={500}
                      onChange={(v) => updateField(m, 'critDamage', clampCritDamage(v))}
                    />
                  </td>
                  <td className="py-2.5 px-1.5 text-center">
                    <StatInput
                      ariaLabel={`${m.name} Gold`}
                      value={m.gold}
                      min={0}
                      onChange={(gold) => updateField(m, 'gold', gold)}
                    />
                  </td>
                  <td className="py-2.5 px-1.5 text-center">
                    <StatInput
                      ariaLabel={`${m.name} EXP`}
                      value={m.exp}
                      min={0}
                      onChange={(exp) => updateField(m, 'exp', exp)}
                    />
                  </td>

                  {/* Traits */}
                  <td className="py-2.5 px-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="flex cursor-pointer items-center gap-1 rounded border border-[#2c3446] bg-[#131722] px-2 py-1 text-[11px] hover:border-[#4b5873]">
                        <input
                          type="checkbox"
                          checked={m.traits.includes('first_strike')}
                          onChange={() => toggleTrait(m, 'first_strike')}
                          className="accent-[#e29b38]"
                        />
                        <Zap className="h-3 w-3 text-[#f3b65d]" />
                        <span>先攻</span>
                      </label>

                      <label className="flex cursor-pointer items-center gap-1 rounded border border-[#2c3446] bg-[#131722] px-2 py-1 text-[11px] hover:border-[#4b5873]">
                        <input
                          type="checkbox"
                          checked={m.traits.includes('magic_attack')}
                          onChange={() => toggleTrait(m, 'magic_attack')}
                          className="accent-[#4db8c4]"
                        />
                        <ShieldAlert className="h-3 w-3 text-[#77dce8]" />
                        <span>魔攻</span>
                      </label>

                      <label
                        title="怪物每擊 6%→1級 / 12%→2級 / 18%→3級（每場戰鬥最多觸發 1 次）"
                        className="flex cursor-pointer items-center gap-1 rounded border border-[#2c3446] bg-[#131722] px-2 py-1 text-[11px] hover:border-[#4b5873]"
                      >
                        <input
                          type="checkbox"
                          checked={m.traits.includes('poison')}
                          onChange={() => toggleTrait(m, 'poison')}
                          className="accent-[#4cd97b]"
                        />
                        <Biohazard className="h-3 w-3 text-[#6ef09a]" />
                        <span>中毒</span>
                      </label>

                      <label
                        title="怪物每擊 6%→1級(×0.8) / 12%→2級(×0.65) / 18%→3級(×0.5)（每場戰鬥最多觸發 1 次）"
                        className="flex cursor-pointer items-center gap-1 rounded border border-[#2c3446] bg-[#131722] px-2 py-1 text-[11px] hover:border-[#4b5873]"
                      >
                        <input
                          type="checkbox"
                          checked={m.traits.includes('weaken')}
                          onChange={() => toggleTrait(m, 'weaken')}
                          className="accent-[#a855f7]"
                        />
                        <ShieldOff className="h-3 w-3 text-[#d8b4fe]" />
                        <span>衰弱</span>
                      </label>

                      <label
                        title="怪物每擊 6% 吸取勇者（總HP × 3% + 33）生命"
                        className="flex cursor-pointer items-center gap-1 rounded border border-[#2c3446] bg-[#131722] px-2 py-1 text-[11px] hover:border-[#4b5873]"
                      >
                        <input
                          type="checkbox"
                          checked={m.traits.includes('life_drain')}
                          onChange={() => toggleTrait(m, 'life_drain')}
                          className="accent-[#ec4899]"
                        />
                        <Droplets className="h-3 w-3 text-[#f9a8d4]" />
                        <span>吸血</span>
                      </label>

                      <label
                        title="堅固：勇者攻擊力超過怪物防禦力時，怪物防禦力 = 勇者攻擊力"
                        className="flex cursor-pointer items-center gap-1 rounded border border-[#2c3446] bg-[#131722] px-2 py-1 text-[11px] hover:border-[#4b5873]"
                      >
                        <input
                          type="checkbox"
                          checked={m.traits.includes('sturdy')}
                          onChange={() => toggleTrait(m, 'sturdy')}
                          className="accent-[#94a3b8]"
                        />
                        <Shield className="h-3 w-3 text-[#cbd5e1]" />
                        <span>堅固</span>
                      </label>

                      {CRIT_TRAIT_LIST.map((ct) => {
                        const preset = MONSTER_CRIT_TRAIT_PRESETS[ct];
                        const colorClass =
                          ct === 'ferocious'
                            ? 'text-[#ff7a7a]'
                            : ct === 'frenzied'
                              ? 'text-[#ffa057]'
                              : 'text-[#ffd85c]';
                        return (
                          <label
                            key={ct}
                            title={`${preset.label}：基礎暴擊率 ${preset.critRate}%、暴擊傷害 ${preset.critDamage}%`}
                            className="flex cursor-pointer items-center gap-1 rounded border border-[#2c3446] bg-[#131722] px-2 py-1 text-[11px] hover:border-[#4b5873]"
                          >
                            <input
                              type="checkbox"
                              checked={m.traits.includes(ct)}
                              onChange={() => toggleTrait(m, ct)}
                              className="accent-[#f59e0b]"
                            />
                            <span className={`font-semibold ${colorClass}`}>{preset.label}</span>
                          </label>
                        );
                      })}

                      <label className="flex cursor-pointer items-center gap-1 rounded border border-[#2c3446] bg-[#131722] px-2 py-1 text-[11px] hover:border-[#4b5873]">
                        <input
                          type="checkbox"
                          checked={Boolean(m.isBoss)}
                          onChange={(e) => updateField(m, 'isBoss', e.target.checked)}
                          className="accent-[#d8a94b]"
                        />
                        <Flame className="h-3 w-3 text-[#f2ca74]" />
                        <span>Boss</span>
                      </label>
                    </div>
                  </td>

                  {/* Live Simulated Damage */}
                  <td className="py-2.5 px-2 text-right">
                    <div data-sim-loss-for={m.id}>
                      {combat.reason === 'cannot_pierce' ? (
                        <span className="font-mono-num rounded bg-[#e05353]/15 px-2 py-1 font-bold text-[#f57878]">
                          無法破防
                        </span>
                      ) : combat.reason === 'insufficient_hp' ? (
                        <div>
                          <span className="font-mono-num font-bold text-[#e05353]">
                            -{combat.totalHpLoss.toLocaleString()} (血量不足)
                          </span>
                          <div className="font-mono-num text-[10px] text-[#8d96a8]">
                            {combat.turns} 回合 / 挨打 {combat.heroHitsTaken} 次
                          </div>
                        </div>
                      ) : combat.totalHpLoss === 0 ? (
                        <div>
                          <span className="font-mono-num font-bold text-[#44b878]">0 (無傷)</span>
                          <div className="font-mono-num text-[10px] text-[#8d96a8]">
                            {combat.turns} 回合
                          </div>
                        </div>
                      ) : (
                        <div>
                          <span className="font-mono-num font-bold text-[#f2b857]">
                            -{combat.totalHpLoss.toLocaleString()}
                          </span>
                          <div className="font-mono-num text-[10px] text-[#8d96a8]">
                            {combat.turns} 回合 / 挨打 {combat.heroHitsTaken} 次
                          </div>
                        </div>
                      )}
                    </div>
                  </td>

                  {/* Actions */}
                  <td className="py-2.5 pl-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => duplicateMonster(m.id)}
                        className="rpg-btn rounded p-1.5 text-[#8fc2f7]"
                        title="複製怪物"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMonster(m.id)}
                        className="rpg-btn rounded p-1.5 text-[#f58484]"
                        title="刪除怪物（同時清除地圖上該怪物）"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StatInput({
  ariaLabel,
  value,
  min,
  max,
  onChange,
}: {
  ariaLabel: string;
  value: number;
  min: number;
  max?: number;
  onChange: (n: number) => void;
}) {
  return (
    <input
      aria-label={ariaLabel}
      type="number"
      min={min}
      max={max}
      value={value}
      onChange={(e) => {
        const raw = Math.max(min, Number(e.target.value) || min);
        onChange(typeof max === 'number' ? Math.min(max, raw) : raw);
      }}
      className="rpg-inset font-mono-num w-16 rounded px-1.5 py-1 text-center text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
    />
  );
}
