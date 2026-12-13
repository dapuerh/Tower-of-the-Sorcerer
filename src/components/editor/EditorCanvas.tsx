import { useEffect, useRef, useState } from 'react';
import { Lock, Pencil, Sparkles } from 'lucide-react';
import { formatAppearConditionLabel } from '../../engine/events';
import { formatFloorLabel, isFloorLockedByRandomMode } from '../../engine/floorLabel';
import { resolveCell } from '../../engine/tileResolver';
import { useSpriteAnimFrame } from '../../graphics/spriteAnimation';
import { spriteRegistry } from '../../graphics/spriteRegistry';
import { useTowerStore } from '../../store/useTowerStore';
import type { GridPos } from '../../types/schema';

interface EditorCanvasProps {
  onEditEvent: (npcId: string) => void;
}

export function EditorCanvas({ onEditEvent }: EditorCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const project = useTowerStore((s) => s.project);
  const editingFloorNumber = useTowerStore((s) => s.editingFloorNumber);
  const editorTool = useTowerStore((s) => s.editorTool);
  const paintCell = useTowerStore((s) => s.paintCell);
  const placeIndependentEvent = useTowerStore((s) => s.placeIndependentEvent);
  const setStartPos = useTowerStore((s) => s.setStartPos);
  const setFloorStairPos = useTowerStore((s) => s.setFloorStairPos);
  const selectedEditorEventId = useTowerStore((s) => s.selectedEditorEventId);
  const setSelectedEditorEventId = useTowerStore((s) => s.setSelectedEditorEventId);

  const [hoverPos, setHoverPos] = useState<GridPos | null>(null);
  const [assetVersion, setAssetVersion] = useState(0);
  const dragButtonRef = useRef<number | null>(null);
  const animFrame = useSpriteAnimFrame(true);

  useEffect(() => {
    return spriteRegistry.subscribe(() => setAssetVersion((v) => v + 1));
  }, []);

  const floorDef =
    project.floors.find((f) => f.floorNumber === editingFloorNumber) ?? project.floors[0];
  const grid = floorDef?.grid;
  const isLocked = floorDef ? isFloorLockedByRandomMode(project, floorDef.floorNumber) : false;
  const gridHeight = grid?.length ?? project.config.gridHeight;
  const gridWidth = grid?.[0]?.length ?? project.config.gridWidth;
  const TILE_SIZE = Math.max(gridWidth, gridHeight) >= 15 ? 36 : 44;
  const logicalWidth = gridWidth * TILE_SIZE;
  const logicalHeight = gridHeight * TILE_SIZE;

  useEffect(() => {
    const handleWindowMouseUp = () => {
      dragButtonRef.current = null;
    };
    window.addEventListener('mouseup', handleWindowMouseUp);
    return () => window.removeEventListener('mouseup', handleWindowMouseUp);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !grid || !floorDef) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== logicalWidth * dpr || canvas.height !== logicalHeight * dpr) {
      canvas.width = logicalWidth * dpr;
      canvas.height = logicalHeight * dpr;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.imageSmoothingEnabled = false;

    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        spriteRegistry.draw(ctx, 'tile_floor', px, py, TILE_SIZE);

        const resolved = resolveCell(grid[y][x], project);
        if (
          resolved.kind === 'wall' ||
          resolved.kind === 'stairs_up' ||
          resolved.kind === 'stairs_down' ||
          resolved.kind === 'door' ||
          resolved.kind === 'iron_gate'
        ) {
          spriteRegistry.draw(ctx, resolved.spriteKey, px, py, TILE_SIZE);
        } else if (resolved.kind === 'npc_shop') {
          spriteRegistry.draw(
            ctx,
            resolved.spriteKey,
            px,
            py,
            TILE_SIZE,
            undefined,
            resolved.spriteKey,
            animFrame,
          );
        } else if (resolved.kind === 'npc') {
          spriteRegistry.draw(
            ctx,
            resolved.spriteKey,
            px,
            py,
            TILE_SIZE,
            undefined,
            resolved.npc.eventKind === 'blank_event' ? undefined : resolved.spriteKey,
            resolved.npc.eventKind === 'blank_event' ? 0 : animFrame,
          );
          if (resolved.npc.appearCondition) {
            drawCornerPill(ctx, px, py, TILE_SIZE, '條件', '#d8b4fe', 'rgba(59, 7, 100, 0.92)');
          } else if (resolved.npc.eventKind === 'blank_event') {
            drawCornerPill(ctx, px, py, TILE_SIZE, '事件', '#7dd3fc', 'rgba(12, 42, 66, 0.92)');
          }
          if (selectedEditorEventId && resolved.npc.id === selectedEditorEventId) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
          }
        } else if (resolved.kind === 'item') {
          spriteRegistry.draw(ctx, resolved.item.spriteKey, px, py, TILE_SIZE, resolved.item.color);
        } else if (resolved.kind === 'monster') {
          spriteRegistry.draw(
            ctx,
            resolved.monster.spriteKey,
            px,
            py,
            TILE_SIZE,
            resolved.monster.color,
            resolved.monster.id,
            animFrame,
          );
        }

        // Subtle editor grid line
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      }
    }

    // Draw Start Pos Marker
    if (project.config.startFloor === floorDef.floorNumber) {
      drawMarkerBadge(ctx, project.config.startPos, '起點', '#44b878', 'top', TILE_SIZE);
    }

    // Draw upStairPos & downStairPos markers
    if (floorDef.upStairPos) {
      drawMarkerBadge(ctx, floorDef.upStairPos, '↑落點', '#f2ca74', 'bottom', TILE_SIZE);
    }
    if (floorDef.downStairPos) {
      drawMarkerBadge(ctx, floorDef.downStairPos, '↓落點', '#6eb4fa', 'bottom', TILE_SIZE);
    }

    // Hover highlight
    if (hoverPos) {
      ctx.strokeStyle = '#f2ca74';
      ctx.lineWidth = 2;
      ctx.strokeRect(
        hoverPos.x * TILE_SIZE + 1,
        hoverPos.y * TILE_SIZE + 1,
        TILE_SIZE - 2,
        TILE_SIZE - 2,
      );
    }

    ctx.restore();
  }, [
    grid,
    floorDef,
    project,
    hoverPos,
    gridWidth,
    gridHeight,
    logicalWidth,
    logicalHeight,
    assetVersion,
    TILE_SIZE,
    animFrame,
    selectedEditorEventId,
  ]);

  const getCellFromEvent = (e: React.MouseEvent<HTMLCanvasElement>): GridPos | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const scaleX = logicalWidth / rect.width;
    const scaleY = logicalHeight / rect.height;
    const x = Math.floor(((e.clientX - rect.left) * scaleX) / TILE_SIZE);
    const y = Math.floor(((e.clientY - rect.top) * scaleY) / TILE_SIZE);
    if (x < 0 || x >= gridWidth || y < 0 || y >= gridHeight) return null;
    return { x, y };
  };

  const applyAtCell = (pos: GridPos, button: number, isDrag = false) => {
    if (!floorDef || isLocked) return;

    // Right click always erases to 'floor'
    if (button === 2) {
      paintCell(floorDef.floorNumber, pos.x, pos.y, 'floor');
      return;
    }

    if (editorTool.kind === 'edit_event') {
      if (isDrag || !grid) return;
      const cellId = grid[pos.y]?.[pos.x];
      if (cellId && cellId.startsWith('npc:')) {
        const npcId = cellId.slice(4);
        if (project.npcs?.[npcId]) {
          setSelectedEditorEventId(npcId);
          onEditEvent(npcId);
        }
      }
      return;
    }

    if (editorTool.kind === 'place_event_template') {
      // Only place ONE independent event per click (prevent drag-spamming dozens of events)
      if (isDrag) return;
      const created = placeIndependentEvent(
        floorDef.floorNumber,
        pos.x,
        pos.y,
        editorTool.template,
      );
      if (created) {
        setSelectedEditorEventId(created.id);
      }
      return;
    }

    if (editorTool.kind === 'paint') {
      // Prevent drag-spamming independent NPC clones across multiple tiles
      if (isDrag && editorTool.cellId.startsWith('npc:')) return;
      paintCell(floorDef.floorNumber, pos.x, pos.y, editorTool.cellId);
    } else if (editorTool.kind === 'set_start') {
      setStartPos(floorDef.floorNumber, pos);
    } else if (editorTool.kind === 'set_up_stair') {
      setFloorStairPos(floorDef.floorNumber, 'upStairPos', pos);
    } else if (editorTool.kind === 'set_down_stair') {
      setFloorStairPos(floorDef.floorNumber, 'downStairPos', pos);
    }
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (isLocked) return;
    const pos = getCellFromEvent(e);
    if (!pos) return;
    dragButtonRef.current = e.button;
    applyAtCell(pos, e.button, false);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getCellFromEvent(e);
    setHoverPos(pos);
    if (pos && dragButtonRef.current !== null) {
      if (dragButtonRef.current === 2 || editorTool.kind === 'paint') {
        applyAtCell(pos, dragButtonRef.current, true);
      }
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isLocked || !grid) return;
    const pos = getCellFromEvent(e);
    if (!pos) return;
    const cellId = grid[pos.y]?.[pos.x];
    if (cellId && cellId.startsWith('npc:')) {
      const npcId = cellId.slice(4);
      if (project.npcs?.[npcId]) {
        setSelectedEditorEventId(npcId);
        onEditEvent(npcId);
      }
    }
  };

  const hoveredLabel = (() => {
    if (!hoverPos || !grid) return '將游標移至畫布查看座標與物件';
    const resolved = resolveCell(grid[hoverPos.y][hoverPos.x], project);
    const name =
      resolved.kind === 'item'
        ? resolved.item.name
        : resolved.kind === 'monster'
          ? resolved.monster.name
          : resolved.kind === 'npc'
            ? `${resolved.npc.name}${resolved.npc.eventKind === 'blank_event' ? '（空白事件）' : '（獨立 NPC）'}`
            : resolved.label;
    return `座標 (${hoverPos.x}, ${hoverPos.y}) · 當前物件：${name}`;
  })();

  const selectedEvent = selectedEditorEventId ? project.npcs?.[selectedEditorEventId] : null;
  const selectedCondLabel = selectedEvent
    ? formatAppearConditionLabel(selectedEvent.appearCondition)
    : '';

  return (
    <div className="flex flex-1 flex-col items-center gap-3">
      <div className="rpg-panel-brass relative rounded-lg p-2">
        <canvas
          id="editor-map-canvas"
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onDoubleClick={handleDoubleClick}
          onMouseLeave={() => setHoverPos(null)}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            width: `min(100%, ${logicalWidth}px)`,
            aspectRatio: `${gridWidth} / ${gridHeight}`,
          }}
          className={`pixelated block rounded border border-[#2a3142] select-none ${
            isLocked
              ? 'cursor-not-allowed opacity-45 grayscale-[35%]'
              : editorTool.kind === 'edit_event'
                ? 'cursor-pointer'
                : 'cursor-crosshair'
          }`}
        />
        {isLocked && floorDef && (
          <div
            id="editor-floor-locked-overlay"
            className="pointer-events-none absolute inset-2 flex items-center justify-center rounded"
          >
            <div className="flex max-w-[320px] flex-col items-center gap-1.5 rounded-lg border border-[#b88a34]/70 bg-[#0c0e13]/90 px-4 py-3 text-center shadow-2xl">
              <Lock className="h-6 w-6 text-[#f2ca74]" />
              <div className="text-sm font-bold text-[#f2ca74]">
                {formatFloorLabel(floorDef.floorNumber, '/F', project)} 已鎖定
              </div>
              <div className="text-[11px] leading-relaxed text-[#b8c0cf]">
                已啟用隨機生成模式，此樓層由系統每局隨機生成，不允許編輯。僅 0/F、25/F、最頂層、最底層可編輯。
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Selected Independent NPC / Blank Event Quick Action Bar */}
      {selectedEvent && (
        <div
          id="editor-selected-event-bar"
          className="rpg-panel flex w-full max-w-[560px] flex-wrap items-center justify-between gap-2 rounded-md border border-[#38bdf8]/45 px-3 py-2 text-xs"
        >
          <div className="flex min-w-0 items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#7dd3fc]" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 font-bold text-[#ebe4d3]">
                <span>已選取獨立事件：{selectedEvent.name}</span>
                <span className="rounded bg-[#13293d] px-1.5 py-0.5 text-[10px] text-[#7dd3fc]">
                  {selectedEvent.eventKind === 'blank_event' ? '空白事件' : 'NPC'}
                </span>
                {selectedCondLabel && (
                  <span className="rounded bg-[#2a153d] px-1.5 py-0.5 text-[10px] text-[#d8b4fe]">
                    現身：{selectedCondLabel}
                  </span>
                )}
              </div>
              <div className="text-[10px] text-[#8d96a8]">
                對話段數：{selectedEvent.dialogues?.length ?? (selectedEvent.dialogue ? 1 : 0)} · 雙擊畫布格或點擊右側按鈕編輯
              </div>
            </div>
          </div>
          <button
            id="btn-edit-selected-event"
            type="button"
            onClick={() => onEditEvent(selectedEvent.id)}
            className="rpg-btn-gold flex shrink-0 items-center gap-1 rounded-md px-3 py-1.5 text-xs font-bold"
          >
            <Pencil className="h-3.5 w-3.5" />
            編輯對話 / 選項 / 變量
          </button>
        </div>
      )}

      <div className="rpg-inset flex w-full max-w-[560px] flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 text-xs text-[#b8c0cf]">
        <span id="editor-hover-info" className="font-mono-num">
          {hoveredLabel}
        </span>
        <span className="text-[11px] text-[#7fe3ab]">所有修改已自動暫存並即時連動至遊玩窗口</span>
      </div>
    </div>
  );
}

function drawCornerPill(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  tileSize: number,
  label: string,
  color: string,
  bg: string,
) {
  ctx.font = '700 8px "Noto Sans TC", sans-serif';
  const tw = ctx.measureText(label).width;
  const bw = tw + 4;
  const bh = 11;
  const bx = px + tileSize - bw - 1;
  const by = py + 1;
  ctx.fillStyle = bg;
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 2, by + bh / 2 + 0.5);
}

function drawMarkerBadge(
  ctx: CanvasRenderingContext2D,
  pos: GridPos,
  label: string,
  color: string,
  position: 'top' | 'bottom',
  tileSize: number,
) {
  const px = pos.x * tileSize;
  const py = pos.y * tileSize;

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 2, py + 2, tileSize - 4, tileSize - 4);

  ctx.font = '700 9px "Noto Sans TC", sans-serif';
  const tw = ctx.measureText(label).width;
  const bw = tw + 6;
  const bh = 13;
  const bx = px + 2;
  const by = position === 'top' ? py + 2 : py + tileSize - bh - 2;

  ctx.fillStyle = 'rgba(11, 14, 21, 0.9)';
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + 3, by + bh / 2 + 0.5);
}
