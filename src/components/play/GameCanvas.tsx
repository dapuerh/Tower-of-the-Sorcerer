import { useEffect, useRef, useState } from 'react';
import { calculateCombat } from '../../engine/combat';
import { isNpcVisible } from '../../engine/events';
import { resolveCell } from '../../engine/tileResolver';
import { useSpriteAnimFrame } from '../../graphics/spriteAnimation';
import { spriteRegistry } from '../../graphics/spriteRegistry';
import { useTowerStore } from '../../store/useTowerStore';
import type { GridPos } from '../../types/schema';

interface GameCanvasProps {
  compact?: boolean;
}

export function GameCanvas({ compact = false }: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const project = useTowerStore((s) => s.project);
  const runtime = useTowerStore((s) => s.runtime);
  const effects = useTowerStore((s) => s.effects);
  const combatFlash = useTowerStore((s) => s.combatFlash);
  const moveHero = useTowerStore((s) => s.moveHero);

  const [hoverPos, setHoverPos] = useState<GridPos | null>(null);
  const [tick, setTick] = useState(0);
  const animFrame = useSpriteAnimFrame(true);

  useEffect(() => {
    return spriteRegistry.subscribe(() => setTick((t) => t + 1));
  }, []);

  const currentGrid = runtime.floorGrids[runtime.currentFloor];
  const gridHeight = currentGrid?.length ?? project.config.gridHeight;
  const gridWidth = currentGrid?.[0]?.length ?? project.config.gridWidth;
  const TILE_SIZE = Math.max(gridWidth, gridHeight) >= 15 ? 36 : 44;
  const logicalWidth = gridWidth * TILE_SIZE;
  const logicalHeight = gridHeight * TILE_SIZE;

  // Lightweight animation loop only while effects or combat flash are active
  useEffect(() => {
    const hasActive =
      effects.some((e) => Date.now() - e.createdAt < 900) ||
      (combatFlash !== null && Date.now() < combatFlash.until);

    if (!hasActive) return;

    const timer = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 40);
    return () => window.clearInterval(timer);
  }, [effects, combatFlash]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentGrid) return;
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

    const now = Date.now();

    // 1. Render all cells
    for (let y = 0; y < gridHeight; y++) {
      for (let x = 0; x < gridWidth; x++) {
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        // Always draw floor base first
        spriteRegistry.draw(ctx, 'tile_floor', px, py, TILE_SIZE);

        const cellId = currentGrid[y][x];
        const resolved = resolveCell(cellId, project);

        if (resolved.kind === 'wall') {
          spriteRegistry.draw(ctx, resolved.spriteKey, px, py, TILE_SIZE);
        } else if (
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
          // 未達現身條件或屬於空白事件時，遊玩畫面不繪製圖示（僅顯示底層地板）
          if (resolved.npc.eventKind !== 'blank_event' && isNpcVisible(resolved.npc, runtime)) {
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

          // Tiny Boss crown/border indicator or trait dot
          if (resolved.monster.isBoss) {
            ctx.strokeStyle = '#f2ca74';
            ctx.lineWidth = 2;
            ctx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          }

          // Quick visual lethality badge on bottom-right corner (only shown after acquiring Monster Book!)
          if (runtime.hero.tools?.monsterBook) {
            const combat = calculateCombat(runtime.hero, resolved.monster);
            const badgeText = !combat.canDefeat
              ? combat.reason === 'cannot_pierce'
                ? '×'
                : '!'
              : String(combat.totalHpLoss);
            const badgeColor = !combat.canDefeat
              ? '#e05353'
              : combat.totalHpLoss === 0
                ? '#44b878'
                : '#f2ca74';

            ctx.font = '700 10px "JetBrains Mono", monospace';
            const textWidth = ctx.measureText(badgeText).width;
            const bw = Math.max(14, textWidth + 6);
            const bh = 13;
            ctx.fillStyle = 'rgba(10, 13, 19, 0.86)';
            ctx.fillRect(px + TILE_SIZE - bw - 1, py + TILE_SIZE - bh - 1, bw, bh);
            ctx.fillStyle = badgeColor;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(badgeText, px + TILE_SIZE - 3, py + TILE_SIZE - 2);
          }
        }
      }
    }

    // 2. Adjacent clickable tile hover highlight
    if (hoverPos) {
      const dist =
        Math.abs(hoverPos.x - runtime.hero.pos.x) + Math.abs(hoverPos.y - runtime.hero.pos.y);
      if (dist === 1) {
        ctx.strokeStyle = 'rgba(242, 202, 116, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(
          hoverPos.x * TILE_SIZE + 2,
          hoverPos.y * TILE_SIZE + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4,
        );
      }
    }

    // 3. Draw Hero (4-direction facing: down / left / right / up)
    const hx = runtime.hero.pos.x * TILE_SIZE;
    const hy = runtime.hero.pos.y * TILE_SIZE;
    spriteRegistry.draw(ctx, `hero_${runtime.hero.facing}`, hx, hy, TILE_SIZE, undefined, 'hero');

    // 4. Combat hit flash
    if (combatFlash && combatFlash.floor === runtime.currentFloor && now < combatFlash.until) {
      const alpha = (combatFlash.until - now) / 220;
      ctx.fillStyle = `rgba(255, 224, 150, ${alpha * 0.6})`;
      ctx.fillRect(
        combatFlash.pos.x * TILE_SIZE,
        combatFlash.pos.y * TILE_SIZE,
        TILE_SIZE,
        TILE_SIZE,
      );
    }

    // 5. Floating combat / pickup text effects
    for (const eff of effects) {
      if (eff.floor !== runtime.currentFloor) continue;
      const age = now - eff.createdAt;
      if (age < 0 || age > 900) continue;

      const progress = age / 900;
      const fx = eff.pos.x * TILE_SIZE + TILE_SIZE / 2;
      const fy = eff.pos.y * TILE_SIZE + 10 - progress * 22;

      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress * 0.9);
      ctx.font = '700 12px "JetBrains Mono", "Noto Sans TC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(10, 12, 18, 0.95)';
      ctx.strokeText(eff.text, fx, fy);
      ctx.fillStyle = eff.color;
      ctx.fillText(eff.text, fx, fy);
      ctx.restore();
    }

    ctx.restore();
  }, [currentGrid, project, runtime, hoverPos, effects, combatFlash, gridWidth, gridHeight, logicalWidth, logicalHeight, tick, animFrame]);

  const getCellFromMouseEvent = (e: React.MouseEvent<HTMLCanvasElement>): GridPos | null => {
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

  const handleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const cell = getCellFromMouseEvent(e);
    if (!cell) return;
    const dx = cell.x - runtime.hero.pos.x;
    const dy = cell.y - runtime.hero.pos.y;
    if (Math.abs(dx) + Math.abs(dy) === 1) {
      moveHero(dx, dy);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    setHoverPos(getCellFromMouseEvent(e));
  };

  // Tooltip preview for hovered monster or item
  const hoveredInfo = (() => {
    if (!hoverPos || !currentGrid) return null;
    const cellId = currentGrid[hoverPos.y]?.[hoverPos.x];
    if (!cellId) return null;
    const resolved = resolveCell(cellId, project);
    if (resolved.kind === 'monster') {
      if (!runtime.hero.tools?.monsterBook) {
        return `${resolved.monster.name} —（取得【怪物圖鑑】後可查看數值與預期損血）`;
      }
      const c = calculateCombat(runtime.hero, resolved.monster);
      return `${resolved.monster.name} — HP ${resolved.monster.hp} / ATK ${resolved.monster.atk} / DEF ${resolved.monster.def}｜${
        !c.canDefeat
          ? c.reason === 'cannot_pierce'
            ? '無法破防'
            : `血量不足 (預計 -${c.totalHpLoss})`
          : `預計損血 ${c.totalHpLoss}`
      }`;
    }
    if (resolved.kind === 'item') {
      return `${resolved.item.name} — ${resolved.item.description}`;
    }
    if (resolved.kind !== 'floor' && resolved.kind !== 'wall') {
      return resolved.label;
    }
    return null;
  })();

  return (
    <div className={`flex flex-col items-center ${compact ? 'w-full' : 'gap-2'}`}>
      <div
        className={`rpg-panel-brass relative rounded-lg ${compact ? 'w-full p-1.5' : 'p-2'}`}
      >
        <canvas
          id="game-play-canvas"
          ref={canvasRef}
          onClick={handleClick}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverPos(null)}
          style={{
            width: compact ? '100%' : `min(100%, ${logicalWidth}px)`,
            maxWidth: `${logicalWidth}px`,
            aspectRatio: `${gridWidth} / ${gridHeight}`,
          }}
          className="pixelated mx-auto block cursor-pointer rounded border border-[#2a3142]"
        />
      </div>
      {!compact && (
        <div className="h-5 text-xs text-[#98a1b2]">
          {hoveredInfo ? (
            <span className="text-[#e7d8b5]">{hoveredInfo}</span>
          ) : (
            <span>操作：方向鍵 / WASD、虛擬方向鍵盤或點擊勇者相鄰格互動</span>
          )}
        </div>
      )}
    </div>
  );
}
