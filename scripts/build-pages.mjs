import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 建置 GitHub Pages 靜態檔案至 dist/：
 * - 根目錄 (dist/index.html)：顯示導引告示與進入一般遊玩版按鈕
 * - 一般遊玩版 (dist/Roguelike/)：base = `${prefix}Roguelike/`
 * - 開發者版本 (dist/Roguelike/dev/)：base = `${prefix}Roguelike/dev/`
 *
 * 可透過環境變數 PAGES_BASE_PREFIX 指定前綴：
 * - 個人網站倉庫 (<user>.github.io)：PAGES_BASE_PREFIX=/
 * - 一般專案倉庫 (<repo>)：PAGES_BASE_PREFIX=/<repo>/
 */
const projectRoot = path.resolve(import.meta.dirname, '..');
const rawPrefix = process.env.PAGES_BASE_PREFIX ?? '/Tower-of-the-Sorcerer/';
const normalizedPrefix =
  rawPrefix === '/' || rawPrefix === ''
    ? '/'
    : `/${rawPrefix.replace(/^\/+|\/+$/g, '')}/`;

const standardBase = `${normalizedPrefix}Roguelike/`;
const developerBase = `${normalizedPrefix}Roguelike/dev/`;

const distDir = path.join(projectRoot, 'dist');
fs.rmSync(distDir, { recursive: true, force: true });

const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

console.log(`[build:pages] Base prefix : ${normalizedPrefix}`);
console.log(`[build:pages] Standard    : ${standardBase} -> dist/Roguelike`);
console.log(`[build:pages] Developer   : ${developerBase} -> dist/Roguelike/dev`);

execFileSync(npxCmd, ['tsc', '-b'], {
  cwd: projectRoot,
  stdio: 'inherit',
});

execFileSync(npxCmd, ['vite', 'build'], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_EDITION: 'standard',
    VITE_BASE_PATH: standardBase,
    VITE_OUT_DIR: 'dist/Roguelike',
  },
});

execFileSync(npxCmd, ['vite', 'build'], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_EDITION: 'developer',
    VITE_BASE_PATH: developerBase,
    VITE_OUT_DIR: 'dist/Roguelike/dev',
  },
});

// Root main page: notice directing visitors to the Roguelike standard edition
const rootIndexHtml = `<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>魔塔 | Tower of the Sorcerer</title>
    <style>
      :root {
        color-scheme: dark;
      }
      * {
        box-sizing: border-box;
      }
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
        max-width: 460px;
        padding: 40px 32px;
        text-align: center;
        border-radius: 14px;
        border: 1px solid #5c4a2b;
        background: linear-gradient(180deg, rgba(24, 29, 41, 0.96) 0%, rgba(15, 19, 28, 0.98) 100%);
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(242, 202, 116, 0.16);
      }
      h1 {
        margin: 0 0 14px;
        font-size: 24px;
        font-weight: 800;
        letter-spacing: 0.04em;
        color: #f2ca74;
      }
      p {
        margin: 0 0 28px;
        font-size: 15px;
        line-height: 1.75;
        color: #b7c2d6;
      }
      .enter-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        padding: 13px 26px;
        border-radius: 10px;
        border: 1px solid #e5bd66;
        background: linear-gradient(180deg, #e7bc5c 0%, #c49232 100%);
        color: #16120a;
        font-size: 15px;
        font-weight: 800;
        letter-spacing: 0.05em;
        text-decoration: none;
        box-shadow: 0 8px 24px rgba(216, 169, 75, 0.28);
        transition: transform 0.14s ease, filter 0.14s ease, box-shadow 0.14s ease;
      }
      .enter-btn:hover {
        filter: brightness(1.06);
        box-shadow: 0 10px 28px rgba(216, 169, 75, 0.4);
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
      <p>如果你是想遊玩 魔塔, 以下有一款可能適合你</p>
      <a class="enter-btn" href="${standardBase}">點擊進入 魔塔 Roguelike</a>
    </main>
  </body>
</html>
`;

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(path.join(distDir, 'index.html'), rootIndexHtml, 'utf-8');
fs.writeFileSync(path.join(distDir, '.nojekyll'), '', 'utf-8');

console.log('[build:pages] Done! Root index.html notice page, /Roguelike/ and /Roguelike/dev/ built.');
