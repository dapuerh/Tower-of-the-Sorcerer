import { formatFloorLabel, isBottomFloor, isTopFloor } from '../../engine/floorLabel';
import {
  BookOpen,
  Bot,
  Compass,
  Coins,
  Download,
  Heart,
  Home,
  Lock,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Sword,
} from 'lucide-react';
import { IS_STANDARD_EDITION } from '../../config/edition';
import { getEffectiveHeroCombatStats, getEffectiveHeroCrit } from '../../engine/combat';
import { useTowerStore } from '../../store/useTowerStore';
import { SpritePreview } from '../common/SpritePreview';
import { SeedBadge } from './SeedBadge';
import { VirtualDPad } from './VirtualDPad';

interface HeroHudProps {
  onRequestRestart?: () => void;
  onRequestReturnTitle?: () => void;
}

export function HeroHud({ onRequestRestart, onRequestReturnTitle }: HeroHudProps) {
  const project = useTowerStore((s) => s.project);
  const runtime = useTowerStore((s) => s.runtime);
  const aiSpectateMode = useTowerStore((s) => s.aiSpectateMode);
  const startAiAutoPlay = useTowerStore((s) => s.startAiAutoPlay);
  const setMonsterBookOpen = useTowerStore((s) => s.setMonsterBookOpen);
  const setTeleporterOpen = useTowerStore((s) => s.setTeleporterOpen);
  const setSaveLoadOpen = useTowerStore((s) => s.setSaveLoadOpen);
  const showWarningMessage = useTowerStore((s) => s.showWarningMessage);
  const restartGame = useTowerStore((s) => s.restartGame);
  const returnToTitle = useTowerStore((s) => s.returnToTitle);

  const { hero } = runtime;
  const heroCrit = getEffectiveHeroCrit(hero);
  const effStats = getEffectiveHeroCombatStats(hero);
  const isWeakened = effStats.weakenLevel > 0;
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
    if (isBottomFloor(runtime.currentFloor, project)) {
      showWarningMessage('已進入最底層，無法使用傳送功能！');
      return;
    }
    if (isTopFloor(runtime.currentFloor, project)) {
      showWarningMessage('最頂層不允許使用傳送功能！');
      return;
    }
    setTeleporterOpen(true);
  };

  return (
    <aside className="rpg-panel flex w-full flex-col gap-3 rounded-lg p-3.5 lg:w-[250px] lg:shrink-0">
      {/* 1. Current Floor */}
      <div className="rpg-inset flex items-center justify-between rounded-md px-3 py-2">
        <div>
          <div className="text-[11px] tracking-wider text-[#98a1b2]">當前樓層</div>
          <div id="hud-floor-label" className="mt-0.5 flex items-baseline gap-1.5">
            <span className="font-mono-num text-lg font-bold text-[#f2ca74]">
              {formatFloorLabel(runtime.currentFloor, '/F', project)}
            </span>
          </div>
        </div>
        <SpritePreview spriteKey="hero_down" size={30} alt="勇者" />
      </div>

      {runtime.isTestSession && (
        <div className="rounded border border-[#d8a94b]/50 bg-[#d8a94b]/10 px-2.5 py-1 text-[11px] text-[#f2ca74]">
          快速測試模式（臨時屬性）
        </div>
      )}

      {!runtime.isTestSession && runtime.runSeed && (
        <SeedBadge runSeed={runtime.runSeed} difficulty={runtime.difficulty} />
      )}

      {/* 2. Primary Combat Stats (HP / ATK / DEF + Crit) */}
      <div className="flex flex-col gap-1.5">
        <StatRow
          id="hud-stat-hp"
          icon={<Heart className="h-4 w-4 text-[#e05353]" />}
          label="生命 HP"
          value={hero.hp}
          valueClass="text-[#f58484]"
        />
        <StatRow
          id="hud-stat-atk"
          icon={<Sword className="h-4 w-4 text-[#e8984c]" />}
          label="攻擊 ATK"
          value={effStats.atk}
          valueClass={isWeakened ? 'text-[#d8b4fe]' : 'text-[#f4b97f]'}
        />
        <StatRow
          id="hud-stat-def"
          icon={<Shield className="h-4 w-4 text-[#5fa4f0]" />}
          label="防禦 DEF"
          value={effStats.def}
          valueClass={isWeakened ? 'text-[#d8b4fe]' : 'text-[#8fc2f7]'}
        />
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rpg-inset flex items-center justify-between rounded-md px-2.5 py-1.5">
            <span className="text-[11px] text-[#b8c0cf]">暴擊率</span>
            <span
              id="hud-stat-crit-rate"
              className="font-mono-num text-xs font-bold text-[#f5c536]"
            >
              {heroCrit.critRate}%
            </span>
          </div>
          <div className="rpg-inset flex items-center justify-between rounded-md px-2.5 py-1.5">
            <span className="text-[11px] text-[#b8c0cf]">暴擊傷害</span>
            <span
              id="hud-stat-crit-dmg"
              className="font-mono-num text-xs font-bold text-[#ff9f43]"
            >
              {heroCrit.critDamage}%
            </span>
          </div>
        </div>
      </div>

      {/* 3. Economy Stats (Gold / EXP) */}
      <div className="flex flex-col gap-1.5 pt-1">
        <StatRow
          id="hud-stat-gold"
          icon={<Coins className="h-4 w-4 text-[#f0c239]" />}
          label="金幣 Gold"
          value={hero.gold}
          valueClass="text-[#f5d56e]"
        />
        <StatRow
          id="hud-stat-exp"
          icon={<Sparkles className="h-4 w-4 text-[#52c48c]" />}
          label="經驗 EXP"
          value={hero.exp}
          valueClass="text-[#7fd9ad]"
        />
      </div>

      {/* 4. Keys 2-Column Block: Left 3 keys, Right reserved key slots */}
      <div className="grid grid-cols-2 gap-2 pt-1">
        {/* Left: Yellow / Blue / Red Keys stacked vertically */}
        <div className="flex flex-col gap-1.5">
          <div
            id="hud-key-yellow"
            className="rpg-inset flex items-center justify-between rounded px-2.5 py-1"
          >
            <SpritePreview spriteKey="key_yellow" size={28} alt="黃鑰匙" />
            <span className="font-mono-num text-sm font-bold text-[#f0c239]">
              {hero.keys.yellow}
            </span>
          </div>
          <div
            id="hud-key-blue"
            className="rpg-inset flex items-center justify-between rounded px-2.5 py-1"
          >
            <SpritePreview spriteKey="key_blue" size={28} alt="藍鑰匙" />
            <span className="font-mono-num text-sm font-bold text-[#4c9ef0]">
              {hero.keys.blue}
            </span>
          </div>
          <div
            id="hud-key-red"
            className="rpg-inset flex items-center justify-between rounded px-2.5 py-1"
          >
            <SpritePreview spriteKey="key_red" size={28} alt="紅鑰匙" />
            <span className="font-mono-num text-sm font-bold text-[#e05252]">
              {hero.keys.red}
            </span>
          </div>
        </div>

        {/* Right: Reserved Key Slots */}
        <div
          id="hud-reserved-keys"
          className="flex flex-col justify-between gap-1.5 rounded-md border border-dashed border-[#343e52] bg-[#0f131b]/70 p-2 text-center"
        >
          <div className="flex flex-1 items-center justify-center rounded border border-[#242c3b] bg-[#131823]/60 text-[10px] text-[#5e687c]">
            預留鑰匙 1
          </div>
          <div className="flex flex-1 items-center justify-center rounded border border-[#242c3b] bg-[#131823]/60 text-[10px] text-[#5e687c]">
            預留鑰匙 2
          </div>
          <div className="flex flex-1 items-center justify-center rounded border border-[#242c3b] bg-[#131823]/60 text-[10px] text-[#5e687c]">
            預留鑰匙 3
          </div>
        </div>
      </div>

      {/* 5. Bottom 2x2 Action Buttons: [圖鑑][傳送] / [存檔][讀檔] */}
      <div className="grid grid-cols-2 gap-2 pt-2">
        <button
          id="btn-toggle-monster-book"
          type="button"
          onClick={handleBookClick}
          className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-bold transition-colors ${
            hasBook
              ? 'rpg-btn-gold'
              : 'rpg-btn text-[#8a94a8] opacity-80 hover:opacity-100'
          }`}
          title={hasBook ? '開啟本層怪物圖鑑' : '尚未取得【怪物圖鑑】道具'}
        >
          {hasBook ? <BookOpen className="h-3.5 w-3.5" /> : <Lock className="h-3 w-3 text-[#8a94a8]" />}
          圖鑑
        </button>

        <button
          id="btn-open-teleporter"
          type="button"
          onClick={handleTeleporterClick}
          className={`flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-bold transition-colors ${
            hasTeleporter
              ? 'rpg-btn-gold'
              : 'rpg-btn text-[#8a94a8] opacity-80 hover:opacity-100'
          }`}
          title={hasTeleporter ? '開啟樓層傳送器' : '尚未取得【樓層傳送器】道具'}
        >
          {hasTeleporter ? (
            <Compass className="h-3.5 w-3.5" />
          ) : (
            <Lock className="h-3 w-3 text-[#8a94a8]" />
          )}
          傳送
        </button>

        <button
          id="btn-open-save"
          type="button"
          onClick={() => setSaveLoadOpen(true, 'save')}
          className="rpg-btn flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-bold"
        >
          <Save className="h-3.5 w-3.5 text-[#f2ca74]" />
          存檔
        </button>

        <button
          id="btn-open-load"
          type="button"
          onClick={() => setSaveLoadOpen(true, 'load')}
          className="rpg-btn flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-bold"
        >
          <Download className="h-3.5 w-3.5 text-[#7fe3ab]" />
          讀檔
        </button>
      </div>

      {/* Compact Restart & Return to Title Row */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          id="btn-restart-game"
          type="button"
          onClick={() => (onRequestRestart ? onRequestRestart() : restartGame())}
          className="rpg-btn flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-[#b5bece]"
        >
          <RotateCcw className="h-3 w-3 text-[#e07a5f]" />
          重新開始
        </button>
        <button
          id="btn-return-title"
          type="button"
          onClick={() => (onRequestReturnTitle ? onRequestReturnTitle() : returnToTitle())}
          className="rpg-btn flex items-center justify-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-medium text-[#b5bece]"
        >
          <Home className="h-3 w-3 text-[#9ec4f0]" />
          返回標題
        </button>
      </div>

      {/* Developer-only AI Auto-Play (Spectate) trigger */}
      {!IS_STANDARD_EDITION && (
        <button
          id="btn-ai-autoplay"
          type="button"
          disabled={runtime.status !== 'playing' || aiSpectateMode !== 'off'}
          onClick={startAiAutoPlay}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[#4ea8e0]/65 bg-[#13293d] px-2.5 py-2 text-xs font-bold text-[#9ad4ff] transition-colors hover:border-[#78c2f0] hover:bg-[#1a3954] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <Bot className="h-3.5 w-3.5" />
          AI自動遊玩(觀戰)
        </button>
      )}

      {/* Virtual Directional Pad for Mouse / Touch */}
      <div className="rpg-inset flex flex-col items-center gap-1.5 rounded-md py-2">
        <span className="text-[10px] tracking-wider text-[#8d96a8]">虛擬方向鍵盤</span>
        <VirtualDPad />
      </div>
    </aside>
  );
}

function StatRow({
  id,
  icon,
  label,
  value,
  valueClass,
}: {
  id: string;
  icon: React.ReactNode;
  label: string;
  value: number;
  valueClass: string;
}) {
  return (
    <div className="rpg-inset flex items-center justify-between rounded-md px-3 py-1.5">
      <div className="flex items-center gap-2 text-xs text-[#b8c0cf]">
        {icon}
        <span>{label}</span>
      </div>
      <span id={id} className={`font-mono-num text-sm font-bold ${valueClass}`}>
        {value.toLocaleString()}
      </span>
    </div>
  );
}
