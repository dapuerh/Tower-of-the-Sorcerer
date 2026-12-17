import { useEffect } from 'react';
import { PlayView } from './components/play/PlayView';
import { SaveLoadModal } from './components/play/SaveLoadModal';
import { ShopModal } from './components/play/ShopModal';
import { TeleporterModal } from './components/play/TeleporterModal';
import { DEFAULT_PLAY_WINDOW_TITLE } from './data/projectFactory';
import { getProjectMode } from './engine/floorLabel';
import { useTowerStore } from './store/useTowerStore';

export function App() {
  const project = useTowerStore((s) => s.project);
  const setShopOpen = useTowerStore((s) => s.setShopOpen);
  const setSaveLoadOpen = useTowerStore((s) => s.setSaveLoadOpen);
  const setTeleporterOpen = useTowerStore((s) => s.setTeleporterOpen);
  const setMonsterBookOpen = useTowerStore((s) => s.setMonsterBookOpen);
  const projectMode = getProjectMode(project);
  const playTitle = project.meta.playTitle?.trim() || DEFAULT_PLAY_WINDOW_TITLE;

  useEffect(() => {
    document.title = playTitle;
  }, [playTitle]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShopOpen(false);
        setSaveLoadOpen(false);
        setTeleporterOpen(false);
        setMonsterBookOpen(false);
      }
    };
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
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('copy', blockCopyOutsideSaveLoad);
    document.addEventListener('cut', blockCopyOutsideSaveLoad);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('copy', blockCopyOutsideSaveLoad);
      document.removeEventListener('cut', blockCopyOutsideSaveLoad);
    };
  }, [setShopOpen, setSaveLoadOpen, setTeleporterOpen, setMonsterBookOpen]);

  return (
    <div className="game-no-copy flex min-h-screen flex-col bg-[#0c0e13] text-[#ebe4d3]">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-[#293142] bg-[#12161f]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#7c6438] bg-[#1e2431] font-mono-num text-sm font-bold text-[#f2ca74]">
              MT
            </div>
            <div>
              <h1 id="play-window-title" className="text-base font-bold tracking-wide text-[#f2ca74]">
                {playTitle}
              </h1>
              <p className="text-[11px] text-[#8d96a8]">
                {projectMode === 'fixed'
                  ? `固定樓層版 · 共 ${project.floors.length} 層`
                  : '0 - 50 層 Roguelike'}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content (Play Mode Only) */}
      <main className="flex-1 px-2 py-2.5 sm:px-4 sm:py-5">
        <PlayView />
      </main>

      {/* Gameplay Modals */}
      <ShopModal />
      <SaveLoadModal />
      <TeleporterModal />
    </div>
  );
}

export default App;
