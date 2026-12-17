import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 建置多專案 GitHub Pages 靜態檔案至 dist/：
 * - 根目錄 (dist/index.html)：顯示導引告示與所有已發佈之固定樓層版 / 隨機生成版入口
 * - 固定樓層版本：dist/play-01/, dist/play-02/, ...（讀取 projedit/play/playXX.json）
 * - 隨機生成版本：dist/roguelike-01/, dist/roguelike-02/, ...（讀取 projedit/roguelike/roguelikeXX.json）
 * - 開發者版本：dist/dev/（內含 projedit/ 目錄索引與專案檔）
 * - 舊網址相容轉址：dist/Roguelike/ -> ../roguelike-01/、dist/Roguelike/dev/ -> ../../dev/
 */
const projectRoot = path.resolve(import.meta.dirname, '..');
const rawPrefix = process.env.PAGES_BASE_PREFIX ?? '/Tower-of-the-Sorcerer/';
const normalizedPrefix =
  rawPrefix === '/' || rawPrefix === ''
    ? '/'
    : `/${rawPrefix.replace(/^\/+|\/+$/g, '')}/`;

const developerBase = `${normalizedPrefix}dev/`;
const projeditRoot = path.join(projectRoot, 'projedit');
const playDir = path.join(projeditRoot, 'play');
const roguelikeDir = path.join(projeditRoot, 'roguelike');

// 自動確保 projedit/play 與 projedit/roguelike 存在
fs.mkdirSync(playDir, { recursive: true });
fs.mkdirSync(roguelikeDir, { recursive: true });

function projectIdToSlug(projectId) {
  const clean = projectId.trim().toLowerCase();
  const playMatch = clean.match(/^play[-_]?(\d+)$/);
  if (playMatch) return `play-${playMatch[1].padStart(2, '0')}`;
  const rogueMatch = clean.match(/^roguelike[-_]?(\d+)$/);
  if (rogueMatch) return `roguelike-${rogueMatch[1].padStart(2, '0')}`;
  return clean.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'play-01';
}

const SYSTEM_TEMPLATE_IDS = new Set(['play00', 'roguelike00']);

function scanProjects() {
  const entries = [];
  const scanFolder = (dir, defaultMode, folder) => {
    if (!fs.existsSync(dir)) return;
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json')) continue;
      const fullPath = path.join(dir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8'));
      const id = path.basename(file, '.json').toLowerCase();
      const mode =
        parsed?.meta?.projectMode === 'fixed' || parsed?.meta?.projectMode === 'roguelike'
          ? parsed.meta.projectMode
          : id.startsWith('roguelike')
            ? 'roguelike'
            : id.startsWith('play')
              ? 'fixed'
              : typeof parsed?.config?.randomMode === 'boolean'
                ? parsed.config.randomMode
                  ? 'roguelike'
                  : 'fixed'
                : defaultMode;
      const isSystemTemplate =
        Boolean(parsed?.meta?.isSystemTemplate) || SYSTEM_TEMPLATE_IDS.has(id);
      const playTitle =
        typeof parsed?.meta?.playTitle === 'string' && parsed.meta.playTitle.trim()
          ? parsed.meta.playTitle.trim()
          : undefined;
      entries.push({
        id,
        mode,
        slug: projectIdToSlug(id),
        filePath: `projedit/${folder}/${file}`,
        absPath: fullPath,
        title:
          parsed?.meta?.title ||
          (mode === 'fixed' ? `固定樓層魔塔 (${id})` : `隨機生成魔塔 (${id})`),
        ...(playTitle ? { playTitle } : {}),
        ...(isSystemTemplate ? { isSystemTemplate: true } : {}),
        floorCount: Array.isArray(parsed?.floors) ? parsed.floors.length : 0,
        updatedAt: parsed?.meta?.updatedAt || fs.statSync(fullPath).mtime.toISOString(),
        source: 'repo',
      });
    }
  };
  scanFolder(playDir, 'fixed', 'play');
  scanFolder(roguelikeDir, 'roguelike', 'roguelike');
  entries.sort((a, b) => {
    const aTpl = a.isSystemTemplate ? 0 : 1;
    const bTpl = b.isSystemTemplate ? 0 : 1;
    if (aTpl !== bTpl) return aTpl - bTpl;
    if (a.mode !== b.mode) return a.mode === 'fixed' ? -1 : 1;
    return a.id.localeCompare(b.id, undefined, { numeric: true });
  });
  return entries;
}

