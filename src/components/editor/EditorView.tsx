import { useState } from 'react';
import { useTowerStore } from '../../store/useTowerStore';
import { GithubProjectUploadModal } from '../common/GithubProjectUploadModal';
import { EditorCanvas } from './EditorCanvas';
import { FloorBar } from './FloorBar';
import { ObjectPalette } from './ObjectPalette';
import { ProjectConfigModal } from './ProjectConfigModal';
import { QuickTestModal } from './QuickTestModal';
import { RandomModeBar } from './RandomModeBar';

export function EditorView() {
  const applyAndSaveProject = useTowerStore((s) => s.applyAndSaveProject);
  const [isQuickTestOpen, setQuickTestOpen] = useState(false);
  const [isConfigOpen, setConfigOpen] = useState(false);
  const [isGithubUploadOpen, setGithubUploadOpen] = useState(false);

  const handleOpenGithubUpload = () => {
    applyAndSaveProject();
    setGithubUploadOpen(true);
  };

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4">
      <RandomModeBar />

      <FloorBar
        onOpenQuickTest={() => setQuickTestOpen(true)}
        onOpenProjectConfig={() => setConfigOpen(true)}
        onOpenGithubUpload={handleOpenGithubUpload}
      />

      <div className="flex flex-col items-start gap-4 lg:flex-row">
        <ObjectPalette />
        <EditorCanvas />
      </div>

      {isQuickTestOpen && <QuickTestModal onClose={() => setQuickTestOpen(false)} />}
      {isConfigOpen && <ProjectConfigModal onClose={() => setConfigOpen(false)} />}
      <GithubProjectUploadModal
        open={isGithubUploadOpen}
        sourceLabel="地圖編輯器"
        onClose={() => setGithubUploadOpen(false)}
      />
    </div>
  );
}
