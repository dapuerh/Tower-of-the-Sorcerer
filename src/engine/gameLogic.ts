import { formatFloorLabel, getProjectMode, isBottomFloor, isTopFloor } from './floorLabel';
import type {
  CellId,
  Direction,
  EndingRank,
  EndingType,
  FloatingEffect,
  FloorDef,
  FloorStairPositions,
  GameDifficulty,
  GameRuntimeState,
  GridPos,
  HeroStats,
  MonsterDef,
  ShopConfig,
  StatusMessage,
  TowerProjectData,
} from '../types/schema';
import {
  calculateCombat,
  clampCritDamage,
  clampCritRate,
  getCombatThresholds,
  getEffectiveHeroCrit,
  normalizeWeakenLevel,
} from './combat';
import { isNpcVisible } from './events';
import { applyAutoOpenIronGates } from './gates';
import { generateRandomTower } from './randomTower';
import { getDoorKeyLabel, isWallCellId, resolveCell } from './tileResolver';

let messageSeq = 1;
let effectSeq = 1;

function nextMsg(text: string, tone: StatusMessage['tone']): StatusMessage {
  return { id: messageSeq++, text, tone };
}

function nextEffect(floor: number, pos: GridPos, text: string, color: string): FloatingEffect {
  return { id: effectSeq++, floor, pos: { ...pos }, text, color, createdAt: Date.now() };
}

export function cloneGrid(grid: CellId[][]): CellId[][] {
  return grid.map((row) => [...row]);
}

export function cloneHeroStats(stats: HeroStats): HeroStats {
  const crit = getEffectiveHeroCrit(stats);
  return {
    hp: stats.hp,
    atk: stats.atk,
    def: stats.def,
    critRate: crit.critRate,
    critDamage: crit.critDamage,
    gold: stats.gold,
    exp: stats.exp,
    keys: { ...stats.keys },
  };
}

export function findFallbackWalkablePos(
  grid: CellId[][],
  preferredCell?: CellId,
): GridPos {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;

  if (preferredCell) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (grid[y][x] === preferredCell) {
          return { x, y };
        }
      }
    }
  }

  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      if (grid[y][x] === 'floor') {
        return { x, y };
      }
    }
  }

  return { x: Math.floor(width / 2), y: Math.floor(height / 2) };
}

export function getFloorDef(project: TowerProjectData, floorNumber: number): FloorDef | undefined {
  return project.floors.find((f) => f.floorNumber === floorNumber);
}

export function createInitialRuntime(
  project: TowerProjectData,
  overrides?: {
    floorNumber?: number;
    heroStats?: HeroStats;
    spawnPos?: GridPos;
    isTestSession?: boolean;
    tools?: { monsterBook: boolean; teleporter: boolean };
    useFixedMaps?: boolean;
    seed?: number;
    difficulty?: GameDifficulty;
  },
): GameRuntimeState {
  const difficulty: GameDifficulty = overrides?.difficulty === 'easy' ? 'easy' : 'normal';
  const projectMode = getProjectMode(project);
  const shouldRandomize =
    projectMode === 'roguelike' &&
    Boolean(project.config.randomMode) &&
    !overrides?.useFixedMaps &&
    !overrides?.isTestSession;

  let floorGrids: Record<number, CellId[][]> = {};
  let floorStairs: Record<number, FloorStairPositions> = {};
  let runSeed: string | null = null;

  const targetFloor =
    overrides?.floorNumber ??
    (getFloorDef(project, project.config.startFloor)?.floorNumber ?? project.floors[0]?.floorNumber ?? 0);

  if (shouldRandomize) {
    const generated = generateRandomTower(project, overrides?.seed, difficulty);
    floorGrids = generated.floorGrids;
    floorStairs = generated.floorStairs;
    runSeed = generated.runSeed;
  } else {
    const useLazy = project.floors.length > 60;
    for (const f of project.floors) {
      floorStairs[f.floorNumber] = {
        upStairPos: f.upStairPos ? { ...f.upStairPos } : null,
        downStairPos: f.downStairPos ? { ...f.downStairPos } : null,
      };
      if (
        !useLazy ||
        f.floorNumber === targetFloor ||
        f.floorNumber === project.config.startFloor ||
        Boolean(f.hiddenDownStairCondition)
      ) {
        floorGrids[f.floorNumber] = cloneGrid(f.grid);
      }
    }
  }

  const floorDef = getFloorDef(project, targetFloor) ?? project.floors[0];
  if (floorDef && !floorGrids[targetFloor]) {
    floorGrids[targetFloor] = cloneGrid(floorDef.grid);
  }
  const stairs = floorStairs[targetFloor];
  const heroStats = cloneHeroStats(overrides?.heroStats ?? project.config.initialHero);

  let spawnPos: GridPos;
  if (overrides?.spawnPos) {
    spawnPos = { ...overrides.spawnPos };
  } else if (overrides?.floorNumber !== undefined && overrides.floorNumber !== project.config.startFloor) {
    spawnPos =
      stairs?.downStairPos ??
      stairs?.upStairPos ??
      floorDef?.downStairPos ??
      floorDef?.upStairPos ??
      findFallbackWalkablePos(floorGrids[targetFloor], 'stairs_down');
  } else {
    const start = project.config.startPos;
    const grid = floorGrids[targetFloor];
    if (
      grid &&
      start.y >= 0 &&
      start.y < grid.length &&
      start.x >= 0 &&
      start.x < grid[0].length &&
      !isWallCellId(grid[start.y][start.x])
    ) {
      spawnPos = { ...start };
    } else {
      spawnPos = findFallbackWalkablePos(grid);
    }
  }

  const initialTools = overrides?.tools ?? {
    monsterBook: Boolean(overrides?.isTestSession),
    teleporter: Boolean(overrides?.isTestSession),
  };

  const diffLabel = difficulty === 'easy' ? '簡單' : '一般';

  // 計算除最頂層與最底層（隱藏層）外，所有一般樓層怪物之總 EXP，供結局 F~A 等級排名結算
  let totalNormalMonsterExp = 0;
  for (const f of project.floors) {
    const fNum = f.floorNumber;
    if (f.hidden || isTopFloor(fNum, projectMode) || isBottomFloor(fNum, projectMode)) continue;
    const grid = floorGrids[fNum] ?? f.grid;
    for (const row of grid) {
      for (const cell of row) {
        const resolved = resolveCell(cell, project);
        if (resolved.kind === 'monster') {
          totalNormalMonsterExp += Math.max(0, resolved.monster.exp);
        }
      }
    }
  }

  const initialVariables: Record<string, number> = {};
  for (const v of project.variables ?? []) {
    const trimmed = v.name.trim();
    if (trimmed) {
      initialVariables[trimmed] = v.initialValue;
    }
  }

  return {
    hero: {
      ...heroStats,
      pos: spawnPos,
      facing: 'up',
      statuses: { poisonLevel: 0, weakenLevel: 0 },
      tools: { ...initialTools },
    },
    currentFloor: targetFloor,
    visitedFloors: [targetFloor],
    floorGrids,
    floorStairs,
    runSeed,
    difficulty,
    totalNormalMonsterExp,
    shopPurchases: 0,
    status: 'playing',
    endingType: undefined,
    flags: {},
    variables: initialVariables,
    openedGates: [],
    isTestSession: Boolean(overrides?.isTestSession),
    lastMessage: overrides?.isTestSession
      ? nextMsg(`已進入 ${formatFloorLabel(targetFloor)} 快速測試模式`, 'info')
      : runSeed
        ? nextMsg(`已生成【${diffLabel}難度】隨機魔塔（${runSeed}），正位於 ${formatFloorLabel(targetFloor)}。`, 'info')
        : nextMsg(`踏入 ${formatFloorLabel(targetFloor)}，尋找通往塔頂的道路。`, 'info'),
    defeatedCount: 0,
  };
}

