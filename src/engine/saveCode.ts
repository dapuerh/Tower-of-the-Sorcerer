import { formatFloorLabel, getProjectMode } from './floorLabel';
import type {
  CellId,
  Direction,
  EndingType,
  GameDifficulty,
  GameRuntimeState,
  PoisonLevel,
  TowerProjectData,
} from '../types/schema';
import { createInitialRuntime } from './gameLogic';
import { parseSeedCode } from './randomTower';

const FACING_LIST: readonly Direction[] = ['down', 'left', 'right', 'up'];
const DIFF_TO_CODE: Record<GameDifficulty, 'e' | 'n'> = {
  easy: 'e',
  normal: 'n',
};
const CODE_TO_DIFF: Record<string, GameDifficulty> = {
  e: 'easy',
  n: 'normal',
};

interface FloorDiffPayload {
  /** 變成 'floor' 的格子一維索引 (y * gridWidth + x) */
  c?: number[];
  /** 變成非 'floor' 的格子變更 [index, cellId] */
  x?: [number, string][];
}

interface ShareSavePayloadV1 {
  v: 1;
  /** 專案模式代碼：f = 固定樓層版本, r = 隨機生成版本（兩者存檔碼嚴格不可互通） */
  m?: 'f' | 'r';
  /** 專案文件識別碼（例如 play01、roguelike01） */
  p?: string;
  /** 後台數值指紋（怪物 / 玩家初始 / 道具 / 商店 / 中毒 / 固定地圖任一變動即失效） */
  h: string;
  /** 隨機生成碼（固定地圖模式為 null） */
  s: string | null;
  /** 難度代碼：e=簡單, n=一般 */
  d: 'e' | 'n' | 'h';
  /** 當前樓層 */
  f: number;
  /** 已造訪樓層 */
  vf: number[];
  /**
   * 勇者完整狀態陣列：
   * [hp, atk, def, critRate, critDamage, gold, exp, kY, kB, kR, x, y, facingIdx, poisonLevel, hasBook, hasTeleporter]
   */
  hr: [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  sp: number;
  dc: number;
  /** 0=playing, 1=victory, 2=gameover */
  st: 0 | 1 | 2;
  /** 衰弱等級 (0~3) */
  wl?: 0 | 1 | 2 | 3;
  et?: EndingType;
  fl?: Record<string, boolean>;
  vr?: Record<string, number>;
  og?: string[];
  df?: Record<string, FloorDiffPayload>;
}

export type DecodeShareCodeResult =
  | {
      ok: true;
      runtime: GameRuntimeState;
      difficulty: GameDifficulty;
      runSeed: string | null;
      floorNumber: number;
    }
  | {
      ok: false;
      reason: 'expired' | 'invalid' | 'mode_mismatch';
      message: string;
    };

/** Canonical JSON stringify with deterministic key ordering */
function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/** Dual-lane FNV-1a 64-bit fingerprint encoded as 16 lowercase hex chars */
function hash64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch ^ ((i & 0xff) + 0x9e);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  h1 ^= h2 >>> 13;
  h1 = Math.imul(h1, 0x01000193) >>> 0;
  h2 ^= h1 >>> 16;
  h2 = Math.imul(h2, 0xc2b2ae35) >>> 0;
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/**
 * 計算專案後台數值版本指紋：
 * 涵蓋專案模式（固定版／隨機版）、專案 ID、怪物屬性、勇者初始屬性、道具屬性、商店與中毒設定、鐵門閘條件與固定/非隨機樓層配置。
 * 只要後台任一數值調整，或切換不同版本模式，先前的存檔碼即判定失效。
 */
export function computeProjectBalanceHash(project: TowerProjectData): string {
  const monsters = Object.values(project.monsters)
    .map((m) => ({
      id: m.id,
      hp: m.hp,
      atk: m.atk,
      def: m.def,
      gold: m.gold,
      exp: m.exp,
      traits: [...(m.traits ?? [])].sort(),
      critRate: m.critRate ?? null,
      critDamage: m.critDamage ?? null,
      isBoss: Boolean(m.isBoss),
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const items = Object.values(project.items)
    .map((it) => ({
      id: it.id,
      category: it.category,
      effect: it.effect,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const gates = Object.values(project.gates ?? {})
    .map((g) => ({
      id: g.id,
      condition: g.condition,
    }))
    .sort((a, b) => a.id.localeCompare(b.id));

  const projectMode = getProjectMode(project);
  const randomMode = projectMode === 'roguelike';
  const floors = [...project.floors]
    .sort((a, b) => a.floorNumber - b.floorNumber)
    .map((f) => ({
      floorNumber: f.floorNumber,
      fixed: Boolean(f.fixed),
      upStairPos: f.upStairPos ?? null,
      downStairPos: f.downStairPos ?? null,
      grid: f.fixed || !randomMode ? f.grid : null,
    }));

  const canonical = stableStringify({
    projectMode,
    projectId: project.meta?.projectId ?? null,
    config: {
      gridWidth: project.config.gridWidth,
      gridHeight: project.config.gridHeight,
      startFloor: project.config.startFloor,
      startPos: project.config.startPos,
      randomMode,
      initialHero: project.config.initialHero,
      shop: project.config.shop,
      poison: project.config.poison ?? null,
      combatThresholds: project.config.combatThresholds ?? { atkThreshold: 20, defThreshold: 20 },
    },
    monsters,
    items,
    gates,
    floors,
  });

  return hash64Hex(canonical);
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(padded + '='.repeat(padLen));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function deflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const copy = new Uint8Array(input.byteLength);
    copy.set(input);
    const stream = new Blob([copy]).stream().pipeThrough(
      new CompressionStream('deflate-raw'),
    );
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

async function inflateRaw(input: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null;
  try {
    const copy = new Uint8Array(input.byteLength);
    copy.set(input);
    const stream = new Blob([copy]).stream().pipeThrough(
      new DecompressionStream('deflate-raw'),
    );
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

/**
 * 將當下完整遊戲進度編碼為免後端、可跨裝置分享的壓縮存檔碼（MT1-...），並嵌入後台數值指紋。
 */
export async function encodeShareSaveCode(
  runtime: GameRuntimeState,
  project: TowerProjectData,
): Promise<{ saveCode: string; balanceHash: string }> {
  const balanceHash = computeProjectBalanceHash(project);
  const difficulty: GameDifficulty = runtime.difficulty ?? 'normal';
  const parsedSeed = runtime.runSeed ? parseSeedCode(runtime.runSeed) : null;

  const baseRuntime = createInitialRuntime(
    project,
    parsedSeed ? { seed: parsedSeed.numericSeed, difficulty } : { difficulty },
  );

  const w = project.config.gridWidth;
  const h = project.config.gridHeight;
  const floorDiffs: Record<string, FloorDiffPayload> = {};

  for (const [floorKey, curGrid] of Object.entries(runtime.floorGrids)) {
    const floorNum = Number(floorKey);
    const baseGrid =
      baseRuntime.floorGrids[floorNum] ??
      project.floors.find((fl) => fl.floorNumber === floorNum)?.grid;
    if (!curGrid || !baseGrid) continue;

    const cleared: number[] = [];
    const changed: [number, string][] = [];

    for (let y = 0; y < h; y++) {
      const curRow = curGrid[y];
      const baseRow = baseGrid[y];
      if (!curRow || !baseRow) continue;
      for (let x = 0; x < w; x++) {
        const curCell = curRow[x];
        if (curCell !== baseRow[x]) {
          const idx = y * w + x;
          if (curCell === 'floor') {
            cleared.push(idx);
          } else {
            changed.push([idx, curCell]);
          }
        }
      }
    }

    if (cleared.length > 0 || changed.length > 0) {
      const entry: FloorDiffPayload = {};
      if (cleared.length > 0) entry.c = cleared;
      if (changed.length > 0) entry.x = changed;
      floorDiffs[floorKey] = entry;
    }
  }

  const truthyFlags: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(runtime.flags ?? {})) {
    if (v) truthyFlags[k] = true;
  }

  const nonZeroVars: Record<string, number> = {};
  for (const [k, v] of Object.entries(runtime.variables ?? {})) {
    if (typeof v === 'number' && v !== 0) nonZeroVars[k] = v;
  }

  const facingIdx = Math.max(0, FACING_LIST.indexOf(runtime.hero.facing));
  const payload: ShareSavePayloadV1 = {
    v: 1,
    m: getProjectMode(project) === 'fixed' ? 'f' : 'r',
    ...(project.meta?.projectId ? { p: project.meta.projectId } : {}),
    h: balanceHash,
    s: runtime.runSeed ?? null,
    d: DIFF_TO_CODE[difficulty] ?? 'n',
    f: runtime.currentFloor,
    vf: [...runtime.visitedFloors],
    hr: [
      runtime.hero.hp,
      runtime.hero.atk,
      runtime.hero.def,
      runtime.hero.critRate ?? 5,
      runtime.hero.critDamage ?? 150,
      runtime.hero.gold,
      runtime.hero.exp,
      runtime.hero.keys.yellow,
      runtime.hero.keys.blue,
      runtime.hero.keys.red,
      runtime.hero.pos.x,
      runtime.hero.pos.y,
      facingIdx,
      runtime.hero.statuses?.poisonLevel ?? 0,
      runtime.hero.tools?.monsterBook ? 1 : 0,
      runtime.hero.tools?.teleporter ? 1 : 0,
    ],
    sp: runtime.shopPurchases,
    dc: runtime.defeatedCount,
    st: runtime.status === 'victory' ? 1 : runtime.status === 'gameover' ? 2 : 0,
  };

  const weakenLvl = runtime.hero.statuses?.weakenLevel ?? 0;
  if (weakenLvl > 0) payload.wl = weakenLvl;
  if (runtime.endingType) payload.et = runtime.endingType;
  if (Object.keys(truthyFlags).length > 0) payload.fl = truthyFlags;
  if (Object.keys(nonZeroVars).length > 0) payload.vr = nonZeroVars;
  if (runtime.openedGates.length > 0) payload.og = [...runtime.openedGates];
  if (Object.keys(floorDiffs).length > 0) payload.df = floorDiffs;

  const rawBytes = new TextEncoder().encode(JSON.stringify(payload));
  const compressed = await deflateRaw(rawBytes);

  if (compressed && compressed.length < rawBytes.length) {
    return {
      saveCode: `MT1-${bytesToBase64Url(compressed)}`,
      balanceHash,
    };
  }
  return {
    saveCode: `MT0-${bytesToBase64Url(rawBytes)}`,
    balanceHash,
  };
}

/** 支援玩家直接貼上存檔碼，或貼上完整分享網址 (?save=...) */
export function extractSaveCodeFromInput(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('?save=') || trimmed.includes('&save=')) {
    try {
      const url = new URL(trimmed, 'https://example.invalid');
      const param = url.searchParams.get('save');
      if (param) return param.trim();
    } catch {
      const match = trimmed.match(/[?&]save=([^&#\s]+)/i);
      if (match?.[1]) {
        try {
          return decodeURIComponent(match[1]).trim();
        } catch {
          return match[1].trim();
        }
      }
    }
  }

  return trimmed.replace(/\s+/g, '');
}

/**
 * 解析並驗證可分享存檔碼：
 * - 若專案後台數值（怪物 / 玩家 / 道具等）已有更新，立即回傳 expired（「此存檔碼已過期」）。
 * - 若驗證通過，依 seed + difficulty 與差量還原完整遊戲狀態。
 */
export async function decodeShareSaveCode(
  rawInput: string,
  project: TowerProjectData,
): Promise<DecodeShareCodeResult> {
  const code = extractSaveCodeFromInput(rawInput);
  if (!code || (!code.startsWith('MT1-') && !code.startsWith('MT0-'))) {
    return {
      ok: false,
      reason: 'invalid',
      message: '存檔碼格式無效，請確認是否已完整複製存檔碼或分享網址。',
    };
  }

  let parsed: ShareSavePayloadV1;
  try {
    const body = code.slice(4);
    const rawBytes = base64UrlToBytes(body);
    let jsonBytes: Uint8Array | null;
    if (code.startsWith('MT1-')) {
      jsonBytes = await inflateRaw(rawBytes);
      if (!jsonBytes) {
        return {
          ok: false,
          reason: 'invalid',
          message: '此瀏覽器不支援解壓縮或存檔碼資料已損毀。',
        };
      }
    } else {
      jsonBytes = rawBytes;
    }
    const text = new TextDecoder().decode(jsonBytes);
    parsed = JSON.parse(text) as ShareSavePayloadV1;
  } catch {
    return {
      ok: false,
      reason: 'invalid',
      message: '存檔碼解析失敗，請確認字元是否完整無誤。',
    };
  }

  if (
    !parsed ||
    parsed.v !== 1 ||
    typeof parsed.h !== 'string' ||
    !Array.isArray(parsed.hr) ||
    parsed.hr.length < 16
  ) {
    return {
      ok: false,
      reason: 'invalid',
      message: '存檔碼結構不完整或版本不受支援。',
    };
  }

  // 嚴格隔離固定樓層版本與隨機生成版本的存檔碼（不可互通！）
  const expectedModeCode = getProjectMode(project) === 'fixed' ? 'f' : 'r';
  if (parsed.m && parsed.m !== expectedModeCode) {
    return {
      ok: false,
      reason: 'mode_mismatch',
      message: '存檔碼版本不符：固定樓層版本與隨機生成版本的存檔碼不可互通！',
    };
  }

  // 後台數值版本指紋校驗：只要怪物/玩家/道具/設定等有更新，舊存檔碼即失效！
  const currentHash = computeProjectBalanceHash(project);
  if (parsed.h !== currentHash) {
    return {
      ok: false,
      reason: 'expired',
      message: '此存檔碼已過期',
    };
  }

  if (parsed.d === 'h') {
    return {
      ok: false,
      reason: 'expired',
      message: '此存檔碼已過期',
    };
  }
  const difficulty: GameDifficulty = CODE_TO_DIFF[parsed.d] ?? 'normal';
  const parsedSeed = parsed.s ? parseSeedCode(parsed.s) : null;
  const baseRuntime = createInitialRuntime(
    project,
    parsedSeed ? { seed: parsedSeed.numericSeed, difficulty } : { difficulty },
  );

  const w = project.config.gridWidth;
  const h = project.config.gridHeight;
  const floorGrids: Record<number, CellId[][]> = {};
  for (const [fk, grid] of Object.entries(baseRuntime.floorGrids)) {
    floorGrids[Number(fk)] = grid.map((row) => [...row]);
  }

  const ensureFloorGrid = (floorNum: number): CellId[][] | null => {
    if (floorGrids[floorNum]) return floorGrids[floorNum];
    const def = project.floors.find((fl) => fl.floorNumber === floorNum);
    if (!def) return null;
    floorGrids[floorNum] = def.grid.map((row) => [...row]);
    return floorGrids[floorNum];
  };

  ensureFloorGrid(parsed.f);

  if (parsed.df) {
    for (const [fk, diff] of Object.entries(parsed.df)) {
      const floorNum = Number(fk);
      const targetGrid = ensureFloorGrid(floorNum);
      if (!targetGrid) continue;
      if (Array.isArray(diff.c)) {
        for (const idx of diff.c) {
          const x = idx % w;
          const y = Math.floor(idx / w);
          if (y >= 0 && y < h && x >= 0 && x < w) {
            targetGrid[y][x] = 'floor';
          }
        }
      }
      if (Array.isArray(diff.x)) {
        for (const [idx, cellId] of diff.x) {
          const x = idx % w;
          const y = Math.floor(idx / w);
          if (y >= 0 && y < h && x >= 0 && x < w && typeof cellId === 'string') {
            targetGrid[y][x] = cellId;
          }
        }
      }
    }
  }

  const [
    hp,
    atk,
    def,
    critRate,
    critDamage,
    gold,
    exp,
    kY,
    kB,
    kR,
    px,
    py,
    facingIdx,
    poisonLevelRaw,
    hasBook,
    hasTeleporter,
  ] = parsed.hr;

  const poisonLevel = Math.min(3, Math.max(0, Math.round(poisonLevelRaw))) as PoisonLevel;
  const facing: Direction = FACING_LIST[facingIdx] ?? 'up';
  const status: GameRuntimeState['status'] =
    parsed.st === 1 ? 'victory' : parsed.st === 2 ? 'gameover' : 'playing';
  const diffLabel = difficulty === 'easy' ? '簡單' : '一般';

  const restored: GameRuntimeState = {
    ...baseRuntime,
    currentFloor: parsed.f,
    visitedFloors: Array.isArray(parsed.vf) && parsed.vf.length > 0 ? [...parsed.vf] : [parsed.f],
    floorGrids,
    runSeed: parsed.s ?? baseRuntime.runSeed,
    difficulty,
    shopPurchases: typeof parsed.sp === 'number' ? parsed.sp : 0,
    defeatedCount: typeof parsed.dc === 'number' ? parsed.dc : 0,
    status,
    endingType: parsed.et,
    flags: parsed.fl ? { ...parsed.fl } : {},
    variables: parsed.vr ? { ...parsed.vr } : {},
    openedGates: Array.isArray(parsed.og) ? [...parsed.og] : [],
    hero: {
      hp,
      atk,
      def,
      critRate,
      critDamage,
      gold,
      exp,
      keys: { yellow: kY, blue: kB, red: kR },
      pos: { x: px, y: py },
      facing,
      statuses: {
        poisonLevel,
        weakenLevel: (typeof parsed.wl === 'number'
          ? Math.min(3, Math.max(0, Math.round(parsed.wl)))
          : 0) as 0 | 1 | 2 | 3,
        extra: [],
      },
      tools: {
        monsterBook: Boolean(hasBook),
        teleporter: Boolean(hasTeleporter),
      },
    },
    lastMessage: {
      id: Date.now(),
      text: `已透過分享存檔碼還原進度（${formatFloorLabel(parsed.f, '/F', project)} · ${diffLabel}難度${parsed.s ? ` · ${parsed.s}` : ''}）！`,
      tone: 'success',
    },
  };

  return {
    ok: true,
    runtime: restored,
    difficulty,
    runSeed: restored.runSeed,
    floorNumber: restored.currentFloor,
  };
}

/** 產生目前頁面的跨裝置分享連結（附加 ?save=...） */
export function buildShareSaveUrl(saveCode: string): string {
  if (typeof window === 'undefined') return `?save=${encodeURIComponent(saveCode)}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('save', saveCode);
  return url.toString();
}
