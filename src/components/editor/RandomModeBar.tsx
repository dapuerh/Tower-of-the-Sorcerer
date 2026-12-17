import { useEffect, useState } from 'react';
import { Dices, Layers, Lock, Minus, Plus, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_PLAY_WINDOW_TITLE,
  getProjectFilePath,
  isSystemTemplateProject,
  normalizeProjectId,
  summarizeFixedFloors,
} from '../../data/projectFactory';
import {
  FIXED_MAX_NORMAL_FLOOR,
  FIXED_MAX_TOTAL_FLOORS,
  formatFloorLabel,
  getProjectMode,
  isRandomModeEditableFloor,
} from '../../engine/floorLabel';
import { useTowerStore } from '../../store/useTowerStore';

/**
 * 地圖編輯器版本模式、專案名稱／遊玩標題與樓層規模列：
 * - 版本模式（固定樓層版本／隨機生成版本）與文件編號於建立專案時決定並永久鎖定，編輯頁內不可切換或修改。
 * - 專案名稱（meta.title）與遊玩窗口標題（meta.playTitle）可隨時修改。
 * - 系統樣板（play00 / roguelike00）可自由試編輯，但不可刪除、儲存或上傳。
 * - 固定樓層版本提供 1010 層動態增減控制（常規 0–999 層、地牢 -1~-9 層、最頂層、最底層）。
 */
