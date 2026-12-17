import {
  buildProjectEntryMeta,
  getProjectFilePath,
  getProjectPublicPlayUrl,
  isSystemTemplateProject,
  normalizeProjectId,
} from '../data/projectFactory';
import { getProjectMode } from '../engine/floorLabel';
import type { ProjectEntryMeta, TowerProjectData } from '../types/schema';

export interface PendingGithubAsset {
  key: string;
  label: string;
  relativePath: string;
  dataUrl: string;
}

export interface GithubSyncConfig {
  owner: string;
  repo: string;
  branch: string;
  token: string;
  rememberToken: boolean;
}

export interface GithubSyncResult {
  ok: boolean;
  message: string;
  commitSha?: string;
  commitUrl?: string;
  treeUrl?: string;
  fileUrl?: string;
  publicPlayUrl?: string;
  uploadedPaths?: string[];
}

export const DEFAULT_PROJECT_GITHUB_PATH = 'public/tower-project.json';

export const DEFAULT_GITHUB_OWNER = 'dapuerh';
export const DEFAULT_GITHUB_REPO = 'Tower-of-the-Sorcerer';
export const DEFAULT_GITHUB_BRANCH = 'main';

const CONFIG_STORAGE_KEY = 'magic_tower_github_sync_cfg_v1';
const SESSION_TOKEN_KEY = 'magic_tower_github_sync_token_session_v1';
const LOCAL_TOKEN_KEY = 'magic_tower_github_sync_token_local_v1';

export function loadGithubSyncConfig(): GithubSyncConfig {
  const defaults: GithubSyncConfig = {
    owner: DEFAULT_GITHUB_OWNER,
    repo: DEFAULT_GITHUB_REPO,
    branch: DEFAULT_GITHUB_BRANCH,
    token: '',
    rememberToken: false,
  };
  if (typeof window === 'undefined') return defaults;

  try {
    const rawCfg = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (rawCfg) {
      const parsed = JSON.parse(rawCfg) as Partial<GithubSyncConfig>;
      if (typeof parsed.owner === 'string' && parsed.owner.trim()) defaults.owner = parsed.owner.trim();
      if (typeof parsed.repo === 'string' && parsed.repo.trim()) defaults.repo = parsed.repo.trim();
      if (typeof parsed.branch === 'string' && parsed.branch.trim()) defaults.branch = parsed.branch.trim();
      if (typeof parsed.rememberToken === 'boolean') defaults.rememberToken = parsed.rememberToken;
    }
    const localToken = window.localStorage.getItem(LOCAL_TOKEN_KEY) ?? '';
    const sessionToken = window.sessionStorage.getItem(SESSION_TOKEN_KEY) ?? '';
    if (localToken) {
      defaults.token = localToken;
      defaults.rememberToken = true;
    } else if (sessionToken) {
      defaults.token = sessionToken;
    }
  } catch {
    // Ignore storage errors
  }
  return defaults;
}

export function saveGithubSyncConfig(cfg: GithubSyncConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CONFIG_STORAGE_KEY,
      JSON.stringify({
        owner: cfg.owner.trim() || DEFAULT_GITHUB_OWNER,
        repo: cfg.repo.trim() || DEFAULT_GITHUB_REPO,
        branch: cfg.branch.trim() || DEFAULT_GITHUB_BRANCH,
        rememberToken: cfg.rememberToken,
      }),
    );
    const trimmedToken = cfg.token.trim();
    if (!trimmedToken) {
      window.localStorage.removeItem(LOCAL_TOKEN_KEY);
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } else if (cfg.rememberToken) {
      window.localStorage.setItem(LOCAL_TOKEN_KEY, trimmedToken);
      window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
    } else {
      window.sessionStorage.setItem(SESSION_TOKEN_KEY, trimmedToken);
      window.localStorage.removeItem(LOCAL_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function clearSavedGithubToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCAL_TOKEN_KEY);
    window.sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

function extractBase64Payload(dataUrl: string): string | null {
  const match = dataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/);
  return match ? match[1] : null;
}

