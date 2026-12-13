import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  GitBranch,
  MessageSquarePlus,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { formatAppearOperator, getNpcDialogues } from '../../engine/events';
import { useTowerStore } from '../../store/useTowerStore';
import type {
  DialogueChoice,
  DialogueEntry,
  EventAppearCondition,
  NpcDef,
  VariableChange,
} from '../../types/schema';
import { SpritePreview } from '../common/SpritePreview';

interface NpcEventEditorModalProps {
  npcId: string;
  onClose: () => void;
}

const NPC_SPRITE_OPTIONS = [
  { key: 'npc_jack', label: '傑克' },
  { key: 'npc_prisoner', label: '神秘賢者' },
  { key: 'npc_shop', label: '商人' },
];

const OPERATOR_OPTIONS: Array<{ value: EventAppearCondition['operator']; label: string }> = [
  { value: 'gte', label: '達到或以上 (≥)' },
  { value: 'gt', label: '大於 (>)' },
  { value: 'eq', label: '等於 (=)' },
  { value: 'lte', label: '小於或等於 (≤)' },
  { value: 'lt', label: '小於 (<)' },
];

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function NpcEventEditorModal({ npcId, onClose }: NpcEventEditorModalProps) {
  const project = useTowerStore((s) => s.project);
  const upsertNpc = useTowerStore((s) => s.upsertNpc);
  const deleteNpc = useTowerStore((s) => s.deleteNpc);
  const upsertVariable = useTowerStore((s) => s.upsertVariable);

  const sourceNpc = project.npcs?.[npcId];
  const definedVarNames = (project.variables ?? []).map((v) => v.name);
  const defaultVarName = definedVarNames[0] ?? '變量名稱001';

  const [draft, setDraft] = useState<NpcDef>(() => {
    if (!sourceNpc) {
      return {
        id: npcId,
        name: '未命名事件',
        spriteKey: 'npc_jack',
        eventKind: 'npc',
        dialogue: '',
        dialogues: [],
        flagToSet: '',
        disappearAfterTalk: false,
        appearCondition: null,
      };
    }
    return {
      ...sourceNpc,
      eventKind: sourceNpc.eventKind ?? 'npc',
      dialogues: getNpcDialogues(sourceNpc).map((d) => ({
        ...d,
        variableChanges: d.variableChanges?.map((v) => ({ ...v })) ?? [],
        choices:
          d.choices?.map((c) => ({
            ...c,
            variableChanges: c.variableChanges?.map((v) => ({ ...v })) ?? [],
          })) ?? [],
      })),
      appearCondition: sourceNpc.appearCondition ? { ...sourceNpc.appearCondition } : null,
    };
  });

  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!sourceNpc) {
    return null;
  }

  const dialogues = draft.dialogues ?? [];
  const isBlankEvent = draft.eventKind === 'blank_event';

  const updateDialogues = (updater: (prev: DialogueEntry[]) => DialogueEntry[]) => {
    setDraft((prev) => ({ ...prev, dialogues: updater(prev.dialogues ?? []) }));
  };

  const handleAddDialogue = () => {
    updateDialogues((prev) => [
      ...prev,
      {
        id: makeUid('dlg'),
        speaker: isBlankEvent ? '' : draft.name,
        text: '',
        variableChanges: [],
        choices: [],
      },
    ]);
  };

  const handleDeleteDialogue = (index: number) => {
    updateDialogues((prev) => prev.filter((_, i) => i !== index));
  };

  const handleMoveDialogue = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    updateDialogues((prev) => {
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleUpdateDialogue = (index: number, patch: Partial<DialogueEntry>) => {
    updateDialogues((prev) =>
      prev.map((d, i) => (i === index ? { ...d, ...patch } : d)),
    );
  };

  const handleAddDialogueVarChange = (dlgIndex: number) => {
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex
          ? {
              ...d,
              variableChanges: [
                ...(d.variableChanges ?? []),
                { variable: defaultVarName, op: 'add', amount: 1 },
              ],
            }
          : d,
      ),
    );
  };

  const handleUpdateDialogueVarChange = (
    dlgIndex: number,
    vcIndex: number,
    patch: Partial<VariableChange>,
  ) => {
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex
          ? {
              ...d,
              variableChanges: (d.variableChanges ?? []).map((vc, vi) =>
                vi === vcIndex ? { ...vc, ...patch } : vc,
              ),
            }
          : d,
      ),
    );
  };

  const handleDeleteDialogueVarChange = (dlgIndex: number, vcIndex: number) => {
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex
          ? {
              ...d,
              variableChanges: (d.variableChanges ?? []).filter((_, vi) => vi !== vcIndex),
            }
          : d,
      ),
    );
  };

  const handleAddChoice = (dlgIndex: number) => {
    const newChoice: DialogueChoice = {
      id: makeUid('choice'),
      label: '新選項',
      responseText: '',
      variableChanges: [],
      endDialogue: false,
      nextLineIndex: null,
    };
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex ? { ...d, choices: [...(d.choices ?? []), newChoice] } : d,
      ),
    );
  };

  const handleUpdateChoice = (
    dlgIndex: number,
    choiceIndex: number,
    patch: Partial<DialogueChoice>,
  ) => {
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex
          ? {
              ...d,
              choices: (d.choices ?? []).map((c, ci) =>
                ci === choiceIndex ? { ...c, ...patch } : c,
              ),
            }
          : d,
      ),
    );
  };

  const handleDeleteChoice = (dlgIndex: number, choiceIndex: number) => {
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex
          ? { ...d, choices: (d.choices ?? []).filter((_, ci) => ci !== choiceIndex) }
          : d,
      ),
    );
  };

  const handleAddChoiceVarChange = (dlgIndex: number, choiceIndex: number) => {
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex
          ? {
              ...d,
              choices: (d.choices ?? []).map((c, ci) =>
                ci === choiceIndex
                  ? {
                      ...c,
                      variableChanges: [
                        ...(c.variableChanges ?? []),
                        { variable: defaultVarName, op: 'add', amount: 1 },
                      ],
                    }
                  : c,
              ),
            }
          : d,
      ),
    );
  };

  const handleUpdateChoiceVarChange = (
    dlgIndex: number,
    choiceIndex: number,
    vcIndex: number,
    patch: Partial<VariableChange>,
  ) => {
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex
          ? {
              ...d,
              choices: (d.choices ?? []).map((c, ci) =>
                ci === choiceIndex
                  ? {
                      ...c,
                      variableChanges: (c.variableChanges ?? []).map((vc, vi) =>
                        vi === vcIndex ? { ...vc, ...patch } : vc,
                      ),
                    }
                  : c,
              ),
            }
          : d,
      ),
    );
  };

  const handleDeleteChoiceVarChange = (
    dlgIndex: number,
    choiceIndex: number,
    vcIndex: number,
  ) => {
    updateDialogues((prev) =>
      prev.map((d, i) =>
        i === dlgIndex
          ? {
              ...d,
              choices: (d.choices ?? []).map((c, ci) =>
                ci === choiceIndex
                  ? {
                      ...c,
                      variableChanges: (c.variableChanges ?? []).filter((_, vi) => vi !== vcIndex),
                    }
                  : c,
              ),
            }
          : d,
      ),
    );
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();

    // Auto-register any newly typed variable names into project.variables so they appear in Variable Manager!
    const referencedVars = new Set<string>();
    if (draft.appearCondition?.variable.trim()) {
      referencedVars.add(draft.appearCondition.variable.trim());
    }
    for (const d of draft.dialogues ?? []) {
      for (const vc of d.variableChanges ?? []) {
        if (vc.variable.trim()) referencedVars.add(vc.variable.trim());
      }
      for (const c of d.choices ?? []) {
        for (const vc of c.variableChanges ?? []) {
          if (vc.variable.trim()) referencedVars.add(vc.variable.trim());
        }
      }
    }
    for (const varName of referencedVars) {
      if (!definedVarNames.includes(varName)) {
        upsertVariable({ name: varName, initialValue: 0 });
      }
    }

    upsertNpc(draft);
    onClose();
  };

  const handleDeleteEvent = () => {
    deleteNpc(npcId);
    onClose();
  };

  const datalistId = `var-names-list-${npcId}`;

  return (
    <div
      id="npc-event-editor-modal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
    >
      <datalist id={datalistId}>
        {definedVarNames.map((vn) => (
          <option key={vn} value={vn} />
        ))}
      </datalist>

      <form
        onSubmit={handleSave}
        className="rpg-panel-brass flex max-h-[90vh] w-full max-w-3xl flex-col rounded-xl p-5 shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#2b3447] pb-3">
          <div className="flex items-center gap-2.5">
            {isBlankEvent ? (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#38bdf8]/60 bg-[#0f2436] text-[#7dd3fc]">
                <Sparkles className="h-5 w-5" />
              </div>
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#b88a34]/60 bg-[#171d29]">
                <SpritePreview spriteKey={draft.spriteKey} size={32} alt={draft.name} />
              </div>
            )}
            <div>
              <h2 className="text-base font-bold text-[#f2ca74]">
                獨立事件編輯器 — {draft.name}
              </h2>
              <p className="font-mono-num text-[11px] text-[#8d96a8]">
                ID: {draft.id} · {isBlankEvent ? '空白事件（踩中觸發，遊玩時隱藏）' : '獨立 NPC 事件（碰觸觸發）'}
              </p>
            </div>
          </div>

          <button
            id="btn-close-npc-event-editor"
            type="button"
            onClick={onClose}
            className="rpg-btn rounded-md p-1.5 text-[#98a1b2] hover:text-[#ebe4d3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="mt-4 flex flex-1 flex-col gap-4 overflow-y-auto pr-1">
          {/* 1. Basic Event Settings */}
          <div className="rpg-inset grid grid-cols-1 gap-3 rounded-lg p-3.5 sm:grid-cols-12">
            <label className="flex flex-col gap-1 text-xs text-[#b8c0cf] sm:col-span-4">
              <span>事件 / NPC 名稱</span>
              <input
                id="event-editor-name"
                type="text"
                value={draft.name}
                onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-[#b8c0cf] sm:col-span-4">
              <span>事件類型</span>
              <select
                id="event-editor-kind"
                value={draft.eventKind ?? 'npc'}
                onChange={(e) => {
                  const nextKind = e.target.value as 'npc' | 'blank_event';
                  setDraft((d) => ({
                    ...d,
                    eventKind: nextKind,
                    spriteKey:
                      nextKind === 'blank_event'
                        ? 'event_blank'
                        : d.spriteKey === 'event_blank'
                          ? 'npc_jack'
                          : d.spriteKey,
                  }));
                }}
                className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              >
                <option value="npc">實體 NPC（碰觸觸發）</option>
                <option value="blank_event">空白事件（踩中觸發，遊玩隱藏）</option>
              </select>
            </label>

            {!isBlankEvent ? (
              <label className="flex flex-col gap-1 text-xs text-[#b8c0cf] sm:col-span-4">
                <span>外觀圖示</span>
                <select
                  id="event-editor-sprite"
                  value={draft.spriteKey}
                  onChange={(e) => setDraft((d) => ({ ...d, spriteKey: e.target.value }))}
                  className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                >
                  {NPC_SPRITE_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label} ({opt.key})
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <div className="flex items-end text-[11px] text-[#7dd3fc] sm:col-span-4">
                空白事件於遊玩畫面完全隱形，勇者踩到該格立即觸發。
              </div>
            )}

            <label className="flex flex-col gap-1 text-xs text-[#b8c0cf] sm:col-span-6">
              <span>完成後寫入旗標（選填，如 saved_npc_25）</span>
              <input
                id="event-editor-flag"
                type="text"
                value={draft.flagToSet ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, flagToSet: e.target.value }))}
                placeholder="留空則不設定旗標"
                className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
            </label>

            <label className="flex cursor-pointer items-center gap-2 pt-4 text-xs text-[#d3dbe8] sm:col-span-6">
              <input
                id="event-editor-disappear"
                type="checkbox"
                checked={Boolean(draft.disappearAfterTalk)}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, disappearAfterTalk: e.target.checked }))
                }
                className="accent-[#d8a94b]"
              />
              <span>觸發／對話結束後從地圖消失（一次性事件）</span>
            </label>
          </div>

          {/* 2. Conditional Appearance (變量條件現身) */}
          <div className="rpg-inset flex flex-col gap-2.5 rounded-lg border border-[#a855f7]/35 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#d8b4fe]">
                <input
                  id="event-editor-appear-enabled"
                  type="checkbox"
                  checked={Boolean(draft.appearCondition)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setDraft((d) => ({
                        ...d,
                        appearCondition: {
                          variable: defaultVarName,
                          operator: 'gte',
                          value: 5,
                        },
                      }));
                    } else {
                      setDraft((d) => ({ ...d, appearCondition: null }));
                    }
                  }}
                  className="accent-[#a855f7]"
                />
                <Eye className="h-3.5 w-3.5" />
                <span>啟用變量現身條件（達標後此 NPC / 事件才會現身）</span>
              </label>

              {draft.appearCondition && (
                <span className="rounded bg-[#2a153d] px-2 py-0.5 text-[11px] font-semibold text-[#e9d5ff]">
                  當 [{draft.appearCondition.variable || '?'}]{' '}
                  {formatAppearOperator(draft.appearCondition.operator)}{' '}
                  {draft.appearCondition.value} 時現身
                </span>
              )}
            </div>

            {draft.appearCondition && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-5">
                  <span>變量名稱</span>
                  <input
                    id="event-editor-appear-var"
                    type="text"
                    list={datalistId}
                    value={draft.appearCondition.variable}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        appearCondition: d.appearCondition
                          ? { ...d.appearCondition, variable: e.target.value }
                          : null,
                      }))
                    }
                    placeholder="例如：變量名稱001"
                    className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#a855f7]"
                  />
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-4">
                  <span>比較條件</span>
                  <select
                    id="event-editor-appear-op"
                    value={draft.appearCondition.operator}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        appearCondition: d.appearCondition
                          ? {
                              ...d.appearCondition,
                              operator: e.target.value as EventAppearCondition['operator'],
                            }
                          : null,
                      }))
                    }
                    className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#a855f7]"
                  >
                    {OPERATOR_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-3">
                  <span>變量數值</span>
                  <input
                    id="event-editor-appear-value"
                    type="number"
                    value={draft.appearCondition.value}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        appearCondition: d.appearCondition
                          ? { ...d.appearCondition, value: Number(e.target.value) || 0 }
                          : null,
                      }))
                    }
                    className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#a855f7]"
                  />
                </label>
              </div>
            )}
          </div>

          {/* 3. Dialogues, Choices & Variable Changes CRUD */}
          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#f2ca74]">
                對話腳本、選項與變量增減（共 {dialogues.length} 段）
              </div>
              <button
                id="btn-event-add-dialogue"
                type="button"
                onClick={handleAddDialogue}
                className="rpg-btn-gold flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-bold"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                新增對話
              </button>
            </div>

            {dialogues.length === 0 ? (
              <div className="rpg-inset rounded-lg p-4 text-center text-xs text-[#8d96a8]">
                目前尚無對話段落。點擊上方「新增對話」即可建立對話、選項與變量增減。
              </div>
            ) : (
              dialogues.map((entry, idx) => (
                <div
                  key={entry.id}
                  id={`event-dialogue-card-${idx}`}
                  className="rpg-panel flex flex-col gap-2.5 rounded-lg border border-[#323c52] p-3.5"
                >
                  {/* Dialogue Card Header */}
                  <div className="flex items-center justify-between gap-2 border-b border-[#252d3e] pb-2">
                    <span className="font-mono-num text-xs font-bold text-[#f2ca74]">
                      對話 #{idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMoveDialogue(idx, -1)}
                        className="rpg-btn rounded p-1 disabled:opacity-35"
                        title="上移"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === dialogues.length - 1}
                        onClick={() => handleMoveDialogue(idx, 1)}
                        className="rpg-btn rounded p-1 disabled:opacity-35"
                        title="下移"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        id={`btn-delete-dialogue-${idx}`}
                        type="button"
                        onClick={() => handleDeleteDialogue(idx)}
                        className="rpg-btn flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold text-[#f58484] hover:border-[#e05353]"
                      >
                        <Trash2 className="h-3 w-3" />
                        刪除對話
                      </button>
                    </div>
                  </div>

                  {/* Speaker & Text */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                    <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-4">
                      <span>說話者名稱（選填）</span>
                      <input
                        id={`event-dialogue-speaker-${idx}`}
                        type="text"
                        value={entry.speaker ?? ''}
                        onChange={(e) => handleUpdateDialogue(idx, { speaker: e.target.value })}
                        placeholder={isBlankEvent ? '事件訊息' : draft.name}
                        className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-8">
                      <span>對話內容</span>
                      <textarea
                        id={`event-dialogue-text-${idx}`}
                        rows={2}
                        value={entry.text}
                        onChange={(e) => handleUpdateDialogue(idx, { text: e.target.value })}
                        placeholder="輸入此段對話內容…"
                        className="rpg-inset rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                      />
                    </label>
                  </div>

                  {/* Dialogue-level Variable Changes */}
                  <div className="flex flex-col gap-1.5 rounded-md border border-[#253245] bg-[#101622] p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] font-semibold text-[#7dd3fc]">
                        <SlidersHorizontal className="h-3 w-3" />
                        本段對話觸發之變量增減（顯示此段時自動執行）
                      </span>
                      <button
                        id={`btn-add-dlg-varchange-${idx}`}
                        type="button"
                        onClick={() => handleAddDialogueVarChange(idx)}
                        className="rpg-btn flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[#7dd3fc]"
                      >
                        <Plus className="h-3 w-3" />
                        增減變量
                      </button>
                    </div>

                    {(entry.variableChanges ?? []).map((vc, vi) => (
                      <VariableChangeRow
                        key={vi}
                        idPrefix={`dlg-${idx}-vc-${vi}`}
                        vc={vc}
                        datalistId={datalistId}
                        onChange={(patch) => handleUpdateDialogueVarChange(idx, vi, patch)}
                        onDelete={() => handleDeleteDialogueVarChange(idx, vi)}
                      />
                    ))}
                  </div>

                  {/* Dialogue Choices (選項) */}
                  <div className="flex flex-col gap-2 rounded-md border border-[#2b3447] bg-[#111520] p-2.5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-[11px] font-semibold text-[#f5c77e]">
                        <GitBranch className="h-3 w-3" />
                        互動選項（玩家需點選其中一項）
                      </span>
                      <button
                        id={`btn-add-choice-${idx}`}
                        type="button"
                        onClick={() => handleAddChoice(idx)}
                        className="rpg-btn flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-[#f5c77e]"
                      >
                        <Plus className="h-3 w-3" />
                        新增選項
                      </button>
                    </div>

                    {(entry.choices ?? []).map((choice, ci) => (
                      <div
                        key={choice.id}
                        id={`event-choice-editor-${idx}-${ci}`}
                        className="flex flex-col gap-2 rounded-md border border-[#2a3346] bg-[#161c29] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-[11px] font-bold text-[#f2ca74]">
                            選項 {ci + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteChoice(idx, ci)}
                            className="rpg-btn flex items-center gap-1 rounded px-2 py-0.5 text-[10px] text-[#f58484]"
                          >
                            <Trash2 className="h-3 w-3" />
                            刪除選項
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-5">
                            <span>選項文字</span>
                            <input
                              id={`choice-label-${idx}-${ci}`}
                              type="text"
                              value={choice.label}
                              onChange={(e) =>
                                handleUpdateChoice(idx, ci, { label: e.target.value })
                              }
                              className="rpg-inset rounded px-2 py-1 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                            />
                          </label>

                          <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-4">
                            <span>選擇後回覆文字（選填）</span>
                            <input
                              id={`choice-response-${idx}-${ci}`}
                              type="text"
                              value={choice.responseText ?? ''}
                              onChange={(e) =>
                                handleUpdateChoice(idx, ci, { responseText: e.target.value })
                              }
                              placeholder="選填回覆對話"
                              className="rpg-inset rounded px-2 py-1 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                            />
                          </label>

                          <label className="flex flex-col gap-1 text-[11px] text-[#b8c0cf] sm:col-span-3">
                            <span>選擇後流向</span>
                            <select
                              id={`choice-flow-${idx}-${ci}`}
                              value={
                                choice.disappearOnEnd
                                  ? 'end_disappear'
                                  : choice.endDialogue
                                    ? 'end'
                                    : typeof choice.nextLineIndex === 'number'
                                      ? String(choice.nextLineIndex)
                                      : 'next'
                              }
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === 'end_disappear') {
                                  handleUpdateChoice(idx, ci, {
                                    endDialogue: true,
                                    disappearOnEnd: true,
                                    nextLineIndex: null,
                                  });
                                } else if (val === 'end') {
                                  handleUpdateChoice(idx, ci, {
                                    endDialogue: true,
                                    disappearOnEnd: false,
                                    nextLineIndex: null,
                                  });
                                } else if (val === 'next') {
                                  handleUpdateChoice(idx, ci, {
                                    endDialogue: false,
                                    disappearOnEnd: false,
                                    nextLineIndex: null,
                                  });
                                } else {
                                  handleUpdateChoice(idx, ci, {
                                    endDialogue: false,
                                    disappearOnEnd: false,
                                    nextLineIndex: Number(val),
                                  });
                                }
                              }}
                              className="rpg-inset rounded px-2 py-1 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                            >
                              <option value="next">繼續下一段</option>
                              <option value="end">直接結束對話</option>
                              <option value="end_disappear">對話結束並從地圖消失</option>
                              {dialogues.map((_, targetIdx) => (
                                <option key={targetIdx} value={String(targetIdx)}>
                                  跳至對話 #{targetIdx + 1}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        {/* Choice Variable Changes */}
                        <div className="flex flex-col gap-1.5 border-t border-[#242d3f] pt-1.5">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-semibold text-[#7dd3fc]">
                              選擇此選項時的變量增減
                            </span>
                            <button
                              id={`btn-add-choice-varchange-${idx}-${ci}`}
                              type="button"
                              onClick={() => handleAddChoiceVarChange(idx, ci)}
                              className="rpg-btn flex items-center gap-1 rounded px-2 py-0.5 text-[10px] text-[#7dd3fc]"
                            >
                              <Plus className="h-2.5 w-2.5" />
                              增減變量
                            </button>
                          </div>
                          {(choice.variableChanges ?? []).map((vc, vi) => (
                            <VariableChangeRow
                              key={vi}
                              idPrefix={`choice-${idx}-${ci}-vc-${vi}`}
                              vc={vc}
                              datalistId={datalistId}
                              onChange={(patch) =>
                                handleUpdateChoiceVarChange(idx, ci, vi, patch)
                              }
                              onDelete={() => handleDeleteChoiceVarChange(idx, ci, vi)}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#2b3447] pt-3">
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#f79494]">確定刪除此獨立事件並從地圖移除？</span>
              <button
                id="btn-confirm-delete-npc"
                type="button"
                onClick={handleDeleteEvent}
                className="rounded-md border border-[#e05353] bg-[#5c1818] px-3 py-1.5 text-xs font-bold text-[#ffd4d4] hover:bg-[#7a2020]"
              >
                確認刪除
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rpg-btn rounded-md px-2.5 py-1.5 text-xs"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              id="btn-delete-npc-event"
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="rpg-btn flex items-center gap-1.5 rounded-md border-[#e05353]/50 px-3 py-1.5 text-xs font-semibold text-[#f58484] hover:border-[#e05353]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              刪除此事件
            </button>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rpg-btn rounded-md px-3.5 py-2 text-xs"
            >
              取消
            </button>
            <button
              id="btn-save-npc-event"
              type="submit"
              className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-bold"
            >
              <Save className="h-3.5 w-3.5" />
              儲存事件
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function VariableChangeRow({
  idPrefix,
  vc,
  datalistId,
  onChange,
  onDelete,
}: {
  idPrefix: string;
  vc: VariableChange;
  datalistId: string;
  onChange: (patch: Partial<VariableChange>) => void;
  onDelete: () => void;
}) {
  return (
    <div className="grid grid-cols-12 items-center gap-1.5">
      <input
        id={`${idPrefix}-var`}
        type="text"
        list={datalistId}
        value={vc.variable}
        onChange={(e) => onChange({ variable: e.target.value })}
        placeholder="變量名稱"
        className="rpg-inset col-span-5 rounded px-2 py-1 text-[11px] text-[#ebe4d3] outline-none focus:border-[#38bdf8]"
      />
      <select
        id={`${idPrefix}-op`}
        value={vc.op === 'set' ? 'set' : vc.amount < 0 ? 'sub' : 'add'}
        onChange={(e) => {
          const mode = e.target.value;
          const absVal = Math.abs(vc.amount);
          if (mode === 'set') {
            onChange({ op: 'set', amount: vc.amount });
          } else if (mode === 'sub') {
            onChange({ op: 'add', amount: -absVal });
          } else {
            onChange({ op: 'add', amount: absVal });
          }
        }}
        className="rpg-inset col-span-3 rounded px-1.5 py-1 text-[11px] text-[#ebe4d3] outline-none focus:border-[#38bdf8]"
      >
        <option value="add">增加 (+)</option>
        <option value="sub">減少 (-)</option>
        <option value="set">設為 (=)</option>
      </select>
      <input
        id={`${idPrefix}-amount`}
        type="number"
        value={vc.op === 'set' ? vc.amount : Math.abs(vc.amount)}
        onChange={(e) => {
          const n = Number(e.target.value) || 0;
          if (vc.op === 'set') {
            onChange({ amount: n });
          } else {
            const isNeg = vc.amount < 0;
            onChange({ amount: isNeg ? -Math.abs(n) : Math.abs(n) });
          }
        }}
        className="rpg-inset font-mono-num col-span-3 rounded px-2 py-1 text-[11px] text-[#ebe4d3] outline-none focus:border-[#38bdf8]"
      />
      <button
        type="button"
        onClick={onDelete}
        className="rpg-btn col-span-1 flex items-center justify-center rounded p-1 text-[#f58484]"
        title="移除"
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}
