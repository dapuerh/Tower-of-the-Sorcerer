import type {
  CellId,
  FloorStairPositions,
  GameDifficulty,
  GridPos,
  MonsterDef,
  TowerProjectData,
} from '../types/schema';
import { isWallCellId } from './tileResolver';

export type DeadEndCombo =
  | 'door_monster_item'
  | 'monster_item'
  | 'door_item'
  | 'door_stair'
  | 'monster_stair';

export type SmallRoomShape = '2x2' | '2x3' | '3x3';

export interface GeneratedFloorMeta {
  corridorClearPass: boolean;
  corridorMonsterCount: number;
  stairInDeadEnd: boolean;
  roomCount: number;
  roomShapes: SmallRoomShape[];
  doorGuardedRooms: number;
  monsterGuardedRooms: number;
  mainCorridorLength: number;
  downStairCount: number;
  upStairCount: number;
  deadEndCount: number;
  deadEndCombos: DeadEndCombo[];
  remaining2x2Walls: number;
  hasLockedShopRoom: boolean;
  shopRoomShape: SmallRoomShape | null;
  shopRoomGuardMonsters: number;
  shopRoomItemCount: number;
  equipmentRoomItemId?: string | null;
  equipmentRoomGuardMonsterId?: string | null;
}

export interface GeneratedTowerResult {
  runSeed: string;
  difficulty: GameDifficulty;
  floorGrids: Record<number, CellId[][]>;
  floorStairs: Record<number, FloorStairPositions>;
  floorMeta: Record<number, GeneratedFloorMeta>;
}

interface SmallRoom {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  shape: SmallRoomShape;
  interiorCells: GridPos[];
  doorway: GridPos | null;
  guardType: 'door_yellow' | 'door_blue' | 'monster' | 'open';
}

interface StairAlcove {
  pos: GridPos;
  exit: GridPos;
  walls: GridPos[];
}

/** Deterministic fast PRNG (Mulberry32) */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng: () => number, min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(rng() * (max - min + 1));
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}

function shuffle<T>(rng: () => number, arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function keyOf(p: GridPos): string {
  return `${p.x},${p.y}`;
}

function manhattan(a: GridPos, b: GridPos): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function cloneGrid(grid: CellId[][]): CellId[][] {
  return grid.map((row) => [...row]);
}

function isOuterBorder(x: number, y: number, w: number, h: number): boolean {
  return x === 0 || x === w - 1 || y === 0 || y === h - 1;
}

function isInsideInterior(x: number, y: number, w: number, h: number): boolean {
  return x >= 1 && x <= w - 2 && y >= 1 && y <= h - 2;
}

const CARDINAL_DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function bfsReachable(
  grid: CellId[][],
  start: GridPos,
  blocked: (cell: CellId) => boolean,
): Set<string> {
  const h = grid.length;
  const w = grid[0]?.length ?? 0;
  const visited = new Set<string>([keyOf(start)]);
  const queue: GridPos[] = [start];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      if (blocked(grid[ny][nx])) continue;
      const k = `${nx},${ny}`;
      if (!visited.has(k)) {
        visited.add(k);
        queue.push({ x: nx, y: ny });
      }
    }
  }
  return visited;
}

function isInBossSanctuary(p: GridPos, w: number): boolean {
  const midX = Math.floor(w / 2);
  return p.y >= 1 && p.y <= 3 && p.x >= midX - 2 && p.x <= midX + 2;
}

/**
 * Checks whether adding `extraProtectedWalls` to `protectedWallSet` would either:
 * 1. Create ANY 2x2 window across the entire w x h grid (including the fixed outer 15x15 border ring)
 *    where all 4 cells are permanently locked as walls, OR
 * 2. Seal off any non-protected interior cell (e.g. an inner corner like (13,1)) so it becomes unreachable
 *    without crossing protected walls.
 */
function wouldForceUnbreakable2x2Wall(
  extraProtectedWalls: GridPos[],
  protectedWallSet: Set<string>,
  w: number,
  h: number,
): boolean {
  const extraSet = new Set(extraProtectedWalls.map(keyOf));
  const isPermWall = (x: number, y: number): boolean => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    if (isOuterBorder(x, y, w, h)) return true;
    const k = `${x},${y}`;
    return protectedWallSet.has(k) || extraSet.has(k);
  };

  for (const p of extraProtectedWalls) {
    for (let dy = -1; dy <= 0; dy++) {
      for (let dx = -1; dx <= 0; dx++) {
        const bx = p.x + dx;
        const by = p.y + dy;
        if (bx < 0 || by < 0 || bx + 1 >= w || by + 1 >= h) continue;
        if (
          isPermWall(bx, by) &&
          isPermWall(bx + 1, by) &&
          isPermWall(bx, by + 1) &&
          isPermWall(bx + 1, by + 1)
        ) {
          return true;
        }
      }
    }
  }

  // Ensure all unprotected interior cells form a single connected component (no sealed-off corners/pockets!)
  let totalOpen = 0;
  let start: GridPos | null = null;
  for (let y = 1; y <= h - 2; y++) {
    for (let x = 1; x <= w - 2; x++) {
      if (!isPermWall(x, y)) {
        totalOpen++;
        if (!start) start = { x, y };
      }
    }
  }
  if (start && totalOpen > 0) {
    const visited = new Set<string>([keyOf(start)]);
    const queue: GridPos[] = [start];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const [dx, dy] of CARDINAL_DIRS) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (!isInsideInterior(nx, ny, w, h) || isPermWall(nx, ny)) continue;
        const nk = `${nx},${ny}`;
        if (!visited.has(nk)) {
          visited.add(nk);
          queue.push({ x: nx, y: ny });
        }
      }
    }
    if (visited.size !== totalOpen) return true;
  }

  return false;
}

/**
 * Selects a valid 3-wall alcove configuration for a stairwell at `stairPos`:
 * - 1 cardinal neighbor becomes the open `exit` (strictly inside 13x13 interior)
 * - The other 3 cardinal neighbors become permanent `walls` (verified not to force an unbreakable 2x2 wall)
 */
function chooseStairAlcove(
  stairPos: GridPos,
  protectedWallSet: Set<string>,
  mustBeOpenSet: Set<string>,
  w: number,
  h: number,
  isBossFloor: boolean,
  rng: () => number,
): StairAlcove | null {
  const dirs = shuffle(rng, [...CARDINAL_DIRS]);

  for (const [edx, edy] of dirs) {
    const exit: GridPos = { x: stairPos.x + edx, y: stairPos.y + edy };
    if (!isInsideInterior(exit.x, exit.y, w, h)) continue;
    if (protectedWallSet.has(keyOf(exit))) continue;
    if (isBossFloor && isInBossSanctuary(exit, w)) continue;

    const walls: GridPos[] = [];
    let valid = true;
    for (const [dx, dy] of CARDINAL_DIRS) {
      if (dx === edx && dy === edy) continue;
      const wp: GridPos = { x: stairPos.x + dx, y: stairPos.y + dy };
      if (mustBeOpenSet.has(keyOf(wp))) {
        valid = false;
        break;
      }
      walls.push(wp);
    }
    if (!valid) continue;

    const interiorWalls = walls.filter((wp) => isInsideInterior(wp.x, wp.y, w, h));
    if (wouldForceUnbreakable2x2Wall(interiorWalls, protectedWallSet, w, h)) continue;

    return { pos: stairPos, exit, walls: interiorWalls };
  }

  return null;
}

/**
 * Carves a clean straight-favoring orthogonal corridor from `from` to `to` while strictly
 * avoiding `blockedSet` (protected stair walls, boss sanctuary walls, and stair tiles themselves).
 */
function carveProtectedCorridor(
  grid: CellId[][],
  from: GridPos,
  to: GridPos,
  blockedSet: Set<string>,
  w: number,
  h: number,
  rng: () => number,
): GridPos[] {
  // First attempt a clean Z-bend corridor if completely free of blockedSet
  const tryZPath = (turnY: number): GridPos[] | null => {
    const pts: GridPos[] = [];
    const seen = new Set<string>();
    const add = (x: number, y: number): boolean => {
      if (!isInsideInterior(x, y, w, h)) return false;
      const k = `${x},${y}`;
      if (blockedSet.has(k)) return false;
      if (!seen.has(k)) {
        seen.add(k);
        pts.push({ x, y });
      }
      return true;
    };

    let { x, y } = from;
    if (!add(x, y)) return null;
    while (y !== turnY) {
      y += y < turnY ? 1 : -1;
      if (!add(x, y)) return null;
    }
    while (x !== to.x) {
      x += x < to.x ? 1 : -1;
      if (!add(x, y)) return null;
    }
    while (y !== to.y) {
      y += y < to.y ? 1 : -1;
      if (!add(x, y)) return null;
    }
    return pts;
  };

  const candidateTurnYs = shuffle(
    rng,
    Array.from({ length: Math.max(1, h - 4) }, (_, i) => i + 2),
  );
  for (const ty of candidateTurnYs.slice(0, 6)) {
    const zPath = tryZPath(ty);
    if (zPath) {
      for (const p of zPath) grid[p.y][p.x] = 'floor';
      return zPath;
    }
  }

  // Fallback: shortest BFS path strictly avoiding blockedSet (guarantees 100% connectivity!)
  const parent = new Map<string, string | null>();
  const startKey = keyOf(from);
  const targetKey = keyOf(to);
  parent.set(startKey, null);
  const queue: GridPos[] = [from];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const ck = keyOf(cur);
    if (ck === targetKey) {
      const path: GridPos[] = [];
      let trace: string | null = ck;
      while (trace) {
        const [tx, ty] = trace.split(',').map(Number);
        path.push({ x: tx, y: ty });
        trace = parent.get(trace) ?? null;
      }
      path.reverse();
      for (const p of path) grid[p.y][p.x] = 'floor';
      return path;
    }

    for (const [dx, dy] of shuffle(rng, [...CARDINAL_DIRS])) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!isInsideInterior(nx, ny, w, h)) continue;
      const nk = `${nx},${ny}`;
      if (parent.has(nk) || blockedSet.has(nk)) continue;
      parent.set(nk, ck);
      queue.push({ x: nx, y: ny });
    }
  }

  grid[from.y][from.x] = 'floor';
  grid[to.y][to.x] = 'floor';
  return [from, to];
}

/**
 * Checks whether a rectangular room interior [rx..rx+rw-1] x [ry..ry+rh-1] can be placed
 * with a clean 1-tile stone wall perimeter:
 * - Never leaves a 1-tile wall strip trapped along the 13x13 ring (rx !== 2, rx+rw !== w-2, ry !== 2, ry+rh !== h-2)
 *   so edge rooms snap cleanly flush into the 13x13 ring against the 15x15 outer stone border!
 * - Interior never overlaps protectedWallSet or forbiddenSet.
 */
function canPlaceRoom(
  grid: CellId[][],
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  w: number,
  h: number,
  protectedWallSet: Set<string>,
  forbiddenSet: Set<string>,
): boolean {
  if (rx < 1 || ry < 1 || rx + rw > w - 1 || ry + rh > h - 1) return false;
  // Snap flush to 13x13 ring (1 or w-1-rw) or stay >=2 tiles inside so no 2x2 wall strip forms along the outer ring
  if (rx === 2 || rx + rw === w - 2 || ry === 2 || ry + rh === h - 2) return false;

  for (let y = ry - 1; y <= ry + rh; y++) {
    for (let x = rx - 1; x <= rx + rw; x++) {
      if (y < 0 || y >= h || x < 0 || x >= w) continue;
      if (grid[y][x] !== 'wall') return false;
      if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) {
        const k = `${x},${y}`;
        if (protectedWallSet.has(k) || forbiddenSet.has(k)) return false;
      }
    }
  }
  return true;
}