async function githubFetchJson<T>(
  url: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (!res.ok) {
    let apiMsg = '';
    try {
      const errJson = (await res.json()) as { message?: string };
      apiMsg = errJson.message ?? '';
    } catch {
      apiMsg = await res.text().catch(() => '');
    }

    if (res.status === 401) {
      throw new Error('GitHub Token 無效或已過期（HTTP 401），請重新確認 PAT 金鑰。');
    }
    if (res.status === 403) {
      throw new Error(
        `GitHub 權限不足（HTTP 403${apiMsg ? `：${apiMsg}` : ''}），請確認 PAT 已勾選 repo 或 Contents 讀寫權限。`,
      );
    }
    if (res.status === 404) {
      throw new Error(
        `找不到目標倉庫或分支（HTTP 404${apiMsg ? `：${apiMsg}` : ''}），請檢查 Owner / Repo / Branch 是否正確。`,
      );
    }
    if (res.status === 409 || res.status === 422) {
      throw new Error(`GitHub 分支更新衝突（HTTP ${res.status}${apiMsg ? `：${apiMsg}` : ''}），請稍後重試。`);
    }
    throw new Error(`GitHub API 錯誤（HTTP ${res.status}${apiMsg ? `：${apiMsg}` : ''}）`);
  }

  return (await res.json()) as T;
}

/**
 * 透過 GitHub Git Data API 以「單一原子性 Commit」一次批次上傳所有已選圖片至
 * `https://github.com/{owner}/{repo}/tree/{branch}/assets/images/...` 對應路徑。
 */
