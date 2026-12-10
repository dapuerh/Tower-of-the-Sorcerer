import type {
  CellId,
  GameRuntimeState,
  GateCondition,
  GridPos,
  IronGateDef,
  TowerProjectData,
} from '../types/schema';

export function getVariableValue(runtime: GameRuntimeState, variable: string): number {
  if (runtime.variables && typeof runtime.variables[variable] === 'number') {
    return runtime.variables[variable];
  }
  switch (variable) {
    case 'hp':
      return runtime.hero.hp;
    case 'atk':
      return runtime.hero.atk;
    case 'def':
      return runtime.hero.def;
    case 'critRate':
      return runtime.hero.critRate ?? 5;
    case 'critDamage':
      return runtime.hero.critDamage ?? 150;
    case 'gold':
      return runtime.hero.gold;
    case 'exp':
      return runtime.hero.exp;
    case 'defeatedCount':
      return runtime.defeatedCount;
    case 'yellowKeys':
      return runtime.hero.keys.yellow;
    case 'blueKeys':
      return runtime.hero.keys.blue;
    case 'redKeys':
      return runtime.hero.keys.red;
    default:
      return 0;
  }
}

export function evaluateGateCondition(
  condition: GateCondition,
  runtime: GameRuntimeState,
  project: TowerProjectData,
): boolean {
  switch (condition.kind) {
    case 'flag_equals':
      return Boolean(runtime.flags?.[condition.flag]) === condition.value;

    case 'var_gte':
      return getVariableValue(runtime, condition.variable) >= condition.minValue;

    case 'defeat_monsters': {
      const targetFloor = condition.floorNumber ?? runtime.currentFloor;
      const grid =
        runtime.floorGrids[targetFloor] ??
        project.floors.find((f) => f.floorNumber === targetFloor)?.grid;
      if (!grid) return false;
      const aliveTargets = new Set<string>();
      for (const row of grid) {
        for (const cell of row) {
          if (cell.startsWith('monster:')) {
            const mId = cell.slice(8);
            if (condition.monsterIds.includes(mId)) {
              aliveTargets.add(mId);
            }
          }
        }
      }
      return aliveTargets.size === 0;
    }

    case 'all':
      return condition.conditions.every((sub) => evaluateGateCondition(sub, runtime, project));
  }
}

export function resolveGateDef(
  cellId: CellId,
  project: Pick<TowerProjectData, 'gates'>,
): IronGateDef | null {
  if (cellId === 'gate_iron') {
    return (
      project.gates?.gate_iron ?? {
        id: 'gate_iron',
        name: '鐵門閘',
        spriteKey: 'gate_iron',
        description: '滿足條件或變量門檻後自動開啟',
        condition: { kind: 'var_gte', variable: 'defeatedCount', minValue: 5 },
      }
    );
  }
  if (cellId.startsWith('gate:')) {
    const id = cellId.slice(5);
    return project.gates?.[id] ?? null;
  }
  return null;
}

export interface OpenedGateEvent {
  floor: number;
  pos: GridPos;
  gate: IronGateDef;
}

export interface RevealedStairEvent {
  floor: number;
  pos: GridPos;
}

/**
 * 掃描所有樓層的 [鐵門閘] 與 [條件隱藏樓梯]：
 * - 若鐵門閘條件或變量門檻已達成，自動將該格開啟為地板。
 * - 若樓層定義了 hiddenDownStairCondition，未達條件時保持隱藏（floor），達成條件後自動顯現 stairs_down！
 */
export function applyAutoOpenIronGates(
  runtime: GameRuntimeState,
  project: TowerProjectData,
): { runtime: GameRuntimeState; opened: OpenedGateEvent[]; revealedStairs: RevealedStairEvent[] } {
  const opened: OpenedGateEvent[] = [];
  const revealedStairs: RevealedStairEvent[] = [];
  let nextFloorGrids: Record<number, CellId[][]> | null = null;
  let mutatedAnyGrid = false;
  const openedGateIds = new Set(runtime.openedGates ?? []);

  // Scan every floor present in runtime.floorGrids (as well as 0F, currentFloor, and floors with hidden stairs)
  const floorNums = new Set<number>([
    ...Object.keys(runtime.floorGrids).map(Number),
    runtime.currentFloor,
    project.config.startFloor,
    ...project.floors
      .filter((f) => Boolean(f.hiddenDownStairCondition && f.downStairPos))
      .map((f) => f.floorNumber),
  ]);

  for (const fNum of floorNums) {
    const floorDef = project.floors.find((f) => f.floorNumber === fNum);
    const baseGrid = (nextFloorGrids ?? runtime.floorGrids)[fNum] ?? floorDef?.grid;
    if (!baseGrid) continue;

    let clonedFloor: CellId[][] | null = null;
    for (let y = 0; y < baseGrid.length; y++) {
      for (let x = 0; x < baseGrid[y].length; x++) {
        const cellId = baseGrid[y][x];
        if (cellId !== 'gate_iron' && !cellId.startsWith('gate:')) continue;
        const gateDef = resolveGateDef(cellId, project);
        if (!gateDef) continue;

        if (evaluateGateCondition(gateDef.condition, runtime, project)) {
          if (!clonedFloor) {
            clonedFloor = baseGrid.map((r) => [...r]);
          }
          clonedFloor[y][x] = 'floor';
          openedGateIds.add(gateDef.id);
          opened.push({ floor: fNum, pos: { x, y }, gate: gateDef });
        }
      }
    }

    // Check conditional hidden down stair (e.g. 0F -> -1F secret dungeon stairs)
    if (floorDef?.hiddenDownStairCondition && floorDef.downStairPos) {
      const { x, y } = floorDef.downStairPos;
      if (y >= 0 && y < baseGrid.length && x >= 0 && x < baseGrid[y].length) {
        const shouldReveal = evaluateGateCondition(
          floorDef.hiddenDownStairCondition,
          runtime,
          project,
        );
        const currentCell = (clonedFloor ?? baseGrid)[y][x];
        if (shouldReveal && currentCell !== 'stairs_down') {
          if (!clonedFloor) {
            clonedFloor = baseGrid.map((r) => [...r]);
          }
          clonedFloor[y][x] = 'stairs_down';
          revealedStairs.push({ floor: fNum, pos: { x, y } });
        } else if (!shouldReveal && currentCell === 'stairs_down') {
          if (!clonedFloor) {
            clonedFloor = baseGrid.map((r) => [...r]);
          }
          clonedFloor[y][x] = 'floor';
        }
      }
    }

    if (clonedFloor) {
      if (!nextFloorGrids) {
        nextFloorGrids = { ...runtime.floorGrids };
      }
      nextFloorGrids[fNum] = clonedFloor;
      mutatedAnyGrid = true;
    }
  }

  if (!mutatedAnyGrid && opened.length === 0 && revealedStairs.length === 0) {
    return { runtime, opened, revealedStairs };
  }

  return {
    runtime: {
      ...runtime,
      floorGrids: nextFloorGrids ?? runtime.floorGrids,
      openedGates: Array.from(openedGateIds),
    },
    opened,
    revealedStairs,
  };
}