const projects = scanProjects();
const manifestData = {
  updatedAt: new Date().toISOString(),
  projects: projects.map(({ absPath: _abs, ...rest }) => rest),
};
fs.writeFileSync(
  path.join(projeditRoot, 'index.json'),
  `${JSON.stringify(manifestData, null, 2)}\n`,
  'utf-8',
);

const distDir = path.join(projectRoot, 'dist');
const tempStandardDir = path.join(projectRoot, '.dist-standard-base');
fs.rmSync(distDir, { recursive: true, force: true });
fs.rmSync(tempStandardDir, { recursive: true, force: true });

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

console.log(`[build:pages] Base prefix : ${normalizedPrefix}`);
console.log(`[build:pages] Developer   : ${developerBase} -> dist/dev`);
console.log(
  `[build:pages] Projects    : ${projects.map((p) => `${p.slug} (${p.filePath})`).join(', ') || '(none)'}`,
);

execFileSync(npxCmd, ['tsc', '-b'], {
  cwd: projectRoot,
  stdio: 'inherit',
});

// 1. 建置一次通用相對路徑 ('./') 的一般遊玩版，再快速複製分發給每一個 play-XX / roguelike-XX
execFileSync(npxCmd, ['vite', 'build'], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_EDITION: 'standard',
    VITE_BASE_PATH: './',
    VITE_OUT_DIR: '.dist-standard-base',
  },
});

for (const proj of projects) {
  const outDir = path.join(distDir, proj.slug);
  fs.cpSync(tempStandardDir, outDir, { recursive: true });
  fs.copyFileSync(proj.absPath, path.join(outDir, 'tower-project.json'));

  // 客製化該頁面的 <title>（優先使用後台設定的遊玩窗口標題）
  const indexHtmlPath = path.join(outDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    const html = fs.readFileSync(indexHtmlPath, 'utf-8');
    const safeTitle = String(proj.playTitle || proj.title).replace(/[<>&]/g, '');
    fs.writeFileSync(
      indexHtmlPath,
      html.replace(/<title>.*?<\/title>/, `<title>${safeTitle}</title>`),
      'utf-8',
    );
  }
}
fs.rmSync(tempStandardDir, { recursive: true, force: true });

// 2. 建置開發者版至 dist/dev/（會由 vite plugin 自動複製 projedit/ 至 dist/dev/projedit/）
execFileSync(npxCmd, ['vite', 'build'], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_EDITION: 'developer',
    VITE_BASE_PATH: developerBase,
    VITE_OUT_DIR: 'dist/dev',
  },
});

// 3. 產生相容舊連結的重導向頁 (/Roguelike/ -> ../roguelike-01/, /Roguelike/dev/ -> ../../dev/)
const defaultRoguelikeSlug =
  projects.find((p) => p.mode === 'roguelike')?.slug ?? projects[0]?.slug ?? 'roguelike-00';
