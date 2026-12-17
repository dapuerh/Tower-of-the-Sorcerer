import type { VariableDef } from '../types/schema';

/** 單一專案可建立的變量數量上限（var001 ～ var099） */
export const MAX_VARIABLES = 99;

const VARIABLE_ID_RE = /^var(00[1-9]|0[1-9]\d)$/;

/** 將 1～99 的整數格式化為固定三位數的變量編號（例如 1 → var001、99 → var099） */
export function formatVariableId(index: number): string {
  const clamped = Math.max(1, Math.min(MAX_VARIABLES, Math.floor(index)));
  return `var${String(clamped).padStart(3, '0')}`;
}

/** 檢查是否為合法的變量編號（var001 ～ var099） */
export function isValidVariableId(id: unknown): id is string {
  return typeof id === 'string' && VARIABLE_ID_RE.test(id.trim());
}

/** 取得下一個尚未使用的最小變量編號（var001 ～ var099），若 99 個已滿則回傳 null */
export function getNextVariableId(existing: readonly VariableDef[]): string | null {
  const used = new Set<string>();
  for (const v of existing) {
    if (isValidVariableId(v.id)) {
      used.add(v.id.trim());
    }
  }
  for (let i = 1; i <= MAX_VARIABLES; i += 1) {
    const candidate = formatVariableId(i);
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

/**
 * 正規化變量定義陣列：
 * - 保留既有且合法唯一的 var001～var099 編號（既有編號不可變動）
 * - 為缺少或重複編號的舊資料自動補配最小可用編號
 * - 依名稱去重並限制總數上限為 99 個
 */
export function normalizeVariableDefs(rawList: readonly VariableDef[]): VariableDef[] {
  const deduped: VariableDef[] = [];
  const seenNames = new Set<string>();
  for (const v of rawList) {
    const name = v.name.trim();
    if (!name || seenNames.has(name)) continue;
    seenNames.add(name);
    deduped.push({
      ...(isValidVariableId(v.id) ? { id: v.id.trim() } : {}),
      name,
      initialValue: Number.isFinite(v.initialValue) ? v.initialValue : 0,
      ...(typeof v.description === 'string' && v.description.trim()
        ? { description: v.description.trim() }
        : {}),
    });
    if (deduped.length >= MAX_VARIABLES) break;
  }

  const usedIds = new Set<string>();
  const result: VariableDef[] = [];
  const missingIndices: number[] = [];

  for (let i = 0; i < deduped.length; i += 1) {
    const item = deduped[i];
    if (item.id && !usedIds.has(item.id)) {
      usedIds.add(item.id);
      result.push(item);
    } else {
      result.push({ ...item, id: undefined });
      missingIndices.push(i);
    }
  }

  let cursor = 1;
  for (const idx of missingIndices) {
    while (cursor <= MAX_VARIABLES && usedIds.has(formatVariableId(cursor))) {
      cursor += 1;
    }
    if (cursor > MAX_VARIABLES) break;
    const assigned = formatVariableId(cursor);
    usedIds.add(assigned);
    result[idx] = { ...result[idx], id: assigned };
    cursor += 1;
  }

  return result;
}
