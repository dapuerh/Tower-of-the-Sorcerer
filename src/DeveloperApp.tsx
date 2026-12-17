import { useEffect, useState } from 'react';
import {
  CloudUpload,
  Database,
  Download,
  FileJson,
  FolderKanban,
  Gamepad2,
  HardDrive,
  HardDriveDownload,
  Image as ImageIcon,
  ListFilter,
  Lock,
  Map as MapIcon,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { DeveloperCheatView } from './components/cheat/DeveloperCheatView';
import { AssetManagerModal } from './components/common/AssetManagerModal';
import {
  DevPasswordGate,
  clearDevSessionUnlocked,
  isDevSessionUnlocked,
} from './components/common/DevPasswordGate';
import { GithubProjectUploadModal } from './components/common/GithubProjectUploadModal';
import { JsonIOModal } from './components/common/JsonIOModal';
import { PortableExeModal } from './components/common/PortableExeModal';
import { SyncStatusBadge } from './components/common/SyncStatusBadge';
import { VariableListModal } from './components/common/VariableListModal';
import { DevProjectHub } from './components/dev/DevProjectHub';
import { EditorView } from './components/editor/EditorView';
import { ManagerView } from './components/manager/ManagerView';
import { AiAutoPlayOverlay } from './components/play/AiAutoPlayOverlay';
import { PlayView } from './components/play/PlayView';
import { SaveLoadModal } from './components/play/SaveLoadModal';
import { ShopModal } from './components/play/ShopModal';
import { TeleporterModal } from './components/play/TeleporterModal';
import {
  DEFAULT_PLAY_WINDOW_TITLE,
  isSystemTemplateProject,
  normalizeProjectId,
} from './data/projectFactory';
import { getProjectMode } from './engine/floorLabel';
import { AssetManager, type AssetSyncStatus } from './graphics/assetManager';
import { useTowerStore } from './store/useTowerStore';
import type { AppMode } from './types/schema';

export function App() {
  const project = useTowerStore((s) => s.project);
  const projectSyncStatus = useTowerStore((s) => s.projectSyncStatus);
  const mode = useTowerStore((s) => s.mode);
  const setMode = useTowerStore((s) => s.setMode);
  const hasEnteredDevProject = useTowerStore((s) => s.hasEnteredDevProject);
  const returnToProjectHub = useTowerStore((s) => s.returnToProjectHub);
  const saveActiveProjectToLocalhost = useTowerStore((s) => s.saveActiveProjectToLocalhost);
  const saveActiveProjectToLocal = useTowerStore((s) => s.saveActiveProjectToLocal);
  const refreshProjectRegistry = useTowerStore((s) => s.refreshProjectRegistry);
  const isPortableExeModalOpen = useTowerStore((s) => s.isPortableExeModalOpen);
  const setPortableExeModalOpen = useTowerStore((s) => s.setPortableExeModalOpen);
  const setJsonModalOpen = useTowerStore((s) => s.setJsonModalOpen);
  const setAssetModalOpen = useTowerStore((s) => s.setAssetModalOpen);
  const setVariableListOpen = useTowerStore((s) => s.setVariableListOpen);
  const setShopOpen = useTowerStore((s) => s.setShopOpen);
  const setSaveLoadOpen = useTowerStore((s) => s.setSaveLoadOpen);
  const setTeleporterOpen = useTowerStore((s) => s.setTeleporterOpen);
  const setMonsterBookOpen = useTowerStore((s) => s.setMonsterBookOpen);

  const [devUnlocked, setDevUnlocked] = useState<boolean>(isDevSessionUnlocked);
  const [assetStats, setAssetStats] = useState(() => AssetManager.getStats());
  const [assetSyncStatus, setAssetSyncStatus] = useState<AssetSyncStatus>(() =>
    AssetManager.getSyncStatus(),
  );
  const [headerGithubOpen, setHeaderGithubOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<{ text: string; tone: 'success' | 'warning' } | null>(
    null,
  );

  const showToast = (text: string, tone: 'success' | 'warning' = 'success') => {
    setSaveToast({ text, tone });
    window.setTimeout(() => setSaveToast(null), 4200);
  };

  useEffect(() => {
    if (!devUnlocked) return;
    void refreshProjectRegistry();
    return AssetManager.subscribe(() => {
      setAssetStats(AssetManager.getStats());
      setAssetSyncStatus(AssetManager.getSyncStatus());
    });
  }, [devUnlocked, refreshProjectRegistry]);

  useEffect(() => {
    if (!devUnlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShopOpen(false);
        setSaveLoadOpen(false);
        setTeleporterOpen(false);
        setMonsterBookOpen(false);
        setJsonModalOpen(false);
        setAssetModalOpen(false);
        setVariableListOpen(false);
        setPortableExeModalOpen(false);
        setHeaderGithubOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    devUnlocked,
    setShopOpen,
    setSaveLoadOpen,
    setTeleporterOpen,
    setMonsterBookOpen,
    setJsonModalOpen,
    setAssetModalOpen,
    setVariableListOpen,
    setPortableExeModalOpen,
  ]);

  useEffect(() => {
    if (!devUnlocked || !hasEnteredDevProject || mode !== 'play') return;
    const blockCopyOutsideSaveLoad = (e: ClipboardEvent) => {
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (
        target?.closest('#saveload-modal') ||
        target?.dataset.allowCopy === 'true'
      ) {
        return;
      }
      e.preventDefault();
    };
    document.addEventListener('copy', blockCopyOutsideSaveLoad);
    document.addEventListener('cut', blockCopyOutsideSaveLoad);
    return () => {
      document.removeEventListener('copy', blockCopyOutsideSaveLoad);
      document.removeEventListener('cut', blockCopyOutsideSaveLoad);
    };
  }, [devUnlocked, hasEnteredDevProject, mode]);

  useEffect(() => {
    if (!hasEnteredDevProject) {
      document.title = '魔塔 | 開發者專案中心';
      return;
    }
    const playTitle = project.meta.playTitle?.trim() || DEFAULT_PLAY_WINDOW_TITLE;
    document.title = mode === 'play' ? playTitle : `${project.meta.title || playTitle} — 開發者版`;
  }, [hasEnteredDevProject, mode, project.meta.playTitle, project.meta.title]);

  if (!devUnlocked) {
    return <DevPasswordGate onUnlock={() => setDevUnlocked(true)} />;
  }

  const handleLockDev = () => {
    clearDevSessionUnlocked();
    setDevUnlocked(false);
  };

  if (!hasEnteredDevProject) {
    return <DevProjectHub onLockDev={handleLockDev} />;
  }

  const projectMode = getProjectMode(project);
  const projectId = normalizeProjectId(projectMode, project.meta.projectId, true);
  const isSystemTemplate = isSystemTemplateProject(project);
  const templateLockTooltip =
    '系統樣板（play00 / roguelike00）不允許儲存或上傳，僅能透過 Antigravity 提出指令修改';

  const handleSaveLocalhost = async () => {
    if (isSystemTemplate) {
      showToast(templateLockTooltip, 'warning');
      return;
    }
    const res = await saveActiveProjectToLocalhost();
    showToast(res.message, res.diskSaved ? 'success' : 'warning');
  };

  const handleSaveLocal = async () => {
    if (isSystemTemplate) {
      showToast(templateLockTooltip, 'warning');
      return;
    }
    const res = await saveActiveProjectToLocal();
    showToast(
      res.message ?? `已匯出下載 ${res.fileName}`,
      res.ok ? 'success' : 'warning',
    );
  };

  const tabs: { id: AppMode; label: string; icon: React.ReactNode }[] = [
    { id: 'play', label: '遊玩窗口', icon: <Gamepad2 className="h-4 w-4" /> },
    { id: 'editor', label: '地圖編輯器', icon: <MapIcon className="h-4 w-4" /> },
    { id: 'manager', label: '怪物與道具後台', icon: <Database className="h-4 w-4" /> },
    { id: 'cheat', label: '開發者作弊', icon: <Wrench className="h-4 w-4" /> },
  ];

  const headerTitle = project.meta.playTitle?.trim() || DEFAULT_PLAY_WINDOW_TITLE;

  return (
    <div
      className={`flex min-h-screen flex-col bg-[#0c0e13] text-[#ebe4d3] ${
        mode === 'play' ? 'game-no-copy' : ''
      }`}
    >
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-[#293142] bg-[#12161f]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#7c6438] bg-[#1e2431] font-mono-num text-sm font-bold text-[#f2ca74]">
              MT
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h1 className="text-sm font-bold tracking-wide text-[#f2ca74] sm:text-base">
                  {headerTitle}
                </h1>
                <span
                  id="edition-badge-dev"
                  className="rounded border border-[#e29b38]/60 bg-[#2e2112] px-1.5 py-0.5 font-mono-num text-[10px] font-bold tracking-wider text-[#f5c77e]"
                >
                  開發者版
                </span>
                <span
                  id="active-project-mode-badge"
                  className={`rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                    projectMode === 'fixed'
                      ? 'border-[#44b878]/60 bg-[#142c22] text-[#7fe3ab]'
                      : 'border-[#d8a94b]/60 bg-[#2b2213] text-[#f2ca74]'
                  }`}
                >
                  {projectId} · {projectMode === 'fixed' ? '固定樓層版本' : '隨機生成版本'}
                </span>
                {isSystemTemplate && (
                  <span
                    id="active-system-template-badge"
                    className="inline-flex items-center gap-1 rounded border border-[#f59e0b]/70 bg-[#36230d] px-1.5 py-0.5 text-[10px] font-bold text-[#fcd34d]"
                  >
                    <ShieldCheck className="h-3 w-3" />
                    系統樣板（不可儲存/上傳）
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#8d96a8]">
                {project.meta.title} ·{' '}
                {projectMode === 'fixed'
                  ? `共 ${project.floors.length} 層（上限 1010 層）`
                  : '0 - 50 層 Roguelike'}
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-lg border border-[#2a3244] bg-[#0e1118] p-1">
            {tabs.map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`nav-tab-${tab.id}`}
                  type="button"
                  onClick={() => setMode(tab.id)}
                  className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#b88a34] text-[#12100b] shadow-sm'
                      : 'text-[#b5bece] hover:bg-[#1c2230] hover:text-[#ebe4d3]'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              id="btn-switch-dev-project"
              type="button"
              onClick={returnToProjectHub}
              className="rpg-btn flex items-center gap-1 rounded-md border-[#a855f7]/50 px-2.5 py-1.5 text-xs font-semibold text-[#d8b4fe] hover:border-[#a855f7]"
              title="返回專案選擇中心，建立或開啟其他版本"
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span>切換專案</span>
            </button>

            <button
              id="btn-save-project-localhost"
              type="button"
              disabled={isSystemTemplate}
              onClick={() => void handleSaveLocalhost()}
              className="rpg-btn flex items-center gap-1 rounded-md border-[#22d3ee]/60 px-2.5 py-1.5 text-xs font-semibold text-[#67e8f9] hover:border-[#67e8f9] disabled:cursor-not-allowed disabled:opacity-40"
              title={
                isSystemTemplate
                  ? templateLockTooltip
                  : '保存目前修改至 Localhost 伺服器（projedit/ 資料夾）與瀏覽器本機'
              }
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>保存至 Localhost</span>
              {!isSystemTemplate && (
                <SyncStatusBadge
                  id="status-project-localhost"
                  saved={projectSyncStatus.localhostSaved}
                  savedLabel="已保存"
                  unsavedLabel="未保存"
                  title="專案（地圖編輯器／怪物與道具後台／變量列表）之 Localhost 保存狀態"
                />
              )}
            </button>

            <button
              id="btn-save-project-local"
              type="button"
              disabled={isSystemTemplate}
              onClick={() => void handleSaveLocal()}
              className="rpg-btn flex items-center gap-1 rounded-md border-[#44b878]/60 px-2.5 py-1.5 text-xs font-semibold text-[#7fe3ab] hover:border-[#7fe3ab] disabled:cursor-not-allowed disabled:opacity-40"
              title={
                isSystemTemplate
                  ? templateLockTooltip
                  : '匯出下載專案 JSON 檔至本機（不會自動保存至 Localhost）'
              }
            >
              <Download className="h-3.5 w-3.5" />
              <span>保存至本地</span>
            </button>

            <button
              id="btn-upload-project-github"
              type="button"
              disabled={isSystemTemplate}
              onClick={() => setHeaderGithubOpen(true)}
              className="rpg-btn flex items-center gap-1 rounded-md border-[#4c9ef0]/60 px-2.5 py-1.5 text-xs font-semibold text-[#7cc4ff] hover:border-[#7cc4ff] disabled:cursor-not-allowed disabled:opacity-40"
              title={
                isSystemTemplate
                  ? templateLockTooltip
                  : '直接上傳至 GitHub 並部署公開遊玩頁（與保存至 Localhost 分開）'
              }
            >
              <CloudUpload className="h-3.5 w-3.5" />
              <span>上傳至 GitHub</span>
              {!isSystemTemplate && (
                <SyncStatusBadge
                  id="status-project-github"
                  saved={projectSyncStatus.githubUploaded}
                  savedLabel="已上傳"
                  unsavedLabel="未上傳"
                  title="專案（地圖編輯器／怪物與道具後台／變量列表）之 GitHub 上傳狀態"
                />
              )}
            </button>

            <button
              id="btn-download-portable-exe"
              type="button"
              onClick={() => setPortableExeModalOpen(true)}
              className="rpg-btn-gold flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-bold"
              title="下載免安裝版 Windows Portable .exe（Tauri）"
            >
              <HardDriveDownload className="h-3.5 w-3.5" />
              <span>下載 exe</span>
            </button>

            <button
              id="btn-open-variable-list"
              type="button"
              onClick={() => setVariableListOpen(true)}
              className="rpg-btn flex items-center gap-1 rounded-md border-[#38bdf8]/50 px-2.5 py-1.5 text-xs font-semibold text-[#7dd3fc] hover:border-[#38bdf8]"
              title={`檢視與調整 ${projectId} 專屬變量列表（不與其他專案共用）`}
            >
              <ListFilter className="h-3.5 w-3.5" />
              <span>變量列表</span>
            </button>

            <button
              id="btn-open-asset-manager"
              type="button"
              onClick={() => setAssetModalOpen(true)}
              title="外部圖片素材（全專案共通，與專案保存狀態獨立）"
              className="rpg-btn flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#7fe3ab]" />
              <span>素材</span>
              <span className="font-mono-num rounded bg-[#141923] px-1 py-0.5 text-[10px] text-[#98a1b2]">
                {assetStats.loadedCount}/{assetStats.totalCount}
              </span>
              {!assetSyncStatus.localhostSaved && (
                <SyncStatusBadge
                  id="status-header-assets-localhost"
                  saved={false}
                  savedLabel="已保存"
                  unsavedLabel="未保存"
                  count={assetSyncStatus.pendingLocalhostCount}
                  title="圖片素材有尚未保存至 Localhost 的變更（與專案狀態獨立）"
                />
              )}
              {!assetSyncStatus.githubUploaded && (
                <SyncStatusBadge
                  id="status-header-assets-github"
                  saved={false}
                  savedLabel="已上傳"
                  unsavedLabel="未上傳"
                  count={assetSyncStatus.pendingGithubCount}
                  title="圖片素材有尚未上傳至 GitHub 的變更（與專案狀態獨立）"
                />
              )}
            </button>

            <button
              id="btn-open-json-io"
              type="button"
              onClick={() => setJsonModalOpen(true)}
              className="rpg-btn flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold"
              title="JSON 檢視 / 匯入 / 匯出"
            >
              <FileJson className="h-3.5 w-3.5 text-[#d8a94b]" />
            </button>

            <button
              id="btn-dev-lock"
              type="button"
              title="鎖定開發者頁面"
              onClick={handleLockDev}
              className="rpg-btn flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold text-[#b8c0cf] hover:text-[#f2ca74]"
            >
              <Lock className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {saveToast && (
          <div
            id="local-save-toast"
            className={`border-t px-4 py-1.5 text-center text-xs font-semibold ${
              saveToast.tone === 'warning'
                ? 'border-[#e29b38]/40 bg-[#2d2111] text-[#f5c77e]'
                : 'border-[#44b878]/40 bg-[#142c22] text-[#7fe3ab]'
            }`}
          >
            {saveToast.text}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 px-2 py-2.5 sm:px-4 sm:py-5">
        {mode === 'play' && <PlayView />}
        {mode === 'editor' && <EditorView />}
        {mode === 'manager' && <ManagerView />}
        {mode === 'cheat' && <DeveloperCheatView />}
      </main>

      {/* Global Modals */}
      <ShopModal />
      <SaveLoadModal />
      <TeleporterModal />
      <JsonIOModal />
      <AssetManagerModal />
      <VariableListModal />
      <GithubProjectUploadModal
        open={headerGithubOpen}
        sourceLabel="開發者工作台"
        onClose={() => setHeaderGithubOpen(false)}
      />
      <PortableExeModal
        open={isPortableExeModalOpen}
        onClose={() => setPortableExeModalOpen(false)}
      />
      <AiAutoPlayOverlay />
    </div>
  );
}

export default App;
