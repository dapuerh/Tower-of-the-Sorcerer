import { useState, type FormEvent } from 'react';
import {
  Download,
  Feather,
  Flame,
  Hash,
  LogOut,
  Play,
  Power,
  RotateCcw,
  Shield,
  Shuffle,
  Sparkles,
  X,
} from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';
import { SpritePreview } from '../common/SpritePreview';
import type { GameDifficulty } from '../../types/schema';

const DIFFICULTY_META: Record<
  GameDifficulty,
  { label: string; tagline: string; detail: string; accentClass: string }
> = {
  easy: {
    label: '簡單',
    tagline: '輕鬆探索成長',
    detail: '每層怪物數量明顯減少，攻防寶石、暴傷寶石與血瓶大幅增加，適合輕鬆體驗全塔劇情。',
    accentClass: 'text-[#86caff]',
  },
  normal: {
    label: '一般',
    tagline: '經典平衡挑戰',
    detail: '怪物密度與寶石藥水補給平衡配置，中後期與雙 BOSS 兼具路線策略與穩健通關體驗。',
    accentClass: 'text-[#8ee6b3]',
  },
  hard: {
    label: '困難',
    tagline: '高壓戰術硬核',
    detail: '每層怪物大幅增加，攻防寶石與藥水補給顯著縮減，須精算戰鬥順序與商店成長。',
    accentClass: 'text-[#f89b9b]',
  },
};

