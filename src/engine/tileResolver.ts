import type {
  CellId,
  IronGateDef,
  ItemDef,
  KeyColor,
  MonsterDef,
  NpcDef,
  TowerProjectData,
} from '../types/schema';
import { resolveGateDef } from './gates';

export type ResolvedCell =
  | { kind: 'floor'; cellId: CellId; label: string; spriteKey: string }
  | { kind: 'wall'; cellId: CellId; label: string; spriteKey: string }
  | { kind: 'stairs_up'; cellId: CellId; label: string; spriteKey: string }
  | { kind: 'stairs_down'; cellId: CellId; label: string; spriteKey: string }
  | { kind: 'door'; cellId: CellId; doorColor: KeyColor; label: string; spriteKey: string }
  | { kind: 'iron_gate'; cellId: CellId; gate: IronGateDef; label: string; spriteKey: string }
  | { kind: 'npc_shop'; cellId: CellId; label: string; spriteKey: string }
  | { kind: 'npc'; cellId: CellId; npc: NpcDef; label: string; spriteKey: string }
  | { kind: 'item'; cellId: CellId; item: ItemDef }
  | { kind: 'monster'; cellId: CellId; monster: MonsterDef }
  | { kind: 'unknown'; cellId: CellId; label: string };

export const WALL_CELL_IDS = new Set<CellId>([
  'wall',
  'wall_stone_2',
  'wall_stone_3',
  'wall_lava',
]);

export function isWallCellId(cellId: CellId | undefined): boolean {
  return cellId !== undefined && WALL_CELL_IDS.has(cellId);
}

export const BUILTIN_CELL_META: Record<
  string,
  { label: string; spriteKey: string; color: string }
> = {
  floor: { label: '石磚地板', spriteKey: 'tile_floor', color: '#2b3240' },
  wall: { label: '地牢石牆', spriteKey: 'tile_wall', color: '#4f5869' },
  wall_stone_2: { label: '石牆 2（魔王城牆）', spriteKey: 'tile_wall_2', color: '#4b3f63' },
  wall_stone_3: { label: '石牆 3（深淵岩牆）', spriteKey: 'tile_wall_3', color: '#3b242c' },
  wall_lava: { label: '熔岩牆', spriteKey: 'tile_wall_lava', color: '#d9481e' },
  stairs_up: { label: '上樓梯', spriteKey: 'tile_stairs_up', color: '#d8a94b' },
  stairs_down: { label: '下樓梯', spriteKey: 'tile_stairs_down', color: '#8fa3bf' },
  door_yellow: { label: '黃門', spriteKey: 'door_yellow', color: '#f0c239' },
  door_blue: { label: '藍門', spriteKey: 'door_blue', color: '#4c9ef0' },
  door_red: { label: '紅門', spriteKey: 'door_red', color: '#e05252' },
  gate_iron: { label: '鐵門閘', spriteKey: 'gate_iron', color: '#94a3b8' },
  npc_shop: { label: '金幣商店', spriteKey: 'npc_shop', color: '#e5b85c' },
};

export function makeItemCellId(itemId: string): CellId {
  return `item:${itemId}`;
}

export function makeMonsterCellId(monsterId: string): CellId {
  return `monster:${monsterId}`;
}

export function makeGateCellId(gateId: string): CellId {
  return `gate:${gateId}`;
}

export function makeNpcCellId(npcId: string): CellId {
  return `npc:${npcId}`;
}

export function resolveCell(
  cellId: CellId,
  project: Pick<TowerProjectData, 'monsters' | 'items' | 'gates' | 'npcs'>,
): ResolvedCell {
  switch (cellId) {
    case 'floor':
      return { kind: 'floor', cellId, label: '石磚地板', spriteKey: 'tile_floor' };
    case 'wall':
      return { kind: 'wall', cellId, label: '地牢石牆', spriteKey: 'tile_wall' };
    case 'wall_stone_2':
      return { kind: 'wall', cellId, label: '石牆 2（魔王城牆）', spriteKey: 'tile_wall_2' };
    case 'wall_stone_3':
      return { kind: 'wall', cellId, label: '石牆 3（深淵岩牆）', spriteKey: 'tile_wall_3' };
    case 'wall_lava':
      return { kind: 'wall', cellId, label: '熔岩牆', spriteKey: 'tile_wall_lava' };
    case 'stairs_up':
      return { kind: 'stairs_up', cellId, label: '上樓梯', spriteKey: 'tile_stairs_up' };
    case 'stairs_down':
      return { kind: 'stairs_down', cellId, label: '下樓梯', spriteKey: 'tile_stairs_down' };
    case 'door_yellow':
      return { kind: 'door', cellId, doorColor: 'yellow', label: '黃門', spriteKey: 'door_yellow' };
    case 'door_blue':
      return { kind: 'door', cellId, doorColor: 'blue', label: '藍門', spriteKey: 'door_blue' };
    case 'door_red':
      return { kind: 'door', cellId, doorColor: 'red', label: '紅門', spriteKey: 'door_red' };
    case 'npc_shop':
      return { kind: 'npc_shop', cellId, label: '金幣商店', spriteKey: 'npc_shop' };
    default:
      break;
  }

  if (cellId === 'gate_iron' || cellId.startsWith('gate:')) {
    const gate = resolveGateDef(cellId, project);
    if (gate) {
      return {
        kind: 'iron_gate',
        cellId,
        gate,
        label: gate.name,
        spriteKey: gate.spriteKey || 'gate_iron',
      };
    }
  }

  if (cellId.startsWith('npc:')) {
    const npcId = cellId.slice(4);
    const npc = project.npcs?.[npcId];
    if (npc) {
      return {
        kind: 'npc',
        cellId,
        npc,
        label: npc.name,
        spriteKey:
          npc.eventKind === 'blank_event'
            ? 'event_blank'
            : npc.spriteKey || 'npc_prisoner',
      };
    }
  }

  if (cellId.startsWith('item:')) {
    const itemId = cellId.slice(5);
    const item = project.items[itemId];
    if (item) {
      return { kind: 'item', cellId, item };
    }
  }

  if (cellId.startsWith('monster:')) {
    const monsterId = cellId.slice(8);
    const monster = project.monsters[monsterId];
    if (monster) {
      return { kind: 'monster', cellId, monster };
    }
  }

  // Fallback support for unprefixed IDs if user imports hand-edited JSON
  if (project.items[cellId]) {
    return { kind: 'item', cellId, item: project.items[cellId] };
  }
  if (project.monsters[cellId]) {
    return { kind: 'monster', cellId, monster: project.monsters[cellId] };
  }

  return { kind: 'unknown', cellId, label: `未知物件 (${cellId})` };
}

export function getDoorKeyLabel(color: KeyColor): string {
  switch (color) {
    case 'yellow':
      return '黃鑰匙';
    case 'blue':
      return '藍鑰匙';
    case 'red':
      return '紅鑰匙';
  }
}
