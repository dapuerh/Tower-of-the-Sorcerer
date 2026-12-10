declare const __APP_EDITION__: 'standard' | 'developer' | undefined;

export type AppEdition = 'standard' | 'developer';

/**
 * 編譯期版本常數（由 Vite define 注入）：
 * - standard：一般玩家版本（僅保留遊玩窗口，編譯期移除編輯器／後台／作弊介面）
 * - developer：開發者版本（保留完整地圖編輯器、怪物與道具後台、開發者作弊、素材管理與 JSON 匯入匯出）
 */
export const APP_EDITION: AppEdition =
  typeof __APP_EDITION__ !== 'undefined' && __APP_EDITION__ === 'standard'
    ? 'standard'
    : 'developer';

export const IS_STANDARD_EDITION = APP_EDITION === 'standard';
export const IS_DEVELOPER_EDITION = APP_EDITION === 'developer';
