import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  FolderUp,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ASSET_CATALOG,
  AssetManager,
  type AssetCategory,
  type AssetEntryMeta,
} from '../../graphics/assetManager';
import {
  clearSavedGithubToken,
  loadGithubSyncConfig,
  saveGithubSyncConfig,
  syncAssetsToGithub,
  type GithubSyncConfig,
} from '../../graphics/githubAssetSync';
import {
  detectFourDirHeroSheet,
  detectTwoFrameSpriteSheet,
  isAnimatedSpriteKey,
} from '../../graphics/spriteAnimation';
import { useTowerStore } from '../../store/useTowerStore';
import { ConfirmDialog } from './ConfirmDialog';
import { SpritePreview } from './SpritePreview';
import { SyncStatusBadge } from './SyncStatusBadge';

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
  const [isSyncingGithub, setIsSyncingGithub] = useState(false);
  const [isSavingLocalhost, setIsSavingLocalhost] = useState(false);
  const [showGithubSettings, setShowGithubSettings] = useState(false);
  const [confirmGithubSyncOpen, setConfirmGithubSyncOpen] = useState(false);
  const [githubCfg, setGithubCfg] = useState<GithubSyncConfig>(() => loadGithubSyncConfig());
  const [statusLog, setStatusLog] = useState<{
    tone: 'success' | 'warning' | 'info';
    lines: string[];
    commitUrl?: string;
    treeUrl?: string;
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
  const syncStatus = AssetManager.getSyncStatus();
  const pendingAssets = AssetManager.getPendingGithubUploads();
  const pendingCount = pendingAssets.length;
  const filteredCatalog =
    category === 'all'
      ? ASSET_CATALOG
      : ASSET_CATALOG.filter((item) => item.category === category);

  const targetTreeUrl = `https://github.com/${githubCfg.owner.trim() || 'dapuerh'}/${
    githubCfg.repo.trim() || 'Tower-of-the-Sorcerer'
  }/tree/${githubCfg.branch.trim() || 'main'}/assets/images`;

  const updateGithubCfg = (patch: Partial<GithubSyncConfig>) => {
    setGithubCfg((prev) => {
      const next = { ...prev, ...patch };
      saveGithubSyncConfig(next);
      return next;
    });
  };

  const handleClearToken = () => {
    clearSavedGithubToken();
    setGithubCfg((prev) => {
      const next = { ...prev, token: '', rememberToken: false };
      saveGithubSyncConfig(next);
      return next;
    });
    setStatusLog({ tone: 'info', lines: ['已清除瀏覽器中保存的 GitHub PAT 金鑰。'] });
  };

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
      lines.push(`已選取並套用 ${matched.length} 張：${matched.join('、')}`);
      lines.push('請點擊上方「確認上傳並保存至 GitHub」將已選圖片推送至倉庫。');
    }
    if (unmatched.length > 0) {
      lines.push(
        `以下檔名未自動配對，請點選下方對應格位的「上傳」指定：${unmatched.join('、')}`,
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
    const pendingDel = AssetManager.isPendingLocalhost(entry.key);
    setStatusLog({
      tone: 'info',
      lines: [
        pendingDel
          ? `已暫存移除 ${entry.path}（預覽已退回內建繪製）。請點擊「保存至 Localhost」以套用至磁碟。`
          : `已移除 ${entry.path}，自動退回內建像素繪製。`,
      ],
    });
  };

  const handleSaveLocalhost = async () => {
    setIsSavingLocalhost(true);
    const res = await AssetManager.savePendingToLocalhost();
    setIsSavingLocalhost(false);
    setStatusLog({
      tone: res.ok ? 'success' : 'warning',
      lines: [res.message],
    });
  };

  const handleClickConfirmGithub = () => {
    if (pendingCount === 0) {
      setStatusLog({
        tone: 'info',
        lines: ['目前沒有待上傳的已選圖片。請先上傳或拖曳欲替換的 PNG，再點擊此按鈕保存至 GitHub。'],
      });
      return;
    }
    if (!githubCfg.token.trim()) {
      setShowGithubSettings(true);
      setStatusLog({
        tone: 'warning',
        lines: ['請先在下方「GitHub 同步設定」輸入您的 GitHub PAT 金鑰（需具 Contents 寫入權限），再點擊確認上傳。'],
      });
      return;
    }
    setConfirmGithubSyncOpen(true);
  };

  const executeGithubSync = async () => {
    setConfirmGithubSyncOpen(false);
    const snapshot = AssetManager.getPendingGithubUploads();
    if (snapshot.length === 0) return;

    setIsSyncingGithub(true);
    let localLine: string | null = null;
    if (AssetManager.getSyncStatus().pendingLocalhostCount > 0) {
      setStatusLog({
        tone: 'info',
        lines: ['步驟 1/2：正在將待保存圖片寫入 Localhost（assets/images/）…'],
      });
      const localRes = await AssetManager.savePendingToLocalhost();
      localLine = localRes.ok
        ? `✓ ${localRes.message}`
        : `ℹ Localhost 未寫入（${localRes.message}），將繼續上傳至 GitHub…`;
    }

    setStatusLog({
      tone: 'info',
      lines: [
        ...(localLine ? [localLine] : []),
        `準備將 ${snapshot.length} 張圖片上傳至 ${githubCfg.owner}/${githubCfg.repo} (${githubCfg.branch})…`,
      ],
    });

    const result = await syncAssetsToGithub(githubCfg, snapshot, (progressMsg) => {
      setStatusLog({
        tone: 'info',
        lines: [...(localLine ? [localLine] : []), progressMsg],
      });
    });

    setIsSyncingGithub(false);

    if (result.ok) {
      AssetManager.markGithubSynced(snapshot.map((a) => a.key));
      setStatusLog({
        tone: 'success',
        lines: [
          ...(localLine ? [localLine] : []),
          result.message,
          `已寫入路徑：${(result.uploadedPaths ?? []).join('、')}`,
        ],
        commitUrl: result.commitUrl,
        treeUrl: result.treeUrl,
      });
    } else {
      setShowGithubSettings(true);
      setStatusLog({
        tone: 'warning',
        lines: [...(localLine ? [localLine] : []), result.message],
      });
    }
  };

  const pendingPathPreview = pendingAssets
    .slice(0, 6)
    .map((a) => `• ${a.relativePath}`)
    .join('\n');
  const confirmDetail =
    pendingAssets.length > 6
      ? `${pendingPathPreview}\n…其餘尚有 ${pendingAssets.length - 6} 個檔案`
      : pendingPathPreview;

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
                選取 PNG 會即時預覽套用（<strong>獨立於專案保存狀態</strong>）；點擊「保存至 Localhost」寫入本地{' '}
                <code className="text-[#d8a94b]">assets/images/</code>，或「確認保存並上傳至 GitHub」同步推送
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

        {/* Independent Asset Sync Status + Actions Bar */}
        <div
          id="github-sync-bar"
          className="mt-3 flex flex-col gap-2.5 rounded-lg border border-[#3a475f] bg-[#131823] px-3.5 py-2.5"
        >
          {/* Dedicated Independent Save Status Row */}
          <div
            id="asset-sync-status-row"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252e40] pb-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-bold text-[#c8d0de]">
                圖片素材獨立狀態（與專案改動分開）：
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#98a1b2]">
                <span>保存至 Localhost</span>
                <SyncStatusBadge
                  id="status-assets-localhost"
                  saved={syncStatus.localhostSaved}
                  savedLabel="已保存"
                  unsavedLabel="未保存"
                  count={syncStatus.pendingLocalhostCount}
                  title="圖片素材寫入 Localhost（assets/images/）的狀態，與地圖/怪物/變量狀態完全獨立"
                />
              </span>
              <span className="inline-flex items-center gap-1.5 text-[11px] text-[#98a1b2]">
                <span>上傳至 GitHub</span>
                <SyncStatusBadge
                  id="status-assets-github"
                  saved={syncStatus.githubUploaded}
                  savedLabel="已上傳"
                  unsavedLabel="未上傳"
                  count={syncStatus.pendingGithubCount}
                  title="圖片素材上傳至 GitHub 的狀態，與地圖/怪物/變量狀態完全獨立"
                />
              </span>
            </div>
            <a
              href={targetTreeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono-num text-[11px] font-semibold text-[#7cc4ff] hover:underline"
              title={targetTreeUrl}
            >
              <span>
                {githubCfg.owner}/{githubCfg.repo} ({githubCfg.branch} → assets/images/)
              </span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs">
              <span
                id="localhost-pending-count-badge"
                className={`font-mono-num rounded px-2 py-0.5 text-[11px] font-bold ${
                  syncStatus.pendingLocalhostCount > 0
                    ? 'bg-[#22d3ee]/15 text-[#67e8f9]'
                    : 'bg-[#232a38] text-[#8d96a8]'
                }`}
              >
                待保存至 Localhost：{syncStatus.pendingLocalhostCount} 項
              </span>
              <span
                id="github-pending-count-badge"
                className={`font-mono-num rounded px-2 py-0.5 text-[11px] font-bold ${
                  pendingCount > 0
                    ? 'bg-[#d8a94b]/20 text-[#f2ca74]'
                    : 'bg-[#232a38] text-[#8d96a8]'
                }`}
              >
                待上傳至 GitHub：{pendingCount} 張
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                id="btn-save-assets-localhost"
                type="button"
                disabled={isSavingLocalhost || isSyncingGithub || busyKey !== null}
                onClick={() => void handleSaveLocalhost()}
                className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                  syncStatus.pendingLocalhostCount > 0
                    ? 'rpg-btn border-[#22d3ee]/70 bg-[#102d38] text-[#67e8f9] hover:border-[#67e8f9]'
                    : 'border border-[#364156] bg-[#1c2331] text-[#8d96a8] hover:border-[#4b5973] hover:text-[#cbd3e1]'
                }`}
              >
                <HardDrive className="h-3.5 w-3.5" />
                {isSavingLocalhost
                  ? '保存至 Localhost 中…'
                  : syncStatus.pendingLocalhostCount > 0
                    ? `保存至 Localhost（${syncStatus.pendingLocalhostCount}）`
                    : '保存至 Localhost'}
              </button>

              <button
                id="btn-toggle-github-settings"
                type="button"
                onClick={() => setShowGithubSettings((v) => !v)}
                className={`rpg-btn flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                  githubCfg.token.trim() ? 'text-[#7fe3ab]' : 'text-[#f2ca74]'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                {githubCfg.token.trim() ? 'GitHub 金鑰已設' : '設定 GitHub 金鑰'}
              </button>

              <button
                id="btn-confirm-upload-github"
                type="button"
                disabled={isSyncingGithub || isSavingLocalhost || busyKey !== null}
                onClick={handleClickConfirmGithub}
                className={`flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                  pendingCount > 0
                    ? 'rpg-btn-gold'
                    : 'border border-[#364156] bg-[#1c2331] text-[#8d96a8] hover:border-[#4b5973] hover:text-[#cbd3e1]'
                }`}
              >
                <CloudUpload className="h-3.5 w-3.5" />
                {isSyncingGithub
                  ? '保存並上傳至 GitHub 中…'
                  : pendingCount > 0
                    ? `確認保存並上傳至 GitHub（${pendingCount}）`
                    : '確認保存並上傳至 GitHub'}
              </button>
            </div>
          </div>

          {/* Collapsible GitHub PAT & Repo Config */}
          {showGithubSettings && (
            <div
              id="github-sync-settings"
              className="mt-3 grid grid-cols-1 gap-2.5 border-t border-[#293244] pt-3 sm:grid-cols-12"
            >
              <div className="sm:col-span-6">
                <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">
                  GitHub PAT 金鑰（需具 <code className="text-[#f2ca74]">repo</code> 或{' '}
                  <code className="text-[#f2ca74]">Contents: Read &amp; write</code> 權限）
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="input-github-pat"
                    type="password"
                    autoComplete="off"
                    value={githubCfg.token}
                    onChange={(e) => updateGithubCfg({ token: e.target.value })}
                    placeholder="貼上 ghp_... 或 github_pat_..."
                    className="rpg-inset font-mono-num w-full rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                  />
                  {githubCfg.token && (
                    <button
                      id="btn-clear-github-pat"
                      type="button"
                      onClick={handleClearToken}
                      title="清除已存金鑰"
                      className="rpg-btn shrink-0 rounded px-2 py-1.5 text-[#f58484]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#98a1b2]">
                  <input
                    id="checkbox-remember-github-pat"
                    type="checkbox"
                    checked={githubCfg.rememberToken}
                    onChange={(e) => updateGithubCfg({ rememberToken: e.target.checked })}
                    className="accent-[#d8a94b]"
                  />
                  記住於此瀏覽器（未勾選則僅存本次分頁，關閉即清除）
                </label>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">Owner</label>
                <input
                  id="input-github-owner"
                  type="text"
                  value={githubCfg.owner}
                  onChange={(e) => updateGithubCfg({ owner: e.target.value })}
                  className="rpg-inset font-mono-num w-full rounded px-2 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">Repo</label>
                <input
                  id="input-github-repo"
                  type="text"
                  value={githubCfg.repo}
                  onChange={(e) => updateGithubCfg({ repo: e.target.value })}
                  className="rpg-inset font-mono-num w-full rounded px-2 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">Branch</label>
                <input
                  id="input-github-branch"
                  type="text"
                  value={githubCfg.branch}
                  onChange={(e) => updateGithubCfg({ branch: e.target.value })}
                  className="rpg-inset font-mono-num w-full rounded px-2 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                />
              </div>

              <div className="text-[11px] text-[#8d96a8] sm:col-span-12">
                安全提示：金鑰僅存放於您的本機瀏覽器並直接透過 HTTPS 呼叫 GitHub 官方 API，絕不會寫入程式碼或傳送到第三方伺服器。
              </div>
            </div>
          )}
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
          className={`mt-3 flex flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-3 text-center transition-colors ${
            isDragging
              ? 'border-[#f2ca74] bg-[#d8a94b]/15'
              : 'border-[#39455c] bg-[#11151f] hover:border-[#5b6c8c]'
          }`}
        >
          <FolderUp className="h-5 w-5 text-[#d8a94b]" />
          <div className="text-xs text-[#d6deeb]">
            將多張 PNG 直接拖曳到這裡（依檔名如 <code className="text-[#f2ca74]">hero.png</code>、
            <code className="text-[#f2ca74]">wall.png</code>、
            <code className="text-[#f2ca74]">slime_green.png</code> 自動歸類）
          </div>
          <div className="text-[11px] text-[#98a1b2]">
            勇者四方向圖：上傳 <code className="text-[#7cc4ff]">32×128px</code>（由上至下依序為{' '}
            <strong className="text-[#ebe4d3]">下、左、右、上</strong>，每格 32×32px）｜怪物與 NPC 雙格動畫：上傳{' '}
            <code className="text-[#7fe3ab]">64×32px</code>（左右兩格）或{' '}
            <code className="text-[#7fe3ab]">32×64px</code>（上下兩格）以 30 幀來回播放
          </div>
          <button
            id="btn-batch-upload-assets"
            type="button"
            disabled={busyKey !== null || isSyncingGithub}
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
            className={`mt-2.5 rounded-md border px-3 py-2 text-xs ${
              statusLog.tone === 'success'
                ? 'border-[#44b878]/50 bg-[#44b878]/10 text-[#7fe3ab]'
                : statusLog.tone === 'warning'
                  ? 'border-[#e29b38]/50 bg-[#e29b38]/10 text-[#f5c77e]'
                  : 'border-[#3c4963] bg-[#161c28] text-[#c7d0df]'
            }`}
          >
            {statusLog.lines.map((line, i) => (
              <div key={i} className="break-all">
                {line}
              </div>
            ))}
            {(statusLog.commitUrl || statusLog.treeUrl) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
                {statusLog.commitUrl && (
                  <a
                    href={statusLog.commitUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#f2ca74] underline"
                  >
                    查看此次 GitHub Commit
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {statusLog.treeUrl && (
                  <a
                    href={statusLog.treeUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#7cc4ff] underline"
                  >
                    開啟 assets/images 目錄
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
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
            const isPendingLocal = AssetManager.isPendingLocalhost(entry.key);
            const isPendingGh = AssetManager.isPendingGithub(entry.key);
            const customImg = isCustom ? AssetManager.getImage(entry.key) : null;
            const isHeroEntry = entry.key === 'hero';
            const isFourDirHero = isHeroEntry && detectFourDirHeroSheet(customImg);
            const twoFrameLayout = detectTwoFrameSpriteSheet(customImg);
            const supportsAnim = isAnimatedSpriteKey(entry.previewSpriteKey);
            const isBusy = busyKey === entry.key;

            return (
              <div
                key={entry.key}
                data-asset-card={entry.key}
                className={`rpg-inset flex items-center gap-3 rounded-md p-2.5 transition-colors ${
                  isPendingLocal
                    ? 'border-[#22d3ee]/60'
                    : isPendingGh
                      ? 'border-[#d8a94b]/60'
                      : isCustom
                        ? 'border-[#44b878]/50'
                        : ''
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
                    <div className="flex shrink-0 items-center gap-1">
                      {isPendingLocal && (
                        <span
                          data-asset-pending-local={entry.key}
                          className="rounded bg-[#22d3ee]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#67e8f9]"
                        >
                          未保存
                        </span>
                      )}
                      {isPendingGh && (
                        <span
                          data-asset-pending-gh={entry.key}
                          className="rounded bg-[#d8a94b]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#f2ca74]"
                        >
                          待上傳 GH
                        </span>
                      )}
                      {isCustom ? (
                        <span className="inline-flex items-center gap-0.5 rounded bg-[#44b878]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#7fe3ab]">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          {isFourDirHero ? '4方向圖' : twoFrameLayout ? '2格動畫' : 'PNG'}
                        </span>
                      ) : (
                        <span className="rounded bg-[#232a38] px-1.5 py-0.5 text-[10px] text-[#8d96a8]">
                          {isHeroEntry ? '內建4方向' : supportsAnim ? '內建動畫' : '內建'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className="font-mono-num mt-0.5 truncate text-[10px] text-[#7c8699]"
                    title={entry.path}
                  >
                    {entry.path.replace('assets/images/', '')}
                    {isHeroEntry ? ' (32×128: 下/左/右/上)' : ''}
                  </div>

                  {isHeroEntry && (
                    <div
                      id="hero-4dir-preview-strip"
                      className="mt-1.5 flex items-center gap-1.5"
                    >
                      {(
                        [
                          { key: 'hero_down', label: '下' },
                          { key: 'hero_left', label: '左' },
                          { key: 'hero_right', label: '右' },
                          { key: 'hero_up', label: '上' },
                        ] as const
                      ).map((dir) => (
                        <div
                          key={dir.key}
                          data-hero-dir-preview={dir.key}
                          className="flex items-center gap-0.5 rounded border border-[#2a3345] bg-[#12161f] px-1 py-0.5"
                          title={`方向：${dir.label}`}
                        >
                          <SpritePreview
                            spriteKey={dir.key}
                            assetKey={isCustom ? 'hero' : undefined}
                            size={18}
                            alt={`勇者-${dir.label}`}
                          />
                          <span className="text-[9px] text-[#8d96a8]">{dir.label}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      id={`btn-upload-asset-${entry.key}`}
                      type="button"
                      disabled={isBusy || isSyncingGithub}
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
                        disabled={isBusy || isSyncingGithub}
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

      <ConfirmDialog
        open={confirmGithubSyncOpen}
        title="確認上傳並保存至 GitHub"
        message={`即將以單一提交推送 ${pendingCount} 張圖片至 ${githubCfg.owner}/${githubCfg.repo}（${githubCfg.branch} 分支）的 assets/images/ 對應位置，並觸發 GitHub Pages 自動重新部署。確定送出嗎？`}
        detail={confirmDetail}
        confirmLabel="確認推送至 GitHub"
        cancelLabel="取消"
        tone="gold"
        onConfirm={() => {
          void executeGithubSync();
        }}
        onCancel={() => setConfirmGithubSyncOpen(false)}
      />
    </div>
  );
}