export interface BossOutcomeResolution {
  isVictory: boolean;
  endingType?: EndingType;
  flags: Record<string, boolean>;
  customMessage?: string;
}

/**
 * 統一判定擊敗最頂層魔王（Normal End 或解鎖最底層隱藏地牢）與最底層真.BOSS（True End）的結局分支。
 */
export function resolveBossVictoryBranch(
  monster: MonsterDef,
  runtime: GameRuntimeState,
  project: TowerProjectData,
): BossOutcomeResolution {
  const prevFlags = { ...(runtime.flags ?? {}) };
  const trueBossId = project.config.trueBossMonsterId;
  const mainBossId = project.config.bossMonsterId;

  const isTrueBoss = Boolean(trueBossId && monster.id === trueBossId);
  const isMainBoss =
    !isTrueBoss &&
    (Boolean(mainBossId && monster.id === mainBossId) ||
      (Boolean(monster.isBoss) && !trueBossId));

  if (isTrueBoss) {
    return {
      isVictory: true,
      endingType: 'true_end',
      flags: { ...prevFlags, defeated_true_boss: true },
      customMessage: `成功擊敗隱藏地牢【${monster.name}】！揭開魔塔終極真相 — True End（真結局）！`,
    };
  }

  if (isMainBoss) {
    const nextFlags = { ...prevFlags, defeated_boss_51: true };
    const savedNpc25 = Boolean(prevFlags.saved_npc_25);

    if (!savedNpc25) {
      return {
        isVictory: true,
        endingType: 'normal_end',
        flags: nextFlags,
        customMessage: `成功擊敗最頂層【${monster.name}】！達成 Normal End（普通結局）！（提示：若救出 25F 神秘賢者將開啟隱藏地牢）`,
      };
    }

    return {
      isVictory: false,
      endingType: undefined,
      flags: nextFlags,
      customMessage: `擊敗最頂層【${monster.name}】！因已救出 25F 賢者，0F 地面層東側通往最底層隱藏地牢的【隱藏下樓梯】已顯現！`,
    };
  }

  return {
    isVictory: false,
    endingType: undefined,
    flags: prevFlags,
  };
}

export function getShopCost(shop: ShopConfig, purchases: number): number {
  if (shop.pricingMode === 'fixed') {
    return Math.max(0, shop.baseCost);
  }
  return Math.max(0, shop.baseCost + purchases * shop.costStep);
}

export interface MoveOutcome {
  runtime: GameRuntimeState;
  openShop?: boolean;
  effect?: FloatingEffect;
  combatFlashPos?: GridPos;
}

const FALLBACK_POISON_STAGES = [
  { damagePerStep: 5, triggerChance: 0.06 },
  { damagePerStep: 10, triggerChance: 0.12 },
  { damagePerStep: 20, triggerChance: 0.18 },
] as const;

