import { useRef, useState } from 'react';
import { Check, Copy, Download, RotateCcw, Upload, X } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';

export function JsonIOModal() {
  const isOpen = useTowerStore((s) => s.isJsonModalOpen);
  const setOpen = useTowerStore((s) => s.setJsonModalOpen);
  const project = useTowerStore((s) => s.project);
  const importProjectJson = useTowerStore((s) => s.importProjectJson);
  const resetToDefaultProject = useTowerStore((s) => s.resetToDefaultProject);

  const [tab, setTab] = useState<'export' | 'import'>('export');
  const [importText, setImportText] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; messages: string[] } | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const formattedJson = JSON.stringify(project, null, 2);

  const handleDownload = () => {
    const blob = new Blob([formattedJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `magic-tower-project-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  const handleImportSubmit = () => {
    const res = importProjectJson(importText);
    if (res.ok) {
      setFeedback({ ok: true, messages: ['成功匯入專案 JSON！已更新所有樓層、怪物與道具設定。'] });
    } else {
      setFeedback({ ok: false, messages: res.errors });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setImportText(content);
      const res = importProjectJson(content);
      setFeedback(
        res.ok
          ? { ok: true, messages: [`已從 ${file.name} 匯入專案！`] }
          : { ok: false, messages: res.errors },
      );
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        id="json-io-modal"
        className="rpg-panel-brass flex w-full max-w-2xl flex-col rounded-lg p-5"
      >
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <div>
            <h3 className="text-base font-bold text-[#f2ca74]">專案資料 JSON 匯入 / 匯出</h3>
            <p className="mt-0.5 text-xs text-[#98a1b2]">
              完整打包 config、monsters、items 與所有 floors 為單一 `.json` 檔案
            </p>
          </div>
          <button
            id="btn-close-json-modal"
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Sub-tabs */}
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[#2b3446] bg-[#10141c] p-1">
            <button
              id="json-tab-export"
              type="button"
              onClick={() => {
                setTab('export');
                setFeedback(null);
              }}
              className={`rounded px-3 py-1 text-xs font-semibold ${
                tab === 'export' ? 'bg-[#b88a34] text-[#12100b]' : 'text-[#b5bece]'
              }`}
            >
              匯出 JSON
            </button>
            <button
              id="json-tab-import"
              type="button"
              onClick={() => {
                setTab('import');
                setFeedback(null);
              }}
              className={`rounded px-3 py-1 text-xs font-semibold ${
                tab === 'import' ? 'bg-[#b88a34] text-[#12100b]' : 'text-[#b5bece]'
              }`}
            >
              匯入還原
            </button>
          </div>

          <button
            id="btn-reset-default-tower"
            type="button"
            onClick={() => {
              resetToDefaultProject();
              setFeedback({ ok: true, messages: ['已還原為內建 20 層魔塔關卡。'] });
            }}
            className="rpg-btn flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-[#f59a7a]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            還原內建 20 層魔塔
          </button>
        </div>

        {tab === 'export' ? (
          <div className="mt-3 flex flex-col gap-3">
            <textarea
              id="json-export-textarea"
              readOnly
              value={formattedJson}
              rows={12}
              className="rpg-inset font-mono-num w-full rounded-md p-3 text-[11px] leading-relaxed text-[#cfd7e6] outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                id="btn-copy-json"
                type="button"
                onClick={handleCopy}
                className="rpg-btn flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#7fe3ab]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? '已複製' : '複製 JSON'}
              </button>
              <button
                id="btn-download-json"
                type="button"
                onClick={handleDownload}
                className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-4 py-2 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                下載 .json 檔案
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rpg-btn flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold"
              >
                <Upload className="h-3.5 w-3.5 text-[#d8a94b]" />
                選擇 .json 檔案匯入
              </button>
              <span className="text-xs text-[#8d96a8]">或直接於下方貼上完整 JSON 文字</span>
            </div>

            <textarea
              id="json-import-textarea"
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder='貼上匯出的魔塔專案 JSON（含 config, monsters, items, floors）...'
              rows={10}
              className="rpg-inset font-mono-num w-full rounded-md p-3 text-[11px] leading-relaxed text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
            />

            <div className="flex justify-end gap-2">
              <button
                id="btn-submit-import-json"
                type="button"
                disabled={!importText.trim()}
                onClick={handleImportSubmit}
                className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-4 py-2 text-xs disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" />
                驗證並匯入專案
              </button>
            </div>
          </div>
        )}

        {feedback && (
          <div
            id="json-io-feedback"
            className={`mt-3 rounded-md border px-3 py-2 text-xs ${
              feedback.ok
                ? 'border-[#44b878]/50 bg-[#44b878]/10 text-[#7fe3ab]'
                : 'border-[#e05353]/50 bg-[#e05353]/10 text-[#f58484]'
            }`}
          >
            {feedback.messages.map((m, i) => (
              <div key={i}>{m}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
