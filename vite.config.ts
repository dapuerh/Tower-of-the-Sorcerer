import fs from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, type Plugin } from 'vite'

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
}

const ALLOWED_UPLOAD_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif'])
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    req.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > MAX_UPLOAD_BYTES * 2) {
        reject(new Error('檔案超過 5MB 上限'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8')
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {})
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function resolveSafeAssetPath(rootAssetsDir: string, relativePath: string): string | null {
  const normalized = relativePath.replace(/^\/+/, '')
  if (!normalized.startsWith('assets/images/')) return null
  const sub = normalized.slice('assets/images/'.length)
  const resolved = path.resolve(rootAssetsDir, sub)
  if (!resolved.startsWith(rootAssetsDir + path.sep)) return null
  return resolved
}

/**
 * 專案根目錄素材外掛：
 * - GET /assets/images/*：即時提供使用者放入的 PNG，缺檔回傳乾淨 404。
 * - POST /api/assets/upload & /api/assets/delete：網頁上傳／刪除素材至硬碟。
 * - 打包時自動複製 `assets/images/` 至 `dist/assets/images/`。
 */
function serveRootAssetsPlugin(): Plugin {
  const projectRoot = import.meta.dirname
  const rootAssetsDir = path.resolve(projectRoot, 'assets/images')
  let resolvedOutDir = path.resolve(projectRoot, 'dist')

  const createStaticMiddleware = () => {
    return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const reqUrl = (req.url ?? '').split('?')[0]
      if (!reqUrl.startsWith('/assets/images/')) {
        next()
        return
      }

      const relPath = decodeURIComponent(reqUrl.slice('/assets/images/'.length))
      const resolved = path.resolve(rootAssetsDir, relPath)
      if (!resolved.startsWith(rootAssetsDir + path.sep)) {
        res.statusCode = 403
        res.end('Forbidden')
        return
      }

      if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
        const ext = path.extname(resolved).toLowerCase()
        res.setHeader('Content-Type', MIME_MAP[ext] ?? 'application/octet-stream')
        res.setHeader('Cache-Control', 'no-store')
        res.end(fs.readFileSync(resolved))
        return
      }

      res.statusCode = 404
      res.end('Not Found')
    }
  }

  const createApiMiddleware = () => {
    return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const reqUrl = (req.url ?? '').split('?')[0]
      if (
        req.method !== 'POST' ||
        (reqUrl !== '/api/assets/upload' && reqUrl !== '/api/assets/delete')
      ) {
        next()
        return
      }

      res.setHeader('Content-Type', 'application/json; charset=utf-8')

      try {
        const body = await readJsonBody(req)
        const relativePath = typeof body.relativePath === 'string' ? body.relativePath : ''
        const resolved = resolveSafeAssetPath(rootAssetsDir, relativePath)

        if (!resolved) {
          res.statusCode = 400
          res.end(JSON.stringify({ ok: false, error: '無效的素材路徑' }))
          return
        }

        if (reqUrl === '/api/assets/delete') {
          if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
            fs.unlinkSync(resolved)
          }
          res.statusCode = 200
          res.end(JSON.stringify({ ok: true }))
          return
        }

        const ext = path.extname(resolved).toLowerCase()
        if (!ALLOWED_UPLOAD_EXTS.has(ext)) {
          res.statusCode = 400
          res.end(JSON.stringify({ ok: false, error: '僅支援 PNG / JPG / WEBP / GIF 圖片格式' }))
          return
        }

        const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : ''
        const match = dataUrl.match(/^data:image\/[a-zA-Z0-9.+-]+;base64,(.+)$/)
        if (!match) {
          res.statusCode = 400
          res.end(JSON.stringify({ ok: false, error: '圖片資料格式不正確' }))
          return
        }

        const buffer = Buffer.from(match[1], 'base64')
        if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
          res.statusCode = 400
          res.end(JSON.stringify({ ok: false, error: '圖片檔案大小需介於 1B ~ 5MB' }))
          return
        }

        fs.mkdirSync(path.dirname(resolved), { recursive: true })
        fs.writeFileSync(resolved, buffer)

        res.statusCode = 200
        res.end(JSON.stringify({ ok: true, relativePath }))
      } catch (err) {
        res.statusCode = 500
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : '儲存圖片失敗',
          }),
        )
      }
    }
  }

  return {
    name: 'serve-root-assets-images',
    configResolved(config) {
      resolvedOutDir = path.resolve(projectRoot, config.build.outDir)
    },
    configureServer(server) {
      server.middlewares.use(createApiMiddleware())
      server.middlewares.use(createStaticMiddleware())
    },
    configurePreviewServer(server) {
      server.middlewares.use(createStaticMiddleware())
    },
    closeBundle() {
      const outAssetsDir = path.resolve(resolvedOutDir, 'assets/images')
      if (fs.existsSync(rootAssetsDir)) {
        fs.cpSync(rootAssetsDir, outAssetsDir, { recursive: true })
      }
    },
  }
}

