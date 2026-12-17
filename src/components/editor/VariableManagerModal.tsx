import { useState } from 'react';
import { Lock, Plus, Save, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { formatAppearConditionLabel } from '../../engine/events';
import { MAX_VARIABLES, getNextVariableId, normalizeVariableDefs } from '../../engine/variables';
import { useTowerStore } from '../../store/useTowerStore';
import type { VariableDef } from '../../types/schema';

interface VariableManagerModalProps {
  onClose: () => void;
}

export function VariableManagerModal({ onClose }: VariableManagerModalProps) {
  const project = useTowerStore((s) => s.project);
  const runtimeVariables = useTowerStore((s) => s.runtime.variables ?? {});
  const upsertVariable = useTowerStore((s) => s.upsertVariable);
  const deleteVariable = useTowerStore((s) => s.deleteVariable);

  const variables = normalizeVariableDefs(project.variables ?? []);
  const nextVarId = getNextVariableId(variables);
  const isAtLimit = variables.length >= MAX_VARIABLES || !nextVarId;
  const npcs = Object.values(project.npcs ?? {});

  const [newName, setNewName] = useState('');
  const [newValue, setNewValue] = useState('0');
  const [newDesc, setNewDesc] = useState('');
  const [editingOriginalName, setEditingOriginalName] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    id: string;
    name: string;
    initialValue: string;
    description: string;
  }>({
    id: '',
    name: '',
    initialValue: '0',
    description: '',
  });
  const [error, setError] = useState<string | null>(null);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (isAtLimit) {
      setError(`變量數量已達上限（${MAX_VARIABLES} 個，var001～var099）。`);
      return;
    }
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('請輸入變量名稱。');
      return;
    }
    if (variables.some((v) => v.name === trimmed)) {
      setError(`變量「${trimmed}」已存在，請使用其他名稱或直接編輯現有變量。`);
      return;
    }
    const parsedVal = Number(newValue);
    const res = upsertVariable({
      name: trimmed,
      initialValue: Number.isFinite(parsedVal) ? parsedVal : 0,
      description: newDesc.trim() || undefined,
    });
    if (!res.ok) {
      setError(res.error ?? '新增變量失敗。');
      return;
    }
    setNewName('');
    setNewValue('0');
    setNewDesc('');
    setError(null);
  };

  const startEdit = (v: VariableDef) => {
    setEditingOriginalName(v.name);
    setEditDraft({
      id: v.id ?? '',
      name: v.name,
      initialValue: String(v.initialValue),
      description: v.description ?? '',
    });
    setError(null);
  };

  const commitEdit = () => {
    if (!editingOriginalName) return;
    const trimmed = editDraft.name.trim();
    if (!trimmed) {
      setError('變量名稱不可為空。');
      return;
    }
    const parsedVal = Number(editDraft.initialValue);
    // 變量編號由系統鎖定，編輯時不傳遞/不允許更改 id
    const res = upsertVariable(
      {
        name: trimmed,
        initialValue: Number.isFinite(parsedVal) ? parsedVal : 0,
        description: editDraft.description.trim() || undefined,
      },
      editingOriginalName,
    );
    if (!res.ok) {
      setError(res.error ?? '更新變量失敗。');
      return;
    }
    setEditingOriginalName(null);
    setError(null);
  };

  return (
    <div
      id="variable-manager-modal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <div className="rpg-panel-brass flex max-h-[88vh] w-full max-w-3xl flex-col rounded-xl p-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2b3447] pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-[#f2ca74]" />
            <div>
              <h2 className="text-base font-bold text-[#f2ca74]">
                變量管理（變量編號 / 變量名稱 / 變量數值）
              </h2>
              <p className="text-[11px] text-[#8d96a8]">
                設定此專案專屬的劇情變量（編號由 <code className="text-[#f2ca74]">var001</code> 起自動配發，上限 {MAX_VARIABLES} 個且不可編輯），可用於 NPC / 空白事件增減及條件現身。
              </p>
            </div>
          </div>
          <button
            id="btn-close-variable-manager"
            type="button"
            onClick={onClose}
            className="rpg-btn rounded-md p-1.5 text-[#98a1b2] hover:text-[#ebe4d3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto pr-1">
          {/* Add New Variable Form */}
          <form onSubmit={handleAdd} className="rpg-inset flex flex-col gap-2.5 rounded-lg p-3">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-[#7dd3fc]">新增變量</span>
              <span
                id="var-count-limit-badge"
                className={`font-mono-num rounded px-2 py-0.5 text-[11px] ${
                  isAtLimit
                    ? 'border border-[#f59e0b]/60 bg-[#3a250b] text-[#fcd34d]'
                    : 'bg-[#141925] text-[#98a1b2]'
                }`}
              >
                {variables.length} / {MAX_VARIABLES}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-2">
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3 w-3 text-[#8d96a8]" />
                  變量編號
                </span>
                <input
                  id="var-new-id"
                  type="text"
                  value={nextVarId ?? '已達上限'}
                  readOnly
                  disabled
                  title="變量編號由系統自動配發（var001～var099），不可編輯"
                  className="rpg-inset font-mono-num cursor-not-allowed rounded-md border-[#2a3244] bg-[#0f131c] px-2.5 py-1.5 text-xs font-bold text-[#98a1b2] opacity-85 outline-none"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-3">
                <span>變量名稱</span>
                <input
                  id="var-new-name"
                  type="text"
                  disabled={isAtLimit}
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="例如：變量名稱002"
                  className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] disabled:cursor-not-allowed disabled:opacity-50"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-2">
                <span>初始變量數值</span>
                <input
                  id="var-new-value"
                  type="number"
                  disabled={isAtLimit}
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] disabled:cursor-not-allowed disabled:opacity-50"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-3">
                <span>用途說明（選填）</span>
                <input
                  id="var-new-desc"
                  type="text"
                  disabled={isAtLimit}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="例如：觸發條件"
                  className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] disabled:cursor-not-allowed disabled:opacity-50"
                />
              </label>

              <div className="flex items-end sm:col-span-2">
                <button
                  id="btn-add-variable"
                  type="submit"
                  disabled={isAtLimit}
                  className="rpg-btn-gold flex w-full items-center justify-center gap-1 rounded-md py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新增
                </button>
              </div>
            </div>
            {isAtLimit && (
              <div
                id="var-limit-warning"
                className="rounded border border-[#f59e0b]/50 bg-[#36230d] px-2.5 py-1.5 text-[11px] font-semibold text-[#fcd34d]"
              >
                已達變量數量上限（{MAX_VARIABLES} 個，var001～var099），請先刪除既有變量後再新增。
              </div>
            )}
            {error && <div className="text-[11px] text-[#f79494]">{error}</div>}
          </form>

          {/* Existing Variables List */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#c8d0de]">
              <span>
                已定義變量（共 {variables.length} / {MAX_VARIABLES} 個，var001～var099）
              </span>
              <span className="text-[11px] font-normal text-[#8d96a8]">
                變量編號不可編輯；修改名稱將自動同步至引用事件
              </span>
            </div>

            {variables.length === 0 ? (
              <div className="rpg-inset rounded-lg p-4 text-center text-xs text-[#8d96a8]">
                尚未定義任何變量，請於上方新增。
              </div>
            ) : (
              variables.map((v) => {
                const varId = v.id ?? 'var001';
                const isEditing = editingOriginalName === v.name;
                const linkedNpcs = npcs.filter((n) => n.appearCondition?.variable === v.name);
                const liveVal = runtimeVariables[v.name];

                return (
                  <div
                    key={varId}
                    data-var-row={varId}
                    className="rpg-inset flex flex-col gap-2 rounded-lg p-3"
                  >
                    {isEditing ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <input
                          data-var-edit-id={varId}
                          type="text"
                          value={editDraft.id}
                          readOnly
                          disabled
                          title="變量編號不可編輯"
                          className="rpg-inset font-mono-num cursor-not-allowed rounded-md border-[#2a3244] bg-[#0f131c] px-2.5 py-1.5 text-xs font-bold text-[#98a1b2] opacity-85 outline-none sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={editDraft.name}
                          onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                          className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] sm:col-span-3"
                        />
                        <input
                          type="number"
                          value={editDraft.initialValue}
                          onChange={(e) => setEditDraft((d) => ({ ...d, initialValue: e.target.value }))}
                          className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] sm:col-span-2"
                        />
                        <input
                          type="text"
                          value={editDraft.description}
                          onChange={(e) => setEditDraft((d) => ({ ...d, description: e.target.value }))}
                          placeholder="用途說明"
                          className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] sm:col-span-3"
                        />
                        <div className="flex items-center justify-end gap-1 sm:col-span-2">
                          <button
                            type="button"
                            onClick={commitEdit}
                            className="rpg-btn-gold flex items-center gap-1 rounded px-2.5 py-1.5 text-[11px] font-bold"
                          >
                            <Save className="h-3 w-3" />
                            儲存
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingOriginalName(null)}
                            className="rpg-btn rounded px-2 py-1.5 text-[11px]"
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              data-var-id={varId}
                              title="變量編號（不可編輯）"
                              className="font-mono-num inline-flex items-center gap-1 rounded border border-[#4a5568]/70 bg-[#1a202c] px-2 py-0.5 text-[11px] font-bold text-[#cbd5e1]"
                            >
                              <Lock className="h-2.5 w-2.5 text-[#8d96a8]" />
                              {varId}
                            </span>
                            <span className="text-sm font-bold text-[#f2ca74]">{v.name}</span>
                            <span className="font-mono-num rounded border border-[#38bdf8]/45 bg-[#102536] px-2 py-0.5 text-[11px] text-[#7dd3fc]">
                              初始數值 {v.initialValue}
                            </span>
                            {typeof liveVal === 'number' && (
                              <span className="font-mono-num rounded border border-[#44b878]/45 bg-[#133322] px-2 py-0.5 text-[11px] text-[#7fe3ab]">
                                本局目前 {liveVal}
                              </span>
                            )}
                          </div>
                          {v.description && (
                            <div className="text-[11px] text-[#98a1b2]">{v.description}</div>
                          )}
                          {linkedNpcs.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {linkedNpcs.map((n) => (
                                <span
                                  key={n.id}
                                  className="rounded border border-[#a855f7]/45 bg-[#2a153d] px-2 py-0.5 text-[10px] font-medium text-[#d8b4fe]"
                                >
                                  現身連動：{n.name}（{formatAppearConditionLabel(n.appearCondition)}）
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(v)}
                            className="rpg-btn rounded px-2.5 py-1 text-[11px] font-semibold text-[#c8d0de]"
                          >
                            編輯
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteVariable(v.name)}
                            className="rpg-btn rounded p-1.5 text-[#f58484] hover:border-[#e05353]"
                            title="刪除變量"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="mt-4 flex justify-end border-t border-[#2b3447] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rpg-btn-gold rounded-md px-4 py-1.5 text-xs font-bold"
          >
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
