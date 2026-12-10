import { useState } from 'react';
import { EditorCanvas } from './EditorCanvas';
import { FloorBar } from './FloorBar';
import { ObjectPalette } from './ObjectPalette';
import { ProjectConfigModal } from './ProjectConfigModal';
import { QuickTestModal } from './QuickTestModal';

export function EditorView() {
  const [isQuickTestOpen, setQuickTestOpen] = useState(false);
  const [isConfigOpen, setConfigOpen] = useState(false);

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4">
      <FloorBar
        onOpenQuickTest={() => setQuickTestOpen(true)}
        onOpenProjectConfig={() => setConfigOpen(true)}
      />

      <div className="flex flex-col items-start gap-4 lg:flex-row">
        <ObjectPalette />
        <EditorCanvas />
      </div>

      {isQuickTestOpen && <QuickTestModal onClose={() => setQuickTestOpen(false)} />}
      {isConfigOpen && <ProjectConfigModal onClose={() => setConfigOpen(false)} />}
    </div>
  );
}