export function getPoisonStage(project: TowerProjectData, level: 1 | 2 | 3) {
  return project.config.poison?.stages?.[level - 1] ?? FALLBACK_POISON_STAGES[level - 1];
}

function normalizePoisonLevel(statuses?: { poisonLevel?: number; poisoned?: boolean }): 0 | 1 | 2 | 3 {
  if (typeof statuses?.poisonLevel === 'number') {
    if (statuses.poisonLevel >= 3) return 3;
    if (statuses.poisonLevel === 2) return 2;
    if (statuses.poisonLevel === 1) return 1;
    return 0;
  }
  return statuses?.poisoned ? 1 : 0;
}

export function applyPoisonStep(
  outcome: MoveOutcome,
  project: TowerProjectData,
  prevPoisonLevel: 0 | 1 | 2 | 3,
  curedOnThisStep = false,
): MoveOutcome {
  const { runtime } = outcome;
  if (runtime.status !== 'playing' || prevPoisonLevel === 0 || curedOnThisStep) {
    return outcome;
  }

  const stage = getPoisonStage(project, prevPoisonLevel);
  const poisonDmg = Math.max(0, stage.damagePerStep);
  if (poisonDmg === 0) {
    return outcome;
  }

  const nextHp = runtime.hero.hp - poisonDmg;
  if (nextHp <= 0) {
    return {
      ...outcome,
      runtime: {
        ...runtime,
        hero: {
          ...runtime.hero,
          hp: 0,
        },
        status: 'gameover',
        lastMessage: nextMsg(
          `中毒 ${prevPoisonLevel} 級發作（-${poisonDmg} HP），生命值歸零 — Game Over！`,
          'warning',
        ),
      },
      effect: nextEffect(runtime.currentFloor, runtime.hero.pos, `毒發身亡!`, '#e05353'),
    };
  }

  const poisonColor =
    prevPoisonLevel === 3 ? '#f06a6a' : prevPoisonLevel === 2 ? '#e2c044' : '#4cd97b';

  return {
    ...outcome,
    runtime: {
      ...runtime,
      hero: {
        ...runtime.hero,
        hp: nextHp,
      },
    },
    effect:
      outcome.effect ??
      nextEffect(
        runtime.currentFloor,
        runtime.hero.pos,
        `毒Lv${prevPoisonLevel} -${poisonDmg}`,
        poisonColor,
      ),
  };
}

