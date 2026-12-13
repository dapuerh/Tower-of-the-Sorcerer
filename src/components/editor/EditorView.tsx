import { useState } from 'react';
import { useTowerStore } from '../../store/useTowerStore';
import { GithubProjectUploadModal } from '../common/GithubProjectUploadModal';
import { EditorCanvas } from './EditorCanvas';
import { FloorBar } from './FloorBar';
import { NpcEventEditorModal } from './NpcEventEditorModal';
import { ObjectPalette } from './ObjectPalette';
import { ProjectConfigModal } from './ProjectConfigModal';
import { QuickTestModal } from './QuickTestModal';
import { RandomModeBar } from './RandomModeBar';
import { VariableManagerModal } from './VariableManagerModal';

export function EditorView() {
  const applyAndSaveProject = useTowerStore((s) => s.applyAndSaveProject);
  const [isQuickTestOpen, setQuickTestOpen] = useState(false);
  const [isConfigOpen, setConfigOpen] = useState(false);
  const [isVariablesOpen, setVariablesOpen] = useState(false);
  const [isGithubUploadOpen, setGithubUploadOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);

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
        onOpenVariables={() => setVariablesOpen(true)}
        onOpenGithubUpload={handleOpenGithubUpload}
      />

      <div className="flex flex-col items-start gap-4 lg:flex-row">
        <ObjectPalette onEditEvent={(npcId) => setEditingEventId(npcId)} />
        <EditorCanvas onEditEvent={(npcId) => setEditingEventId(npcId)} />
      </div>

      {isQuickTestOpen && <QuickTestModal onClose={() => setQuickTestOpen(false)} />}
      {isConfigOpen && <ProjectConfigModal onClose={() => setConfigOpen(false)} />}
      {isVariablesOpen && <VariableManagerModal onClose={() => setVariablesOpen(false)} />}
      {editingEventId && (
        <NpcEventEditorModal npcId={editingEventId} onClose={() => setEditingEventId(null)} />
      )}
      <GithubProjectUploadModal
        open={isGithubUploadOpen}
        sourceLabel="地圖編輯器"
        onClose={() => setGithubUploadOpen(false)}
      />
    </div>
  );
}