export async function syncAssetsToGithub(
  config: GithubSyncConfig,
  assets: PendingGithubAsset[],
  onProgress?: (message: string) => void,
): Promise<GithubSyncResult> {
  const owner = config.owner.trim() || DEFAULT_GITHUB_OWNER;
  const repo = config.repo.trim() || DEFAULT_GITHUB_REPO;
  const branch = config.branch.trim() || DEFAULT_GITHUB_BRANCH;
  const token = config.token.trim();

  if (!token) {
    return {
      ok: false,
      message: '請先於上方「GitHub 同步設定」輸入具備寫入權限的 GitHub PAT 金鑰。',
    };
  }

  if (assets.length === 0) {
    return {
      ok: false,
      message: '目前沒有待上傳至 GitHub 的新圖片素材，請先選擇或拖曳 PNG 圖片。',
    };
  }

  const baseApi = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  try {
    // 1. 取得目標分支最新 commit SHA
    onProgress?.(`正在連線至 ${owner}/${repo} (${branch})…`);
    const refData = await githubFetchJson<{ object: { sha: string } }>(
      `${baseApi}/git/ref/heads/${encodeURIComponent(branch)}`,
      token,
    );
    const headSha = refData.object.sha;

    // 2. 取得最新 commit 對應的 base tree SHA
    const commitData = await githubFetchJson<{ tree: { sha: string } }>(
      `${baseApi}/git/commits/${headSha}`,
      token,
    );
    const baseTreeSha = commitData.tree.sha;

    // 3. 逐張建立 Git Blob（二進位 Base64）
    const treeEntries: {
      path: string;
      mode: '100644';
      type: 'blob';
      sha: string;
    }[] = [];
    const uploadedPaths: string[] = [];

    for (let i = 0; i < assets.length; i++) {
      const item = assets[i];
      const normalizedPath = item.relativePath.replace(/^\/+/, '');
      if (!normalizedPath.startsWith('assets/images/')) {
        throw new Error(`不允許上傳非 assets/images/ 路徑的檔案：${normalizedPath}`);
      }
      const base64 = extractBase64Payload(item.dataUrl);
      if (!base64) {
        throw new Error(`無法解析圖片 Base64 資料：${item.label} (${normalizedPath})`);
      }

      onProgress?.(`正在上傳圖片 (${i + 1}/${assets.length})：${normalizedPath}`);
      const blob = await githubFetchJson<{ sha: string }>(`${baseApi}/git/blobs`, token, {
        method: 'POST',
        body: JSON.stringify({
          content: base64,
          encoding: 'base64',
        }),
      });

      treeEntries.push({
        path: normalizedPath,
        mode: '100644',
        type: 'blob',
        sha: blob.sha,
      });
      uploadedPaths.push(normalizedPath);
    }

    // 4. 建立新的 Git Tree
    onProgress?.('正在建立 Git 檔案樹並打包單一提交…');
    const newTree = await githubFetchJson<{ sha: string }>(`${baseApi}/git/trees`, token, {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeEntries,
      }),
    });

    // 5. 建立單一 Commit
    const summaryList =
      uploadedPaths.length <= 3
        ? uploadedPaths.map((p) => p.replace('assets/images/', '')).join(', ')
        : `${uploadedPaths.length} image assets`;
    const newCommit = await githubFetchJson<{ sha: string }>(`${baseApi}/git/commits`, token, {
      method: 'POST',
      body: JSON.stringify({
        message: `Update image assets via Asset Manager (${summaryList})`,
        tree: newTree.sha,
        parents: [headSha],
      }),
    });

    // 6. 更新分支指標至新 Commit
    onProgress?.(`正在推送至 ${owner}/${repo} 的 ${branch} 分支…`);
    await githubFetchJson(`${baseApi}/git/refs/heads/${encodeURIComponent(branch)}`, token, {
      method: 'PATCH',
      body: JSON.stringify({
        sha: newCommit.sha,
        force: false,
      }),
    });

    const shortSha = newCommit.sha.slice(0, 7);
    const commitUrl = `https://github.com/${owner}/${repo}/commit/${newCommit.sha}`;
    const treeUrl = `https://github.com/${owner}/${repo}/tree/${branch}/assets/images`;

    return {
      ok: true,
      commitSha: newCommit.sha,
      commitUrl,
      treeUrl,
      uploadedPaths,
      message: `已成功上傳 ${uploadedPaths.length} 張圖片至 GitHub（commit ${shortSha}），GitHub Actions 將自動重新建置並更新公開網站！`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '上傳至 GitHub 失敗，請稍後再試。',
    };
  }
}

/**
 * 透過 GitHub Git Data API 將完整魔塔專案資料（地圖、怪物、道具、商店設定）
 * 推送至 `public/tower-project.json`，並自動觸發 GitHub Pages 重新部署。
 */
