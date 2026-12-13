import type { TowerProjectData } from '../types/schema';

/** 最頂層（魔王固定層）樓層編號 */
export const TOP_FLOOR_NUMBER = 51;
/** 最底層（隱藏地牢層）樓層編號 */
export const BOTTOM_FLOOR_NUMBER = -1;
/** 地面層樓層編號 */
export const GROUND_FLOOR_NUMBER = 0;
/** 25/F 固定賢者層樓層編號 */
export const SAGE_FLOOR_NUMBER = 25;

/**
 * 將樓層編號轉為玩家可見的樓層名稱：
 * - 51 → 最頂層
 * - -1 → 最底層
 * - 其他 → `N/F`（style = 'F' 時為 `NF`）
 */
export function formatFloorLabel(floorNumber: number, style: '/F' | 'F' = '/F'): string {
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

/** 判斷樓層是否因啟用隨機生成模式而在地圖編輯器中被鎖定 */
export function isFloorLockedByRandomMode(project: TowerProjectData, floorNumber: number): boolean {
  return Boolean(project.config.randomMode) && !isRandomModeEditableFloor(floorNumber);
}
