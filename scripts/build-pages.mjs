import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 建置 GitHub Pages 靜態檔案至 dist/：
 * - 根目錄 (dist/index.html)：保持全空白頁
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

// Root main page: keep completely blank
const blankIndexHtml = `<!doctype html>
<html lang="zh-Hant">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title></title>
  </head>
  <body></body>
</html>
`;

fs.mkdirSync(distDir, { recursive: true });
fs.writeFileSync(path.join(distDir, 'index.html'), blankIndexHtml, 'utf-8');
fs.writeFileSync(path.join(distDir, '.nojekyll'), '', 'utf-8');

console.log('[build:pages] Done! Root index.html is blank, /Roguelike/ and /Roguelike/dev/ built.');
