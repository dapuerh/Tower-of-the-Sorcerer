import { ArrowDownToLine, ArrowUpFromLine, Flag } from 'lucide-react';
import {
  BUILTIN_CELL_META,
  makeGateCellId,
  makeItemCellId,
  makeMonsterCellId,
  makeNpcCellId,
} from '../../engine/tileResolver';
import { useTowerStore } from '../../store/useTowerStore';
import type { CellId, EditorToolMode } from '../../types/schema';
import { SpritePreview } from '../common/SpritePreview';

export function ObjectPalette() {
  const project = useTowerStore((s) => s.project);
  const editorTool = useTowerStore((s) => s.editorTool);
  const setEditorTool = useTowerStore((s) => s.setEditorTool);

  const isPaintSelected = (cellId: CellId) =>
    editorTool.kind === 'paint' && editorTool.cellId === cellId;

  const selectPaint = (cellId: CellId) => setEditorTool({ kind: 'paint', cellId });

  const terrainIds: CellId[] = [
    'floor',
    'wall',
    'wall_stone_2',
    'wall_stone_3',
    'wall_lava',
    'stairs_up',
    'stairs_down',
  ];
  const doorIds: CellId[] = ['door_yellow', 'door_blue', 'door_red', 'gate_iron'];

  const customGates = Object.values(project.gates ?? {}).filter((g) => g.id !== 'gate_iron');
  const storyNpcs = Object.values(project.npcs ?? {});

  const allItems = Object.values(project.items);
  const keyItems = allItems.filter((i) => i.category === 'key');
  const consumableAndEquipItems = allItems.filter((i) => i.category !== 'key');
  const monsters = Object.values(project.monsters);

  const markerTools: { tool: EditorToolMode; label: string; hint: string; icon: React.ReactNode }[] = [
    {
      tool: { kind: 'set_start' },
      label: '設為主出生點',
      hint: '開局初始座標',
      icon: <Flag className="h-4 w-4 text-[#44b878]" />,
    },
    {
      tool: { kind: 'set_up_stair' },
      label: '上樓梯落點',
      hint: '從上層下樓落點',
      icon: <ArrowUpFromLine className="h-4 w-4 text-[#f2ca74]" />,
    },
    {
      tool: { kind: 'set_down_stair' },
      label: '下樓梯落點',
      hint: '從下層上樓落點',
      icon: <ArrowDownToLine className="h-4 w-4 text-[#8fc2f7]" />,
    },
  ];

  return (
    <aside
      id="editor-object-palette"
      className="rpg-panel flex w-full flex-col gap-3.5 rounded-lg p-3.5 lg:w-80 lg:shrink-0 lg:max-h-[640px] lg:overflow-y-auto"
    >
      <div className="border-b border-[#2b3344] pb-2">
        <h2 className="text-sm font-bold text-[#f2ca74]">物件調色盤 (Palette)</h2>
        <p className="mt-0.5 text-[11px] text-[#8d96a8]">左鍵點擊或拖曳繪製，右鍵擦除為地板</p>
      </div>

      {/* Terrain */}
      <PaletteSection title="基礎地形">
        <div className="grid grid-cols-2 gap-1.5">
          {terrainIds.map((id) => {
            const meta = BUILTIN_CELL_META[id];
            return (
              <PaletteButton
                key={id}
                id={`palette-item-${id}`}
                active={isPaintSelected(id)}
                onClick={() => selectPaint(id)}
                spriteKey={meta.spriteKey}
                label={meta.label}
              />
            );
          })}
        </div>
      </PaletteSection>

      {/* Doors, Iron Gates & Keys */}
      <PaletteSection title="門、鐵門閘與鑰匙">
        <div className="grid grid-cols-2 gap-1.5">
          {doorIds.map((id) => {
            const meta = BUILTIN_CELL_META[id];
            return (
              <PaletteButton
                key={id}
                id={`palette-item-${id}`}
                active={isPaintSelected(id)}
                onClick={() => selectPaint(id)}
                spriteKey={meta.spriteKey}
                label={meta.label}
              />
            );
          })}
          {customGates.map((gate) => {
            const cellId = makeGateCellId(gate.id);
            return (
              <PaletteButton
                key={gate.id}
                id={`palette-gate-${gate.id}`}
                active={isPaintSelected(cellId)}
                onClick={() => selectPaint(cellId)}
                spriteKey={gate.spriteKey}
                label={gate.name}
              />
            );
          })}
          {keyItems.map((item) => {
            const cellId = makeItemCellId(item.id);
            return (
              <PaletteButton
                key={item.id}
                id={`palette-item-${item.id}`}
                active={isPaintSelected(cellId)}
                onClick={() => selectPaint(cellId)}
                spriteKey={item.spriteKey}
                tintColor={item.color}
                label={item.name}
              />
            );
          })}
        </div>
      </PaletteSection>

      {/* Consumables & Equipment */}
      <PaletteSection title="消耗品、裝備與 NPC">
        <div className="grid grid-cols-2 gap-1.5">
          {storyNpcs.map((npc) => {
            const cellId = makeNpcCellId(npc.id);
            return (
              <PaletteButton
                key={npc.id}
                id={`palette-npc-${npc.id}`}
                active={isPaintSelected(cellId)}
                onClick={() => selectPaint(cellId)}
                spriteKey={npc.spriteKey}
                label={npc.name}
              />
            );
          })}
          {consumableAndEquipItems.map((item) => {
            const cellId = makeItemCellId(item.id);
            return (
              <PaletteButton
                key={item.id}
                id={`palette-item-${item.id}`}
                active={isPaintSelected(cellId)}
                onClick={() => selectPaint(cellId)}
                spriteKey={item.spriteKey}
                tintColor={item.color}
                label={item.name}
              />
            );
          })}
          <PaletteButton
            id="palette-item-npc_shop"
            active={isPaintSelected('npc_shop')}
            onClick={() => selectPaint('npc_shop')}
            spriteKey={BUILTIN_CELL_META.npc_shop.spriteKey}
            label={BUILTIN_CELL_META.npc_shop.label}
          />
        </div>
      </PaletteSection>

      {/* Dynamic Monsters from Monster Manager */}
      <PaletteSection title={`怪物（動態同步 · ${monsters.length} 種）`}>
        <div className="grid grid-cols-2 gap-1.5">
          {monsters.map((monster) => {
            const cellId = makeMonsterCellId(monster.id);
            return (
              <PaletteButton
                key={monster.id}
                id={`palette-monster-${monster.id}`}
                active={isPaintSelected(cellId)}
                onClick={() => selectPaint(cellId)}
                spriteKey={monster.spriteKey}
                assetKey={monster.id}
                tintColor={monster.color}
                label={monster.name}
                subLabel={`HP ${monster.hp}`}
              />
            );
          })}
        </div>
      </PaletteSection>

      {/* Coordinate Markers */}
      <PaletteSection title="出生點與樓梯落點標記">
        <div className="flex flex-col gap-1.5">
          {markerTools.map((m) => {
            const active = editorTool.kind === m.tool.kind;
            return (
              <button
                key={m.tool.kind}
                id={`palette-tool-${m.tool.kind}`}
                type="button"
                onClick={() => setEditorTool(m.tool)}
                className={`flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-left text-xs transition-colors ${
                  active
                    ? 'border-[#d8a94b] bg-[#d8a94b]/15 text-[#f2ca74]'
                    : 'border-[#293142] bg-[#12161f] text-[#cbd3e1] hover:border-[#42506b]'
                }`}
              >
                {m.icon}
                <div>
                  <div className="font-semibold">{m.label}</div>
                  <div className="text-[10px] text-[#8d96a8]">{m.hint}</div>
                </div>
              </button>
            );
          })}
        </div>
      </PaletteSection>
    </aside>
  );
}

function PaletteSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="text-[11px] font-semibold tracking-wider text-[#98a1b2]">{title}</div>
      {children}
    </div>
  );
}

function PaletteButton({
  id,
  active,
  onClick,
  spriteKey,
  assetKey,
  tintColor,
  label,
  subLabel,
}: {
  id: string;
  active: boolean;
  onClick: () => void;
  spriteKey: string;
  assetKey?: string;
  tintColor?: string;
  label: string;
  subLabel?: string;
}) {
  return (
    <button
      id={id}
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-left transition-colors ${
        active
          ? 'border-[#d8a94b] bg-[#d8a94b]/18 text-[#f2ca74]'
          : 'border-[#283041] bg-[#12161f] text-[#d3dbe8] hover:border-[#42506b]'
      }`}
    >
      <SpritePreview
        spriteKey={spriteKey}
        assetKey={assetKey}
        size={24}
        tintColor={tintColor}
        alt={label}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium">{label}</div>
        {subLabel && <div className="font-mono-num text-[10px] text-[#8d96a8]">{subLabel}</div>}
      </div>
    </button>
  );
}