const MAX_PROJEDIT_BYTES = 35 * 1024 * 1024

function readJsonBodyWithLimit(
  req: IncomingMessage,
  maxBytes: number,
): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let total = 0
    req.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error(`請求內容超過 ${Math.round(maxBytes / (1024 * 1024))}MB 上限`))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8')
        resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {})
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function projectIdToSlugVite(projectId: string): string {
  const clean = projectId.trim().toLowerCase()
  const playMatch = clean.match(/^play[-_]?(\d+)$/)
  if (playMatch) return `play-${playMatch[1].padStart(2, '0')}`
  const rogueMatch = clean.match(/^roguelike[-_]?(\d+)$/)
  if (rogueMatch) return `roguelike-${rogueMatch[1].padStart(2, '0')}`
  return clean.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'play-01'
}

function ensureProjeditDirs(projectRoot: string): {
  rootDir: string
  playDir: string
  roguelikeDir: string
} {
  const rootDir = path.resolve(projectRoot, 'projedit')
  const playDir = path.join(rootDir, 'play')
  const roguelikeDir = path.join(rootDir, 'roguelike')
  fs.mkdirSync(playDir, { recursive: true })
  fs.mkdirSync(roguelikeDir, { recursive: true })
  return { rootDir, playDir, roguelikeDir }
}

const SYSTEM_TEMPLATE_IDS = new Set(['play00', 'roguelike00'])

function isSystemTemplateIdVite(id: string): boolean {
  return SYSTEM_TEMPLATE_IDS.has(id.trim().toLowerCase())
}

function scanAndWriteProjeditIndex(projectRoot: string) {
  const { rootDir, playDir, roguelikeDir } = ensureProjeditDirs(projectRoot)
  const entries: Array<{
    id: string
    mode: 'fixed' | 'roguelike'
    slug: string
    filePath: string
    title: string
    playTitle?: string
    isSystemTemplate?: boolean
    floorCount: number
    updatedAt: string
    source: 'repo'
  }> = []

  const scanDir = (dir: string, defaultMode: 'fixed' | 'roguelike', folder: 'play' | 'roguelike') => {
    if (!fs.existsSync(dir)) return
    for (const file of fs.readdirSync(dir)) {
      if (!file.endsWith('.json')) continue
      const fullPath = path.join(dir, file)
      if (!fs.statSync(fullPath).isFile()) continue
      try {
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf-8')) as {
          meta?: {
            projectId?: string
            projectMode?: 'fixed' | 'roguelike'
            title?: string
            playTitle?: string
            isSystemTemplate?: boolean
            updatedAt?: string
          }
          config?: { randomMode?: boolean }
          floors?: unknown[]
        }
        const id = path.basename(file, '.json').toLowerCase()
        // 系統樣板 roguelike00.json 置於 projedit/play/ 下，依 meta.projectMode 或檔名前綴判斷真實模式
        const mode: 'fixed' | 'roguelike' =
          parsed.meta?.projectMode === 'fixed' || parsed.meta?.projectMode === 'roguelike'
            ? parsed.meta.projectMode
            : id.startsWith('roguelike')
              ? 'roguelike'
              : id.startsWith('play')
                ? 'fixed'
                : typeof parsed.config?.randomMode === 'boolean'
                  ? parsed.config.randomMode
                    ? 'roguelike'
                    : 'fixed'
                  : defaultMode
        const isTemplate = Boolean(parsed.meta?.isSystemTemplate) || isSystemTemplateIdVite(id)
        entries.push({
          id,
          mode,
          slug: projectIdToSlugVite(id),
          filePath: `projedit/${folder}/${file}`,
          title:
            parsed.meta?.title ||
            (mode === 'fixed' ? `固定樓層魔塔 (${id})` : `隨機生成魔塔 (${id})`),
          ...(parsed.meta?.playTitle?.trim() ? { playTitle: parsed.meta.playTitle.trim() } : {}),
          ...(isTemplate ? { isSystemTemplate: true } : {}),
          floorCount: Array.isArray(parsed.floors) ? parsed.floors.length : 0,
          updatedAt: parsed.meta?.updatedAt || fs.statSync(fullPath).mtime.toISOString(),
          source: 'repo',
        })
      } catch {
        // 略過無效 JSON
      }
    }
  }

  scanDir(playDir, 'fixed', 'play')
  scanDir(roguelikeDir, 'roguelike', 'roguelike')
  entries.sort((a, b) => {
    const aTpl = a.isSystemTemplate ? 0 : 1
    const bTpl = b.isSystemTemplate ? 0 : 1
    if (aTpl !== bTpl) return aTpl - bTpl
    if (a.mode !== b.mode) return a.mode === 'fixed' ? -1 : 1
    return a.id.localeCompare(b.id, undefined, { numeric: true })
  })

  const manifest = {
    updatedAt: new Date().toISOString(),
    projects: entries,
  }
  fs.writeFileSync(path.join(rootDir, 'index.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf-8')
  return entries
}

