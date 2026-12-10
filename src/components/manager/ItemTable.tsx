import { useTowerStore } from '../../store/useTowerStore';
import type { ItemDef } from '../../types/schema';
import { SpritePreview } from '../common/SpritePreview';

export function ItemTable() {
  const itemsMap = useTowerStore((s) => s.project.items);
  const upsertItem = useTowerStore((s) => s.upsertItem);

  const items = Object.values(itemsMap);

  const updateEffect = (
    item: ItemDef,
    field: 'hp' | 'atk' | 'def' | 'critRate' | 'critDamage' | 'gold',
    val: number,
  ) => {
    const nextEffect = { ...item.effect };
    if (val === 0) {
      delete nextEffect[field];
    } else {
      nextEffect[field] = val;
    }
    upsertItem({ ...item, effect: nextEffect });
  };

  return (
    <div className="rpg-panel flex flex-col gap-3 rounded-lg p-4">
      <div>
        <h3 className="text-sm font-bold text-[#ebe4d3]">
          道具數值設定表（血瓶、寶石、裝備皆由 JSON 資料驅動）
        </h3>
        <p className="mt-0.5 text-xs text-[#8d96a8]">
          調整此處數值後，遊玩窗口拾取該道具將立即套用新數值
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#2e3748] text-[11px] text-[#98a1b2]">
              <th className="py-2 pr-2">圖示</th>
              <th className="py-2 px-2">名稱 / ID</th>
              <th className="py-2 px-2">分類</th>
              <th className="py-2 px-1.5 text-center">生命加成</th>
              <th className="py-2 px-1.5 text-center">攻擊加成</th>
              <th className="py-2 px-1.5 text-center">防禦加成</th>
              <th className="py-2 px-1.5 text-center">暴擊率 (+%)</th>
              <th className="py-2 px-1.5 text-center">暴擊傷害 (+%)</th>
              <th className="py-2 px-2">描述</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#202634]">
            {items.map((item) => (
              <tr key={item.id} className="hover:bg-[#1e2432]/60">
                <td className="py-2 pr-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded border border-[#2c3445] bg-[#12161f]">
                    <SpritePreview
                      spriteKey={item.spriteKey}
                      size={24}
                      tintColor={item.color}
                      alt={item.name}
                    />
                  </div>
                </td>
                <td className="py-2 px-2">
                  <input
                    type="text"
                    value={item.name}
                    onChange={(e) => upsertItem({ ...item, name: e.target.value })}
                    className="rpg-inset w-32 rounded px-2 py-1 text-xs font-semibold text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
                  />
                  <div className="font-mono-num mt-0.5 text-[10px] text-[#747e91]">{item.id}</div>
                </td>
                <td className="py-2 px-2 text-[#98a1b2]">
                  {item.category === 'key'
                    ? '鑰匙'
                    : item.category === 'potion'
                      ? '血瓶 / 藥水'
                      : item.category === 'gem'
                        ? '寶石'
                        : item.category === 'special'
                          ? '特殊功能'
                          : '裝備'}
                </td>
                <td className="py-2 px-1.5 text-center">
                  {item.category === 'key' || item.category === 'special' ? (
                    <span className="text-[#5e687a]">—</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      value={item.effect.hp ?? 0}
                      onChange={(e) =>
                        updateEffect(item, 'hp', Math.max(0, Number(e.target.value) || 0))
                      }
                      className="rpg-inset font-mono-num w-16 rounded px-1.5 py-1 text-center text-xs text-[#f58484] outline-none focus:border-[#d8a94b]"
                    />
                  )}
                </td>
                <td className="py-2 px-1.5 text-center">
                  {item.category === 'key' || item.category === 'special' ? (
                    <span className="text-[#5e687a]">—</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      value={item.effect.atk ?? 0}
                      onChange={(e) =>
                        updateEffect(item, 'atk', Math.max(0, Number(e.target.value) || 0))
                      }
                      className="rpg-inset font-mono-num w-16 rounded px-1.5 py-1 text-center text-xs text-[#f4b97f] outline-none focus:border-[#d8a94b]"
                    />
                  )}
                </td>
                <td className="py-2 px-1.5 text-center">
                  {item.category === 'key' || item.category === 'special' ? (
                    <span className="text-[#5e687a]">—</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      value={item.effect.def ?? 0}
                      onChange={(e) =>
                        updateEffect(item, 'def', Math.max(0, Number(e.target.value) || 0))
                      }
                      className="rpg-inset font-mono-num w-16 rounded px-1.5 py-1 text-center text-xs text-[#8fc2f7] outline-none focus:border-[#d8a94b]"
                    />
                  )}
                </td>
                <td className="py-2 px-1.5 text-center">
                  {item.category === 'key' || item.category === 'special' ? (
                    <span className="text-[#5e687a]">—</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      max={99}
                      value={item.effect.critRate ?? 0}
                      onChange={(e) =>
                        updateEffect(item, 'critRate', Math.max(0, Number(e.target.value) || 0))
                      }
                      className="rpg-inset font-mono-num w-16 rounded px-1.5 py-1 text-center text-xs text-[#f5c536] outline-none focus:border-[#d8a94b]"
                    />
                  )}
                </td>
                <td className="py-2 px-1.5 text-center">
                  {item.category === 'key' || item.category === 'special' ? (
                    <span className="text-[#5e687a]">—</span>
                  ) : (
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={item.effect.critDamage ?? 0}
                      onChange={(e) =>
                        updateEffect(item, 'critDamage', Math.max(0, Number(e.target.value) || 0))
                      }
                      className="rpg-inset font-mono-num w-16 rounded px-1.5 py-1 text-center text-xs text-[#ff9f43] outline-none focus:border-[#d8a94b]"
                    />
                  )}
                </td>
                <td className="py-2 px-2">
                  <input
                    type="text"
                    value={item.description}
                    onChange={(e) => upsertItem({ ...item, description: e.target.value })}
                    className="rpg-inset w-full min-w-[180px] rounded px-2 py-1 text-xs text-[#c7d0df] outline-none focus:border-[#d8a94b]"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
