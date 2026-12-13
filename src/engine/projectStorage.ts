import {
  buildProjectEntryMeta,
  getProjectFilePath,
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

/** 將魔塔專案寫入瀏覽器 IndexedDB（支援 1010 層大專案，不受 localStorage 5MB 限制） */
export async function saveLocalProjectToIdb(project: TowerProjectData): Promise<ProjectEntryMeta> {
  const meta = buildProjectEntryMeta(project, 'local');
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

/** 從 IndexedDB 讀取指定專案 */
export async function loadLocalProjectFromIdb(projectId: string): Promise<TowerProjectData | null> {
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

/** 列出所有存放在瀏覽器 IndexedDB 中的專案索引 */
export async function listLocalProjectsFromIdb(): Promise<ProjectEntryMeta[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => {
        const list = (req.result as StoredProjectRecord[] | undefined) ?? [];
        resolve(list.map((r) => ({ ...r.meta, source: 'local' as const })));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/** 若正在本地 Vite 開發伺服器執行，同步將專案檔案寫入磁碟 `projedit/<play|roguelike>/<id>.json`（缺資料夾自動建立） */
export async function trySaveProjectToDevDisk(
  project: TowerProjectData,
): Promise<{ ok: boolean; filePath?: string }> {
  try {
    if (typeof window === 'undefined') return { ok: false };
    const mode = getProjectMode(project);
    const id = normalizeProjectId(mode, project.meta.projectId);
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
    if (!res.ok) return { ok: false };
    return { ok: true, filePath };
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
        return data.projects.map((p) => ({ ...p, source: 'repo' as const }));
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
        return data.projects.map((p) => ({ ...p, source: 'repo' as const }));
      }
    }
  } catch {
    // 靜默忽略
  }

  return [];
}

/** 依 ProjectEntryMeta 讀取完整專案 JSON（優先讀本機較新修改，否則 fetch projedit/<folder>/<id>.json） */
export async function loadProjectByEntry(entry: ProjectEntryMeta): Promise<TowerProjectData | null> {
  // Check local IndexedDB first if entry is marked local
  if (entry.source === 'local') {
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

  return loadLocalProjectFromIdb(entry.id);
}

/** 合併倉庫專案清單與本機 IndexedDB 清單（以最新 updatedAt 為主並去重） */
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
    const existing = merged.get(item.id);
    if (!existing || item.updatedAt >= existing.updatedAt) {
      merged.set(item.id, item);
    }
  }

  return Array.from(merged.values()).sort((a, b) => {
    if (a.mode !== b.mode) return a.mode === 'fixed' ? -1 : 1;
    return a.id.localeCompare(b.id);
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