/**
 * projedit/ 多專案管理外掛：
 * - 自動確保 projedit/play 與 projedit/roguelike 資料夾存在
 * - GET /projedit/*：提供專案 JSON 與 index.json
 * - GET /api/projedit/list：掃描本地 projedit/ 清單並同步 index.json
 * - POST /api/projedit/save：寫入 projedit/<play|roguelike>/<id>.json（禁止覆寫系統樣板）
 * - POST /api/projedit/delete：刪除使用者專案檔（禁止刪除系統樣板）
 * - 開發者版建置時自動複製 projedit/ 至 dist/dev/projedit/
 */
function projeditPlugin(edition: 'standard' | 'developer'): Plugin {
  const projectRoot = import.meta.dirname
  let resolvedOutDir = path.resolve(projectRoot, 'dist')

  const createMiddleware = () => {
    return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
      const reqUrl = (req.url ?? '').split('?')[0]

      if (req.method === 'GET' && reqUrl === '/api/projedit/list') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-store')
        const projects = scanAndWriteProjeditIndex(projectRoot)
        res.statusCode = 200
        res.end(JSON.stringify({ ok: true, projects }))
        return
      }

      if (req.method === 'POST' && reqUrl === '/api/projedit/save') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        try {
          const body = await readJsonBodyWithLimit(req, MAX_PROJEDIT_BYTES)
          const mode = body.mode === 'fixed' ? 'fixed' : 'roguelike'
          const folder = mode === 'fixed' ? 'play' : 'roguelike'
          const rawId = typeof body.id === 'string' ? body.id.trim().toLowerCase() : ''
          const safeId = rawId.replace(/[^a-z0-9_-]+/g, '')
          if (!safeId) {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: '無效的專案 ID' }))
            return
          }
          if (isSystemTemplateIdVite(safeId)) {
            res.statusCode = 403
            res.end(
              JSON.stringify({
                ok: false,
                error: '系統樣板（play00 / roguelike00）不允許儲存或覆寫，僅能透過 Antigravity 提出指令修改。',
              }),
            )
            return
          }
          const { rootDir } = ensureProjeditDirs(projectRoot)
          const targetPath = path.resolve(rootDir, folder, `${safeId}.json`)
          if (!targetPath.startsWith(rootDir + path.sep)) {
            res.statusCode = 403
            res.end(JSON.stringify({ ok: false, error: '無效的儲存路徑' }))
            return
          }
          fs.mkdirSync(path.dirname(targetPath), { recursive: true })
          fs.writeFileSync(targetPath, `${JSON.stringify(body.project, null, 2)}\n`, 'utf-8')
          scanAndWriteProjeditIndex(projectRoot)
          res.statusCode = 200
          res.end(JSON.stringify({ ok: true, filePath: `projedit/${folder}/${safeId}.json` }))
        } catch (err) {
          res.statusCode = 500
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : '儲存 projedit 檔案失敗',
            }),
          )
        }
        return
      }

      if (req.method === 'POST' && reqUrl === '/api/projedit/delete') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        try {
          const body = await readJsonBodyWithLimit(req, 1024 * 64)
          const rawId = typeof body.id === 'string' ? body.id.trim().toLowerCase() : ''
          const safeId = rawId.replace(/[^a-z0-9_-]+/g, '')
          if (!safeId) {
            res.statusCode = 400
            res.end(JSON.stringify({ ok: false, error: '無效的專案 ID' }))
            return
          }
          if (isSystemTemplateIdVite(safeId)) {
            res.statusCode = 403
            res.end(
              JSON.stringify({
                ok: false,
                error: '系統樣板（play00 / roguelike00）不可刪除。',
              }),
            )
            return
          }
          const { rootDir, playDir, roguelikeDir } = ensureProjeditDirs(projectRoot)
          const candidates = [
            path.resolve(playDir, `${safeId}.json`),
            path.resolve(roguelikeDir, `${safeId}.json`),
          ]
          for (const candidate of candidates) {
            if (
              candidate.startsWith(rootDir + path.sep) &&
              fs.existsSync(candidate) &&
              fs.statSync(candidate).isFile()
            ) {
              fs.unlinkSync(candidate)
            }
          }
          scanAndWriteProjeditIndex(projectRoot)
          res.statusCode = 200
          res.end(JSON.stringify({ ok: true }))
        } catch (err) {
          res.statusCode = 500
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : '刪除 projedit 檔案失敗',
            }),
          )
        }
        return
      }

      if (req.method === 'GET' && reqUrl.startsWith('/projedit/')) {
        const { rootDir } = ensureProjeditDirs(projectRoot)
        const rel = decodeURIComponent(reqUrl.slice('/projedit/'.length))
        const resolved = path.resolve(rootDir, rel)
        if (!resolved.startsWith(rootDir + path.sep)) {
          res.statusCode = 403
          res.end('Forbidden')
          return
        }
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(fs.readFileSync(resolved))
          return
        }
        res.statusCode = 404
        res.end('Not Found')
        return
      }

      next()
    }
  }

  return {
    name: 'projedit-multi-project-plugin',
    configResolved(config) {
      resolvedOutDir = path.resolve(projectRoot, config.build.outDir)
    },
    configureServer(server) {
      ensureProjeditDirs(projectRoot)
      server.middlewares.use(createMiddleware())
    },
    configurePreviewServer(server) {
      server.middlewares.use(createMiddleware())
    },
    closeBundle() {
      if (edition !== 'developer') return
      const { rootDir } = ensureProjeditDirs(projectRoot)
      scanAndWriteProjeditIndex(projectRoot)
      const outProjeditDir = path.resolve(resolvedOutDir, 'projedit')
      fs.cpSync(rootDir, outProjeditDir, { recursive: true })
    },
  }
}

const appEdition = process.env.VITE_EDITION === 'standard' ? 'standard' : 'developer'

export default defineConfig({
  base:
    process.env.VITE_BASE_PATH ??
    (process.env.GITHUB_ACTIONS ? '/Tower-of-the-Sorcerer/' : '/'),
  resolve: {
    alias: {
      '@edition-app': path.resolve(
        import.meta.dirname,
        appEdition === 'standard' ? 'src/StandardApp.tsx' : 'src/DeveloperApp.tsx',
      ),
    },
  },
  define: {
    __APP_EDITION__: JSON.stringify(appEdition),
  },
  build: {
    outDir: process.env.VITE_OUT_DIR ?? 'dist',
    emptyOutDir: true,
  },
  plugins: [react(), tailwindcss(), serveRootAssetsPlugin(), projeditPlugin(appEdition)],
  server: {
    host: '127.0.0.1',
    port: 5173,
    allowedHosts: true,
    cors: true,
  },
})
