import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  HardDriveDownload,
  KeyRound,
  Loader2,
  Package,
  RefreshCw,
  Rocket,
  X,
} from 'lucide-react';
import {
  getProjectFilePath,
  normalizeProjectId,
  projectIdToSlug,
} from '../../data/projectFactory';
import { getProjectMode } from '../../engine/floorLabel';
import {
  fetchPortableExeReleaseInfo,
  loadGithubSyncConfig,
  saveGithubSyncConfig,
  triggerPortableExeBuild,
  type GithubSyncConfig,
  type PortableExeAssetInfo,
} from '../../graphics/githubAssetSync';
import { useTowerStore } from '../../store/useTowerStore';

interface PortableExeModalProps {
  open: boolean;
  onClose: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function PortableExeModal({ open, onClose }: PortableExeModalProps) {
  const project = useTowerStore((s) => s.project);
  const [githubCfg, setGithubCfg] = useState<GithubSyncConfig>(() => loadGithubSyncConfig());
  const [loading, setLoading] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [assetInfo, setAssetInfo] = useState<PortableExeAssetInfo | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    tone: 'info' | 'success' | 'warning';
    text: string;
    actionsUrl?: string;
  } | null>(null);

  const mode = getProjectMode(project);
  const projectId = normalizeProjectId(mode, project.meta.projectId);
  const slug = projectIdToSlug(projectId);
  const filePath = getProjectFilePath(mode, projectId);
  const expectedFileName = `Tower-of-the-Sorcerer-${slug}-Portable.exe`;

  const owner = githubCfg.owner.trim() || 'dapuerh';
  const repo = githubCfg.repo.trim() || 'Tower-of-the-Sorcerer';
  const releasesPageUrl = `https://github.com/${owner}/${repo}/releases/tag/portable-exe`;

  const checkRelease = async () => {
    setLoading(true);
    setStatusMsg(null);
    const info = await fetchPortableExeReleaseInfo(owner, repo, slug);
    setAssetInfo(info);
    setLoading(false);
  };

  useEffect(() => {
    if (!open) return;
    void checkRelease();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slug, owner, repo]);

  if (!open) return null;

  const handleTriggerBuild = async () => {
    if (!githubCfg.token.trim()) {
      setStatusMsg({
        tone: 'warning',
        text: '請先輸入具備 Actions / Contents 寫入權限的 GitHub PAT 金鑰，即可在雲端自動打包 Tauri Portable 免安裝 .exe！',
      });
      return;
    }
    setTriggering(true);
    setStatusMsg({
      tone: 'info',
      text: `正在透過 GitHub Actions（Tauri Windows Portable）啟動 ${projectId} 打包作業…`,
    });
    const res = await triggerPortableExeBuild(githubCfg, projectId);
    setTriggering(false);
    setStatusMsg({
      tone: res.ok ? 'success' : 'warning',
      text: res.message,
      actionsUrl: res.actionsUrl,
    });
  };