export function attemptMove(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  dx: number,
  dy: number,
  rng: () => number = Math.random,
): MoveOutcome {
  if (runtime.status !== 'playing') {
    return { runtime };
  }

  const prevPoisonLevel = normalizePoisonLevel(
    runtime.hero.statuses as { poisonLevel?: number; poisoned?: boolean } | undefined,
  );
  const prevWeakenLevel = normalizeWeakenLevel(runtime.hero.statuses);
  const heroStatuses = {
    ...runtime.hero.statuses,
    poisonLevel: prevPoisonLevel,
    weakenLevel: prevWeakenLevel,
  };

  const facing: Direction =
    dy < 0 ? 'up' : dy > 0 ? 'down' : dx < 0 ? 'left' : 'right';

  const currentGrid = runtime.floorGrids[runtime.currentFloor];
  if (!currentGrid) {
    return { runtime };
  }

  const nx = runtime.hero.pos.x + dx;
  const ny = runtime.hero.pos.y + dy;

  if (ny < 0 || ny >= currentGrid.length || nx < 0 || nx >= currentGrid[0].length) {
    return {
      runtime: {
        ...runtime,
        hero: { ...runtime.hero, facing, statuses: heroStatuses },
      },
    };
  }

  const targetCellId = currentGrid[ny][nx];
  const resolved = resolveCell(targetCellId, project);

  // Wall blocks movement (no step taken, no poison tick)
  if (resolved.kind === 'wall' || resolved.kind === 'unknown') {
    return {
      runtime: {
        ...runtime,
        hero: { ...runtime.hero, facing, statuses: heroStatuses },
      },
    };
  }

  // Shop NPC opens shop modal without moving onto tile
  if (resolved.kind === 'npc_shop') {
    return {
      runtime: {
        ...runtime,
        hero: { ...runtime.hero, facing, statuses: heroStatuses },
        lastMessage: nextMsg(`與 ${project.config.shop.name} 交談中…`, 'info'),
      },
      openShop: true,
    };
  }

  // Iron Gate: automatically opens when condition/variable is satisfied; otherwise blocks with hint
  if (resolved.kind === 'iron_gate') {
    const gateCheck = applyAutoOpenIronGates(runtime, project);
    if (gateCheck.opened.length > 0 && gateCheck.runtime.floorGrids[runtime.currentFloor]?.[ny]?.[nx] === 'floor') {
      const openedNames = gateCheck.opened.map((o) => `【${o.gate.name}】`).join('、');
      return applyPoisonStep(
        {
          runtime: {
            ...gateCheck.runtime,
            hero: { ...gateCheck.runtime.hero, pos: { x: nx, y: ny }, facing, statuses: heroStatuses },
            lastMessage: nextMsg(`${openedNames}已自動開啟！`, 'success'),
          },
          effect: nextEffect(runtime.currentFloor, { x: nx, y: ny }, '鐵門開啟!', '#7fe3ab'),
        },
        project,
        prevPoisonLevel,
      );
    }

    return {
      runtime: {
        ...runtime,
        hero: { ...runtime.hero, facing, statuses: heroStatuses },
        lastMessage: nextMsg(`【${resolved.gate.name}】緊閉中：${resolved.gate.description}`, 'warning'),
      },
      effect: nextEffect(runtime.currentFloor, { x: nx, y: ny }, '鐵門緊閉', '#94a3b8'),
    };
  }

  // Story / Independent NPC or Blank Event
  if (resolved.kind === 'npc') {
    const { npc } = resolved;
    // If appearCondition is not yet satisfied, the NPC/event is completely hidden — walk through like floor!
    if (!isNpcVisible(npc, runtime)) {
      return applyPoisonStep(
        {
          runtime: {
            ...runtime,
            hero: { ...runtime.hero, pos: { x: nx, y: ny }, facing, statuses: heroStatuses },
          },
        },
        project,
        prevPoisonLevel,
      );
    }

    const nextGrid = cloneGrid(currentGrid);
    if (npc.disappearAfterTalk !== false) {
      nextGrid[ny][nx] = 'floor';
    }
    const nextFlags =
      npc.flagToSet && npc.flagToSet.trim()
        ? {
            ...(runtime.flags ?? {}),
            [npc.flagToSet.trim()]: true,
          }
        : runtime.flags;

    const baseRt: GameRuntimeState = {
      ...runtime,
      floorGrids: {
        ...runtime.floorGrids,
        [runtime.currentFloor]: nextGrid,
      },
      hero: {
        ...runtime.hero,
        pos:
          npc.eventKind === 'blank_event' || npc.disappearAfterTalk !== false
            ? { x: nx, y: ny }
            : runtime.hero.pos,
        facing,
        statuses: heroStatuses,
      },
      flags: nextFlags,
      lastMessage: nextMsg(npc.dialogue || `觸發事件【${npc.name}】`, 'success'),
    };

    const gateCheck = applyAutoOpenIronGates(baseRt, project);
    const gateNotice =
      gateCheck.opened.length > 0
        ? ` ${gateCheck.opened.map((o) => `【${o.gate.name}】`).join('、')}已自動開啟！`
        : '';

    return applyPoisonStep(
      {
        runtime: {
          ...gateCheck.runtime,
          lastMessage: nextMsg(`${npc.dialogue || `觸發事件【${npc.name}】`}${gateNotice}`, 'success'),
        },
        effect: nextEffect(
          runtime.currentFloor,
          { x: nx, y: ny },
          npc.disappearAfterTalk !== false ? '已救出 NPC!' : `${npc.name} 對話`,
          '#f2ca74',
        ),
      },
      project,
      prevPoisonLevel,
    );
  }

  // Empty floor: walk onto it
  if (resolved.kind === 'floor') {
    return applyPoisonStep(
      {
        runtime: {
          ...runtime,
          hero: { ...runtime.hero, pos: { x: nx, y: ny }, facing, statuses: heroStatuses },
        },
      },
      project,
      prevPoisonLevel,
    );
  }

  // Stairs Up / Down
  if (resolved.kind === 'stairs_up' || resolved.kind === 'stairs_down') {
    const sortedFloors = [...project.floors].sort((a, b) => a.floorNumber - b.floorNumber);
    const currentIdx = sortedFloors.findIndex((f) => f.floorNumber === runtime.currentFloor);
    const targetIdx = resolved.kind === 'stairs_up' ? currentIdx + 1 : currentIdx - 1;
    const targetFloorDef = sortedFloors[targetIdx];

    if (!targetFloorDef) {
      return {
        runtime: {
          ...runtime,
          hero: { ...runtime.hero, facing, statuses: heroStatuses },
          lastMessage: nextMsg(
            resolved.kind === 'stairs_up' ? '已經到達最高層了。' : '已經在最底層了。',
            'warning',
          ),
        },
      };
    }

    const nextFloorGrids = { ...runtime.floorGrids };
    if (!nextFloorGrids[targetFloorDef.floorNumber]) {
      nextFloorGrids[targetFloorDef.floorNumber] = cloneGrid(targetFloorDef.grid);
    }

    const isHiddenNoExitTarget =
      isBottomFloor(targetFloorDef.floorNumber, project) || Boolean(targetFloorDef.hidden);
    if (isHiddenNoExitTarget) {
      const cleaned = cloneGrid(nextFloorGrids[targetFloorDef.floorNumber]);
      for (let ry = 0; ry < cleaned.length; ry++) {
        for (let rx = 0; rx < cleaned[ry].length; rx++) {
          if (cleaned[ry][rx] === 'stairs_up') {
            cleaned[ry][rx] = 'floor';
          }
        }
      }
      nextFloorGrids[targetFloorDef.floorNumber] = cleaned;
    }

    const targetGrid = nextFloorGrids[targetFloorDef.floorNumber];
    const expectedOppositeStair = resolved.kind === 'stairs_up' ? 'stairs_down' : 'stairs_up';
    const exactSameCoordMatch =
      targetGrid?.[ny]?.[nx] === expectedOppositeStair ||
      (isHiddenNoExitTarget && targetGrid?.[ny]?.[nx] === 'floor')
        ? { x: nx, y: ny }
        : null;

    const dynamicStairs = runtime.floorStairs?.[targetFloorDef.floorNumber];
    const landingPos =
      exactSameCoordMatch ??
      (resolved.kind === 'stairs_up'
        ? dynamicStairs?.downStairPos ??
          targetFloorDef.downStairPos ??
          findFallbackWalkablePos(targetGrid, 'stairs_down')
        : dynamicStairs?.upStairPos ??
          targetFloorDef.upStairPos ??
          findFallbackWalkablePos(targetGrid, 'stairs_up'));

    const visitedFloors = runtime.visitedFloors.includes(targetFloorDef.floorNumber)
      ? runtime.visitedFloors
      : [...runtime.visitedFloors, targetFloorDef.floorNumber].sort((a, b) => a - b);

    return applyPoisonStep(
      {
        runtime: {
          ...runtime,
          currentFloor: targetFloorDef.floorNumber,
          visitedFloors,
          floorGrids: nextFloorGrids,
          hero: {
            ...runtime.hero,
            pos: { ...landingPos },
            facing,
            statuses: heroStatuses,
          },
          lastMessage: nextMsg(
            isHiddenNoExitTarget
              ? `已進入 ${formatFloorLabel(targetFloorDef.floorNumber, '/F', project)}（隱藏層），無法再返回地面層或使用傳送功能！`
              : `抵達 ${formatFloorLabel(targetFloorDef.floorNumber, '/F', project)}`,
            isHiddenNoExitTarget ? 'warning' : 'info',
          ),
        },
      },
      project,
      prevPoisonLevel,
    );
  }

  // Locked Door
  if (resolved.kind === 'door') {
    const keyCount = runtime.hero.keys[resolved.doorColor];
    if (keyCount <= 0) {
      return {
        runtime: {
          ...runtime,
          hero: { ...runtime.hero, facing, statuses: heroStatuses },
          lastMessage: nextMsg(
            `缺少${getDoorKeyLabel(resolved.doorColor)}，無法開啟${resolved.label}！`,
            'warning',
          ),
        },
      };
    }

    const nextGrid = cloneGrid(currentGrid);
    nextGrid[ny][nx] = 'floor';

    return applyPoisonStep(
      {
        runtime: {
          ...runtime,
          floorGrids: {
            ...runtime.floorGrids,
            [runtime.currentFloor]: nextGrid,
          },
          hero: {
            ...runtime.hero,
            pos: { x: nx, y: ny },
            facing,
            statuses: heroStatuses,
            keys: {
              ...runtime.hero.keys,
              [resolved.doorColor]: keyCount - 1,
            },
          },
          lastMessage: nextMsg(
            `消耗 1 把${getDoorKeyLabel(resolved.doorColor)}，開啟了${resolved.label}。`,
            'info',
          ),
        },
        effect: nextEffect(runtime.currentFloor, { x: nx, y: ny }, '開門!', '#f2ca74'),
      },
      project,
      prevPoisonLevel,
    );
  }

  // Item pickup
  if (resolved.kind === 'item') {
    const { item } = resolved;
    const eff = item.effect;
    const curedPoison = Boolean(eff.curePoison);
    const nextStatuses = curedPoison
      ? { ...heroStatuses, poisonLevel: 0 as const }
      : heroStatuses;

    const currentTools = runtime.hero.tools ?? { monsterBook: false, teleporter: false };
    const nextTools = {
      monsterBook: currentTools.monsterBook || eff.unlockTool === 'monster_book',
      teleporter: currentTools.teleporter || eff.unlockTool === 'teleporter',
    };

    const curCrit = getEffectiveHeroCrit(runtime.hero);
    const nextCritRate = eff.critRate
      ? clampCritRate(curCrit.critRate + eff.critRate)
      : curCrit.critRate;
    const nextCritDamage = eff.critDamage
      ? clampCritDamage(curCrit.critDamage + eff.critDamage)
      : curCrit.critDamage;

    const nextHero = {
      ...runtime.hero,
      pos: { x: nx, y: ny },
      facing,
      statuses: nextStatuses,
      tools: nextTools,
      hp: runtime.hero.hp + (eff.hp ?? 0),
      atk: runtime.hero.atk + (eff.atk ?? 0),
      def: runtime.hero.def + (eff.def ?? 0),
      critRate: nextCritRate,
      critDamage: nextCritDamage,
      gold: runtime.hero.gold + (eff.gold ?? 0),
      keys: {
        ...runtime.hero.keys,
        ...(eff.keyColor
          ? { [eff.keyColor]: runtime.hero.keys[eff.keyColor] + (eff.keyAmount ?? 1) }
          : {}),
      },
    };

    const nextGrid = cloneGrid(currentGrid);
    nextGrid[ny][nx] = 'floor';

    const gainParts: string[] = [];
    if (eff.hp) gainParts.push(`生命 +${eff.hp}`);
    if (eff.atk) gainParts.push(`攻擊 +${eff.atk}`);
    if (eff.def) gainParts.push(`防禦 +${eff.def}`);
    if (eff.critRate) gainParts.push(`暴擊率 +${eff.critRate}%`);
    if (eff.critDamage) gainParts.push(`暴擊傷害 +${eff.critDamage}%`);
    if (eff.gold) gainParts.push(`金幣 +${eff.gold}`);
    if (eff.keyColor) gainParts.push(`${getDoorKeyLabel(eff.keyColor)} +${eff.keyAmount ?? 1}`);
    if (curedPoison) gainParts.push('解除中毒');
    if (eff.unlockTool === 'monster_book') gainParts.push('解鎖【圖鑑】功能');
    if (eff.unlockTool === 'teleporter') gainParts.push('解鎖【傳送】功能');

    const summary = gainParts.join('、');

    const baseItemRt: GameRuntimeState = {
      ...runtime,
      floorGrids: {
        ...runtime.floorGrids,
        [runtime.currentFloor]: nextGrid,
      },
      hero: nextHero,
      lastMessage: nextMsg(`獲得【${item.name}】${summary ? `（${summary}）` : ''}`, 'success'),
    };
    const itemGateCheck = applyAutoOpenIronGates(baseItemRt, project);
    const itemGateNotice =
      itemGateCheck.opened.length > 0
        ? ` ${itemGateCheck.opened.map((o) => `【${o.gate.name}】`).join('、')}已自動開啟！`
        : '';

    return applyPoisonStep(
      {
        runtime: {
          ...itemGateCheck.runtime,
          lastMessage: nextMsg(
            `獲得【${item.name}】${summary ? `（${summary}）` : ''}${itemGateNotice}`,
            'success',
          ),
        },
        effect: nextEffect(runtime.currentFloor, { x: nx, y: ny }, summary || item.name, item.color),
      },
      project,
      prevPoisonLevel,
      curedPoison,
    );
  }

  // Monster deterministic combat (+ 3-stage probabilistic poison progression + Boss ending branch + Iron Gate auto-open)
  if (resolved.kind === 'monster') {
    const { monster } = resolved;
    const thresholds = getCombatThresholds(project.config);
    const combat = calculateCombat(runtime.hero, monster, thresholds);

    if (!combat.canDefeat) {
      const minNeededAtk = Math.max(1, monster.def - thresholds.atkThreshold);
      const warningText =
        combat.reason === 'cannot_pierce'
          ? `無法破防【${monster.name}】！（需有效攻擊 ≥ ${minNeededAtk}）`
          : `血量不足以擊敗【${monster.name}】！（預計損血 ${combat.totalHpLoss}，目前 HP ${runtime.hero.hp}）`;

      return {
        runtime: {
          ...runtime,
          hero: { ...runtime.hero, facing, statuses: heroStatuses },
          lastMessage: nextMsg(warningText, 'warning'),
        },
        effect: nextEffect(
          runtime.currentFloor,
          { x: nx, y: ny },
          combat.reason === 'cannot_pierce' ? '無法破防' : `-${combat.totalHpLoss}`,
          '#e05353',
        ),
      };
    }

    const nextGrid = cloneGrid(currentGrid);
    nextGrid[ny][nx] = 'floor';

    const bossBranch = resolveBossVictoryBranch(monster, runtime, project);
    const isVictory = bossBranch.isVictory;

    // 3-stage poison trigger / escalation check (per monster hit, at most once per battle)
    let nextPoisonLevel: 0 | 1 | 2 | 3 = prevPoisonLevel;
    let poisonTriggered = false;
    if (!isVictory && monster.traits.includes('poison')) {
      for (let hitIdx = 0; hitIdx < combat.heroHitsTaken && nextPoisonLevel < 3; hitIdx++) {
        const targetStageLevel = (nextPoisonLevel + 1) as 1 | 2 | 3;
        const stageCfg = getPoisonStage(project, targetStageLevel);
        if (rng() < stageCfg.triggerChance) {
          nextPoisonLevel = targetStageLevel;
          poisonTriggered = true;
          break;
        }
      }
    }

    const nextStatuses = { ...heroStatuses, poisonLevel: nextPoisonLevel };

    const nextHero = {
      ...runtime.hero,
      pos: { ...runtime.hero.pos },
      facing,
      statuses: nextStatuses,
      hp: runtime.hero.hp - combat.totalHpLoss,
      gold: runtime.hero.gold + monster.gold,
      exp: runtime.hero.exp + monster.exp,
    };

    const poisonNotice = poisonTriggered
      ? (() => {
          const st = getPoisonStage(project, nextPoisonLevel as 1 | 2 | 3);
          return prevPoisonLevel === 0
            ? ` 觸發【中毒 ${nextPoisonLevel} 級】（每步 -${st.damagePerStep} HP）！`
            : ` 毒素惡化至【中毒 ${nextPoisonLevel} 級】（每步 -${st.damagePerStep} HP）！`;
        })()
      : '';

    const preGateRt: GameRuntimeState = {
      ...runtime,
      floorGrids: {
        ...runtime.floorGrids,
        [runtime.currentFloor]: nextGrid,
      },
      hero: nextHero,
      flags: bossBranch.flags,
      status: isVictory ? 'victory' : 'playing',
      endingType: bossBranch.endingType ?? runtime.endingType,
      defeatedCount: runtime.defeatedCount + 1,
      lastMessage: runtime.lastMessage,
    };

    const gateCheck = applyAutoOpenIronGates(preGateRt, project);
    const gateNotice =
      gateCheck.opened.length > 0 && !bossBranch.customMessage
        ? ` ${gateCheck.opened.map((o) => `【${o.gate.name}】`).join('、')}已自動開啟！`
        : '';

    const finalMsgText = bossBranch.customMessage
      ? bossBranch.customMessage
      : `擊敗【${monster.name}】！損血 ${combat.totalHpLoss}，獲得 ${monster.gold} 金幣、${monster.exp} 經驗。${poisonNotice}${gateNotice}`;

    return {
      runtime: {
        ...gateCheck.runtime,
        lastMessage: nextMsg(
          finalMsgText,
          isVictory || bossBranch.customMessage || gateCheck.opened.length > 0
            ? 'success'
            : poisonTriggered
              ? 'warning'
              : 'combat',
        ),
      },
      combatFlashPos: { x: nx, y: ny },
      effect: nextEffect(
        runtime.currentFloor,
        { x: nx, y: ny },
        gateCheck.opened.length > 0
          ? '鐵門開啟!'
          : poisonTriggered
            ? combat.totalHpLoss > 0
              ? `-${combat.totalHpLoss} · 中毒Lv${nextPoisonLevel}!`
              : `中毒Lv${nextPoisonLevel}!`
            : combat.totalHpLoss > 0
              ? `-${combat.totalHpLoss} HP`
              : '無傷擊破!',
        gateCheck.opened.length > 0
          ? '#7fe3ab'
          : poisonTriggered
            ? nextPoisonLevel === 3
              ? '#f06a6a'
              : nextPoisonLevel === 2
                ? '#e2c044'
                : '#4cd97b'
            : combat.totalHpLoss > 0
              ? '#f06a6a'
              : '#44b878',
      ),
    };
  }

  return { runtime };
}

