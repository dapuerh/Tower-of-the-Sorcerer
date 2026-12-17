import {
  FIXED_BOTTOM_FLOOR_NUMBER,
  FIXED_DEFAULT_TOTAL_FLOORS,
  FIXED_MAX_NORMAL_FLOOR,
  FIXED_MAX_TOTAL_FLOORS,
  FIXED_MIN_DUNGEON_FLOOR,
  FIXED_TOP_FLOOR_NUMBER,
  formatFloorLabel,
  getProjectMode,
} from '../engine/floorLabel';
import type {
  CellId,
  FloorDef,
  ProjectEntryMeta,
  TowerProjectData,
  TowerProjectMode,
} from '../types/schema';
import { createDefaultTowerProject } from './defaultTower';

/** 受保護的系統樣板專案 ID（不可刪除、不可儲存或上傳，僅能透過 Antigravity 提出指令修改） */
export const SYSTEM_TEMPLATE_IDS = new Set(['play00', 'roguelike00']);

export const DEFAULT_PLAY_WINDOW_TITLE = '魔塔 | Tower of the Sorcerer';

export function isSystemTemplateId(projectId?: string | null): boolean {
  if (!projectId) return false;
  return SYSTEM_TEMPLATE_IDS.has(projectId.trim().toLowerCase());
}

export function isSystemTemplateProject(
  project?: Pick<TowerProjectData, 'meta'> | null,
): boolean {
  if (!project) return false;
  return Boolean(project.meta?.isSystemTemplate) || isSystemTemplateId(project.meta?.projectId);
}

/**
 * 將專案 ID 轉為 GitHub Pages 公開路徑 slug：
 * - `play00` -> `play-00`, `play01` -> `play-01`
 * - `roguelike00` -> `roguelike-00`, `roguelike01` -> `roguelike-01`
 */
export function projectIdToSlug(projectId: string): string {
  const clean = projectId.trim().toLowerCase();
  const playMatch = clean.match(/^play[-_]?(\d+)$/);
  if (playMatch) {
    return `play-${playMatch[1].padStart(2, '0')}`;
  }
  const rogueMatch = clean.match(/^roguelike[-_]?(\d+)$/);
  if (rogueMatch) {
    return `roguelike-${rogueMatch[1].padStart(2, '0')}`;
  }
  return clean.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'play-01';
}

/**
 * 規範化專案 ID（預設 play01 / roguelike01 兩位數格式）。
 * `allowSystemTemplate = true` 時允許系統樣板編號 `00`（play00 / roguelike00）；
 * 建立新專案時請傳入 `false` 以保留 00 給系統樣板。
 */
export function normalizeProjectId(
  mode: TowerProjectMode,
  rawId?: string,
  allowSystemTemplate = true,
): string {
  const prefix = mode === 'fixed' ? 'play' : 'roguelike';
  const minNum = allowSystemTemplate ? 0 : 1;
  if (!rawId || !rawId.trim()) return `${prefix}01`;
  const clean = rawId.trim().toLowerCase();
  const numMatch = clean.match(/(\d+)$/);
  if (numMatch) {
    const parsed = Number(numMatch[1]);
    const num = Math.max(minNum, Math.min(99, Number.isFinite(parsed) ? parsed : 1));
    return `${prefix}${String(num).padStart(2, '0')}`;
  }
  const safe = clean.replace(/[^a-z0-9_-]+/g, '') || `${prefix}01`;
  if (!allowSystemTemplate && SYSTEM_TEMPLATE_IDS.has(safe)) {
    return `${prefix}01`;
  }
  return safe;
}

/** 取得專案於 projedit/ 的相對路徑（系統樣板 play00 與 roguelike00 皆置於 projedit/play/） */
export function getProjectFilePath(mode: TowerProjectMode, projectId: string): string {
  const id = normalizeProjectId(mode, projectId, true);
  if (id === 'roguelike00') {
    return 'projedit/play/roguelike00.json';
  }
  const folder = mode === 'fixed' ? 'play' : 'roguelike';
  return `projedit/${folder}/${id}.json`;
}

