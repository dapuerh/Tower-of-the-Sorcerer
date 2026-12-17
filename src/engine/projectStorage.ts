import {
  buildProjectEntryMeta,
  getProjectFilePath,
  isSystemTemplateId,
  isSystemTemplateProject,
  normalizeProjectId,
} from '../data/projectFactory';
import { getProjectMode } from './floorLabel';
import { validateTowerProject } from './validator';
import type { ProjectEntryMeta, SaveSlot, TowerProjectData, TowerProjectMode } from '../types/schema';

const IDB_NAME = 'MagicTowerProjeditDB_v1';
const IDB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_SAVES = 'saves';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_SAVES)) {
          db.createObjectStore(STORE_SAVES, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

interface StoredProjectRecord {
  id: string;
  meta: ProjectEntryMeta;
  project: TowerProjectData;
}

/** 將魔塔專案寫入瀏覽器 IndexedDB（支援 1010 層大專案；系統樣板禁止覆寫） */
export async function saveLocalProjectToIdb(project: TowerProjectData): Promise<ProjectEntryMeta> {
  const meta = buildProjectEntryMeta(project, isSystemTemplateProject(project) ? 'repo' : 'local');
  if (isSystemTemplateProject(project)) {
    return meta;
  }
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_PROJECTS, 'readwrite');
        const record: StoredProjectRecord = { id: meta.id, meta, project };
        tx.objectStore(STORE_PROJECTS).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  return meta;
}

/** 從 IndexedDB 刪除指定專案（系統樣板不可刪除） */
export async function deleteLocalProjectFromIdb(projectId: string): Promise<boolean> {
  if (isSystemTemplateId(projectId)) return false;
  const db = await openDb();
  if (!db) return true;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(projectId);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/** 從 IndexedDB 讀取指定專案 */
export async function loadLocalProjectFromIdb(projectId: string): Promise<TowerProjectData | null> {
  if (isSystemTemplateId(projectId)) return null;
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(projectId);
      req.onsuccess = () => {
        const rec = req.result as StoredProjectRecord | undefined;
        resolve(rec?.project ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** 列出所有存放在瀏覽器 IndexedDB 中的專案索引（排除系統樣板） */
export async function listLocalProjectsFromIdb(): Promise<ProjectEntryMeta[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => {
        const list = (req.result as StoredProjectRecord[] | undefined) ?? [];
        resolve(
          list
            .filter((r) => r?.meta?.id && !isSystemTemplateId(r.meta.id))
            .map((r) => ({ ...r.meta, source: 'local' as const })),
        );
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/** 若正在本地 Vite 開發伺服器執行，同步將專案檔案寫入磁碟 `projedit/...`（系統樣板禁止寫入） */
export async function trySaveProjectToDevDisk(
  project: TowerProjectData,
): Promise<{ ok: boolean; filePath?: string; error?: string }> {
  try {
    if (isSystemTemplateProject(project)) {
      return { ok: false, error: '系統樣板不允許儲存或覆寫。' };
    }
    if (typeof window === 'undefined') return { ok: false };
    const mode = getProjectMode(project);
    const id = normalizeProjectId(mode, project.meta.projectId, false);
    const filePath = getProjectFilePath(mode, id);
    const res = await fetch('/api/projedit/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id,
        mode,
        filePath,
        project,
      }),
    });
    if (!res.ok) {
      let errMsg: string | undefined;
      try {
        const body = (await res.json()) as { error?: string };
        errMsg = body.error;
      } catch {
        // ignore
      }
      return { ok: false, error: errMsg };
    }
    return { ok: true, filePath };
  } catch {
    return { ok: false };
  }
}

/** 透過本地 Vite 開發伺服器刪除指定專案檔（系統樣板禁止刪除） */
export async function tryDeleteProjectFromDevDisk(
  entry: ProjectEntryMeta,
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (entry.isSystemTemplate || isSystemTemplateId(entry.id)) {
      return { ok: false, error: '系統樣板不可刪除。' };
    }
    if (typeof window === 'undefined') return { ok: false };
    const res = await fetch('/api/projedit/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: entry.id,
        filePath: entry.filePath,
      }),
    });
    if (!res.ok) return { ok: false };
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/** 讀取已發布或本地磁碟的 `projedit/index.json` 專案清單 */
export async function fetchPublishedProjectIndex(): Promise<ProjectEntryMeta[]> {
  if (typeof window === 'undefined') return [];

  // 1. 優先嘗試本地 Vite 開發伺服器動態 API
  try {
    const apiRes = await fetch(`/api/projedit/list?t=${Date.now()}`, { cache: 'no-store' });
    if (apiRes.ok) {
      const data = (await apiRes.json()) as { projects?: ProjectEntryMeta[] };
      if (Array.isArray(data.projects)) {
        return data.projects.map((p) => ({
          ...p,
          isSystemTemplate: Boolean(p.isSystemTemplate) || isSystemTemplateId(p.id),
          source: 'repo' as const,
        }));
      }
    }
  } catch {
    // 非本地開發伺服器環境，改讀靜態 projedit/index.json
  }

  // 2. 讀取 GitHub Pages `/dev/projedit/index.json`（或相對於 BASE_URL）
  try {
    const baseUrl = import.meta.env.BASE_URL ?? '/';
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const res = await fetch(`${cleanBase}projedit/index.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const data = (await res.json()) as { projects?: ProjectEntryMeta[] };
      if (Array.isArray(data.projects)) {
        return data.projects.map((p) => ({
          ...p,
          isSystemTemplate: Boolean(p.isSystemTemplate) || isSystemTemplateId(p.id),
          source: 'repo' as const,
        }));
      }
    }
  } catch {
    // 靜默忽略
  }

  return [];
}

/** 依 ProjectEntryMeta 讀取完整專案 JSON（系統樣板一律從倉庫/磁碟讀取最新原檔） */
export async function loadProjectByEntry(entry: ProjectEntryMeta): Promise<TowerProjectData | null> {
  const isTemplate = Boolean(entry.isSystemTemplate) || isSystemTemplateId(entry.id);

  // Check local IndexedDB first only for non-template local entries
  if (!isTemplate && entry.source === 'local') {
    const localProj = await loadLocalProjectFromIdb(entry.id);
    if (localProj) return localProj;
  }

  // Try fetching from static / dev server projedit path
  try {
    const baseUrl = import.meta.env.BASE_URL ?? '/';
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const cleanRel = entry.filePath.replace(/^\/+/, '');
    const candidates = [`${cleanBase}${cleanRel}`, `/${cleanRel}`];
    for (const url of candidates) {
      const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) continue;
      const raw: unknown = await res.json();
      const validated = validateTowerProject(raw);
      if (validated.valid && validated.data) {
        return validated.data;
      }
    }
  } catch {
    // Fallback to IndexedDB
  }

  if (isTemplate) return null;
  return loadLocalProjectFromIdb(entry.id);
}

/** 合併倉庫專案清單與本機 IndexedDB 清單（系統樣板一律置頂且不允許被本機覆寫） */
export async function loadMergedProjectRegistry(): Promise<ProjectEntryMeta[]> {
  const [repoList, localList] = await Promise.all([
    fetchPublishedProjectIndex(),
    listLocalProjectsFromIdb(),
  ]);

  const merged = new Map<string, ProjectEntryMeta>();
  for (const item of repoList) {
    merged.set(item.id, item);
  }
  for (const item of localList) {
    if (isSystemTemplateId(item.id)) continue;
    const existing = merged.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      merged.set(item.id, item);
    }
  }

  return Array.from(merged.values()).sort((a, b) => {
    const aTpl = a.isSystemTemplate || isSystemTemplateId(a.id) ? 0 : 1;
    const bTpl = b.isSystemTemplate || isSystemTemplateId(b.id) ? 0 : 1;
    if (aTpl !== bTpl) return aTpl - bTpl;
    if (a.mode !== b.mode) return a.mode === 'fixed' ? -1 : 1;
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });
}

/** 依專案模式與 ID 隔離存檔槽儲存鍵（確保固定樓層版本與隨機生成版本存檔絕不混用） */
export function getSaveSlotsStorageKey(
  edition: 'standard' | 'developer',
  mode: TowerProjectMode,
  projectId: string,
): string {
  const cleanId = normalizeProjectId(mode, projectId);
  return `magic_tower_saves_${edition}_${mode}_${cleanId}_v2`;
}

/** 儲存該專案的存檔槽（優先 IndexedDB 避免 1010 層撐爆 localStorage，並盡力鏡像小檔案至 localStorage） */
export async function persistProjectSaveSlots(
  storageKey: string,
  slots: Record<number, SaveSlot>,
): Promise<void> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_SAVES, 'readwrite');
        tx.objectStore(STORE_SAVES).put({ key: storageKey, slots });
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const serialized = JSON.stringify(slots);
      if (serialized.length < 1_500_000) {
        localStorage.setItem(storageKey, serialized);
      }
    }
  } catch {
    // Ignore localStorage quota exceeded when IDB already persisted
  }
}

/** 讀取該專案的存檔槽 */
export async function loadProjectSaveSlots(storageKey: string): Promise<Record<number, SaveSlot>> {
  const db = await openDb();
  if (db) {
    const fromIdb = await new Promise<Record<number, SaveSlot> | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_SAVES, 'readonly');
        const req = tx.objectStore(STORE_SAVES).get(storageKey);
        req.onsuccess = () => {
          const rec = req.result as { key: string; slots?: Record<number, SaveSlot> } | undefined;
          resolve(rec?.slots ?? null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (fromIdb) return fromIdb;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(storageKey);
      if (raw) return JSON.parse(raw) as Record<number, SaveSlot>;
    }
  } catch {
    // Ignore parse error
  }
  return {};
}

/** 觸發瀏覽器下載專案 JSON 至本機磁碟（檔名如 play01.json / roguelike01.json） */
export function triggerDownloadProjectJson(project: TowerProjectData): string {
  const mode = getProjectMode(project);
  const id = normalizeProjectId(mode, project.meta.projectId);
  const fileName = `${id}.json`;
  const jsonText = `${JSON.stringify(project, null, 2)}\n`;
  if (typeof document !== 'undefined') {
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  return fileName;
}
