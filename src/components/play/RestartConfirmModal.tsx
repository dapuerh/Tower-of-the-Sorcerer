import { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, Shuffle, X } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface RestartConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onAfterRestart?: () => void;
}

/**
 * 重新開始二次確認視窗：
 * - 第一層提供兩個選項：「重新開始(此生成碼)」與「重新開始(新生成碼)」。
 * - 點擊「重新開始(新生成碼)」會再跳出第二層二次確認對話框，防止誤洗生成碼。
 */
export function RestartConfirmModal({
  open,
  onClose,
  onAfterRestart,
}: RestartConfirmModalProps) {
  const runSeed = useTowerStore((s) => s.runtime.runSeed);
  const restartGameSameSeed = useTowerStore((s) => s.restartGameSameSeed);
  const restartGame = useTowerStore((s) => s.restartGame);

  const [confirmSameSeedOpen, setConfirmSameSeedOpen] = useState(false);
  const [confirmNewSeedOpen, setConfirmNewSeedOpen] = useState(false);

  const hasSubConfirm = confirmSameSeedOpen || confirmNewSeedOpen;

  useEffect(() => {
    if (!open) {
      setConfirmSameSeedOpen(false);
      setConfirmNewSeedOpen(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || hasSubConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, hasSubConfirm, onClose]);

  if (!open) return null;

  const handleConfirmSameSeedRestart = () => {
    restartGameSameSeed();
    setConfirmSameSeedOpen(false);
    setConfirmNewSeedOpen(false);
    onClose();
    onAfterRestart?.();
  };

  const handleConfirmNewSeedRestart = () => {
    restartGame();
    setConfirmSameSeedOpen(false);
    setConfirmNewSeedOpen(false);
    onClose();
    onAfterRestart?.();
  };

  return (
    <>
      {!hasSubConfirm && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={onClose}
        >
          <div
            id="restart-choice-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="restart-choice-title"
            className="rpg-panel-brass w-full max-w-sm rounded-lg p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#343d50] pb-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 shrink-0 text-[#f2ca74]" />
                <h3 id="restart-choice-title" className="text-base font-bold text-[#f2ca74]">
                  確認重新開始
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
                aria-label="關閉確認視窗"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3.5 space-y-2">
              <p className="text-sm leading-relaxed text-[#ebe4d3]">
                請選擇重新開始的方式（目前尚未存檔的進度將會遺失）：
              </p>
              {runSeed && (
                <div className="rpg-inset flex items-center justify-between rounded px-2.5 py-1.5 text-xs">
                  <span className="text-[#98a1b2]">目前生成碼</span>
                  <span className="font-mono-num font-bold text-[#f2ca74]">{runSeed}</span>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                id="btn-restart-same-seed"
                type="button"
                onClick={() => setConfirmSameSeedOpen(true)}
                className="rpg-btn-gold flex w-full items-center justify-center gap-2 rounded-md px-3.5 py-2.5 text-xs font-bold"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重新開始(此生成碼)
              </button>

              <button
                id="btn-restart-new-seed"
                type="button"
                onClick={() => setConfirmNewSeedOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-[#e05353]/65 bg-[#6b1d1d] px-3.5 py-2.5 text-xs font-bold text-[#ffecec] transition-colors hover:bg-[#852525]"
              >
                <Shuffle className="h-3.5 w-3.5" />
                重新開始(新生成碼)
              </button>

              <button
                id="btn-restart-cancel"
                type="button"
                onClick={onClose}
                className="rpg-btn mt-0.5 w-full rounded-md px-3.5 py-2 text-xs font-semibold"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmSameSeedOpen}
        title="再次確認：重新開始(此生成碼)"
        message={
          runSeed
            ? `確定要使用目前生成碼（${runSeed}）重新開始本局嗎？`
            : '確定要重新開始本局嗎？'
        }
        detail="目前本局尚未存檔的進度將會遺失，角色與所有樓層將重置至 0/F 起點。"
        confirmLabel="確認重新開始"
        tone="danger"
        onCancel={() => setConfirmSameSeedOpen(false)}
        onConfirm={handleConfirmSameSeedRestart}
      />

      <ConfirmDialog
        open={confirmNewSeedOpen}
        title="再次確認：重新開始(新生成碼)"
        message={
          runSeed
            ? `確定要放棄目前生成碼（${runSeed}）並重新生成全新的魔塔佈局嗎？`
            : '確定要重新生成全新的魔塔佈局嗎？'
        }
        detail="此操作將產生一組全新的隨機生成碼，目前本局尚未存檔的進度將會遺失。"
        confirmLabel="確認使用新生成碼"
        tone="danger"
        onCancel={() => setConfirmNewSeedOpen(false)}
        onConfirm={handleConfirmNewSeedRestart}
      />
    </>
  );
}
