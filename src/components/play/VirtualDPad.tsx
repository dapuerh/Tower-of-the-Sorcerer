import { useCallback, useEffect, useRef } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';

interface VirtualDPadProps {
  compact?: boolean;
}

export function VirtualDPad({ compact = false }: VirtualDPadProps) {
  const moveHero = useTowerStore((s) => s.moveHero);
  const canMove = useTowerStore(
    (s) =>
      s.playScreen === 'playing' &&
      s.runtime.status === 'playing' &&
      !s.activeBattle &&
      !s.isShopOpen &&
      !s.isSaveLoadOpen &&
      !s.isTeleporterOpen &&
      !s.isMonsterBookOpen &&
      !s.isJsonModalOpen &&
      !s.isAssetModalOpen,
  );

  const delayTimerRef = useRef<number | null>(null);
  const repeatTimerRef = useRef<number | null>(null);

  const stopRepeat = useCallback(() => {
    if (delayTimerRef.current !== null) {
      window.clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (repeatTimerRef.current !== null) {
      window.clearInterval(repeatTimerRef.current);
      repeatTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!canMove) {
      stopRepeat();
    }
  }, [canMove, stopRepeat]);

  useEffect(() => {
    const onWindowBlur = () => stopRepeat();
    window.addEventListener('blur', onWindowBlur);
    return () => {
      window.removeEventListener('blur', onWindowBlur);
      stopRepeat();
    };
  }, [stopRepeat]);

  const startDirection = (dx: number, dy: number) => (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    stopRepeat();
    if (!canMove) return;

    moveHero(dx, dy);
    delayTimerRef.current = window.setTimeout(() => {
      repeatTimerRef.current = window.setInterval(() => {
        const st = useTowerStore.getState();
        if (
          st.playScreen !== 'playing' ||
          st.runtime.status !== 'playing' ||
          st.activeBattle ||
          st.isShopOpen ||
          st.isSaveLoadOpen ||
          st.isTeleporterOpen ||
          st.isMonsterBookOpen ||
          st.isJsonModalOpen ||
          st.isAssetModalOpen
        ) {
          stopRepeat();
          return;
        }
        st.moveHero(dx, dy);
      }, 115);
    }, 220);
  };

  const btnSize = compact ? 'h-10 w-10 sm:h-11 sm:w-11' : 'h-10 w-11';
  const iconSize = compact ? 'h-5 w-5' : 'h-4 w-4';
  const btnBase =
    'rpg-btn touch-none select-none flex items-center justify-center rounded-md border-[#3d485e] bg-[#1a2130] text-[#f2ca74] shadow-sm transition-transform active:translate-y-[1px] active:border-[#f2ca74] active:bg-[#2a3448] disabled:opacity-40';

  return (
    <div
      id="virtual-dpad"
      role="group"
      aria-label="虛擬方向鍵盤"
      className="touch-none select-none flex flex-col items-center gap-1"
    >
      {/* Top Row: Up */}
      <div className="grid grid-cols-3 gap-1">
        <div />
        <button
          id="dpad-up"
          type="button"
          aria-label="向上移動"
          disabled={!canMove}
          onPointerDown={startDirection(0, -1)}
          onPointerUp={stopRepeat}
          onPointerLeave={stopRepeat}
          onPointerCancel={stopRepeat}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnBase} ${btnSize}`}
        >
          <ArrowUp className={iconSize} strokeWidth={2.5} />
        </button>
        <div />
      </div>

      {/* Bottom Row: Left / Down / Right */}
      <div className="grid grid-cols-3 gap-1">
        <button
          id="dpad-left"
          type="button"
          aria-label="向左移動"
          disabled={!canMove}
          onPointerDown={startDirection(-1, 0)}
          onPointerUp={stopRepeat}
          onPointerLeave={stopRepeat}
          onPointerCancel={stopRepeat}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnBase} ${btnSize}`}
        >
          <ArrowLeft className={iconSize} strokeWidth={2.5} />
        </button>

        <button
          id="dpad-down"
          type="button"
          aria-label="向下移動"
          disabled={!canMove}
          onPointerDown={startDirection(0, 1)}
          onPointerUp={stopRepeat}
          onPointerLeave={stopRepeat}
          onPointerCancel={stopRepeat}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnBase} ${btnSize}`}
        >
          <ArrowDown className={iconSize} strokeWidth={2.5} />
        </button>

        <button
          id="dpad-right"
          type="button"
          aria-label="向右移動"
          disabled={!canMove}
          onPointerDown={startDirection(1, 0)}
          onPointerUp={stopRepeat}
          onPointerLeave={stopRepeat}
          onPointerCancel={stopRepeat}
          onContextMenu={(e) => e.preventDefault()}
          className={`${btnBase} ${btnSize}`}
        >
          <ArrowRight className={iconSize} strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}
