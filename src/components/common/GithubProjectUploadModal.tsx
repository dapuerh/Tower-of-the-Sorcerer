import { useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  KeyRound,
  Layers,
  Package,
  Skull,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearSavedGithubToken,
  DEFAULT_PROJECT_GITHUB_PATH,
  loadGithubSyncConfig,
  saveGithubSyncConfig,
  syncProjectJsonToGithub,
  type GithubSyncConfig,
} from '../../graphics/githubAssetSync';
import { useTowerStore } from '../../store/useTowerStore';

interface GithubProjectUploadModalProps {
  open: boolean;
  sourceLabel: string;
  onClose: () => void;
}

export function GithubProjectUploadModal({
  open,
  sourceLabel,
  onClose,
}: GithubProjectUploadModalProps) {
  const project = useTowerStore((s) => s.project);
  const applyAndSaveProject = useTowerStore((s) => s.applyAndSaveProject);

  const [githubCfg, setGithubCfg] = useState<GithubSyncConfig>(() => loadGithubSyncConfig());
  const [commitMessage, setCommitMessage] = useState(
    () => `Update tower project via ${sourceLabel}`,
  );
  const [isUploading, setIsUploading] = useState(false);
  const [statusLog, setStatusLog] = useState<{
    tone: 'success' | 'warning' | 'info';
    lines: string[];
    commitUrl?: string;
    fileUrl?: string;
  } | null>(null);

  if (!open) return null;

  const owner = githubCfg.owner.trim() || 'dapuerh';
  const repo = githubCfg.repo.trim() || 'Tower-of-the-Sorcerer';
  const branch = githubCfg.branch.trim() || 'main';
  const targetFileUrl = `https://github.com/${owner}/${repo}/blob/${branch}/${DEFAULT_PROJECT_GITHUB_PATH}`;

  const floorCount = project.floors.length;
  const monsterCount = Object.keys(project.monsters).length;
  const itemCount = Object.keys(project.items).length;

  const updateGithubCfg = (patch: Partial<GithubSyncConfig>) => {
    setGithubCfg((prev) => {
      const next = { ...prev, ...patch };
      saveGithubSyncConfig(next);
      return next;
    });
  };

  const handleClearToken = () => {
    clearSavedGithubToken();
    setGithubCfg((prev) => {
      const next = { ...prev, token: '', rememberToken: false };
      saveGithubSyncConfig(next);
      return next;
    });
    setStatusLog({ tone: 'info', lines: ['已清除瀏覽器中保存的 GitHub PAT 金鑰。'] });
  };

  const handleConfirmUpload = async () => {
    // 1. 先套用並儲存最新專案資料至本機 LocalStorage 與執行期狀態
    const latestProject = applyAndSaveProject();

    if (!githubCfg.token.trim()) {
      setStatusLog({
        tone: 'warning',
        lines: [
          '已先將目前修改套用並儲存至本機！',
          '若要同時上傳至 GitHub，請先在下方輸入具備 Contents 寫入權限的 GitHub PAT 金鑰。',
        ],
      });
      return;
    }

    setIsUploading(true);
    setStatusLog({
      tone: 'info',
      lines: [
        '已套用並儲存至本機，準備將最新專案設定上傳至 GitHub…',
      ],
    });

    const result = await syncProjectJsonToGithub(
      githubCfg,
      latestProject,
      sourceLabel,
      commitMessage,
      (progressMsg) => {
        setStatusLog({
          tone: 'info',
          lines: [progressMsg],
        });
      },
    );

    setIsUploading(false);

    if (result.ok) {
      setStatusLog({
        tone: 'success',
        lines: [
          result.message,
          `目標檔案：${DEFAULT_PROJECT_GITHUB_PATH}（共 ${latestProject.floors.length} 層 / ${Object.keys(latestProject.monsters).length} 種怪物 / ${Object.keys(latestProject.items).length} 種道具）`,
        ],
        commitUrl: result.commitUrl,
        fileUrl: result.fileUrl,
      });
    } else {
      setStatusLog({
        tone: 'warning',
        lines: ['本機已套用儲存，但上傳至 GitHub 失敗：', result.message],
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={() => !isUploading && onClose()}
    >
      <div
        id="github-project-upload-modal"
        className="rpg-panel-brass flex max-h-[90vh] w-full max-w-xl flex-col gap-3.5 overflow-y-auto rounded-lg p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#343d50] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#7c6438] bg-[#1a202c]">
              <CloudUpload className="h-4 w-4 text-[#f2ca74]" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#f2ca74]">
                套用儲存並上傳至 GitHub（{sourceLabel}）
              </h3>
              <p className="text-xs text-[#98a1b2]">
                先即時套用並儲存目前地圖／怪物／道具修改，再推送至倉庫並觸發線上版自動更新
              </p>
            </div>
          </div>
          <button
            id="btn-close-github-project-modal"
            type="button"
            disabled={isUploading}
            onClick={onClose}
            className="rounded p-1 text-[#98a1b2] hover:bg-[#232a38] hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Local Save Summary + Project Snapshot Stats */}
        <div className="rpg-inset flex flex-col gap-2 rounded-md p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#7fe3ab]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              目前已套用並保存於本機（準備同步至遠端）
            </span>
            <a
              href={targetFileUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono-num inline-flex items-center gap-1 text-[11px] text-[#7cc4ff] hover:underline"
            >
              {owner}/{repo} → {DEFAULT_PROJECT_GITHUB_PATH}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="grid grid-cols-3 gap-2 pt-1">
            <div className="flex items-center gap-2 rounded border border-[#2a3346] bg-[#12161f] px-2.5 py-1.5">
              <Layers className="h-3.5 w-3.5 text-[#f2ca74]" />
              <div>
                <div className="text-[10px] text-[#8d96a8]">樓層地圖</div>
                <div className="font-mono-num text-xs font-bold text-[#ebe4d3]">{floorCount} 層</div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded border border-[#2a3346] bg-[#12161f] px-2.5 py-1.5">
              <Skull className="h-3.5 w-3.5 text-[#f58484]" />
              <div>
                <div className="text-[10px] text-[#8d96a8]">怪物設定</div>
                <div className="font-mono-num text-xs font-bold text-[#ebe4d3]">{monsterCount} 種</div>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded border border-[#2a3346] bg-[#12161f] px-2.5 py-1.5">
              <Package className="h-3.5 w-3.5 text-[#7cc4ff]" />
              <div>
                <div className="text-[10px] text-[#8d96a8]">道具與裝備</div>
                <div className="font-mono-num text-xs font-bold text-[#ebe4d3]">{itemCount} 種</div>
              </div>
            </div>
          </div>
        </div>

        {/* GitHub Auth & Target Repo Settings (shared with AssetManagerModal!) */}
        <div className="flex flex-col gap-2.5 rounded-md border border-[#323d52] bg-[#131823] p-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#f2ca74]">
            <KeyRound className="h-3.5 w-3.5" />
            <span>GitHub 連線設定（與圖片素材共用金鑰）</span>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">
              GitHub PAT 金鑰（需具 <code className="text-[#f2ca74]">repo</code> 或{' '}
              <code className="text-[#f2ca74]">Contents: Read &amp; write</code> 權限）
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="input-project-github-pat"
                type="password"
                autoComplete="off"
                value={githubCfg.token}
                onChange={(e) => updateGithubCfg({ token: e.target.value })}
                placeholder="貼上 ghp_... 或 github_pat_..."
                className="rpg-inset font-mono-num w-full rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
              {githubCfg.token && (
                <button
                  id="btn-clear-project-github-pat"
                  type="button"
                  onClick={handleClearToken}
                  title="清除已存金鑰"
                  className="rpg-btn shrink-0 rounded px-2 py-1.5 text-[#f58484]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <label className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#98a1b2]">
              <input
                id="checkbox-project-remember-pat"
                type="checkbox"
                checked={githubCfg.rememberToken}
                onChange={(e) => updateGithubCfg({ rememberToken: e.target.checked })}
                className="accent-[#d8a94b]"
              />
              記住於此瀏覽器（未勾選則僅存本次分頁，關閉即清除）
            </label>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
            <div className="sm:col-span-4">
              <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">Owner</label>
              <input
                id="input-project-github-owner"
                type="text"
                value={githubCfg.owner}
                onChange={(e) => updateGithubCfg({ owner: e.target.value })}
                className="rpg-inset font-mono-num w-full rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
            </div>
            <div className="sm:col-span-5">
              <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">Repo</label>
              <input
                id="input-project-github-repo"
                type="text"
                value={githubCfg.repo}
                onChange={(e) => updateGithubCfg({ repo: e.target.value })}
                className="rpg-inset font-mono-num w-full rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">Branch</label>
              <input
                id="input-project-github-branch"
                type="text"
                value={githubCfg.branch}
                onChange={(e) => updateGithubCfg({ branch: e.target.value })}
                className="rpg-inset font-mono-num w-full rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-[#c8d0de]">
              提交備註（Commit Message）
            </label>
            <input
              id="input-project-commit-message"
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              className="rpg-inset w-full rounded px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
            />
          </div>
        </div>

        {/* Status Log */}
        {statusLog && (
          <div
            id="github-project-upload-feedback"
            className={`rounded-md border px-3 py-2 text-xs ${
              statusLog.tone === 'success'
                ? 'border-[#44b878]/50 bg-[#44b878]/10 text-[#7fe3ab]'
                : statusLog.tone === 'warning'
                  ? 'border-[#e29b38]/50 bg-[#e29b38]/10 text-[#f5c77e]'
                  : 'border-[#3c4963] bg-[#161c28] text-[#c7d0df]'
            }`}
          >
            {statusLog.lines.map((line, i) => (
              <div key={i} className="break-all">
                {line}
              </div>
            ))}
            {(statusLog.commitUrl || statusLog.fileUrl) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px]">
                {statusLog.commitUrl && (
                  <a
                    href={statusLog.commitUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#f2ca74] underline"
                  >
                    查看此次 GitHub Commit
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {statusLog.fileUrl && (
                  <a
                    href={statusLog.fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#7cc4ff] underline"
                  >
                    檢視 tower-project.json
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-[#2c3446] pt-3">
          <button
            id="btn-cancel-github-project-modal"
            type="button"
            disabled={isUploading}
            onClick={onClose}
            className="rpg-btn rounded-md px-3.5 py-2 text-xs font-semibold disabled:opacity-40"
          >
            關閉
          </button>
          <button
            id="btn-execute-github-project-upload"
            type="button"
            disabled={isUploading}
            onClick={() => void handleConfirmUpload()}
            className="rpg-btn-gold flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-bold disabled:opacity-50"
          >
            <CloudUpload className="h-3.5 w-3.5" />
            {isUploading ? '上傳至 GitHub 中…' : '確認上傳並保存至 GitHub'}
          </button>
        </div>
      </div>
    </div>
  );
}