export function teleportToFloor(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  targetFloorNumber: number,
): GameRuntimeState {
  if (isBottomFloor(runtime.currentFloor, project)) {
    return {
      ...runtime,
      lastMessage: nextMsg('已進入最底層，無法使用傳送功能！', 'warning'),
    };
  }
  if (isTopFloor(runtime.currentFloor, project)) {
    return {
      ...runtime,
      lastMessage: nextMsg('最頂層不允許使用傳送功能！', 'warning'),
    };
  }
  if (isTopFloor(targetFloorNumber, project) || isBottomFloor(targetFloorNumber, project)) {
    return {
      ...runtime,
      lastMessage: nextMsg('該樓層不允許使用傳送功能！', 'warning'),
    };
  }
  if (!runtime.visitedFloors.includes(targetFloorNumber)) {
    return runtime;
  }
  const floorDef = getFloorDef(project, targetFloorNumber);
  if (!floorDef || floorDef.hidden) {
    return runtime;
  }

  const nextFloorGrids = { ...runtime.floorGrids };
  if (!nextFloorGrids[targetFloorNumber]) {
    nextFloorGrids[targetFloorNumber] = cloneGrid(floorDef.grid);
  }

  const dynamicStairs = runtime.floorStairs?.[targetFloorNumber];
  const landingPos =
    targetFloorNumber === project.config.startFloor
      ? project.config.startPos
      : dynamicStairs?.downStairPos ??
        dynamicStairs?.upStairPos ??
        floorDef.downStairPos ??
        floorDef.upStairPos ??
        findFallbackWalkablePos(nextFloorGrids[targetFloorNumber], 'stairs_down');

  return {
    ...runtime,
    currentFloor: targetFloorNumber,
    floorGrids: nextFloorGrids,
    hero: {
      ...runtime.hero,
      pos: { ...landingPos },
    },
    lastMessage: nextMsg(`透過樓層傳送器抵達 ${formatFloorLabel(floorDef.floorNumber, '/F', project)}`, 'info'),
  };
}