export function StartScreen() {
  const project = useTowerStore((s) => s.project);
  const playScreen = useTowerStore((s) => s.playScreen);
  const saveSlots = useTowerStore((s) => s.saveSlots);
  const selectedDifficulty = useTowerStore((s) => s.selectedDifficulty);
  const setSelectedDifficulty = useTowerStore((s) => s.setSelectedDifficulty);
  const startNewGame = useTowerStore((s) => s.startNewGame);
  const startGameWithSeed = useTowerStore((s) => s.startGameWithSeed);
  const returnToTitle = useTowerStore((s) => s.returnToTitle);
  const exitGame = useTowerStore((s) => s.exitGame);
  const setSaveLoadOpen = useTowerStore((s) => s.setSaveLoadOpen);

  const [seedModalOpen, setSeedModalOpen] = useState(false);
  const [seedInput, setSeedInput] = useState('');
  const [seedError, setSeedError] = useState<string | null>(null);

  const savedCount = Object.keys(saveSlots).length;
  const maxFloor = project.floors.reduce((m, f) => Math.max(m, f.floorNumber), 0);
  const minFloor = project.floors.reduce((m, f) => Math.min(m, f.floorNumber), 0);

  const handleSeedSubmit = (e: FormEvent) => {
    e.preventDefault();
    const ok = startGameWithSeed(seedInput, selectedDifficulty);
    if (!ok) {
      setSeedError('請輸入有效的隨機生成碼（例如 RND-91B4DD 或任意自訂文字）。');
      return;
    }
    setSeedError(null);
    setSeedModalOpen(false);
    setSeedInput('');
  };

  if (playScreen === 'exited') {
    return (
      <div
        id="game-exited-screen"
        className="mx-auto flex min-h-[540px] w-full max-w-[540px] items-center justify-center py-8"
      >
        <div className="rpg-panel-brass flex w-full flex-col items-center gap-5 rounded-xl px-8 py-10 text-center shadow-2xl">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-[#5a4a2d] bg-[#161a24] text-[#d8a94b]">
            <Power className="h-8 w-8" />
          </div>
          <div>
            <h2 className="text-2xl font-bold tracking-wider text-[#f2ca74]">遊戲已關閉</h2>
            <p className="mt-2 text-xs leading-relaxed text-[#a8b2c4]">
              感謝遊玩《魔塔 Magic Tower》！
              <br />
              若瀏覽器安全機制未自動關閉此分頁，您可直接關閉視窗，或重新啟動遊戲。
            </p>
          </div>
          <button
            id="btn-reopen-game"
            type="button"
            onClick={returnToTitle}
            className="rpg-btn-gold flex items-center justify-center gap-2 rounded-lg px-6 py-2.5 text-sm font-bold"
          >
            <RotateCcw className="h-4 w-4" />
            重新啟動遊戲
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      id="start-screen"
      className="mx-auto flex min-h-[560px] w-full max-w-[560px] items-center justify-center py-6"
    >
      <div className="rpg-panel-brass relative flex w-full flex-col items-center gap-5 overflow-hidden rounded-xl px-7 py-8 text-center shadow-2xl">
        {/* Subtle radial atmospheric glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -top-24 h-56 bg-[radial-gradient(circle_at_center,rgba(242,202,116,0.16),transparent_70%)]"
        />

        {/* Decorative Pixel Art Cast Showcase */}
        <div className="relative flex items-center justify-center gap-3.5 rounded-lg border border-[#3a4356] bg-[#0f131b]/90 px-5 py-3 shadow-inner">
          <SpritePreview spriteKey="key_yellow" size={28} alt="黃鑰匙" />
          <SpritePreview spriteKey="monster_slime_green" tintColor="#4cd97b" size={32} alt="史萊姆" />
          <div className="rounded-md border border-[#d8a94b]/60 bg-[#1a202d] p-1.5 shadow-md">
            <SpritePreview spriteKey="hero_down" size={40} alt="勇者" />
          </div>
          <SpritePreview spriteKey="monster_skeleton" tintColor="#e4e4e7" size={32} alt="骷髏人" />
          <SpritePreview spriteKey="monster_boss" tintColor="#e05353" size={32} alt="魔王" />
        </div>

        {/* Title & Subtitle */}
        <div className="relative">
          <div className="text-[11px] font-semibold tracking-[0.28em] text-[#b89756] uppercase">
            Classic 2D Strategy Dungeon RPG
          </div>
          <h2 className="mt-1.5 text-4xl font-black tracking-[0.14em] text-[#f2ca74] drop-shadow-[0_2px_10px_rgba(242,202,116,0.28)]">
            魔塔
          </h2>
          <p className="mt-1.5 text-xs text-[#b5bece]">{project.meta.title}</p>
        </div>

        {/* Tower Metadata Chips */}
        <div className="relative flex flex-wrap items-center justify-center gap-2 text-[11px]">
          <span className="rounded-full border border-[#39455c] bg-[#141923] px-3 py-1 font-mono-num text-[#c7d0df]">
            地圖 {project.config.gridWidth}×{project.config.gridHeight}
          </span>
          <span className="rounded-full border border-[#39455c] bg-[#141923] px-3 py-1 font-mono-num text-[#c7d0df]">
            {minFloor < 0 ? `0F ～ ${maxFloor}F + 隱藏層` : `${minFloor}F ～ ${maxFloor}F`}（共 {project.floors.length} 層）
          </span>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 font-semibold ${
              project.config.randomMode !== false
                ? 'border-[#4a74a8]/60 bg-[#152236] text-[#9ec4f0]'
                : 'border-[#5a503a] bg-[#211c13] text-[#e8c67c]'
            }`}
          >
            {project.config.randomMode !== false ? (
              <>
                <Shuffle className="h-3 w-3" />
                隨機生成模式
              </>
            ) : (
              <>
                <Sparkles className="h-3 w-3" />
                固定地圖模式
              </>
            )}
          </span>
        </div>

        {/* Difficulty Selector */}
        <div
          id="difficulty-selector"
          className="relative flex w-full max-w-[360px] flex-col gap-2 rounded-lg border border-[#323b4d] bg-[#10141d]/90 p-3"
        >
          <div className="flex items-center justify-between text-[11px] font-semibold tracking-wider text-[#b8c2d6]">
            <span>選擇難度</span>
            <span className={DIFFICULTY_META[selectedDifficulty].accentClass}>
              {DIFFICULTY_META[selectedDifficulty].tagline}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              id="btn-difficulty-easy"
              type="button"
              onClick={() => setSelectedDifficulty('easy')}
              aria-pressed={selectedDifficulty === 'easy'}
              className={`flex items-center justify-center gap-1 rounded-md border px-2.5 py-2 text-xs font-bold tracking-wider transition-all ${
                selectedDifficulty === 'easy'
                  ? 'border-[#4ea8e0] bg-[#13293d] text-[#9ad4ff] shadow-[0_0_12px_rgba(78,168,224,0.28)]'
                  : 'border-[#2e3647] bg-[#161b26] text-[#909bb0] hover:border-[#3e5a78] hover:text-[#cfe7ff]'
              }`}
            >
              <Feather className="h-3.5 w-3.5" />
              簡單
            </button>
            <button
              id="btn-difficulty-normal"
              type="button"
              onClick={() => setSelectedDifficulty('normal')}
              aria-pressed={selectedDifficulty === 'normal'}
              className={`flex items-center justify-center gap-1 rounded-md border px-2.5 py-2 text-xs font-bold tracking-wider transition-all ${
                selectedDifficulty === 'normal'
                  ? 'border-[#4ba877] bg-[#163126] text-[#9cf2c0] shadow-[0_0_12px_rgba(75,168,119,0.28)]'
                  : 'border-[#2e3647] bg-[#161b26] text-[#909bb0] hover:border-[#46526b] hover:text-[#dce3f0]'
              }`}
            >
              <Shield className="h-3.5 w-3.5" />
              一般
            </button>
            <button
              id="btn-difficulty-hard"
              type="button"
              onClick={() => setSelectedDifficulty('hard')}
              aria-pressed={selectedDifficulty === 'hard'}
              className={`flex items-center justify-center gap-1 rounded-md border px-2.5 py-2 text-xs font-bold tracking-wider transition-all ${
                selectedDifficulty === 'hard'
                  ? 'border-[#c45454] bg-[#36171b] text-[#ffb0b0] shadow-[0_0_12px_rgba(196,84,84,0.3)]'
                  : 'border-[#2e3647] bg-[#161b26] text-[#909bb0] hover:border-[#5e3a40] hover:text-[#f0c7c7]'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              困難
            </button>
          </div>
          <p className="text-left text-[11px] leading-relaxed text-[#9ca7bc]">
            {DIFFICULTY_META[selectedDifficulty].detail}
          </p>
        </div>

        {/* Main Menu Action Buttons */}
        <div className="relative flex w-full max-w-[300px] flex-col gap-2.5">
          <button
            id="btn-title-start"
            type="button"
            onClick={() => startNewGame(selectedDifficulty)}
            className="rpg-btn-gold flex w-full items-center justify-center gap-2.5 rounded-lg px-5 py-3 text-sm font-bold tracking-wider shadow-lg transition-transform active:scale-[0.98]"
          >
            <Play className="h-4 w-4 fill-current" />
            開始遊戲（{DIFFICULTY_META[selectedDifficulty].label}）
          </button>

          <button
            id="btn-title-load"
            type="button"
            onClick={() => setSaveLoadOpen(true, 'load')}
            className="rpg-btn flex w-full items-center justify-center gap-2.5 rounded-lg px-5 py-3 text-sm font-bold tracking-wider text-[#ebe4d3] transition-transform active:scale-[0.98]"
          >
            <Download className="h-4 w-4 text-[#7fe3ab]" />
            <span>讀取存檔</span>
            <span className="font-mono-num rounded bg-[#10141d] px-2 py-0.5 text-[11px] text-[#98a1b2]">
              {savedCount}/4
            </span>
          </button>

          <button
            id="btn-title-seed"
            type="button"
            onClick={() => {
              setSeedError(null);
              setSeedModalOpen(true);
            }}
            className="rpg-btn flex w-full items-center justify-center gap-2.5 rounded-lg border-[#3a4a63] px-5 py-3 text-sm font-bold tracking-wider text-[#cfe2ff] hover:border-[#6285bd] transition-transform active:scale-[0.98]"
          >
            <Hash className="h-4 w-4 text-[#9ec4f0]" />
            輸入生成碼
          </button>

          <button
            id="btn-title-exit"
            type="button"
            onClick={exitGame}
            className="rpg-btn flex w-full items-center justify-center gap-2.5 rounded-lg border-[#5a2b2b] px-5 py-3 text-sm font-bold tracking-wider text-[#f29b9b] hover:border-[#8a3a3a] hover:bg-[#2a171b] transition-transform active:scale-[0.98]"
          >
            <LogOut className="h-4 w-4" />
            離開遊戲
          </button>
        </div>

        <p className="relative text-[11px] text-[#7d879b]">
          提示：方向鍵 / WASD 或點擊相鄰格移動・點擊「輸入生成碼」可重現指定魔塔佈局
        </p>
      </div>

      {/* Seed Code Input Modal */}
      {seedModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setSeedModalOpen(false)}
        >
          <div
            id="seed-input-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="seed-input-title"
            className="rpg-panel-brass w-full max-w-sm rounded-lg p-5 text-left shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
              <div className="flex items-center gap-2">
                <Hash className="h-5 w-5 text-[#9ec4f0]" />
                <h3 id="seed-input-title" className="text-base font-bold text-[#f2ca74]">
                  輸入隨機生成碼
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSeedModalOpen(false)}
                className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
                aria-label="關閉生成碼視窗"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSeedSubmit} className="mt-4 flex flex-col gap-3">
              <p className="text-xs leading-relaxed text-[#a8b2c4]">
                輸入先前複製的生成碼（例如 <span className="font-mono-num text-[#f2ca74]">RND-91B4DD</span> 或 6 位十六進位碼），即可依目前選擇的難度載入對應的魔塔佈局。
              </p>

              <div className="flex items-center justify-between rounded border border-[#2f384a] bg-[#121620] px-2.5 py-2">
                <span className="text-[11px] text-[#98a1b2]">套用難度</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedDifficulty('easy')}
                    className={`rounded border px-2 py-0.5 text-[11px] font-bold ${
                      selectedDifficulty === 'easy'
                        ? 'border-[#4ea8e0] bg-[#13293d] text-[#9ad4ff]'
                        : 'border-[#2e3647] bg-[#181d28] text-[#8d98ad]'
                    }`}
                  >
                    簡單
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDifficulty('normal')}
                    className={`rounded border px-2 py-0.5 text-[11px] font-bold ${
                      selectedDifficulty === 'normal'
                        ? 'border-[#4ba877] bg-[#163126] text-[#9cf2c0]'
                        : 'border-[#2e3647] bg-[#181d28] text-[#8d98ad]'
                    }`}
                  >
                    一般
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedDifficulty('hard')}
                    className={`rounded border px-2 py-0.5 text-[11px] font-bold ${
                      selectedDifficulty === 'hard'
                        ? 'border-[#c45454] bg-[#36171b] text-[#ffb0b0]'
                        : 'border-[#2e3647] bg-[#181d28] text-[#8d98ad]'
                    }`}
                  >
                    困難
                  </button>
                </div>
              </div>

              <input
                id="input-seed-code"
                type="text"
                value={seedInput}
                onChange={(e) => {
                  setSeedInput(e.target.value);
                  if (seedError) setSeedError(null);
                }}
                autoFocus
                autoComplete="off"
                placeholder="例如 RND-91B4DD"
                className="rpg-inset w-full rounded-md px-3 py-2.5 font-mono-num text-sm text-[#f2ca74] uppercase outline-none placeholder:normal-case placeholder:text-[#5c6578] focus:border-[#d8a94b]"
              />

              {seedError && (
                <p id="seed-input-error" className="text-xs font-medium text-[#f79494]">
                  {seedError}
                </p>
              )}

              <div className="mt-1 flex items-center justify-end gap-2 border-t border-[#2c3445] pt-3">
                <button
                  id="btn-seed-cancel"
                  type="button"
                  onClick={() => setSeedModalOpen(false)}
                  className="rpg-btn rounded-md px-3.5 py-1.5 text-xs font-semibold"
                >
                  取消
                </button>
                <button
                  id="btn-seed-submit"
                  type="submit"
                  className="rpg-btn-gold rounded-md px-4 py-1.5 text-xs font-bold"
                >
                  讀取並開始遊戲
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