/**
 * Picks room dimensions strictly per spec:
 * - 5% chance of 3x3
 * - 95% chance of 2x2 or 2x3 (including 3x2)
 */
function pickSmallRoomDimensions(rng: () => number): { rw: number; rh: number; shape: SmallRoomShape } {
  if (rng() < 0.05) {
    return { rw: 3, rh: 3, shape: '3x3' };
  }
  const r = rng();
  if (r < 0.42) {
    return { rw: 2, rh: 2, shape: '2x2' };
  }
  if (r < 0.71) {
    return { rw: 2, rh: 3, shape: '2x3' };
  }
  return { rw: 3, rh: 2, shape: '2x3' };
}

function findValidRoomPlacement(
  grid: CellId[][],
  rw: number,
  rh: number,
  w: number,
  h: number,
  protectedWallSet: Set<string>,
  forbiddenSet: Set<string>,
  rng: () => number,
): GridPos | null {
  const valid: GridPos[] = [];
  for (let ry = 1; ry <= h - 1 - rh; ry++) {
    for (let rx = 1; rx <= w - 1 - rw; rx++) {
      if (canPlaceRoom(grid, rx, ry, rw, rh, w, h, protectedWallSet, forbiddenSet)) {
        valid.push({ x: rx, y: ry });
      }
    }
  }
  if (valid.length === 0) return null;
  return pick(rng, valid);
}

/**
 * Connects a carved small room to the already-connected network with a SINGLE doorway
 * punched through its enclosing stone wall, strictly respecting `protectedWallSet`!
 */
function connectRoomToCorridor(
  grid: CellId[][],
  room: SmallRoom,
  roomOwner: number[][],
  corridorSet: Set<string>,
  connectedSet: Set<string>,
  protectedWallSet: Set<string>,
  w: number,
  h: number,
  rng: () => number,
): GridPos | null {
  const wallSeeds: { wall: GridPos; inside: GridPos }[] = [];
  const seenWall = new Set<string>();

  for (const cell of room.interiorCells) {
    for (const [dx, dy] of CARDINAL_DIRS) {
      const wx = cell.x + dx;
      const wy = cell.y + dy;
      if (!isInsideInterior(wx, wy, w, h)) continue;
      if (grid[wy][wx] !== 'wall') continue;
      const wk = `${wx},${wy}`;
      if (protectedWallSet.has(wk) || seenWall.has(wk)) continue;
      seenWall.add(wk);
      wallSeeds.push({ wall: { x: wx, y: wy }, inside: cell });
    }
  }

  const shuffledSeeds = shuffle(rng, wallSeeds);

  // Pass 1: Direct 1-tile doorway immediately adjacent to a corridor tile!
  for (const seed of shuffledSeeds) {
    const { x: wx, y: wy } = seed.wall;
    let touchesCorridor = false;
    let touchesOtherRoom = false;
    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = wx + dx;
      const ny = wy + dy;
      if (corridorSet.has(`${nx},${ny}`)) touchesCorridor = true;
      if (roomOwner[ny]?.[nx] !== undefined && roomOwner[ny][nx] >= 0 && roomOwner[ny][nx] !== room.id) {
        touchesOtherRoom = true;
      }
    }
    if (touchesCorridor && !touchesOtherRoom) {
      grid[wy][wx] = 'floor';
      connectedSet.add(`${wx},${wy}`);
      for (const c of room.interiorCells) connectedSet.add(keyOf(c));
      return { x: wx, y: wy };
    }
  }

  // Pass 2: Shortest BFS tunnel through non-protected stone walls to corridorSet or connectedSet
  const runTunnelBfs = (allowConnectedRoomTarget: boolean): GridPos[] | null => {
    const parent = new Map<string, string | null>();
    const queue: GridPos[] = [];

    for (const seed of shuffledSeeds) {
      const { x: wx, y: wy } = seed.wall;
      if (!allowConnectedRoomTarget) {
        let touchesOther = false;
        for (const [dx, dy] of CARDINAL_DIRS) {
          const oid = roomOwner[wy + dy]?.[wx + dx];
          if (oid !== undefined && oid >= 0 && oid !== room.id) {
            touchesOther = true;
            break;
          }
        }
        if (touchesOther) continue;
      }
      const k = `${wx},${wy}`;
      parent.set(k, null);
      queue.push(seed.wall);
    }

    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curKey = keyOf(cur);

      for (const [dx, dy] of CARDINAL_DIRS) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (!isInsideInterior(nx, ny, w, h)) continue;
        const nk = `${nx},${ny}`;

        const reachedTarget = allowConnectedRoomTarget
          ? connectedSet.has(nk)
          : corridorSet.has(nk);

        if (reachedTarget) {
          const tunnel: GridPos[] = [];
          let trace: string | null = curKey;
          while (trace) {
            const [tx, ty] = trace.split(',').map(Number);
            tunnel.push({ x: tx, y: ty });
            trace = parent.get(trace) ?? null;
          }
          tunnel.reverse();
          return tunnel;
        }

        if (grid[ny][nx] !== 'wall' || parent.has(nk) || protectedWallSet.has(nk)) continue;
        if (!allowConnectedRoomTarget) {
          let touchesAnyRoom = false;
          for (const [adx, ady] of CARDINAL_DIRS) {
            const oid = roomOwner[ny + ady]?.[nx + adx];
            if (oid !== undefined && oid >= 0) {
              touchesAnyRoom = true;
              break;
            }
          }
          if (touchesAnyRoom) continue;
        }

        parent.set(nk, curKey);
        queue.push({ x: nx, y: ny });
      }
    }

    return null;
  };

  const tunnel = runTunnelBfs(false) ?? runTunnelBfs(true);
  if (!tunnel || tunnel.length === 0) return null;

  for (let i = 0; i < tunnel.length; i++) {
    const p = tunnel[i];
    grid[p.y][p.x] = 'floor';
    connectedSet.add(keyOf(p));
    if (i > 0) {
      corridorSet.add(keyOf(p));
    }
  }
  for (const c of room.interiorCells) {
    connectedSet.add(keyOf(c));
  }
  return tunnel[0];
}

/**
 * Finds ALL 2x2 solid wall blocks across the ENTIRE w x h grid (0..w-2 x 0..h-2),
 * INCLUDING blocks formed jointly by the fixed 15x15 outer border ring and the 13x13 inner ring!
 */
export function findAll2x2WallBlocks(grid: CellId[][], w: number, h: number): GridPos[] {
  const blocks: GridPos[] = [];
  for (let y = 0; y <= h - 2; y++) {
    for (let x = 0; x <= w - 2; x++) {
      if (
        isWallCellId(grid[y][x]) &&
        isWallCellId(grid[y][x + 1]) &&
        isWallCellId(grid[y + 1][x]) &&
        isWallCellId(grid[y + 1][x + 1])
      ) {
        blocks.push({ x, y });
      }
    }
  }
  return blocks;
}

/**
 * Carves a 1-tile-wide dead-end corridor (length 2..4) into a remaining >=2x2 wall block
 * (only carving interior 13x13 cells; never touches fixed 15x15 outer border or protectedWallSet).
 */
function tryCarveDeadEndInto2x2Wall(
  grid: CellId[][],
  blockTopLeft: GridPos,
  roomOwner: number[][],
  stairSet: Set<string>,
  protectedWallSet: Set<string>,
  w: number,
  h: number,
  isBossFloor: boolean,
  rng: () => number,
): GridPos[] | null {
  const blockInteriorCells: GridPos[] = [
    { x: blockTopLeft.x, y: blockTopLeft.y },
    { x: blockTopLeft.x + 1, y: blockTopLeft.y },
    { x: blockTopLeft.x, y: blockTopLeft.y + 1 },
    { x: blockTopLeft.x + 1, y: blockTopLeft.y + 1 },
  ].filter((p) => isInsideInterior(p.x, p.y, w, h) && !protectedWallSet.has(keyOf(p)));

  if (blockInteriorCells.length === 0) return null;
  const blockSet = new Set(blockInteriorCells.map(keyOf));

  const getOpenNeighbors = (x: number, y: number): GridPos[] => {
    const res: GridPos[] = [];
    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h && grid[ny][nx] !== 'wall') {
        res.push({ x: nx, y: ny });
      }
    }
    return res;
  };

  const searchMinX = Math.max(1, blockTopLeft.x - 2);
  const searchMaxX = Math.min(w - 2, blockTopLeft.x + 3);
  const searchMinY = Math.max(1, blockTopLeft.y - 2);
  const searchMaxY = Math.min(h - 2, blockTopLeft.y + 3);

  const entrances: { pos: GridPos; prefersCorridor: boolean }[] = [];
  for (let y = searchMinY; y <= searchMaxY; y++) {
    for (let x = searchMinX; x <= searchMaxX; x++) {
      if (grid[y][x] !== 'wall') continue;
      if (protectedWallSet.has(`${x},${y}`)) continue;
      if (isBossFloor && isInBossSanctuary({ x, y }, w)) continue;
      const openNbrs = getOpenNeighbors(x, y);
      if (openNbrs.length !== 1) continue;
      const anchor = openNbrs[0];
      if (stairSet.has(keyOf(anchor))) continue;
      entrances.push({
        pos: { x, y },
        prefersCorridor: roomOwner[anchor.y]?.[anchor.x] === -1,
      });
    }
  }

  const sortedEntrances = [
    ...shuffle(
      rng,
      entrances.filter((e) => e.prefersCorridor),
    ),
    ...shuffle(
      rng,
      entrances.filter((e) => !e.prefersCorridor),
    ),
  ];

  const desiredLen = randInt(rng, 3, 4);
  const blockCenter = blockInteriorCells[0];

  for (const ent of sortedEntrances) {
    const chain: GridPos[] = [ent.pos];
    const chainSet = new Set<string>([keyOf(ent.pos)]);

    for (let step = 1; step < desiredLen; step++) {
      const cur = chain[chain.length - 1];
      const nextCandidates: GridPos[] = [];

      for (const [dx, dy] of CARDINAL_DIRS) {
        const nx = cur.x + dx;
        const ny = cur.y + dy;
        if (!isInsideInterior(nx, ny, w, h)) continue;
        if (grid[ny][nx] !== 'wall') continue;
        if (protectedWallSet.has(`${nx},${ny}`)) continue;
        if (isBossFloor && isInBossSanctuary({ x: nx, y: ny }, w)) continue;
        const nk = `${nx},${ny}`;
        if (chainSet.has(nk)) continue;

        if (getOpenNeighbors(nx, ny).length > 0) continue;

        let chainAdj = 0;
        for (const [adx, ady] of CARDINAL_DIRS) {
          if (chainSet.has(`${nx + adx},${ny + ady}`)) chainAdj++;
        }
        if (chainAdj !== 1) continue;

        nextCandidates.push({ x: nx, y: ny });
      }

      if (nextCandidates.length === 0) break;

      const inBlock = nextCandidates.filter((c) => blockSet.has(keyOf(c)));
      let chosen: GridPos;
      if (inBlock.length > 0) {
        chosen = pick(rng, inBlock);
      } else {
        nextCandidates.sort((a, b) => manhattan(a, blockCenter) - manhattan(b, blockCenter));
        chosen = nextCandidates[0];
      }
      chain.push(chosen);
      chainSet.add(keyOf(chosen));
    }

    const consumesBlock = chain.some((c) => blockSet.has(keyOf(c)));
    if (chain.length >= 2 && consumesBlock) {
      for (const p of chain) {
        grid[p.y][p.x] = 'floor';
      }
      return chain;
    }
  }

  return null;
}

