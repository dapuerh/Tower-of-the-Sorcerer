import { Check, Clock } from 'lucide-react';

interface SyncStatusBadgeProps {
  id?: string;
  saved: boolean;
  savedLabel: string;
  unsavedLabel: string;
  count?: number;
  title?: string;
}

/**
 * 精簡狀態標籤：用於顯示 [已保存]/[未保存]（Localhost）與 [已上傳]/[未上傳]（GitHub）。
 */
export function SyncStatusBadge({
  id,
  saved,
  savedLabel,
  unsavedLabel,
  count,
  title,
}: SyncStatusBadgeProps) {
  const showCount = !saved && typeof count === 'number' && count > 0;
  return (
    <span
      id={id}
      data-saved={saved ? 'true' : 'false'}
      title={title}
      className={`inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold leading-none ${
        saved
          ? 'border border-[#44b878]/60 bg-[#133322] text-[#7fe3ab]'
          : 'border border-[#f59e0b]/70 bg-[#3a250b] text-[#fcd34d]'
      }`}
    >
      {saved ? <Check className="h-2.5 w-2.5" /> : <Clock className="h-2.5 w-2.5" />}
      <span>{saved ? savedLabel : unsavedLabel}</span>
      {showCount && <span>({count})</span>}
    </span>
  );
}
