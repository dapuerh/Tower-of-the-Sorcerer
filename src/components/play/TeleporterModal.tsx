import { formatFloorLabel } from '../../engine/floorLabel';
import { Compass, Lock, MapPin, X } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';

export function TeleporterModal() {
  const isOpen = useTowerStore((s) => s.isTeleporterOpen);
  const setOpen = useTowerStore((s) => s.setTeleporterOpen);
  const floors = useTowerStore((s) => s.project.floors);
  const currentFloor = useTowerStore((s) => s.runtime.currentFloor);
  const visitedFloors = useTowerStore((s) => s.runtime.visitedFloors);
  const teleportFloor = useTowerStore((s) => s.teleportFloor);

  if (!isOpen) return null;

  const canUseTeleporterHere = currentFloor >= 0 && currentFloor <= 50;
  const sortedFloors = [...floors]
    .filter((f) => !f.hidden && f.floorNumber >= 0 && f.floorNumber <= 50)
    .sort((a, b) => a.floorNumber - b.floorNumber);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div
        id="teleporter-modal"
        className="rpg-panel-brass w-full max-w-md rounded-lg p-5"
      >
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-[#f2ca74]" />
            <div>
              <h3 className="text-base font-bold text-[#f2ca74]">樓層傳送器</h3>
              <p className="text-xs text-[#98a1b2]">
                僅可於 0/F ～ 50/F 之間傳送（最頂層與最底層不允許傳送）
              </p>
            </div>
          </div>
          <button
            id="btn-close-teleporter"
            type="button"
            onClick={() => setOpen(false)}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {!canUseTeleporterHere && (
          <div className="mt-3 rounded border border-[#a64242]/70 bg-[#361519] px-3 py-2 text-xs font-semibold text-[#ff9494]">
            {currentFloor < 0
              ? '已進入最底層，無法使用傳送功能！'
              : '最頂層不允許使用傳送功能！'}
          </div>
        )}

        <div className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
          {sortedFloors.map((floor) => {
            const visited = visitedFloors.includes(floor.floorNumber);
            const isCurrent = floor.floorNumber === currentFloor;

            return (
              <button
                key={floor.floorNumber}
                id={`teleport-floor-${floor.floorNumber}`}
                type="button"
                disabled={!canUseTeleporterHere || !visited || isCurrent}
                onClick={() => teleportFloor(floor.floorNumber)}
                className={`flex items-center justify-between rounded-md border px-3.5 py-2.5 text-left transition-colors ${
                  isCurrent
                    ? 'border-[#d8a94b] bg-[#d8a94b]/15 text-[#f2ca74]'
                    : visited && canUseTeleporterHere
                      ? 'rpg-btn text-[#ebe4d3]'
                      : 'cursor-not-allowed border-[#222938] bg-[#10131a] text-[#5c6578]'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {visited ? (
                    <MapPin className="h-4 w-4 text-[#d8a94b]" />
                  ) : (
                    <Lock className="h-4 w-4 text-[#5c6578]" />
                  )}
                  <span className="font-mono-num text-sm font-bold">{formatFloorLabel(floor.floorNumber)}</span>
                </div>

                <span className="text-xs font-semibold">
                  {isCurrent ? '目前所在' : visited ? '立即傳送' : '尚未探索'}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 flex justify-end border-t border-[#2c3445] pt-3">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rpg-btn rounded-md px-4 py-1.5 text-xs font-semibold"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}