  return (
    <div
      id="portable-exe-modal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={() => !triggering && onClose()}
    >
      <div
        className="rpg-panel-brass flex max-h-[90vh] w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-xl p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#2b3447] pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-md border border-[#38bdf8]/60 bg-[#0f2436] text-[#7dd3fc]">
              <HardDriveDownload className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#f2ca74]">
                下載免安裝版 Portable .exe（Tauri）
              </h2>
              <p className="font-mono-num text-[11px] text-[#8d96a8]">
                專案：{projectId}（{mode === 'fixed' ? '固定樓層版本' : '隨機生成版本'}）· {filePath}
              </p>
            </div>
          </div>
          <button
            id="btn-close-portable-exe-modal"
            type="button"
            onClick={onClose}
            className="rpg-btn rounded-md p-1.5 text-[#98a1b2] hover:text-[#ebe4d3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tauri Portable Summary */}
        <div className="rpg-inset flex flex-col gap-2 rounded-lg p-3.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-bold text-[#ebe4d3]">
              <Package className="h-4 w-4 text-[#d8a94b]" />
              輸出檔名
            </span>
            <span className="font-mono-num text-[11px] text-[#7dd3fc]">{expectedFileName}</span>
          </div>
          <p className="text-[11px] leading-relaxed text-[#98a1b2]">
            採用 <strong>Tauri v2</strong> 單檔免安裝版（Portable）打包，體積輕量且無須安裝，下載後雙擊即可離線遊玩（含本專案最新地圖、怪物、道具、NPC 與圖片素材）。
          </p>
        </div>

        {/* Release Availability Check */}
        <div className="rpg-panel flex flex-col gap-2.5 rounded-lg border border-[#2c3548] p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#f2ca74]">目前可用的 Portable .exe 下載</span>
            <button
              type="button"
              onClick={() => void checkRelease()}
              disabled={loading}
              className="rpg-btn flex items-center gap-1 rounded px-2 py-1 text-[11px] text-[#c8d0de]"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              重新檢查
            </button>
          </div>

          {loading ? (
            <div className="flex items-center gap-2 py-2 text-xs text-[#98a1b2]">
              <Loader2 className="h-4 w-4 animate-spin text-[#7dd3fc]" />
              正在檢查 GitHub Releases 的 Portable .exe 版本…
            </div>
          ) : assetInfo ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#7fe3ab]">
                <span className="flex items-center gap-1 font-semibold">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  已就緒：{assetInfo.name}
                </span>
                <span className="font-mono-num text-[#98a1b2]">
                  {formatBytes(assetInfo.size)} · {new Date(assetInfo.updatedAt).toLocaleString()}
                </span>
              </div>
              <a
                id="btn-download-portable-exe-link"
                href={assetInfo.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rpg-btn-gold flex w-full items-center justify-center gap-2 rounded-md py-2.5 text-sm font-bold"
              >
                <Download className="h-4 w-4" />
                立即下載 {expectedFileName}
              </a>
            </div>
          ) : (
            <div className="flex flex-col gap-2 text-xs text-[#b8c0cf]">
              <p className="text-[11px] leading-relaxed text-[#98a1b2]">
                尚未在 GitHub Releases 找到 <code className="text-[#f2ca74]">{expectedFileName}</code>。
                若剛建立或更新專案，請先按「保存並上傳至 GitHub」，再點擊下方按鈕啟動 Tauri 雲端打包（約 3–5 分鐘完成並自動發佈至此下載）。
              </p>
              <a
                href={releasesPageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rpg-btn inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold text-[#7dd3fc]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                前往 GitHub Releases 頁面檢視
              </a>
            </div>
          )}
        </div>

        {/* Trigger Cloud Tauri Build */}
        <div className="rpg-inset flex flex-col gap-2.5 rounded-lg p-3.5">
          <div className="text-xs font-bold text-[#c8d0de]">
            雲端重新打包（GitHub Actions · Tauri Portable）
          </div>
          <label className="flex flex-col gap-1 text-[11px] text-[#98a1b2]">
            <span className="flex items-center gap-1">
              <KeyRound className="h-3 w-3 text-[#d8a94b]" />
              GitHub PAT（需具備 Actions 與 Contents 寫入權限；與「保存並上傳至 GitHub」共用）
            </span>
            <input
              id="portable-exe-github-token"
              type="password"
              value={githubCfg.token}
              onChange={(e) => {
                const next = { ...githubCfg, token: e.target.value };
                setGithubCfg(next);
                saveGithubSyncConfig(next);
              }}
              placeholder="ghp_... 或 github_pat_..."
              className="rpg-inset font-mono-num rounded-md px-2.5 py-1.5 text-xs text-[#ebe4d3] outline-none focus:border-[#d8a94b]"
            />
          </label>

          <button
            id="btn-trigger-tauri-build"
            type="button"
            disabled={triggering}
            onClick={() => void handleTriggerBuild()}
            className="rpg-btn flex items-center justify-center gap-1.5 rounded-md border-[#38bdf8]/60 py-2 text-xs font-bold text-[#7dd3fc] hover:border-[#38bdf8] disabled:opacity-50"
          >
            {triggering ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Rocket className="h-3.5 w-3.5" />
            )}
            一鍵觸發雲端 Tauri 打包（{projectId}）
          </button>

          {statusMsg && (
            <div
              className={`rounded-md border px-3 py-2 text-[11px] leading-relaxed ${
                statusMsg.tone === 'success'
                  ? 'border-[#44b878]/60 bg-[#133322] text-[#7fe3ab]'
                  : statusMsg.tone === 'warning'
                    ? 'border-[#e05353]/60 bg-[#2b1418] text-[#f79494]'
                    : 'border-[#38bdf8]/50 bg-[#102536] text-[#7dd3fc]'
              }`}
            >
              <div>{statusMsg.text}</div>
              {statusMsg.actionsUrl && (
                <a
                  href={statusMsg.actionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-semibold underline"
                >
                  檢視 GitHub Actions 打包進度
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-[#2b3447] pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rpg-btn rounded-md px-4 py-1.5 text-xs font-semibold"
          >
            關閉
          </button>
        </div>
      </div>
    </div>
  );
}
