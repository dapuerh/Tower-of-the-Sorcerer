import { useEffect, useState } from 'react';

function detectPortrait(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(orientation: portrait)').matches || window.innerWidth < 768;
}

/**
 * 偵測目前視窗是否為直屏（高度大於寬度，或行動窄螢幕 < 768px）。
 */
export function useIsPortrait(): boolean {
  const [isPortrait, setIsPortrait] = useState<boolean>(detectPortrait);

  useEffect(() => {
    const mq = window.matchMedia('(orientation: portrait)');
    const update = () => setIsPortrait(detectPortrait());

    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    mq.addEventListener?.('change', update);

    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      mq.removeEventListener?.('change', update);
    };
  }, []);

  return isPortrait;
}
