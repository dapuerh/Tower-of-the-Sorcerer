import { useMemo, useState } from 'react';
import {
  formatFloorLabel,
  getProjectMode,
  isBottomFloor,
  isTopFloor,
} from '../../engine/floorLabel';
import { Compass, Lock, MapPin, X } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';

const TELEPORT_CHUNK_SIZE = 50;

export function TeleporterModal() {
  const isOpen = useTowerStore((s) => s.isTeleporterOpen);
  const setOpen = useTowerStore((s) => s.setTeleporterOpen);
  const project = useTowerStore((s) => s.project);
  const floors = project.floors;
  const currentFloor = useTowerStore((s) => s.runtime.currentFloor);
  const visitedFloors = useTowerStore((s) => s.runtime.visitedFloors);
  const teleportFloor = useTowerStore((s) => s.teleportFloor);

  const [selectedChunk, setSelectedChunk] = useState(0);

  const projectMode = getProjectMode(project);
  const inTop = isTopFloor(currentFloor, project);
  const inBottom = isBottomFloor(currentFloor, project);
  const canUseTeleporterHere = !inTop && !inBottom;

  const sortedFloors = useMemo(
    () =>
      [...floors]
        .filter(
          (f) =>
            !f.hidden &&
            !isTopFloor(f.floorNumber, project) &&
            !isBottomFloor(f.floorNumber, project),
        )
        .sort((a, b) => a.floorNumber - b.floorNumber),
    [floors, project],
  );

  const chunks = useMemo(() => {
    if (sortedFloors.length <= 55) return [sortedFloors];
    const list: (typeof sortedFloors)[] = [];
    for (let i = 0; i < sortedFloors.length; i += TELEPORT_CHUNK_SIZE) {
      list.push(sortedFloors.slice(i, i + TELEPORT_CHUNK_SIZE));
    }
    return list;
  }, [sortedFloors]);

  if (!isOpen) return null;

  const safeChunkIdx = Math.min(selectedChunk, Math.max(0, chunks.length - 1));
  const visibleFloors = chunks[safeChunkIdx] ?? sortedFloors;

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
                {projectMode === 'fixed'
                  ? '可傳送至已探索過的常規／地牢樓層（最頂層與最底層不允許傳送）'
                  : '僅可於 0/F ～ 50/F 之間傳送（最頂層與最底層不允許傳送）'}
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
            {inBottom
              ? '已進入最底層，無法使用傳送功能！'
              : '最頂層不允許使用傳送功能！'}
          </div>
        )}

        {chunks.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1">
            {chunks.map((chunk, idx) => {
              const first = chunk[0];
              const last = chunk[chunk.length - 1];
              const label = `${formatFloorLabel(first.floorNumber, 'F', project)}–${formatFloorLabel(last.floorNumber, 'F', project)}`;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setSelectedChunk(idx)}
                  className={`font-mono-num rounded px-2 py-0.5 text-[10px] font-bold ${
                    idx === safeChunkIdx
                      ? 'bg-[#b88a34] text-[#12100b]'
                      : 'bg-[#151a25] text-[#98a1b2] hover:text-[#ebe4d3]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto pr-1">
          {visibleFloors.map((floor) => {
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
                  <span className="font-mono-num text-sm font-bold">
                    {formatFloorLabel(floor.floorNumber, '/F', project)}
                  </span>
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
