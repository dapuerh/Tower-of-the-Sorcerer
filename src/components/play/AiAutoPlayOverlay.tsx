import { useEffect, useRef } from 'react';
import { Bot, LogOut, Pause, Play } from 'lucide-react';
import { IS_STANDARD_EDITION } from '../../config/edition';
import {
  computeNextAiAction,
  createAiMemory,
  type AiPlannerMemory,
} from '../../engine/aiAutoPlay';
import { useTowerStore } from '../../store/useTowerStore';

const AI_STEP_INTERVAL_MS = 110;

export function AiAutoPlayOverlay() {
  const aiSpectateMode = useTowerStore((s) => s.aiSpectateMode);
  const aiStatusText = useTowerStore((s) => s.aiStatusText);
  const playScreen = useTowerStore((s) => s.playScreen);
  const mode = useTowerStore((s) => s.mode);
  const runtimeStatus = useTowerStore((s) => s.runtime.status);
  const togglePauseAiAutoPlay = useTowerStore((s) => s.togglePauseAiAutoPlay);
  const stopAiAutoPlay = useTowerStore((s) => s.stopAiAutoPlay);

  const memoryRef = useRef<AiPlannerMemory>(createAiMemory());
  const prevModeRef = useRef(aiSpectateMode);

  // 每次重新進入 AI 觀戰模式時重置尋路記憶
  useEffect(() => {
    if (prevModeRef.current === 'off' && aiSpectateMode === 'running') {
      memoryRef.current = createAiMemory();
    }
    prevModeRef.current = aiSpectateMode;
  }, [aiSpectateMode]);

  // 關閉頁面／分頁隱藏／元件卸載時自動停止 AI 自動遊玩
  useEffect(() => {
    if (IS_STANDARD_EDITION) return;
    const handleUnload = () => {
      useTowerStore.getState().stopAiAutoPlay();
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      useTowerStore.getState().stopAiAutoPlay();
    };
  }, []);

  // 若離開遊玩畫面或切換頁籤，自動停止 AI
  useEffect(() => {
    if (aiSpectateMode !== 'off' && (playScreen !== 'playing' || mode !== 'play')) {
      stopAiAutoPlay();
    }
  }, [aiSpectateMode, playScreen, mode, stopAiAutoPlay]);

  // 觀戰期間全面鎖定鍵盤操作（僅允許滑鼠／觸控點擊「暫停」與「退出AI自動遊玩」）
  useEffect(() => {
    if (aiSpectateMode === 'off') return;
    const blockAllKeys = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', blockAllKeys, true);
    window.addEventListener('keyup', blockAllKeys, true);
    return () => {
      window.removeEventListener('keydown', blockAllKeys, true);
      window.removeEventListener('keyup', blockAllKeys, true);
    };
  }, [aiSpectateMode]);

  // AI 自動遊玩主迴圈（僅在 running 狀態下執行）
  useEffect(() => {
    if (IS_STANDARD_EDITION || aiSpectateMode !== 'running') return;

    const timer = window.setInterval(() => {
      const st = useTowerStore.getState();
      if (st.aiSpectateMode !== 'running') return;

      const act = computeNextAiAction(
        st.runtime,
        st.project,
        {
          isShopOpen: st.isShopOpen,
          hasActiveBattle: Boolean(st.activeBattle),
          hasPendingHiddenConfirm: Boolean(st.pendingHiddenFloorEntry),
        },
        memoryRef.current,
      );

      if (act.reason && act.reason !== st.aiStatusText) {
        st.setAiStatusText(act.reason);
      }

      switch (act.kind) {
        case 'move':
          st.moveHero(act.dx, act.dy);
          break;
        case 'teleport':
          st.teleportFloor(act.floorNumber);
          break;
        case 'shop_cure':
          st.buyShopCurePoison();
          break;
        case 'shop_buy':
          st.buyShopStat(act.stat);
          break;
        case 'shop_close':
          st.setShopOpen(false);
          break;
        case 'confirm_hidden':
          st.confirmHiddenFloorEntry();
          break;
        case 'wait':
          break;
        case 'done':
          // 通關或停止時自動切為暫停狀態，保留觀戰畫面與結果待開發者退出
          if (st.aiSpectateMode === 'running') {
            useTowerStore.setState({
              aiSpectateMode: 'paused',
              aiStatusText: act.reason,
            });
          }
          break;
      }
    }, AI_STEP_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [aiSpectateMode]);

  if (IS_STANDARD_EDITION || aiSpectateMode === 'off') {
    return null;
  }

  const isRunning = aiSpectateMode === 'running';
  const isFinished = runtimeStatus !== 'playing';

  return (
    <>
      {/* Full-Screen Interaction Lock Shield: blocks clicks/taps on ALL other buttons, tabs, canvas, and modals */}
      <div
        id="ai-screen-lock-overlay"
        aria-hidden="true"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="fixed inset-0 z-[80] cursor-not-allowed bg-transparent"
      />

      {/* Floating AI Spectate Control Bar (ONLY interactive controls allowed during AI Auto-Play) */}
      <div
        id="ai-spectate-controls"
        role="region"
        aria-label="AI自動遊玩觀戰控制列"
        className="rpg-panel-brass fixed bottom-4 left-1/2 z-[90] flex w-[calc(100%-24px)] max-w-[540px] -translate-x-1/2 flex-col gap-2 rounded-xl border-[#4ea8e0]/80 bg-[#111827]/95 px-3.5 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.75)] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#4ea8e0]/60 bg-[#13293d] text-[#86caff]">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-[#9ad4ff]">
              <span
                className={`inline-block h-2 w-2 shrink-0 rounded-full ${
                  isRunning
                    ? 'animate-pulse bg-[#4cd97b]'
                    : isFinished
                      ? 'bg-[#f2ca74]'
                      : 'bg-[#e29b38]'
                }`}
              />
              <span className="whitespace-nowrap">AI自動遊玩(觀戰)</span>
              <span className="whitespace-nowrap rounded bg-[#1a2638] px-1.5 py-0.5 text-[10px] font-semibold text-[#c5d6ee]">
                {isRunning ? '畫面已鎖定' : isFinished ? '已結束' : '已暫停 · 畫面鎖定'}
              </span>
            </div>
            <p
              id="ai-status-text"
              className="mt-0.5 truncate text-[11px] text-[#b8c4d9]"
              title={aiStatusText}
            >
              {aiStatusText || '正在分析樓層路線…'}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2">
          <button
            id="btn-ai-toggle-pause"
            type="button"
            disabled={isFinished}
            onClick={togglePauseAiAutoPlay}
            className="rpg-btn-gold flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isRunning ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                暫停
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                繼續
              </>
            )}
          </button>

          <button
            id="btn-ai-exit"
            type="button"
            onClick={stopAiAutoPlay}
            className="flex items-center gap-1 rounded-md border border-[#e05353]/70 bg-[#6b1d1d] px-3 py-1.5 text-xs font-bold text-[#ffecec] transition-colors hover:bg-[#852525]"
          >
            <LogOut className="h-3.5 w-3.5" />
            退出AI自動遊玩
          </button>
        </div>
      </div>
    </>
  );
}
