import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'gold' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  detail,
  confirmLabel = '確認',
  cancelLabel = '取消',
  tone = 'gold',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onCancel}
    >
      <div
        id="confirm-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="rpg-panel-brass w-full max-w-sm rounded-lg p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#343d50] pb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle
              className={`h-5 w-5 shrink-0 ${
                tone === 'danger' ? 'text-[#f58484]' : 'text-[#f2ca74]'
              }`}
            />
            <h3
              id="confirm-dialog-title"
              className={`text-base font-bold ${
                tone === 'danger' ? 'text-[#f79494]' : 'text-[#f2ca74]'
              }`}
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
            aria-label="關閉確認視窗"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3.5 space-y-1.5">
          <p id="confirm-dialog-message" className="text-sm leading-relaxed text-[#ebe4d3]">
            {message}
          </p>
          {detail && <p className="text-xs leading-relaxed text-[#98a1b2]">{detail}</p>}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-[#2c3445] pt-3.5">
          <button
            id="btn-confirm-cancel"
            type="button"
            onClick={onCancel}
            className="rpg-btn rounded-md px-3.5 py-1.5 text-xs font-semibold"
          >
            {cancelLabel}
          </button>
          <button
            id="btn-confirm-ok"
            type="button"
            onClick={onConfirm}
            className={
              tone === 'danger'
                ? 'rounded-md border border-[#e05353]/75 bg-[#8f2424] px-3.5 py-1.5 text-xs font-bold text-[#ffecec] shadow-sm transition-colors hover:bg-[#a82c2c]'
                : 'rpg-btn-gold rounded-md px-3.5 py-1.5 text-xs font-bold'
            }
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
