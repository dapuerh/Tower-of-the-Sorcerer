import { formatFloorLabel } from './floorLabel';
import {
  calculateCombat,
  computeLifeDrainAmount,
  getEffectiveHeroCrit,
  getEffectiveMonsterCrit,
  LIFE_DRAIN_CHANCE,
  normalizeWeakenLevel,
} from './combat';
import { isNpcVisible } from './events';
import { getPoisonStage, getShopCost } from './gameLogic';
import { resolveCell } from './tileResolver';
import type {
  CellId,
  GameRuntimeState,
  GridPos,
  HeroStats,
  HeroStatuses,
  ItemDef,
  KeyColor,
  MonsterDef,
  TowerProjectData,
} from '../types/schema';

export type AiAction =
  | { kind: 'move'; dx: number; dy: number; reason: string }
  | { kind: 'teleport'; floorNumber: number; reason: string }
  | { kind: 'shop_buy'; stat: 'hp' | 'atk' | 'def'; reason: string }
  | { kind: 'shop_cure'; reason: string }
  | { kind: 'shop_cure_weaken'; reason: string }
  | { kind: 'shop_close'; reason: string }
  | { kind: 'confirm_hidden'; reason: string }
  | { kind: 'wait'; reason: string }
  | { kind: 'done'; reason: string };

export interface AiPlannerMemory {
  /** 若正在跨層移動（無傳送器時逐層上下梯），鎖定目標樓層直到抵達 */
  travelTargetFloor: number | null;
  travelTargetReason: string;
  travelTargetSig: string;
  /** 若某層在當前簽章下已無任何有效目標，快取跳過以加速與防止震盪 */
  exhaustedFloorSig: Record<number, string>;
  /** 其他樓層分析快取（僅在同簽章下有效，切換回該層即失效） */
  otherFloorCache: Record<number, { cacheKey: string; bestObjective: FloorObjective | null }>;
  /** 追蹤近期步數以防止任何極端地形死循環 */
  recentStates: string[];
}

export function createAiMemory(): AiPlannerMemory {
  return {
    travelTargetFloor: null,
    travelTargetReason: '',
    travelTargetSig: '',
    exhaustedFloorSig: {},
    otherFloorCache: {},
    recentStates: [],
  };
}

function keyOf(p: GridPos): string {
  return `${p.x},${p.y}`;
}

const DIRS: readonly [number, number][] = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

interface CombatEstimate {
  canDefeat: boolean;
  baseLoss: number;
  expectedLoss: number;
  safeLoss: number;
  hitsTaken: number;
}

/**
 * 精準戰鬥損血估算：
 * - 完整支援攻防臨界點（20）、堅固、衰弱有效面板、暴擊期望與吸血額外損血。
 */
function estimateCombat(
  hero: HeroStats & { statuses?: Partial<HeroStatuses> },
  monster: MonsterDef,
  project?: TowerProjectData,
): CombatEstimate {
  const combat = calculateCombat(hero, monster, project?.config);
  if (!combat.canDefeat) {
    return {
      canDefeat: false,
      baseLoss: Infinity,
      expectedLoss: Infinity,
      safeLoss: Infinity,
      hitsTaken: Infinity,
    };
  }

  const hasLifeDrain = monster.traits.includes('life_drain');
  if (combat.totalHpLoss === 0 && !hasLifeDrain) {
    return {
      canDefeat: true,
      baseLoss: 0,
      expectedLoss: 0,
      safeLoss: 0,
      hitsTaken: combat.heroHitsTaken,
    };
  }

  const hCrit = getEffectiveHeroCrit(hero);
  const mCrit = getEffectiveMonsterCrit(monster);
  const heroCritMult = 1 + (hCrit.critRate / 100) * Math.max(0, hCrit.critDamage / 100 - 1);
  const monsterCritMult = 1 + (mCrit.critRate / 100) * Math.max(0, mCrit.critDamage / 100 - 1);

  const effHeroDmg = Math.max(1, combat.heroDmgPerHit * heroCritMult);
  const expTurns = Math.max(1, Math.min(combat.turns, Math.ceil(monster.hp / effHeroDmg)));
  const expHits = monster.traits.includes('first_strike') ? expTurns : Math.max(0, expTurns - 1);
  const drainPerHit = hasLifeDrain ? computeLifeDrainAmount(hero.hp) : 0;
  const expDrainLoss = hasLifeDrain ? Math.ceil(expHits * LIFE_DRAIN_CHANCE * drainPerHit * 1.25) : 0;
  const safeDrainPad = hasLifeDrain && expHits >= 1 ? drainPerHit : 0;

  const expectedLoss = Math.ceil(expHits * combat.monsterDmgPerHit * monsterCritMult) + expDrainLoss;

  const critPad = monster.traits.includes('ferocious')
    ? 1.48
    : monster.traits.includes('frenzied')
      ? 1.32
      : monster.traits.includes('irritable')
        ? 1.2
        : 1.09;
  const oneCritMargin =
    combat.heroHitsTaken >= 2 && mCrit.critRate >= 20
      ? Math.ceil(combat.monsterDmgPerHit * Math.max(0, mCrit.critDamage / 100 - 1))
      : 0;
  const safeLoss = Math.max(
    expectedLoss,
    Math.ceil(combat.totalHpLoss * monsterCritMult * critPad) + oneCritMargin + safeDrainPad,
  );

  return {
    canDefeat: true,
    baseLoss: combat.totalHpLoss + expDrainLoss,
    expectedLoss,
    safeLoss,
    hitsTaken: combat.heroHitsTaken,
  };
}

function heroProgressSignature(runtime: GameRuntimeState): string {
  const h = runtime.hero;
  const f = runtime.flags ?? {};
  return [
    h.atk,
    h.def,
    h.critRate ?? 5,
    h.critDamage ?? 150,
    h.keys.yellow,
    h.keys.blue,
    h.keys.red,
    h.tools?.teleporter ? 1 : 0,
    h.statuses?.poisonLevel ?? 0,
    normalizeWeakenLevel(h.statuses),
    f.saved_npc_25 ? 1 : 0,
    f.defeated_boss_51 ? 1 : 0,
    Math.floor(h.hp / 120),
    Math.floor(h.gold / 30),
  ].join('|');
}

interface MarginalValues {
  hpPerAtk: number;
  hpPerDef: number;
  hpPerCritDmg: number;
  hpPerYellowKey: number;
  hpPerBlueKey: number;
  hpPerRedKey: number;
  hpPerGold: number;
}

/**
 * 動態計算 +1 ATK / +1 DEF / 鑰匙 / 金幣 在當前進度下的真實「等效生命值」：
 * 直接模擬加點後對當前活躍樓層前線怪物的實際省血量，並結合滾雪球係數！
 */