/**
 * Fallback dead-end alcove / corridor carver for any residual 2x2 wall block (including 13x13 + 15x15 border blocks).
 * Only carves strictly interior (13x13) non-protected wall cells; never touches outer 15x15 border or protectedWallSet!
 */
function tryCarveStubDeadEndInto2x2Wall(
  grid: CellId[][],
  blockTopLeft: GridPos,
  roomOwner: number[][],
  stairSet: Set<string>,
  protectedWallSet: Set<string>,
  w: number,
  h: number,
  isBossFloor: boolean,
  rng: () => number,
): GridPos[] | null {
  const blockCells = shuffle(rng, [
    { x: blockTopLeft.x, y: blockTopLeft.y },
    { x: blockTopLeft.x + 1, y: blockTopLeft.y },
    { x: blockTopLeft.x, y: blockTopLeft.y + 1 },
    { x: blockTopLeft.x + 1, y: blockTopLeft.y + 1 },
  ]).filter(
    (p) =>
      isInsideInterior(p.x, p.y, w, h) &&
      !protectedWallSet.has(keyOf(p)) &&
      (!isBossFloor || !isInBossSanctuary(p, w)),
  );

  if (blockCells.length === 0) return null;

  const inspectOpenNeighbors = (p: GridPos) => {
    let count = 0;
    let touchesRoom = false;
    let touchesStair = false;
    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = p.x + dx;
      const ny = p.y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h && grid[ny][nx] !== 'wall') {
        count++;
        if (roomOwner[ny]?.[nx] >= 0) touchesRoom = true;
        if (stairSet.has(`${nx},${ny}`)) touchesStair = true;
      }
    }
    return { count, touchesRoom, touchesStair };
  };

  // Pass 1: Clean 1-tile dead-end alcove touching exactly 1 non-stair open cell
  for (const p of blockCells) {
    const info = inspectOpenNeighbors(p);
    if (info.count === 1 && !info.touchesRoom && !info.touchesStair) {
      grid[p.y][p.x] = 'floor';
      return [p];
    }
  }
  for (const p of blockCells) {
    const info = inspectOpenNeighbors(p);
    if (info.count === 1 && !info.touchesStair) {
      grid[p.y][p.x] = 'floor';
      return [p];
    }
  }

  // Pass 2: Shortest BFS tunnel from an interior cell in the 2x2 block to the nearest open non-stair tile
  const parent = new Map<string, string | null>();
  const queue: GridPos[] = [];
  for (const p of blockCells) {
    parent.set(keyOf(p), null);
    queue.push(p);
  }

  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curKey = keyOf(cur);
    for (const [dx, dy] of CARDINAL_DIRS) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (!isInsideInterior(nx, ny, w, h)) continue;
      const nk = `${nx},${ny}`;
      if (grid[ny][nx] !== 'wall' && !stairSet.has(nk)) {
        const path: GridPos[] = [];
        let trace: string | null = curKey;
        while (trace) {
          const [tx, ty] = trace.split(',').map(Number);
          path.push({ x: tx, y: ty });
          trace = parent.get(trace) ?? null;
        }
        for (const step of path) {
          grid[step.y][step.x] = 'floor';
        }
        return path;
      }
      if (
        grid[ny][nx] === 'wall' &&
        !parent.has(nk) &&
        !protectedWallSet.has(nk) &&
        (!isBossFloor || !isInBossSanctuary({ x: nx, y: ny }, w))
      ) {
        parent.set(nk, curKey);
        queue.push({ x: nx, y: ny });
      }
    }
  }

  return null;
}

function isChokeDoorway(grid: CellId[][], x: number, y: number): boolean {
  if (grid[y]?.[x] !== 'floor') return false;
  const upWall = grid[y - 1]?.[x] === 'wall';
  const downWall = grid[y + 1]?.[x] === 'wall';
  const leftWall = grid[y]?.[x - 1] === 'wall';
  const rightWall = grid[y]?.[x + 1] === 'wall';
  const verticalDoor = leftWall && rightWall && !upWall && !downWall;
  const horizontalDoor = upWall && downWall && !leftWall && !rightWall;
  return verticalDoor || horizontalDoor;
}

const TOOL_MILESTONES: Record<number, string[]> = {
  2: ['tool_book'],
  9: ['tool_teleporter'],
};

const EQUIPMENT_MILESTONES: Record<number, string> = {
  // 五種劍：固定放在尾數為 3 的樓層小房間內，由較強怪物駐守
  3: 'sword_iron',
  13: 'sword_steel',
  23: 'sword_knight',
  33: 'sword_sacred',
  43: 'sword_abyss',
  // 五種盾：固定放在尾數為 6 的樓層小房間內（與商人小房間分開），由較強怪物駐守
  6: 'shield_iron',
  16: 'shield_steel',
  26: 'shield_knight',
  36: 'shield_sacred',
  46: 'shield_abyss',
};

const SPECIAL_BOSS_IDS = new Set([
  'demon_lord',
  'true_boss',
  'mini_boss_fire',
  'mini_boss_ice',
]);

function isShopFloorNumber(floorNumber: number): boolean {
  return floorNumber > 0 && floorNumber % 10 === 6;
}

function selectMonstersForFloor(
  allNonBossMonsters: MonsterDef[],
  floorNumber: number,
  maxNormalFloor: number,
  rng: () => number,
): MonsterDef[] {
  if (allNonBossMonsters.length === 0) return [];
  const total = allNonBossMonsters.length;
  const progress = Math.min(1, Math.max(0, (floorNumber - 1) / Math.max(1, maxNormalFloor - 1)));
  const centerIdx = progress * (total - 1);
  const halfWindow = Math.min(3.6, Math.max(1.8, total * 0.07));

  const candidates = allNonBossMonsters.filter((_, idx) => Math.abs(idx - centerIdx) <= halfWindow);
  const pool = candidates.length >= 2 ? candidates : allNonBossMonsters;
  const shuffled = shuffle(rng, pool);
  return shuffled.slice(0, Math.min(4, shuffled.length));
}

/**
 * 為劍／盾專屬小房間挑選一隻「比當前樓層一般怪物實力稍強」的駐守怪物（非 51F/-1F BOSS）。
 */
function selectStrongerGuardMonster(
  allNonBossMonsters: MonsterDef[],
  floorNumber: number,
  maxNormalFloor: number,
  floorMonsterPool: MonsterDef[],
  rng: () => number,
): MonsterDef | null {
  if (allNonBossMonsters.length === 0) return null;
  const total = allNonBossMonsters.length;
  const progress = Math.min(1, Math.max(0, (floorNumber - 1) / Math.max(1, maxNormalFloor - 1)));
  const centerIdx = progress * (total - 1);

  let floorMaxIdx = Math.round(centerIdx);
  for (const m of floorMonsterPool) {
    const idx = allNonBossMonsters.findIndex((cand) => cand.id === m.id);
    if (idx > floorMaxIdx) floorMaxIdx = idx;
  }

  const targetLow = Math.min(total - 1, Math.max(Math.round(centerIdx) + 3, floorMaxIdx + 1));
  const targetHigh = Math.min(total - 1, targetLow + 3);
  const candidates = allNonBossMonsters.slice(targetLow, targetHigh + 1);
  if (candidates.length > 0) {
    return pick(rng, candidates);
  }
  return allNonBossMonsters[total - 1];
}

/**
 * Stair anchors chosen so EVERY anchor can form a valid 3-wall alcove without placing a protected wall
 * on any inner corner (1,1)/(w-2,1)/(1,h-2)/(w-2,h-2) that would force an unbreakable 2x2 border wall.
 */
function buildStairAnchorPool(w: number, h: number): GridPos[] {
  const midX = Math.floor(w / 2);
  const midY = Math.floor(h / 2);
  const raw: GridPos[] = [
    { x: 1, y: 1 },
    { x: 4, y: 1 },
    { x: midX, y: 1 },
    { x: w - 5, y: 1 },
    { x: w - 2, y: 1 },
    { x: 1, y: h - 2 },
    { x: 4, y: h - 2 },
    { x: midX, y: h - 2 },
    { x: w - 5, y: h - 2 },
    { x: w - 2, y: h - 2 },
    { x: 1, y: Math.max(3, midY - 2) },
    { x: 1, y: Math.min(h - 4, midY + 2) },
    { x: w - 2, y: Math.max(3, midY - 2) },
    { x: w - 2, y: Math.min(h - 4, midY + 2) },
    { x: 3, y: 3 },
    { x: w - 4, y: 3 },
    { x: 3, y: h - 4 },
    { x: w - 4, y: h - 4 },
  ];

  const unique: GridPos[] = [];
  const seen = new Set<string>();
  for (const p of raw) {
    if (!isInsideInterior(p.x, p.y, w, h)) continue;
    const k = keyOf(p);
    if (!seen.has(k)) {
      seen.add(k);
      unique.push(p);
    }
  }
  return unique;
}

/**
 * 隨機生成整座魔塔（支援 53 層架構：-1F 隱藏地牢 / 0F 地面層 / 25F 賢者固定層 / 51F 魔王固定層，其餘 1F~50F 隨機生成）：
 * - 15×15 最外圍固定為牆壁，絕不生成物件；全圖（含 13×13 與 15×15 交界）零 ≥ 2×2 連續牆壁！
 * - 每層嚴格固定 1 條上樓梯與 1 條下樓梯，相鄰樓層（含固定層交界 24F↔25F↔26F、50F↔51F）精準同座標對應，且每個樓梯必為「三面牆壁、單面開口」！
 * - 商人固定於尾數為 6 的隨機樓層（6F/16F/26F/36F/46F）關在獨立鎖門 [小房間] 內。
 */
/**
 * 解析玩家輸入的生成碼（支援完整 `RND-XXXXXX`、6 位十六進位 `XXXXXX`，或任意自訂字串雜湊），
 * 確保與 `generateRandomTower` 產生的 24-bit 隨機生成碼 1 對 1 精準重現相同佈局。
 */