export function purchaseShopUpgrade(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  stat: 'hp' | 'atk' | 'def',
): GameRuntimeState {
  const shop = project.config.shop;
  const cost = getShopCost(shop, runtime.shopPurchases);

  if (runtime.hero.gold < cost) {
    return {
      ...runtime,
      lastMessage: nextMsg(`金幣不足！需要 ${cost} 金幣。`, 'warning'),
    };
  }

  const nextHero = {
    ...runtime.hero,
    gold: runtime.hero.gold - cost,
    hp: stat === 'hp' ? runtime.hero.hp + shop.hpGain : runtime.hero.hp,
    atk: stat === 'atk' ? runtime.hero.atk + shop.atkGain : runtime.hero.atk,
    def: stat === 'def' ? runtime.hero.def + shop.defGain : runtime.hero.def,
  };

  const label =
    stat === 'hp'
      ? `生命 +${shop.hpGain}`
      : stat === 'atk'
        ? `攻擊 +${shop.atkGain}`
        : `防禦 +${shop.defGain}`;

  return {
    ...runtime,
    hero: nextHero,
    shopPurchases: runtime.shopPurchases + 1,
    lastMessage: nextMsg(`花費 ${cost} 金幣向 ${shop.name} 購買了【${label}】！`, 'success'),
  };
}

