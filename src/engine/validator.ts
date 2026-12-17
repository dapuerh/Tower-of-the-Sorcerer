import type { FloorDef, GameConfig, ItemDef, MonsterDef, TowerProjectData } from '../types/schema';
import { normalizeVariableDefs } from './variables';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  data?: TowerProjectData;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function validateTowerProject(raw: unknown): ValidationResult {
  const errors: string[] = [];

  if (!isObject(raw)) {
    return { valid: false, errors: ['根節點必須是 JSON 物件'] };
  }

  if (!isObject(raw.config)) {
    errors.push('缺少 config 設定物件');
  }
  if (!isObject(raw.monsters)) {
    errors.push('缺少 monsters 怪物字典');
  }
  if (!isObject(raw.items)) {
    errors.push('缺少 items 道具字典');
  }
  if (!Array.isArray(raw.floors) || raw.floors.length === 0) {
    errors.push('floors 必須為至少包含 1 層的陣列');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const config = raw.config as Record<string, unknown>;
  if (!isFiniteNumber(config.gridWidth) || config.gridWidth < 5 || config.gridWidth > 25) {
    errors.push('config.gridWidth 必須介於 5 與 25 之間');
  }
  if (!isFiniteNumber(config.gridHeight) || config.gridHeight < 5 || config.gridHeight > 25) {
    errors.push('config.gridHeight 必須介於 5 與 25 之間');
  }
  if (!isObject(config.initialHero)) {
    errors.push('缺少 config.initialHero 初始主角屬性');
  } else {
    const h = config.initialHero;
    for (const field of ['hp', 'atk', 'def', 'gold', 'exp']) {
      if (!isFiniteNumber(h[field])) {
        errors.push(`config.initialHero.${field} 必須是數字`);
      }
    }
    if (!isObject(h.keys)) {
      errors.push('缺少 config.initialHero.keys 鑰匙欄位');
    }
  }
  if (!isObject(config.startPos) || !isFiniteNumber(config.startPos.x) || !isFiniteNumber(config.startPos.y)) {
    errors.push('config.startPos 必須包含有效的 x 與 y 座標');
  }

  const monsters = raw.monsters as Record<string, unknown>;
  for (const [key, val] of Object.entries(monsters)) {
    if (!isObject(val)) {
      errors.push(`怪物 ${key} 格式錯誤`);
      continue;
    }
    if (typeof val.name !== 'string' || !val.name.trim()) {
      errors.push(`怪物 ${key} 缺少名稱`);
    }
    for (const stat of ['hp', 'atk', 'def', 'gold', 'exp']) {
      if (!isFiniteNumber(val[stat])) {
        errors.push(`怪物 ${key} 的 ${stat} 必須為數字`);
      }
    }
    if (!Array.isArray(val.traits)) {
      errors.push(`怪物 ${key} 的 traits 必須為陣列`);
    }
  }

  const items = raw.items as Record<string, unknown>;
  for (const [key, val] of Object.entries(items)) {
    if (!isObject(val) || typeof val.name !== 'string' || !isObject(val.effect)) {
      errors.push(`道具 ${key} 格式錯誤`);
    }
  }

  const floors = raw.floors as unknown[];
  const floorNumbers = new Set<number>();
  const expectedH = isFiniteNumber(config.gridHeight) ? config.gridHeight : 11;
  const expectedW = isFiniteNumber(config.gridWidth) ? config.gridWidth : 11;

  floors.forEach((f, idx) => {
    if (!isObject(f)) {
      errors.push(`第 ${idx + 1} 個樓層格式錯誤`);
      return;
    }
    if (!isFiniteNumber(f.floorNumber)) {
      errors.push(`第 ${idx + 1} 個樓層缺少 floorNumber`);
    } else if (floorNumbers.has(f.floorNumber)) {
      errors.push(`樓層編號 ${f.floorNumber} 重複`);
    } else {
      floorNumbers.add(f.floorNumber);
    }
    if (!Array.isArray(f.grid) || f.grid.length !== expectedH) {
      errors.push(`樓層 ${String(f.floorNumber)} 的 grid 列數必須為 ${expectedH}`);
    } else {
      for (let r = 0; r < f.grid.length; r++) {
        const row = f.grid[r];
        if (!Array.isArray(row) || row.length !== expectedW) {
          errors.push(`樓層 ${String(f.floorNumber)} 第 ${r} 列的欄數必須為 ${expectedW}`);
          break;
        }
      }
    }
  });

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  const defaultPoisonStages: GameConfig['poison']['stages'] = [
    { damagePerStep: 5, triggerChance: 0.06 },
    { damagePerStep: 10, triggerChance: 0.12 },
    { damagePerStep: 20, triggerChance: 0.18 },
  ];

  const normalizedPoison: GameConfig['poison'] = (() => {
    if (isObject(config.poison) && Array.isArray(config.poison.stages) && config.poison.stages.length === 3) {
      const stages = config.poison.stages.map((st, idx) => {
        const fallback = defaultPoisonStages[idx];
        if (!isObject(st)) return fallback;
        return {
          damagePerStep: isFiniteNumber(st.damagePerStep)
            ? Math.max(0, st.damagePerStep)
            : fallback.damagePerStep,
          triggerChance: isFiniteNumber(st.triggerChance)
            ? Math.min(1, Math.max(0, st.triggerChance))
            : fallback.triggerChance,
        };
      }) as GameConfig['poison']['stages'];
      return { stages };
    }
    return { stages: defaultPoisonStages };
  })();

  const rawThresholds = isObject(config.combatThresholds) ? config.combatThresholds : null;
  const normalizedThresholds = {
    atkThreshold:
      rawThresholds && isFiniteNumber(rawThresholds.atkThreshold)
        ? Math.max(0, Math.round(rawThresholds.atkThreshold))
        : 20,
    defThreshold:
      rawThresholds && isFiniteNumber(rawThresholds.defThreshold)
        ? Math.max(0, Math.round(rawThresholds.defThreshold))
        : 20,
  };

  const rawMeta = isObject(raw.meta) ? raw.meta : null;
  const rawProjectMode =
    rawMeta?.projectMode === 'fixed' || rawMeta?.projectMode === 'roguelike'
      ? rawMeta.projectMode
      : typeof config.randomMode === 'boolean'
        ? config.randomMode
          ? 'roguelike'
          : 'fixed'
        : 'roguelike';
  const rawProjectId =
    rawMeta && typeof rawMeta.projectId === 'string' && rawMeta.projectId.trim()
      ? rawMeta.projectId.trim()
      : rawProjectMode === 'fixed'
        ? 'play01'
        : 'roguelike01';

  const normalizedConfig: GameConfig = {
    ...(raw.config as unknown as GameConfig),
    randomMode: rawProjectMode === 'roguelike',
    poison: normalizedPoison,
    combatThresholds: normalizedThresholds,
    shop: isObject(config.shop)
      ? (config.shop as unknown as GameConfig['shop'])
      : {
          name: '金幣商店',
          pricingMode: 'linear',
          baseCost: 20,
          costStep: 3,
          hpGain: 400,
          atkGain: 2,
          defGain: 2,
          antidoteCost: 30,
        },
  };

  const normalizedVariables = Array.isArray(raw.variables)
    ? normalizeVariableDefs(
        raw.variables
          .filter(
            (v): v is Record<string, unknown> =>
              isObject(v) && typeof v.name === 'string' && v.name.trim().length > 0,
          )
          .map((v) => ({
            ...(typeof v.id === 'string' ? { id: v.id.trim() } : {}),
            name: (v.name as string).trim(),
            initialValue: isFiniteNumber(v.initialValue) ? v.initialValue : 0,
            ...(typeof v.description === 'string' ? { description: v.description } : {}),
          })),
      )
    : undefined;

  const normalizedPlayTitle =
    rawMeta && typeof rawMeta.playTitle === 'string' && rawMeta.playTitle.trim()
      ? rawMeta.playTitle.trim()
      : undefined;
  const normalizedIsSystemTemplate =
    Boolean(rawMeta?.isSystemTemplate) ||
    rawProjectId.toLowerCase() === 'play00' ||
    rawProjectId.toLowerCase() === 'roguelike00';

  const normalized: TowerProjectData = {
    schemaVersion: isFiniteNumber(raw.schemaVersion) ? raw.schemaVersion : 1,
    meta: {
      projectId: rawProjectId,
      projectMode: rawProjectMode,
      title: rawMeta && typeof rawMeta.title === 'string' ? rawMeta.title : '自訂魔塔專案',
      ...(normalizedPlayTitle ? { playTitle: normalizedPlayTitle } : {}),
      ...(normalizedIsSystemTemplate ? { isSystemTemplate: true } : {}),
      description: rawMeta && typeof rawMeta.description === 'string' ? rawMeta.description : '',
      updatedAt:
        rawMeta && typeof rawMeta.updatedAt === 'string'
          ? rawMeta.updatedAt
          : new Date().toISOString(),
    },
    config: normalizedConfig,
    monsters: raw.monsters as Record<string, MonsterDef>,
    items: raw.items as Record<string, ItemDef>,
    ...(isObject(raw.gates) ? { gates: raw.gates as TowerProjectData['gates'] } : {}),
    ...(isObject(raw.npcs) ? { npcs: raw.npcs as TowerProjectData['npcs'] } : {}),
    ...(normalizedVariables ? { variables: normalizedVariables } : {}),
    floors: (raw.floors as FloorDef[]).sort((a, b) => a.floorNumber - b.floorNumber),
  };

  return { valid: true, errors: [], data: normalized };
}
