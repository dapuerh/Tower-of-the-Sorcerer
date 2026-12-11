import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  KeyRound,
  Link2,
  RotateCcw,
  Save,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { buildShareSaveUrl, computeProjectBalanceHash } from '../../engine/saveCode';
import { useTowerStore } from '../../store/useTowerStore';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { RestartConfirmModal } from './RestartConfirmModal';

const SLOT_IDS = [1, 2, 3, 4];

type PendingAction =
  | { kind: 'save'; slotId: number }
  | { kind: 'load'; slotId: number }
  | { kind: 'delete'; slotId: number };

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.dataset.allowCopy = 'true';
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function SaveLoadModal() {
  const project = useTowerStore((s) => s.project);
  const isOpen = useTowerStore((s) => s.isSaveLoadOpen);
  const mode = useTowerStore((s) => s.saveLoadMode);
  const playScreen = useTowerStore((s) => s.playScreen);
  const setOpen = useTowerStore((s) => s.setSaveLoadOpen);
  const saveSlots = useTowerStore((s) => s.saveSlots);
  const saveToSlot = useTowerStore((s) => s.saveToSlot);
  const ensureSlotSaveCode = useTowerStore((s) => s.ensureSlotSaveCode);
  const loadFromSlot = useTowerStore((s) => s.loadFromSlot);
  const loadFromShareCode = useTowerStore((s) => s.loadFromShareCode);
  const deleteSlot = useTowerStore((s) => s.deleteSlot);
  const shareCodeAlert = useTowerStore((s) => s.shareCodeAlert);
  const dismissShareCodeAlert = useTowerStore((s) => s.dismissShareCodeAlert);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [restartModalOpen, setRestartModalOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [shareCodeInput, setShareCodeInput] = useState('');
  const [shareCodeError, setShareCodeError] = useState<string | null>(null);
  const [isLoadingShareCode, setIsLoadingShareCode] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const currentBalanceHash = useMemo(() => computeProjectBalanceHash(project), [project]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const markCopied = (key: string) => {
    setCopiedKey(key);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleCopySlotSaveCode = async (slotId: number) => {
    const code = await ensureSlotSaveCode(slotId);
    if (!code) return;
    const ok = await copyTextToClipboard(code);
    if (ok) markCopied(`code-${slotId}`);
  };

  const handleCopySlotShareUrl = async (slotId: number) => {
    const code = await ensureSlotSaveCode(slotId);
    if (!code) return;
    const url = buildShareSaveUrl(code);
    const ok = await copyTextToClipboard(url);
    if (ok) markCopied(`url-${slotId}`);
  };

  const handleShareCodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = shareCodeInput.trim();
    if (!trimmed) {
      setShareCodeError('請貼上存檔碼或分享網址。');
      return;
    }
    setShareCodeError(null);
    setIsLoadingShareCode(true);
    try {
      const res = await loadFromShareCode(trimmed);
      if (res.ok) {
        setShareCodeInput('');
      } else if (res.reason === 'invalid') {
        setShareCodeError(res.message);
      }
      // reason === 'expired' triggers the global shareCodeAlert popup ("此存檔碼已過期")
    } finally {
      setIsLoadingShareCode(false);
    }
  };

  const expiredAlertNode = shareCodeAlert && (
    <div
      id="share-code-expired-backdrop"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={dismissShareCodeAlert}
    >
      <div
        id="share-code-expired-modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="share-code-expired-title"
        className="rpg-panel-brass w-full max-w-sm rounded-lg border-[#a64242] p-5 text-left shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#a64242]/70 bg-[#361519] text-[#ff8a8a]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h4
              id="share-code-expired-title"
              className="text-base font-bold text-[#ff9494]"
            >
              {shareCodeAlert.title}
            </h4>
            {shareCodeAlert.message && shareCodeAlert.message !== shareCodeAlert.title && (
              <p
                id="share-code-expired-message"
                className="mt-1.5 text-sm font-semibold text-[#ebe4d3]"
              >
                {shareCodeAlert.message}
              </p>
            )}
            {shareCodeAlert.detail && (
              <p className="mt-2 text-xs leading-relaxed text-[#a8b2c4]">
                {shareCodeAlert.detail}
              </p>
            )}
          </div>
        </div>
        <div className="mt-4 flex justify-end border-t border-[#2c3445] pt-3">
          <button
            id="btn-dismiss-sharecode-alert"
            type="button"
            onClick={dismissShareCodeAlert}
            className="rpg-btn-gold rounded-md px-4 py-1.5 text-xs font-bold"
          >
            我知道了
          </button>
        </div>
      </div>
    </div>
  );

  if (!isOpen) {
    return expiredAlertNode;
  }

  const isFromTitle = playScreen !== 'playing';
  const effectiveMode = isFromTitle ? 'load' : mode;

  const handleClose = () => {
    setPendingAction(null);
    setRestartModalOpen(false);
    setShareCodeError(null);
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
          ? `注意：槽位 ${pendingAction.slotId} 已有存檔（${existing.floorNumber}/F），確認後將會覆寫原有記錄並產生新的可分享存檔碼。`
          : '將會保存目前所有樓層地形、角色屬性、本局隨機生成碼，並產生跨裝置可分享存檔碼。',
        confirmLabel: '確認存檔',
        tone: existing ? ('danger' as const) : ('gold' as const),
      };
    }
    if (pendingAction.kind === 'delete') {
      const target = saveSlots[pendingAction.slotId];
      return {
        title: '確認刪除存檔',
        message: target
          ? `確定要刪除「槽位 ${pendingAction.slotId}」（${target.floorNumber}/F）的存檔資料嗎？`
          : `確定要刪除「槽位 ${pendingAction.slotId}」的存檔資料嗎？`,
        detail: '刪除後將無法從本機槽位復原此筆存檔記錄。',
        confirmLabel: '確認刪除',
        tone: 'danger' as const,
      };
    }
    const target = saveSlots[pendingAction.slotId];
    return {
      title: '確認讀檔',
      message: target
        ? `確定要讀取「槽位 ${pendingAction.slotId}」（${target.floorNumber}/F）的存檔嗎？`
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
    } else if (pendingAction.kind === 'delete') {
      deleteSlot(pendingAction.slotId);
    }
    setPendingAction(null);
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
        <div
          id="saveload-modal"
          className="allow-copy rpg-panel-brass flex max-h-[90vh] w-full max-w-xl flex-col rounded-lg p-5"
        >
          <div className="flex shrink-0 items-center justify-between border-b border-[#343d50] pb-3">
            <div>
              <h3 className="text-base font-bold text-[#f2ca74]">
                {effectiveMode === 'save' ? '儲存進度（存檔）' : '讀取存檔記錄'}
              </h3>
              <p className="mt-0.5 text-xs text-[#98a1b2]">
                支援 4 個本機槽位，並提供免後端跨裝置「分享存檔碼 / 分享連結」（後台數值更新後舊碼自動失效）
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
            <div className="mt-3 flex shrink-0 items-center gap-1 rounded-md border border-[#2b3446] bg-[#10141c] p-1">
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

          {/* Scrollable Body */}
          <div className="mt-3.5 flex flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
            {/* Cross-device Shareable Save Code / URL Import Bar */}
            <form
              onSubmit={handleShareCodeSubmit}
              className="rounded-md border border-[#3a4a63] bg-[#111723] p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="input-share-savecode"
                  className="flex items-center gap-1.5 text-xs font-bold text-[#9ec4f0]"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#f2ca74]" />
                  <span>透過分享存檔碼或分享連結讀取</span>
                </label>
                <span className="text-[10px] text-[#7d879b]">跨裝置適用</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  id="input-share-savecode"
                  type="text"
                  value={shareCodeInput}
                  onChange={(e) => {
                    setShareCodeInput(e.target.value);
                    if (shareCodeError) setShareCodeError(null);
                  }}
                  autoComplete="off"
                  placeholder="貼上存檔碼（MT1-...）或分享網址（?save=...）"
                  className="rpg-inset min-w-0 flex-1 rounded px-2.5 py-1.5 font-mono-num text-xs text-[#f2ca74] outline-none placeholder:font-sans placeholder:text-[#5c6578] focus:border-[#d8a94b]"
                />
                <button
                  id="btn-load-share-savecode"
                  type="submit"
                  disabled={isLoadingShareCode}
                  className="rpg-btn-gold shrink-0 rounded px-3 py-1.5 text-xs font-bold disabled:opacity-50"
                >
                  {isLoadingShareCode ? '驗證中...' : '讀取存檔碼'}
                </button>
              </div>
              {shareCodeError && (
                <p id="share-savecode-error" className="mt-1.5 text-[11px] font-medium text-[#f79494]">
                  {shareCodeError}
                </p>
              )}
            </form>

            {/* 4 Save Slots */}
            <div className="flex flex-col gap-2.5">
              {SLOT_IDS.map((slotId) => {
                const slot = saveSlots[slotId];
                const seedCode = slot ? (slot.runSeed ?? slot.runtime?.runSeed ?? null) : null;
                const slotDifficulty = slot
                  ? (slot.difficulty ?? slot.runtime?.difficulty ?? 'normal')
                  : 'normal';
                const isSlotExpired = Boolean(
                  slot && slot.balanceHash && slot.balanceHash !== currentBalanceHash,
                );
                const codeCopied = copiedKey === `code-${slotId}`;
                const urlCopied = copiedKey === `url-${slotId}`;

                return (
                  <div
                    key={slotId}
                    id={`save-slot-${slotId}`}
                    className="rpg-inset flex flex-col gap-2 rounded-md p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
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
                            <span className="font-mono-num text-sm font-semibold text-[#ebe4d3]">
                              {slot.floorNumber}/F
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
                          id={`btn-delete-slot-${slotId}`}
                          type="button"
                          disabled={!slot}
                          onClick={() => setPendingAction({ kind: 'delete', slotId })}
                          className="rpg-btn rounded p-1.5 text-[#f58484] disabled:cursor-not-allowed disabled:opacity-35"
                          title="刪除存檔"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Shareable Save Code & Share URL Strip */}
                    {slot && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#242c3b] pt-2">
                        <div className="flex min-w-0 flex-1 items-center gap-1.5 text-[11px]">
                          <KeyRound className="h-3 w-3 shrink-0 text-[#d8a94b]" />
                          <span className="shrink-0 text-[#8e99ad]">存檔碼：</span>
                          {isSlotExpired ? (
                            <span
                              id={`save-slot-expired-${slotId}`}
                              className="inline-flex items-center gap-1 rounded border border-[#913939] bg-[#361519] px-1.5 py-0.5 text-[10px] font-bold text-[#ff9494]"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              此存檔碼已過期（後台數值已更新）
                            </span>
                          ) : (
                            <span
                              id={`save-slot-code-${slotId}`}
                              className="font-mono-num truncate text-[#e6c981]"
                              title={slot.saveCode ?? '點擊複製時自動產生'}
                            >
                              {slot.saveCode ?? '產生中...'}
                            </span>
                          )}
                        </div>

                        {!isSlotExpired && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              id={`btn-copy-savecode-${slotId}`}
                              type="button"
                              onClick={() => void handleCopySlotSaveCode(slotId)}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition-colors ${
                                codeCopied
                                  ? 'border-[#44b878]/70 bg-[#193323] text-[#7fe3ab]'
                                  : 'border-[#3e506e] bg-[#1a2333] text-[#d5e1f5] hover:border-[#d8a94b] hover:text-[#f2ca74]'
                              }`}
                            >
                              {codeCopied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                              <span>{codeCopied ? '已複製存檔碼' : '複製存檔碼'}</span>
                            </button>
                            <button
                              id={`btn-copy-saveurl-${slotId}`}
                              type="button"
                              onClick={() => void handleCopySlotShareUrl(slotId)}
                              className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] font-semibold transition-colors ${
                                urlCopied
                                  ? 'border-[#44b878]/70 bg-[#193323] text-[#7fe3ab]'
                                  : 'border-[#3e506e] bg-[#1a2333] text-[#9ec4f0] hover:border-[#6da2e8] hover:text-white'
                              }`}
                            >
                              {urlCopied ? <Check className="h-3 w-3" /> : <Link2 className="h-3 w-3" />}
                              <span>{urlCopied ? '已複製連結' : '複製分享連結'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex shrink-0 items-center justify-between border-t border-[#2c3445] pt-3">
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
                可讀取本機槽位，或貼上好友分享的存檔碼／分享連結跨裝置接關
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
      {expiredAlertNode}
    </>
  );
}
