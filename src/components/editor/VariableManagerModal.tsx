import { useState } from 'react';
import { Plus, Save, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { formatAppearConditionLabel } from '../../engine/events';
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

  const variables = project.variables ?? [];
  const npcs = Object.values(project.npcs ?? {});

  const [newName, setNewName] = useState('');
  const [newValue, setNewValue] = useState('0');
  const [newDesc, setNewDesc] = useState('');
  const [editingOriginalName, setEditingOriginalName] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{ name: string; initialValue: string; description: string }>({
    name: '',
    initialValue: '0',
    description: '',
  });
  const [error, setError] = useState<string | null>(null);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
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
    upsertVariable({
      name: trimmed,
      initialValue: Number.isFinite(parsedVal) ? parsedVal : 0,
      description: newDesc.trim() || undefined,
    });
    setNewName('');
    setNewValue('0');
    setNewDesc('');
    setError(null);
  };

  const startEdit = (v: VariableDef) => {
    setEditingOriginalName(v.name);
    setEditDraft({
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
    upsertVariable(
      {
        name: trimmed,
        initialValue: Number.isFinite(parsedVal) ? parsedVal : 0,
        description: editDraft.description.trim() || undefined,
      },
      editingOriginalName,
    );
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
      <div className="rpg-panel-brass flex max-h-[88vh] w-full max-w-2xl flex-col rounded-xl p-5 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2b3447] pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-[#f2ca74]" />
            <div>
              <h2 className="text-base font-bold text-[#f2ca74]">變量管理（變量名稱 / 變量數值）</h2>
              <p className="text-[11px] text-[#8d96a8]">
                設定全域劇情變量的名稱與初始數值，可用於 NPC / 空白事件增減及條件現身（如 25/F 傑克）。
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
            <div className="text-xs font-semibold text-[#7dd3fc]">新增變量</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-4">
                <span>變量名稱</span>
                <input
                  id="var-new-name"
                  type="text"
                  value={newName}
                  onChange={(e) => {
                    setNewName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="例如：變量名稱002"
                  className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-3">
                <span>初始變量數值</span>
                <input
                  id="var-new-value"
                  type="number"
                  value={newValue}
                  onChange={(e) => setNewValue(e.target.value)}
                  className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                />
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-3">
                <span>用途說明（選填）</span>
                <input
                  id="var-new-desc"
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="例如：觸發條件"
                  className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                />
              </label>

              <div className="flex items-end sm:col-span-2">
                <button
                  id="btn-add-variable"
                  type="submit"
                  className="rpg-btn-gold flex w-full items-center justify-center gap-1 rounded-md py-1.5 text-xs font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  新增
                </button>
              </div>
            </div>
            {error && <div className="text-[11px] text-[#f79494]">{error}</div>}
          </form>

          {/* Existing Variables List */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#c8d0de]">
              <span>已定義變量（共 {variables.length} 個）</span>
              <span className="text-[11px] font-normal text-[#8d96a8]">修改名稱將自動同步至引用事件</span>
            </div>

            {variables.length === 0 ? (
              <div className="rpg-inset rounded-lg p-4 text-center text-xs text-[#8d96a8]">
                尚未定義任何變量，請於上方新增。
              </div>
            ) : (
              variables.map((v) => {
                const isEditing = editingOriginalName === v.name;
                const linkedNpcs = npcs.filter((n) => n.appearCondition?.variable === v.name);
                const liveVal = runtimeVariables[v.name];

                return (
                  <div
                    key={v.name}
                    className="rpg-inset flex flex-col gap-2 rounded-lg p-3"
                  >
                    {isEditing ? (
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                        <input
                          type="text"
                          value={editDraft.name}
                          onChange={(e) => setEditDraft((d) => ({ ...d, name: e.target.value }))}
                          className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] sm:col-span-4"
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
                          className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b] sm:col-span-4"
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
