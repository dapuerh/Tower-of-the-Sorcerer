import { useEffect, useState } from 'react';
import {
  Biohazard,
  BookOpen,
  Bot,
  Coins,
  Compass,
  Download,
  Heart,
  Home,
  Lock,
  RotateCcw,
  Save,
  Shield,
  Skull,
  Sparkles,
  Sword,
  Trophy,
} from 'lucide-react';
import { IS_STANDARD_EDITION } from '../../config/edition';
import { getPoisonStage } from '../../engine/gameLogic';
import { useIsPortrait } from '../../hooks/useIsPortrait';
import { useTowerStore } from '../../store/useTowerStore';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { SpritePreview } from '../common/SpritePreview';
import { BattleModal } from './BattleModal';
import { GameCanvas } from './GameCanvas';
import { HeroHud } from './HeroHud';
import { MonsterBookPanel } from './MonsterBookPanel';
import { RestartConfirmModal } from './RestartConfirmModal';
import { SeedBadge } from './SeedBadge';
import { StartScreen } from './StartScreen';
import { VirtualDPad } from './VirtualDPad';

export function PlayView() {
  const project = useTowerStore((s) => s.project);
  const runtime = useTowerStore((s) => s.runtime);
  const playScreen = useTowerStore((s) => s.playScreen);
  const activeBattle = useTowerStore((s) => s.activeBattle);
  const aiSpectateMode = useTowerStore((s) => s.aiSpectateMode);
  const startAiAutoPlay = useTowerStore((s) => s.startAiAutoPlay);
  const pendingHiddenFloorEntry = useTowerStore((s) => s.pendingHiddenFloorEntry);
  const confirmHiddenFloorEntry = useTowerStore((s) => s.confirmHiddenFloorEntry);
  const cancelHiddenFloorEntry = useTowerStore((s) => s.cancelHiddenFloorEntry);
  const isShopOpen = useTowerStore((s) => s.isShopOpen);
  const isSaveLoadOpen = useTowerStore((s) => s.isSaveLoadOpen);
  const isTeleporterOpen = useTowerStore((s) => s.isTeleporterOpen);
  const isMonsterBookOpen = useTowerStore((s) => s.isMonsterBookOpen);
  const isJsonModalOpen = useTowerStore((s) => s.isJsonModalOpen);
  const isAssetModalOpen = useTowerStore((s) => s.isAssetModalOpen);
  const setMonsterBookOpen = useTowerStore((s) => s.setMonsterBookOpen);
  const setTeleporterOpen = useTowerStore((s) => s.setTeleporterOpen);
  const setSaveLoadOpen = useTowerStore((s) => s.setSaveLoadOpen);
  const showWarningMessage = useTowerStore((s) => s.showWarningMessage);
  const moveHero = useTowerStore((s) => s.moveHero);
  const restartGame = useTowerStore((s) => s.restartGame);
  const returnToTitle = useTowerStore((s) => s.returnToTitle);

  const isPortrait = useIsPortrait();
  const [confirmRestartOpen, setConfirmRestartOpen] = useState(false);
  const [confirmReturnTitleOpen, setConfirmReturnTitleOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        playScreen !== 'playing' ||
        aiSpectateMode !== 'off' ||
        activeBattle ||
        pendingHiddenFloorEntry ||
        isShopOpen ||
        isSaveLoadOpen ||
        isTeleporterOpen ||
        isMonsterBookOpen ||
        isJsonModalOpen ||
        isAssetModalOpen ||
        confirmRestartOpen ||
        confirmReturnTitleOpen
      ) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          e.preventDefault();
          moveHero(0, -1);
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          e.preventDefault();
          moveHero(0, 1);
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          moveHero(-1, 0);
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          moveHero(1, 0);
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    playScreen,
    moveHero,
    aiSpectateMode,
    activeBattle,
    pendingHiddenFloorEntry,
    isShopOpen,
    isSaveLoadOpen,
    isTeleporterOpen,
    isMonsterBookOpen,
    isJsonModalOpen,
    isAssetModalOpen,
    confirmRestartOpen,
    confirmReturnTitleOpen,
  ]);

  if (playScreen !== 'playing') {
    return <StartScreen />;
  }

  const msg = runtime.lastMessage;
  const toneStyle =
    msg?.tone === 'warning'
      ? 'border-[#e05353]/55 bg-[#e05353]/12 text-[#f79494]'
      : msg?.tone === 'success'
        ? 'border-[#44b878]/50 bg-[#44b878]/10 text-[#7fe3ab]'
        : msg?.tone === 'combat'
          ? 'border-[#e29b38]/50 bg-[#e29b38]/10 text-[#f5c77e]'
          : 'border-[#333d52] bg-[#141923] text-[#d4dce8]';

  // Stackable hero abnormal status tags
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const poisonStage = poisonLevel > 0 ? getPoisonStage(project, poisonLevel as 1 | 2 | 3) : null;
  const extraStatuses = runtime.hero.statuses?.extra ?? [];
  const hasAnyAbnormal = poisonLevel > 0 || extraStatuses.length > 0;

  const statusBarNode = (
    <div
      id="hero-status-bar"
      className="rpg-inset flex w-full flex-wrap items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs"
    >
      <span className="font-semibold text-[#b8c0cf]">角色狀態：</span>
      {!hasAnyAbnormal ? (
        <span id="hero-status-normal" className="font-semibold text-[#7fe3ab]">
          正常
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-1">
          {poisonLevel > 0 && poisonStage && (
            <span
              id="hud-status-poison"
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-bold ${
                poisonLevel === 3
                  ? 'border-[#e05353]/70 bg-[#361519] text-[#ff8a8a]'
                  : poisonLevel === 2
                    ? 'border-[#e2c044]/60 bg-[#302814] text-[#f5da74]'
                    : 'border-[#4cd97b]/50 bg-[#193323] text-[#6ef09a]'
              }`}
            >
              <Biohazard className="h-3 w-3" />
              中毒 {poisonLevel} 級（-{poisonStage.damagePerStep}）
            </span>
          )}
          {extraStatuses.map((st, idx) => (
            <span
              key={`${st}-${idx}`}
              className="inline-flex items-center rounded border border-[#e29b38]/55 bg-[#2e2112] px-1.5 py-0.5 text-[11px] font-bold text-[#f5c77e]"
            >
              {st}
            </span>
          ))}
        </div>
      )}
    </div>
  );

  const eventBannerNode = (
    <div
      id="game-status-banner"
      className={`flex min-h-[38px] w-full items-center justify-center rounded-md border px-3 py-1.5 text-center text-xs font-medium ${toneStyle}`}
    >
      {msg?.text ?? '使用方向鍵 / WASD、虛擬方向鍵盤或點擊相鄰格開始探索魔塔。'}
    </div>
  );

  const victoryBannerNode = runtime.status === 'victory' && (
    <div
      id="victory-banner"
      className={`flex w-full flex-col items-center gap-2 rounded-lg p-4 text-center shadow-xl ${
        runtime.endingType === 'true_end'
          ? 'border-2 border-[#c084fc] bg-gradient-to-b from-[#231238] to-[#130b21]'
          : 'rpg-panel-brass'
      }`}
    >
      <div
        id="victory-ending-badge"
        className={`rounded-full px-3 py-0.5 font-mono-num text-[11px] font-bold tracking-widest uppercase ${
          runtime.endingType === 'true_end'
            ? 'border border-[#c084fc]/60 bg-[#3b1c5e] text-[#f3e8ff]'
            : 'border border-[#d8a94b]/60 bg-[#2a2214] text-[#f2ca74]'
        }`}
      >
        {runtime.endingType === 'true_end' ? 'TRUE END · 真結局' : 'NORMAL END · 普通結局'}
      </div>
      <div
        className={`flex items-center gap-2 text-base font-bold sm:text-lg ${
          runtime.endingType === 'true_end' ? 'text-[#e879f9]' : 'text-[#f2ca74]'
        }`}
      >
        <Trophy className="h-5 w-5" />
        {runtime.endingType === 'true_end'
          ? '恭喜達成 True End — 擊敗深淵真.BOSS！'
          : '恭喜達成 Normal End — 擊敗 51F 終焉魔王！'}
      </div>
      <p className="text-xs leading-relaxed text-[#d6cebc]">
        {runtime.endingType === 'true_end'
          ? '你救出了 25F 的神秘賢者、突破 51F 魔王殿，並深入 -1F 隱藏地牢徹底討伐【真.BOSS·虛空主宰】！'
          : '你成功討伐了 51F 的終焉魔王！提示：若先在 25F 救出神秘賢者，擊敗 51F 魔王後將在 0F 地面層浮現通往 -1F 隱藏地牢的下樓梯，挑戰 True End！'}
      </p>
      <p className="text-xs text-[#b8c0cf]">
        最終剩餘生命 <span className="font-mono-num font-bold text-[#f58484]">{runtime.hero.hp}</span>
        ，共擊敗{' '}
        <span className="font-mono-num font-bold text-[#f2ca74]">{runtime.defeatedCount}</span>{' '}
        隻怪物。
      </p>
      <button
        type="button"
        onClick={restartGame}
        className="rpg-btn-gold mt-1 rounded-md px-4 py-1.5 text-xs"
      >
        再次挑戰
      </button>
    </div>
  );

  const gameOverBannerNode = runtime.status === 'gameover' && (
    <div
      id="gameover-banner"
      className="flex w-full flex-col items-center gap-2 rounded-lg border border-[#e05353]/60 bg-[#261418] p-4 text-center shadow-lg"
    >
      <div className="flex items-center gap-2 text-lg font-bold text-[#f57878]">
        <Skull className="h-5 w-5" />
        Game Over — 勇者倒下了
      </div>
      <p className="text-xs text-[#e0b8b8]">
        勇者生命值已歸零，請讀取先前的存檔或重新挑戰魔塔。
      </p>
      <div className="mt-1 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setSaveLoadOpen(true, 'load')}
          className="rpg-btn rounded-md px-4 py-1.5 text-xs font-semibold"
        >
          讀取存檔
        </button>
        <button
          type="button"
          onClick={restartGame}
          className="rpg-btn-gold rounded-md px-4 py-1.5 text-xs"
        >
          重新開始
        </button>
      </div>
    </div>
  );

  const handleConfirmReturnTitle = () => {
    setConfirmReturnTitleOpen(false);
    returnToTitle();
  };

  const sharedConfirmModals = (
    <>
      <ConfirmDialog
        open={confirmReturnTitleOpen}
        title="確認返回標題"
        message="確定要返回主標題畫面嗎？"
        detail="目前尚未存檔的本局遊戲進度將會遺失。"
        confirmLabel="確認返回標題"
        tone="danger"
        onCancel={() => setConfirmReturnTitleOpen(false)}
        onConfirm={handleConfirmReturnTitle}
      />

      <ConfirmDialog
        open={Boolean(pendingHiddenFloorEntry)}
        title="進入隱藏層警告"
        message="樓層下似乎隱藏著強大怪物。確定要進入嗎？"
        detail="*進入樓層後將不能返回地面層，以及無法使用傳送功能。"
        confirmLabel="確定進入"
        cancelLabel="我再想想"
        tone="danger"
        onCancel={cancelHiddenFloorEntry}
        onConfirm={confirmHiddenFloorEntry}
      />
    </>
  );

  // =========================
  // Portrait Mode Layout (直屏)
  // =========================
  if (isPortrait) {
    const { hero } = runtime;
    const hasBook = Boolean(hero.tools?.monsterBook);
    const hasTeleporter = Boolean(hero.tools?.teleporter);

    const handleBookClick = () => {
      if (!hasBook) {
        showWarningMessage('未取得相關道具');
        return;
      }
      setMonsterBookOpen(true);
    };

    const handleTeleporterClick = () => {
      if (!hasTeleporter) {
        showWarningMessage('未取得相關道具');
        return;
      }
      if (runtime.currentFloor < 0) {
        showWarningMessage('已進入隱藏層（-1/F），無法使用傳送功能！');
        return;
      }
      if (runtime.currentFloor >= 51) {
        showWarningMessage('51/F 不允許使用傳送功能！');
        return;
      }
      setTeleporterOpen(true);
    };

    return (
      <div
        id="play-portrait-layout"
        className="mx-auto flex w-full max-w-[560px] flex-col gap-2"
      >
        {/* 1. Top Floor + Seed Header Strip */}
        <div className="rpg-inset flex items-center justify-between gap-1.5 rounded-md px-2 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="hidden shrink-0 text-[11px] text-[#98a1b2] sm:inline">當前樓層</span>
            <div id="hud-floor-label" className="flex min-w-0 items-baseline gap-1">
              <span className="font-mono-num shrink-0 text-base font-bold text-[#f2ca74]">
                {runtime.currentFloor}/F
              </span>
            </div>
            <SpritePreview spriteKey="hero_down" size={22} alt="勇者" />
          </div>

          {runtime.isTestSession ? (
            <span className="shrink-0 rounded border border-[#d8a94b]/50 bg-[#d8a94b]/10 px-2 py-0.5 text-[10px] font-semibold text-[#f2ca74]">
              快速測試
            </span>
          ) : (
            runtime.runSeed && (
              <SeedBadge runSeed={runtime.runSeed} difficulty={runtime.difficulty} compact />
            )
          )}
        </div>

        {/* 2. Square 15x15 Map Canvas */}
        <GameCanvas compact />

        {/* 3. Lower Dashboard: Left (Stats + Keys + Status Bar) | Right (Virtual D-Pad + 2x2 Action Buttons) */}
        <div className="flex items-stretch gap-2">
          {/* Left Side: Stats + Keys on top, Status Bar on bottom */}
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
            <div className="grid grid-cols-12 gap-1.5">
              {/* Compact Hero Stats (HP/Gold, ATK/EXP, DEF) */}
              <div className="rpg-inset col-span-7 flex flex-col justify-between gap-1 rounded-md px-2 py-1.5">
                <div className="grid grid-cols-[1.2fr_0.85fr] gap-x-1.5 gap-y-1">
                  <div className="flex items-center justify-between gap-0.5">
                    <Heart className="h-3.5 w-3.5 shrink-0 text-[#e05353]" />
                    <span
                      id="hud-stat-hp"
                      className="font-mono-num text-[11px] font-bold text-[#f58484] sm:text-xs"
                    >
                      {hero.hp.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-0.5">
                    <Coins className="h-3.5 w-3.5 shrink-0 text-[#f0c239]" />
                    <span
                      id="hud-stat-gold"
                      className="font-mono-num text-[11px] font-bold text-[#f5d56e] sm:text-xs"
                    >
                      {hero.gold.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-0.5">
                    <Sword className="h-3.5 w-3.5 shrink-0 text-[#e8984c]" />
                    <span
                      id="hud-stat-atk"
                      className="font-mono-num text-[11px] font-bold text-[#f4b97f] sm:text-xs"
                    >
                      {hero.atk.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-0.5">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#52c48c]" />
                    <span
                      id="hud-stat-exp"
                      className="font-mono-num text-[11px] font-bold text-[#7fd9ad] sm:text-xs"
                    >
                      {hero.exp.toLocaleString()}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-0.5">
                    <Shield className="h-3.5 w-3.5 shrink-0 text-[#5fa4f0]" />
                    <span
                      id="hud-stat-def"
                      className="font-mono-num text-[11px] font-bold text-[#8fc2f7] sm:text-xs"
                    >
                      {hero.def.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-0.5" title="暴擊率 / 暴擊傷害">
                    <span className="text-[10px] font-bold text-[#f5c536]">暴</span>
                    <span className="font-mono-num text-[10px] font-bold text-[#f5c536] sm:text-[11px]">
                      <span id="hud-stat-crit-rate">{hero.critRate ?? 5}%</span>
                      <span className="text-[#7c8599]">/</span>
                      <span id="hud-stat-crit-dmg" className="text-[#ff9f43]">
                        {hero.critDamage ?? 150}%
                      </span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Keys + Reserved Key Slots */}
              <div className="col-span-5 grid grid-cols-2 gap-1">
                <div className="flex flex-col justify-between gap-1">
                  <div
                    id="hud-key-yellow"
                    className="rpg-inset flex items-center justify-between rounded px-1.5 py-0.5"
                  >
                    <SpritePreview spriteKey="key_yellow" size={20} alt="黃鑰匙" />
                    <span className="font-mono-num text-xs font-bold text-[#f0c239]">
                      {hero.keys.yellow}
                    </span>
                  </div>
                  <div
                    id="hud-key-blue"
                    className="rpg-inset flex items-center justify-between rounded px-1.5 py-0.5"
                  >
                    <SpritePreview spriteKey="key_blue" size={20} alt="藍鑰匙" />
                    <span className="font-mono-num text-xs font-bold text-[#4c9ef0]">
                      {hero.keys.blue}
                    </span>
                  </div>
                  <div
                    id="hud-key-red"
                    className="rpg-inset flex items-center justify-between rounded px-1.5 py-0.5"
                  >
                    <SpritePreview spriteKey="key_red" size={20} alt="紅鑰匙" />
                    <span className="font-mono-num text-xs font-bold text-[#e05252]">
                      {hero.keys.red}
                    </span>
                  </div>
                </div>

                <div
                  id="hud-reserved-keys"
                  className="flex flex-col justify-between gap-1 rounded border border-dashed border-[#343e52] bg-[#0f131b]/70 p-1 text-center"
                >
                  <div className="flex flex-1 items-center justify-center rounded border border-[#242c3b] bg-[#131823]/60 text-[9px] text-[#5e687c]">
                    預留鑰匙 1
                  </div>
                  <div className="flex flex-1 items-center justify-center rounded border border-[#242c3b] bg-[#131823]/60 text-[9px] text-[#5e687c]">
                    預留鑰匙 2
                  </div>
                  <div className="flex flex-1 items-center justify-center rounded border border-[#242c3b] bg-[#131823]/60 text-[9px] text-[#5e687c]">
                    預留鑰匙 3
                  </div>
                </div>
              </div>
            </div>

            {/* Character Status Bar (aligned directly beneath Stats & Keys) */}
            {statusBarNode}
          </div>

          {/* Right Side: Virtual D-Pad on top + 2x2 Action Buttons below */}
          <div className="flex w-[134px] shrink-0 flex-col items-center justify-between gap-1.5 sm:w-[152px]">
            <VirtualDPad compact />

            <div className="grid w-full grid-cols-2 gap-1">
              <button
                id="btn-toggle-monster-book"
                type="button"
                onClick={handleBookClick}
                className={`flex items-center justify-center gap-1 rounded px-1.5 py-1.5 text-[11px] font-bold transition-colors ${
                  hasBook
                    ? 'rpg-btn-gold'
                    : 'rpg-btn text-[#8a94a8] opacity-85 hover:opacity-100'
                }`}
              >
                {hasBook ? (
                  <BookOpen className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3 text-[#8a94a8]" />
                )}
                圖鑑
              </button>

              <button
                id="btn-open-teleporter"
                type="button"
                onClick={handleTeleporterClick}
                className={`flex items-center justify-center gap-1 rounded px-1.5 py-1.5 text-[11px] font-bold transition-colors ${
                  hasTeleporter
                    ? 'rpg-btn-gold'
                    : 'rpg-btn text-[#8a94a8] opacity-85 hover:opacity-100'
                }`}
              >
                {hasTeleporter ? (
                  <Compass className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3 text-[#8a94a8]" />
                )}
                傳送
              </button>

              <button
                id="btn-open-save"
                type="button"
                onClick={() => setSaveLoadOpen(true, 'save')}
                className="rpg-btn flex items-center justify-center gap-1 rounded px-1.5 py-1.5 text-[11px] font-bold"
              >
                <Save className="h-3 w-3 text-[#f2ca74]" />
                存檔
              </button>

              <button
                id="btn-open-load"
                type="button"
                onClick={() => setSaveLoadOpen(true, 'load')}
                className="rpg-btn flex items-center justify-center gap-1 rounded px-1.5 py-1.5 text-[11px] font-bold"
              >
                <Download className="h-3 w-3 text-[#7fe3ab]" />
                讀檔
              </button>
            </div>
          </div>
        </div>

        {/* 4. Event / Status Message Banner */}
        {eventBannerNode}

        {/* 5. Bottom Row: Developer AI Auto-Play (bottom-left) + Restart & Return to Title (bottom-right) */}
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          {!IS_STANDARD_EDITION ? (
            <button
              id="btn-ai-autoplay"
              type="button"
              disabled={runtime.status !== 'playing' || aiSpectateMode !== 'off'}
              onClick={startAiAutoPlay}
              className="flex items-center justify-center gap-1 rounded-md border border-[#4ea8e0]/65 bg-[#13293d] px-2.5 py-1.5 text-xs font-bold text-[#9ad4ff] transition-colors hover:border-[#78c2f0] hover:bg-[#1a3954] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Bot className="h-3.5 w-3.5" />
              AI自動遊玩(觀戰)
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-1.5">
            <button
              id="btn-restart-game"
              type="button"
              onClick={() => setConfirmRestartOpen(true)}
              className="rpg-btn flex items-center justify-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium text-[#b5bece]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#e07a5f]" />
              重新開始
            </button>
            <button
              id="btn-return-title"
              type="button"
              onClick={() => setConfirmReturnTitleOpen(true)}
              className="rpg-btn flex items-center justify-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium text-[#b5bece]"
            >
              <Home className="h-3.5 w-3.5 text-[#9ec4f0]" />
              返回標題
            </button>
          </div>
        </div>

        {victoryBannerNode}
        {gameOverBannerNode}

        <MonsterBookPanel />
        <BattleModal />
        <RestartConfirmModal
          open={confirmRestartOpen}
          onClose={() => setConfirmRestartOpen(false)}
        />
        {sharedConfirmModals}
      </div>
    );
  }

  // ===========================
  // Landscape / Desktop Layout
  // ===========================
  return (
    <div
      id="play-landscape-layout"
      className="mx-auto flex w-full max-w-[880px] flex-col items-start justify-center gap-4 lg:flex-row"
    >
      {/* Left Column: HUD (includes Virtual D-Pad) */}
      <HeroHud
        onRequestRestart={() => setConfirmRestartOpen(true)}
        onRequestReturnTitle={() => setConfirmReturnTitleOpen(true)}
      />

      {/* Right Column: Game Canvas + Character Status Bar + Message Log */}
      <div className="flex w-full flex-1 flex-col items-center gap-2.5">
        <GameCanvas />

        <div className="w-full max-w-[560px]">{statusBarNode}</div>
        <div className="w-full max-w-[560px]">{eventBannerNode}</div>
        {victoryBannerNode && <div className="w-full max-w-[560px]">{victoryBannerNode}</div>}
        {gameOverBannerNode && <div className="w-full max-w-[560px]">{gameOverBannerNode}</div>}
      </div>

      {/* Modals */}
      <MonsterBookPanel />
      <BattleModal />
      <RestartConfirmModal
        open={confirmRestartOpen}
        onClose={() => setConfirmRestartOpen(false)}
      />
      {sharedConfirmModals}
    </div>
  );
}