/** 自動推算下一個可用的兩位數專案 ID（由 01 開始：play01, play02... / roguelike01, roguelike02...） */
export function getNextProjectId(mode: TowerProjectMode, existingIds: string[]): string {
  const prefix = mode === 'fixed' ? 'play' : 'roguelike';
  const used = new Set(existingIds.map((id) => id.trim().toLowerCase()));
  for (let i = 1; i <= 99; i++) {
    const candidate = `${prefix}${String(i).padStart(2, '0')}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${prefix}${String(existingIds.length + 1).padStart(2, '0')}`;
}

/** 建立可公開遊玩的 GitHub Pages 網址 */
export function getProjectPublicPlayUrl(
  mode: TowerProjectMode,
  projectId: string,
  owner = 'dapuerh',
  repo = 'Tower-of-the-Sorcerer',
): string {
  const slug = projectIdToSlug(normalizeProjectId(mode, projectId, true));
  if (repo.toLowerCase().endsWith('.github.io')) {
    return `https://${repo}/${slug}/`;
  }
  return `https://${owner}.github.io/${repo}/${slug}/`;
}

/** 從專案資料建立目錄索引項目 */
export function buildProjectEntryMeta(
  project: TowerProjectData,
  source: 'repo' | 'local' = 'local',
): ProjectEntryMeta {
  const mode = getProjectMode(project);
  const id = normalizeProjectId(mode, project.meta.projectId, true);
  const isTemplate = isSystemTemplateProject(project);
  return {
    id,
    mode,
    slug: projectIdToSlug(id),
    filePath: getProjectFilePath(mode, id),
    title: project.meta.title || (mode === 'fixed' ? `固定樓層魔塔 (${id})` : `隨機生成魔塔 (${id})`),
    ...(project.meta.playTitle?.trim() ? { playTitle: project.meta.playTitle.trim() } : {}),
    ...(isTemplate ? { isSystemTemplate: true } : {}),
    floorCount: project.floors.length,
    updatedAt: project.meta.updatedAt || new Date().toISOString(),
    source,
  };
}

/** 建立單層空白固定樓層網格（含預設上下樓梯位置，依樓層類型採用對應牆壁樣式） */
export function createBlankFixedFloor(
  floorNumber: number,
  width = 15,
  height = 15,
  options?: { hasUpStair?: boolean; hasDownStair?: boolean; name?: string },
): FloorDef {
  const isTop = floorNumber === FIXED_TOP_FLOOR_NUMBER;
  const isBottom = floorNumber === FIXED_BOTTOM_FLOOR_NUMBER;
  const isDungeon = floorNumber <= -1 && floorNumber >= FIXED_MIN_DUNGEON_FLOOR;
  const wallCell: CellId = isBottom
    ? 'wall_stone_3'
    : isTop
      ? 'wall_stone_2'
      : 'wall';

  const grid: CellId[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) =>
      y === 0 || y === height - 1 || x === 0 || x === width - 1 ? wallCell : 'floor',
    ),
  );

  const midX = Math.floor(width / 2);
  const topY = 1;
  const botY = height - 2;

  const hasUp = options?.hasUpStair ?? (!isTop && !isBottom);
  const hasDown = options?.hasDownStair ?? (!isBottom && floorNumber !== 0);

  let upStairPos = null;
  let downStairPos = null;

  if (hasUp) {
    grid[topY][midX] = 'stairs_up';
    upStairPos = { x: midX, y: topY };
  }
  if (hasDown) {
    grid[botY][midX] = 'stairs_down';
    downStairPos = { x: midX, y: botY };
  }

  const defaultName =
    options?.name ??
    (isTop
      ? '最頂層 · 終焉王座'
      : isBottom
        ? '最底層 · 深淵魔域'
        : isDungeon
          ? `地牢 ${floorNumber} 層`
          : floorNumber === 0
            ? '地面層 · 魔塔廣場'
            : `第 ${floorNumber} 層`);

  return {
    floorNumber,
    name: defaultName,
    fixed: true,
    ...(isBottom ? { hidden: true } : {}),
    grid,
    upStairPos,
    downStairPos,
  };
}

/**
 * 建立全新【固定樓層版本】專案：
 * - 預設 100 層（最底層 -10 + 常規 0/F..97/F + 最頂層 1000 = 100 層）
 * - 最高支援 1010 層（常規 0–999 層、地牢 -1~-9 層、最頂層 1000、最底層 -10）
 * - 完整繼承 60 種怪物、道具、NPC 與變量設定，並永久鎖定為固定樓層模式
 */