function computeMarginalValues(
  runtime: GameRuntimeState,
  project: TowerProjectData,
): MarginalValues {
  const hero = runtime.hero;
  const maxVisited = Math.max(1, ...runtime.visitedFloors.filter((f) => f <= 50));

  // 收集當前進度附近樓層（以及裝備守衛／魔王）的代表性怪物樣本
  const sampleMonsters = new Map<string, { m: MonsterDef; count: number }>();
  const minF = Math.max(1, maxVisited - 4);
  for (let f = minF; f <= maxVisited; f++) {
    const g = runtime.floorGrids[f];
    if (!g) continue;
    for (let y = 0; y < g.length; y++) {
      for (let x = 0; x < g[y].length; x++) {
        const r = resolveCell(g[y][x], project);
        if (r.kind === 'monster') {
          const prev = sampleMonsters.get(r.monster.id);
          if (prev) prev.count++;
          else sampleMonsters.set(r.monster.id, { m: r.monster, count: 1 });
        }
      }
    }
  }

  // 若已近終盤，納入最頂層魔王與最底層真.BOSS
  if (maxVisited >= 42) {
    const boss = project.config.bossMonsterId ? project.monsters[project.config.bossMonsterId] : undefined;
    const tb = project.config.trueBossMonsterId ? project.monsters[project.config.trueBossMonsterId] : undefined;
    if (boss && !runtime.flags?.defeated_boss_51) {
      sampleMonsters.set(boss.id, { m: boss, count: 3 });
    }
    if (tb) {
      sampleMonsters.set(tb.id, { m: tb, count: 4 });
    }
  }

  const heroPlusAtk: HeroStats = { ...hero, atk: hero.atk + 1 };
  const heroPlusDef: HeroStats = { ...hero, def: hero.def + 1 };

  let savedByAtk = 0;
  let savedByDef = 0;

  for (const { m, count } of sampleMonsters.values()) {
    const c0 = estimateCombat(hero, m);
    const cAtk = estimateCombat(heroPlusAtk, m);
    const cDef = estimateCombat(heroPlusDef, m);
    const weight = Math.min(count, 5);

    if (!c0.canDefeat && cAtk.canDefeat) {
      // 破防價值極高！
      savedByAtk += 600 * weight;
    } else if (c0.canDefeat && c0.expectedLoss > 0 && c0.expectedLoss < hero.hp * 4) {
      savedByAtk += Math.max(0, c0.expectedLoss - cAtk.expectedLoss) * weight;
      savedByDef += Math.max(0, c0.expectedLoss - cDef.expectedLoss) * weight;
    }
  }

  // 基礎滾雪球保底值：前期（未拿到 3/F 鐵劍與 6/F 鐵盾前）每點攻防極其關鍵！
  const earlyAtkFloor = hero.atk < 24 ? 340 : maxVisited <= 15 ? 210 : Math.max(95, 220 - maxVisited * 2.2);
  const earlyDefFloor = hero.def < 24 ? 290 : maxVisited <= 15 ? 185 : Math.max(85, 200 - maxVisited * 2.0);

  const hpPerAtk = Math.max(earlyAtkFloor, Math.min(900, savedByAtk * 0.55));
  const hpPerDef = Math.max(earlyDefFloor, Math.min(820, savedByDef * 0.55));
  const hpPerCritDmg = Math.max(35, Math.min(180, hpPerAtk * 0.25));

  // 商店 1 金幣的等效價值：看下一次商店加點價格
  const shop = project.config.shop;
  const nextShopCost = Math.max(10, getShopCost(shop, runtime.shopPurchases));
  const bestShopGain = Math.max(
    shop.atkGain * hpPerAtk,
    shop.defGain * hpPerDef,
    shop.hpGain,
  );
  const hpPerGold = Math.min(18, Math.max(1.2, (bestShopGain / nextShopCost) * 0.72));

  // 鑰匙邊際價值隨持有量動態調整
  const kY = hero.keys.yellow;
  const kB = hero.keys.blue;
  const kR = hero.keys.red;
  const hpPerYellowKey = kY === 0 ? 180 : kY === 1 ? 110 : kY <= 3 ? 52 : kY <= 8 ? 24 : 10;
  const hpPerBlueKey = kB === 0 ? 280 : kB === 1 ? 150 : kB <= 3 ? 75 : 30;
  const hpPerRedKey = kR === 0 ? 450 : kR === 1 ? 240 : 120;

  return {
    hpPerAtk,
    hpPerDef,
    hpPerCritDmg,
    hpPerYellowKey,
    hpPerBlueKey,
    hpPerRedKey,
    hpPerGold,
  };
}

function itemValueInHp(
  item: ItemDef,
  runtime: GameRuntimeState,
  mv: MarginalValues,
): { hpGain: number; strategicValue: number } {
  const eff = item.effect;
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;

  if (eff.curePoison) {
    const hpGain = eff.hp ?? 0;
    return {
      hpGain,
      strategicValue: poisonLevel > 0 ? 4500 + hpGain : hpGain + 35,
    };
  }
  if (item.category === 'potion') {
    const hpGain = eff.hp ?? 0;
    return { hpGain, strategicValue: hpGain * 1.05 };
  }
  if (item.category === 'equipment') {
    const val =
      (eff.atk ?? 0) * mv.hpPerAtk * 1.35 +
      (eff.def ?? 0) * mv.hpPerDef * 1.35 +
      (eff.critRate ?? 0) * 80 +
      1400;
    return { hpGain: 0, strategicValue: val };
  }
  if (item.category === 'special' || Boolean(eff.unlockTool)) {
    // 傳送器（9/F）與圖鑑（2/F）極高優先級
    const isTeleporter = eff.unlockTool === 'teleporter';
    return { hpGain: 0, strategicValue: isTeleporter ? 4200 : 1600 };
  }
  if (item.category === 'gem') {
    const val =
      (eff.atk ?? 0) * mv.hpPerAtk +
      (eff.def ?? 0) * mv.hpPerDef +
      (eff.critDamage ?? 0) * mv.hpPerCritDmg;
    return { hpGain: 0, strategicValue: val };
  }
  if (item.category === 'key') {
    const color = eff.keyColor as KeyColor | undefined;
    const val =
      color === 'red'
        ? mv.hpPerRedKey
        : color === 'blue'
          ? mv.hpPerBlueKey
          : mv.hpPerYellowKey;
    return { hpGain: 0, strategicValue: val };
  }
  return { hpGain: 0, strategicValue: 40 };
}

interface DijkstraNode {
  pos: GridPos;
  cost: number; // 綜合路徑代價
  expectedHpLoss: number; // 期望戰鬥 + 毒步損血
  safeHpLoss: number; // 含暴擊安全係數的損血
  goldEarned: number; // 沿途擊殺怪物獲得金幣
  steps: number;
  usedY: number;
  usedB: number;
  usedR: number;
  poisonExposures: number; // 沿途遭遇帶毒怪物次數
  firstStep: GridPos | null;
}

interface FloorDijkstraResult {
  nodes: Map<string, DijkstraNode>;
  freeNodes: Map<string, DijkstraNode>;
  freeSet: Set<string>;
}

/**
 * 單層精準最小損血搜尋（15×15 = 225 格，< 0.15ms）：
 * 1. 先執行純 0 成本 BFS（freeNodes / freeSet），保證所有免戰可達道具、商店、NPC、樓梯與 0 傷非毒怪絕不被付費捷徑覆蓋而震盪。
 * 2. 再執行最小損血 Dijkstra（nodes），計算穿越怪物／門後的精準最低代價路線。
 */
