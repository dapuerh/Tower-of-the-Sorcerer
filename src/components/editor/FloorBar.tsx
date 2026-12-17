import { useEffect, useMemo, useState } from 'react';
import {
  FIXED_MAX_TOTAL_FLOORS,
  formatFloorLabel,
  getProjectMode,
  isBottomFloor,
  isDungeonFloor,
  isFloorLockedByRandomMode,
  isTopFloor,
} from '../../engine/floorLabel';
import {
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Layers,
  Lock,
  Play,
  Plus,
  Save,
  Settings2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { isSystemTemplateProject } from '../../data/projectFactory';
import { useTowerStore } from '../../store/useTowerStore';
import { SyncStatusBadge } from '../common/SyncStatusBadge';

interface FloorBarProps {
  onOpenQuickTest: () => void;
  onOpenProjectConfig: () => void;
  onOpenVariables: () => void;
  onOpenGithubUpload: () => void;
}

const FLOOR_CHUNK_SIZE = 50;

export function FloorBar({
  onOpenQuickTest,
  onOpenProjectConfig,
  onOpenVariables,
  onOpenGithubUpload,
}: FloorBarProps) {
  const project = useTowerStore((s) => s.project);
  const projectSyncStatus = useTowerStore((s) => s.projectSyncStatus);
  const applyActiveProjectToLocalStorage = useTowerStore((s) => s.applyActiveProjectToLocalStorage);
  const floors = project.floors;
  const variableCount = project.variables?.length ?? 0;
  const projectMode = getProjectMode(project);
  const isRoguelike = projectMode === 'roguelike';
  const isSystemTemplate = isSystemTemplateProject(project);
  const editingFloorNumber = useTowerStore((s) => s.editingFloorNumber);
  const setEditingFloorNumber = useTowerStore((s) => s.setEditingFloorNumber);
  const addFloor = useTowerStore((s) => s.addFloor);
  const deleteFloor = useTowerStore((s) => s.deleteFloor);
  const renameFloor = useTowerStore((s) => s.renameFloor);

  const [jumpInput, setJumpInput] = useState('');
  const [applyNotice, setApplyNotice] = useState<string | null>(null);

  const handleApplyToLocal = async () => {
    const res = await applyActiveProjectToLocalStorage();
    setApplyNotice(res.message);
    window.setTimeout(() => setApplyNotice(null), 3500);
  };

  const currentIdx = Math.max(
    0,
    floors.findIndex((f) => f.floorNumber === editingFloorNumber),
  );
  const currentFloor = floors[currentIdx] ?? floors[0];
  const currentLocked = currentFloor
    ? isFloorLockedByRandomMode(project, currentFloor.floorNumber)
    : false;

  // Build paginated groups when floor count > 60 so 100-1010 floors render smoothly
  const floorChunks = useMemo(() => {
    if (floors.length <= 60) {
      return [{ id: 'all', label: '全部樓層', floors }];
    }
    const specialFloors = floors.filter(
      (f) =>
        isBottomFloor(f.floorNumber, project) ||
        isDungeonFloor(f.floorNumber, project) ||
        isTopFloor(f.floorNumber, project),
    );
    const normalFloors = floors.filter(
      (f) =>
        !isBottomFloor(f.floorNumber, project) &&
        !isDungeonFloor(f.floorNumber, project) &&
        !isTopFloor(f.floorNumber, project),
    );
    const groups: { id: string; label: string; floors: typeof floors }[] = [];
    if (specialFloors.length > 0) {
      groups.push({ id: 'special', label: '地牢 / 頂底', floors: specialFloors });
    }
    for (let i = 0; i < normalFloors.length; i += FLOOR_CHUNK_SIZE) {
      const slice = normalFloors.slice(i, i + FLOOR_CHUNK_SIZE);
      const first = slice[0].floorNumber;
      const last = slice[slice.length - 1].floorNumber;
      groups.push({
        id: `n-${first}-${last}`,
        label: `${first}–${last}F`,
        floors: slice,
      });
    }
    return groups;
  }, [floors, project]);

  const activeChunkId = useMemo(() => {
    if (!currentFloor) return floorChunks[0]?.id ?? 'all';
    const found = floorChunks.find((g) =>
      g.floors.some((f) => f.floorNumber === currentFloor.floorNumber),
    );
    return found?.id ?? floorChunks[0]?.id ?? 'all';
  }, [floorChunks, currentFloor]);

  const [selectedChunkId, setSelectedChunkId] = useState(activeChunkId);

  useEffect(() => {
    setSelectedChunkId(activeChunkId);
  }, [activeChunkId]);

  const visibleFloors =
    floorChunks.find((g) => g.id === selectedChunkId)?.floors ?? floorChunks[0]?.floors ?? floors;

  const goPrev = () => {
    if (currentIdx > 0) setEditingFloorNumber(floors[currentIdx - 1].floorNumber);
  };
  const goNext = () => {
    if (currentIdx < floors.length - 1) setEditingFloorNumber(floors[currentIdx + 1].floorNumber);
  };

  const handleJump = () => {
    const num = Number(jumpInput.trim());
    if (!Number.isFinite(num)) return;
    const match = floors.find((f) => f.floorNumber === num);
    if (match) {
      setEditingFloorNumber(match.floorNumber);
      setJumpInput('');
    }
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
              value={currentFloor?.floorNumber ?? 0}
              onChange={(e) => setEditingFloorNumber(Number(e.target.value))}
              className="rpg-inset rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#f2ca74] outline-none focus:border-[#d8a94b]"
            >
              {floors.map((floor) => (
                <option key={floor.floorNumber} value={floor.floorNumber}>
                  {formatFloorLabel(floor.floorNumber, 'F', project)} · {floor.name}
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

          {floors.length > 60 && (
            <div className="flex items-center gap-1">
              <input
                id="editor-floor-jump-input"
                type="number"
                value={jumpInput}
                onChange={(e) => setJumpInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleJump();
                }}
                placeholder="跳轉層號"
                className="rpg-inset font-mono-num w-20 rounded px-2 py-1 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
              <button
                type="button"
                onClick={handleJump}
                className="rpg-btn rounded px-2 py-1 text-[11px] font-semibold"
              >
                前往
              </button>
            </div>
          )}

          <button
            id="editor-btn-add-floor"
            type="button"
            disabled={isRoguelike || floors.length >= FIXED_MAX_TOTAL_FLOORS}
            onClick={() => addFloor()}
            className="rpg-btn flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#7fe3ab] disabled:cursor-not-allowed disabled:opacity-40"
            title={
              isRoguelike
                ? '隨機生成模式下樓層結構固定，無法新增樓層'
                : floors.length >= FIXED_MAX_TOTAL_FLOORS
                  ? `已達上限 ${FIXED_MAX_TOTAL_FLOORS} 層`
                  : '新增常規樓層'
            }
          >
            <Plus className="h-3.5 w-3.5" />
            新增樓層
          </button>

          <button
            id="editor-btn-delete-floor"
            type="button"
            disabled={floors.length <= 1 || isRoguelike || currentFloor?.floorNumber === 0}
            onClick={() => currentFloor && deleteFloor(currentFloor.floorNumber)}
            className="rpg-btn flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#f58484] disabled:cursor-not-allowed disabled:opacity-40"
            title={
              isRoguelike
                ? '隨機生成模式下樓層結構固定，無法刪除樓層'
                : currentFloor?.floorNumber === 0
                  ? '0/F 地面層為起點層，不可刪除'
                  : '刪除當前樓層'
            }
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
            變量管理 ({variableCount}/99)
          </button>

          <button
            id="editor-btn-project-config"
            type="button"
            onClick={onOpenProjectConfig}
            className="rpg-btn flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold"
          >
            <Settings2 className="h-3.5 w-3.5 text-[#8fc2f7]" />
            標題 / 初始 / 商店設定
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

          {applyNotice && (
            <span
              id="editor-apply-local-notice"
              className="rounded border border-[#44b878]/40 bg-[#142c22] px-2.5 py-1 text-[11px] font-semibold text-[#7fe3ab]"
            >
              {applyNotice}
            </span>
          )}

          <button
            id="editor-btn-apply-local"
            type="button"
            disabled={isSystemTemplate}
            onClick={() => void handleApplyToLocal()}
            title={
              isSystemTemplate
                ? '系統樣板（play00 / roguelike00）不允許儲存或上傳，僅能透過 Antigravity 提出指令修改'
                : '套用並保存目前修改至瀏覽器本機（IndexedDB，與 Localhost 及 GitHub 分開）'
            }
            className="rpg-btn flex items-center gap-1.5 rounded-md border-[#44b878]/60 px-3 py-1.5 text-xs font-semibold text-[#7fe3ab] hover:border-[#7fe3ab] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            <span>套用至本機</span>
            {!isSystemTemplate && (
              <SyncStatusBadge
                id="editor-status-project-local"
                saved={projectSyncStatus.localSaved}
                savedLabel="已保存"
                unsavedLabel="未保存"
              />
            )}
          </button>

          <button
            id="editor-btn-save-upload-github"
            type="button"
            disabled={isSystemTemplate}
            onClick={onOpenGithubUpload}
            title={
              isSystemTemplate
                ? '系統樣板（play00 / roguelike00）不允許儲存或上傳，僅能透過 Antigravity 提出指令修改'
                : `直接上傳至 GitHub（目前：${projectSyncStatus.githubUploaded ? '已上傳' : '未上傳'}，不會自動保存至 Localhost）`
            }
            className="rpg-btn flex items-center gap-1.5 rounded-md border-[#4c9ef0]/60 px-3 py-1.5 text-xs font-semibold text-[#7cc4ff] hover:border-[#7cc4ff] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CloudUpload className="h-3.5 w-3.5" />
            <span>上傳至 GitHub</span>
            {!isSystemTemplate && (
              <SyncStatusBadge
                id="editor-status-project-github"
                saved={projectSyncStatus.githubUploaded}
                savedLabel="已上傳"
                unsavedLabel="未上傳"
              />
            )}
          </button>
        </div>
      </div>

      {/* Chunk Selector for Large Towers (>60 floors) */}
      {floorChunks.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 border-t border-[#242c3c] pt-2">
          <span className="mr-1 text-[10px] font-semibold text-[#8d96a8]">樓層分區：</span>
          {floorChunks.map((chunk) => {
            const active = chunk.id === selectedChunkId;
            return (
              <button
                key={chunk.id}
                type="button"
                onClick={() => setSelectedChunkId(chunk.id)}
                className={`font-mono-num rounded px-2 py-0.5 text-[10px] font-bold transition-colors ${
                  active
                    ? 'bg-[#3b4b69] text-[#f2ca74]'
                    : 'bg-[#151a25] text-[#8d96a8] hover:text-[#ebe4d3]'
                }`}
              >
                {chunk.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Quick Numbered Floor Strip */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        {visibleFloors.map((floor) => {
          const active = floor.floorNumber === currentFloor?.floorNumber;
          const isSpecial =
            isTopFloor(floor.floorNumber, project) ||
            isBottomFloor(floor.floorNumber, project) ||
            isDungeonFloor(floor.floorNumber, project) ||
            floor.floorNumber === 0;
          const locked = isFloorLockedByRandomMode(project, floor.floorNumber);
          return (
            <button
              key={floor.floorNumber}
              id={`editor-floor-tab-${floor.floorNumber}`}
              type="button"
              onClick={() => setEditingFloorNumber(floor.floorNumber)}
              title={`${formatFloorLabel(floor.floorNumber, 'F', project)} · ${floor.name}${locked ? '（隨機生成模式鎖定中）' : ''}`}
              data-locked={locked ? 'true' : 'false'}
              className={`font-mono-num flex shrink-0 items-center gap-0.5 rounded px-2 py-1 text-[11px] font-bold transition-colors ${locked && !active ? 'opacity-55' : ''} ${
                active
                  ? 'bg-[#b88a34] text-[#12100b]'
                  : floor.hidden || isBottomFloor(floor.floorNumber, project)
                    ? 'rpg-btn border-[#6b21a8] text-[#d8b4fe]'
                    : isDungeonFloor(floor.floorNumber, project)
                      ? 'rpg-btn border-[#7c3aed]/70 text-[#c4b5fd]'
                      : isSpecial
                        ? 'rpg-btn border-[#6b552e] text-[#f2ca74]'
                        : 'rpg-btn text-[#c8d0de]'
              }`}
            >
              {locked && <Lock className="h-2.5 w-2.5" />}
              {formatFloorLabel(floor.floorNumber, 'F', project)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
