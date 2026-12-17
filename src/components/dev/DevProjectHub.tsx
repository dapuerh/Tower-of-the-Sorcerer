import { useEffect, useRef, useState } from 'react';
import {
  Dices,
  ExternalLink,
  FolderKanban,
  FolderOpen,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  DEFAULT_PLAY_WINDOW_TITLE,
  getNextProjectId,
  getProjectFilePath,
  getProjectPublicPlayUrl,
  isSystemTemplateId,
  normalizeProjectId,
} from '../../data/projectFactory';
import {
  FIXED_DEFAULT_TOTAL_FLOORS,
  FIXED_MAX_TOTAL_FLOORS,
} from '../../engine/floorLabel';
import { useTowerStore, type ProjectSyncStatus } from '../../store/useTowerStore';
import type { ProjectEntryMeta } from '../../types/schema';
import { SyncStatusBadge } from '../common/SyncStatusBadge';

interface DevProjectHubProps {
  onLockDev: () => void;
}

export function DevProjectHub({ onLockDev }: DevProjectHubProps) {
  const projectRegistry = useTowerStore((s) => s.projectRegistry);
  const projectSyncStatusMap = useTowerStore((s) => s.projectSyncStatusMap);
  const refreshProjectRegistry = useTowerStore((s) => s.refreshProjectRegistry);
  const createNewProject = useTowerStore((s) => s.createNewProject);
  const openProjectEntry = useTowerStore((s) => s.openProjectEntry);
  const openImportedProjectFile = useTowerStore((s) => s.openImportedProjectFile);
  const deleteProjectEntry = useTowerStore((s) => s.deleteProjectEntry);

  const [loadingRegistry, setLoadingRegistry] = useState(false);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const existingIds = projectRegistry.map((p) => p.id);
  const suggestedFixedId = getNextProjectId('fixed', existingIds);
  const suggestedRoguelikeId = getNextProjectId('roguelike', existingIds);

  const [fixedIdInput, setFixedIdInput] = useState('');
  const [fixedTitle, setFixedTitle] = useState('');
  const [fixedPlayTitle, setFixedPlayTitle] = useState('');
  const [fixedTotalFloors, setFixedTotalFloors] = useState(FIXED_DEFAULT_TOTAL_FLOORS);
  const [fixedDungeonFloors, setFixedDungeonFloors] = useState(0);

  const [roguelikeIdInput, setRoguelikeIdInput] = useState('');
  const [roguelikeTitle, setRoguelikeTitle] = useState('');
  const [roguelikePlayTitle, setRoguelikePlayTitle] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setLoadingRegistry(true);
    void refreshProjectRegistry().finally(() => setLoadingRegistry(false));
  }, [refreshProjectRegistry]);

  // 新建專案一律保留 00 給系統樣板（play00 / roguelike00），使用者專案從 01 起算
  const effectiveFixedId = normalizeProjectId('fixed', fixedIdInput || suggestedFixedId, false);
  const effectiveRoguelikeId = normalizeProjectId(
    'roguelike',
    roguelikeIdInput || suggestedRoguelikeId,
    false,
  );

  const fixedProjects = projectRegistry.filter((p) => p.mode === 'fixed');
  const roguelikeProjects = projectRegistry.filter((p) => p.mode === 'roguelike');

  const handleCreateFixed = async () => {
    setErrorMsg(null);
    if (isSystemTemplateId(fixedIdInput)) {
      setErrorMsg('play00 為系統樣板保留編號，請使用 play01 起的新編號。');
      return;
    }
    setBusyMessage(`正在建立固定樓層版本 ${effectiveFixedId}（${fixedTotalFloors} 層）…`);
    try {
      await createNewProject('fixed', {
        projectId: effectiveFixedId,
        title: fixedTitle.trim() || `魔塔 | 固定樓層版 (${effectiveFixedId})`,
        playTitle: fixedPlayTitle.trim() || DEFAULT_PLAY_WINDOW_TITLE,
        totalFloors: Math.max(1, Math.min(FIXED_MAX_TOTAL_FLOORS, fixedTotalFloors)),
        dungeonFloors: Math.max(0, Math.min(9, fixedDungeonFloors)),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '建立固定樓層專案失敗。');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleCreateRoguelike = async () => {
    setErrorMsg(null);
    if (isSystemTemplateId(roguelikeIdInput)) {
      setErrorMsg('roguelike00 為系統樣板保留編號，請使用 roguelike01 起的新編號。');
      return;
    }
    setBusyMessage(`正在建立隨機生成版本 ${effectiveRoguelikeId}…`);
    try {
      await createNewProject('roguelike', {
        projectId: effectiveRoguelikeId,
        title: roguelikeTitle.trim() || `魔塔 | 隨機生成版 (${effectiveRoguelikeId})`,
        playTitle: roguelikePlayTitle.trim() || DEFAULT_PLAY_WINDOW_TITLE,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '建立隨機生成專案失敗。');
    } finally {
      setBusyMessage(null);
    }
  };

  const handleOpenEntry = async (entry: ProjectEntryMeta) => {
    setErrorMsg(null);
    setBusyMessage(`正在載入專案 ${entry.id}…`);
    try {
      const ok = await openProjectEntry(entry);
      if (!ok) {
        setErrorMsg(`無法讀取專案檔案 ${entry.filePath}，請確認檔案是否存在或先重新整理。`);
      }
    } finally {
      setBusyMessage(null);
    }
  };

  const handleDeleteEntry = async (entry: ProjectEntryMeta) => {
    setErrorMsg(null);
    const res = await deleteProjectEntry(entry);
    setConfirmDeleteId(null);
    if (!res.ok) {
      setErrorMsg(res.message);
    }
  };

  const handleImportFile = async (file: File) => {
    setErrorMsg(null);
    setBusyMessage(`正在匯入 ${file.name}…`);
    try {
      const text = await file.text();
      const res = await openImportedProjectFile(text);
      if (!res.ok) {
        setErrorMsg(res.errors.join('；'));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '讀取本地 JSON 失敗。');
    } finally {
      setBusyMessage(null);
    }
  };

  return (
    <div
      id="dev-project-hub"
      className="flex min-h-screen flex-col bg-[#0c0e13] text-[#ebe4d3]"
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#293142] bg-[#12161f]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#7c6438] bg-[#1e2431] font-mono-num text-sm font-bold text-[#f2ca74]">
              MT
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-wide text-[#f2ca74]">
                  魔塔 | Tower of the Sorcerer
                </h1>
                <span className="rounded border border-[#e29b38]/60 bg-[#2e2112] px-2 py-0.5 font-mono-num text-[10px] font-bold tracking-wider text-[#f5c77e]">
                  開發者專案中心
                </span>
              </div>
              <p className="text-[11px] text-[#8d96a8]">
                請選擇新建「固定樓層版本」或「隨機生成版本」，或從 <code className="text-[#d8a94b]">projedit/</code> 開啟現有魔塔檔案（<code className="text-[#f5c77e]">00</code> 為系統樣板，不可刪除／儲存／上傳）
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImportFile(file);
                e.target.value = '';
              }}
            />
            <button
              id="btn-hub-import-json"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rpg-btn flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-[#7cc4ff]"
            >
              <Upload className="h-3.5 w-3.5" />
              匯入本地 .json 開啟
            </button>
            <button
              id="btn-hub-refresh"
              type="button"
              disabled={loadingRegistry}
              onClick={() => {
                setLoadingRegistry(true);
                void refreshProjectRegistry().finally(() => setLoadingRegistry(false));
              }}
              className="rpg-btn flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingRegistry ? 'animate-spin' : ''}`} />
              重新整理
            </button>
            <button
              id="btn-hub-lock"
              type="button"
              onClick={onLockDev}
              className="rpg-btn flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold text-[#b8c0cf] hover:text-[#f2ca74]"
            >
              <Lock className="h-3.5 w-3.5" />
              鎖定
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1280px] flex-1 flex-col gap-6 px-4 py-6">
        {busyMessage && (
          <div className="rounded-lg border border-[#38bdf8]/50 bg-[#112438] px-4 py-2.5 text-xs font-semibold text-[#7dd3fc]">
            {busyMessage}
          </div>
        )}
        {errorMsg && (
          <div
            id="hub-error-banner"
            className="rounded-lg border border-[#e05353]/60 bg-[#32171b] px-4 py-2.5 text-xs font-semibold text-[#fca5a5]"
          >
            {errorMsg}
          </div>
        )}

        {/* Step 1: Create Blank Project (Fixed vs Roguelike) */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#f2ca74]">
              <Plus className="h-4 w-4" />
              建立全新魔塔編輯專案（建立後版本模式與文件編號皆鎖定，僅能修改專案名稱與遊玩窗口標題）
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Fixed Floor Version Card */}
            <div
              id="hub-card-create-fixed"
              className="rpg-panel-brass flex flex-col justify-between gap-4 rounded-xl border border-[#44b878]/40 p-5"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#44b878]/60 bg-[#142c22] text-[#7fe3ab]">
                      <Layers className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-[#7fe3ab]">固定樓層版本</h3>
                      <p className="font-mono-num text-[11px] text-[#8d96a8]">
                        路徑：{getProjectFilePath('fixed', effectiveFixedId)}
                      </p>
                    </div>
                  </div>
                  <span className="rounded border border-[#44b878]/50 bg-[#142c22] px-2 py-0.5 text-[10px] font-bold text-[#7fe3ab]">
                    最多 1010 層
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-[#b8c0cf]">
                  適合手工設計劇情與解謎魔塔。支援<strong>常規 0–999 層</strong>、<strong>地牢 -1～-9 層</strong>、<strong>最頂層</strong>與<strong>最底層</strong>（預設 100 層，進入後台後可隨時增減）。存檔碼與隨機生成版本完全獨立不相通。
                </p>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a1b2]">文件編號（play01 起，建立後鎖定）</span>
                    <input
                      id="input-create-fixed-id"
                      type="text"
                      value={fixedIdInput}
                      onChange={(e) => setFixedIdInput(e.target.value)}
                      placeholder={suggestedFixedId}
                      className="rpg-inset font-mono-num rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#44b878]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a1b2]">專案名稱（建立後可改）</span>
                    <input
                      id="input-create-fixed-title"
                      type="text"
                      value={fixedTitle}
                      onChange={(e) => setFixedTitle(e.target.value)}
                      placeholder={`魔塔 | 固定樓層版 (${effectiveFixedId})`}
                      className="rpg-inset rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#44b878]"
                    />
                  </label>
                  <label className="col-span-2 flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a1b2]">遊玩窗口標題名字（建立後可改）</span>
                    <input
                      id="input-create-fixed-play-title"
                      type="text"
                      value={fixedPlayTitle}
                      onChange={(e) => setFixedPlayTitle(e.target.value)}
                      placeholder={DEFAULT_PLAY_WINDOW_TITLE}
                      className="rpg-inset rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#44b878]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a1b2]">初始總層數（1–1010，預設 100）</span>
                    <input
                      id="input-create-fixed-floors"
                      type="number"
                      min={1}
                      max={FIXED_MAX_TOTAL_FLOORS}
                      value={fixedTotalFloors}
                      onChange={(e) =>
                        setFixedTotalFloors(
                          Math.max(1, Math.min(FIXED_MAX_TOTAL_FLOORS, Number(e.target.value) || 1)),
                        )
                      }
                      className="rpg-inset font-mono-num rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#44b878]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a1b2]">初始地牢層數（-1～-9，選填）</span>
                    <input
                      id="input-create-fixed-dungeons"
                      type="number"
                      min={0}
                      max={9}
                      value={fixedDungeonFloors}
                      onChange={(e) =>
                        setFixedDungeonFloors(Math.max(0, Math.min(9, Number(e.target.value) || 0)))
                      }
                      className="rpg-inset font-mono-num rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#44b878]"
                    />
                  </label>
                </div>

                <div className="rpg-inset font-mono-num rounded px-2.5 py-1.5 text-[11px] text-[#98a1b2]">
                  公開遊玩網址：
                  <span className="text-[#7fe3ab]">
                    {getProjectPublicPlayUrl('fixed', effectiveFixedId)}
                  </span>
                </div>
              </div>

              <button
                id="btn-create-fixed-project"
                type="button"
                disabled={Boolean(busyMessage)}
                onClick={() => void handleCreateFixed()}
                className="flex w-full items-center justify-center gap-2 rounded-md border border-[#44b878] bg-[#1f5f42] py-2.5 text-sm font-bold text-white transition hover:bg-[#277853] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                建立並進入「固定樓層版本」編輯頁
              </button>
            </div>

            {/* Roguelike Version Card */}
            <div
              id="hub-card-create-roguelike"
              className="rpg-panel-brass flex flex-col justify-between gap-4 rounded-xl border border-[#e29b38]/40 p-5"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#e29b38]/60 bg-[#2c2112] text-[#f5c77e]">
                      <Dices className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-[#f2ca74]">隨機生成版本</h3>
                      <p className="font-mono-num text-[11px] text-[#8d96a8]">
                        路徑：{getProjectFilePath('roguelike', effectiveRoguelikeId)}
                      </p>
                    </div>
                  </div>
                  <span className="rounded border border-[#e29b38]/50 bg-[#2c2112] px-2 py-0.5 text-[10px] font-bold text-[#f5c77e]">
                    Roguelike 53 層
                  </span>
                </div>

                <p className="text-xs leading-relaxed text-[#b8c0cf]">
                  維持完整 Roguelike 魔塔規則：每局依生成碼隨機生成 1–50 層迷宮（含固定 0/F、25/F、最頂層、最底層），支援簡單／一般難度與分享生成碼。建立後無法切換為固定樓層版本。
                </p>

                <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a1b2]">文件編號（roguelike01 起，建立後鎖定）</span>
                    <input
                      id="input-create-roguelike-id"
                      type="text"
                      value={roguelikeIdInput}
                      onChange={(e) => setRoguelikeIdInput(e.target.value)}
                      placeholder={suggestedRoguelikeId}
                      className="rpg-inset font-mono-num rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a1b2]">專案名稱（建立後可改）</span>
                    <input
                      id="input-create-roguelike-title"
                      type="text"
                      value={roguelikeTitle}
                      onChange={(e) => setRoguelikeTitle(e.target.value)}
                      placeholder={`魔塔 | 隨機生成版 (${effectiveRoguelikeId})`}
                      className="rpg-inset rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                    />
                  </label>
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="text-[11px] text-[#98a1b2]">遊玩窗口標題名字（建立後可改）</span>
                    <input
                      id="input-create-roguelike-play-title"
                      type="text"
                      value={roguelikePlayTitle}
                      onChange={(e) => setRoguelikePlayTitle(e.target.value)}
                      placeholder={DEFAULT_PLAY_WINDOW_TITLE}
                      className="rpg-inset rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                    />
                  </label>
                </div>

                <div className="rpg-inset font-mono-num rounded px-2.5 py-1.5 text-[11px] text-[#98a1b2]">
                  公開遊玩網址：
                  <span className="text-[#f2ca74]">
                    {getProjectPublicPlayUrl('roguelike', effectiveRoguelikeId)}
                  </span>
                </div>
              </div>

              <button
                id="btn-create-roguelike-project"
                type="button"
                disabled={Boolean(busyMessage)}
                onClick={() => void handleCreateRoguelike()}
                className="rpg-btn-gold flex w-full items-center justify-center gap-2 rounded-md py-2.5 text-sm font-bold disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                建立並進入「隨機生成版本」編輯頁
              </button>
            </div>
          </div>
        </section>

        {/* Step 2: Existing projedit/ Projects */}
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#f2ca74]">
              <FolderKanban className="h-4 w-4" />
              已建立的魔塔專案檔案（<code className="text-xs">projedit/</code>）
            </h2>
            <span className="font-mono-num text-xs text-[#8d96a8]">
              共 {projectRegistry.length} 個專案（固定 {fixedProjects.length} · 隨機 {roguelikeProjects.length}）
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Fixed projects */}
            <div className="rpg-panel flex flex-col gap-2.5 rounded-xl p-4">
              <div className="flex items-center justify-between border-b border-[#293142] pb-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#7fe3ab]">
                  <Layers className="h-4 w-4" />
                  固定樓層版本（projedit/play/）
                </span>
                <span className="font-mono-num text-[11px] text-[#8d96a8]">
                  {fixedProjects.length} 份檔案
                </span>
              </div>

              {fixedProjects.length === 0 ? (
                <div className="rpg-inset rounded-lg py-6 text-center text-xs text-[#8d96a8]">
                  尚無固定樓層版本檔案，請於上方建立 play01。
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {fixedProjects.map((entry) => (
                    <ProjectRowCard
                      key={entry.id}
                      entry={entry}
                      syncStatus={projectSyncStatusMap[entry.id]}
                      disabled={Boolean(busyMessage)}
                      confirmingDelete={confirmDeleteId === entry.id}
                      onRequestDelete={() => setConfirmDeleteId(entry.id)}
                      onCancelDelete={() => setConfirmDeleteId(null)}
                      onConfirmDelete={() => void handleDeleteEntry(entry)}
                      onOpen={() => void handleOpenEntry(entry)}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Roguelike projects */}
            <div className="rpg-panel flex flex-col gap-2.5 rounded-xl p-4">
              <div className="flex items-center justify-between border-b border-[#293142] pb-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#f2ca74]">
                  <Dices className="h-4 w-4" />
                  隨機生成版本（系統樣板於 projedit/play/ · 新建於 projedit/roguelike/）
                </span>
                <span className="font-mono-num text-[11px] text-[#8d96a8]">
                  {roguelikeProjects.length} 份檔案
                </span>
              </div>

              {roguelikeProjects.length === 0 ? (
                <div className="rpg-inset rounded-lg py-6 text-center text-xs text-[#8d96a8]">
                  尚無隨機生成版本檔案，請於上方建立 roguelike01。
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {roguelikeProjects.map((entry) => (
                    <ProjectRowCard
                      key={entry.id}
                      entry={entry}
                      syncStatus={projectSyncStatusMap[entry.id]}
                      disabled={Boolean(busyMessage)}
                      confirmingDelete={confirmDeleteId === entry.id}
                      onRequestDelete={() => setConfirmDeleteId(entry.id)}
                      onCancelDelete={() => setConfirmDeleteId(null)}
                      onConfirmDelete={() => void handleDeleteEntry(entry)}
                      onOpen={() => void handleOpenEntry(entry)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

function ProjectRowCard({
  entry,
  syncStatus,
  disabled,
  confirmingDelete,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
  onOpen,
}: {
  entry: ProjectEntryMeta;
  syncStatus?: ProjectSyncStatus;
  disabled: boolean;
  confirmingDelete: boolean;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  onOpen: () => void;
}) {
  const playUrl = getProjectPublicPlayUrl(entry.mode, entry.id);
  const isTemplate = Boolean(entry.isSystemTemplate) || isSystemTemplateId(entry.id);

  return (
    <div
      id={`hub-project-card-${entry.id}`}
      className={`rpg-inset flex flex-wrap items-center justify-between gap-2.5 rounded-lg border p-3 ${
        isTemplate ? 'border-[#d8a94b]/50 bg-[#1a1812]/80' : 'border-transparent'
      }`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono-num rounded border border-[#3a4357] bg-[#1a2130] px-1.5 py-0.5 text-xs font-bold text-[#ebe4d3]">
            {entry.id}
          </span>
          <span className="truncate text-xs font-bold text-[#ebe4d3]">{entry.title}</span>
          {isTemplate ? (
            <span
              id={`badge-system-template-${entry.id}`}
              className="inline-flex items-center gap-1 rounded border border-[#e29b38]/60 bg-[#2e2112] px-1.5 py-0.5 text-[10px] font-bold text-[#f5c77e]"
              title="系統樣板不可刪除、不可儲存或上傳，僅能透過 Antigravity 提出指令修改（外部圖片素材共通可更改）"
            >
              <ShieldCheck className="h-3 w-3" />
              系統樣板 · 不可刪除/儲存
            </span>
          ) : (
            <>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  entry.source === 'repo'
                    ? 'bg-[#1a293a] text-[#7cc4ff]'
                    : 'bg-[#2a2215] text-[#f5c77e]'
                }`}
              >
                {entry.source === 'repo' ? 'projedit 檔案' : '本機暫存'}
              </span>
              {syncStatus && !syncStatus.localSaved && (
                <SyncStatusBadge
                  id={`hub-status-local-${entry.id}`}
                  saved={false}
                  savedLabel="本機已保存"
                  unsavedLabel="本機未保存"
                  title="尚未套用至本機（瀏覽器 IndexedDB）"
                />
              )}
              {syncStatus && !syncStatus.localhostSaved && (
                <SyncStatusBadge
                  id={`hub-status-localhost-${entry.id}`}
                  saved={false}
                  savedLabel="已保存"
                  unsavedLabel="Localhost 未保存"
                  title="尚未保存至 Localhost"
                />
              )}
              {syncStatus && !syncStatus.githubUploaded && (
                <SyncStatusBadge
                  id={`hub-status-github-${entry.id}`}
                  saved={false}
                  savedLabel="已上傳"
                  unsavedLabel="未上傳"
                  title="尚未上傳至 GitHub"
                />
              )}
            </>
          )}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 font-mono-num text-[11px] text-[#8d96a8]">
          <span>{entry.floorCount} 層</span>
          <span>·</span>
          <span>{entry.filePath}</span>
          <span>·</span>
          <a
            href={playUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-[#7dd3fc] hover:underline"
          >
            /{entry.slug}/
            <ExternalLink className="h-2.5 w-2.5" />
          </a>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!isTemplate &&
          (confirmingDelete ? (
            <div className="flex items-center gap-1">
              <button
                id={`btn-confirm-delete-project-${entry.id}`}
                type="button"
                disabled={disabled}
                onClick={onConfirmDelete}
                className="rounded border border-[#e05353] bg-[#5c1c22] px-2 py-1 text-[11px] font-bold text-[#fecaca]"
              >
                確認刪除
              </button>
              <button
                type="button"
                onClick={onCancelDelete}
                className="rpg-btn rounded px-2 py-1 text-[11px]"
              >
                取消
              </button>
            </div>
          ) : (
            <button
              id={`btn-delete-project-${entry.id}`}
              type="button"
              disabled={disabled}
              onClick={onRequestDelete}
              title="刪除此專案（僅刪除本機/Localhost 檔案）"
              className="rpg-btn rounded-md p-1.5 text-[#f58484] hover:border-[#e05353] disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ))}

        <button
          id={`btn-open-project-${entry.id}`}
          type="button"
          disabled={disabled}
          onClick={onOpen}
          className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold disabled:opacity-50"
        >
          <FolderOpen className="h-3.5 w-3.5" />
          {isTemplate ? '檢視 / 試編輯' : '進入編輯'}
        </button>
      </div>
    </div>
  );
}