const makeRedirectHtml = (targetHref, label) => `<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="refresh" content="0; url=${targetHref}" />
    <title>正在跳轉至 ${label}…</title>
  </head>
  <body style="background:#0d1017;color:#ebe4d3;font-family:sans-serif;padding:32px;text-align:center;">
    <p>正在前往 <a href="${targetHref}" style="color:#f2ca74;">${label}</a>…</p>
  </body>
</html>
`;
fs.mkdirSync(path.join(distDir, 'Roguelike', 'dev'), { recursive: true });
fs.writeFileSync(
  path.join(distDir, 'Roguelike', 'index.html'),
  makeRedirectHtml(`../${defaultRoguelikeSlug}/`, `魔塔 Roguelike (${defaultRoguelikeSlug})`),
  'utf-8',
);
fs.writeFileSync(
  path.join(distDir, 'Roguelike', 'dev', 'index.html'),
  makeRedirectHtml('../../dev/', '魔塔 開發者版本'),
  'utf-8',
);

// 4. 根目錄導引頁（保留告示，並列出所有已發佈之固定樓層版與隨機生成版）
const escapeHtml = (str) =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const buttonsHtml = projects
  .map((p) => {
    const isFixed = p.mode === 'fixed';
    const badge = isFixed ? `固定樓層 · ${p.floorCount} 層` : 'Roguelike 隨機生成';
    const cls = isFixed ? 'enter-btn fixed-btn' : 'enter-btn';
    return `<a class="${cls}" href="${normalizedPrefix}${p.slug}/">
        <span>${escapeHtml(p.title)}</span>
        <small>${badge} (/${p.slug}/)</small>
      </a>`;
  })
  .join('\n      ');

const rootIndexHtml = `<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>魔塔 | Tower of the Sorcerer</title>
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        background: radial-gradient(circle at 50% 25%, #1d2433 0%, #0d1017 70%);
        color: #ebe4d3;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif;
      }
      .card {
        width: 100%;
        max-width: 520px;
        padding: 38px 30px;
        text-align: center;
        border-radius: 14px;
        border: 1px solid #5c4a2b;
        background: linear-gradient(180deg, rgba(24, 29, 41, 0.96) 0%, rgba(15, 19, 28, 0.98) 100%);
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(242, 202, 116, 0.16);
      }
      h1 {
        margin: 0 0 12px;
        font-size: 24px;
        font-weight: 800;
        letter-spacing: 0.04em;
        color: #f2ca74;
      }
      p {
        margin: 0 0 24px;
        font-size: 15px;
        line-height: 1.75;
        color: #b7c2d6;
      }
      .btn-list {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .enter-btn {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 3px;
        padding: 13px 22px;
        border-radius: 10px;
        border: 1px solid #e5bd66;
        background: linear-gradient(180deg, #e7bc5c 0%, #c49232 100%);
        color: #16120a;
        font-size: 15px;
        font-weight: 800;
        letter-spacing: 0.04em;
        text-decoration: none;
        box-shadow: 0 8px 24px rgba(216, 169, 75, 0.28);
        transition: transform 0.14s ease, filter 0.14s ease, box-shadow 0.14s ease;
      }
      .enter-btn small {
        font-size: 11px;
        font-weight: 600;
        opacity: 0.82;
      }
      .enter-btn.fixed-btn {
        border-color: #56c98c;
        background: linear-gradient(180deg, #3bb877 0%, #237d50 100%);
        color: #081c11;
        box-shadow: 0 8px 24px rgba(68, 184, 120, 0.25);
      }
      .enter-btn:hover {
        filter: brightness(1.06);
        transform: translateY(-1px);
      }
      .enter-btn:active {
        transform: translateY(0) scale(0.98);
      }
    </style>
  </head>
  <body>
    <main class="card">
      <h1>Oops ... 這裡甚麼都沒有呢</h1>
      <p>如果你是想遊玩 魔塔, 以下有幾款可能適合你</p>
      <div class="btn-list">
        ${buttonsHtml}
      </div>
    </main>
  </body>
</html>
`;

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(path.join(distDir, 'index.html'), rootIndexHtml, 'utf-8');
fs.writeFileSync(path.join(distDir, '.nojekyll'), '', 'utf-8');

console.log(
  `[build:pages] Done! Built root index.html, /dev/, and ${projects.length} playable builds (${projects.map((p) => `/${p.slug}/`).join(', ')}).`,
);
