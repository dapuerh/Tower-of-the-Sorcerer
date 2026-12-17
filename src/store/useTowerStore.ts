import {
  FIXED_BOTTOM_FLOOR_NUMBER,
  FIXED_MAX_NORMAL_FLOOR,
  FIXED_MAX_TOTAL_FLOORS,
  FIXED_MIN_DUNGEON_FLOOR,
  FIXED_TOP_FLOOR_NUMBER,
  formatFloorLabel,
  getProjectMode,
  isBottomFloor,
  isFloorLockedByRandomMode,
  isTopFloor,
} from '../engine/floorLabel';
import { create } from 'zustand';
import { IS_STANDARD_EDITION } from '../config/edition';
import { createDefaultTowerProject } from '../data/defaultTower';
import {
  buildProjectEntryMeta,
  createBlankFixedFloor,
  createFixedTowerProject,
  createRoguelikeTowerProject,
  getNextProjectId,
  isSystemTemplateId,
  isSystemTemplateProject,
  normalizeProjectId,
} from '../data/projectFactory';
import {
  advanceBattleStep,
  finalizeBattleDefeat,
  finalizeBattleRetreat,
  finalizeBattleVictory,
  startBattleSession,
} from '../engine/battle';
import {
  clampCritDamage,
  clampCritRate,
  computeHeroBaseDamage,
  getCombatThresholds,
  getEffectiveHeroCombatStats,
} from '../engine/combat';
import {
  advanceEventDialogue,
  applyVariableChanges,
  finalizeEventSession,
  isNpcVisible,
  selectEventChoice,
  startEventSession,
} from '../engine/events';
import {
  applyPoisonStep,
  attemptMove,
  cloneGrid,
  createInitialRuntime,
  purchaseShopCurePoison,
  purchaseShopCureWeaken,
  purchaseShopUpgrade,
  teleportToFloor,
} from '../engine/gameLogic';
import { applyAutoOpenIronGates } from '../engine/gates';
import {
  deleteLocalProjectFromIdb,
  getSaveSlotsStorageKey,
  loadMergedProjectRegistry,
  loadProjectByEntry,
  loadProjectSaveSlots,
  persistProjectSaveSlots,
  saveLocalProjectToIdb,
  triggerDownloadProjectJson,
  tryDeleteProjectFromDevDisk,
  trySaveProjectToDevDisk,
} from '../engine/projectStorage';
import { parseSeedCode } from '../engine/randomTower';
import {
  computeProjectBalanceHash,
  decodeShareSaveCode,
  encodeShareSaveCode,
  type DecodeShareCodeResult,
} from '../engine/saveCode';
import { resolveCell } from '../engine/tileResolver';
import { validateTowerProject } from '../engine/validator';
import {
  MAX_VARIABLES,
  getNextVariableId,
  isValidVariableId,
  normalizeVariableDefs,
} from '../engine/variables';
import type {
  ActiveEventSession,
  AppMode,
  BattleSession,
  CellId,
  Direction,
  EditorToolMode,
  FloatingEffect,
  GameConfig,
  GameDifficulty,
  GameRuntimeState,
  GridPos,
  HeroStats,
  IndependentEventTemplate,
  ItemDef,
  MonsterDef,
  NpcDef,
  PlayScreen,
  ProjectEntryMeta,
  SaveSlot,
  TowerProjectData,
  TowerProjectMode,
  VariableDef,
} from '../types/schema';

const PROJECT_STORAGE_KEY = 'magic_tower_project_v18';

export interface DeveloperCheatPayload {
  hp: number;
  atk: number;
  def: number;
  critRate: number;
  critDamage: number;
  gold: number;
  exp: number;
  keys: { yellow: number; blue: number; red: number };
  tools: { monsterBook: boolean; teleporter: boolean };
  poisonLevel: 0 | 1 | 2 | 3;
  weakenLevel?: 0 | 1 | 2 | 3;
  extraStatuses: string[];
  targetFloor: number;
  flags?: Record<string, boolean>;
  variables?: Record<string, number>;
}

function loadSavedProject(): TowerProjectData {
  if (IS_STANDARD_EDITION) {
    return createDefaultTowerProject();
  }
  try {
    const raw = localStorage.getItem(PROJECT_STORAGE_KEY);
    if (!raw) return createDefaultTowerProject();
    const parsed = JSON.parse(raw);
    const res = validateTowerProject(parsed);
    if (res.valid && res.data) {
      return res.data;
    }
  } catch {
    // Fallback to built-in default tower
  }
  return createDefaultTowerProject();
}

function getSlotsKeyForProject(project: TowerProjectData): string {
  const mode = getProjectMode(project);
  const id = normalizeProjectId(mode, project.meta.projectId);
  return getSaveSlotsStorageKey(IS_STANDARD_EDITION ? 'standard' : 'developer', mode, id);
}

export interface ProjectSyncStatus {
  localSaved: boolean;
  localhostSaved: boolean;
  githubUploaded: boolean;
}

const SYNC_STATUS_STORAGE_KEY = 'magic_tower_project_sync_status_v1';

const CLEAN_SYNC_STATUS: ProjectSyncStatus = {
  localSaved: true,
  localhostSaved: true,
  githubUploaded: true,
};

function loadSyncStatusMap(): Record<string, ProjectSyncStatus> {
  if (IS_STANDARD_EDITION || typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SYNC_STATUS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<ProjectSyncStatus>>;
    const result: Record<string, ProjectSyncStatus> = {};
    for (const [id, val] of Object.entries(parsed)) {
      if (!val || typeof val !== 'object') continue;
      if (isSystemTemplateId(id)) continue;
      result[id] = {
        localSaved:
          typeof val.localSaved === 'boolean' ? val.localSaved : Boolean(val.localhostSaved),
        localhostSaved: Boolean(val.localhostSaved),
        githubUploaded: Boolean(val.githubUploaded),
      };
    }
    return result;
  } catch {
    return {};
  }
}

