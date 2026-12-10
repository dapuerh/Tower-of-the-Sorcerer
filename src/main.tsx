import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AssetManager } from './graphics/assetManager'

async function bootstrap() {
  // 先非同步預載所有外部圖片（缺少檔案會安全標記為 null，絕不阻擋啟動）
  await AssetManager.loadAllAssets()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void bootstrap()