export function RandomModeBar() {
  const project = useTowerStore((s) => s.project);
  const updateProjectMeta = useTowerStore((s) => s.updateProjectMeta);
  const addFixedNormalFloor = useTowerStore((s) => s.addFixedNormalFloor);
  const removeLastFixedNormalFloor = useTowerStore((s) => s.removeLastFixedNormalFloor);
  const setFixedNormalFloorCount = useTowerStore((s) => s.setFixedNormalFloorCount);
  const addFixedDungeonFloor = useTowerStore((s) => s.addFixedDungeonFloor);
  const removeDeepestFixedDungeonFloor = useTowerStore((s) => s.removeDeepestFixedDungeonFloor);
  const toggleFixedSpecialFloor = useTowerStore((s) => s.toggleFixedSpecialFloor);

  const projectMode = getProjectMode(project);
  const projectId = normalizeProjectId(projectMode, project.meta.projectId, true);
  const isSystemTemplate = isSystemTemplateProject(project);
  const filePath = getProjectFilePath(projectMode, projectId);
  const floors = project.floors;

  const summary = summarizeFixedFloors(project);
  const normalCount = summary.normalFloors.length;
  const dungeonCount = summary.dungeonFloors.length;
  const [normalCountInput, setNormalCountInput] = useState(String(normalCount));

  useEffect(() => {
    setNormalCountInput(String(normalCount));
  }, [normalCount]);

  const metaIdentityRow = (
    <div className="flex flex-wrap items-center gap-3 border-t border-[#263042] pt-2.5 text-xs">
      <label className="flex items-center gap-1.5">
        <span className="shrink-0 text-[11px] font-semibold text-[#98a1b2]">專案名稱</span>
        <input
          id="input-project-title"
          type="text"
          value={project.meta.title}
          onChange={(e) => updateProjectMeta({ title: e.target.value })}
          placeholder="輸入專案名稱"
          className="rpg-inset w-52 rounded px-2 py-1 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
        />
      </label>

      <label className="flex items-center gap-1.5">
        <span className="shrink-0 text-[11px] font-semibold text-[#98a1b2]">遊玩窗口標題</span>
        <input
          id="input-project-play-title"
          type="text"
          value={project.meta.playTitle ?? ''}
          onChange={(e) => updateProjectMeta({ playTitle: e.target.value })}
          placeholder={DEFAULT_PLAY_WINDOW_TITLE}
          className="rpg-inset w-56 rounded px-2 py-1 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
        />
      </label>

      <label
        className="flex items-center gap-1.5"
        title="專案建立後不允許更改文件編號，如需修改請透過 Antigravity 提出指令"
      >
        <span className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-[#98a1b2]">
          <Lock className="h-3 w-3 text-[#d8a94b]" />
          文件編號（鎖定）
        </span>
        <input
          id="input-project-id-readonly"
          type="text"
          value={projectId}
          readOnly
          disabled
          className="rpg-inset font-mono-num w-28 cursor-not-allowed rounded px-2 py-1 text-xs text-[#98a1b2] opacity-75"
        />
      </label>
    </div>
  );

  const templateNoticeBanner = isSystemTemplate ? (
    <div
      id="editor-system-template-banner"
      className="flex items-center gap-2 rounded-md border border-[#f59e0b]/60 bg-[#36230d]/85 px-3 py-2 text-xs text-[#fcd34d]"
    >
      <ShieldCheck className="h-4 w-4 shrink-0 text-[#fbbf24]" />
      <span>
        <strong>系統樣板保護中（{projectId}）：</strong>
        地圖編輯器與後台數值可自由試編輯與測試，但<strong>不可刪除、儲存或上傳</strong>（僅能透過 Antigravity 提出指令修改）；重新整理將還原為原樣板。外部<strong>圖片素材</strong>為全專案共通，可正常更換。
      </span>
    </div>
  ) : null;

  if (projectMode === 'roguelike') {
    const editableFloors = floors.filter((f) => isRandomModeEditableFloor(f.floorNumber));
    const lockedCount = floors.length - editableFloors.length;
    const editableLabels = editableFloors
      .slice()
      .sort((a, b) => a.floorNumber - b.floorNumber)
      .map((f) => formatFloorLabel(f.floorNumber, 'F', project))
      .join('、');

    return (
      <div
        id="editor-random-mode-bar"
        className="rpg-panel flex flex-col gap-2.5 rounded-lg border border-[#b88a34]/70 px-4 py-3"
      >
        {templateNoticeBanner}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#d8a94b]/60 bg-[#2b2112] text-[#f2ca74]">
              <Dices className="h-4 w-4" />
            </div>
            <div className="flex flex-col">
              <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#ebe4d3]">
                隨機生成版本（已鎖定，編輯頁內不可更換版本）
                <span className="font-mono-num rounded bg-[#181e2c] px-1.5 py-0.5 text-[11px] text-[#f2ca74]">
                  {filePath}
                </span>
              </span>
              <span className="text-[11px] text-[#8d96a8]">
                每次重新開始依生成碼隨機生成 1–50 層；除 0/F、25/F、最頂層、最底層外，其他樓層維持鎖定不可編輯。若需固定樓層版本，請按右上「切換專案」另建。
              </span>
            </div>
          </div>

          <span
            id="editor-random-mode-status"
            className="flex items-center gap-1.5 rounded-md border border-[#e29b38]/60 bg-[#2e2112] px-2.5 py-1 text-[11px] font-semibold text-[#f5c77e]"
          >
            <Lock className="h-3.5 w-3.5" />
            已鎖定 {lockedCount} 層 · 可編輯：{editableLabels || '無'}
          </span>
        </div>
        {metaIdentityRow}
      </div>
    );
  }

  const maxNormalAllowed = Math.min(
    FIXED_MAX_NORMAL_FLOOR + 1,
    FIXED_MAX_TOTAL_FLOORS -
      dungeonCount -
      (summary.hasTop ? 1 : 0) -
      (summary.hasBottom ? 1 : 0),
  );

  return (
    <div
      id="editor-random-mode-bar"
      className="rpg-panel flex flex-col gap-2.5 rounded-lg border border-[#44b878]/50 px-4 py-3"
    >
      {templateNoticeBanner}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#44b878]/60 bg-[#142c22] text-[#7fe3ab]">
            <Layers className="h-4 w-4" />
          </div>
          <div className="flex flex-col">
            <span className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#ebe4d3]">
              固定樓層版本（已鎖定，編輯頁內不可更換版本）
              <span className="font-mono-num rounded bg-[#181e2c] px-1.5 py-0.5 text-[11px] text-[#7fe3ab]">
                {filePath}
              </span>
            </span>
            <span className="text-[11px] text-[#8d96a8]">
              可隨時透過下方增減樓層（總上限 {FIXED_MAX_TOTAL_FLOORS} 層：常規 0–999 層、地牢 -1～-9 層、最頂層、最底層）；所有樓層皆可自由編輯。
            </span>
          </div>
        </div>

        <span
          id="editor-random-mode-status"
          className="font-mono-num flex items-center gap-1.5 rounded-md border border-[#44b878]/50 bg-[#163024] px-2.5 py-1 text-[11px] font-bold text-[#7fe3ab]"
        >
          <Lock className="h-3.5 w-3.5" />
          目前總層數：{summary.total} / {FIXED_MAX_TOTAL_FLOORS}（常規 {normalCount} · 地牢 {dungeonCount}）
        </span>
      </div>

      {metaIdentityRow}

      {/* Fixed Mode 1010-Floor Backend Management Controls */}
      <div className="flex flex-wrap items-center gap-2 border-t border-[#263042] pt-2.5 text-xs">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] text-[#98a1b2]">常規層數 (0–{maxNormalAllowed - 1})：</span>
          <input
            id="input-fixed-normal-count"
            type="number"
            min={1}
            max={maxNormalAllowed}
            value={normalCountInput}
            onChange={(e) => setNormalCountInput(e.target.value)}
            className="rpg-inset font-mono-num w-20 rounded px-2 py-1 text-xs text-[#ebe4d3] outline-none focus:border-[#44b878]"
          />
          <button
            id="btn-apply-fixed-normal-count"
            type="button"
            onClick={() => {
              const parsed = Number(normalCountInput);
              if (Number.isFinite(parsed)) {
                setFixedNormalFloorCount(parsed);
              }
            }}
            className="rpg-btn rounded px-2.5 py-1 text-[11px] font-semibold text-[#7fe3ab]"
          >
            套用層數
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            id="btn-fixed-add-normal"
            type="button"
            disabled={summary.total >= FIXED_MAX_TOTAL_FLOORS || normalCount >= FIXED_MAX_NORMAL_FLOOR + 1}
            onClick={addFixedNormalFloor}
            className="rpg-btn flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#7fe3ab] disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            +1 常規層
          </button>
          <button
            id="btn-fixed-remove-normal"
            type="button"
            disabled={normalCount <= 1}
            onClick={removeLastFixedNormalFloor}
            className="rpg-btn flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#f58484] disabled:opacity-40"
          >
            <Minus className="h-3 w-3" />
            -1 常規層
          </button>
        </div>

        <div className="flex items-center gap-1 border-l border-[#2a3447] pl-2">
          <button
            id="btn-fixed-add-dungeon"
            type="button"
            disabled={summary.total >= FIXED_MAX_TOTAL_FLOORS || dungeonCount >= 9}
            onClick={addFixedDungeonFloor}
            className="rpg-btn flex items-center gap-1 rounded border-[#a855f7]/50 px-2 py-1 text-[11px] font-semibold text-[#d8b4fe] disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            +1 地牢 ({dungeonCount}/9)
          </button>
          <button
            id="btn-fixed-remove-dungeon"
            type="button"
            disabled={dungeonCount <= 0}
            onClick={removeDeepestFixedDungeonFloor}
            className="rpg-btn flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#f58484] disabled:opacity-40"
          >
            <Minus className="h-3 w-3" />
            -1 地牢
          </button>
        </div>

        <div className="flex items-center gap-1 border-l border-[#2a3447] pl-2">
          <button
            id="btn-fixed-toggle-top"
            type="button"
            onClick={() => toggleFixedSpecialFloor('top')}
            className={`rounded border px-2 py-1 text-[11px] font-semibold ${
              summary.hasTop
                ? 'border-[#d8a94b]/70 bg-[#2d2312] text-[#f2ca74]'
                : 'border-[#333d52] bg-[#141923] text-[#8d96a8]'
            }`}
          >
            最頂層：{summary.hasTop ? '已啟用' : '未啟用'}
          </button>
          <button
            id="btn-fixed-toggle-bottom"
            type="button"
            onClick={() => toggleFixedSpecialFloor('bottom')}
            className={`rounded border px-2 py-1 text-[11px] font-semibold ${
              summary.hasBottom
                ? 'border-[#a855f7]/70 bg-[#241636] text-[#d8b4fe]'
                : 'border-[#333d52] bg-[#141923] text-[#8d96a8]'
            }`}
          >
            最底層：{summary.hasBottom ? '已啟用' : '未啟用'}
          </button>
        </div>
      </div>
    </div>
  );
}
