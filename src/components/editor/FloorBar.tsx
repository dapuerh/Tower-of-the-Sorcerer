import { formatFloorLabel, isFloorLockedByRandomMode } from '../../engine/floorLabel';
import {
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Layers,
  Lock,
  Play,
  Plus,
  Settings2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';

interface FloorBarProps {
  onOpenQuickTest: () => void;
  onOpenProjectConfig: () => void;
  onOpenVariables: () => void;
  onOpenGithubUpload: () => void;
}

export function FloorBar({
  onOpenQuickTest,
  onOpenProjectConfig,
  onOpenVariables,
  onOpenGithubUpload,
}: FloorBarProps) {
  const project = useTowerStore((s) => s.project);
  const floors = project.floors;
  const variableCount = project.variables?.length ?? 0;
  const randomMode = Boolean(project.config.randomMode);
  const editingFloorNumber = useTowerStore((s) => s.editingFloorNumber);
  const setEditingFloorNumber = useTowerStore((s) => s.setEditingFloorNumber);
  const addFloor = useTowerStore((s) => s.addFloor);
  const deleteFloor = useTowerStore((s) => s.deleteFloor);
  const renameFloor = useTowerStore((s) => s.renameFloor);

  const currentIdx = Math.max(
    0,
    floors.findIndex((f) => f.floorNumber === editingFloorNumber),
  );
  const currentFloor = floors[currentIdx] ?? floors[0];
  const currentLocked = currentFloor ? isFloorLockedByRandomMode(project, currentFloor.floorNumber) : false;

  const goPrev = () => {
    if (currentIdx > 0) setEditingFloorNumber(floors[currentIdx - 1].floorNumber);
  };
  const goNext = () => {
    if (currentIdx < floors.length - 1) setEditingFloorNumber(floors[currentIdx + 1].floorNumber);
  };

  return (
    <div className="rpg-panel flex flex-col gap-2.5 rounded-lg px-4 py-3">
      {/* Top Control Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#98a1b2]">
            <Layers className="h-4 w-4 text-[#d8a94b]" />
            <span>樓層（共 {floors.length} 層）</span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentIdx <= 0}
              onClick={goPrev}
              className="rpg-btn rounded p-1.5 disabled:opacity-35"
              title="上一層"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>

            <select
              id="editor-floor-select"
              value={currentFloor?.floorNumber ?? 1}
              onChange={(e) => setEditingFloorNumber(Number(e.target.value))}
              className="rpg-inset rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#f2ca74] outline-none focus:border-[#d8a94b]"
            >
              {floors.map((floor) => (
                <option key={floor.floorNumber} value={floor.floorNumber}>
                  {formatFloorLabel(floor.floorNumber, 'F')} · {floor.name}
                  {isFloorLockedByRandomMode(project, floor.floorNumber) ? '（🔒 鎖定）' : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={currentIdx >= floors.length - 1}
              onClick={goNext}
              className="rpg-btn rounded p-1.5 disabled:opacity-35"
              title="下一層"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            id="editor-btn-add-floor"
            type="button"
            disabled={randomMode}
            onClick={() => addFloor()}
            className="rpg-btn flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#7fe3ab] disabled:cursor-not-allowed disabled:opacity-40"
            title={randomMode ? '隨機生成模式下樓層結構固定，無法新增樓層' : '新增樓層'}
          >
            <Plus className="h-3.5 w-3.5" />
            新增樓層
          </button>

          <button
            id="editor-btn-delete-floor"
            type="button"
            disabled={floors.length <= 1 || randomMode}
            onClick={() => currentFloor && deleteFloor(currentFloor.floorNumber)}
            className="rpg-btn flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#f58484] disabled:cursor-not-allowed disabled:opacity-40"
            title={randomMode ? '隨機生成模式下樓層結構固定，無法刪除樓層' : '刪除當前樓層'}
          >
            <Trash2 className="h-3.5 w-3.5" />
            刪除
          </button>
        </div>

        {/* Floor Rename + Tools */}
        <div className="flex flex-wrap items-center gap-2">
          {currentFloor && (
            <label className="flex items-center gap-1.5 text-xs text-[#98a1b2]">
              <span>層名</span>
              <input
                id="editor-floor-name-input"
                type="text"
                value={currentFloor.name}
                disabled={currentLocked}
                onChange={(e) => renameFloor(currentFloor.floorNumber, e.target.value)}
                className="rpg-inset w-36 rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] disabled:cursor-not-allowed disabled:opacity-50"
              />
            </label>
          )}

          <button
            id="editor-btn-variables"
            type="button"
            onClick={onOpenVariables}
            className="rpg-btn flex items-center gap-1.5 rounded-md border-[#a855f7]/50 px-3 py-1.5 text-xs font-semibold text-[#d8b4fe] hover:border-[#a855f7]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            變量管理 ({variableCount})
          </button>

          <button
            id="editor-btn-project-config"
            type="button"
            onClick={onOpenProjectConfig}
            className="rpg-btn flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold"
          >
            <Settings2 className="h-3.5 w-3.5 text-[#8fc2f7]" />
            初始 / 商店設定
          </button>

          <button
            id="editor-btn-quick-test"
            type="button"
            onClick={onOpenQuickTest}
            className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs"
          >
            <Play className="h-3.5 w-3.5" />
            一鍵測試當前樓層
          </button>

          <button
            id="editor-btn-save-upload-github"
            type="button"
            onClick={onOpenGithubUpload}
            className="rpg-btn flex items-center gap-1.5 rounded-md border-[#4c9ef0]/60 px-3 py-1.5 text-xs font-semibold text-[#7cc4ff] hover:border-[#7cc4ff]"
          >
            <CloudUpload className="h-3.5 w-3.5" />
            套用儲存並上傳至 GitHub
          </button>
        </div>
      </div>

      {/* Quick Numbered Floor Strip (最底層 .. 最頂層) */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {floors.map((floor) => {
          const active = floor.floorNumber === currentFloor?.floorNumber;
          const isSpecial = Boolean(floor.fixed || floor.hidden);
          const locked = isFloorLockedByRandomMode(project, floor.floorNumber);
          return (
            <button
              key={floor.floorNumber}
              id={`editor-floor-tab-${floor.floorNumber}`}
              type="button"
              onClick={() => setEditingFloorNumber(floor.floorNumber)}
              title={`${formatFloorLabel(floor.floorNumber, 'F')} · ${floor.name}${floor.fixed ? '（固定層）' : ''}${locked ? '（隨機生成模式鎖定中）' : ''}`}
              data-locked={locked ? 'true' : 'false'}
              className={`font-mono-num flex shrink-0 items-center gap-0.5 rounded px-2 py-1 text-[11px] font-bold transition-colors ${locked && !active ? 'opacity-55' : ''} ${
                active
                  ? 'bg-[#b88a34] text-[#12100b]'
                  : floor.hidden
                    ? 'rpg-btn border-[#6b21a8] text-[#d8b4fe]'
                    : isSpecial
                      ? 'rpg-btn border-[#6b552e] text-[#f2ca74]'
                      : 'rpg-btn text-[#c8d0de]'
              }`}
            >
              {locked && <Lock className="h-2.5 w-2.5" />}
              {formatFloorLabel(floor.floorNumber, 'F')}
            </button>
          );
        })}
      </div>
    </div>
  );
}