function runFloorDijkstra(
  grid: CellId[][],
  start: GridPos,
  runtime: GameRuntimeState,
  project: TowerProjectData,
  mv: MarginalValues,
): FloorDijkstraResult {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const poisonStepDmg =
    poisonLevel > 0 ? getPoisonStage(project, poisonLevel as 1 | 2 | 3).damagePerStep : 0;

  const startKey = keyOf(start);
  const maxHpBudget = Math.max(1, runtime.hero.hp - 1);

  const startNode: DijkstraNode = {
    pos: start,
    cost: 0,
    expectedHpLoss: 0,
    safeHpLoss: 0,
    goldEarned: 0,
    steps: 0,
    usedY: 0,
    usedB: 0,
    usedR: 0,
    poisonExposures: 0,
    firstStep: null,
  };

  // === Pass 1: 純 0 成本免戰 BFS ===
  const freeNodes = new Map<string, DijkstraNode>([[startKey, startNode]]);
  const freeSet = new Set<string>([startKey]);
  const bfsQueue: DijkstraNode[] = [startNode];

  while (bfsQueue.length > 0) {
    const cur = bfsQueue.shift()!;
    const curKey = keyOf(cur.pos);

    if (curKey !== startKey) {
      const curR = resolveCell(grid[cur.pos.y][cur.pos.x], project);
      if (
        curR.kind === 'stairs_up' ||
        curR.kind === 'stairs_down' ||
        curR.kind === 'npc_shop' ||
        (curR.kind === 'npc' && curR.npc.eventKind !== 'blank_event' && isNpcVisible(curR.npc, runtime)) ||
        curR.kind === 'monster'
      ) {
        continue;
      }
    }

    for (const [dx, dy] of DIRS) {
      const nx = cur.pos.x + dx;
      const ny = cur.pos.y + dy;
      if (ny < 0 || ny >= h || nx < 0 || nx >= w) continue;
      const nk = `${nx},${ny}`;
      if (freeNodes.has(nk)) continue;

      const r = resolveCell(grid[ny][nx], project);
      if (r.kind === 'wall' || r.kind === 'unknown' || r.kind === 'iron_gate' || r.kind === 'door') {
        continue;
      }
      if (
        r.kind === 'npc' &&
        r.npc.eventKind !== 'blank_event' &&
        isNpcVisible(r.npc, runtime) &&
        (r.npc.disappearAfterTalk === false || (r.npc.flagToSet && runtime.flags?.[r.npc.flagToSet]))
      ) {
        continue;
      }
      if (r.kind === 'monster') {
        // 僅將「完全 0 損血且不帶毒」的怪物收進免戰擊殺候選，且不直接穿透其後方
        const est = estimateCombat(runtime.hero, r.monster);
        if (!est.canDefeat || est.expectedLoss > 0) continue;
        if (r.monster.traits.includes('poison') && poisonLevel < 3) continue;
      }

      const nextSteps = cur.steps + 1;
      const nextPoisonLoss = nextSteps * poisonStepDmg;
      if (nextPoisonLoss >= maxHpBudget) continue;

      const nextNode: DijkstraNode = {
        pos: { x: nx, y: ny },
        cost: nextSteps,
        expectedHpLoss: nextPoisonLoss,
        safeHpLoss: nextPoisonLoss,
        goldEarned: r.kind === 'monster' ? r.monster.gold : 0,
        steps: nextSteps,
        usedY: 0,
        usedB: 0,
        usedR: 0,
        poisonExposures: 0,
        firstStep: cur.firstStep ?? { x: nx, y: ny },
      };
      freeNodes.set(nk, nextNode);
      if (r.kind !== 'monster') {
        freeSet.add(nk);
      }
      bfsQueue.push(nextNode);
    }
  }

  // === Pass 2: 最小損血 Dijkstra ===
  const nodes = new Map<string, DijkstraNode>([[startKey, startNode]]);
  const open: DijkstraNode[] = [startNode];
  const closed = new Set<string>();

  const kY = runtime.hero.keys.yellow;
  const kB = runtime.hero.keys.blue;
  const kR = runtime.hero.keys.red;

  const hasVisitedShop = runtime.visitedFloors.some(
    (vf) => vf >= 1 && vf <= 50 && runtime.floorGrids[vf]?.some((row) => row.includes('npc_shop')),
  );

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].cost < open[bestIdx].cost) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    const curKey = keyOf(cur.pos);
    if (closed.has(curKey)) continue;
    closed.add(curKey);

    // 樓梯 / 商店 / 劇情 NPC 到達即觸發，不從該格穿過後方
    if (curKey !== startKey) {
      const curResolved = resolveCell(grid[cur.pos.y][cur.pos.x], project);
      if (
        curResolved.kind === 'stairs_up' ||
        curResolved.kind === 'stairs_down' ||
        curResolved.kind === 'npc_shop' ||
        (curResolved.kind === 'npc' &&
          curResolved.npc.eventKind !== 'blank_event' &&
          isNpcVisible(curResolved.npc, runtime))
      ) {
        continue;
      }
    }

    for (const [dx, dy] of DIRS) {
      const nx = cur.pos.x + dx;
      const ny = cur.pos.y + dy;
      if (ny < 0 || ny >= h || nx < 0 || nx >= w) continue;
      const nk = `${nx},${ny}`;
      if (nk === startKey || closed.has(nk)) continue;

      const cell = grid[ny][nx];
      const r = resolveCell(cell, project);
      if (r.kind === 'wall' || r.kind === 'unknown' || r.kind === 'iron_gate') continue;

      if (
        r.kind === 'npc' &&
        r.npc.eventKind !== 'blank_event' &&
        isNpcVisible(r.npc, runtime) &&
        (r.npc.disappearAfterTalk === false || (r.npc.flagToSet && runtime.flags?.[r.npc.flagToSet]))
      ) {
        continue;
      }

      let stepCost = 1.2 + poisonStepDmg * 1.5;
      let stepExpLoss = poisonStepDmg;
      let stepSafeLoss = poisonStepDmg;
      let stepGold = 0;
      let stepPoisonExp = 0;
      let nextY = cur.usedY;
      let nextB = cur.usedB;
      let nextR = cur.usedR;

      if (r.kind === 'monster') {
        const est = estimateCombat(runtime.hero, r.monster);
        if (!est.canDefeat) continue;
        stepExpLoss += est.expectedLoss;
        stepSafeLoss += est.safeLoss;
        stepGold += r.monster.gold;

        // 帶毒怪風險評估：尚未開啟 6/F 商店前中毒風險很高，開啟商店且有傳送後成本大幅降低
        let poisonPenalty = 0;
        if (r.monster.traits.includes('poison') && poisonLevel < 3) {
          stepPoisonExp = 1;
          poisonPenalty = !hasVisitedShop
            ? 145
            : runtime.hero.tools?.teleporter
              ? 35
              : 75;
        }
        const goldCredit = Math.min(est.expectedLoss * 0.2, r.monster.gold * mv.hpPerGold * 0.35);
        stepCost += est.expectedLoss + poisonPenalty - goldCredit;
      } else if (r.kind === 'door') {
        if (r.doorColor === 'yellow') {
          if (nextY + 1 > kY) continue;
          nextY++;
          stepCost += mv.hpPerYellowKey * 0.72;
        } else if (r.doorColor === 'blue') {
          if (nextB + 1 > kB) continue;
          nextB++;
          stepCost += mv.hpPerBlueKey * 0.78;
        } else {
          if (nextR + 1 > kR) continue;
          nextR++;
          stepCost += mv.hpPerRedKey * 0.85;
        }
      }

      const totalExpLoss = cur.expectedHpLoss + stepExpLoss;
      const totalSafeLoss = cur.safeHpLoss + stepSafeLoss;
      if (totalSafeLoss >= maxHpBudget) continue;

      const nextCost = cur.cost + Math.max(0.5, stepCost);
      const existing = nodes.get(nk);
      if (!existing || nextCost < existing.cost) {
        const nextNode: DijkstraNode = {
          pos: { x: nx, y: ny },
          cost: nextCost,
          expectedHpLoss: totalExpLoss,
          safeHpLoss: totalSafeLoss,
          goldEarned: cur.goldEarned + stepGold,
          steps: cur.steps + 1,
          usedY: nextY,
          usedB: nextB,
          usedR: nextR,
          poisonExposures: cur.poisonExposures + stepPoisonExp,
          firstStep: cur.firstStep ?? { x: nx, y: ny },
        };
        nodes.set(nk, nextNode);
        open.push(nextNode);
      }
    }
  }

  return { nodes, freeNodes, freeSet };
}

interface ClusterReward {
  potionHp: number;
  strategicValue: number;
  hasEquipment: boolean;
  hasTool: boolean;
  hasShop: boolean;
  hasNpc: boolean;
  hasAntidote: boolean;
  bestLabel: string;
}

/**
 * 房間／區域連通收益評估（魔塔最關鍵演算法）：
 * 計算突破某個格子（怪物、門或道具）後，其後方「無須再打怪／開門」即可連通取得的所有道具、血瓶、寶石、裝備、商店、NPC 與 0 傷怪總價值！
 */
function evaluateFreeClusterBehind(
  grid: CellId[][],
  origin: GridPos,
  freeSet: Set<string>,
  runtime: GameRuntimeState,
  project: TowerProjectData,
  mv: MarginalValues,
): ClusterReward {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const visited = new Set<string>([keyOf(origin)]);
  const queue: GridPos[] = [origin];

  let potionHp = 0;
  let strategicValue = 0;
  let hasEquipment = false;
  let hasTool = false;
  let hasShop = false;
  let hasNpc = false;
  let hasAntidote = false;
  let topItemPriority = -1;
  let bestLabel = '';

  const shopReadyValue = shouldShopNow(runtime, project)
    ? Math.min(2600, 650 + runtime.hero.gold * mv.hpPerGold * 0.65)
    : 120;

  while (queue.length > 0) {
    const p = queue.shift()!;
    const r = resolveCell(grid[p.y][p.x], project);

    if (r.kind === 'item') {
      const iv = itemValueInHp(r.item, runtime, mv);
      potionHp += iv.hpGain;
      strategicValue += iv.strategicValue;
      if (r.item.category === 'equipment') hasEquipment = true;
      if (r.item.category === 'special' || Boolean(r.item.effect.unlockTool)) hasTool = true;
      if (r.item.effect.curePoison) hasAntidote = true;
      if (iv.strategicValue > topItemPriority) {
        topItemPriority = iv.strategicValue;
        bestLabel = r.item.name;
      }
    } else if (r.kind === 'npc_shop') {
      hasShop = true;
      strategicValue += shopReadyValue;
      if (shopReadyValue > topItemPriority) {
        topItemPriority = shopReadyValue;
        bestLabel = '金幣商店';
      }
    } else if (
      r.kind === 'npc' &&
      r.npc.eventKind !== 'blank_event' &&
      isNpcVisible(r.npc, runtime) &&
      !runtime.flags?.[r.npc.flagToSet] &&
      r.npc.disappearAfterTalk !== false
    ) {
      hasNpc = true;
      strategicValue += 4000;
      topItemPriority = 4000;
      bestLabel = r.npc.name;
    }

    // 從 origin 展開，不穿越其他怪物／門／牆壁，也不回灌已免費可達區（freeSet）
    for (const [dx, dy] of DIRS) {
      const nx = p.x + dx;
      const ny = p.y + dy;
      if (ny < 0 || ny >= h || nx < 0 || nx >= w) continue;
      const nk = `${nx},${ny}`;
      if (visited.has(nk) || freeSet.has(nk)) continue;

      const nr = resolveCell(grid[ny][nx], project);
      if (nr.kind === 'wall' || nr.kind === 'unknown' || nr.kind === 'iron_gate' || nr.kind === 'door') {
        continue;
      }
      if (nr.kind === 'monster') {
        // 連通區內的 0 損血非毒怪可計入免費金幣，但不穿越高損怪
        const est = estimateCombat(runtime.hero, nr.monster);
        if (est.canDefeat && est.expectedLoss === 0 && !nr.monster.traits.includes('poison')) {
          visited.add(nk);
          strategicValue += nr.monster.gold * mv.hpPerGold * 0.65;
          queue.push({ x: nx, y: ny });
        }
        continue;
      }
      if (
        nr.kind === 'npc' &&
        nr.npc.eventKind !== 'blank_event' &&
        isNpcVisible(nr.npc, runtime) &&
        (nr.npc.disappearAfterTalk === false || (nr.npc.flagToSet && runtime.flags?.[nr.npc.flagToSet]))
      ) {
        continue;
      }

      visited.add(nk);
      queue.push({ x: nx, y: ny });
    }
  }

  return {
    potionHp,
    strategicValue,
    hasEquipment,
    hasTool,
    hasShop,
    hasNpc,
    hasAntidote,
    bestLabel,
  };
}