export function purchaseShopCurePoison(
  runtime: GameRuntimeState,
  project: TowerProjectData,
): GameRuntimeState {
  const shop = project.config.shop;
  const cost = Math.max(0, shop.antidoteCost ?? 30);
  const currentPoison = normalizePoisonLevel(
    runtime.hero.statuses as { poisonLevel?: number; poisoned?: boolean } | undefined,
  );

  if (currentPoison === 0) {
    return {
      ...runtime,
      lastMessage: nextMsg('目前沒有中毒狀態，無需購買解毒服務。', 'info'),
    };
  }

  if (runtime.hero.gold < cost) {
    return {
      ...runtime,
      lastMessage: nextMsg(`金幣不足！解毒服務固定需要 ${cost} 金幣。`, 'warning'),
    };
  }

  return {
    ...runtime,
    hero: {
      ...runtime.hero,
      gold: runtime.hero.gold - cost,
      statuses: {
        ...runtime.hero.statuses,
        poisonLevel: 0,
      },
    },
    lastMessage: nextMsg(
      `花費 ${cost} 金幣向 ${shop.name} 完成解毒，已解除中毒 ${currentPoison} 級狀態！`,
      'success',
    ),
  };
}

export function purchaseShopCureWeaken(
  runtime: GameRuntimeState,
  project: TowerProjectData,
): GameRuntimeState {
  const shop = project.config.shop;
  const cost = Math.max(0, shop.antidoteCost ?? 30);
  const currentWeaken = normalizeWeakenLevel(runtime.hero.statuses);

  if (currentWeaken === 0) {
    return {
      ...runtime,
      lastMessage: nextMsg('目前沒有衰弱狀態，無需購買解除衰弱服務。', 'info'),
    };
  }

  if (runtime.hero.gold < cost) {
    return {
      ...runtime,
      lastMessage: nextMsg(`金幣不足！解除衰弱服務固定需要 ${cost} 金幣。`, 'warning'),
    };
  }

  return {
    ...runtime,
    hero: {
      ...runtime.hero,
      gold: runtime.hero.gold - cost,
      statuses: {
        ...runtime.hero.statuses,
        weakenLevel: 0,
      },
    },
    lastMessage: nextMsg(
      `花費 ${cost} 金幣向 ${shop.name} 恢復元氣，已解除衰弱 ${currentWeaken} 級狀態！`,
      'success',
    ),
  };
}

