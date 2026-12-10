import { ChevronLeft, ChevronRight, CloudUpload, Layers, Play, Plus, Settings2, Trash2 } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';

interface FloorBarProps {
  onOpenQuickTest: () => void;
  onOpenProjectConfig: () => void;
  onOpenGithubUpload: () => void;
}

export function FloorBar({
  onOpenQuickTest,
  onOpenProjectConfig,
  onOpenGithubUpload,
}: FloorBarProps) {
  const floors = useTowerStore((s) => s.project.floors);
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
                  {floor.floorNumber}F · {floor.name}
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
            onClick={() => addFloor()}
            className="rpg-btn flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#7fe3ab]"
            title="新增樓層"
          >
            <Plus className="h-3.5 w-3.5" />
            新增樓層
          </button>

          <button
            id="editor-btn-delete-floor"
            type="button"
            disabled={floors.length <= 1}
            onClick={() => currentFloor && deleteFloor(currentFloor.floorNumber)}
            className="rpg-btn flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#f58484] disabled:cursor-not-allowed disabled:opacity-40"
            title="刪除當前樓層"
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
                onChange={(e) => renameFloor(currentFloor.floorNumber, e.target.value)}
                className="rpg-inset w-36 rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
            </label>
          )}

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

      {/* Quick Numbered Floor Strip (-1F .. 51F) */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {floors.map((floor) => {
          const active = floor.floorNumber === currentFloor?.floorNumber;
          const isSpecial = Boolean(floor.fixed || floor.hidden);
          return (
            <button
              key={floor.floorNumber}
              id={`editor-floor-tab-${floor.floorNumber}`}
              type="button"
              onClick={() => setEditingFloorNumber(floor.floorNumber)}
              title={`${floor.floorNumber}F · ${floor.name}${floor.fixed ? '（固定層）' : ''}`}
              className={`font-mono-num shrink-0 rounded px-2 py-1 text-[11px] font-bold transition-colors ${
                active
                  ? 'bg-[#b88a34] text-[#12100b]'
                  : floor.hidden
                    ? 'rpg-btn border-[#6b21a8] text-[#d8b4fe]'
                    : isSpecial
                      ? 'rpg-btn border-[#6b552e] text-[#f2ca74]'
                      : 'rpg-btn text-[#c8d0de]'
              }`}
            >
              {floor.floorNumber}F
            </button>
          );
        })}
      </div>
    </div>
  );
}