export function createFixedTowerProject(options?: {
  projectId?: string;
  title?: string;
  playTitle?: string;
  totalFloors?: number;
  dungeonFloors?: number;
  allowSystemTemplate?: boolean;
}): TowerProjectData {
  const base = createDefaultTowerProject();
  const projectId = normalizeProjectId(
    'fixed',
    options?.projectId ?? 'play01',
    Boolean(options?.allowSystemTemplate),
  );
  const clampedTotal = Math.max(
    1,
    Math.min(FIXED_MAX_TOTAL_FLOORS, Math.floor(options?.totalFloors ?? FIXED_DEFAULT_TOTAL_FLOORS)),
  );
  const dungeonCount = Math.max(
    0,
    Math.min(Math.abs(FIXED_MIN_DUNGEON_FLOOR), Math.floor(options?.dungeonFloors ?? 0)),
  );

  const width = base.config.gridWidth;
  const height = base.config.gridHeight;

  const floors: FloorDef[] = [];

  // Determine how many special & normal floors fit into clampedTotal
  const includeTop = clampedTotal >= 2;
  const includeBottom = clampedTotal >= 3;
  const specialCount = (includeTop ? 1 : 0) + (includeBottom ? 1 : 0);
  const actualDungeonCount = Math.min(dungeonCount, Math.max(0, clampedTotal - specialCount - 1));
  const normalCount = Math.min(
    FIXED_MAX_NORMAL_FLOOR + 1,
    Math.max(1, clampedTotal - specialCount - actualDungeonCount),
  );

  // 1. 最底層 (-10)
  if (includeBottom) {
    const baseBottom = base.floors.find((f) => f.floorNumber === -1);
    if (baseBottom) {
      floors.push({
        ...baseBottom,
        floorNumber: FIXED_BOTTOM_FLOOR_NUMBER,
        name: '最底層 · 深淵魔域',
        fixed: true,
        hidden: true,
        grid: baseBottom.grid.map((r) => [...r]),
      });
    } else {
      floors.push(
        createBlankFixedFloor(FIXED_BOTTOM_FLOOR_NUMBER, width, height, {
          hasUpStair: false,
          hasDownStair: false,
        }),
      );
    }
  }

  // 2. 地牢 (-dungeonCount .. -1)
  for (let d = -actualDungeonCount; d <= -1; d++) {
    floors.push(
      createBlankFixedFloor(d, width, height, {
        hasUpStair: true,
        hasDownStair: d > -actualDungeonCount || includeBottom,
      }),
    );
  }

  // 3. 地面層 (0/F)
  const baseGround = base.floors.find((f) => f.floorNumber === 0);
  if (baseGround) {
    floors.push({
      ...baseGround,
      floorNumber: 0,
      name: '地面層 · 魔塔廣場',
      fixed: true,
      grid: baseGround.grid.map((r) => [...r]),
      // 若有地牢層則下樓梯常駐顯現；否則維持條件隱藏通往最底層
      ...(actualDungeonCount > 0 ? { hiddenDownStairCondition: undefined } : {}),
    });
    if (actualDungeonCount > 0 && floors[floors.length - 1].downStairPos) {
      const dp = floors[floors.length - 1].downStairPos!;
      floors[floors.length - 1].grid[dp.y][dp.x] = 'stairs_down';
    }
  } else {
    floors.push(
      createBlankFixedFloor(0, width, height, {
        hasUpStair: normalCount > 1 || includeTop,
        hasDownStair: actualDungeonCount > 0,
      }),
    );
  }

  // 4. 常規樓層 (1/F .. normalCount - 1)
  for (let fNum = 1; fNum < normalCount; fNum++) {
    const hasUp = fNum < normalCount - 1 || includeTop;
    const fl = createBlankFixedFloor(fNum, width, height, {
      hasUpStair: hasUp,
      hasDownStair: true,
      name: `第 ${fNum} 層`,
    });
    // Put a light starter sample on 1/F so the player can immediately test moving/fighting
    if (fNum === 1) {
      fl.grid[5][7] = 'monster:slime_green';
      fl.grid[7][5] = 'item:potion_small';
      fl.grid[7][9] = 'item:gem_red';
      fl.grid[9][7] = 'item:tool_book';
      fl.grid[9][5] = 'item:tool_teleporter';
    }
    floors.push(fl);
  }

  // 5. 最頂層 (1000)
  if (includeTop) {
    const baseTop = base.floors.find((f) => f.floorNumber === 51);
    if (baseTop) {
      floors.push({
        ...baseTop,
        floorNumber: FIXED_TOP_FLOOR_NUMBER,
        name: '最頂層 · 終焉王座',
        fixed: true,
        grid: baseTop.grid.map((r) => [...r]),
      });
    } else {
      floors.push(
        createBlankFixedFloor(FIXED_TOP_FLOOR_NUMBER, width, height, {
          hasUpStair: false,
          hasDownStair: true,
        }),
      );
    }
  }

  floors.sort((a, b) => a.floorNumber - b.floorNumber);

  // Update iron_boss51 gate floorNumber to FIXED_TOP_FLOOR_NUMBER so 1000F boss gate auto-opens cleanly!
  const nextGates = base.gates ? { ...base.gates } : {};
  if (nextGates.iron_boss51 && nextGates.iron_boss51.condition.kind === 'defeat_monsters') {
    nextGates.iron_boss51 = {
      ...nextGates.iron_boss51,
      condition: {
        ...nextGates.iron_boss51.condition,
        floorNumber: FIXED_TOP_FLOOR_NUMBER,
      },
    };
  }

  const isTemplate = isSystemTemplateId(projectId);
  return {
    ...base,
    meta: {
      projectId,
      projectMode: 'fixed',
      title: options?.title?.trim() || `魔塔固定樓層版 (${projectId})`,
      playTitle: options?.playTitle?.trim() || DEFAULT_PLAY_WINDOW_TITLE,
      ...(isTemplate ? { isSystemTemplate: true } : {}),
      description: `固定樓層版本（共 ${floors.length} 層，最高支援 1010 層：常規 0–999 層、地牢 -1~-9 層、最頂層、最底層）。`,
      updatedAt: new Date().toISOString(),
    },
    config: {
      ...base.config,
      randomMode: false,
      startFloor: 0,
      startPos: { x: 7, y: 13 },
    },
    gates: nextGates,
    floors,
  };
}