export function parseSeedCode(
  rawInput: string,
): { numericSeed: number; normalizedCode: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const upper = trimmed.toUpperCase();
  const withoutPrefix = upper.startsWith('RND-') ? upper.slice(4).trim() : upper;
  let numericSeed: number;

  if (/^[0-9A-F]{1,6}$/.test(withoutPrefix)) {
    numericSeed = parseInt(withoutPrefix, 16) & 0xffffff;
  } else {
    // Deterministic FNV-1a 32-bit hash folded to 24-bit seed space
    let hash = 0x811c9dc5;
    for (let i = 0; i < trimmed.length; i++) {
      hash ^= trimmed.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    numericSeed = ((hash ^ (hash >>> 24)) >>> 0) & 0xffffff;
  }

  const normalizedCode = `RND-${numericSeed.toString(16).toUpperCase().padStart(6, '0')}`;
  return { numericSeed, normalizedCode };
}

interface DifficultyGenerationProfile {
  corridorClearPassChance: number;
  corridorMonsterMin: number;
  corridorMonsterMax: number;
  stubMonsterChance: number;
  deadEndRewardGuardChance: number;
  extraDeadEndMonsterChance: number;
  roomDoorMonsterChance: number;
  smallRoomMonsterChance: number;
  largeRoomMonsterMin: number;
  largeRoomMonsterMax: number;
  redGemBase: number;
  redGemBonusChance: number;
  blueGemBase: number;
  blueGemBonusChance: number;
  yellowGemBase: number;
  yellowGemBonusChance: number;
  potionBase: number;
  potionBonusChance: number;
}

const DIFFICULTY_PROFILES: Record<GameDifficulty, DifficultyGenerationProfile> = {
  /** 簡單難度：每層怪物明顯減少（約 -35%），攻防寶石、暴傷寶石與血瓶大幅增加，適合輕鬆體驗全塔探索 */
  easy: {
    corridorClearPassChance: 0.28,
    corridorMonsterMin: 1,
    corridorMonsterMax: 2,
    stubMonsterChance: 0.16,
    deadEndRewardGuardChance: 0.45,
    extraDeadEndMonsterChance: 0.1,
    roomDoorMonsterChance: 0.68,
    smallRoomMonsterChance: 0.32,
    largeRoomMonsterMin: 1,
    largeRoomMonsterMax: 1,
    redGemBase: 4,
    redGemBonusChance: 0.5,
    blueGemBase: 4,
    blueGemBonusChance: 0.5,
    yellowGemBase: 1,
    yellowGemBonusChance: 0.5,
    potionBase: 4,
    potionBonusChance: 0.2,
  },
  /** 一般難度：對應新版寶石數值（+1/+3）平衡每層怪物與面板屬性補給，中後期與雙 BOSS 兼具挑戰與穩健通關體驗 */
  normal: {
    corridorClearPassChance: 0.1,
    corridorMonsterMin: 1,
    corridorMonsterMax: 3,
    stubMonsterChance: 0.4,
    deadEndRewardGuardChance: 1.0,
    extraDeadEndMonsterChance: 0.34,
    roomDoorMonsterChance: 0.94,
    smallRoomMonsterChance: 0.6,
    largeRoomMonsterMin: 1,
    largeRoomMonsterMax: 2,
    redGemBase: 2,
    redGemBonusChance: 0.6,
    blueGemBase: 2,
    blueGemBonusChance: 0.6,
    yellowGemBase: 1,
    yellowGemBonusChance: 0.0,
    potionBase: 3,
    potionBonusChance: 0.0,
  },
  /** 困難難度：每層怪物大幅增加（約 +42%），攻防寶石、暴傷寶石與血瓶明顯縮減，極度考驗路線規劃與商店精算 */
  hard: {
    corridorClearPassChance: 0.04,
    corridorMonsterMin: 2,
    corridorMonsterMax: 5,
    stubMonsterChance: 0.78,
    deadEndRewardGuardChance: 1.0,
    extraDeadEndMonsterChance: 0.74,
    roomDoorMonsterChance: 0.96,
    smallRoomMonsterChance: 0.92,
    largeRoomMonsterMin: 2,
    largeRoomMonsterMax: 3,
    redGemBase: 1,
    redGemBonusChance: 0.6,
    blueGemBase: 1,
    blueGemBonusChance: 0.6,
    yellowGemBase: 0,
    yellowGemBonusChance: 0.5,
    potionBase: 2,
    potionBonusChance: 0.2,
  },
};

export function generateRandomTower(
  project: TowerProjectData,
  explicitSeed?: number,
  difficulty: GameDifficulty = 'normal',
): GeneratedTowerResult {
  const diffProfile = DIFFICULTY_PROFILES[difficulty] ?? DIFFICULTY_PROFILES.normal;
  const rawSeed =
    typeof explicitSeed === 'number'
      ? explicitSeed >>> 0
      : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
  const numericSeed = rawSeed & 0xffffff;

  const rng = createRng(numericSeed);
  const runSeed = `RND-${numericSeed.toString(16).toUpperCase().padStart(6, '0')}`;

  const floorGrids: Record<number, CellId[][]> = {};
  const floorStairs: Record<number, FloorStairPositions> = {};
  const floorMeta: Record<number, GeneratedFloorMeta> = {};

  const sortedFloors = [...project.floors].sort((a, b) => a.floorNumber - b.floorNumber);
  const maxFloor = sortedFloors[sortedFloors.length - 1]?.floorNumber ?? 51;
  const maxNormalFloor = sortedFloors
    .filter((f) => f.floorNumber > 0 && !f.fixed)
    .reduce((m, f) => Math.max(m, f.floorNumber), 50);

  const allMonsters = Object.values(project.monsters);
  const bossMonster =
    (project.config.bossMonsterId ? project.monsters[project.config.bossMonsterId] : undefined) ??
    allMonsters.find((m) => m.isBoss) ??
    allMonsters[allMonsters.length - 1];

  const monsterPowerScore = (m: MonsterDef): number => {
    const effAtk = m.traits.includes('magic_attack') ? m.atk * 1.85 : m.atk;
    return m.hp * (effAtk + m.def);
  };

  const nonBossMonsters = allMonsters
    .filter(
      (m) =>
        !m.isBoss &&
        m.id !== bossMonster?.id &&
        m.id !== project.config.trueBossMonsterId &&
        !SPECIAL_BOSS_IDS.has(m.id),
    )
    .sort((a, b) => monsterPowerScore(a) - monsterPowerScore(b));

  const w = project.config.gridWidth;
  const h = project.config.gridHeight;
  const midX = Math.floor(w / 2);
  const stairAnchors = buildStairAnchorPool(w, h);

  let prevFloorUpStair: GridPos = { x: midX, y: 1 };

  for (let floorIdx = 0; floorIdx < sortedFloors.length; floorIdx++) {
    const floorDef = sortedFloors[floorIdx];
    const fNum = floorDef.floorNumber;

    // 固定樓層（-1F 隱藏地牢、0F 地面層、25F 賢者固定層、51F 魔王固定層）完整保留原佈局，不隨機覆寫！
    if (fNum <= 0 || floorDef.fixed) {
      const cloned = cloneGrid(floorDef.grid);
      const isHiddenNoExitFloor = fNum < 0 || Boolean(floorDef.hidden);
      let foundUp: GridPos | null = null;
      let foundDown: GridPos | null = null;
      for (let y = 0; y < cloned.length; y++) {
        for (let x = 0; x < cloned[y].length; x++) {
          if (isHiddenNoExitFloor && cloned[y][x] === 'stairs_up') {
            cloned[y][x] = 'floor';
            continue;
          }
          if (cloned[y][x] === 'stairs_up' && !foundUp) foundUp = { x, y };
          if (cloned[y][x] === 'stairs_down' && !foundDown) foundDown = { x, y };
        }
      }
      const upPos = isHiddenNoExitFloor
        ? null
        : foundUp ?? (floorDef.upStairPos ? { ...floorDef.upStairPos } : null);
      const downPos = foundDown ?? (floorDef.downStairPos ? { ...floorDef.downStairPos } : null);

      floorGrids[fNum] = cloned;
      floorStairs[fNum] = {
        upStairPos: upPos,
        downStairPos: downPos,
        upStairs: upPos ? [upPos] : [],
        downStairs: downPos ? [downPos] : [],
      };

      // Only non-negative fixed floors (0F, 25F) pass their upStair to the next ascending floor (1F, 26F)
      if (fNum >= 0 && upPos) {
        prevFloorUpStair = { ...upPos };
      }
      continue;
    }

    const nextFloorDef = sortedFloors[floorIdx + 1];
    const nextNextFloorDef = sortedFloors[floorIdx + 2];
    const forcedUpStair: GridPos | null =
      nextFloorDef?.fixed && nextFloorDef.downStairPos ? { ...nextFloorDef.downStairPos } : null;
    const avoidNextNextFixedDown: GridPos | null =
      nextNextFloorDef?.fixed && nextNextFloorDef.downStairPos
        ? { ...nextNextFloorDef.downStairPos }
        : null;

    const isBossFloor = fNum === maxFloor && !floorDef.fixed;
    const nextIsBossFloor = Boolean(nextFloorDef && nextFloorDef.floorNumber === maxFloor && !nextFloorDef.fixed);

    // 1. Initialize solid stone wall grid (outer 15x15 ring stays fixed 'wall' forever)
    const grid: CellId[][] = Array.from({ length: h }, () =>
      Array.from({ length: w }, () => 'wall' as CellId),
    );
    const roomOwner: number[][] = Array.from({ length: h }, () =>
      Array.from({ length: w }, () => -1),
    );

    const protectedWallSet = new Set<string>();
    const forbiddenForRooms = new Set<string>();
    const mustBeOpenSet = new Set<string>();

    // Reserve Boss sanctuary walls & interior if a non-fixed final boss floor exists
    if (isBossFloor && w >= 11 && h >= 11) {
      for (let y = 1; y <= 3; y++) {
        for (let x = midX - 2; x <= midX + 2; x++) {
          forbiddenForRooms.add(`${x},${y}`);
        }
      }
      for (const wp of [
        { x: midX - 2, y: 1 },
        { x: midX - 2, y: 2 },
        { x: midX - 2, y: 3 },
        { x: midX - 1, y: 3 },
        { x: midX + 1, y: 3 },
        { x: midX + 2, y: 3 },
        { x: midX + 2, y: 2 },
        { x: midX + 2, y: 1 },
      ]) {
        protectedWallSet.add(keyOf(wp));
      }
      mustBeOpenSet.add(`${midX},4`);
    }

    // 2. Align downStairTile to EXACT SAME coordinate as previous floor's upStairTile and establish its 3-wall alcove!
    const downStairTile: GridPos = {
      x: Math.min(w - 2, Math.max(1, prevFloorUpStair.x)),
      y: Math.min(h - 2, Math.max(1, prevFloorUpStair.y)),
    };
    mustBeOpenSet.add(keyOf(downStairTile));
    if (forcedUpStair) {
      mustBeOpenSet.add(keyOf(forcedUpStair));
    }

    const downAlcove = chooseStairAlcove(
      downStairTile,
      protectedWallSet,
      mustBeOpenSet,
      w,
      h,
      isBossFloor,
      rng,
    );
    if (!downAlcove) {
      throw new Error(`Failed to create 3-wall alcove for downStair on ${fNum}F at (${downStairTile.x},${downStairTile.y})`);
    }
    for (const wp of downAlcove.walls) {
      protectedWallSet.add(keyOf(wp));
      forbiddenForRooms.add(keyOf(wp));
    }
    mustBeOpenSet.add(keyOf(downAlcove.exit));
    forbiddenForRooms.add(keyOf(downStairTile));
    forbiddenForRooms.add(keyOf(downAlcove.exit));

    // Helper: check if `cand` can also have a valid 3-wall alcove on the NEXT floor (and won't collide with an upcoming fixed floor!)
    const isValidNextFloorDownPos = (cand: GridPos): boolean => {
      if (avoidNextNextFixedDown && manhattan(cand, avoidNextNextFixedDown) < 4) return false;
      if (nextIsBossFloor && isInBossSanctuary(cand, w)) return false;
      const nextProtected = new Set<string>();
      const nextOpen = new Set<string>([keyOf(cand)]);
      if (nextIsBossFloor && w >= 11 && h >= 11) {
        for (const wp of [
          { x: midX - 2, y: 1 },
          { x: midX - 2, y: 2 },
          { x: midX - 2, y: 3 },
          { x: midX - 1, y: 3 },
          { x: midX + 1, y: 3 },
          { x: midX + 2, y: 3 },
          { x: midX + 2, y: 2 },
          { x: midX + 2, y: 1 },
        ]) {
          nextProtected.add(keyOf(wp));
        }
        nextOpen.add(`${midX},4`);
      }
      return chooseStairAlcove(cand, nextProtected, nextOpen, w, h, nextIsBossFloor, rng) !== null;
    };

    // 3. Decide normal mode vs dead-end stair mode (~14% of non-boss, non-forced floors hide stairs_up in a dead-end)
    const wantStairInDeadEnd = !isBossFloor && !forcedUpStair && rng() < 0.14;
    let upStairTile: GridPos | null = null;
    let upAlcove: StairAlcove | null = null;
    let corridorTarget: GridPos;

    if (isBossFloor) {
      corridorTarget = { x: midX, y: 4 };
    } else if (forcedUpStair) {
      // Floor directly below a fixed floor (24F -> 25F, 50F -> 51F): lock upStairTile to match fixed downStairPos!
      const testOpen = new Set(mustBeOpenSet);
      testOpen.add(keyOf(forcedUpStair));
      const alc = chooseStairAlcove(forcedUpStair, protectedWallSet, testOpen, w, h, false, rng);
      if (!alc) {
        throw new Error(`Failed to align forced upStair on ${fNum}F at (${forcedUpStair.x},${forcedUpStair.y})`);
      }
      upStairTile = forcedUpStair;
      upAlcove = alc;
      for (const wp of upAlcove.walls) {
        protectedWallSet.add(keyOf(wp));
        forbiddenForRooms.add(keyOf(wp));
      }
      mustBeOpenSet.add(keyOf(upStairTile));
      mustBeOpenSet.add(keyOf(upAlcove.exit));
      forbiddenForRooms.add(keyOf(upStairTile));
      forbiddenForRooms.add(keyOf(upAlcove.exit));
      corridorTarget = upAlcove.exit;
    } else if (!wantStairInDeadEnd) {
      const candidatePool = [
        ...shuffle(
          rng,
          stairAnchors.filter(
            (p) =>
              manhattan(p, downStairTile) >= 6 &&
              !protectedWallSet.has(keyOf(p)) &&
              !mustBeOpenSet.has(keyOf(p)) &&
              isValidNextFloorDownPos(p),
          ),
        ),
        ...shuffle(
          rng,
          stairAnchors.filter(
            (p) =>
              manhattan(p, downStairTile) >= 3 &&
              !protectedWallSet.has(keyOf(p)) &&
              !mustBeOpenSet.has(keyOf(p)) &&
              isValidNextFloorDownPos(p),
          ),
        ),
      ];

      for (const cand of candidatePool) {
        const testOpen = new Set(mustBeOpenSet);
        testOpen.add(keyOf(cand));
        const alc = chooseStairAlcove(cand, protectedWallSet, testOpen, w, h, false, rng);
        if (alc) {
          upStairTile = cand;
          upAlcove = alc;
          break;
        }
      }

      if (upStairTile && upAlcove) {
        for (const wp of upAlcove.walls) {
          protectedWallSet.add(keyOf(wp));
          forbiddenForRooms.add(keyOf(wp));
        }
        mustBeOpenSet.add(keyOf(upStairTile));
        mustBeOpenSet.add(keyOf(upAlcove.exit));
        forbiddenForRooms.add(keyOf(upStairTile));
        forbiddenForRooms.add(keyOf(upAlcove.exit));
        corridorTarget = upAlcove.exit;
      } else {
        corridorTarget = {
          x: downStairTile.x < midX ? w - 3 : 2,
          y: downStairTile.y < Math.floor(h / 2) ? h - 3 : 2,
        };
      }
    } else {
      // Dead-end stair mode: Main corridor links Small Rooms across the floor!
      const farAnchors = shuffle(
        rng,
        stairAnchors.filter(
          (p) =>
            manhattan(p, downStairTile) >= 7 &&
            !protectedWallSet.has(keyOf(p)) &&
            !mustBeOpenSet.has(keyOf(p)),
        ),
      );
      corridorTarget = farAnchors[0] ?? {
        x: downStairTile.x < midX ? w - 3 : 2,
        y: downStairTile.y < Math.floor(h / 2) ? h - 3 : 2,
      };
    }

    // 4. Carve the floor's [主通道] from downAlcove.exit -> corridorTarget, strictly avoiding protected walls & stair tiles!
    const stairSet = new Set<string>([keyOf(downStairTile)]);
    if (upStairTile) stairSet.add(keyOf(upStairTile));

    const corridorBlocked = new Set<string>([...protectedWallSet, ...stairSet]);
    const mainCorridorPath = carveProtectedCorridor(
      grid,
      downAlcove.exit,
      corridorTarget,
      corridorBlocked,
      w,
      h,
      rng,
    );
    grid[downStairTile.y][downStairTile.x] = 'floor';
    if (upStairTile) grid[upStairTile.y][upStairTile.x] = 'floor';

    const mainCorridorSet = new Set<string>(mainCorridorPath.map(keyOf));
    const corridorSet = new Set<string>(mainCorridorSet);
    corridorSet.add(keyOf(downAlcove.exit));
    if (upAlcove) corridorSet.add(keyOf(upAlcove.exit));

    // Carve Boss sanctuary interior (after corridor so sanctuary walls stay crisp)
    if (isBossFloor && w >= 11 && h >= 11) {
      for (let y = 1; y <= 2; y++) {
        for (let x = midX - 1; x <= midX + 1; x++) {
          grid[y][x] = 'floor';
        }
      }
      grid[3][midX] = 'floor'; // Red door entrance
      grid[4][midX] = 'floor';
      corridorSet.add(`${midX},4`);
    }

    // 5. Place [小房間] strictly using 2x2 / 2x3 (95%) and 3x3 (5%), snapping flush to 13x13 ring when near edges!
    const rooms: SmallRoom[] = [];
    const targetRooms = w >= 15 ? randInt(rng, 5, 7) : randInt(rng, 3, 5);

    for (let slot = 0; slot < targetRooms; slot++) {
      const picked = pickSmallRoomDimensions(rng);
      let pos = findValidRoomPlacement(
        grid,
        picked.rw,
        picked.rh,
        w,
        h,
        protectedWallSet,
        forbiddenForRooms,
        rng,
      );
      let finalW = picked.rw;
      let finalH = picked.rh;
      let finalShape: SmallRoomShape = picked.shape;

      if (!pos && picked.shape === '3x3') {
        const fbOrder: { rw: number; rh: number; shape: SmallRoomShape }[] = [
          { rw: 2, rh: 3, shape: '2x3' },
          { rw: 3, rh: 2, shape: '2x3' },
          { rw: 2, rh: 2, shape: '2x2' },
        ];
        for (const fb of fbOrder) {
          const p = findValidRoomPlacement(
            grid,
            fb.rw,
            fb.rh,
            w,
            h,
            protectedWallSet,
            forbiddenForRooms,
            rng,
          );
          if (p) {
            pos = p;
            finalW = fb.rw;
            finalH = fb.rh;
            finalShape = fb.shape;
            break;
          }
        }
      } else if (!pos && picked.shape === '2x3') {
        const altW = picked.rh;
        const altH = picked.rw;
        pos = findValidRoomPlacement(
          grid,
          altW,
          altH,
          w,
          h,
          protectedWallSet,
          forbiddenForRooms,
          rng,
        );
        if (pos) {
          finalW = altW;
          finalH = altH;
        } else {
          pos = findValidRoomPlacement(
            grid,
            2,
            2,
            w,
            h,
            protectedWallSet,
            forbiddenForRooms,
            rng,
          );
          if (pos) {
            finalW = 2;
            finalH = 2;
            finalShape = '2x2';
          }
        }
      }

      if (!pos) break;

      const roomId = rooms.length;
      const interiorCells: GridPos[] = [];
      for (let y = pos.y; y < pos.y + finalH; y++) {
        for (let x = pos.x; x < pos.x + finalW; x++) {
          grid[y][x] = 'floor';
          roomOwner[y][x] = roomId;
          interiorCells.push({ x, y });
        }
      }
      rooms.push({
        id: roomId,
        x: pos.x,
        y: pos.y,
        w: finalW,
        h: finalH,
        shape: finalShape,
        interiorCells,
        doorway: null,
        guardType: 'open',
      });
    }

    // Connect each small room via a single doorway to the connected corridor tree (nearest first)
    const connectedSet = new Set<string>(corridorSet);
    const roomDistToCorridor = (room: SmallRoom): number => {
      let best = Infinity;
      const cx = room.x + room.w / 2;
      const cy = room.y + room.h / 2;
      for (const ck of corridorSet) {
        const [tx, ty] = ck.split(',').map(Number);
        const d = Math.abs(tx - cx) + Math.abs(ty - cy);
        if (d < best) best = d;
      }
      return best;
    };
    const orderedRooms = [...rooms].sort((a, b) => roomDistToCorridor(a) - roomDistToCorridor(b));
    for (const room of orderedRooms) {
      room.doorway = connectRoomToCorridor(
        grid,
        room,
        roomOwner,
        corridorSet,
        connectedSet,
        protectedWallSet,
        w,
        h,
        rng,
      );
    }
    for (const room of orderedRooms) {
      if (!room.doorway) {
        room.doorway = connectRoomToCorridor(
          grid,
          room,
          roomOwner,
          corridorSet,
          connectedSet,
          protectedWallSet,
          w,
          h,
          rng,
        );
      }
    }

    // Place stairs_down (and stairs_up if already assigned in normal mode)
    grid[downStairTile.y][downStairTile.x] = 'stairs_down';
    if (upStairTile) {
      grid[upStairTile.y][upStairTile.x] = 'stairs_up';
    }

    const reserved = new Set<string>([...stairSet, keyOf(downAlcove.exit)]);
    if (upAlcove) reserved.add(keyOf(upAlcove.exit));

    // Boss floor special setup (Final Boss + Red Door)
    if (isBossFloor && bossMonster) {
      grid[1][midX] = `monster:${bossMonster.id}`;
      grid[3][midX] = 'door_red';
      reserved.add(`${midX},1`);
      reserved.add(`${midX},2`);
      reserved.add(`${midX},3`);
      reserved.add(`${midX},4`);
    }

    // Prepare floor monster pool & tiered items (scaled across 1F..50F)
    const floorMonsterPool = selectMonstersForFloor(nonBossMonsters, fNum, maxNormalFloor, rng);
    let hasPoisonMonster = false;
    const pickFloorMonster = (): MonsterDef | null => {
      if (floorMonsterPool.length === 0) return null;
      const m = pick(rng, floorMonsterPool);
      if (m.traits.includes('poison')) hasPoisonMonster = true;
      return m;
    };

    const highTier = fNum >= Math.floor(maxNormalFloor * 0.5);
    const redGemId = highTier && project.items.gem_ruby ? 'gem_ruby' : 'gem_red';
    const blueGemId = highTier && project.items.gem_sapphire ? 'gem_sapphire' : 'gem_blue';
    const potionId =
      fNum >= Math.floor(maxNormalFloor * 0.6) && project.items.potion_elixir
        ? 'potion_elixir'
        : fNum >= Math.floor(maxNormalFloor * 0.2) && project.items.potion_large
          ? 'potion_large'
          : 'potion_small';

    const treasureItemPool: CellId[] = [];
    if (project.items[redGemId]) treasureItemPool.push(`item:${redGemId}`);
    if (project.items[blueGemId]) treasureItemPool.push(`item:${blueGemId}`);
    if (project.items[potionId]) treasureItemPool.push(`item:${potionId}`);

    // Per-floor hero stat-item budgets (controlled by difficulty: normal vs hard)
    const floorRedGemCap =
      diffProfile.redGemBase + (rng() < diffProfile.redGemBonusChance ? 1 : 0);
    const floorBlueGemCap =
      diffProfile.blueGemBase + (rng() < diffProfile.blueGemBonusChance ? 1 : 0);
    const floorPotionCap =
      diffProfile.potionBase + (rng() < diffProfile.potionBonusChance ? 1 : 0);
    let redGemsPlaced = 0;
    let blueGemsPlaced = 0;
    let potionsPlaced = 0;

    const pickBudgetedTreasureItem = (allowKeyFallback = false): CellId | null => {
      const avail: { cell: CellId; kind: 'red' | 'blue' | 'potion' }[] = [];
      if (project.items[redGemId] && redGemsPlaced < floorRedGemCap) {
        avail.push({ cell: `item:${redGemId}`, kind: 'red' });
      }
      if (project.items[blueGemId] && blueGemsPlaced < floorBlueGemCap) {
        avail.push({ cell: `item:${blueGemId}`, kind: 'blue' });
      }
      if (project.items[potionId] && potionsPlaced < floorPotionCap) {
        avail.push({ cell: `item:${potionId}`, kind: 'potion' });
      }
      if (avail.length > 0) {
        const chosen = pick(rng, avail);
        if (chosen.kind === 'red') redGemsPlaced++;
        else if (chosen.kind === 'blue') blueGemsPlaced++;
        else potionsPlaced++;
        return chosen.cell;
      }
      if (allowKeyFallback && project.items.key_yellow) {
        return 'item:key_yellow';
      }
      return null;
    };

    let yellowDoorsPlaced = 0;
    let blueDoorsPlaced = 0;
    let doorGuardedRooms = 0;
    let monsterGuardedRooms = 0;

    const canSafelyLockDoorway = (dw: GridPos, extraDoors = 1): boolean => {
      const prev = grid[dw.y][dw.x];
      grid[dw.y][dw.x] = 'door_yellow';
      const reached = bfsReachable(
        grid,
        downStairTile,
        (c) => c === 'wall' || c.startsWith('door_'),
      );
      grid[dw.y][dw.x] = prev;
      let freeFloorSlots = 0;
      for (const k of reached) {
        const [rx, ry] = k.split(',').map(Number);
        if (grid[ry][rx] === 'floor' && !reserved.has(k)) freeFloorSlots++;
      }
      return freeFloorSlots >= yellowDoorsPlaced + blueDoorsPlaced + extraDoors + 3;
    };

    // 6. On floors ending in 6 (6F, 16F, ...), seal the standalone Shop Small Room BEFORE dead-end carving!
    //    Exact contents:
    //    - 2x2 / 2x3: 1 guard monster + 1 item + 1 merchant (npc_shop)
    //    - 3x3 (5%):  1 guard monster + 2 items + 1 merchant (npc_shop)
    const shuffledRooms = shuffle(rng, [...rooms]);
    let shopRoomId = -1;
    let hasLockedShopRoom = false;
    let shopRoomShape: SmallRoomShape | null = null;
    let shopRoomGuardMonsters = 0;
    let shopRoomItemCount = 0;

    if (isShopFloorNumber(fNum)) {
      const getRoomPerimeterWalls = (r: SmallRoom): GridPos[] => {
        const walls: GridPos[] = [];
        const seen = new Set<string>();
        for (const c of r.interiorCells) {
          for (const [dx, dy] of CARDINAL_DIRS) {
            const wx = c.x + dx;
            const wy = c.y + dy;
            if (isInsideInterior(wx, wy, w, h) && grid[wy][wx] === 'wall') {
              const wk = `${wx},${wy}`;
              if (!seen.has(wk)) {
                seen.add(wk);
                walls.push({ x: wx, y: wy });
              }
            }
          }
        }
        return walls;
      };

      const isStandaloneRoom = (r: SmallRoom): boolean => {
        if (!r.doorway) return false;
        const dw = r.doorway;
        if (grid[dw.y][dw.x] !== 'floor' || reserved.has(keyOf(dw)) || mainCorridorSet.has(keyOf(dw))) {
          return false;
        }
        if (!isChokeDoorway(grid, dw.x, dw.y)) return false;
        const perimWalls = getRoomPerimeterWalls(r);
        if (wouldForceUnbreakable2x2Wall(perimWalls, protectedWallSet, w, h)) return false;
        const prev = grid[dw.y][dw.x];
        grid[dw.y][dw.x] = 'door_yellow';
        const comp = bfsReachable(
          grid,
          r.interiorCells[0],
          (c) => c === 'wall' || c.startsWith('door_'),
        );
        grid[dw.y][dw.x] = prev;
        return comp.size === r.interiorCells.length;
      };

      const shopRoom =
        shuffledRooms.find(
          (r) =>
            isStandaloneRoom(r) &&
            canSafelyLockDoorway(r.doorway!) &&
            r.interiorCells.length >= 4,
        ) ??
        shuffledRooms.find((r) => isStandaloneRoom(r) && r.interiorCells.length >= 4) ??
        shuffledRooms[0];

      if (shopRoom) {
        shopRoomId = shopRoom.id;
        shopRoomShape = shopRoom.shape;
        const dw = shopRoom.doorway;

        for (const wp of getRoomPerimeterWalls(shopRoom)) {
          protectedWallSet.add(keyOf(wp));
        }

        if (dw && grid[dw.y][dw.x] === 'floor' && !reserved.has(keyOf(dw))) {
          if (fNum >= 6 && rng() < 0.35) {
            grid[dw.y][dw.x] = 'door_blue';
            shopRoom.guardType = 'door_blue';
            blueDoorsPlaced++;
          } else {
            grid[dw.y][dw.x] = 'door_yellow';
            shopRoom.guardType = 'door_yellow';
            yellowDoorsPlaced++;
          }
          reserved.add(keyOf(dw));
          doorGuardedRooms++;
          hasLockedShopRoom = true;
        }

        const refPos = dw ?? shopRoom.interiorCells[0];
        const byDist = [...shopRoom.interiorCells].sort(
          (a, b) => manhattan(a, refPos) - manhattan(b, refPos),
        );

        const shopPos = byDist[byDist.length - 1];
        grid[shopPos.y][shopPos.x] = 'npc_shop';

        const guardPos = byDist[0];
        const guardMonster = pickFloorMonster();
        if (guardMonster) {
          grid[guardPos.y][guardPos.x] = `monster:${guardMonster.id}`;
          shopRoomGuardMonsters = 1;
        }

        const desiredItems = shopRoom.shape === '3x3' ? 2 : 1;
        const itemSlots = shuffle(rng, byDist.slice(1, byDist.length - 1));
        for (let i = 0; i < desiredItems && i < itemSlots.length; i++) {
          const itemCell: CellId =
            pickBudgetedTreasureItem(true) ??
            (treasureItemPool.length > 0 ? pick(rng, treasureItemPool) : 'item:potion_small');
          const ip = itemSlots[i];
          grid[ip.y][ip.x] = itemCell;
          shopRoomItemCount++;
        }

        for (const c of shopRoom.interiorCells) {
          reserved.add(keyOf(c));
        }
      }
    }

    // 6b. Dedicated Equipment Small Room:
    //     - Floors ending in 3 (3F, 13F, 23F, 33F, 43F): 5 Swords in a Small Room guarded by a stronger monster
    //     - Floors ending in 6 (6F, 16F, 26F, 36F, 46F): 5 Shields in a separate Small Room (not shopRoomId) guarded by a stronger monster
    const equipItemId = EQUIPMENT_MILESTONES[fNum];
    let equipRoomId = -1;
    let equipmentRoomItemId: string | null = null;
    let equipmentRoomGuardMonsterId: string | null = null;

    if (equipItemId && project.items[equipItemId]) {
      const getEquipRoomPerimeterWalls = (r: SmallRoom): GridPos[] => {
        const walls: GridPos[] = [];
        const seen = new Set<string>();
        for (const c of r.interiorCells) {
          for (const [dx, dy] of CARDINAL_DIRS) {
            const wx = c.x + dx;
            const wy = c.y + dy;
            if (isInsideInterior(wx, wy, w, h) && grid[wy][wx] === 'wall') {
              const wk = `${wx},${wy}`;
              if (!seen.has(wk)) {
                seen.add(wk);
                walls.push({ x: wx, y: wy });
              }
            }
          }
        }
        return walls;
      };

      const nonShopRooms = shuffledRooms.filter((r) => r.id !== shopRoomId);
      const isCleanGuardDoorway = (r: SmallRoom): boolean => {
        if (!r.doorway) return false;
        const dw = r.doorway;
        return (
          grid[dw.y][dw.x] === 'floor' &&
          !reserved.has(keyOf(dw)) &&
          !mainCorridorSet.has(keyOf(dw)) &&
          isChokeDoorway(grid, dw.x, dw.y)
        );
      };

      const equipRoom =
        nonShopRooms.find(
          (r) =>
            isCleanGuardDoorway(r) &&
            !wouldForceUnbreakable2x2Wall(getEquipRoomPerimeterWalls(r), protectedWallSet, w, h),
        ) ??
        nonShopRooms.find((r) => isCleanGuardDoorway(r)) ??
        nonShopRooms[0];

      if (equipRoom && equipRoom.interiorCells.length >= 2) {
        equipRoomId = equipRoom.id;
        const perimWalls = getEquipRoomPerimeterWalls(equipRoom);
        if (!wouldForceUnbreakable2x2Wall(perimWalls, protectedWallSet, w, h)) {
          for (const wp of perimWalls) {
            protectedWallSet.add(keyOf(wp));
          }
        }

        const dw = equipRoom.doorway;
        const refPos = dw ?? equipRoom.interiorCells[0];
        const byDist = [...equipRoom.interiorCells].sort(
          (a, b) => manhattan(a, refPos) - manhattan(b, refPos),
        );

        // Place the sword/shield deep inside the Small Room
        const equipPos = byDist[byDist.length - 1];
        grid[equipPos.y][equipPos.x] = `item:${equipItemId}`;
        equipmentRoomItemId = equipItemId;

        // Place a stronger guard monster guarding the room's doorway (or room entrance cell if doorway unavailable)
        const strongerGuard = selectStrongerGuardMonster(
          nonBossMonsters,
          fNum,
          maxNormalFloor,
          floorMonsterPool,
          rng,
        );
        if (strongerGuard) {
          if (strongerGuard.traits.includes('poison')) hasPoisonMonster = true;
          equipmentRoomGuardMonsterId = strongerGuard.id;
          if (
            dw &&
            grid[dw.y][dw.x] === 'floor' &&
            !reserved.has(keyOf(dw)) &&
            !mainCorridorSet.has(keyOf(dw))
          ) {
            grid[dw.y][dw.x] = `monster:${strongerGuard.id}`;
            equipRoom.guardType = 'monster';
            reserved.add(keyOf(dw));
            monsterGuardedRooms++;
          } else {
            const guardPos = byDist[0];
            grid[guardPos.y][guardPos.x] = `monster:${strongerGuard.id}`;
            equipRoom.guardType = 'monster';
          }
        }

        for (const c of equipRoom.interiorCells) {
          reserved.add(keyOf(c));
        }
      }
    }

    // 7. Carve [盡頭通道] into ALL remaining >= 2x2 wall blocks across the ENTIRE 15x15 grid
    //    (including 13x13 + 15x15 border wall overlaps -> opens the 13x13 ring cleanly while keeping 15x15 fixed wall!)
    const deadEndCombos: DeadEndCombo[] = [];
    let deadEndDoorsPlaced = 0;
    const maxDeadEndDoors = 3;
    let stairInDeadEndUsed = false;

    const getCardWallNeighbors = (p: GridPos): GridPos[] => {
      const ws: GridPos[] = [];
      for (const [dx, dy] of CARDINAL_DIRS) {
        const nx = p.x + dx;
        const ny = p.y + dy;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && grid[ny][nx] === 'wall') {
          ws.push({ x: nx, y: ny });
        }
      }
      return ws;
    };

    const populateDeadEndChain = (chain: GridPos[]) => {
      const entrance = chain[0];
      const tip = chain[chain.length - 1];
      for (const p of chain) {
        reserved.add(keyOf(p));
        connectedSet.add(keyOf(p));
      }

      const entranceCanBeDoor =
        chain.length >= 2 &&
        deadEndDoorsPlaced < maxDeadEndDoors &&
        isChokeDoorway(grid, entrance.x, entrance.y) &&
        canSafelyLockDoorway(entrance);

      const pickDeadEndDoor = (): CellId => {
        deadEndDoorsPlaced++;
        if (fNum >= 3 && rng() < 0.3) {
          blueDoorsPlaced++;
          return 'door_blue';
        }
        yellowDoorsPlaced++;
        return 'door_yellow';
      };

      // Check if this dead-end tip can safely host the floor's single 3-wall stairs_up!
      const tipWalls = getCardWallNeighbors(tip);
      const tipInteriorWalls = tipWalls.filter((wp) => isInsideInterior(wp.x, wp.y, w, h));
      const canPlaceFloorStairHere =
        wantStairInDeadEnd &&
        !upStairTile &&
        !isBossFloor &&
        chain.length >= 2 &&
        tipWalls.length === 3 &&
        manhattan(tip, downStairTile) >= 3 &&
        isValidNextFloorDownPos(tip) &&
        !wouldForceUnbreakable2x2Wall(tipInteriorWalls, protectedWallSet, w, h);

      if (canPlaceFloorStairHere) {
        // Lock the 3 enclosing walls of the dead-end stair tip so no later cleanup removes them!
        for (const wp of tipInteriorWalls) {
          protectedWallSet.add(keyOf(wp));
        }
        if (entranceCanBeDoor && rng() < 0.5) {
          grid[entrance.y][entrance.x] = pickDeadEndDoor();
          grid[tip.y][tip.x] = 'stairs_up';
          upStairTile = { ...tip };
          stairSet.add(keyOf(tip));
          deadEndCombos.push('door_stair');
        } else {
          const m = pickFloorMonster();
          if (m) grid[entrance.y][entrance.x] = `monster:${m.id}`;
          grid[tip.y][tip.x] = 'stairs_up';
          upStairTile = { ...tip };
          stairSet.add(keyOf(tip));
          deadEndCombos.push('monster_stair');
        }
        stairInDeadEndUsed = true;
        return;
      }

      const rewardItem = pickBudgetedTreasureItem(false);

      if (chain.length === 1) {
        if (rewardItem && rng() < 1 - diffProfile.stubMonsterChance) {
          grid[tip.y][tip.x] = rewardItem;
        } else if (rng() < diffProfile.stubMonsterChance) {
          const m = pickFloorMonster();
          if (m) grid[tip.y][tip.x] = `monster:${m.id}`;
        } else if (rewardItem) {
          grid[tip.y][tip.x] = rewardItem;
        }
        deadEndCombos.push('monster_item');
        return;
      }

      if (!rewardItem) {
        // 本層屬性寶石與血瓶配額已滿：改依難度配置駐守怪物或少量鑰匙，避免屬性過度膨脹
        if (rng() < diffProfile.extraDeadEndMonsterChance) {
          const m = pickFloorMonster();
          if (m) grid[entrance.y][entrance.x] = `monster:${m.id}`;
          if (difficulty === 'hard' && chain.length >= 3 && rng() < 0.35) {
            const m2 = pickFloorMonster();
            if (m2) grid[tip.y][tip.x] = `monster:${m2.id}`;
          } else if (rng() < 0.16 && project.items.key_yellow) {
            grid[tip.y][tip.x] = 'item:key_yellow';
          }
        } else if (rng() < 0.14 && project.items.key_yellow) {
          grid[tip.y][tip.x] = 'item:key_yellow';
        }
        deadEndCombos.push('monster_item');
        return;
      }

      const comboRoll = rng();
      if (chain.length >= 3 && entranceCanBeDoor && comboRoll < 0.4) {
        // 門 + 門後怪物 + 道具
        const midCell = chain[1];
        const m = pickFloorMonster();
        grid[entrance.y][entrance.x] = pickDeadEndDoor();
        if (m) grid[midCell.y][midCell.x] = `monster:${m.id}`;
        grid[tip.y][tip.x] = rewardItem;
        deadEndCombos.push('door_monster_item');
      } else if (entranceCanBeDoor && comboRoll < 0.72) {
        // 門 + 道具
        grid[entrance.y][entrance.x] = pickDeadEndDoor();
        grid[tip.y][tip.x] = rewardItem;
        deadEndCombos.push('door_item');
      } else {
        // 怪物 + 道具（簡單難度可降低駐守機率）
        if (rng() < diffProfile.deadEndRewardGuardChance) {
          const m = pickFloorMonster();
          if (m) grid[entrance.y][entrance.x] = `monster:${m.id}`;
        }
        grid[tip.y][tip.x] = rewardItem;
        deadEndCombos.push('monster_item');
      }
    };

    // Phase 7A: Carve full length 2..4 dead-end corridors into all reachable 2x2+ wall blocks (full 15x15 scan!)
    for (let iter = 0; iter < 50; iter++) {
      const blocks = shuffle(rng, findAll2x2WallBlocks(grid, w, h));
      if (blocks.length === 0) break;

      let carvedAny = false;
      for (const blk of blocks) {
        const chain = tryCarveDeadEndInto2x2Wall(
          grid,
          blk,
          roomOwner,
          stairSet,
          protectedWallSet,
          w,
          h,
          isBossFloor,
          rng,
        );
        if (chain) {
          populateDeadEndChain(chain);
          carvedAny = true;
          break;
        }
      }
      if (!carvedAny) break;
    }

    // Phase 7B: Eliminate ANY remaining 2x2 wall block (including 13x13 + 15x15 border ring!) via stub dead-ends
    for (let iter = 0; iter < 60; iter++) {
      const blocks = shuffle(rng, findAll2x2WallBlocks(grid, w, h));
      if (blocks.length === 0) break;

      let carvedAny = false;
      for (const blk of blocks) {
        const chain = tryCarveStubDeadEndInto2x2Wall(
          grid,
          blk,
          roomOwner,
          stairSet,
          protectedWallSet,
          w,
          h,
          isBossFloor,
          rng,
        );
        if (chain) {
          populateDeadEndChain(chain);
          carvedAny = true;
          break;
        }
      }
      if (!carvedAny) break;
    }

    // Fallback guarantee: if Dead-End Stair mode didn't find a dead-end stair spot, pick any 3-wall tip on the floor!
    if (!isBossFloor && !upStairTile) {
      const deadEndTips: GridPos[] = [];
      for (let y = 1; y <= h - 2; y++) {
        for (let x = 1; x <= w - 2; x++) {
          const p = { x, y };
          if (grid[y][x] === 'wall' || stairSet.has(keyOf(p))) continue;
          if (roomOwner[y][x] === shopRoomId) continue;
          if (manhattan(p, downStairTile) < 3) continue;
          if (!isValidNextFloorDownPos(p)) continue;
          if (getCardWallNeighbors(p).length === 3) {
            deadEndTips.push(p);
          }
        }
      }
      const chosenTip =
        shuffle(rng, deadEndTips).sort((a, b) => manhattan(b, downStairTile) - manhattan(a, downStairTile))[0];
      if (chosenTip) {
        upStairTile = chosenTip;
        grid[chosenTip.y][chosenTip.x] = 'stairs_up';
        stairSet.add(keyOf(chosenTip));
        reserved.add(keyOf(chosenTip));
        stairInDeadEndUsed = true;
      }
    }

    // 8. Rule 1: Main Corridor Monster Spawn (scaled by difficulty)
    const corridorClearPass = !stairInDeadEndUsed && rng() < diffProfile.corridorClearPassChance;
    let corridorMonsterCount = 0;

    if (!corridorClearPass && floorMonsterPool.length > 0) {
      const corridorCandidates = mainCorridorPath.filter(
        (p) =>
          grid[p.y][p.x] === 'floor' &&
          !reserved.has(keyOf(p)) &&
          manhattan(p, downStairTile) >= 2 &&
          (!upStairTile || manhattan(p, upStairTile) >= 2),
      );
      const maxByLen = Math.max(
        diffProfile.corridorMonsterMin,
        Math.floor(
          corridorCandidates.length /
            (difficulty === 'hard' ? 3 : difficulty === 'easy' ? 6 : 4),
        ),
      );
      const targetCorridorMonsters = randInt(
        rng,
        diffProfile.corridorMonsterMin,
        Math.min(diffProfile.corridorMonsterMax, maxByLen),
      );
      const placedCorridorMonsters: GridPos[] = [];

      for (const spot of shuffle(rng, corridorCandidates)) {
        if (placedCorridorMonsters.length >= targetCorridorMonsters) break;
        const tooClose = placedCorridorMonsters.some((m) => manhattan(m, spot) < 2);
        if (tooClose) continue;
        const m = pickFloorMonster();
        if (!m) break;
        grid[spot.y][spot.x] = `monster:${m.id}`;
        reserved.add(keyOf(spot));
        placedCorridorMonsters.push(spot);
        corridorMonsterCount++;
      }
    }

    const blockedForExtraMonsters = new Set<string>(corridorClearPass ? mainCorridorSet : []);

    // 9. Guard remaining Small Rooms' single doorways with Locked Doors or Guard Monsters
    const maxYellowRoomDoors = w >= 15 ? randInt(rng, 2, 3) : randInt(rng, 1, 2);
    const maxBlueRoomDoors = fNum >= 3 ? (w >= 15 ? randInt(rng, 1, 2) : randInt(rng, 0, 1)) : 0;
    let roomYellowDoors = 0;
    let roomBlueDoors = 0;
    const maxLockedRooms = Math.max(1, shuffledRooms.length - 1);

    for (const room of shuffledRooms) {
      if (room.id === shopRoomId || room.id === equipRoomId) continue;
      const dw = room.doorway;
      if (!dw || grid[dw.y][dw.x] !== 'floor' || reserved.has(keyOf(dw)) || mainCorridorSet.has(keyOf(dw))) {
        continue;
      }

      const canPlaceDoor =
        isChokeDoorway(grid, dw.x, dw.y) &&
        doorGuardedRooms < maxLockedRooms &&
        (roomYellowDoors < maxYellowRoomDoors || roomBlueDoors < maxBlueRoomDoors) &&
        canSafelyLockDoorway(dw);

      const roll = rng();
      if (canPlaceDoor && roll < 0.48) {
        if (roomBlueDoors < maxBlueRoomDoors && (roomYellowDoors >= maxYellowRoomDoors || rng() < 0.35)) {
          grid[dw.y][dw.x] = 'door_blue';
          room.guardType = 'door_blue';
          roomBlueDoors++;
          blueDoorsPlaced++;
        } else {
          grid[dw.y][dw.x] = 'door_yellow';
          room.guardType = 'door_yellow';
          roomYellowDoors++;
          yellowDoorsPlaced++;
        }
        reserved.add(keyOf(dw));
        doorGuardedRooms++;
      } else if (roll < diffProfile.roomDoorMonsterChance && floorMonsterPool.length > 0) {
        const m = pickFloorMonster();
        if (m) {
          grid[dw.y][dw.x] = `monster:${m.id}`;
          room.guardType = 'monster';
          reserved.add(keyOf(dw));
          monsterGuardedRooms++;
        }
      } else {
        room.guardType = 'open';
      }
    }

    const placeOnCandidates = (
      candidates: GridPos[],
      cellId: CellId,
      forbidMainCorridorMonsters = false,
    ): GridPos | null => {
      for (const pos of candidates) {
        const k = keyOf(pos);
        if (grid[pos.y][pos.x] !== 'floor' || reserved.has(k)) continue;
        if (forbidMainCorridorMonsters && blockedForExtraMonsters.has(k)) continue;
        grid[pos.y][pos.x] = cellId;
        reserved.add(k);
        return pos;
      }
      return null;
    };

    // 10. Compute free-reachable tiles (reachable from downStairTile WITHOUT opening any locked doors)
    const freeReachedSet = bfsReachable(
      grid,
      downStairTile,
      (c) => c === 'wall' || c.startsWith('door_'),
    );

    const roomInteriorPool: GridPos[] = [];
    const freeRoomInteriorPool: GridPos[] = [];
    const lockedRoomInteriorPool: GridPos[] = [];

    for (const room of shuffledRooms) {
      if (room.id === shopRoomId || room.id === equipRoomId) continue;
      const cells = shuffle(rng, [...room.interiorCells]);
      for (const p of cells) {
        if (grid[p.y][p.x] !== 'floor' || reserved.has(keyOf(p))) continue;
        roomInteriorPool.push(p);
        if (freeReachedSet.has(keyOf(p))) {
          freeRoomInteriorPool.push(p);
        } else {
          lockedRoomInteriorPool.push(p);
        }
      }
    }

    const freeAllPool: GridPos[] = [];
    const allOpenPool: GridPos[] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const k = `${x},${y}`;
        if (grid[y][x] === 'floor' && !reserved.has(k)) {
          const p = { x, y };
          allOpenPool.push(p);
          if (freeReachedSet.has(k)) freeAllPool.push(p);
        }
      }
    }
    const shuffledFreeAll = shuffle(rng, freeAllPool);
    const shuffledAllOpen = shuffle(rng, allOpenPool);
    const shuffledFreeRoom = shuffle(rng, freeRoomInteriorPool);
    const shuffledLockedRoom = shuffle(rng, lockedRoomInteriorPool);
    const shuffledRoomInterior = shuffle(rng, roomInteriorPool);

    // 11. Place Mandatory Keys FIRST (STRICTLY on free-reachable tiles >= ALL yellow/blue doors!)
    const placeFreeKey = (keyCell: CellId) =>
      placeOnCandidates(shuffledFreeRoom, keyCell) ??
      placeOnCandidates(shuffledFreeAll, keyCell);

    if (project.items.key_blue) {
      for (let i = 0; i < blueDoorsPlaced; i++) placeFreeKey('item:key_blue');
    }
    if (project.items.key_yellow) {
      for (let i = 0; i < yellowDoorsPlaced; i++) placeFreeKey('item:key_yellow');
    }

    // 12. Place Bonus Keys
    const bonusYellowKeys = Math.max(2, yellowDoorsPlaced + 1) - yellowDoorsPlaced;
    if (project.items.key_yellow) {
      for (let i = 0; i < bonusYellowKeys; i++) placeFreeKey('item:key_yellow');
    }
    const bonusBlueKeys =
      (blueDoorsPlaced > 0 ? blueDoorsPlaced + 1 : fNum % 3 === 0 ? 1 : 0) - blueDoorsPlaced;
    if (project.items.key_blue) {
      for (let i = 0; i < bonusBlueKeys; i++) placeFreeKey('item:key_blue');
    }
    if ((fNum === maxFloor - 1 || fNum === 5 || fNum === 10 || fNum === 15) && project.items.key_red) {
      placeOnCandidates(shuffledLockedRoom, 'item:key_red') ??
        placeOnCandidates(shuffledRoomInterior, 'item:key_red') ??
        placeOnCandidates(shuffledAllOpen, 'item:key_red');
    }

    // 13. Place Tool Milestones (2F: 圖鑑 tool_book, 9F: 傳送 tool_teleporter) & Fallback Equipment
    const toolMilestones = TOOL_MILESTONES[fNum] ?? [];
    for (const toolId of toolMilestones) {
      if (project.items[toolId]) {
        placeOnCandidates(shuffledFreeRoom, `item:${toolId}`) ??
          placeOnCandidates(shuffledRoomInterior, `item:${toolId}`) ??
          placeOnCandidates(shuffledFreeAll, `item:${toolId}`) ??
          placeOnCandidates(shuffledAllOpen, `item:${toolId}`);
      }
    }
    if (equipItemId && !equipmentRoomItemId && project.items[equipItemId]) {
      const placed =
        placeOnCandidates(shuffledLockedRoom, `item:${equipItemId}`) ??
        placeOnCandidates(shuffledRoomInterior, `item:${equipItemId}`) ??
        placeOnCandidates(shuffledAllOpen, `item:${equipItemId}`);
      if (placed) equipmentRoomItemId = equipItemId;
    }

    // 14. Top up remaining Zone-Scaled Gems & Potions up to this floor's difficulty budget
    while (redGemsPlaced < floorRedGemCap && project.items[redGemId]) {
      const placed =
        placeOnCandidates(shuffledLockedRoom, `item:${redGemId}`) ??
        placeOnCandidates(shuffledRoomInterior, `item:${redGemId}`) ??
        placeOnCandidates(shuffledAllOpen, `item:${redGemId}`);
      if (!placed) break;
      redGemsPlaced++;
    }
    while (blueGemsPlaced < floorBlueGemCap && project.items[blueGemId]) {
      const placed =
        placeOnCandidates(shuffledLockedRoom, `item:${blueGemId}`) ??
        placeOnCandidates(shuffledRoomInterior, `item:${blueGemId}`) ??
        placeOnCandidates(shuffledAllOpen, `item:${blueGemId}`);
      if (!placed) break;
      blueGemsPlaced++;
    }

    const yellowGemId =
      fNum >= 26 && project.items.gem_yellow_large ? 'gem_yellow_large' : 'gem_yellow';
    const floorYellowGemCap =
      diffProfile.yellowGemBase + (rng() < diffProfile.yellowGemBonusChance ? 1 : 0);
    for (let i = 0; i < floorYellowGemCap && project.items[yellowGemId]; i++) {
      const placed =
        placeOnCandidates(shuffledLockedRoom, `item:${yellowGemId}`) ??
        placeOnCandidates(shuffledRoomInterior, `item:${yellowGemId}`) ??
        placeOnCandidates(shuffledAllOpen, `item:${yellowGemId}`);
      if (!placed) break;
    }

    while (potionsPlaced < floorPotionCap && project.items[potionId]) {
      const placed =
        placeOnCandidates(shuffledRoomInterior, `item:${potionId}`) ??
        placeOnCandidates(shuffledAllOpen, `item:${potionId}`);
      if (!placed) break;
      potionsPlaced++;
    }

    // 15. Populate non-Shop, non-Equipment Small Rooms with Monsters (scaled by difficulty)
    for (const room of shuffledRooms) {
      if (room.id === shopRoomId || room.id === equipRoomId) continue;
      const openInRoom = shuffle(
        rng,
        room.interiorCells.filter((p) => grid[p.y][p.x] === 'floor' && !reserved.has(keyOf(p))),
      );
      if (openInRoom.length === 0) continue;

      const desiredRoomMonsters =
        room.shape === '3x3'
          ? randInt(rng, diffProfile.largeRoomMonsterMin, diffProfile.largeRoomMonsterMax)
          : rng() < diffProfile.smallRoomMonsterChance
            ? 1
            : 0;
      for (let i = 0; i < desiredRoomMonsters && i < openInRoom.length; i++) {
        const m = pickFloorMonster();
        if (!m) break;
        const pos = openInRoom[i];
        grid[pos.y][pos.x] = `monster:${m.id}`;
        reserved.add(keyOf(pos));
      }

      const hasAnyContent = room.interiorCells.some((p) => grid[p.y][p.x] !== 'floor');
      if (!hasAnyContent && openInRoom.length > 0) {
        const pos = openInRoom[0];
        const m = pickFloorMonster();
        if (m) grid[pos.y][pos.x] = `monster:${m.id}`;
        reserved.add(keyOf(pos));
      }
    }

    // 16. Guarantee antidote if any poison monster spawned on this floor
    if (hasPoisonMonster && project.items.antidote) {
      placeOnCandidates(shuffledFreeRoom, 'item:antidote') ??
        placeOnCandidates(shuffledFreeAll, 'item:antidote');
    }

    const remaining2x2Walls = findAll2x2WallBlocks(grid, w, h).length;

    floorGrids[fNum] = grid;
    floorStairs[fNum] = {
      upStairPos: upStairTile ? { ...upStairTile } : null,
      downStairPos: { ...downStairTile },
      upStairs: upStairTile ? [{ ...upStairTile }] : [],
      downStairs: [{ ...downStairTile }],
    };
    floorMeta[fNum] = {
      corridorClearPass,
      corridorMonsterCount,
      stairInDeadEnd: stairInDeadEndUsed,
      roomCount: rooms.length,
      roomShapes: rooms.map((r) => r.shape),
      doorGuardedRooms,
      monsterGuardedRooms,
      mainCorridorLength: mainCorridorPath.length,
      downStairCount: 1,
      upStairCount: upStairTile ? 1 : 0,
      deadEndCount: deadEndCombos.length,
      deadEndCombos,
      remaining2x2Walls,
      hasLockedShopRoom,
      shopRoomShape,
      shopRoomGuardMonsters,
      shopRoomItemCount,
      equipmentRoomItemId,
      equipmentRoomGuardMonsterId,
    };

    if (upStairTile) {
      prevFloorUpStair = { ...upStairTile };
    }
  }

  return {
    runSeed,
    difficulty,
    floorGrids,
    floorStairs,
    floorMeta,
  };
}