export async function syncProjectJsonToGithub(
  config: GithubSyncConfig,
  project: TowerProjectData,
  sourceLabel: string,
  customCommitMessage?: string,
  onProgress?: (message: string) => void,
): Promise<GithubSyncResult> {
  const owner = config.owner.trim() || DEFAULT_GITHUB_OWNER;
  const repo = config.repo.trim() || DEFAULT_GITHUB_REPO;
  const branch = config.branch.trim() || DEFAULT_GITHUB_BRANCH;
  const token = config.token.trim();

  if (!token) {
    return {
      ok: false,
      message: '請先輸入具備寫入權限的 GitHub PAT 金鑰。',
    };
  }

  const baseApi = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const targetPath = DEFAULT_PROJECT_GITHUB_PATH;
  const jsonContent = `${JSON.stringify(project, null, 2)}\n`;

  try {
    onProgress?.(`正在連線至 ${owner}/${repo} (${branch})…`);
    const refData = await githubFetchJson<{ object: { sha: string } }>(
      `${baseApi}/git/ref/heads/${encodeURIComponent(branch)}`,
      token,
    );
    const headSha = refData.object.sha;

    const commitData = await githubFetchJson<{ tree: { sha: string } }>(
      `${baseApi}/git/commits/${headSha}`,
      token,
    );
    const baseTreeSha = commitData.tree.sha;

    onProgress?.(`正在上傳專案資料：${targetPath}…`);
    const blob = await githubFetchJson<{ sha: string }>(`${baseApi}/git/blobs`, token, {
      method: 'POST',
      body: JSON.stringify({
        content: jsonContent,
        encoding: 'utf-8',
      }),
    });

    onProgress?.('正在建立 Git 檔案樹並產生提交…');
    const newTree = await githubFetchJson<{ sha: string }>(`${baseApi}/git/trees`, token, {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: [
          {
            path: targetPath,
            mode: '100644',
            type: 'blob',
            sha: blob.sha,
          },
        ],
      }),
    });

    const commitMsg =
      customCommitMessage?.trim() || `Update tower project via ${sourceLabel}`;
    const newCommit = await githubFetchJson<{ sha: string }>(`${baseApi}/git/commits`, token, {
      method: 'POST',
      body: JSON.stringify({
        message: commitMsg,
        tree: newTree.sha,
        parents: [headSha],
      }),
    });

    onProgress?.(`正在推送至 ${owner}/${repo} 的 ${branch} 分支…`);
    await githubFetchJson(`${baseApi}/git/refs/heads/${encodeURIComponent(branch)}`, token, {
      method: 'PATCH',
      body: JSON.stringify({
        sha: newCommit.sha,
        force: false,
      }),
    });

    const shortSha = newCommit.sha.slice(0, 7);
    const commitUrl = `https://github.com/${owner}/${repo}/commit/${newCommit.sha}`;
    const fileUrl = `https://github.com/${owner}/${repo}/blob/${branch}/${targetPath}`;

    return {
      ok: true,
      commitSha: newCommit.sha,
      commitUrl,
      fileUrl,
      uploadedPaths: [targetPath],
      message: `已成功套用儲存並推送至 GitHub（commit ${shortSha}），GitHub Actions 將自動重新建置並更新線上一般版與開發者版！`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '上傳專案資料至 GitHub 失敗，請稍後再試。',
    };
  }
}

export interface PortableExeAssetInfo {
  name: string;
  size: number;
  updatedAt: string;
  downloadUrl: string;
}

/**
 * 將當前魔塔專案檔案推送至 `projedit/<play|roguelike>/<projectId>.json`
 * 並同步更新 `projedit/index.json`（GitHub Git Trees API 會自動建立不存在的資料夾）。
 */
