import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * 建置指定 projedit 專案給 Tauri v2 打包成單檔免安裝版 Windows Portable .exe：
 * 用法：node scripts/build-tauri-project.mjs --project play01
 * 輸出目錄：dist-tauri/（包含標準版靜態頁、assets/images 與該專案的 tower-project.json）
 */
const projectRoot = path.resolve(import.meta.dirname, '..');

function parseArgs() {
  const args = process.argv.slice(2);
  let projectId = process.env.TAURI_PROJECT_ID || 'roguelike00';
  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '--project' || args[i] === '-p') && args[i + 1]) {
      projectId = args[i + 1];
      i++;
    }
  }
  return projectId.trim().toLowerCase();
}

function findProjectFile(projectId) {
  const candidates = [
    path.join(projectRoot, 'projedit', 'play', `${projectId}.json`),
    path.join(projectRoot, 'projedit', 'roguelike', `${projectId}.json`),
  ];
  for (const full of candidates) {
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return full;
    }
  }
  throw new Error(
    `找不到專案檔案 ${projectId}.json（已搜尋 projedit/play/ 與 projedit/roguelike/）`,
  );
}

const projectId = parseArgs();
const sourceJsonPath = findProjectFile(projectId);
const distTauriDir = path.join(projectRoot, 'dist-tauri');

fs.rmSync(distTauriDir, { recursive: true, force: true });

const viteBin = path.join(projectRoot, 'node_modules', 'vite', 'bin', 'vite.js');
console.log(`[build:tauri-web] Building Standard Edition for project: ${projectId}`);
console.log(`[build:tauri-web] Source JSON: ${path.relative(projectRoot, sourceJsonPath)}`);

execFileSync(process.execPath, [viteBin, 'build'], {
  cwd: projectRoot,
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_EDITION: 'standard',
    VITE_BASE_PATH: './',
    VITE_OUT_DIR: 'dist-tauri',
  },
});

fs.copyFileSync(sourceJsonPath, path.join(distTauriDir, 'tower-project.json'));

const parsed = JSON.parse(fs.readFileSync(sourceJsonPath, 'utf-8'));
const title = String(parsed?.meta?.playTitle || parsed?.meta?.title || `魔塔 (${projectId})`).replace(/[<>&]/g, '');
const htmlPath = path.join(distTauriDir, 'index.html');
if (fs.existsSync(htmlPath)) {
  const html = fs.readFileSync(htmlPath, 'utf-8');
  fs.writeFileSync(
    htmlPath,
    html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`),
    'utf-8',
  );
}

console.log(`[build:tauri-web] Ready in dist-tauri/ for Tauri Portable bundling!`);
