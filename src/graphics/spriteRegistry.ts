import { AssetManager } from './assetManager';
import { PIXEL_SPRITES, type PixelArtDef } from './pixelSprites';
import {
  detectFourDirHeroSheet,
  detectTwoFrameSpriteSheet,
  HERO_DIRECTION_ROW,
  isAnimatedSpriteKey,
  isHeroDirectionSpriteKey,
  type SpriteAnimFrame,
} from './spriteAnimation';

export interface SpritesheetRegion {
  image: HTMLImageElement;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

const FLOATING_OR_WINGED_PREFIXES = [
  'monster_bat',
  'monster_ghost',
  'monster_imp',
  'monster_elemental',
  'monster_seraph',
  'monster_dragon',
];

const ARACHNID_PREFIXES = ['monster_spider', 'monster_scorpion'];

/**
 * 依怪物／NPC 體型類別產生第 2 格（16×16）待機像素影格，讓所有內建怪物與 NPC 具備清晰活潑的 2 格復古動態：
 * - 飛行／漂浮類（蝙蝠、怨靈、小鬼、元素、天使、魔龍）：本體上浮 1px、雙翼輕拍下壓 1px
 * - 史萊姆類：底部貼地不動、上半部彈性壓扁 1px
 * - 蜘蛛／魔蠍類：外圍步足抓地、軀幹微降 1px
 * - 一般人型怪物與 NPC（商人、賢者、傑克、騎士、骷髏、法師等）：雙腳著地、上半身呼吸微沉 1px
 */
function buildProceduralFrame2Rows(spriteKey: string, rows: string[]): string[] {
  const h = rows.length;
  const w = rows[0]?.length ?? 16;
  const emptyRow = '.'.repeat(w);

  const isWinged = FLOATING_OR_WINGED_PREFIXES.some((p) => spriteKey.startsWith(p));
  if (isWinged) {
    const out: string[] = [];
    for (let y = 0; y < h; y++) {
      let line = '';
      for (let x = 0; x < w; x++) {
        const isWingCol = x <= 3 || x >= w - 4;
        const srcY = isWingCol ? y - 1 : y + 1;
        line += srcY >= 0 && srcY < h ? rows[srcY][x] : '.';
      }
      out.push(line);
    }
    return out;
  }

  if (spriteKey.startsWith('monster_slime')) {
    const out: string[] = [emptyRow];
    for (let y = 1; y < h; y++) {
      if (y >= h - 3) {
        out.push(rows[y]);
      } else {
        out.push(rows[Math.max(0, y - 1)]);
      }
    }
    return out;
  }

  const isArachnid = ARACHNID_PREFIXES.some((p) => spriteKey.startsWith(p));
  if (isArachnid) {
    const out: string[] = [];
    for (let y = 0; y < h; y++) {
      let line = '';
      for (let x = 0; x < w; x++) {
        const isCenterBody = x >= 4 && x <= w - 5;
        const srcY = isCenterBody ? y - 1 : y;
        line += srcY >= 0 && srcY < h ? rows[srcY][x] : '.';
      }
      out.push(line);
    }
    return out;
  }

  // Classic Magic Tower 2-frame idle breathe for bipedal monsters & NPCs:
  // Keep feet/bottom rows (last 4 rows) anchored, shift upper body down 1px
  const anchorStart = Math.max(0, h - 4);
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    if (y === 0) {
      out.push(emptyRow);
    } else if (y < anchorStart) {
      out.push(rows[y - 1]);
    } else {
      out.push(rows[y]);
    }
  }
  return out;
}

/**
 * SpriteRegistry：統一管理 spriteKey 渲染，優先順序如下：
 * 1. AssetManager 預載的外部 PNG 圖片（支援單格 32×32 與雙格動態圖 64×32 / 32×64）
 * 2. 手動註冊的外部單圖 / 32x32 Spritesheet
 * 3. 安全降級：內建高品質程式化像素風 Canvas 繪製（怪物與 NPC 支援 2 格 30 幀動畫）
 */