function writeSyncStatusMap(map: Record<string, ProjectSyncStatus>): void {
  if (IS_STANDARD_EDITION || typeof localStorage === 'undefined') return;
  try {
    const filtered: Record<string, ProjectSyncStatus> = {};
    for (const [id, val] of Object.entries(map)) {
      if (isSystemTemplateId(id)) continue;
      filtered[id] = val;
    }
    localStorage.setItem(SYNC_STATUS_STORAGE_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore storage errors
  }
}

function getNormalizedProjectId(project: TowerProjectData): string {
  const mode = getProjectMode(project);
  return normalizeProjectId(mode, project.meta.projectId, true);
}

let projectDirtyListener: ((project: TowerProjectData) => void) | null = null;

function persistProject(project: TowerProjectData, markDirty = true): void {
  if (markDirty && !IS_STANDARD_EDITION) {
    projectDirtyListener?.(project);
  }
  // 系統樣板（play00 / roguelike00）僅允許在記憶體中試編輯，絕不寫入本機或磁碟
  if (isSystemTemplateProject(project)) return;
  if (!IS_STANDARD_EDITION) {
    void saveLocalProjectToIdb(project);
  }
  try {
    const serialized = JSON.stringify(project);
    if (serialized.length < 1_500_000) {
      localStorage.setItem(PROJECT_STORAGE_KEY, serialized);
    }
  } catch {
    // 1010 層大專案已透過 IndexedDB 暫存，略過 localStorage 容量上限
  }
}

function loadSaveSlotsSync(project: TowerProjectData): Record<number, SaveSlot> {
  try {
    const key = getSlotsKeyForProject(project);
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    return JSON.parse(raw) as Record<number, SaveSlot>;
  } catch {
    return {};
  }
}

function persistSaveSlotsForProject(
  project: TowerProjectData,
  slots: Record<number, SaveSlot>,
): void {
  const key = getSlotsKeyForProject(project);
  void persistProjectSaveSlots(key, slots);
}

function upsertRegistryEntry(
  registry: ProjectEntryMeta[],
  entry: ProjectEntryMeta,
): ProjectEntryMeta[] {
  const next = registry.filter((item) => item.id !== entry.id);
  next.push(entry);
  return next.sort((a, b) => {
    const aTpl = a.isSystemTemplate || isSystemTemplateId(a.id) ? 0 : 1;
    const bTpl = b.isSystemTemplate || isSystemTemplateId(b.id) ? 0 : 1;
    if (aTpl !== bTpl) return aTpl - bTpl;
    if (a.mode !== b.mode) return a.mode === 'fixed' ? -1 : 1;
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });
}

interface TowerStore {
  project: TowerProjectData;
  runtime: GameRuntimeState;
  saveSlots: Record<number, SaveSlot>;

  // Multi-project Hub & projedit management
  activeProjectMeta: ProjectEntryMeta;
  projectRegistry: ProjectEntryMeta[];
  projectSyncStatus: ProjectSyncStatus;
  projectSyncStatusMap: Record<string, ProjectSyncStatus>;
  markProjectGithubUploaded: (projectId?: string) => void;
  hasEnteredDevProject: boolean;
  isPortableExeModalOpen: boolean;
  setPortableExeModalOpen: (open: boolean) => void;
  refreshProjectRegistry: () => Promise<void>;
  createNewProject: (
    mode: TowerProjectMode,
    options?: {
      projectId?: string;
      title?: string;
      playTitle?: string;
      totalFloors?: number;
      dungeonFloors?: number;
    },
  ) => Promise<void>;
  openProjectEntry: (entry: ProjectEntryMeta) => Promise<boolean>;
  openImportedProjectFile: (jsonString: string) => Promise<{ ok: boolean; errors: string[] }>;
  deleteProjectEntry: (entry: ProjectEntryMeta) => Promise<{ ok: boolean; message: string }>;
  returnToProjectHub: () => void;
  updateProjectMeta: (patch: { title?: string; playTitle?: string }) => void;
  applyActiveProjectToLocalStorage: () => Promise<{
    ok: boolean;
    message: string;
    blocked?: boolean;
    project?: TowerProjectData;
  }>;
  saveActiveProjectToLocalhost: () => Promise<{
    ok: boolean;
    diskSaved: boolean;
    filePath?: string;
    message: string;
    blocked?: boolean;
    project?: TowerProjectData;
  }>;
  saveActiveProjectToLocal: () => Promise<{
    ok: boolean;
    fileName: string;
    diskSaved: boolean;
    blocked?: boolean;
    message?: string;
  }>;

  // Navigation & UI overlays
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  playScreen: PlayScreen;
  selectedDifficulty: GameDifficulty;
  setSelectedDifficulty: (difficulty: GameDifficulty) => void;
  startNewGame: (difficulty?: GameDifficulty) => void;
  startGameWithSeed: (seedCode: string, difficulty?: GameDifficulty) => boolean;
  returnToTitle: () => void;
  exitGame: () => void;
  isMonsterBookOpen: boolean;
  setMonsterBookOpen: (open: boolean) => void;
  isShopOpen: boolean;
  setShopOpen: (open: boolean) => void;
  isSaveLoadOpen: boolean;
  saveLoadMode: 'save' | 'load';
  setSaveLoadOpen: (open: boolean, tab?: 'save' | 'load') => void;
  isTeleporterOpen: boolean;
  setTeleporterOpen: (open: boolean) => void;
  isJsonModalOpen: boolean;
  setJsonModalOpen: (open: boolean) => void;
  isAssetModalOpen: boolean;
  setAssetModalOpen: (open: boolean) => void;
  isVariableListOpen: boolean;
  setVariableListOpen: (open: boolean) => void;

  // Visual combat feedback & live battle / event sessions
  effects: FloatingEffect[];
  combatFlash: { floor: number; pos: GridPos; until: number } | null;
  activeBattle: BattleSession | null;
  activeEvent: ActiveEventSession | null;

  // Editor state
  editingFloorNumber: number;
  setEditingFloorNumber: (floorNumber: number) => void;
  editorTool: EditorToolMode;
  setEditorTool: (tool: EditorToolMode) => void;
  selectedEditorEventId: string | null;
  setSelectedEditorEventId: (npcId: string | null) => void;

  // Play Mode actions
  pendingHiddenFloorEntry: { dx: number; dy: number; targetFloor: number } | null;
  confirmHiddenFloorEntry: () => void;
  cancelHiddenFloorEntry: () => void;
  aiSpectateMode: 'off' | 'running' | 'paused';
  aiSpectateSpeed: 'normal' | 'fast';
  aiStatusText: string;
  startAiAutoPlay: () => void;
  togglePauseAiAutoPlay: () => void;
  stopAiAutoPlay: () => void;
  setAiSpectateSpeed: (speed: 'normal' | 'fast') => void;
  setAiStatusText: (text: string) => void;
  moveHero: (dx: number, dy: number) => void;
  advanceActiveEvent: () => void;
  chooseActiveEventOption: (choiceId: string) => void;
  closeActiveEvent: () => void;
  stepBattle: () => void;
  retreatBattle: () => void;
  finishBattle: () => void;
  showWarningMessage: (text: string) => void;
  applyDeveloperCheat: (payload: DeveloperCheatPayload) => void;
  setRuntimeVariables: (values: Record<string, number>) => void;
  restartGame: () => void;
  restartGameSameSeed: () => void;
  teleportFloor: (floorNumber: number) => void;
  buyShopStat: (stat: 'hp' | 'atk' | 'def') => void;
  buyShopCurePoison: () => void;
  buyShopCureWeaken: () => void;
  startQuickTest: (floorNumber: number, heroStats: HeroStats) => void;

  // Save / Load actions
  shareCodeAlert: { title: string; message: string; detail?: string } | null;
  dismissShareCodeAlert: () => void;
  saveToSlot: (slotId: number) => void;
  ensureSlotSaveCode: (slotId: number) => Promise<string | null>;
  loadFromSlot: (slotId: number) => void;
  loadFromShareCode: (rawInput: string) => Promise<DecodeShareCodeResult>;
  deleteSlot: (slotId: number) => void;

  // Editor actions (with live sync to Play Mode!)
  paintCell: (floorNumber: number, x: number, y: number, cellId: CellId) => void;
  placeIndependentEvent: (
    floorNumber: number,
    x: number,
    y: number,
    template: IndependentEventTemplate,
  ) => NpcDef | null;
  createIndependentNpc: (template: IndependentEventTemplate, customName?: string) => NpcDef;
  upsertNpc: (npc: NpcDef) => void;
  deleteNpc: (npcId: string) => void;
  upsertVariable: (
    variable: VariableDef,
    previousName?: string,
  ) => { ok: boolean; id?: string; error?: string };
  deleteVariable: (name: string) => void;
  setStartPos: (floorNumber: number, pos: GridPos) => void;
  setFloorStairPos: (floorNumber: number, which: 'upStairPos' | 'downStairPos', pos: GridPos) => void;
  addFloor: (name?: string) => void;
  deleteFloor: (floorNumber: number) => void;
  renameFloor: (floorNumber: number, name: string) => void;
  addFixedNormalFloor: () => void;
  removeLastFixedNormalFloor: () => void;
  setFixedNormalFloorCount: (normalCount: number) => void;
  addFixedDungeonFloor: () => void;
  removeDeepestFixedDungeonFloor: () => void;
  toggleFixedSpecialFloor: (which: 'top' | 'bottom') => void;
  updateConfig: (updater: (prev: GameConfig) => GameConfig) => void;

  // Monster & Item Manager CRUD actions (with live sync!)
  upsertMonster: (monster: MonsterDef) => void;
  duplicateMonster: (monsterId: string) => MonsterDef | null;
  deleteMonster: (monsterId: string) => void;
  upsertItem: (item: ItemDef) => void;

  // Project JSON Import / Save / Remote Sync / Reset
  importProjectJson: (jsonString: string) => { ok: boolean; errors: string[] };
  applyAndSaveProject: () => TowerProjectData;
  hydrateFromRemoteProject: (rawData: unknown) => boolean;
  resetToDefaultProject: () => void;
}

const initialProject = loadSavedProject();
const initialProjectMeta = buildProjectEntryMeta(initialProject, 'local');
const initialRuntime = createInitialRuntime(initialProject);
const initialSaves = loadSaveSlotsSync(initialProject);
const initialSyncStatusMap = loadSyncStatusMap();
const initialSyncStatus =
  initialSyncStatusMap[initialProjectMeta.id] ?? { ...CLEAN_SYNC_STATUS };

export const useTowerStore = create<TowerStore>((set, get) => ({
  project: initialProject,
  runtime: initialRuntime,
  saveSlots: initialSaves,
  activeProjectMeta: initialProjectMeta,
  projectRegistry: [],
  projectSyncStatus: initialSyncStatus,
  projectSyncStatusMap: initialSyncStatusMap,
  markProjectGithubUploaded: (overrideProjectId) => {
    const { project, projectSyncStatusMap, projectSyncStatus } = get();
    const targetId = overrideProjectId?.trim().toLowerCase() || getNormalizedProjectId(project);
    if (isSystemTemplateId(targetId)) return;
    const prev = projectSyncStatusMap[targetId] ?? {
      localSaved: projectSyncStatus.localSaved,
      localhostSaved: projectSyncStatus.localhostSaved,
      githubUploaded: false,
    };
    const nextEntry: ProjectSyncStatus = { ...prev, githubUploaded: true };
    const nextMap = { ...projectSyncStatusMap, [targetId]: nextEntry };
    writeSyncStatusMap(nextMap);
    const isCurrent = getNormalizedProjectId(project) === targetId;
    set({
      projectSyncStatusMap: nextMap,
      ...(isCurrent ? { projectSyncStatus: nextEntry } : {}),
    });
  },
  hasEnteredDevProject: IS_STANDARD_EDITION,
  isPortableExeModalOpen: false,
  setPortableExeModalOpen: (open) =>
    set({ isPortableExeModalOpen: IS_STANDARD_EDITION ? false : open }),
  refreshProjectRegistry: async () => {
    const list = await loadMergedProjectRegistry();
    set({ projectRegistry: list });
  },
  createNewProject: async (projectMode, options) => {
    const existingIds = get().projectRegistry.map((e) => e.id);
    const desiredId = options?.projectId?.trim()
      ? normalizeProjectId(projectMode, options.projectId, false)
      : getNextProjectId(projectMode, existingIds);
    const created =
      projectMode === 'fixed'
        ? createFixedTowerProject({
            projectId: desiredId,
            title: options?.title,
            playTitle: options?.playTitle,
            totalFloors: options?.totalFloors,
            dungeonFloors: options?.dungeonFloors,
            allowSystemTemplate: false,
          })
        : createRoguelikeTowerProject({
            projectId: desiredId,
            title: options?.title,
            playTitle: options?.playTitle,
            allowSystemTemplate: false,
          });
    const meta = await saveLocalProjectToIdb(created);
    const disk = await trySaveProjectToDevDisk(created);
    persistProject(created, false);
    const createdStatus: ProjectSyncStatus = {
      localSaved: true,
      localhostSaved: disk.ok,
      githubUploaded: false,
    };
    const nextStatusMap = { ...get().projectSyncStatusMap, [meta.id]: createdStatus };
    writeSyncStatusMap(nextStatusMap);
    const isolatedSaves = await loadProjectSaveSlots(getSlotsKeyForProject(created));
    const startFloor =
      created.floors.find((f) => f.floorNumber === 0)?.floorNumber ??
      created.floors[0]?.floorNumber ??
      0;

    set((s) => ({
      project: created,
      activeProjectMeta: { ...meta, source: disk.ok ? 'repo' : 'local' },
      projectRegistry: upsertRegistryEntry(s.projectRegistry, {
        ...meta,
        source: disk.ok ? 'repo' : 'local',
      }),
      projectSyncStatus: createdStatus,
      projectSyncStatusMap: nextStatusMap,
      runtime: createInitialRuntime(created),
      saveSlots: isolatedSaves,
      hasEnteredDevProject: true,
      mode: 'editor',
      playScreen: 'title',
      editingFloorNumber: startFloor,
      selectedEditorEventId: null,
      activeBattle: null,
      activeEvent: null,
      pendingHiddenFloorEntry: null,
      isShopOpen: false,
      isSaveLoadOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      effects: [],
      combatFlash: null,
    }));
  },
  openProjectEntry: async (entry) => {
    const rawLoaded = await loadProjectByEntry(entry);
    if (!rawLoaded) return false;
    const loaded: TowerProjectData =
      rawLoaded.variables && rawLoaded.variables.length > 0
        ? { ...rawLoaded, variables: normalizeVariableDefs(rawLoaded.variables) }
        : rawLoaded;
    const isTemplate =
      Boolean(entry.isSystemTemplate) ||
      isSystemTemplateId(entry.id) ||
      isSystemTemplateProject(loaded);
    const meta = buildProjectEntryMeta(loaded, isTemplate ? 'repo' : entry.source ?? 'local');
    const storedStatus = isTemplate ? null : get().projectSyncStatusMap[meta.id];
    const resolvedStatus: ProjectSyncStatus = isTemplate
      ? { ...CLEAN_SYNC_STATUS }
      : storedStatus ??
        (entry.source === 'repo'
          ? { localSaved: true, localhostSaved: true, githubUploaded: true }
          : { localSaved: true, localhostSaved: false, githubUploaded: false });
    const isolatedSaves = await loadProjectSaveSlots(getSlotsKeyForProject(loaded));
    const startFloor =
      loaded.floors.find((f) => f.floorNumber === 0)?.floorNumber ??
      loaded.floors[0]?.floorNumber ??
      0;
    set((s) => ({
      project: loaded,
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(s.projectRegistry, meta),
      projectSyncStatus: resolvedStatus,
      runtime: createInitialRuntime(loaded),
      saveSlots: isolatedSaves,
      hasEnteredDevProject: true,
      mode: 'editor',
      playScreen: 'title',
      editingFloorNumber: startFloor,
      selectedEditorEventId: null,
      activeBattle: null,
      activeEvent: null,
      pendingHiddenFloorEntry: null,
      isShopOpen: false,
      isSaveLoadOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      effects: [],
      combatFlash: null,
    }));
    return true;
  },
  openImportedProjectFile: async (jsonString) => {
    try {
      const parsed = JSON.parse(jsonString);
      const res = validateTowerProject(parsed);
      if (!res.valid || !res.data) {
        return { ok: false, errors: res.errors };
      }
      let loaded = res.data;
      // 若匯入的 JSON 編號為系統樣板（play00 / roguelike00），自動分配下一個使用者編號避免覆寫樣板
      if (isSystemTemplateProject(loaded)) {
        const mode = getProjectMode(loaded);
        const existingIds = get().projectRegistry.map((e) => e.id);
        const nextId = getNextProjectId(mode, existingIds);
        loaded = {
          ...loaded,
          meta: {
            ...loaded.meta,
            projectId: nextId,
            isSystemTemplate: false,
            updatedAt: new Date().toISOString(),
          },
        };
      }
      const meta = await saveLocalProjectToIdb(loaded);
      const disk = await trySaveProjectToDevDisk(loaded);
      persistProject(loaded, false);
      const importedStatus: ProjectSyncStatus = {
        localSaved: true,
        localhostSaved: disk.ok,
        githubUploaded: false,
      };
      const nextStatusMap = { ...get().projectSyncStatusMap, [meta.id]: importedStatus };
      writeSyncStatusMap(nextStatusMap);
      const isolatedSaves = await loadProjectSaveSlots(getSlotsKeyForProject(loaded));
      const startFloor =
        loaded.floors.find((f) => f.floorNumber === 0)?.floorNumber ??
        loaded.floors[0]?.floorNumber ??
        0;
      set((s) => ({
        project: loaded,
        activeProjectMeta: { ...meta, source: disk.ok ? 'repo' : 'local' },
        projectRegistry: upsertRegistryEntry(s.projectRegistry, {
          ...meta,
          source: disk.ok ? 'repo' : 'local',
        }),
        projectSyncStatus: importedStatus,
        projectSyncStatusMap: nextStatusMap,
        runtime: createInitialRuntime(loaded),
        saveSlots: isolatedSaves,
        hasEnteredDevProject: true,
        mode: 'editor',
        playScreen: 'title',
        editingFloorNumber: startFloor,
        selectedEditorEventId: null,
        activeBattle: null,
        activeEvent: null,
        pendingHiddenFloorEntry: null,
        isShopOpen: false,
        isSaveLoadOpen: false,
        isTeleporterOpen: false,
        isMonsterBookOpen: false,
        effects: [],
        combatFlash: null,
      }));
      return { ok: true, errors: [] };
    } catch (e) {
      return {
        ok: false,
        errors: [`JSON 語法解析失敗：${e instanceof Error ? e.message : String(e)}`],
      };
    }
  },
  deleteProjectEntry: async (entry) => {
    if (entry.isSystemTemplate || isSystemTemplateId(entry.id)) {
      return { ok: false, message: '系統樣板（play00 / roguelike00）不可刪除。' };
    }
    await deleteLocalProjectFromIdb(entry.id);
    await tryDeleteProjectFromDevDisk(entry);
    const nextStatusMap = { ...get().projectSyncStatusMap };
    delete nextStatusMap[entry.id];
    writeSyncStatusMap(nextStatusMap);
    set((s) => ({
      projectRegistry: s.projectRegistry.filter((item) => item.id !== entry.id),
      projectSyncStatusMap: nextStatusMap,
    }));
    await get().refreshProjectRegistry();
    return { ok: true, message: `已刪除專案 ${entry.id}。` };
  },
  returnToProjectHub: () => {
    if (IS_STANDARD_EDITION) return;
    set({
      hasEnteredDevProject: false,
      aiSpectateMode: 'off',
      aiStatusText: '',
      activeBattle: null,
      activeEvent: null,
      isShopOpen: false,
      isSaveLoadOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      isJsonModalOpen: false,
      isAssetModalOpen: false,
      isVariableListOpen: false,
      isPortableExeModalOpen: false,
    });
    void get().refreshProjectRegistry();
  },
  updateProjectMeta: (patch) => {
    const { project, projectRegistry } = get();
    const isTemplate = isSystemTemplateProject(project);
    const nextProject: TowerProjectData = {
      ...project,
      meta: {
        ...project.meta,
        // 文件編號（projectId）、模式（projectMode）與樣板標記永遠鎖定，不允許更改
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.playTitle !== undefined ? { playTitle: patch.playTitle } : {}),
        updatedAt: new Date().toISOString(),
      },
    };
    persistProject(nextProject);
    const meta = buildProjectEntryMeta(nextProject, isTemplate ? 'repo' : 'local');
    set({
      project: nextProject,
      activeProjectMeta: meta,
      ...(isTemplate ? {} : { projectRegistry: upsertRegistryEntry(projectRegistry, meta) }),
    });
  },
  applyActiveProjectToLocalStorage: async () => {
    const current = get().project;
    if (isSystemTemplateProject(current)) {
      return {
        ok: false,
        blocked: true,
        message: '系統樣板（play00 / roguelike00）不允許儲存，僅能透過 Antigravity 提出指令修改。',
      };
    }
    const stamped = get().applyAndSaveProject();
    const meta = await saveLocalProjectToIdb(stamped);
    const prevStatus = get().projectSyncStatusMap[meta.id] ?? get().projectSyncStatus;
    const nextStatus: ProjectSyncStatus = {
      localSaved: true,
      localhostSaved: prevStatus.localhostSaved,
      githubUploaded: prevStatus.githubUploaded,
    };
    const nextStatusMap = { ...get().projectSyncStatusMap, [meta.id]: nextStatus };
    writeSyncStatusMap(nextStatusMap);
    set((s) => ({
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(s.projectRegistry, meta),
      projectSyncStatus: nextStatus,
      projectSyncStatusMap: nextStatusMap,
    }));
    return {
      ok: true,
      project: stamped,
      message: '已套用並保存至本機（瀏覽器 IndexedDB）！',
    };
  },
  saveActiveProjectToLocalhost: async () => {
    const current = get().project;
    if (isSystemTemplateProject(current)) {
      return {
        ok: false,
        diskSaved: false,
        blocked: true,
        message: '系統樣板（play00 / roguelike00）不允許儲存，僅能透過 Antigravity 提出指令修改。',
      };
    }
    const mode = getProjectMode(current);
    const projectId = normalizeProjectId(mode, current.meta.projectId, false);
    const stamped: TowerProjectData = {
      ...current,
      meta: {
        ...current.meta,
        projectId,
        projectMode: mode,
        updatedAt: new Date().toISOString(),
      },
      config: {
        ...current.config,
        randomMode: mode === 'roguelike',
      },
    };
    const disk = await trySaveProjectToDevDisk(stamped);
    const meta = buildProjectEntryMeta(stamped, disk.ok ? 'repo' : get().activeProjectMeta.source ?? 'local');
    const prevStatus = get().projectSyncStatusMap[meta.id] ?? get().projectSyncStatus;
    const nextStatus: ProjectSyncStatus = {
      localSaved: prevStatus.localSaved,
      localhostSaved: disk.ok,
      githubUploaded: prevStatus.githubUploaded,
    };
    const nextStatusMap = { ...get().projectSyncStatusMap, [meta.id]: nextStatus };
    writeSyncStatusMap(nextStatusMap);
    set((s) => ({
      project: stamped,
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(s.projectRegistry, meta),
      projectSyncStatus: nextStatus,
      projectSyncStatusMap: nextStatusMap,
    }));
    if (disk.ok) {
      return {
        ok: true,
        diskSaved: true,
        filePath: disk.filePath,
        project: stamped,
        message: `已成功保存至 Localhost（${disk.filePath}）！`,
      };
    }
    return {
      ok: false,
      diskSaved: false,
      filePath: meta.filePath,
      project: stamped,
      message: disk.error
        ? `Localhost 寫入失敗（${disk.error}）。`
        : '目前無法連線至 Localhost 伺服器（線上版環境），請使用「套用至本機」或「上傳至 GitHub」。',
    };
  },
  saveActiveProjectToLocal: async () => {
    const current = get().project;
    if (isSystemTemplateProject(current)) {
      return {
        ok: false,
        fileName: '',
        diskSaved: false,
        blocked: true,
        message: '系統樣板（play00 / roguelike00）不允許儲存，僅能透過 Antigravity 提出指令修改。',
      };
    }
    const mode = getProjectMode(current);
    const projectId = normalizeProjectId(mode, current.meta.projectId, false);
    const stamped: TowerProjectData = {
      ...current,
      meta: {
        ...current.meta,
        projectId,
        projectMode: mode,
        updatedAt: new Date().toISOString(),
      },
      config: {
        ...current.config,
        randomMode: mode === 'roguelike',
      },
    };
    const fileName = triggerDownloadProjectJson(stamped);
    return {
      ok: true,
      fileName,
      diskSaved: false,
      message: `已匯出下載 ${fileName}`,
    };
  },
  shareCodeAlert: null,
  dismissShareCodeAlert: () => set({ shareCodeAlert: null }),

  mode: 'play',
  setMode: (mode) => set({ mode: IS_STANDARD_EDITION ? 'play' : mode }),
  playScreen: 'title',
  selectedDifficulty: 'normal',
  setSelectedDifficulty: (selectedDifficulty) => set({ selectedDifficulty }),
  startNewGame: (overrideDifficulty) => {
    const { project, selectedDifficulty } = get();
    const difficulty = overrideDifficulty ?? selectedDifficulty;
    set({
      selectedDifficulty: difficulty,
      runtime: createInitialRuntime(project, { difficulty }),
      mode: 'play',
      playScreen: 'playing',
      activeBattle: null,
      isShopOpen: false,
      isSaveLoadOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      effects: [],
      combatFlash: null,
    });
  },
  startGameWithSeed: (seedCode, overrideDifficulty) => {
    const parsed = parseSeedCode(seedCode);
    if (!parsed) return false;
    const { project, selectedDifficulty } = get();
    const difficulty = overrideDifficulty ?? selectedDifficulty;
    const diffLabel = difficulty === 'easy' ? '簡單' : '一般';
    const nextRuntime = createInitialRuntime(project, {
      seed: parsed.numericSeed,
      difficulty,
    });
    set({
      selectedDifficulty: difficulty,
      runtime: {
        ...nextRuntime,
        lastMessage: {
          id: Date.now(),
          text: `已依【${diffLabel}難度】與生成碼（${parsed.normalizedCode}）載入魔塔佈局，正位於 0/F。`,
          tone: 'success',
        },
      },
      mode: 'play',
      playScreen: 'playing',
      activeBattle: null,
      activeEvent: null,
      pendingHiddenFloorEntry: null,
      isShopOpen: false,
      isSaveLoadOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      effects: [],
      combatFlash: null,
    });
    return true;
  },
  returnToTitle: () =>
    set({
      mode: 'play',
      playScreen: 'title',
      activeBattle: null,
      activeEvent: null,
      isShopOpen: false,
      isSaveLoadOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
    }),
  exitGame: () => {
    try {
      window.close();
    } catch {
      // Browser may block closing tabs not opened via script; fallback to exited screen
    }
    set({
      mode: 'play',
      playScreen: 'exited',
      activeBattle: null,
      activeEvent: null,
      isShopOpen: false,
      isSaveLoadOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
    });
  },
  isMonsterBookOpen: false,
  setMonsterBookOpen: (open) => set({ isMonsterBookOpen: open }),
  isShopOpen: false,
  setShopOpen: (open) => set({ isShopOpen: open }),
  isSaveLoadOpen: false,
  saveLoadMode: 'save',
  setSaveLoadOpen: (open, tab) =>
    set((s) => ({
      isSaveLoadOpen: open,
      saveLoadMode: tab ?? s.saveLoadMode,
    })),
  isTeleporterOpen: false,
  setTeleporterOpen: (open) => set({ isTeleporterOpen: open }),
  isJsonModalOpen: false,
  setJsonModalOpen: (open) => set({ isJsonModalOpen: IS_STANDARD_EDITION ? false : open }),
  isAssetModalOpen: false,
  setAssetModalOpen: (open) => set({ isAssetModalOpen: IS_STANDARD_EDITION ? false : open }),
  isVariableListOpen: false,
  setVariableListOpen: (open) => set({ isVariableListOpen: IS_STANDARD_EDITION ? false : open }),

  effects: [],
  combatFlash: null,
  activeBattle: null,
  activeEvent: null,
  pendingHiddenFloorEntry: null,
  aiSpectateMode: 'off',
  aiSpectateSpeed: 'normal',
  aiStatusText: '',

  editingFloorNumber: initialProject.floors[0]?.floorNumber ?? 1,
  setEditingFloorNumber: (floorNumber) => set({ editingFloorNumber: floorNumber }),
  editorTool: { kind: 'paint', cellId: 'wall' },
  setEditorTool: (tool) => set({ editorTool: tool }),
  selectedEditorEventId: null,
  setSelectedEditorEventId: (selectedEditorEventId) => set({ selectedEditorEventId }),

  startAiAutoPlay: () => {
    if (IS_STANDARD_EDITION) return;
    const { playScreen, runtime } = get();
    if (playScreen !== 'playing' || runtime.status !== 'playing') return;
    set({
      mode: 'play',
      aiSpectateMode: 'running',
      aiStatusText: '正在規劃精準攻略路線…',
      isMonsterBookOpen: false,
      isTeleporterOpen: false,
      isSaveLoadOpen: false,
      isJsonModalOpen: false,
      isAssetModalOpen: false,
      isVariableListOpen: false,
    });
  },

  togglePauseAiAutoPlay: () => {
    const { aiSpectateMode } = get();
    if (aiSpectateMode === 'off') return;
    set({
      aiSpectateMode: aiSpectateMode === 'running' ? 'paused' : 'running',
      aiStatusText: aiSpectateMode === 'running' ? '已暫停 AI 自動遊玩' : '繼續執行精準路線攻略…',
    });
  },

  stopAiAutoPlay: () => {
    if (get().aiSpectateMode === 'off') return;
    set({ aiSpectateMode: 'off', aiStatusText: '' });
  },

  setAiSpectateSpeed: (aiSpectateSpeed) => set({ aiSpectateSpeed }),

  setAiStatusText: (aiStatusText) => set({ aiStatusText }),

  cancelHiddenFloorEntry: () => set({ pendingHiddenFloorEntry: null }),

  confirmHiddenFloorEntry: () => {
    const { pendingHiddenFloorEntry, runtime, project, effects } = get();
    if (!pendingHiddenFloorEntry) return;
    const { dx, dy } = pendingHiddenFloorEntry;
    const outcome = attemptMove(runtime, project, dx, dy);
    const now = Date.now();
    const nextEffects = outcome.effect
      ? [...effects.filter((e) => now - e.createdAt < 900), outcome.effect]
      : effects.filter((e) => now - e.createdAt < 900);
    set({
      pendingHiddenFloorEntry: null,
      runtime: outcome.runtime,
      isTeleporterOpen: false,
      effects: nextEffects,
      combatFlash: outcome.combatFlashPos
        ? { floor: outcome.runtime.currentFloor, pos: outcome.combatFlashPos, until: now + 220 }
        : get().combatFlash,
    });
  },

  moveHero: (dx, dy) => {
    const { runtime, project, effects, activeBattle, activeEvent, pendingHiddenFloorEntry } = get();
    if (activeBattle || activeEvent || pendingHiddenFloorEntry || runtime.status !== 'playing') return;

    const currentGrid = runtime.floorGrids[runtime.currentFloor];
    if (currentGrid) {
      const nx = runtime.hero.pos.x + dx;
      const ny = runtime.hero.pos.y + dy;
      if (ny >= 0 && ny < currentGrid.length && nx >= 0 && nx < currentGrid[0].length) {
        const resolved = resolveCell(currentGrid[ny][nx], project);
        const facing: Direction =
          dy < 0 ? 'up' : dy > 0 ? 'down' : dx < 0 ? 'left' : 'right';

        // 進入最底層前先彈出警告確認視窗
        if (resolved.kind === 'stairs_down') {
          const sortedFloors = [...project.floors].sort((a, b) => a.floorNumber - b.floorNumber);
          const currentIdx = sortedFloors.findIndex((f) => f.floorNumber === runtime.currentFloor);
          const targetFloorDef = sortedFloors[currentIdx - 1];
          if (
            targetFloorDef &&
            (isBottomFloor(targetFloorDef.floorNumber, project) || targetFloorDef.hidden)
          ) {
            set({
              runtime: {
                ...runtime,
                hero: { ...runtime.hero, facing },
              },
              pendingHiddenFloorEntry: {
                dx,
                dy,
                targetFloor: targetFloorDef.floorNumber,
              },
            });
            return;
          }
        }

        // 獨立 NPC 或 空白事件（若未達現身條件則直接視同地板走過）
        if (resolved.kind === 'npc' && isNpcVisible(resolved.npc, runtime)) {
          const { npc } = resolved;
          const isBlankEvent = npc.eventKind === 'blank_event';
          const now = Date.now();
          let steppedRuntime: GameRuntimeState = {
            ...runtime,
            hero: {
              ...runtime.hero,
              facing,
              ...(isBlankEvent ? { pos: { x: nx, y: ny } } : {}),
            },
          };
          let stepEffect: FloatingEffect | undefined;

          // 踩中空白事件算移動一步，需套用中毒每步扣血判定
          if (isBlankEvent) {
            const poisonLevel = (runtime.hero.statuses?.poisonLevel ?? 0) as 0 | 1 | 2 | 3;
            const poisonApplied = applyPoisonStep(
              { runtime: steppedRuntime },
              project,
              poisonLevel,
            );
            steppedRuntime = poisonApplied.runtime;
            stepEffect = poisonApplied.effect;
            if (steppedRuntime.status !== 'playing') {
              const nextEffects = stepEffect
                ? [...effects.filter((e) => now - e.createdAt < 900), stepEffect]
                : effects.filter((e) => now - e.createdAt < 900);
              set({ runtime: steppedRuntime, effects: nextEffects });
              return;
            }
          }

          const started = startEventSession(
            steppedRuntime,
            project,
            runtime.currentFloor,
            { x: nx, y: ny },
            facing,
            npc,
            isBlankEvent,
          );
          const combinedEffects = [...effects.filter((e) => now - e.createdAt < 900)];
          if (stepEffect) combinedEffects.push(stepEffect);
          if (started.effect) combinedEffects.push(started.effect);

          set({
            runtime: started.runtime,
            activeEvent: started.activeEvent,
            effects: combinedEffects,
          });
          return;
        }

        if (resolved.kind === 'monster') {
          const monster = resolved.monster;
          const thresholds = getCombatThresholds(project.config);
          const effHero = getEffectiveHeroCombatStats(runtime.hero);
          const heroDmg = computeHeroBaseDamage(
            effHero.atk,
            monster.def,
            monster.traits,
            thresholds.atkThreshold,
          );

          if (heroDmg === 0) {
            const now = Date.now();
            const minNeededAtk = Math.max(1, monster.def - thresholds.atkThreshold);
            set({
              runtime: {
                ...runtime,
                hero: { ...runtime.hero, facing },
                lastMessage: {
                  id: now,
                  text: `無法破防【${monster.name}】！（需有效攻擊 ≥ ${minNeededAtk}）`,
                  tone: 'warning',
                },
              },
              effects: [
                ...effects.filter((e) => now - e.createdAt < 900),
                {
                  id: now,
                  floor: runtime.currentFloor,
                  pos: { x: nx, y: ny },
                  text: '無法破防',
                  color: '#e05353',
                  createdAt: now,
                },
              ],
            });
            return;
          }

          const session = startBattleSession(runtime, { x: nx, y: ny }, facing, monster, project);
          set({
            runtime: {
              ...runtime,
              hero: { ...runtime.hero, facing },
              lastMessage: {
                id: Date.now(),
                text: `遭遇【${monster.name}】，進入戰鬥！按 Q 可中途撤退（已損血量不歸還）。`,
                tone: 'combat',
              },
            },
            activeBattle: session,
          });
          return;
        }
      }
    }

    const outcome = attemptMove(runtime, project, dx, dy);
    const now = Date.now();
    const nextEffects = outcome.effect
      ? [...effects.filter((e) => now - e.createdAt < 900), outcome.effect]
      : effects.filter((e) => now - e.createdAt < 900);

    set({
      runtime: outcome.runtime,
      isShopOpen: outcome.openShop ? true : get().isShopOpen,
      effects: nextEffects,
      combatFlash: outcome.combatFlashPos
        ? { floor: outcome.runtime.currentFloor, pos: outcome.combatFlashPos, until: now + 220 }
        : get().combatFlash,
    });
  },

  advanceActiveEvent: () => {
    const { activeEvent, runtime, project, effects } = get();
    if (!activeEvent) return;
    const res = advanceEventDialogue(runtime, project, activeEvent);
    const now = Date.now();
    const nextEffects = res.effect
      ? [...effects.filter((e) => now - e.createdAt < 900), res.effect]
      : effects.filter((e) => now - e.createdAt < 900);
    set({
      runtime: res.runtime,
      activeEvent: res.activeEvent,
      effects: nextEffects,
    });
  },

  chooseActiveEventOption: (choiceId) => {
    const { activeEvent, runtime, project, effects } = get();
    if (!activeEvent) return;
    const res = selectEventChoice(runtime, project, activeEvent, choiceId);
    const now = Date.now();
    const nextEffects = res.effect
      ? [...effects.filter((e) => now - e.createdAt < 900), res.effect]
      : effects.filter((e) => now - e.createdAt < 900);
    set({
      runtime: res.runtime,
      activeEvent: res.activeEvent,
      effects: nextEffects,
    });
  },

  closeActiveEvent: () => {
    const { activeEvent, runtime, project, effects } = get();
    if (!activeEvent) return;
    const res = finalizeEventSession(runtime, project, activeEvent);
    const now = Date.now();
    const nextEffects = res.effect
      ? [...effects.filter((e) => now - e.createdAt < 900), res.effect]
      : effects.filter((e) => now - e.createdAt < 900);
    set({
      runtime: res.runtime,
      activeEvent: null,
      effects: nextEffects,
    });
  },

  stepBattle: () => {
    const { activeBattle, project } = get();
    if (!activeBattle || activeBattle.outcome !== 'ongoing') return;
    set({ activeBattle: advanceBattleStep(activeBattle, project) });
  },

  retreatBattle: () => {
    const { activeBattle, runtime, effects } = get();
    if (!activeBattle || activeBattle.outcome !== 'ongoing') return;
    const res = finalizeBattleRetreat(runtime, activeBattle);
    const now = Date.now();
    const nextEffects = res.effect
      ? [...effects.filter((e) => now - e.createdAt < 900), res.effect]
      : effects.filter((e) => now - e.createdAt < 900);
    set({
      runtime: res.runtime,
      activeBattle: null,
      effects: nextEffects,
    });
  },

  finishBattle: () => {
    const { activeBattle, runtime, project, effects } = get();
    if (!activeBattle || activeBattle.outcome === 'ongoing') return;

    const res =
      activeBattle.outcome === 'victory'
        ? finalizeBattleVictory(runtime, project, activeBattle)
        : finalizeBattleDefeat(runtime, activeBattle);

    const now = Date.now();
    const nextEffects = res.effect
      ? [...effects.filter((e) => now - e.createdAt < 900), res.effect]
      : effects.filter((e) => now - e.createdAt < 900);

    set({
      runtime: res.runtime,
      activeBattle: null,
      effects: nextEffects,
      combatFlash: res.combatFlashPos
        ? { floor: res.runtime.currentFloor, pos: res.combatFlashPos, until: now + 220 }
        : get().combatFlash,
    });
  },

  showWarningMessage: (text) => {
    const { runtime } = get();
    set({
      runtime: {
        ...runtime,
        lastMessage: {
          id: Date.now(),
          text,
          tone: 'warning',
        },
      },
    });
  },

  applyDeveloperCheat: (payload) => {
    const { runtime, project } = get();
    const targetFloorDef =
      project.floors.find((f) => f.floorNumber === payload.targetFloor) ??
      project.floors.find((f) => f.floorNumber === runtime.currentFloor) ??
      project.floors[0];

    const floorChanged = targetFloorDef && targetFloorDef.floorNumber !== runtime.currentFloor;
    const nextFloorNumber = targetFloorDef ? targetFloorDef.floorNumber : runtime.currentFloor;
    const nextFloorGrids = { ...runtime.floorGrids };
    if (targetFloorDef && !nextFloorGrids[nextFloorNumber]) {
      nextFloorGrids[nextFloorNumber] = cloneGrid(targetFloorDef.grid);
    }

    let nextPos = runtime.hero.pos;
    if (floorChanged && targetFloorDef) {
      const dynStairs = runtime.floorStairs?.[nextFloorNumber];
      nextPos =
        nextFloorNumber === project.config.startFloor
          ? { ...project.config.startPos }
          : dynStairs?.downStairPos
            ? { ...dynStairs.downStairPos }
            : dynStairs?.upStairPos
              ? { ...dynStairs.upStairPos }
              : targetFloorDef.downStairPos
                ? { ...targetFloorDef.downStairPos }
                : targetFloorDef.upStairPos
                  ? { ...targetFloorDef.upStairPos }
                  : { x: 5, y: 8 };
    }

    const visitedFloors = runtime.visitedFloors.includes(nextFloorNumber)
      ? runtime.visitedFloors
      : [...runtime.visitedFloors, nextFloorNumber].sort((a, b) => a - b);

    const nextHp = Math.max(1, Math.floor(payload.hp));
    const nextFlags = payload.flags
      ? { ...(runtime.flags ?? {}), ...payload.flags }
      : { ...(runtime.flags ?? {}) };

    let updatedRt: GameRuntimeState = {
      ...runtime,
      currentFloor: nextFloorNumber,
      visitedFloors,
      floorGrids: nextFloorGrids,
      flags: nextFlags,
      status: runtime.status === 'gameover' ? 'playing' : runtime.status,
      hero: {
        ...runtime.hero,
        pos: nextPos,
        hp: nextHp,
        atk: Math.max(0, Math.floor(payload.atk)),
        def: Math.max(0, Math.floor(payload.def)),
        critRate: clampCritRate(payload.critRate),
        critDamage: clampCritDamage(payload.critDamage),
        gold: Math.max(0, Math.floor(payload.gold)),
        exp: Math.max(0, Math.floor(payload.exp)),
        keys: {
          yellow: Math.max(0, Math.floor(payload.keys.yellow)),
          blue: Math.max(0, Math.floor(payload.keys.blue)),
          red: Math.max(0, Math.floor(payload.keys.red)),
        },
        tools: {
          monsterBook: Boolean(payload.tools.monsterBook),
          teleporter: Boolean(payload.tools.teleporter),
        },
        statuses: {
          poisonLevel: payload.poisonLevel,
          weakenLevel: payload.weakenLevel ?? 0,
          extra: [...payload.extraStatuses],
        },
      },
      lastMessage: {
        id: Date.now(),
        text: `已套用開發者作弊參數（${formatFloorLabel(nextFloorNumber, 'F', project)} · HP ${nextHp} / ATK ${payload.atk} / DEF ${payload.def}）！`,
        tone: 'success',
      },
    };

    if (payload.variables) {
      const varChanges = Object.entries(payload.variables).map(([variable, amount]) => ({
        variable,
        op: 'set' as const,
        amount,
      }));
      const varApplied = applyVariableChanges(updatedRt, project, varChanges);
      updatedRt = varApplied.runtime;
      if (varApplied.appearedNotices.length > 0) {
        updatedRt = {
          ...updatedRt,
          lastMessage: {
            id: Date.now(),
            text: `${updatedRt.lastMessage?.text ?? ''} ${varApplied.appearedNotices.join(' ')}`.trim(),
            tone: 'success',
          },
        };
      }
    }

    const gateCheck = applyAutoOpenIronGates(updatedRt, project);

    set({
      activeBattle: null,
      activeEvent: null,
      runtime: gateCheck.runtime,
      playScreen: 'playing',
    });
  },

  setRuntimeVariables: (values) => {
    if (IS_STANDARD_EDITION) return;
    const { runtime, project } = get();
    const varChanges = Object.entries(values).map(([variable, amount]) => ({
      variable,
      op: 'set' as const,
      amount: Number.isFinite(amount) ? amount : 0,
    }));
    const varApplied = applyVariableChanges(runtime, project, varChanges);
    const gateCheck = applyAutoOpenIronGates(varApplied.runtime, project);

    // 同步至當前專案獨立的 project.variables（與其他專案完全隔離），有實際變動時標記未保存/未上傳
    const existingVars = normalizeVariableDefs(project.variables ?? []);
    const existingMap = new Map(existingVars.map((v, idx) => [v.name.trim(), { v, idx }]));
    let changed = false;
    for (const [rawName, rawAmount] of Object.entries(values)) {
      const name = rawName.trim();
      if (!name) continue;
      const amount = Number.isFinite(rawAmount) ? rawAmount : 0;
      const found = existingMap.get(name);
      if (found) {
        if (found.v.initialValue !== amount) {
          existingVars[found.idx] = { ...found.v, initialValue: amount };
          changed = true;
        }
      } else {
        const nextId = getNextVariableId(existingVars);
        if (nextId) {
          existingVars.push({ id: nextId, name, initialValue: amount });
          changed = true;
        }
      }
      const prevRuntimeVal = runtime.variables?.[name];
      if (prevRuntimeVal !== amount) {
        changed = true;
      }
    }

    if (changed) {
      const nextProject: TowerProjectData = {
        ...project,
        meta: { ...project.meta, updatedAt: new Date().toISOString() },
        variables: existingVars,
      };
      persistProject(nextProject);
      set({
        project: nextProject,
        runtime: gateCheck.runtime,
      });
    } else {
      set({
        runtime: gateCheck.runtime,
      });
    }
  },

  restartGame: () => {
    const { project, runtime, selectedDifficulty } = get();
    const difficulty = runtime.difficulty ?? selectedDifficulty;
    set({
      runtime: createInitialRuntime(project, { difficulty }),
      playScreen: 'playing',
      activeBattle: null,
      activeEvent: null,
      isShopOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      effects: [],
      combatFlash: null,
    });
  },

  restartGameSameSeed: () => {
    const { project, runtime, selectedDifficulty } = get();
    const difficulty = runtime.difficulty === 'easy' ? 'easy' : selectedDifficulty === 'easy' && !runtime.difficulty ? 'easy' : 'normal';
    const diffLabel = difficulty === 'easy' ? '簡單' : '一般';
    const parsed = runtime.runSeed ? parseSeedCode(runtime.runSeed) : null;
    const nextRuntime = parsed
      ? createInitialRuntime(project, { seed: parsed.numericSeed, difficulty })
      : createInitialRuntime(project, { difficulty });
    set({
      runtime: parsed
        ? {
            ...nextRuntime,
            lastMessage: {
              id: Date.now(),
              text: `已使用相同【${diffLabel}難度】與生成碼（${parsed.normalizedCode}）重新開始，正位於 0/F。`,
              tone: 'info',
            },
          }
        : nextRuntime,
      playScreen: 'playing',
      activeBattle: null,
      isShopOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      effects: [],
      combatFlash: null,
    });
  },

  teleportFloor: (floorNumber) => {
    const { runtime, project } = get();
    const next = teleportToFloor(runtime, project, floorNumber);
    set({ runtime: next, activeBattle: null, isTeleporterOpen: false });
  },

  buyShopStat: (stat) => {
    const { runtime, project } = get();
    const next = purchaseShopUpgrade(runtime, project, stat);
    const gateCheck = applyAutoOpenIronGates(next, project);
    set({ runtime: gateCheck.runtime });
  },

  buyShopCurePoison: () => {
    const { runtime, project } = get();
    const next = purchaseShopCurePoison(runtime, project);
    set({ runtime: next });
  },

  buyShopCureWeaken: () => {
    const { runtime, project } = get();
    const next = purchaseShopCureWeaken(runtime, project);
    set({ runtime: next });
  },

  startQuickTest: (floorNumber, heroStats) => {
    const { project } = get();
    const runtime = createInitialRuntime(project, {
      floorNumber,
      heroStats,
      isTestSession: true,
    });
    set({
      runtime,
      mode: 'play',
      playScreen: 'playing',
      activeBattle: null,
      isShopOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      effects: [],
      combatFlash: null,
    });
  },

  saveToSlot: (slotId) => {
    const { runtime, project, saveSlots } = get();
    const floorDef = project.floors.find((f) => f.floorNumber === runtime.currentFloor);
    const clonedRuntime: GameRuntimeState = JSON.parse(JSON.stringify(runtime));
    const savedAt = new Date().toISOString();
    const balanceHash = computeProjectBalanceHash(project);
    const slot: SaveSlot = {
      slotId,
      savedAt,
      floorName: floorDef?.name ?? `第 ${runtime.currentFloor} 層`,
      floorNumber: runtime.currentFloor,
      runSeed: runtime.runSeed ?? null,
      difficulty: runtime.difficulty ?? 'normal',
      balanceHash,
      heroSummary: {
        hp: runtime.hero.hp,
        atk: runtime.hero.atk,
        def: runtime.hero.def,
        gold: runtime.hero.gold,
      },
      runtime: clonedRuntime,
    };
    const nextSlots = { ...saveSlots, [slotId]: slot };
    persistSaveSlotsForProject(project, nextSlots);
    set({ saveSlots: nextSlots });

    // 非同步壓縮編碼跨裝置分享存檔碼並自動寫回該存檔槽位
    void encodeShareSaveCode(clonedRuntime, project).then(({ saveCode, balanceHash: encodedHash }) => {
      const latestSlots = get().saveSlots;
      const curSlot = latestSlots[slotId];
      if (!curSlot || curSlot.savedAt !== savedAt) return;
      const updatedSlots = {
        ...latestSlots,
        [slotId]: {
          ...curSlot,
          saveCode,
          balanceHash: encodedHash,
        },
      };
      persistSaveSlotsForProject(get().project, updatedSlots);
      set({ saveSlots: updatedSlots });
    });
  },

  ensureSlotSaveCode: async (slotId) => {
    const { saveSlots, project } = get();
    const slot = saveSlots[slotId];
    if (!slot) return null;
    if (slot.saveCode) return slot.saveCode;
    const { saveCode, balanceHash } = await encodeShareSaveCode(slot.runtime, project);
    const latestSlots = get().saveSlots;
    const curSlot = latestSlots[slotId];
    if (!curSlot || curSlot.savedAt !== slot.savedAt) return saveCode;
    const updatedSlots = {
      ...latestSlots,
      [slotId]: {
        ...curSlot,
        saveCode,
        balanceHash: curSlot.balanceHash ?? balanceHash,
      },
    };
    persistSaveSlotsForProject(get().project, updatedSlots);
    set({ saveSlots: updatedSlots });
    return saveCode;
  },

  loadFromSlot: (slotId) => {
    const { saveSlots } = get();
    const slot = saveSlots[slotId];
    if (!slot) return;
    const clonedRuntime: GameRuntimeState = JSON.parse(JSON.stringify(slot.runtime));
    const legacy = clonedRuntime.hero.statuses as
      | { poisonLevel?: number; weakenLevel?: number; poisoned?: boolean; extra?: string[] }
      | undefined;
    const level =
      typeof legacy?.poisonLevel === 'number'
        ? Math.min(3, Math.max(0, legacy.poisonLevel))
        : legacy?.poisoned
          ? 1
          : 0;
    const weakenLvl =
      typeof legacy?.weakenLevel === 'number'
        ? Math.min(3, Math.max(0, Math.round(legacy.weakenLevel)))
        : 0;
    clonedRuntime.hero.statuses = {
      poisonLevel: level as 0 | 1 | 2 | 3,
      weakenLevel: weakenLvl as 0 | 1 | 2 | 3,
      extra: Array.isArray(legacy?.extra) ? legacy.extra : [],
    };
    if (!clonedRuntime.hero.tools) {
      clonedRuntime.hero.tools = { monsterBook: false, teleporter: false };
    }
    if (!clonedRuntime.floorStairs) {
      clonedRuntime.floorStairs = {};
    }
    if (clonedRuntime.runSeed === undefined) {
      clonedRuntime.runSeed = slot.runSeed ?? null;
    }
    if (!clonedRuntime.flags) clonedRuntime.flags = {};
    if (!clonedRuntime.variables) clonedRuntime.variables = {};
    if (!clonedRuntime.openedGates) clonedRuntime.openedGates = [];
    const loadedDiff: GameDifficulty =
      (clonedRuntime.difficulty ?? slot.difficulty) === 'easy' ? 'easy' : 'normal';
    clonedRuntime.difficulty = loadedDiff;
    set({
      runtime: clonedRuntime,
      selectedDifficulty: loadedDiff,
      mode: 'play',
      playScreen: 'playing',
      activeBattle: null,
      isSaveLoadOpen: false,
      isShopOpen: false,
      isMonsterBookOpen: false,
      effects: [],
      combatFlash: null,
    });
  },

  loadFromShareCode: async (rawInput) => {
    const { project } = get();
    const res = await decodeShareSaveCode(rawInput, project);
    if (!res.ok) {
      if (res.reason === 'expired') {
        set({
          shareCodeAlert: {
            title: '此存檔碼已過期',
            message: '此存檔碼已過期',
            detail:
              '後台數值（包含怪物、玩家或道具屬性等）已於此存檔碼產生後進行更新，因此先前的存檔碼已失效，請重新開始或使用最新版本的存檔碼。',
          },
        });
      } else if (res.reason === 'mode_mismatch') {
        set({
          shareCodeAlert: {
            title: '版本不相容，無法讀取存檔碼',
            message: res.message,
            detail:
              '「固定樓層版本」與「隨機生成版本」的存檔碼彼此獨立不相通，請在對應的魔塔版本中載入此存檔碼。',
          },
        });
      }
      return res;
    }

    set({
      runtime: res.runtime,
      selectedDifficulty: res.difficulty,
      mode: 'play',
      playScreen: 'playing',
      activeBattle: null,
      isSaveLoadOpen: false,
      isShopOpen: false,
      isTeleporterOpen: false,
      isMonsterBookOpen: false,
      shareCodeAlert: null,
      effects: [],
      combatFlash: null,
    });
    return res;
  },

  deleteSlot: (slotId) => {
    const { saveSlots, project } = get();
    const nextSlots = { ...saveSlots };
    delete nextSlots[slotId];
    persistSaveSlotsForProject(project, nextSlots);
    set({ saveSlots: nextSlots });
  },

  paintCell: (floorNumber, x, y, cellId) => {
    const { project, runtime } = get();
    // 隨機生成模式：除 0/F、25/F、最頂層、最底層外，其他樓層一律鎖定不允許編輯
    if (isFloorLockedByRandomMode(project, floorNumber)) return;
    const floorIdx = project.floors.findIndex((f) => f.floorNumber === floorNumber);
    if (floorIdx === -1) return;

    const targetFloor = project.floors[floorIdx];
    if (y < 0 || y >= targetFloor.grid.length || x < 0 || x >= targetFloor.grid[0].length) return;
    if (targetFloor.grid[y][x] === cellId) return;

    const isIndependentNpc = cellId.startsWith('npc:');
    const newlySelectedEventId = isIndependentNpc ? cellId.slice(4) : undefined;

    // 每個 NPC / 空白事件皆為獨立事件：重新部署至新位置時，自動將原本已部署的舊地圖位置清除為地板
    const nextFloors = project.floors.map((fl) => {
      const isTargetFloor = fl.floorNumber === floorNumber;
      let mutated = false;
      let nextGrid: CellId[][] | null = null;

      if (isIndependentNpc) {
        for (let ry = 0; ry < fl.grid.length; ry++) {
          for (let rx = 0; rx < fl.grid[ry].length; rx++) {
            if (isTargetFloor && rx === x && ry === y) continue;
            if (fl.grid[ry][rx] === cellId) {
              if (!nextGrid) nextGrid = cloneGrid(fl.grid);
              nextGrid[ry][rx] = 'floor';
              mutated = true;
            }
          }
        }
      }

      if (isTargetFloor) {
        if (!nextGrid) nextGrid = cloneGrid(fl.grid);
        nextGrid[y][x] = cellId;
        mutated = true;
      }

      if (!mutated || !nextGrid) return fl;

      return {
        ...fl,
        grid: nextGrid,
        ...(isTargetFloor && cellId === 'stairs_up' ? { upStairPos: { x, y } } : {}),
        ...(isTargetFloor && cellId === 'stairs_down' ? { downStairPos: { x, y } } : {}),
      };
    });

    const nextFloorDef = nextFloors[floorIdx];

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      floors: nextFloors,
    };
    persistProject(nextProject);

    // Live sync into Play Mode runtime grids (including clearing old NPC/event positions across floors!)
    const nextRuntimeGrids = { ...runtime.floorGrids };
    if (isIndependentNpc) {
      for (const [fKey, rtGridSrc] of Object.entries(nextRuntimeGrids)) {
        const fNum = Number(fKey);
        let clonedRt: CellId[][] | null = null;
        for (let ry = 0; ry < rtGridSrc.length; ry++) {
          for (let rx = 0; rx < rtGridSrc[ry].length; rx++) {
            if (fNum === floorNumber && rx === x && ry === y) continue;
            if (rtGridSrc[ry][rx] === cellId) {
              if (!clonedRt) clonedRt = cloneGrid(rtGridSrc);
              clonedRt[ry][rx] = 'floor';
            }
          }
        }
        if (clonedRt) {
          nextRuntimeGrids[fNum] = clonedRt;
        }
      }
    }

    if (nextRuntimeGrids[floorNumber]) {
      const rtGrid = cloneGrid(nextRuntimeGrids[floorNumber]);
      if (y < rtGrid.length && x < rtGrid[0].length) {
        rtGrid[y][x] = cellId;
        nextRuntimeGrids[floorNumber] = rtGrid;
      }
    }

    const nextRuntimeStairs = { ...(runtime.floorStairs ?? {}) };
    if (cellId === 'stairs_up' || cellId === 'stairs_down') {
      const existing = nextRuntimeStairs[floorNumber] ?? {
        upStairPos: nextFloorDef.upStairPos,
        downStairPos: nextFloorDef.downStairPos,
      };
      nextRuntimeStairs[floorNumber] = {
        ...existing,
        ...(cellId === 'stairs_up' ? { upStairPos: { x, y } } : {}),
        ...(cellId === 'stairs_down' ? { downStairPos: { x, y } } : {}),
      };
    }

    set({
      project: nextProject,
      runtime: { ...runtime, floorGrids: nextRuntimeGrids, floorStairs: nextRuntimeStairs },
      ...(newlySelectedEventId ? { selectedEditorEventId: newlySelectedEventId } : {}),
    });
  },

  createIndependentNpc: (template, customName) => {
    const { project } = get();
    const existingNpcs = project.npcs ?? {};
    const prefix =
      template === 'blank_event'
        ? 'blank_evt'
        : template === 'npc_jack'
          ? 'npc_jack'
          : 'npc_sage';
    let seq = 1;
    while (existingNpcs[`${prefix}_${seq}`]) seq++;
    const newId = `${prefix}_${seq}`;

    const defaultName =
      customName?.trim() ||
      (template === 'blank_event'
        ? `空白事件 #${seq}`
        : template === 'npc_jack'
          ? `傑克 #${seq}`
          : `賢者 #${seq}`);

    const newNpc: NpcDef =
      template === 'blank_event'
        ? {
            id: newId,
            name: defaultName,
            spriteKey: 'event_blank',
            eventKind: 'blank_event',
            dialogue: '勇者踩中了隱藏事件！',
            dialogues: [
              {
                id: `${newId}_d1`,
                speaker: '',
                text: '勇者踩中了隱藏事件！',
              },
            ],
            flagToSet: '',
            disappearAfterTalk: true,
            appearCondition: null,
          }
        : {
            id: newId,
            name: defaultName,
            spriteKey: template,
            eventKind: 'npc',
            dialogue: template === 'npc_jack' ? '嗨，勇者！有什麼事嗎？' : '勇者，請聽我一言……',
            dialogues: [
              {
                id: `${newId}_d1`,
                speaker: defaultName,
                text: template === 'npc_jack' ? '嗨，勇者！有什麼事嗎？' : '勇者，請聽我一言……',
              },
            ],
            flagToSet: '',
            disappearAfterTalk: false,
            appearCondition: null,
          };

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      npcs: {
        ...existingNpcs,
        [newId]: newNpc,
      },
    };
    persistProject(nextProject);
    set({ project: nextProject, selectedEditorEventId: newId });
    return newNpc;
  },

  placeIndependentEvent: (floorNumber, x, y, template) => {
    const { project } = get();
    if (isFloorLockedByRandomMode(project, floorNumber)) return null;
    const floorDef = project.floors.find((f) => f.floorNumber === floorNumber);
    if (!floorDef || y < 0 || y >= floorDef.grid.length || x < 0 || x >= floorDef.grid[0].length) {
      return null;
    }
    const created = get().createIndependentNpc(template);
    get().paintCell(floorNumber, x, y, `npc:${created.id}`);
    return created;
  },

  upsertNpc: (npc) => {
    const { project } = get();
    const dialogues = npc.dialogues ?? [];
    const fallbackDialogue =
      dialogues.length > 0 ? dialogues[0].text : npc.dialogue ?? '';

    const normalizedNpc: NpcDef = {
      ...npc,
      name: npc.name.trim() || npc.id,
      eventKind: npc.eventKind ?? 'npc',
      spriteKey: npc.eventKind === 'blank_event' ? 'event_blank' : npc.spriteKey || 'npc_jack',
      dialogue: fallbackDialogue,
      dialogues: dialogues.map((d) => ({
        ...d,
        variableChanges: d.variableChanges?.filter((v) => v.variable.trim().length > 0),
        choices: d.choices?.map((c) => ({
          ...c,
          variableChanges: c.variableChanges?.filter((v) => v.variable.trim().length > 0),
        })),
      })),
      appearCondition:
        npc.appearCondition && npc.appearCondition.variable.trim()
          ? {
              ...npc.appearCondition,
              variable: npc.appearCondition.variable.trim(),
            }
          : null,
    };

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      npcs: {
        ...(project.npcs ?? {}),
        [normalizedNpc.id]: normalizedNpc,
      },
    };
    persistProject(nextProject);
    set({ project: nextProject });
  },

  deleteNpc: (npcId) => {
    const { project, runtime, editorTool, selectedEditorEventId } = get();
    if (!project.npcs?.[npcId]) return;

    const nextNpcs = { ...project.npcs };
    delete nextNpcs[npcId];

    const targetCellId = `npc:${npcId}`;
    const scrubGrid = (grid: CellId[][]) =>
      grid.map((row) => row.map((c) => (c === targetCellId ? 'floor' : c)));

    const nextFloors = project.floors.map((f) => ({
      ...f,
      grid: scrubGrid(f.grid),
    }));

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      npcs: nextNpcs,
      floors: nextFloors,
    };
    persistProject(nextProject);

    const nextRuntimeGrids: Record<number, CellId[][]> = {};
    for (const [fNum, grid] of Object.entries(runtime.floorGrids)) {
      nextRuntimeGrids[Number(fNum)] = scrubGrid(grid);
    }

    set({
      project: nextProject,
      runtime: { ...runtime, floorGrids: nextRuntimeGrids },
      selectedEditorEventId: selectedEditorEventId === npcId ? null : selectedEditorEventId,
      editorTool:
        editorTool.kind === 'paint' && editorTool.cellId === targetCellId
          ? { kind: 'paint', cellId: 'floor' }
          : editorTool,
    });
  },

  upsertVariable: (variable, previousName) => {
    const { project, runtime } = get();
    const cleanName = variable.name.trim();
    if (!cleanName) return { ok: false, error: '變量名稱不可為空。' };

    const existing = normalizeVariableDefs(project.variables ?? []);
    const matchKey = previousName?.trim() || cleanName;
    const idx = existing.findIndex((v) => v.name === matchKey);

    let assignedId: string;
    if (idx >= 0) {
      // 變量編號建立後永久鎖定不可編輯，編輯時一律保留原編號
      assignedId = isValidVariableId(existing[idx].id)
        ? existing[idx].id
        : (getNextVariableId(existing) ?? 'var001');
    } else {
      if (existing.length >= MAX_VARIABLES) {
        return {
          ok: false,
          error: `變量數量已達上限（${MAX_VARIABLES} 個，var001～var099）。`,
        };
      }
      const nextId = getNextVariableId(existing);
      if (!nextId) {
        return {
          ok: false,
          error: `變量數量已達上限（${MAX_VARIABLES} 個，var001～var099）。`,
        };
      }
      assignedId = nextId;
    }

    const nextEntry: VariableDef = {
      id: assignedId,
      name: cleanName,
      initialValue: Number.isFinite(variable.initialValue) ? variable.initialValue : 0,
      ...(variable.description?.trim() ? { description: variable.description.trim() } : {}),
    };

    if (idx >= 0) {
      existing[idx] = nextEntry;
    } else {
      existing.push(nextEntry);
    }

    // Deduplicate if renamed onto an existing variable name
    const deduped: VariableDef[] = [];
    const seen = new Set<string>();
    for (const v of existing) {
      if (seen.has(v.name)) continue;
      seen.add(v.name);
      deduped.push(v);
    }

    // If renamed, propagate rename to NPC appearConditions and dialogue variableChanges
    let nextNpcs = project.npcs;
    if (previousName && previousName.trim() && previousName.trim() !== cleanName && project.npcs) {
      const oldName = previousName.trim();
      const updatedNpcs: Record<string, NpcDef> = {};
      for (const [id, npc] of Object.entries(project.npcs)) {
        updatedNpcs[id] = {
          ...npc,
          appearCondition:
            npc.appearCondition && npc.appearCondition.variable === oldName
              ? { ...npc.appearCondition, variable: cleanName }
              : npc.appearCondition,
          dialogues: npc.dialogues?.map((d) => ({
            ...d,
            variableChanges: d.variableChanges?.map((vc) =>
              vc.variable === oldName ? { ...vc, variable: cleanName } : vc,
            ),
            choices: d.choices?.map((c) => ({
              ...c,
              variableChanges: c.variableChanges?.map((vc) =>
                vc.variable === oldName ? { ...vc, variable: cleanName } : vc,
              ),
            })),
          })),
        };
      }
      nextNpcs = updatedNpcs;
    }

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      ...(nextNpcs ? { npcs: nextNpcs } : {}),
      variables: deduped,
    };
    persistProject(nextProject);

    // Sync live runtime variables if not yet set or renamed
    const nextRtVars = { ...(runtime.variables ?? {}) };
    if (previousName && previousName.trim() && previousName.trim() !== cleanName) {
      const oldVal = nextRtVars[previousName.trim()];
      delete nextRtVars[previousName.trim()];
      nextRtVars[cleanName] = typeof oldVal === 'number' ? oldVal : nextEntry.initialValue;
    } else if (typeof nextRtVars[cleanName] !== 'number') {
      nextRtVars[cleanName] = nextEntry.initialValue;
    }

    set({
      project: nextProject,
      runtime: { ...runtime, variables: nextRtVars },
    });
    return { ok: true, id: assignedId };
  },

  deleteVariable: (name) => {
    const { project, runtime } = get();
    const target = name.trim();
    const nextVars = (project.variables ?? []).filter((v) => v.name !== target);
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      variables: nextVars,
    };
    persistProject(nextProject);
    const nextRtVars = { ...(runtime.variables ?? {}) };
    delete nextRtVars[target];
    set({
      project: nextProject,
      runtime: { ...runtime, variables: nextRtVars },
    });
  },

  setStartPos: (floorNumber, pos) => {
    const { project } = get();
    if (isFloorLockedByRandomMode(project, floorNumber)) return;
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      config: {
        ...project.config,
        startFloor: floorNumber,
        startPos: { ...pos },
      },
    };
    persistProject(nextProject);
    set({ project: nextProject });
  },

  setFloorStairPos: (floorNumber, which, pos) => {
    const { project } = get();
    if (isFloorLockedByRandomMode(project, floorNumber)) return;
    const nextFloors = project.floors.map((f) =>
      f.floorNumber === floorNumber ? { ...f, [which]: { ...pos } } : f,
    );
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      floors: nextFloors,
    };
    persistProject(nextProject);
    set({ project: nextProject });
  },

  addFloor: (name) => {
    const { project } = get();
    if (getProjectMode(project) === 'roguelike') return;
    get().addFixedNormalFloor();
    if (name?.trim()) {
      const latest = get();
      const targetNum = latest.editingFloorNumber;
      latest.renameFloor(targetNum, name.trim());
    }
  },

  deleteFloor: (floorNumber) => {
    const { project, runtime, editingFloorNumber, projectRegistry } = get();
    if (getProjectMode(project) === 'roguelike') return;
    if (project.floors.length <= 1) return;
    if (floorNumber === 0) return;

    const nextFloors = project.floors.filter((f) => f.floorNumber !== floorNumber);
    const fallbackFloor =
      nextFloors.find((f) => f.floorNumber === 0)?.floorNumber ?? nextFloors[0].floorNumber;

    const nextConfig =
      project.config.startFloor === floorNumber
        ? { ...project.config, startFloor: fallbackFloor }
        : project.config;

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      config: nextConfig,
      floors: nextFloors,
    };
    persistProject(nextProject);
    const meta = buildProjectEntryMeta(nextProject, 'local');

    const nextRuntime =
      runtime.currentFloor === floorNumber
        ? createInitialRuntime(nextProject)
        : {
            ...runtime,
            visitedFloors: runtime.visitedFloors.filter((n) => n !== floorNumber),
          };

    set({
      project: nextProject,
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(projectRegistry, meta),
      runtime: nextRuntime,
      editingFloorNumber: editingFloorNumber === floorNumber ? fallbackFloor : editingFloorNumber,
    });
  },

  addFixedNormalFloor: () => {
    const { project, runtime, projectRegistry } = get();
    if (getProjectMode(project) !== 'fixed') return;
    if (project.floors.length >= FIXED_MAX_TOTAL_FLOORS) return;

    const existingNums = new Set(project.floors.map((f) => f.floorNumber));
    let nextNum = -1;
    for (let n = 0; n <= FIXED_MAX_NORMAL_FLOOR; n++) {
      if (!existingNums.has(n)) {
        nextNum = n;
        break;
      }
    }
    if (nextNum < 0) return;

    const newFloor = createBlankFixedFloor(
      nextNum,
      project.config.gridWidth,
      project.config.gridHeight,
    );
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      floors: [...project.floors, newFloor].sort((a, b) => a.floorNumber - b.floorNumber),
    };
    persistProject(nextProject);
    const meta = buildProjectEntryMeta(nextProject, 'local');

    set({
      project: nextProject,
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(projectRegistry, meta),
      editingFloorNumber: nextNum,
      runtime:
        nextProject.floors.length <= 60
          ? {
              ...runtime,
              floorGrids: {
                ...runtime.floorGrids,
                [nextNum]: cloneGrid(newFloor.grid),
              },
            }
          : runtime,
    });
  },

  removeLastFixedNormalFloor: () => {
    const { project } = get();
    if (getProjectMode(project) !== 'fixed') return;
    const normalAboveZero = project.floors
      .filter((f) => f.floorNumber > 0 && f.floorNumber <= FIXED_MAX_NORMAL_FLOOR)
      .sort((a, b) => b.floorNumber - a.floorNumber);
    if (normalAboveZero.length === 0) return;
    get().deleteFloor(normalAboveZero[0].floorNumber);
  },

  setFixedNormalFloorCount: (targetNormalCount) => {
    const { project, runtime, editingFloorNumber, projectRegistry } = get();
    if (getProjectMode(project) !== 'fixed') return;

    const nonNormalFloors = project.floors.filter(
      (f) => f.floorNumber < 0 || f.floorNumber > FIXED_MAX_NORMAL_FLOOR,
    );
    const maxAllowedNormal = Math.min(
      FIXED_MAX_NORMAL_FLOOR + 1,
      Math.max(1, FIXED_MAX_TOTAL_FLOORS - nonNormalFloors.length),
    );
    const clampedCount = Math.max(1, Math.min(maxAllowedNormal, Math.floor(targetNormalCount)));

    const existingNormalMap = new Map(
      project.floors
        .filter((f) => f.floorNumber >= 0 && f.floorNumber <= FIXED_MAX_NORMAL_FLOOR)
        .map((f) => [f.floorNumber, f]),
    );

    const nextNormalFloors = [];
    for (let n = 0; n < clampedCount; n++) {
      const existing = existingNormalMap.get(n);
      if (existing) {
        nextNormalFloors.push(existing);
      } else {
        nextNormalFloors.push(
          createBlankFixedFloor(n, project.config.gridWidth, project.config.gridHeight),
        );
      }
    }

    const nextFloors = [...nonNormalFloors, ...nextNormalFloors].sort(
      (a, b) => a.floorNumber - b.floorNumber,
    );
    const hasEditing = nextFloors.some((f) => f.floorNumber === editingFloorNumber);
    const fallbackFloor =
      nextFloors.find((f) => f.floorNumber === 0)?.floorNumber ?? nextFloors[0].floorNumber;

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      floors: nextFloors,
    };
    persistProject(nextProject);
    const meta = buildProjectEntryMeta(nextProject, 'local');

    const runtimeFloorExists = nextFloors.some((f) => f.floorNumber === runtime.currentFloor);
    set({
      project: nextProject,
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(projectRegistry, meta),
      editingFloorNumber: hasEditing ? editingFloorNumber : fallbackFloor,
      runtime: runtimeFloorExists ? runtime : createInitialRuntime(nextProject),
    });
  },

  addFixedDungeonFloor: () => {
    const { project, projectRegistry } = get();
    if (getProjectMode(project) !== 'fixed') return;
    if (project.floors.length >= FIXED_MAX_TOTAL_FLOORS) return;

    const existingNums = new Set(project.floors.map((f) => f.floorNumber));
    let nextDungeon = 0;
    for (let d = -1; d >= FIXED_MIN_DUNGEON_FLOOR; d--) {
      if (!existingNums.has(d)) {
        nextDungeon = d;
        break;
      }
    }
    if (nextDungeon === 0) return;

    const newFloor = createBlankFixedFloor(
      nextDungeon,
      project.config.gridWidth,
      project.config.gridHeight,
      {
        hasUpStair: true,
        hasDownStair: true,
      },
    );

    // 若 0/F 原本把下樓梯設為條件隱藏，加入地牢層時解除隱藏讓玩家可往下進入地牢
    const nextFloors = [...project.floors, newFloor]
      .map((f) => {
        if (f.floorNumber !== 0) return f;
        const g = cloneGrid(f.grid);
        if (f.downStairPos) {
          g[f.downStairPos.y][f.downStairPos.x] = 'stairs_down';
        }
        return {
          ...f,
          hiddenDownStairCondition: undefined,
          grid: g,
        };
      })
      .sort((a, b) => a.floorNumber - b.floorNumber);

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      floors: nextFloors,
    };
    persistProject(nextProject);
    const meta = buildProjectEntryMeta(nextProject, 'local');
    set({
      project: nextProject,
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(projectRegistry, meta),
      editingFloorNumber: nextDungeon,
    });
  },

  removeDeepestFixedDungeonFloor: () => {
    const { project } = get();
    if (getProjectMode(project) !== 'fixed') return;
    const dungeons = project.floors
      .filter((f) => f.floorNumber <= -1 && f.floorNumber >= FIXED_MIN_DUNGEON_FLOOR)
      .sort((a, b) => a.floorNumber - b.floorNumber);
    if (dungeons.length === 0) return;
    get().deleteFloor(dungeons[0].floorNumber);
  },

  toggleFixedSpecialFloor: (which) => {
    const { project, projectRegistry } = get();
    if (getProjectMode(project) !== 'fixed') return;
    const targetNum = which === 'top' ? FIXED_TOP_FLOOR_NUMBER : FIXED_BOTTOM_FLOOR_NUMBER;
    const exists = project.floors.some((f) =>
      which === 'top'
        ? isTopFloor(f.floorNumber, project)
        : isBottomFloor(f.floorNumber, project),
    );
    if (exists) {
      get().deleteFloor(targetNum);
      return;
    }
    if (project.floors.length >= FIXED_MAX_TOTAL_FLOORS) return;
    const newFloor = createBlankFixedFloor(
      targetNum,
      project.config.gridWidth,
      project.config.gridHeight,
      which === 'top'
        ? { hasUpStair: false, hasDownStair: true }
        : { hasUpStair: false, hasDownStair: false },
    );
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      floors: [...project.floors, newFloor].sort((a, b) => a.floorNumber - b.floorNumber),
    };
    persistProject(nextProject);
    const meta = buildProjectEntryMeta(nextProject, 'local');
    set({
      project: nextProject,
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(projectRegistry, meta),
      editingFloorNumber: targetNum,
    });
  },

  renameFloor: (floorNumber, name) => {
    const { project } = get();
    if (isFloorLockedByRandomMode(project, floorNumber)) return;
    const nextFloors = project.floors.map((f) =>
      f.floorNumber === floorNumber ? { ...f, name } : f,
    );
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      floors: nextFloors,
    };
    persistProject(nextProject);
    set({ project: nextProject });
  },

  updateConfig: (updater) => {
    const { project } = get();
    const lockedRandomMode = getProjectMode(project) === 'roguelike';
    const nextConfig = {
      ...updater(project.config),
      // 專案建立後鎖定模式，編輯頁內永遠不允許切換固定樓層／隨機生成
      randomMode: lockedRandomMode,
    };
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      config: nextConfig,
    };
    persistProject(nextProject);
    set({ project: nextProject });
  },

  upsertMonster: (monster) => {
    const { project } = get();
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      monsters: {
        ...project.monsters,
        [monster.id]: { ...monster, traits: [...monster.traits] },
      },
    };
    persistProject(nextProject);
    set({ project: nextProject });
  },

  duplicateMonster: (monsterId) => {
    const { project } = get();
    const src = project.monsters[monsterId];
    if (!src) return null;

    let idx = 2;
    let newId = `${monsterId}_copy`;
    while (project.monsters[newId]) {
      newId = `${monsterId}_copy${idx++}`;
    }

    const copy: MonsterDef = {
      ...src,
      id: newId,
      name: `${src.name} (複製)`,
      traits: [...src.traits],
      isBoss: false,
    };

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      monsters: {
        ...project.monsters,
        [newId]: copy,
      },
    };
    persistProject(nextProject);
    set({ project: nextProject });
    return copy;
  },

  deleteMonster: (monsterId) => {
    const { project, runtime, editorTool } = get();
    if (!project.monsters[monsterId]) return;

    const nextMonsters = { ...project.monsters };
    delete nextMonsters[monsterId];

    const targetCellId = `monster:${monsterId}`;
    const scrubGrid = (grid: CellId[][]) =>
      grid.map((row) => row.map((c) => (c === targetCellId ? 'floor' : c)));

    const nextFloors = project.floors.map((f) => ({
      ...f,
      grid: scrubGrid(f.grid),
    }));

    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      monsters: nextMonsters,
      floors: nextFloors,
    };
    persistProject(nextProject);

    const nextRuntimeGrids: Record<number, CellId[][]> = {};
    for (const [fNum, grid] of Object.entries(runtime.floorGrids)) {
      nextRuntimeGrids[Number(fNum)] = scrubGrid(grid);
    }

    set({
      project: nextProject,
      runtime: { ...runtime, floorGrids: nextRuntimeGrids },
      editorTool:
        editorTool.kind === 'paint' && editorTool.cellId === targetCellId
          ? { kind: 'paint', cellId: 'floor' }
          : editorTool,
    });
  },

  upsertItem: (item) => {
    const { project } = get();
    const nextProject: TowerProjectData = {
      ...project,
      meta: { ...project.meta, updatedAt: new Date().toISOString() },
      items: {
        ...project.items,
        [item.id]: { ...item, effect: { ...item.effect } },
      },
    };
    persistProject(nextProject);
    set({ project: nextProject });
  },

  importProjectJson: (jsonString) => {
    try {
      const parsed = JSON.parse(jsonString);
      const res = validateTowerProject(parsed);
      if (!res.valid || !res.data) {
        return { ok: false, errors: res.errors };
      }
      const current = get().project;
      const lockedMode = getProjectMode(current);
      const lockedId = normalizeProjectId(lockedMode, current.meta.projectId, true);
      const isTemplate = isSystemTemplateProject(current);
      // 匯入至已開啟專案時，保持原本鎖定的文件編號、版本模式與系統樣板保護狀態
      const loaded: TowerProjectData = {
        ...res.data,
        meta: {
          ...res.data.meta,
          projectId: lockedId,
          projectMode: lockedMode,
          ...(isTemplate ? { isSystemTemplate: true } : { isSystemTemplate: false }),
        },
        config: {
          ...res.data.config,
          randomMode: lockedMode === 'roguelike',
        },
      };
      persistProject(loaded);
      const meta = buildProjectEntryMeta(loaded, isTemplate ? 'repo' : 'local');
      const syncSaves = loadSaveSlotsSync(loaded);
      set((s) => ({
        project: loaded,
        activeProjectMeta: meta,
        ...(isTemplate ? {} : { projectRegistry: upsertRegistryEntry(s.projectRegistry, meta) }),
        runtime: createInitialRuntime(loaded),
        saveSlots: syncSaves,
        editingFloorNumber:
          loaded.floors.find((f) => f.floorNumber === 0)?.floorNumber ??
          loaded.floors[0]?.floorNumber ??
          0,
        activeBattle: null,
        isShopOpen: false,
        isTeleporterOpen: false,
        effects: [],
        combatFlash: null,
      }));
      void loadProjectSaveSlots(getSlotsKeyForProject(loaded)).then((slots) => {
        if (get().project.meta.projectId === loaded.meta.projectId) {
          set({ saveSlots: slots });
        }
      });
      return { ok: true, errors: [] };
    } catch (e) {
      return {
        ok: false,
        errors: [`JSON 語法解析失敗：${e instanceof Error ? e.message : String(e)}`],
      };
    }
  },

  applyAndSaveProject: () => {
    const { project, projectRegistry } = get();
    if (isSystemTemplateProject(project)) {
      return project;
    }
    const mode = getProjectMode(project);
    const projectId = normalizeProjectId(mode, project.meta.projectId, false);
    const stampedProject: TowerProjectData = {
      ...project,
      meta: {
        ...project.meta,
        projectId,
        projectMode: mode,
        updatedAt: new Date().toISOString(),
      },
      config: {
        ...project.config,
        randomMode: mode === 'roguelike',
      },
    };
    persistProject(stampedProject, false);
    const meta = buildProjectEntryMeta(stampedProject, 'local');
    set({
      project: stampedProject,
      activeProjectMeta: meta,
      projectRegistry: upsertRegistryEntry(projectRegistry, meta),
    });
    return stampedProject;
  },

  hydrateFromRemoteProject: (rawData) => {
    const res = validateTowerProject(rawData);
    if (!res.valid || !res.data) return false;
    const remote = res.data;

    const currentProject = get().project;
    if (!IS_STANDARD_EDITION) {
      let hasLocalStorageCopy = false;
      try {
        hasLocalStorageCopy = Boolean(localStorage.getItem(PROJECT_STORAGE_KEY));
      } catch {
        hasLocalStorageCopy = false;
      }
      if (hasLocalStorageCopy) {
        const localTs = Date.parse(currentProject.meta.updatedAt || '') || 0;
        const remoteTs = Date.parse(remote.meta.updatedAt || '') || 0;
        if (remoteTs <= localTs) {
          return false;
        }
      }
    }

    const meta = buildProjectEntryMeta(remote, 'repo');
    const syncSaves = loadSaveSlotsSync(remote);
    if (!IS_STANDARD_EDITION) {
      persistProject(remote, false);
    }
    const remoteStatus: ProjectSyncStatus = {
      localSaved: true,
      localhostSaved: true,
      githubUploaded: true,
    };
    const isRemoteTemplate = isSystemTemplateProject(remote);
    const remoteId = getNormalizedProjectId(remote);
    set((s) => {
      const nextStatusMap = isRemoteTemplate
        ? s.projectSyncStatusMap
        : { ...s.projectSyncStatusMap, [remoteId]: remoteStatus };
      if (!isRemoteTemplate) {
        writeSyncStatusMap(nextStatusMap);
      }
      return {
        project: remote,
        activeProjectMeta: meta,
        projectRegistry: upsertRegistryEntry(s.projectRegistry, meta),
        projectSyncStatus: remoteStatus,
        projectSyncStatusMap: nextStatusMap,
        runtime: createInitialRuntime(remote),
        saveSlots: syncSaves,
        editingFloorNumber:
          remote.floors.find((f) => f.floorNumber === 0)?.floorNumber ??
          remote.floors[0]?.floorNumber ??
          0,
        activeBattle: null,
        isShopOpen: false,
        isTeleporterOpen: false,
        effects: [],
        combatFlash: null,
      };
    });
    void loadProjectSaveSlots(getSlotsKeyForProject(remote)).then((slots) => {
      if (get().project.meta.projectId === remote.meta.projectId) {
        set({ saveSlots: slots });
      }
    });
    return true;
  },

  resetToDefaultProject: () => {
    const current = get().project;
    const mode = getProjectMode(current);
    const isTemplate = isSystemTemplateProject(current);
    const projectId = normalizeProjectId(mode, current.meta.projectId, isTemplate);
    const fresh =
      mode === 'fixed'
        ? createFixedTowerProject({
            projectId,
            title: current.meta.title,
            playTitle: current.meta.playTitle,
            allowSystemTemplate: isTemplate,
          })
        : createRoguelikeTowerProject({
            projectId,
            title: current.meta.title,
            playTitle: current.meta.playTitle,
            allowSystemTemplate: isTemplate,
          });
    persistProject(fresh);
    const meta = buildProjectEntryMeta(fresh, isTemplate ? 'repo' : 'local');
    set((s) => ({
      project: fresh,
      activeProjectMeta: meta,
      ...(isTemplate ? {} : { projectRegistry: upsertRegistryEntry(s.projectRegistry, meta) }),
      runtime: createInitialRuntime(fresh),
      editingFloorNumber:
        fresh.floors.find((f) => f.floorNumber === 0)?.floorNumber ??
        fresh.floors[0]?.floorNumber ??
        0,
      activeBattle: null,
      isShopOpen: false,
      isTeleporterOpen: false,
      effects: [],
      combatFlash: null,
    }));
  },
}));

