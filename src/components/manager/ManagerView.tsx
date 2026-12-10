import { useState } from 'react';
import { Package, Skull } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';
import { DamageSimulatorBar } from './DamageSimulatorBar';
import { ItemTable } from './ItemTable';
import { MonsterTable } from './MonsterTable';

export function ManagerView() {
  const initialHero = useTowerStore((s) => s.project.config.initialHero);
  const [subTab, setSubTab] = useState<'monsters' | 'items'>('monsters');
  const [simAtk, setSimAtk] = useState<number>(initialHero.atk);
  const [simDef, setSimDef] = useState<number>(initialHero.def);
  const [simHp, setSimHp] = useState<number>(initialHero.hp);

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 rounded-lg border border-[#2a3244] bg-[#12161f] p-1">
          <button
            id="manager-tab-monsters"
            type="button"
            onClick={() => setSubTab('monsters')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subTab === 'monsters'
                ? 'bg-[#b88a34] text-[#12100b]'
                : 'text-[#b5bece] hover:bg-[#1c2230]'
            }`}
          >
            <Skull className="h-3.5 w-3.5" />
            怪物數值管理
          </button>
          <button
            id="manager-tab-items"
            type="button"
            onClick={() => setSubTab('items')}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
              subTab === 'items'
                ? 'bg-[#b88a34] text-[#12100b]'
                : 'text-[#b5bece] hover:bg-[#1c2230]'
            }`}
          >
            <Package className="h-3.5 w-3.5" />
            道具數值管理
          </button>
        </div>
      </div>

      {subTab === 'monsters' ? (
        <>
          <DamageSimulatorBar
            simAtk={simAtk}
            simDef={simDef}
            simHp={simHp}
            onChangeAtk={setSimAtk}
            onChangeDef={setSimDef}
            onChangeHp={setSimHp}
          />
          <MonsterTable simAtk={simAtk} simDef={simDef} simHp={simHp} />
        </>
      ) : (
        <ItemTable />
      )}
    </div>
  );
}
