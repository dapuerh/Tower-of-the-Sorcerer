import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AssetManager } from './graphics/assetManager'
import { useTowerStore } from './store/useTowerStore'

async function loadPublishedProjectJson(): Promise<void> {
  try {
    const baseUrl = import.meta.env.BASE_URL ?? '/'
    const cleanBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
    const res = await fetch(`${cleanBase}tower-project.json?t=${Date.now()}`, {
      cache: 'no-store',
    })
    if (!res.ok) return
    const data: unknown = await res.json()
    useTowerStore.getState().hydrateFromRemoteProject(data)
  } catch {
    // 若尚未發布 tower-project.json 或離線，靜默退回內建／本機資料，絕不阻擋啟動
  }
}

async function loadSharedSaveFromUrl(): Promise<void> {
  try {
    const url = new URL(window.location.href)
    const saveParam = url.searchParams.get('save')
    if (!saveParam) return

    url.searchParams.delete('save')
    window.history.replaceState({}, '', url.pathname + url.search + url.hash)

    await useTowerStore.getState().loadFromShareCode(saveParam)
  } catch {
    // 忽略異常 URL 狀態，絕不阻擋啟動
  }
}

async function bootstrap() {
  // 先非同步預載所有外部圖片與線上已發布的專案資料（缺少檔案皆安全降級，絕不阻擋啟動）
  await Promise.all([AssetManager.loadAllAssets(), loadPublishedProjectJson()])

  // 若網址附帶 ?save=... 分享存檔碼，於後台最新專案數值載入完成後進行版本驗證與還原
  await loadSharedSaveFromUrl()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
