import type { TowerProjectData, TowerProjectMode } from '../types/schema';

/** 隨機生成版：最頂層（魔王固定層）樓層編號 */
export const TOP_FLOOR_NUMBER = 51;
/** 隨機生成版：最底層（隱藏地牢層）樓層編號 */
export const BOTTOM_FLOOR_NUMBER = -1;
/** 地面層樓層編號 */
export const GROUND_FLOOR_NUMBER = 0;
/** 隨機生成版：25/F 固定賢者層樓層編號 */
export const SAGE_FLOOR_NUMBER = 25;

/** 固定樓層版：最頂層樓層編號（高於常規 0–999 層） */
export const FIXED_TOP_FLOOR_NUMBER = 1000;
/** 固定樓層版：最底層樓層編號（低於地牢 -1~-9 層） */
export const FIXED_BOTTOM_FLOOR_NUMBER = -10;
/** 固定樓層版：常規層最大編號（0 ~ 999） */
export const FIXED_MAX_NORMAL_FLOOR = 999;
/** 固定樓層版：地牢層最深編號（-1 ~ -9） */
export const FIXED_MIN_DUNGEON_FLOOR = -9;
/** 固定樓層版：總樓層上限（最多 1010 層） */
export const FIXED_MAX_TOTAL_FLOORS = 1010;
/** 固定樓層版：新建預設總樓層數 */
export const FIXED_DEFAULT_TOTAL_FLOORS = 100;

/** 取得專案模式（固定樓層版 vs 隨機生成版） */
export function getProjectMode(
  project?: Pick<TowerProjectData, 'meta' | 'config'> | null,
): TowerProjectMode {
  if (!project) return 'roguelike';
  if (project.meta?.projectMode === 'fixed') return 'fixed';
  if (project.meta?.projectMode === 'roguelike') return 'roguelike';
  return project.config?.randomMode === false ? 'fixed' : 'roguelike';
}

export function getTopFloorNumber(mode: TowerProjectMode): number {
  return mode === 'fixed' ? FIXED_TOP_FLOOR_NUMBER : TOP_FLOOR_NUMBER;
}

export function getBottomFloorNumber(mode: TowerProjectMode): number {
  return mode === 'fixed' ? FIXED_BOTTOM_FLOOR_NUMBER : BOTTOM_FLOOR_NUMBER;
}

export function isTopFloor(
  floorNumber: number,
  projectOrMode?: Pick<TowerProjectData, 'meta' | 'config'> | TowerProjectMode | null,
): boolean {
  const mode: TowerProjectMode =
    typeof projectOrMode === 'string' ? projectOrMode : getProjectMode(projectOrMode);
  return floorNumber === getTopFloorNumber(mode);
}

export function isBottomFloor(
  floorNumber: number,
  projectOrMode?: Pick<TowerProjectData, 'meta' | 'config'> | TowerProjectMode | null,
): boolean {
  const mode: TowerProjectMode =
    typeof projectOrMode === 'string' ? projectOrMode : getProjectMode(projectOrMode);
  return floorNumber === getBottomFloorNumber(mode);
}

export function isDungeonFloor(
  floorNumber: number,
  projectOrMode?: Pick<TowerProjectData, 'meta' | 'config'> | TowerProjectMode | null,
): boolean {
  const mode: TowerProjectMode =
    typeof projectOrMode === 'string' ? projectOrMode : getProjectMode(projectOrMode);
  return mode === 'fixed' && floorNumber <= -1 && floorNumber >= FIXED_MIN_DUNGEON_FLOOR;
}

/**
 * 將樓層編號轉為玩家可見的樓層名稱：
 * - 固定樓層版：1000 → 最頂層；-10 → 最底層；-1~-9 → 地牢 -N/F；0~999 → N/F
 * - 隨機生成版：51 → 最頂層；-1 → 最底層；其餘 → N/F
 */
export function formatFloorLabel(
  floorNumber: number,
  style: '/F' | 'F' = '/F',
  projectOrMode?: Pick<TowerProjectData, 'meta' | 'config'> | TowerProjectMode | null,
): string {
  const mode: TowerProjectMode =
    typeof projectOrMode === 'string'
      ? projectOrMode
      : projectOrMode
        ? getProjectMode(projectOrMode)
        : floorNumber === FIXED_TOP_FLOOR_NUMBER || floorNumber === FIXED_BOTTOM_FLOOR_NUMBER
          ? 'fixed'
          : 'roguelike';

  if (mode === 'fixed') {
    if (floorNumber === FIXED_TOP_FLOOR_NUMBER) return '最頂層';
    if (floorNumber === FIXED_BOTTOM_FLOOR_NUMBER) return '最底層';
    if (floorNumber <= -1 && floorNumber >= FIXED_MIN_DUNGEON_FLOOR) {
      return style === 'F' ? `地牢${floorNumber}F` : `地牢 ${floorNumber}/F`;
    }
    return style === 'F' ? `${floorNumber}F` : `${floorNumber}/F`;
  }

  if (floorNumber === TOP_FLOOR_NUMBER) return '最頂層';
  if (floorNumber === BOTTOM_FLOOR_NUMBER) return '最底層';
  return style === 'F' ? `${floorNumber}F` : `${floorNumber}/F`;
}

/** 隨機生成模式下仍允許於地圖編輯器編輯的固定樓層（0/F、25/F、最頂層、最底層） */
export function isRandomModeEditableFloor(floorNumber: number): boolean {
  return (
    floorNumber === GROUND_FLOOR_NUMBER ||
    floorNumber === SAGE_FLOOR_NUMBER ||
    floorNumber === TOP_FLOOR_NUMBER ||
    floorNumber === BOTTOM_FLOOR_NUMBER
  );
}

/** 判斷樓層是否因隨機生成模式而在地圖編輯器中被鎖定（固定樓層版本一律不鎖定） */
export function isFloorLockedByRandomMode(project: TowerProjectData, floorNumber: number): boolean {
  if (getProjectMode(project) === 'fixed') return false;
  return Boolean(project.config.randomMode) && !isRandomModeEditableFloor(floorNumber);
}
