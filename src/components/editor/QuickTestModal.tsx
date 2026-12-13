import { formatFloorLabel } from '../../engine/floorLabel';
import { useState } from 'react';
import { Play, X } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';
import type { HeroStats } from '../../types/schema';

interface QuickTestModalProps {
  onClose: () => void;
}

export function QuickTestModal({ onClose }: QuickTestModalProps) {
  const project = useTowerStore((s) => s.project);
  const editingFloorNumber = useTowerStore((s) => s.editingFloorNumber);
  const startQuickTest = useTowerStore((s) => s.startQuickTest);

  const floorDef = project.floors.find((f) => f.floorNumber === editingFloorNumber);
  const [stats, setStats] = useState<HeroStats>({
    hp: project.config.initialHero.hp,
    atk: project.config.initialHero.atk,
    def: project.config.initialHero.def,
    gold: 50,
    exp: 0,
    keys: {
      yellow: 2,
      blue: 1,
      red: 1,
    },
  });

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    startQuickTest(editingFloorNumber, stats);
    onClose();
  };

  const applyPreset = (tier: 'z1' | 'z2' | 'z3' | 'z4') => {
    if (tier === 'z1') {
      setStats({ hp: 1200, atk: 24, def: 22, gold: 40, exp: 10, keys: { yellow: 3, blue: 1, red: 1 } });
    } else if (tier === 'z2') {
      setStats({ hp: 2600, atk: 95, def: 90, gold: 150, exp: 80, keys: { yellow: 4, blue: 2, red: 1 } });
    } else if (tier === 'z3') {
      setStats({ hp: 5000, atk: 225, def: 220, gold: 300, exp: 200, keys: { yellow: 5, blue: 3, red: 2 } });
    } else {
      setStats({ hp: 9000, atk: 410, def: 405, gold: 500, exp: 400, keys: { yellow: 6, blue: 4, red: 2 } });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        id="quick-test-modal"
        className="rpg-panel-brass w-full max-w-md rounded-lg p-5"
      >
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#f2ca74]">
              一鍵測試當前樓層（{formatFloorLabel(editingFloorNumber, 'F', project)} · {floorDef?.name}）
            </h3>
            <p className="mt-0.5 text-xs text-[#98a1b2]">
              自訂臨時主角屬性，直接跳轉遊玩窗口驗證本層難度與路線
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleLaunch} className="mt-4 flex flex-col gap-3.5">
          {/* Quick Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-[#98a1b2]">快速範本：</span>
            <button
              type="button"
              onClick={() => applyPreset('z1')}
              className="rpg-btn rounded px-2 py-1 text-[11px]"
            >
              1-5F
            </button>
            <button
              type="button"
              onClick={() => applyPreset('z2')}
              className="rpg-btn rounded px-2 py-1 text-[11px]"
            >
              6-10F
            </button>
            <button
              type="button"
              onClick={() => applyPreset('z3')}
              className="rpg-btn rounded px-2 py-1 text-[11px]"
            >
              11-15F
            </button>
            <button
              type="button"
              onClick={() => applyPreset('z4')}
              className="rpg-btn rounded px-2 py-1 text-[11px]"
            >
              決戰 (16-20F)
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <NumField
              id="quick-test-hp"
              label="生命 HP"
              value={stats.hp}
              onChange={(hp) => setStats((s) => ({ ...s, hp }))}
            />
            <NumField
              id="quick-test-gold"
              label="金幣 Gold"
              value={stats.gold}
              onChange={(gold) => setStats((s) => ({ ...s, gold }))}
            />
            <NumField
              id="quick-test-atk"
              label="攻擊 ATK"
              value={stats.atk}
              onChange={(atk) => setStats((s) => ({ ...s, atk }))}
            />
            <NumField
              id="quick-test-def"
              label="防禦 DEF"
              value={stats.def}
              onChange={(def) => setStats((s) => ({ ...s, def }))}
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <NumField
              id="quick-test-key-yellow"
              label="黃鑰匙"
              value={stats.keys.yellow}
              onChange={(yellow) => setStats((s) => ({ ...s, keys: { ...s.keys, yellow } }))}
            />
            <NumField
              id="quick-test-key-blue"
              label="藍鑰匙"
              value={stats.keys.blue}
              onChange={(blue) => setStats((s) => ({ ...s, keys: { ...s.keys, blue } }))}
            />
            <NumField
              id="quick-test-key-red"
              label="紅鑰匙"
              value={stats.keys.red}
              onChange={(red) => setStats((s) => ({ ...s, keys: { ...s.keys, red } }))}
            />
          </div>

          <div className="mt-2 flex justify-end gap-2 border-t border-[#2c3445] pt-3">
            <button type="button" onClick={onClose} className="rpg-btn rounded-md px-3.5 py-2 text-xs">
              取消
            </button>
            <button
              id="quick-test-launch-btn"
              type="submit"
              className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-4 py-2 text-xs"
            >
              <Play className="h-3.5 w-3.5" />
              立即進場試玩
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function NumField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-[#b8c0cf]">
      <span>{label}</span>
      <input
        id={id}
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))}
        className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-sm text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
      />
    </label>
  );
}