function shouldShopNow(runtime: GameRuntimeState, project: TowerProjectData): boolean {
  const shop = project.config.shop;
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const weakenLevel = normalizeWeakenLevel(runtime.hero.statuses);
  const cureCost = shop.antidoteCost ?? 30;
  if ((poisonLevel > 0 || weakenLevel > 0) && runtime.hero.gold >= cureCost) {
    return true;
  }
  return runtime.hero.gold >= getShopCost(shop, runtime.shopPurchases);
}

/**
 * 精準商店加點決策：
 * 1. 中毒／衰弱必先治療。
 * 2. 若已備戰最頂層魔王或最底層真.BOSS，直接模擬加血／加攻／加防對魔王戰剩餘血量的最大化！
 * 3. 一般推層期，依據動態邊際省血值（hpPerAtk vs hpPerDef vs 血量安全線）選擇最高效屬性！
 */
function findBestShopAction(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  mv: MarginalValues,
): AiAction {
  const shop = project.config.shop;
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const weakenLevel = normalizeWeakenLevel(runtime.hero.statuses);
  const cureCost = shop.antidoteCost ?? 30;
  if (poisonLevel > 0 && runtime.hero.gold >= cureCost) {
    return { kind: 'shop_cure', reason: '於金幣商店解除中毒狀態' };
  }
  if (weakenLevel > 0 && runtime.hero.gold >= cureCost) {
    return { kind: 'shop_cure_weaken', reason: '於金幣商店解除衰弱狀態' };
  }

  const cost = getShopCost(shop, runtime.shopPurchases);
  if (runtime.hero.gold < cost) {
    return { kind: 'shop_close', reason: '完成商店強化，繼續推層' };
  }

  const maxVisited = Math.max(1, ...runtime.visitedFloors.filter((f) => f <= 50));

  // 終盤精算：直接最大化對最頂層魔王或最底層真.BOSS 的戰後剩餘 HP
  if (maxVisited >= 46) {
    const targetBossId = runtime.flags?.defeated_boss_51
      ? project.config.trueBossMonsterId
      : project.config.bossMonsterId;
    const boss = targetBossId ? project.monsters[targetBossId] : undefined;
    if (boss) {
      const h = runtime.hero;
      const evalMargin = (cand: HeroStats): number => {
        const est = estimateCombat({ ...cand, statuses: h.statuses }, boss, project);
        if (!est.canDefeat) return -1e9 + cand.atk * 1000;
        return cand.hp - est.expectedLoss;
      };
      const mHp = evalMargin({ ...h, hp: h.hp + shop.hpGain });
      const mAtk = evalMargin({ ...h, atk: h.atk + shop.atkGain });
      const mDef = evalMargin({ ...h, def: h.def + shop.defGain });
      if (mAtk >= mDef && mAtk >= mHp) {
        return { kind: 'shop_buy', stat: 'atk', reason: `商店精算強化攻擊（+${shop.atkGain} ATK）` };
      }
      if (mDef >= mHp) {
        return { kind: 'shop_buy', stat: 'def', reason: `商店精算強化防禦（+${shop.defGain} DEF）` };
      }
      return { kind: 'shop_buy', stat: 'hp', reason: `商店精算補強生命（+${shop.hpGain} HP）` };
    }
  }

  // 緊急保命：血量偏低時優先補血
  const criticalHp = Math.max(450, maxVisited * 48);
  if (runtime.hero.hp < criticalHp && shop.hpGain >= 300) {
    return { kind: 'shop_buy', stat: 'hp', reason: `商店急救補強生命（+${shop.hpGain} HP）` };
  }

  // 一般推層期：比較 +atkGain ATK 與 +defGain DEF 的真實省血期望，同時維持均衡防線
  const atkScore = shop.atkGain * mv.hpPerAtk * (runtime.hero.atk < runtime.hero.def - 6 ? 1.15 : 1.0);
  const defScore = shop.defGain * mv.hpPerDef * (runtime.hero.def < runtime.hero.atk - 4 ? 1.15 : 1.0);
  const hpScore = shop.hpGain * (runtime.hero.hp < criticalHp * 1.6 ? 0.9 : 0.45);

  if (atkScore >= defScore && atkScore >= hpScore) {
    return { kind: 'shop_buy', stat: 'atk', reason: `商店提升攻擊（+${shop.atkGain} ATK）` };
  }
  if (defScore >= hpScore) {
    return { kind: 'shop_buy', stat: 'def', reason: `商店提升防禦（+${shop.defGain} DEF）` };
  }
  return { kind: 'shop_buy', stat: 'hp', reason: `商店補強生命（+${shop.hpGain} HP）` };
}

function getFloorLandingPos(
  floorNum: number,
  approach: 'teleport' | 'from_below' | 'from_above',
  runtime: GameRuntimeState,
  project: TowerProjectData,
): GridPos | null {
  const grid = runtime.floorGrids[floorNum];
  if (!grid) return null;
  if (floorNum === project.config.startFloor && approach === 'teleport') {
    return project.config.startPos;
  }
  const st = runtime.floorStairs?.[floorNum];
  const fDef = project.floors.find((f) => f.floorNumber === floorNum);

  const primary =
    approach === 'from_above'
      ? st?.upStairPos ?? fDef?.upStairPos
      : st?.downStairPos ?? fDef?.downStairPos;
  if (primary) return primary;

  const fallback =
    approach === 'from_above'
      ? st?.downStairPos ?? fDef?.downStairPos
      : st?.upStairPos ?? fDef?.upStairPos;
  if (fallback) return fallback;

  // Scan grid for stairs tile
  const want = approach === 'from_above' ? 'stairs_up' : 'stairs_down';
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === want) return { x, y };
    }
  }
  return null;
}

function moveFromNode(heroPos: GridPos, node: DijkstraNode, reason: string): AiAction {
  if (!node.firstStep) {
    return { kind: 'wait', reason };
  }
  return {
    kind: 'move',
    dx: node.firstStep.x - heroPos.x,
    dy: node.firstStep.y - heroPos.y,
    reason,
  };
}

/** 若勇者正好踩在樓梯上而需要再次觸發該樓梯，先邁向相鄰安全空地一步 */
function findStepOffTile(grid: CellId[][], pos: GridPos, project: TowerProjectData): GridPos | null {
  for (const [dx, dy] of DIRS) {
    const nx = pos.x + dx;
    const ny = pos.y + dy;
    if (ny < 0 || ny >= grid.length || nx < 0 || nx >= grid[0].length) continue;
    const r = resolveCell(grid[ny][nx], project);
    if (r.kind === 'floor' || r.kind === 'item') {
      return { x: nx, y: ny };
    }
  }
  return null;
}

interface FloorObjective {
  floor: number;
  score: number;
  netValue: number;
  immediateHpDelta: number;
  expectedHpLoss: number;
  safeHpLoss: number;
  node: DijkstraNode;
  kind: 'antidote' | 'npc' | 'free_item' | 'shop' | 'zero_monster' | 'cluster' | 'stairs_up' | 'break_monster';
  reason: string;
}

/**
 * 評估單一樓層（從指定起點出發）的所有高價值目標：
 * - 優先找出免戰道具、25/F NPC、免戰商店、零傷非毒怪
 * - 精算每個可達障礙（門／怪物）與道具背後的連通區塊總收益（Cluster ROI）
 * - 評估前往上樓梯（探索新樓層）的代價與優先度
 */
