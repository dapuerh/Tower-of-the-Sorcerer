import { useEffect, useState } from 'react';
import {
  Database,
  FileJson,
  Gamepad2,
  Image as ImageIcon,
  ListFilter,
  Lock,
  Map as MapIcon,
  Wrench,
} from 'lucide-react';
import { DeveloperCheatView } from './components/cheat/DeveloperCheatView';
import { AssetManagerModal } from './components/common/AssetManagerModal';
import {
  DevPasswordGate,
  clearDevSessionUnlocked,
  isDevSessionUnlocked,
} from './components/common/DevPasswordGate';
import { JsonIOModal } from './components/common/JsonIOModal';
import { VariableListModal } from './components/common/VariableListModal';
import { EditorView } from './components/editor/EditorView';
import { ManagerView } from './components/manager/ManagerView';
import { AiAutoPlayOverlay } from './components/play/AiAutoPlayOverlay';
import { PlayView } from './components/play/PlayView';
import { SaveLoadModal } from './components/play/SaveLoadModal';
import { ShopModal } from './components/play/ShopModal';
import { TeleporterModal } from './components/play/TeleporterModal';
import { AssetManager } from './graphics/assetManager';
import { useTowerStore } from './store/useTowerStore';
import type { AppMode } from './types/schema';

export function App() {
  const mode = useTowerStore((s) => s.mode);
  const setMode = useTowerStore((s) => s.setMode);
  const setJsonModalOpen = useTowerStore((s) => s.setJsonModalOpen);
  const setAssetModalOpen = useTowerStore((s) => s.setAssetModalOpen);
  const setVariableListOpen = useTowerStore((s) => s.setVariableListOpen);
  const setShopOpen = useTowerStore((s) => s.setShopOpen);
  const setSaveLoadOpen = useTowerStore((s) => s.setSaveLoadOpen);
  const setTeleporterOpen = useTowerStore((s) => s.setTeleporterOpen);
  const setMonsterBookOpen = useTowerStore((s) => s.setMonsterBookOpen);

  const [devUnlocked, setDevUnlocked] = useState<boolean>(isDevSessionUnlocked);
  const [assetStats, setAssetStats] = useState(() => AssetManager.getStats());

  useEffect(() => {
    if (!devUnlocked) return;
    return AssetManager.subscribe(() => setAssetStats(AssetManager.getStats()));
  }, [devUnlocked]);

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
  ]);

  if (!devUnlocked) {
    return <DevPasswordGate onUnlock={() => setDevUnlocked(true)} />;
  }

  const handleLockDev = () => {
    clearDevSessionUnlocked();
    setDevUnlocked(false);
  };

  useEffect(() => {
    if (mode !== 'play') return;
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
  }, [mode]);

  const tabs: { id: AppMode; label: string; icon: React.ReactNode }[] = [
    { id: 'play', label: '遊玩窗口', icon: <Gamepad2 className="h-4 w-4" /> },
    { id: 'editor', label: '地圖編輯器', icon: <MapIcon className="h-4 w-4" /> },
    { id: 'manager', label: '怪物與道具後台', icon: <Database className="h-4 w-4" /> },
    { id: 'cheat', label: '開發者作弊', icon: <Wrench className="h-4 w-4" /> },
  ];

  return (
    <div
      className={`flex min-h-screen flex-col bg-[#0c0e13] text-[#ebe4d3] ${
        mode === 'play' ? 'game-no-copy' : ''
      }`}
    >
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-[#293142] bg-[#12161f]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#7c6438] bg-[#1e2431] font-mono-num text-sm font-bold text-[#f2ca74]">
              MT
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-wide text-[#f2ca74]">
                  魔塔 | Tower of the Sorcerer
                </h1>
                <span
                  id="edition-badge-dev"
                  className="rounded border border-[#e29b38]/60 bg-[#2e2112] px-1.5 py-0.5 font-mono-num text-[10px] font-bold tracking-wider text-[#f5c77e]"
                >
                  開發者版
                </span>
              </div>
              <p className="text-[11px] text-[#8d96a8]">0 - 50 層 Roguelike</p>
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
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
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
              id="btn-open-variable-list"
              type="button"
              onClick={() => setVariableListOpen(true)}
              className="rpg-btn flex items-center gap-1.5 rounded-md border-[#38bdf8]/50 px-2.5 py-1.5 text-xs font-semibold text-[#7dd3fc] hover:border-[#38bdf8]"
            >
              <ListFilter className="h-3.5 w-3.5" />
              <span>變量列表</span>
            </button>

            <button
              id="btn-open-asset-manager"
              type="button"
              onClick={() => setAssetModalOpen(true)}
              className="rpg-btn flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold"
            >
              <ImageIcon className="h-3.5 w-3.5 text-[#7fe3ab]" />
              <span>圖片素材</span>
              <span className="font-mono-num rounded bg-[#141923] px-1.5 py-0.5 text-[10px] text-[#98a1b2]">
                {assetStats.loadedCount}/{assetStats.totalCount}
              </span>
            </button>

            <button
              id="btn-open-json-io"
              type="button"
              onClick={() => setJsonModalOpen(true)}
              className="rpg-btn flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold"
            >
              <FileJson className="h-3.5 w-3.5 text-[#d8a94b]" />
              JSON 匯入 / 匯出
            </button>

            <button
              id="btn-dev-lock"
              type="button"
              title="鎖定開發者頁面"
              onClick={handleLockDev}
              className="rpg-btn flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#b8c0cf] hover:text-[#f2ca74]"
            >
              <Lock className="h-3.5 w-3.5" />
              鎖定
            </button>
          </div>
        </div>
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
      <AiAutoPlayOverlay />
    </div>
  );
}

export default App;
