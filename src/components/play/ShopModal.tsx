import { useEffect } from 'react';
import { Biohazard, Coins, Heart, Shield, ShieldOff, Sword, X } from 'lucide-react';
import { normalizeWeakenLevel } from '../../engine/combat';
import { getShopCost } from '../../engine/gameLogic';
import { useTowerStore } from '../../store/useTowerStore';
import { SpritePreview } from '../common/SpritePreview';

export function ShopModal() {
  const isOpen = useTowerStore((s) => s.isShopOpen);
  const aiSpectateMode = useTowerStore((s) => s.aiSpectateMode);
  const setShopOpen = useTowerStore((s) => s.setShopOpen);
  const shop = useTowerStore((s) => s.project.config.shop);
  const runtime = useTowerStore((s) => s.runtime);
  const buyShopStat = useTowerStore((s) => s.buyShopStat);
  const buyShopCurePoison = useTowerStore((s) => s.buyShopCurePoison);
  const buyShopCureWeaken = useTowerStore((s) => s.buyShopCureWeaken);

  // Hotkey Q to close/leave shop (disabled during AI Spectate)
  useEffect(() => {
    if (!isOpen || aiSpectateMode !== 'off') return;
    const onKeyDown = (e: KeyboardEvent) => {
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
      if (e.key === 'q' || e.key === 'Q') {
        e.preventDefault();
        setShopOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, aiSpectateMode, setShopOpen]);

  if (!isOpen) return null;

  const cost = getShopCost(shop, runtime.shopPurchases);
  const canAfford = runtime.hero.gold >= cost;

  const cureCost = Math.max(0, shop.antidoteCost ?? 30);
  const poisonLevel = runtime.hero.statuses?.poisonLevel ?? 0;
  const isPoisoned = poisonLevel > 0;
  const canCurePoison = isPoisoned && runtime.hero.gold >= cureCost;

  const weakenLevel = normalizeWeakenLevel(runtime.hero.statuses);
  const isWeakened = weakenLevel > 0;
  const canCureWeaken = isWeakened && runtime.hero.gold >= cureCost;

  const options: {
    stat: 'hp' | 'atk' | 'def';
    label: string;
    gain: string;
    icon: React.ReactNode;
    accent: string;
  }[] = [
    {
      stat: 'hp',
      label: '強化生命值',
      gain: `生命 +${shop.hpGain}`,
      icon: <Heart className="h-4 w-4 text-[#e05353]" />,
      accent: 'text-[#f58484]',
    },
    {
      stat: 'atk',
      label: '鍛造攻擊力',
      gain: `攻擊 +${shop.atkGain}`,
      icon: <Sword className="h-4 w-4 text-[#e8984c]" />,
      accent: 'text-[#f4b97f]',
    },
    {
      stat: 'def',
      label: '堅固防禦力',
      gain: `防禦 +${shop.defGain}`,
      icon: <Shield className="h-4 w-4 text-[#5fa4f0]" />,
      accent: 'text-[#8fc2f7]',
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        id="shop-modal"
        className="rpg-panel-brass w-full max-w-md rounded-lg p-5"
      >
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-md border border-[#7c6438] bg-[#141822]">
              <SpritePreview spriteKey="npc_shop" size={34} alt={shop.name} />
            </div>
            <div>
              <h3 id="shop-modal-title" className="text-base font-bold text-[#f2ca74]">
                {shop.name}
              </h3>
              <p className="text-xs text-[#98a1b2]">
                {shop.pricingMode === 'linear'
                  ? `能力強化每次遞增 +${shop.costStep} 金幣（已購買 ${runtime.shopPurchases} 次）`
                  : `固定定價模式（已購買 ${runtime.shopPurchases} 次）`}
              </p>
            </div>
          </div>
          <button
            id="btn-close-shop"
            type="button"
            onClick={() => setShopOpen(false)}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
            title="離開商店 (Q / Esc)"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Gold & Current Cost Summary */}
        <div className="rpg-inset mt-4 flex items-center justify-between rounded-md px-3.5 py-2.5">
          <div className="flex items-center gap-2 text-xs text-[#b8c0cf]">
            <Coins className="h-4 w-4 text-[#f0c239]" />
            <span>持有金幣</span>
            <span id="shop-hero-gold" className="font-mono-num text-sm font-bold text-[#f5d56e]">
              {runtime.hero.gold}
            </span>
          </div>
          <div className="text-xs text-[#b8c0cf]">
            強化費用：
            <span
              id="shop-current-cost"
              className={`font-mono-num ml-1 text-sm font-bold ${
                canAfford ? 'text-[#7fe3ab]' : 'text-[#f58484]'
              }`}
            >
              {cost} G
            </span>
          </div>
        </div>

        {/* Upgrade Choices */}
        <div className="mt-3.5 flex flex-col gap-2">
          {options.map((opt) => (
            <button
              key={opt.stat}
              id={`shop-buy-${opt.stat}`}
              type="button"
              disabled={!canAfford}
              onClick={() => buyShopStat(opt.stat)}
              className="rpg-btn flex items-center justify-between rounded-md px-3.5 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-45"
            >
              <div className="flex items-center gap-2.5">
                {opt.icon}
                <div>
                  <div className="text-sm font-semibold text-[#ebe4d3]">{opt.label}</div>
                  <div className={`font-mono-num text-xs font-bold ${opt.accent}`}>{opt.gain}</div>
                </div>
              </div>
              <span className="font-mono-num rounded bg-[#141822] px-2.5 py-1 text-xs font-bold text-[#f2ca74]">
                -{cost} G
              </span>
            </button>
          ))}

          {/* Fixed-price Cure Poison Service */}
          <button
            id="shop-buy-cure-poison"
            type="button"
            disabled={!canCurePoison}
            onClick={buyShopCurePoison}
            className="rpg-btn mt-1 flex items-center justify-between rounded-md border-[#2d5a42] px-3.5 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-45"
          >
            <div className="flex items-center gap-2.5">
              <Biohazard className="h-4 w-4 text-[#4cd97b]" />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[#ebe4d3]">
                  <span>解毒治療</span>
                  <span className="rounded bg-[#173023] px-1.5 py-0.5 text-[10px] font-bold text-[#6ef09a]">
                    固定價
                  </span>
                </div>
                <div className="text-xs font-semibold text-[#7fe3ab]">
                  {isPoisoned
                    ? `解除目前【中毒 ${poisonLevel} 級】狀態`
                    : '目前未中毒（無需解毒）'}
                </div>
              </div>
            </div>
            <span className="font-mono-num rounded bg-[#141822] px-2.5 py-1 text-xs font-bold text-[#6ef09a]">
              -{cureCost} G
            </span>
          </button>

          {/* Fixed-price Cure Weaken Service */}
          <button
            id="shop-buy-cure-weaken"
            type="button"
            disabled={!canCureWeaken}
            onClick={buyShopCureWeaken}
            className="rpg-btn flex items-center justify-between rounded-md border-[#5a3b7a] px-3.5 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-45"
          >
            <div className="flex items-center gap-2.5">
              <ShieldOff className="h-4 w-4 text-[#c084fc]" />
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-[#ebe4d3]">
                  <span>解除衰弱</span>
                  <span className="rounded bg-[#2b1a3f] px-1.5 py-0.5 text-[10px] font-bold text-[#d8b4fe]">
                    固定價
                  </span>
                </div>
                <div className="text-xs font-semibold text-[#d8b4fe]">
                  {isWeakened
                    ? `解除目前【衰弱 ${weakenLevel} 級】狀態`
                    : '目前未衰弱（無需治療）'}
                </div>
              </div>
            </div>
            <span className="font-mono-num rounded bg-[#141822] px-2.5 py-1 text-xs font-bold text-[#d8b4fe]">
              -{cureCost} G
            </span>
          </button>
        </div>

        {!canAfford && !canCurePoison && !canCureWeaken && (
          <p className="mt-3 text-center text-xs text-[#f58484]">
            金幣不足，擊敗怪物累積金幣後再回來吧！
          </p>
        )}

        <div className="mt-4 flex items-center justify-between border-t border-[#2c3445] pt-3">
          <span className="text-[11px] text-[#7d879b]">快捷鍵：按 Q 或 Esc 離開商店</span>
          <button
            id="btn-leave-shop"
            type="button"
            onClick={() => setShopOpen(false)}
            className="rpg-btn rounded-md px-4 py-1.5 text-xs font-semibold"
          >
            離開商店 (Q)
          </button>
        </div>
      </div>
    </div>
  );
}
