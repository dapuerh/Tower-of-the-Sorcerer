import { calculateCombat, getEffectiveMonsterCrit } from './combat';
import { getPoisonStage, getShopCost } from './gameLogic';
import { resolveCell } from './tileResolver';
import type {
  CellId,
  GameRuntimeState,
  GridPos,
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
  | { kind: 'shop_close'; reason: string }
  | { kind: 'confirm_hidden'; reason: string }
  | { kind: 'wait'; reason: string }
  | { kind: 'done'; reason: string };

export interface AiPlannerMemory {
  exhaustedFloorSig: Record<number, string>;
  /** 記錄已使用下樓梯回溯的 (floor, sig) 防止無窮來回爬樓梯 */
  steppedDownSig: Record<string, boolean>;
  /** 若剛傳送到某樓層準備領取資源，避免還沒探索完就被拉走 */
  pendingBacktrackFloor: number | null;
}

export function createAiMemory(): AiPlannerMemory {
  return {
    exhaustedFloorSig: {},
    steppedDownSig: {},
    pendingBacktrackFloor: null,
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

/** 含暴擊期望與安全係數的損血估算 */
function estimateSafeCombatLoss(
  runtime: GameRuntimeState,
  monster: MonsterDef,
): { canDefeat: boolean; baseLoss: number; safeLoss: number } {
  const combat = calculateCombat(runtime.hero, monster);
  if (!combat.canDefeat) {
    return { canDefeat: false, baseLoss: Infinity, safeLoss: Infinity };
  }
  const mCrit = getEffectiveMonsterCrit(monster);
  const expectedCritFactor =
    1 + (mCrit.critRate / 100) * Math.max(0, mCrit.critDamage / 100 - 1);
  const variancePad = monster.traits.includes('ferocious')
    ? 1.5
    : monster.traits.includes('frenzied')
      ? 1.3
      : 1.15;
  const safeLoss = Math.ceil(combat.totalHpLoss * expectedCritFactor * variancePad);
  return {
    canDefeat: true,
    baseLoss: combat.totalHpLoss,
    safeLoss,
  };
}

function heroProgressSignature(runtime: GameRuntimeState): string {
  const h = runtime.hero;
  const f = runtime.flags ?? {};
  return [
    h.atk,
    h.def,
    h.keys.yellow,
    h.keys.blue,
    h.keys.red,
    f.saved_npc_25 ? 1 : 0,
    f.defeated_boss_51 ? 1 : 0,
  ].join('|');
}

interface DijkstraNode {
  pos: GridPos;
  cost: number; // 綜合路徑代價（損血 + 毒步損血 + 鑰匙折算 + 步數微懲）
  hpLoss: number; // 預估總損血（戰鬥安全損血 + 毒步損血）
  steps: number;
  usedY: number;
  usedB: number;
  usedR: number;
  firstStep: GridPos | null;
}

interface FloorDijkstraMap {
  nodes: Map<string, DijkstraNode>;
}

/**
 * 單層最小損血 Dijkstra（15×15 = 225 格，< 0.2ms）：
 * 計算勇者從當前格出發抵達全層任意格子的「最低損血精準路線」，
 * 並自動避免穿越其他樓梯或超出持有鑰匙數。
 */
function runFloorDijkstra(
  grid: CellId[][],
  start: GridPos,
  runtime: GameRuntimeState,
  project: TowerProjectData,
): FloorDijkstraMap {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const poisonStepDmg =
    poisonLevel > 0 ? getPoisonStage(project, poisonLevel as 1 | 2 | 3).damagePerStep : 0;

  const startKey = keyOf(start);
  const nodes = new Map<string, DijkstraNode>();
  const startNode: DijkstraNode = {
    pos: start,
    cost: 0,
    hpLoss: 0,
    steps: 0,
    usedY: 0,
    usedB: 0,
    usedR: 0,
    firstStep: null,
  };
  nodes.set(startKey, startNode);

  const open: DijkstraNode[] = [startNode];
  const closed = new Set<string>();

  const kY = runtime.hero.keys.yellow;
  const kB = runtime.hero.keys.blue;
  const kR = runtime.hero.keys.red;
  const maxHpBudget = Math.max(1, runtime.hero.hp - 1);

  while (open.length > 0) {
    // Pick min-cost node (225 nodes max -> linear pop is ultra fast)
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].cost < open[bestIdx].cost) bestIdx = i;
    }
    const cur = open.splice(bestIdx, 1)[0];
    const curKey = keyOf(cur.pos);
    if (closed.has(curKey)) continue;
    closed.add(curKey);

    // 若非起點且該格是樓梯 / 商店 / 劇情 NPC，到達即會觸發事件，不繼續穿越其後方
    if (curKey !== startKey) {
      const curResolved = resolveCell(grid[cur.pos.y][cur.pos.x], project);
      if (
        curResolved.kind === 'stairs_up' ||
        curResolved.kind === 'stairs_down' ||
        curResolved.kind === 'npc_shop' ||
        curResolved.kind === 'npc'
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

      // 不穿越 0/F 裝飾性 NPC
      if (r.kind === 'npc' && (r.npc.disappearAfterTalk === false || runtime.flags?.[r.npc.flagToSet])) {
        continue;
      }

      let stepCost = 1 + poisonStepDmg * 1.4;
      let stepHpLoss = poisonStepDmg;
      let nextY = cur.usedY;
      let nextB = cur.usedB;
      let nextR = cur.usedR;

      if (r.kind === 'monster') {
        const est = estimateSafeCombatLoss(runtime, r.monster);
        if (!est.canDefeat) continue;
        // 擊敗怪物停在原位不走步，但之後若要穿越該格仍需多走 1 步；中毒怪增加額外風險懲罰
        const poisonRisk =
          r.monster.traits.includes('poison') && poisonLevel < 3
            ? runtime.currentFloor <= 6
              ? 160
              : 75
            : 0;
        stepHpLoss += est.safeLoss;
        stepCost += est.safeLoss + poisonRisk - Math.min(est.safeLoss * 0.15, r.monster.gold * 0.4);
      } else if (r.kind === 'door') {
        if (r.doorColor === 'yellow') {
          if (nextY + 1 > kY) continue;
          nextY++;
          stepCost += 28;
        } else if (r.doorColor === 'blue') {
          if (nextB + 1 > kB) continue;
          nextB++;
          stepCost += 65;
        } else {
          if (nextR + 1 > kR) continue;
          nextR++;
          stepCost += 140;
        }
      }

      const totalHpLoss = cur.hpLoss + stepHpLoss;
      if (totalHpLoss >= maxHpBudget) continue;

      const nextCost = cur.cost + Math.max(0.5, stepCost);
      const existing = nodes.get(nk);
      if (!existing || nextCost < existing.cost) {
        const nextNode: DijkstraNode = {
          pos: { x: nx, y: ny },
          cost: nextCost,
          hpLoss: totalHpLoss,
          steps: cur.steps + 1,
          usedY: nextY,
          usedB: nextB,
          usedR: nextR,
          firstStep: cur.firstStep ?? { x: nx, y: ny },
        };
        nodes.set(nk, nextNode);
        open.push(nextNode);
      }
    }
  }

  return { nodes };
}

function itemStrategicValue(
  item: ItemDef,
  runtime: GameRuntimeState,
  floorNum: number,
): number {
  const eff = item.effect;
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  if (eff.curePoison && poisonLevel > 0) return 3500;
  if (item.category === 'equipment') {
    const stat = (eff.atk ?? 0) + (eff.def ?? 0);
    return 1800 + stat * 25;
  }
  if (item.category === 'special' || Boolean(eff.unlockTool)) return 2200;
  if (item.category === 'gem') {
    const stat = (eff.atk ?? 0) + (eff.def ?? 0);
    const crit = eff.critDamage ?? 0;
    // 越早期攻防寶石越珍貴（滾雪球效應）
    const floorScale = Math.max(18, 95 - floorNum * 1.1);
    return stat * floorScale + crit * 45;
  }
  if (item.category === 'potion') {
    return (eff.hp ?? 0) * 1.05;
  }
  if (item.category === 'key') {
    const color = eff.keyColor as KeyColor | undefined;
    if (color === 'red') return 220;
    if (color === 'blue') return runtime.hero.keys.blue <= 1 ? 190 : 110;
    return runtime.hero.keys.yellow <= 2 ? 150 : 75;
  }
  return 40;
}

function shouldShopNow(runtime: GameRuntimeState, project: TowerProjectData): boolean {
  const shop = project.config.shop;
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  if (poisonLevel > 0 && runtime.hero.gold >= (shop.antidoteCost ?? 30)) {
    return true;
  }
  return runtime.hero.gold >= getShopCost(shop, runtime.shopPurchases);
}

function findBestShopAction(runtime: GameRuntimeState, project: TowerProjectData): AiAction {
  const shop = project.config.shop;
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const cureCost = shop.antidoteCost ?? 30;
  if (poisonLevel > 0 && runtime.hero.gold >= cureCost) {
    return { kind: 'shop_cure', reason: '於商店解除中毒狀態' };
  }

  const cost = getShopCost(shop, runtime.shopPurchases);
  if (runtime.hero.gold < cost) {
    return { kind: 'shop_close', reason: '完成商店強化，繼續推層' };
  }

  const maxVisited = Math.max(1, ...runtime.visitedFloors);
  const lowHpThreshold = Math.max(700, maxVisited * 70);
  if (runtime.hero.hp < lowHpThreshold && shop.hpGain >= 400) {
    return { kind: 'shop_buy', stat: 'hp', reason: `商店補強生命（+${shop.hpGain} HP）` };
  }
  // 經典魔塔黃金比例：防禦略高或齊平於攻擊可大幅壓低小怪損血
  if (runtime.hero.atk <= runtime.hero.def + 2) {
    return { kind: 'shop_buy', stat: 'atk', reason: `商店提升攻擊（+${shop.atkGain} ATK）` };
  }
  return { kind: 'shop_buy', stat: 'def', reason: `商店提升防禦（+${shop.defGain} DEF）` };
}

function findNearestVisitedShopFloor(
  runtime: GameRuntimeState,
  excludeFloor?: number,
): number | null {
  const visited = [...runtime.visitedFloors]
    .filter((vf) => vf >= 1 && vf <= 50 && vf !== excludeFloor)
    .sort((a, b) => b - a);
  for (const vf of visited) {
    const g = runtime.floorGrids[vf];
    if (g?.some((row) => row.includes('npc_shop'))) {
      return vf;
    }
  }
  return null;
}

/** 評估已造訪樓層殘留的高價值資源（僅在該層確實存在免戰／低損好處時才回頭） */
function evaluateVisitedFloorSweepValue(
  floorNum: number,
  runtime: GameRuntimeState,
  project: TowerProjectData,
): number {
  const grid = runtime.floorGrids[floorNum];
  if (!grid) return 0;

  let score = 0;
  let zeroLossMonsters = 0;
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      const r = resolveCell(grid[y][x], project);
      if (r.kind === 'item') {
        if (r.item.category === 'equipment') score += 1600;
        else if (r.item.category === 'special' || Boolean(r.item.effect.unlockTool)) score += 1500;
        else if (r.item.category === 'gem') score += 140;
        else if (r.item.category === 'potion') score += 90;
        else if (r.item.effect.curePoison && (runtime.hero.statuses?.poisonLevel ?? 0) > 0) score += 2000;
      } else if (r.kind === 'npc' && !runtime.flags?.[r.npc.flagToSet] && r.npc.disappearAfterTalk !== false) {
        score += 2500;
      } else if (r.kind === 'monster') {
        const c = estimateSafeCombatLoss(runtime, r.monster);
        if (c.canDefeat && c.baseLoss === 0) {
          zeroLossMonsters++;
          score += 25 + r.monster.gold;
        }
      }
    }
  }
  if (zeroLossMonsters >= 4) score += 120;
  return score;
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

