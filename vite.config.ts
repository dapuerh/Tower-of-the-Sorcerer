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

const appEdition = process.env.VITE_EDITION === 'standard' ? 'standard' : 'developer'

export default defineConfig({
  base:
    process.env.VITE_BASE_PATH ??
    (process.env.GITHUB_ACTIONS ? '/Tower-of-the-Sorcerer-Roguelike/' : '/'),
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
  plugins: [react(), tailwindcss(), serveRootAssetsPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    allowedHosts: true,
    cors: true,
  },
})
