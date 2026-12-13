import { useEffect } from 'react';
import { ChevronRight, MessageSquareText, Sparkles } from 'lucide-react';
import { useTowerStore } from '../../store/useTowerStore';
import { SpritePreview } from '../common/SpritePreview';

export function EventDialogueModal() {
  const activeEvent = useTowerStore((s) => s.activeEvent);
  const advanceActiveEvent = useTowerStore((s) => s.advanceActiveEvent);
  const chooseActiveEventOption = useTowerStore((s) => s.chooseActiveEventOption);

  const currentEntry = activeEvent ? activeEvent.dialogues[activeEvent.currentIndex] : null;
  const showingResponse = activeEvent ? activeEvent.choiceResponseText !== null : false;
  const activeChoices =
    !showingResponse && currentEntry?.choices && currentEntry.choices.length > 0
      ? currentEntry.choices
      : [];
  const isLastLine =
    activeEvent !== null &&
    (showingResponse
      ? activeEvent.pendingNextIndex === 'end' ||
        (typeof activeEvent.pendingNextIndex === 'number' &&
          activeEvent.pendingNextIndex >= activeEvent.dialogues.length) ||
        (activeEvent.pendingNextIndex === null &&
          activeEvent.currentIndex + 1 >= activeEvent.dialogues.length)
      : activeEvent.currentIndex + 1 >= activeEvent.dialogues.length);

  useEffect(() => {
    if (!activeEvent) return;
    const handleKey = (e: KeyboardEvent) => {
      if (activeChoices.length > 0) {
        const num = Number(e.key);
        if (num >= 1 && num <= activeChoices.length) {
          e.preventDefault();
          chooseActiveEventOption(activeChoices[num - 1].id);
        }
        return;
      }
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault();
        advanceActiveEvent();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeEvent, activeChoices, advanceActiveEvent, chooseActiveEventOption]);

  if (!activeEvent || !currentEntry) return null;

  const isBlankEvent = activeEvent.eventKind === 'blank_event';
  const speakerName =
    currentEntry.speaker?.trim() || (isBlankEvent ? '事件訊息' : activeEvent.npcName);
  const displayText = showingResponse ? activeEvent.choiceResponseText : currentEntry.text;

  return (
    <div
      id="event-dialogue-modal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-4 sm:items-center"
    >
      <div className="rpg-panel-brass w-full max-w-lg rounded-xl p-4 shadow-2xl">
        {/* Header: Portrait + Speaker + Progress */}
        <div className="flex items-center justify-between gap-3 border-b border-[#2b3447] pb-2.5">
          <div className="flex items-center gap-2.5">
            {isBlankEvent ? (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#38bdf8]/60 bg-[#0f2436] text-[#7dd3fc]">
                <Sparkles className="h-5 w-5" />
              </div>
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#b88a34]/60 bg-[#171d29]">
                <SpritePreview spriteKey={activeEvent.spriteKey} size={32} alt={activeEvent.npcName} />
              </div>
            )}
            <div>
              <div
                id="event-dialogue-speaker"
                className="flex items-center gap-1.5 text-sm font-bold text-[#f2ca74]"
              >
                <MessageSquareText className="h-3.5 w-3.5 text-[#d8a94b]" />
                <span>{speakerName}</span>
              </div>
              <div className="text-[10px] text-[#8d96a8]">
                {isBlankEvent ? `觸發事件 · ${activeEvent.npcName}` : activeEvent.npcName}
              </div>
            </div>
          </div>

          <span className="font-mono-num rounded bg-[#141925] px-2 py-0.5 text-[11px] text-[#98a1b2]">
            {activeEvent.currentIndex + 1} / {activeEvent.dialogues.length}
          </span>
        </div>

        {/* Body Text */}
        <div
          id="event-dialogue-text"
          className="rpg-inset mt-3 min-h-[84px] whitespace-pre-wrap rounded-lg p-3.5 text-sm leading-relaxed text-[#ebe4d3]"
        >
          {displayText}
        </div>

        {/* Live Variable Change / Newly Appeared NPC Badges */}
        {(activeEvent.varChangeLogs.length > 0 || activeEvent.appearedNotices.length > 0) && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {activeEvent.varChangeLogs.map((log, i) => (
              <span
                key={`v-${i}`}
                className="rounded border border-[#38bdf8]/45 bg-[#102536] px-2 py-0.5 text-[11px] font-medium text-[#7dd3fc]"
              >
                {log}
              </span>
            ))}
            {activeEvent.appearedNotices.map((notice, i) => (
              <span
                key={`a-${i}`}
                className="rounded border border-[#44b878]/60 bg-[#133322] px-2 py-0.5 text-[11px] font-bold text-[#7fe3ab]"
              >
                ✨ {notice}
              </span>
            ))}
          </div>
        )}

        {/* Choices or Continue Button */}
        {activeChoices.length > 0 ? (
          <div id="event-dialogue-choices" className="mt-3 flex flex-col gap-1.5">
            {activeChoices.map((choice, idx) => (
              <button
                key={choice.id}
                id={`event-choice-${idx}`}
                type="button"
                onClick={() => chooseActiveEventOption(choice.id)}
                className="rpg-btn flex w-full items-center justify-between gap-2 rounded-md border-[#4c5c7a] px-3 py-2 text-left text-xs font-semibold text-[#ebe4d3] transition-colors hover:border-[#d8a94b] hover:bg-[#232b3d] hover:text-[#f2ca74]"
              >
                <span className="flex items-center gap-2">
                  <span className="font-mono-num inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#141925] text-[10px] font-bold text-[#f2ca74]">
                    {idx + 1}
                  </span>
                  <span>{choice.label}</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#8d96a8]" />
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-3 flex justify-end">
            <button
              id="btn-event-dialogue-next"
              type="button"
              onClick={advanceActiveEvent}
              className="rpg-btn-gold flex items-center gap-1 rounded-md px-4 py-2 text-xs font-bold"
            >
              <span>{isLastLine ? '結束對話' : '繼續'}</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
