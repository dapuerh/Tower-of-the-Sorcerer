import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, FolderUp, Image as ImageIcon, RotateCcw, Upload, X } from 'lucide-react';
import {
  ASSET_CATALOG,
  AssetManager,
  type AssetCategory,
  type AssetEntryMeta,
} from '../../graphics/assetManager';
import { detectTwoFrameSpriteSheet, isAnimatedSpriteKey } from '../../graphics/spriteAnimation';
import { useTowerStore } from '../../store/useTowerStore';
import { SpritePreview } from './SpritePreview';

const CATEGORY_TABS: { id: 'all' | AssetCategory; label: string; folderHint?: string }[] = [
  { id: 'all', label: '全部素材' },
  { id: 'hero', label: '勇者', folderHint: 'hero/' },
  { id: 'tiles', label: '地形與門', folderHint: 'tiles/' },
  { id: 'items', label: '道具與鑰匙', folderHint: 'items/' },
  { id: 'monsters', label: '怪物', folderHint: 'monsters/' },
];

export function AssetManagerModal() {
  const isOpen = useTowerStore((s) => s.isAssetModalOpen);
  const setOpen = useTowerStore((s) => s.setAssetModalOpen);

  const [category, setCategory] = useState<'all' | AssetCategory>('all');
  const [isDragging, setIsDragging] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusLog, setStatusLog] = useState<{
    tone: 'success' | 'warning' | 'info';
    lines: string[];
  } | null>(null);
  const [, setVersion] = useState(0);

  const batchInputRef = useRef<HTMLInputElement | null>(null);
  const singleInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSingleKeyRef = useRef<string | null>(null);

  useEffect(() => {
    return AssetManager.subscribe(() => setVersion((v) => v + 1));
  }, []);

  if (!isOpen) return null;

  const stats = AssetManager.getStats();
  const filteredCatalog =
    category === 'all'
      ? ASSET_CATALOG
      : ASSET_CATALOG.filter((item) => item.category === category);

  const handleBatchFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/') || /\.png$/i.test(f.name));
    if (files.length === 0) {
      setStatusLog({ tone: 'warning', lines: ['未偵測到圖片檔案，請選擇 PNG / JPG / WEBP 圖片。'] });
      return;
    }

    setBusyKey('__batch__');
    const matched: string[] = [];
    const unmatched: string[] = [];
    const failed: string[] = [];

    for (const file of files) {
      const key = AssetManager.matchKeyByFilename(file.name);
      if (!key) {
        unmatched.push(file.name);
        continue;
      }
      const res = await AssetManager.uploadAsset(key, file);
      if (res.ok) {
        matched.push(`${file.name} → ${key}`);
      } else {
        failed.push(`${file.name}（${res.message}）`);
      }
    }

    setBusyKey(null);
    const lines: string[] = [];
    if (matched.length > 0) {
      lines.push(`成功匯入 ${matched.length} 張：${matched.join('、')}`);
    }
    if (unmatched.length > 0) {
      lines.push(
        `以下檔名未自動配對，請點選下方對應格位的「上傳替換」指定：${unmatched.join('、')}`,
      );
    }
    if (failed.length > 0) {
      lines.push(`匯入失敗：${failed.join('、')}`);
    }

    setStatusLog({
      tone: failed.length > 0 || (matched.length === 0 && unmatched.length > 0) ? 'warning' : 'success',
      lines,
    });
  };

  const triggerSingleUpload = (key: string) => {
    pendingSingleKeyRef.current = key;
    if (singleInputRef.current) {
      singleInputRef.current.value = '';
      singleInputRef.current.click();
    }
  };

  const handleSingleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const key = pendingSingleKeyRef.current;
    if (!file || !key) return;

    setBusyKey(key);
    const res = await AssetManager.uploadAsset(key, file);
    setBusyKey(null);
    setStatusLog({
      tone: res.ok ? 'success' : 'warning',
      lines: [res.message],
    });
  };

  const handleRemove = async (entry: AssetEntryMeta) => {
    setBusyKey(entry.key);
    await AssetManager.removeAsset(entry.key);
    setBusyKey(null);
    setStatusLog({
      tone: 'info',
      lines: [`已移除 ${entry.path}，自動退回內建像素繪製。`],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div
        id="asset-manager-modal"
        className="rpg-panel-brass flex max-h-[90vh] w-full max-w-4xl flex-col rounded-lg p-5"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#7c6438] bg-[#1a202c]">
              <ImageIcon className="h-4 w-4 text-[#f2ca74]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#f2ca74]">
                外部圖片素材管理（已套用 {stats.loadedCount} / {stats.totalCount}）
              </h3>
              <p className="text-xs text-[#98a1b2]">
                上傳的 PNG 會直接存進專案 <code className="text-[#d8a94b]">assets/images/</code> 並即時更新畫面；未上傳則自動顯示內建像素圖
              </p>
            </div>
          </div>
          <button
            id="btn-close-asset-modal"
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Hidden file inputs */}
        <input
          ref={batchInputRef}
          id="asset-batch-file-input"
          type="file"
          accept="image/png,image/webp,image/jpeg,image/gif"
          multiple
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleBatchFiles(e.target.files);
              e.target.value = '';
            }
          }}
          className="hidden"
        />
        <input
          ref={singleInputRef}
          id="asset-single-file-input"
          type="file"
          accept="image/png,image/webp,image/jpeg,image/gif"
          onChange={handleSingleFileSelected}
          className="hidden"
        />

        {/* Drag & Drop Batch Zone */}
        <div
          id="asset-dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files?.length) {
              void handleBatchFiles(e.dataTransfer.files);
            }
          }}
          className={`mt-4 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-4 text-center transition-colors ${
            isDragging
              ? 'border-[#f2ca74] bg-[#d8a94b]/15'
              : 'border-[#39455c] bg-[#11151f] hover:border-[#5b6c8c]'
          }`}
        >
          <FolderUp className="h-6 w-6 text-[#d8a94b]" />
          <div className="text-xs text-[#d6deeb]">
            將多張 PNG 直接拖曳到這裡（依檔名如 <code className="text-[#f2ca74]">hero.png</code>、
            <code className="text-[#f2ca74]">wall.png</code>、
            <code className="text-[#f2ca74]">slime_green.png</code> 自動歸類）
          </div>
          <div className="text-[11px] text-[#98a1b2]">
            怪物與 NPC 支援雙格動態圖：上傳 <code className="text-[#7fe3ab]">64×32px</code>（左右兩格 32×32）或{' '}
            <code className="text-[#7fe3ab]">32×64px</code>（上下兩格 32×32），將自動切分並以 30 幀來回播放；單格 32×32px 亦完全相容
          </div>
          <button
            id="btn-batch-upload-assets"
            type="button"
            disabled={busyKey !== null}
            onClick={() => batchInputRef.current?.click()}
            className="rpg-btn-gold mt-0.5 flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {busyKey === '__batch__' ? '匯入中…' : '批次選擇多張 PNG'}
          </button>
        </div>

        {/* Status Log */}
        {statusLog && (
          <div
            id="asset-upload-feedback"
            className={`mt-3 rounded-md border px-3 py-2 text-xs ${
              statusLog.tone === 'success'
                ? 'border-[#44b878]/50 bg-[#44b878]/10 text-[#7fe3ab]'
                : statusLog.tone === 'warning'
                  ? 'border-[#e29b38]/50 bg-[#e29b38]/10 text-[#f5c77e]'
                  : 'border-[#3c4963] bg-[#161c28] text-[#c7d0df]'
            }`}
          >
            {statusLog.lines.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        )}

        {/* Category Tabs */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {CATEGORY_TABS.map((tab) => {
            const active = category === tab.id;
            return (
              <button
                key={tab.id}
                id={`asset-cat-${tab.id}`}
                type="button"
                onClick={() => setCategory(tab.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active ? 'bg-[#b88a34] text-[#12100b]' : 'rpg-btn text-[#c8d0de]'
                }`}
              >
                {tab.label}
                {tab.folderHint && (
                  <span className="ml-1 font-mono-num text-[10px] opacity-75">
                    ({tab.folderHint})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Asset Cards Grid */}
        <div className="mt-3 grid flex-1 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCatalog.map((entry) => {
            const isCustom = AssetManager.hasDirectImage(entry.key);
            const customImg = isCustom ? AssetManager.getImage(entry.key) : null;
            const twoFrameLayout = detectTwoFrameSpriteSheet(customImg);
            const supportsAnim = isAnimatedSpriteKey(entry.previewSpriteKey);
            const isBusy = busyKey === entry.key;

            return (
              <div
                key={entry.key}
                data-asset-card={entry.key}
                className={`rpg-inset flex items-center gap-3 rounded-md p-2.5 transition-colors ${
                  isCustom ? 'border-[#44b878]/50' : ''
                }`}
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-[#2c3445] bg-[#161b26]">
                  <SpritePreview
                    spriteKey={entry.previewSpriteKey}
                    assetKey={isCustom ? entry.key : undefined}
                    tintColor={entry.previewColor}
                    size={36}
                    alt={entry.label}
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-bold text-[#ebe4d3]">{entry.label}</span>
                    {isCustom ? (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#44b878]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#7fe3ab]">
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        {twoFrameLayout ? '2格動畫' : 'PNG'}
                      </span>
                    ) : (
                      <span className="shrink-0 rounded bg-[#232a38] px-1.5 py-0.5 text-[10px] text-[#8d96a8]">
                        {supportsAnim ? '內建動畫' : '內建'}
                      </span>
                    )}
                  </div>

                  <div
                    className="font-mono-num mt-0.5 truncate text-[10px] text-[#7c8699]"
                    title={entry.path}
                  >
                    {entry.path.replace('assets/images/', '')}
                  </div>

                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      id={`btn-upload-asset-${entry.key}`}
                      type="button"
                      disabled={isBusy}
                      onClick={() => triggerSingleUpload(entry.key)}
                      className="rpg-btn flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-semibold"
                    >
                      <Upload className="h-3 w-3 text-[#d8a94b]" />
                      {isBusy ? '處理中' : isCustom ? '更換' : '上傳'}
                    </button>
                    {isCustom && (
                      <button
                        id={`btn-remove-asset-${entry.key}`}
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRemove(entry)}
                        className="rpg-btn flex items-center justify-center rounded px-2 py-1 text-[11px] text-[#f58484]"
                        title="刪除此 PNG 並還原內建像素圖"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