export async function syncProjectFileToGithub(
  config: GithubSyncConfig,
  project: TowerProjectData,
  currentRegistry: ProjectEntryMeta[],
  sourceLabel: string,
  customCommitMessage?: string,
  onProgress?: (message: string) => void,
): Promise<GithubSyncResult> {
  const owner = config.owner.trim() || DEFAULT_GITHUB_OWNER;
  const repo = config.repo.trim() || DEFAULT_GITHUB_REPO;
  const branch = config.branch.trim() || DEFAULT_GITHUB_BRANCH;
  const token = config.token.trim();

  if (isSystemTemplateProject(project)) {
    return {
      ok: false,
      message: '系統樣板（play00 / roguelike00）不允許儲存或上傳至 GitHub，僅能透過 Antigravity 提出指令修改。',
    };
  }

  if (!token) {
    return {
      ok: false,
      message: '請先輸入具備寫入權限的 GitHub PAT 金鑰。',
    };
  }

  const mode = getProjectMode(project);
  const projectId = normalizeProjectId(mode, project.meta.projectId, false);
  const targetPath = getProjectFilePath(mode, projectId);
  const indexPath = 'projedit/index.json';
  const publicPlayUrl = getProjectPublicPlayUrl(mode, projectId, owner, repo);

  const normalizedProject: TowerProjectData = {
    ...project,
    meta: {
      ...project.meta,
      projectId,
      projectMode: mode,
    },
    config: {
      ...project.config,
      randomMode: mode === 'roguelike',
    },
  };
  const projectMeta = buildProjectEntryMeta(normalizedProject);

  const baseApi = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const jsonContent = `${JSON.stringify(normalizedProject, null, 2)}\n`;

  try {
    onProgress?.(`正在連線至 ${owner}/${repo} (${branch})…`);
    const refData = await githubFetchJson<{ object: { sha: string } }>(
      `${baseApi}/git/ref/heads/${encodeURIComponent(branch)}`,
      token,
    );
    const headSha = refData.object.sha;

    const commitData = await githubFetchJson<{ tree: { sha: string } }>(
      `${baseApi}/git/commits/${headSha}`,
      token,
    );
    const baseTreeSha = commitData.tree.sha;

    // 嘗試讀取遠端現有的 projedit/index.json，避免覆蓋其他檔案清單
    let remoteEntries: ProjectEntryMeta[] = [];
    try {
      const idxRes = await fetch(
        `${baseApi}/contents/${indexPath}?ref=${encodeURIComponent(branch)}`,
        {
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'X-GitHub-Api-Version': '2022-11-28',
          },
        },
      );
      if (idxRes.ok) {
        const idxJson = (await idxRes.json()) as { content?: string };
        if (idxJson.content) {
          const binary = atob(idxJson.content.replace(/\s+/g, ''));
          const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
          const decoded = new TextDecoder('utf-8').decode(bytes);
          const parsed = JSON.parse(decoded) as { projects?: ProjectEntryMeta[] } | ProjectEntryMeta[];
          const list = Array.isArray(parsed) ? parsed : parsed.projects;
          if (Array.isArray(list)) {
            remoteEntries = list;
          }
        }
      }
    } catch {
      // 忽略遠端尚無 projedit/index.json 的情況，直接新建
    }

    const mergedMap = new Map<string, ProjectEntryMeta>();
    for (const entry of [...remoteEntries, ...currentRegistry]) {
      if (entry && entry.id) {
        mergedMap.set(entry.id, entry);
      }
    }
    mergedMap.set(projectMeta.id, projectMeta);
    const mergedProjects = Array.from(mergedMap.values()).sort((a, b) =>
      a.id.localeCompare(b.id, undefined, { numeric: true }),
    );
    const indexContent = `${JSON.stringify(
      {
        updatedAt: new Date().toISOString(),
        projects: mergedProjects,
      },
      null,
      2,
    )}\n`;

    onProgress?.(`正在上傳專案檔：${targetPath}…`);
    const projectBlob = await githubFetchJson<{ sha: string }>(`${baseApi}/git/blobs`, token, {
      method: 'POST',
      body: JSON.stringify({
        content: jsonContent,
        encoding: 'utf-8',
      }),
    });

    onProgress?.(`正在同步專案目錄索引：${indexPath}…`);
    const indexBlob = await githubFetchJson<{ sha: string }>(`${baseApi}/git/blobs`, token, {
      method: 'POST',
      body: JSON.stringify({
        content: indexContent,
        encoding: 'utf-8',
      }),
    });

    onProgress?.('正在建立 Git 檔案樹並產生提交…');
    const newTree = await githubFetchJson<{ sha: string }>(`${baseApi}/git/trees`, token, {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: [
          {
            path: targetPath,
            mode: '100644',
            type: 'blob',
            sha: projectBlob.sha,
          },
          {
            path: indexPath,
            mode: '100644',
            type: 'blob',
            sha: indexBlob.sha,
          },
        ],
      }),
    });

    const commitMsg =
      customCommitMessage?.trim() || `Update ${targetPath} via ${sourceLabel}`;
    const newCommit = await githubFetchJson<{ sha: string }>(`${baseApi}/git/commits`, token, {
      method: 'POST',
      body: JSON.stringify({
        message: commitMsg,
        tree: newTree.sha,
        parents: [headSha],
      }),
    });

    onProgress?.(`正在推送至 ${owner}/${repo} 的 ${branch} 分支…`);
    await githubFetchJson(`${baseApi}/git/refs/heads/${encodeURIComponent(branch)}`, token, {
      method: 'PATCH',
      body: JSON.stringify({
        sha: newCommit.sha,
        force: false,
      }),
    });

    const shortSha = newCommit.sha.slice(0, 7);
    const commitUrl = `https://github.com/${owner}/${repo}/commit/${newCommit.sha}`;
    const fileUrl = `https://github.com/${owner}/${repo}/blob/${branch}/${targetPath}`;

    return {
      ok: true,
      commitSha: newCommit.sha,
      commitUrl,
      fileUrl,
      publicPlayUrl,
      uploadedPaths: [targetPath, indexPath],
      message: `已成功上傳 ${targetPath} 至 GitHub（commit ${shortSha}），GitHub Actions 將自動建置並更新公開遊玩網址！`,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '上傳專案檔案至 GitHub 失敗，請稍後再試。',
    };
  }
}

