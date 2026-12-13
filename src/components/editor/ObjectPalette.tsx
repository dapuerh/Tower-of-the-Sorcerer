import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Flag,
  MousePointerClick,
  Pencil,
  Sparkles,
} from 'lucide-react';
import { findNpcPlacements, formatAppearConditionLabel } from '../../engine/events';
import { formatFloorLabel } from '../../engine/floorLabel';
import {
  BUILTIN_CELL_META,
  makeGateCellId,
  makeItemCellId,
  makeMonsterCellId,
  makeNpcCellId,
} from '../../engine/tileResolver';
import { useTowerStore } from '../../store/useTowerStore';
import type { CellId, EditorToolMode, IndependentEventTemplate } from '../../types/schema';
import { SpritePreview } from '../common/SpritePreview';

interface ObjectPaletteProps {
  onEditEvent: (npcId: string) => void;
}

export function ObjectPalette({ onEditEvent }: ObjectPaletteProps) {
  const project = useTowerStore((s) => s.project);
  const editorTool = useTowerStore((s) => s.editorTool);
  const setEditorTool = useTowerStore((s) => s.setEditorTool);
  const selectedEditorEventId = useTowerStore((s) => s.selectedEditorEventId);
  const setSelectedEditorEventId = useTowerStore((s) => s.setSelectedEditorEventId);

  const isPaintSelected = (cellId: CellId) =>
    editorTool.kind === 'paint' && editorTool.cellId === cellId;

  const isTemplateSelected = (template: IndependentEventTemplate) =>
    editorTool.kind === 'place_event_template' && editorTool.template === template;

  const selectPaint = (cellId: CellId) => setEditorTool({ kind: 'paint', cellId });
  const selectTemplate = (template: IndependentEventTemplate) =>
    setEditorTool({ kind: 'place_event_template', template });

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
  const independentEvents = Object.values(project.npcs ?? {});
  const npcPlacements = findNpcPlacements(project);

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
      className="rpg-panel flex w-full flex-col gap-3.5 rounded-lg p-3.5 lg:w-80 lg:shrink-0 lg:max-h-[680px] lg:overflow-y-auto"
    >
      <div className="border-b border-[#2b3344] pb-2">
        <h2 className="text-sm font-bold text-[#f2ca74]">物件調色盤 (Palette)</h2>
        <p className="mt-0.5 text-[11px] text-[#8d96a8]">
          左鍵繪製、右鍵擦除；雙擊畫布上的 NPC / 空白事件可直接編輯對話與變量
        </p>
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

      {/* Standalone NPC & Event Category */}
      <PaletteSection id="palette-section-npc" title="NPC 與獨立事件">
        <div className="flex flex-col gap-2">
          {/* Independent Event Placement Templates */}
          <div className="grid grid-cols-2 gap-1.5">
            <PaletteButton
              id="palette-npc-blank-event"
              active={isTemplateSelected('blank_event')}
              onClick={() => selectTemplate('blank_event')}
              spriteKey="event_blank"
              label="空白事件"
              subLabel="踩中觸發 · 獨立"
            />
            <PaletteButton
              id="palette-item-npc_shop"
              active={isPaintSelected('npc_shop')}
              onClick={() => selectPaint('npc_shop')}
              spriteKey={BUILTIN_CELL_META.npc_shop.spriteKey}
              label={BUILTIN_CELL_META.npc_shop.label}
              subLabel="商店 NPC"
            />
            <PaletteButton
              id="palette-npc-template-jack"
              active={isTemplateSelected('npc_jack')}
              onClick={() => selectTemplate('npc_jack')}
              spriteKey="npc_jack"
              label="傑克 (新事件)"
              subLabel="放置建立獨立 NPC"
            />
            <PaletteButton
              id="palette-npc-template-sage"
              active={isTemplateSelected('npc_prisoner')}
              onClick={() => selectTemplate('npc_prisoner')}
              spriteKey="npc_prisoner"
              label="賢者 (新事件)"
              subLabel="放置建立獨立 NPC"
            />
          </div>

          {/* Click-to-edit event tool */}
          <button
            id="palette-tool-edit-event"
            type="button"
            onClick={() => setEditorTool({ kind: 'edit_event' })}
            className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors ${
              editorTool.kind === 'edit_event'
                ? 'border-[#38bdf8] bg-[#38bdf8]/15 text-[#7dd3fc]'
                : 'border-[#293142] bg-[#12161f] text-[#cbd3e1] hover:border-[#42506b]'
            }`}
          >
            <MousePointerClick className="h-3.5 w-3.5 shrink-0 text-[#7dd3fc]" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">點擊地圖編輯 NPC / 事件</div>
              <div className="text-[10px] text-[#8d96a8]">點選地圖上的 NPC 或空白事件開啟編輯視窗</div>
            </div>
          </button>

          {/* Existing Independent NPCs & Blank Events List */}
          <div className="flex flex-col gap-1">
            <div className="text-[10px] font-semibold text-[#8d96a8]">
              專案獨立 NPC / 事件清單（共 {independentEvents.length} 個）
            </div>
            <div className="flex max-h-48 flex-col gap-1 overflow-y-auto pr-0.5">
              {independentEvents.map((npc) => {
                const cellId = makeNpcCellId(npc.id);
                const isBlank = npc.eventKind === 'blank_event';
                const locs = npcPlacements[npc.id] ?? [];
                const locLabel =
                  locs.length > 0
                    ? locs
                        .slice(0, 2)
                        .map((l) => `${formatFloorLabel(l.floorNumber, '/F', project)} (${l.pos.x},${l.pos.y})`)
                        .join(' · ')
                    : '尚未放置';
                const condLabel = formatAppearConditionLabel(npc.appearCondition);
                const active = isPaintSelected(cellId) || selectedEditorEventId === npc.id;

                return (
                  <div
                    key={npc.id}
                    id={`palette-npc-row-${npc.id}`}
                    className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 transition-colors ${
                      active
                        ? 'border-[#d8a94b] bg-[#d8a94b]/15'
                        : 'border-[#283041] bg-[#12161f] hover:border-[#42506b]'
                    }`}
                  >
                    <button
                      id={`palette-npc-${npc.id}`}
                      type="button"
                      onClick={() => {
                        setSelectedEditorEventId(npc.id);
                        selectPaint(cellId);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      title="選取後點擊地圖位置即可重新部署至該格（原本已部署的地圖位置將自動移除）"
                    >
                      {isBlank ? (
                        <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#38bdf8]/50 bg-[#0f2436] text-[#7dd3fc]">
                          <Sparkles className="h-3.5 w-3.5" />
                        </div>
                      ) : (
                        <SpritePreview spriteKey={npc.spriteKey} size={24} alt={npc.name} />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-xs font-semibold text-[#ebe4d3]">
                            {npc.name}
                          </span>
                          <span
                            className={`shrink-0 rounded px-1 py-0.2 text-[9px] font-bold ${
                              isBlank
                                ? 'bg-[#0f2b42] text-[#7dd3fc]'
                                : 'bg-[#2a2214] text-[#f2ca74]'
                            }`}
                          >
                            {isBlank ? '空白' : 'NPC'}
                          </span>
                        </div>
                        <div className="font-mono-num truncate text-[10px] text-[#8d96a8]">
                          {locLabel}
                        </div>
                        {condLabel && (
                          <div className="truncate text-[10px] font-medium text-[#d8b4fe]">
                            現身：{condLabel}
                          </div>
                        )}
                      </div>
                    </button>

                    <button
                      id={`palette-edit-npc-${npc.id}`}
                      type="button"
                      onClick={() => {
                        setSelectedEditorEventId(npc.id);
                        onEditEvent(npc.id);
                      }}
                      className="rpg-btn flex shrink-0 items-center gap-1 rounded px-2 py-1 text-[10px] font-semibold text-[#f2ca74] hover:border-[#d8a94b]"
                      title="編輯此獨立事件的對話、選項、變量增減與現身條件"
                    >
                      <Pencil className="h-3 w-3" />
                      編輯
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </PaletteSection>

      {/* Consumables & Equipment (Now cleanly separated from NPCs) */}
      <PaletteSection title="消耗品與裝備">
        <div className="grid grid-cols-2 gap-1.5">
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

function PaletteSection({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div id={id} className="flex flex-col gap-1.5">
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
        {subLabel && <div className="font-mono-num truncate text-[10px] text-[#8d96a8]">{subLabel}</div>}
      </div>
    </button>
  );
}