class SpriteRegistry {
  private externalSprites = new Map<string, SpritesheetRegion>();
  private dataUrlCache = new Map<string, string>();
  private frame2Cache = new Map<string, string[]>();
  private listeners = new Set<() => void>();

  constructor() {
    AssetManager.subscribe(() => {
      this.notify();
    });
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.dataUrlCache.clear();
    this.listeners.forEach((fn) => fn());
  }

  private getFrame2Rows(spriteKey: string, def: PixelArtDef): string[] {
    if (def.rowsFrame2 && def.rowsFrame2.length === def.rows.length) {
      return def.rowsFrame2;
    }
    const cached = this.frame2Cache.get(spriteKey);
    if (cached) return cached;
    const generated = buildProceduralFrame2Rows(spriteKey, def.rows);
    this.frame2Cache.set(spriteKey, generated);
    return generated;
  }

  /** 註冊單一外部圖片覆寫指定 spriteKey */
  registerSpriteImage(spriteKey: string, url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.externalSprites.set(spriteKey, {
          image: img,
          sx: 0,
          sy: 0,
          sw: img.width,
          sh: img.height,
        });
        this.notify();
        resolve();
      };
      img.onerror = (err) => reject(err);
      img.src = url;
    });
  }

  /** 載入 32x32（或自訂尺寸）Spritesheet 並依行列索引批次綁定 spriteKey */
  registerSpritesheet(
    url: string,
    tileSize: number,
    mapping: Record<string, { col: number; row: number }>,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        for (const [key, pos] of Object.entries(mapping)) {
          this.externalSprites.set(key, {
            image: img,
            sx: pos.col * tileSize,
            sy: pos.row * tileSize,
            sw: tileSize,
            sh: tileSize,
          });
        }
        this.notify();
        resolve();
      };
      img.onerror = (err) => reject(err);
      img.src = url;
    });
  }

  clearExternalSprite(spriteKey: string): void {
    this.externalSprites.delete(spriteKey);
    this.notify();
  }

  draw(
    ctx: CanvasRenderingContext2D,
    spriteKey: string,
    dx: number,
    dy: number,
    size: number,
    tintColor?: string,
    assetKey?: string,
    animFrame: SpriteAnimFrame = 0,
  ): void {
    // 永遠確保像素素材放大縮小時清晰銳利、不模糊
    ctx.imageSmoothingEnabled = false;

    const shouldAnimate = isAnimatedSpriteKey(spriteKey);
    const effectiveFrame: SpriteAnimFrame = shouldAnimate ? animFrame : 0;

    // 1. 優先使用 AssetManager 載入的外部 PNG 圖片（先依物件專屬 assetKey，再依 spriteKey）
    const managedImg =
      (assetKey ? AssetManager.getImage(assetKey) : null) ?? AssetManager.getImage(spriteKey);
    if (managedImg) {
      // 1a. 勇者 32×128px 四方向直條圖（由上至下：下=0, 左=1, 右=2, 上=3，每格 32×32）
      if (isHeroDirectionSpriteKey(spriteKey) && detectFourDirHeroSheet(managedImg)) {
        const rowIndex = HERO_DIRECTION_ROW[spriteKey] ?? 0;
        const frameH = Math.floor(managedImg.naturalHeight / 4);
        ctx.drawImage(
          managedImg,
          0,
          rowIndex * frameH,
          managedImg.naturalWidth,
          frameH,
          dx,
          dy,
          size,
          size,
        );
        return;
      }

      // 1b. 怪物／NPC 雙格動態圖（左右 64×32 或上下 32×64）
      const twoFrameLayout = detectTwoFrameSpriteSheet(managedImg);
      if (twoFrameLayout === 'horizontal') {
        const frameW = Math.floor(managedImg.naturalWidth / 2);
        const sx = effectiveFrame === 1 ? frameW : 0;
        ctx.drawImage(managedImg, sx, 0, frameW, managedImg.naturalHeight, dx, dy, size, size);
        return;
      }
      if (twoFrameLayout === 'vertical') {
        const frameH = Math.floor(managedImg.naturalHeight / 2);
        const sy = effectiveFrame === 1 ? frameH : 0;
        ctx.drawImage(managedImg, 0, sy, managedImg.naturalWidth, frameH, dx, dy, size, size);
        return;
      }
      // 單格外部圖若為怪物或 NPC，於第 2 格微幅上浮 1px 保持生動感
      const bobY = shouldAnimate && effectiveFrame === 1 ? -Math.max(1, Math.round(size / 28)) : 0;
      ctx.drawImage(managedImg, dx, dy + bobY, size, size);
      return;
    }

    // 2. 其次檢查透過 API 註冊的 Spritesheet / 單圖
    const ext =
      (assetKey ? this.externalSprites.get(assetKey) : undefined) ??
      this.externalSprites.get(spriteKey);
    if (ext && ext.image.complete && ext.image.naturalWidth > 0) {
      ctx.drawImage(ext.image, ext.sx, ext.sy, ext.sw, ext.sh, dx, dy, size, size);
      return;
    }

    // 3. 安全降級：內建程式化像素風繪製
    const def: PixelArtDef | undefined = PIXEL_SPRITES[spriteKey];
    if (!def) {
      ctx.fillStyle = tintColor ?? '#8892a8';
      ctx.fillRect(dx + 4, dy + 4, size - 8, size - 8);
      return;
    }

    const rows =
      shouldAnimate && effectiveFrame === 1 ? this.getFrame2Rows(spriteKey, def) : def.rows;
    const gridLen = rows.length;
    const pixelW = size / gridLen;

    for (let row = 0; row < gridLen; row++) {
      const line = rows[row];
      for (let col = 0; col < line.length; col++) {
        const ch = line[col];
        if (ch === '.' || ch === ' ') continue;
        let fill = def.palette[ch];
        if (!fill) continue;
        if (tintColor && def.tintableKeys?.includes(ch)) {
          fill = tintColor;
        }
        ctx.fillStyle = fill;
        const px = Math.floor(dx + col * pixelW);
        const py = Math.floor(dy + row * pixelW);
        const pw = Math.ceil(dx + (col + 1) * pixelW) - px;
        const ph = Math.ceil(dy + (row + 1) * pixelW) - py;
        ctx.fillRect(px, py, pw, ph);
      }
    }
  }

  getDataUrl(
    spriteKey: string,
    size = 32,
    tintColor?: string,
    assetKey?: string,
    animFrame: SpriteAnimFrame = 0,
  ): string {
    const shouldAnimate = isAnimatedSpriteKey(spriteKey);
    const effectiveFrame: SpriteAnimFrame = shouldAnimate ? animFrame : 0;

    const managedImg =
      (assetKey ? AssetManager.getImage(assetKey) : null) ?? AssetManager.getImage(spriteKey);

    // 若外部圖為單格靜態圖且非動畫影格 1，可直接回傳原始 URL；四方向圖與雙格動態圖必經 Canvas 裁切！
    if (
      managedImg &&
      !detectFourDirHeroSheet(managedImg) &&
      !detectTwoFrameSpriteSheet(managedImg) &&
      effectiveFrame === 0
    ) {
      return managedImg.src;
    }

    const cacheKey = `${assetKey ?? ''}|${spriteKey}|${size}|${tintColor ?? ''}|f${effectiveFrame}`;
    const cached = this.dataUrlCache.get(cacheKey);
    if (cached) return cached;

    if (typeof document === 'undefined') return '';

    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    ctx.imageSmoothingEnabled = false;
    this.draw(ctx, spriteKey, 0, 0, size, tintColor, assetKey, effectiveFrame);
    const url = canvas.toDataURL();
    this.dataUrlCache.set(cacheKey, url);
    return url;
  }
}

export const spriteRegistry = new SpriteRegistry();
