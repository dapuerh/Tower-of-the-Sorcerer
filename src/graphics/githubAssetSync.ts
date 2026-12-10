import type { TowerProjectData } from '../types/schema';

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
