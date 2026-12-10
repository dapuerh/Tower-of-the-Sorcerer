import { Calculator, RefreshCw } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';

interface DamageSimulatorBarProps {
  simAtk: number;
  simDef: number;
  simHp: number;
  onChangeAtk: (v: number) => void;
  onChangeDef: (v: number) => void;
  onChangeHp: (v: number) => void;
}

export function DamageSimulatorBar({
  simAtk,
  simDef,
  simHp,
  onChangeAtk,
  onChangeDef,
  onChangeHp,
}: DamageSimulatorBarProps) {
  const hero = useTowerStore((s) => s.runtime.hero);
  const initialHero = useTowerStore((s) => s.project.config.initialHero);

  return (
    <div
      id="damage-simulator-bar"
      className="rpg-panel-brass flex flex-wrap items-center justify-between gap-4 rounded-lg px-4 py-3"
    >
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#7c6438] bg-[#1a202c]">
          <Calculator className="h-4 w-4 text-[#f2ca74]" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-[#f2ca74]">即時傷害模擬器</h2>
          <p className="text-[11px] text-[#98a1b2]">
            調整測試主角屬性，即時計算表格內每種怪物的預期損血量與回合數
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-xs text-[#f4b97f]">
          <span className="font-semibold">測試 ATK</span>
          <input
            id="sim-hero-atk"
            type="number"
            min={0}
            value={simAtk}
            onChange={(e) => onChangeAtk(Math.max(0, Number(e.target.value) || 0))}
            className="rpg-inset font-mono-num w-20 rounded-md px-2.5 py-1.5 text-sm font-bold text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
          />
        </label>

        <label className="flex items-center gap-2 text-xs text-[#8fc2f7]">
          <span className="font-semibold">測試 DEF</span>
          <input
            id="sim-hero-def"
            type="number"
            min={0}
            value={simDef}
            onChange={(e) => onChangeDef(Math.max(0, Number(e.target.value) || 0))}
            className="rpg-inset font-mono-num w-20 rounded-md px-2.5 py-1.5 text-sm font-bold text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
          />
        </label>

        <label className="flex items-center gap-2 text-xs text-[#f58484]">
          <span className="font-semibold">參考 HP</span>
          <input
            id="sim-hero-hp"
            type="number"
            min={1}
            value={simHp}
            onChange={(e) => onChangeHp(Math.max(1, Number(e.target.value) || 1))}
            className="rpg-inset font-mono-num w-24 rounded-md px-2.5 py-1.5 text-sm font-bold text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
          />
        </label>

        <button
          id="sim-sync-runtime-btn"
          type="button"
          onClick={() => {
            onChangeAtk(hero.atk);
            onChangeDef(hero.def);
            onChangeHp(hero.hp);
          }}
          className="rpg-btn flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium"
          title="帶入目前遊玩窗口中的主角屬性"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#d8a94b]" />
          帶入目前主角
        </button>

        <button
          type="button"
          onClick={() => {
            onChangeAtk(initialHero.atk);
            onChangeDef(initialHero.def);
            onChangeHp(initialHero.hp);
          }}
          className="rpg-btn rounded-md px-2.5 py-1.5 text-xs font-medium text-[#98a1b2]"
        >
          重設開局值
        </button>
      </div>
    </div>
  );
}
