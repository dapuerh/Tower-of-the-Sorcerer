import { useEffect, useMemo, useState } from 'react';
import { AssetManager } from '../../graphics/assetManager';
import {
  detectFourDirHeroSheet,
  detectTwoFrameSpriteSheet,
  isAnimatedSpriteKey,
  useSpriteAnimFrame,
} from '../../graphics/spriteAnimation';
import { spriteRegistry } from '../../graphics/spriteRegistry';

interface SpritePreviewProps {
  spriteKey: string;
  assetKey?: string;
  size?: number;
  tintColor?: string;
  animated?: boolean;
  className?: string;
  alt?: string;
}

export function SpritePreview({
  spriteKey,
  assetKey,
  size = 28,
  tintColor,
  animated,
  className = '',
  alt = '',
}: SpritePreviewProps) {
  const [assetVersion, setAssetVersion] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  const shouldAnimate = animated ?? isAnimatedSpriteKey(spriteKey);
  const animFrame = useSpriteAnimFrame(shouldAnimate);

  useEffect(() => {
    setImgFailed(false);
    return spriteRegistry.subscribe(() => {
      setImgFailed(false);
      setAssetVersion((v) => v + 1);
    });
  }, [spriteKey, assetKey]);

  const externalImg = !imgFailed
    ? ((assetKey ? AssetManager.getImage(assetKey) : null) ?? AssetManager.getImage(spriteKey))
    : null;

  // 若為四方向勇者圖（32x128）、雙格外部動畫圖（64x32 或 32x64）或處於第 2 影格，統一交由 spriteRegistry.getDataUrl 裁切渲染
  const useDirectExternalSrc =
    Boolean(externalImg) &&
    !detectFourDirHeroSheet(externalImg) &&
    !detectTwoFrameSpriteSheet(externalImg) &&
    (!shouldAnimate || animFrame === 0);

  const renderedSrc = useMemo(() => {
    if (useDirectExternalSrc && externalImg) return externalImg.src;
    return spriteRegistry.getDataUrl(spriteKey, size, tintColor, assetKey, animFrame);
  }, [useDirectExternalSrc, externalImg, spriteKey, assetKey, size, tintColor, animFrame, assetVersion]);

  return (
    <img
      src={renderedSrc}
      width={size}
      height={size}
      alt={alt}
      draggable={false}
      onError={() => {
        if (externalImg) {
          setImgFailed(true);
        }
      }}
      style={{ width: size, height: size, imageRendering: 'pixelated' }}
      className={`pixelated shrink-0 object-contain select-none ${className}`}
    />
  );
}
