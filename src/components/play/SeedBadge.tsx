import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { GameDifficulty } from '../../types/schema';

interface SeedBadgeProps {
  runSeed: string;
  difficulty?: GameDifficulty;
  compact?: boolean;
}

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

export function SeedBadge({ runSeed, difficulty = 'normal', compact = false }: SeedBadgeProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(runSeed);
    if (ok) {
      setCopied(true);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const diffMeta =
    difficulty === 'easy'
      ? { label: '簡單', cls: 'bg-[#3da8ff]/20 text-[#86caff]' }
      : difficulty === 'hard'
        ? { label: '困難', cls: 'bg-[#e05353]/20 text-[#f79494]' }
        : { label: '一般', cls: 'bg-[#44b878]/20 text-[#7fe3ab]' };

  return (
    <div
      id="hud-random-seed"
      className={`flex shrink-0 items-center justify-between gap-1.5 rounded border border-[#3a4a63] bg-[#141b26] ${
        compact ? 'px-1.5 py-0.5 text-[10px] sm:text-[11px]' : 'px-2.5 py-1 text-[11px]'
      }`}
    >
      <div className="flex min-w-0 items-center gap-1">
        <span
          id="hud-difficulty-badge"
          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${diffMeta.cls}`}
        >
          {diffMeta.label}
        </span>
        <span className={`shrink-0 text-[#9ec4f0] ${compact ? 'hidden sm:inline' : ''}`}>
          生成碼
        </span>
        <span
          id="hud-random-seed-value"
          className="font-mono-num truncate font-bold text-[#f2ca74]"
        >
          {runSeed}
        </span>
      </div>
      <button
        id="btn-copy-seed"
        type="button"
        onClick={handleCopy}
        title="複製隨機生成碼"
        className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
          copied
            ? 'border-[#44b878]/70 bg-[#193323] text-[#7fe3ab]'
            : 'border-[#3e506e] bg-[#1b2434] text-[#c7d6ee] hover:border-[#d8a94b] hover:text-[#f2ca74]'
        }`}
      >
        {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
        <span>{copied ? '已複製' : '複製'}</span>
      </button>
    </div>
  );
}
