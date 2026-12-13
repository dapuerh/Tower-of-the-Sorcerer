import { Dices, Lock, Unlock } from 'lucide-react';
import { formatFloorLabel, isRandomModeEditableFloor } from '../../engine/floorLabel';
import { useTowerStore } from '../../store/useTowerStore';

/**
 * 地圖編輯器獨立設定列：啟用隨機生成模式。
 * 啟用後，除 0/F、最頂層、最底層外，其餘樓層一律鎖定不允許編輯（由系統每局隨機生成）。
 */
export function RandomModeBar() {
  const randomMode = useTowerStore((s) => Boolean(s.project.config.randomMode));
  const floors = useTowerStore((s) => s.project.floors);
  const updateConfig = useTowerStore((s) => s.updateConfig);

  const editableFloors = floors.filter((f) => isRandomModeEditableFloor(f.floorNumber));
  const lockedCount = floors.length - editableFloors.length;
  const editableLabels = editableFloors
    .slice()
    .sort((a, b) => a.floorNumber - b.floorNumber)
    .map((f) => formatFloorLabel(f.floorNumber))
    .join('、');

  return (
    <div
      id="editor-random-mode-bar"
      className={`rpg-panel flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 ${
        randomMode ? 'border-[#b88a34]/70' : 'border-transparent'
      }`}
    >
      <label className="flex cursor-pointer items-center gap-3">
        <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
          <input
            id="editor-random-mode-toggle"
            type="checkbox"
            checked={randomMode}
            onChange={(e) => {
              const enabled = e.target.checked;
              updateConfig((prev) => ({ ...prev, randomMode: enabled }));
            }}
            className="peer sr-only"
          />
          <span className="absolute inset-0 rounded-full border border-[#3a4357] bg-[#1a1f2b] transition-colors peer-checked:border-[#d8a94b] peer-checked:bg-[#b88a34]" />
          <span className="absolute left-0.5 h-5 w-5 rounded-full bg-[#c8d0de] shadow transition-transform peer-checked:translate-x-5 peer-checked:bg-[#12100b]" />
        </span>
        <span className="flex flex-col">
          <span className="flex items-center gap-1.5 text-sm font-bold text-[#ebe4d3]">
            <Dices className="h-4 w-4 text-[#d8a94b]" />
            啟用隨機生成模式
          </span>
          <span className="text-[11px] text-[#8d96a8]">
            每次重新開始遊戲時自動隨機生成一般樓層的地形、房間、道具與怪物；啟用後除 0/F、25/F、最頂層、最底層外，其他樓層一律鎖定不允許編輯。
          </span>
        </span>
      </label>

      <span
        id="editor-random-mode-status"
        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
          randomMode
            ? 'border-[#e29b38]/60 bg-[#2e2112] text-[#f5c77e]'
            : 'border-[#44b878]/50 bg-[#163024] text-[#7fe3ab]'
        }`}
      >
        {randomMode ? (
          <>
            <Lock className="h-3.5 w-3.5" />
            已鎖定 {lockedCount} 層 · 可編輯：{editableLabels || '無'}
          </>
        ) : (
          <>
            <Unlock className="h-3.5 w-3.5" />
            固定地圖模式 · 所有樓層皆可編輯
          </>
        )}
      </span>
    </div>
  );
}