function analyzeFloorObjectives(
  floorNum: number,
  startPos: GridPos,
  runtime: GameRuntimeState,
  project: TowerProjectData,
  mv: MarginalValues,
  isCurrentFloor: boolean,
  highestNormalVisited: number,
): {
  dij: FloorDijkstraResult;
  bestObjective: FloorObjective | null;
  stairUpNode: DijkstraNode | null;
  stairDownNode: DijkstraNode | null;
  shopNode: DijkstraNode | null;
  antidoteNode: DijkstraNode | null;
  npcNode: DijkstraNode | null;
  cheapestSafeMonster: { node: DijkstraNode; monster: MonsterDef } | null;
} {
  const grid = runtime.floorGrids[floorNum];
  const dij = runFloorDijkstra(grid, startPos, runtime, project, mv);
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;

  let stairUpNode: DijkstraNode | null = null;
  let stairDownNode: DijkstraNode | null = null;
  let shopNode: DijkstraNode | null = null;
  let antidoteNode: DijkstraNode | null = null;
  let npcNode: DijkstraNode | null = null;
  let cheapestSafeMonster: { node: DijkstraNode; monster: MonsterDef } | null = null;

  const candidates: FloorObjective[] = [];
  const evaluatedBarriers = new Set<string>();

  // === Pass 1: 純 0 成本免戰 BFS 目標（保證不與付費捷徑震盪） ===
  for (const [k, node] of dij.freeNodes) {
    if (!node.firstStep && k === keyOf(startPos)) continue;
    const r = resolveCell(grid[node.pos.y][node.pos.x], project);

    if (r.kind === 'stairs_up') {
      if (!stairUpNode || node.steps < stairUpNode.steps) stairUpNode = node;
      continue;
    }
    if (r.kind === 'stairs_down') {
      if (!stairDownNode || node.steps < stairDownNode.steps) stairDownNode = node;
      continue;
    }
    if (r.kind === 'npc_shop') {
      if (!shopNode || node.steps < shopNode.steps) shopNode = node;
      if (shouldShopNow(runtime, project)) {
        const shopBonus =
          poisonLevel > 0
            ? 14000
            : 7200 + Math.min(2500, runtime.hero.gold * mv.hpPerGold * 0.5);
        candidates.push({
          floor: floorNum,
          score: shopBonus - node.steps * 4,
          netValue: 1800,
          immediateHpDelta: 0,
          expectedHpLoss: node.expectedHpLoss,
          safeHpLoss: node.safeHpLoss,
          node,
          kind: 'shop',
          reason: `${formatFloorLabel(floorNum)} · 進入商店強化面板`,
        });
      }
      continue;
    }
    if (
      r.kind === 'npc' &&
      r.npc.eventKind !== 'blank_event' &&
      isNpcVisible(r.npc, runtime) &&
      !runtime.flags?.[r.npc.flagToSet] &&
      r.npc.disappearAfterTalk !== false
    ) {
      if (!npcNode || node.steps < npcNode.steps) npcNode = node;
      candidates.push({
        floor: floorNum,
        score: 12000 - node.steps * 3,
        netValue: 5000,
        immediateHpDelta: 0,
        expectedHpLoss: node.expectedHpLoss,
        safeHpLoss: node.safeHpLoss,
        node,
        kind: 'npc',
        reason: `${formatFloorLabel(floorNum)} · 營救【${r.npc.name}】`,
      });
      continue;
    }
    if (r.kind === 'item') {
      if (r.item.effect.curePoison && (!antidoteNode || node.steps < antidoteNode.steps)) {
        antidoteNode = node;
      }
      const iv = itemValueInHp(r.item, runtime, mv);
      const skipUnusedAntidote = r.item.effect.curePoison && poisonLevel === 0 && runtime.hero.hp > 500;
      if (!skipUnusedAntidote) {
        candidates.push({
          floor: floorNum,
          score: 8000 + iv.strategicValue - node.steps * 4,
          netValue: iv.strategicValue,
          immediateHpDelta: iv.hpGain,
          expectedHpLoss: node.expectedHpLoss,
          safeHpLoss: node.safeHpLoss,
          node,
          kind: 'free_item',
          reason: `${formatFloorLabel(floorNum)} · 免戰拾取【${r.item.name}】`,
        });
      }
      continue;
    }
    if (r.kind === 'monster') {
      candidates.push({
        floor: floorNum,
        score: 5200 + r.monster.gold * mv.hpPerGold - node.steps * 5,
        netValue: r.monster.gold * mv.hpPerGold + 25,
        immediateHpDelta: 0,
        expectedHpLoss: node.expectedHpLoss,
        safeHpLoss: node.safeHpLoss,
        node,
        kind: 'zero_monster',
        reason: `${formatFloorLabel(floorNum)} · 無傷擊破【${r.monster.name}】`,
      });
    }
  }

  // === Pass 2: 付費 Dijkstra 目標（穿怪／開門 + 連通區塊總收益 Cluster ROI） ===
  for (const [k, node] of dij.nodes) {
    if (!node.firstStep && k === keyOf(startPos)) continue;
    if (dij.freeNodes.has(k)) continue;
    const cell = grid[node.pos.y][node.pos.x];
    const r = resolveCell(cell, project);

    if (r.kind === 'stairs_up') {
      if (!stairUpNode || node.cost < stairUpNode.cost) stairUpNode = node;
      continue;
    }
    if (r.kind === 'stairs_down') {
      if (!stairDownNode || node.cost < stairDownNode.cost) stairDownNode = node;
      continue;
    }
    if (r.kind === 'npc_shop') {
      if (!shopNode || node.cost < shopNode.cost) shopNode = node;
    }
    if (
      r.kind === 'npc' &&
      r.npc.eventKind !== 'blank_event' &&
      isNpcVisible(r.npc, runtime) &&
      !runtime.flags?.[r.npc.flagToSet] &&
      r.npc.disappearAfterTalk !== false
    ) {
      if (!npcNode || node.cost < npcNode.cost) npcNode = node;
    }
    if (r.kind === 'item' && r.item.effect.curePoison) {
      if (!antidoteNode || node.cost < antidoteNode.cost) antidoteNode = node;
    }

    if (r.kind === 'monster') {
      const est = estimateCombat(runtime.hero, r.monster);
      if (est.canDefeat && node.safeHpLoss < runtime.hero.hp * 0.94) {
        if (!cheapestSafeMonster || node.cost < cheapestSafeMonster.node.cost) {
          cheapestSafeMonster = { node, monster: r.monster };
        }
      }
    }

    const isValuableTarget =
      r.kind === 'item' ||
      r.kind === 'npc_shop' ||
      (r.kind === 'npc' &&
        r.npc.eventKind !== 'blank_event' &&
        isNpcVisible(r.npc, runtime) &&
        !runtime.flags?.[r.npc.flagToSet] &&
        r.npc.disappearAfterTalk !== false) ||
      r.kind === 'door' ||
      r.kind === 'monster';
    if (!isValuableTarget) continue;

    // 避免重複掃同一格
    if (evaluatedBarriers.has(k)) continue;
    evaluatedBarriers.add(k);

    const cluster = evaluateFreeClusterBehind(grid, node.pos, dij.freeSet, runtime, project, mv);
    if (cluster.strategicValue <= 0 && cluster.potionHp <= 0) continue;

    // 扣除路徑總成本（期望損血 + 鑰匙折算 + 中毒風險 + 步數微懲）
    const keySpendCost =
      node.usedY * mv.hpPerYellowKey * 0.78 +
      node.usedB * mv.hpPerBlueKey * 0.85 +
      node.usedR * mv.hpPerRedKey * 0.92;
    const poisonCost =
      node.poisonExposures > 0
        ? poisonLevel === 0
          ? 120 * node.poisonExposures
          : 55 * node.poisonExposures
        : 0;
    const goldBenefit = node.goldEarned * mv.hpPerGold * 0.65;
    const totalReward = cluster.strategicValue + goldBenefit;
    const totalCost = node.expectedHpLoss + keySpendCost + poisonCost + node.steps * 3.5;
    const netValue = totalReward - totalCost;
    const immediateHpDelta = cluster.potionHp - node.expectedHpLoss;

    // 血量安全檢查：裝備／工具／商店／25F NPC 放寬至 94% HP（只要不死且後續能回血就果斷拿下）
    const isMajorMilestone =
      cluster.hasEquipment ||
      cluster.hasTool ||
      cluster.hasNpc ||
      (cluster.hasShop && shouldShopNow(runtime, project));
    const maxSafeFrac = isMajorMilestone
      ? 0.95
      : immediateHpDelta > 0
        ? 0.92
        : 0.78;

    if (node.safeHpLoss >= runtime.hero.hp * maxSafeFrac) continue;
    if (netValue <= 12 && immediateHpDelta <= 10 && !isMajorMilestone) continue;

    // 計算綜合優先分數：
    // - 淨補血（血瓶收益 > 戰損）直接視為「免費發育」，給予高優先
    // - 重大里程碑（劍盾／傳送／商店／25F NPC）給高額加權，且優先挑最省血的！
    let score = netValue;
    if (immediateHpDelta > 20) {
      score += 2400 + immediateHpDelta * 1.8;
    }
    if (cluster.hasEquipment) score += 2600;
    if (cluster.hasTool) score += 2400;
    if (cluster.hasNpc) score += 3500;
    if (cluster.hasShop && shouldShopNow(runtime, project)) score += 2100;
    if (cluster.hasAntidote && poisonLevel > 0) score += 9000;

    // ROI 效率加乘：同樣淨值下，損血越少（效率越高）越先做，實現魔塔最精準的「滾雪球順序」！
    const roiRatio = totalReward / Math.max(25, node.expectedHpLoss + keySpendCost + 15);
    score += Math.min(1800, roiRatio * 140);

    const targetName = cluster.bestLabel || (r.kind === 'item' ? r.item.name : '高價值房間');
    candidates.push({
      floor: floorNum,
      score,
      netValue,
      immediateHpDelta,
      expectedHpLoss: node.expectedHpLoss,
      safeHpLoss: node.safeHpLoss,
      node,
      kind: cluster.hasShop && shouldShopNow(runtime, project) ? 'shop' : 'cluster',
      reason:
        immediateHpDelta > 20
          ? `${formatFloorLabel(floorNum)} · 攻略【${targetName}】（淨補 +${Math.round(immediateHpDelta)} HP）`
          : `${formatFloorLabel(floorNum)} · 攻略取得【${targetName}】`,
    });
  }

  // 3. 若本層是最高已訪樓層（且 < 50），把「前往下一新樓層」納入候選，讓 AI 在便宜時果斷推新層拿免費寶石血瓶！
  if (floorNum === highestNormalVisited && floorNum < 50 && stairUpNode) {
    const keyCost =
      stairUpNode.usedY * mv.hpPerYellowKey * 0.75 +
      stairUpNode.usedB * mv.hpPerBlueKey * 0.8 +
      stairUpNode.usedR * mv.hpPerRedKey * 0.9;
    const stairCost = stairUpNode.expectedHpLoss + keyCost + stairUpNode.steps * 2.5;
    if (stairUpNode.safeHpLoss < runtime.hero.hp * 0.88) {
      // 推開新層可解鎖新的免費寶石／血瓶／裝備／商店，估值隨路徑損血遞減
      const exploreBonus = stairUpNode.expectedHpLoss === 0 ? 3100 : 1250;
      const stairScore = exploreBonus - stairCost * 1.15;
      candidates.push({
        floor: floorNum,
        score: stairScore,
        netValue: exploreBonus - stairCost,
        immediateHpDelta: -stairUpNode.expectedHpLoss,
        expectedHpLoss: stairUpNode.expectedHpLoss,
        safeHpLoss: stairUpNode.safeHpLoss,
        node: stairUpNode,
        kind: 'stairs_up',
        reason: `${formatFloorLabel(floorNum)} · 沿最省血路線前往 ${formatFloorLabel(floorNum + 1)}`,
      });
    }
  }

  // 同層小微加權，避免無意義頻繁跳層
  if (isCurrentFloor) {
    for (const c of candidates) {
      c.score += 65;
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return {
    dij,
    bestObjective: candidates[0] ?? null,
    stairUpNode,
    stairDownNode,
    shopNode,
    antidoteNode,
    npcNode,
    cheapestSafeMonster,
  };
}

/**
 * 計算無傳送器時，透過相鄰樓梯步行前往目標樓層是否安全且總損血（僅允許 0 損血通道回溯，避免走樓梯白挨打）
 */
function canWalkBetweenFloorsSafely(
  fromFloor: number,
  toFloor: number,
  runtime: GameRuntimeState,
  project: TowerProjectData,
  mv: MarginalValues,
): { ok: boolean; steps: number } {
  if (fromFloor === toFloor) return { ok: true, steps: 0 };
  if (fromFloor < 1 || toFloor < 1 || fromFloor > 50 || toFloor > 50) return { ok: false, steps: Infinity };

  const dir = toFloor > fromFloor ? 1 : -1;
  let totalSteps = 0;

  for (let f = fromFloor; f !== toFloor; f += dir) {
    const g = runtime.floorGrids[f];
    if (!g) return { ok: false, steps: Infinity };
    const start =
      f === fromFloor
        ? runtime.hero.pos
        : getFloorLandingPos(f, dir > 0 ? 'from_below' : 'from_above', runtime, project);
    if (!start) return { ok: false, steps: Infinity };

    const wantCell = dir > 0 ? 'stairs_up' : 'stairs_down';
    if (g[start.y]?.[start.x] === wantCell) {
      totalSteps += 2;
      continue;
    }

    const dij = runFloorDijkstra(g, start, runtime, project, mv);
    let bestStair: DijkstraNode | null = null;
    for (const [, node] of dij.nodes) {
      if (g[node.pos.y][node.pos.x] === wantCell) {
        if (!bestStair || node.cost < bestStair.cost) bestStair = node;
      }
    }
    if (!bestStair || bestStair.expectedHpLoss > 0 || bestStair.usedY > 0 || bestStair.usedB > 0 || bestStair.usedR > 0) {
      return { ok: false, steps: Infinity };
    }
    totalSteps += bestStair.steps + 1;
  }

  return { ok: true, steps: totalSteps };
}

/**
 * 精準魔塔戰術 AI 決策引擎 v2（全塔跨層最優路線規劃）：
 * 1. 動態邊際估值：直接計算 +1 ATK / +1 DEF 對當前前線怪與終盤魔王的真實省血值。
 * 2. 連通房間（Cluster）收益：精算擊破守衛或開門後背後整間房的血瓶、寶石、裝備、商店總回報。
 * 3. 全已訪樓層跨層規劃：無論是否已拿傳送器，都能動態比較 1~50/F 所有已訪樓層，實現最精準滾雪球順序。
 * 4. 商店精算與中毒急救：中毒時第一時間解毒；商店依實際前線／魔王戰損精算最優加點。
 * 5. 終局全通：自動營救 25/F 賢者 → 擊破最頂層雙小 BOSS 與魔王 → 返回 0/F 進入最底層擊敗真.BOSS（True End）。
 */
export function computeNextAiAction(
  runtime: GameRuntimeState,
  project: TowerProjectData,
  uiState: {
    isShopOpen: boolean;
    hasActiveBattle: boolean;
    hasPendingHiddenConfirm: boolean;
  },
  memory: AiPlannerMemory,
): AiAction {
  if (runtime.status === 'victory') {
    return {
      kind: 'done',
      reason:
        runtime.endingType === 'true_end'
          ? 'AI 已達成真結局（擊敗最底層真.BOSS）！'
          : 'AI 已達成普通結局（擊敗最頂層終焉魔王）！',
    };
  }
  if (runtime.status === 'gameover') {
    return { kind: 'done', reason: 'AI 挑戰失敗（勇者生命歸零）' };
  }

  if (uiState.hasActiveBattle) {
    return { kind: 'wait', reason: '回合戰鬥進行中…' };
  }

  if (uiState.hasPendingHiddenConfirm) {
    return { kind: 'confirm_hidden', reason: '確認進入最底層決戰真.BOSS' };
  }

  const mv = computeMarginalValues(runtime, project);

  if (uiState.isShopOpen) {
    return findBestShopAction(runtime, project, mv);
  }

  const fNum = runtime.currentFloor;
  const grid = runtime.floorGrids[fNum];
  if (!grid) {
    return { kind: 'done', reason: '找不到目前樓層資料' };
  }

  const sig = heroProgressSignature(runtime);
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const canTeleportHere = Boolean(runtime.hero.tools?.teleporter) && fNum >= 0 && fNum <= 50;
  const maxFloor = project.floors.reduce((m, f) => Math.max(m, f.floorNumber), 51);
  const highestNormalVisited = runtime.visitedFloors
    .filter((vf) => vf >= 1 && vf <= 50)
    .reduce((m, vf) => Math.max(m, vf), 0);

  // 循環保護
  const stateFinger = `${fNum}:${runtime.hero.pos.x},${runtime.hero.pos.y}:${sig}:${runtime.defeatedCount}`;
  memory.recentStates.push(stateFinger);
  if (memory.recentStates.length > 48) memory.recentStates.shift();
  const repeatCount = memory.recentStates.filter((s) => s === stateFinger).length;
  if (repeatCount >= 6) {
    memory.travelTargetFloor = null;
    memory.exhaustedFloorSig[fNum] = sig;
  }

  // 若已抵達跨層移動目標，清除鎖定
  if (memory.travelTargetFloor === fNum || memory.travelTargetSig !== sig) {
    memory.travelTargetFloor = null;
  }

  const curAnalysis = analyzeFloorObjectives(
    fNum,
    runtime.hero.pos,
    runtime,
    project,
    mv,
    true,
    highestNormalVisited,
  );

  // ===== 規則 0：中毒／衰弱緊急處理（絕不帶異常長時間戰鬥趕路） =====
  const weakenLevel = normalizeWeakenLevel(runtime.hero.statuses);
  const cureCost = project.config.shop.antidoteCost ?? 30;
  if (poisonLevel > 0) {
    if (curAnalysis.antidoteNode && curAnalysis.antidoteNode.safeHpLoss < runtime.hero.hp * 0.6) {
      return moveFromNode(runtime.hero.pos, curAnalysis.antidoteNode, `${formatFloorLabel(fNum)} · 急取解毒藥水`);
    }
    if (runtime.hero.gold >= cureCost) {
      if (curAnalysis.shopNode && curAnalysis.shopNode.safeHpLoss < runtime.hero.hp * 0.6) {
        return moveFromNode(runtime.hero.pos, curAnalysis.shopNode, `${formatFloorLabel(fNum)} · 前往金幣商店解毒`);
      }
      if (canTeleportHere) {
        const shopF = [...runtime.visitedFloors]
          .filter((vf) => vf >= 1 && vf <= 50 && vf !== fNum && runtime.floorGrids[vf]?.some((row) => row.includes('npc_shop')))
          .sort((a, b) => b - a)[0];
        if (shopF !== undefined) {
          return { kind: 'teleport', floorNumber: shopF, reason: `中毒急救：傳送至 ${formatFloorLabel(shopF)} 金幣商店解毒` };
        }
      }
    }
  }
  if (weakenLevel > 0 && runtime.hero.gold >= cureCost) {
    if (curAnalysis.shopNode && curAnalysis.shopNode.safeHpLoss < runtime.hero.hp * 0.6) {
      return moveFromNode(runtime.hero.pos, curAnalysis.shopNode, `${formatFloorLabel(fNum)} · 前往金幣商店解除衰弱`);
    }
    if (canTeleportHere) {
      const shopF = [...runtime.visitedFloors]
        .filter((vf) => vf >= 1 && vf <= 50 && vf !== fNum && runtime.floorGrids[vf]?.some((row) => row.includes('npc_shop')))
        .sort((a, b) => b - a)[0];
      if (shopF !== undefined) {
        return { kind: 'teleport', floorNumber: shopF, reason: `衰弱急救：傳送至 ${formatFloorLabel(shopF)} 金幣商店恢復` };
      }
    }
  }

  // ===== 規則 1：最底層隱藏層直接決戰真.BOSS =====
  if (fNum < 0) {
    if (curAnalysis.cheapestSafeMonster) {
      return moveFromNode(
        runtime.hero.pos,
        curAnalysis.cheapestSafeMonster.node,
        `最底層 · 決戰【${curAnalysis.cheapestSafeMonster.monster.name}】`,
      );
    }
    // 即使風險稍高，若理論上有機會擊敗仍全力一戰
    for (const [, node] of curAnalysis.dij.nodes) {
      if (!node.firstStep) continue;
      const r = resolveCell(grid[node.pos.y][node.pos.x], project);
      if (r.kind === 'monster') {
        const est = estimateCombat(runtime.hero, r.monster);
        if (est.canDefeat && est.baseLoss < runtime.hero.hp) {
          return moveFromNode(runtime.hero.pos, node, `最底層 · 決戰【${r.monster.name}】`);
        }
      }
    }
    return { kind: 'done', reason: '最底層戰力不足以擊敗真.BOSS，AI 停止' };
  }

  // ===== 規則 2：最頂層魔王層攻略 =====
  if (fNum >= 51) {
    if (runtime.flags?.defeated_boss_51) {
      if (curAnalysis.stairDownNode) {
        return moveFromNode(runtime.hero.pos, curAnalysis.stairDownNode, '最頂層 · 已擊敗魔王，下樓前往隱藏層');
      }
      const stepOff = findStepOffTile(grid, runtime.hero.pos, project);
      if (stepOff) {
        return {
          kind: 'move',
          dx: stepOff.x - runtime.hero.pos.x,
          dy: stepOff.y - runtime.hero.pos.y,
          reason: '最頂層 · 調整站位準備下樓',
        };
      }
    }

    const targets51: { node: DijkstraNode; monster: MonsterDef; est: CombatEstimate }[] = [];
    for (const [, node] of curAnalysis.dij.nodes) {
      if (!node.firstStep) continue;
      const r = resolveCell(grid[node.pos.y][node.pos.x], project);
      if (r.kind === 'monster') {
        const est = estimateCombat(runtime.hero, r.monster);
        if (est.canDefeat && est.safeLoss < runtime.hero.hp * 0.94) {
          targets51.push({ node, monster: r.monster, est });
        }
      }
    }
    targets51.sort((a, b) => {
      const aBoss = a.monster.id === project.config.bossMonsterId ? 1 : 0;
      const bBoss = b.monster.id === project.config.bossMonsterId ? 1 : 0;
      return aBoss - bBoss || a.node.cost - b.node.cost;
    });
    if (targets51.length > 0) {
      return moveFromNode(
        runtime.hero.pos,
        targets51[0].node,
        `最頂層 · 挑戰【${targets51[0].monster.name}】`,
      );
    }

    // 戰力尚不足 -> 退回 50/F 整備
    if (curAnalysis.stairDownNode) {
      return moveFromNode(runtime.hero.pos, curAnalysis.stairDownNode, '最頂層 · 戰力尚不足，退回 50/F 補強');
    }
    const stepOff = findStepOffTile(grid, runtime.hero.pos, project);
    if (stepOff) {
      return {
        kind: 'move',
        dx: stepOff.x - runtime.hero.pos.x,
        dy: stepOff.y - runtime.hero.pos.y,
        reason: '最頂層 · 調整站位返回 50/F',
      };
    }
  }

  // ===== 規則 3：已擊敗最頂層魔王且已救 25/F NPC -> 準備進最底層隱藏層 =====
  if (runtime.flags?.saved_npc_25 && runtime.flags?.defeated_boss_51) {
    const trueBossId = project.config.trueBossMonsterId;
    const trueBoss = trueBossId ? project.monsters[trueBossId] : undefined;
    const tbEst = trueBoss
      ? estimateCombat(runtime.hero, trueBoss)
      : { canDefeat: true, baseLoss: 0, expectedLoss: 0, safeLoss: 0, hitsTaken: 0 };
    const readyForTrueBoss = tbEst.canDefeat && tbEst.safeLoss < runtime.hero.hp * 0.92;

    if (fNum === 0 && curAnalysis.stairDownNode) {
      if (readyForTrueBoss) {
        return moveFromNode(runtime.hero.pos, curAnalysis.stairDownNode, '0/F · 戰力就緒，前往最底層決戰真.BOSS');
      }
      if (canTeleportHere && shouldShopNow(runtime, project)) {
        const shopF = [...runtime.visitedFloors]
          .filter((vf) => vf >= 1 && vf <= 50 && runtime.floorGrids[vf]?.some((row) => row.includes('npc_shop')))
          .sort((a, b) => b - a)[0];
        if (shopF !== undefined) {
          return { kind: 'teleport', floorNumber: shopF, reason: `決戰前傳送至 ${formatFloorLabel(shopF)} 商店強化` };
        }
      }
    } else if (fNum > 0 && readyForTrueBoss) {
      if (canTeleportHere && runtime.visitedFloors.includes(0)) {
        return { kind: 'teleport', floorNumber: 0, reason: '戰力已就緒，傳送返回 0/F 進入隱藏層' };
      }
      if (curAnalysis.stairDownNode) {
        return moveFromNode(runtime.hero.pos, curAnalysis.stairDownNode, `${formatFloorLabel(fNum)} · 返回 0/F 進入隱藏層`);
      }
    }
  }

  // ===== 規則 4：0/F 開局立刻上 1/F =====
  if (fNum === 0 && !runtime.flags?.defeated_boss_51 && curAnalysis.stairUpNode) {
    return moveFromNode(runtime.hero.pos, curAnalysis.stairUpNode, '0/F · 前往 1/F 開始攻略');
  }

  // ===== 規則 5：若正在執行跨層步行（無傳送器），優先沿安全樓梯走到目標樓層 =====
  if (memory.travelTargetFloor !== null && memory.travelTargetFloor !== fNum) {
    const targetF = memory.travelTargetFloor;
    if (canTeleportHere && runtime.visitedFloors.includes(targetF)) {
      memory.travelTargetFloor = null;
      return { kind: 'teleport', floorNumber: targetF, reason: memory.travelTargetReason };
    }
    const wantUp = targetF > fNum;
    const stairNode = wantUp ? curAnalysis.stairUpNode : curAnalysis.stairDownNode;
    const wantCell = wantUp ? 'stairs_up' : 'stairs_down';
    if (grid[runtime.hero.pos.y][runtime.hero.pos.x] === wantCell) {
      const stepOff = findStepOffTile(grid, runtime.hero.pos, project);
      if (stepOff) {
        return {
          kind: 'move',
          dx: stepOff.x - runtime.hero.pos.x,
          dy: stepOff.y - runtime.hero.pos.y,
          reason: `${formatFloorLabel(fNum)} · 調整站位前往 ${formatFloorLabel(targetF)}`,
        };
      }
    }
    if (stairNode && stairNode.expectedHpLoss === 0 && stairNode.usedY === 0 && stairNode.usedB === 0 && stairNode.usedR === 0) {
      return moveFromNode(runtime.hero.pos, stairNode, memory.travelTargetReason);
    }
    memory.travelTargetFloor = null;
  }

  // ===== 規則 6：本層立即免費高優目標（免戰道具 / 25/F NPC / 免戰商店 / 無傷非毒怪） =====
  if (
    curAnalysis.bestObjective &&
    (curAnalysis.bestObjective.kind === 'npc' ||
      curAnalysis.bestObjective.kind === 'free_item' ||
      curAnalysis.bestObjective.kind === 'shop' ||
      curAnalysis.bestObjective.kind === 'zero_monster') &&
    curAnalysis.bestObjective.expectedHpLoss === 0
  ) {
    return moveFromNode(runtime.hero.pos, curAnalysis.bestObjective.node, curAnalysis.bestObjective.reason);
  }

  // ===== 規則 7：全已訪樓層跨層最優目標比較（Global Multi-Floor Planner！） =====
  delete memory.otherFloorCache[fNum];
  let globalBest: FloorObjective | null = curAnalysis.bestObjective;
  let globalBestVia: 'current' | 'teleport' | 'walk' = 'current';

  const visitedNormals = [...runtime.visitedFloors]
    .filter((vf) => vf >= 1 && vf <= 50 && vf !== fNum)
    .sort((a, b) => b - a);

  for (const vf of visitedNormals) {
    if (memory.exhaustedFloorSig[vf] === sig && vf !== highestNormalVisited) continue;

    let approach: 'teleport' | 'from_below' | 'from_above' = 'teleport';
    let travelPenalty = 0;
    let via: 'teleport' | 'walk' = 'teleport';

    if (canTeleportHere) {
      approach = 'teleport';
      travelPenalty = 12;
      via = 'teleport';
    } else {
      // 無傳送器時（1~8/F），僅評估透過已打通的 0 損血樓梯能安全到達的相鄰已訪樓層
      if (Math.abs(vf - fNum) > 5) continue;
      const walk = canWalkBetweenFloorsSafely(fNum, vf, runtime, project, mv);
      if (!walk.ok) continue;
      approach = vf > fNum ? 'from_below' : 'from_above';
      travelPenalty = walk.steps * 18 + (poisonLevel > 0 ? walk.steps * 40 : 0);
      via = 'walk';
    }

    const cacheKey = `${sig}|${highestNormalVisited}|${approach}`;
    const cached = memory.otherFloorCache[vf];
    let bestObj: FloorObjective | null;

    if (cached && cached.cacheKey === cacheKey) {
      bestObj = cached.bestObjective;
    } else {
      const landing = getFloorLandingPos(vf, approach, runtime, project);
      if (!landing) continue;
      const analysis = analyzeFloorObjectives(
        vf,
        landing,
        runtime,
        project,
        mv,
        false,
        highestNormalVisited,
      );
      bestObj = analysis.bestObjective;
      memory.otherFloorCache[vf] = { cacheKey, bestObjective: bestObj };
    }

    if (!bestObj) {
      memory.exhaustedFloorSig[vf] = sig;
      continue;
    }

    const adjustedScore = bestObj.score - travelPenalty;
    if (!globalBest || adjustedScore > globalBest.score) {
      globalBest = { ...bestObj, score: adjustedScore };
      globalBestVia = via;
    }
  }

  if (globalBest) {
    if (globalBestVia === 'current') {
      return moveFromNode(runtime.hero.pos, globalBest.node, globalBest.reason);
    }
    if (globalBestVia === 'teleport') {
      return {
        kind: 'teleport',
        floorNumber: globalBest.floor,
        reason: `傳送至 ${formatFloorLabel(globalBest.floor)}：${globalBest.reason}`,
      };
    }
    // Walk via stairs without teleporter
    memory.travelTargetFloor = globalBest.floor;
    memory.travelTargetReason = `前往 ${formatFloorLabel(globalBest.floor)}：${globalBest.reason}`;
    memory.travelTargetSig = sig;
    const wantUp = globalBest.floor > fNum;
    const stairNode = wantUp ? curAnalysis.stairUpNode : curAnalysis.stairDownNode;
    const wantCell = wantUp ? 'stairs_up' : 'stairs_down';
    if (grid[runtime.hero.pos.y][runtime.hero.pos.x] === wantCell) {
      const stepOff = findStepOffTile(grid, runtime.hero.pos, project);
      if (stepOff) {
        return {
          kind: 'move',
          dx: stepOff.x - runtime.hero.pos.x,
          dy: stepOff.y - runtime.hero.pos.y,
          reason: memory.travelTargetReason,
        };
      }
    }
    if (stairNode) {
      return moveFromNode(runtime.hero.pos, stairNode, memory.travelTargetReason);
    }
  }

  // ===== 規則 8：50/F 整備完畢 -> 確認 25/F NPC 已救，準備進最頂層決戰魔王 =====
  if (fNum === 50 && curAnalysis.stairUpNode && !runtime.flags?.defeated_boss_51) {
    if (!runtime.flags?.saved_npc_25 && canTeleportHere && runtime.visitedFloors.includes(25)) {
      return { kind: 'teleport', floorNumber: 25, reason: '進魔王層前先傳送至 25/F 營救 NPC' };
    }
    if (canTeleportHere && shouldShopNow(runtime, project)) {
      const shopF = [...runtime.visitedFloors]
        .filter((vf) => vf >= 1 && vf <= 50 && runtime.floorGrids[vf]?.some((row) => row.includes('npc_shop')))
        .sort((a, b) => b - a)[0];
      if (shopF !== undefined) {
        return { kind: 'teleport', floorNumber: shopF, reason: `決戰最頂層前傳送至 ${formatFloorLabel(shopF)} 商店花光金幣` };
      }
    }
    return moveFromNode(runtime.hero.pos, curAnalysis.stairUpNode, '50/F · 前往最頂層挑戰終焉魔王');
  }

  // ===== 規則 9：已打完最頂層且搜完所有能拿的資源 -> 若能勉強贏真.BOSS 就回 0/F 決戰 =====
  if (runtime.flags?.saved_npc_25 && runtime.flags?.defeated_boss_51) {
    const trueBossId = project.config.trueBossMonsterId;
    const trueBoss = trueBossId ? project.monsters[trueBossId] : undefined;
    const tbEst = trueBoss ? estimateCombat(runtime.hero, trueBoss) : null;
    if (tbEst && tbEst.canDefeat && tbEst.baseLoss < runtime.hero.hp) {
      if (fNum === 0 && curAnalysis.stairDownNode) {
        return moveFromNode(runtime.hero.pos, curAnalysis.stairDownNode, '0/F · 全力決戰最底層真.BOSS');
      }
      if (canTeleportHere && runtime.visitedFloors.includes(0)) {
        return { kind: 'teleport', floorNumber: 0, reason: '整備完畢，傳送回 0/F 挑戰真.BOSS' };
      }
    }
  }

  // ===== 規則 10：若目前不在最高進度層，直接回到最高進度層嘗試推進 =====
  if (highestNormalVisited > fNum && fNum >= 1 && fNum < 50) {
    if (canTeleportHere) {
      return {
        kind: 'teleport',
        floorNumber: highestNormalVisited,
        reason: `傳送返回最高進度 ${formatFloorLabel(highestNormalVisited)} 繼續推層`,
      };
    }
  }

  // ===== 規則 11：最後手段：安全推上樓梯或打本層最便宜的可勝怪物賺金幣破局 =====
  if (curAnalysis.stairUpNode && fNum < maxFloor && curAnalysis.stairUpNode.safeHpLoss < runtime.hero.hp * 0.94) {
    return moveFromNode(
      runtime.hero.pos,
      curAnalysis.stairUpNode,
      `${formatFloorLabel(fNum)} · 強攻突破前往 ${formatFloorLabel(fNum + 1)}`,
    );
  }
  if (curAnalysis.cheapestSafeMonster) {
    return moveFromNode(
      runtime.hero.pos,
      curAnalysis.cheapestSafeMonster.node,
      `${formatFloorLabel(fNum)} · 突破守衛【${curAnalysis.cheapestSafeMonster.monster.name}】`,
    );
  }

  return { kind: 'done', reason: `目前於 ${formatFloorLabel(fNum)} 無可行安全路線，AI 已停止` };
}
