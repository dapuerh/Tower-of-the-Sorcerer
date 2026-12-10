import { useEffect, useState } from 'react';

export type SpriteAnimFrame = 0 | 1;
export type TwoFrameLayout = 'horizontal' | 'vertical' | null;

/** 30 幀切換一次（以標準 60fps 計即每 500ms 在第 0 格與第 1 格之間來回切換） */
export const SPRITE_ANIM_FRAMES_PER_STEP = 30;
const TARGET_FPS = 60;
const STEP_DURATION_MS = (SPRITE_ANIM_FRAMES_PER_STEP / TARGET_FPS) * 1000; // 500ms

/**
 * 勇者四方向 32×128px 圖片由上至下的圖樣排序（每格 32×32px）：
 * 0: 下 (down), 1: 左 (left), 2: 右 (right), 3: 上 (up)
 */
export const HERO_DIRECTION_ROW: Record<string, number> = {
  hero_down: 0,
  hero_left: 1,
  hero_right: 2,
  hero_up: 3,
};

export function isHeroDirectionSpriteKey(spriteKey: string): boolean {
  return Object.prototype.hasOwnProperty.call(HERO_DIRECTION_ROW, spriteKey);
}

/**
 * 偵測外部上傳的勇者圖片是否為 32×128px 四方向直條圖（高寬比 ≥ 3.5，四格等高 32×32）
 */
export function detectFourDirHeroSheet(img: HTMLImageElement | null | undefined): boolean {
  if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return false;
  }
  return img.naturalHeight >= img.naturalWidth * 3.5;
}

/**
 * 判斷該 spriteKey 是否為應啟用 2 格待機動畫的怪物或 NPC
 */
export function isAnimatedSpriteKey(spriteKey: string): boolean {
  return spriteKey.startsWith('monster_') || spriteKey.startsWith('npc_');
}

/**
 * 偵測外部上傳的 PNG 是否為 2 格 32×32 動態圖：
 * - 'horizontal'：左右兩格（如 64×32，寬高比 ≥ 1.8）
 * - 'vertical'：上下兩格（如 32×64，高寬比 ≥ 1.8 且非 4 方向直條圖）
 * - null：單格圖片（如 32×32）
 */
export function detectTwoFrameSpriteSheet(img: HTMLImageElement | null | undefined): TwoFrameLayout {
  if (!img || !img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) {
    return null;
  }
  if (detectFourDirHeroSheet(img)) return null;
  const { naturalWidth: w, naturalHeight: h } = img;
  if (w >= h * 1.8) return 'horizontal';
  if (h >= w * 1.8) return 'vertical';
  return null;
}

const listeners = new Set<(frame: SpriteAnimFrame) => void>();
let currentFrame: SpriteAnimFrame = 0;
let rafId: number | null = null;
let startTime = 0;

function computeFrame(now: number): SpriteAnimFrame {
  const elapsed = Math.max(0, now - startTime);
  const step = Math.floor(elapsed / STEP_DURATION_MS);
  return (step % 2) as SpriteAnimFrame;
}

function tick(now: number): void {
  const nextFrame = computeFrame(now);
  if (nextFrame !== currentFrame) {
    currentFrame = nextFrame;
    listeners.forEach((fn) => fn(currentFrame));
  }
  if (listeners.size > 0 && typeof window !== 'undefined') {
    rafId = window.requestAnimationFrame(tick);
  } else {
    rafId = null;
  }
}

function ensureRunning(): void {
  if (rafId !== null || typeof window === 'undefined') return;
  if (startTime === 0) {
    startTime = performance.now();
  }
  currentFrame = computeFrame(performance.now());
  rafId = window.requestAnimationFrame(tick);
}

export function getCurrentSpriteAnimFrame(): SpriteAnimFrame {
  if (typeof performance !== 'undefined' && startTime > 0) {
    return computeFrame(performance.now());
  }
  return currentFrame;
}

export function subscribeSpriteAnimFrame(listener: (frame: SpriteAnimFrame) => void): () => void {
  listeners.add(listener);
  ensureRunning();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };
}

export function useSpriteAnimFrame(enabled = true): SpriteAnimFrame {
  const [frame, setFrame] = useState<SpriteAnimFrame>(() =>
    enabled ? getCurrentSpriteAnimFrame() : 0,
  );

  useEffect(() => {
    if (!enabled) {
      setFrame(0);
      return;
    }
    setFrame(getCurrentSpriteAnimFrame());
    return subscribeSpriteAnimFrame(setFrame);
  }, [enabled]);

  return enabled ? frame : 0;
}