export interface EndingRankSummary {
  rank: EndingRank;
  expPct: number;
  normalTotalExp: number;
  label: string;
}

/**
 * 計算結局等級階級（F / E / D / C / B / A / S / SS）：
 * - 擊敗隱藏層終極 BOSS（true_end）-> 無論 EXP 如何皆為 SS
 * - 擊敗 51 層魔王（normal_end 或 defeated_boss_51）-> 無論 EXP 如何皆為 S
 * - 其餘依「已獲得 EXP / 一般樓層（不含 51 層與隱藏層）怪物 EXP 總和」百分比：
 *   F: 0~14.9% | E: 15~29.9% | D: 30~49.9% | C: 50~64.9% | B: 65~79.9% | A: >=80%
 */
export function computeEndingRank(runtime: GameRuntimeState): EndingRankSummary {
  const normalTotalExp = Math.max(0, runtime.totalNormalMonsterExp ?? 0);
  const rawPct = normalTotalExp > 0 ? (runtime.hero.exp / normalTotalExp) * 100 : 0;
  const expPct = Math.max(0, Math.round(rawPct * 10) / 10);

  if (runtime.endingType === 'true_end' || runtime.flags?.defeated_true_boss) {
    return { rank: 'SS', expPct, normalTotalExp, label: '傳奇真結局 · 虛空討伐者' };
  }
  if (runtime.endingType === 'normal_end' || runtime.flags?.defeated_boss_51) {
    return { rank: 'S', expPct, normalTotalExp, label: '魔王討伐者 · 巔峰勇者' };
  }
  if (rawPct >= 80) {
    return { rank: 'A', expPct, normalTotalExp, label: '精銳攻略者（80% 以上）' };
  }
  if (rawPct >= 65) {
    return { rank: 'B', expPct, normalTotalExp, label: '資深冒險者（65% ~ 79.9%）' };
  }
  if (rawPct >= 50) {
    return { rank: 'C', expPct, normalTotalExp, label: '熟練勇者（50% ~ 64.9%）' };
  }
  if (rawPct >= 30) {
    return { rank: 'D', expPct, normalTotalExp, label: '中階探索者（30% ~ 49.9%）' };
  }
  if (rawPct >= 15) {
    return { rank: 'E', expPct, normalTotalExp, label: '初階冒險者（15% ~ 29.9%）' };
  }
  return { rank: 'F', expPct, normalTotalExp, label: '見習勇者（0% ~ 14.9%）' };
}

export interface FloorMonsterEntry {
  monster: MonsterDef;
  count: number;
}

export function getMonstersOnCurrentFloor(
  runtime: GameRuntimeState,
  project: TowerProjectData,
): FloorMonsterEntry[] {
  const grid = runtime.floorGrids[runtime.currentFloor];
  if (!grid) return [];

  const counts = new Map<string, number>();
  for (const row of grid) {
    for (const cell of row) {
      const resolved = resolveCell(cell, project);
      if (resolved.kind === 'monster') {
        counts.set(resolved.monster.id, (counts.get(resolved.monster.id) ?? 0) + 1);
      }
    }
  }

  return Array.from(counts.entries())
    .map(([id, count]) => ({
      monster: project.monsters[id],
      count,
    }))
    .filter((e): e is FloorMonsterEntry => Boolean(e.monster))
    .sort((a, b) => a.monster.hp * a.monster.atk - b.monster.hp * b.monster.atk);
}