/**
 * 若勇者正好踩在某種樓梯上而想重新觸發它，先向相鄰安全空地邁出一步，下一拍再踩回即可。
 */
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

/**
 * 精準魔塔戰術 AI 決策引擎（基於單層最小損血 Dijkstra + 跨層傳送回溯 + 商店與解毒優化）：
 * 1. 中毒急停解毒：優先取解毒劑或傳送至已開啟之商店解毒，杜絕毒步耗死。
 * 2. 零損/免戰全收：立即拾取所有 0 損血可達之道具、營救 25/F 賢者與清零傷怪。
 * 3. 高性價比 Dijkstra 尋路：精準計算通往劍盾、圖鑑、傳送、寶石、藥水與上樓梯的最低損血路線，避開前期高損死路怪。
 * 4. 商店滾雪球與回溯清層：累積金幣後自動傳送至 *6F 商店強化，戰力飛躍後回溯收割低層遺留資源。
 * 5. 51/F 與 -1/F 終局攻略：先救 25/F NPC → 攻略 51/F 雙小 BOSS 開鐵門 → 擊敗終焉魔王 → 返回 0/F 進入 -1/F 決戰真.BOSS！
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
          ? 'AI 已達成真結局（擊敗 -1/F 真.BOSS）！'
          : 'AI 已達成普通結局（擊敗 51/F 終焉魔王）！',
    };
  }
  if (runtime.status === 'gameover') {
    return { kind: 'done', reason: 'AI 挑戰失敗（勇者生命歸零）' };
  }

  if (uiState.hasActiveBattle) {
    return { kind: 'wait', reason: '回合戰鬥進行中…' };
  }

  if (uiState.hasPendingHiddenConfirm) {
    return { kind: 'confirm_hidden', reason: '確認進入 -1/F 決戰真.BOSS' };
  }

  if (uiState.isShopOpen) {
    return findBestShopAction(runtime, project);
  }

  const fNum = runtime.currentFloor;
  const grid = runtime.floorGrids[fNum];
  if (!grid) {
    return { kind: 'done', reason: '找不到目前樓層資料' };
  }

  if (memory.pendingBacktrackFloor === fNum) {
    memory.pendingBacktrackFloor = null;
  }

  const sig = heroProgressSignature(runtime);
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const canTeleportHere =
    Boolean(runtime.hero.tools?.teleporter) && fNum >= 0 && fNum <= 50;
  const maxFloor = project.floors.reduce((m, f) => Math.max(m, f.floorNumber), 51);
  const dij = runFloorDijkstra(grid, runtime.hero.pos, runtime, project);

  // 分類收集本層所有 Dijkstra 可達目標
  let bestNpc: DijkstraNode | null = null;
  let bestShop: DijkstraNode | null = null;
  let stairUpNode: DijkstraNode | null = null;
  let stairDownNode: DijkstraNode | null = null;
  let bestAntidote: DijkstraNode | null = null;

  const reachableItems: { node: DijkstraNode; item: ItemDef; value: number }[] = [];
  const reachableMonsters: {
    node: DijkstraNode;
    monster: MonsterDef;
    est: { canDefeat: boolean; baseLoss: number; safeLoss: number };
  }[] = [];

  for (const [, node] of dij.nodes) {
    if (!node.firstStep) continue;
    const cell = grid[node.pos.y][node.pos.x];
    const r = resolveCell(cell, project);

    if (r.kind === 'npc' && !runtime.flags?.[r.npc.flagToSet] && r.npc.disappearAfterTalk !== false) {
      if (!bestNpc || node.cost < bestNpc.cost) bestNpc = node;
    } else if (r.kind === 'npc_shop') {
      if (!bestShop || node.cost < bestShop.cost) bestShop = node;
    } else if (r.kind === 'stairs_up') {
      if (!stairUpNode || node.cost < stairUpNode.cost) stairUpNode = node;
    } else if (r.kind === 'stairs_down') {
      if (!stairDownNode || node.cost < stairDownNode.cost) stairDownNode = node;
    } else if (r.kind === 'item') {
      if (r.item.effect.curePoison && (!bestAntidote || node.cost < bestAntidote.cost)) {
        bestAntidote = node;
      }
      reachableItems.push({
        node,
        item: r.item,
        value: itemStrategicValue(r.item, runtime, fNum),
      });
    } else if (r.kind === 'monster') {
      const est = estimateSafeCombatLoss(runtime, r.monster);
      if (est.canDefeat) {
        reachableMonsters.push({ node, monster: r.monster, est });
      }
    }
  }

  // ===== 規則 0：中毒緊急處理（絕不帶毒長時間趕路） =====
  if (poisonLevel > 0) {
    // 優先撿取本層低代價解毒劑
    if (bestAntidote && bestAntidote.hpLoss < runtime.hero.hp * 0.45) {
      return moveFromNode(runtime.hero.pos, bestAntidote, `${fNum}/F · 急取解毒藥水`);
    }
    const cureCost = project.config.shop.antidoteCost ?? 30;
    if (runtime.hero.gold >= cureCost) {
      if (bestShop && bestShop.hpLoss < runtime.hero.hp * 0.5) {
        return moveFromNode(runtime.hero.pos, bestShop, `${fNum}/F · 前往商店解毒`);
      }
      if (canTeleportHere) {
        const shopF = findNearestVisitedShopFloor(runtime, fNum);
        if (shopF !== null) {
          return { kind: 'teleport', floorNumber: shopF, reason: `中毒急救：傳送至 ${shopF}/F 商店解毒` };
        }
      }
    }
  }

  // ===== 規則 1：-1/F 隱藏層直接決戰真.BOSS =====
  if (fNum < 0) {
    const boss = reachableMonsters
      .filter((m) => m.node.hpLoss < runtime.hero.hp)
      .sort((a, b) => a.node.cost - b.node.cost)[0];
    if (boss) {
      return moveFromNode(runtime.hero.pos, boss.node, `-1/F · 決戰【${boss.monster.name}】`);
    }
    return { kind: 'done', reason: '-1/F 戰力不足以擊敗真.BOSS，AI 停止' };
  }

  // ===== 規則 2：51/F 魔王層攻略 =====
  if (fNum >= 51) {
    // 若已擊敗 51/F 魔王並開啟隱藏層 -> 立刻下樓前往 0/F 挑戰 -1/F
    if (runtime.flags?.defeated_boss_51) {
      if (stairDownNode) {
        return moveFromNode(runtime.hero.pos, stairDownNode, '51/F · 已擊敗魔王，下樓前往隱藏層');
      }
      const stepOff = findStepOffTile(grid, runtime.hero.pos, project);
      if (stepOff) {
        return {
          kind: 'move',
          dx: stepOff.x - runtime.hero.pos.x,
          dy: stepOff.y - runtime.hero.pos.y,
          reason: '51/F · 調整站位準備下樓',
        };
      }
    }

    const targets51 = reachableMonsters
      .filter((m) => m.est.safeLoss < runtime.hero.hp * 0.92)
      .sort((a, b) => {
        const aBoss = a.monster.id === project.config.bossMonsterId ? 1 : 0;
        const bBoss = b.monster.id === project.config.bossMonsterId ? 1 : 0;
        return aBoss - bBoss || a.node.cost - b.node.cost;
      });
    if (targets51.length > 0) {
      return moveFromNode(
        runtime.hero.pos,
        targets51[0].node,
        `51/F · 挑戰【${targets51[0].monster.name}】`,
      );
    }

    // 戰力尚不足 -> 返回 50/F 繼續整備
    if (stairDownNode) {
      return moveFromNode(runtime.hero.pos, stairDownNode, '51/F · 戰力尚不足，退回 50/F 補強');
    }
    const stepOff = findStepOffTile(grid, runtime.hero.pos, project);
    if (stepOff) {
      return {
        kind: 'move',
        dx: stepOff.x - runtime.hero.pos.x,
        dy: stepOff.y - runtime.hero.pos.y,
        reason: '51/F · 調整站位返回 50/F',
      };
    }
  }

  // ===== 規則 3：已擊敗 51/F 魔王且已救 25/F NPC -> 準備進 -1/F 隱藏層 =====
  if (runtime.flags?.saved_npc_25 && runtime.flags?.defeated_boss_51) {
    const trueBossId = project.config.trueBossMonsterId;
    const trueBoss = trueBossId ? project.monsters[trueBossId] : undefined;
    const tbEst = trueBoss
      ? estimateSafeCombatLoss(runtime, trueBoss)
      : { canDefeat: true, baseLoss: 0, safeLoss: 0 };
    const readyForTrueBoss = tbEst.canDefeat && tbEst.safeLoss < runtime.hero.hp * 0.9;

    if (fNum === 0 && stairDownNode) {
      if (readyForTrueBoss) {
        return moveFromNode(runtime.hero.pos, stairDownNode, '0/F · 戰力就緒，前往 -1/F 決戰真.BOSS');
      }
      if (canTeleportHere && shouldShopNow(runtime, project)) {
        const shopF = findNearestVisitedShopFloor(runtime, 0);
        if (shopF !== null) {
          return { kind: 'teleport', floorNumber: shopF, reason: `決戰前傳送至 ${shopF}/F 商店強化` };
        }
      }
      if (canTeleportHere) {
        let bestF: number | null = null;
        let bestSc = 60;
        for (const vf of runtime.visitedFloors) {
          if (vf < 1 || vf > 50 || memory.exhaustedFloorSig[vf] === sig) continue;
          const sc = evaluateVisitedFloorSweepValue(vf, runtime, project);
          if (sc > bestSc) {
            bestSc = sc;
            bestF = vf;
          }
        }
        if (bestF !== null) {
          memory.pendingBacktrackFloor = bestF;
          return { kind: 'teleport', floorNumber: bestF, reason: `決戰前傳送至 ${bestF}/F 搜刮剩餘資源` };
        }
      }
      if (tbEst.canDefeat && tbEst.baseLoss < runtime.hero.hp) {
        return moveFromNode(runtime.hero.pos, stairDownNode, '0/F · 前往 -1/F 決戰真.BOSS');
      }
      return { kind: 'done', reason: '已擊敗 51/F 魔王；目前面板尚不足以擊敗 -1/F 真.BOSS，AI 停止' };
    } else if (fNum > 0 && readyForTrueBoss) {
      if (canTeleportHere && runtime.visitedFloors.includes(0)) {
        return { kind: 'teleport', floorNumber: 0, reason: '戰力已就緒，傳送返回 0/F 進入隱藏層' };
      }
      if (stairDownNode) {
        return moveFromNode(runtime.hero.pos, stairDownNode, `${fNum}/F · 返回 0/F 進入隱藏層`);
      }
    }
  }

  // ===== 規則 4：0/F 開局立刻上 1/F =====
  if (fNum === 0 && stairUpNode) {
    return moveFromNode(runtime.hero.pos, stairUpNode, '0/F · 前往 1/F 開始攻略');
  }

  // ===== 規則 5：立即營救本層劇情 NPC（25/F 賢者） =====
  if (bestNpc && bestNpc.hpLoss < runtime.hero.hp * 0.5) {
    return moveFromNode(runtime.hero.pos, bestNpc, `${fNum}/F · 營救 25/F NPC（解鎖真結局）`);
  }

  // ===== 規則 6：優先拾取本層「0 損血（完全免戰）」道具 =====
  const freeItems = reachableItems
    .filter((it) => it.node.hpLoss === 0 && it.node.usedY === 0 && it.node.usedB === 0 && it.node.usedR === 0)
    .sort((a, b) => b.value - a.value || a.node.steps - b.node.steps);
  if (freeItems.length > 0) {
    return moveFromNode(
      runtime.hero.pos,
      freeItems[0].node,
      `${fNum}/F · 免戰拾取【${freeItems[0].item.name}】`,
    );
  }

  // ===== 規則 7：本層免費可達商店且買得起時，立刻購物強化 =====
  if (bestShop && bestShop.hpLoss === 0 && bestShop.usedY === 0 && bestShop.usedB === 0 && shouldShopNow(runtime, project)) {
    return moveFromNode(runtime.hero.pos, bestShop, `${fNum}/F · 進入商店強化面板`);
  }

  // ===== 規則 8：清掃本層「完全無傷（0 損血）」的怪物賺金幣 =====
  const zeroLossMonsters = reachableMonsters
    .filter((m) => m.node.hpLoss === 0 && m.node.usedY === 0 && m.node.usedB === 0 && m.node.usedR === 0)
    .sort((a, b) => a.node.steps - b.node.steps || b.monster.gold - a.monster.gold);
  if (zeroLossMonsters.length > 0) {
    return moveFromNode(
      runtime.hero.pos,
      zeroLossMonsters[0].node,
      `${fNum}/F · 無傷擊破【${zeroLossMonsters[0].monster.name}】`,
    );
  }

  // ===== 規則 9：高性價比 Dijkstra 目標（裝備、關鍵道具、商店、淨賺血瓶、高值寶石） =====
  const scoredGoals: { score: number; node: DijkstraNode; reason: string }[] = [];

  for (const it of reachableItems) {
    const { node, item, value } = it;
    // 藥水：只要淨回血為正即值得拿取，前期嚴格保血
    if (item.category === 'potion') {
      const hpGain = item.effect.hp ?? 0;
      const netGain = hpGain - node.hpLoss - node.usedY * 18 - node.usedB * 45;
      if (netGain > 15 && node.hpLoss < runtime.hero.hp * 0.85) {
        scoredGoals.push({
          score: 360 + netGain * 1.6 - node.steps * 4,
          node,
          reason: `${fNum}/F · 取得【${item.name}】（淨補 +${Math.round(hpGain - node.hpLoss)} HP）`,
        });
      }
      continue;
    }

    // 武器/防具/關鍵道具（五劍五盾、圖鑑、傳送）：極高優先度，只要不致命就果斷拿下！
    if (item.category === 'equipment' || item.category === 'special' || Boolean(item.effect.unlockTool)) {
      if (node.hpLoss < runtime.hero.hp * 0.94) {
        scoredGoals.push({
          score: value + 1200 - node.hpLoss * 0.8 - node.steps * 4,
          node,
          reason: `${fNum}/F · 攻略取得【${item.name}】`,
        });
      }
      continue;
    }

    // 寶石與鑰匙：依當前樓層與血量精算性價比
    const maxGemHpBudget =
      fNum <= 5
        ? Math.min(runtime.hero.hp * 0.34, value * 1.05)
        : Math.min(runtime.hero.hp * 0.4, value * 1.2);
    if (node.hpLoss <= maxGemHpBudget) {
      const netScore = value - node.hpLoss * 1.25 - node.usedY * 32 - node.usedB * 70 - node.steps * 5;
      if (netScore > 10) {
        scoredGoals.push({
          score: netScore,
          node,
          reason: `${fNum}/F · 取得【${item.name}】`,
        });
      }
    }
  }

  // 若商店被門/守衛封鎖，但開通商店後可立即消費，納入高優先目標
  if (bestShop && shouldShopNow(runtime, project) && bestShop.hpLoss < runtime.hero.hp * 0.78) {
    scoredGoals.push({
      score: 1050 - bestShop.hpLoss * 1.0 - bestShop.steps * 4,
      node: bestShop,
      reason: `${fNum}/F · 解鎖並進入商店強化`,
    });
  }

  if (scoredGoals.length > 0) {
    scoredGoals.sort((a, b) => b.score - a.score);
    return moveFromNode(runtime.hero.pos, scoredGoals[0].node, scoredGoals[0].reason);
  }

  // ===== 規則 10：本層高性價比目標已完畢 -> 標記本層已消化 =====
  memory.exhaustedFloorSig[fNum] = sig;

  // 若已取得傳送且金幣足以連續購物（至少買 3 次，或即將進 51/F，或低血量），傳送去商店投資！
  if (canTeleportHere && shouldShopNow(runtime, project)) {
    const shopCost = getShopCost(project.config.shop, runtime.shopPurchases);
    const shouldTeleportShop =
      fNum === 50 ||
      runtime.hero.gold >= shopCost * 3 + (project.config.shop.costStep ?? 10) * 3 ||
      runtime.hero.hp < 500;
    if (shouldTeleportShop) {
      const shopF = findNearestVisitedShopFloor(runtime, fNum);
      if (shopF !== null) {
        return {
          kind: 'teleport',
          floorNumber: shopF,
          reason: `累積金幣充裕，傳送至 ${shopF}/F 商店強化面板`,
        };
      }
    }
  }

  // 若已打倒 51/F 魔王且還在 1/F~50/F 農資源，農完本層立刻繼續挑下一個資源層或返回 0/F 決戰！
  if (runtime.flags?.saved_npc_25 && runtime.flags?.defeated_boss_51 && canTeleportHere) {
    let bestF: number | null = null;
    let bestSc = 60;
    for (const vf of runtime.visitedFloors) {
      if (vf < 1 || vf > 50 || vf === fNum || memory.exhaustedFloorSig[vf] === sig) continue;
      const sc = evaluateVisitedFloorSweepValue(vf, runtime, project);
      if (sc > bestSc) {
        bestSc = sc;
        bestF = vf;
      }
    }
    if (bestF !== null) {
      return { kind: 'teleport', floorNumber: bestF, reason: `傳送至 ${bestF}/F 補強戰力後決戰真.BOSS` };
    }
    if (runtime.visitedFloors.includes(0)) {
      return { kind: 'teleport', floorNumber: 0, reason: '整備完成，傳送返回 0/F 挑戰真.BOSS' };
    }
  }

  // 若剛逛完低層商店或掃完低層資源，且擁有傳送卷軸 -> 直接傳送回最高已探索樓層（0~50），省去重複爬梯！
  const highestNormalVisited = runtime.visitedFloors
    .filter((vf) => vf >= 1 && vf <= 50)
    .reduce((m, vf) => Math.max(m, vf), 0);
  if (canTeleportHere && highestNormalVisited > fNum + 1) {
    return {
      kind: 'teleport',
      floorNumber: highestNormalVisited,
      reason: `傳送返回最高進度 ${highestNormalVisited}/F 繼續推層`,
    };
  }

  // 若先前跳過了重大裝備/關鍵道具/25F NPC，現在面板已提升則傳送回去補拿！
  if (canTeleportHere) {
    let bestSweepFloor: number | null = null;
    let bestSweepScore = 900;
    for (const vf of runtime.visitedFloors) {
      if (vf < 1 || vf > 50 || vf === fNum) continue;
      if (memory.exhaustedFloorSig[vf] === sig) continue;
      const sc = evaluateVisitedFloorSweepValue(vf, runtime, project);
      if (sc > bestSweepScore) {
        bestSweepScore = sc;
        bestSweepFloor = vf;
      }
    }
    if (bestSweepFloor !== null) {
      memory.pendingBacktrackFloor = bestSweepFloor;
      return {
        kind: 'teleport',
        floorNumber: bestSweepFloor,
        reason: `面板提升，傳送回 ${bestSweepFloor}/F 領取重大裝備與資源`,
      };
    }
  }

  // ===== 規則 11：沿最小損血 Dijkstra 路線前往上樓梯推層 =====
  if (stairUpNode && fNum < maxFloor) {
    const nextFloor = fNum + 1;
    // 準備進 51/F 前，確認已救 25/F NPC（若未救先回 25/F！）
    if (nextFloor === 51 && !runtime.flags?.saved_npc_25 && canTeleportHere && runtime.visitedFloors.includes(25)) {
      return { kind: 'teleport', floorNumber: 25, reason: '進魔王層前先傳送至 25/F 營救 NPC' };
    }
    return moveFromNode(
      runtime.hero.pos,
      stairUpNode,
      `${fNum}/F · 沿最省血路線前往 ${nextFloor}/F`,
    );
  }

  // ===== 規則 12：上樓梯暫不可達（缺鑰匙或守衛過強）-> 傳送/退回已訪樓層補強 =====
  if (canTeleportHere) {
    let bestHelpFloor: number | null = null;
    let bestHelpScore = 40;
    for (const vf of runtime.visitedFloors) {
      if (vf < 1 || vf > 50 || vf === fNum) continue;
      if (memory.exhaustedFloorSig[vf] === sig) continue;
      const sc = evaluateVisitedFloorSweepValue(vf, runtime, project);
      if (sc > bestHelpScore) {
        bestHelpScore = sc;
        bestHelpFloor = vf;
      }
    }
    if (bestHelpFloor !== null) {
      return {
        kind: 'teleport',
        floorNumber: bestHelpFloor,
        reason: `傳送回 ${bestHelpFloor}/F 搜集資源突破瓶頸`,
      };
    }
  }

  // 最後手段：打本層最便宜的可勝怪物賺金幣／破局，或退回上一層
  const cheapestMonster = [...reachableMonsters]
    .filter((m) => m.node.hpLoss < runtime.hero.hp * 0.85)
    .sort((a, b) => a.node.cost - b.node.cost)[0];
  if (cheapestMonster) {
    return moveFromNode(
      runtime.hero.pos,
      cheapestMonster.node,
      `${fNum}/F · 突破守衛【${cheapestMonster.monster.name}】`,
    );
  }

  const downSig = `${fNum}|${sig}`;
  if (stairDownNode && fNum > 1 && !memory.steppedDownSig[downSig]) {
    memory.steppedDownSig[downSig] = true;
    return moveFromNode(runtime.hero.pos, stairDownNode, `${fNum}/F · 退回 ${fNum - 1}/F 尋求突破`);
  }

  return { kind: 'done', reason: `目前於 ${fNum}/F 無可行安全路線，AI 已停止` };
}