/**
 * 建立全新【隨機生成版本】專案：
 * 維持現行 53 層隨機生成魔塔架構（最底層 -1、0/F、1/F..50/F 含 25/F 固定層、最頂層 51），永久鎖定為隨機生成模式。
 */
export function createRoguelikeTowerProject(options?: {
  projectId?: string;
  title?: string;
  playTitle?: string;
  allowSystemTemplate?: boolean;
}): TowerProjectData {
  const base = createDefaultTowerProject();
  const projectId = normalizeProjectId(
    'roguelike',
    options?.projectId ?? 'roguelike01',
    Boolean(options?.allowSystemTemplate),
  );
  const isTemplate = isSystemTemplateId(projectId);
  return {
    ...base,
    meta: {
      ...base.meta,
      projectId,
      projectMode: 'roguelike',
      title: options?.title?.trim() || `魔塔 Roguelike (${projectId})`,
      playTitle: options?.playTitle?.trim() || DEFAULT_PLAY_WINDOW_TITLE,
      ...(isTemplate ? { isSystemTemplate: true } : {}),
      updatedAt: new Date().toISOString(),
    },
    config: {
      ...base.config,
      randomMode: true,
    },
  };
}

/** 計算固定樓層專案中各類樓層統計 */
export function summarizeFixedFloors(project: TowerProjectData): {
  total: number;
  normalFloors: FloorDef[];
  dungeonFloors: FloorDef[];
  hasTop: boolean;
  hasBottom: boolean;
  highestNormal: number;
  deepestDungeon: number;
} {
  const normalFloors = project.floors
    .filter((f) => f.floorNumber >= 0 && f.floorNumber <= FIXED_MAX_NORMAL_FLOOR)
    .sort((a, b) => a.floorNumber - b.floorNumber);
  const dungeonFloors = project.floors
    .filter((f) => f.floorNumber <= -1 && f.floorNumber >= FIXED_MIN_DUNGEON_FLOOR)
    .sort((a, b) => b.floorNumber - a.floorNumber); // -1, -2, ..., -9
  const hasTop = project.floors.some((f) => f.floorNumber === FIXED_TOP_FLOOR_NUMBER);
  const hasBottom = project.floors.some((f) => f.floorNumber === FIXED_BOTTOM_FLOOR_NUMBER);
  const highestNormal = normalFloors.length > 0 ? normalFloors[normalFloors.length - 1].floorNumber : -1;
  const deepestDungeon = dungeonFloors.length > 0 ? dungeonFloors[dungeonFloors.length - 1].floorNumber : 0;

  return {
    total: project.floors.length,
    normalFloors,
    dungeonFloors,
    hasTop,
    hasBottom,
    highestNormal,
    deepestDungeon,
  };
}

export function formatFloorOptionSummary(floor: FloorDef, mode: TowerProjectMode): string {
  return `${formatFloorLabel(floor.floorNumber, 'F', mode)} · ${floor.name}`;
}