projectDirtyListener = (mutatedProject) => {
  const id = getNormalizedProjectId(mutatedProject);
  const isTemplate = isSystemTemplateProject(mutatedProject);
  const dirty: ProjectSyncStatus = {
    localSaved: false,
    localhostSaved: false,
    githubUploaded: false,
  };
  const state = useTowerStore.getState();
  const isCurrent = getNormalizedProjectId(state.project) === id;
  if (isTemplate) {
    if (
      isCurrent &&
      (state.projectSyncStatus.localSaved ||
        state.projectSyncStatus.localhostSaved ||
        state.projectSyncStatus.githubUploaded)
    ) {
      useTowerStore.setState({ projectSyncStatus: dirty });
    }
    return;
  }
  const prev = state.projectSyncStatusMap[id];
  if (
    prev &&
    !prev.localSaved &&
    !prev.localhostSaved &&
    !prev.githubUploaded &&
    (!isCurrent ||
      (!state.projectSyncStatus.localSaved &&
        !state.projectSyncStatus.localhostSaved &&
        !state.projectSyncStatus.githubUploaded))
  ) {
    return;
  }
  const nextMap = { ...state.projectSyncStatusMap, [id]: dirty };
  writeSyncStatusMap(nextMap);
  useTowerStore.setState({
    projectSyncStatusMap: nextMap,
    ...(isCurrent ? { projectSyncStatus: dirty } : {}),
  });
};
