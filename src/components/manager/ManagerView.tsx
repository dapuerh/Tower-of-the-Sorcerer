import { useState } from 'react';
import { CloudUpload, HardDrive, Package, Save, Skull } from 'lucide-react';
import { isSystemTemplateProject } from '../../data/projectFactory';
import { useTowerStore } from '../../store/useTowerStore';
import { GithubProjectUploadModal } from '../common/GithubProjectUploadModal';
import { SyncStatusBadge } from '../common/SyncStatusBadge';
import { DamageSimulatorBar } from './DamageSimulatorBar';
import { ItemTable } from './ItemTable';
import { MonsterTable } from './MonsterTable';

export function ManagerView() {
  const project = useTowerStore((s) => s.project);
  const projectSyncStatus = useTowerStore((s) => s.projectSyncStatus);
  const initialHero = project.config.initialHero;
  const applyActiveProjectToLocalStorage = useTowerStore((s) => s.applyActiveProjectToLocalStorage);
  const saveActiveProjectToLocalhost = useTowerStore((s) => s.saveActiveProjectToLocalhost);
  const isSystemTemplate = isSystemTemplateProject(project);
  const [subTab, setSubTab] = useState<'monsters' | 'items'>('monsters');
  const [simAtk, setSimAtk] = useState<number>(initialHero.atk);
  const [simDef, setSimDef] = useState<number>(initialHero.def);
  const [simHp, setSimHp] = useState<number>(initialHero.hp);
  const [isGithubUploadOpen, setGithubUploadOpen] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const templateTooltip =
    '系統樣板（play00 / roguelike00）不允許儲存或上傳，僅能透過 Antigravity 提出指令修改';

  const handleApplyToLocal = async () => {
    const res = await applyActiveProjectToLocalStorage();
    setSaveNotice(res.message);
    window.setTimeout(() => setSaveNotice(null), 3800);
  };

  const handleSaveLocalhost = async () => {
    const res = await saveActiveProjectToLocalhost();
    setSaveNotice(res.message);
    window.setTimeout(() => setSaveNotice(null), 3800);
  };

  const handleOpenGithubUpload = () => {
    if (isSystemTemplate) return;
    setGithubUploadOpen(true);
  };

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

        <div className="flex flex-wrap items-center gap-2">
          {saveNotice && (
            <span
              id="manager-save-notice"
              className="rounded border border-[#44b878]/40 bg-[#142c22] px-2.5 py-1 text-[11px] font-semibold text-[#7fe3ab]"
            >
              {saveNotice}
            </span>
          )}
          <button
            id="manager-btn-apply-local"
            type="button"
            disabled={isSystemTemplate}
            onClick={() => void handleApplyToLocal()}
            title={
              isSystemTemplate
                ? templateTooltip
                : '套用並保存目前修改至瀏覽器本機（IndexedDB，與 Localhost 及 GitHub 分開）'
            }
            className="rpg-btn flex items-center gap-1.5 rounded-md border-[#44b878]/60 px-3 py-2 text-xs font-bold text-[#7fe3ab] hover:border-[#7fe3ab] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            <span>套用至本機</span>
            {!isSystemTemplate && (
              <SyncStatusBadge
                id="manager-status-project-local"
                saved={projectSyncStatus.localSaved}
                savedLabel="已保存"
                unsavedLabel="未保存"
              />
            )}
          </button>
          <button
            id="manager-btn-save-localhost"
            type="button"
            disabled={isSystemTemplate}
            onClick={() => void handleSaveLocalhost()}
            title={isSystemTemplate ? templateTooltip : '保存目前修改至 Localhost（projedit/，與上傳至 GitHub 分開）'}
            className="rpg-btn flex items-center gap-1.5 rounded-md border-[#22d3ee]/60 px-3 py-2 text-xs font-bold text-[#67e8f9] hover:border-[#67e8f9] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>保存至 Localhost</span>
            {!isSystemTemplate && (
              <SyncStatusBadge
                id="manager-status-project-localhost"
                saved={projectSyncStatus.localhostSaved}
                savedLabel="已保存"
                unsavedLabel="未保存"
              />
            )}
          </button>
          <button
            id="manager-btn-save-upload-github"
            type="button"
            disabled={isSystemTemplate}
            onClick={handleOpenGithubUpload}
            title={isSystemTemplate ? templateTooltip : '直接上傳至 GitHub（不會自動保存至 Localhost）'}
            className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CloudUpload className="h-3.5 w-3.5" />
            <span>上傳至 GitHub</span>
            {!isSystemTemplate && (
              <SyncStatusBadge
                id="manager-status-project-github"
                saved={projectSyncStatus.githubUploaded}
                savedLabel="已上傳"
                unsavedLabel="未上傳"
              />
            )}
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

      <GithubProjectUploadModal
        open={isGithubUploadOpen}
        sourceLabel="怪物與道具後台"
        onClose={() => setGithubUploadOpen(false)}
      />
    </div>
  );
}