/**
 * 查詢 GitHub Releases (`portable-exe`) 中對應專案的 Tauri Portable .exe 檔案。
 */
export async function fetchPortableExeReleaseInfo(
  owner: string,
  repo: string,
  slug: string,
): Promise<PortableExeAssetInfo | null> {
  const safeOwner = owner.trim() || DEFAULT_GITHUB_OWNER;
  const safeRepo = repo.trim() || DEFAULT_GITHUB_REPO;
  const expectedName = `Tower-of-the-Sorcerer-${slug}-Portable.exe`;

  try {
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}/releases/tags/portable-exe`,
      {
        headers: {
          Accept: 'application/vnd.github+json',
        },
        cache: 'no-store',
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      assets?: Array<{
        name: string;
        size: number;
        updated_at: string;
        browser_download_url: string;
      }>;
    };
    const match = (data.assets ?? []).find(
      (a) => a.name.toLowerCase() === expectedName.toLowerCase(),
    );
    if (!match) return null;
    return {
      name: match.name,
      size: match.size,
      updatedAt: match.updated_at,
      downloadUrl: match.browser_download_url,
    };
  } catch {
    return null;
  }
}

/**
 * 透過 GitHub Actions workflow_dispatch 觸發指定專案的 Windows Tauri Portable .exe 雲端打包。
 */
export async function triggerPortableExeBuild(
  config: GithubSyncConfig,
  projectId: string,
): Promise<{ ok: boolean; message: string; actionsUrl?: string }> {
  const owner = config.owner.trim() || DEFAULT_GITHUB_OWNER;
  const repo = config.repo.trim() || DEFAULT_GITHUB_REPO;
  const branch = config.branch.trim() || DEFAULT_GITHUB_BRANCH;
  const token = config.token.trim();

  if (!token) {
    return {
      ok: false,
      message: '請先輸入具備 Actions 寫入權限的 GitHub PAT 金鑰。',
    };
  }

  const actionsUrl = `https://github.com/${owner}/${repo}/actions/workflows/build-portable-exe.yml`;
  try {
    const res = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/actions/workflows/build-portable-exe.yml/dispatches`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ref: branch,
          inputs: {
            project_id: projectId,
          },
        }),
      },
    );
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const err = (await res.json()) as { message?: string };
        if (err.message) detail = `${detail}: ${err.message}`;
      } catch {
        // ignore
      }
      return {
        ok: false,
        message: `觸發 Tauri Portable .exe 打包失敗（${detail}）。請確認 PAT 具有 Actions: Read & write 權限，且 workflow 已推送至 ${branch} 分支。`,
        actionsUrl,
      };
    }

    return {
      ok: true,
      message: `已成功觸發 ${projectId} 的 Tauri Windows Portable .exe 雲端打包！約 3–5 分鐘完成後將自動發佈至 GitHub Releases，屆時點「重新檢查」即可直接下載。`,
      actionsUrl,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : '觸發 Tauri 打包作業失敗。',
      actionsUrl,
    };
  }
}

