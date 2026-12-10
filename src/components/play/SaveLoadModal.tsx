import { useState } from 'react';
import { Download, RotateCcw, Save, Shuffle, Trash2, X } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { RestartConfirmModal } from './RestartConfirmModal';

const SLOT_IDS = [1, 2, 3, 4];

type PendingAction =
  | { kind: 'save'; slotId: number }
  | { kind: 'load'; slotId: number };

export function SaveLoadModal() {
  const isOpen = useTowerStore((s) => s.isSaveLoadOpen);
  const mode = useTowerStore((s) => s.saveLoadMode);
  const playScreen = useTowerStore((s) => s.playScreen);
  const setOpen = useTowerStore((s) => s.setSaveLoadOpen);
  const saveSlots = useTowerStore((s) => s.saveSlots);
  const saveToSlot = useTowerStore((s) => s.saveToSlot);
  const loadFromSlot = useTowerStore((s) => s.loadFromSlot);
  const deleteSlot = useTowerStore((s) => s.deleteSlot);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [restartModalOpen, setRestartModalOpen] = useState(false);

  if (!isOpen) return null;

  const isFromTitle = playScreen !== 'playing';
  const effectiveMode = isFromTitle ? 'load' : mode;

  const handleClose = () => {
    setPendingAction(null);
    setRestartModalOpen(false);
    setOpen(false);
  };

  const confirmDialogConfig = (() => {
    if (!pendingAction) return null;
    if (pendingAction.kind === 'save') {
      const existing = saveSlots[pendingAction.slotId];
      return {
        title: '確認存檔',
        message: `確定要將目前遊戲進度儲存至「槽位 ${pendingAction.slotId}」嗎？`,
        detail: existing
          ? `注意：槽位 ${pendingAction.slotId} 已有存檔（${existing.floorNumber}F · ${existing.floorName}），確認後將會覆寫原有記錄。`
          : '將會保存目前所有樓層地形、角色屬性與本局隨機生成碼。',
        confirmLabel: '確認存檔',
        tone: existing ? ('danger' as const) : ('gold' as const),
      };
    }
    const target = saveSlots[pendingAction.slotId];
    return {
      title: '確認讀檔',
      message: target
        ? `確定要讀取「槽位 ${pendingAction.slotId}」（${target.floorNumber}F · ${target.floorName}）的存檔嗎？`
        : `確定要讀取「槽位 ${pendingAction.slotId}」的存檔嗎？`,
      detail: isFromTitle
        ? '確認後將還原該存檔的樓層地形、角色狀態與隨機生成碼並進入遊戲。'
        : '目前尚未存檔的本局遊戲進度將會遺失。',
      confirmLabel: '確認讀檔',
      tone: isFromTitle ? ('gold' as const) : ('danger' as const),
    };
  })();

  const executePendingAction = () => {
    if (!pendingAction) return;
    if (pendingAction.kind === 'save') {
      saveToSlot(pendingAction.slotId);
    } else if (pendingAction.kind === 'load') {
      loadFromSlot(pendingAction.slotId);
    }
    setPendingAction(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        id="saveload-modal"
        className="rpg-panel-brass w-full max-w-xl rounded-lg p-5"
      >
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#f2ca74]">
              {effectiveMode === 'save' ? '儲存進度（存檔）' : '讀取存檔記錄'}
            </h3>
            <p className="mt-0.5 text-xs text-[#98a1b2]">
              提供 4 個獨立進度槽位，顯示過往遊戲記錄與對應之隨機生成碼
            </p>
          </div>
          <button
            id="btn-close-saveload"
            type="button"
            onClick={handleClose}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Switcher (only shown when already inside gameplay) */}
        {!isFromTitle && (
          <div className="mt-3 flex items-center gap-1 rounded-md border border-[#2b3446] bg-[#10141c] p-1">
            <button
              type="button"
              onClick={() => setOpen(true, 'save')}
              className={`flex-1 rounded py-1 text-xs font-semibold ${
                effectiveMode === 'save' ? 'bg-[#b88a34] text-[#12100b]' : 'text-[#b5bece]'
              }`}
            >
              存檔模式
            </button>
            <button
              type="button"
              onClick={() => setOpen(true, 'load')}
              className={`flex-1 rounded py-1 text-xs font-semibold ${
                effectiveMode === 'load' ? 'bg-[#b88a34] text-[#12100b]' : 'text-[#b5bece]'
              }`}
            >
              讀檔模式
            </button>
          </div>
        )}

        <div className="mt-3.5 flex flex-col gap-2.5">
          {SLOT_IDS.map((slotId) => {
            const slot = saveSlots[slotId];
            const seedCode = slot ? (slot.runSeed ?? slot.runtime?.runSeed ?? null) : null;
            const slotDifficulty = slot ? (slot.difficulty ?? slot.runtime?.difficulty ?? 'normal') : 'normal';

            return (
              <div
                key={slotId}
                id={`save-slot-${slotId}`}
                className="rpg-inset flex flex-wrap items-center justify-between gap-3 rounded-md p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#252d3d] px-2 py-0.5 font-mono-num text-[11px] font-bold text-[#f2ca74]">
                      槽位 {slotId}
                    </span>
                    {slot && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          slotDifficulty === 'easy'
                            ? 'bg-[#3da8ff]/20 text-[#86caff]'
                            : slotDifficulty === 'hard'
                              ? 'bg-[#e05353]/20 text-[#f79494]'
                              : 'bg-[#44b878]/20 text-[#7fe3ab]'
                        }`}
                      >
                        {slotDifficulty === 'easy'
                          ? '簡單'
                          : slotDifficulty === 'hard'
                            ? '困難'
                            : '一般'}
                      </span>
                    )}
                    {slot ? (
                      <span className="text-sm font-semibold text-[#ebe4d3]">
                        {slot.floorNumber}F · {slot.floorName}
                      </span>
                    ) : (
                      <span className="text-xs text-[#6f788a]">尚無存檔資料</span>
                    )}
                  </div>

                  {slot && (
                    <>
                      {/* Random Seed Code Badge */}
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <span
                          id={`save-slot-seed-${slotId}`}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                            seedCode
                              ? 'border-[#3e5880] bg-[#142033] text-[#9ec4f0]'
                              : 'border-[#3b4252] bg-[#171c26] text-[#98a1b2]'
                          }`}
                        >
                          <Shuffle className="h-3 w-3 shrink-0" />
                          {seedCode ? (
                            <>
                              <span>隨機生成碼：</span>
                              <span className="text-[#f2ca74]">{seedCode}</span>
                            </>
                          ) : (
                            <span>隨機生成碼：未隨機生成（固定模式）</span>
                          )}
                        </span>
                        <span className="font-mono-num text-[11px] text-[#6f788a]">
                          {new Date(slot.savedAt).toLocaleString('zh-Hant', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono-num text-[11px] text-[#98a1b2]">
                        <span className="text-[#f58484]">HP {slot.heroSummary.hp}</span>
                        <span className="text-[#f4b97f]">ATK {slot.heroSummary.atk}</span>
                        <span className="text-[#8fc2f7]">DEF {slot.heroSummary.def}</span>
                        <span className="text-[#f5d56e]">G {slot.heroSummary.gold}</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {!isFromTitle && (
                    <button
                      id={`btn-save-slot-${slotId}`}
                      type="button"
                      onClick={() => setPendingAction({ kind: 'save', slotId })}
                      className={`${
                        effectiveMode === 'save' ? 'rpg-btn-gold' : 'rpg-btn'
                      } flex items-center gap-1 rounded px-2.5 py-1.5 text-xs`}
                    >
                      <Save className="h-3.5 w-3.5" />
                      儲存
                    </button>
                  )}
                  <button
                    id={`btn-load-slot-${slotId}`}
                    type="button"
                    disabled={!slot}
                    onClick={() => setPendingAction({ kind: 'load', slotId })}
                    className={`${
                      effectiveMode === 'load' && slot ? 'rpg-btn-gold' : 'rpg-btn'
                    } flex items-center gap-1 rounded px-2.5 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-40`}
                  >
                    <Download className="h-3.5 w-3.5" />
                    讀取
                  </button>
                  <button
                    type="button"
                    disabled={!slot}
                    onClick={() => deleteSlot(slotId)}
                    className="rpg-btn rounded p-1.5 text-[#f58484] disabled:cursor-not-allowed disabled:opacity-35"
                    title="刪除存檔"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-[#2c3445] pt-3">
          {!isFromTitle ? (
            <button
              id="btn-saveload-restart"
              type="button"
              onClick={() => setRestartModalOpen(true)}
              className="rpg-btn flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-[#f59a7a]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重新開始本局
            </button>
          ) : (
            <span className="text-[11px] text-[#7d879b]">
              選擇任一存檔即可還原樓層地形、角色狀態與該局隨機生成碼
            </span>
          )}

          <button
            type="button"
            onClick={handleClose}
            className="rpg-btn rounded-md px-4 py-1.5 text-xs font-semibold"
          >
            關閉
          </button>
        </div>
      </div>

      {confirmDialogConfig && (
        <ConfirmDialog
          open={Boolean(pendingAction)}
          title={confirmDialogConfig.title}
          message={confirmDialogConfig.message}
          detail={confirmDialogConfig.detail}
          confirmLabel={confirmDialogConfig.confirmLabel}
          tone={confirmDialogConfig.tone}
          onCancel={() => setPendingAction(null)}
          onConfirm={executePendingAction}
        />
      )}

      <RestartConfirmModal
        open={restartModalOpen}
        onClose={() => setRestartModalOpen(false)}
        onAfterRestart={() => setOpen(false)}
      />
    </div>
  );
}
