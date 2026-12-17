import { useEffect, useMemo, useState } from 'react';
import { Check, ListFilter, Lock, LogOut, SlidersHorizontal, X } from 'lucide-react';
import { IS_STANDARD_EDITION } from '../../config/edition';
import { isSystemTemplateProject, normalizeProjectId } from '../../data/projectFactory';
import { formatAppearConditionLabel } from '../../engine/events';
import { getProjectMode } from '../../engine/floorLabel';
import { getNextVariableId, normalizeVariableDefs } from '../../engine/variables';
import { useTowerStore } from '../../store/useTowerStore';
import { SyncStatusBadge } from './SyncStatusBadge';

export function VariableListModal() {
  const isOpen = useTowerStore((s) => s.isVariableListOpen);
  const setOpen = useTowerStore((s) => s.setVariableListOpen);
  const project = useTowerStore((s) => s.project);
  const projectSyncStatus = useTowerStore((s) => s.projectSyncStatus);
  const runtime = useTowerStore((s) => s.runtime);
  const setRuntimeVariables = useTowerStore((s) => s.setRuntimeVariables);

  const projectMode = getProjectMode(project);
  const projectId = normalizeProjectId(projectMode, project.meta.projectId, true);
  const isSystemTemplate = isSystemTemplateProject(project);

  const variableEntries = useMemo(() => {
    const normalized = normalizeVariableDefs(project.variables ?? []);
    const map = new Map<
      string,
      { id: string; name: string; initialValue: number; description?: string }
    >();
    for (const v of normalized) {
      map.set(v.name, {
        id: v.id ?? 'var001',
        name: v.name,
        initialValue: v.initialValue,
        description: v.description,
      });
    }
    for (const key of Object.keys(runtime.variables ?? {})) {
      const trimmed = key.trim();
      if (!trimmed || map.has(trimmed)) continue;
      const syntheticId = getNextVariableId(Array.from(map.values()));
      if (!syntheticId) break;
      map.set(trimmed, { id: syntheticId, name: trimmed, initialValue: 0 });
    }
    return Array.from(map.values());
  }, [project.variables, runtime.variables]);

  const [selectedName, setSelectedName] = useState<string>('');
  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [appliedNotice, setAppliedNotice] = useState<string | null>(null);

  // Sync draft only when modal opens (do NOT wipe appliedNotice when setRuntimeVariables updates runtime.variables!)
  useEffect(() => {
    if (!isOpen) return;
    const liveVars = useTowerStore.getState().runtime.variables ?? {};
    const initDraft: Record<string, string> = {};
    for (const entry of variableEntries) {
      const liveVal = liveVars[entry.name];
      const val = typeof liveVal === 'number' ? liveVal : entry.initialValue;
      initDraft[entry.name] = String(val);
    }
    setDraftValues(initDraft);
    setSelectedName((prev) =>
      prev && variableEntries.some((e) => e.name === prev)
        ? prev
        : (variableEntries[0]?.name ?? ''),
    );
    setAppliedNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, project.meta.projectId]);

  if (IS_STANDARD_EDITION || !isOpen) {
    return null;
  }

  const selectedEntry = variableEntries.find((e) => e.name === selectedName) ?? null;
  const currentLiveValue =
    selectedEntry !== null
      ? (runtime.variables?.[selectedEntry.name] ?? selectedEntry.initialValue)
      : 0;
  const inputVal = selectedEntry
    ? (draftValues[selectedEntry.name] ?? String(currentLiveValue))
    : '';

  const linkedNpcs = selectedEntry
    ? Object.values(project.npcs ?? {}).filter(
        (npc) => npc.appearCondition?.variable === selectedEntry.name,
      )
    : [];

  const handleApply = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedEntry) return;
    const nextMap: Record<string, number> = {};
    for (const entry of variableEntries) {
      const raw = draftValues[entry.name];
      const parsed = raw !== undefined && raw.trim() !== '' ? Number(raw) : entry.initialValue;
      nextMap[entry.name] = Number.isFinite(parsed) ? parsed : 0;
    }
    setRuntimeVariables(nextMap);
    setAppliedNotice(`已套用【${selectedEntry.name}】= ${nextMap[selectedEntry.name]}`);
  };

  const handleExit = () => {
    setOpen(false);
  };

  return (
    <div
      id="variable-list-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="variable-list-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <form
        onSubmit={handleApply}
        className="rpg-panel-brass w-full max-w-md rounded-xl p-5 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[#2b3447] pb-3">
          <div className="flex items-start gap-2">
            <ListFilter className="mt-0.5 h-5 w-5 shrink-0 text-[#7dd3fc]" />
            <div>
              <h2 id="variable-list-title" className="text-base font-bold text-[#f2ca74]">
                變量列表
              </h2>
              <p className="text-[11px] text-[#8d96a8]">
                變量於遊戲界面預設隱藏，僅於此後台檢視與調整數值。
              </p>
              <span
                id="var-list-project-scope-badge"
                className="font-mono-num mt-1 inline-flex items-center rounded border border-[#38bdf8]/45 bg-[#102436] px-2 py-0.5 text-[10px] font-semibold text-[#7dd3fc]"
              >
                目前專案：{projectId}（僅此專案獨立使用，不與其他專案共用）
              </span>
            </div>
          </div>
          <button
            type="button"
            aria-label="關閉"
            onClick={handleExit}
            className="rpg-btn rounded-md p-1.5 text-[#98a1b2] hover:text-[#ebe4d3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="mt-4 flex flex-col gap-3.5">
          {variableEntries.length === 0 ? (
            <div className="rpg-inset rounded-lg p-4 text-center text-xs text-[#8d96a8]">
              目前尚未建立任何變量，請先於「地圖編輯器 → 變量管理」新增變量。
            </div>
          ) : (
            <>
              <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#c8d0de]">
                <span className="flex items-center gap-1.5">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[#d8a94b]" />
                  變量名稱
                </span>
                <select
                  id="var-list-select"
                  value={selectedName}
                  onChange={(e) => {
                    setSelectedName(e.target.value);
                    setAppliedNotice(null);
                  }}
                  className="rpg-inset rounded-md px-3 py-2 text-sm font-semibold text-[#f2ca74] outline-none focus:border-[#d8a94b]"
                >
                  {variableEntries.map((entry) => (
                    <option key={entry.name} value={entry.name}>
                      [{entry.id}] {entry.name}
                    </option>
                  ))}
                </select>
              </label>

              {selectedEntry && (
                <div className="rpg-inset flex flex-col gap-2.5 rounded-lg p-3.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#c8d0de]">
                      <Lock className="h-3 w-3 text-[#8d96a8]" />
                      變量編號（不可編輯）
                    </span>
                    <span
                      id="var-list-selected-id"
                      title="變量編號由系統自動配發，不可編輯"
                      className="font-mono-num rounded border border-[#4a5568]/70 bg-[#1a202c] px-2 py-0.5 text-xs font-bold text-[#cbd5e1]"
                    >
                      {selectedEntry.id}
                    </span>
                  </div>

                  <label className="flex flex-col gap-1.5 text-xs font-semibold text-[#c8d0de]">
                    <span>變量數值（可輸入數字編輯）</span>
                    <input
                      id="var-list-value-input"
                      type="number"
                      value={inputVal}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftValues((prev) => ({
                          ...prev,
                          [selectedEntry.name]: val,
                        }));
                        setAppliedNotice(null);
                      }}
                      className="rpg-inset font-mono-num rounded-md px-3 py-2 text-base font-bold text-[#7dd3fc] outline-none focus:border-[#38bdf8]"
                    />
                  </label>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#98a1b2]">
                    <span className="font-mono-num rounded bg-[#141925] px-2 py-0.5 text-[#7fe3ab]">
                      目前遊戲數值：{currentLiveValue}
                    </span>
                    <span className="font-mono-num rounded bg-[#141925] px-2 py-0.5 text-[#8d96a8]">
                      初始數值：{selectedEntry.initialValue}
                    </span>
                  </div>

                  {selectedEntry.description && (
                    <div className="text-[11px] text-[#8d96a8]">{selectedEntry.description}</div>
                  )}

                  {linkedNpcs.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {linkedNpcs.map((npc) => (
                        <span
                          key={npc.id}
                          className="rounded border border-[#a855f7]/45 bg-[#2a153d] px-2 py-0.5 text-[10px] font-medium text-[#d8b4fe]"
                        >
                          連動事件：{npc.name}（{formatAppearConditionLabel(npc.appearCondition)}）
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {appliedNotice && (
                <div
                  id="var-list-applied-notice"
                  className="flex items-center gap-1.5 rounded-md border border-[#44b878]/55 bg-[#133322] px-3 py-2 text-xs font-semibold text-[#7fe3ab]"
                >
                  <Check className="h-4 w-4 shrink-0" />
                  <span>{appliedNotice}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Buttons: [套用] / [退出] */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#2b3447] pt-3">
          {!isSystemTemplate ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <SyncStatusBadge
                id="var-status-project-localhost"
                saved={projectSyncStatus.localhostSaved}
                savedLabel="已保存"
                unsavedLabel="未保存"
                title="Localhost 保存狀態（套用變量修改後請保存至 Localhost）"
              />
              <SyncStatusBadge
                id="var-status-project-github"
                saved={projectSyncStatus.githubUploaded}
                savedLabel="已上傳"
                unsavedLabel="未上傳"
                title="GitHub 上傳狀態"
              />
            </div>
          ) : (
            <span className="text-[10px] text-[#f5c77e]">系統樣板僅供試玩，不可儲存</span>
          )}
          <div className="flex items-center gap-2">
            <button
              id="btn-var-list-exit"
              type="button"
              onClick={handleExit}
              className="rpg-btn flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold text-[#c8d0de]"
            >
              <LogOut className="h-3.5 w-3.5" />
              退出
            </button>
            <button
              id="btn-var-list-apply"
              type="submit"
              disabled={!selectedEntry}
              className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Check className="h-3.5 w-3.5" />
              套用
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
